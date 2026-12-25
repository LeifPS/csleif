import { Zufall } from '../../../../shared/mathe/zufall.ts';

/** Abtastrate der Effekte in Hz. Dumpfe und lange Klänge rechnen mit weniger. */
export const RATE = 48000;
export const TAU = Math.PI * 2;

export type Puffer = Float32Array<ArrayBuffer>;

/** Fertiger Klang: ein Kanal (mono) oder zwei (links, rechts). */
export interface Klang {
  rate: number;
  kanaele: Puffer[];
}

/** Arbeitsfläche, auf die Schichten addiert werden. Alle Zeiten der Schichten sind Sekunden, alle Pegel linear. */
export interface Blatt {
  readonly d: Puffer;
  readonly rate: number;
}

export function blatt(sekunden: number, rate = RATE): Blatt {
  return { d: new Float32Array(Math.round(sekunden * rate)), rate };
}

/** Zufall, der nur von der Kennung abhängt: gleicher Name, gleicher Klang. */
export function zufallFuer(kennung: string): Zufall {
  let h = 0x811c9dc5;
  for (let i = 0; i < kennung.length; i++) h = Math.imul(h ^ kennung.charCodeAt(i), 0x01000193);
  return new Zufall(h);
}

/** `x` mit gleichverteilter Abweichung von höchstens `anteil` nach oben und unten. */
export const streu = (z: Zufall, x: number, anteil: number): number => x * (1 + anteil * (2 * z.f() - 1));

export const klemme = (x: number, min: number, max: number): number => (x < min ? min : x > max ? max : x);
export const dB = (x: number): number => 10 ** (x / 20);

/** Weißes Rauschen in [-1, 1). */
export function rauschen(n: number, z: Zufall): Puffer {
  const d = new Float32Array(n);
  let s = z.u32() | 1;
  for (let i = 0; i < n; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    d[i] = s * 4.656612873077393e-10;
  }
  return d;
}

/** Addiert `quelle` ab Zeit `t`. */
export function mische(b: Blatt, quelle: Puffer, t = 0, pegel = 1): void {
  const ab = Math.round(t * b.rate);
  const n = Math.min(quelle.length, b.d.length - ab);
  for (let i = Math.max(0, -ab); i < n; i++) b.d[ab + i]! += quelle[i]! * pegel;
}

// ---- Filter ----

export type FilterArt = 'tief' | 'hoch' | 'band' | 'glocke' | 'tiefregal' | 'hochregal';

/** Biquad-Filter nach dem Audio-EQ-Cookbook, verändert `d`. `verstaerkung` in dB gilt für Glocke und Regale. */
export function filter(d: Puffer, rate: number, art: FilterArt, hz: number, q = Math.SQRT1_2, verstaerkung = 0): Puffer {
  const w = (TAU * Math.min(hz, rate * 0.49)) / rate;
  const c = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const A = 10 ** (verstaerkung / 40);
  const wurzel = 2 * Math.sqrt(A) * alpha;
  let b0: number;
  let b1: number;
  let b2: number;
  let a0 = 1 + alpha;
  let a1 = -2 * c;
  let a2 = 1 - alpha;
  if (art === 'tief') {
    b1 = 1 - c;
    b0 = b2 = b1 / 2;
  } else if (art === 'hoch') {
    b1 = -(1 + c);
    b0 = b2 = -b1 / 2;
  } else if (art === 'band') {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  } else if (art === 'glocke') {
    b0 = 1 + alpha * A;
    b1 = -2 * c;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a2 = 1 - alpha / A;
  } else {
    // Das hohe Regal ist das tiefe mit umgekehrtem Vorzeichen des Kosinus.
    const s = art === 'tiefregal' ? 1 : -1;
    b0 = A * (A + 1 - s * (A - 1) * c + wurzel);
    b1 = s * 2 * A * (A - 1 - s * (A + 1) * c);
    b2 = A * (A + 1 - s * (A - 1) * c - wurzel);
    a0 = A + 1 + s * (A - 1) * c + wurzel;
    a1 = -s * 2 * (A - 1 + s * (A + 1) * c);
    a2 = A + 1 + s * (A - 1) * c - wurzel;
  }
  b0 /= a0;
  b1 /= a0;
  b2 /= a0;
  a1 /= a0;
  a2 /= a0;
  let z1 = 0;
  let z2 = 0;
  for (let i = 0; i < d.length; i++) {
    const x = d[i]!;
    const y = b0 * x + z1;
    z1 = b1 * x - a1 * y + z2;
    z2 = b2 * x - a2 * y;
    d[i] = y;
  }
  return d;
}

/** Filter mit beweglicher Eckfrequenz: `hz(t)` wird alle 16 Abtastwerte neu gefragt. */
export function gleitfilter(d: Puffer, rate: number, art: 'tief' | 'band' | 'hoch', hz: (t: number) => number, q = Math.SQRT1_2): Puffer {
  const k = 1 / q;
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < d.length; i += 16) {
    const g = Math.tan((Math.PI * klemme(hz(i / rate), 5, rate * 0.45)) / rate);
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;
    const ende = Math.min(d.length, i + 16);
    for (let j = i; j < ende; j++) {
      const x = d[j]!;
      const v3 = x - s2;
      const v1 = a1 * s1 + a2 * v3;
      const v2 = s2 + a2 * s1 + a3 * v3;
      s1 = 2 * v1 - s1;
      s2 = 2 * v2 - s2;
      d[j] = art === 'tief' ? v2 : art === 'band' ? k * v1 : x - k * v1 - v2;
    }
  }
  return d;
}

/** Rückgekoppelte Verzögerung: gibt dem Klang die Tonhöhe 1/zeit, wie eng stehende Rippen. */
export function kamm(d: Puffer, rate: number, zeit: number, rueck: number): Puffer {
  const v = Math.max(1, Math.round(zeit * rate));
  for (let i = v; i < d.length; i++) d[i]! += d[i - v]! * rueck;
  return d;
}

/** Weiche Übersteuerung: macht Stöße dichter. `schieflage` verzerrt oben anders als unten und gibt geradzahlige Obertöne. */
export function saettige(d: Puffer, antrieb: number, schieflage = 0): Puffer {
  const ruhe = Math.tanh(schieflage);
  const norm = 1 / Math.tanh(antrieb);
  for (let i = 0; i < d.length; i++) d[i] = (Math.tanh(d[i]! * antrieb + schieflage) - ruhe) * norm;
  return d;
}

/** Multipliziert mit einer Hüllkurve aus Stützpunkten [Zeit, Wert], dazwischen gerade Linien. */
export function huelle(d: Puffer, rate: number, punkte: readonly (readonly [number, number])[]): Puffer {
  let k = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / rate;
    while (k < punkte.length - 1 && punkte[k + 1]![0] <= t) k++;
    const a = punkte[k]!;
    const b = punkte[k + 1];
    let wert = a[1];
    if (t < a[0]) wert = 0;
    else if (b !== undefined) wert += ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
    d[i]! *= wert;
  }
  return d;
}

// ---- Schichten ----

/**
 * Druckstoß einer Entladung: springt an, fällt durch null in einen Unterdruck und klingt aus (Friedlander-Verlauf).
 * `dauer` ist die Länge des Überdrucks: 0,2 ms knackt, 1 ms knallt, 4 ms wummert. Der Verlauf hat keinen Gleichanteil.
 */
export function druckstoss(b: Blatt, t: number, dauer: number, pegel: number): void {
  const ab = Math.round(t * b.rate);
  const n = dauer * b.rate;
  const ende = Math.min(b.d.length, ab + Math.ceil(n * 9));
  const abfall = Math.exp(-1 / n);
  let e = pegel;
  for (let i = ab; i < ende; i++) {
    b.d[i]! += e * (1 - (i - ab) / n);
    e *= abfall;
  }
}

export interface StossForm {
  /** Anstieg in s. */
  an?: number;
  /** Abklingzeit in s (auf 37 %). */
  ab: number;
  /** Langsamer Nachklang: Abklingzeit in s und Anteil am Pegel. */
  nach?: number;
  rest?: number;
  /** Der Tiefpass gleitet von `hell` nach `dumpf` (Hz) mit der Zeitkonstante `gleit` (s). */
  hell: number;
  dumpf?: number;
  gleit?: number;
  /** Hochpass in Hz. */
  ueber?: number;
}

/** Rauschstoß, der beim Abklingen dumpfer wird: Luft, Funken, Reibung. */
export function stoss(b: Blatt, z: Zufall, t: number, pegel: number, f: StossForm): void {
  const { d, rate } = b;
  const start = Math.round(t * rate);
  if (start >= d.length) return;
  const nach = f.nach ?? f.ab;
  const rest = f.nach === undefined ? 0 : (f.rest ?? 0.25);
  const n = Math.min(d.length - start, Math.ceil(((f.an ?? 0) + Math.max(f.ab, nach) * 7.5) * rate));
  const dumpf = f.dumpf ?? f.hell;
  const gleit = f.gleit ?? f.ab;
  const k1 = Math.exp(-1 / (f.ab * rate));
  const k2 = Math.exp(-1 / (nach * rate));
  const anN = Math.max(1, (f.an ?? 0) * rate);
  const kh = f.ueber === undefined ? 0 : 1 - Math.exp((-TAU * f.ueber) / rate);
  let e1 = pegel * (1 - rest);
  let e2 = pegel * rest;
  let s = z.u32() | 1;
  let t1 = 0;
  let t2 = 0;
  let h1 = 0;
  let h2 = 0;
  let c = 0;
  for (let i = 0; i < n; i++) {
    if ((i & 15) === 0) c = 1 - Math.exp((-TAU * Math.min(rate * 0.45, dumpf + (f.hell - dumpf) * Math.exp(-i / (gleit * rate)))) / rate);
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    t1 += c * (s * 4.656612873077393e-10 - t1);
    t2 += c * (t1 - t2);
    let x = t2;
    if (kh > 0) {
      h1 += kh * (x - h1);
      x -= h1;
      h2 += kh * (x - h2);
      x -= h2;
    }
    const an = i < anN ? i / anN : 1;
    d[start + i]! += x * (e1 + e2) * an;
    e1 *= k1;
    e2 *= k2;
  }
}

/** Fallender Sinus für Wucht: von `f0` nach `f1` Hz mit der Zeitkonstante `fall`, Ausklang `ab` (s). */
export function bumm(b: Blatt, t: number, pegel: number, f0: number, f1: number, fall: number, ab: number, an = 0.0008): void {
  const { d, rate } = b;
  const start = Math.round(t * rate);
  const n = Math.min(d.length - start, Math.ceil((an + ab * 7) * rate));
  const kf = Math.exp(-1 / (fall * rate));
  const ka = Math.exp(-1 / (ab * rate));
  const anN = Math.max(1, an * rate);
  let df = f0 - f1;
  let e = pegel;
  let p = 0;
  for (let i = 0; i < n; i++) {
    d[start + i]! += Math.sin(p) * e * (i < anN ? i / anN : 1);
    p += (TAU * (f1 + df)) / rate;
    df *= kf;
    if (i >= anN) e *= ka;
  }
}

/** Eigenschwingung: [Frequenz in Hz, Abklingzeit in s, Pegel]. */
export type Mode = readonly [number, number, number];

/**
 * Angeschlagener Körper als Summe gedämpfter Schwingungen. `kontakt` ist die Dauer des Anschlags in s:
 * Ein harter Schlag (0,1 ms) weckt alle Töne, ein weicher (2 ms) nur die tiefen.
 */
export function moden(b: Blatt, t: number, pegel: number, liste: readonly Mode[], kontakt = 0.0001): void {
  const { d, rate } = b;
  const start = Math.round(t * rate);
  for (const [hz, ab, anteil] of liste) {
    if (hz > rate * 0.47) continue;
    const x = 2 * hz * kontakt;
    const weckt = Math.abs(1 - x * x) < 1e-3 ? Math.PI / 4 : Math.abs(Math.cos((Math.PI * x) / 2) / (1 - x * x));
    const w = (TAU * hz) / rate;
    const r = Math.exp(-1 / (ab * rate));
    const a1 = 2 * r * Math.cos(w);
    const a2 = -r * r;
    const n = Math.min(d.length - start, Math.ceil(ab * 7.5 * rate));
    let y1 = 0;
    let y0 = pegel * anteil * weckt * Math.sin(w);
    for (let i = 1; i < n; i++) {
      d[start + i]! += y0;
      const y = a1 * y0 + a2 * y1;
      y1 = y0;
      y0 = y;
    }
  }
}

export interface KornForm {
  /** Zeitspanne in s ab Beginn. */
  dauer: number;
  anzahl: number;
  /** Tonhöhen in Hz, logarithmisch verteilt. */
  von: number;
  bis: number;
  /** Abklingzeit eines Korns in s (streut um den Faktor 2). */
  ab: number;
  /** Verteilung über die Zeit: 1 gleichmäßig, größer drängt an den Anfang. */
  drang?: number;
}

/** Viele kleine Stöße: Kies, Scherben, Prasseln. Wenige sind laut, die meisten leise. */
export function koerner(b: Blatt, z: Zufall, t: number, pegel: number, f: KornForm): void {
  const drang = f.drang ?? 1;
  const spanne = Math.log(f.bis / f.von);
  const ton: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < f.anzahl; i++) {
    const wann = t + f.dauer * z.f() ** drang;
    ton[0] = f.von * Math.exp(spanne * z.f());
    ton[1] = f.ab * 2 ** (2 * z.f() - 1);
    // Potenzverteilung: ein Korn von zehn sticht heraus.
    ton[2] = 0.12 / (0.12 + z.f());
    moden(b, wann, z.wahr(0.5) ? pegel : -pegel, [ton], 0);
  }
}

const SINUS_N = 4096;
const SINUS = Float32Array.from({ length: SINUS_N + 1 }, (_, i) => Math.sin((TAU * i) / SINUS_N));

/** Pfeifen oder Surren mit gleitender Tonhöhe `hz(t)`, `obertoene` als Pegel ab dem Grundton. Pegelverlauf `laut(t)`. */
export function surren(b: Blatt, t: number, dauer: number, hz: (t: number) => number, laut: (t: number) => number, obertoene: readonly number[] = [1]): void {
  const { d, rate } = b;
  const start = Math.round(t * rate);
  const n = Math.min(d.length - start, Math.round(dauer * rate));
  // Phase in Schritten der Sinustafel: Das spart gegen Math.sin zwei Drittel der Zeit.
  let p = 0;
  let schritt = 0;
  let a = 0;
  let da = 0;
  for (let i = 0; i < n; i++) {
    if ((i & 31) === 0) {
      const jetzt = i / rate;
      schritt = (SINUS_N * hz(jetzt)) / rate;
      a = laut(jetzt);
      da = (laut(jetzt + 32 / rate) - a) / 32;
    }
    let x = 0;
    for (let k = 0; k < obertoene.length; k++) {
      if (obertoene[k]! === 0) continue;
      const o = p * (k + 1);
      const ganz = Math.floor(o);
      const j = ganz & (SINUS_N - 1);
      x += obertoene[k]! * (SINUS[j]! + (o - ganz) * (SINUS[j + 1]! - SINUS[j]!));
    }
    d[start + i]! += x * a;
    a += da;
    p += schritt;
    if (p > SINUS_N) p -= SINUS_N;
  }
}

// ---- Abschluss ----

/** Entfernt Gleichanteil und Unhörbares unter 20 Hz und blendet das Ende aus, damit nichts knackt. */
export function putze(d: Puffer, rate: number, ausblenden = 0.012): Puffer {
  filter(d, rate, 'hoch', 20);
  const n = Math.min(d.length, Math.round(ausblenden * rate));
  for (let i = 0; i < n; i++) d[d.length - 1 - i]! *= 0.5 - 0.5 * Math.cos((Math.PI * i) / n);
  return d;
}

/**
 * Macht aus einem Klang, der über `n` Abtastwerte hinausläuft, eine Schleife: Der Überhang blendet in den Anfang.
 * Für Rauschen; Töne müssen von sich aus in die Schleife passen.
 */
export function schleife(d: Puffer, n: number): Puffer {
  const aus = d.slice(0, n);
  const ueber = Math.min(d.length - n, n);
  for (let i = 0; i < ueber; i++) {
    const w = (0.5 * Math.PI * i) / ueber;
    aus[i] = d[i]! * Math.sin(w) + d[n + i]! * Math.cos(w);
  }
  return aus;
}

/** Faltet alles hinter `n` an den Anfang zurück: So klingt ein Ausklang über die Schleifennaht hinweg weiter. */
export function ring(d: Puffer, n: number): Puffer {
  const aus = d.slice(0, n);
  for (let i = n; i < d.length; i++) aus[i % n]! += d[i]!;
  return aus;
}
