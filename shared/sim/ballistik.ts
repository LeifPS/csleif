import type { Daten, MaterialDaten, WaffenDaten } from '../daten/daten.ts';
import { GRAD, TAU, cos, hoch, sin } from '../mathe/mathe.ts';
import { streu01 } from '../mathe/zufall.ts';
import { MASKE_KUGEL, StrahlListe } from '../welt/kollision.ts';
import type { Welt } from '../welt/welt.ts';
import { ZONEN_NAMEN } from './haltung.ts';
import type { Spieler } from './spieler.ts';

export const EINSCHLAG_EIN = 0;
export const EINSCHLAG_AUS = 1;
/** Hier blieb die Kugel stecken. */
export const EINSCHLAG_ENDE = 2;

const MAX_EINSCHLAEGE = 16;

/** Weg einer Kugel durch die Karte: Einschläge für die Anzeige und Restkraft je Abschnitt für den Schaden. */
export class KugelBahn {
  /** Entfernung, bei der die Kugel endet. */
  ende = 0;
  anzahl = 0;
  readonly art = new Uint8Array(MAX_EINSCHLAEGE);
  readonly t = new Float64Array(MAX_EINSCHLAEGE);
  readonly n = new Float64Array(MAX_EINSCHLAEGE * 3);
  readonly material = new Uint8Array(MAX_EINSCHLAEGE);
  readonly block = new Int32Array(MAX_EINSCHLAEGE);
  readonly koerper = new Int32Array(MAX_EINSCHLAEGE);
  /** Restkraft nach dem jeweiligen Einschlag. */
  readonly kraft = new Float64Array(MAX_EINSCHLAEGE);

  /** Restkraft 0..1 der Kugel in einer Entfernung, 0 hinter dem Ende. */
  kraftBei(t: number): number {
    if (t > this.ende) return 0;
    let k = 1;
    for (let i = 0; i < this.anzahl; i++) {
      if (this.t[i]! > t) break;
      k = this.kraft[i]!;
    }
    return k;
  }

  merke(art: number, t: number, nx: number, ny: number, nz: number, material: number, block: number, koerper: number, kraft: number): void {
    const i = this.anzahl;
    if (i >= MAX_EINSCHLAEGE) return;
    this.anzahl++;
    this.art[i] = art;
    this.t[i] = t;
    this.n[i * 3] = nx;
    this.n[i * 3 + 1] = ny;
    this.n[i * 3 + 2] = nz;
    this.material[i] = material;
    this.block[i] = block;
    this.koerper[i] = koerper;
    this.kraft[i] = kraft;
  }
}

const liste = new StrahlListe();

/** Verfolgt eine Kugel durch die Karte. Dünnes Holz, Blech und Gips durchschlägt sie mit Verlust, Beton und Stahl nicht. */
export function verfolgeKugel(
  welt: Welt,
  daten: Daten,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  reichweite: number,
  durchschlag: number,
  bahn: KugelBahn,
): void {
  bahn.anzahl = 0;
  bahn.ende = reichweite;
  welt.sammleStrahl(ox, oy, oz, dx, dy, dz, reichweite, MASKE_KUGEL, liste);
  const n = liste.anzahl;
  /** Bis hierhin ist die Kugel verfolgt. */
  let t = 0;
  let kraft = 1;
  /** Block, in dem die Kugel gerade steckt, -1 in der Luft, und wo sie in ihn eindrang. */
  let drin = -1;
  let drinAb = 0;
  let drinReserve = 0;
  for (;;) {
    // Stecken Blöcke ineinander, zählt der härteste.
    let i = -1;
    let naechster = Infinity;
    for (let k = 0; k < n; k++) {
      if (liste.aus[k]! <= t + SPALT) continue;
      if (liste.ein[k]! > t + SPALT) naechster = Math.min(naechster, liste.ein[k]!);
      else if (i < 0 || haerter(welt, daten, k, i)) i = k;
    }
    if (i < 0) {
      if (drin >= 0) merkeStelle(welt, bahn, EINSCHLAG_AUS, t, drin, kraft);
      drin = -1;
      if (naechster === Infinity) return;
      t = naechster;
      continue;
    }
    const m = stoffVon(welt, daten, i);
    const neueFlaeche = drin < 0;
    const reserve = durchschlag * kraft;
    if (neueFlaeche || stoffVon(welt, daten, drin) !== m) {
      drinAb = t;
      drinReserve = reserve;
    }
    // Bis zum Ende des Blocks oder bis ein härterer beginnt.
    let bis = liste.aus[i]!;
    for (let k = 0; k < n; k++) if (liste.ein[k]! > t + SPALT && liste.ein[k]! < bis && haerter(welt, daten, k, i)) bis = liste.ein[k]!;
    const verlust = (neueFlaeche ? m.grundVerlust : 0) + (reserve > 0 ? ((bis - t) * m.verlustProMeter) / reserve : 1);
    const rest = kraft * (1 - verlust);
    if (reserve <= 0 || bis - drinAb > m.maxDicke * drinReserve || rest < 0.08) {
      merkeStelle(welt, bahn, EINSCHLAG_ENDE, t, i, 0);
      bahn.ende = t;
      return;
    }
    kraft = rest;
    if (neueFlaeche) merkeStelle(welt, bahn, EINSCHLAG_EIN, t, i, kraft);
    drin = i;
    t = bis;
    if (t >= reichweite) return;
  }
}

/** Näher beieinander liegende Flächen gelten als eine: So entsteht zwischen zwei aneinandergesetzten Blöcken keine Lücke. */
const SPALT = 1e-4;

function stoffVon(welt: Welt, daten: Daten, i: number): MaterialDaten {
  const b = welt.block(liste.block[i]!, liste.koerper[i]!);
  return daten.materialien[b.kern ?? b.material]!;
}

function haerter(welt: Welt, daten: Daten, a: number, b: number): boolean {
  return stoffVon(welt, daten, a).verlustProMeter > stoffVon(welt, daten, b).verlustProMeter;
}

function merkeStelle(welt: Welt, bahn: KugelBahn, art: number, t: number, i: number, kraft: number): void {
  const n = art === EINSCHLAG_AUS ? liste.ausN : liste.einN;
  const b = welt.block(liste.block[i]!, liste.koerper[i]!);
  const ny = n[i * 3 + 1]!;
  bahn.merke(art, t, n[i * 3]!, ny, n[i * 3 + 2]!, ny > 0.7 ? b.material : (b.kern ?? b.material), liste.block[i]!, liste.koerper[i]!, kraft);
}

/** Alles, was eine Schussabgabe eindeutig beschreibt. Server und Clients leiten daraus dieselben Kugeln ab. */
export interface SchussAbgabe {
  schuetze: number;
  waffe: number;
  ox: number;
  oy: number;
  oz: number;
  /** Blickrichtung einschließlich Rückstoß. */
  gier: number;
  neigung: number;
  /** Streukegel in Grad. */
  streuung: number;
  seed: number;
  /** Bruchteil des Takts, zu dem der Schuss fiel. */
  anteil: number;
}

export interface Richtung {
  x: number;
  y: number;
  z: number;
}

/** Richtung der Kugel Nummer `i` einer Schussabgabe, inklusive Streuung. Die Mitte wird bevorzugt. */
export function kugelRichtung(a: SchussAbgabe, i: number, aus: Richtung): void {
  const winkel = streu01(a.seed, i, 1) * TAU;
  const radius = hoch(streu01(a.seed, i, 2), 0.7) * a.streuung * GRAD;
  const cn = cos(a.neigung);
  const sn = sin(a.neigung);
  const cg = cos(a.gier);
  const sg = sin(a.gier);
  // Vorwärts, rechts, oben der Blickrichtung.
  const fx = -sg * cn;
  const fy = sn;
  const fz = -cg * cn;
  const ux = sg * sn;
  const uy = cn;
  const uz = cg * sn;
  const versatzR = cos(winkel) * radius;
  const versatzU = sin(winkel) * radius;
  const x = fx + cg * versatzR + ux * versatzU;
  const y = fy + uy * versatzU;
  const z = fz - sg * versatzR + uz * versatzU;
  const l = Math.sqrt(x * x + y * y + z * z);
  aus.x = x / l;
  aus.y = y / l;
  aus.z = z / l;
}

/** Schaden einer Kugel vor Zonen und Rüstung. */
export function grundSchaden(w: WaffenDaten, entfernung: number): number {
  return w.schaden * hoch(w.abfallPro10m, entfernung / 10);
}

export interface SchadensErgebnis {
  lp: number;
  ruestung: number;
}

/** Rechnet Zone und Rüstung ein. Kopf schützt nur der Helm, Brust und Bauch die Weste, Beine nichts. */
export function schadenNachRuestung(daten: Daten, roh: number, zone: number, ruestungsAnteil: number, ziel: Pick<Spieler, 'ruestung' | 'helm'>, aus: SchadensErgebnis): void {
  const t = daten.treffer;
  const schaden = roh * t.zonen[ZONEN_NAMEN[zone]!];
  const geschuetzt = ziel.ruestung > 0 && (zone === 0 ? ziel.helm : zone === 1 || zone === 2);
  if (!geschuetzt) {
    aus.lp = Math.max(t.mindestSchaden, Math.floor(schaden));
    aus.ruestung = 0;
    return;
  }
  let lp = schaden * ruestungsAnteil;
  let abzug = (schaden - lp) * t.ruestungVerschleiss;
  if (abzug > ziel.ruestung) {
    // Die Weste ist verbraucht, der Rest geht durch.
    lp += (abzug - ziel.ruestung) / t.ruestungVerschleiss;
    abzug = ziel.ruestung;
  }
  aus.lp = Math.max(t.mindestSchaden, Math.floor(lp));
  aus.ruestung = Math.ceil(abzug);
}
