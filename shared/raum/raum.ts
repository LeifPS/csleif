import { neueDaten, uebernimmDaten } from '../daten/daten.ts';
import { ladeKarte } from '../karten/index.ts';
import { klemme } from '../mathe/mathe.ts';
import { schreibeEreignis } from '../netz/ereignisnetz.ts';
import {
  C_AKTION,
  C_DATEN,
  C_EINGABE,
  C_HALLO,
  PROTOKOLL,
  S_ABLEHNUNG,
  S_DATEN,
  S_SCHNAPPSCHUSS,
  X_DINGE,
  X_STAND,
  X_WELT,
  liesEingabe,
  liesHallo,
  saeubereName,
  schreibeAnderen,
  schreibeMitspieler,
  schreibeSpieler,
  schreibeWillkommen,
  type Mitspieler,
} from '../netz/nachrichten.ts';
import { Leser, NachrichtenFehler, Schreiber } from '../netz/puffer.ts';
import { T_DUCKEN, kopiereBefehl, leererBefehl, type Befehl } from '../sim/befehl.ts';
import { TAKT_RATE } from '../sim/bewegung.ts';
import type { Ereignis } from '../sim/ereignisse.ts';
import { schreibeDing } from '../sim/dinge.ts';
import { neuerModus } from '../sim/modi/index.ts';
import type { MatchOptionen } from '../sim/modi/match.ts';
import { Simulation, type ModusId } from '../sim/simulation.ts';
import { Spieler } from '../sim/spieler.ts';

/** Weg zu einem Client. Ob dahinter ein Web Worker, ein WebSocket oder ein Test steckt, weiß der Raum nicht. */
export interface Leitung {
  sende(daten: Uint8Array<ArrayBuffer>): void;
  schliesse(grund: string): void;
}

export interface RaumOptionen {
  karte: string;
  modus: ModusId;
  seed: number;
  /** Takte zwischen zwei Schnappschüssen: offline 1, online 2. */
  abstand: number;
  /** Erlaubt das Verstellen der Spielwerte im laufenden Spiel. Nur für allein genutzte Räume. */
  entwickler: boolean;
  /** Uhr in ms. Bestimmt nur Laufzeiten und das Nachholen von Takten, nie den Spielverlauf. */
  uhr: () => number;
  /** Erzeugt eine nicht erratbare Kennung für den Wiedereinstieg. */
  neueMarke: () => string;
  plaetze?: number;
  match?: Partial<MatchOptionen>;
}

const RING = 64;
/** So viele Takte darf ein Client höchstens vorausschicken. */
const MAX_VORAUS = 40;
/** Nach so vielen fehlenden Takten bleibt die Figur stehen. */
const STILL_NACH = 15;

/** Eine Verbindung zum Raum. Der Host reicht Nachrichten hinein und meldet das Ende. */
export class Kanal {
  readonly leitung: Leitung;
  private readonly raum: Raum;
  spieler: Spieler | null = null;
  marke = '';
  offen = true;

  private readonly ring: (Befehl | null)[] = new Array<Befehl | null>(RING).fill(null);
  neuesteNr = 0;
  private readonly letzter = leererBefehl();
  private readonly arbeit = leererBefehl();
  private fehlt = 0;
  /** Klick oder Waffenwahl aus einem zu spät gekommenen Befehl, gilt im nächsten Takt. */
  private readonly nachzuegler = leererBefehl();
  private hatNachzuegler = false;

  stempel = 0;
  stempelAb = 0;
  laufzeit = 0;

  /** Zuletzt übertragene Stände, damit nur Änderungen über die Leitung gehen. */
  readonly bekannt = new Spieler(0);
  bekannterStand: Uint8Array = new Uint8Array(0);
  bekannteWelt: Uint8Array = new Uint8Array(0);
  /** Übertragene Fassung je Ding. */
  readonly bekannteDinge = new Map<number, number>();
  readonly ereignisse = new Schreiber(256);
  anzahlEreignisse = 0;

  constructor(raum: Raum, leitung: Leitung) {
    this.raum = raum;
    this.leitung = leitung;
  }

  empfange(daten: Uint8Array): void {
    if (!this.offen) return;
    try {
      this.raum.verarbeite(this, new Leser(daten));
    } catch (f) {
      if (!(f instanceof NachrichtenFehler)) throw f;
      this.raum.weiseAb(this, 'Die Verbindung hat unlesbare Daten geschickt.');
    }
  }

  geschlossen(): void {
    if (!this.offen) return;
    this.offen = false;
    this.raum.trenne(this);
  }

  nimmBefehl(b: Befehl, takt: number): void {
    // Auch was zu weit voraus ist, zählt für die Rückmeldung. Sonst erfährt der Client nie, dass seine Uhr vorgeht.
    this.neuesteNr = b.nr;
    if (b.nr > takt + MAX_VORAUS) return;
    if (b.nr < takt) {
      // Zu spät: Bewegung ist verloren, Klicks und Waffenwahl nicht.
      if (b.klick || b.platz > 0) {
        const alt = this.nachzuegler;
        const klick = b.klick || (this.hatNachzuegler && alt.klick);
        const platz = b.platz > 0 ? b.platz : this.hatNachzuegler ? alt.platz : 0;
        if (b.klick || !this.hatNachzuegler) kopiereBefehl(b, alt);
        alt.klick = klick;
        alt.platz = platz;
        this.hatNachzuegler = true;
      }
      return;
    }
    this.ring[b.nr % RING] = b;
  }

  /** Eingabe für einen Takt. Fehlt sie, gilt die letzte ohne neue Klicks weiter. Vor der ersten Eingabe: nichts. */
  befehlFuer(takt: number): Befehl | null {
    if (this.neuesteNr === 0) return null;
    const da = this.ring[takt % RING];
    const b = this.arbeit;
    if (da !== null && da !== undefined && da.nr === takt) {
      kopiereBefehl(da, b);
      this.ring[takt % RING] = null;
      this.fehlt = 0;
    } else {
      this.fehlt++;
      kopiereBefehl(this.letzter, b);
      b.nr = takt;
      b.klick = false;
      b.platz = 0;
      b.kapsel = 0;
      b.sichtTakt = this.letzter.sichtTakt > 0 ? this.letzter.sichtTakt + 1 : 0;
      if (this.fehlt > STILL_NACH) b.tasten &= T_DUCKEN;
    }
    kopiereBefehl(b, this.letzter);
    if (this.hatNachzuegler) {
      const n = this.nachzuegler;
      if (n.klick && !b.klick) {
        b.klick = true;
        b.klickAnteil = 0;
        b.klickGier = n.klickGier;
        b.klickNeigung = n.klickNeigung;
        if (n.sichtTakt > 0) b.sichtTakt = n.sichtTakt;
      }
      if (n.platz > 0 && b.platz === 0) b.platz = n.platz;
      this.hatNachzuegler = false;
    }
    return b;
  }
}

/** Ein laufendes Spiel mit seinen Verbindungen. Läuft im Web Worker, im Durable Object und in Tests gleich. */
export class Raum {
  readonly sim: Simulation;
  readonly optionen: RaumOptionen;
  readonly kanaele: Kanal[] = [];
  private readonly befehle: (Befehl | null)[] = [];
  private readonly w = new Schreiber(2048);
  private readonly teil = new Schreiber(512);
  private bekannteMitspieler: Uint8Array = new Uint8Array(0);
  private faellig = -1;

  constructor(o: RaumOptionen) {
    this.optionen = o;
    this.sim = new Simulation({ karte: ladeKarte(o.karte), modus: neuerModus(o.modus, o.match), seed: o.seed, daten: neueDaten(), plaetze: o.plaetze ?? 16 });
  }

  verbinde(leitung: Leitung): Kanal {
    const k = new Kanal(this, leitung);
    this.kanaele.push(k);
    return k;
  }

  verarbeite(k: Kanal, r: Leser): void {
    const art = r.u8();
    if (k.spieler === null) {
      if (art !== C_HALLO) throw new NachrichtenFehler('Erwartet wurde eine Begrüßung');
      const h = liesHallo(r);
      if (h.protokoll !== PROTOKOLL) {
        this.weiseAb(k, 'Deine Spielversion ist veraltet. Bitte lade die Seite neu.');
        return;
      }
      this.begruesse(k, saeubereName(h.name), h.marke, h.wunsch);
      return;
    }
    if (art === C_EINGABE) {
      const kopf = liesEingabe(r, (b) => k.nimmBefehl(b, this.sim.takt));
      k.stempel = kopf.stempel;
      k.laufzeit = kopf.laufzeit;
      k.stempelAb = this.optionen.uhr();
    } else if (art === C_AKTION) {
      const was = r.u8();
      const a = r.var();
      const b = r.var();
      this.sim.modus.aktion(this.sim, k.spieler, was, a, b);
    } else if (art === C_DATEN) {
      if (!this.optionen.entwickler) throw new NachrichtenFehler('Nicht erlaubt');
      this.setzeDaten(r.text(200_000));
    } else {
      throw new NachrichtenFehler(`Unbekannte Nachricht ${art}`);
    }
  }

  weiseAb(k: Kanal, grund: string): void {
    this.w.leeren();
    this.w.u8(S_ABLEHNUNG);
    this.w.text(grund);
    k.leitung.sende(this.w.fertig());
    k.geschlossen();
    k.leitung.schliesse(grund);
  }

  private begruesse(k: Kanal, name: string, marke: string, wunsch: number): void {
    // Wiedereinstieg: Die Marke gehört zu einem Platz, dessen Verbindung weg ist.
    const alt = marke === '' ? undefined : this.verwaist.get(marke);
    if (alt !== undefined) {
      this.verwaist.delete(marke);
      k.spieler = alt;
      k.marke = marke;
      if (name !== '') alt.name = name;
      this.sim.modus.kehrtZurueck?.(this.sim, alt);
    } else {
      const s = this.sim.modus.id === 'schiessstand' && this.sim.spieler.length >= (this.optionen.plaetze ?? 16) ? null : this.sim.modus.tritBei(this.sim, name === '' ? 'Gast' : name, wunsch);
      if (s === null) {
        this.weiseAb(k, 'Dieses Spiel ist voll.');
        return;
      }
      k.spieler = s;
      k.marke = this.optionen.neueMarke();
    }
    this.w.leeren();
    schreibeWillkommen(this.w, {
      protokoll: PROTOKOLL,
      nr: k.spieler.nr,
      karte: this.optionen.karte,
      modus: this.sim.modus.id,
      seed: this.sim.seed,
      takt: this.sim.takt,
      abstand: this.optionen.abstand,
      marke: k.marke,
      entwickler: this.optionen.entwickler,
    });
    k.leitung.sende(this.w.fertig());
    if (this.datenText !== '') this.sendeDaten(k);
    this.sendeMitspieler(true);
  }

  private readonly verwaist = new Map<string, Spieler>();

  trenne(k: Kanal): void {
    const i = this.kanaele.indexOf(k);
    if (i >= 0) this.kanaele.splice(i, 1);
    if (k.spieler !== null) {
      this.verwaist.set(k.marke, k.spieler);
      this.sim.modus.verlasse?.(this.sim, k.spieler);
    }
    this.sendeMitspieler(false);
  }

  private datenText = '';

  private setzeDaten(text: string): void {
    let neu: unknown;
    try {
      neu = JSON.parse(text);
    } catch {
      throw new NachrichtenFehler('Unlesbare Spielwerte');
    }
    uebernimmDaten(this.sim.daten, neu);
    this.datenText = JSON.stringify(this.sim.daten);
    for (const k of this.kanaele) if (k.spieler !== null) this.sendeDaten(k);
  }

  private sendeDaten(k: Kanal): void {
    this.w.leeren();
    this.w.u8(S_DATEN);
    this.w.text(this.datenText);
    k.leitung.sende(this.w.fertig());
  }

  /** Rechnet alle Takte, die bis `jetzt` fällig sind. Gibt zurück, in wie vielen ms der nächste fällig ist. */
  vorwaerts(jetzt: number): number {
    const dauer = 1000 / TAKT_RATE;
    if (this.faellig < 0) this.faellig = jetzt;
    let n = 0;
    while (this.faellig <= jetzt) {
      this.takt();
      this.faellig += dauer;
      if (++n >= 8) {
        // Nach einer langen Pause nicht minutenlang nachholen.
        if (this.faellig < jetzt - 200) this.faellig = jetzt + dauer;
        break;
      }
    }
    return Math.max(0, this.faellig - jetzt);
  }

  /** Rechnet genau einen Takt und verschickt, was fällig ist. */
  takt(): void {
    const t = this.sim.takt;
    for (let i = 0; i < this.sim.spieler.length; i++) this.befehle[i] = null;
    for (const k of this.kanaele) if (k.spieler !== null) this.befehle[k.spieler.nr] = k.befehlFuer(t);
    this.sim.schritt(this.befehle);
    for (const k of this.kanaele) {
      if (k.spieler === null) continue;
      for (const e of this.sim.ereignisse) {
        if (!this.bekommt(k.spieler, e)) continue;
        schreibeEreignis(k.ereignisse, e);
        k.anzahlEreignisse++;
      }
    }
    if (t % this.optionen.abstand === 0) for (const k of [...this.kanaele]) if (k.spieler !== null) this.sendeSchnappschuss(k, k.spieler, t);
    if (t % TAKT_RATE === 0) this.sendeMitspieler(false);
  }

  /** Eigene Schüsse zeigt der Client selbst sofort an, alles andere kommt vom Raum. */
  private bekommt(s: Spieler, e: Ereignis): boolean {
    if (e.art === 'schuss') return e.abgabe.schuetze !== s.nr;
    if (e.art === 'schritt' || e.art === 'sprung' || e.art === 'landung' || e.art === 'hand') return e.nr !== s.nr;
    if (e.art === 'funk') return this.sim.spieler[e.nr]!.team === s.team;
    return true;
  }

  private sendeSchnappschuss(k: Kanal, s: Spieler, takt: number): void {
    const w = this.w.leeren();
    w.u8(S_SCHNAPPSCHUSS);
    w.u32(takt);
    w.u16(k.stempel);
    w.u8(klemme(Math.round(this.optionen.uhr() - k.stempelAb), 0, 255));
    w.i8(k.neuesteNr === 0 ? -127 : klemme(k.neuesteNr - takt, -126, 127));
    w.u8(s.nr);
    schreibeSpieler(w, s, k.bekannt);
    const anzahlAb = w.laenge;
    w.u8(0);
    let n = 0;
    for (const a of this.sim.spieler) {
      if (a === s || !a.lebt) continue;
      schreibeAnderen(w, a, takt);
      n++;
    }
    w.setzeU8(anzahlAb, n);
    w.var(k.anzahlEreignisse);
    w.bytes(k.ereignisse.fertig());
    k.ereignisse.leeren();
    k.anzahlEreignisse = 0;

    const extraAb = w.laenge;
    w.u8(0);
    let extra = 0;
    this.teil.leeren();
    this.sim.modus.schreibeStand(this.sim, this.teil, s);
    const stand = this.teil.fertig();
    if (!gleicheBytes(stand, k.bekannterStand)) {
      k.bekannterStand = stand;
      extra |= X_STAND;
      w.var(stand.length);
      w.bytes(stand);
    }
    const welt = this.sim.welt.kaputt;
    if (!gleicheBytes(welt, k.bekannteWelt)) {
      k.bekannteWelt = welt.slice();
      extra |= X_WELT;
      schreibeBits(w, welt);
    }
    if (this.schreibeDinge(k, w)) extra |= X_DINGE;
    w.setzeU8(extraAb, extra);
    k.leitung.sende(w.fertig());
  }

  /** Neue und veränderte Dinge ganz, verschwundene nur mit ihrer Nummer. Schreibt nichts, wenn sich nichts geändert hat. */
  private schreibeDinge(k: Kanal, w: Schreiber): boolean {
    const da = k.bekannteDinge;
    const neu = this.sim.dinge.filter((d) => da.get(d.nr) !== d.rev);
    const weg: number[] = [];
    for (const nr of da.keys()) if (!this.sim.dinge.some((d) => d.nr === nr)) weg.push(nr);
    if (neu.length === 0 && weg.length === 0) return false;
    w.var(weg.length);
    for (const nr of weg) {
      w.var(nr);
      da.delete(nr);
    }
    w.var(neu.length);
    for (const d of neu) {
      schreibeDing(w, d);
      da.set(d.nr, d.rev);
    }
    return true;
  }

  private sendeMitspieler(alle: boolean): void {
    const liste: Mitspieler[] = this.sim.spieler.map((s) => {
      const k = this.kanaele.find((x) => x.spieler === s);
      return { nr: s.nr, name: s.name, team: s.team, istBot: s.istBot, verbunden: s.istBot || k !== undefined, ping: Math.round((k?.laufzeit ?? 0) / 5) * 5 };
    });
    this.w.leeren();
    schreibeMitspieler(this.w, liste);
    const neu = this.w.fertig();
    if (!alle && gleicheBytes(neu, this.bekannteMitspieler)) return;
    this.bekannteMitspieler = neu;
    for (const k of this.kanaele) if (k.spieler !== null) k.leitung.sende(neu.slice());
  }
}

function gleicheBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function schreibeBits(w: Schreiber, x: Uint8Array): void {
  w.var(x.length);
  for (let i = 0; i < x.length; i += 8) {
    let b = 0;
    for (let k = 0; k < 8 && i + k < x.length; k++) if (x[i + k] !== 0) b |= 1 << k;
    w.u8(b);
  }
}
