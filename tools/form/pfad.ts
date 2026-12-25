import { betrag, einheit, kreuz, minus, skalar, type Punkt3 } from './matrix.ts';

/** Weiche Kurve durch alle Punkte (zentripetales Catmull-Rom, schwingt nicht über). `stufen` je Abschnitt. */
export function kurve(punkte: readonly Punkt3[], stufen = 8, geschlossen = false): Punkt3[] {
  const n = punkte.length;
  if (n < 3 && !geschlossen) return [...punkte];
  const hole = (i: number): Punkt3 => {
    if (geschlossen) return punkte[((i % n) + n) % n]!;
    if (i < 0) return spiegel(punkte[0]!, punkte[1]!);
    if (i >= n) return spiegel(punkte[n - 1]!, punkte[n - 2]!);
    return punkte[i]!;
  };
  const aus: Punkt3[] = [];
  const zahl = geschlossen ? n : n - 1;
  for (let i = 0; i < zahl; i++) {
    const p = [hole(i - 1), hole(i), hole(i + 1), hole(i + 2)] as const;
    const t: [number, number, number, number] = [0, 0, 0, 0];
    for (let k = 1; k < 4; k++) t[k] = t[k - 1]! + Math.max(Math.sqrt(betrag(minus(p[k]!, p[k - 1]!))), 1e-6);
    for (let s = 0; s < stufen; s++) {
      const x = t[1] + ((t[2] - t[1]) * s) / stufen;
      const misch = (a: Punkt3, b: Punkt3, ta: number, tb: number): Punkt3 => {
        const f = (x - ta) / (tb - ta);
        return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
      };
      const a1 = misch(p[0], p[1], t[0], t[1]);
      const a2 = misch(p[1], p[2], t[1], t[2]);
      const a3 = misch(p[2], p[3], t[2], t[3]);
      aus.push(misch(misch(a1, a2, t[0], t[2]), misch(a2, a3, t[1], t[3]), t[1], t[2]));
    }
  }
  if (!geschlossen) aus.push(punkte[n - 1]!);
  return aus;
}

const spiegel = (a: Punkt3, b: Punkt3): Punkt3 => [2 * a[0] - b[0], 2 * a[1] - b[1], 2 * a[2] - b[2]];

/** Gerade Strecken mit Bögen an den Knicken, für Kabel, Bügel und Rohrleitungen. `stufen` je 90°. */
export function bogenzug(punkte: readonly Punkt3[], radius: number | readonly number[], stufen = 6): Punkt3[] {
  const aus: Punkt3[] = [punkte[0]!];
  for (let i = 1; i + 1 < punkte.length; i++) {
    const p = punkte[i]!;
    const hin = minus(p, punkte[i - 1]!);
    const weg = minus(punkte[i + 1]!, p);
    const a = einheit(hin);
    const b = einheit(weg);
    const w = Math.acos(Math.max(-1, Math.min(1, skalar(a, b))));
    const platz = Math.min(betrag(hin) * (i === 1 ? 1 : 0.5), betrag(weg) * (i + 2 === punkte.length ? 1 : 0.5));
    const r = Math.min(typeof radius === 'number' ? radius : (radius[i] ?? 0), platz / Math.max(Math.tan(w / 2), 1e-9));
    if (w < 1e-4 || r <= 0) {
      aus.push(p);
      continue;
    }
    const t = r * Math.tan(w / 2);
    // Drehachse des Bogens und Richtung vom Mittelpunkt zum ersten Bogenpunkt
    const achse = einheit(kreuz(a, b));
    const nach = kreuz(a, achse);
    const m: Punkt3 = [p[0] - a[0] * t - nach[0] * r, p[1] - a[1] * t - nach[1] * r, p[2] - a[2] * t - nach[2] * r];
    const zahl = Math.max(2, Math.ceil((stufen * w) / (Math.PI / 2) - 1e-6));
    for (let j = 0; j <= zahl; j++) {
      const c = Math.cos((w * j) / zahl) * r;
      const s = Math.sin((w * j) / zahl) * r;
      aus.push([m[0] + nach[0] * c + a[0] * s, m[1] + nach[1] * c + a[1] * s, m[2] + nach[2] * c + a[2] * s]);
    }
  }
  aus.push(punkte[punkte.length - 1]!);
  return aus;
}

/** Schraubenlinie um die z-Achse, mittig, beginnt bei +x. Negative Windungen laufen andersherum. */
export function wendel(radius: number, windungen: number, laenge: number, jeWindung = 20): Punkt3[] {
  const zahl = Math.max(2, Math.ceil(Math.abs(windungen) * jeWindung));
  return Array.from({ length: zahl + 1 }, (_, i): Punkt3 => {
    const w = (windungen * 2 * Math.PI * i) / zahl;
    return [Math.cos(w) * radius, Math.sin(w) * radius, laenge * (i / zahl - 0.5)];
  });
}
