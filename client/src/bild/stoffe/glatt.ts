import { klemme, weich } from '../../../../shared/mathe/mathe.ts';
import { Zufall } from '../../../../shared/mathe/zufall.ts';
import { fuge, linienAbstand, nutzeAb, type Leinwand } from './leinwand.ts';
import { rauschen, verteilt, wolken } from './rauschen.ts';

interface FliesenArt {
  /** Fliesen je Kachelbreite und Kachelhöhe. */
  spalten: number;
  reihen: number;
  /** Jede zweite Reihe um eine halbe Fliese versetzt. */
  versetzt: boolean;
  fuge: number;
  rundung: number;
  /** Tiefe der Fuge in m. */
  tief: number;
  /** Helligkeit der Fugenmasse gegenüber der Fliese. */
  fugenTon: number;
  streuung: number;
  /** Jede Fliese liegt etwas schief. Deshalb bricht sich Licht in jeder ein wenig anders. */
  schief: number;
  /** Wölbung zur Mitte hin in m. */
  bauch: number;
  /** Unruhe der Glasur in m. */
  glasur: number;
}

function legeFliesen(l: Leinwand, a: FliesenArt): void {
  const { n, um, px, h, ton, rau } = l;
  const z = new Zufall(l.saat);
  const wolke = wolken(n, 10, 10, 3, l.saat + 1);
  const welle = rauschen(n, 26, 26, l.saat + 2);
  const schmier = wolken(n, 9, 9, 3, l.saat + 3);
  const b = l.meter / a.spalten;
  const t = l.meter / a.reihen;
  const fliesen = verteilt(a.spalten, a.reihen, z).map((x) => ({
    ton: x * a.streuung,
    farbig: z.zwischen(-0.03, 0.03),
    kx: z.zwischen(-a.schief, a.schief),
    ky: z.zwischen(-a.schief, a.schief),
    rau: z.zwischen(-0.045, 0.045),
    dx: Math.floor(z.f() * n),
    dy: Math.floor(z.f() * n),
  }));
  const halb = a.fuge / 2;
  for (let y = 0; y < n; y++) {
    const v = (y + 0.5) * px;
    const reihe = Math.floor(v / t);
    const dv = linienAbstand(v, t);
    const versatz = a.versetzt && reihe % 2 === 1 ? b / 2 : 0;
    const yy = v - (reihe + 0.5) * t;
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) * px + versatz;
      const spalte = Math.floor(u / b);
      const fl = fliesen[reihe * a.spalten + (spalte % a.spalten)]!;
      const xx = u - (spalte + 0.5) * b;
      const du = linienAbstand(u, b);
      const i = y * n + x;
      const j = ((y + fl.dy) & um) * n + ((x + fl.dx) & um);
      // Abstand zum Fliesenrand mit runden Ecken
      const eu = Math.max(0, halb + a.rundung - du);
      const ev = Math.max(0, halb + a.rundung - dv);
      const rand = halb + a.rundung - Math.sqrt(eu * eu + ev * ev);
      const f = fuge(rand, halb, a.rundung * 0.4, px);
      const wulst = fuge(rand, halb, a.rundung, px);
      const eu2 = (2 * xx) / b;
      const ev2 = (2 * yy) / t;
      const bauch = a.bauch * (1 - eu2 * eu2) * (1 - ev2 * ev2);
      h[i] = (fl.kx * xx + fl.ky * yy + bauch + a.glasur * welle[j]!) * (1 - f) - a.tief * (0.35 * wulst * wulst + 0.65 * f);
      const glasiert = 1 + fl.ton + 0.05 * wolke[j]! + 0.03 * ev2;
      ton[i] = glasiert * (1 - f) + a.fugenTon * (1 + 0.1 * wolke[i]!) * f;
      l.stich(i, fl.farbig * (1 - f));
      rau[i] = (0.2 + fl.rau + 0.07 * klemme(schmier[i]! + 0.3, 0, 1)) * (1 - f) + 0.85 * f;
    }
  }
}

/** Wandfliesen, 25 cm, mit glänzender Glasur und gerundeten Kanten. */
export function fliese(l: Leinwand): void {
  legeFliesen(l, { spalten: 8, reihen: 8, versetzt: false, fuge: 0.005, rundung: 0.012, tief: 0.0045, fugenTon: 0.42, streuung: 0.075, schief: 0.015, bauch: 0.0006, glasur: 0.0002 });
  nutzeAb(l, { radius: 0.02, mass: 0.004, hell: 0.1, dunkel: 0.15, schatten: 0.55 });
}

/** Dunkle Bodenplatten, 50 mal 25 cm im Halbverband. */
export function flieseDunkel(l: Leinwand): void {
  legeFliesen(l, { spalten: 4, reihen: 8, versetzt: true, fuge: 0.005, rundung: 0.009, tief: 0.0035, fugenTon: 0.62, streuung: 0.11, schief: 0.01, bauch: 0.0004, glasur: 0.0002 });
  nutzeAb(l, { radius: 0.02, mass: 0.0035, hell: 0.25, dunkel: 0.15, schatten: 0.5 });
}

/** Glas: fast nichts, nur Schlieren vom Putzen, die im Gegenlicht aufscheinen. */
export function glas(l: Leinwand): void {
  const { n, h, ton, rau } = l;
  const grob = wolken(n, 6, 6, 3, l.saat + 1);
  const schliere = wolken(n, 6, 18, 3, l.saat + 2);
  const welle = rauschen(n, 4, 3, l.saat + 3);
  for (let i = 0; i < ton.length; i++) {
    const s = weich(0.1, 1.1, schliere[i]! + 0.5 * grob[i]!);
    h[i] = 0.0012 * welle[i]!;
    ton[i] = 1 + 0.03 * grob[i]! + 0.05 * s;
    rau[i] = 0.055 + 0.09 * s;
  }
}

/** Wasser: überlagerte kleine Wellen in alle Richtungen. Zwei verschobene Lagen davon ergeben bewegtes Wasser. */
export function wasser(l: Leinwand): void {
  const { n, h, ton, rau } = l;
  const z = new Zufall(l.saat);
  const tief = wolken(n, 6, 6, 2, l.saat + 1);
  const cx = new Float32Array(n);
  const sx = new Float32Array(n);
  for (let w = 0; w < 34; w++) {
    // Ganze Schwingungen je Kachel, sonst passt der Rand nicht.
    const laenge = 2.5 * 7 ** (w / 33);
    const richtung = w * 2.399963 + z.zwischen(-0.3, 0.3);
    const kx = Math.round(Math.cos(richtung) * laenge);
    const ky = Math.round(Math.sin(richtung) * laenge);
    const k = Math.hypot(kx, ky);
    if (k === 0) continue;
    const phase = z.f() * Math.PI * 2;
    const hub = (0.011 * z.zwischen(0.7, 1.3)) / k ** 1.15;
    for (let x = 0; x < n; x++) {
      const p = ((x + 0.5) / n) * kx * Math.PI * 2 + phase;
      cx[x] = Math.cos(p) * hub;
      sx[x] = Math.sin(p) * hub;
    }
    for (let y = 0; y < n; y++) {
      const p = ((y + 0.5) / n) * ky * Math.PI * 2;
      const c = Math.cos(p);
      const s = Math.sin(p);
      const o = y * n;
      for (let x = 0; x < n; x++) h[o + x]! += cx[x]! * c - sx[x]! * s;
    }
  }
  for (let i = 0; i < ton.length; i++) {
    const hoch = klemme(h[i]! / 0.02, -1, 1);
    // Kämme laufen spitz zu, Täler flach.
    h[i]! += 0.004 * hoch * hoch;
    ton[i] = 1 + 0.12 * tief[i]! + 0.12 * hoch;
    rau[i] = 0.05 + 0.015 * tief[i]!;
  }
}
