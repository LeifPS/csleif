import { DurableObject } from 'cloudflare:workers';
import { C_HALLO, PROTOKOLL, S_SCHNAPPSCHUSS, liesHallo } from '../shared/netz/nachrichten.ts';
import { Leser, NachrichtenFehler } from '../shared/netz/puffer.ts';
import { Raum, type Kanal } from '../shared/raum/raum.ts';
import { SPIELER_FELDER } from '../shared/sim/spieler.ts';
import { SCHLUSS } from './codes.ts';
import type { Env } from './index.ts';

/** So viele Menschen spielen höchstens gleichzeitig in einem Raum. */
const MAX_SPIELER = 10;
/** Plätze in der Simulation. Auch Übungsziele und Figuren, deren Spieler weg sind, belegen einen. */
const PLAETZE = 32;
/** So lange darf ein Client nach dem Verbinden bis zur Begrüßung brauchen, in ms. */
const HALLO_FRIST = 10_000;
/** Danach gilt eine stumme Verbindung als verlassen, in ms. Sonst liefe das Spiel für niemanden weiter und fräße das Tageskontingent. */
const STILLE_FRIST = 60_000;
const NACHSEHEN_ALLE = 5_000;
/** Ein Client schickt höchstens 30 Nachrichten je Sekunde, nach einem Hänger aber viele auf einmal. */
const NACHRICHTEN_VORRAT = 600;
const NACHRICHTEN_JE_S = 40;
/** Weit über der längsten erlaubten Nachricht (rund 500 Bytes). */
const MAX_BYTES = 4096;
/** Ab diesem Rückstau in Bytes fallen Schnappschüsse aus. Das sind rund zwei Sekunden Spiel. */
const MAX_STAU = 16_384;

/** Vermerk am Socket. Er übersteht als Einziges einen Neustart des Objekts. */
const IM_SPIEL = 'imSpiel';

interface Anschluss {
  /** Gibt es erst nach der Begrüßung. */
  kanal: Kanal | null;
  /** Zeitpunkt der letzten Nachricht. */
  zuletzt: number;
  /** So viele Nachrichten dürfen gerade noch kommen. */
  vorrat: number;
  /** Nummern der losen Dinge, von denen der Client weiß. */
  dinge: number[];
}

/**
 * Ein Raum: hält die WebSockets und die Uhr, alles andere macht `Raum`. Die Uhr läuft nur, solange jemand spielt.
 * Ist der letzte Socket zu, legt Cloudflare das Objekt nach etwa 10 s schlafen, und es kostet nichts mehr.
 */
export class SpielRaum extends DurableObject<Env> {
  private readonly anschluesse = new Map<WebSocket, Anschluss>();
  private raum: Raum | null = null;
  /** Marken, die in dieser Partie vergeben wurden. */
  private readonly marken = new Set<string>();
  private uhrLaeuft = false;
  private wache: number | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Nach einem Absturz oder einer neuen Fassung sind alle Sockets weg. Hat das Objekt nur geschlafen, sind sie noch da,
    // die Partie aber nicht mehr: Wer mittendrin war, soll sich neu verbinden und bekommt eine frische.
    for (const ws of ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      if (ws.deserializeAttachment() === IM_SPIEL) ws.close(SCHLUSS.neustart, 'Der Raum wurde neu gestartet.');
      else this.nimmAuf(ws);
    }
  }

  override fetch(): Response {
    const { 0: aussen, 1: innen } = new WebSocketPair();
    this.ctx.acceptWebSocket(innen);
    this.nimmAuf(innen);
    return new Response(null, { status: 101, webSocket: aussen });
  }

  override webSocketMessage(ws: WebSocket, nachricht: ArrayBuffer | string): void {
    const a = this.anschluesse.get(ws);
    // Nach unserem close() können noch Nachrichten unterwegs sein.
    if (a === undefined) return;
    const jetzt = performance.now();
    a.vorrat = Math.min(NACHRICHTEN_VORRAT, a.vorrat + ((jetzt - a.zuletzt) / 1000) * NACHRICHTEN_JE_S) - 1;
    a.zuletzt = jetzt;
    if (a.vorrat < 0) {
      this.trenne(ws, SCHLUSS.abgewiesen, 'Die Verbindung hat zu viele Nachrichten geschickt.');
      return;
    }
    try {
      if (typeof nachricht === 'string' || nachricht.byteLength > MAX_BYTES) throw new NachrichtenFehler('Falsche Art oder Länge');
      const daten = new Uint8Array(nachricht);
      if (a.kanal === null) this.begruesse(ws, a, daten);
      else a.kanal.empfange(daten);
    } catch (f) {
      if (f instanceof NachrichtenFehler) {
        this.trenne(ws, SCHLUSS.abgewiesen, 'Die Verbindung hat unlesbare Daten geschickt.');
      } else {
        console.error('Fehler beim Verarbeiten einer Nachricht', f);
        this.trenne(ws, SCHLUSS.stoerung, 'Im Raum ist ein Fehler aufgetreten.');
      }
    }
  }

  override webSocketClose(ws: WebSocket, code: number): void {
    this.vergiss(ws);
    // Die Laufzeit beantwortet das Schließen nicht selbst. Bei 1006 ist niemand mehr da, der die Antwort bekäme.
    if (code !== 1006) ws.close(1000);
  }

  override webSocketError(ws: WebSocket): void {
    this.vergiss(ws);
  }

  private nimmAuf(ws: WebSocket): void {
    this.anschluesse.set(ws, { kanal: null, zuletzt: performance.now(), vorrat: NACHRICHTEN_VORRAT, dinge: [] });
    this.wache ??= setInterval(() => this.siehNach(), NACHSEHEN_ALLE);
  }

  private begruesse(ws: WebSocket, a: Anschluss, daten: Uint8Array): void {
    const r = new Leser(daten);
    if (r.u8() !== C_HALLO) throw new NachrichtenFehler('Erwartet wurde eine Begrüßung');
    const { protokoll, marke } = liesHallo(r);
    if (protokoll < PROTOKOLL) {
      this.trenne(ws, SCHLUSS.veraltet, 'Deine Spielversion ist veraltet. Bitte lade die Seite neu.');
      return;
    }
    if (protokoll > PROTOKOLL) {
      // Ein bespielter Raum behält nach einer Veröffentlichung noch eine Weile das alte Programm. Neu laden hilft da nicht.
      this.trenne(ws, SCHLUSS.abgewiesen, 'In diesem Raum läuft noch eine ältere Spielversion. Bitte nimm einen anderen Raumcode.');
      return;
    }

    // Reißt die Leitung ab, merkt es der Client oft vor dem Server. Der Raum gibt einen Platz erst wieder her, wenn dessen alte Verbindung zu ist.
    if (marke !== '') {
      for (const [altes, b] of this.anschluesse) {
        if (b.kanal?.marke === marke) this.trenne(altes, SCHLUSS.ersetzt, 'Du spielst jetzt in einem anderen Fenster weiter.');
      }
    }

    // Ein verlassener Raum gehört nur noch denen, die gerade darin waren. Alle anderen fangen frisch an.
    if (this.raum === null || (this.raum.kanaele.length === 0 && !this.marken.has(marke))) this.raum = this.neuerRaum();
    const raum = this.raum;
    if (raum.kanaele.length >= MAX_SPIELER) {
      this.trenne(ws, SCHLUSS.abgewiesen, 'Dieses Spiel ist voll.');
      return;
    }

    const kanal = raum.verbinde({
      sende: (d) => {
        if (d[0] === S_SCHNAPPSCHUSS) {
          if (ws.bufferedAmount > MAX_STAU) {
            allesNeu(kanal, a.dinge);
            return;
          }
          a.dinge = [...kanal.bekannteDinge.keys()];
        }
        ws.send(d);
      },
      schliesse: (grund) => this.trenne(ws, SCHLUSS.abgewiesen, grund),
    });
    a.kanal = kanal;
    ws.serializeAttachment(IM_SPIEL);
    kanal.empfange(daten);
    if (!this.uhrLaeuft) this.rechne();
  }

  private neuerRaum(): Raum {
    this.marken.clear();
    return new Raum({
      karte: 'schiessstand',
      modus: 'schiessstand',
      seed: crypto.getRandomValues(new Int32Array(1))[0]!,
      abstand: 2,
      entwickler: false,
      uhr: () => performance.now(),
      neueMarke: () => {
        const marke = crypto.randomUUID();
        this.marken.add(marke);
        return marke;
      },
      plaetze: PLAETZE,
    });
  }

  /** Rechnet fällige Takte und stellt sich selbst auf den nächsten. Ohne Spieler bleibt die Uhr stehen. */
  private rechne(): void {
    const raum = this.raum;
    this.uhrLaeuft = raum !== null && raum.kanaele.length > 0;
    if (raum === null || !this.uhrLaeuft) return;
    try {
      const pause = raum.vorwaerts(performance.now());
      // Ein Zeitgeber je Takt statt setInterval(16): So beginnt jeder Takt pünktlich, statt bis zu 16 ms zu spät.
      setTimeout(() => this.rechne(), Math.ceil(pause));
    } catch (f) {
      this.uhrLaeuft = false;
      this.loeseAuf(f);
    }
  }

  /** Nach einem Fehler im Spiel: Alle Spieler müssen sich neu verbinden und bekommen einen frischen Raum. */
  private loeseAuf(fehler: unknown): void {
    console.error('Fehler im Spiel, der Raum wird aufgelöst', fehler);
    this.raum = null;
    for (const [ws, a] of this.anschluesse) {
      if (a.kanal === null) continue;
      // Der kaputte Raum soll vom Ende der Verbindungen nichts mehr mitbekommen.
      a.kanal = null;
      this.trenne(ws, SCHLUSS.stoerung, 'Im Raum ist ein Fehler aufgetreten.');
    }
  }

  private siehNach(): void {
    const jetzt = performance.now();
    for (const [ws, a] of this.anschluesse) {
      if (jetzt - a.zuletzt > (a.kanal === null ? HALLO_FRIST : STILLE_FRIST)) this.trenne(ws, SCHLUSS.still, 'Die Verbindung war zu lange still.');
    }
  }

  private trenne(ws: WebSocket, code: number, grund: string): void {
    // Erst abmelden, dann schließen: Nach close() wirft send().
    this.vergiss(ws);
    ws.close(code, kuerze(grund));
  }

  private vergiss(ws: WebSocket): void {
    const a = this.anschluesse.get(ws);
    if (a === undefined) return;
    this.anschluesse.delete(ws);
    if (this.anschluesse.size === 0) {
      // Solange ein Zeitgeber läuft, kann das Objekt nicht einschlafen.
      clearInterval(this.wache);
      this.wache = null;
    }
    try {
      a.kanal?.geschlossen();
    } catch (f) {
      // Hier darf nichts nach außen dringen, sonst schließt niemand mehr den Socket, und der Client wartet ewig.
      this.loeseAuf(f);
    }
  }
}

/**
 * Der Raum schickt nur Änderungen. Ist ein Schnappschuss ausgefallen, muss im nächsten alles stehen. Bekommt `Kanal` ein
 * weiteres `bekannt…`-Feld, gehört es auch hierher.
 */
function allesNeu(k: Kanal, dinge: number[]): void {
  const bekannt = k.bekannt as unknown as Record<string, unknown>;
  for (const [feld] of SPIELER_FELDER) bekannt[feld] = undefined;
  k.bekannterStand = new Uint8Array(0);
  k.bekannteWelt = new Uint8Array(0);
  // Auch was in der Lücke verschwunden ist: Von selbst meldet der Raum es kein zweites Mal.
  for (const nr of [...dinge, ...k.bekannteDinge.keys()]) k.bekannteDinge.set(nr, -1);
}

/** Längere Gründe als 123 Bytes lehnt close() ab. */
function kuerze(grund: string): string {
  return new TextDecoder().decode(new TextEncoder().encode(grund).subarray(0, 123), { stream: true });
}
