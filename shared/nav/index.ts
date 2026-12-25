import type { KartenId } from '../karten/index.ts';
import { NavNetz, type NavDatei } from './netz.ts';
import talsperre from './erzeugt/talsperre.json' with { type: 'json' };

const DATEIEN: Partial<Record<KartenId, NavDatei>> = { talsperre: talsperre as NavDatei };
const geladen = new Map<string, NavNetz>();

export function navDatei(id: string): NavDatei | null {
  return DATEIEN[id as KartenId] ?? null;
}

/** Navigationsnetz einer Karte. Es wird nur gelesen und deshalb von allen Partien geteilt. */
export function ladeNavNetz(id: string): NavNetz {
  let n = geladen.get(id);
  if (n === undefined) {
    const d = navDatei(id);
    if (d === null) throw new Error(`Kein Navigationsnetz für ${id}: node tools/nav.ts ${id}`);
    n = new NavNetz(d);
    geladen.set(id, n);
  }
  return n;
}
