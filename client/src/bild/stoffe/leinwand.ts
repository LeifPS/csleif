import { farbeLinear } from '../../../../shared/karten/bau.ts';
import type { StoffArt } from '../../../../shared/karten/stoffe.ts';
import { klemme, weich } from '../../../../shared/mathe/mathe.ts';
import { glaette, type Feld } from './rauschen.ts';

/** Malfläche einer Kachel. Alles wird in Metern gemalt und sieht deshalb in jeder Auflösung gleich aus. */
export class Leinwand {
  readonly n: number;
  /** n - 1. Weil n eine Zweierpotenz ist, führt `& um` über die Kachelkante hinweg auf die andere Seite. */
  readonly um: number;
  readonly meter: number;
  /** Kantenlänge eines Pixels in m. */
  readonly px: number;
  readonly saat: number;
  /** Mittlere Farbe des Stoffs, linear. */
  readonly grund: readonly [number, number, number];
  /** Höhe in m. Aus ihr entstehen die Normalen. */
  readonly h: Feld;
  /** Farbe, linear. */
  readonly r: Feld;
  readonly g: Feld;
  readonly b: Feld;
  /** Helligkeit, mit der die Farbe am Ende malgenommen wird. 0,1 sind bei mittlerem Grau etwa 5 Farbstufen. */
  readonly ton: Feld;
  readonly rau: Feld;
  readonly metall: Feld;
  /** 1 frei, 0 ganz verdeckt. Bei Gitter und Laub die Lochmaske. */
  readonly frei: Feld;

  constructor(n: number, meter: number, saat: number, art: StoffArt) {
    this.n = n;
    this.um = n - 1;
    this.meter = meter;
    this.px = meter / n;
    this.saat = saat;
    this.grund = farbeLinear(art.farbe);
    const feld = (wert: number): Feld => new Float32Array(n * n).fill(wert);
    this.h = feld(0);
    this.r = feld(this.grund[0]);
    this.g = feld(this.grund[1]);
    this.b = feld(this.grund[2]);
    this.ton = feld(1);
    this.rau = feld(art.rau);
    this.metall = feld(0);
    this.frei = feld(1);
  }

  /** Besucht alle Pixel im Rechteck um (x, y), auch über die Kachelkante hinweg. `dx` und `dy` sind Meter ab der Mitte. */
  stempel(x: number, y: number, rx: number, ry: number, mal: (i: number, dx: number, dy: number) => void): void {
    const { n, um, px } = this;
    const x0 = Math.ceil((x - rx) / px - 0.5);
    const x1 = Math.floor((x + rx) / px - 0.5);
    const y1 = Math.floor((y + ry) / px - 0.5);
    for (let j = Math.ceil((y - ry) / px - 0.5); j <= y1; j++) {
      const o = (j & um) * n;
      const dy = (j + 0.5) * px - y;
      for (let i = x0; i <= x1; i++) mal(o + (i & um), (i + 0.5) * px - x, dy);
    }
  }

  /** Färbt ein Pixel wärmer (positiv) oder kühler (negativ). */
  stich(i: number, w: number): void {
    this.r[i]! *= 1 + 0.6 * w;
    this.b[i]! *= 1 - 0.8 * w;
  }
}

/** Abstand zur nächsten Linie bei 0, w, 2w, ... */
export function linienAbstand(x: number, w: number): number {
  const r = x - Math.floor(x / w) * w;
  return r < w - r ? r : w - r;
}

/** 1 im Grund einer Fuge, 0 auf der Fläche daneben. Dazwischen ist die Kante über `rund` Meter verrundet. */
export function fuge(abstand: number, halb: number, rund: number, px: number): number {
  const h = halb > px * 0.4 ? halb : px * 0.4;
  return 1 - weich(h, h + (rund > px * 1.3 ? rund : px * 1.3), abstand);
}

export interface Abnutzung {
  /** Bis zu dieser Entfernung (m) zählt eine Kante als Kante. */
  radius: number;
  /** Höhenunterschied (m), ab dem die Wirkung voll ist. */
  mass: number;
  /** Vorstehendes wird um diesen Anteil heller und um diesen Betrag glatter. */
  hell?: number;
  blank?: number;
  /** Zurückliegendes wird dunkler und matter. */
  dunkel?: number;
  matt?: number;
  /** Verdeckung in Vertiefungen. */
  schatten?: number;
}

/**
 * Nutzt die Oberfläche nach ihrer Form ab: Kanten blank und hell, Vertiefungen dunkel und matt.
 * Gibt je Pixel zurück, wie weit es vorsteht (bis 1) oder zurückliegt (bis -1).
 */
export function nutzeAb(l: Leinwand, a: Abnutzung): Feld {
  const mittel = glaette(l.h, l.n, a.radius / l.px);
  const { h, ton, rau, frei } = l;
  const { hell = 0, blank = 0, dunkel = 0, matt = 0, schatten = 0 } = a;
  for (let i = 0; i < h.length; i++) {
    const k = klemme((h[i]! - mittel[i]!) / a.mass, -1, 1);
    mittel[i] = k;
    if (k > 0) {
      ton[i]! *= 1 + hell * k;
      rau[i]! -= blank * k;
    } else {
      ton[i]! *= 1 + dunkel * k;
      rau[i]! -= matt * k;
      frei[i]! *= 1 + schatten * k;
    }
  }
  return mittel;
}

const STUFEN = 4096;
/** sRGB-Stufe zur Wurzel der linearen Helligkeit. Über die Wurzel ist die Tabelle auch im Dunkeln fein genug. */
const NACH_SRGB = Float32Array.from({ length: STUFEN + 1 }, (_, i) => {
  const x = (i / STUFEN) ** 2;
  return 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
});

/**
 * Faktor, mit dem das Mittel eines Farbkanals `ziel` trifft. Gemittelt wird linear: So rechnet das gebackene Licht,
 * und so mittelt auch die Grafikkarte, wenn die Fläche weit weg ist.
 */
function ausgleich(kanal: Feld, ton: Feld, ziel: number): number {
  let k = 1;
  for (let runde = 0; runde < 3; runde++) {
    let summe = 0;
    let voll = false;
    for (let i = 0; i < kanal.length; i++) {
      const x = kanal[i]! * ton[i]! * k;
      if (x > 1) voll = true;
      summe += x < 1 ? x : 1;
    }
    k *= ziel / (summe / kanal.length);
    // Nur wenn helle Stellen anschlagen, verschiebt sich das Mittel beim Malnehmen noch einmal.
    if (!voll) break;
  }
  return k;
}

/** Rechnet die Malfläche in die beiden Bilder um. */
export function belichte(l: Leinwand): { farbe: Uint8Array<ArrayBuffer>; struktur: Uint8Array<ArrayBuffer> } {
  const { n, um, h, r, g, b, ton, rau, metall, frei } = l;
  const farbe = new Uint8Array(n * n * 4);
  const struktur = new Uint8Array(n * n * 4);
  for (let i = 0; i < ton.length; i++) if (ton[i]! < 0.02) ton[i] = 0.02;
  const kr = ausgleich(r, ton, l.grund[0]);
  const kg = ausgleich(g, ton, l.grund[1]);
  const kb = ausgleich(b, ton, l.grund[2]);
  const stufe = (x: number): number => NACH_SRGB[(Math.sqrt(x < 1 ? x : 1) * STUFEN + 0.5) | 0]!;
  // Ableitung nach Scharr: schräge Kanten bekommen keine Treppen.
  const s = 1 / (32 * l.px);
  for (let y = 0; y < n; y++) {
    const o = y * n;
    const u = ((y - 1) & um) * n;
    const d = ((y + 1) & um) * n;
    for (let x = 0; x < n; x++) {
      const i = o + x;
      const li = (x - 1) & um;
      const re = (x + 1) & um;
      let nx = (3 * (h[u + li]! - h[u + re]! + h[d + li]! - h[d + re]!) + 10 * (h[o + li]! - h[o + re]!)) * s;
      let ny = (3 * (h[u + li]! - h[d + li]! + h[u + re]! - h[d + re]!) + 10 * (h[u + x]! - h[d + x]!)) * s;
      // Senkrechte Abbrüche werden auf knapp 60 Grad gedämpft, sonst stehen dort schwarze Pixel.
      const flach = 1 / Math.sqrt(1 + (nx * nx + ny * ny) / 2.6);
      nx *= flach;
      ny *= flach;
      const k = 127 / Math.sqrt(1 + nx * nx + ny * ny);
      // Versetztes Runden: Langsame Verläufe zerfallen nicht in sichtbare Stufen. Ganze Zahlen bleiben, wie sie sind.
      const p = x * 0.7548776662466927 + y * 0.5698402909980532;
      const v = p - Math.floor(p);
      const t = ton[i]!;
      const q = i * 4;
      farbe[q] = stufe(r[i]! * t * kr) + v;
      farbe[q + 1] = stufe(g[i]! * t * kg) + v;
      farbe[q + 2] = stufe(b[i]! * t * kb) + v;
      farbe[q + 3] = klemme(rau[i]!, 0.02, 1) * 255 + v;
      // Auf spiegelnden Flächen sähe man das Versetzen der Normalen als Krümel im Glanzlicht.
      const w = rau[i]! < 0.15 ? 0.5 : v;
      struktur[q] = 128 + nx * k + w;
      struktur[q + 1] = 128 + ny * k + w;
      struktur[q + 2] = klemme(frei[i]!, 0, 1) * 255 + v;
      struktur[q + 3] = klemme(metall[i]!, 0, 1) * 255 + v;
    }
  }
  return { farbe, struktur };
}
