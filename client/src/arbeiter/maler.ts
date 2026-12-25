/** Web Worker: malt Oberflächenbilder beim Laden, damit die Seite währenddessen weiterläuft. */
import type { Stoff } from '../../../shared/karten/stoffe.ts';
import { maleStoff, type StoffBild } from '../bild/stoffe/index.ts';

export interface MalAuftrag {
  stoff: Stoff;
  groesse: 256 | 512 | 1024;
}
export type MalAntwort = StoffBild;

self.onmessage = (e: MessageEvent<MalAuftrag>): void => {
  const b = maleStoff(e.data.stoff, e.data.groesse);
  (self as unknown as Worker).postMessage(b, [b.farbe.buffer, b.struktur.buffer]);
};
