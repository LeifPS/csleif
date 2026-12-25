/**
 * Eigene Winkel- und Exponentialfunktionen für die Simulation.
 *
 * Math.sin, Math.exp usw. dürfen laut ECMAScript je nach Browser in der letzten Stelle abweichen.
 * Hier kommen nur +, -, *, / und Math.sqrt/floor vor, die überall dasselbe Ergebnis liefern.
 * So rechnen Chrome, Firefox, Node und Cloudflare exakt dieselbe Simulation.
 * Die Näherungen (Koeffizienten) stammen aus der frei verwendbaren fdlibm von Sun Microsystems.
 */

export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;
export const HALB_PI = 1.5707963267948966;
/** Umrechnung Grad -> Bogenmaß. */
export const GRAD = PI / 180;

const PIO2_HI = 1.57079632673412561417;
const PIO2_LO = 6.07710050650619224932e-11;
const ZWEI_DURCH_PI = 0.6366197723675814;

function kernSin(x: number): number {
  const z = x * x;
  const r =
    8.33333333332248946124e-3 +
    z * (-1.98412698298579493134e-4 + z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10)));
  return x + z * x * (-1.66666666666666324348e-1 + z * r);
}

function kernCos(x: number): number {
  const z = x * x;
  const r =
    z *
    (4.16666666666666019037e-2 +
      z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5 + z * (-2.75573143513906633035e-7 + z * (2.0875723212981748279e-9 + z * -1.13596475577881948265e-11)))));
  return 1 - (0.5 * z - z * r);
}

export function sin(x: number): number {
  const n = Math.floor(x * ZWEI_DURCH_PI + 0.5);
  const y = x - n * PIO2_HI - n * PIO2_LO;
  switch (((n % 4) + 4) % 4) {
    case 0:
      return kernSin(y);
    case 1:
      return kernCos(y);
    case 2:
      return -kernSin(y);
    default:
      return -kernCos(y);
  }
}

export function cos(x: number): number {
  const n = Math.floor(x * ZWEI_DURCH_PI + 0.5);
  const y = x - n * PIO2_HI - n * PIO2_LO;
  switch (((n % 4) + 4) % 4) {
    case 0:
      return kernCos(y);
    case 1:
      return -kernSin(y);
    case 2:
      return -kernCos(y);
    default:
      return kernSin(y);
  }
}

export function tan(x: number): number {
  return sin(x) / cos(x);
}

const ATAN_HI = [4.63647609000806093515e-1, 7.85398163397448278999e-1, 9.82793723247329054082e-1, 1.57079632679489655800];
const ATAN_LO = [2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17];

export function atan(xEin: number): number {
  const negativ = xEin < 0;
  let x = negativ ? -xEin : xEin;
  if (x > 1e18) return negativ ? -HALB_PI : HALB_PI;
  let id = -1;
  if (x >= 0.4375) {
    if (x < 1.1875) {
      if (x < 0.6875) {
        id = 0;
        x = (2 * x - 1) / (2 + x);
      } else {
        id = 1;
        x = (x - 1) / (x + 1);
      }
    } else if (x < 2.4375) {
      id = 2;
      x = (x - 1.5) / (1 + 1.5 * x);
    } else {
      id = 3;
      x = -1 / x;
    }
  }
  const z = x * x;
  const w = z * z;
  const s1 =
    z *
    (3.33333333333329318027e-1 +
      w * (1.42857142725034663711e-1 + w * (9.09088713343650656196e-2 + w * (6.66107313738753120669e-2 + w * (4.97687799461593236017e-2 + w * 1.62858201153657823623e-2)))));
  const s2 =
    w * (-1.99999999998764832476e-1 + w * (-1.11111104054623557880e-1 + w * (-7.69187620504482999495e-2 + w * (-5.83357013379057348645e-2 + w * -3.65315727442169155270e-2))));
  let r: number;
  if (id < 0) r = x - x * (s1 + s2);
  else r = ATAN_HI[id]! - (x * (s1 + s2) - ATAN_LO[id]! - x);
  return negativ ? -r : r;
}

export function atan2(y: number, x: number): number {
  if (x === 0 && y === 0) return 0;
  if (x === 0) return y > 0 ? HALB_PI : -HALB_PI;
  const a = atan(Math.abs(y / x));
  if (x > 0) return y >= 0 ? a : -a;
  return y >= 0 ? PI - a : a - PI;
}

export function asin(x: number): number {
  const c = x > 1 ? 1 : x < -1 ? -1 : x;
  return atan2(c, Math.sqrt((1 - c) * (1 + c)));
}

export function acos(x: number): number {
  const c = x > 1 ? 1 : x < -1 ? -1 : x;
  return atan2(Math.sqrt((1 - c) * (1 + c)), c);
}

const LN2_HI = 6.93147180369123816490e-1;
const LN2_LO = 1.90821492927058770002e-10;

export function exp(x: number): number {
  if (x < -700) return 0;
  if (x > 700) x = 700;
  const k = Math.floor(x * 1.4426950408889634 + 0.5);
  const hi = x - k * LN2_HI;
  const lo = k * LN2_LO;
  const r = hi - lo;
  const t = r * r;
  const c =
    r - t * (1.66666666666666019037e-1 + t * (-2.77777777770155933842e-3 + t * (6.61375632143793436117e-5 + t * (-1.65339022054652515390e-6 + t * 4.13813679705723846039e-8))));
  let y = 1 - (lo - (r * c) / (2 - c) - hi);
  const faktor = k < 0 ? 0.5 : 2;
  for (let i = Math.abs(k); i > 0; i--) y *= faktor;
  return y;
}

/** Natürlicher Logarithmus (für die Datenaufbereitung, nicht für den Takt). */
export function ln(x: number): number {
  if (!(x > 0)) return -Infinity;
  let k = 0;
  while (x > 1.4142135623730951) {
    x *= 0.5;
    k++;
  }
  while (x < 0.7071067811865476) {
    x *= 2;
    k--;
  }
  const f = x - 1;
  const s = f / (2 + f);
  const z = s * s;
  const w = z * z;
  const t1 = w * (3.999999999940941908e-1 + w * (2.222219843214978396e-1 + w * 1.531383769920937332e-1));
  const t2 = z * (6.666666666666735130e-1 + w * (2.857142874366239149e-1 + w * (1.818357216161805012e-1 + w * 1.479819860511658591e-1)));
  const r = t2 + t1;
  const hfsq = 0.5 * f * f;
  return k * LN2_HI - (hfsq - (s * (hfsq + r) + k * LN2_LO) - f);
}

/** basis^exponent für basis > 0. */
export function hoch(basis: number, exponent: number): number {
  if (basis <= 0) return 0;
  if (exponent === 0) return 1;
  if (exponent === 1) return basis;
  if (exponent === 2) return basis * basis;
  if (exponent === 0.5) return Math.sqrt(basis);
  return exp(exponent * ln(basis));
}

export function klemme(x: number, min: number, max: number): number {
  return x < min ? min : x > max ? max : x;
}

export function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Weicher Übergang 0..1 zwischen den Kanten a und b. */
export function weich(a: number, b: number, x: number): number {
  const t = klemme((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Winkel auf (-PI, PI] bringen. */
export function winkelNorm(w: number): number {
  w = w - Math.floor((w + PI) / TAU) * TAU;
  return w <= -PI ? w + TAU : w;
}

/** Kürzeste Drehung von a nach b. */
export function winkelDiff(a: number, b: number): number {
  return winkelNorm(b - a);
}

/** Wert schrittweise um höchstens `schritt` an `ziel` annähern. */
export function naehere(wert: number, ziel: number, schritt: number): number {
  if (wert < ziel) return wert + schritt < ziel ? wert + schritt : ziel;
  return wert - schritt > ziel ? wert - schritt : ziel;
}
