import type { Karte, Knoten } from '../karten/karte.ts';
import { HAND_ANSCHLIESSEN, HAND_ENTLADEN, TEAM_NETZWACHT, TEAM_NULLPHASE, type Spieler } from './spieler.ts';

/** Phasen eines Matches. */
export const PH_KAUF = 0;
export const PH_RUNDE = 1;
/** Der Überlader läuft. */
export const PH_SCHARF = 2;
export const PH_NACHSPIEL = 3;
export const PH_ENDE = 4;

export interface EinsatzLage {
  phase: number;
  scharf: { x: number; y: number; z: number } | null;
}

/** Der Knotenpunkt, in dem jemand steht, oder null. */
export function knotenBei(karte: Karte, x: number, y: number, z: number): Knoten | null {
  for (const k of karte.knoten) {
    if (x >= k.min[0] && x <= k.max[0] && z >= k.min[2] && z <= k.max[2] && y >= k.min[1] - 0.4 && y <= k.max[1]) return k;
  }
  return null;
}

/** Was der Spieler hier tun kann: HAND_ANSCHLIESSEN, HAND_ENTLADEN oder 0. Raum und Vorhersage rechnen damit. */
export function einsatzArt(karte: Karte, lage: EinsatzLage, s: Spieler, reichweite: number): number {
  if (s.team === TEAM_NULLPHASE) {
    return lage.phase === PH_RUNDE && s.ueberlader && knotenBei(karte, s.x, s.y, s.z) !== null ? HAND_ANSCHLIESSEN : 0;
  }
  if (s.team === TEAM_NETZWACHT && lage.phase === PH_SCHARF && lage.scharf !== null) {
    const dx = s.x - lage.scharf.x;
    const dy = s.y - lage.scharf.y;
    const dz = s.z - lage.scharf.z;
    return Math.abs(dy) < 1.6 && dx * dx + dz * dz <= reichweite * reichweite ? HAND_ENTLADEN : 0;
  }
  return 0;
}
