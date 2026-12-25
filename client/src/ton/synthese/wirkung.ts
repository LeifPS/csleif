import type { Zufall } from '../../../../shared/mathe/zufall.ts';
import { TAU, blatt, bumm, druckstoss, gleitfilter, koerner, moden, putze, rauschen, saettige, stoss, streu, surren, zufallFuer, type Blatt, type Klang } from './grund.ts';
import { aufLautheit } from './lautheit.ts';
import { PLATTE, STAB, gleiten, koerper, relais, schlag, schnarren } from './mechanik.ts';

interface Form {
  dauer: number;
  laut: number;
  /** Abtastrate in Hz, sonst die volle. */
  rate?: number;
  baue(b: Blatt, z: Zufall): void;
}

export const EINSCHLAG_VARIANTEN = 3;
/** Einschläge nach der Art aus materialien.json. */
export const EINSCHLAEGE: Record<string, Form> = {
  staub: {
    dauer: 0.32,
    laut: -25,
    baue(b, z) {
      druckstoss(b, 0, 0.0004, 0.5);
      stoss(b, z, 0, 2, { ab: 0.009, hell: 7000, dumpf: 1300, ueber: 300 });
      bumm(b, 0, 0.35, 240, 120, 0.01, 0.018);
      stoss(b, z, 0.01, 0.4, { an: 0.012, ab: 0.05, hell: 5000, dumpf: 2200, ueber: 1200 });
      koerner(b, z, 0.03, 0.16, { dauer: 0.22, anzahl: 16, von: 1500, bis: 5200, ab: 0.0012, drang: 1.3 });
    },
  },
  funken: {
    dauer: 0.42,
    laut: -23.5,
    baue(b, z) {
      druckstoss(b, 0, 0.0002, 0.6);
      stoss(b, z, 0, 1.6, { ab: 0.004, hell: 14000, ueber: 1500 });
      moden(b, 0, 0.5, koerper(z, streu(z, 860, 0.25), PLATTE, 0.07, 0.05), 0.00006);
      koerner(b, z, 0.004, 0.2, { dauer: 0.16, anzahl: 34, von: 4200, bis: 12000, ab: 0.0007, drang: 1.7 });
    },
  },
  splitter: {
    dauer: 0.28,
    laut: -25,
    baue(b, z) {
      stoss(b, z, 0, 1.8, { ab: 0.005, hell: 6500, dumpf: 1800, ueber: 350 });
      const ton = streu(z, 1, 0.14);
      moden(b, 0, 0.8, [[410 * ton, 0.02, 1], [730 * ton, 0.014, 0.9], [1260 * ton, 0.009, 0.7], [2100 * ton, 0.006, 0.6]], 0.0002);
      koerner(b, z, 0.004, 0.4, { dauer: 0.07, anzahl: 14, von: 900, bis: 3600, ab: 0.0025, drang: 1.4 });
    },
  },
  glas: {
    dauer: 0.42,
    laut: -24,
    baue(b, z) {
      stoss(b, z, 0, 1.2, { ab: 0.003, hell: 16000, ueber: 2500 });
      moden(b, 0, 0.36, koerper(z, streu(z, 2350, 0.12), [1, 1.61, 2.3, 3.2, 4.4], 0.05, 0.1), 0.00004);
      koerner(b, z, 0.01, 0.22, { dauer: 0.24, anzahl: 26, von: 3600, bis: 13000, ab: 0.012, drang: 1.5 });
    },
  },
  erde: {
    dauer: 0.26,
    laut: -27,
    baue(b, z) {
      bumm(b, 0, 0.32, 170, 82, 0.012, 0.024, 0.0015);
      stoss(b, z, 0, 4, { an: 0.0015, ab: 0.017, hell: 1100, dumpf: 420, ueber: 180 });
      koerner(b, z, 0.02, 0.22, { dauer: 0.16, anzahl: 22, von: 800, bis: 2800, ab: 0.0018, drang: 1.3 });
    },
  },
  spritzer: {
    dauer: 0.42,
    laut: -25,
    baue(b, z) {
      stoss(b, z, 0, 1.9, { an: 0.0008, ab: 0.012, hell: 4500, dumpf: 1200, ueber: 380 });
      stoss(b, z, 0.004, 0.8, { an: 0.012, ab: 0.07, hell: 11000, dumpf: 4800, ueber: 2000 });
      for (let i = 0; i < 12; i++) {
        const hz = 600 * 4.5 ** z.f();
        const ab = 0.004 + 5 / hz;
        surren(b, 0.02 + 0.22 * z.f(), ab * 5, (x) => hz * (1 + 11 * x), (x) => 0.13 * Math.exp(-x / ab) * Math.min(1, x / 0.001));
      }
    },
  },
};

export const VORBEIFLUG_VARIANTEN = 4;
const EINZELN: Record<string, Form> = {
  // Peitschenknall und Zischen, das beim Vorbeiziehen dumpfer wird.
  vorbeiflug: {
    dauer: 0.24,
    laut: -20,
    baue(b, z) {
      druckstoss(b, 0.004, 0.00016, 0.9);
      druckstoss(b, 0.00428, 0.00016, -0.8);
      const zisch = blatt(0.22, b.rate);
      zisch.d.set(rauschen(zisch.d.length, z));
      const von = streu(z, 5200, 0.2);
      gleitfilter(zisch.d, b.rate, 'band', (t) => 900 + (von - 900) / (1 + (t / 0.032) ** 2), 1.6);
      for (let i = 0; i < zisch.d.length; i++) {
        const t = i / b.rate;
        b.d[i]! += zisch.d[i]! * 1.5 * Math.min(1, (t / 0.005) ** 2) * Math.exp(-t / 0.036);
      }
    },
  },
  // Funkenschlag und das Klirren des Anzugs von innen, dumpf und körpernah.
  getroffen: {
    dauer: 0.4,
    laut: -17,
    baue(b, z) {
      druckstoss(b, 0, 0.0009, 0.8);
      stoss(b, z, 0, 2.4, { ab: 0.016, hell: 3600, dumpf: 700, gleit: 0.015, ueber: 160 });
      bumm(b, 0, 0.34, 175, 82, 0.016, 0.04);
      stoss(b, z, 0, 1.2, { ab: 0.03, hell: 1500, dumpf: 700, ueber: 350 });
      schnarren(b, z, 0.006, 0.13, 0.75, 0.05, [900, 1750, 3300]);
      saettige(b.d, 1.7);
      koerner(b, z, 0.01, 0.22, { dauer: 0.22, anzahl: 26, von: 2600, bis: 8200, ab: 0.0012, drang: 1.6 });
    },
  },
  glasbruch: {
    dauer: 1.5,
    laut: -17,
    baue(b, z) {
      druckstoss(b, 0, 0.0004, 0.5);
      stoss(b, z, 0, 1.8, { ab: 0.02, nach: 0.12, rest: 0.25, hell: 16000, dumpf: 7000, ueber: 1300 });
      moden(b, 0, 0.3, koerper(z, 820, PLATTE, 0.09, 0.1), 0.0001);
      koerner(b, z, 0, 0.4, { dauer: 0.22, anzahl: 150, von: 1900, bis: 13000, ab: 0.009, drang: 1.6 });
      // Scherben fallen und schlagen auf: von etwa 0,3 s an in Schüben.
      koerner(b, z, 0.26, 0.3, { dauer: 0.55, anzahl: 130, von: 2600, bis: 12500, ab: 0.014, drang: 1.3 });
      koerner(b, z, 0.6, 0.14, { dauer: 0.75, anzahl: 40, von: 3200, bis: 10500, ab: 0.024, drang: 1.8 });
    },
  },
  // Der Anzug fällt aus: Prasseln, der Umformer läuft tief aus, dann sackt die Figur zusammen.
  abschalten: {
    dauer: 1.35,
    laut: -19,
    baue(b, z) {
      relais(b, z, 0, 0.55, 2);
      koerner(b, z, 0, 0.42, { dauer: 0.42, anzahl: 70, von: 1800, bis: 7600, ab: 0.0013, drang: 1.8 });
      const tief = streu(z, 1, 0.05);
      surren(b, 0.01, 0.8, (t) => tief * (46 + 620 * Math.exp(-t / 0.17)), (t) => 0.3 * Math.min(1, t / 0.006) * Math.exp(-t / 0.24) * (0.72 + 0.28 * Math.sin(TAU * 27 * t)), [1, 0.55, 0.42, 0.28, 0.2, 0.12]);
      relais(b, z, streu(z, 0.19, 0.1), 0.3, 1.6);
      const fall = streu(z, 0.46, 0.06);
      stoss(b, z, fall, 3.2, { an: 0.003, ab: 0.03, hell: 900, dumpf: 380, ueber: 120 });
      bumm(b, fall, 0.42, 120, 58, 0.016, 0.045, 0.002);
      schlag(b, z, fall + 0.012, 0.28, 1.7);
      schlag(b, z, fall + streu(z, 0.13, 0.1), 0.2, 1.3);
      gleiten(b, z, fall + 0.14, 0.16, 0.14, 1.4);
    },
  },
  'schlag/nichts': { dauer: 0.26, laut: -29, baue: (b, z) => schwung(b, z) },
  'schlag/wand': {
    dauer: 0.46,
    laut: -21,
    baue(b, z) {
      schwung(b, z);
      schlag(b, z, 0.055, 0.95, 1.5);
      moden(b, 0.055, 0.4, koerper(z, 520, STAB, 0.1, 0.1), 0.00012);
      bumm(b, 0.055, 0.35, 190, 95, 0.012, 0.03);
    },
  },
  'schlag/figur': {
    dauer: 0.42,
    laut: -19.5,
    baue(b, z) {
      schwung(b, z);
      stoss(b, z, 0.05, 2.8, { ab: 0.016, hell: 2600, dumpf: 600, ueber: 160 });
      bumm(b, 0.05, 0.5, 165, 74, 0.014, 0.045);
      schnarren(b, z, 0.055, 0.16, 0.75, 0.07, [1150, 2700, 4600]);
      koerner(b, z, 0.055, 0.35, { dauer: 0.18, anzahl: 44, von: 2400, bis: 8800, ab: 0.0011, drang: 1.5 });
    },
  },
  // Nach einer Blendung: hohes, leises Pfeifen aus drei nah verstimmten Tönen.
  pfeifen: {
    dauer: 5,
    laut: -30,
    rate: 24000,
    baue(b) {
      for (const [hz, p] of [[3100, 1], [3107, 0.7], [4650, 0.3]] as const) surren(b, 0, 5, () => hz, (t) => p * 0.2 * Math.min(1, t / 0.03) * (1 - t / 5) ** 1.6);
    },
  },
};

function schwung(b: Blatt, z: Zufall): void {
  const luft = blatt(0.2, b.rate);
  luft.d.set(rauschen(luft.d.length, z));
  gleitfilter(luft.d, b.rate, 'band', (t) => 420 + 1700 * Math.exp(-(((t - 0.055) / 0.035) ** 2)), 2.2);
  for (let i = 0; i < luft.d.length; i++) b.d[i]! += luft.d[i]! * 0.7 * Math.exp(-(((i / b.rate - 0.055) / 0.034) ** 2));
}

/**
 * Rückmeldung für den Schützen: trockene Töne auf dem Raster des Stromnetzes (Vielfache von 200 Hz), dazu ein Kontaktklick.
 * Körper ist ein kurzer tiefer Tupfer, Kopf ein heller Zweiklang, der Helm klackt stumpf, Ausschalten fällt eine Quinte.
 */
const RUECKMELDUNG: Record<string, Form> = {
  koerper: {
    dauer: 0.09,
    laut: -26,
    baue(b, z) {
      moden(b, 0, 0.6, [[800, 0.014, 1], [1600, 0.007, 0.45]], 0.0001);
      relais(b, z, 0, 0.22, 0.8);
    },
  },
  kopf: {
    dauer: 0.24,
    laut: -21.5,
    baue(b, z) {
      moden(b, 0, 0.6, [[1600, 0.045, 1], [2400, 0.05, 0.9], [4800, 0.02, 0.35]], 0.00005);
      relais(b, z, 0, 0.3, 0.6);
    },
  },
  helm: {
    dauer: 0.17,
    laut: -22,
    baue(b, z) {
      moden(b, 0, 0.6, [[1040, 0.022, 1], [1530, 0.02, 0.9], [2310, 0.014, 0.8], [3490, 0.009, 0.6]], 0.00008);
      stoss(b, z, 0, 0.7, { ab: 0.004, hell: 6500, ueber: 900 });
    },
  },
  aus: {
    dauer: 0.36,
    laut: -20.5,
    baue(b, z) {
      relais(b, z, 0, 0.4, 1.2);
      moden(b, 0, 0.6, [[1200, 0.04, 1], [2400, 0.018, 0.35]], 0.0001);
      moden(b, 0.075, 0.75, [[800, 0.075, 1], [1600, 0.035, 0.4], [400, 0.06, 0.5]], 0.0001);
      relais(b, z, 0.075, 0.3, 1.4);
    },
  },
  ausKopf: {
    dauer: 0.42,
    laut: -19.5,
    baue(b, z) {
      relais(b, z, 0, 0.35, 0.8);
      moden(b, 0, 0.55, [[2400, 0.06, 1], [3600, 0.05, 0.7], [4800, 0.025, 0.3]], 0.00005);
      moden(b, 0.075, 0.75, [[1200, 0.05, 0.6], [800, 0.085, 1], [1600, 0.045, 0.5], [400, 0.06, 0.45]], 0.0001);
      relais(b, z, 0.075, 0.3, 1.4);
    },
  },
};

function baue(f: Form, name: string): Klang {
  const b = blatt(f.dauer, f.rate);
  f.baue(b, zufallFuer(name));
  return aufLautheit({ rate: b.rate, kanaele: [putze(b.d, b.rate, Math.min(0.05, f.dauer / 5))] }, f.laut);
}

export const einschlag = (art: string, variante: number): Klang => baue(EINSCHLAEGE[art]!, `einschlag/${art}/${variante}`);
export const treffer = (art: string): Klang => baue(RUECKMELDUNG[art]!, `treffer/${art}`);
export const wirkung = (name: string, variante: number): Klang => baue(EINZELN[name]!, `${name}/${variante}`);
export const TREFFER_ARTEN = Object.keys(RUECKMELDUNG);
