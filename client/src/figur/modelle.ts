import { entpackeNetze, type Netz } from '../bild/netzpaket.ts';
import type { WaffenZusatz } from './haltungsbild.ts';

export interface ModellPaket {
  netze: Record<string, Netz>;
  zusatz: Record<string, WaffenZusatz>;
}

const ADRESSEN = import.meta.glob<string>('../../erzeugt/modelle/*.bin', { query: '?url', import: 'default', eager: true });
const geladen = new Map<string, Promise<ModellPaket>>();

/** Lädt ein Paket aus client/erzeugt/modelle/ und behält es: Dieselbe Waffe kommt in jeder Partie wieder. */
export function ladeModelle(name: string): Promise<ModellPaket> {
  let p = geladen.get(name);
  if (p === undefined) {
    p = hole(name);
    geladen.set(name, p);
    p.catch(() => geladen.delete(name));
  }
  return p;
}

async function hole(name: string): Promise<ModellPaket> {
  const adresse = ADRESSEN[`../../erzeugt/modelle/${name}.bin`];
  if (adresse === undefined) throw new Error(`Modell fehlt: ${name}`);
  const antwort = await fetch(adresse);
  if (!antwort.ok || antwort.body === null) throw new Error(`${adresse}: ${antwort.status}`);
  const roh = await new Response(antwort.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return entpackeNetze<Record<string, WaffenZusatz>>(new Uint8Array(roh));
}
