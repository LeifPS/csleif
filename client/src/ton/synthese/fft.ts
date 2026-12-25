import type { Puffer } from './grund.ts';

const drehungen = new Map<number, { c: Float64Array; s: Float64Array }>();

function drehung(n: number): { c: Float64Array; s: Float64Array } {
  let t = drehungen.get(n);
  if (t === undefined) {
    t = { c: new Float64Array(n / 2), s: new Float64Array(n / 2) };
    for (let i = 0; i < n / 2; i++) {
      t.c[i] = Math.cos((2 * Math.PI * i) / n);
      t.s[i] = -Math.sin((2 * Math.PI * i) / n);
    }
    drehungen.set(n, t);
  }
  return t;
}

/** Komplexe Fourier-Transformation an Ort und Stelle, Länge eine Zweierpotenz. Rückwärts durch Tauschen von re und im. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; (j & bit) !== 0; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const r = re[i]!;
      re[i] = re[j]!;
      re[j] = r;
      const m = im[i]!;
      im[i] = im[j]!;
      im[j] = m;
    }
  }
  const { c, s } = drehung(n);
  for (let laenge = 2; laenge <= n; laenge <<= 1) {
    const halb = laenge >> 1;
    const sprung = n / laenge;
    for (let i = 0; i < n; i += laenge) {
      for (let k = 0, w = 0; k < halb; k++, w += sprung) {
        const a = i + k;
        const b = a + halb;
        const tr = re[b]! * c[w]! - im[b]! * s[w]!;
        const ti = re[b]! * s[w]! + im[b]! * c[w]!;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a]! += tr;
        im[a]! += ti;
      }
    }
  }
}

/**
 * Faltet zwei Signale mit derselben Antwort. Beide stecken als Real- und Imaginärteil in einer Transformation,
 * das halbiert die Arbeit.
 */
export function faltePaar(a: Puffer, b: Puffer, antwort: Puffer, laenge: number): [Puffer, Puffer] {
  let n = 1;
  while (n < Math.max(a.length, b.length) + antwort.length) n <<= 1;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const hr = new Float64Array(n);
  const hi = new Float64Array(n);
  re.set(a);
  im.set(b);
  hr.set(antwort);
  fft(re, im);
  fft(hr, hi);
  for (let i = 0; i < n; i++) {
    const r = re[i]! * hr[i]! - im[i]! * hi[i]!;
    im[i] = re[i]! * hi[i]! + im[i]! * hr[i]!;
    re[i] = r;
  }
  fft(im, re);
  const x = new Float32Array(laenge);
  const y = new Float32Array(laenge);
  for (let i = 0; i < Math.min(n, laenge); i++) {
    x[i] = re[i]! / n;
    y[i] = im[i]! / n;
  }
  return [x, y];
}
