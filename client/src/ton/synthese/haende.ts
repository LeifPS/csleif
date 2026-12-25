import type { Zufall } from '../../../../shared/mathe/zufall.ts';
import { blatt, bumm, moden, putze, stoss, streu, surren, zufallFuer, type Blatt, type Klang } from './grund.ts';
import { aufLautheit } from './lautheit.ts';
import { gleiten, relais, schlag, type Stoff } from './mechanik.ts';

/** Wie sich eine Waffe in der Hand anhört. */
interface Griff {
  /** 0.6 kleine Pistole bis 2.4 Maschinengewehr: tiefer, träger, länger. */
  groesse: number;
  stoff: Stoff;
  /** Tonhöhe des Ladens in Hz am Ende des Durchladens. */
  ladeton: number;
  /** Dauer des Ziehens in s, wie in waffen.json: Der letzte Klick fällt auf das Ende. */
  ziehen: number;
}

export const GRIFFE: Record<string, Griff> = {
  zange: { groesse: 1.2, stoff: 'stahl', ladeton: 0, ziehen: 0.6 },
  lux: { groesse: 0.62, stoff: 'stahl', ladeton: 3200, ziehen: 0.55 },
  bel: { groesse: 0.85, stoff: 'messing', ladeton: 1600, ziehen: 0.55 },
  joule: { groesse: 1.15, stoff: 'stahl', ladeton: 900, ziehen: 0.75 },
  baud: { groesse: 0.75, stoff: 'stahl', ladeton: 2600, ziehen: 0.7 },
  pascal: { groesse: 0.95, stoff: 'stahl', ladeton: 700, ziehen: 0.75 },
  bar: { groesse: 1.6, stoff: 'stahl', ladeton: 500, ziehen: 0.9 },
  gray: { groesse: 1.1, stoff: 'stahl', ladeton: 1900, ziehen: 0.9 },
  ampere: { groesse: 1.35, stoff: 'kupfer', ladeton: 800, ziehen: 0.95 },
  ohm: { groesse: 1.05, stoff: 'keramik', ladeton: 1200, ziehen: 0.95 },
  kelvin: { groesse: 1.15, stoff: 'stahl', ladeton: 2300, ziehen: 1 },
  candela: { groesse: 2, stoff: 'stahl', ladeton: 600, ziehen: 1.25 },
  newton: { groesse: 2.4, stoff: 'stahl', ladeton: 400, ziehen: 1.3 },
};

/** Reihenfolge wie HG_* in shared/sim/handhabung.ts. */
export const HANDGRIFFE = ['ziehen', 'leer', 'raus', 'rein', 'durchladen', 'patrone', 'zoom'] as const;
export type Handgriff = (typeof HANDGRIFFE)[number];
export const PATRONEN_VARIANTEN = 3;

const stoffrascheln = (b: Blatt, z: Zufall, t: number, pegel: number): void => stoss(b, z, t, pegel, { an: 0.045, ab: 0.05, hell: 4200, dumpf: 1800, ueber: 600 });

/** Kurzes Aufladen: Der Wandler zieht hoch und rastet ein. */
function laden(b: Blatt, t: number, dauer: number, pegel: number, hz: number): void {
  if (hz === 0) return;
  surren(b, t, dauer, (x) => hz * (0.45 + 0.55 * (x / dauer) ** 0.7), (x) => pegel * Math.sin(Math.PI * Math.min(1, x / dauer) ** 1.6), [1, 0.35, 0.3, 0.12]);
}

const FORMEN: Record<Handgriff, (g: Griff) => { dauer: number; laut: number; baue(b: Blatt, z: Zufall): void }> = {
  ziehen: (g) => ({
    dauer: g.ziehen + 0.16,
    laut: -31,
    baue(b, z) {
      stoffrascheln(b, z, 0, 0.42);
      schlag(b, z, 0.06, 0.3, g.groesse, g.stoff);
      gleiten(b, z, 0.12, g.ziehen * 0.3, 0.16, g.groesse);
      schlag(b, z, g.ziehen * 0.55, 0.26, g.groesse * 0.8, g.stoff);
      laden(b, g.ziehen * 0.55, g.ziehen * 0.42, 0.045, g.ladeton);
      relais(b, z, g.ziehen - 0.03, 0.42, 0.8 + g.groesse * 0.5);
    },
  }),
  // Tot: Der Kontakt schaltet, aber es kommt nichts.
  leer: (g) => ({
    dauer: 0.16,
    laut: -30,
    baue(b, z) {
      relais(b, z, 0, 0.6, 0.7 + g.groesse * 0.5);
      bumm(b, 0.002, 0.2, 210, 140, 0.01, 0.014);
      stoss(b, z, 0.012, 0.14, { an: 0.004, ab: 0.018, hell: 9000, ueber: 3500 });
    },
  }),
  raus: (g) => ({
    dauer: 0.2 + 0.2 * g.groesse,
    laut: -29.5,
    baue(b, z) {
      relais(b, z, 0, 0.45, g.groesse);
      gleiten(b, z, 0.02, 0.07 + 0.09 * g.groesse, 0.5, g.groesse);
      schlag(b, z, 0.09 + 0.1 * g.groesse, 0.4, g.groesse * 0.9, g.stoff);
      stoffrascheln(b, z, 0.12, 0.16);
    },
  }),
  rein: (g) => ({
    dauer: 0.24 + 0.16 * g.groesse,
    laut: -27.5,
    baue(b, z) {
      gleiten(b, z, 0, 0.05 + 0.05 * g.groesse, 0.42, g.groesse);
      const fest = 0.045 + 0.05 * g.groesse;
      schlag(b, z, fest, 0.85, g.groesse * 1.15, g.stoff);
      relais(b, z, fest + 0.022, 0.4, g.groesse);
      bumm(b, fest, 0.3, 180 / g.groesse ** 0.4, 95 / g.groesse ** 0.4, 0.015, 0.03);
    },
  }),
  // Meldet "bereit": kommt mit dem Ende des Nachladens und muss deshalb kurz sein.
  durchladen: (g) => ({
    dauer: 0.24 + 0.08 * g.groesse,
    laut: -26.5,
    baue(b, z) {
      schlag(b, z, 0, 0.5, g.groesse, g.stoff);
      gleiten(b, z, 0.006, 0.03 + 0.02 * g.groesse, 0.45, g.groesse);
      schlag(b, z, 0.035 + 0.025 * g.groesse, 0.95, g.groesse * 0.9, g.stoff);
      laden(b, 0.04, 0.09 + 0.05 * g.groesse, 0.07, g.ladeton);
    },
  }),
  patrone: () => ({
    dauer: 0.24,
    laut: -28,
    baue(b, z) {
      schlag(b, z, 0, 0.32, 0.8);
      gleiten(b, z, 0.012, 0.075, 0.42, 1.1);
      schlag(b, z, streu(z, 0.085, 0.1), 0.6, 1.2);
      moden(b, 0.086, 0.12, [[streu(z, 620, 0.06), 0.03, 1], [streu(z, 1510, 0.06), 0.02, 0.6]], 0.0002);
    },
  }),
  zoom: (g) => ({
    dauer: 0.2,
    laut: -32,
    baue(b, z) {
      relais(b, z, 0, 0.3, 0.7);
      surren(b, 0.008, 0.11, (t) => (520 + 2600 * t) / Math.sqrt(g.groesse), (t) => 0.1 * Math.sin((Math.PI * t) / 0.11), [1, 0.6, 0.4, 0.3, 0.2]);
      relais(b, z, 0.118, 0.42, 0.9);
    },
  }),
};

/** Weniger als die volle Rate spart ein Drittel des Speichers; über 16 kHz haben die Griffe nichts zu sagen. */
const HAND_RATE = 32000;

export function hand(griff: Handgriff, waffe: string, variante = 0): Klang {
  const f = FORMEN[griff](GRIFFE[waffe]!);
  const b = blatt(f.dauer, HAND_RATE);
  f.baue(b, zufallFuer(`hand/${griff}/${waffe}/${variante}`));
  return aufLautheit({ rate: b.rate, kanaele: [putze(b.d, b.rate, 0.03)] }, f.laut);
}
