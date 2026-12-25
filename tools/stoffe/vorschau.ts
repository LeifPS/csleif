/**
 * Bilder zum Beurteilen der Oberflächen: node tools/stoffe/vorschau.ts [ordner] [groesse] [stoff ...]
 *
 * Je Stoff `_kachel` (2 x 2 wiederholt), `_licht` (dasselbe unter einer Natriumlampe von oben links, einer Röhre und
 * kühlem Grundlicht) und `_weit` (6 x 6 Kacheln, wie aus 6 m Entfernung). Ohne Auswahl dazu Übersichten und Räume.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { maleStoff, type StoffBild } from '../../client/src/bild/stoffe/index.ts';
import { ALLE_STOFFE, stoffArt, type Stoff } from '../../shared/karten/stoffe.ts';
import { NATRIUM, ROEHRE, beleuchte, entwickle, grundlicht, lies, neueStelle } from './licht.ts';
import { schreibePng } from './png.ts';
import { maleRaum } from './raum.ts';

const LOCH = new Set<Stoff>(['gitter', 'laub']);

/** Kachel ohne Licht, `mal` mal `mal` wiederholt. Zeile 0 der Textur steht unten. */
function kachel(bild: StoffBild, n: number, mal: number, stoff: Stoff): Uint8Array {
  const b = n * mal;
  const rgb = new Uint8Array(b * b * 3);
  for (let y = 0; y < b; y++) {
    for (let x = 0; x < b; x++) {
      const i = (((b - 1 - y) % n) * n + (x % n)) * 4;
      const a = LOCH.has(stoff) ? bild.struktur[i + 2]! / 255 : 1;
      for (let c = 0; c < 3; c++) rgb[(y * b + x) * 3 + c] = bild.farbe[i + c]! * a;
    }
  }
  return rgb;
}

/** Beleuchtete Wand aus 2 x 2 Kacheln in linearen Farben, unterste Zeile zuerst. */
function nahesLicht(bild: StoffBild, n: number, stoff: Stoff): Float32Array {
  const b = n * 2;
  const aus = new Float32Array(b * b * 3);
  const s = neueStelle();
  const licht = new Float64Array(3);
  for (let y = 0; y < b; y++) {
    const py = (y + 0.5) / b;
    for (let x = 0; x < b; x++) {
      const px = (x + 0.5) / b;
      lies(bild, n, x, y, 1, s);
      const loch = LOCH.has(stoff);
      licht.fill(0);
      const vx = 0.5 - px;
      const vy = 0.5 - py;
      const vz = 1.2;
      const vl = 1 / Math.sqrt(vx * vx + vy * vy + vz * vz);
      const lampe = (ox: number, oy: number, oz: number, staerke: number, farbe: typeof NATRIUM): void => {
        const lx = ox - px;
        const ly = oy - py;
        const d2 = lx * lx + ly * ly + oz * oz;
        const d = 1 / Math.sqrt(d2);
        beleuchte(s, lx * d, ly * d, oz * d, vx * vl, vy * vl, vz * vl, staerke / d2, farbe, licht);
      };
      lampe(-0.75, 1.7, 0.62, 4.2, NATRIUM);
      // Diese Röhre spiegelt sich im oberen rechten Viertel. Dort sieht man die Rauheit.
      lampe(0.72, 1.05, 0.95, 0.3, ROEHRE);
      grundlicht(s, 0.45, loch ? 1 : s.frei, licht);
      const i = (y * b + x) * 3;
      for (let c = 0; c < 3; c++) aus[i + c] = licht[c]! * (loch ? s.frei : 1);
    }
  }
  return aus;
}

/** Eine Kachel unter überall gleichem, streifendem Licht. Wiederholungen fallen darin am stärksten auf. */
function fernesLicht(bild: StoffBild, n: number, stoff: Stoff): Float32Array {
  const aus = new Float32Array(n * n * 3);
  const s = neueStelle();
  const licht = new Float64Array(3);
  for (let i = 0; i < n * n; i++) {
    lies(bild, n, i % n, Math.floor(i / n), 1, s);
    const loch = LOCH.has(stoff);
    licht.fill(0);
    beleuchte(s, -0.68, 0.62, 0.392, 0, 0, 1, 1.9, NATRIUM, licht);
    beleuchte(s, 0.33, 0.4, 0.855, 0, 0, 1, 0.22, ROEHRE, licht);
    grundlicht(s, 0.45, loch ? 1 : s.frei, licht);
    for (let c = 0; c < 3; c++) aus[i * 3 + c] = licht[c]! * (loch ? s.frei : 1);
  }
  return aus;
}

/** Verkleinert ein lineares Bild (unterste Zeile zuerst) auf `ziel` Pixel, wiederholt es und entwickelt es. */
function verkleinere(quelle: Float32Array, b: number, ziel: number, mal = 1): Uint8Array {
  const breite = ziel * mal;
  const rgb = new Uint8Array(breite * breite * 3);
  const f = b / ziel;
  for (let y = 0; y < ziel; y++) {
    const y0 = Math.floor(y * f);
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * f));
    for (let x = 0; x < ziel; x++) {
      const x0 = Math.floor(x * f);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * f));
      for (let c = 0; c < 3; c++) {
        let summe = 0;
        for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) summe += quelle[(j * b + i) * 3 + c]!;
        const wert = entwickle(summe / ((y1 - y0) * (x1 - x0)));
        for (let j = 0; j < mal; j++) for (let i = 0; i < mal; i++) rgb[((breite - 1 - y - j * ziel) * breite + x + i * ziel) * 3 + c] = wert;
      }
    }
  }
  return rgb;
}

function setze(blatt: Uint8Array, breite: number, bild: Uint8Array, b: number, x0: number, y0: number): void {
  for (let y = 0; y < b; y++) blatt.set(bild.subarray(y * b * 3, (y + 1) * b * 3), ((y0 + y) * breite + x0) * 3);
}

const RAEUME: [name: string, links: Stoff, rechts: Stoff, boden: Stoff, decke: Stoff, ende: Stoff][] = [
  ['raum_beton', 'beton', 'beton_dunkel', 'estrich', 'beton_dunkel', 'beton_hell'],
  ['raum_warte', 'fliese', 'gips', 'fliese_dunkel', 'putz', 'holz_dunkel'],
  ['raum_halle', 'wellblech', 'stahl', 'blech', 'stahl_dunkel', 'warnstreifen'],
  ['raum_depot', 'blech_blau', 'blech_orange', 'asphalt', 'beton_dunkel', 'putz'],
  ['raum_garten', 'holz', 'kiste', 'erde', 'beton_hell', 'laub'],
  ['raum_hof', 'putz', 'beton_hell', 'kies', 'holz_dunkel', 'beton'],
];

const [ordner = 'bilder/stoffe', groesse = '512', ...wahl] = process.argv.slice(2);
const n = Number(groesse) as 256 | 512 | 1024;
mkdirSync(ordner, { recursive: true });
const stoffe = wahl.length > 0 ? (wahl as Stoff[]) : ALLE_STOFFE;
const bilder = new Map<Stoff, StoffBild>();

const FELD = 300;
const SPALTEN = 6;
const breite = SPALTEN * FELD;
const hoehe = Math.ceil(stoffe.length / SPALTEN) * FELD;
const blattNah = new Uint8Array(breite * hoehe * 3);
const blattWeit = new Uint8Array(breite * hoehe * 3);
for (const [k, stoff] of stoffe.entries()) {
  const start = performance.now();
  const bild = maleStoff(stoff, n);
  const dauer = performance.now() - start;
  bilder.set(stoff, bild);
  const nah = nahesLicht(bild, n, stoff);
  const weit = fernesLicht(bild, n, stoff);
  schreibePng(join(ordner, `${stoff}_kachel.png`), kachel(bild, n, 2, stoff), n * 2, n * 2);
  schreibePng(join(ordner, `${stoff}_licht.png`), verkleinere(nah, n * 2, n * 2), n * 2, n * 2);
  schreibePng(join(ordner, `${stoff}_weit.png`), verkleinere(weit, n, 128, 6), 768, 768);
  const x = (k % SPALTEN) * FELD + 3;
  const y = Math.floor(k / SPALTEN) * FELD + 3;
  setze(blattNah, breite, verkleinere(nah, n * 2, FELD - 6), FELD - 6, x, y);
  setze(blattWeit, breite, verkleinere(weit, n, 49, 6), FELD - 6, x, y);
  let rau = 0;
  for (let i = 3; i < bild.farbe.length; i += 4) rau += bild.farbe[i]! / 255;
  console.log(`${stoff.padEnd(14)} ${bild.meter} m  ${dauer.toFixed(0).padStart(4)} ms  Rauheit ${(rau / (n * n)).toFixed(3)} (Liste ${stoffArt(stoff).rau})`);
}
if (wahl.length === 0) {
  schreibePng(join(ordner, 'alle_licht.png'), blattNah, breite, hoehe);
  schreibePng(join(ordner, 'alle_weit.png'), blattWeit, breite, hoehe);
}
for (const [name, ...namen] of RAEUME) {
  // Bei einer Auswahl nur die Räume, in denen etwas davon vorkommt
  if (!namen.some((s) => stoffe.includes(s))) continue;
  const [links, rechts, boden, decke, ende] = namen.map((s) => {
    const bild = bilder.get(s) ?? maleStoff(s, n);
    bilder.set(s, bild);
    return bild;
  }) as [StoffBild, StoffBild, StoffBild, StoffBild, StoffBild];
  schreibePng(join(ordner, `${name}.png`), maleRaum({ links, rechts, boden, decke, ende }, n, 1280, 720), 1280, 720);
}
