/**
 * Misst, wie lange der Server an einem Takt rechnet. In Workers geht das nicht, dort steht die Uhr während einer Rechnung.
 * Aufruf: node tools/server/taktzeit.ts [spieler=10] [takte=20000]
 *
 * Zuerst spielen echte Klienten, und ihre Nachrichten werden mitgeschnitten. Danach rechnet nur noch der Raum, mehrmals
 * hintereinander. Weil die Simulation deterministisch ist, macht jeder Durchgang in jedem Takt genau dasselbe. Der kleinste
 * Wert je Takt ist also die reine Rechenzeit, der Rest sind Speicherbereinigung und andere Programme auf der Maschine.
 * Nicht enthalten ist, was WebSocket.send() in der Laufzeit von Cloudflare kostet.
 */
import { Klient } from '../../shared/netz/klient.ts';
import { schreibeHallo, PROTOKOLL } from '../../shared/netz/nachrichten.ts';
import { Schreiber } from '../../shared/netz/puffer.ts';
import { Raum, type Kanal } from '../../shared/raum/raum.ts';
import { zufallsEingabe } from './testspieler.ts';

const SPIELER = Number(process.argv[2] ?? 10);
const TAKTE = Number(process.argv[3] ?? 20_000);
if (!(SPIELER >= 1) || !(TAKTE >= 1000)) {
  console.error('Aufruf: node tools/server/taktzeit.ts [spieler=10] [takte=20000], mindestens 1000 Takte');
  process.exit(2);
}
const TAKT_MS = 1000 / 60;
const DURCHGAENGE = 5;

let jetzt = 0;
const neuerRaum = (): Raum =>
  new Raum({ karte: 'schiessstand', modus: 'schiessstand', seed: 1, abstand: 2, entwickler: false, uhr: () => jetzt, neueMarke: () => 'marke', plaetze: 32 });

const kaltAb = performance.now();
neuerRaum();
const anlegen = performance.now() - kaltAb;

// -------------------------------------------------------------- Mitschneiden

const hallo = (i: number): Uint8Array<ArrayBuffer> => {
  const w = new Schreiber(64);
  schreibeHallo(w, { protokoll: PROTOKOLL, name: `Messung ${i + 1}`, marke: '', wunsch: 0 });
  return w.fertig();
};

/** Nachrichten an den Raum, nach Takt. */
const mitschnitt: { von: number; daten: Uint8Array<ArrayBuffer> }[][] = [];

function spiele(): number {
  const raum = neuerRaum();
  const spieler = Array.from({ length: SPIELER }, (_, i) => {
    const post: Uint8Array<ArrayBuffer>[] = [];
    const kanal = raum.verbinde({ sende: (d) => post.push(d), schliesse: (grund) => { throw new Error(grund); } });
    const klient = new Klient({ sende: (daten) => mitschnitt.at(-1)!.push({ von: i, daten }), folgen: {}, nachrichtenJeSekunde: 30 });
    kanal.empfange(hallo(i));
    return { post, kanal, klient, eingabe: zufallsEingabe(i) };
  });
  for (let t = 0; t < TAKTE; t++) {
    jetzt = t * TAKT_MS;
    mitschnitt.push([]);
    for (const s of spieler) {
      for (const d of s.post.splice(0)) s.klient.empfange(d, jetzt);
      s.klient.bild(jetzt, s.eingabe);
      s.klient.holeEreignisse(jetzt);
    }
    for (const n of mitschnitt[t]!) spieler[n.von]!.kanal.empfange(n.daten);
    raum.takt();
  }
  return raum.sim.pruefsumme();
}

// -------------------------------------------------------------- Messen

const lesen = new Float64Array(TAKTE).fill(Infinity);
const rechnen = new Float64Array(TAKTE).fill(Infinity);
const mitStoerungen = new Float64Array(TAKTE * DURCHGAENGE);
const hatSchnappschuss = new Uint8Array(TAKTE);
let bytes = 0;

function messe(durchgang: number): number {
  const raum = neuerRaum();
  const kanaele: Kanal[] = Array.from({ length: SPIELER }, (_, i) => {
    const kanal = raum.verbinde({ sende: (d) => (bytes += d.length), schliesse: () => {} });
    kanal.empfange(hallo(i));
    return kanal;
  });
  for (let t = 0; t < TAKTE; t++) {
    jetzt = t * TAKT_MS;
    const vorher = bytes;
    const ab = performance.now();
    for (const n of mitschnitt[t]!) kanaele[n.von]!.empfange(n.daten);
    const mitte = performance.now();
    raum.takt();
    const ende = performance.now();
    lesen[t] = Math.min(lesen[t]!, mitte - ab);
    rechnen[t] = Math.min(rechnen[t]!, ende - mitte);
    mitStoerungen[durchgang * TAKTE + t] = ende - ab;
    // Die Mitspielerliste allein ist kürzer.
    hatSchnappschuss[t] = bytes - vorher > SPIELER * 100 ? 1 : 0;
  }
  return raum.sim.pruefsumme();
}

const summe = spiele();
for (let d = 0; d < DURCHGAENGE; d++) {
  if (messe(d) === summe) continue;
  console.error('Die Durchgänge verliefen verschieden, die Messung taugt nichts.');
  process.exit(1);
}

const deutsch = (x: number, stellen: number): string => x.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
function zeile(titel: string, werte: Float64Array): void {
  const w = werte.toSorted();
  const mittel = w.reduce((a, b) => a + b, 0) / w.length;
  const anteil = (q: number): number => w[Math.floor((w.length - 1) * q)]!;
  console.log(titel.padEnd(34) + [mittel, anteil(0.5), anteil(0.99), anteil(0.999), anteil(1)].map((x) => deutsch(x, 3).padStart(10)).join(''));
}

const gesamt = lesen.map((x, i) => x + rechnen[i]!);
const mittel = mitStoerungen.reduce((a, b) => a + b, 0) / mitStoerungen.length;
const nachrichten = mitschnitt.reduce((n, m) => n + m.length, 0);
console.log(`${SPIELER} Spieler, ${deutsch(TAKTE, 0)} Takte (${deutsch(TAKTE / 60, 0)} s Spielzeit), ${deutsch(nachrichten, 0)} Nachrichten gelesen, ${deutsch(bytes / DURCHGAENGE / (TAKTE / 60) / 1024, 1)} KiB/s geschrieben`);
console.log(`${'ms je Takt'.padEnd(34)}${['Mittel', '50 %', '99 %', '99,9 %', 'Maximum'].map((x) => x.padStart(10)).join('')}`);
zeile('Nachrichten lesen', lesen);
zeile('Takt ohne Schnappschüsse', rechnen.filter((_, t) => hatSchnappschuss[t] === 0));
zeile('Takt mit Schnappschüssen', rechnen.filter((_, t) => hatSchnappschuss[t] === 1));
zeile('Alles zusammen', gesamt);
zeile('Alles zusammen, mit Störungen', mitStoerungen);
console.log(`Ein Takt dauert 16,7 ms. Davon rechnet der Server im Mittel ${deutsch((mittel / TAKT_MS) * 100, 1)} %. Der erste Raum kalt angelegt: ${deutsch(anlegen, 1)} ms.`);
