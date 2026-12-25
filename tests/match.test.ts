import { describe, expect, it } from 'vitest';
import { KEINE_WAFFE, neueDaten, waffenNr } from '../shared/daten/daten.ts';
import { ladeKarte } from '../shared/karten/index.ts';
import type { EingabeQuelle } from '../shared/netz/klient.ts';
import { T_ABLEGEN, T_BENUTZEN, T_VOR, leererBefehl, type Befehl } from '../shared/sim/befehl.ts';
import { TAKT_RATE } from '../shared/sim/bewegung.ts';
import { D_UEBERLADER, D_WAFFE, type Ding } from '../shared/sim/dinge.ts';
import { PH_ENDE, PH_KAUF, PH_NACHSPIEL, PH_RUNDE, PH_SCHARF } from '../shared/sim/einsatz.ts';
import { WARE_HELM, WARE_WESTE, WARE_ZANGE, pruefeKauf } from '../shared/sim/kauf.ts';
import { AM_KAUFEN, GRUND_ENTLADEN, GRUND_HOCH, GRUND_ZEIT, Match, waffeImBlick } from '../shared/sim/modi/match.ts';
import { Simulation } from '../shared/sim/simulation.ts';
import { HAND_ANSCHLIESSEN, TEAM_NETZWACHT, TEAM_NULLPHASE, type Spieler } from '../shared/sim/spieler.ts';
import { Testnetz } from './netzwerk.ts';

/** Ein Match, in dem an allen zehn Figuren Menschen sitzen: Nichts passiert, was der Test nicht will. */
function partie(seed = 5): { sim: Simulation; m: Match; an: Spieler[]; ab: Spieler[]; lauf: (n: number, was?: (s: Spieler, b: Befehl) => void) => void } {
  const m = new Match();
  const sim = new Simulation({ karte: ladeKarte('talsperre'), modus: m, seed, plaetze: 10 });
  for (let i = 0; i < 10; i++) expect(m.tritBei(sim, `Mensch ${i}`, 0)).not.toBeNull();
  const lauf = (n: number, was?: (s: Spieler, b: Befehl) => void): void => {
    for (let i = 0; i < n; i++) {
      sim.schritt(
        sim.spieler.map((s) => {
          const b = leererBefehl();
          b.gier = s.gier;
          was?.(s, b);
          return b;
        }),
      );
    }
  };
  return { sim, m, an: sim.spieler.filter((s) => s.team === TEAM_NULLPHASE), ab: sim.spieler.filter((s) => s.team === TEAM_NETZWACHT), lauf };
}

const schalteAus = (sim: Simulation, s: Spieler): void => sim.verletze(s, null, 200, 0, 1, -1, s.x, s.y, s.z, false);
const r = neueDaten().regeln;
const zuRunde = (p: ReturnType<typeof partie>): void => {
  while (p.m.phase !== PH_RUNDE) p.lauf(1);
};
/** Beendet die laufende Runde zugunsten eines Teams und wartet auf die nächste. */
function gewinne(p: ReturnType<typeof partie>, mannschaft: number): void {
  zuRunde(p);
  for (const s of p.sim.spieler) if (p.m.mannschaft(s) !== mannschaft) schalteAus(p.sim, s);
  p.lauf(1);
  while (p.m.phase === PH_NACHSPIEL) p.lauf(1);
}
function stelleAn(p: ReturnType<typeof partie>, s: Spieler, knoten = 0): void {
  const k = p.sim.karte.knoten[knoten]!;
  s.x = (k.min[0] + k.max[0]) / 2 - 3;
  s.y = k.min[1] + 0.01;
  s.z = (k.min[2] + k.max[2]) / 2 - (knoten === 0 ? 6 : 0);
  s.vx = s.vy = s.vz = 0;
}

describe('Rundenablauf', () => {
  it('beginnt mit 15 s Kaufphase, in der niemand loslaufen kann, dann laufen 100 s', () => {
    const p = partie();
    expect([p.m.phase, p.m.runde, p.an.length, p.ab.length]).toEqual([PH_KAUF, 1, 5, 5]);
    expect(p.sim.spieler.every((s) => s.geld === 600 && s.lp === 100)).toBe(true);
    const x = p.an[0]!.x;
    p.lauf(15 * TAKT_RATE - 1, (_s, b) => (b.tasten = T_VOR));
    expect([p.m.phase, p.an[0]!.x]).toEqual([PH_KAUF, x]);
    p.lauf(30, (_s, b) => (b.tasten = T_VOR));
    expect(p.m.phase).toBe(PH_RUNDE);
    expect(Math.abs(p.an[0]!.x - x)).toBeGreaterThan(1);
    p.lauf(100 * TAKT_RATE);
    expect(p.m.ergebnisse).toEqual([{ mannschaft: p.m.mannschaftVon(TEAM_NETZWACHT), team: TEAM_NETZWACHT, grund: GRUND_ZEIT }]);
  });

  it('Anschließen dauert 3 s, danach 35 s bis zum Hochgehen; der Träger bekommt 300 extra', () => {
    const p = partie();
    zuRunde(p);
    const t = p.an.find((s) => s.ueberlader)!;
    const geld = t.geld;
    stelleAn(p, t);
    const haelt = (s: Spieler, b: Befehl): void => void (s === t && (b.tasten = T_BENUTZEN));
    p.lauf(3 * TAKT_RATE - 2, haelt);
    expect([p.m.phase, t.hand]).toEqual([PH_RUNDE, HAND_ANSCHLIESSEN]);
    p.lauf(3, haelt);
    expect([p.m.phase, t.ueberlader, t.geld]).toEqual([PH_SCHARF, false, geld + r.geldAnschliessen]);
    // Sind alle Angreifer weg, läuft die Runde trotzdem weiter.
    for (const s of p.an) schalteAus(p.sim, s);
    p.lauf(35 * TAKT_RATE - 5);
    expect(p.m.phase).toBe(PH_SCHARF);
    p.lauf(10);
    expect(p.m.ergebnisse[0]).toMatchObject({ team: TEAM_NULLPHASE, grund: GRUND_HOCH });
  });

  it('wer loslässt, fängt beim Anschließen von vorn an, und außerhalb der Knoten geht es gar nicht', () => {
    const p = partie();
    zuRunde(p);
    const t = p.an.find((s) => s.ueberlader)!;
    p.lauf(200, (_s, b) => (b.tasten = T_BENUTZEN));
    expect([p.m.phase, t.ueberlader]).toEqual([PH_RUNDE, true]);
    stelleAn(p, t);
    p.lauf(150, (_s, b) => (b.tasten = T_BENUTZEN));
    p.lauf(2);
    p.lauf(150, (_s, b) => (b.tasten = T_BENUTZEN));
    expect(p.m.phase).toBe(PH_RUNDE);
    p.lauf(40, (_s, b) => (b.tasten = T_BENUTZEN));
    expect(p.m.phase).toBe(PH_SCHARF);
  });

  it.each([
    [false, 8],
    [true, 4],
  ])('Entladen (mit Zange: %s) dauert %i s und gewinnt die Runde', (zange, dauer) => {
    const p = partie();
    zuRunde(p);
    const t = p.an.find((s) => s.ueberlader)!;
    stelleAn(p, t);
    p.lauf(3 * TAKT_RATE + 2, (s, b) => void (s === t && (b.tasten = T_BENUTZEN)));
    const e = p.ab[2]!;
    e.entladezange = zange;
    e.x = p.m.scharf!.x + 1;
    e.y = p.m.scharf!.y + 0.01;
    e.z = p.m.scharf!.z;
    const geld = e.geld;
    p.lauf(dauer * TAKT_RATE - 3, (s, b) => void (s === e && (b.tasten = T_BENUTZEN)));
    expect(p.m.phase).toBe(PH_SCHARF);
    p.lauf(6, (s, b) => void (s === e && (b.tasten = T_BENUTZEN)));
    expect(p.m.ergebnisse[0]).toMatchObject({ team: TEAM_NETZWACHT, grund: GRUND_ENTLADEN });
    expect([p.m.bester, e.geld]).toEqual([e.nr, geld + r.geldEntladen + r.geldSieg]);
  });

  it('nach 9 Runden tauschen die Seiten, und alles beginnt von vorn', () => {
    const p = partie();
    const seite = p.m.seite0;
    for (let i = 0; i < 9; i++) gewinne(p, i % 2);
    expect([p.m.runde, p.m.seite0, p.m.punkte]).toEqual([10, TEAM_NULLPHASE + TEAM_NETZWACHT - seite, [5, 4]]);
    for (const s of p.sim.spieler) expect([s.geld, s.prim, s.ruestung, s.sek]).toEqual([600, KEINE_WAFFE, 0, waffenNr(s.team === TEAM_NULLPHASE ? 'bel' : 'lux')]);
  });

  it('wer zuerst 10 Runden hat, gewinnt das Match', () => {
    const p = partie();
    for (let i = 0; i < 9; i++) gewinne(p, 1);
    expect(p.m.phase).toBe(PH_KAUF);
    gewinne(p, 1);
    expect([p.m.phase, p.m.punkte]).toEqual([PH_ENDE, [0, 10]]);
  });

  it('bei 9:9 geht es in Blöcken von 2 + 2 Runden weiter, bis einer 2 vorn liegt', () => {
    const p = partie();
    for (let i = 0; i < 18; i++) gewinne(p, i % 2);
    expect([p.m.punkte, p.m.phase, p.sim.spieler[0]!.geld]).toEqual([[9, 9], PH_KAUF, r.geldVerlaengerung]);
    const seiten: number[] = [];
    const spiele = (folge: number[]): void => {
      for (const f of folge) {
        seiten.push(p.m.seite0);
        gewinne(p, f);
      }
    };
    spiele([0, 0, 1, 1]);
    expect([p.m.punkte, p.m.phase]).toEqual([[11, 11], PH_KAUF]);
    spiele([0, 1, 0]);
    // 13:12 mit einer offenen Runde: noch nicht entschieden.
    expect(p.m.phase).toBe(PH_KAUF);
    spiele([0]);
    expect([p.m.punkte, p.m.phase]).toEqual([[14, 12], PH_ENDE]);
    const s = seiten[0]!;
    const g = 3 - s;
    expect(seiten).toEqual([s, s, g, g, g, g, s, s]);
  });
});

describe('Geld', () => {
  it('Sieg 3000, Niederlagen 1600, 2000, 2400, 2800, 3200 und nicht mehr', () => {
    const p = partie();
    const verlierer = p.sim.spieler[0]!;
    const sieger = p.sim.spieler[9]!;
    const plus: number[] = [];
    for (let i = 0; i < 6; i++) {
      zuRunde(p);
      verlierer.geld = 0;
      sieger.geld = 0;
      gewinne(p, 1);
      plus.push(verlierer.geld);
      expect(sieger.geld).toBe(3000);
    }
    expect(plus).toEqual([1600, 2000, 2400, 2800, 3200, 3200]);
    // Ein Sieg setzt die Reihe zurück.
    gewinne(p, 0);
    zuRunde(p);
    verlierer.geld = 0;
    gewinne(p, 1);
    expect(verlierer.geld).toBe(1600);
  });

  it('nie mehr als 12 000, und ein Abschuss bringt den Lohn der Waffe', () => {
    const p = partie();
    zuRunde(p);
    const [t, o] = [p.an[0]!, p.ab[0]!];
    t.geld = 0;
    p.sim.verletze(o, t, 200, 0, 1, waffenNr('baud'), 0, 0, 0, false);
    expect(t.geld).toBe(600);
    t.geld = 11_900;
    p.sim.verletze(p.ab[1]!, t, 200, 0, 1, waffenNr('zange'), 0, 0, 0, false);
    expect(t.geld).toBe(12_000);
  });

  it('Kaufen: nur mit Geld, nur für die eigene Seite, nur in der Kaufzone, auch für Mitspieler', () => {
    const p = partie();
    const [a, b] = [p.an[0]!, p.an[1]!];
    const kaufe = (s: Spieler, ware: number, fuer = 0): void => p.m.aktion(p.sim, s, AM_KAUFEN, ware, fuer);
    kaufe(a, waffenNr('ampere'));
    expect([a.prim, a.geld]).toEqual([KEINE_WAFFE, 600]);
    a.geld = 9000;
    kaufe(a, waffenNr('ohm'));
    expect(a.prim).toBe(KEINE_WAFFE);
    kaufe(a, waffenNr('ampere'));
    kaufe(a, WARE_HELM);
    kaufe(a, WARE_ZANGE);
    expect([a.prim, a.primMag, a.geld, a.ruestung, a.helm, a.entladezange]).toEqual([waffenNr('ampere'), 28, 9000 - 2700 - 900, 100, true, false]);
    kaufe(a, waffenNr('ampere'), b.nr + 1);
    expect([b.prim, a.geld, b.geld]).toEqual([waffenNr('ampere'), 2700, 600]);
    kaufe(a, WARE_WESTE, b.nr + 1);
    kaufe(a, waffenNr('ampere'), p.ab[0]!.nr + 1);
    expect([b.ruestung, p.ab[0]!.prim, a.geld]).toEqual([0, KEINE_WAFFE, 2700]);
    // Die alte Waffe liegt nach einem neuen Kauf am Boden.
    kaufe(a, waffenNr('baud'));
    expect([a.prim, p.sim.dinge.map((d) => [d.art, d.wert])]).toEqual([waffenNr('baud'), [[D_WAFFE, waffenNr('ampere')]]]);
    b.x += 60;
    b.geld = 5000;
    kaufe(b, WARE_WESTE);
    expect(b.ruestung).toBe(0);
    zuRunde(p);
    p.lauf(r.kaufenNach * TAKT_RATE + 1);
    a.geld = 5000;
    kaufe(a, WARE_WESTE);
    expect(a.geld).toBe(5000);
  });

  it('wer eine volle Weste hat, zahlt für den Helm nur 400', () => {
    const p = partie();
    const s = p.ab[0]!;
    s.ruestung = 100;
    expect(pruefeKauf(s, 1000, WARE_HELM, p.sim.daten)).toEqual({ preis: 400, grund: 'ok' });
    expect(pruefeKauf(s, 1000, WARE_WESTE, p.sim.daten).grund).toBe('hat');
    s.ruestung = 60;
    expect(pruefeKauf(s, 1000, WARE_HELM, p.sim.daten)).toEqual({ preis: 900, grund: 'ok' });
  });
});

describe('Ausrüstung am Boden', () => {
  it('Überlebende behalten alles, Ausgeschaltete verlieren alles und lassen die Hauptwaffe fallen', () => {
    const p = partie();
    const [a, b] = [p.an[0]!, p.an[1]!];
    for (const s of [a, b]) {
      s.geld = 5000;
      p.m.aktion(p.sim, s, AM_KAUFEN, waffenNr('ampere'), 0);
      p.m.aktion(p.sim, s, AM_KAUFEN, WARE_WESTE, 0);
    }
    zuRunde(p);
    a.primMag = 3;
    schalteAus(p.sim, b);
    expect(p.sim.dinge.some((d) => d.art === D_WAFFE && d.wert === waffenNr('ampere'))).toBe(true);
    for (const s of p.ab) schalteAus(p.sim, s);
    p.lauf(1);
    while (p.m.phase !== PH_KAUF) p.lauf(1);
    expect([a.prim, a.primMag, a.ruestung]).toEqual([waffenNr('ampere'), 28, 100]);
    expect([b.prim, b.ruestung, b.sek]).toEqual([KEINE_WAFFE, 0, waffenNr('bel')]);
  });

  it('der Überlader fällt mit seinem Träger und geht an den Nächsten aus der Nullphase', () => {
    const p = partie();
    zuRunde(p);
    const t = p.an.find((s) => s.ueberlader)!;
    schalteAus(p.sim, t);
    p.lauf(60);
    const d = p.sim.dinge.find((x) => x.art === D_UEBERLADER)!;
    expect(d.ruht).toBe(true);
    const wache = p.ab[0]!;
    [wache.x, wache.y, wache.z] = [d.x, d.y, d.z];
    p.lauf(5);
    expect(wache.ueberlader).toBe(false);
    wache.x += 20;
    const n = p.an.find((s) => s !== t)!;
    [n.x, n.y, n.z] = [d.x, d.y, d.z];
    p.lauf(5);
    expect([n.ueberlader, p.sim.dinge.some((x) => x.art === D_UEBERLADER)]).toEqual([true, false]);
  });

  it('Waffen lassen sich wegwerfen, tauschen und behalten dabei ihre Munition', () => {
    const p = partie();
    const [a, b] = [p.an[0]!, p.an[1]!];
    for (const [s, w] of [[a, 'ampere'], [b, 'baud']] as const) {
      s.geld = 5000;
      p.m.aktion(p.sim, s, AM_KAUFEN, waffenNr(w), 0);
    }
    a.primMag = 7;
    p.lauf(1, (s, x) => void (s === a && (x.tasten = T_ABLEGEN)));
    expect([a.prim, p.sim.dinge.length]).toEqual([KEINE_WAFFE, 1]);
    p.lauf(90);
    const d = p.sim.dinge[0]!;
    expect(d).toMatchObject({ art: D_WAFFE, wert: waffenNr('ampere'), mag: 7, ruht: true });
    // Wer schon eine Hauptwaffe hat, hebt nicht automatisch auf, sondern tauscht mit der Benutzen-Taste.
    [b.x, b.y, b.z] = [d.x, d.y, d.z];
    p.lauf(3);
    expect(b.prim).toBe(waffenNr('baud'));
    p.lauf(1, (s, x) => {
      if (s !== b) return;
      x.neigung = -1.4;
      x.tasten = T_BENUTZEN;
    });
    expect([b.prim, b.primMag, p.sim.dinge.map((x) => x.wert)]).toEqual([waffenNr('ampere'), 7, [waffenNr('baud')]]);
  });
});

describe('Waffe im Blick', () => {
  it('nimmt, was man ansieht, nicht was hinter einem oder zu weit weg liegt', () => {
    const { sim, an } = partie();
    const s = an[0]!;
    const leer = { x: s.x, y: s.y, z: s.z, gier: 0, neigung: -0.8 };
    const ding = (nr: number, dx: number, dz: number, art = D_WAFFE): Ding => ({ nr, art, x: s.x + dx, y: s.y, z: s.z + dz, ruht: true }) as Ding;
    const vorn = ding(1, 0, -1.3);
    const hinten = ding(2, 0, 1);
    const fern = ding(3, 0, -5);
    const schraeg = ding(4, 0.8, -1);
    expect(waffeImBlick([hinten, fern], sim.welt, 2, leer)).toBeNull();
    expect(waffeImBlick([hinten, schraeg, vorn, fern], sim.welt, 2, leer)?.nr).toBe(1);
    expect(waffeImBlick([ding(5, 0, -1.3, D_UEBERLADER)], sim.welt, 2, leer)).toBeNull();
  });
});

describe('Match mit Bots', () => {
  const spiele = (seed: number, takte: number): { summe: number; m: Match } => {
    const m = new Match({ stufen: [2, 0] });
    const sim = new Simulation({ karte: ladeKarte('talsperre'), modus: m, seed, plaetze: 10 });
    for (let i = 0; i < takte; i++) sim.schritt([]);
    return { summe: sim.pruefsumme(), m };
  };

  it('läuft mit gleichem Seed gleich ab, mit anderem anders', () => {
    const a = spiele(3, 9000);
    expect(spiele(3, 9000).summe).toBe(a.summe);
    expect(spiele(4, 9000).summe).not.toBe(a.summe);
    expect(a.m.ergebnisse.length).toBeGreaterThan(0);
  });

  it('ein Mensch übernimmt einen Bot, sieht Stand und Dinge und gibt die Figur beim Gehen zurück', () => {
    const netz = new Testnetz({ karte: 'talsperre', modus: 'match', seed: 9, abstand: 2 });
    const still: EingabeQuelle = { baue: (b) => void (b.gier = 0) };
    const t = netz.klient('Mensch', { ping: 60, schwankung: 10, haenger: 0 }, still);
    netz.laufe(3000);
    const { klient } = t;
    const m = netz.raum.sim.modus as Match;
    expect(klient.stand).toMatchObject({ modus: 'match', phase: PH_KAUF, runde: 1 });
    const nr = klient.willkommen!.nr;
    expect(netz.raum.sim.spieler[nr]!.istBot).toBe(false);
    klient.aktion(AM_KAUFEN, WARE_WESTE);
    netz.laufe(400);
    expect([klient.ich.ruestung, klient.ich.geld]).toEqual([100, 100]);
    netz.laufe(40_000);
    expect(m.phase).toBeGreaterThan(PH_KAUF);
    expect(klient.dinge.size).toBe(netz.raum.sim.dinge.length);
    if (klient.stand?.modus !== 'match') throw new Error('falscher Stand');
    expect(klient.stand.spieler.filter((s) => s.offen).length).toBe(5);
    expect(klient.korrekturen).toBeLessThan(6);
    const s = netz.raum.sim.spieler[nr]!;
    t.trenne();
    while (!(m.phase === PH_RUNDE && s.lebt)) netz.laufe(500);
    const x = s.x;
    netz.laufe(9000);
    expect(!s.lebt || Math.abs(s.x - x) > 1).toBe(true);
  });
});
