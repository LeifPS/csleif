import { materialNr } from '../daten/daten.ts';

/**
 * Stoffe sind benannte Oberflächen der Karten. Hier steht nur, aus welchem Material sie bestehen
 * (Durchschlag, Schrittklang, Leitfähigkeit). Farbe und Struktur legt der Client in grafik/stoffe.ts fest.
 */
const STOFF_MATERIAL = {
  beton: 'beton',
  beton_dunkel: 'beton',
  beton_hell: 'beton',
  estrich: 'beton',
  asphalt: 'beton',
  gips: 'gips',
  putz: 'gips',
  fliese: 'fliese',
  fliese_dunkel: 'fliese',
  stahl: 'stahl',
  stahl_dunkel: 'stahl',
  warnstreifen: 'stahl',
  blech: 'blech',
  blech_blau: 'blech',
  blech_orange: 'blech',
  wellblech: 'blech',
  gitter: 'gitter',
  holz: 'holz',
  holz_dunkel: 'holz',
  kiste: 'holz',
  glas: 'glas',
  erde: 'erde',
  kies: 'kies',
  gummi: 'gummi',
  wasser: 'wasser',
  laub: 'laub',
} as const;

export type Stoff = keyof typeof STOFF_MATERIAL;

export function stoffMaterial(stoff: Stoff): number {
  return materialNr(STOFF_MATERIAL[stoff]);
}

export const ALLE_STOFFE = Object.keys(STOFF_MATERIAL) as Stoff[];
