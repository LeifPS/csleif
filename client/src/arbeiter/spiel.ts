/** Web Worker: rechnet das Spiel, wenn man allein oder gegen Bots spielt. Spricht dieselben Nachrichten wie der Server. */
import type { MatchOptionen } from '../../../shared/sim/modi/match.ts';
import type { ModusId } from '../../../shared/sim/simulation.ts';
import { Raum, type Kanal } from '../../../shared/raum/raum.ts';

export interface StartNachricht {
  karte: string;
  modus: ModusId;
  seed: number;
  entwickler: boolean;
  match?: Partial<MatchOptionen>;
}

/** Hält die Simulation an, solange das Pausenmenü offen ist. */
export interface PauseNachricht {
  pause: boolean;
}

let kanal: Kanal | null = null;
let pumpe: () => void = () => {};
let pauseSeit = -1;
/** So viele ms stand das Spiel insgesamt still. */
let stillstand = 0;
const uhr = (): number => (pauseSeit >= 0 ? pauseSeit : performance.now()) - stillstand;

function starte(o: StartNachricht): void {
  const raum = new Raum({
    ...o,
    abstand: 1,
    uhr,
    neueMarke: () => crypto.randomUUID(),
  });
  kanal = raum.verbinde({
    sende: (daten) => postMessage(daten, { transfer: [daten.buffer] }),
    schliesse: () => close(),
  });
  // Die letzte Millisekunde wartet die Schleife über einen Nachrichtenkanal: setTimeout allein schwankt zu stark.
  const wecker = new MessageChannel();
  pumpe = () => {
    if (pauseSeit >= 0) return;
    const warte = raum.vorwaerts(uhr());
    if (warte > 1.5) setTimeout(() => pumpe(), Math.floor(warte - 1));
    else wecker.port2.postMessage(0);
  };
  wecker.port1.onmessage = () => pumpe();
  pumpe();
}

function setzePause(an: boolean): void {
  if (an === pauseSeit >= 0) return;
  if (an) pauseSeit = performance.now();
  else {
    stillstand += performance.now() - pauseSeit;
    pauseSeit = -1;
    pumpe();
  }
}

self.onmessage = (e: MessageEvent<StartNachricht | PauseNachricht | Uint8Array>) => {
  if (e.data instanceof Uint8Array) kanal?.empfange(e.data);
  else if ('pause' in e.data) setzePause(e.data.pause);
  else starte(e.data);
};
