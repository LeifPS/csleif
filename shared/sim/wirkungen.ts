import type { Daten } from '../daten/daten.ts';
import type { Welt } from '../welt/welt.ts';
import { TAKT_RATE } from './bewegung.ts';
import { Bogenflaeche } from './bogen.ts';
import { D_BOGEN, D_NEBEL, D_STOERUNG, type Ding } from './dinge.ts';
import { KAPSEL_LICHTBOGEN, KAPSEL_NEBEL, KAPSEL_STOERER } from './kapselarten.ts';
import { NEBEL_BLIND, Nebelwolke } from './nebel.ts';
import type { Stoerung } from './stromnetz.ts';

/** Alles, was ausgelöste Kapseln gerade in der Welt anrichten, ausgerechnet aus den Dingen. */
export class Wirkungen {
  readonly nebel: Nebelwolke[] = [];
  readonly boegen: Bogenflaeche[] = [];
  readonly stoerungen: Stoerung[] = [];

  /** Baut Neues auf und wirft Verschwundenes weg. */
  gleicheAb(dinge: Iterable<Ding>, welt: Welt, daten: Daten): void {
    const da = new Set<number>();
    for (const d of dinge) {
      if (d.art < D_NEBEL) continue;
      da.add(d.nr);
      if (d.art === D_NEBEL) {
        if (!this.nebel.some((n) => n.nr === d.nr)) this.nebel.push(new Nebelwolke(d.nr, welt, daten.kapseln.arten[KAPSEL_NEBEL], d.x, d.y, d.z, d.ab));
      } else if (d.art === D_BOGEN) {
        if (!this.boegen.some((b) => b.nr === d.nr)) this.boegen.push(new Bogenflaeche(d.nr, d.von, welt, daten.kapseln.arten[KAPSEL_LICHTBOGEN], daten.materialien, d.x, d.y, d.z, d.ab));
      } else if (d.art === D_STOERUNG && !this.stoerungen.some((s) => s.nr === d.nr)) {
        const s = daten.kapseln.arten[KAPSEL_STOERER];
        this.stoerungen.push({ nr: d.nr, x: d.x, y: d.y, z: d.z, radius: s.radius, ab: d.ab, bis: d.ab + s.dauer * TAKT_RATE });
      }
    }
    for (const liste of [this.nebel, this.boegen, this.stoerungen]) for (let i = liste.length - 1; i >= 0; i--) if (!da.has(liste[i]!.nr)) liste.splice(i, 1);
  }

  /** Steht so viel Nebel zwischen a und b, dass man einander nicht sieht? */
  verdeckt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, takt: number): boolean {
    if (this.nebel.length === 0) return false;
    let summe = 0;
    for (const n of this.nebel) {
      summe += n.tiefe(ax, ay, az, bx, by, bz, takt, NEBEL_BLIND - summe);
      if (summe >= NEBEL_BLIND) return true;
    }
    return false;
  }

  unterStrom(x: number, y: number, z: number): Bogenflaeche | null {
    for (const b of this.boegen) if (b.trifft(x, y, z)) return b;
    return null;
  }
}
