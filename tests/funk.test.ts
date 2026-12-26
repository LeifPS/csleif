import { describe, expect, it } from 'vitest';
import { KEINE_WAFFE } from '../shared/daten/daten.ts';
import { ladeKarte } from '../shared/karten/index.ts';
import { funkSektor } from '../client/src/oberflaeche/funkrad.ts';
import { leererBefehl } from '../shared/sim/befehl.ts';
import { TAKT_RATE } from '../shared/sim/bewegung.ts';
import type { Ereignis } from '../shared/sim/ereignisse.ts';
import { PH_KAUF, PH_RUNDE } from '../shared/sim/einsatz.ts';
import { AM_FUNK, FUNK_ARM, FUNK_GESCHENK, FUNK_HALTEN, FUNK_JA, FUNK_KNOTEN_A, FUNK_KNOTEN_B, FUNK_KONTAKT, FUNK_MITKOMMEN, FUNK_NEIN, FUNK_WAFFE } from '../shared/sim/funk.ts';
import { MASKE_SPIELER } from '../shared/welt/kollision.ts';
import { Match } from '../shared/sim/modi/match.ts';
import { Simulation } from '../shared/sim/simulation.ts';
import { TEAM_NETZWACHT, TEAM_NULLPHASE, type Spieler } from '../shared/sim/spieler.ts';

type Funk = Extract<Ereignis, { art: 'funk' }>;

/** Ein Mensch, der stillsteht, mit vier Bots gegen fünf Gegner, die nicht mitspielen. */
function partie(team: number, seed = 11): { sim: Simulation; m: Match; ich: Spieler; wir: Spieler[]; funk: Funk[]; lauf: (sekunden: number) => void; sage: (was: number) => void } {
  const m = new Match({ stufen: [2, 2] });
  const sim = new Simulation({ karte: ladeKarte('talsperre'), modus: m, seed, plaetze: 10 });
  const ich = m.tritBei(sim, 'Mensch', team)!;
  const gegner = sim.spieler.filter((s) => s.team !== team);
  // Auch an den Gegnern sitzen Menschen, die nichts tun. So stört niemand die Prüfung.
  for (const _ of gegner) m.tritBei(sim, 'Gegner', TEAM_NULLPHASE + TEAM_NETZWACHT - team);
  const funk: Funk[] = [];
  const lauf = (sekunden: number): void => {
    for (let i = 0; i < sekunden * TAKT_RATE; i++) {
      sim.schritt(
        sim.spieler.map((s) => {
          if (s !== ich && s.team === team) return null;
          const b = leererBefehl();
          b.gier = s.gier;
          return b;
        }),
      );
      for (const e of sim.ereignisse) if (e.art === 'funk') funk.push(e);
    }
  };
  return { sim, m, ich, wir: sim.spieler.filter((s) => s.team === team && s !== ich), funk, lauf, sage: (was) => m.aktion(sim, ich, AM_FUNK, was, 0) };
}
const weit = (a: Spieler, b: Spieler): number => Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y);
const zuRunde = (p: ReturnType<typeof partie>): void => {
  while (p.m.phase !== PH_RUNDE) p.lauf(1 / TAKT_RATE);
};

describe('Funk', () => {
  it('„Mitkommen“: Bots antworten, bleiben beim Menschen und lassen sich mit „Halten“ abstellen', () => {
    const p = partie(TEAM_NETZWACHT);
    zuRunde(p);
    p.sage(FUNK_MITKOMMEN);
    p.lauf(8);
    expect(p.funk.map((f) => f.was)).toEqual([FUNK_MITKOMMEN, FUNK_JA]);
    expect(p.funk[0]!.nr).toBe(p.ich.nr);
    const bei = p.wir.filter((s) => weit(s, p.ich) < 5);
    expect(bei.length).toBe(3);
    // Der Mensch geht woandershin: Seine Begleiter kommen nach.
    const k = p.sim.karte.knoten[1]!;
    Object.assign(p.ich, { x: (k.min[0] + k.max[0]) / 2, y: k.min[1] + 0.01, z: (k.min[2] + k.max[2]) / 2 });
    p.lauf(16);
    expect(bei.every((s) => weit(s, p.ich) < 6)).toBe(true);
    p.sage(FUNK_HALTEN);
    p.lauf(1);
    const orte = bei.map((s) => [s.x, s.z]);
    Object.assign(p.ich, { x: p.sim.karte.knoten[0]!.min[0] + 1 });
    p.lauf(6);
    bei.forEach((s, i) => expect(Math.hypot(s.x - orte[i]![0]!, s.z - orte[i]![1]!)).toBeLessThan(1.5));
  });

  it('„Knoten A“ und „Knoten B“ schicken Angreifer alle, Verteidiger bis auf einen', () => {
    for (const [was, nr] of [[FUNK_KNOTEN_A, 0], [FUNK_KNOTEN_B, 1]] as const) {
      const beiKnoten = (p: ReturnType<typeof partie>): number => {
        const k = p.sim.karte.knoten[nr]!;
        return p.wir.filter((s) => Math.hypot(s.x - (k.min[0] + k.max[0]) / 2, s.z - (k.min[2] + k.max[2]) / 2) < 26).length;
      };
      const ab = partie(TEAM_NETZWACHT, 12);
      ab.sage(was);
      zuRunde(ab);
      ab.lauf(16);
      expect(beiKnoten(ab)).toBe(3);
      const an = partie(TEAM_NULLPHASE, 13);
      an.sage(was);
      zuRunde(an);
      an.lauf(45);
      expect(beiKnoten(an) === 4 || an.m.scharf?.knoten === nr).toBe(true);
    }
  });

  it('„Brauche Waffe“: Wer Geld hat, kauft eine; sonst heißt es, dass es nicht reicht', () => {
    const p = partie(TEAM_NETZWACHT);
    expect(p.m.phase).toBe(PH_KAUF);
    p.lauf(7);
    p.sage(FUNK_WAFFE);
    p.lauf(1);
    expect([p.funk.at(-1)!.was, p.ich.prim]).toEqual([FUNK_ARM, KEINE_WAFFE]);
    for (const s of p.wir) s.geld = 5000;
    p.sage(FUNK_WAFFE);
    p.lauf(1);
    expect(p.funk.at(-1)!.was).toBe(FUNK_GESCHENK);
    expect(p.ich.prim).not.toBe(KEINE_WAFFE);
    expect(p.ich.geld).toBe(600);
    expect(p.wir.filter((s) => s.geld < 5000).length).toBe(1);
    p.sage(FUNK_WAFFE);
    p.lauf(1);
    expect(p.funk.at(-1)!.was).toBe(FUNK_NEIN);
  });

  it('Bots sagen an, wo sie einen Gegner sehen; Ausgeschaltete funken nicht und niemand funkt im Dauerlauf', () => {
    const p = partie(TEAM_NETZWACHT, 14);
    zuRunde(p);
    p.lauf(14);
    p.funk.length = 0;
    const g = p.sim.spieler.find((s) => s.team === TEAM_NULLPHASE)!;
    const bot = p.wir[0]!;
    for (let w = 0; w < 6.2; w += 0.4) {
      const [x, z] = [bot.x - Math.sin(w) * 3, bot.z - Math.cos(w) * 3];
      if (!p.sim.welt.streckeFrei(bot.x, bot.y + 1, bot.z, x, bot.y + 1, z, MASKE_SPIELER)) continue;
      Object.assign(g, { x, y: bot.y, z, lp: 20_000 });
      bot.gier = w;
      break;
    }
    p.lauf(2.5);
    const k = p.funk.find((f) => f.was === FUNK_KONTAKT)!;
    expect(p.sim.spieler[k.nr]!.team).toBe(TEAM_NETZWACHT);
    expect(p.sim.karte.zonen[k.wert]!.name.length).toBeGreaterThan(2);
    p.funk.length = 0;
    for (let i = 0; i < 6; i++) p.sage(FUNK_HALTEN);
    p.lauf(0.2);
    expect(p.funk.filter((f) => f.nr === p.ich.nr).length).toBe(1);
    p.sim.verletze(p.ich, null, 200, 0, 1, -1, p.ich.x, p.ich.y, p.ich.z, false);
    p.lauf(1);
    p.funk.length = 0;
    p.sage(FUNK_HALTEN);
    p.lauf(0.2);
    expect(p.funk.filter((f) => f.nr === p.ich.nr)).toEqual([]);
  });

  it('das Funkrad teilt den Kreis gleichmäßig und lässt die Mitte frei', () => {
    expect(funkSektor(3, -8)).toBe(-1);
    expect([funkSektor(0, -90), funkSektor(80, -30), funkSektor(50, 80), funkSektor(-50, 80), funkSektor(-80, -30), funkSektor(-12, -90)]).toEqual([0, 1, 2, 3, 4, 0]);
  });
});
