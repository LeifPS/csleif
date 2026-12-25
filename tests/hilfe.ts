import { neueDaten } from '../shared/daten/daten.ts';
import { konvexAusPunkten, konvexQuader, type Punkt } from '../shared/welt/konvex.ts';
import { MASKE_ALLES, type Block } from '../shared/welt/kollision.ts';
import { Welt } from '../shared/welt/welt.ts';
import { bewege, neueFolgen, type BewegungsUmgebung, type Leiter } from '../shared/sim/bewegung.ts';
import { Spieler, festigeSpieler } from '../shared/sim/spieler.ts';

export const quader = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, material = 0): Block => ({
  form: konvexQuader(x0, y0, z0, x1, y1, z1),
  material,
  maske: MASKE_ALLES,
  glas: -1,
});

export const huelle = (...punkte: Punkt[]): Block => ({ form: konvexAusPunkten(punkte), material: 0, maske: MASKE_ALLES, glas: -1 });

/** Rampe entlang +X von (x0, y0) nach (x1, y1). */
export const rampe = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Block =>
  huelle([x0, y0 - 0.5, z0], [x0, y0, z0], [x1, y0 - 0.5, z0], [x1, y1, z0], [x0, y0 - 0.5, z1], [x0, y0, z1], [x1, y0 - 0.5, z1], [x1, y1, z1]);

export function umgebung(bloecke: Block[], leitern: Leiter[] = []): BewegungsUmgebung {
  return { welt: new Welt([quader(-100, -1, -100, 100, 0, 100), ...bloecke], [], 0), daten: neueDaten(), leitern, nachbarn: [] };
}

export function stehender(x = 0, y = 0, z = 0): Spieler {
  const s = new Spieler(0);
  s.lebt = true;
  s.lp = 100;
  s.x = x;
  s.y = y + 0.002;
  s.z = z;
  return s;
}

export const folgen = neueFolgen();

export function takt(s: Spieler, u: BewegungsUmgebung, tasten: number, tempo = 5.6): void {
  bewege(s, tasten, tempo, false, u, folgen);
  festigeSpieler(s);
}

export const tempoVon = (s: Spieler): number => Math.hypot(s.vx, s.vz);
