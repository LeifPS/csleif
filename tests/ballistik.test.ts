import { describe, expect, it } from 'vitest';
import { materialNr, neueDaten, waffenNr, type Daten, type WaffenDaten } from '../shared/daten/daten.ts';
import { Bau } from '../shared/karten/bau.ts';
import { Zufall } from '../shared/mathe/zufall.ts';
import {
  EINSCHLAG_AUS,
  EINSCHLAG_EIN,
  EINSCHLAG_ENDE,
  KugelBahn,
  grundSchaden,
  kugelRichtung,
  schadenNachRuestung,
  verfolgeKugel,
  type SchussAbgabe,
} from '../shared/sim/ballistik.ts';
import { PLATZ_NAHKAMPF, PLATZ_PRIMAER, PLATZ_SEKUNDAER, T_FEUER, leererBefehl, type Befehl } from '../shared/sim/befehl.ts';
import type { Ereignis } from '../shared/sim/ereignisse.ts';
import { ZONE_BAUCH, ZONE_BEINE, ZONE_BRUST, ZONE_KOPF } from '../shared/sim/haltung.ts';
import { gibWaffe } from '../shared/sim/handhabung.ts';
import { neuerModus } from '../shared/sim/modi/index.ts';
import { Simulation } from '../shared/sim/simulation.ts';
import type { Spieler } from '../shared/sim/spieler.ts';
import type { Block } from '../shared/welt/kollision.ts';
import { Welt } from '../shared/welt/welt.ts';
import { huelle, quader } from './hilfe.ts';

const GRAD = Math.PI / 180;
const PLATZ = { primaer: PLATZ_PRIMAER, sekundaer: PLATZ_SEKUNDAER, nahkampf: PLATZ_NAHKAMPF } as const;
const daten = neueDaten();
const waffe = (id: string): WaffenDaten => daten.waffen[waffenNr(id)]!;
const schusswaffen = daten.waffen.filter((w) => w.klasse !== 'nahkampf');

/** Höhen am stehenden Ziel, auf die geschossen wird. */
const KOPF = 1.66;
const BRUST = 1.25;

type Treffer = Extract<Ereignis, { art: 'treffer' }>;

/** Spielwerte ohne Streuung und Rückstoß: Die Kugel fliegt genau dorthin, wohin gezielt wird. */
function genau(): Daten {
  const d = neueDaten();
  for (const w of d.waffen) {
    for (const k of Object.keys(w.streuung) as (keyof WaffenDaten['streuung'])[]) if (k !== 'erholung') w.streuung[k] = 0;
    for (const m of w.rueckstoss.muster) m.fill(0);
  }
  return d;
}

/**
 * Echte Simulation auf leerer Fläche ohne Spielregeln: Der Schütze steht im Ursprung und blickt nach -Z,
 * ihm gegenüber stehen Ziele in den angegebenen Entfernungen und blicken zurück.
 */
function duell(id: string, entfernungen: number | number[], o: { schutz?: [number, boolean]; karte?: (b: Bau) => void; daten?: Daten; seed?: number } = {}) {
  const d = o.daten ?? genau();
  const b = new Bau();
  b.quader(-120, -1, -120, 120, 0, 120, 'beton');
  o.karte?.(b);
  const leer = { beginne: () => {}, steuere: () => false, vorTakt: () => {}, nachTakt: () => {}, beiAus: () => {} };
  const sim = new Simulation({ karte: b.fertig('test', 'Test'), modus: Object.assign(neuerModus('schiessstand'), leer), seed: o.seed ?? 1, daten: d });
  const ruesteAus = (s: Spieler, team: number): void => {
    s.team = team;
    gibWaffe(s, waffenNr(id), d);
    s.platz = PLATZ[d.waffen[waffenNr(id)]!.platz];
  };
  const a = sim.neuerSpieler('Schütze', false);
  ruesteAus(a, 2);
  sim.stelleAuf(a, 0, 0, 0, 0);
  const ziele = [entfernungen].flat().map((m, i) => {
    const z = sim.neuerSpieler(`Ziel ${i}`, false);
    ruesteAus(z, 1);
    sim.stelleAuf(z, 0, 0, -m, Math.PI);
    [z.ruestung, z.helm] = o.schutz ?? [0, false];
    return z;
  });
  const warte = (n: number): void => {
    for (let i = 0; i < n; i++) sim.schritt([]);
  };
  const klicke = (hoehe: number, m: number, anteil = 0): Befehl => {
    const neigung = Math.atan2(hoehe - 1.643, m);
    return { ...leererBefehl(), neigung, klick: true, klickAnteil: anteil, klickNeigung: neigung, tasten: T_FEUER };
  };
  // Der Schuss blickt zwei Takte zurück: So lange müssen die Ziele schon stehen.
  warte(4);
  return {
    sim,
    a,
    ziele,
    z: ziele[0]!,
    warte,
    klicke,
    /** Schießt auf eine Höhe am ersten Ziel und gibt alle Treffer dieses Schusses zurück. */
    schuss(hoehe: number): Treffer[] {
      sim.schritt([klicke(hoehe, -ziele[0]!.z)]);
      return sim.ereignisse.filter((e) => e.art === 'treffer');
    },
  };
}

describe('Schaden', () => {
  const rechne = (id: string, m: number, zone: number, ruestung: number, helm: boolean): [number, number] => {
    const aus = { lp: 0, ruestung: 0 };
    const w = waffe(id);
    schadenNachRuestung(daten, grundSchaden(w, m), zone, w.ruestung, { ruestung, helm }, aus);
    return [aus.lp, aus.ruestung];
  };

  it('Trefferzonen und Schutz stimmen mit der Rechnung von Hand überein', () => {
    // Kopf ×4, Bauch ×1,25, Beine ×0,75. Geschützt zählt nur der Rüstungsanteil, die Hälfte des Rests geht auf die Weste.
    const faelle: [string, number, number, boolean, number, number][] = [
      ['ampere', ZONE_KOPF, 0, false, 148, 0],
      ['ampere', ZONE_KOPF, 100, false, 148, 0],
      ['ampere', ZONE_KOPF, 100, true, 106, 21],
      ['ampere', ZONE_BRUST, 0, false, 37, 0],
      ['ampere', ZONE_BRUST, 100, false, 26, 6],
      ['ampere', ZONE_BAUCH, 0, false, 46, 0],
      ['ampere', ZONE_BAUCH, 100, true, 33, 7],
      ['ampere', ZONE_BEINE, 100, true, 27, 0],
      ['ohm', ZONE_KOPF, 0, false, 124, 0],
      ['ohm', ZONE_KOPF, 100, true, 86, 19],
      ['candela', ZONE_BRUST, 100, true, 112, 7],
      ['candela', ZONE_BEINE, 100, true, 93, 0],
      ['kelvin', ZONE_BAUCH, 0, false, 97, 0],
      ['bar', ZONE_BRUST, 100, false, 9, 3],
    ];
    for (const [id, zone, ruestung, helm, lp, abzug] of faelle) expect(rechne(id, 0, zone, ruestung, helm), `${id} Zone ${zone} Rüstung ${ruestung} Helm ${helm}`).toEqual([lp, abzug]);
  });

  it('eine fast verbrauchte Weste hält nur ihren Rest auf, schadet aber nie', () => {
    // Ampere am Bauch: 46,25 weniger das Doppelte der 2 Punkte, die noch übrig sind.
    expect(rechne('ampere', 0, ZONE_BAUCH, 2, false)).toEqual([42, 2]);
    for (const w of schusswaffen) {
      let vorher = rechne(w.id, 0, ZONE_BAUCH, 0, false)[0];
      for (let r = 1; r <= 100; r++) {
        const [lp, abzug] = rechne(w.id, 0, ZONE_BAUCH, r, false);
        expect(lp, `${w.id} mit ${r} Rüstung`).toBeLessThanOrEqual(vorher);
        expect(abzug).toBeLessThanOrEqual(r);
        vorher = lp;
      }
    }
  });

  it('fällt mit der Entfernung, gemessen an Treffern in der Simulation', () => {
    // Schaden × Abfall^(m / 10), abgerundet.
    const faelle: [string, number, number][] = [
      ['ampere', 5, 36],
      ['ampere', 20, 35],
      ['ampere', 40, 33],
      ['ohm', 40, 28],
      ['pascal', 30, 16],
      ['baud', 30, 11],
      ['bel', 50, 14],
      ['candela', 50, 120],
    ];
    for (const [id, m, lp] of faelle) {
      const treffer = duell(id, m).schuss(BRUST);
      expect(treffer.map((t) => [t.zone, t.schaden]), `${id} auf ${m} m`).toEqual([[ZONE_BRUST, Math.min(100, lp)]]);
    }
  });

  it('ein Ampere-Kopftreffer schaltet auf kurze und mittlere Distanz auch mit Helm aus, ein Ohm-Kopftreffer nur ohne', () => {
    for (const m of [2, 5, 10, 15, 20, 25]) {
      const ampere = duell('ampere', m, { schutz: [100, true] });
      expect(ampere.schuss(KOPF).map((t) => [t.zone, t.tot]), `Ampere auf ${m} m`).toEqual([[ZONE_KOPF, true]]);
      expect(ampere.z.lebt).toBe(false);
      expect(ampere.sim.ereignisse.find((e) => e.art === 'aus')).toMatchObject({ opfer: 1, taeter: 0, kopf: true, durchWand: false });

      const ohm = duell('ohm', m, { schutz: [100, true] });
      expect(ohm.schuss(KOPF).map((t) => [t.zone, t.tot]), `Ohm auf ${m} m`).toEqual([[ZONE_KOPF, false]]);
      expect(ohm.z.lp).toBeGreaterThan(0);
      ohm.warte(30);
      expect(ohm.schuss(BRUST).map((t) => t.tot)).toEqual([true]);

      expect(duell('ohm', m, { schutz: [100, false] }).schuss(KOPF).map((t) => t.tot), `Ohm ohne Helm auf ${m} m`).toEqual([true]);
    }
  });
});

describe('Schüsse bis zum Ausschalten', () => {
  const ZONEN = [ZONE_KOPF, ZONE_BRUST, ZONE_BAUCH, ZONE_BEINE];

  function bisAus(w: WaffenDaten, m: number, zone: number, geschuetzt: boolean): number {
    const aus = { lp: 0, ruestung: 0 };
    const z = { ruestung: geschuetzt ? 100 : 0, helm: geschuetzt };
    let lp = 100;
    let n = 0;
    while (lp > 0) {
      n++;
      for (let k = 0; k < w.kugeln; k++) {
        schadenNachRuestung(daten, grundSchaden(w, m), zone, w.ruestung, z, aus);
        lp -= aus.lp;
        z.ruestung -= aus.ruestung;
        z.helm &&= z.ruestung > 0;
      }
    }
    return n;
  }

  it('Tabelle für alle Waffen, die wichtigsten Fälle fest', () => {
    const zeilen: string[] = ['Schüsse bis aus (Kopf/Brust/Bauch/Beine), ohne Schutz | mit Weste und Helm; Bar mit allen Kugeln'];
    const tabelle = new Map<string, string>();
    for (const m of [2, 10, 25, 50]) {
      zeilen.push(`${m} m`);
      for (const w of schusswaffen) {
        const reihe = [false, true].map((g) => ZONEN.map((zone) => bisAus(w, m, zone, g)).join('/')).join(' | ');
        tabelle.set(`${w.id} ${m}`, reihe);
        zeilen.push(`  ${w.name.padEnd(9)}${reihe}`);
      }
    }
    console.log(zeilen.join('\n'));

    expect(tabelle.get('ampere 10')).toBe('1/3/3/4 | 1/4/4/4');
    expect(tabelle.get('ohm 10')).toBe('1/4/3/5 | 2/5/4/5');
    expect(tabelle.get('gray 10')).toBe('1/4/3/5 | 2/6/5/5');
    // Die Candela braucht am Körper immer nur einen Treffer, die Kelvin zwei, am Kopf reicht beiden einer.
    for (const m of [2, 10, 25, 50]) {
      expect(tabelle.get(`candela ${m}`)).toBe('1/1/1/2 | 1/1/1/2');
      expect(tabelle.get(`kelvin ${m}`)).toBe('1/2/2/2 | 1/2/2/2');
    }
    expect(tabelle.get('joule 10')).toBe('1/2/2/3 | 1/3/2/3');
    expect(tabelle.get('lux 10')).toBe('1/4/4/6 | 2/8/6/6');
    expect(tabelle.get('bar 2')).toMatch(/^1\/1\/1\/2/);
  });

  it('Dauerfeuer in der Simulation braucht genau so viele Treffer wie die Tabelle sagt', () => {
    for (const w of schusswaffen) {
      if (w.kugeln > 1) continue;
      for (const schutz of [false, true]) {
        const h = duell(w.id, 10, { schutz: [schutz ? 100 : 0, schutz] });
        let treffer = 0;
        for (let i = 0; i < 600 && h.z.lebt; i++) {
          h.sim.schritt([h.klicke(BRUST, 10)]);
          treffer += h.sim.ereignisse.filter((e) => e.art === 'treffer').length;
        }
        expect(h.z.lebt, w.id).toBe(false);
        expect(treffer, `${w.id} ${schutz ? 'mit' : 'ohne'} Weste`).toBe(bisAus(w, 9.8, ZONE_BRUST, schutz));
        expect(h.sim.statistik[0]).toMatchObject({ aus: 1, schaden: 100, schuesse: treffer, treffer });
        expect(h.sim.statistik[1]).toMatchObject({ aus: 0, tode: 1 });
      }
    }
  });
});

describe('Schrot und Zange', () => {
  it('Bar schickt je Schuss 8 verschiedene Kugeln los und wirkt nur aus der Nähe', () => {
    const w = waffe('bar');
    expect([w.kugeln, w.schaden]).toEqual([8, 15]);
    const mittel: number[] = [];
    for (const m of [2, 5, 10, 20]) {
      let summe = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const h = duell('bar', m, { daten: neueDaten(), seed });
        // Genug Leben, damit alle Kugeln zählen.
        h.z.lp = 200;
        const t = h.schuss(BRUST);
        expect(t.length).toBeLessThanOrEqual(8);
        expect(new Set(t.map((x) => `${x.x} ${x.y}`)).size).toBe(t.length);
        if (m === 2) expect(t.length, `Seed ${seed}`).toBe(8);
        summe += 200 - h.z.lp;
      }
      mittel.push(summe / 40);
    }
    // Ungeschützt reicht aus 2 m ein Schuss, auf 20 m kratzt er nur noch.
    expect(mittel[0]).toBeGreaterThanOrEqual(100);
    for (let i = 1; i < mittel.length; i++) expect(mittel[i]).toBeLessThan(mittel[i - 1]! * 0.8);
    expect(mittel[3]).toBeLessThan(15);
  });

  it('Zange: von vorn und von der Seite 40, von hinten 100, mit Weste 85 %', () => {
    const schlag = (blickZiel: number, ruestung: number): number => {
      const h = duell('zange', 1.2, { schutz: [ruestung, true] });
      h.z.gier = blickZiel;
      h.warte(3);
      h.sim.schritt([h.klicke(BRUST, 1.2)]);
      return 100 - h.z.lp;
    };
    expect(schlag(Math.PI, 0)).toBe(40);
    expect(schlag(Math.PI / 2, 0)).toBe(40);
    expect(schlag(0, 0)).toBe(100);
    expect(schlag(Math.PI, 100)).toBe(34);
    expect(schlag(0, 100)).toBe(85);
  });

  it('Zange reicht 1,7 m weit und nicht durch Wände; am Kopf zählt sie einfach', () => {
    const schlag = (m: number, karte?: (b: Bau) => void): number => {
      const h = duell('zange', m, karte ? { karte } : {});
      h.sim.schritt([h.klicke(KOPF, m)]);
      return 100 - h.z.lp;
    };
    // Der Kopf hat 0,135 m Radius: getroffen wird er bis 1,835 m Abstand.
    expect(schlag(1.8)).toBe(40);
    expect(schlag(1.88)).toBe(0);
    expect(schlag(1.5, (b) => b.quader(-1, 0, -0.8, 1, 3, -0.78, 'gips'))).toBe(0);
  });
});

describe('Durchschlag', () => {
  const HOLZ = materialNr('holz');
  const BLECH = materialNr('blech');
  const GIPS = materialNr('gips');
  const BETON = materialNr('beton');

  /** Schuss entlang +X von (0, 1, 0) aus. */
  function schiesse(bloecke: Block[], durchschlag: number, richtung: [number, number, number] = [1, 0, 0], start: [number, number, number] = [0, 1, 0]) {
    const bahn = new KugelBahn();
    verfolgeKugel(new Welt(bloecke, [], 0), daten, ...start, ...richtung, 100, durchschlag, bahn);
    const einschlaege = Array.from({ length: bahn.anzahl }, (_, i) => ({ art: bahn.art[i]!, t: bahn.t[i]!, n: [bahn.n[i * 3]!, bahn.n[i * 3 + 1]!, bahn.n[i * 3 + 2]!] }));
    return { bahn, einschlaege, durch: bahn.ende === 100, rest: bahn.kraftBei(99) };
  }
  const platte = (x: number, dicke: number, material: number): Block => quader(x, 0, -2, x + dicke, 3, 2, material);

  it('dünnes Holz, Blech und Gips kosten den von Hand gerechneten Anteil, dicker Beton hält jede Waffe auf', () => {
    // Rest = 1 - (Grundverlust + Dicke × Verlust je Meter / Durchschlagskraft)
    const faelle: [number, number, string, number][] = [
      [HOLZ, 0.05, 'ampere', 0.8825],
      [BLECH, 0.02, 'ampere', 0.828],
      [GIPS, 0.1, 'ampere', 0.88],
      [HOLZ, 0.05, 'lux', 0.84125],
      [GIPS, 0.1, 'bar', 0.73],
      [HOLZ, 0.05, 'candela', 0.890357],
    ];
    for (const [material, dicke, id, rest] of faelle) expect(schiesse([platte(4, dicke, material)], waffe(id).durchschlag).rest, `${id} durch ${dicke} m`).toBeCloseTo(rest, 5);
    for (const w of schusswaffen) {
      for (const [material, dicke] of [
        [HOLZ, 0.04],
        [BLECH, 0.01],
        [GIPS, 0.1],
      ] as const) expect(schiesse([platte(4, dicke, material)], w.durchschlag).rest, w.id).toBeGreaterThan(0.6);
      const s = schiesse([platte(4, 0.1, BETON)], w.durchschlag);
      expect(s.einschlaege.map((e) => e.art), w.id).toEqual([EINSCHLAG_ENDE]);
      expect([s.bahn.ende, s.rest]).toEqual([4, 0]);
    }
  });

  it('der Verlust wächst mit der Dicke, bis die Kugel stecken bleibt', () => {
    for (const [material, grenze] of [
      [HOLZ, 0.7],
      [GIPS, 0.5],
      [BLECH, 0.18],
      [BETON, 0.06],
    ] as const) {
      let vorher = 1;
      for (let dicke = 0.005; dicke < grenze; dicke += 0.005) {
        const { rest } = schiesse([platte(4, dicke, material)], 2);
        expect(rest).toBeLessThan(vorher);
        expect(rest).toBeGreaterThan(0);
        vorher = rest;
      }
      expect(schiesse([platte(4, grenze + 0.01, material)], 2).durch).toBe(false);
      // Schwache Waffen schaffen entsprechend weniger.
      expect(schiesse([platte(4, grenze * 0.45, material)], 0.8).durch).toBe(false);
    }
  });

  it('mehrere Schichten rechnen nacheinander, jede mit der Kraft, die übrig ist', () => {
    const s = schiesse([platte(3, 0.1, GIPS), platte(5, 0.1, GIPS), platte(7, 0.1, GIPS)], 2);
    // 0,88 · danach 0,88 × (1 - 0,07 - 0,1 / 1,76) = 0,7684 · danach 0,7684 × (1 - 0,07 - 0,1 / 1,5368) = 0,6646
    expect(s.bahn.kraftBei(4)).toBeCloseTo(0.88, 6);
    expect(s.bahn.kraftBei(6)).toBeCloseTo(0.7684, 4);
    expect(s.bahn.kraftBei(8)).toBeCloseTo(0.6646, 4);
    expect(s.bahn.kraftBei(2.9)).toBe(1);

    const viele = schiesse(Array.from({ length: 40 }, (_, i) => platte(2 + i, 0.1, GIPS)), 2);
    expect(viele.durch).toBe(false);
    expect(viele.bahn.ende).toBeGreaterThan(6);
    expect(viele.rest).toBe(0);
  });

  it('zwei Bretter ohne Fuge zählen wie ein doppelt dickes, schräge Schüsse haben den längeren Weg', () => {
    const doppelt = schiesse([platte(4, 0.05, HOLZ), platte(4.05, 0.05, HOLZ)], 2).rest;
    expect(doppelt).toBeCloseTo(schiesse([platte(4, 0.1, HOLZ)], 2).rest, 2);
    const w = Math.SQRT1_2;
    // 5 cm unter 45° sind 7,07 cm: 1 - (0,09 + 0,0707 × 1,1 / 2)
    expect(schiesse([quader(4, -20, -20, 4.05, 20, 20, HOLZ)], 2, [w, 0, w]).rest).toBeCloseTo(0.87111, 5);
  });

  it('Ein- und Austritt liegen genau auf Vorder- und Rückseite, auch bei schiefen Körpern', () => {
    const z = new Zufall(12);
    for (let i = 0; i < 1500; i++) {
      const wackel = (): number => z.zwischen(-0.15, 0.15);
      const ecken = [0, 1, 2, 3, 4, 5, 6, 7].map((e): [number, number, number] => [4 + (e & 1) * 0.4 + wackel(), (e & 2) * 0.6 + wackel(), (e & 4) * 0.3 - 0.6 + wackel()]);
      const block = { ...huelle(...ecken), material: HOLZ };
      const { ebenen, echteEbenen } = block.form;
      const mitte = [0, 1, 2].map((k) => ecken.reduce((summe, e) => summe + e[k]!, 0) / 8);
      const o: [number, number, number] = [z.zwischen(-1, 2), z.zwischen(-2, 3), z.zwischen(-3, 3)];
      const l = Math.hypot(mitte[0]! - o[0], mitte[1]! - o[1], mitte[2]! - o[2]);
      const r = [0, 1, 2].map((k) => (mitte[k]! - o[k]!) / l) as [number, number, number];
      /** Größter Abstand zu einer Seitenfläche bei der Entfernung t: außen positiv, auf der Oberfläche 0. */
      const abstand = (t: number): number => {
        let max = -Infinity;
        for (let e = 0; e < echteEbenen * 4; e += 4) max = Math.max(max, ebenen[e]! * (o[0] + r[0] * t) + ebenen[e + 1]! * (o[1] + r[1] * t) + ebenen[e + 2]! * (o[2] + r[2] * t) - ebenen[e + 3]!);
        return max;
      };
      const s = schiesse([block], 4, r, o);
      expect(s.einschlaege.map((e) => e.art)).toEqual([EINSCHLAG_EIN, EINSCHLAG_AUS]);
      const [ein, aus] = s.einschlaege.map((e) => ({ t: e.t, gegen: e.n[0]! * r[0] + e.n[1]! * r[1] + e.n[2]! * r[2] })) as [{ t: number; gegen: number }, { t: number; gegen: number }];
      expect(Math.abs(abstand(ein.t))).toBeLessThan(1e-9);
      expect(Math.abs(abstand(aus.t))).toBeLessThan(1e-9);
      expect(ein.t).toBeLessThan(l);
      expect(aus.t).toBeGreaterThan(l);
      expect(ein.gegen).toBeLessThan(0);
      expect(aus.gegen).toBeGreaterThan(0);
      expect(s.rest).toBeCloseTo(1 - 0.09 - ((aus.t - ein.t) * 1.1) / 4, 9);
    }
  });

  it('wer hinter einer dünnen Wand steht, bekommt den verringerten Schaden, hinter Beton keinen', () => {
    const hinter = (stoff: 'holz' | 'gips' | 'beton', dicke: number) => duell('ampere', 10, { karte: (b) => b.quader(-2, 0, -5, 2, 3, -5 + dicke, stoff) });
    // Auf 9,8 m bleiben 36,2 vom Schaden, davon 88,25 % durch 5 cm Holz und 88 % durch 10 cm Gips.
    expect(hinter('holz', 0.05).schuss(BRUST).map((t) => t.schaden)).toEqual([31]);
    expect(hinter('gips', 0.1).schuss(BRUST).map((t) => t.schaden)).toEqual([31]);
    expect(hinter('beton', 0.2).schuss(BRUST)).toEqual([]);

    const h = hinter('gips', 0.1);
    h.z.lp = 20;
    h.schuss(BRUST);
    expect(h.sim.ereignisse.find((e) => e.art === 'aus')).toMatchObject({ durchWand: true, kopf: false });
  });

  it('ein Gewehr trifft auch den Zweiten hinter dem Ersten, aber nur mit 55 %, eine Pistole nicht', () => {
    const reihe = duell('ampere', [10, 12]).schuss(BRUST);
    // 37 × 0,978^0,98 = 36,2 · 37 × 0,978^1,18 × 0,55 = 19,8
    expect(reihe.map((t) => [t.an, t.schaden])).toEqual([
      [1, 36],
      [2, 19],
    ]);
    expect(duell('lux', [10, 12]).schuss(BRUST).map((t) => t.an)).toEqual([1]);
  });

  it('die erste Kugel zerbricht eine Scheibe und verliert kaum Kraft, die zweite fliegt ungehindert', () => {
    const h = duell('ampere', 10, { karte: (b) => b.glas(-1, 0, -5.01, 1, 3, -5) });
    h.z.lp = 200;
    // 36,2 × (1 - 0,02 - 0,01 × 0,5 / 2) = 35,4
    expect(h.schuss(BRUST).map((t) => t.schaden)).toEqual([35]);
    expect(h.sim.ereignisse.filter((e) => e.art === 'glas').length).toBe(1);
    h.warte(30);
    expect(h.schuss(BRUST).map((t) => t.schaden)).toEqual([36]);
    expect(h.sim.ereignisse.filter((e) => e.art === 'glas')).toEqual([]);
  });

  it('20 cm Beton halten auf, 40 cm Holz nicht', () => {
    expect(schiesse([platte(4.1, 0.2, BETON)], 2).durch).toBe(false);
    expect(schiesse([platte(4, 0.4, HOLZ)], 2).durch).toBe(true);
  });

  it('derselbe Beton hält auch dann auf, wenn er in Holz steckt', () => {
    expect(schiesse([platte(4, 0.4, HOLZ), platte(4.1, 0.2, BETON)], 2).durch).toBe(false);
  });

  it('stecken Blöcke ineinander, zählt an jeder Stelle der härteste, egal in welcher Reihenfolge sie gebaut sind', () => {
    const z = new Zufall(8);
    const stoffe = [HOLZ, BLECH, GIPS, materialNr('glas'), materialNr('laub')];
    let ineinander = 0;
    for (let i = 0; i < 3000; i++) {
      const teile = Array.from({ length: z.ganzBis(2, 5) }, () => ({ ab: z.zwischen(2, 2.3), dicke: z.zwischen(0.01, 0.1), stoff: z.wahl(stoffe) }));
      // Von Hand: Jede Grenze teilt den Weg. In jedem Stück zählt der größte Verlust, der Grundverlust nur nach Luft.
      const grenzen = [...new Set(teile.flatMap((p) => [p.ab, p.ab + p.dicke]))].sort((a, b) => a - b);
      if (grenzen.some((g, j) => j > 0 && g - grenzen[j - 1]! < 0.001)) continue;
      let kraft = 1;
      let inLuft = true;
      for (let j = 1; j < grenzen.length; j++) {
        const [a, b] = [grenzen[j - 1]!, grenzen[j]!];
        const da = teile.filter((p) => p.ab <= a + 1e-9 && p.ab + p.dicke >= b - 1e-9).map((p) => daten.materialien[p.stoff]!);
        if (da.length > 1) ineinander++;
        const m = da.sort((p, q) => q.verlustProMeter - p.verlustProMeter)[0];
        if (m !== undefined) kraft -= (inLuft ? kraft * m.grundVerlust : 0) + ((b - a) * m.verlustProMeter) / 6;
        inLuft = m === undefined;
      }
      const name = JSON.stringify(teile);
      expect(schiesse(teile.map((p) => platte(p.ab, p.dicke, p.stoff)), 6).rest, name).toBeCloseTo(kraft, 6);
      expect(schiesse(teile.reverse().map((p) => platte(p.ab, p.dicke, p.stoff)), 6).rest, name).toBeCloseTo(kraft, 6);
    }
    expect(ineinander).toBeGreaterThan(2000);
  });

  // Fehler in ballistik.ts (verfolgeKugel): Die Dicke seit dem Eintritt wird mit der Kraft verglichen, die nach dem ersten
  // Teil noch übrig ist (`bis - drinAb > m.maxDicke * reserve`), statt mit der Kraft beim Eintritt. 60 cm Holz am Stück
  // lassen 58 % einer Ampere-Kugel durch, zwei aneinandergesetzte Hälften nichts.
  it.fails('eine Wand aus zwei Teilen hält genauso viel auf wie eine am Stück', () => {
    for (const material of [HOLZ, BLECH, GIPS]) {
      for (let dicke = 0.02; dicke < 0.8; dicke += 0.02) {
        const amStueck = schiesse([platte(4, dicke, material)], 2).rest;
        for (const teil of [0.25, 0.5, 0.75]) expect(schiesse([platte(4, dicke * teil, material), platte(4 + dicke * teil, dicke * (1 - teil), material)], 2).rest, `${dicke} m, geteilt bei ${teil}`).toBeCloseTo(amStueck, 6);
      }
    }
  });
});

describe('Streukegel', () => {
  const abgabe = (mehr: Partial<SchussAbgabe>): SchussAbgabe => ({ schuetze: 0, waffe: 0, ox: 0, oy: 0, oz: 0, gier: 0, neigung: 0, streuung: 0, seed: 1, anteil: 0, ...mehr });
  const r = { x: 0, y: 0, z: 0 };

  it('ohne Streuung fliegt die Kugel genau in Blickrichtung: Gier 0 nach -Z, positiv nach links, Neigung positiv nach oben', () => {
    for (const [gier, neigung, x, y, z] of [
      [0, 0, 0, 0, -1],
      [90, 0, -1, 0, 0],
      [180, 0, 0, 0, 1],
      [-90, 0, 1, 0, 0],
      [0, 30, 0, 0.5, -Math.sqrt(0.75)],
      [90, -60, -0.5, -Math.sqrt(0.75), 0],
    ] as const) {
      kugelRichtung(abgabe({ gier: gier * GRAD, neigung: neigung * GRAD }), 0, r);
      expect(r.x).toBeCloseTo(x, 12);
      expect(r.y).toBeCloseTo(y, 12);
      expect(r.z).toBeCloseTo(z, 12);
    }
  });

  /** Einschläge relativ zur Blickrichtung, geteilt durch den Kegelradius: [rechts, hoch]. */
  function bild(n: number, streuung: number): [number, number][] {
    return Array.from({ length: n }, (_, i) => {
      kugelRichtung(abgabe({ streuung, seed: Math.imul(i + 1, 0x9e3779b1) }), i % 8, r);
      return [r.x / -r.z / (streuung * GRAD), r.y / -r.z / (streuung * GRAD)];
    });
  }

  it('keine Kugel verlässt den Kegel, die Mitte ist bevorzugt, alle Richtungen kommen gleich oft vor', () => {
    const punkte = bild(20_000, 3);
    const weiten = punkte.map((p) => Math.hypot(...p));
    expect(Math.max(...weiten)).toBeLessThanOrEqual(1 + 1e-9);
    expect(Math.max(...weiten)).toBeGreaterThan(0.99);
    // Weite = u^0,7: Im halben Kegel liegen 0,5^(1/0,7) = 37 % statt 25 %.
    expect(Math.abs(weiten.filter((x) => x < 0.5).length / weiten.length - 0.3715)).toBeLessThan(0.02);
    const sektoren = new Array<number>(10).fill(0);
    for (const [x, y] of punkte) sektoren[Math.floor((Math.atan2(y, x) / (2 * Math.PI) + 0.5) * 10) % 10]!++;
    for (const s of sektoren) expect(Math.abs(s - 2000), `${s} von 2000`).toBeLessThan(200);
  });

  it('jede Weite kommt in jeder Richtung gleich oft vor', () => {
    const N = 32_000;
    const faecher = new Array<number>(32).fill(0);
    for (const [x, y] of bild(N, 3)) {
      const richtung = Math.floor((Math.atan2(y, x) / (2 * Math.PI) + 0.5) * 8) % 8;
      const weite = Math.min(3, Math.floor(Math.hypot(x, y) ** (1 / 0.7) * 4));
      faecher[richtung * 4 + weite]!++;
    }
    // 1000 je Fach, zufällige Schwankung 31.
    expect(Math.min(...faecher)).toBeGreaterThan(850);
    expect(Math.max(...faecher)).toBeLessThan(1150);
  });
});

describe('Reihenfolge im Takt', () => {
  it('wer im selben Takt früher abdrückt, gewinnt, unabhängig von der Spielernummer', () => {
    for (const [ich, gegner] of [
      [0.7, 0.3],
      [0.3, 0.7],
    ] as const) {
      const h = duell('candela', 15);
      const zurueck = h.klicke(BRUST, 15, gegner);
      h.sim.schritt([h.klicke(BRUST, 15, ich), { ...zurueck, gier: Math.PI, klickGier: Math.PI }]);
      expect([h.a.lebt, h.z.lebt]).toEqual([ich < gegner, gegner < ich]);
    }
  });

  it('eigene Leute halten Kugeln weder auf, noch werden sie getroffen', () => {
    const h = duell('lux', [5, 10]);
    h.z.team = h.a.team;
    expect(h.schuss(BRUST).map((t) => t.an)).toEqual([2]);
  });
});
