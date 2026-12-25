import type { Karte } from './karte.ts';
import { baueSchiessstand } from './schiessstand.ts';
import { baueTalsperre } from './talsperre.ts';

const BAUER = {
  schiessstand: baueSchiessstand,
  talsperre: baueTalsperre,
} as const satisfies Record<string, () => Karte>;

export type KartenId = keyof typeof BAUER;

const fertig = new Map<string, Karte>();

export function istKarte(id: string): id is KartenId {
  return Object.hasOwn(BAUER, id);
}

/** Baut eine Karte beim ersten Zugriff. Karten sind unveränderlich, alles Bewegliche liegt in `Welt`. */
export function ladeKarte(id: string): Karte {
  let k = fertig.get(id);
  if (k === undefined) {
    if (!istKarte(id)) throw new Error(`Unbekannte Karte: ${id}`);
    k = BAUER[id]();
    fertig.set(id, k);
  }
  return k;
}

export const KARTEN = Object.keys(BAUER) as KartenId[];

/** Prüfsumme über alles, was Aussehen und Licht einer Karte bestimmt. */
export function kartenSumme(k: Karte): number {
  let h = 0x811c9dc5;
  const nimm = (x: unknown): void => {
    if (typeof x === 'object' && x !== null) {
      if (ArrayBuffer.isView(x)) for (const w of x as Float64Array) nimm(w);
      else for (const [name, w] of Object.entries(x)) {
        nimm(name);
        nimm(w);
      }
      return;
    }
    const t = typeof x === 'number' ? String(Math.round(x * 1e6) / 1e6) : String(x);
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
    h = Math.imul(h ^ 0x7c, 0x01000193);
  };
  nimm(k.bloecke.map((b) => b.form.ebenen));
  nimm(k.bilder);
  nimm(k.lampen);
  nimm(k.stimmung);
  nimm(k.starts);
  return h >>> 0;
}
