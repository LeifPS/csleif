/**
 * Baut alle Modelle und legt sie gepackt nach client/erzeugt/modelle/.
 *   ego-<waffe>.bin   feine Waffe für die eigene Sicht
 *   haende.bin        Hände und Unterarme für die eigene Sicht
 *   welt.bin          Figuren beider Teams und grobe Waffen für alle anderen
 * Aufruf: node tools/modelle.ts [name …]. Ohne Namen entsteht alles, auf mehrere Fäden verteilt.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import type { Netz } from '../client/src/bild/netzpaket.ts';
import { FIGUR_TEILE, type WaffenZusatz } from '../client/src/figur/haltungsbild.ts';
import { backeVerdeckung, packeNetze, type Form } from './form/form.ts';
import { baueFigur } from './modelle/figuren.ts';
import { baueHand } from './modelle/haende.ts';
import { WAFFEN, type WaffenModell } from './modelle/waffen/index.ts';

const ZIEL = new URL('../client/erzeugt/modelle/', import.meta.url);

interface Teilstueck {
  netze: Record<string, Netz>;
  zusatz: Record<string, WaffenZusatz>;
}

const zusatzVon = (m: WaffenModell): WaffenZusatz => ({
  haltung: m.haltung,
  muendung: [...m.punkte.muendung],
  auswurf: [...m.punkte.auswurf],
  vorne: [...m.punkte.vorne],
  magazin: [...m.punkte.magazin],
  magazinWeg: [...m.magazinWeg],
  hub: m.hub,
  dreher: m.dreher === undefined ? null : { mitte: [...m.dreher.mitte], achse: [...m.dreher.achse], grad: m.dreher.grad },
});

function netzeVon(teile: Record<string, Form | undefined>): Record<string, Netz> {
  const aus: Record<string, Netz> = {};
  for (const [name, f] of Object.entries(teile)) if (f !== undefined) aus[name] = f.fertig();
  return aus;
}

/** Mehrere Netze zu einem zusammenhängen. */
function vereine(netze: readonly Netz[]): Netz {
  const ecken = netze.reduce((s, n) => s + n.ort.length / 3, 0);
  const aus: Netz = { ort: new Float32Array(ecken * 3), normale: new Float32Array(ecken * 3), farbe: new Uint8Array(ecken * 4), stoff: new Uint8Array(ecken * 4), index: new Uint32Array(netze.reduce((s, n) => s + n.index.length, 0)) };
  let e = 0;
  let i = 0;
  for (const n of netze) {
    aus.ort.set(n.ort, e * 3);
    aus.normale.set(n.normale, e * 3);
    aus.farbe.set(n.farbe, e * 4);
    aus.stoff.set(n.stoff, e * 4);
    for (const x of n.index) aus.index[i++] = x + e;
    e += n.ort.length / 3;
  }
  return aus;
}

/** Ein Auftrag für einen Faden. */
function baue(auftrag: string): Teilstueck {
  const [art, id] = auftrag.split(':') as [string, string];
  if (art === 'ego') {
    const m = WAFFEN[id]!(true);
    const netze = netzeVon(m.teile);
    // Bewegliche Teile dunkeln den Körper ab, das Magazin zeigt im Schacht seine eigene Farbe.
    backeVerdeckung(Object.values(netze), 48, 0.05);
    return { netze, zusatz: { [id]: zusatzVon(m) } };
  }
  if (art === 'grob') {
    const m = WAFFEN[id]!(false);
    // Die einzelne Patrone der Bar ist nur beim Nachladen in der Hand.
    const { magazin, ...rest } = m.teile;
    const netze = netzeVon(id === 'bar' ? rest : { ...rest, magazin });
    backeVerdeckung(Object.values(netze), 24, 0.05);
    return { netze: { [`waffe-${id}`]: vereine(Object.values(netze)) }, zusatz: { [id]: zusatzVon(m) } };
  }
  if (art === 'figur') {
    const teile = baueFigur(id === '1' ? 1 : 2);
    const netze: Record<string, Netz> = {};
    for (const t of FIGUR_TEILE) {
      const n = teile[t].fertig();
      // Jedes Teil bewegt sich gegen die anderen, deshalb verdeckt es nur sich selbst.
      backeVerdeckung([n], 32, 0.1);
      netze[`figur${id}-${t}`] = n;
    }
    return { netze, zusatz: {} };
  }
  const netze: Record<string, Netz> = {};
  for (const t of ['griffR', 'faustL', 'stuetzL', 'unterarm'] as const) {
    const n = baueHand(t, true).fertig();
    backeVerdeckung([n], 48, 0.04);
    netze[t] = n;
  }
  return { netze, zusatz: {} };
}

if (!isMainThread) {
  parentPort!.on('message', (auftrag: string) => parentPort!.postMessage({ auftrag, stueck: baue(auftrag) }));
} else {
  const wahl = process.argv.slice(2);
  const ids = Object.keys(WAFFEN);
  const pakete: Record<string, string[]> = {
    haende: ['haende:'],
    welt: ['figur:1', 'figur:2', ...ids.map((id) => `grob:${id}`)],
    ...Object.fromEntries(ids.filter((id) => id !== 'ueberlader').map((id) => [`ego-${id}`, [`ego:${id}`]])),
  };
  const gewollt = Object.keys(pakete).filter((p) => wahl.length === 0 || wahl.includes(p));
  const offen = gewollt.flatMap((p) => pakete[p]!);
  // Das Große zuerst, damit am Ende kein Faden allein weiterrechnet
  offen.sort((a, b) => Number(b.startsWith('figur')) - Number(a.startsWith('figur')));
  const fertig = new Map<string, Teilstueck>();
  const start = performance.now();
  await new Promise<void>((ja, nein) => {
    const zahl = Math.min(offen.length, Math.max(1, cpus().length));
    let laufend = zahl;
    for (let i = 0; i < zahl; i++) {
      const w = new Worker(new URL(import.meta.url), { workerData });
      const weiter = (): void => {
        const a = offen.shift();
        if (a !== undefined) w.postMessage(a);
        else {
          void w.terminate();
          if (--laufend === 0) ja();
        }
      };
      w.on('message', (m: { auftrag: string; stueck: Teilstueck }) => {
        fertig.set(m.auftrag, m.stueck);
        weiter();
      });
      w.on('error', nein);
      weiter();
    }
  });
  mkdirSync(ZIEL, { recursive: true });
  for (const p of gewollt) {
    const stuecke = pakete[p]!.map((a) => fertig.get(a)!);
    const netze = Object.assign({}, ...stuecke.map((s) => s.netze)) as Record<string, Netz>;
    const zusatz = Object.assign({}, ...stuecke.map((s) => s.zusatz)) as Record<string, WaffenZusatz>;
    const roh = packeNetze(netze, zusatz);
    const klein = gzipSync(roh, { level: 9 });
    writeFileSync(new URL(`${p}.bin`, ZIEL), klein);
    const dreiecke = Object.values(netze).reduce((s, n) => s + n.index.length / 3, 0);
    console.log(`${p.padEnd(14)} ${String(dreiecke).padStart(7)} Dreiecke  ${(klein.length / 1024).toFixed(0).padStart(5)} KB`);
  }
  console.log(`fertig nach ${((performance.now() - start) / 1000).toFixed(1)} s`);
}
