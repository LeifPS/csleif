export type Punkt3 = readonly [x: number, y: number, z: number];

/** 4x4, spaltenweise wie `Matrix4.elements` in three. */
export type Matrix = readonly number[];

export type AchsenName = 'x' | 'y' | 'z';

export const EINHEIT: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const GRAD = Math.PI / 180;

/** a * b: Erst wirkt b, dann a. */
export function mal(a: Matrix, b: Matrix): Matrix {
  const aus: number[] = [];
  for (let s = 0; s < 4; s++)
    for (let z = 0; z < 4; z++) aus.push(a[z]! * b[s * 4]! + a[z + 4]! * b[s * 4 + 1]! + a[z + 8]! * b[s * 4 + 2]! + a[z + 12]! * b[s * 4 + 3]!);
  return aus;
}

export const verschiebung = (x: number, y: number, z: number): Matrix => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

export const streckung = (x: number, y: number, z: number): Matrix => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];

/** Drehung gegen den Uhrzeigersinn, wenn die Achse auf den Betrachter zeigt. */
export function drehung(achse: AchsenName, grad: number): Matrix {
  // Vielfache von 90° sollen keine krummen Reste hinterlassen.
  const viertel = grad / 90;
  const glatt = Number.isInteger(viertel);
  const c = glatt ? [1, 0, -1, 0][((viertel % 4) + 4) % 4]! : Math.cos(grad * GRAD);
  const s = glatt ? [0, 1, 0, -1][((viertel % 4) + 4) % 4]! : Math.sin(grad * GRAD);
  if (achse === 'x') return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
  if (achse === 'y') return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

/** Drehung in Grad um x, y und z, Reihenfolge wie `Euler('XYZ')` in three. */
export function lage(ort: Punkt3 = [0, 0, 0], grad: Punkt3 = [0, 0, 0], skala: number | Punkt3 = 1): Matrix {
  let m = verschiebung(ort[0], ort[1], ort[2]);
  if (grad[0] !== 0) m = mal(m, drehung('x', grad[0]));
  if (grad[1] !== 0) m = mal(m, drehung('y', grad[1]));
  if (grad[2] !== 0) m = mal(m, drehung('z', grad[2]));
  if (skala === 1) return m;
  return mal(m, typeof skala === 'number' ? streckung(skala, skala, skala) : streckung(skala[0], skala[1], skala[2]));
}

export function punktMal(m: Matrix, p: Punkt3): [number, number, number] {
  const [x, y, z] = p;
  return [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];
}

export function determinante(m: Matrix): number {
  return (
    m[0]! * (m[5]! * m[10]! - m[6]! * m[9]!) - m[4]! * (m[1]! * m[10]! - m[2]! * m[9]!) + m[8]! * (m[1]! * m[6]! - m[2]! * m[5]!)
  );
}

/** Umgekehrte und gekippte 3x3-Matrix (spaltenweise), mit der Normalen gedreht werden. Danach neu normieren. */
export function normalenMatrix(m: Matrix): number[] {
  const v = determinante(m) < 0 ? -1 : 1;
  return [
    v * (m[5]! * m[10]! - m[6]! * m[9]!),
    v * (m[6]! * m[8]! - m[4]! * m[10]!),
    v * (m[4]! * m[9]! - m[5]! * m[8]!),
    v * (m[2]! * m[9]! - m[1]! * m[10]!),
    v * (m[0]! * m[10]! - m[2]! * m[8]!),
    v * (m[1]! * m[8]! - m[0]! * m[9]!),
    v * (m[1]! * m[6]! - m[2]! * m[5]!),
    v * (m[2]! * m[4]! - m[0]! * m[6]!),
    v * (m[0]! * m[5]! - m[1]! * m[4]!),
  ];
}

export const minus = (a: Punkt3, b: Punkt3): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const skalar = (a: Punkt3, b: Punkt3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const kreuz = (a: Punkt3, b: Punkt3): [number, number, number] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const betrag = (a: Punkt3): number => Math.hypot(a[0], a[1], a[2]);

/** Länge 1. Ein Nullvektor bleibt null. */
export function einheit(a: Punkt3): [number, number, number] {
  const l = betrag(a);
  return l < 1e-300 ? [0, 0, 0] : [a[0] / l, a[1] / l, a[2] / l];
}
