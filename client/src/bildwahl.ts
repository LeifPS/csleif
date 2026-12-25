import type { BildWahl } from './bild/leinwand.ts';
import type { Einstellungen } from './einstellungen.ts';

/** Übersetzt die Grafikstufe in das, was der Renderer braucht. */
export function bildWahl(e: Einstellungen, webglErzwungen: boolean): BildWahl {
  return {
    webgl: e.webgl || webglErzwungen,
    proben: e.grafik === 'niedrig' ? 0 : 4,
    ueberstrahlen: e.grafik !== 'niedrig',
    schaerfe: Math.min(window.devicePixelRatio, e.grafik === 'sehrHoch' ? 2 : 1.5) * e.aufloesung,
    fein: e.grafik !== 'niedrig',
    stoffGroesse: e.grafik === 'niedrig' ? 256 : e.grafik === 'mittel' ? 512 : 1024,
    stoffSchaerfe: e.grafik === 'niedrig' ? 2 : e.grafik === 'mittel' ? 4 : 8,
  };
}
