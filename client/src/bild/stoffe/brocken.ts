import { klemme, mix } from '../../../../shared/mathe/mathe.ts';
import type { Leinwand } from './leinwand.ts';

/** Kiesel, Splittkorn oder Erdklumpen. Maße in m. */
export interface Brocken {
  x: number;
  y: number;
  /** Halbmesser längs und quer, a >= b. */
  a: number;
  b: number;
  winkel: number;
  /** Höhe des Rands und Wölbung darüber. */
  basis: number;
  hoch: number;
  /** Neigung entlang u und v. */
  kx: number;
  ky: number;
  ton: number;
  farbig: number;
  rau: number;
  /** Abweichung vom Oval, drei- und viereckig. Bei sehr schmalen Formen 0 lassen, sonst zerfallen sie. */
  e3: number;
  e4: number;
}

/** Legt einen Brocken auf das, was schon da ist. Ränder sind geglättet. */
export function lege(l: Leinwand, s: Brocken): void {
  const { px, h, ton, rau, r, g, b } = l;
  const c = Math.cos(s.winkel);
  const w = Math.sin(s.winkel);
  const weit = s.a * 1.25 + px;
  const [R, G, B] = l.grund;
  const fr = R * (1 + 0.6 * s.farbig);
  const fb = B * (1 - 0.8 * s.farbig);
  l.stempel(s.x, s.y, weit, weit, (i, dx, dy) => {
    const p = (dx * c + dy * w) / s.a;
    const q = (dy * c - dx * w) / s.b;
    const p2 = p * p;
    const q2 = q * q;
    const d2 = p2 + q2 + s.e3 * p * (p2 - 3 * q2) + s.e4 * (p2 * p2 - 6 * p2 * q2 + q2 * q2);
    if (d2 > 2.5) return;
    const e = d2 > 0 ? (d2 < 1 ? d2 : 1) : 0;
    const deckung = klemme(((1 - (d2 > 0 ? Math.sqrt(d2) : 0)) * s.b) / px + 0.5, 0, 1);
    if (deckung === 0) return;
    h[i] = mix(h[i]!, s.basis + s.kx * dx + s.ky * dy + s.hoch * Math.sqrt(1 - e * e * 0.98), deckung);
    ton[i] = mix(ton[i]!, s.ton * (1.06 - 0.16 * e), deckung);
    rau[i] = mix(rau[i]!, s.rau, deckung);
    r[i] = mix(r[i]!, fr, deckung);
    g[i] = mix(g[i]!, G, deckung);
    b[i] = mix(b[i]!, fb, deckung);
  });
}
