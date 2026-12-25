import { Zufall } from '../../../../shared/mathe/zufall.ts';

export type Feld = Float32Array<ArrayBuffer>;

/** Verschiebt und streckt ein Feld auf Mittel 0 und Streuung 0,5. Fast alle Werte liegen dann zwischen -1 und 1. */
function normiere(f: Feld): Feld {
  let summe = 0;
  let quadrate = 0;
  for (let i = 0; i < f.length; i++) {
    const x = f[i]!;
    summe += x;
    quadrate += x * x;
  }
  const mittel = summe / f.length;
  const k = 0.5 / Math.sqrt(Math.max(1e-12, quadrate / f.length - mittel * mittel));
  for (let i = 0; i < f.length; i++) f[i] = (f[i]! - mittel) * k;
  return f;
}

/** gx mal gy Zufallswerte, rechts um drei Spalten verlängert, damit das Verbinden ohne Umlauf auskommt. */
function gitter(gx: number, gy: number, saat: number, flach: boolean): Float32Array {
  const zufall = new Zufall(saat);
  const breit = gx + 3;
  const g = new Float32Array(breit * gy);
  for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) g[j * breit + i] = zufall.f();
  // In sehr feinen Gittern steckt kaum etwas Grobes.
  if (flach && gx * gy < 5000) {
    const quer = new Float32Array(breit * gy);
    const kx = glocke(gx);
    const ky = glocke(gy);
    for (let j = 0; j < gy; j++) {
      for (let i = 0; i < gx; i++) {
        let summe = 0;
        for (let k = 0; k < gx; k++) summe += g[j * breit + ((i + k) % gx)]! * kx[k]!;
        quer[j * breit + i] = summe;
      }
    }
    for (let i = 0; i < gx; i++) {
      for (let j = 0; j < gy; j++) {
        let summe = 0;
        for (let k = 0; k < gy; k++) summe += quer[((j + k) % gy) * breit + i]! * ky[k]!;
        g[j * breit + i]! -= summe;
      }
    }
  }
  for (let j = 0; j < gy; j++) for (let i = gx; i < breit; i++) g[j * breit + i] = g[j * breit + (i % gx)]!;
  return g;
}

/** Umlaufende Glockenkurve über g Gitterpunkte, ein Zehntel der Kachel breit. */
function glocke(g: number): number[] {
  const w = Array.from({ length: g }, (_, k) => Math.exp(-((Math.min(k, g - k) / g / 0.1) ** 2) / 2));
  const summe = w.reduce((x, y) => x + y, 0);
  return w.map((x) => x / summe);
}

/** Verbindet ein Gitter mit kubischen B-Splines zu einem Feld: Je Zelle entsteht ein Polynom, das sich billig auswertet. */
function verbinde(n: number, gx: number, gy: number, g: Float32Array): Feld {
  const breit = gx + 3;
  const zeile = new Float64Array(breit);
  const ab = Array.from({ length: gx + 1 }, (_, k) => Math.ceil((k * n) / gx - 0.5));
  const aus = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const p = ((y + 0.5) * gy) / n;
    const z = Math.floor(p);
    const t = p - z;
    const w0 = ((1 - t) * (1 - t) * (1 - t)) / 6;
    const w1 = (3 * t * t * t - 6 * t * t + 4) / 6;
    const w2 = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6;
    const w3 = (t * t * t) / 6;
    const z0 = z * breit;
    const z1 = ((z + 1) % gy) * breit;
    const z2 = ((z + 2) % gy) * breit;
    const z3 = ((z + 3) % gy) * breit;
    for (let i = 0; i < breit; i++) zeile[i] = g[z0 + i]! * w0 + g[z1 + i]! * w1 + g[z2 + i]! * w2 + g[z3 + i]! * w3;
    const o = y * n;
    for (let k = 0; k < gx; k++) {
      const a = zeile[k]!;
      const b = zeile[k + 1]!;
      const c = zeile[k + 2]!;
      const c0 = (a + 4 * b + c) / 6;
      const c1 = (c - a) / 2;
      const c2 = (a - 2 * b + c) / 2;
      const c3 = (zeile[k + 3]! - a + 3 * (b - c)) / 6;
      const bis = ab[k + 1]!;
      for (let x = ab[k]!; x < bis; x++) {
        const s = ((x + 0.5) * gx) / n - k;
        aus[o + x] = ((c3 * s + c2) * s + c1) * s + c0;
      }
    }
  }
  return normiere(aus);
}

/** Kachelbares Rauschen aus gx mal gy Zufallswerten, weich verbunden. Ungleiche Zahlen ergeben gestreckte Formen. */
export function rauschen(n: number, gx: number, gy: number, saat: number): Feld {
  return verbinde(n, gx, gy, gitter(gx, gy, saat, false));
}

/**
 * Mehrere Lagen Rauschen, jede doppelt so fein und um `abfall` schwächer. Die gröbsten Schwankungen fehlen:
 * Ein Fleck, so groß wie die halbe Kachel, stünde sonst alle paar Meter wieder an derselben Stelle.
 */
export function wolken(n: number, gx: number, gy: number, lagen: number, saat: number, abfall = 0.5): Feld {
  const aus = verbinde(n, gx, gy, gitter(gx, gy, saat, true));
  let staerke = 1;
  for (let k = 1; k < lagen; k++) {
    const m = 2 ** k;
    // Feiner als drei Pixel wäre nur noch Flimmern.
    if (Math.max(gx, gy) * m > n / 3) break;
    staerke *= abfall;
    const f = verbinde(n, gx * m, gy * m, gitter(gx * m, gy * m, saat + k * 7919, true));
    for (let i = 0; i < aus.length; i++) aus[i]! += f[i]! * staerke;
  }
  return staerke < 1 ? normiere(aus) : aus;
}

/** Weichzeichner aus zwei umlaufenden Kastenmitteln. `radius` in Pixeln. */
export function glaette(feld: Feld, n: number, radius: number): Feld {
  const r = Math.max(1, Math.min(n / 4, Math.round(radius)));
  const um = n - 1;
  const k = 1 / (2 * r + 1);
  const quer = new Float32Array(n * n);
  const aus = new Float32Array(n * n);
  const summe = new Float64Array(n);
  let quelle = feld;
  for (let durchgang = 0; durchgang < 2; durchgang++) {
    for (let y = 0; y < n; y++) {
      const o = y * n;
      let s = 0;
      for (let i = -r; i <= r; i++) s += quelle[o + (i & um)]!;
      for (let x = 0; x < n; x++) {
        quer[o + x] = s * k;
        s += quelle[o + ((x + r + 1) & um)]! - quelle[o + ((x - r) & um)]!;
      }
    }
    summe.fill(0);
    for (let j = -r; j <= r; j++) {
      const o = (j & um) * n;
      for (let x = 0; x < n; x++) summe[x]! += quer[o + x]!;
    }
    for (let y = 0; y < n; y++) {
      const o = y * n;
      const dazu = ((y + r + 1) & um) * n;
      const weg = ((y - r) & um) * n;
      for (let x = 0; x < n; x++) {
        aus[o + x] = summe[x]! * k;
        summe[x]! += quer[dazu + x]! - quer[weg + x]!;
      }
    }
    quelle = aus;
  }
  return aus;
}

/** Gleichmäßig gestufte Werte von -1 bis 1 in zufälliger Reihenfolge: Abwechslung ohne einzelne Ausreißer. */
export function gemischt(zahl: number, zufall: Zufall): number[] {
  return zufall.mische(Array.from({ length: zahl }, (_, i) => (zahl > 1 ? (i / (zahl - 1)) * 2 - 1 : 0)));
}

/**
 * Wie `gemischt`, aber für ein umlaufendes Raster, in dem sich Nachbarn eher ausgleichen. Nester gleich heller Felder
 * würden bei jeder Wiederholung der Kachel auffallen.
 */
export function verteilt(spalten: number, reihen: number, zufall: Zufall): number[] {
  const werte = gemischt(spalten * reihen, zufall);
  const mitUmfeld = (i: number): number => {
    const x = i % spalten;
    const y = Math.floor(i / spalten);
    let summe = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        summe += werte[((y + dy + reihen) % reihen) * spalten + ((x + dx + spalten) % spalten)]! * (dx !== 0 && dy !== 0 ? 0.6 : 1);
      }
    }
    return werte[i]! * summe;
  };
  const tausche = (a: number, b: number): void => {
    const t = werte[a]!;
    werte[a] = werte[b]!;
    werte[b] = t;
  };
  // Wenige Durchgänge genügen. Mit zu vielen entsteht ein Schachbrett, das genauso auffällt.
  for (let k = 0; k < werte.length * 3; k++) {
    const a = zufall.ganz(werte.length);
    const b = zufall.ganz(werte.length);
    const vorher = mitUmfeld(a) + mitUmfeld(b);
    tausche(a, b);
    if (mitUmfeld(a) + mitUmfeld(b) > vorher) tausche(a, b);
  }
  return werte;
}
