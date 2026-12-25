import type { Leser } from '../../netz/puffer.ts';
import type { Modus, ModusId } from '../simulation.ts';
import { Schiessstand, liesSchiessstand, type SchiessstandStand } from './schiessstand.ts';

export type ModusStand = { modus: 'schiessstand' } & SchiessstandStand;

export function neuerModus(id: ModusId): Modus {
  switch (id) {
    case 'schiessstand':
      return new Schiessstand();
  }
}

export function liesStand(id: ModusId, r: Leser): ModusStand {
  switch (id) {
    case 'schiessstand':
      return { modus: id, ...liesSchiessstand(r) };
  }
}

export const MODI: readonly ModusId[] = ['schiessstand'];

export function istModus(id: string): id is ModusId {
  return (MODI as readonly string[]).includes(id);
}
