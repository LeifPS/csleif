/** Oberflächen der Karten: Jeder Stoff wird beim Laden gerechnet und schließt an allen Kanten nahtlos an sich selbst an. */
import { stoffArt, type Stoff } from '../../../../shared/karten/stoffe.ts';
import { fliese, flieseDunkel, glas, wasser } from './glatt.ts';
import { holz, holzDunkel, kiste } from './holz.ts';
import { Leinwand, belichte } from './leinwand.ts';
import { blech, blechBlau, blechOrange, gitter, stahl, stahlDunkel, warnstreifen, wellblech } from './metall.ts';
import { erde, gummi, kies, laub } from './natur.ts';
import { asphalt, beton, betonDunkel, betonHell, estrich, gips, putz } from './stein.ts';

export interface StoffBild {
  /** Kantenlänge der Kachel in Metern. */
  meter: number;
  /** RGBA je Pixel: RGB Farbe in sRGB, A Rauheit (0 spiegelt, 255 matt). */
  farbe: Uint8Array<ArrayBuffer>;
  /**
   * RGBA je Pixel: R, G Normale (x entlang u, y entlang v, 128 = 0), B Verdeckung in Fugen (255 frei), A Metallanteil.
   * Bei `gitter` und `laub` ist B keine Verdeckung, sondern die Lochmaske: 0 = Loch, 255 = Stoff.
   */
  struktur: Uint8Array<ArrayBuffer>;
}

/** Kantenlänge der Kachel in m, Startwert für den Zufall und das Bild selbst. */
const PLAENE: Record<Stoff, [meter: number, saat: number, male: (l: Leinwand) => void]> = {
  beton: [4, 101, beton],
  beton_dunkel: [4, 102, betonDunkel],
  beton_hell: [4, 103, betonHell],
  estrich: [4, 104, estrich],
  asphalt: [2, 105, asphalt],
  gips: [2.5, 106, gips],
  putz: [3, 107, putz],
  fliese: [2, 108, fliese],
  fliese_dunkel: [2, 109, flieseDunkel],
  stahl: [2, 110, stahl],
  stahl_dunkel: [2, 111, stahlDunkel],
  warnstreifen: [2, 112, warnstreifen],
  blech: [1, 113, blech],
  blech_blau: [2, 114, blechBlau],
  blech_orange: [2, 115, blechOrange],
  wellblech: [2, 116, wellblech],
  gitter: [1, 117, gitter],
  holz: [2, 118, holz],
  holz_dunkel: [2, 119, holzDunkel],
  kiste: [2.2, 120, kiste],
  glas: [2, 121, glas],
  erde: [2, 122, erde],
  kies: [2, 123, kies],
  gummi: [1, 124, gummi],
  wasser: [4, 125, wasser],
  laub: [1.5, 126, laub],
};

/** Kantenlänge der Kachel in Metern, ohne zu malen. */
export function stoffMeter(stoff: Stoff): number {
  return PLAENE[stoff][0];
}

/** Malt einen Stoff. Zeile 0 ist v = 0; auf Wänden zeigt v nach oben. */
export function maleStoff(stoff: Stoff, groesse: 256 | 512 | 1024): StoffBild {
  const [meter, saat, male] = PLAENE[stoff];
  const l = new Leinwand(groesse, meter, saat, stoffArt(stoff));
  male(l);
  return { meter, ...belichte(l) };
}
