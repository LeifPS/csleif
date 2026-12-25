import { filter, klemme, type Klang, type Puffer } from './grund.ts';

/** K-Bewertung nach ITU-R BS.1770: Höhenanhebung durch den Kopf und Tiefensperre, für beliebige Abtastraten. */
export function kBewertung(d: Puffer, rate: number): Puffer {
  const k = d.slice();
  filter(k, rate, 'hochregal', 1682, Math.SQRT1_2, 4);
  return filter(k, rate, 'hoch', 38, 0.5);
}

/** Lautheit des lautesten Fensters von 0,4 s in LUFS (Momentan-Lautheit). Kürzere Klänge zählen, als folgte Stille. */
export function lautheit(k: Klang, fenster = 0.4): number {
  const n = Math.round(fenster * k.rate);
  const kanaele = k.kanaele.map((d) => kBewertung(d, k.rate));
  const laenge = kanaele[0]!.length;
  let summe = 0;
  let max = 0;
  for (let i = 0; i < laenge; i++) {
    for (const d of kanaele) {
      summe += d[i]! * d[i]!;
      if (i >= n) summe -= d[i - n]! * d[i - n]!;
    }
    if (summe > max) max = summe;
  }
  return -0.691 + 10 * Math.log10(max / n + 1e-12);
}

export function spitze(k: Klang): number {
  let s = 0;
  for (const d of k.kanaele) for (let i = 0; i < d.length; i++) s = Math.max(s, Math.abs(d[i]!));
  return s;
}

/**
 * Bringt einen Klang auf `ziel` LUFS. Spitzen über `grenze` werden weich gestaucht statt abgeschnitten;
 * danach wird einmal nachgeregelt, weil das Stauchen Lautheit kostet.
 */
export function aufLautheit(k: Klang, ziel: number, grenze = 0.95): Klang {
  for (let runde = 0, gekappt = true; runde < 2 && gekappt; runde++) {
    const g = 10 ** ((ziel - lautheit(k)) / 20);
    gekappt = false;
    const knick = grenze * 0.6;
    const raum = grenze - knick;
    for (const d of k.kanaele) {
      for (let i = 0; i < d.length; i++) {
        const x = d[i]! * g;
        const a = Math.abs(x);
        if (a <= knick) d[i] = x;
        else {
          d[i] = Math.sign(x) * (knick + raum * Math.tanh(klemme((a - knick) / raum, 0, 20)));
          gekappt = true;
        }
      }
    }
  }
  return k;
}
