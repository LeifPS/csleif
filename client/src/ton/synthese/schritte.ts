import type { Zufall } from '../../../../shared/mathe/zufall.ts';
import { blatt, bumm, filter, koerner, moden, putze, stoss, streu, surren, zufallFuer, type Blatt, type Klang } from './grund.ts';
import { aufLautheit } from './lautheit.ts';
import { PLATTE, STAB, koerper, schlag } from './mechanik.ts';

/** Ein Schuhabsatz trifft auf den Untergrund. `wucht` 1 ist ein Laufschritt, der Ballen kommt mit weniger. */
type Tritt = (b: Blatt, z: Zufall, t: number, wucht: number) => void;

interface Untergrund {
  /** Lautheit eines Laufschritts in LUFS in Bezugsentfernung. */
  laut: number;
  dauer: number;
  /** s zwischen Absatz und Ballen. */
  rollen: number;
  tritt: Tritt;
}

/** Dumpfer Kern jedes Schritts: das Gewicht der Figur. */
function gewicht(b: Blatt, z: Zufall, t: number, pegel: number, hz: number, ab: number): void {
  bumm(b, t, pegel, streu(z, hz * 1.7, 0.08), streu(z, hz, 0.08), 0.012, ab, 0.0015);
}

export const UNTERGRUND: Record<string, Untergrund> = {
  // Beton, Gips, Glas: trockenes Klopfen, danach reibt die Sohle.
  hart: {
    laut: -25,
    dauer: 0.24,
    rollen: 0.062,
    tritt(b, z, t, w) {
      gewicht(b, z, t, 0.26 * w, 96, 0.02);
      stoss(b, z, t, 2.6 * w, { an: 0.0004, ab: 0.0075, hell: 5200, dumpf: 1500, gleit: 0.008, ueber: 330 });
      moden(b, t, 0.5 * w, [[streu(z, 430, 0.05), 0.013, 1], [streu(z, 1040, 0.05), 0.009, 1], [streu(z, 1690, 0.05), 0.006, 0.7]], 0.0003);
      stoss(b, z, t + 0.012, 0.42 * w, { an: 0.012, ab: 0.024, hell: 5200, ueber: 1900 });
    },
  },

  // Stahl und Blech: die Platte schwingt hohl mit.
  metall: {
    laut: -24,
    dauer: 0.5,
    rollen: 0.07,
    tritt(b, z, t, w) {
      gewicht(b, z, t, 0.26 * w, 84, 0.03);
      stoss(b, z, t, 1.6 * w, { an: 0.0003, ab: 0.004, hell: 7000, dumpf: 2500, ueber: 400 });
      moden(b, t, 0.5 * w, koerper(z, streu(z, 176, 0.09), PLATTE, 0.13, -0.05), 0.00045);
      moden(b, t, 0.16 * w, koerper(z, streu(z, 1310, 0.08), PLATTE.slice(0, 6), 0.05, 0.2), 0.0001);
    },
  },

  // Gitterrost: dünn und klirrend, mehrere Stäbe scheppern nacheinander nach.
  gitter: {
    laut: -23.5,
    dauer: 0.36,
    rollen: 0.058,
    tritt(b, z, t, w) {
      gewicht(b, z, t, 0.16 * w, 118, 0.016);
      stoss(b, z, t, 1.4 * w, { ab: 0.004, hell: 9000, ueber: 450 });
      for (let i = 0; i < 6; i++) {
        const wann = i === 0 ? t : t + 0.004 + 0.045 * z.f();
        moden(b, wann, (i === 0 ? 0.42 : 0.24 * (0.4 + z.f())) * w, koerper(z, streu(z, 1240, 0.28), [1, 1.53, 2.21, 3.05, 4.1], 0.042, 0.05), 0.00006);
      }
    },
  },

  // Holzdielen: warmes, hohles Pochen, manchmal knarrt es.
  holz: {
    laut: -25,
    dauer: 0.34,
    rollen: 0.068,
    tritt(b, z, t, w) {
      gewicht(b, z, t, 0.3 * w, 88, 0.04);
      stoss(b, z, t, 1.6 * w, { an: 0.0005, ab: 0.006, hell: 3400, dumpf: 1100, ueber: 260 });
      const ton = streu(z, 1, 0.09);
      moden(b, t, 0.95 * w, [[196 * ton, 0.05, 1], [331 * ton, 0.036, 0.95], [522 * ton, 0.026, 0.8], [784 * ton, 0.02, 0.85], [1190 * ton, 0.013, 0.7], [1730 * ton, 0.007, 0.5]], 0.0004);
      if (w === 1 && z.wahr(0.4)) knarren(b, z, t + 0.05, 0.11);
    },
  },

  // Erde, Gummi, Laub: gedämpfter Tritt mit leisem Krümeln.
  weich: {
    laut: -27.5,
    dauer: 0.28,
    rollen: 0.075,
    tritt(b, z, t, w) {
      gewicht(b, z, t, 0.24 * w, 70, 0.03);
      stoss(b, z, t, 5.5 * w, { an: 0.003, ab: 0.026, hell: 720, dumpf: 330, gleit: 0.02, ueber: 170 });
      stoss(b, z, t + 0.004, 0.75 * w, { an: 0.012, ab: 0.034, hell: 3000, dumpf: 1500, ueber: 900 });
      koerner(b, z, t + 0.005, 0.16 * w, { dauer: 0.1, anzahl: 22, von: 1100, bis: 3400, ab: 0.0016, drang: 1.3 });
    },
  },

  // Kies: viele Steinchen, die knirschend nachgeben.
  kies: {
    laut: -24,
    dauer: 0.36,
    rollen: 0.095,
    tritt(b, z, t, w) {
      gewicht(b, z, t, 0.16 * w, 82, 0.024);
      stoss(b, z, t, 1.6 * w, { an: 0.004, ab: 0.026, hell: 1900, dumpf: 800, ueber: 320 });
      koerner(b, z, t, 0.42 * w, { dauer: 0.12, anzahl: 95, von: 1100, bis: 6800, ab: 0.0019, drang: 1.25 });
      koerner(b, z, t + 0.01, 0.16 * w, { dauer: 0.17, anzahl: 60, von: 2600, bis: 9000, ab: 0.0009, drang: 1.1 });
    },
  },

  // Fliesen: heller, klatschender Schritt mit kurzem Porzellanton.
  fliese: {
    laut: -24.5,
    dauer: 0.22,
    rollen: 0.05,
    tritt(b, z, t, w) {
      gewicht(b, z, t, 0.26 * w, 128, 0.014);
      stoss(b, z, t, 1.7 * w, { ab: 0.0026, hell: 13000, dumpf: 6500, ueber: 1100 });
      moden(b, t, 0.52 * w, [[streu(z, 1880, 0.03), 0.017, 1], [streu(z, 2960, 0.03), 0.012, 0.9], [streu(z, 4380, 0.03), 0.009, 0.7], [streu(z, 730, 0.05), 0.01, 0.6]], 0.00007);
      if (w === 1 && z.wahr(0.3)) surren(b, t + 0.03, 0.045, (x) => 1500 + 5200 * x, (x) => 0.035 * Math.sin((Math.PI * x) / 0.045), [1, 0.4, 0.25]);
    },
  },

  // Flaches Wasser: Klatschen, Spritzer und aufsteigende Blasen.
  wasser: {
    laut: -23.5,
    dauer: 0.42,
    rollen: 0.09,
    tritt(b, z, t, w) {
      gewicht(b, z, t, 0.16 * w, 90, 0.022);
      stoss(b, z, t, 1.7 * w, { an: 0.005, ab: 0.03, hell: 3200, dumpf: 900, gleit: 0.03, ueber: 330 });
      stoss(b, z, t + 0.008, 0.95 * w, { an: 0.022, ab: 0.06, hell: 9500, dumpf: 4200, gleit: 0.06, ueber: 1700 });
      for (let i = 0; i < 16; i++) blase(b, z, t + 0.02 + 0.16 * z.f() ** 1.2, 0.2 * w * (0.3 + z.f()), 380 * 5 ** z.f());
      for (let i = 0; i < 3; i++) blase(b, z, t + 0.13 + 0.12 * z.f(), 0.1 * w, streu(z, 2300, 0.4));
    },
  },

  // Scherben: brechendes Glas unter der Sohle, das lauteste und längste Geräusch.
  scherben: {
    laut: -20.5,
    dauer: 0.46,
    rollen: 0.085,
    tritt(b, z, t, w) {
      gewicht(b, z, t, 0.18 * w, 95, 0.02);
      stoss(b, z, t, 1.8 * w, { ab: 0.007, hell: 9000, dumpf: 3000, ueber: 420 });
      koerner(b, z, t, 0.4 * w, { dauer: 0.1, anzahl: 60, von: 2400, bis: 12500, ab: 0.0035, drang: 1.3 });
      koerner(b, z, t + 0.015, 0.2 * w, { dauer: 0.24, anzahl: 34, von: 3400, bis: 11500, ab: 0.018, drang: 1.5 });
      stoss(b, z, t + 0.01, 0.34 * w, { an: 0.01, ab: 0.05, hell: 15000, ueber: 4200 });
    },
  },

  // Leitersprosse: ein klarer Rohrton, die Halterung klappert nach.
  leiter: {
    laut: -25,
    dauer: 0.55,
    rollen: 0.085,
    tritt(b, z, t, w) {
      gewicht(b, z, t, 0.22 * w, 105, 0.018);
      stoss(b, z, t, 0.8 * w, { an: 0.0005, ab: 0.005, hell: 4200, dumpf: 1700, ueber: 500 });
      const ton = streu(z, 304, 0.07);
      if (w === 1) moden(b, t, 0.62, STAB.map((r, i) => [ton * r, [0.24, 0.17, 0.1, 0.05, 0.03][i]!, [0.8, 1, 0.75, 0.45, 0.25][i]!] as const), 0.00012);
      else schlag(b, z, t, 0.22, 1.3);
    },
  },
};

/** Luftblase im Wasser: kurzer Sinus, der nach oben wandert. */
function blase(b: Blatt, z: Zufall, t: number, pegel: number, hz: number): void {
  const ab = 0.006 + 6 / hz;
  const steigt = streu(z, 9, 0.6);
  surren(b, t, ab * 5, (x) => hz * (1 + steigt * x), (x) => pegel * Math.exp(-x / ab) * Math.min(1, x / 0.0012));
}

/** Reibung in Schüben: Die Diele ruckt 100-mal je Sekunde weiter. */
function knarren(b: Blatt, z: Zufall, t: number, dauer: number): void {
  const hz = streu(z, 105, 0.2);
  for (let i = 0; i < dauer * hz; i++) {
    const f = i / (dauer * hz);
    moden(b, t + i / hz / (1 + 0.35 * f), 0.075 * Math.sin(Math.PI * f), [[streu(z, 690, 0.02), 0.006, 1], [streu(z, 1180, 0.02), 0.004, 0.8]], 0.0002);
  }
}

export const SCHRITT_VARIANTEN = 5;
export const SPRUNG_VARIANTEN = 2;
const SPRUNG_RATE = 32000;

const mono = (b: Blatt, laut: number, ausblenden = 0.03): Klang => aufLautheit({ rate: b.rate, kanaele: [putze(b.d, b.rate, ausblenden)] }, laut);

export function schritt(art: string, variante: number): Klang {
  const u = UNTERGRUND[art]!;
  const z = zufallFuer(`schritt/${art}/${variante}`);
  const b = blatt(u.dauer);
  u.tritt(b, z, 0, 1);
  u.tritt(b, z, streu(z, u.rollen, 0.12), streu(z, 0.42, 0.2));
  return mono(b, u.laut);
}

/** Absprung: Die Sohle stößt sich ab, der Anzug raschelt. Leiser als ein Schritt. */
export function sprung(art: string, variante: number): Klang {
  const u = UNTERGRUND[art]!;
  const z = zufallFuer(`sprung/${art}/${variante}`);
  const b = blatt(0.42, SPRUNG_RATE);
  u.tritt(b, z, 0, 0.6);
  stoss(b, z, 0.01, 0.34, { an: 0.05, ab: 0.06, hell: 3400, dumpf: 1700, ueber: 700 });
  return mono(b, u.laut - 2, 0.06);
}

/** Landung: beide Füße fast zugleich, Gewicht im Keller, Ausrüstung klappert nach. */
export function landung(art: string, variante: number): Klang {
  const u = UNTERGRUND[art]!;
  const z = zufallFuer(`landung/${art}/${variante}`);
  const b = blatt(0.5, SPRUNG_RATE);
  u.tritt(b, z, 0, 1);
  u.tritt(b, z, streu(z, 0.021, 0.25), 0.9);
  filter(b.d, SPRUNG_RATE, 'tiefregal', 260, 0.7, 3);
  bumm(b, 0, 0.42, 130, 58, 0.02, 0.05, 0.002);
  schlag(b, z, streu(z, 0.055, 0.15), 0.13, 1.2);
  schlag(b, z, streu(z, 0.098, 0.15), 0.07, 0.9);
  stoss(b, z, 0.02, 0.3, { an: 0.03, ab: 0.05, hell: 2600, ueber: 600 });
  return mono(b, u.laut + 3.5, 0.08);
}
