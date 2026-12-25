import { parentPort, workerData } from 'node:worker_threads';
import { ladeKarte, type KartenId } from '../../shared/karten/index.ts';
import { Baecker, type Felder, type Raster, type RasterFelder } from './backen.ts';
import { Szene } from './szene.ts';

export interface FadenDaten {
  karte: KartenId;
  dichte: number;
  speicher: Record<keyof Felder, SharedArrayBuffer>;
  raster: Raster;
  rasterSpeicher: Record<keyof RasterFelder, SharedArrayBuffer>;
  zaehler: SharedArrayBuffer;
}

export type Arbeit = { art: 'direkt' } | { art: 'weitergeben' } | { art: 'sammle'; strahlen: number; schritt: number } | { art: 'raster' };

const d = workerData as FadenDaten;
const szene = new Szene(ladeKarte(d.karte), d.dichte);
const f = (b: SharedArrayBuffer): Float32Array => new Float32Array(b);
const felder: Felder = {
  direkt: f(d.speicher.direkt),
  quelle: f(d.speicher.quelle),
  indirekt: f(d.speicher.indirekt),
  gewichte: f(d.speicher.gewichte),
  rest: f(d.speicher.rest),
  lampen: new Uint8Array(d.speicher.lampen),
};
const rasterFelder: RasterFelder = {
  licht: f(d.rasterSpeicher.licht),
  gueltig: new Uint8Array(d.rasterSpeicher.gueltig),
  weite: f(d.rasterSpeicher.weite),
  offen: f(d.rasterSpeicher.offen),
};
const baecker = new Baecker(szene, felder);
const zaehler = new Int32Array(d.zaehler);

parentPort!.on('message', (a: Arbeit) => {
  const ende = a.art === 'raster' ? d.raster.zahl[1] : szene.stuecke.length;
  for (let i = Atomics.add(zaehler, 0, 1); i < ende; i = Atomics.add(zaehler, 0, 1)) {
    if (a.art === 'direkt') baecker.direkt(i);
    else if (a.art === 'weitergeben') baecker.weitergeben(i);
    else if (a.art === 'sammle') baecker.sammle(i, a.strahlen, a.schritt);
    else baecker.rasterEbene(i, d.raster, rasterFelder);
  }
  parentPort!.postMessage('fertig');
});
