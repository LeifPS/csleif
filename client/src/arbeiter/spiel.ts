/** Web Worker: rechnet das Spiel, wenn man allein oder gegen Bots spielt. Spricht dieselben Nachrichten wie der Server. */
import type { ModusId } from '../../../shared/sim/simulation.ts';
import { Raum, type Kanal } from '../../../shared/raum/raum.ts';

export interface StartNachricht {
  karte: string;
  modus: ModusId;
  seed: number;
  entwickler: boolean;
}

let kanal: Kanal | null = null;

function starte(o: StartNachricht): void {
  const raum = new Raum({
    ...o,
    abstand: 1,
    uhr: () => performance.now(),
    neueMarke: () => crypto.randomUUID(),
  });
  kanal = raum.verbinde({
    sende: (daten) => postMessage(daten, { transfer: [daten.buffer] }),
    schliesse: () => close(),
  });
  // Die letzte Millisekunde wartet die Schleife über einen Nachrichtenkanal: setTimeout allein schwankt zu stark.
  const wecker = new MessageChannel();
  const pumpe = (): void => {
    const warte = raum.vorwaerts(performance.now());
    if (warte > 1.5) setTimeout(pumpe, Math.floor(warte - 1));
    else wecker.port2.postMessage(0);
  };
  wecker.port1.onmessage = pumpe;
  pumpe();
}

self.onmessage = (e: MessageEvent<StartNachricht | Uint8Array>) => {
  if (e.data instanceof Uint8Array) kanal?.empfange(e.data);
  else starte(e.data);
};
