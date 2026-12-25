import type { PauseNachricht, StartNachricht } from '../arbeiter/spiel.ts';

/** Weg zum Raum. Für das restliche Spiel sind Web Worker und Server nicht zu unterscheiden. */
export interface Verbindung {
  sende(daten: Uint8Array<ArrayBuffer>): void;
  schliesse(): void;
  /** Hält die Simulation an. Fehlt online: Dort läuft das Spiel für alle weiter. */
  pausiere?(an: boolean): void;
  /** Höchstens so viele Eingabe-Nachrichten je Sekunde. */
  readonly nachrichtenJeSekunde: number;
}

export interface VerbindungsFolgen {
  offen(): void;
  daten(d: Uint8Array): void;
  /** Verbindung ist weg. `endgueltig` heißt: Neu verbinden hilft nicht. */
  weg(grund: string, endgueltig: boolean): void;
}

export function verbindeLokal(start: StartNachricht, folgen: VerbindungsFolgen): Verbindung {
  const w = new Worker(new URL('../arbeiter/spiel.ts', import.meta.url), { type: 'module', name: 'spiel' });
  w.onmessage = (e: MessageEvent<Uint8Array>) => folgen.daten(e.data);
  w.onerror = (e) => folgen.weg(`Die Simulation ist abgestürzt: ${e.message}`, true);
  w.postMessage(start);
  queueMicrotask(() => folgen.offen());
  return {
    sende: (daten) => w.postMessage(daten, [daten.buffer]),
    schliesse: () => w.terminate(),
    pausiere: (an) => w.postMessage({ pause: an } satisfies PauseNachricht),
    nachrichtenJeSekunde: 1000,
  };
}

export function verbindeServer(code: string, folgen: VerbindungsFolgen): Verbindung {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/${code}`);
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => folgen.offen();
  ws.onmessage = (e: MessageEvent<ArrayBuffer>) => folgen.daten(new Uint8Array(e.data));
  ws.onclose = (e) => folgen.weg(e.reason, e.code >= 4000 && e.code < 4500);
  return {
    sende: (daten) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(daten);
    },
    schliesse: () => {
      ws.onclose = null;
      ws.close(1000);
    },
    nachrichtenJeSekunde: 30,
  };
}
