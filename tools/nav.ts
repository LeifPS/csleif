/**
 * Baut die Navigationsnetze: `node tools/nav.ts [karte ...]`. Ergebnis liegt in shared/nav/erzeugt/ und gehört ins Repo.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { KARTEN, ladeKarte } from '../shared/karten/index.ts';
import { baueNavNetz } from './nav/bau.ts';

const ZIEL = new URL('../shared/nav/erzeugt/', import.meta.url);
const wahl = process.argv.slice(2);
mkdirSync(ZIEL, { recursive: true });
for (const id of KARTEN) {
  if (id === 'schiessstand' || (wahl.length > 0 && !wahl.includes(id))) continue;
  const t = performance.now();
  const { datei, punkte } = baueNavNetz(ladeKarte(id));
  const text = JSON.stringify(datei);
  writeFileSync(new URL(`${id}.json`, ZIEL), `${text}\n`);
  console.log(`${id}: ${punkte} Tastpunkte, ${datei.flaechen.length} Flächen, ${datei.gaenge.length} Übergänge, ${Math.round(text.length / 1024)} KB, ${((performance.now() - t) / 1000).toFixed(1)} s`);
}
