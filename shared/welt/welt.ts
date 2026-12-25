import { Blockwelt, StrahlListe, type Block, type Treffer } from './kollision.ts';

/** Körper, der sich als Ganzes verschiebt (z. B. die Tram). Seine Blöcke liegen in eigenen Koordinaten. */
export interface BeweglicherKoerper {
  welt: Blockwelt;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  aktiv: boolean;
}

/** Feste Karte plus alles, was sich in der Runde ändert: bewegliche Körper und zerbrochenes Glas. */
export class Welt {
  readonly fest: Blockwelt;
  readonly koerper: BeweglicherKoerper[];
  /** Je Glasscheibe: 0 heil, 1 zerbrochen. */
  readonly kaputt: Uint8Array;

  constructor(bloecke: readonly Block[], koerper: BeweglicherKoerper[], anzahlGlas: number) {
    this.fest = new Blockwelt(bloecke);
    this.koerper = koerper;
    this.kaputt = new Uint8Array(anzahlGlas);
  }

  /** Der getroffene Block zu einem Ergebnis (feste Welt oder beweglicher Körper). */
  block(index: number, koerper: number): Block {
    return koerper < 0 ? this.fest.bloecke[index]! : this.koerper[koerper]!.welt.bloecke[index]!;
  }

  fahreKasten(
    sx: number,
    sy: number,
    sz: number,
    ex: number,
    ey: number,
    ez: number,
    hx: number,
    hy: number,
    hz: number,
    maske: number,
    aus: Treffer,
  ): void {
    aus.anteil = 1;
    aus.nx = 0;
    aus.ny = 0;
    aus.nz = 0;
    aus.block = -1;
    aus.koerper = -1;
    aus.startFest = false;
    aus.ganzFest = false;
    this.fest.fahreKasten(sx, sy, sz, ex, ey, ez, hx, hy, hz, maske, this.kaputt, aus);
    for (let i = 0; i < this.koerper.length; i++) {
      const k = this.koerper[i]!;
      if (!k.aktiv) continue;
      const vorher = aus.block;
      const vorherKoerper = aus.koerper;
      aus.block = -1;
      k.welt.fahreKasten(sx - k.x, sy - k.y, sz - k.z, ex - k.x, ey - k.y, ez - k.z, hx, hy, hz, maske, null, aus);
      if (aus.block >= 0) aus.koerper = i;
      else {
        aus.block = vorher;
        aus.koerper = vorherKoerper;
      }
    }
  }

  sammleStrahl(sx: number, sy: number, sz: number, dx: number, dy: number, dz: number, max: number, maske: number, aus: StrahlListe): void {
    aus.leeren();
    this.fest.sammleStrahl(sx, sy, sz, dx, dy, dz, max, maske, this.kaputt, -1, aus);
    for (let i = 0; i < this.koerper.length; i++) {
      const k = this.koerper[i]!;
      if (k.aktiv) k.welt.sammleStrahl(sx - k.x, sy - k.y, sz - k.z, dx, dy, dz, max, maske, null, i, aus);
    }
  }

  streckeFrei(sx: number, sy: number, sz: number, ex: number, ey: number, ez: number, maske: number): boolean {
    if (!this.fest.streckeFrei(sx, sy, sz, ex, ey, ez, maske, this.kaputt)) return false;
    for (const k of this.koerper) {
      if (k.aktiv && !k.welt.streckeFrei(sx - k.x, sy - k.y, sz - k.z, ex - k.x, ey - k.y, ez - k.z, maske, null)) return false;
    }
    return true;
  }

  /** Ist hier Platz für einen Kasten? */
  istFrei(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, maske: number): boolean {
    if (this.fest.ueberlappung(cx, cy, cz, hx, hy, hz, maske, this.kaputt) >= 0) return false;
    for (const k of this.koerper) {
      if (k.aktiv && k.welt.ueberlappung(cx - k.x, cy - k.y, cz - k.z, hx, hy, hz, maske, null) >= 0) return false;
    }
    return true;
  }
}
