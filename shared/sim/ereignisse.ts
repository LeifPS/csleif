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
  | { art: 'aus'; opfer: number; taeter: number; helfer: number; waffe: number; kopf: boolean; durchWand: boolean }
  | { art: 'schritt'; nr: number; x: number; y: number; z: number; material: number; leiter: boolean }
  | { art: 'sprung'; nr: number; x: number; y: number; z: number; material: number }
  | { art: 'landung'; nr: number; x: number; y: number; z: number; material: number; wucht: number }
  | { art: 'hand'; nr: number; x: number; y: number; z: number; was: number; waffe: number }
  | { art: 'glas'; scheibe: number; x: number; y: number; z: number }
  | { art: 'auftritt'; nr: number };
