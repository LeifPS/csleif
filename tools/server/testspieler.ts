import { waffenNr } from '../../shared/daten/daten.ts';
import { Zufall } from '../../shared/mathe/zufall.ts';
import { Klient, type EingabeQuelle } from '../../shared/netz/klient.ts';
import { S_SCHNAPPSCHUSS } from '../../shared/netz/nachrichten.ts';
import { T_DUCKEN, T_FEUER, T_LINKS, T_NACHLADEN, T_RECHTS, T_SCHLEICHEN, T_SPRUNG, T_VOR, T_ZURUECK, type Befehl } from '../../shared/sim/befehl.ts';
import { AS_WAFFE } from '../../shared/sim/modi/schiessstand.ts';

const RICHTUNGEN = [T_VOR, T_ZURUECK, T_LINKS, T_RECHTS];
const WAFFEN = ['lux', 'ampere', 'ohm', 'candela'].map(waffenNr);

/** Laufen, springen, ducken, umsehen und schießen nach Zufall. Der Blick bewegt sich in jedem Takt, das ist der teuerste Fall für die Leitung. */
export function zufallsEingabe(seed: number): EingabeQuelle {
  const z = new Zufall(seed);
  let tasten = 0;
  let gier = 0;
  let neigung = 0;
  return {
    baue(b: Befehl): void {
      if (z.wahr(0.05)) {
        tasten = 0;
        for (const t of RICHTUNGEN) if (z.wahr(0.4)) tasten |= t;
        if (z.wahr(0.15)) tasten |= T_DUCKEN;
        if (z.wahr(0.15)) tasten |= T_SCHLEICHEN;
        if (z.wahr(0.3)) tasten |= T_FEUER;
      }
      b.tasten = tasten;
      if (z.wahr(0.02)) b.tasten |= T_SPRUNG;
      if (z.wahr(0.01)) b.tasten |= T_NACHLADEN;
      if (z.wahr(0.005)) b.platz = z.ganzBis(1, 3);
      gier += z.glocke() * 0.05;
      neigung = Math.max(-1, Math.min(1, neigung + z.glocke() * 0.02));
      b.gier = gier;
      b.neigung = neigung;
      if ((tasten & T_FEUER) !== 0 && z.wahr(0.1)) {
        b.klick = true;
        b.klickAnteil = z.f();
        b.klickGier = gier;
        b.klickNeigung = neigung;
      }
    },
  };
}

/** Zufälliger Raumcode, damit sich zwei Läufe nicht in die Quere kommen. */
export function zufallsCode(): string {
  const zeichen = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => zeichen[x % zeichen.length]).join('');
}

export function raumAdresse(server: string, code: string): URL {
  const url = new URL(`/ws/${code}`, server);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url;
}

/**
 * Ein Spieler ohne Bild und Ton über eine echte Verbindung. Für jede Verbindung ein neues Objekt anlegen: Der Zustand
 * in `Klient` gehört zu genau einem Kanal des Raums.
 */
export class Testspieler {
  readonly klient: Klient;
  readonly ws: WebSocket;
  /** Ankunft der Schnappschüsse und Abgang der eigenen Nachrichten, in ms. */
  readonly angekommen: number[] = [];
  readonly geschickt: number[] = [];
  readonly abgelehnt: string[] = [];
  ende: { code: number; grund: string } | null = null;
  private readonly eingabe: EingabeQuelle;
  private readonly z: Zufall;

  constructor(adresse: URL, name: string, seed: number, marke = '') {
    this.eingabe = zufallsEingabe(seed);
    this.z = new Zufall(seed);
    // Node schickt von sich aus keine Herkunft, der Server verlangt aber eine.
    const herkunft = `${adresse.protocol === 'wss:' ? 'https' : 'http'}://${adresse.host}`;
    const ws = new WebSocket(adresse, { headers: { origin: herkunft } });
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.klient = new Klient({
      sende: (d) => {
        if (ws.readyState !== WebSocket.OPEN) return;
        this.geschickt.push(performance.now());
        ws.send(d);
      },
      folgen: { abgelehnt: (grund) => this.abgelehnt.push(grund) },
      nachrichtenJeSekunde: 30,
    });
    ws.onopen = () => this.klient.begruesse(name, marke);
    ws.onmessage = (e) => {
      const daten = new Uint8Array(e.data as ArrayBuffer);
      const jetzt = performance.now();
      if (daten[0] === S_SCHNAPPSCHUSS) this.angekommen.push(jetzt);
      this.klient.empfange(daten, jetzt);
    };
    ws.onclose = (e) => (this.ende = { code: e.code, grund: e.reason });
  }

  /** Muss laufend aufgerufen werden, wie ein Bild im Spiel. */
  bild(): void {
    if (this.ende !== null || this.klient.willkommen === null) return;
    const jetzt = performance.now();
    this.klient.bild(jetzt, this.eingabe);
    this.klient.holeEreignisse(jetzt);
    if (this.z.wahr(0.0005)) this.klient.aktion(AS_WAFFE, this.z.wahl(WAFFEN));
  }
}
