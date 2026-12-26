import { describe, expect, it } from 'vitest';
import { neueDaten } from '../shared/daten/daten.ts';
import { Bau, MASKE_GLAS } from '../shared/karten/bau.ts';
import { ladeKarte } from '../shared/karten/index.ts';
import type { Karte } from '../shared/karten/karte.ts';
import { GRAD } from '../shared/mathe/mathe.ts';
import { PLATZ_KAPSEL, PLATZ_PRIMAER, T_FEUER, T_ZWEIT, leererBefehl, type Befehl } from '../shared/sim/befehl.ts';
import { TAKT_RATE } from '../shared/sim/bewegung.ts';
import { D_BOGEN, D_KAPSEL, D_NEBEL, D_STOERUNG } from '../shared/sim/dinge.ts';
import type { Ereignis } from '../shared/sim/ereignisse.ts';
import { gibWaffe } from '../shared/sim/handhabung.ts';
import { KAPSEL_BLITZ, KAPSEL_LICHTBOGEN, KAPSEL_LOEST_AUS, KAPSEL_NEBEL, KAPSEL_SPLITTER, KAPSEL_STOERER, WAFFE_KAPSEL } from '../shared/sim/kapselarten.ts';
import { blendung } from '../shared/sim/kapseln.ts';
import { NEBEL_BLIND, NEBEL_ZELLE, Nebelwolke } from '../shared/sim/nebel.ts';
import { Simulation, type Modus } from '../shared/sim/simulation.ts';
import { TEAM_NETZWACHT, TEAM_NULLPHASE, kapselZahl, setzeKapselZahl, type Spieler } from '../shared/sim/spieler.ts';
import { stoerFaktor } from '../shared/sim/stromnetz.ts';
import { MASKE_KAPSEL, MASKE_NEBEL } from '../shared/welt/kollision.ts';
import { Welt } from '../shared/welt/welt.ts';

const daten = neueDaten();

/** Modus ohne Regeln: Alle stehen, wo man sie hinstellt. */
const leerModus = (): Modus => ({
  id: 'match',
  beginne() {},
  tritBei: () => null,
  aktion() {},
  vorTakt() {},
  nachTakt() {},
  beiAus() {},
  schreibeStand() {},
  pruefe() {},
});

function feld(baue: (b: Bau) => void = () => {}, stoff: 'estrich' | 'stahl' = 'estrich'): Karte {
  const b = new Bau();
  b.quader(-40, -1, -40, 40, 0, 40, stoff);
  baue(b);
  return b.fertig('probe', 'Probe');
}

class Probe {
  readonly sim: Simulation;
  readonly ereignisse: Ereignis[] = [];
  readonly tasten = new Map<number, Partial<Befehl>>();
  constructor(karte: Karte, seed = 1) {
    this.sim = new Simulation({ karte, modus: leerModus(), seed });
  }
  stelle(team: number, x: number, z: number, gierGrad = 0, y = 0): Spieler {
    const s = this.sim.neuerSpieler('P', false);
    s.team = team;
    gibWaffe(s, 9, this.sim.daten);
    s.platz = PLATZ_PRIMAER;
    this.sim.stelleAuf(s, x, y, z, gierGrad * GRAD);
    return s;
  }
  lauf(sekunden: number): this {
    for (let i = 0; i < Math.round(sekunden * TAKT_RATE); i++) {
      this.sim.schritt(
        this.sim.spieler.map((s) => {
          const b = leererBefehl();
          b.gier = s.gier;
          b.neigung = s.neigung;
          return Object.assign(b, this.tasten.get(s.nr) ?? {});
        }),
      );
      for (const t of this.tasten.values()) delete t.kapsel;
      this.ereignisse.push(...this.sim.ereignisse);
    }
    return this;
  }
  /** Lässt eine Kapsel aus dem Nichts fallen. */
  lege(s: Spieler, art: number, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0): this {
    this.sim.wirfKapsel(s, art, { x, y, z, vx, vy, vz });
    return this;
  }
  aus(art: number): Extract<Ereignis, { art: 'kapsel' }> | undefined {
    return this.ereignisse.find((e): e is Extract<Ereignis, { art: 'kapsel' }> => e.art === 'kapsel' && e.kapsel === art && e.was === KAPSEL_LOEST_AUS);
  }
}

describe('Werfen', () => {
  const wirf = (taste: number, halte = 0.5): { p: Probe; s: Spieler; weit: number } => {
    const p = new Probe(feld());
    const s = p.stelle(TEAM_NULLPHASE, 0, 0);
    setzeKapselZahl(s, KAPSEL_SPLITTER, 1);
    p.tasten.set(s.nr, { kapsel: KAPSEL_SPLITTER + 1 });
    p.lauf(0.5);
    expect(s.platz).toBe(PLATZ_KAPSEL);
    p.tasten.set(s.nr, { tasten: taste });
    p.lauf(halte);
    expect(p.sim.dinge.length).toBe(0);
    p.tasten.set(s.nr, {});
    p.lauf(0.2);
    expect(p.sim.dinge.map((d) => d.art)).toEqual([D_KAPSEL]);
    p.lauf(2);
    const e = p.aus(KAPSEL_SPLITTER)!;
    return { p, s, weit: Math.hypot(e.x, e.z) };
  };

  it('Halten entsichert, Loslassen wirft; danach ist die Waffe wieder da', () => {
    const { s } = wirf(T_FEUER);
    expect(kapselZahl(s, KAPSEL_SPLITTER)).toBe(0);
    expect(s.platz).toBe(PLATZ_PRIMAER);
  });

  it('Feuern wirft weit, die zweite Taste kurz', () => {
    const lang = wirf(T_FEUER).weit;
    const kurz = wirf(T_ZWEIT).weit;
    expect(lang).toBeGreaterThan(14);
    expect(lang).toBeLessThan(24);
    expect(kurz).toBeGreaterThan(3);
    expect(kurz).toBeLessThan(7);
  });

  it('Wegstecken sichert die Kapsel wieder', () => {
    const p = new Probe(feld());
    const s = p.stelle(TEAM_NULLPHASE, 0, 0);
    setzeKapselZahl(s, KAPSEL_BLITZ, 2);
    p.tasten.set(s.nr, { kapsel: KAPSEL_BLITZ + 1 });
    p.lauf(0.5);
    p.tasten.set(s.nr, { tasten: T_FEUER });
    p.lauf(0.4);
    p.tasten.set(s.nr, { tasten: T_FEUER, platz: PLATZ_PRIMAER + 1 });
    p.lauf(0.1);
    p.tasten.set(s.nr, {});
    p.lauf(1);
    expect(p.sim.dinge.length).toBe(0);
    expect(kapselZahl(s, KAPSEL_BLITZ)).toBe(2);
  });

  it('Wer mit entsicherter Kapsel ausgeschaltet wird, lässt sie fallen', () => {
    const p = new Probe(feld());
    const s = p.stelle(TEAM_NULLPHASE, 0, 0);
    setzeKapselZahl(s, KAPSEL_SPLITTER, 1);
    p.tasten.set(s.nr, { kapsel: KAPSEL_SPLITTER + 1 });
    p.lauf(0.5);
    p.tasten.set(s.nr, { tasten: T_FEUER });
    p.lauf(0.4);
    p.sim.verletze(s, null, 200, 0, 1, -1, 0, 1, 0, false);
    p.lauf(2);
    const e = p.aus(KAPSEL_SPLITTER)!;
    expect(Math.hypot(e.x, e.z)).toBeLessThan(1);
  });

  it('prallt von Wänden ab und fällt durch keinen Boden', () => {
    const p = new Probe(ladeKarte('talsperre'));
    const s = p.stelle(TEAM_NULLPHASE, 0, 0);
    const karte = p.sim.karte;
    for (const [i, st] of karte.starts.entries())
      for (let k = 0; k < 6; k++) p.lege(s, i % 2 === 0 ? KAPSEL_BLITZ : KAPSEL_SPLITTER, st.pos[0], st.pos[1] + 1.5, st.pos[2], Math.sin(k * 1.05) * 17, 4, Math.cos(k * 1.05) * 17);
    p.lauf(1.4);
    expect(p.sim.dinge.length).toBe(karte.starts.length * 6);
    for (const d of p.sim.dinge) {
      expect(d.y).toBeGreaterThan(karte.grenzen.min[1]);
      expect(p.sim.welt.istFrei(d.x, d.y + daten.kapseln.wurf.halb, d.z, 0.03, 0.03, 0.03, MASKE_KAPSEL)).toBe(true);
    }
  });
});

describe('Nebel', () => {
  const wolke = (karte: Karte, x = 0, y = 0, z = 0): Nebelwolke => new Nebelwolke(1, new Welt(karte.bloecke, [], karte.glas.length), daten.kapseln.arten[KAPSEL_NEBEL], x, y, z, 0);
  const voll = 5 * TAKT_RATE;
  /** Belegte Zellen als Punkte in der Welt. */
  const punkte = (n: Nebelwolke): [number, number, number][] => {
    const aus: [number, number, number][] = [];
    for (let y = 0; y < n.ny; y++) for (let z = 0; z < n.nz; z++) for (let x = 0; x < n.nx; x++) if (n.dichte[x + n.nx * (z + n.nz * y)]! > 0.3) aus.push([n.x0 + x * NEBEL_ZELLE, n.y0 + y * NEBEL_ZELLE, n.z0 + z * NEBEL_ZELLE]);
    return aus;
  };

  it('wird im Freien eine runde, flache Kuppel, hinter der man nichts sieht', () => {
    const n = wolke(feld());
    const p = punkte(n);
    const radius = Math.max(...p.map(([x, , z]) => Math.hypot(x, z)));
    const hoch = Math.max(...p.map(([, y]) => y));
    expect(radius).toBeGreaterThan(3);
    expect(radius).toBeLessThan(5);
    expect(hoch).toBeGreaterThan(2);
    expect(hoch).toBeLessThan(3.2);
    for (let w = 0; w < 6.28; w += 0.3) expect(n.tiefe(Math.cos(w) * 9, 1.6, Math.sin(w) * 9, -Math.cos(w) * 9, 1.4, -Math.sin(w) * 9, voll)).toBeGreaterThan(NEBEL_BLIND * 2);
    // Darüber hinweg sieht man.
    expect(n.tiefe(-9, 4.5, 0, 9, 4.5, 0, voll)).toBe(0);
  });

  it('wächst in gut einer Sekunde und ist nach 15 Sekunden weg', () => {
    const n = wolke(feld());
    const t = (s: number): number => n.tiefe(-9, 1.6, 0, 9, 1.4, 0, s * TAKT_RATE);
    expect(t(0)).toBe(0);
    expect(t(0.3)).toBeLessThan(t(1.2));
    expect(t(12)).toBeCloseTo(t(1.2), 5);
    expect(t(14.8)).toBeLessThan(NEBEL_BLIND);
    expect(t(15)).toBe(0);
  });

  it('dringt nicht durch Wände und füllt dafür den Raum weiter', () => {
    const gang = feld((b) => {
      b.quader(-20, 0, 1.5, 20, 3, 1.7, 'beton');
      b.quader(-20, 0, -1.7, 20, 3, -1.5, 'beton');
      b.quader(-20, 3, -1.7, 20, 3.2, 1.7, 'beton');
    });
    const p = punkte(wolke(gang));
    expect(Math.max(...p.map(([, , z]) => Math.abs(z)))).toBeLessThan(1.5);
    expect(Math.max(...p.map(([x]) => Math.abs(x)))).toBeGreaterThan(5);
    const w = new Welt(gang.bloecke, [], 0);
    for (const [x, y, z] of p) expect(w.istFrei(x, y, z, 0.02, 0.02, 0.02, MASKE_NEBEL)).toBe(true);
  });

  it('sinkt über eine Kante hinab', () => {
    const kante = feld((b) => b.quader(-20, 0, -20, 0, 3, 20, 'beton'));
    const p = punkte(wolke(kante, -1, 3, 0));
    expect(Math.min(...p.map(([, y]) => y))).toBeLessThan(0.7);
  });

  it('bleibt hinter heilem Glas und kommt durch zerbrochenes', () => {
    const karte = feld((b) => {
      b.wand(2, -10, 2, 10, 0, 6, 0.2, 'beton', [{ ab: 8, breite: 4, unten: 0, oben: 3 }]);
      b.glas(1.98, 0, -2, 2.02, 3, 2);
    });
    expect(karte.bloecke.some((b) => b.maske === MASKE_GLAS)).toBe(true);
    const w = new Welt(karte.bloecke, [], 1);
    const jenseits = (): number => punkte(new Nebelwolke(1, w, daten.kapseln.arten[KAPSEL_NEBEL], 0, 0, 0, 0)).filter(([x]) => x > 2.2).length;
    expect(jenseits()).toBe(0);
    w.kaputt[0] = 1;
    expect(jenseits()).toBeGreaterThan(30);
  });

  it('entsteht, wo die Kapsel liegen bleibt, und verdeckt die Sicht für alle gleich', () => {
    const p = new Probe(feld());
    const s = p.stelle(TEAM_NULLPHASE, -10, 0);
    const g = p.stelle(TEAM_NETZWACHT, 10, 0);
    expect(p.sim.sichtFrei(s.x, 1.6, s.z, g.x, 1.6, g.z)).toBe(true);
    p.lege(s, KAPSEL_NEBEL, 0, 1, 0).lauf(3);
    expect(p.sim.dinge.map((d) => d.art)).toEqual([D_NEBEL]);
    expect(p.sim.sichtFrei(s.x, 1.6, s.z, g.x, 1.6, g.z)).toBe(false);
    expect(p.sim.sichtFrei(g.x, 1.6, g.z, s.x, 1.6, s.z)).toBe(false);
    p.lauf(15);
    expect(p.sim.dinge.length).toBe(0);
    expect(p.sim.sichtFrei(s.x, 1.6, s.z, g.x, 1.6, g.z)).toBe(true);
  });

  it('kostet auch auf der großen Karte wenig Rechenzeit', () => {
    const karte = ladeKarte('talsperre');
    const w = new Welt(karte.bloecke, [], karte.glas.length);
    const orte = [...karte.starts.map((s) => s.pos), ...karte.knoten.map((k) => [(k.min[0] + k.max[0]) / 2, k.min[1], (k.min[2] + k.max[2]) / 2] as const)];
    const ab = performance.now();
    for (const o of orte) expect(new Nebelwolke(1, w, daten.kapseln.arten[KAPSEL_NEBEL], o[0], o[1], o[2], 0).zellen).toBeGreaterThan(400);
    expect((performance.now() - ab) / orte.length).toBeLessThan(25);
  });
});

describe('Blitz', () => {
  const blende = (gierGrad: number, weit = 6, karte = feld()): number => {
    const p = new Probe(karte);
    const s = p.stelle(TEAM_NETZWACHT, 0, 0, gierGrad);
    p.lege(p.stelle(TEAM_NULLPHASE, 30, 30), KAPSEL_BLITZ, 0, 1.4, -weit).lauf(1.55);
    expect(p.aus(KAPSEL_BLITZ)).toBeDefined();
    return (s.blindWeg - p.sim.takt) / TAKT_RATE;
  };

  it('blendet nach Winkel und Entfernung', () => {
    const vorn = blende(0);
    expect(vorn).toBeGreaterThan(3.5);
    expect(vorn).toBeGreaterThan(blende(80) + 0.8);
    expect(blende(80)).toBeGreaterThan(blende(180) + 0.8);
    expect(blende(180)).toBeLessThan(1.1);
    expect(vorn).toBeGreaterThan(blende(0, 28) + 1);
  });

  it('wirkt nicht durch Wände und nicht durch Nebel', () => {
    expect(blende(0, 6, feld((b) => b.quader(-5, 0, -3.2, 5, 4, -3, 'beton')))).toBeLessThan(0);
    const p = new Probe(feld());
    const s = p.stelle(TEAM_NETZWACHT, 0, 0);
    const w = p.stelle(TEAM_NULLPHASE, 30, 30);
    p.lege(w, KAPSEL_NEBEL, 0, 0.5, -6).lauf(2.5);
    p.lege(w, KAPSEL_BLITZ, 0, 1.4, -14).lauf(1.6);
    expect(p.aus(KAPSEL_BLITZ)).toBeDefined();
    expect(s.blindWeg).toBe(0);
  });

  it('klingt stetig ab', () => {
    const s = { blindBis: 100, blindWeg: 200 };
    expect(blendung(s, 50)).toBe(1);
    expect(blendung(s, 150)).toBeCloseTo(0.5, 5);
    expect(blendung(s, 200)).toBe(0);
  });
});

describe('Splitter', () => {
  const treffer = (weit: number, opt: { ruestung?: number; karte?: Karte; team?: number } = {}): number => {
    const p = new Probe(opt.karte ?? feld());
    const s = p.stelle(opt.team ?? TEAM_NETZWACHT, 0, 0);
    s.ruestung = opt.ruestung ?? 0;
    p.lege(p.stelle(TEAM_NULLPHASE, 30, 30), KAPSEL_SPLITTER, 0, 0.1, -weit).lauf(1.8);
    return 100 - s.lp;
  };

  it('schadet mit der Entfernung immer weniger, mit Weste noch weniger', () => {
    expect(treffer(1)).toBeGreaterThan(85);
    expect(treffer(1)).toBeGreaterThan(treffer(3) + 20);
    expect(treffer(3)).toBeGreaterThan(treffer(5.5) + 20);
    expect(treffer(9)).toBe(0);
    expect(treffer(1, { ruestung: 100 })).toBeLessThan(75);
    expect(treffer(1, { ruestung: 100 })).toBeGreaterThan(45);
  });

  it('kommt nicht durch Wände, hinter halber Deckung nur zum Teil', () => {
    expect(treffer(3, { karte: feld((b) => b.quader(-5, 0, -1.6, 5, 4, -1.4, 'holz')) })).toBe(0);
    const halb = treffer(3, { karte: feld((b) => b.quader(-5, 0, -1.6, 5, 0.9, -1.4, 'beton')) });
    expect(halb).toBeLessThan(treffer(3) * 0.75);
  });

  it('trifft das eigene Team nur schwach, und das zählt nicht als Abschuss', () => {
    expect(treffer(1, { team: TEAM_NULLPHASE })).toBeCloseTo(treffer(1) * daten.kapseln.teamAnteil, -1);
    const p = new Probe(feld());
    const freund = p.stelle(TEAM_NULLPHASE, 0, 0);
    const werfer = p.stelle(TEAM_NULLPHASE, 30, 30);
    freund.lp = 5;
    p.lege(werfer, KAPSEL_SPLITTER, 0, 0.1, -1).lauf(1.8);
    expect(freund.lebt).toBe(false);
    expect(p.sim.statistik[werfer.nr]!.aus).toBe(0);
    expect(p.sim.statistik[werfer.nr]!.schaden).toBe(0);
  });
});

describe('Lichtbogen', () => {
  const lege = (karte: Karte): Probe => {
    const p = new Probe(karte);
    return p.lege(p.stelle(TEAM_NULLPHASE, 30, 30), KAPSEL_LICHTBOGEN, 0, 1, 0).lauf(0.6);
  };
  const weite = (p: Probe): number => Math.max(...p.sim.wirkungen.boegen[0]!.felder.map((f) => Math.hypot(f.x, f.z)));

  it('springt auf Metall viel weiter als auf Beton', () => {
    const beton = weite(lege(feld()));
    const metall = weite(lege(feld(() => {}, 'stahl')));
    expect(beton).toBeGreaterThan(1.8);
    expect(beton).toBeLessThan(2.8);
    expect(metall).toBeGreaterThan(beton * 1.6);
  });

  it('macht Wände nicht durchlässig und kriecht flache Stufen hinauf', () => {
    const p = lege(feld((b) => {
      b.quader(1, 0, -20, 1.2, 3, 20, 'beton');
      b.quader(-20, 0, -20, -1, 0.3, 20, 'beton');
    }));
    const f = p.sim.wirkungen.boegen[0]!.felder;
    expect(f.every((x) => x.x < 1)).toBe(true);
    expect(f.some((x) => x.x < -1 && Math.abs(x.y - 0.3) < 0.01)).toBe(true);
  });

  it('schadet nur, wer darin steht, sieben Sekunden lang', () => {
    const p = new Probe(feld());
    const drin = p.stelle(TEAM_NETZWACHT, 1, 0);
    const kiste = p.stelle(TEAM_NETZWACHT, 6, 0);
    drin.ruestung = 100;
    p.lege(p.stelle(TEAM_NULLPHASE, 30, 30), KAPSEL_LICHTBOGEN, 0, 1, 0).lauf(1.45);
    expect(drin.lp).toBeLessThan(75);
    expect(drin.lp).toBeGreaterThan(50);
    expect(drin.ruestung).toBe(100);
    expect(kiste.lp).toBe(100);
    expect(p.ereignisse.some((e) => e.art === 'treffer' && e.waffe === WAFFE_KAPSEL + KAPSEL_LICHTBOGEN)).toBe(true);
    p.lauf(3);
    expect(drin.lebt).toBe(false);
    expect(p.sim.dinge.map((d) => d.art)).toEqual([D_BOGEN]);
    p.lauf(3.5);
    expect(p.sim.dinge.length).toBe(0);
  });
});

describe('Störer', () => {
  it('schaltet Lampen in 8 m Umkreis 12 Sekunden aus, Notlicht nicht', () => {
    const p = new Probe(feld((b) => {
      b.lampe('haengelampe', 0, 4, -5);
      b.lampe('haengelampe', 0, 4, -12);
      b.lampe('wandlampe', 1, 3, 0, { notlicht: true });
    }));
    p.lege(p.stelle(TEAM_NULLPHASE, 30, 30), KAPSEL_STOERER, 0, 1, 0).lauf(1.5);
    expect(p.sim.dinge.map((d) => d.art)).toEqual([D_STOERUNG]);
    const f = (i: number): number => stoerFaktor(p.sim.wirkungen.stoerungen, p.sim.takt, i, p.sim.karte.lampen[i]!);
    expect([f(0), f(1), f(2)]).toEqual([0, 1, 1]);
    p.lauf(12);
    expect([f(0), f(1), f(2)]).toEqual([1, 1, 1]);
  });
});

it('Kapseln ändern nichts am Determinismus', () => {
  const lauf = (): number => {
    const p = new Probe(ladeKarte('talsperre'), 7);
    const st = p.sim.karte.starts[0]!.pos;
    const s = p.stelle(TEAM_NULLPHASE, st[0], st[2], 0, st[1]);
    for (let i = 0; i < 5; i++) p.lege(s, i, st[0], st[1] + 1.5, st[2], Math.sin(i) * 12, 3, Math.cos(i) * 12);
    return p.lauf(6).sim.pruefsumme();
  };
  expect(lauf()).toBe(lauf());
});
