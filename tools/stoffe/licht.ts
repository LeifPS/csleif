import type { StoffBild } from '../../client/src/bild/stoffe/index.ts';
import { farbeLinear } from '../../shared/karten/bau.ts';
import type { Vek } from '../../shared/karten/karte.ts';

/** Eine Stelle der Oberfläche, wie sie der Renderer aus den Texturen liest. Farben linear, Normale im Raum der Kachel. */
export interface Stelle {
  r: number;
  g: number;
  b: number;
  rau: number;
  nx: number;
  ny: number;
  nz: number;
  /** Verdeckung, bei Gitter und Laub die Lochmaske. */
  frei: number;
  metall: number;
}

export const neueStelle = (): Stelle => ({ r: 0, g: 0, b: 0, rau: 1, nx: 0, ny: 0, nz: 1, frei: 1, metall: 0 });

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** Mittelt `k` mal `k` Pixel ab (x, y). Mit k = 1 ist das genau ein Pixel. */
export function lies(bild: StoffBild, n: number, x: number, y: number, k: number, s: Stelle): void {
  const { farbe, struktur } = bild;
  let r = 0;
  let g = 0;
  let b = 0;
  let rau = 0;
  let nx = 0;
  let ny = 0;
  let frei = 0;
  let metall = 0;
  for (let j = 0; j < k; j++) {
    const o = ((y + j) & (n - 1)) * n;
    for (let i = 0; i < k; i++) {
      const q = (o + ((x + i) & (n - 1))) * 4;
      r += LINEAR[farbe[q]!]!;
      g += LINEAR[farbe[q + 1]!]!;
      b += LINEAR[farbe[q + 2]!]!;
      rau += farbe[q + 3]!;
      nx += struktur[q]! - 128;
      ny += struktur[q + 1]! - 128;
      frei += struktur[q + 2]!;
      metall += struktur[q + 3]!;
    }
  }
  const f = 1 / (k * k);
  s.r = r * f;
  s.g = g * f;
  s.b = b * f;
  s.rau = (rau * f) / 255;
  s.nx = (nx * f) / 127;
  s.ny = (ny * f) / 127;
  s.nz = Math.sqrt(Math.max(0, 1 - s.nx * s.nx - s.ny * s.ny));
  s.frei = (frei * f) / 255;
  s.metall = (metall * f) / 255;
}

export const NATRIUM = farbeLinear('#ffb45e');
export const ROEHRE = farbeLinear('#dfe9f5');
const NACHT = farbeLinear('#5a7ba6');

/**
 * Licht einer Lampe an einer Stelle: Streulicht und Glanz nach GGX, gleiche Formel wie im Spiel.
 * `l` zeigt zur Lampe, `v` zum Auge, beide im Raum der Kachel (u, v, von der Fläche weg) und mit Länge 1.
 */
export function beleuchte(s: Stelle, lx: number, ly: number, lz: number, vx: number, vy: number, vz: number, staerke: number, farbe: Vek, aus: Float64Array): void {
  const nl = s.nx * lx + s.ny * ly + s.nz * lz;
  if (nl <= 0 || lz <= 0) return;
  const hx = lx + vx;
  const hy = ly + vy;
  const hz = lz + vz;
  const hl = 1 / Math.sqrt(hx * hx + hy * hy + hz * hz);
  const nh = Math.max(0, (s.nx * hx + s.ny * hy + s.nz * hz) * hl);
  const lh = Math.max(0, (lx * hx + ly * hy + lz * hz) * hl);
  const nv = Math.max(1e-3, s.nx * vx + s.ny * vy + s.nz * vz);
  const a = Math.max(0.003, s.rau * s.rau);
  const a2 = a * a;
  const d = nh * nh * (a2 - 1) + 1;
  const k = a * 0.5;
  const glanz = Math.min(24, ((a2 / (d * d)) * 0.25 * nl) / ((nl * (1 - k) + k) * (nv * (1 - k) + k)));
  const e = 1 - lh;
  const fresnel = e * e * e * e * e;
  const matt = 1 - s.metall;
  aus[0]! += staerke * farbe[0] * (s.r * matt * nl + (0.04 * matt + s.r * s.metall) * (1 - fresnel) * glanz + fresnel * glanz);
  aus[1]! += staerke * farbe[1] * (s.g * matt * nl + (0.04 * matt + s.g * s.metall) * (1 - fresnel) * glanz + fresnel * glanz);
  aus[2]! += staerke * farbe[2] * (s.b * matt * nl + (0.04 * matt + s.b * s.metall) * (1 - fresnel) * glanz + fresnel * glanz);
}

/** Kühles Grundlicht ohne Richtung, in Fugen gedämpft. Metall wirft davon weniger zurück. */
export function grundlicht(s: Stelle, staerke: number, frei: number, aus: Float64Array): void {
  const f = staerke * frei * (1 - 0.5 * s.metall);
  aus[0]! += f * NACHT[0] * s.r;
  aus[1]! += f * NACHT[1] * s.g;
  aus[2]! += f * NACHT[2] * s.b;
}

/** Tonwertkurve (Näherung an ACES nach Narkowicz) und Umrechnung nach sRGB. */
export function entwickle(x: number): number {
  const y = Math.max(0, x);
  const t = Math.min(1, (y * (2.51 * y + 0.03)) / (y * (2.43 * y + 0.59) + 0.14));
  return 255 * (t <= 0.0031308 ? 12.92 * t : 1.055 * t ** (1 / 2.4) - 0.055);
}
