import type { Leser } from '../../netz/puffer.ts';
import type { Modus, ModusId } from '../simulation.ts';
import { Match, liesMatch, type MatchOptionen, type MatchStand } from './match.ts';
import { Schiessstand, liesSchiessstand, type SchiessstandStand } from './schiessstand.ts';

export type ModusStand = ({ modus: 'schiessstand' } & SchiessstandStand) | ({ modus: 'match' } & MatchStand);

export function neuerModus(id: ModusId, o?: Partial<MatchOptionen>): Modus {
  switch (id) {
    case 'schiessstand':
      return new Schiessstand();
    case 'match':
      return new Match(o);
  }
}

export function liesStand(id: ModusId, r: Leser): ModusStand {
  switch (id) {
    case 'schiessstand':
      return { modus: id, ...liesSchiessstand(r) };
    case 'match':
      return { modus: id, ...liesMatch(r) };
  }
}

export const MODI: readonly ModusId[] = ['schiessstand', 'match'];

export function istModus(id: string): id is ModusId {
  return (MODI as readonly string[]).includes(id);
}
