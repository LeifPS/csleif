import { auftraege } from './synthese/katalog.ts';
import type { Puffer } from './synthese/grund.ts';

/** Nachricht je Rechenauftrag. `anteil` ist der Fortschritt über alle Klänge, bei 1 ist Schluss. */
export interface KlangNachricht {
  klaenge: { kennung: string; rate: number; kanaele: Puffer[] }[];
  anteil: number;
}

/** Rechnet beim Start alle Klänge der Reihe nach, Wichtiges zuerst, und schickt jeden sofort weiter. */
const liste = auftraege();
liste.forEach((auftrag, i) => {
  const klaenge = auftrag.rechne().map((k, j) => ({ kennung: auftrag.kennungen[j]!, rate: k.rate, kanaele: k.kanaele }));
  const nachricht: KlangNachricht = { klaenge, anteil: (i + 1) / liste.length };
  postMessage(nachricht, klaenge.flatMap((k) => k.kanaele.map((d) => d.buffer)));
});
close();
