import { KEINE_WAFFE, waffenNr } from '../../daten/daten.ts';
import type { Leser, Schreiber } from '../../netz/puffer.ts';
import { PI } from '../../mathe/mathe.ts';
import { PLATZ_PRIMAER, PLATZ_SEKUNDAER, T_DUCKEN, T_LINKS, T_RECHTS, T_SCHLEICHEN, type Befehl } from '../befehl.ts';
import { gibWaffe, zieheWaffe } from '../handhabung.ts';
import type { Pruefsumme } from '../pruefsumme.ts';
import type { Modus, Simulation } from '../simulation.ts';
import { TEAM_NETZWACHT, TEAM_NULLPHASE, type Spieler } from '../spieler.ts';

/** Aktionen am Schießstand. */
export const AS_WAFFE = 1;
export const AS_MUNITION = 2;
export const AS_RUESTUNG = 3;

/** Übungsziele: Ort, Laufweg nach beiden Seiten (0 steht still) und Haltung. */
interface Ziel {
  x: number;
  z: number;
  weg: number;
  schleicht: boolean;
  geduckt: boolean;
}

const ZIELE: readonly Ziel[] = [
  { x: -5, z: -10, weg: 0, schleicht: false, geduckt: false },
  { x: 0, z: -15, weg: 0, schleicht: false, geduckt: false },
  { x: 5, z: -20, weg: 0, schleicht: false, geduckt: true },
  { x: -2.5, z: -25, weg: 0, schleicht: false, geduckt: false },
  { x: 0, z: -30, weg: 5.5, schleicht: true, geduckt: false },
  { x: 0, z: -38, weg: 6, schleicht: false, geduckt: false },
  { x: 4, z: -46, weg: 0, schleicht: false, geduckt: false },
];

/** Takte, bis ein getroffenes Ziel wieder steht. */
const AUFSTEHEN = 90;

export interface SchiessstandStand {
  /** Tragen die Ziele Weste und Helm? */
  geruestet: boolean;
}

export class Schiessstand implements Modus {
  readonly id = 'schiessstand' as const;
  private readonly ziele: { s: Spieler; wieder: number; richtung: number }[] = [];
  private geruestet = true;
  /** Takt, in dem ein gestürzter Mensch wieder aufsteht, je Platz. 0: steht. */
  private readonly menschWieder: number[] = [];

  beginne(sim: Simulation): void {
    for (let i = 0; i < ZIELE.length; i++) {
      const s = sim.neuerSpieler(`Übungsziel ${i + 1}`, true);
      s.team = TEAM_NULLPHASE;
      this.ziele.push({ s, wieder: 0, richtung: 1 });
      this.stelleZiel(sim, i);
    }
  }

  private stelleZiel(sim: Simulation, i: number): void {
    const z = ZIELE[i]!;
    const s = this.ziele[i]!.s;
    sim.stelleAuf(s, z.x, 0, z.z, PI);
    s.ruestung = this.geruestet ? 100 : 0;
    s.helm = this.geruestet;
    s.duck = z.geduckt ? 1 : 0;
    s.sek = waffenNr('bel');
    s.platz = PLATZ_SEKUNDAER;
  }

  tritBei(sim: Simulation, s: Spieler): void {
    s.team = TEAM_NETZWACHT;
    const start = sim.karte.starts[s.nr % sim.karte.starts.length]!;
    sim.stelleAuf(s, start.pos[0], start.pos[1], start.pos[2], start.gier);
    gibWaffe(s, waffenNr('lux'), sim.daten);
    gibWaffe(s, waffenNr('ohm'), sim.daten);
    s.platz = PLATZ_PRIMAER;
    s.vorPlatz = PLATZ_SEKUNDAER;
    zieheWaffe(s, { daten: sim.daten, takt: sim.takt, handGeraeusch: () => {} });
  }

  aktion(sim: Simulation, s: Spieler, art: number, a: number): void {
    if (art === AS_WAFFE) {
      const w = sim.daten.waffen[a];
      if (w === undefined || w.platz === 'nahkampf') return;
      gibWaffe(s, a, sim.daten);
      s.platz = w.platz === 'primaer' ? PLATZ_PRIMAER : PLATZ_SEKUNDAER;
      zieheWaffe(s, { daten: sim.daten, takt: sim.takt, handGeraeusch: () => {} });
    } else if (art === AS_MUNITION) {
      this.fuelleAuf(sim, s);
    } else if (art === AS_RUESTUNG) {
      this.geruestet = a !== 0;
      for (const z of this.ziele) {
        z.s.ruestung = this.geruestet ? 100 : 0;
        z.s.helm = this.geruestet;
      }
    }
  }

  private fuelleAuf(sim: Simulation, s: Spieler): void {
    if (s.prim !== KEINE_WAFFE) s.primRes = sim.daten.waffen[s.prim]!.reserve;
    if (s.sek !== KEINE_WAFFE) s.sekRes = sim.daten.waffen[s.sek]!.reserve;
  }

  steuere(_sim: Simulation, s: Spieler, b: Befehl): boolean {
    const i = this.ziele.findIndex((z) => z.s === s);
    if (i < 0) return false;
    const plan = ZIELE[i]!;
    const z = this.ziele[i]!;
    if (plan.geduckt) b.tasten |= T_DUCKEN;
    if (plan.weg > 0) {
      if (s.x > plan.x + plan.weg) z.richtung = -1;
      else if (s.x < plan.x - plan.weg) z.richtung = 1;
      // Die Ziele blicken zur Schützenlinie, ihr Rechts ist -X.
      b.tasten |= z.richtung > 0 ? T_LINKS : T_RECHTS;
      if (plan.schleicht) b.tasten |= T_SCHLEICHEN;
    }
    return true;
  }

  vorTakt(sim: Simulation): void {
    for (let i = 0; i < this.ziele.length; i++) {
      const z = this.ziele[i]!;
      if (!z.s.lebt && sim.takt >= z.wieder) this.stelleZiel(sim, i);
    }
    for (const s of sim.spieler) {
      if (s.istBot || s.lebt || (this.menschWieder[s.nr] ?? 0) === 0 || sim.takt < this.menschWieder[s.nr]!) continue;
      this.menschWieder[s.nr] = 0;
      const start = sim.karte.starts[s.nr % sim.karte.starts.length]!;
      sim.stelleAuf(s, start.pos[0], start.pos[1], start.pos[2], start.gier);
      zieheWaffe(s, { daten: sim.daten, takt: sim.takt, handGeraeusch: () => {} });
    }
    // Der Schießstand hat unbegrenzt Reservemunition.
    for (const s of sim.spieler) if (!s.istBot && s.lebt) this.fuelleAuf(sim, s);
  }

  nachTakt(): void {}

  beiAus(sim: Simulation, opfer: Spieler): void {
    const z = this.ziele.find((x) => x.s === opfer);
    if (z !== undefined) z.wieder = sim.takt + AUFSTEHEN;
    else {
      opfer.lebt = false;
      this.menschWieder[opfer.nr] = sim.takt + AUFSTEHEN;
    }
  }

  schreibeStand(_sim: Simulation, w: Schreiber): void {
    w.wahr(this.geruestet);
  }

  pruefe(p: Pruefsumme): void {
    p.wahr(this.geruestet);
    for (const z of this.ziele) {
      p.zahl(z.wieder);
      p.zahl(z.richtung);
    }
    for (const w of this.menschWieder) p.zahl(w ?? 0);
  }
}

export function liesSchiessstand(r: Leser): SchiessstandStand {
  return { geruestet: r.wahr() };
}
