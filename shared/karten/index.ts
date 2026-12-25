import type { Karte } from './karte.ts';
import { baueSchiessstand } from './schiessstand.ts';

const BAUER: Record<string, () => Karte> = {
  schiessstand: baueSchiessstand,
};

const fertig = new Map<string, Karte>();

/** Baut eine Karte beim ersten Zugriff. Karten sind unveränderlich, alles Bewegliche liegt in `Welt`. */
export function ladeKarte(id: string): Karte {
  let k = fertig.get(id);
  if (k === undefined) {
    const bau = BAUER[id];
    if (bau === undefined) throw new Error(`Unbekannte Karte: ${id}`);
    k = bau();
    fertig.set(id, k);
  }
  return k;
}

export const KARTEN = Object.keys(BAUER);
