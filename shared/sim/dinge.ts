import type { Schreiber, Leser } from '../netz/puffer.ts';
import type { Daten } from '../daten/daten.ts';
import { MASKE_KAPSEL, neuerTreffer } from '../welt/kollision.ts';
import type { Welt } from '../welt/welt.ts';
import { TAKT } from './bewegung.ts';
import type { Pruefsumme } from './pruefsumme.ts';

/** Arten von Dingen, die lose in der Welt liegen oder fliegen. */
export const D_WAFFE = 0;
export const D_ZANGE = 1;
export const D_UEBERLADER = 2;
/** Angeschlossener Überlader. Liegt fest, bis er hochgeht oder entladen ist. */
export const D_SCHARF = 3;
/** Geworfene Kapsel vor dem Auslösen, `wert` ist ihre Art. */
export const D_KAPSEL = 4;
/** Laufende Wirkungen. Ihr Ort und ihr Takt `ab` genügen, um sie überall gleich auszurechnen. */
export const D_NEBEL = 5;
export const D_BOGEN = 6;
export const D_STOERUNG = 7;

/**
 * Ein Ding wird nur bei Änderungen übertragen (`rev`). Seine Bahn rechnen Raum und Client getrennt, aber gleich.
 */
export interface Ding {
  nr: number;
  art: number;
  /** Nummer der Waffe oder Art der Kapsel, sonst 0. */
  wert: number;
  mag: number;
  res: number;
  /** Wer es fallen ließ, oder -1. */
  von: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Ausrichtung beim Loslassen. */
  gier: number;
  ruht: boolean;
  /** Takt, in dem es entstand. */
  ab: number;
  rev: number;
}

const HALB_DING = 0.11;
const t = neuerTreffer();

/** Was beim letzten `rechneDing` getroffen wurde. `wucht` ist das Tempo gegen die Fläche, 0 heißt: nichts. */
export const aufprall = { wucht: 0, ny: 0, material: 0 };

/**
 * Ein Takt Flug: Schwerkraft, Abprallen, Liegenbleiben. Verändert nichts außer dem Ding selbst; was es traf, steht danach in `aufprall`.
 */
export function rechneDing(d: Ding, welt: Welt, daten: Daten): void {
  aufprall.wucht = 0;
  aufprall.ny = 0;
  if (d.ruht) return;
  const kapsel = d.art === D_KAPSEL ? daten.kapseln.arten[d.wert]! : null;
  const HALB = kapsel === null ? HALB_DING : daten.kapseln.wurf.halb;
  const federn = kapsel === null ? 0.28 : kapsel.federn;
  const reibung = kapsel === null ? 0.72 : kapsel.reibung;
  d.vy -= (kapsel === null ? daten.bewegung.schwerkraft : daten.kapseln.wurf.schwerkraft) * TAKT;
  let rest = TAKT;
  for (let stoss = 0; stoss < 3 && rest > 0; stoss++) {
    const ex = d.x + d.vx * rest;
    const ey = d.y + d.vy * rest;
    const ez = d.z + d.vz * rest;
    welt.fahreKasten(d.x, d.y + HALB, d.z, ex, ey + HALB, ez, HALB, HALB, HALB, MASKE_KAPSEL, t);
    if (t.ganzFest) {
      d.ruht = true;
      break;
    }
    d.x += (ex - d.x) * t.anteil;
    d.y += (ey - d.y) * t.anteil;
    d.z += (ez - d.z) * t.anteil;
    if (t.anteil === 1) break;
    rest *= 1 - t.anteil;
    const hinein = d.vx * t.nx + d.vy * t.ny + d.vz * t.nz;
    if (-hinein > aufprall.wucht) {
      aufprall.wucht = -hinein;
      aufprall.ny = t.ny;
      aufprall.material = welt.block(t.block, t.koerper).material;
    } else if (t.ny > aufprall.ny) aufprall.ny = t.ny;
    d.vx -= t.nx * hinein * (1 + federn);
    d.vy -= t.ny * hinein * (1 + federn);
    d.vz -= t.nz * hinein * (1 + federn);
    if (t.ny > 0.7) {
      d.vx *= reibung;
      d.vz *= reibung;
      if (d.vy < 1 && d.vx * d.vx + d.vz * d.vz < 0.2) {
        d.vx = 0;
        d.vy = 0;
        d.vz = 0;
        d.ruht = true;
        break;
      }
    }
  }
  d.x = Math.fround(d.x);
  d.y = Math.fround(d.y);
  d.z = Math.fround(d.z);
  d.vx = Math.fround(d.vx);
  d.vy = Math.fround(d.vy);
  d.vz = Math.fround(d.vz);
}

export function schreibeDing(w: Schreiber, d: Ding): void {
  w.var(d.nr);
  w.u8(d.art | (d.ruht ? 128 : 0));
  w.u8(d.wert);
  w.u8(d.mag);
  w.u8(d.res);
  w.i8(d.von);
  w.f32(d.x);
  w.f32(d.y);
  w.f32(d.z);
  if (!d.ruht) {
    w.f32(d.vx);
    w.f32(d.vy);
    w.f32(d.vz);
  }
  w.f32(d.gier);
  w.u32(d.ab);
}

export function liesDing(r: Leser): Ding {
  const nr = r.var();
  const art = r.u8();
  const ruht = (art & 128) !== 0;
  const wert = r.u8();
  const mag = r.u8();
  const res = r.u8();
  const von = r.i8();
  const x = r.f32();
  const y = r.f32();
  const z = r.f32();
  const vx = ruht ? 0 : r.f32();
  const vy = ruht ? 0 : r.f32();
  const vz = ruht ? 0 : r.f32();
  return { nr, art: art & 127, wert, mag, res, von, x, y, z, vx, vy, vz, gier: r.f32(), ruht, ab: r.u32(), rev: 0 };
}

export function pruefeDing(p: Pruefsumme, d: Ding): void {
  for (const w of [d.nr, d.art, d.wert, d.mag, d.res, d.von, d.x, d.y, d.z, d.vx, d.vy, d.vz, d.gier, d.ruht ? 1 : 0, d.ab]) p.zahl(w);
}
