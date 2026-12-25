import { materialNr } from '../daten/daten.ts';

export interface StoffArt {
  /** Material für Durchschlag, Schrittklang und Leitfähigkeit. */
  material: string;
  /** Mittlere Farbe der Oberfläche (sRGB). Bestimmt auch, welches Licht sie weitergibt. */
  farbe: string;
  /** 0 spiegelt, 1 ist matt. */
  rau: number;
  metall: boolean;
}

/** Benannte Oberflächen der Karten. Struktur und Muster dazu entstehen im Client. */
const STOFFE = {
  beton: { material: 'beton', farbe: '#6b737c', rau: 0.86, metall: false },
  beton_dunkel: { material: 'beton', farbe: '#434b55', rau: 0.84, metall: false },
  beton_hell: { material: 'beton', farbe: '#8b929a', rau: 0.85, metall: false },
  estrich: { material: 'beton', farbe: '#575e66', rau: 0.55, metall: false },
  asphalt: { material: 'beton', farbe: '#363b42', rau: 0.8, metall: false },
  gips: { material: 'gips', farbe: '#8e9399', rau: 0.92, metall: false },
  putz: { material: 'gips', farbe: '#7c838b', rau: 0.93, metall: false },
  fliese: { material: 'fliese', farbe: '#8ba1a8', rau: 0.28, metall: false },
  fliese_dunkel: { material: 'fliese', farbe: '#354750', rau: 0.25, metall: false },
  stahl: { material: 'stahl', farbe: '#5b6672', rau: 0.42, metall: true },
  stahl_dunkel: { material: 'stahl', farbe: '#2f3741', rau: 0.45, metall: true },
  warnstreifen: { material: 'stahl', farbe: '#8d7228', rau: 0.55, metall: false },
  blech: { material: 'blech', farbe: '#76838f', rau: 0.4, metall: true },
  blech_blau: { material: 'blech', farbe: '#2f5277', rau: 0.45, metall: true },
  blech_orange: { material: 'blech', farbe: '#a85c24', rau: 0.5, metall: true },
  wellblech: { material: 'blech', farbe: '#5b6a76', rau: 0.48, metall: true },
  gitter: { material: 'gitter', farbe: '#4d565f', rau: 0.5, metall: true },
  holz: { material: 'holz', farbe: '#7a5d40', rau: 0.75, metall: false },
  holz_dunkel: { material: 'holz', farbe: '#4b3a29', rau: 0.7, metall: false },
  kiste: { material: 'holz', farbe: '#8a6b46', rau: 0.78, metall: false },
  glas: { material: 'glas', farbe: '#9fc4cc', rau: 0.08, metall: false },
  erde: { material: 'erde', farbe: '#403529', rau: 0.97, metall: false },
  kies: { material: 'kies', farbe: '#5c5b59', rau: 0.95, metall: false },
  gummi: { material: 'gummi', farbe: '#212429', rau: 0.9, metall: false },
  wasser: { material: 'wasser', farbe: '#0f2b39', rau: 0.05, metall: false },
  laub: { material: 'laub', farbe: '#314d2f', rau: 0.85, metall: false },
} as const satisfies Record<string, StoffArt>;

export type Stoff = keyof typeof STOFFE;

export const ALLE_STOFFE = Object.keys(STOFFE) as Stoff[];

export const stoffArt = (stoff: Stoff): StoffArt => STOFFE[stoff];

export function stoffMaterial(stoff: Stoff): number {
  return materialNr(STOFFE[stoff].material);
}
