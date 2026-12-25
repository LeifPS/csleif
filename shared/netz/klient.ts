import { liesDing, rechneDing, type Ding } from '../sim/dinge.ts';
import { einsatzArt } from '../sim/einsatz.ts';
import { neueDaten, uebernimmDaten, type Daten, type WaffenDaten } from '../daten/daten.ts';
import { ladeKarte } from '../karten/index.ts';
import type { Karte } from '../karten/karte.ts';
import { klemme, mix, winkelDiff } from '../mathe/mathe.ts';
import type { SchussAbgabe } from '../sim/ballistik.ts';
import { kopiereBefehl, leererBefehl, type Befehl } from '../sim/befehl.ts';
import { TAKT_RATE, neueFolgen, type BewegungsUmgebung, type Nachbar } from '../sim/bewegung.ts';
import type { Ereignis } from '../sim/ereignisse.ts';
import type { HandUmgebung } from '../sim/handhabung.ts';
import { istModus, liesStand, type ModusStand } from '../sim/modi/index.ts';
import { rechneSpieler, type ModusId } from '../sim/simulation.ts';
import { SPIELER_FELDER, Spieler, kopiereSpieler } from '../sim/spieler.ts';
import { Welt } from '../welt/welt.ts';
import { liesEreignis } from './ereignisnetz.ts';
import {
  C_AKTION,
  C_DATEN,
  MAX_BEFEHLE,
  PROTOKOLL,
  S_ABLEHNUNG,
  S_DATEN,
  S_MITSPIELER,
  S_SCHNAPPSCHUSS,
  S_WILLKOMMEN,
  X_DINGE,
  X_STAND,
  X_WELT,
  liesAnderen,
  liesMitspieler,
  liesSpieler,
  liesWillkommen,
  rundeBefehl,
  schreibeEingabe,
  schreibeHallo,
  type AndererZustand,
  type Mitspieler,
  type Willkommen,
} from './nachrichten.ts';
import { Leser, Schreiber } from './puffer.ts';

const RING = 128;
const TAKTE_JE_MS = TAKT_RATE / 1000;

/** Was der Client an Eingaben für einen Takt beisteuert. */
export interface EingabeQuelle {
  /**
   * Füllt Tasten, Blick und Klick für den Takt `nr`. `beginn` ist die Uhrzeit in ms, zu der er anfing,
   * `dauer` seine Länge in ms. Der Anteil eines Klicks ist (Klickzeit - beginn) / dauer.
   */
  baue(b: Befehl, beginn: number, dauer: number): void;
}

/** Rückmeldungen der Vorhersage und des Raums. Alles davon ist nur Darstellung. */
export interface KlientFolgen {
  /** Eigener Schuss, sofort vorhergesagt. */
  eigenerSchuss?(w: WaffenDaten, a: SchussAbgabe): void;
  eigenerSchlag?(w: WaffenDaten, a: SchussAbgabe): void;
  eigenesHandGeraeusch?(art: number): void;
  eigeneBewegung?(art: 'schritt' | 'leiter' | 'sprung' | 'landung', staerke: number, s: Spieler): void;
  willkommen?(w: Willkommen): void;
  mitspieler?(liste: Mitspieler[]): void;
  abgelehnt?(grund: string): void;
  daten?(d: Daten): void;
}

interface AndererSchnappschuss {
  takt: number;
  da: boolean;
  z: AndererZustand;
}

/** Verlauf eines anderen Spielers für die weiche Anzeige zwischen zwei Schnappschüssen. */
class AndererVerlauf {
  readonly liste: AndererSchnappschuss[] = [];

  neu(takt: number, z: AndererZustand | null): void {
    const letzte = this.liste[this.liste.length - 1];
    if (z === null) {
      if (letzte !== undefined && letzte.da) this.liste.push({ takt, da: false, z: letzte.z });
    } else {
      this.liste.push({ takt, da: true, z });
    }
    while (this.liste.length > 40) this.liste.shift();
  }

  /** Zustand zu einem Anzeigetakt. Gibt false zurück, wenn der Spieler dann nicht zu sehen war. */
  hole(takt: number, aus: AndererZustand): boolean {
    const l = this.liste;
    let j = l.length - 1;
    if (j < 0) return false;
    while (j > 0 && l[j]!.takt > takt) j--;
    const a = l[j]!;
    if (a.takt > takt || !a.da) return false;
    const b = l[j + 1];
    if (b === undefined) {
      // Nichts Neueres da: höchstens 100 ms in Bewegungsrichtung weiterschieben.
      const dt = Math.min(takt - a.takt, 6) / TAKT_RATE;
      uebernimmZustand(a.z, aus);
      aus.x += a.z.vx * dt;
      aus.z += a.z.vz * dt;
      return true;
    }
    if (!b.da) {
      uebernimmZustand(a.z, aus);
      return true;
    }
    let f = klemme((takt - a.takt) / (b.takt - a.takt), 0, 1);
    if (Math.abs(a.z.x - b.z.x) + Math.abs(a.z.z - b.z.z) > 3) f = f < 0.5 ? 0 : 1;
    const p = a.z;
    const q = b.z;
    uebernimmZustand(f < 0.5 ? p : q, aus);
    aus.x = mix(p.x, q.x, f);
    aus.y = mix(p.y, q.y, f);
    aus.z = mix(p.z, q.z, f);
    aus.vx = mix(p.vx, q.vx, f);
    aus.vz = mix(p.vz, q.vz, f);
    aus.gier = p.gier + winkelDiff(p.gier, q.gier) * f;
    aus.neigung = mix(p.neigung, q.neigung, f);
    aus.duck = mix(p.duck, q.duck, f);
    aus.gangPhase = p.gangPhase + winkelDiff(p.gangPhase, q.gangPhase) * f;
    aus.gangStaerke = mix(p.gangStaerke, q.gangStaerke, f);
    if (p.hand === q.hand) aus.handAnteil = q.handAnteil >= p.handAnteil ? mix(p.handAnteil, q.handAnteil, f) : q.handAnteil;
    return true;
  }

  neuester(): AndererZustand | null {
    const l = this.liste[this.liste.length - 1];
    return l !== undefined && l.da ? l.z : null;
  }
}

function uebernimmZustand(von: AndererZustand, nach: AndererZustand): void {
  Object.assign(nach, von);
}

/** Ein Ding mit seinem Ort einen Takt vorher, damit es sich zwischen den Takten weich bewegt. */
export interface GezeigtesDing {
  d: Ding;
  takt: number;
  vx: number;
  vy: number;
  vz: number;
}

export function leererAnderer(): AndererZustand {
  return { x: 0, y: 0, z: 0, vx: 0, vz: 0, gier: 0, neigung: 0, duck: 0, amBoden: true, gangPhase: 0, gangStaerke: 0, waffe: 255, hand: 0, handAnteil: 0, leiter: false, zoom: false, ueberlader: false };
}

/**
 * Die Seite des Spielers: rechnet die eigene Figur sofort voraus, gleicht sie mit dem Raum ab und zeigt die anderen
 * leicht verzögert und dafür weich. Kennt weder DOM noch Three.js und läuft deshalb auch in Tests.
 */
export class Klient {
  private readonly sende: (daten: Uint8Array<ArrayBuffer>) => void;
  readonly folgen: KlientFolgen;
  /** Höchstens so viele Eingabe-Nachrichten je Sekunde. Offline darf jeder Takt einzeln raus. */
  readonly nachrichtenJeSekunde: number;

  willkommen: Willkommen | null = null;
  karte: Karte | null = null;
  modus: ModusId = 'schiessstand';
  daten: Daten = neueDaten();
  welt: Welt | null = null;
  stand: ModusStand | null = null;
  mitspieler: Mitspieler[] = [];

  /** Eigene Figur nach dem letzten vorausgerechneten Takt. */
  readonly ich = new Spieler(0);
  /** Zustand der eigenen Figur laut Raum. */
  private readonly vomRaum = new Spieler(0);
  private hatZustand = false;
  private readonly verlauf: Spieler[] = [];
  private readonly befehle: Befehl[] = [];
  /** Nächster Takt, für den ein Befehl entsteht. */
  naechste = 0;
  private ungesendet = 0;
  private letzteSendung = -1e9;

  /** Uhr der eigenen Befehle: Takt = (jetzt - uhrNull) * TAKTE_JE_MS. */
  private uhrNull = 0;
  private uhrLaeuft = false;
  private uhrEinschwingen = 0;
  private uhrPause = 0;
  private vorlaufMin = Infinity;
  private vorlaufMessungen = 0;

  /** Uhr der Anzeige der anderen. */
  private anzeigeVersatz = 0;
  private anzeigeSchwankung = 0;
  private anzeigeGestellt = false;
  private letzterAnzeigeTakt = 0;
  letzterSchnappschuss = -1;

  /** Sichtbarer Restfehler nach einer Korrektur, klingt schnell ab. */
  fehlerX = 0;
  fehlerY = 0;
  fehlerZ = 0;
  private fehlerZeit = 0;

  readonly andere = new Map<number, AndererVerlauf>();
  /** Lose Dinge. Flugbahnen rechnet der Client mit derselben Physik weiter wie der Raum. */
  readonly dinge = new Map<number, GezeigtesDing>();
  private wartend: { e: Ereignis; takt: number }[] = [];

  laufzeit = 0;
  /** Wie oft der Raum eine andere Position errechnet hat als wir. */
  korrekturen = 0;
  empfangeneBytes = 0;
  gesendeteBytes = 0;

  private readonly w = new Schreiber(512);
  private readonly nachbarn: Nachbar[] = [];
  private hand: HandUmgebung | null = null;
  private bewegung: BewegungsUmgebung | null = null;
  private readonly bewegungsFolgen = neueFolgen();
  private still = false;

  constructor(o: { sende: (daten: Uint8Array<ArrayBuffer>) => void; folgen: KlientFolgen; nachrichtenJeSekunde: number }) {
    this.sende = o.sende;
    this.folgen = o.folgen;
    this.nachrichtenJeSekunde = o.nachrichtenJeSekunde;
    for (let i = 0; i < RING; i++) {
      this.verlauf.push(new Spieler(0));
      this.befehle.push(leererBefehl());
    }
  }

  private schicke(): void {
    const n = this.w.fertig();
    this.gesendeteBytes += n.length;
    this.sende(n);
  }

  begruesse(name: string, marke = '', wunsch = 0): void {
    this.w.leeren();
    schreibeHallo(this.w, { protokoll: PROTOKOLL, name, marke, wunsch });
    this.schicke();
  }

  aktion(art: number, a = 0, b = 0): void {
    this.w.leeren();
    this.w.u8(C_AKTION);
    this.w.u8(art);
    this.w.var(a);
    this.w.var(b);
    this.schicke();
  }

  /** Verstellte Spielwerte an den Raum schicken. Er verteilt sie an alle, auch zurück an uns. */
  schickeDaten(d: Daten): void {
    this.w.leeren();
    this.w.u8(C_DATEN);
    this.w.text(JSON.stringify(d));
    this.schicke();
  }

  // -------------------------------------------------------------- Empfang

  empfange(daten: Uint8Array, jetzt: number): void {
    this.empfangeneBytes += daten.length;
    const r = new Leser(daten);
    const art = r.u8();
    if (art === S_SCHNAPPSCHUSS) this.liesSchnappschuss(r, jetzt);
    else if (art === S_WILLKOMMEN) this.beginne(liesWillkommen(r));
    else if (art === S_MITSPIELER) {
      this.mitspieler = liesMitspieler(r);
      this.folgen.mitspieler?.(this.mitspieler);
    } else if (art === S_DATEN) {
      uebernimmDaten(this.daten, JSON.parse(r.text(1_000_000)));
      this.folgen.daten?.(this.daten);
    } else if (art === S_ABLEHNUNG) this.folgen.abgelehnt?.(r.text());
  }

  private beginne(d: Willkommen): void {
    if (!istModus(d.modus)) throw new Error(`Unbekannter Modus ${d.modus}`);
    this.willkommen = d;
    this.modus = d.modus;
    this.karte = ladeKarte(d.karte);
    this.daten = neueDaten();
    const welt = new Welt(this.karte.bloecke, [], this.karte.glas.length);
    this.welt = welt;
    this.stand = null;
    this.hatZustand = false;
    this.uhrLaeuft = false;
    this.anzeigeGestellt = false;
    this.letzterSchnappschuss = -1;
    this.andere.clear();
    this.wartend = [];
    this.dinge.clear();
    this.bewegung = { welt, daten: this.daten, leitern: this.karte.leitern, nachbarn: this.nachbarn };
    this.hand = {
      daten: this.daten,
      takt: 0,
      seed: d.seed,
      schuss: (_s, w, a) => {
        if (!this.still) this.folgen.eigenerSchuss?.(w, a);
      },
      nahkampf: (_s, w, a) => {
        if (!this.still) this.folgen.eigenerSchlag?.(w, a);
      },
      handGeraeusch: (_s, art) => {
        if (!this.still) this.folgen.eigenesHandGeraeusch?.(art);
      },
      einsatz: (s) => (this.stand?.modus === 'match' ? einsatzArt(this.karte!, this.stand, s, this.daten.regeln.entladenReichweite) : 0),
    };
    // Abgelegtes verschwindet sofort aus der Hand, das Ding in der Welt schickt dann der Raum.
    if (d.modus === 'match') this.hand.ablegen = () => {};
    this.folgen.willkommen?.(d);
  }

  private liesSchnappschuss(r: Leser, jetzt: number): void {
    const welt = this.welt;
    if (this.willkommen === null || welt === null) return;
    const takt = r.u32();
    const stempel = r.u16();
    const wartezeit = r.u8();
    const vorlauf = r.i8();
    r.u8();
    liesSpieler(r, this.vomRaum);
    const gesehen = new Set<number>();
    const anzahl = r.u8();
    for (let i = 0; i < anzahl; i++) {
      const { nr, zustand } = liesAnderen(r);
      gesehen.add(nr);
      let v = this.andere.get(nr);
      if (v === undefined) {
        v = new AndererVerlauf();
        this.andere.set(nr, v);
      }
      v.neu(takt, zustand);
    }
    for (const [nr, v] of this.andere) if (!gesehen.has(nr)) v.neu(takt, null);
    const ereignisse = r.var();
    for (let i = 0; i < ereignisse; i++) this.wartend.push({ e: liesEreignis(r), takt });
    const extra = r.u8();
    if (extra & X_STAND) {
      const n = r.var();
      this.stand = liesStand(this.modus, new Leser(r.bytes(n)));
    }
    if (extra & X_WELT) {
      const n = r.var();
      for (let i = 0; i < n; i += 8) {
        const b = r.u8();
        for (let k = 0; k < 8 && i + k < n; k++) welt.kaputt[i + k] = (b >> k) & 1;
      }
    }

    if (extra & X_DINGE) {
      for (let n = r.var(); n > 0; n--) this.dinge.delete(r.var());
      for (let n = r.var(); n > 0; n--) {
        const d = liesDing(r);
        this.dinge.set(d.nr, { d, takt, vx: d.x, vy: d.y, vz: d.z });
      }
    }

    this.letzterSchnappschuss = takt;
    if (vorlauf > -127) {
      const l = ((Math.floor(jetzt) & 0xffff) - stempel + 0x10000) & 0xffff;
      if (l < 5000) {
        const echt = Math.max(0, l - wartezeit);
        this.laufzeit = this.laufzeit === 0 ? echt : this.laufzeit + (echt - this.laufzeit) * 0.1;
      }
    }
    this.stelleAnzeige(takt, jetzt);
    this.stelleUhr(takt, vorlauf, jetzt);
    this.gleicheAb(takt, jetzt);
  }

  /** Verfolgt, wann Schnappschüsse ankommen, und legt den Abstand der Anzeige so knapp wie möglich fest. */
  private stelleAnzeige(takt: number, jetzt: number): void {
    const versatz = takt - jetzt * TAKTE_JE_MS;
    if (!this.anzeigeGestellt || Math.abs(versatz - this.anzeigeVersatz) > 30) {
      this.anzeigeVersatz = versatz;
      this.anzeigeSchwankung = 0.5;
      this.anzeigeGestellt = true;
      this.letzterAnzeigeTakt = takt - this.willkommen!.abstand * 2;
      return;
    }
    const ab = versatz - this.anzeigeVersatz;
    this.anzeigeVersatz += ab * 0.05;
    this.anzeigeSchwankung += (Math.abs(ab) - this.anzeigeSchwankung) * 0.05;
  }

  /** Takt, zu dem die anderen Spieler gerade angezeigt werden. Läuft nie rückwärts. */
  anzeigeTakt(jetzt: number): number {
    if (!this.anzeigeGestellt) return 0;
    const abstand = this.willkommen!.abstand;
    const puffer = abstand * 1.5 + klemme(this.anzeigeSchwankung * 2.5, 0.3, 8);
    const ziel = jetzt * TAKTE_JE_MS + this.anzeigeVersatz - puffer;
    return Math.max(this.letzterAnzeigeTakt, ziel);
  }

  /** Regelt die eigene Uhr so, dass Befehle knapp vor ihrem Takt beim Raum sind. */
  private stelleUhr(takt: number, vorlauf: number, jetzt: number): void {
    if (!this.uhrLaeuft) {
      this.stelleBefehlsTakt(takt + 3, jetzt);
      this.naechste = Math.floor(takt + 3);
      this.ungesendet = this.naechste;
      this.uhrLaeuft = true;
      this.uhrEinschwingen = 30;
      this.uhrPause = 0;
      this.vorlaufMin = Infinity;
      this.vorlaufMessungen = 0;
      return;
    }
    // Solange noch kein Befehl angekommen ist, sagt der Vorlauf nichts aus. Nach einem Eingriff warten, bis er wirkt.
    if (vorlauf <= -127) return;
    if (this.uhrPause > 0) {
      this.uhrPause--;
      return;
    }
    this.vorlaufMin = Math.min(this.vorlaufMin, vorlauf);
    this.vorlaufMessungen++;
    const fenster = this.uhrEinschwingen > 0 ? 6 : Math.round(60 / this.willkommen!.abstand);
    if (this.vorlaufMessungen < fenster) return;
    const ziel = 1;
    const fehlt = ziel - this.vorlaufMin;
    this.vorlaufMin = Infinity;
    this.vorlaufMessungen = 0;
    if (this.uhrEinschwingen > 0) this.uhrEinschwingen--;
    if (fehlt === 0) return;
    const heftig = Math.abs(fehlt) > 10 || (this.uhrEinschwingen > 0 && Math.abs(fehlt) > 1);
    // Nach oben schnell nachregeln (sonst gehen Eingaben verloren), nach unten in Ruhe.
    const schritt = heftig ? fehlt : fehlt > 0 ? Math.min(1, fehlt) * 0.6 : Math.max(-1, fehlt) * 0.25;
    this.uhrNull -= schritt / TAKTE_JE_MS;
    if (fehlt < -10) {
      // Der Raum stand still, wir nicht. Statt zu warten, bis er uns einholt, fangen wir bei seinem Stand neu an.
      this.naechste = Math.max(takt + 1, Math.floor(this.befehlsTakt(jetzt)));
      this.ungesendet = this.naechste;
      kopiereSpieler(this.vomRaum, this.ich);
      kopiereSpieler(this.vomRaum, this.verlauf[takt % RING]!);
      for (const b of this.befehle) b.nr = -1;
    }
    this.uhrPause = Math.ceil((this.laufzeit * TAKTE_JE_MS) / this.willkommen!.abstand) + 1;
  }

  private stelleBefehlsTakt(takt: number, jetzt: number): void {
    this.uhrNull = jetzt - takt / TAKTE_JE_MS;
  }

  /** Nach einer Pause des Raums: Die Uhren machen da weiter, wo sie standen. */
  verschiebeUhr(ms: number): void {
    this.uhrNull += ms;
    this.anzeigeVersatz -= ms * TAKTE_JE_MS;
    this.fehlerZeit += ms;
    this.letzteSendung += ms;
  }

  /** Befehlstakt (mit Bruchteil) zu einer Uhrzeit in ms. */
  befehlsTakt(jetzt: number): number {
    return (jetzt - this.uhrNull) * TAKTE_JE_MS;
  }

  /** Vergleicht die Vorhersage mit dem Raum und rechnet bei Abweichung alle offenen Befehle neu. */
  private gleicheAb(takt: number, jetzt: number): void {
    const s = this.ich;
    if (!this.hatZustand || takt >= this.naechste) {
      // Erster Stand, oder der Raum ist weiter als wir: übernehmen.
      kopiereSpieler(this.vomRaum, s);
      // Wer in ein laufendes Spiel kommt, hat den eigenen Auftritt verpasst und braucht trotzdem die Blickrichtung.
      if (!this.hatZustand) this.wartend.push({ e: { art: 'auftritt', nr: this.willkommen!.nr, gier: s.gier }, takt });
      this.hatZustand = true;
      if (takt >= this.naechste) {
        this.naechste = takt + 1;
        this.ungesendet = Math.max(this.ungesendet, this.naechste);
        // Hängt die Uhr dauerhaft hinterher (Pause, Aussetzer), entstünde nie wieder ein Befehl, der sie nachstellt.
        if (this.befehlsTakt(jetzt) < takt + 1) {
          this.stelleBefehlsTakt(takt + 3, jetzt);
          this.uhrEinschwingen = 30;
          this.uhrPause = 0;
          this.vorlaufMin = Infinity;
          this.vorlaufMessungen = 0;
        }
      }
      kopiereSpieler(s, this.verlauf[takt % RING]!);
      return;
    }
    const damals = this.verlauf[takt % RING]!;
    if (gleich(damals, this.vomRaum)) return;
    if (Math.abs(damals.x - this.vomRaum.x) + Math.abs(damals.y - this.vomRaum.y) + Math.abs(damals.z - this.vomRaum.z) > 0.002) this.korrekturen++;
    const altX = s.x;
    const altY = s.y;
    const altZ = s.z;
    const lebteVorher = s.lebt;
    kopiereSpieler(this.vomRaum, s);
    kopiereSpieler(s, damals);
    this.still = true;
    for (let nr = takt + 1; nr < this.naechste; nr++) {
      const b = this.befehle[nr % RING]!;
      if (b.nr === nr) this.rechne(b);
      kopiereSpieler(s, this.verlauf[nr % RING]!);
    }
    this.still = false;
    const dx = altX - s.x;
    const dy = altY - s.y;
    const dz = altZ - s.z;
    if (lebteVorher && dx * dx + dy * dy + dz * dz < 4) {
      this.fehlerX += dx;
      this.fehlerY += dy;
      this.fehlerZ += dz;
    } else {
      this.fehlerX = 0;
      this.fehlerY = 0;
      this.fehlerZ = 0;
    }
  }

  private rechne(b: Befehl): void {
    const s = this.ich;
    const hand = this.hand!;
    hand.takt = b.nr;
    if (!s.lebt) return;
    const f = this.bewegungsFolgen;
    rechneSpieler(s, b, hand, this.bewegung!, f);
    if (this.still) return;
    const g = this.folgen.eigeneBewegung;
    if (g === undefined) return;
    if (f.schritt) g('schritt', 1, s);
    if (f.leiterSchritt) g('leiter', 1, s);
    if (f.sprung) g('sprung', 1, s);
    if (f.landung > 0) g('landung', f.landung, s);
  }

  // -------------------------------------------------------------- Jeder Frame

  /**
   * Erzeugt alle Befehle, die bis `jetzt` fällig sind, rechnet sie voraus und verschickt sie.
   * Danach steht `ich` auf dem neuesten Takt, und `anteil` sagt, wie weit der nächste schon läuft.
   */
  bild(jetzt: number, quelle: EingabeQuelle): void {
    if (!this.uhrLaeuft || !this.hatZustand) return;
    const klingt = Math.min(0.1, Math.max(0, (jetzt - this.fehlerZeit) / 1000));
    this.fehlerZeit = jetzt;
    const rest = Math.exp(-klingt * 14);
    this.fehlerX *= rest;
    this.fehlerY *= rest;
    this.fehlerZ *= rest;
    this.letzterAnzeigeTakt = this.anzeigeTakt(jetzt);
    this.rechneDinge(Math.floor(this.letzterAnzeigeTakt));

    const bis = this.befehlsTakt(jetzt);
    if (bis - this.naechste > 20) {
      // Der Tab war eingeschlafen: nicht alles nachholen.
      this.naechste = Math.floor(bis) - 2;
      this.ungesendet = this.naechste;
    }
    this.sammleNachbarn();
    const dauer = 1 / TAKTE_JE_MS;
    while (this.naechste + 1 <= bis) {
      const nr = this.naechste;
      const beginn = this.uhrNull + nr * dauer;
      const b = this.befehle[nr % RING]!;
      kopiereBefehl(NICHTS, b);
      b.nr = nr;
      quelle.baue(b, beginn, dauer);
      b.nr = nr;
      b.sichtTakt = Math.max(0, this.anzeigeTakt(jetzt) - (jetzt - beginn) * TAKTE_JE_MS);
      rundeBefehl(b);
      this.rechne(b);
      kopiereSpieler(this.ich, this.verlauf[nr % RING]!);
      this.naechste++;
    }
    this.verschicke(jetzt);
  }

  private rechneDinge(bis: number): void {
    for (const g of this.dinge.values()) {
      while (g.takt < bis && !g.d.ruht) {
        g.vx = g.d.x;
        g.vy = g.d.y;
        g.vz = g.d.z;
        rechneDing(g.d, this.welt!, this.daten.bewegung.schwerkraft);
        g.takt++;
      }
      if (g.d.ruht) {
        g.vx = g.d.x;
        g.vy = g.d.y;
        g.vz = g.d.z;
      }
    }
  }

  private verschicke(jetzt: number): void {
    const offen = this.naechste - this.ungesendet;
    if (offen <= 0) return;
    // Offline geht jeder Takt sofort raus, online gebündelt.
    if (jetzt - this.letzteSendung < 1000 / this.nachrichtenJeSekunde - 2) return;
    this.letzteSendung = jetzt;
    while (this.ungesendet < this.naechste) {
      const n = Math.min(MAX_BEFEHLE, this.naechste - this.ungesendet);
      const teil: Befehl[] = [];
      for (let i = 0; i < n; i++) teil.push(this.befehle[(this.ungesendet + i) % RING]!);
      this.w.leeren();
      schreibeEingabe(this.w, { stempel: Math.floor(jetzt), laufzeit: this.laufzeit }, teil);
      this.schicke();
      this.ungesendet += n;
    }
  }

  /** Nah dran zählt der neueste Stand, nicht der verzögert angezeigte: So rechnet auch der Raum. */
  private sammleNachbarn(): void {
    this.nachbarn.length = 0;
    const b = this.daten.bewegung;
    for (const v of this.andere.values()) {
      const z = v.neuester();
      if (z === null || Math.abs(z.x - this.ich.x) > 1.5 || Math.abs(z.z - this.ich.z) > 1.5) continue;
      this.nachbarn.push({ x: z.x, y: z.y, z: z.z, hoehe: mix(b.hoeheStehend, b.hoeheGeduckt, z.duck) });
    }
  }

  /** Wie weit der laufende Takt schon ist (0..1), zum Zeichnen zwischen vor- und Jetzt-Zustand. */
  anteil(jetzt: number): number {
    return klemme(this.befehlsTakt(jetzt) - this.naechste, 0, 1);
  }

  /** Ereignisse, deren Zeitpunkt in der Anzeige erreicht ist. */
  holeEreignisse(jetzt: number): { e: Ereignis; takt: number }[] {
    if (this.wartend.length === 0) return [];
    const bis = this.anzeigeTakt(jetzt);
    const da: { e: Ereignis; takt: number }[] = [];
    const rest: { e: Ereignis; takt: number }[] = [];
    // Was mich selbst betrifft (eigene Treffer), kommt sofort, alles andere passend zum gezeigten Bild.
    for (const x of this.wartend) (x.takt <= bis || this.sofort(x.e) ? da : rest).push(x);
    this.wartend = rest;
    return da;
  }

  private sofort(e: Ereignis): boolean {
    const nr = this.willkommen!.nr;
    return (e.art === 'treffer' && (e.von === nr || e.an === nr)) || (e.art === 'aus' && (e.taeter === nr || e.opfer === nr)) || e.art === 'auftritt';
  }

  holeAnderen(nr: number, jetzt: number, aus: AndererZustand): boolean {
    const v = this.andere.get(nr);
    return v !== undefined && v.hole(this.anzeigeTakt(jetzt), aus);
  }
}

const NICHTS = leererBefehl();

type Felder = Record<string, number | boolean>;

/** Kleine Abweichungen gibt es nicht: Beide Seiten rechnen gleich, also zählt jeder Unterschied. */
function gleich(a: Spieler, b: Spieler): boolean {
  const x = a as unknown as Felder;
  const y = b as unknown as Felder;
  for (let i = 0; i < SPIELER_FELDER.length; i++) {
    const f = SPIELER_FELDER[i]![0];
    if (x[f] !== y[f]) return false;
  }
  return true;
}
