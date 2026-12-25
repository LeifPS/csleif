import type { Netz } from '../../client/src/bild/netzpaket.ts';
import { Schweisser } from './koerper.ts';
import type { Punkt3 } from './matrix.ts';

export interface Kennzahlen {
  dreiecke: number;
  ecken: number;
  min: Punkt3;
  max: Punkt3;
  groesse: Punkt3;
  /** Kubikmeter. Sich durchdringende Teile zählen doppelt. */
  volumen: number;
  /** Kanten, denen die Gegenrichtung fehlt. 0 heißt: Alle Körper sind geschlossen. */
  offeneKanten: number;
  /** Dreiecke, die gegen ihre Normalen liegen oder zu einem umgestülpten Körper gehören. */
  falschHerum: number;
}

export function kennzahlen(netz: Netz): Kennzahlen {
  const s = new Schweisser();
  const { ort, normale, index } = netz;
  const nr: number[] = [];
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < ort.length; i += 3) {
    nr.push(s.nummer(ort[i]!, ort[i + 1]!, ort[i + 2]!));
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a]!, ort[i + a]!);
      max[a] = Math.max(max[a]!, ort[i + a]!);
    }
  }
  const zahl = s.orte.length;
  const kanten = new Map<number, number>();
  // Zusammenhängende Körper über gemeinsame Ecken
  const chef = s.orte.map((_, i) => i);
  const finde = (i: number): number => {
    while (chef[i] !== i) {
      chef[i] = chef[chef[i]!]!;
      i = chef[i]!;
    }
    return i;
  };
  for (let i = 0; i < index.length; i += 3) {
    const e = [nr[index[i]!]!, nr[index[i + 1]!]!, nr[index[i + 2]!]!];
    if (e[0] === e[1] || e[1] === e[2] || e[2] === e[0]) continue;
    for (let k = 0; k < 3; k++) {
      const [a, b] = [e[k]!, e[(k + 1) % 3]!];
      const name = Math.min(a, b) * zahl + Math.max(a, b);
      kanten.set(name, (kanten.get(name) ?? 0) + (a < b ? 1 : -1));
      chef[finde(a)] = finde(b);
    }
  }
  let offeneKanten = 0;
  const undicht = new Set<number>();
  for (const [name, summe] of kanten) {
    if (summe === 0) continue;
    offeneKanten += Math.abs(summe);
    undicht.add(finde(name % zahl));
  }
  const volumen = new Map<number, number>();
  const verkehrt = new Map<number, number>();
  const dreiecke = new Map<number, number>();
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
    const w = finde(nr[index[i]!]!);
    const [ax, ay, az] = [ort[a]!, ort[a + 1]!, ort[a + 2]!];
    const [ux, uy, uz] = [ort[b]! - ax, ort[b + 1]! - ay, ort[b + 2]! - az];
    const [vx, vy, vz] = [ort[c]! - ax, ort[c + 1]! - ay, ort[c + 2]! - az];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    volumen.set(w, (volumen.get(w) ?? 0) + (ax * nx + ay * ny + az * nz) / 6);
    dreiecke.set(w, (dreiecke.get(w) ?? 0) + 1);
    // Splitter, die flacher als 0,1 µm sind, haben durch Rundung keine verlässliche Richtung.
    if (Math.hypot(nx, ny, nz) < 1e-7 * Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz))) continue;
    let gegen = 0;
    for (const e of [a, b, c]) gegen += nx * normale[e]! + ny * normale[e + 1]! + nz * normale[e + 2]!;
    if (gegen < 0) verkehrt.set(w, (verkehrt.get(w) ?? 0) + 1);
  }
  let gesamt = 0;
  let falschHerum = 0;
  for (const [w, v] of volumen) {
    gesamt += v;
    falschHerum += v < 0 && !undicht.has(w) ? dreiecke.get(w)! : (verkehrt.get(w) ?? 0);
  }
  return { dreiecke: index.length / 3, ecken: ort.length / 3, min, max, groesse: [max[0] - min[0], max[1] - min[1], max[2] - min[2]], volumen: gesamt, offeneKanten, falschHerum };
}

/** Langsamer Helligkeitsverlauf: Die Farbe jeder Ecke mal `faktor` an ihrem Ort. Fasen und Leuchten bleiben erhalten. */
export function verlauf(netz: Netz, faktor: (x: number, y: number, z: number) => number): void {
  for (let i = 0; i < netz.ort.length / 3; i++) {
    const f = faktor(netz.ort[i * 3]!, netz.ort[i * 3 + 1]!, netz.ort[i * 3 + 2]!);
    for (let k = 0; k < 3; k++) netz.farbe[i * 4 + k] = Math.max(0, Math.min(255, Math.round(netz.farbe[i * 4 + k]! * f)));
  }
}
