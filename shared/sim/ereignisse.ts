import type { SchussAbgabe } from './ballistik.ts';

/** Alles, was in einem Takt passiert und andere sehen oder hören können. */
export type Ereignis =
  | { art: 'schuss'; abgabe: SchussAbgabe }
  | { art: 'schlag'; nr: number; x: number; y: number; z: number; getroffen: number }
  | {
      art: 'treffer';
      von: number;
      an: number;
      zone: number;
      schaden: number;
      ruestung: number;
      waffe: number;
      x: number;
      y: number;
      z: number;
      tot: boolean;
    }
  /** Ort, Blick und Stoßrichtung gehen an alle, damit die Figur auch für später Dazukommende richtig liegt. */
  | { art: 'aus'; opfer: number; taeter: number; helfer: number; waffe: number; kopf: boolean; durchWand: boolean; x: number; y: number; z: number; gier: number; stoss: number }
  | { art: 'schritt'; nr: number; x: number; y: number; z: number; material: number; leiter: boolean }
  | { art: 'sprung'; nr: number; x: number; y: number; z: number; material: number }
  | { art: 'landung'; nr: number; x: number; y: number; z: number; material: number; wucht: number }
  | { art: 'hand'; nr: number; x: number; y: number; z: number; was: number; waffe: number }
  | { art: 'glas'; scheibe: number; x: number; y: number; z: number }
  /** Jemand steht neu auf der Karte und blickt in Richtung `gier`. */
  | { art: 'auftritt'; nr: number; gier: number }
  /** Etwas am Überlader: siehe EINSATZ_*. */
  | { art: 'einsatz'; nr: number; was: number; x: number; y: number; z: number }
  /** Funkspruch, nur für das eigene Team: siehe FUNK_*. */
  | { art: 'funk'; nr: number; was: number; wert: number }
  /** Eine Kapsel wurde geworfen oder löst aus: siehe KAPSEL_WURF und KAPSEL_LOEST_AUS. */
  | { art: 'kapsel'; nr: number; kapsel: number; was: number; x: number; y: number; z: number }
  /** Der Überlader ist hochgegangen. */
  | { art: 'hoch'; x: number; y: number; z: number };

export const EINSATZ_ANSCHLIESSEN = 0;
export const EINSATZ_ENTLADEN = 1;
export const EINSATZ_ABBRUCH = 2;
export const EINSATZ_ANGESCHLOSSEN = 3;
export const EINSATZ_ENTLADEN_FERTIG = 4;
