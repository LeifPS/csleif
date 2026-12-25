import { describe, expect, it } from 'vitest';
import { neueDaten, waffenNr } from '../shared/daten/daten.ts';
import { Bau } from '../shared/karten/bau.ts';
import { Zufall } from '../shared/mathe/zufall.ts';
import { PLATZ_PRIMAER, T_DUCKEN, T_LINKS, T_RECHTS, T_SPRUNG, T_VOR, T_ZURUECK, leererBefehl } from '../shared/sim/befehl.ts';
import {
  ANZAHL_GELENKE,
  G_BECKEN,
  G_BRUST_OBEN,
  G_BRUST_UNTEN,
  G_ELLBOGEN_L,
  G_ELLBOGEN_R,
  G_FUSS_L,
  G_FUSS_R,
  G_HALS,
  G_HAND_L,
  G_HAND_R,
  G_HUEFTE_L,
  G_HUEFTE_R,
  G_KNIE_L,
  G_KNIE_R,
  G_KOPF,
  G_SCHULTER_L,
  G_SCHULTER_R,
  ZONE_BAUCH,
  ZONE_BEINE,
  ZONE_BRUST,
  ZONE_KOPF,
  berechneHaltung,
  trefferZone,
  type HaltungsZustand,
} from '../shared/sim/haltung.ts';
import { gibWaffe } from '../shared/sim/handhabung.ts';
import { neuerModus } from '../shared/sim/modi/index.ts';
import { Simulation } from '../shared/sim/simulation.ts';
import { Spieler, augenHoehe, kopiereSpieler } from '../shared/sim/spieler.ts';
import { stehender, takt, umgebung } from './hilfe.ts';

type Punkt = [number, number, number];

const daten = neueDaten();

const zustand = (mehr: Partial<HaltungsZustand> = {}): HaltungsZustand => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, gier: 0, neigung: 0, duck: 0, amBoden: true, gangPhase: 0, gangStaerke: 0, ...mehr });

/** Gelenke eines Zustands als Punkte. */
function haltung(s: HaltungsZustand): Punkt[] {
  const g = new Float64Array(ANZAHL_GELENKE * 3);
  berechneHaltung(s, daten, g);
  return Array.from({ length: ANZAHL_GELENKE }, (_, i) => [g[i * 3]!, g[i * 3 + 1]!, g[i * 3 + 2]!]);
}

const weite = (a: Punkt, b: Punkt): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const STEIL = 89 * (Math.PI / 180);

function zufallsZustand(z: Zufall): HaltungsZustand {
  const tempo = z.wahr(0.3) ? 0 : z.zwischen(0, 6);
  const richtung = z.zwischen(-Math.PI, Math.PI);
  return zustand({
    x: z.zwischen(-50, 50),
    y: z.zwischen(-5, 12),
    z: z.zwischen(-50, 50),
    vx: Math.cos(richtung) * tempo,
    vz: Math.sin(richtung) * tempo,
    gier: z.zwischen(-Math.PI, Math.PI),
    neigung: z.wahr(0.2) ? z.wahl([-STEIL, STEIL]) : z.zwischen(-STEIL, STEIL),
    duck: z.wahr(0.6) ? z.ganz(2) : z.f(),
    amBoden: z.wahr(0.75),
    gangPhase: z.zwischen(0, 2 * Math.PI),
    gangStaerke: z.f(),
  });
}

/** Haltungen, die im Spiel ständig vorkommen. */
const HALTUNGEN: [string, HaltungsZustand][] = [
  ['stehend', zustand()],
  ['geduckt', zustand({ duck: 1 })],
  ['laufend', zustand({ vz: -5, gangPhase: 0.4, gangStaerke: 0.9 })],
  ['seitlich laufend', zustand({ vx: 5, gangPhase: 2.8, gangStaerke: 0.9 })],
  ['geduckt gehend', zustand({ vz: -1.9, duck: 1, gangPhase: 5, gangStaerke: 0.34 })],
  ['springend', zustand({ vz: -5, amBoden: false, gangPhase: 1, gangStaerke: 0.25 })],
  ['geduckt springend', zustand({ vz: -5, duck: 1, amBoden: false, gangStaerke: 0.25 })],
  ['Blick steil nach oben', zustand({ neigung: STEIL })],
  ['Blick steil nach unten', zustand({ neigung: -STEIL, duck: 0.5 })],
];

describe('Körperbau', () => {
  it('Arme und Beine behalten in jeder Haltung ihre Länge', () => {
    const glieder: [number, number, number][] = [
      [G_SCHULTER_L, G_ELLBOGEN_L, 0.29],
      [G_SCHULTER_R, G_ELLBOGEN_R, 0.29],
      [G_ELLBOGEN_L, G_HAND_L, 0.27],
      [G_ELLBOGEN_R, G_HAND_R, 0.27],
      [G_HUEFTE_L, G_KNIE_L, 0.46],
      [G_HUEFTE_R, G_KNIE_R, 0.46],
      [G_KNIE_L, G_FUSS_L, 0.46],
      [G_KNIE_R, G_FUSS_R, 0.46],
      [G_HUEFTE_L, G_HUEFTE_R, 0.2],
      [G_SCHULTER_L, G_SCHULTER_R, 0.386],
      [G_KOPF, G_HALS, 0.1726],
    ];
    const z = new Zufall(1);
    for (let i = 0; i < 20_000; i++) {
      const s = zufallsZustand(z);
      const g = haltung(s);
      for (const [a, b, laenge] of glieder) {
        const abweichung = Math.abs(weite(g[a]!, g[b]!) - laenge);
        if (!(abweichung < 0.003)) expect.fail(`Gelenke ${a}-${b}: ${weite(g[a]!, g[b]!)} statt ${laenge} bei ${JSON.stringify(s)}`);
      }
      // Der Rumpf staucht sich beim Ducken nur wenig.
      expect(weite(g[G_BRUST_OBEN]!, g[G_BECKEN]!)).toBeGreaterThan(0.4);
      expect(weite(g[G_BRUST_OBEN]!, g[G_BECKEN]!)).toBeLessThan(0.49);
    }
  });

  it('der Kopf sitzt 2 cm über dem Auge und über dem ganzen Körper, die Füße nie unter dem Boden', () => {
    const z = new Zufall(2);
    for (let i = 0; i < 20_000; i++) {
      const s = zufallsZustand(z);
      const g = haltung(s);
      const auge = s.y + 1.64 - 0.5 * s.duck;
      const kopf = g[G_KOPF]!;
      expect(kopf[1]).toBeCloseTo(auge + 0.02, 9);
      expect([kopf[0], kopf[2]]).toEqual([s.x, s.z]);
      // Von oben nach unten: Kopf, Hals, Schultern, Brust, Bauch, Becken, Hüften.
      const reihe = [G_KOPF, G_HALS, G_SCHULTER_L, G_BRUST_OBEN, G_BRUST_UNTEN, G_BECKEN, G_HUEFTE_L].map((k) => g[k]![1]);
      for (let k = 1; k < reihe.length; k++) expect(reihe[k]).toBeLessThan(reihe[k - 1]!);
      for (const k of [G_KNIE_L, G_KNIE_R, G_FUSS_L, G_FUSS_R]) expect(g[k]![1]).toBeLessThan(g[G_BRUST_OBEN]![1]);
      // Knöchel liegen mindestens 9 cm über der Standfläche.
      for (const k of [G_FUSS_L, G_FUSS_R]) expect(g[k]![1]).toBeGreaterThan(s.y + 0.0899);
    }
  });

  it('der Scheitel bleibt unter der Körperhöhe, damit er nie durch eine Decke ragt', () => {
    for (const duck of [0, 0.25, 0.5, 0.75, 1]) {
      const scheitel = haltung(zustand({ duck }))[G_KOPF]![1] + 0.135;
      expect(scheitel).toBeLessThanOrEqual(1.8 - 0.5 * duck);
      expect(scheitel).toBeGreaterThan(1.8 - 0.5 * duck - 0.02);
    }
  });

  it('dreht sich als Ganzes mit dem Blick', () => {
    const z = new Zufall(3);
    for (let i = 0; i < 2000; i++) {
      const s = { ...zufallsZustand(z), x: 0, y: 0, z: 0, gier: 0 };
      const g = z.zwischen(-Math.PI, Math.PI);
      const [c, n] = [Math.cos(g), Math.sin(g)];
      // Positive Gier dreht von -Z nach -X.
      const dreh = (x: number, w: number): [number, number] => [x * c + w * n, -x * n + w * c];
      const [vx, vz] = dreh(s.vx, s.vz);
      const gedreht = haltung({ ...s, vx, vz, gier: g });
      haltung(s).forEach((p, k) => {
        const [x, w] = dreh(p[0], p[2]);
        expect(weite(gedreht[k]!, [x, p[1], w]), `Gelenk ${k}`).toBeLessThan(1e-9);
      });
    }
  });

  it('die Hände halten die Waffe in Blickrichtung, die rechte Hand rechts', () => {
    for (let grad = -89; grad <= 89; grad += 5) {
      const n = (grad * Math.PI) / 180;
      const g = haltung(zustand({ neigung: n }));
      const [l, r] = [g[G_HAND_L]!, g[G_HAND_R]!];
      const schulterHoehe = (g[G_SCHULTER_L]![1] + g[G_SCHULTER_R]![1]) / 2;
      const vorn = (p: Punkt): number => -p[2] * Math.cos(n) + (p[1] - schulterHoehe) * Math.sin(n);
      expect(vorn(l), `linke Hand bei ${grad}°`).toBeCloseTo(0.5, 2);
      expect(vorn(r), `rechte Hand bei ${grad}°`).toBeCloseTo(0.27, 2);
      expect(r[0]).toBeGreaterThan(l[0] + 0.05);
    }
  });
});

describe('Beine', () => {
  it('schwingen in Laufrichtung, auch wenn man seitwärts oder rückwärts läuft', () => {
    for (const [taste, laengs, quer] of [
      [T_VOR, 2, 0],
      [T_ZURUECK, 2, 0],
      [T_RECHTS, 0, 2],
      [T_LINKS, 0, 2],
    ] as const) {
      const u = umgebung([]);
      const s = stehender();
      let laengsMax = 0;
      let querMax = 0;
      let hub = 0;
      for (let i = 0; i < 180; i++) {
        takt(s, u, taste);
        if (i < 60) continue;
        const g = haltung(s);
        laengsMax = Math.max(laengsMax, Math.abs(g[G_FUSS_L]![laengs] - g[G_FUSS_R]![laengs]));
        querMax = Math.max(querMax, Math.abs(g[G_FUSS_L]![quer] - g[G_FUSS_R]![quer]));
        hub = Math.max(hub, g[G_FUSS_L]![1] - s.y - 0.09);
      }
      expect(laengsMax).toBeGreaterThan(0.6);
      expect(querMax).toBeLessThan(0.25);
      expect(hub).toBeGreaterThan(0.1);
    }
  });

  it('beim Laufen und beim Loslassen bewegen sich die Füße gleichmäßig', () => {
    expect(groessterFussSprung(0)).toBeLessThan(0.08);
  });

  it('auch beim Gegenlenken springen die Füße nicht', () => {
    expect(groessterFussSprung(T_RECHTS)).toBeLessThan(0.15);
  });

  /** Läuft nach links, drückt dann `danach` und misst die größte Fußbewegung je Takt gegenüber dem Körper. */
  function groessterFussSprung(danach: number): number {
    let max = 0;
    for (let vorlauf = 60; vorlauf < 100; vorlauf++) {
      const u = umgebung([]);
      const s = stehender();
      let vorher: Punkt[] | null = null;
      for (let i = 0; i < vorlauf + 20; i++) {
        takt(s, u, i < vorlauf ? T_LINKS : danach);
        const g = haltung({ ...s, x: 0, y: 0, z: 0 });
        if (vorher !== null && i > 40) for (const k of [G_FUSS_L, G_FUSS_R]) max = Math.max(max, weite(g[k]!, vorher[k]!));
        vorher = g;
      }
    }
    return max;
  }
});

/** Erwarteter Körper für Treffer: Zone, Gelenke an beiden Enden, Radius in m. */
const RUMPF_UND_BEINE: [number, number, number, number][] = [
  [ZONE_KOPF, G_KOPF, G_KOPF, 0.135],
  [ZONE_BRUST, G_BRUST_OBEN, G_BRUST_UNTEN, 0.19],
  [ZONE_BRUST, G_SCHULTER_L, G_SCHULTER_R, 0.09],
  [ZONE_BRUST, G_HALS, G_BRUST_OBEN, 0.08],
  [ZONE_BAUCH, G_BRUST_UNTEN, G_BECKEN, 0.17],
  [ZONE_BEINE, G_HUEFTE_L, G_KNIE_L, 0.09],
  [ZONE_BEINE, G_HUEFTE_R, G_KNIE_R, 0.09],
  [ZONE_BEINE, G_KNIE_L, G_FUSS_L, 0.075],
  [ZONE_BEINE, G_KNIE_R, G_FUSS_R, 0.075],
];
/** Arme zählen als Brust, aber nur, wenn auf dem Strahl sonst nichts liegt. */
const ARME: [number, number, number, number][] = [
  [ZONE_BRUST, G_SCHULTER_L, G_ELLBOGEN_L, 0.06],
  [ZONE_BRUST, G_SCHULTER_R, G_ELLBOGEN_R, 0.06],
  [ZONE_BRUST, G_ELLBOGEN_L, G_HAND_L, 0.055],
  [ZONE_BRUST, G_ELLBOGEN_R, G_HAND_R, 0.055],
];

/**
 * Vergleichsrechnung ohne die Formeln aus haltung.ts: Der Strahl tastet sich so weit vor, wie der nächste Punkt
 * des Körpers entfernt ist, bis er die Oberfläche berührt. `knapp` heißt: gestreift, das Ergebnis ist Rundungssache.
 */
function tasteAb(g: Punkt[], o: Punkt, d: Punkt): { t: number; zone: number; knapp: boolean } {
  let knapp = false;
  const erster = (teile: [number, number, number, number][]): [number, number, number][] => {
    const treffer: [number, number, number][] = [];
    for (const [zone, ga, gb, r] of teile) {
      const a = g[ga]!;
      const b = g[gb]!;
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const l2 = ab[0]! ** 2 + ab[1]! ** 2 + ab[2]! ** 2;
      let t = 0;
      let naechster = Infinity;
      for (let i = 0; i < 400 && t < 40; i++) {
        const p = [o[0] + d[0] * t - a[0], o[1] + d[1] * t - a[1], o[2] + d[2] * t - a[2]];
        const f = l2 === 0 ? 0 : Math.max(0, Math.min(1, (p[0]! * ab[0]! + p[1]! * ab[1]! + p[2]! * ab[2]!) / l2));
        const frei = Math.hypot(p[0]! - ab[0]! * f, p[1]! - ab[1]! * f, p[2]! - ab[2]! * f) - r;
        naechster = Math.min(naechster, frei);
        if (frei < 1e-8) {
          treffer.push([t, zone, r]);
          break;
        }
        t += frei;
      }
      if (naechster >= 1e-8 && naechster < 1e-4) knapp = true;
    }
    return treffer.sort((x, y) => x[0] - y[0]);
  };
  const koerper = erster(RUMPF_UND_BEINE);
  const treffer = koerper.length > 0 ? koerper : erster(ARME);
  if (treffer.length === 0) return { t: -1, zone: -1, knapp };
  const [bester, zweiter] = treffer;
  if (zweiter !== undefined && zweiter[1] !== bester![1] && zweiter[0] - bester![0] < 1e-4) knapp = true;
  return { t: bester![0], zone: bester![1], knapp };
}

describe('Trefferzonen', () => {
  const g = new Float64Array(ANZAHL_GELENKE * 3);
  const aus = { t: 0, zone: 0 };
  const treffe = (s: HaltungsZustand, o: Punkt, d: Punkt): { t: number; zone: number } | null => {
    berechneHaltung(s, daten, g);
    return trefferZone(g, ...o, ...d, aus) ? { ...aus } : null;
  };

  /** Strahl aus beliebiger Richtung auf einen Punkt in der Nähe des Körpers. */
  function zufallsStrahl(z: Zufall, s: HaltungsZustand): [Punkt, Punkt] {
    const ziel: Punkt = [s.x + z.zwischen(-0.6, 0.6), s.y + z.zwischen(-0.1, 1.9 - 0.5 * s.duck), s.z + z.zwischen(-0.6, 0.6)];
    let r: Punkt = [0, 0, 0];
    let l = 0;
    while (l < 0.1 || l > 1) {
      r = [z.zwischen(-1, 1), z.zwischen(-1, 1), z.zwischen(-1, 1)];
      l = Math.hypot(...r);
    }
    const d: Punkt = [r[0] / l, r[1] / l, r[2] / l];
    const fern = z.zwischen(2, 20);
    return [[ziel[0] - d[0] * fern, ziel[1] - d[1] * fern, ziel[2] - d[2] * fern], d];
  }

  function vergleiche(z: Zufall, s: HaltungsZustand, name: string, zahl: number[]): void {
    const [o, d] = zufallsStrahl(z, s);
    const soll = tasteAb(haltung(s), o, d);
    if (soll.knapp) {
      zahl[5]!++;
      return;
    }
    const ist = treffe(s, o, d) ?? { t: -1, zone: -1 };
    zahl[soll.zone + 1]!++;
    if (ist.zone !== soll.zone || Math.abs(ist.t - soll.t) > 1e-3) expect.fail(`${name}: Zone ${ist.zone} bei ${ist.t}, erwartet ${soll.zone} bei ${soll.t}, Strahl ${JSON.stringify([o, d])}, ${JSON.stringify(s)}`);
  }

  it('stimmen in jeder Haltung mit dem Körper an den Gelenken überein', () => {
    const z = new Zufall(7);
    for (const [name, s] of HALTUNGEN) {
      const zahl = [0, 0, 0, 0, 0, 0];
      for (let i = 0; i < 1500; i++) vergleiche(z, { ...s, gier: z.zwischen(-Math.PI, Math.PI) }, name, zahl);
      // Daneben, Kopf, Brust, Bauch, Beine: Alles muss vorkommen, sonst prüft der Vergleich nichts.
      for (const n of zahl.slice(0, 5)) expect(n, `${name}: ${zahl.join(' ')}`).toBeGreaterThan(10);
      expect(zahl[5]).toBeLessThan(15);
    }
    const zahl = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 8000; i++) vergleiche(z, zufallsZustand(z), 'Zufall', zahl);
    expect(zahl[5]).toBeLessThan(80);
  });

  it('geradeaus auf gleicher Höhe trifft immer den Kopf, egal wohin das Ziel blickt oder läuft', () => {
    const z = new Zufall(8);
    for (let i = 0; i < 3000; i++) {
      const s = zufallsZustand(z);
      const w = z.zwischen(-Math.PI, Math.PI);
      const fern = z.zwischen(0.8, 60);
      // Der Schütze steht oder hockt genauso hoch wie das Ziel und blickt waagerecht zu ihm.
      const d: Punkt = [-Math.sin(w), 0, -Math.cos(w)];
      const schuetze = Object.assign(new Spieler(0), { duck: s.duck });
      const o: Punkt = [s.x - d[0] * fern, s.y + augenHoehe(schuetze, daten), s.z - d[2] * fern];
      const t = treffe(s, o, d);
      expect(t?.zone).toBe(ZONE_KOPF);
      expect(t!.t).toBeCloseTo(fern - Math.sqrt(0.135 ** 2 - 0.02 ** 2), 6);
    }
    // Wer steht, schießt geradeaus über einen Geduckten hinweg.
    expect(treffe(zustand({ duck: 1 }), [0, 1.64, 10], [0, 0, -1])).toBeNull();
  });

  it('Kopf, Brust, Bauch und Beine liegen von vorn da, wo man sie erwartet', () => {
    const zone = (hoehe: number, seite: number, duck = 0): number => treffe(zustand({ duck, gier: Math.PI }), [seite, hoehe, 10], [0, 0, -1])?.zone ?? -1;
    expect([1.78, 1.66, 1.3, 1.15, 0.95, 0.3, 1.82].map((h) => zone(h, h < 0.5 ? 0.13 : 0))).toEqual([ZONE_KOPF, ZONE_KOPF, ZONE_BRUST, ZONE_BRUST, ZONE_BAUCH, ZONE_BEINE, -1]);
    expect([1.28, 1.16, 0.8, 0.45, 1.32].map((h) => zone(h, 0, 1))).toEqual([ZONE_KOPF, ZONE_KOPF, ZONE_BRUST, ZONE_BAUCH, -1]);
    // Neben dem Kopf, zwischen den Schienbeinen und einen halben Meter daneben ist Luft.
    expect([zone(1.7, 0.15), zone(0.2, 0), zone(1.2, 0.5)]).toEqual([-1, -1, -1]);
  });

  it('eine Hand vor dem Gesicht schützt nicht, allein getroffen zählt sie als Körper', () => {
    // Blick 25° nach oben: Die linke Hand liegt für einen Schützen von vorn genau vor dem Kopf.
    const s = zustand({ neigung: 25 * (Math.PI / 180), gier: Math.PI });
    const hand = haltung(s)[G_HAND_L]!;
    expect(Math.abs(hand[1] - 1.66)).toBeLessThan(0.05);
    const t = treffe(s, [hand[0], hand[1], 10], [0, 0, -1]);
    expect(t?.zone).toBe(ZONE_KOPF);
    expect(t!.t).toBeGreaterThan(9.8);
    // Von der Seite ist hinter derselben Hand nichts.
    expect(treffe(s, [10, hand[1], hand[2]], [-1, 0, 0])).toMatchObject({ zone: ZONE_BRUST });
  });
});

describe('Treffer im Spiel', () => {
  it('jedes sichtbare Körperteil eines wild laufenden Ziels ist genau dort treffbar, wo es zu sehen war', () => {
    const d = neueDaten();
    for (const w of d.waffen) Object.assign(w.streuung, { stand: 0, hocke: 0, lauf: 0, sprung: 0, landung: 0, proSchuss: 0 });
    const bau = new Bau();
    bau.quader(-120, -1, -120, 120, 0, 120, 'beton');
    const leer = { beginne: () => {}, steuere: () => false, vorTakt: () => {}, nachTakt: () => {}, beiAus: () => {} };
    const sim = new Simulation({ karte: bau.fertig('test', 'Test'), modus: Object.assign(neuerModus('schiessstand'), leer), seed: 1, daten: d });
    const a = sim.neuerSpieler('Schütze', false);
    const ziel = sim.neuerSpieler('Ziel', false);
    a.team = 2;
    ziel.team = 1;
    sim.stelleAuf(a, 0, 0, 0, 0);
    sim.stelleAuf(ziel, 0, 0, -12, Math.PI);
    gibWaffe(a, waffenNr('ampere'), d);
    a.platz = PLATZ_PRIMAER;

    const z = new Zufall(9);
    const spur: Spieler[] = [];
    const lauf = leererBefehl();
    const zonen = [0, 0, 0, 0];
    let schuesse = 0;
    for (let i = 0; i < 12_000; i++) {
      if (z.wahr(0.06)) {
        lauf.tasten = 0;
        for (const t of [T_VOR, T_ZURUECK, T_LINKS, T_RECHTS]) if (z.wahr(0.4)) lauf.tasten |= t;
        if (z.wahr(0.25)) lauf.tasten |= T_DUCKEN;
        if (z.wahr(0.25)) lauf.tasten |= T_SPRUNG;
        lauf.gier = z.zwischen(-Math.PI, Math.PI);
        lauf.neigung = z.zwischen(-STEIL, STEIL);
      }
      if (Math.hypot(ziel.x, ziel.z + 12) > 6) {
        // Zurück zur Mitte, damit das Ziel nicht davonläuft.
        lauf.gier = Math.atan2(ziel.x, ziel.z + 12);
        lauf.tasten = T_VOR;
      }
      const b = leererBefehl();
      let soll: { t: number; zone: number; knapp: boolean } | null = null;
      let punkt: Punkt = [0, 0, 0];
      if (i > 30 && i % 8 === 0) {
        // Der Schütze sieht das Ziel, wie es vor 1 bis 11 Takten stand, und zielt auf eines der Gelenke.
        const alter = z.ganzBis(1, 11);
        const damals = haltung(spur.at(-alter)!);
        const gelenk = damals[z.ganz(ANZAHL_GELENKE)]!;
        const auge: Punkt = [a.vorX, a.vorAuge, a.vorZ];
        const l = weite(gelenk, auge);
        const r: Punkt = [(gelenk[0] - auge[0]) / l, (gelenk[1] - auge[1]) / l, (gelenk[2] - auge[2]) / l];
        soll = tasteAb(damals, auge, r);
        punkt = [auge[0] + r[0] * soll.t, auge[1] + r[1] * soll.t, auge[2] + r[2] * soll.t];
        Object.assign(b, { klick: true, klickGier: Math.atan2(-r[0], -r[2]), klickNeigung: Math.asin(r[1]), sichtTakt: sim.takt - alter });
        a.primMag = 28;
        a.stufe = 0;
      }
      // Genug Leben, um auch einen Kopftreffer zu überstehen.
      ziel.lp = 200;
      ziel.langsam = 0;
      sim.schritt([b, lauf]);
      const bild = new Spieler(1);
      kopiereSpieler(ziel, bild);
      spur.push(bild);
      if (soll === null || soll.knapp) continue;
      schuesse++;
      const treffer = sim.ereignisse.filter((e) => e.art === 'treffer');
      expect(treffer.length, `Schuss in Takt ${i}`).toBe(1);
      const t = treffer[0]!;
      expect(t.zone).toBe(soll.zone);
      expect(weite([t.x, t.y, t.z], punkt)).toBeLessThan(0.002);
      zonen[t.zone]!++;
    }
    expect(schuesse).toBeGreaterThan(1400);
    for (const n of zonen) expect(n).toBeGreaterThan(80);
  });
});
