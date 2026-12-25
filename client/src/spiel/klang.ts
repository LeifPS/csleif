/** Was die Spielsitzung vom Ton braucht. `null` als Ort heißt: an der eigenen Figur. */
import type { Ton } from '../ton/ton.ts';

export type Klang = Pick<
  Ton,
  | 'hoerer'
  | 'schuss'
  | 'hand'
  | 'schlag'
  | 'schritt'
  | 'sprung'
  | 'landung'
  | 'einschlag'
  | 'vorbeiflug'
  | 'treffer'
  | 'getroffen'
  | 'glasbruch'
  | 'abschalten'
  | 'ueberlader'
  | 'lampe'
  | 'ansage'
  | 'musik'
  | 'oberflaeche'
  | 'stille'
>;
