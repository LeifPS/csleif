import type { NebelDaten } from '../daten/daten.ts';
import { klemme, weich } from '../mathe/mathe.ts';
import { MASKE_NEBEL } from '../welt/kollision.ts';
import type { Welt } from '../welt/welt.ts';
import { TAKT_RATE } from './bewegung.ts';

/** Kantenlänge einer Nebelzelle in m. */
export const NEBEL_ZELLE = 0.5;
/** Halbe Ausdehnung des Gitters in Zellen. Weiter kriecht kein Nebel. */
const HALB_XZ = 20;
const HALB_Y = 16;
const NX = HALB_XZ * 2 + 1;
const NY = HALB_Y * 2 + 1;
/** Steigen kostet mehr Weg als Kriechen, Sinken weniger. */
const HOCH = 1.55;
const RUNTER = 0.62;
/** Auf den letzten Metern wird der Nebel dünner. */
const RAND = 1.1;
/** Ab dieser optischen Tiefe ist nichts mehr zu erkennen. */
export const NEBEL_BLIND = 2.2;

/** Nachbarn über Flächen und Kanten: Versatz und Weg. */
const NACHBARN: { x: number; y: number; z: number; weg: number }[] = [];
for (let y = -1; y <= 1; y++)
  for (let z = -1; z <= 1; z++)
    for (let x = -1; x <= 1; x++) {
      const n = Math.abs(x) + Math.abs(y) + Math.abs(z);
      if (n === 0 || n > 2) continue;
      const hoch = y > 0 ? HOCH : y < 0 ? RUNTER : 0;
      NACHBARN.push({ x, y, z, weg: NEBEL_ZELLE * Math.sqrt(x * x + z * z + hoch * hoch) });
    }

/**
 * Eine Nebelwolke. Der Nebel flutet vom Auslöseort aus Zelle für Zelle den freien Raum, bis sein Volumen verbraucht ist.
 * Im Freien wird daraus eine flache Kuppel, in Gängen eine lange Walze, über Kanten sinkt er hinab.
 * Raum, Client und Bots rechnen aus Ort und Zeit dieselbe Wolke aus. Gezeichnet wird genau dieses Gitter.
 */
export class Nebelwolke {
  readonly nr: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Takt des Auslösens. */
  readonly ab: number;
  readonly daten: NebelDaten;
  /** Eckpunkt des belegten Gitters (Mitte der ersten Zelle) und seine Größe in Zellen. */
  readonly x0: number;
  readonly y0: number;
  readonly z0: number;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  /** Dichte 0..1 je Zelle, wenn die Wolke voll steht. */
  readonly dichte: Float32Array;
  /** Wann die Zelle geflutet wird: 0 sofort, 1 zuletzt. */
  readonly folge: Float32Array;
  readonly zellen: number;

  constructor(nr: number, welt: Welt, daten: NebelDaten, x: number, y: number, z: number, ab: number) {
    this.nr = nr;
    this.daten = daten;
    this.ab = ab;
    this.x = x;
    this.y = y;
    this.z = z;
    // Das Gitter liegt fest in der Welt, der Boden aber soll genau auf einer Zellgrenze beginnen.
    const gx = Math.round(x / NEBEL_ZELLE);
    const gz = Math.round(z / NEBEL_ZELLE);
    const by = y + NEBEL_ZELLE * 0.5 + 0.02;
    const wege = flute(welt, gx, by, gz, x, z, Math.round(daten.volumen / (NEBEL_ZELLE * NEBEL_ZELLE * NEBEL_ZELLE)));
    let lx = NX;
    let ly = NY;
    let lz = NX;
    let hx = -1;
    let hy = -1;
    let hz = -1;
    for (const i of wege.zellen) {
      const cx = i % NX;
      const cz = Math.floor(i / NX) % NX;
      const cy = Math.floor(i / (NX * NX));
      if (cx < lx) lx = cx;
      if (cy < ly) ly = cy;
      if (cz < lz) lz = cz;
      if (cx > hx) hx = cx;
      if (cy > hy) hy = cy;
      if (cz > hz) hz = cz;
    }
    if (hx < 0) {
      lx = ly = lz = 0;
      hx = hy = hz = 0;
    }
    // Eine leere Zelle Rand, damit der Nebel nach außen weich ausläuft.
    lx--;
    ly--;
    lz--;
    this.nx = hx - lx + 2;
    this.ny = hy - ly + 2;
    this.nz = hz - lz + 2;
    this.x0 = (gx + lx - HALB_XZ) * NEBEL_ZELLE;
    this.y0 = by + (ly - HALB_Y) * NEBEL_ZELLE;
    this.z0 = (gz + lz - HALB_XZ) * NEBEL_ZELLE;
    const n = this.nx * this.ny * this.nz;
    this.dichte = new Float32Array(n);
    this.folge = new Float32Array(n).fill(1);
    const laengster = Math.max(0.01, wege.laengster);
    for (const i of wege.zellen) {
      const cx = (i % NX) - lx;
      const cz = (Math.floor(i / NX) % NX) - lz;
      const cy = Math.floor(i / (NX * NX)) - ly;
      const o = cx + this.nx * (cz + this.nz * cy);
      const w = weg[i]!;
      this.dichte[o] = klemme((laengster - w) / RAND + 0.25, 0, 1);
      this.folge[o] = w / laengster;
    }
    this.zellen = wege.zellen.length;
    // Leere Zellen neben vollen übernehmen deren Zeitpunkt, sonst risse die Zwischenrechnung am Rand auf.
    for (let cy = 0; cy < this.ny; cy++)
      for (let cz = 0; cz < this.nz; cz++)
        for (let cx = 0; cx < this.nx; cx++) {
          const o = cx + this.nx * (cz + this.nz * cy);
          if (this.dichte[o]! > 0) continue;
          let frueh = 1;
          for (const k of NACHBARN) {
            const px = cx + k.x;
            const py = cy + k.y;
            const pz = cz + k.z;
            if (px < 0 || py < 0 || pz < 0 || px >= this.nx || py >= this.ny || pz >= this.nz) continue;
            const q = px + this.nx * (pz + this.nz * py);
            if (this.dichte[q]! > 0 && this.folge[q]! < frueh) frueh = this.folge[q]!;
          }
          this.folge[o] = frueh;
        }
  }

  get bis(): number {
    return this.ab + this.daten.dauer * TAKT_RATE;
  }

  /** Wie weit die Flutung ist (0..1 und darüber hinaus) und wie viel vom Nebel am Ende noch da ist. */
  stand(takt: number): { flut: number; rest: number } {
    const t = (takt - this.ab) / TAKT_RATE;
    const f = klemme(t / this.daten.wachsen, 0, 1);
    return {
      // Erst schnell, dann langsamer.
      flut: (1 - (1 - f) * (1 - f)) * (1 + ANLAUF),
      rest: 1 - weich(this.daten.dauer - this.daten.schwinden, this.daten.dauer, t),
    };
  }

  /** Dichte 0..1 an einem Ort, wie sie auch gezeichnet wird. */
  dichteBei(x: number, y: number, z: number, flut: number, rest: number): number {
    const fx = (x - this.x0) / NEBEL_ZELLE;
    const fy = (y - this.y0) / NEBEL_ZELLE;
    const fz = (z - this.z0) / NEBEL_ZELLE;
    if (fx < 0 || fy < 0 || fz < 0 || fx > this.nx - 1 || fy > this.ny - 1 || fz > this.nz - 1) return 0;
    const ix = Math.min(this.nx - 2, Math.floor(fx));
    const iy = Math.min(this.ny - 2, Math.floor(fy));
    const iz = Math.min(this.nz - 2, Math.floor(fz));
    const ax = fx - ix;
    const ay = fy - iy;
    const az = fz - iz;
    let d = 0;
    let f = 0;
    for (let k = 0; k < 8; k++) {
      const ox = k & 1;
      const oy = (k >> 1) & 1;
      const oz = k >> 2;
      const g = (ox === 1 ? ax : 1 - ax) * (oy === 1 ? ay : 1 - ay) * (oz === 1 ? az : 1 - az);
      if (g === 0) continue;
      const o = ix + ox + this.nx * (iz + oz + this.nz * (iy + oy));
      d += this.dichte[o]! * g;
      f += this.folge[o]! * g;
    }
    return d * klemme((flut - f) / ANLAUF, 0, 1) * rest;
  }

  /** Optische Tiefe auf der Strecke a–b. Ab `NEBEL_BLIND` sieht man nicht mehr hindurch. */
  tiefe(ax: number, ay: number, az: number, bx: number, by: number, bz: number, takt: number, genug = Infinity): number {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    let t0 = 0;
    let t1 = 1;
    const kante = [this.x0, this.y0, this.z0, this.x0 + (this.nx - 1) * NEBEL_ZELLE, this.y0 + (this.ny - 1) * NEBEL_ZELLE, this.z0 + (this.nz - 1) * NEBEL_ZELLE];
    const o = [ax, ay, az];
    const d = [dx, dy, dz];
    for (let i = 0; i < 3; i++) {
      if (d[i] === 0) {
        if (o[i]! < kante[i]! || o[i]! > kante[i + 3]!) return 0;
        continue;
      }
      const a = (kante[i]! - o[i]!) / d[i]!;
      const b = (kante[i + 3]! - o[i]!) / d[i]!;
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
      if (t0 >= t1) return 0;
    }
    const lang = Math.sqrt(dx * dx + dy * dy + dz * dz) * (t1 - t0);
    const n = Math.max(1, Math.ceil(lang / 0.3));
    const schritt = (t1 - t0) / n;
    const jeSchritt = (lang / n) * this.daten.dichte;
    const { flut, rest } = this.stand(takt);
    let summe = 0;
    for (let i = 0; i < n; i++) {
      const t = t0 + (i + 0.5) * schritt;
      summe += this.dichteBei(ax + dx * t, ay + dy * t, az + dz * t, flut, rest) * jeSchritt;
      if (summe >= genug) return summe;
    }
    return summe;
  }
}

/** Anteil der Flutung, über den eine Zelle von leer auf voll wächst. Der Shader rechnet mit demselben Wert. */
export const ANLAUF = 0.22;

const ANZAHL = NX * NX * NY;
const weg = new Float32Array(ANZAHL);
const fertig = new Uint8Array(ANZAHL);
const haufen: number[] = [];
/** Weg beim Einreihen: `weg` kann danach noch kürzer werden, die Ordnung im Haufen darf es nicht. */
const gewicht: number[] = [];

/** Kürzester Kriechweg zu den nächsten `menge` freien Zellen. Schreibt nach `weg`. */
function flute(welt: Welt, gx: number, by: number, gz: number, x: number, z: number, menge: number): { zellen: number[]; laengster: number } {
  weg.fill(Infinity);
  fertig.fill(0);
  haufen.length = 0;
  gewicht.length = 0;
  const zellen: number[] = [];
  let laengster = 0;
  const h = NEBEL_ZELLE;
  // Anfang: die freien Zellen um den Auslöseort, die von dort zu erreichen sind.
  for (let cy = 0; cy <= 1; cy++)
    for (let cz = -1; cz <= 1; cz++)
      for (let cx = -1; cx <= 1; cx++) {
        const px = (gx + cx) * h;
        const py = by + cy * h;
        const pz = (gz + cz) * h;
        const d = Math.sqrt((px - x) * (px - x) + (pz - z) * (pz - z)) + cy * h * HOCH;
        if (d > h * 1.6 || !welt.streckeFrei(x, by, z, px, py, pz, MASKE_NEBEL) || !frei(welt, px, py, pz)) continue;
        lege(HALB_XZ + cx + NX * (HALB_XZ + cz + NX * (HALB_Y + cy)), d);
      }
  while (haufen.length > 0 && zellen.length < menge) {
    const i = nimm();
    if (fertig[i] === 1) continue;
    fertig[i] = 1;
    const w = weg[i]!;
    zellen.push(i);
    if (w > laengster) laengster = w;
    const cx = i % NX;
    const cz = Math.floor(i / NX) % NX;
    const cy = Math.floor(i / (NX * NX));
    const px = (gx + cx - HALB_XZ) * h;
    const py = by + (cy - HALB_Y) * h;
    const pz = (gz + cz - HALB_XZ) * h;
    // Ist rundum alles frei, braucht kein Nachbar einen eigenen Test.
    const offen = welt.istFrei(px, py, pz, h * 1.2, h * 1.2, h * 1.2, MASKE_NEBEL);
    for (const n of NACHBARN) {
      const ax = cx + n.x;
      const ay = cy + n.y;
      const az = cz + n.z;
      if (ax < 0 || ay < 0 || az < 0 || ax >= NX || ay >= NY || az >= NX) continue;
      const k = ax + NX * (az + NX * ay);
      const neu = w + n.weg;
      if (fertig[k] === 1 || neu >= weg[k]!) continue;
      if (!offen && (!welt.streckeFrei(px, py, pz, px + n.x * h, py + n.y * h, pz + n.z * h, MASKE_NEBEL) || !frei(welt, px + n.x * h, py + n.y * h, pz + n.z * h))) continue;
      lege(k, neu);
    }
  }
  return { zellen, laengster };
}

const frei = (welt: Welt, x: number, y: number, z: number): boolean => welt.istFrei(x, y, z, 0.05, 0.05, 0.05, MASKE_NEBEL);

/** Kommt der Eintrag an Stelle a vor dem an Stelle b? */
const vor = (a: number, b: number): boolean => gewicht[a]! < gewicht[b]! || (gewicht[a]! === gewicht[b]! && haufen[a]! < haufen[b]!);

function tausche(a: number, b: number): void {
  const i = haufen[a]!;
  haufen[a] = haufen[b]!;
  haufen[b] = i;
  const w = gewicht[a]!;
  gewicht[a] = gewicht[b]!;
  gewicht[b] = w;
}

function lege(i: number, w: number): void {
  weg[i] = w;
  let k = haufen.length;
  haufen.push(i);
  gewicht.push(w);
  while (k > 0) {
    const e = (k - 1) >> 1;
    if (!vor(k, e)) break;
    tausche(k, e);
    k = e;
  }
}

function nimm(): number {
  const oben = haufen[0]!;
  const letzter = haufen.pop()!;
  const w = gewicht.pop()!;
  if (haufen.length > 0) {
    haufen[0] = letzter;
    gewicht[0] = w;
    let k = 0;
    for (;;) {
      let m = k;
      const l = 2 * k + 1;
      if (l < haufen.length && vor(l, m)) m = l;
      if (l + 1 < haufen.length && vor(l + 1, m)) m = l + 1;
      if (m === k) break;
      tausche(k, m);
      k = m;
    }
  }
  return oben;
}
