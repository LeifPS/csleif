/** Umrisse aus gerasterten Flächen, für Waffensymbole und Kartenpläne. */

export type Weg = [number, number][];

/** Läuft alle Ränder zwischen voll und leer ab, Voll immer rechts. */
export function konturen(bild: Uint8Array, b: number, h: number): Weg[] {
  const voll = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < b && j < h && bild[j * b + i] === 1;
  // Kanten als Übergang von Ecke zu Ecke: 0 rechts, 1 runter, 2 links, 3 hoch
  const offen = new Set<number>();
  const nr = (x: number, y: number, r: number): number => (y * (b + 1) + x) * 4 + r;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < b; i++) {
      if (!voll(i, j)) continue;
      if (!voll(i, j - 1)) offen.add(nr(i, j, 0));
      if (!voll(i + 1, j)) offen.add(nr(i + 1, j, 1));
      if (!voll(i, j + 1)) offen.add(nr(i + 1, j + 1, 2));
      if (!voll(i - 1, j)) offen.add(nr(i, j + 1, 3));
    }
  }
  const DX = [1, 0, -1, 0];
  const DY = [0, 1, 0, -1];
  const aus: Weg[] = [];
  for (const start of offen) {
    const weg: Weg = [];
    let k = start;
    while (offen.delete(k)) {
      const r = k % 4;
      const ecke = (k - r) / 4;
      const x = ecke % (b + 1);
      const y = (ecke - x) / (b + 1);
      weg.push([x + DX[r]! / 2, y + DY[r]! / 2]);
      const [nx, ny] = [x + DX[r]!, y + DY[r]!];
      k = [(r + 1) % 4, r, (r + 3) % 4].map((q) => nr(nx, ny, q)).find((q) => offen.has(q)) ?? -1;
    }
    aus.push(weg);
  }
  return aus;
}

export function flaeche(w: Weg): number {
  let s = 0;
  for (let i = 0; i < w.length; i++) {
    const [ax, ay] = w[i]!;
    const [bx, by] = w[(i + 1) % w.length]!;
    s += ax * by - bx * ay;
  }
  return Math.abs(s / 2);
}

/** Douglas-Peucker auf einem geschlossenen Weg. */
export function vereinfache(w: Weg, grenze: number): Weg {
  let fern = 0;
  let weit = 0;
  w.forEach(([x, y], i) => {
    const d = Math.hypot(x - w[0]![0], y - w[0]![1]);
    if (d > weit) [weit, fern] = [d, i];
  });
  const teil = (von: number, bis: number): Weg => {
    const [ax, ay] = w[von]!;
    const [bx, by] = w[bis % w.length]!;
    const l = Math.hypot(bx - ax, by - ay) || 1;
    let max = 0;
    let k = -1;
    for (let i = von + 1; i < bis; i++) {
      const [x, y] = w[i]!;
      const d = Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / l;
      if (d > max) [max, k] = [d, i];
    }
    return max <= grenze ? [w[von]!] : [...teil(von, k), ...teil(k, bis)];
  };
  return fern === 0 ? w : [...teil(0, fern), ...teil(fern, w.length)];
}

/** Macht aus den Kantenmitten eines Umrisses seine echten Ecken. Für rechtwinklige Pläne. */
export function ecken(w: Weg): Weg {
  const aus: Weg = [];
  for (let i = 0; i < w.length; i++) {
    const [ax, ay] = w[i]!;
    const [bx, by] = w[(i + 1) % w.length]!;
    if (ax === bx || ay === by) continue;
    // Die Mitte einer waagerechten Kante hat ein krummes x, die einer senkrechten ein krummes y.
    aus.push(Number.isInteger(ay) ? [bx, ay] : [ax, by]);
  }
  return aus;
}
