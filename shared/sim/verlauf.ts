import { klemme, mix, winkelDiff } from '../mathe/mathe.ts';
import type { HaltungsZustand } from './haltung.ts';
import type { Spieler } from './spieler.ts';

const TIEFE = 32;
const WERTE = 11;

export function leereHaltung(): HaltungsZustand {
  return { x: 0, y: 0, z: 0, vx: 0, vz: 0, gier: 0, neigung: 0, duck: 0, amBoden: true, gangPhase: 0, gangStaerke: 0 };
}

/** Merkt sich für alle Spieler die Haltungen der letzten halben Sekunde. Grundlage des Lag-Ausgleichs. */
export class Verlauf {
  private readonly plaetze: number;
  private readonly werte: Float64Array;
  private readonly lebt: Uint8Array;
  private readonly takte = new Int32Array(TIEFE).fill(-1);

  constructor(plaetze: number) {
    this.plaetze = plaetze;
    this.werte = new Float64Array(TIEFE * plaetze * WERTE);
    this.lebt = new Uint8Array(TIEFE * plaetze);
  }

  zeichneAuf(takt: number, spieler: readonly Spieler[]): void {
    const reihe = takt % TIEFE;
    this.takte[reihe] = takt;
    for (let i = 0; i < spieler.length; i++) {
      const s = spieler[i]!;
      const o = (reihe * this.plaetze + s.nr) * WERTE;
      const w = this.werte;
      w[o] = s.x;
      w[o + 1] = s.y;
      w[o + 2] = s.z;
      w[o + 3] = s.vx;
      w[o + 4] = s.vz;
      w[o + 5] = s.gier;
      w[o + 6] = s.neigung;
      w[o + 7] = s.duck;
      w[o + 8] = s.amBoden ? 1 : 0;
      w[o + 9] = s.gangPhase;
      w[o + 10] = s.gangStaerke;
      this.lebt[reihe * this.plaetze + s.nr] = s.lebt ? 1 : 0;
    }
  }

  /** Haltung zu einem Zeitpunkt (Takt mit Bruchteil). Falsch, wenn nichts aufgezeichnet ist oder der Spieler nicht lebte. */
  hole(nr: number, zeit: number, aus: HaltungsZustand): boolean {
    let a = Math.floor(zeit);
    let f = zeit - a;
    if (this.takte[((a % TIEFE) + TIEFE) % TIEFE] !== a) return false;
    let b = a + 1;
    if (this.takte[b % TIEFE] !== b) {
      b = a;
      f = 0;
    }
    a = (a % TIEFE) * this.plaetze + nr;
    b = (b % TIEFE) * this.plaetze + nr;
    if (this.lebt[a] === 0) return false;
    if (this.lebt[b] === 0) {
      b = a;
      f = 0;
    }
    const w = this.werte;
    const i = a * WERTE;
    const j = b * WERTE;
    // Ein Sprung über mehr als 3 m ist ein neuer Auftritt, kein Weg.
    if (Math.abs(w[i]! - w[j]!) + Math.abs(w[i + 2]! - w[j + 2]!) > 3) f = f < 0.5 ? 0 : 1;
    f = klemme(f, 0, 1);
    aus.x = mix(w[i]!, w[j]!, f);
    aus.y = mix(w[i + 1]!, w[j + 1]!, f);
    aus.z = mix(w[i + 2]!, w[j + 2]!, f);
    aus.vx = mix(w[i + 3]!, w[j + 3]!, f);
    aus.vz = mix(w[i + 4]!, w[j + 4]!, f);
    aus.gier = w[i + 5]! + winkelDiff(w[i + 5]!, w[j + 5]!) * f;
    aus.neigung = mix(w[i + 6]!, w[j + 6]!, f);
    aus.duck = mix(w[i + 7]!, w[j + 7]!, f);
    aus.amBoden = (f < 0.5 ? w[i + 8] : w[j + 8]) === 1;
    aus.gangPhase = w[i + 9]! + winkelDiff(w[i + 9]!, w[j + 9]!) * f;
    aus.gangStaerke = mix(w[i + 10]!, w[j + 10]!, f);
    return true;
  }
}
