import type { Zufall } from '../../../../shared/mathe/zufall.ts';
import { ausDerFerne } from './ferne.ts';
import { TAU, blatt, bumm, druckstoss, gleitfilter, koerner, moden, putze, rauschen, saettige, stoss, streu, surren, zufallFuer, type Blatt, type Klang } from './grund.ts';
import { aufLautheit } from './lautheit.ts';
import { relais, schlag, schnarren, spule } from './mechanik.ts';

interface Kapselklang {
  dauer: number;
  laut: number;
  varianten: number;
  baue(b: Blatt, z: Zufall): void;
}

export const KAPSELKLANG: Record<string, Kapselklang> = {
  wurf: {
    dauer: 0.42,
    laut: -31,
    varianten: 2,
    baue(b, z) {
      relais(b, z, 0, 0.3, 1.1);
      const luft = blatt(0.36, b.rate);
      luft.d.set(rauschen(luft.d.length, z));
      gleitfilter(luft.d, b.rate, 'band', (t) => 380 + 1150 * Math.exp(-(((t - 0.14) / 0.07) ** 2)), 1.8);
      for (let i = 0; i < luft.d.length; i++) b.d[i + 960]! += luft.d[i]! * 0.9 * Math.exp(-(((i / b.rate - 0.14) / 0.065) ** 2));
    },
  },
  // Keramikhülle mit Metallkern: heller, kurzer Doppelton.
  abprall: {
    dauer: 0.26,
    laut: -25,
    varianten: 4,
    baue(b, z) {
      const ton = streu(z, 1, 0.07);
      moden(b, 0, 0.7, [[1120 * ton, 0.024, 1], [1985 * ton, 0.03, 0.9], [3240 * ton, 0.018, 0.7], [5300 * ton, 0.01, 0.45]], 0.00008);
      stoss(b, z, 0, 1, { ab: 0.003, hell: 9000, ueber: 600 });
      bumm(b, 0, 0.3, 330, 190, 0.008, 0.014);
      schlag(b, z, streu(z, 0.026, 0.3), 0.1, 0.7, 'keramik');
    },
  },
  nebel: {
    dauer: 3,
    laut: -23,
    varianten: 1,
    baue(b, z) {
      druckstoss(b, 0, 0.0008, 0.5);
      bumm(b, 0, 0.6, 210, 95, 0.02, 0.04);
      stoss(b, z, 0, 1.4, { ab: 0.02, hell: 5000, dumpf: 1500, ueber: 300 });
      const dampf = blatt(2.95, b.rate);
      stoss(dampf, z, 0, 1, { an: 0.05, ab: 0.95, hell: 7500, dumpf: 2600, gleit: 1.1, ueber: 700 });
      for (let i = 0; i < dampf.d.length; i++) {
        const t = i / b.rate;
        b.d[i]! += dampf.d[i]! * (0.8 + 0.2 * Math.sin(TAU * (5.3 * t + 0.6 * Math.sin(TAU * 1.1 * t)))) * Math.min(1, (3 - t) / 1.2);
      }
    },
  },
  // Greller Überschlag: ein Riss fast ohne Bass, dann verglüht der Faden.
  blitz: {
    dauer: 1.1,
    laut: -11,
    varianten: 2,
    baue(b, z) {
      druckstoss(b, 0, 0.0002, 1);
      druckstoss(b, 0.0014, 0.0005, 0.9);
      stoss(b, z, 0, 4, { ab: 0.022, nach: 0.12, rest: 0.16, hell: 19000, dumpf: 4200, gleit: 0.05, ueber: 420 });
      saettige(b.d, 2.4);
      bumm(b, 0, 0.45, 220, 90, 0.014, 0.045);
      moden(b, 0, 0.13, [[2400, 0.28, 1], [3600, 0.22, 0.8], [5400, 0.12, 0.5]], 0.00005);
      koerner(b, z, 0.03, 0.2, { dauer: 0.7, anzahl: 90, von: 3200, bis: 12000, ab: 0.001, drang: 2 });
    },
  },
  splitter: {
    dauer: 1.9,
    laut: -9.5,
    varianten: 2,
    baue(b, z) {
      druckstoss(b, 0, 0.0004, 0.9);
      druckstoss(b, 0.0003, 0.0042, 1.2);
      druckstoss(b, 0.009, 0.005, 0.6);
      stoss(b, z, 0, 4.5, { ab: 0.06, nach: 0.26, rest: 0.2, hell: 9000, dumpf: 500, gleit: 0.07, ueber: 50 });
      stoss(b, z, 0.001, 4, { ab: 0.1, nach: 0.32, rest: 0.25, hell: 900, dumpf: 320, gleit: 0.12, ueber: 160 });
      saettige(b.d, 2.6, 0.15);
      bumm(b, 0, 0.9, 96, 33, 0.05, 0.2);
      for (let i = 0; i < 9; i++) moden(b, 0.02 + 0.16 * z.f(), 0.1, [[1700 * 3.4 ** z.f(), 0.05, 1]], 0);
      koerner(b, z, 0.25, 0.16, { dauer: 1.2, anzahl: 70, von: 900, bis: 6500, ab: 0.0022, drang: 1.8 });
    },
  },
  // Die Fläche geht unter Strom: Schütz, Überschlag, dann steht das Schnarren.
  lichtbogen: {
    dauer: 1.2,
    laut: -15,
    varianten: 1,
    baue(b, z) {
      relais(b, z, 0, 0.7, 3);
      druckstoss(b, 0.006, 0.0006, 0.9);
      stoss(b, z, 0.006, 2.4, { ab: 0.03, nach: 0.16, rest: 0.25, hell: 15000, dumpf: 3000, ueber: 350 });
      spule(b, z, 0.006, 0.5, 1700, 200, 0.01, 0.03, 0.7);
      schnarren(b, z, 0.012, 1.1, 0.95, 0.42, [720, 1650, 3300, 5400]);
      koerner(b, z, 0.01, 0.5, { dauer: 0.95, anzahl: 240, von: 2200, bis: 11000, ab: 0.0008, drang: 1.4 });
      saettige(b.d, 1.6);
    },
  },
  // Alles im Umkreis fällt aus: Umformer laufen durcheinander herunter, Relais fallen ab.
  stoerer: {
    dauer: 1.15,
    laut: -18,
    varianten: 1,
    baue(b, z) {
      relais(b, z, 0, 0.6, 1.6);
      spule(b, z, 0.004, 0.6, 2600, 340, 0.02, 0.05, 0.9);
      for (const [hz, ab] of [[840, 0.2], [610, 0.27], [1270, 0.14]] as const) {
        surren(b, 0.01, 1, (t) => 38 + hz * Math.exp(-t / ab), (t) => 0.2 * Math.min(1, t / 0.01) * Math.exp(-t / 0.26) * (0.6 + 0.4 * Math.sin(TAU * 43 * t)), [1, 0.5, 0.4, 0.25, 0.18]);
      }
      for (const t of [0.12, 0.2, 0.33, 0.52]) relais(b, z, streu(z, t, 0.1), 0.34, 1 + z.f());
      stoss(b, z, 0.01, 0.5, { an: 0.01, ab: 0.16, hell: 6000, dumpf: 900, gleit: 0.12, ueber: 500 });
    },
  },
};

function kapselBlatt(art: string, variante: number): Blatt {
  const k = KAPSELKLANG[art]!;
  const b = blatt(k.dauer);
  k.baue(b, zufallFuer(`kapsel/${art}/${variante}`));
  return b;
}

export function kapsel(art: string, variante: number): Klang {
  const b = kapselBlatt(art, variante);
  return aufLautheit({ rate: b.rate, kanaele: [putze(b.d, b.rate, 0.06)] }, KAPSELKLANG[art]!.laut);
}

/** Explosionen hört man über die ganze Karte, deshalb gibt es sie auch von fern. */
export const KAPSEL_FERN = { splitter: { tief: 900, hall: 3 }, blitz: { tief: 2400, hall: 1.8 } } as const;

export const kapselFern = (art: keyof typeof KAPSEL_FERN): Klang[] =>
  ausDerFerne([kapselBlatt(art, 0), kapselBlatt(art, 1)], `fern/${art}`, KAPSEL_FERN[art], KAPSELKLANG[art]!.laut);
