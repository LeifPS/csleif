import type { WaffenModell } from './gemeinsam.ts';
import { ampere, gray, ohm } from './gewehre.ts';
import { bar, baud, pascal, zange } from './nah.ts';
import { bel, joule, lux } from './pistolen.ts';
import { candela, kelvin, newton, ueberlader } from './weit.ts';

export type { WaffenModell } from './gemeinsam.ts';

export const WAFFEN: Record<string, (fein: boolean) => WaffenModell> = { zange, lux, bel, joule, baud, pascal, bar, gray, ampere, ohm, kelvin, candela, newton, ueberlader };
