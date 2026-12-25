/**
 * Zeichnet die Umrisse aller Waffen aus ihren Modellen nach, für Kaufmenü, Abschussliste und Punktetafel.
 * Schreibt client/erzeugt/symbole.json. Aufruf: node tools/symbole.ts, nach jeder Änderung an einer Waffe.
 */
import { writeFileSync } from 'node:fs';
import { WAFFEN } from './modelle/waffen/index.ts';
import type { Form } from './form/form.ts';
import { flaeche, konturen, vereinfache } from './form/raster.ts';

/** Bildpunkte je Meter beim Abtasten. */
const FEIN = 1000;
/** Erlaubte Abweichung beim Glätten in Millimetern. */
const GLATT = 1.1;
const RAND = 3;

export interface Symbol {
  /** Breite und Höhe in Millimetern. */
  b: number;
  h: number;
  d: string;
}

function umriss(formen: readonly Form[]): Symbol {
  const netze = formen.map((f) => f.fertig());
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const n of netze) {
    for (let i = 0; i < n.ort.length; i += 3) {
      // Der Lauf zeigt nach -z, im Bild nach rechts.
      x0 = Math.min(x0, -n.ort[i + 2]!);
      x1 = Math.max(x1, -n.ort[i + 2]!);
      y0 = Math.min(y0, n.ort[i + 1]!);
      y1 = Math.max(y1, n.ort[i + 1]!);
    }
  }
  const b = Math.ceil((x1 - x0) * FEIN) + 2 * RAND;
  const h = Math.ceil((y1 - y0) * FEIN) + 2 * RAND;
  const bild = new Uint8Array(b * h);
  for (const n of netze) {
    const px = (e: number): number => (-n.ort[e * 3 + 2]! - x0) * FEIN + RAND;
    const py = (e: number): number => (y1 - n.ort[e * 3 + 1]!) * FEIN + RAND;
    for (let t = 0; t < n.index.length; t += 3) {
      const [p, q, r] = [n.index[t]!, n.index[t + 1]!, n.index[t + 2]!];
      fuelle(bild, b, h, [px(p), px(q), px(r)], [py(p), py(q), py(r)]);
    }
  }
  const wege = konturen(bild, b, h)
    .filter((w) => flaeche(w) > 14)
    .map((w) => vereinfache(w, GLATT))
    .filter((w) => w.length > 2);
  const d = wege.map((w) => `M${w.map(([x, y]) => `${Math.round(x - RAND)} ${Math.round(y - RAND)}`).join('L')}Z`).join('');
  return { b: b - 2 * RAND, h: h - 2 * RAND, d };
}

function fuelle(bild: Uint8Array, b: number, h: number, x: number[], y: number[]): void {
  const oben = Math.max(0, Math.floor(Math.min(...y)));
  const unten = Math.min(h - 1, Math.ceil(Math.max(...y)));
  for (let j = oben; j <= unten; j++) {
    const m = j + 0.5;
    let links = Infinity;
    let rechts = -Infinity;
    for (let k = 0; k < 3; k++) {
      const [ax, ay, bx, by] = [x[k]!, y[k]!, x[(k + 1) % 3]!, y[(k + 1) % 3]!];
      if (ay > m === by > m) continue;
      const s = ax + ((m - ay) / (by - ay)) * (bx - ax);
      links = Math.min(links, s);
      rechts = Math.max(rechts, s);
    }
    for (let i = Math.max(0, Math.round(links)); i < Math.min(b, Math.round(rechts)); i++) bild[j * b + i] = 1;
  }
}

const aus: Record<string, Symbol> = {};
for (const [id, baue] of Object.entries(WAFFEN)) {
  const m = baue(false);
  aus[id] = umriss(Object.values(m.teile).filter((f): f is Form => f !== undefined));
}
const text = `${JSON.stringify(aus, null, 1)}\n`;
writeFileSync(new URL('../client/erzeugt/symbole.json', import.meta.url), text);
console.log(Object.entries(aus).map(([id, s]) => `${id} ${s.b}×${s.h} mm, ${s.d.length} Zeichen`).join('\n'));
