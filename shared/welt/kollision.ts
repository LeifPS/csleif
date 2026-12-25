import type { Konvex } from './konvex.ts';

/** Was ein Block aufhält. Mehrere Bits können gesetzt sein. */
export const MASKE_SPIELER = 1;
export const MASKE_KUGEL = 2;
export const MASKE_SICHT = 4;
export const MASKE_KAPSEL = 8;
export const MASKE_NEBEL = 16;
export const MASKE_ALLES = 31;

/** Abstand, den bewegte Kästen zu Flächen halten, damit Rundungsfehler sie nie in eine Wand schieben. */
export const KONTAKT_EPS = 1 / 512;

export interface Block {
  form: Konvex;
  /** Index in die Materialtabelle. Bestimmt Schritte und Einschläge auf der Oberseite. */
  material: number;
  /** Woraus der Block innen besteht, falls das von der Oberseite abweicht: Das zählt für Durchschüsse. */
  kern?: number;
  /** Kombination aus MASKE_*. */
  maske: number;
  /** Nummer der Glasscheibe oder -1. Zerbrochene Scheiben halten nichts mehr auf. */
  glas: number;
}

/** Ergebnis einer Kastenfahrt. Wird wiederverwendet, damit im Takt kein Speichermüll entsteht. */
export interface Treffer {
  /** Zurückgelegter Anteil der Strecke, 0 bis 1. */
  anteil: number;
  nx: number;
  ny: number;
  nz: number;
  /** Getroffener Block oder -1. */
  block: number;
  /** Nummer des beweglichen Körpers oder -1, wenn der Treffer zur festen Welt gehört. */
  koerper: number;
  /** Der Start lag in einem Block. */
  startFest: boolean;
  /** Start und Ende lagen im selben Block. */
  ganzFest: boolean;
}

export function neuerTreffer(): Treffer {
  return { anteil: 1, nx: 0, ny: 0, nz: 0, block: -1, koerper: -1, startFest: false, ganzFest: false };
}

export function leereTreffer(t: Treffer): void {
  t.anteil = 1;
  t.nx = 0;
  t.ny = 0;
  t.nz = 0;
  t.block = -1;
  t.koerper = -1;
  t.startFest = false;
  t.ganzFest = false;
}

const MAX_INTERVALLE = 96;

/** Alle Blöcke entlang eines Strahls mit Ein- und Austritt, nach Eintritt sortiert. */
export class StrahlListe {
  anzahl = 0;
  readonly ein = new Float64Array(MAX_INTERVALLE);
  readonly aus = new Float64Array(MAX_INTERVALLE);
  readonly block = new Int32Array(MAX_INTERVALLE);
  readonly koerper = new Int32Array(MAX_INTERVALLE);
  /** Eintritts- und Austrittsnormalen, je drei Werte. */
  readonly einN = new Float64Array(MAX_INTERVALLE * 3);
  readonly ausN = new Float64Array(MAX_INTERVALLE * 3);

  leeren(): void {
    this.anzahl = 0;
  }

  fuegeEin(ein: number, aus: number, block: number, koerper: number, ex: number, ey: number, ez: number, ax: number, ay: number, az: number): void {
    let i: number;
    if (this.anzahl < MAX_INTERVALLE) i = this.anzahl++;
    else if (ein >= this.ein[MAX_INTERVALLE - 1]!) return;
    else i = MAX_INTERVALLE - 1;
    while (i > 0 && this.ein[i - 1]! > ein) {
      this.ein[i] = this.ein[i - 1]!;
      this.aus[i] = this.aus[i - 1]!;
      this.block[i] = this.block[i - 1]!;
      this.koerper[i] = this.koerper[i - 1]!;
      for (let k = 0; k < 3; k++) {
        this.einN[i * 3 + k] = this.einN[(i - 1) * 3 + k]!;
        this.ausN[i * 3 + k] = this.ausN[(i - 1) * 3 + k]!;
      }
      i--;
    }
    this.ein[i] = ein;
    this.aus[i] = aus;
    this.block[i] = block;
    this.koerper[i] = koerper;
    this.einN[i * 3] = ex;
    this.einN[i * 3 + 1] = ey;
    this.einN[i * 3 + 2] = ez;
    this.ausN[i * 3] = ax;
    this.ausN[i * 3 + 1] = ay;
    this.ausN[i * 3 + 2] = az;
  }
}

const BLATT_GROESSE = 3;
const stapel = new Int32Array(128);

/**
 * Feste Geometrie aus konvexen Blöcken in einem Hüllkörperbaum. Beantwortet drei Fragen:
 * Wie weit kommt ein Kasten? Was liegt auf einem Strahl? Ist hier Platz?
 */
export class Blockwelt {
  readonly bloecke: readonly Block[];
  private readonly ebenen: Float64Array;
  private readonly ebenenStart: Int32Array;
  private readonly ebenenAlle: Int32Array;
  private readonly ebenenEcht: Int32Array;
  private readonly maske: Int32Array;
  private readonly glas: Int32Array;
  private readonly reihenfolge: Int32Array;
  private readonly grenzen: Float64Array;
  /** Innerer Knoten: Index des rechten Kindes (das linke folgt direkt). Blatt: Start in `reihenfolge`. */
  private readonly ziel: Int32Array;
  /** 0 für innere Knoten, sonst Zahl der Blöcke im Blatt. */
  private readonly menge: Int32Array;
  private readonly achse: Uint8Array;
  readonly min: [number, number, number] = [0, 0, 0];
  readonly max: [number, number, number] = [0, 0, 0];

  constructor(bloecke: readonly Block[]) {
    this.bloecke = bloecke;
    const n = bloecke.length;
    let summe = 0;
    for (const b of bloecke) summe += b.form.anzahlEbenen;
    this.ebenen = new Float64Array(summe * 4);
    this.ebenenStart = new Int32Array(n);
    this.ebenenAlle = new Int32Array(n);
    this.ebenenEcht = new Int32Array(n);
    this.maske = new Int32Array(n);
    this.glas = new Int32Array(n);
    let versatz = 0;
    bloecke.forEach((b, i) => {
      this.ebenen.set(b.form.ebenen, versatz * 4);
      this.ebenenStart[i] = versatz * 4;
      this.ebenenAlle[i] = b.form.anzahlEbenen;
      this.ebenenEcht[i] = b.form.echteEbenen;
      this.maske[i] = b.maske;
      this.glas[i] = b.glas;
      versatz += b.form.anzahlEbenen;
    });

    const maxKnoten = Math.max(1, n * 2);
    this.reihenfolge = new Int32Array(n);
    for (let i = 0; i < n; i++) this.reihenfolge[i] = i;
    this.grenzen = new Float64Array(maxKnoten * 6);
    this.ziel = new Int32Array(maxKnoten);
    this.menge = new Int32Array(maxKnoten);
    this.achse = new Uint8Array(maxKnoten);
    this.baue();
    if (n > 0) {
      for (let i = 0; i < 3; i++) {
        this.min[i] = this.grenzen[i]!;
        this.max[i] = this.grenzen[i + 3]!;
      }
    }
  }

  private baue(): void {
    const n = this.bloecke.length;
    if (n === 0) {
      this.menge[0] = 0;
      this.ziel[0] = -1;
      return;
    }
    let naechster = 0;
    const g = this.grenzen;
    const r = this.reihenfolge;
    const bl = this.bloecke;
    const mitte = (i: number, a: number): number => bl[i]!.form.min[a]! + bl[i]!.form.max[a]!;
    const teile = (start: number, ende: number): number => {
      const knoten = naechster++;
      const o = knoten * 6;
      for (let a = 0; a < 3; a++) {
        let lo = Infinity;
        let hi = -Infinity;
        for (let i = start; i < ende; i++) {
          lo = Math.min(lo, bl[r[i]!]!.form.min[a]!);
          hi = Math.max(hi, bl[r[i]!]!.form.max[a]!);
        }
        g[o + a] = lo;
        g[o + a + 3] = hi;
      }
      const zahl = ende - start;
      if (zahl <= BLATT_GROESSE) {
        this.menge[knoten] = zahl;
        this.ziel[knoten] = start;
        return knoten;
      }
      // Beste Teilung nach Oberflächenmaß über alle drei Achsen suchen.
      let besteKosten = Infinity;
      let besteAchse = 0;
      let besteStelle = start + (zahl >> 1);
      const links = new Float64Array(zahl);
      for (let a = 0; a < 3; a++) {
        const teil = Array.from(r.subarray(start, ende)).sort((x, y) => mitte(x, a) - mitte(y, a) || x - y);
        const huelle = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        const flaeche = (): number => {
          const dx = huelle[3]! - huelle[0]!;
          const dy = huelle[4]! - huelle[1]!;
          const dz = huelle[5]! - huelle[2]!;
          return dx * dy + dy * dz + dz * dx;
        };
        const erweitere = (b: number): void => {
          const f = bl[b]!.form;
          for (let k = 0; k < 3; k++) {
            huelle[k] = Math.min(huelle[k]!, f.min[k]!);
            huelle[k + 3] = Math.max(huelle[k + 3]!, f.max[k]!);
          }
        };
        for (let i = 0; i < zahl; i++) {
          erweitere(teil[i]!);
          links[i] = flaeche();
        }
        huelle.fill(Infinity, 0, 3);
        huelle.fill(-Infinity, 3, 6);
        for (let i = zahl - 1; i > 0; i--) {
          erweitere(teil[i]!);
          const kosten = links[i - 1]! * i + flaeche() * (zahl - i);
          if (kosten < besteKosten) {
            besteKosten = kosten;
            besteAchse = a;
            besteStelle = start + i;
          }
        }
      }
      const sortiert = Array.from(r.subarray(start, ende)).sort((x, y) => mitte(x, besteAchse) - mitte(y, besteAchse) || x - y);
      r.set(sortiert, start);
      this.menge[knoten] = 0;
      this.achse[knoten] = besteAchse;
      teile(start, besteStelle);
      this.ziel[knoten] = teile(besteStelle, ende);
      return knoten;
    };
    teile(0, n);
  }

  /**
   * Schiebt einen achsenparallelen Kasten (Mittelpunkt, halbe Maße) von s nach e.
   * `aus.anteil` wird nur verkleinert: So lassen sich mehrere Welten nacheinander prüfen.
   */
  fahreKasten(
    sx: number,
    sy: number,
    sz: number,
    ex: number,
    ey: number,
    ez: number,
    hx: number,
    hy: number,
    hz: number,
    maske: number,
    kaputt: Uint8Array | null,
    aus: Treffer,
  ): void {
    if (this.bloecke.length === 0) return;
    const dx = ex - sx;
    const dy = ey - sy;
    const dz = ez - sz;
    const rx = hx + 0.01;
    const ry = hy + 0.01;
    const rz = hz + 0.01;
    const istStrahl = hx === 0 && hy === 0 && hz === 0;
    const ix = dx !== 0 ? 1 / dx : 0;
    const iy = dy !== 0 ? 1 / dy : 0;
    const iz = dz !== 0 ? 1 / dz : 0;
    const g = this.grenzen;
    const eb = this.ebenen;
    let tiefe = 0;
    stapel[tiefe++] = 0;
    while (tiefe > 0) {
      const k = stapel[--tiefe]!;
      const o = k * 6;
      let t0 = 0;
      let t1 = aus.anteil;
      if (dx !== 0) {
        const a = (g[o]! - rx - sx) * ix;
        const b = (g[o + 3]! + rx - sx) * ix;
        if (a < b) {
          if (a > t0) t0 = a;
          if (b < t1) t1 = b;
        } else {
          if (b > t0) t0 = b;
          if (a < t1) t1 = a;
        }
        if (t0 > t1) continue;
      } else if (sx < g[o]! - rx || sx > g[o + 3]! + rx) continue;
      if (dy !== 0) {
        const a = (g[o + 1]! - ry - sy) * iy;
        const b = (g[o + 4]! + ry - sy) * iy;
        if (a < b) {
          if (a > t0) t0 = a;
          if (b < t1) t1 = b;
        } else {
          if (b > t0) t0 = b;
          if (a < t1) t1 = a;
        }
        if (t0 > t1) continue;
      } else if (sy < g[o + 1]! - ry || sy > g[o + 4]! + ry) continue;
      if (dz !== 0) {
        const a = (g[o + 2]! - rz - sz) * iz;
        const b = (g[o + 5]! + rz - sz) * iz;
        if (a < b) {
          if (a > t0) t0 = a;
          if (b < t1) t1 = b;
        } else {
          if (b > t0) t0 = b;
          if (a < t1) t1 = a;
        }
        if (t0 > t1) continue;
      } else if (sz < g[o + 2]! - rz || sz > g[o + 5]! + rz) continue;

      const zahl = this.menge[k]!;
      if (zahl === 0) {
        const rechts = this.ziel[k]!;
        const a = this.achse[k]!;
        const richtung = a === 0 ? dx : a === 1 ? dy : dz;
        if (richtung >= 0) {
          stapel[tiefe++] = rechts;
          stapel[tiefe++] = k + 1;
        } else {
          stapel[tiefe++] = k + 1;
          stapel[tiefe++] = rechts;
        }
        continue;
      }
      const start = this.ziel[k]!;
      for (let i = start; i < start + zahl; i++) {
        const b = this.reihenfolge[i]!;
        if ((this.maske[b]! & maske) === 0) continue;
        if (kaputt !== null && this.glas[b]! >= 0 && kaputt[this.glas[b]!] !== 0) continue;
        let p = this.ebenenStart[b]!;
        const ende = p + (istStrahl ? this.ebenenEcht[b]! : this.ebenenAlle[b]!) * 4;
        let ein = -1;
        let raus = 1;
        let ne = -1;
        let startDraussen = false;
        let endeDraussen = false;
        let daneben = false;
        for (; p < ende; p += 4) {
          const nx = eb[p]!;
          const ny = eb[p + 1]!;
          const nz = eb[p + 2]!;
          const versatz = eb[p + 3]! + (nx < 0 ? -nx : nx) * hx + (ny < 0 ? -ny : ny) * hy + (nz < 0 ? -nz : nz) * hz;
          const d1 = nx * sx + ny * sy + nz * sz - versatz;
          const d2 = nx * ex + ny * ey + nz * ez - versatz;
          if (d1 > 0) startDraussen = true;
          if (d2 > 0) endeDraussen = true;
          if (d1 > 0 && (d2 >= KONTAKT_EPS || d2 >= d1)) {
            daneben = true;
            break;
          }
          if (d1 <= 0 && d2 <= 0) continue;
          if (d1 > d2) {
            let f = (d1 - KONTAKT_EPS) / (d1 - d2);
            if (f < 0) f = 0;
            if (f > ein) {
              ein = f;
              ne = p;
            }
          } else {
            let f = (d1 + KONTAKT_EPS) / (d1 - d2);
            if (f > 1) f = 1;
            if (f < raus) raus = f;
          }
        }
        if (daneben) continue;
        if (!startDraussen) {
          aus.startFest = true;
          if (!endeDraussen) {
            aus.ganzFest = true;
            aus.anteil = 0;
            aus.block = b;
            aus.koerper = -1;
          }
          continue;
        }
        if (ein < raus && ein > -1 && ein < aus.anteil) {
          aus.anteil = ein;
          aus.nx = eb[ne]!;
          aus.ny = eb[ne + 1]!;
          aus.nz = eb[ne + 2]!;
          aus.block = b;
          aus.koerper = -1;
        }
      }
    }
  }

  /** Sammelt alle Blöcke entlang eines Strahls (Richtung mit Länge 1) bis zur Entfernung `max`. */
  sammleStrahl(
    sx: number,
    sy: number,
    sz: number,
    dx: number,
    dy: number,
    dz: number,
    max: number,
    maske: number,
    kaputt: Uint8Array | null,
    koerper: number,
    aus: StrahlListe,
  ): void {
    if (this.bloecke.length === 0) return;
    const g = this.grenzen;
    const eb = this.ebenen;
    const ix = dx !== 0 ? 1 / dx : 0;
    const iy = dy !== 0 ? 1 / dy : 0;
    const iz = dz !== 0 ? 1 / dz : 0;
    let tiefe = 0;
    stapel[tiefe++] = 0;
    while (tiefe > 0) {
      const k = stapel[--tiefe]!;
      if (!strahlTrifftHuelle(g, k * 6, sx, sy, sz, dx, dy, dz, ix, iy, iz, max)) continue;
      const zahl = this.menge[k]!;
      if (zahl === 0) {
        stapel[tiefe++] = this.ziel[k]!;
        stapel[tiefe++] = k + 1;
        continue;
      }
      const start = this.ziel[k]!;
      for (let i = start; i < start + zahl; i++) {
        const b = this.reihenfolge[i]!;
        if ((this.maske[b]! & maske) === 0) continue;
        if (kaputt !== null && this.glas[b]! >= 0 && kaputt[this.glas[b]!] !== 0) continue;
        let p = this.ebenenStart[b]!;
        const ende = p + this.ebenenEcht[b]! * 4;
        let ein = -Infinity;
        let raus = Infinity;
        let ne = -1;
        let na = -1;
        let daneben = false;
        for (; p < ende; p += 4) {
          const nx = eb[p]!;
          const ny = eb[p + 1]!;
          const nz = eb[p + 2]!;
          const abstand = eb[p + 3]! - (nx * sx + ny * sy + nz * sz);
          const neigung = nx * dx + ny * dy + nz * dz;
          if (neigung === 0) {
            if (abstand < 0) {
              daneben = true;
              break;
            }
            continue;
          }
          const t = abstand / neigung;
          if (neigung < 0) {
            if (t > ein) {
              ein = t;
              ne = p;
            }
          } else if (t < raus) {
            raus = t;
            na = p;
          }
          if (ein > raus) {
            daneben = true;
            break;
          }
        }
        if (daneben || raus <= 0 || ein >= max) continue;
        const e = ein > 0 ? ein : 0;
        aus.fuegeEin(
          e,
          raus,
          b,
          koerper,
          ne >= 0 ? eb[ne]! : -dx,
          ne >= 0 ? eb[ne + 1]! : -dy,
          ne >= 0 ? eb[ne + 2]! : -dz,
          na >= 0 ? eb[na]! : dx,
          na >= 0 ? eb[na + 1]! : dy,
          na >= 0 ? eb[na + 2]! : dz,
        );
      }
    }
  }

  /** Ist die Strecke zwischen zwei Punkten frei? Bricht beim ersten Hindernis ab. */
  streckeFrei(sx: number, sy: number, sz: number, ex: number, ey: number, ez: number, maske: number, kaputt: Uint8Array | null): boolean {
    if (this.bloecke.length === 0) return true;
    const dx = ex - sx;
    const dy = ey - sy;
    const dz = ez - sz;
    const g = this.grenzen;
    const eb = this.ebenen;
    const ix = dx !== 0 ? 1 / dx : 0;
    const iy = dy !== 0 ? 1 / dy : 0;
    const iz = dz !== 0 ? 1 / dz : 0;
    let tiefe = 0;
    stapel[tiefe++] = 0;
    while (tiefe > 0) {
      const k = stapel[--tiefe]!;
      if (!strahlTrifftHuelle(g, k * 6, sx, sy, sz, dx, dy, dz, ix, iy, iz, 1)) continue;
      const zahl = this.menge[k]!;
      if (zahl === 0) {
        stapel[tiefe++] = this.ziel[k]!;
        stapel[tiefe++] = k + 1;
        continue;
      }
      const start = this.ziel[k]!;
      for (let i = start; i < start + zahl; i++) {
        const b = this.reihenfolge[i]!;
        if ((this.maske[b]! & maske) === 0) continue;
        if (kaputt !== null && this.glas[b]! >= 0 && kaputt[this.glas[b]!] !== 0) continue;
        let p = this.ebenenStart[b]!;
        const ende = p + this.ebenenEcht[b]! * 4;
        let ein = 0;
        let raus = 1;
        for (; p < ende; p += 4) {
          const nx = eb[p]!;
          const ny = eb[p + 1]!;
          const nz = eb[p + 2]!;
          const abstand = eb[p + 3]! - (nx * sx + ny * sy + nz * sz);
          const neigung = nx * dx + ny * dy + nz * dz;
          if (neigung === 0) {
            if (abstand <= 0) {
              ein = 2;
              break;
            }
            continue;
          }
          const t = abstand / neigung;
          if (neigung < 0) {
            if (t > ein) ein = t;
          } else if (t < raus) raus = t;
          if (ein >= raus) break;
        }
        if (ein < raus) return false;
      }
    }
    return true;
  }

  /** Passt ein Kasten an diese Stelle, ohne einen Block zu überlappen? Gibt den störenden Block oder -1 zurück. */
  ueberlappung(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, maske: number, kaputt: Uint8Array | null): number {
    if (this.bloecke.length === 0) return -1;
    const g = this.grenzen;
    const eb = this.ebenen;
    let tiefe = 0;
    stapel[tiefe++] = 0;
    while (tiefe > 0) {
      const k = stapel[--tiefe]!;
      const o = k * 6;
      if (cx + hx <= g[o]! || cx - hx >= g[o + 3]! || cy + hy <= g[o + 1]! || cy - hy >= g[o + 4]! || cz + hz <= g[o + 2]! || cz - hz >= g[o + 5]!) continue;
      const zahl = this.menge[k]!;
      if (zahl === 0) {
        stapel[tiefe++] = this.ziel[k]!;
        stapel[tiefe++] = k + 1;
        continue;
      }
      const start = this.ziel[k]!;
      for (let i = start; i < start + zahl; i++) {
        const b = this.reihenfolge[i]!;
        if ((this.maske[b]! & maske) === 0) continue;
        if (kaputt !== null && this.glas[b]! >= 0 && kaputt[this.glas[b]!] !== 0) continue;
        let p = this.ebenenStart[b]!;
        const ende = p + this.ebenenAlle[b]! * 4;
        let innen = true;
        for (; p < ende; p += 4) {
          const nx = eb[p]!;
          const ny = eb[p + 1]!;
          const nz = eb[p + 2]!;
          const versatz = eb[p + 3]! + (nx < 0 ? -nx : nx) * hx + (ny < 0 ? -ny : ny) * hy + (nz < 0 ? -nz : nz) * hz;
          if (nx * cx + ny * cy + nz * cz - versatz >= 0) {
            innen = false;
            break;
          }
        }
        if (innen) return b;
      }
    }
    return -1;
  }
}

function strahlTrifftHuelle(
  g: Float64Array,
  o: number,
  sx: number,
  sy: number,
  sz: number,
  dx: number,
  dy: number,
  dz: number,
  ix: number,
  iy: number,
  iz: number,
  max: number,
): boolean {
  let t0 = 0;
  let t1 = max;
  if (dx !== 0) {
    const a = (g[o]! - sx) * ix;
    const b = (g[o + 3]! - sx) * ix;
    if (a < b) {
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
    } else {
      if (b > t0) t0 = b;
      if (a < t1) t1 = a;
    }
    if (t0 > t1) return false;
  } else if (sx < g[o]! || sx > g[o + 3]!) return false;
  if (dy !== 0) {
    const a = (g[o + 1]! - sy) * iy;
    const b = (g[o + 4]! - sy) * iy;
    if (a < b) {
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
    } else {
      if (b > t0) t0 = b;
      if (a < t1) t1 = a;
    }
    if (t0 > t1) return false;
  } else if (sy < g[o + 1]! || sy > g[o + 4]!) return false;
  if (dz !== 0) {
    const a = (g[o + 2]! - sz) * iz;
    const b = (g[o + 5]! - sz) * iz;
    if (a < b) {
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
    } else {
      if (b > t0) t0 = b;
      if (a < t1) t1 = a;
    }
    if (t0 > t1) return false;
  } else if (sz < g[o + 2]! || sz > g[o + 5]!) return false;
  return true;
}
