import { SPIELER_FELDER, type Spieler } from './spieler.ts';

const zahl = new Float64Array(1);
const teile = new Uint32Array(zahl.buffer);

/** Fortlaufende Prüfsumme über Zahlen (FNV-1a auf den Bits). Zwei gleiche Spielstände ergeben denselben Wert. */
export class Pruefsumme {
  wert = 0x811c9dc5;

  zahl(x: number): void {
    zahl[0] = x === 0 ? 0 : x;
    this.wert = Math.imul(this.wert ^ teile[0]!, 0x01000193);
    this.wert = Math.imul(this.wert ^ teile[1]!, 0x01000193);
  }

  wahr(x: boolean): void {
    this.zahl(x ? 1 : 0);
  }

  spieler(s: Spieler): void {
    const f = s as unknown as Record<string, number | boolean>;
    this.zahl(s.nr);
    for (const [name] of SPIELER_FELDER) {
      const w = f[name]!;
      this.zahl(typeof w === 'number' ? w : w ? 1 : 0);
    }
  }

  ergebnis(): number {
    return this.wert >>> 0;
  }
}
