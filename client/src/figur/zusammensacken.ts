/**
 * Eine Figur ohne Strom: Punkte an den Gelenken, dazwischen feste Abstände, Schwerkraft und Wände.
 * Nur zum Ansehen, deshalb rechnet das jeder Client für sich.
 */
import {
  ANZAHL_GELENKE,
  G_BECKEN,
  G_BRUST_OBEN,
  G_BRUST_UNTEN,
  G_ELLBOGEN_L,
  G_ELLBOGEN_R,
  G_FUSS_L,
  G_FUSS_R,
  G_HALS,
  G_HAND_L,
  G_HAND_R,
  G_HUEFTE_L,
  G_HUEFTE_R,
  G_KNIE_L,
  G_KNIE_R,
  G_KOPF,
  G_SCHULTER_L,
  G_SCHULTER_R,
} from '../../../shared/sim/haltung.ts';
import { MASKE_SPIELER, neuerTreffer } from '../../../shared/welt/kollision.ts';
import type { Welt } from '../../../shared/welt/welt.ts';

/** Feste Abstände. */
const STREBEN: readonly (readonly [number, number])[] = [
  [G_KOPF, G_HALS],
  [G_HALS, G_BRUST_OBEN],
  [G_KOPF, G_BRUST_OBEN],
  [G_BRUST_OBEN, G_BRUST_UNTEN],
  [G_BRUST_UNTEN, G_BECKEN],
  [G_BRUST_OBEN, G_SCHULTER_L],
  [G_BRUST_OBEN, G_SCHULTER_R],
  [G_SCHULTER_L, G_SCHULTER_R],
  [G_HALS, G_SCHULTER_L],
  [G_HALS, G_SCHULTER_R],
  [G_BRUST_UNTEN, G_SCHULTER_L],
  [G_BRUST_UNTEN, G_SCHULTER_R],
  [G_BECKEN, G_HUEFTE_L],
  [G_BECKEN, G_HUEFTE_R],
  [G_HUEFTE_L, G_HUEFTE_R],
  [G_BRUST_UNTEN, G_HUEFTE_L],
  [G_BRUST_UNTEN, G_HUEFTE_R],
  [G_SCHULTER_L, G_ELLBOGEN_L],
  [G_ELLBOGEN_L, G_HAND_L],
  [G_SCHULTER_R, G_ELLBOGEN_R],
  [G_ELLBOGEN_R, G_HAND_R],
  [G_HUEFTE_L, G_KNIE_L],
  [G_KNIE_L, G_FUSS_L],
  [G_HUEFTE_R, G_KNIE_R],
  [G_KNIE_R, G_FUSS_R],
];

/** Mindestabstände: So knickt nichts durch sich selbst. */
const PUFFER: readonly (readonly [number, number, number])[] = [
  [G_HUEFTE_L, G_FUSS_L, 0.34],
  [G_HUEFTE_R, G_FUSS_R, 0.34],
  [G_SCHULTER_L, G_HAND_L, 0.22],
  [G_SCHULTER_R, G_HAND_R, 0.22],
  [G_KNIE_L, G_KNIE_R, 0.19],
  [G_FUSS_L, G_FUSS_R, 0.17],
  [G_BRUST_OBEN, G_BECKEN, 0.38],
  [G_HAND_L, G_BECKEN, 0.2],
  [G_HAND_R, G_BECKEN, 0.2],
  [G_HAND_L, G_BRUST_UNTEN, 0.24],
  [G_HAND_R, G_BRUST_UNTEN, 0.24],
  [G_KOPF, G_KNIE_L, 0.4],
  [G_KOPF, G_KNIE_R, 0.4],
  [G_BRUST_OBEN, G_KNIE_L, 0.42],
  [G_BRUST_OBEN, G_KNIE_R, 0.42],
];

/** Halbe Kantenlänge der Kästen, mit denen die Punkte an Wände stoßen. */
const DICKE = new Float64Array(ANZAHL_GELENKE).fill(0.07);
DICKE[G_KOPF] = 0.12;
DICKE[G_BRUST_OBEN] = 0.12;
DICKE[G_BRUST_UNTEN] = 0.12;
DICKE[G_BECKEN] = 0.12;
DICKE[G_FUSS_L] = 0.08;
DICKE[G_FUSS_R] = 0.08;

const SCHRITT = 1 / 60;
/** So lange rechnet der Fall höchstens weiter. */
const DAUER = 4;

export class Zusammensacken {
  readonly g = new Float64Array(ANZAHL_GELENKE * 3);
  private readonly vor = new Float64Array(ANZAHL_GELENKE * 3);
  private readonly tempo = new Float64Array(ANZAHL_GELENKE * 3);
  private readonly laengen = new Float64Array(STREBEN.length);
  private readonly treffer = neuerTreffer();
  private rest = 0;
  alter = 0;
  ruht = false;

  /** `gelenke` in der letzten Haltung, dazu das Tempo der Figur und die Richtung des Treffers. */
  beginne(gelenke: Float64Array, vx: number, vz: number, stoss: number, kopf: boolean): void {
    this.g.set(gelenke);
    this.alter = 0;
    this.rest = 0;
    this.ruht = false;
    STREBEN.forEach(([a, b], i) => {
      this.laengen[i] = this.abstand(a, b);
    });
    const sx = -Math.sin(stoss);
    const sz = -Math.cos(stoss);
    for (let i = 0; i < ANZAHL_GELENKE; i++) {
      // Oben kommt der Stoß an, die Füße bleiben stehen: Die Figur kippt, statt zu fliegen.
      const oben = i <= G_BRUST_UNTEN ? 1 : i <= G_HAND_R ? 0.8 : i <= G_HUEFTE_R || i === G_BECKEN ? 0.45 : 0.05;
      const f = (kopf && i <= G_HALS ? 2.6 : 1.5) * oben;
      this.tempo[i * 3] = vx * 0.75 + sx * f;
      this.tempo[i * 3 + 1] = 0;
      this.tempo[i * 3 + 2] = vz * 0.75 + sz * f;
    }
    // Ein leichter Drall, damit nicht jeder Fall gleich aussieht.
    const drall = Math.sin(stoss * 12.9 + gelenke[0]! * 7.3) * 0.9;
    this.tempo[G_SCHULTER_L * 3]! += sx * drall;
    this.tempo[G_SCHULTER_L * 3 + 2]! += sz * drall;
    this.tempo[G_SCHULTER_R * 3]! -= sx * drall;
    this.tempo[G_SCHULTER_R * 3 + 2]! -= sz * drall;
    const knie = drall > 0 ? G_KNIE_L : G_KNIE_R;
    const vor = [this.g[G_KNIE_L * 3]! + this.g[G_KNIE_R * 3]! - 2 * this.g[G_BECKEN * 3]!, this.g[G_KNIE_L * 3 + 2]! + this.g[G_KNIE_R * 3 + 2]! - 2 * this.g[G_BECKEN * 3 + 2]!] as const;
    const l = Math.hypot(vor[0], vor[1]) || 1;
    this.tempo[knie * 3]! += (vor[0] / l) * 1.2;
    this.tempo[knie * 3 + 2]! += (vor[1] / l) * 1.2;
  }

  private abstand(a: number, b: number): number {
    const g = this.g;
    return Math.hypot(g[a * 3]! - g[b * 3]!, g[a * 3 + 1]! - g[b * 3 + 1]!, g[a * 3 + 2]! - g[b * 3 + 2]!);
  }

  rechne(dt: number, welt: Welt): void {
    if (this.ruht) return;
    this.alter += dt;
    this.rest = Math.min(this.rest + dt, 0.1);
    while (this.rest >= SCHRITT && !this.ruht) {
      this.rest -= SCHRITT;
      this.takt(welt);
    }
  }

  private takt(welt: Welt): void {
    const { g, vor, tempo } = this;
    vor.set(g);
    let bewegung = 0;
    for (let i = 0; i < g.length; i++) {
      if (i % 3 === 1) tempo[i]! -= 9.5 * SCHRITT;
      tempo[i]! *= 0.992;
      g[i]! += tempo[i]! * SCHRITT;
    }
    for (let k = 0; k < 6; k++) {
      for (let i = 0; i < STREBEN.length; i++) {
        const [a, b] = STREBEN[i]!;
        this.halte(a, b, this.laengen[i]!, false);
      }
      for (const [a, b, l] of PUFFER) this.halte(a, b, l, true);
    }
    for (let i = 0; i < ANZAHL_GELENKE; i++) this.stosse(i, welt);
    for (let i = 0; i < g.length; i++) {
      const v = (g[i]! - vor[i]!) / SCHRITT;
      tempo[i] = v;
      bewegung += Math.abs(v);
    }
    if (this.alter > DAUER || (this.alter > 1 && bewegung < 1.5)) this.ruht = true;
  }

  private halte(a: number, b: number, l: number, nurMindest: boolean): void {
    const g = this.g;
    const dx = g[b * 3]! - g[a * 3]!;
    const dy = g[b * 3 + 1]! - g[a * 3 + 1]!;
    const dz = g[b * 3 + 2]! - g[a * 3 + 2]!;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 1e-6 || (nurMindest && d >= l)) return;
    const f = ((d - l) / d) * 0.5;
    g[a * 3]! += dx * f;
    g[a * 3 + 1]! += dy * f;
    g[a * 3 + 2]! += dz * f;
    g[b * 3]! -= dx * f;
    g[b * 3 + 1]! -= dy * f;
    g[b * 3 + 2]! -= dz * f;
  }

  /** Fährt einen Punkt von seinem alten zum neuen Ort und lässt ihn an Flächen entlanggleiten. */
  private stosse(i: number, welt: Welt): void {
    const { g, vor, treffer: t } = this;
    const h = DICKE[i]!;
    const o = i * 3;
    let x = vor[o]!;
    let y = vor[o + 1]!;
    let z = vor[o + 2]!;
    let dx = g[o]! - x;
    let dy = g[o + 1]! - y;
    let dz = g[o + 2]! - z;
    for (let k = 0; k < 3; k++) {
      welt.fahreKasten(x, y, z, x + dx, y + dy, z + dz, h, h, h, MASKE_SPIELER, t);
      if (t.ganzFest || t.startFest) {
        // Steckt schon drin: nach oben herausdrücken, nicht weiter hinein.
        y += Math.max(dy, 0.01);
        break;
      }
      const f = t.anteil >= 1 ? 1 : Math.max(0, t.anteil - 0.002);
      x += dx * f;
      y += dy * f;
      z += dz * f;
      if (t.anteil >= 1) break;
      const rest = 1 - f;
      const n = (dx * t.nx + dy * t.ny + dz * t.nz) * rest;
      // Reibung: Am Boden rutscht nichts weit.
      const reib = t.ny > 0.6 ? 0.55 : 0.9;
      dx = (dx * rest - t.nx * n) * reib;
      dy = (dy * rest - t.ny * n) * reib;
      dz = (dz * rest - t.nz * n) * reib;
    }
    g[o] = x;
    g[o + 1] = y;
    g[o + 2] = z;
  }
}
