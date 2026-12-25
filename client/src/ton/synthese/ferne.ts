import type { Zufall } from '../../../../shared/mathe/zufall.ts';
import { faltePaar } from './fft.ts';
import { RATE, TAU, dB, filter, huelle, putze, rauschen, zufallFuer, type Blatt, type Klang, type Puffer } from './grund.ts';
import { aufLautheit } from './lautheit.ts';

/** Ferne Klänge enthalten kaum Höhen, dafür reicht die halbe Rate. */
export const FERN_RATE = 24000;
/** Energie des Halls im Verhältnis zum Schlag. */
const NASS = 0.55;

export interface Ferne {
  /** Tiefpass in Hz: So viel lässt die Luft übrig. */
  tief: number;
  /** Nachhall bis -60 dB in s. */
  hall: number;
}

/**
 * Antwort der Stadt auf einen fernen Knall: erst der Schlag selbst, dicht dahinter Streuung vom Boden, dann einzelne
 * Echos von Fassaden und ein Grollen, das mit der Zeit immer dumpfer wird.
 */
function stadtEcho(z: Zufall, { hall, tief }: Ferne): Puffer {
  const n = Math.round(hall * FERN_RATE);
  const d = rauschen(n, z);
  const echos: [number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const ab = 0.04 + 0.32 * z.f() ** 1.3;
    // Je später ein Echo, desto leiser: Sonst klingt es wie ein zweiter Schütze.
    echos.push([ab, dB(-9 - 40 * ab - 5 * z.f())]);
  }
  let y1 = 0;
  let y2 = 0;
  let energie = 0;
  let c = 0;
  for (let i = 0; i < n; i++) {
    const t = i / FERN_RATE;
    let a = 0.16 * Math.exp((-6.9 * i) / n) * Math.min(1, t / 0.04) + Math.exp(-t / 0.007) * Math.min(1, t / 0.001);
    for (const [ab, p] of echos) if (t > ab) a += p * Math.exp(-(t - ab) / 0.035) * Math.min(1, (t - ab) / 0.008);
    if (i % 32 === 0) c = 1 - Math.exp((-TAU * (300 + (tief * 1.5 - 300) * Math.exp((-3 * i) / n))) / FERN_RATE);
    y1 += c * (d[i]! * a - y1);
    y2 += c * (y1 - y2);
    d[i] = y2;
    energie += y2 * y2;
  }
  const g = Math.sqrt(NASS / energie);
  for (let i = 0; i < n; i++) d[i]! *= g;
  d[0]! += 1;
  return d;
}

function halbiereRate(d: Puffer): Puffer {
  const g = filter(filter(d.slice(), RATE, 'tief', 10000), RATE, 'tief', 10000, 1.3);
  const aus = new Float32Array(g.length >> 1);
  for (let i = 0; i < aus.length; i++) aus[i] = g[i * 2]!;
  return aus;
}

/** Macht aus zwei nahen Fassungen eines Knalls zwei ferne: dumpf, mit Echo der Stadt, ohne Mechanik. */
export function ausDerFerne(nah: readonly [Blatt, Blatt], name: string, f: Ferne, laut: number): Klang[] {
  const [a, b] = nah.map((x) => {
    const d = halbiereRate(x.d);
    filter(d, FERN_RATE, 'hoch', 70, 0.6);
    return filter(d, FERN_RATE, 'tief', f.tief, 0.55);
  }) as [Puffer, Puffer];
  const laenge = Math.round((f.hall * 0.85 + 0.15) * FERN_RATE);
  return faltePaar(a, b, stadtEcho(zufallFuer(name), f), laenge).map((d) => {
    huelle(d, FERN_RATE, [[0, 1], [laenge / FERN_RATE / 2, 1], [laenge / FERN_RATE, 0]]);
    return aufLautheit({ rate: FERN_RATE, kanaele: [putze(d, FERN_RATE, 0.1)] }, laut);
  });
}
