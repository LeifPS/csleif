import type { Punkt3 } from '../form/matrix.ts';

/** Blickrichtungen. Rechts, links, vorn und hinten sind aus Sicht des Trägers gemeint: vorn ist -z, rechts +x. */
export const ANSICHTEN = ['vorn', 'hinten', 'links', 'rechts', 'oben', 'unten', 'schraeg-vorn', 'schraeg-hinten'] as const;
export type AnsichtName = (typeof ANSICHTEN)[number];

export const ANSICHT_TEXT: Record<AnsichtName, string> = {
  vorn: 'Vorn',
  hinten: 'Hinten',
  links: 'Links',
  rechts: 'Rechts',
  oben: 'Oben',
  unten: 'Unten',
  'schraeg-vorn': 'Schräg vorn',
  'schraeg-hinten': 'Schräg hinten',
};

/** Was die Farbe eines Modells zeigt. */
export const FAERBUNGEN = ['stoff', 'verdeckung', 'normalen', 'grau'] as const;
export type Faerbung = (typeof FAERBUNGEN)[number];

export type Zelle =
  | { art: 'ansicht'; name: AnsichtName; umriss: boolean }
  /** Freie Kamera mit senkrechtem Öffnungswinkel in Grad. */
  | { art: 'nah'; kamera: Punkt3; ziel: Punkt3; winkel: number };

/** Alles, was die Seite im Browser zum Zeichnen braucht. */
export interface Auftrag {
  /** Netzpaket in Base64. */
  paket: string;
  zellen: Zelle[];
  breite: number;
  hoehe: number;
  titel: string;
  team: string;
  /** Faktor auf alle Lichter. */
  licht: number;
  faerbung: Faerbung;
  draht: boolean;
}

/** Lage je Teil, im Zusatz des Netzpakets. */
export type Lagen = Record<string, readonly number[]>;
