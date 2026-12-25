/**
 * Prüft einen lokalen Server auf das, was beim Spielen selten vorkommt und deshalb unbemerkt schiefgeht: falsche Adressen,
 * fremde Herkunft, Datenmüll, Abbrüche, Wiedereinstieg, volle und stumme Räume. Dauert gut eine Minute.
 * Aufruf: npx wrangler dev, daneben node tools/server/randfaelle.ts [adresse=http://localhost:8787]
 */
import { request } from 'node:http';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';
import { SCHLUSS } from '../../server/codes.ts';
import { waffenNr } from '../../shared/daten/daten.ts';
import { Zufall } from '../../shared/mathe/zufall.ts';
import { C_AKTION, C_DATEN, C_EINGABE, C_HALLO, PROTOKOLL, schreibeHallo } from '../../shared/netz/nachrichten.ts';
import { Schreiber } from '../../shared/netz/puffer.ts';
import { AS_WAFFE } from '../../shared/sim/modi/schiessstand.ts';
import { Testspieler, raumAdresse, zufallsCode } from './testspieler.ts';

const server = process.argv[2] ?? 'http://localhost:8787';
const basis = new URL(server);

let fehler = 0;
function pruefe(name: string, gut: boolean, dazu: unknown = ''): void {
  if (!gut) fehler++;
  console.log(`${gut ? 'ok    ' : 'FEHLER'}  ${name}${gut && dazu === '' ? '' : `  [${typeof dazu === 'string' ? dazu : JSON.stringify(dazu)}]`}`);
}

const warte = (ms: number): Promise<void> => new Promise((fertig) => setTimeout(fertig, ms));
async function bis(bedingung: () => boolean, frist = 5000): Promise<boolean> {
  const ende = performance.now() + frist;
  while (!bedingung()) {
    if (performance.now() > ende) return false;
    await warte(10);
  }
  return true;
}

// -------------------------------------------------------------- Adressen und Herkunft

const AUFSTIEG = { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==' };

/** Nur der Verbindungsaufbau. fetch und WebSocket lassen nicht jede Kopfzeile zu. */
function status(pfad: string, kopf: Record<string, string> = {}): Promise<number> {
  return new Promise((fertig, schief) => {
    const r = request({ host: basis.hostname, port: basis.port, path: pfad, headers: kopf });
    r.on('response', (a) => {
      a.resume();
      fertig(a.statusCode ?? 0);
    });
    r.on('upgrade', (a, leitung) => {
      leitung.destroy();
      fertig(a.statusCode ?? 0);
    });
    r.on('error', schief);
    r.end();
  });
}

async function adressen(): Promise<void> {
  const gesund = await fetch(new URL('/api/gesund', basis));
  const inhalt = await gesund.text();
  pruefe('/api/gesund', gesund.status === 200 && inhalt === JSON.stringify({ ok: true, protokoll: PROTOKOLL }), inhalt);
  for (const pfad of ['/gibt/es/nicht', '/assets/fehlt-1234.js']) {
    const a = await fetch(new URL(pfad, basis));
    pruefe(`${pfad} fehlt und wird nicht gemerkt`, a.status === 404 && a.headers.get('cache-control') === 'no-store', `${a.status} ${a.headers.get('cache-control')}`);
  }

  const eigen = { ...AUFSTIEG, Origin: basis.origin };
  for (const code of ['ABC', 'ABCDEFGHJ', 'abcd', 'AB0D', 'AB1D', 'ABÄD', 'AB%20D', 'ABCD/', '']) {
    const s = await status(`/ws/${encodeURI(code)}`, eigen);
    pruefe(`Raumcode "${code}" wird abgelehnt`, s === 400, s);
  }
  for (const code of ['ABCD', 'Z9Y8X7W6']) pruefe(`Raumcode "${code}" geht`, (await status(`/ws/${code}`, eigen)) === 101);
  pruefe('ohne WebSocket gibt es 426', (await status('/ws/ABCD', { Origin: basis.origin })) === 426);

  const herkunft: [string, Record<string, string>, number][] = [
    ['fremde Seite', { Origin: 'https://fremd.example' }, 403],
    ['fremde Seite, die mit localhost anfängt', { Origin: 'http://localhost.fremd.example' }, 403],
    ['abgeschotteter Rahmen (null)', { Origin: 'null' }, 403],
    ['keine Angabe', {}, 403],
    ['Vite auf localhost', { Origin: 'http://localhost:5173' }, 101],
    ['eigene Adresse', { Host: 'csleif.example', Origin: 'https://csleif.example' }, 101],
  ];
  for (const [name, kopf, soll] of herkunft) {
    const s = await status('/ws/ABCD', { ...AUFSTIEG, ...kopf });
    pruefe(`Herkunft: ${name} ergibt ${soll}`, s === soll, s);
  }
}

// -------------------------------------------------------------- Unbrauchbare Nachrichten

type Ende = { code: number; grund: string } | null;
type Roh = string | Uint8Array<ArrayBuffer>;

function hallo(protokoll = PROTOKOLL): Uint8Array<ArrayBuffer> {
  const w = new Schreiber(64);
  schreibeHallo(w, { protokoll, name: 'Müll', marke: '', wunsch: 0 });
  return w.fertig();
}

/** Schickt alles sofort und wartet, bis der Server die Verbindung schließt. */
async function schicke(nachrichten: Roh[], frist = 3000): Promise<Ende> {
  let ende: Ende = null;
  const ws = new WebSocket(raumAdresse(server, zufallsCode()), { headers: { origin: basis.origin } });
  ws.onclose = (e) => (ende = { code: e.code, grund: e.reason });
  ws.onopen = () => {
    for (const n of nachrichten) ws.send(n);
  };
  await bis(() => ende !== null, frist);
  ws.close();
  return ende;
}

async function muell(): Promise<void> {
  const h = hallo();
  const falschesUtf8 = Uint8Array.of(C_HALLO, PROTOKOLL, 2, 0xc3, 0x28, 0);
  const faelle: [string, Roh[], number, string][] = [
    ['ältere Protokollversion', [hallo(PROTOKOLL - 1)], SCHLUSS.veraltet, 'veraltet'],
    ['ältere Protokollversion mit ganz anderem Aufbau', [Uint8Array.of(C_HALLO, PROTOKOLL - 1)], SCHLUSS.veraltet, 'veraltet'],
    ['neuere Protokollversion', [hallo(PROTOKOLL + 1)], SCHLUSS.abgewiesen, 'ältere Spielversion'],
    ['Text statt Bytes', ['hallo'], SCHLUSS.abgewiesen, 'unlesbar'],
    ['leere Nachricht', [new Uint8Array(0)], SCHLUSS.abgewiesen, 'unlesbar'],
    ['Eingabe vor der Begrüßung', [Uint8Array.of(C_EINGABE, 0, 0, 0, 0, 0)], SCHLUSS.abgewiesen, 'unlesbar'],
    ['Name mit kaputtem UTF-8', [falschesUtf8], SCHLUSS.abgewiesen, 'unlesbar'],
    ['Text nach der Begrüßung', [h, 'hallo'], SCHLUSS.abgewiesen, 'unlesbar'],
    ['abgeschnittene Eingabe', [h, Uint8Array.of(C_EINGABE, 0, 0, 0, 0, 3, 1)], SCHLUSS.abgewiesen, 'unlesbar'],
    ['unbekannte Nachricht', [h, Uint8Array.of(77)], SCHLUSS.abgewiesen, 'unlesbar'],
    ['verstellte Spielwerte', [h, Uint8Array.of(C_DATEN, 2, 0x7b, 0x7d)], SCHLUSS.abgewiesen, 'unlesbar'],
    ['5000 Bytes am Stück', [h, new Uint8Array(5000).fill(C_AKTION)], SCHLUSS.abgewiesen, 'unlesbar'],
    ['700 Nachrichten auf einmal', [h, ...Array<Roh>(700).fill(Uint8Array.of(C_AKTION, 99, 0, 0))], SCHLUSS.abgewiesen, 'zu viele'],
  ];
  for (const [name, nachrichten, code, wort] of faelle) {
    const e = await schicke(nachrichten);
    pruefe(`Müll: ${name}`, e?.code === code && e.grund.includes(wort), e === null ? 'bleibt offen' : `${e.code} ${e.grund}`);
  }
  const anfaenge = await Promise.all(Array.from({ length: h.length }, (_, n) => schicke([h.slice(0, n)])));
  pruefe(`Müll: jede der ${h.length} abgeschnittenen Begrüßungen`, anfaenge.every((e) => e?.code === SCHLUSS.abgewiesen), new Set(anfaenge.map((e) => e?.code ?? 0)).size === 1 ? '' : anfaenge);
}

/** Zufallsbytes mitten in einem laufenden Spiel. Die anderen im Raum dürfen davon nichts merken. */
async function stoerfeuer(): Promise<void> {
  const code = zufallsCode();
  const ehrlich = neu(code, 'Ehrlich');
  await bis(() => ehrlich.angekommen.length > 30);
  const z = new Zufall(4711);
  let geschlossen = 0;
  let offen = 0;
  for (let runde = 0; runde < 8; runde++) {
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        const ws = new WebSocket(raumAdresse(server, code), { headers: { origin: basis.origin } });
        let zu = false;
        ws.onclose = () => (zu = true);
        ws.onopen = () => {
          ws.send(hallo());
          for (let i = 0; i < 40; i++) {
            const n = Uint8Array.from({ length: 1 + z.ganz(z.wahr(0.2) ? 900 : 40) }, () => z.ganz(256));
            if (z.wahr(0.9)) n[0] = z.wahl([C_HALLO, C_EINGABE, C_EINGABE, C_AKTION]);
            // Wenige Befehle, sonst scheitert fast jede Nachricht schon an der Länge.
            if (n[0] === C_EINGABE && n.length > 5) n[5] = z.ganz(4);
            ws.send(n);
          }
        };
        await bis(() => zu, 400);
        if (zu) geschlossen++;
        else offen++;
        ws.close();
      }),
    );
  }
  const luecke = Math.max(...ehrlich.angekommen.slice(1).map((t, i) => t - ehrlich.angekommen[i]!));
  pruefe('Störfeuer: Ein Mitspieler merkt nichts davon', ehrlich.ende === null && luecke < 200, `${geschlossen} Störer geschlossen, ${offen} überstanden 40 Zufallsnachrichten, größte Lücke ${luecke.toFixed(0)} ms`);
  ehrlich.ws.close(1000);
}

// -------------------------------------------------------------- Abbruch, Wiedereinstieg, volle und stumme Räume

const alle: Testspieler[] = [];
setInterval(() => {
  for (const s of alle) s.bild();
}, 7);

/** Neuer Spieler, der auch wirklich spielt. */
function neu(code: string, name: string, marke = '', ueber = server): Testspieler {
  const s = new Testspieler(raumAdresse(ueber, code), name, alle.length, marke);
  alle.push(s);
  return s;
}
const drin = (s: Testspieler): Promise<boolean> => bis(() => s.klient.willkommen !== null && s.angekommen.length > 0);
const menschen = (s: Testspieler): string[] => s.klient.mitspieler.filter((m) => !m.istBot).map((m) => `${m.nr}${m.verbunden ? '' : ' weg'}`);

/** Umweg zum Server, auf dem sich Störungen der Leitung nachstellen lassen. */
class Umweg {
  private readonly paare: { spieler: Socket; server: Socket }[] = [];
  private readonly tor = createServer((spieler) => {
    const ziel = connect(Number(basis.port), basis.hostname);
    this.paare.push({ spieler, server: ziel });
    spieler.pipe(ziel);
    ziel.pipe(spieler);
    spieler.on('error', () => ziel.destroy());
    ziel.on('error', () => spieler.destroy());
  });

  async oeffne(): Promise<string> {
    await new Promise<void>((fertig) => this.tor.listen(0, 'localhost', fertig));
    return `http://localhost:${(this.tor.address() as AddressInfo).port}`;
  }

  /** Die Leitung reißt, und beide Seiten merken es. */
  kappe(): void {
    for (const p of this.paare) {
      p.spieler.destroy();
      p.server.destroy();
    }
  }

  /** Funkloch: Nichts geht mehr durch, aber der Server hält die Verbindung für offen. */
  verstumme(): void {
    for (const p of this.paare) {
      p.spieler.unpipe(p.server);
      p.server.unpipe(p.spieler);
      p.server.resume();
    }
  }

  schliesse(): void {
    this.kappe();
    this.tor.close();
  }
}

async function abbrueche(): Promise<void> {
  const code = zufallsCode();
  const zeuge = neu(code, 'Zeuge');
  await drin(zeuge);

  const weg = new Umweg();
  const a = neu(code, 'Anna', '', await weg.oeffne());
  await drin(a);
  const { nr, marke } = a.klient.willkommen!;
  const waffe = waffenNr('candela');
  a.klient.aktion(AS_WAFFE, waffe);
  await bis(() => a.klient.ich.prim === waffe);
  weg.kappe();
  pruefe('Abriss: Die anderen sehen, dass jemand weg ist', await bis(() => menschen(zeuge).includes(`${nr} weg`)), menschen(zeuge));

  const b = neu(code, 'Anna', marke);
  await drin(b);
  pruefe('Wiedereinstieg: gleicher Platz und gleiche Marke', b.klient.willkommen?.nr === nr && b.klient.willkommen.marke === marke, `Platz ${b.klient.willkommen?.nr}`);
  pruefe('Wiedereinstieg: Ausrüstung ist noch da', b.klient.ich.prim === waffe);

  const c = neu(code, 'Anna', marke);
  await drin(c);
  pruefe('Übernahme: Das zweite Fenster bekommt den Platz', c.klient.willkommen?.nr === nr, `Platz ${c.klient.willkommen?.nr}`);
  pruefe('Übernahme: Das erste erfährt den Grund', (await bis(() => b.ende !== null)) && b.ende?.code === SCHLUSS.ersetzt, b.ende ?? 'bleibt offen');

  const loch = new Umweg();
  const d = neu(code, 'Anna', marke, await loch.oeffne());
  await drin(d);
  loch.verstumme();
  await warte(300);
  const e = neu(code, 'Anna', marke);
  await drin(e);
  pruefe('Funkloch: Wiedereinstieg, obwohl der Server die alte Verbindung für offen hält', e.klient.willkommen?.nr === nr && menschen(zeuge).length === 2, `Platz ${e.klient.willkommen?.nr}, Menschen ${menschen(zeuge).join(', ')}`);
  loch.schliesse();
  weg.schliesse();

  const f = neu(code, 'Fremd', 'gibt-es-nicht');
  await drin(f);
  pruefe('Fremde Marke: neuer Platz, neue Marke', f.klient.willkommen !== null && f.klient.willkommen.nr !== nr && f.klient.willkommen.marke !== 'gibt-es-nicht', `Platz ${f.klient.willkommen?.nr}`);
  for (const s of [zeuge, e, f]) s.ws.close(1000);
}

async function verlassen(): Promise<void> {
  const code = zufallsCode();
  const a = neu(code, 'Anna');
  await bis(() => a.klient.letzterSchnappschuss > 60);
  const { marke, nr } = a.klient.willkommen!;
  a.ws.close(1000);
  await bis(() => a.ende !== null);
  const b = neu(code, 'Anna', marke);
  await drin(b);
  pruefe('Leerer Raum: Wer gerade darin war, spielt weiter', b.klient.willkommen?.nr === nr && b.klient.willkommen.takt > 60, `Takt ${b.klient.willkommen?.takt}`);
  b.ws.close(1000);
  await bis(() => b.ende !== null);
  const c = neu(code, 'Neuling');
  await drin(c);
  pruefe('Leerer Raum: Alle anderen fangen frisch an', (c.klient.willkommen?.takt ?? 99) < 10 && menschen(c).length === 1, `Takt ${c.klient.willkommen?.takt}, Menschen ${menschen(c).join(', ')}`);
  c.ws.close(1000);
}

async function voll(): Promise<void> {
  const code = zufallsCode();
  const zehn: Testspieler[] = [];
  for (let i = 0; i < 10; i++) {
    zehn.push(neu(code, `Spieler ${i + 1}`));
    await drin(zehn[i]!);
  }
  pruefe('Voller Raum: Zehn passen hinein', zehn.every((s) => s.klient.willkommen !== null && s.ende === null));
  const elfter = neu(code, 'Elfter');
  await bis(() => elfter.ende !== null);
  pruefe('Voller Raum: Der Elfte erfährt den Grund', elfter.ende?.code === SCHLUSS.abgewiesen && elfter.ende.grund.includes('voll'), elfter.ende ?? 'bleibt offen');
  zehn[3]!.ws.close(1000);
  await bis(() => zehn[3]!.ende !== null);
  const nachruecker = neu(code, 'Nachrücker');
  pruefe('Voller Raum: Geht einer, ist wieder Platz', await drin(nachruecker), nachruecker.ende ?? '');
  for (const s of [...zehn, nachruecker]) s.ws.close(1000);
}

async function stille(): Promise<void> {
  const messe = async (name: string, nachrichten: Roh[], von: number, bisHoechstens: number): Promise<void> => {
    const ab = performance.now();
    const e = await schicke(nachrichten, bisHoechstens * 1000 + 5000);
    const s = (performance.now() - ab) / 1000;
    pruefe(`Stille: ${name}`, e?.code === SCHLUSS.still && s >= von && s <= bisHoechstens, `nach ${s.toFixed(1)} s: ${e === null ? 'bleibt offen' : `${e.code} ${e.grund}`}`);
  };
  // Der Raum schließt nach 10 bis 15 s. Hat ein Client nie etwas geschickt, beendet Cloudflare die Leitung aber erst, wenn der
  // Raum weitere 10 s später einschläft.
  await Promise.all([messe('ohne Begrüßung', [], 10, 27), messe('nach der Begrüßung', [hallo()], 60, 66)]);
}

// Die Stille dauert am längsten und läuft deshalb nebenher.
const nebenher = stille();
await adressen();
await muell();
await stoerfeuer();
await abbrueche();
await verlassen();
await voll();
await nebenher;
pruefe('Der Server lebt noch', (await fetch(new URL('/api/gesund', basis))).status === 200);
console.log(fehler === 0 ? '\nAlles in Ordnung.' : `\n${fehler} Fehler.`);
process.exit(fehler === 0 ? 0 : 1);
