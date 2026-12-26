import { FUNK_ARM, FUNK_GESCHENK, FUNK_HALTEN, FUNK_JA, FUNK_KNOTEN_A, FUNK_KNOTEN_B, FUNK_KONTAKT, FUNK_MITKOMMEN, FUNK_NEIN, FUNK_WAFFE } from '../../../shared/sim/funk.ts';

/** Sprüche im Funkrad, im Uhrzeigersinn ab oben. */
export const FUNK_SPRUECHE = [
  { was: FUNK_MITKOMMEN, text: 'Mitkommen' },
  { was: FUNK_KNOTEN_B, text: 'Knoten B' },
  { was: FUNK_WAFFE, text: 'Brauche Waffe' },
  { was: FUNK_HALTEN, text: 'Halten' },
  { was: FUNK_KNOTEN_A, text: 'Knoten A' },
] as const;

const TEXTE: Record<number, string> = {
  [FUNK_JA]: 'Verstanden',
  [FUNK_NEIN]: 'Geht gerade nicht',
  [FUNK_ARM]: 'Dafür reicht mein Geld nicht',
  [FUNK_GESCHENK]: 'Hier, die ist für dich',
};

export function funkText(was: number, bereich?: string): string {
  if (was === FUNK_KONTAKT) return bereich === undefined ? 'Gegner gesehen' : `Gegner: ${bereich}`;
  return FUNK_SPRUECHE.find((s) => s.was === was)?.text ?? TEXTE[was] ?? '';
}

/** Ab hier zählt eine Mausbewegung als Auswahl. */
const TOTE_ZONE = 32;

/** Sektor unter dem Zeiger, -1 in der Mitte. `y` zeigt nach unten. */
export function funkSektor(x: number, y: number): number {
  if (Math.hypot(x, y) < TOTE_ZONE) return -1;
  const n = FUNK_SPRUECHE.length;
  const w = Math.atan2(x, -y) / (2 * Math.PI);
  return (Math.round(w * n) + n) % n;
}
