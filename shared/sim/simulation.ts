import { neueDaten, type Daten, type WaffenDaten } from '../daten/daten.ts';
import { PI, atan2 } from '../mathe/mathe.ts';
import { Zufall } from '../mathe/zufall.ts';
import { MASKE_KUGEL, MASKE_SICHT, neuerTreffer } from '../welt/kollision.ts';
import { Welt } from '../welt/welt.ts';
import type { Karte } from '../karten/karte.ts';
import { KugelBahn, grundSchaden, kugelRichtung, schadenNachRuestung, verfolgeKugel, type Richtung, type SchadensErgebnis, type SchussAbgabe } from './ballistik.ts';
import { kopiereBefehl, leererBefehl, type Befehl } from './befehl.ts';
import { TAKT_RATE, bewege, neueFolgen, type BewegungsFolgen, type BewegungsUmgebung, type Nachbar } from './bewegung.ts';
import { D_KAPSEL, D_NEBEL, pruefeDing, rechneDing, type Ding } from './dinge.ts';
import type { Ereignis } from './ereignisse.ts';
import { ANZAHL_GELENKE, ZONE_KOPF, berechneHaltung, trefferZone, type KoerperTreffer } from './haltung.ts';
import { blick, fuehreHaende, type HandUmgebung } from './handhabung.ts';
import { KAPSEL_LICHTBOGEN, KAPSEL_NEBEL, KAPSEL_STOERER, KAPSEL_WURF, WAFFE_KAPSEL } from './kapselarten.ts';
import { kapselAnteil, loese, loestAus, wurfStart, type Wurf } from './kapseln.ts';
import { Pruefsumme } from './pruefsumme.ts';
import { HAND_ANSCHLIESSEN, HAND_ENTLADEN, HAND_WURF_HALTEN, Spieler, augenHoehe, festigeSpieler, koerperHoehe, waffenTempo } from './spieler.ts';
import { Verlauf, leereHaltung } from './verlauf.ts';
import { Wirkungen } from './wirkungen.ts';
import type { Schreiber } from '../netz/puffer.ts';

/** Spielregeln eines Modus. Die Simulation selbst kennt nur Körper, Waffen und Treffer. */
export interface Modus {
  readonly id: ModusId;
  beginne(sim: Simulation): void;
  /**
   * Ein Mensch kommt dazu. Der Modus gibt ihm Seite, Ausrüstung und Platz auf der Karte und dafür eine neue Figur oder
   * die eines Bots. `null` heißt: kein Platz mehr.
   */
  tritBei(sim: Simulation, name: string, wunsch: number): Spieler | null;
  /** Ein Mensch ist weg. Bis er wiederkommt, kann ein Bot übernehmen. */
  verlasse?(sim: Simulation, s: Spieler): void;
  kehrtZurueck?(sim: Simulation, s: Spieler): void;
  /** Bewusste Aktion eines Menschen wie Kaufen oder Waffenwahl. Unerlaubtes wird still verworfen. */
  aktion(sim: Simulation, s: Spieler, art: number, a: number, b: number): void;
  /** Darf hier angeschlossen oder entladen werden? Siehe `einsatzArt`. */
  einsatz?(sim: Simulation, s: Spieler): number;
  einsatzBeginn?(sim: Simulation, s: Spieler, art: number): void;
  einsatzEnde?(sim: Simulation, s: Spieler, art: number, geschafft: boolean): void;
  benutzen?(sim: Simulation, s: Spieler): void;
  ablegen?(sim: Simulation, s: Spieler, platz: number, waffe: number, mag: number, res: number): void;
  /** Eingabe für Figuren ohne Mensch (Übungsziele, Bots). */
  steuere?(sim: Simulation, s: Spieler, b: Befehl): boolean;
  vorTakt(sim: Simulation): void;
  nachTakt(sim: Simulation): void;
  beiAus(sim: Simulation, opfer: Spieler, taeter: Spieler | null, waffe: number): void;
  /** Schreibt den Spielstand aus Sicht eines Spielers. Wird nur übertragen, wenn er sich geändert hat. */
  schreibeStand(sim: Simulation, w: Schreiber, betrachter: Spieler): void;
  pruefe(p: Pruefsumme): void;
}

export type ModusId = 'schiessstand' | 'match';

export interface Statistik {
  aus: number;
  tode: number;
  hilfen: number;
  schaden: number;
  schuesse: number;
  treffer: number;
  kopftreffer: number;
}

const neueStatistik = (): Statistik => ({ aus: 0, tode: 0, hilfen: 0, schaden: 0, schuesse: 0, treffer: 0, kopftreffer: 0 });

interface OffenerSchuss {
  s: Spieler;
  w: WaffenDaten;
  a: SchussAbgabe;
  sicht: number;
  nah: boolean;
}

export interface SimOptionen {
  karte: Karte;
  modus: Modus;
  seed: number;
  daten?: Daten;
  plaetze?: number;
}

export class Simulation {
  readonly karte: Karte;
  readonly daten: Daten;
  readonly welt: Welt;
  readonly modus: Modus;
  readonly seed: number;
  readonly zufall: Zufall;
  /** Takt, der als Nächstes gerechnet wird. */
  takt = 1;
  readonly spieler: Spieler[] = [];
  readonly statistik: Statistik[] = [];
  /** Ereignisse des zuletzt gerechneten Takts. */
  ereignisse: Ereignis[] = [];
  /** Ereignisse des Takts davor: Was Bots hören. */
  vorigeEreignisse: Ereignis[] = [];
  readonly verlauf: Verlauf;
  /** Lose Dinge in der Welt: abgelegte Waffen, Überlader, geworfene Kapseln. */
  readonly dinge: Ding[] = [];
  private dingNr = 1;
  /** Nebel, Strom am Boden und gestörte Lampen. */
  readonly wirkungen = new Wirkungen();

  private readonly nachbarn: Nachbar[] = [];
  private readonly bewegung: BewegungsUmgebung;
  private readonly hand: HandUmgebung;
  private readonly folgen = neueFolgen();
  private offen: OffenerSchuss[] = [];
  private aktuellerBefehl: Befehl = leererBefehl();
  private readonly leer = leererBefehl();
  /** Je Opfer: Schaden durch jeden Gegner in diesem Leben, für Hilfen. */
  private readonly schadenVon: Float64Array;
  private readonly plaetze: number;

  constructor(o: SimOptionen) {
    this.karte = o.karte;
    this.daten = o.daten ?? neueDaten();
    this.modus = o.modus;
    this.seed = o.seed | 0;
    this.zufall = new Zufall(o.seed);
    this.plaetze = o.plaetze ?? 16;
    this.welt = new Welt(o.karte.bloecke, [], o.karte.glas.length);
    this.verlauf = new Verlauf(this.plaetze);
    this.schadenVon = new Float64Array(this.plaetze * this.plaetze);
    this.bewegung = { welt: this.welt, daten: this.daten, leitern: o.karte.leitern, nachbarn: this.nachbarn };
    this.hand = {
      daten: this.daten,
      takt: 0,
      seed: this.seed,
      schuss: (s, w, a) => {
        this.statistik[s.nr]!.schuesse++;
        this.offen.push({ s, w, a, sicht: this.aktuellerBefehl.sichtTakt, nah: false });
      },
      nahkampf: (s, w, a) => {
        this.offen.push({ s, w, a, sicht: this.aktuellerBefehl.sichtTakt, nah: true });
      },
      handGeraeusch: (s, was) => {
        this.melde({ art: 'hand', nr: s.nr, x: s.x, y: s.y + 1.2, z: s.z, was, waffe: s.platz === 0 ? s.prim : s.platz === 1 ? s.sek : 0 });
      },
      werfen: (s, kapsel, kurz) => {
        wurfStart(s, kurz, this.welt, this.daten, wurf);
        this.wirfKapsel(s, kapsel, wurf);
      },
    };
    const m = this.modus;
    if (m.einsatz !== undefined) {
      this.hand.einsatz = (s) => m.einsatz!(this, s);
      this.hand.einsatzBeginn = (s, art) => m.einsatzBeginn?.(this, s, art);
      this.hand.einsatzEnde = (s, art, geschafft) => m.einsatzEnde?.(this, s, art, geschafft);
    }
    if (m.benutzen !== undefined) this.hand.benutzen = (s) => m.benutzen!(this, s);
    if (m.ablegen !== undefined) this.hand.ablegen = (s, platz, waffe, mag, res) => m.ablegen!(this, s, platz, waffe, mag, res);
    this.modus.beginne(this);
  }

  private zwischen: Ereignis[] = [];
  private imTakt = false;

  melde(e: Ereignis): void {
    (this.imTakt ? this.ereignisse : this.zwischen).push(e);
  }

  /** Handgriffe außerhalb eines Befehls: Ausrüsten durch den Modus, ohne Geräusch. */
  still(): Pick<HandUmgebung, 'daten' | 'takt' | 'handGeraeusch'> {
    return { daten: this.daten, takt: this.takt, handGeraeusch: () => {} };
  }

  neuesDing(d: Omit<Ding, 'nr' | 'ab' | 'rev' | 'ruht'>): Ding {
    const ding: Ding = { ...d, nr: this.dingNr++, ab: this.takt, rev: 1, ruht: false };
    this.dinge.push(ding);
    if (d.art >= D_NEBEL) this.gleicheWirkungenAb();
    return ding;
  }

  entferneDing(d: Ding): void {
    const i = this.dinge.indexOf(d);
    if (i >= 0) this.dinge.splice(i, 1);
    if (d.art >= D_NEBEL) this.gleicheWirkungenAb();
  }

  /** Neue Runde: Nichts liegt mehr herum, nichts wirkt nach. */
  raeumeDinge(): void {
    this.dinge.length = 0;
    this.gleicheWirkungenAb();
  }

  private gleicheWirkungenAb(): void {
    this.wirkungen.gleicheAb(this.dinge, this.welt, this.daten);
  }

  wirfKapsel(s: Spieler, kapsel: number, w: Wurf): Ding {
    this.melde({ art: 'kapsel', nr: s.nr, kapsel, was: KAPSEL_WURF, x: w.x, y: w.y, z: w.z });
    return this.neuesDing({ art: D_KAPSEL, wert: kapsel, mag: 0, res: 0, von: s.nr, ...w, gier: s.gier });
  }

  /** Freie Sicht von a nach b: keine Wand und nicht zu viel Nebel dazwischen. */
  sichtFrei(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    return this.welt.streckeFrei(ax, ay, az, bx, by, bz, MASKE_SICHT) && !this.wirkungen.verdeckt(ax, ay, az, bx, by, bz, this.takt);
  }

  neuerSpieler(name: string, istBot: boolean): Spieler {
    const s = new Spieler(this.spieler.length);
    if (s.nr >= this.plaetze) throw new Error('Alle Plätze sind belegt.');
    s.name = name;
    s.istBot = istBot;
    this.spieler.push(s);
    this.statistik.push(neueStatistik());
    return s;
  }

  /** Stellt einen Spieler frisch auf die Karte. Ausrüstung bestimmt der Modus. */
  stelleAuf(s: Spieler, x: number, y: number, z: number, gier: number): void {
    s.lebt = true;
    s.lp = this.daten.treffer.lebenspunkte;
    s.x = Math.fround(x);
    s.y = Math.fround(y + 0.003);
    s.z = Math.fround(z);
    s.vx = 0;
    s.vy = 0;
    s.vz = 0;
    s.gier = Math.fround(gier);
    s.neigung = 0;
    s.vorGier = s.gier;
    s.vorNeigung = 0;
    s.duck = 0;
    s.vorX = s.x;
    s.vorY = s.y;
    s.vorZ = s.z;
    s.vorAuge = Math.fround(s.y + this.daten.bewegung.augeStehend);
    s.amBoden = true;
    s.leiter = -1;
    s.langsam = 0;
    s.landung = 0;
    s.blindBis = 0;
    s.blindWeg = 0;
    s.sprungErmuedung = 0;
    s.gangStaerke = 0;
    for (let i = 0; i < this.plaetze; i++) this.schadenVon[s.nr * this.plaetze + i] = 0;
    this.melde({ art: 'auftritt', nr: s.nr, gier: s.gier });
  }

  /**
   * Rechnet genau einen Takt. `befehle[nr]` ist die Eingabe des Spielers; fehlt sie, steht er still und schaut weiter
   * in dieselbe Richtung.
   */
  schritt(befehle: readonly (Befehl | null | undefined)[]): void {
    this.vorigeEreignisse = this.ereignisse;
    // Was zwischen zwei Takten geschah, etwa ein Einkauf, gehört zum nächsten.
    this.ereignisse = this.zwischen;
    this.zwischen = [];
    this.imTakt = true;
    this.offen = [];
    this.modus.vorTakt(this);
    this.hand.takt = this.takt;
    for (const s of this.spieler) {
      let b = befehle[s.nr];
      if (b === null || b === undefined) {
        b = this.leer;
        kopiereBefehl(NICHTS, b);
        b.nr = this.takt;
        b.gier = s.gier;
        b.neigung = s.neigung;
        this.modus.steuere?.(this, s, b);
      }
      if (s.lebt) this.schrittSpieler(s, b);
    }
    this.loeseSchuesse();
    this.schrittDinge();
    this.modus.nachTakt(this);
    this.verlauf.zeichneAuf(this.takt, this.spieler);
    this.takt++;
    this.imTakt = false;
  }

  private schrittDinge(): void {
    if (this.dinge.length === 0) return;
    for (const d of [...this.dinge]) {
      if (d.art >= D_NEBEL) {
        const dauer = this.daten.kapseln.arten[d.wert as typeof KAPSEL_NEBEL | typeof KAPSEL_LICHTBOGEN | typeof KAPSEL_STOERER].dauer;
        if (this.takt >= d.ab + dauer * TAKT_RATE) this.entferneDing(d);
        continue;
      }
      if (d.ruht && d.art !== D_KAPSEL) continue;
      const ruhte = d.ruht;
      rechneDing(d, this.welt, this.daten);
      if (d.ruht && !ruhte) d.rev++;
      if (d.art === D_KAPSEL && loestAus(d, this.takt, this.daten)) loese(this, d);
    }
    this.verteileStrom();
  }

  /** Wer mit den Füßen im Lichtbogen steht, bekommt mehrmals je Sekunde einen Schlag. Die Weste hilft dagegen nicht. */
  private verteileStrom(): void {
    if (this.wirkungen.boegen.length === 0) return;
    const b = this.daten.kapseln.arten[KAPSEL_LICHTBOGEN];
    const alle = Math.max(1, Math.round(b.schadenAlle * TAKT_RATE));
    for (const f of [...this.wirkungen.boegen]) {
      if ((this.takt - f.ab) % alle !== 0) continue;
      for (const s of this.spieler) {
        if (!s.lebt || !f.trifft(s.x, s.y, s.z)) continue;
        const lp = Math.max(1, Math.round(b.schaden * kapselAnteil(this, f.von, s)));
        this.verletze(s, this.spieler[f.von] ?? null, lp, 0, 3, WAFFE_KAPSEL + KAPSEL_LICHTBOGEN, s.x, s.y + 0.15, s.z, false);
      }
    }
  }

  /** Alle Scheiben in der Nähe einer Explosion zerspringen. */
  zerbrichGlasUm(x: number, y: number, z: number, radius: number): void {
    for (const b of this.welt.fest.bloecke) {
      if (b.glas < 0 || this.welt.kaputt[b.glas] !== 0) continue;
      const mx = (b.form.min[0] + b.form.max[0]) / 2;
      const my = (b.form.min[1] + b.form.max[1]) / 2;
      const mz = (b.form.min[2] + b.form.max[2]) / 2;
      if ((mx - x) * (mx - x) + (my - y) * (my - y) + (mz - z) * (mz - z) > radius * radius) continue;
      this.welt.kaputt[b.glas] = 1;
      this.melde({ art: 'glas', scheibe: b.glas, x: mx, y: my, z: mz });
    }
  }

  private schrittSpieler(s: Spieler, b: Befehl): void {
    this.aktuellerBefehl = b;
    this.nachbarn.length = 0;
    for (const n of this.spieler) {
      if (n !== s && n.lebt && Math.abs(n.x - s.x) < 1.5 && Math.abs(n.z - s.z) < 1.5) this.nachbarn.push({ x: n.x, y: n.y, z: n.z, hoehe: koerperHoehe(n, this.daten) });
    }
    rechneSpieler(s, b, this.hand, this.bewegung, this.folgen);
    this.meldeFolgen(s);
  }

  private meldeFolgen(s: Spieler): void {
    const f = this.folgen;
    if (f.schritt || f.leiterSchritt) this.melde({ art: 'schritt', nr: s.nr, x: s.x, y: s.y, z: s.z, material: s.bodenMaterial, leiter: f.leiterSchritt });
    if (f.sprung) this.melde({ art: 'sprung', nr: s.nr, x: s.x, y: s.y, z: s.z, material: s.bodenMaterial });
    const b = this.daten.bewegung;
    if (f.landung > b.landungHoerbarAb) this.melde({ art: 'landung', nr: s.nr, x: s.x, y: s.y, z: s.z, material: s.bodenMaterial, wucht: f.landung });
    if (f.landung > 0) {
      const hoehe = (f.landung * f.landung) / (2 * b.schwerkraft);
      const schaden = Math.floor((hoehe - b.fallSchadenAbHoehe) * b.fallSchadenProMeter);
      if (schaden > 0) this.verletze(s, null, schaden, 0, 3, -1, s.x, s.y, s.z, false);
    }
  }

  /** Alle Schüsse eines Takts nach ihrem genauen Zeitpunkt auflösen: Wer früher feuert, trifft zuerst. */
  private loeseSchuesse(): void {
    if (this.offen.length === 0) return;
    this.offen.sort((a, b) => a.a.anteil - b.a.anteil || a.s.nr - b.s.nr);
    for (const o of this.offen) {
      if (!o.s.lebt) continue;
      if (o.nah) this.loeseSchlag(o);
      else this.loeseSchuss(o);
    }
  }

  /** Erlaubter Rückspul-Zeitpunkt für einen Schuss. */
  private rueckblick(sicht: number, anteil: number): number {
    const jetzt = this.takt - 1;
    const max = (this.daten.treffer.rueckspulenMaxMs / 1000) * TAKT_RATE;
    let zeit = (sicht > 0 ? sicht : jetzt - 1) + anteil;
    if (zeit > jetzt) zeit = jetzt;
    if (zeit < jetzt - max) zeit = jetzt - max;
    return zeit;
  }

  private loeseSchuss(o: OffenerSchuss): void {
    this.melde({ art: 'schuss', abgabe: o.a });
    const zeit = this.rueckblick(o.sicht, o.a.anteil);
    const ziele: { s: Spieler; gelenke: Float64Array; x: number; y: number; z: number }[] = [];
    for (const z of this.spieler) {
      if (z === o.s || !z.lebt || z.team === o.s.team) continue;
      if (!this.verlauf.hole(z.nr, zeit, haltung)) continue;
      const g = gelenkPuffer(ziele.length);
      berechneHaltung(haltung, this.daten, g);
      ziele.push({ s: z, gelenke: g, x: haltung.x, y: haltung.y + 0.9, z: haltung.z });
    }
    for (let i = 0; i < o.w.kugeln; i++) {
      kugelRichtung(o.a, i, richtung);
      verfolgeKugel(this.welt, this.daten, o.a.ox, o.a.oy, o.a.oz, richtung.x, richtung.y, richtung.z, o.w.reichweite, o.w.durchschlag, bahn);
      this.zerbrichGlas();
      treffer.length = 0;
      for (const z of ziele) {
        if (!z.s.lebt) continue;
        // Schneller Vorabtest gegen eine Kugel um den ganzen Körper.
        const mx = z.x - o.a.ox;
        const my = z.y - o.a.oy;
        const mz = z.z - o.a.oz;
        const laengs = mx * richtung.x + my * richtung.y + mz * richtung.z;
        const quer2 = mx * mx + my * my + mz * mz - laengs * laengs;
        if (quer2 > 1.44 || laengs < -1.2 || laengs - 1.2 > bahn.ende) continue;
        if (trefferZone(z.gelenke, o.a.ox, o.a.oy, o.a.oz, richtung.x, richtung.y, richtung.z, koerperTreffer) && koerperTreffer.t <= bahn.ende) {
          treffer.push({ s: z.s, t: koerperTreffer.t, zone: koerperTreffer.zone });
        }
      }
      treffer.sort((a, b) => a.t - b.t || a.s.nr - b.s.nr);
      let rest = 1;
      for (const t of treffer) {
        const kraft = bahn.kraftBei(t.t) * rest;
        if (kraft <= 0) break;
        schadenNachRuestung(this.daten, grundSchaden(o.w, t.t) * kraft, t.zone, o.w.ruestung, t.s, schaden);
        this.verletze(t.s, o.s, schaden.lp, schaden.ruestung, t.zone, o.a.waffe, o.a.ox + richtung.x * t.t, o.a.oy + richtung.y * t.t, o.a.oz + richtung.z * t.t, bahn.anzahl > 0 && bahn.t[0]! < t.t);
        rest *= 1 - this.daten.treffer.durchKoerperVerlust;
        if (o.w.durchschlag < 1.5) break;
      }
    }
  }

  private zerbrichGlas(): void {
    for (let i = 0; i < bahn.anzahl; i++) {
      if (bahn.koerper[i]! >= 0) continue;
      const g = this.welt.fest.bloecke[bahn.block[i]!]!.glas;
      if (g < 0 || this.welt.kaputt[g] !== 0) continue;
      this.welt.kaputt[g] = 1;
      const f = this.welt.fest.bloecke[bahn.block[i]!]!.form;
      this.melde({ art: 'glas', scheibe: g, x: (f.min[0] + f.max[0]) / 2, y: (f.min[1] + f.max[1]) / 2, z: (f.min[2] + f.max[2]) / 2 });
    }
  }

  private loeseSchlag(o: OffenerSchuss): void {
    const zeit = this.rueckblick(o.sicht, o.a.anteil);
    let bestes: Spieler | null = null;
    let besteT = Infinity;
    let besteZone = 1;
    let ruecken = false;
    // Ein Fächer aus fünf Strahlen, damit der Schlag nicht auf den Pixel genau sitzen muss.
    for (const versatz of [0, -0.12, 0.12, -0.24, 0.24]) {
      blick(o.a.gier + versatz, o.a.neigung, richtung);
      this.welt.fahreKasten(o.a.ox, o.a.oy, o.a.oz, o.a.ox + richtung.x * o.w.reichweite, o.a.oy + richtung.y * o.w.reichweite, o.a.oz + richtung.z * o.w.reichweite, 0, 0, 0, MASKE_KUGEL, wandTreffer);
      const weit = wandTreffer.anteil * o.w.reichweite;
      for (const z of this.spieler) {
        if (z === o.s || !z.lebt || z.team === o.s.team || !this.verlauf.hole(z.nr, zeit, haltung)) continue;
        const g = gelenkPuffer(0);
        berechneHaltung(haltung, this.daten, g);
        if (trefferZone(g, o.a.ox, o.a.oy, o.a.oz, richtung.x, richtung.y, richtung.z, koerperTreffer) && koerperTreffer.t <= weit && koerperTreffer.t < besteT) {
          besteT = koerperTreffer.t;
          bestes = z;
          besteZone = koerperTreffer.zone;
          blick(haltung.gier, 0, blickZiel);
          ruecken = blickZiel.x * richtung.x + blickZiel.z * richtung.z > 0.6;
        }
      }
      if (bestes !== null) break;
    }
    blick(o.a.gier, o.a.neigung, richtung);
    this.melde({ art: 'schlag', nr: o.s.nr, x: o.a.ox + richtung.x, y: o.a.oy + richtung.y, z: o.a.oz + richtung.z, getroffen: bestes === null ? -1 : bestes.nr });
    if (bestes !== null) {
      const roh = ruecken ? (o.w.schadenRuecken ?? o.w.schaden) : o.w.schaden;
      const lp = Math.floor(bestes.ruestung > 0 ? roh * o.w.ruestung : roh);
      this.verletze(bestes, o.s, lp, 0, besteZone === ZONE_KOPF ? 1 : besteZone, o.a.waffe, o.a.ox + richtung.x * besteT, o.a.oy + richtung.y * besteT, o.a.oz + richtung.z * besteT, false);
    }
  }

  /** Zieht Lebenspunkte ab und schaltet bei 0 aus. `waffe` -1 steht für die Umgebung. */
  verletze(opfer: Spieler, taeter: Spieler | null, lp: number, ruestung: number, zone: number, waffe: number, x: number, y: number, z: number, durchWand: boolean): void {
    if (!opfer.lebt || lp <= 0) return;
    const echt = Math.min(opfer.lp, lp);
    opfer.lp -= echt;
    opfer.ruestung = Math.max(0, opfer.ruestung - ruestung);
    if (opfer.ruestung === 0) opfer.helm = false;
    opfer.langsam = 1;
    const tot = opfer.lp <= 0;
    if (taeter !== null && taeter.team !== opfer.team) {
      const st = this.statistik[taeter.nr]!;
      st.schaden += echt;
      if (waffe < WAFFE_KAPSEL) st.treffer++;
      if (zone === ZONE_KOPF) st.kopftreffer++;
      this.schadenVon[opfer.nr * this.plaetze + taeter.nr] = this.schadenVon[opfer.nr * this.plaetze + taeter.nr]! + echt;
    }
    this.melde({ art: 'treffer', von: taeter === null ? -1 : taeter.nr, an: opfer.nr, zone, schaden: echt, ruestung, waffe, x, y, z, tot });
    if (!tot) return;
    opfer.lebt = false;
    opfer.zoom = 0;
    // Eine entsicherte Kapsel fällt dem Getroffenen aus der Hand und geht trotzdem los.
    if (opfer.hand === HAND_WURF_HALTEN) this.wirfKapsel(opfer, opfer.kapselWahl, { x: opfer.x, y: Math.fround(opfer.y + 0.9), z: opfer.z, vx: opfer.vx, vy: 0, vz: opfer.vz });
    this.statistik[opfer.nr]!.tode++;
    let helfer = -1;
    let meist = 40;
    for (const n of this.spieler) {
      if (n === taeter || n.team === opfer.team) continue;
      const s = this.schadenVon[opfer.nr * this.plaetze + n.nr]!;
      if (s >= meist) {
        meist = s;
        helfer = n.nr;
      }
    }
    if (helfer >= 0) this.statistik[helfer]!.hilfen++;
    if (taeter !== null && taeter.team !== opfer.team) this.statistik[taeter.nr]!.aus++;
    // Stoßrichtung als Gier: weg vom Täter, sonst nach hinten.
    const stoss = taeter !== null && taeter !== opfer ? atan2(-(opfer.x - taeter.x), -(opfer.z - taeter.z)) : opfer.gier + PI;
    this.melde({ art: 'aus', opfer: opfer.nr, taeter: taeter === null ? -1 : taeter.nr, helfer, waffe, kopf: zone === ZONE_KOPF, durchWand, x: opfer.x, y: opfer.y, z: opfer.z, gier: opfer.gier, stoss });
    this.modus.beiAus(this, opfer, taeter, waffe);
  }

  /** Prüfsumme über den gesamten Spielzustand. */
  pruefsumme(): number {
    const p = new Pruefsumme();
    p.zahl(this.takt);
    p.zahl(this.zufall.a);
    p.zahl(this.zufall.b);
    p.zahl(this.zufall.c);
    p.zahl(this.zufall.d);
    for (const s of this.spieler) p.spieler(s);
    for (const st of this.statistik) for (const w of Object.values(st) as number[]) p.zahl(w);
    for (let i = 0; i < this.welt.kaputt.length; i++) p.zahl(this.welt.kaputt[i]!);
    for (const d of this.dinge) pruefeDing(p, d);
    this.modus.pruefe(p);
    return p.ergebnis();
  }
}

/**
 * Ein Takt für einen einzelnen Spieler: umsehen, Waffe bedienen, bewegen. Genau diese Funktion rechnet
 * auch die Vorhersage im Client, deshalb darf sie nur auf ihre Eingaben zugreifen.
 */
export function rechneSpieler(s: Spieler, b: Befehl, hand: HandUmgebung, bewegung: BewegungsUmgebung, folgen: BewegungsFolgen): void {
  s.vorGier = s.gier;
  s.vorNeigung = s.neigung;
  s.gier = Math.fround(b.gier);
  s.neigung = Math.fround(Math.max(-1.5533, Math.min(1.5533, b.neigung)));
  fuehreHaende(s, b, hand);
  const tempo = waffenTempo(s, hand.daten);
  s.vorX = s.x;
  s.vorY = s.y;
  s.vorZ = s.z;
  s.vorAuge = s.y + augenHoehe(s, hand.daten);
  const gesperrt = hand.takt < s.laufenAb || s.hand === HAND_ANSCHLIESSEN || s.hand === HAND_ENTLADEN;
  bewege(s, b.tasten, tempo, gesperrt, bewegung, folgen);
  festigeSpieler(s);
}

const NICHTS = leererBefehl();
const haltung = leereHaltung();
const richtung: Richtung = { x: 0, y: 0, z: 0 };
const blickZiel: Richtung = { x: 0, y: 0, z: 0 };
const bahn = new KugelBahn();
const koerperTreffer: KoerperTreffer = { t: -1, zone: -1 };
const schaden: SchadensErgebnis = { lp: 0, ruestung: 0 };
const wandTreffer = neuerTreffer();
const treffer: { s: Spieler; t: number; zone: number }[] = [];
const wurf: Wurf = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
const gelenkListe: Float64Array[] = [];
function gelenkPuffer(i: number): Float64Array {
  while (gelenkListe.length <= i) gelenkListe.push(new Float64Array(ANZAHL_GELENKE * 3));
  return gelenkListe[i]!;
}
