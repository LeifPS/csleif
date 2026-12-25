import type { Zufall } from '../../../../shared/mathe/zufall.ts';
import { ausDerFerne, type Ferne } from './ferne.ts';
import { RATE, TAU, blatt, bumm, druckstoss, filter, kamm, koerner, moden, putze, saettige, stoss, streu, surren, zufallFuer, type Blatt, type Klang } from './grund.ts';
import { aufLautheit } from './lautheit.ts';
import { FEDER, GLOCKE, STAB, gleiten, koerper, relais, schlag, schnarren, spule } from './mechanik.ts';

interface Waffenklang {
  /** Länge des nahen Klangs in s. */
  dauer: number;
  /** Lautheit nah und fern in LUFS, bevor die Entfernung wirkt. */
  laut: number;
  fern: Ferne;
  /** Entladung: alles, was über die Stadt trägt. */
  knall(b: Blatt, z: Zufall): void;
  /** Mechanik und Nachschlag: nur nah zu hören. */
  nachschlag(b: Blatt, z: Zufall): void;
}

/** Je Waffe ein eigener Aufbau. Das Merkmal aus docs/GESTALTUNG.md ist jeweils eine hörbare Schicht. */
export const WAFFENKLANG: Record<string, Waffenklang> = {
  // Runde Linse: heller, trockener Schnapp mit gläsernem Nachklang.
  lux: {
    dauer: 0.42,
    laut: -17,
    fern: { tief: 2300, hall: 0.9 },
    knall(b, z) {
      druckstoss(b, 0, 0.0003, 0.9);
      stoss(b, z, 0, 2.4, { ab: 0.0095, nach: 0.045, rest: 0.12, hell: 15000, dumpf: 3000, gleit: 0.018, ueber: 700 });
      stoss(b, z, 0.0004, 1.6, { ab: 0.018, hell: 3200, dumpf: 1500, ueber: 900 });
      spule(b, z, 0, 0.5, 3400, 620, 0.004, 0.009);
      saettige(b.d, 1.5);
      bumm(b, 0, 0.42, 290, 150, 0.012, 0.022);
    },
    nachschlag(b, z) {
      moden(b, 0.0004, 0.2, [[streu(z, 3170, 0.01), 0.06, 1], [streu(z, 4790, 0.01), 0.045, 0.8], [streu(z, 6920, 0.01), 0.03, 0.55]]);
      schlag(b, z, 0.036, 0.16, 0.62);
      schlag(b, z, streu(z, 0.071, 0.06), 0.2, 0.55);
    },
  },

  // Glocke als Mündung: rund und hohl, jeder Schuss schlägt den Messingtrichter an.
  bel: {
    dauer: 0.5,
    laut: -16.5,
    fern: { tief: 1700, hall: 1.1 },
    knall(b, z) {
      druckstoss(b, 0, 0.0007, 0.75);
      stoss(b, z, 0, 2.2, { ab: 0.012, nach: 0.05, rest: 0.15, hell: 6500, dumpf: 1300, gleit: 0.016, ueber: 260 });
      stoss(b, z, 0.0004, 3, { ab: 0.026, hell: 1200, dumpf: 800, ueber: 420 });
      filter(b.d, b.rate, 'glocke', 780, 1.3, 6);
      saettige(b.d, 1.5);
      bumm(b, 0, 0.5, 210, 98, 0.018, 0.034);
      moden(b, 0, 0.5, koerper(z, 400, GLOCKE, 0.095, 0.2), 0.0002);
    },
    nachschlag(b, z) {
      schlag(b, z, 0.045, 0.13, 0.95, 'messing');
      schlag(b, z, streu(z, 0.092, 0.06), 0.17, 1.1, 'messing');
    },
  },

  // Ein dicker Kondensator: tiefer Schlag, danach lädt er hörbar wieder auf und das Relais meldet sich.
  joule: {
    dauer: 0.78,
    laut: -12.5,
    fern: { tief: 1050, hall: 2 },
    knall(b, z) {
      druckstoss(b, 0, 0.0013, 1);
      druckstoss(b, 0.0034, 0.0016, 0.45);
      stoss(b, z, 0, 3, { ab: 0.022, nach: 0.1, rest: 0.16, hell: 10000, dumpf: 1100, gleit: 0.03, ueber: 90 });
      stoss(b, z, 0.0005, 3.4, { ab: 0.045, nach: 0.12, rest: 0.2, hell: 900, dumpf: 520, gleit: 0.05, ueber: 260 });
      spule(b, z, 0, 0.55, 1500, 180, 0.007, 0.016);
      saettige(b.d, 2.1, 0.15);
      bumm(b, 0, 0.75, 150, 52, 0.028, 0.08);
      moden(b, 0, 0.3, [[streu(z, 312, 0.02), 0.045, 1], [streu(z, 545, 0.02), 0.03, 0.8], [streu(z, 893, 0.02), 0.02, 0.6]], 0.0004);
    },
    nachschlag(b, z) {
      schlag(b, z, 0.055, 0.16, 1.5);
      surren(b, 0.07, 0.25, (t) => 700 + 2600 * (t / 0.25) ** 1.4, (t) => 0.034 * Math.sin(Math.PI * Math.min(1, t / 0.25)) ** 0.7, [1, 0.5, 0.35, 0.2]);
      relais(b, z, streu(z, 0.322, 0.01), 0.15, 1.5);
    },
  },

  // Kühlrippen: jeder Schuss ist ein winziges Flattern aus vier Takten, durch die Rippen metallisch gefärbt.
  baud: {
    dauer: 0.24,
    laut: -17,
    fern: { tief: 2100, hall: 0.8 },
    knall(b, z) {
      for (let i = 0; i < 4; i++) {
        const t = i * 0.0044;
        const p = 0.72 ** i;
        druckstoss(b, t, 0.00022, 0.8 * p);
        stoss(b, z, t, 2.4 * p, { ab: 0.0034, hell: 12000, dumpf: 4000, ueber: 1000 });
        moden(b, t, 0.5 * p, [[i % 2 === 0 ? 1350 : 2150, 0.004, 1]], 0);
      }
      kamm(b.d, b.rate, 1 / 1080, 0.45);
      saettige(b.d, 1.5);
      bumm(b, 0, 0.34, 260, 145, 0.008, 0.018);
    },
    nachschlag(b, z) {
      schlag(b, z, 0.031, 0.17, 0.42);
      stoss(b, z, 0.02, 0.12, { an: 0.006, ab: 0.035, hell: 14000, ueber: 4500 });
    },
  },

  // Druckrohr: kein Knall, nur ein gedämpfter Luftstoß im Rohr. Der Verschluss ist lauter als der Schuss.
  pascal: {
    dauer: 0.32,
    laut: -26,
    fern: { tief: 900, hall: 0.5 },
    knall(b, z) {
      stoss(b, z, 0, 1.7, { an: 0.0022, ab: 0.02, nach: 0.055, rest: 0.2, hell: 2200, dumpf: 700, gleit: 0.02, ueber: 210 });
      moden(b, 0.0006, 0.26, [[streu(z, 310, 0.02), 0.022, 1], [streu(z, 930, 0.02), 0.01, 0.5]], 0.0012);
      bumm(b, 0, 0.2, 175, 105, 0.02, 0.026, 0.003);
    },
    nachschlag(b, z) {
      stoss(b, z, 0.002, 0.13, { an: 0.008, ab: 0.05, hell: 9500, ueber: 3800 });
      schlag(b, z, 0.011, 0.34, 0.8);
      schlag(b, z, streu(z, 0.041, 0.05), 0.42, 0.72);
    },
  },

  // Zwei Druckflaschen: breiter, kurzer Luftschlag aus acht Teilstößen, dann zischt das Ventil und der Vorderschaft repetiert.
  bar: {
    dauer: 0.86,
    laut: -11.5,
    fern: { tief: 2300, hall: 0.95 },
    knall(b, z) {
      for (let i = 0; i < 8; i++) druckstoss(b, i === 0 ? 0 : 0.0055 * z.f(), streu(z, 0.0008, 0.4), 0.5);
      stoss(b, z, 0, 4, { ab: 0.03, nach: 0.07, rest: 0.16, hell: 13000, dumpf: 2200, gleit: 0.035, ueber: 60 });
      stoss(b, z, 0.001, 2.6, { ab: 0.042, hell: 2000, dumpf: 900, ueber: 300 });
      moden(b, 0.001, 0.5, [[streu(z, 165, 0.02), 0.05, 1], [streu(z, 208, 0.02), 0.045, 1]], 0.001);
      saettige(b.d, 2.4);
      bumm(b, 0, 0.5, 125, 58, 0.025, 0.05);
    },
    nachschlag(b, z) {
      stoss(b, z, 0.085, 0.16, { an: 0.03, ab: 0.07, hell: 13000, dumpf: 6000, gleit: 0.1, ueber: 2600 });
      const zurueck = streu(z, 0.35, 0.02);
      schlag(b, z, zurueck, 0.3, 1.9);
      gleiten(b, z, zurueck + 0.01, 0.13, 0.32, 1.5);
      schlag(b, z, streu(z, 0.52, 0.02), 0.4, 1.6);
    },
  },

  // Drei Zacken: dreifacher Anschlag, rau und trocken, danach tickt es wie ein Zählrohr.
  gray: {
    dauer: 0.46,
    laut: -14,
    fern: { tief: 1900, hall: 1.3 },
    knall(b, z) {
      for (let i = 0; i < 3; i++) druckstoss(b, i * 0.0021, 0.00045, 0.85 - i * 0.12);
      stoss(b, z, 0, 3, { ab: 0.014, nach: 0.05, rest: 0.16, hell: 9000, dumpf: 2000, gleit: 0.02, ueber: 320 });
      stoss(b, z, 0.0006, 2.4, { ab: 0.03, hell: 1900, dumpf: 1300, ueber: 800 });
      filter(b.d, b.rate, 'glocke', 1250, 1.4, 5);
      // Raues Knarren: Lautstärke zittert mit 190 Hz, solange der Stoß läuft.
      for (let i = 0; i < b.d.length; i++) b.d[i]! *= 1 - 0.55 * (0.5 - 0.5 * Math.cos((TAU * 190 * i) / b.rate)) ** 2 * Math.exp(-i / (0.06 * b.rate));
      saettige(b.d, 2.6);
      bumm(b, 0, 0.5, 200, 88, 0.014, 0.03);
    },
    nachschlag(b, z) {
      schlag(b, z, 0.033, 0.13, 1);
      koerner(b, z, 0.02, 0.34, { dauer: 0.4, anzahl: 26, von: 3200, bis: 7200, ab: 0.0009, drang: 1.7 });
    },
  },

  // Offene Kupferspulen: schnarrt im Netztakt, übersteuert und federt scheppernd nach.
  ampere: {
    dauer: 0.58,
    laut: -13,
    fern: { tief: 1450, hall: 1.8 },
    knall(b, z) {
      druckstoss(b, 0, 0.001, 1);
      druckstoss(b, 0.0026, 0.0011, 0.45);
      stoss(b, z, 0, 3, { ab: 0.019, nach: 0.07, rest: 0.18, hell: 9000, dumpf: 1200, gleit: 0.02, ueber: 130 });
      stoss(b, z, 0.0005, 3, { ab: 0.04, hell: 1100, dumpf: 700, ueber: 380 });
      spule(b, z, 0, 0.6, 2100, 230, 0.005, 0.014, 0.5);
      schnarren(b, z, 0.004, 0.16, 1.5, 0.06, [640, 1330, 2450]);
      saettige(b.d, 2.6, 0.35);
      bumm(b, 0, 0.5, 165, 74, 0.018, 0.04);
    },
    nachschlag(b, z) {
      moden(b, 0.001, 0.22, koerper(z, 236, FEDER, 0.1, 0.1), 0.0002);
      schlag(b, z, 0.047, 0.24, 1.35);
    },
  },

  // Glatte Keramik: sauberer, straffer Schlag mit kurzem Klacken wie von Porzellan.
  ohm: {
    dauer: 0.42,
    laut: -14.5,
    fern: { tief: 1600, hall: 1.4 },
    knall(b, z) {
      druckstoss(b, 0, 0.0006, 0.95);
      stoss(b, z, 0, 2.3, { ab: 0.0125, nach: 0.04, rest: 0.13, hell: 7500, dumpf: 1900, gleit: 0.014, ueber: 210 });
      stoss(b, z, 0.0004, 2, { ab: 0.022, hell: 1500, dumpf: 1000, ueber: 600 });
      saettige(b.d, 1.3);
      bumm(b, 0, 0.52, 230, 108, 0.014, 0.034);
      moden(b, 0, 0.5, koerper(z, 1480, [1, 1.56, 2.45, 3.48], 0.02, 0.3), 0.00006);
    },
    nachschlag(b, z) {
      schlag(b, z, 0.04, 0.12, 0.95, 'keramik');
      schlag(b, z, streu(z, 0.074, 0.05), 0.1, 0.8, 'keramik');
    },
  },

  // Dünner langer Lauf in einer Kühlspirale: peitschender Riss, danach verdampft die Kälte flirrend.
  kelvin: {
    dauer: 0.95,
    laut: -14,
    fern: { tief: 2600, hall: 2 },
    knall(b, z) {
      druckstoss(b, 0, 0.00018, 1);
      druckstoss(b, 0.0011, 0.0004, 0.8);
      stoss(b, z, 0, 3.4, { ab: 0.012, nach: 0.075, rest: 0.13, hell: 18000, dumpf: 4200, gleit: 0.045, ueber: 850 });
      stoss(b, z, 0.0006, 1.8, { ab: 0.035, hell: 4200, dumpf: 2400, ueber: 1500 });
      saettige(b.d, 2.2);
      bumm(b, 0, 0.4, 240, 92, 0.012, 0.034);
    },
    nachschlag(b, z) {
      const kalt = blatt(0.5, b.rate);
      stoss(kalt, z, 0, 0.42, { an: 0.03, ab: 0.13, hell: 19000, ueber: 5200 });
      for (let i = 0; i < kalt.d.length; i++) b.d[i + 480]! += kalt.d[i]! * (0.6 + 0.4 * Math.sin((TAU * 31 * i) / b.rate));
      moden(b, 0, 0.11, koerper(z, 338, STAB, 0.15, 0.1), 0.0001);
      schlag(b, z, streu(z, 0.47, 0.02), 0.13, 1.05);
      gleiten(b, z, 0.49, 0.12, 0.1, 0.9);
      schlag(b, z, streu(z, 0.66, 0.02), 0.17, 0.95);
    },
  },

  // Zwei lange Schienen: der gewaltigste Schlag, Schienen singen als Schwebung nach, Lichtbögen prasseln aus.
  candela: {
    dauer: 1.9,
    laut: -9,
    fern: { tief: 1100, hall: 3 },
    knall(b, z) {
      druckstoss(b, 0, 0.0003, 0.8);
      druckstoss(b, 0.0002, 0.0024, 1.2);
      druckstoss(b, 0.0062, 0.003, 0.7);
      druckstoss(b, 0.0125, 0.004, 0.4);
      stoss(b, z, 0, 4.5, { ab: 0.05, nach: 0.24, rest: 0.17, hell: 15000, dumpf: 900, gleit: 0.085, ueber: 45 });
      stoss(b, z, 0.001, 4.5, { ab: 0.09, nach: 0.3, rest: 0.25, hell: 800, dumpf: 380, gleit: 0.15, ueber: 200 });
      spule(b, z, 0, 0.8, 1100, 90, 0.012, 0.035, 0.6);
      saettige(b.d, 2.8, 0.2);
      bumm(b, 0, 0.95, 118, 37, 0.045, 0.2);
    },
    nachschlag(b, z) {
      for (const f of [196, 199.4]) moden(b, 0.0005, 0.12, STAB.map((r) => [f * r, 0.62 * r ** -0.5, r ** -0.15] as const), 0.00015);
      koerner(b, z, 0.03, 0.3, { dauer: 0.75, anzahl: 70, von: 1800, bis: 8000, ab: 0.0014, drang: 2 });
      surren(b, 0.75, 0.62, (t) => 380 + 1500 * (t / 0.62) ** 1.5, (t) => 0.017 * Math.sin((Math.PI * t) / 0.62), [1, 0.6, 0.45, 0.3]);
      schlag(b, z, 1.36, 0.16, 2.2);
      relais(b, z, 1.44, 0.09, 2);
    },
  },

  // Schwungrad als Trommel: schwerer Stampfer, das Rad rollt zwischen den Schüssen weiter.
  newton: {
    dauer: 0.56,
    laut: -13,
    fern: { tief: 1150, hall: 1.7 },
    knall(b, z) {
      druckstoss(b, 0, 0.0016, 1);
      stoss(b, z, 0, 2.6, { ab: 0.018, nach: 0.06, rest: 0.18, hell: 3800, dumpf: 700, gleit: 0.02, ueber: 70 });
      stoss(b, z, 0.0006, 4, { ab: 0.045, hell: 560, dumpf: 340, ueber: 170 });
      saettige(b.d, 2.2, 0.1);
      bumm(b, 0, 0.75, 122, 62, 0.022, 0.06);
      // Das Rad: Rollen mit 26 Umdrehungen je Sekunde, gehört zum Knall, weil es auch über die Stadt trägt.
      const rad = blatt(0.54, b.rate);
      stoss(rad, z, 0, 3.4, { an: 0.03, ab: 0.2, hell: 760, dumpf: 460, gleit: 0.2, ueber: 170 });
      for (let i = 0; i < rad.d.length; i++) b.d[i]! += rad.d[i]! * (0.12 + 0.88 * Math.sin((Math.PI * 26 * i) / b.rate) ** 2);
    },
    nachschlag(b, z) {
      moden(b, 0.019, 0.42, [[streu(z, 415, 0.03), 0.05, 1], [streu(z, 662, 0.03), 0.035, 0.8], [streu(z, 938, 0.03), 0.025, 0.6]], 0.0003);
      schlag(b, z, streu(z, 0.052, 0.05), 0.2, 2);
    },
  },
};

export const NAH_VARIANTEN = 4;
export const FERN_VARIANTEN = 2;

function baue(waffe: string, variante: number, mitMechanik: boolean): Blatt {
  const w = WAFFENKLANG[waffe]!;
  const b = blatt(w.dauer);
  const z = zufallFuer(`schuss/${waffe}/${variante}`);
  w.knall(b, z);
  if (mitMechanik) w.nachschlag(b, z);
  return b;
}

export function schussNah(waffe: string, variante: number): Klang {
  const b = baue(waffe, variante, true);
  return aufLautheit({ rate: RATE, kanaele: [putze(b.d, RATE, 0.05)] }, WAFFENKLANG[waffe]!.laut);
}

/** Beide fernen Varianten einer Waffe, zusammen gerechnet, weil sie sich eine Faltung teilen. */
export function schuesseFern(waffe: string): Klang[] {
  const w = WAFFENKLANG[waffe]!;
  return ausDerFerne([baue(waffe, 0, false), baue(waffe, 1, false)], `fern/${waffe}`, w.fern, w.laut);
}
