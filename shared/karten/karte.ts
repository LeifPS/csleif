import type { Leiter } from '../sim/bewegung.ts';
import type { Block } from '../welt/kollision.ts';

export type Vek = [number, number, number];

/** Achsenparalleler Bereich. */
export interface Bereich {
  min: Vek;
  max: Vek;
}

/** Aussehen eines Blocks. Der Client schlägt die Stoffe in seiner eigenen Tabelle nach. */
export interface BlockBild {
  oben: string;
  unten: string;
  seite: string;
  /** Unsichtbare Blöcke halten nur auf (Spielergrenzen, Treppenschrägen). */
  sichtbar: boolean;
  /** Helligkeitsfaktor der Oberfläche, für Abwechslung zwischen gleichen Stoffen. */
  ton: number;
  /** Mantelflächen runder Körper werden weich schattiert: Richtung der Mittelachse und ein Punkt darauf. */
  rund: { achse: 0 | 1 | 2; mitte: Vek } | null;
  /** Kulisse in der Ferne: zählt nicht zur Größe der Karte und bekommt nur wenige Lichtpixel. */
  fern: boolean;
}

export type LampenArt = 'roehre' | 'strahler' | 'haengelampe' | 'wandlampe' | 'mast' | 'neon' | 'signal';

export interface Lampe {
  nr: number;
  art: LampenArt;
  pos: Vek;
  /** Hauptrichtung des Lichts (Länge 1). */
  richtung: Vek;
  /** Längsachse und Länge bei Röhren und Neonschrift, sonst Länge 0. */
  achse: Vek;
  laenge: number;
  /** Lichtfarbe linear, 0..1. */
  farbe: Vek;
  staerke: number;
  reichweite: number;
  /** Halber Öffnungswinkel in Grad: voll hell bis `kegelInnen`, dunkel ab `kegelAussen`. 180 leuchtet rundum. */
  kegelInnen: number;
  kegelAussen: number;
  /** Lampen eines Stromkreises flackern gemeinsam. */
  kreis: number;
  /** Notlicht bleibt bei Stromausfall an. */
  notlicht: boolean;
}

export interface Zone extends Bereich {
  name: string;
}

export interface Knoten extends Bereich {
  id: 'A' | 'B';
  name: string;
}

export interface StartPunkt {
  team: number;
  pos: Vek;
  gier: number;
}

export interface KaufZone extends Bereich {
  team: number;
}

export interface GlasScheibe {
  nr: number;
  block: number;
}

/** Schmuckteil ohne Kollision. `typ` und `werte` versteht nur der Client. */
export interface Deko {
  typ: string;
  pos: Vek;
  gier: number;
  werte: Record<string, number | string | boolean | number[]>;
}

export interface KameraPunkt {
  name: string;
  pos: Vek;
  gier: number;
  neigung: number;
}

/** Umgebungslicht und Himmel. Farben linear. */
export interface Stimmung {
  mondRichtung: Vek;
  /** Farbe von Mond- und Himmelslicht auf den Flächen. */
  mondFarbe: Vek;
  mondStaerke: number;
  himmelStaerke: number;
  /** Farbe des sichtbaren Himmels. */
  himmelFarbe: Vek;
  dunstFarbe: Vek;
  /** Entfernung, bei der der Dunst die Hälfte der Farbe übernimmt. */
  dunstWeite: number;
}

export interface Karte {
  id: string;
  name: string;
  bloecke: Block[];
  /** Zu jedem Block das Aussehen, gleiche Reihenfolge. */
  bilder: BlockBild[];
  leitern: Leiter[];
  lampen: Lampe[];
  zonen: Zone[];
  knoten: Knoten[];
  kaufzonen: KaufZone[];
  starts: StartPunkt[];
  glas: GlasScheibe[];
  deko: Deko[];
  kameras: KameraPunkt[];
  stimmung: Stimmung;
  grenzen: Bereich;
}
