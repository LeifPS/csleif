import { Zufall } from '../../../../shared/mathe/zufall.ts';

export type Feld = Float32Array<ArrayBuffer>;

/** Gewichte kubischer B-Splines: Jedes der n Pixel mischt vier von g umlaufenden Gitterpunkten. */
function spline(n: number, g: number): { ab: Int32Array; w: Float32Array } {
  const ab = new Int32Array(n);
  const w = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const p = ((i + 0.5) * g) / n;
    const z = Math.floor(p);
    const t = p - z;
    ab[i] = z % g;
    w[i * 4] = ((1 - t) * (1 - t) * (1 - t)) / 6;
    w[i * 4 + 1] = (3 * t * t * t - 6 * t * t + 4) / 6;
    w[i * 4 + 2] = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6;
    w[i * 4 + 3] = (t * t * t) / 6;
  }
  return { ab, w };
}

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

/** Kachelbares Rauschen aus gx mal gy Zufallswerten, weich verbunden. Ungleiche Zahlen ergeben gestreckte Formen. */
export function rauschen(n: number, gx: number, gy: number, saat: number): Feld {
  const zufall = new Zufall(saat);
  const breit = gx + 3;
  const gitter = new Float32Array(breit * gy);
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) gitter[j * breit + i] = zufall.f();
    for (let i = gx; i < breit; i++) gitter[j * breit + i] = gitter[j * breit + (i % gx)]!;
  }
  const sx = spline(n, gx);
  const sy = spline(n, gy);
  const zeile = new Float32Array(breit);
  const aus = new Float32Array(n * n);
  let o = 0;
  for (let y = 0; y < n; y++) {
    zeile.fill(0);
    for (let k = 0; k < 4; k++) {
      const w = sy.w[y * 4 + k]!;
      const ab = ((sy.ab[y]! + k) % gy) * breit;
      for (let i = 0; i < breit; i++) zeile[i]! += gitter[ab + i]! * w;
    }
    for (let x = 0; x < n; x++) {
      const a = sx.ab[x]!;
      const q = x * 4;
      aus[o++] = zeile[a]! * sx.w[q]! + zeile[a + 1]! * sx.w[q + 1]! + zeile[a + 2]! * sx.w[q + 2]! + zeile[a + 3]! * sx.w[q + 3]!;
    }
  }
  return normiere(aus);
}

/**
 * Mehrere Lagen Rauschen, jede doppelt so fein und um `abfall` schwächer. Die gröbsten Schwankungen fehlen:
 * Ein Fleck, so groß wie die halbe Kachel, stünde sonst alle paar Meter wieder an derselben Stelle.
 */
export function wolken(n: number, gx: number, gy: number, lagen: number, saat: number, abfall = 0.5): Feld {
  const aus = rauschen(n, gx, gy, saat);
  let staerke = 1;
  for (let k = 1; k < lagen; k++) {
    // Feiner als drei Pixel wäre nur noch Flimmern.
    if (Math.max(gx, gy) * 2 ** k > n / 3) break;
    staerke *= abfall;
    const f = rauschen(n, gx * 2 ** k, gy * 2 ** k, saat + k * 7919);
    for (let i = 0; i < aus.length; i++) aus[i]! += f[i]! * staerke;
  }
  const grob = glaette(aus, n, n / 8);
  for (let i = 0; i < aus.length; i++) aus[i]! -= grob[i]!;
  return normiere(aus);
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
