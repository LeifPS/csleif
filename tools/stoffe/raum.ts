import type { StoffBild } from '../../client/src/bild/stoffe/index.ts';
import type { Vek } from '../../shared/karten/karte.ts';
import { NATRIUM, ROEHRE, beleuchte, entwickle, grundlicht, lies, neueStelle } from './licht.ts';

/** Halle, 7 m breit und 4 m hoch, aus Augenhöhe gesehen. So stehen die Stoffe später im Spiel nebeneinander. */
export interface Raum {
  links: StoffBild;
  rechts: StoffBild;
  boden: StoffBild;
  decke: StoffBild;
  ende: StoffBild;
}

const BREIT = 3.5;
const HOCH = 4;
const TIEF = 15;

const LAMPEN: { ort: Vek; farbe: Vek; staerke: number }[] = [
  { ort: [-1.2, 3.5, 4.5], farbe: NATRIUM, staerke: 7 },
  { ort: [-1.2, 3.5, 12], farbe: NATRIUM, staerke: 6 },
  { ort: [3.2, 3.1, 8.2], farbe: ROEHRE, staerke: 2.2 },
];

/** Rechnet die Halle Pixel für Pixel. `n` ist die Auflösung der Kacheln. */
export function maleRaum(raum: Raum, n: number, breite: number, hoehe: number): Uint8Array {
  const rgb = new Uint8Array(breite * hoehe * 3);
  const s = neueStelle();
  const licht = new Float64Array(3);
  const auge: Vek = [0.5, 1.64, 0.2];
  const gier = 0.1;
  const neigung = -0.06;
  const weit = Math.tan((37 * Math.PI) / 180);
  const cg = Math.cos(gier);
  const sg = Math.sin(gier);
  const cn = Math.cos(neigung);
  const sn = Math.sin(neigung);
  const PROBEN = 3;
  for (let y = 0; y < hoehe; y++) {
    for (let x = 0; x < breite; x++) {
      licht.fill(0);
      for (let p = 0; p < PROBEN * PROBEN; p++) {
        const a = ((x + ((p % PROBEN) + 0.5) / PROBEN - breite / 2) / (hoehe / 2)) * weit;
        const b = (-(y + (Math.floor(p / PROBEN) + 0.5) / PROBEN - hoehe / 2) / (hoehe / 2)) * weit;
        const dy = b * cn + sn;
        const dv = cn - b * sn;
        const dx = a * cg + dv * sg;
        const dz = dv * cg - a * sg;
        const dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const tx = dx > 0 ? (BREIT - auge[0]) / dx : (-BREIT - auge[0]) / dx;
        const ty = dy > 0 ? (HOCH - auge[1]) / dy : -auge[1] / dy;
        const tz = dz > 0 ? (TIEF - auge[2]) / dz : Infinity;
        const t = Math.min(tx, ty, tz);
        const px = auge[0] + dx * t;
        const py = auge[1] + dy * t;
        const pz = auge[2] + dz * t;
        // Achsen der Fläche wie in shared/karten/flaechen.ts: tu und tv in der Ebene, tn von der Fläche weg
        let bild: StoffBild;
        let tu: Vek;
        let tv: Vek;
        let tn: Vek;
        if (t === ty) {
          bild = dy > 0 ? raum.decke : raum.boden;
          tn = dy > 0 ? [0, -1, 0] : [0, 1, 0];
          tu = [1, 0, 0];
          tv = dy > 0 ? [0, 0, 1] : [0, 0, -1];
        } else if (t === tx) {
          bild = dx > 0 ? raum.rechts : raum.links;
          tn = dx > 0 ? [-1, 0, 0] : [1, 0, 0];
          tu = dx > 0 ? [0, 0, 1] : [0, 0, -1];
          tv = [0, 1, 0];
        } else {
          bild = raum.ende;
          tn = [0, 0, -1];
          tu = [-1, 0, 0];
          tv = [0, 1, 0];
        }
        const u = px * tu[0] + py * tu[1] + pz * tu[2];
        const v = px * tv[0] + py * tv[1] + pz * tv[2];
        const k = n / bild.meter;
        // Fußabdruck des Bildpunkts, quer zur Blickrichtung gemessen
        const spur = ((t * dl * 2 * weit) / hoehe / PROBEN) * k;
        const feld = Math.max(1, Math.min(64, Math.round(spur)));
        lies(bild, n, Math.floor(u * k), Math.floor(v * k), feld, s);
        const raumNach = (qx: number, qy: number, qz: number): Vek => {
          const q = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz);
          return [(qx * tu[0] + qy * tu[1] + qz * tu[2]) * q, (qx * tv[0] + qy * tv[1] + qz * tv[2]) * q, (qx * tn[0] + qy * tn[1] + qz * tn[2]) * q];
        };
        const blick = raumNach(-dx, -dy, -dz);
        for (const lampe of LAMPEN) {
          const lx = lampe.ort[0] - px;
          const ly = lampe.ort[1] - py;
          const lz = lampe.ort[2] - pz;
          const d2 = lx * lx + ly * ly + lz * lz;
          const zu = raumNach(lx, ly, lz);
          beleuchte(s, zu[0], zu[1], zu[2], blick[0], blick[1], blick[2], lampe.staerke / Math.max(0.3, d2), lampe.farbe, licht);
        }
        grundlicht(s, 0.55, s.frei, licht);
      }
      for (let c = 0; c < 3; c++) rgb[(y * breite + x) * 3 + c] = entwickle(licht[c]! / (PROBEN * PROBEN));
    }
  }
  return rgb;
}
