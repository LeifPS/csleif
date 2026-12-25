/**
 * Lässt Bots gegeneinander spielen und wertet aus: `node tools/partien.ts [--zahl 100] [--stufen 1,1] [--karte talsperre] [--faeden 4] [--seed 1]`.
 * Prüft nebenbei, ob ein Match hängt, abstürzt oder unmögliche Werte liefert.
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { neueDaten } from '../shared/daten/daten.ts';
import { ladeKarte, type KartenId } from '../shared/karten/index.ts';
import { spielePartie, type PartieBericht } from './partien/partie.ts';

interface Wahl {
  zahl: number;
  stufen: [number, number];
  karte: KartenId;
  faeden: number;
  seed: number;
}

function liesWahl(): Wahl {
  const a = process.argv;
  const hol = (n: string, sonst: string): string => {
    const i = a.indexOf(`--${n}`);
    return i < 0 ? sonst : a[i + 1]!;
  };
  const st = hol('stufen', '1,1').split(',').map(Number);
  return { zahl: Number(hol('zahl', '8')), stufen: [st[0]!, st[1] ?? st[0]!], karte: hol('karte', 'talsperre') as KartenId, faeden: Number(hol('faeden', '4')), seed: Number(hol('seed', '1')) };
}

if (isMainThread) {
  const wahl = liesWahl();
  const t0 = performance.now();
  const berichte: PartieBericht[] = [];
  const fehler: string[] = [];
  let naechste = 0;
  await Promise.all(
    Array.from({ length: Math.min(wahl.faeden, wahl.zahl) }, () => {
      const w = new Worker(new URL(import.meta.url), { workerData: wahl });
      return new Promise<void>((fertig) => {
        const weiter = (): void => {
          if (naechste >= wahl.zahl) void w.terminate().then(() => fertig());
          else w.postMessage(wahl.seed + naechste++);
        };
        w.on('message', (m: { bericht?: PartieBericht; fehler?: string }) => {
          if (m.bericht !== undefined) berichte.push(m.bericht);
          if (m.fehler !== undefined) fehler.push(m.fehler);
          weiter();
        });
        weiter();
      });
    }),
  );
  const { werteAus } = await import('./partien/auswertung.ts');
  werteAus(berichte, fehler, neueDaten(), ladeKarte(wahl.karte), (performance.now() - t0) / 1000);
  if (fehler.length > 0) process.exitCode = 1;
} else {
  const wahl = workerData as Wahl;
  parentPort!.on('message', (seed: number) => {
    try {
      parentPort!.postMessage({ bericht: spielePartie(wahl.karte, seed, wahl.stufen) });
    } catch (f) {
      parentPort!.postMessage({ fehler: `Seed ${seed}: ${(f as Error).stack}` });
    }
  });
}
