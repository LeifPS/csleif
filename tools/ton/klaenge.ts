/**
 * Schreibt Klänge als WAV und Spektrogramm und druckt Kennzahlen.
 *   node tools/ton/klaenge.ts <zielordner> [muster ...] [--bogen=spalten] [--sekunden=s]
 * Ohne Muster kommen alle Klänge. Ein Muster ist ein regulärer Ausdruck auf die Kennung.
 * Mit --bogen landen alle Spektrogramme zusätzlich auf einem gemeinsamen Bild.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Klang } from '../../client/src/ton/synthese/grund.ts';
import { auftraege } from '../../client/src/ton/synthese/katalog.ts';
import { bogen, type Kachel } from './bild.ts';
import { messe } from './messen.ts';
import { alsWav } from './wav.ts';

const argumente = process.argv.slice(2);
const option = (name: string): number | undefined => {
  const a = argumente.find((x) => x.startsWith(`--${name}=`));
  return a === undefined ? undefined : Number(a.slice(name.length + 3));
};
const [ziel, ...muster] = argumente.filter((a) => !a.startsWith('--'));
if (ziel === undefined) {
  console.error('Aufruf: node tools/ton/klaenge.ts <zielordner> [muster ...] [--bogen=spalten] [--sekunden=s]');
  process.exit(1);
}
const passt = (kennung: string): boolean => muster.length === 0 || muster.some((m) => new RegExp(m).test(kennung));
const sekunden = option('sekunden');
mkdirSync(ziel, { recursive: true });

const kacheln: Kachel[] = [];
let zeit = 0;
let bytes = 0;
console.log('Kennung'.padEnd(34), 'Dauer s', 'Spitze dB', '  LUFS', 'Schwerp. Hz', 'Anstieg ms', '-20 dB s', 'Gleich dB', 'Rechen ms', '  Bänder dB: 150 600 2k4 9k6 Hz');
for (const a of auftraege()) {
  if (!a.kennungen.some(passt)) continue;
  const von = performance.now();
  const klaenge: Klang[] = a.rechne();
  const ms = performance.now() - von;
  zeit += ms;
  klaenge.forEach((k, i) => {
    const kennung = a.kennungen[i]!;
    if (!passt(kennung)) return;
    for (const d of k.kanaele) bytes += d.byteLength;
    const m = messe(k);
    console.log(
      kennung.padEnd(34),
      m.dauer.toFixed(2).padStart(7),
      m.spitze.toFixed(1).padStart(9),
      m.lautheit.toFixed(1).padStart(6),
      m.schwerpunkt.toFixed(0).padStart(11),
      m.anstieg.toFixed(2).padStart(10),
      m.abklingen.toFixed(2).padStart(8),
      m.gleichanteil.toFixed(0).padStart(9),
      (i === 0 ? ms.toFixed(1) : '').padStart(9),
      m.baender.map((x) => x.toFixed(0).padStart(4)).join(''),
    );
    const datei = join(ziel, kennung.replaceAll('/', '-'));
    writeFileSync(`${datei}.wav`, alsWav(k));
    kacheln.push({ titel: kennung, klang: k });
    if (option('bogen') === undefined) writeFileSync(`${datei}.png`, bogen([{ titel: kennung, klang: k }], 1, 900, 360, sekunden).png());
  });
}
console.log(`${kacheln.length} Klänge, ${(zeit / 1000).toFixed(2)} s Rechenzeit, ${(bytes / 1e6).toFixed(1)} MB`);
const spalten = option('bogen');
if (spalten !== undefined) writeFileSync(join(ziel, 'bogen.png'), bogen(kacheln, spalten, 420, 220, sekunden).png());
