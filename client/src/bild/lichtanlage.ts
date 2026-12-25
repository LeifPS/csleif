import { Vector4 } from 'three/webgpu';
import { renderGroup, uniformArray } from 'three/tsl';
import type { Karte, Lampe } from '../../../shared/karten/karte.ts';
import { REST_SKALA, type KartenKopf } from '../../../shared/karten/paket.ts';
import { MASKE_SICHT } from '../../../shared/welt/kollision.ts';
import type { Welt } from '../../../shared/welt/welt.ts';

export const MAX_LAMPEN = 128;

/** Lampendaten für die Grafikkarte. Alle Materialien der Karte teilen sich diese Felder. */
const orte = Array.from({ length: MAX_LAMPEN }, () => new Vector4());
const achsen = Array.from({ length: MAX_LAMPEN }, () => new Vector4());
const farben = Array.from({ length: MAX_LAMPEN }, () => new Vector4());

export const lampenOrt = uniformArray<'vec4'>(orte, 'vec4').setGroup(renderGroup);
/** Halbe Längsachse, w ist der Radius der leuchtenden Fläche. */
export const lampenAchse = uniformArray<'vec4'>(achsen, 'vec4').setGroup(renderGroup);
/** Farbe mal Zustand, w ist der Zustand allein. */
export const lampenFarbe = uniformArray<'vec4'>(farben, 'vec4').setGroup(renderGroup);

/** Licht an einem Punkt für Figuren, Waffe und Teilchen: drei gerichtete Lichter und Umgebung von oben und unten. */
export interface Punktlicht {
  richtung: [Vector4, Vector4, Vector4];
  farbe: [Vector4, Vector4, Vector4];
  oben: Vector4;
  unten: Vector4;
}

export function neuesPunktlicht(): Punktlicht {
  const drei = (): [Vector4, Vector4, Vector4] => [new Vector4(0, 1, 0, 0), new Vector4(0, 1, 0, 0), new Vector4(0, 1, 0, 0)];
  return { richtung: drei(), farbe: [new Vector4(), new Vector4(), new Vector4()], oben: new Vector4(), unten: new Vector4() };
}

interface Kandidat {
  nr: number;
  hell: number;
  x: number;
  y: number;
  z: number;
}

/** Geglättete Sichtbarkeit aller Lampen von einem bewegten Punkt aus. */
export class LichtSpur {
  readonly sicht = new Float32Array(MAX_LAMPEN);
  frisch = true;
}

/**
 * Zustand aller Lampen einer Karte. Das gebackene Licht liegt je Lampe getrennt vor, deshalb genügt es,
 * hier eine Zahl zu ändern, damit eine Lampe samt Schatten flackert, ausfällt oder hochfährt.
 */
export class Lichtanlage {
  readonly lampen: readonly Lampe[];
  readonly zustand: Float32Array;
  private readonly karte: Karte;
  private readonly welt: Welt;
  private readonly kosInnen: Float32Array;
  private readonly kosAussen: Float32Array;
  private readonly raster: KartenKopf['raster'];
  private readonly rasterLicht: Uint8Array;
  private readonly rasterRaum: Uint8Array;
  private readonly kandidaten: Kandidat[] = Array.from({ length: MAX_LAMPEN }, () => ({ nr: 0, hell: 0, x: 0, y: 0, z: 0 }));

  constructor(karte: Karte, welt: Welt, raster: KartenKopf['raster'], rasterLicht: Uint8Array, rasterRaum: Uint8Array) {
    if (karte.lampen.length > MAX_LAMPEN) throw new Error(`Zu viele Lampen: ${karte.lampen.length}`);
    this.karte = karte;
    this.welt = welt;
    this.lampen = karte.lampen;
    this.raster = raster;
    this.rasterLicht = rasterLicht;
    this.rasterRaum = rasterRaum;
    this.zustand = new Float32Array(karte.lampen.length).fill(1);
    this.kosInnen = new Float32Array(karte.lampen.map((l) => Math.cos((l.kegelInnen * Math.PI) / 180)));
    this.kosAussen = new Float32Array(karte.lampen.map((l) => Math.cos((l.kegelAussen * Math.PI) / 180)));
    for (let i = 0; i < MAX_LAMPEN; i++) {
      const l = karte.lampen[i];
      if (l === undefined) {
        orte[i]!.set(0, 1000, 0, 0);
        achsen[i]!.set(0, 0, 0, 0.1);
        farben[i]!.set(0, 0, 0, 0);
        continue;
      }
      orte[i]!.set(l.pos[0], l.pos[1], l.pos[2], l.reichweite);
      const h = l.laenge / 2;
      achsen[i]!.set(l.achse[0] * h, l.achse[1] * h, l.achse[2] * h, l.art === 'haengelampe' || l.art === 'mast' ? 0.2 : 0.08);
    }
    this.uebertrage();
  }

  /** Nach jeder Änderung an `zustand`, einmal je Bild. */
  uebertrage(): void {
    for (let i = 0; i < this.lampen.length; i++) {
      const f = this.lampen[i]!.farbe;
      const z = this.zustand[i]!;
      farben[i]!.set(f[0] * z, f[1] * z, f[2] * z, z);
    }
  }

  private zelle(x: number, y: number, z: number): number {
    const r = this.raster;
    const i = Math.max(0, Math.min(r.zahl[0] - 1, Math.round((x - r.min[0]) / r.zelle[0])));
    const j = Math.max(0, Math.min(r.zahl[1] - 1, Math.round((y - r.min[1]) / r.zelle[1])));
    const k = Math.max(0, Math.min(r.zahl[2] - 1, Math.round((z - r.min[2]) / r.zelle[2])));
    return (j * r.zahl[2] + k) * r.zahl[0] + i;
  }

  /** Kennzahl der Raumart (RAUM_ARTEN) an einem Ort. */
  raumArt(x: number, y: number, z: number): number {
    return this.rasterRaum[this.zelle(x, y, z)]!;
  }

  private readonly umgebungWerte = new Float32Array(8);

  /** Umgebungslicht aus dem Raster, zwischen den Punkten gemischt. */
  private umgebung(x: number, y: number, z: number): Float32Array {
    const r = this.raster;
    const aus = this.umgebungWerte.fill(0);
    const fx = Math.max(0, Math.min(r.zahl[0] - 1.001, (x - r.min[0]) / r.zelle[0]));
    const fy = Math.max(0, Math.min(r.zahl[1] - 1.001, (y - r.min[1]) / r.zelle[1]));
    const fz = Math.max(0, Math.min(r.zahl[2] - 1.001, (z - r.min[2]) / r.zelle[2]));
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const iz = Math.floor(fz);
    for (let e = 0; e < 8; e++) {
      const dx = e & 1;
      const dy = (e >> 1) & 1;
      const dz = (e >> 2) & 1;
      const g = (dx ? fx - ix : 1 - fx + ix) * (dy ? fy - iy : 1 - fy + iy) * (dz ? fz - iz : 1 - fz + iz);
      if (g <= 0) continue;
      const nx = Math.min(r.zahl[0] - 1, ix + dx);
      const ny = Math.min(r.zahl[1] - 1, iy + dy);
      const nz = Math.min(r.zahl[2] - 1, iz + dz);
      const o = ((ny * r.zahl[2] + nz) * r.zahl[0] + nx) * 8;
      for (let c = 0; c < 8; c++) {
        const w = this.rasterLicht[o + c]! / 255;
        aus[c]! += w * w * REST_SKALA * g;
      }
    }
    return aus;
  }

  /**
   * Licht an einem Punkt. `spur` glättet, damit beim Vorbeilaufen an Kanten nichts springt; `dt` in Sekunden.
   */
  beleuchte(x: number, y: number, z: number, spur: LichtSpur, dt: number, aus: Punktlicht): void {
    const k = this.kandidaten;
    let zahl = 0;
    let zustandSumme = 0;
    let gewichtSumme = 1e-6;
    const weich = spur.frisch ? 1 : 1 - Math.exp(-dt * 12);
    for (let i = 0; i < this.lampen.length; i++) {
      const l = this.lampen[i]!;
      const dx = l.pos[0] - x;
      const dy = l.pos[1] - y;
      const dz = l.pos[2] - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= l.reichweite * l.reichweite) {
        spur.sicht[i] = 0;
        continue;
      }
      const d = Math.sqrt(d2);
      let kegel = 1;
      if (l.kegelAussen < 180) {
        const c = -(dx * l.richtung[0] + dy * l.richtung[1] + dz * l.richtung[2]) / Math.max(1e-3, d);
        const f = Math.max(0, Math.min(1, (c - this.kosAussen[i]!) / Math.max(1e-4, this.kosInnen[i]! - this.kosAussen[i]!)));
        kegel = f * f * (3 - 2 * f);
      }
      const frei = kegel > 0 && this.welt.streckeFrei(x, y, z, l.pos[0] + l.richtung[0] * 0.05, l.pos[1] + l.richtung[1] * 0.05, l.pos[2] + l.richtung[2] * 0.05, MASKE_SICHT) ? 1 : 0;
      spur.sicht[i]! += (frei - spur.sicht[i]!) * weich;
      const w = d / l.reichweite;
      const fenster = 1 - w * w * w * w;
      const grund = (l.staerke / Math.max(0.25, d2)) * fenster * fenster;
      zustandSumme += grund * this.zustand[i]!;
      gewichtSumme += grund;
      const hell = grund * kegel * spur.sicht[i]! * this.zustand[i]!;
      if (hell < 0.002) continue;
      const e = k[zahl++]!;
      e.nr = i;
      e.hell = hell;
      e.x = dx / Math.max(1e-3, d);
      e.y = dy / Math.max(1e-3, d);
      e.z = dz / Math.max(1e-3, d);
    }
    spur.frisch = false;
    const u = this.umgebung(x, y, z);
    // Das Restlicht im Raster gilt für volle Leistung. Es folgt dem mittleren Zustand der Lampen ringsum.
    const leistung = zustandSumme / gewichtSumme;
    const m = this.karte.stimmung.mondFarbe;
    aus.oben.set(u[0]! * leistung + u[3]! * m[0], u[1]! * leistung + u[3]! * m[1], u[2]! * leistung + u[3]! * m[2], 0);
    aus.unten.set(u[4]! * leistung + u[7]! * m[0], u[5]! * leistung + u[7]! * m[1], u[6]! * leistung + u[7]! * m[2], 0);

    // Die drei hellsten Lampen leuchten gerichtet. Was die vierthellste schafft, wandert bei allen in die Umgebung:
    // So gibt es keinen Sprung, wenn zwei Lampen die Plätze tauschen.
    for (let i = 0; i < Math.min(4, zahl); i++) {
      let b = i;
      for (let j = i + 1; j < zahl; j++) if (k[j]!.hell > k[b]!.hell) b = j;
      const t = k[i]!;
      k[i] = k[b]!;
      k[b] = t;
    }
    const vierte = zahl > 3 ? k[3]!.hell : 0;
    for (let i = 0; i < 3; i++) {
      const r = aus.richtung[i]!;
      const f = aus.farbe[i]!;
      if (i >= zahl) {
        f.set(0, 0, 0, 0);
        continue;
      }
      const e = k[i]!;
      const lf = this.lampen[e.nr]!.farbe;
      const stark = e.hell - vierte;
      r.set(e.x, e.y, e.z, 0);
      f.set(lf[0] * stark, lf[1] * stark, lf[2] * stark, 0);
    }
    for (let i = 0; i < zahl; i++) {
      const e = k[i]!;
      const lf = this.lampen[e.nr]!.farbe;
      const flach = (i < 3 ? vierte : e.hell) * 0.4;
      aus.oben.x += lf[0] * flach;
      aus.oben.y += lf[1] * flach;
      aus.oben.z += lf[2] * flach;
      aus.unten.x += lf[0] * flach * 0.4;
      aus.unten.y += lf[1] * flach * 0.4;
      aus.unten.z += lf[2] * flach * 0.4;
    }
  }
}
