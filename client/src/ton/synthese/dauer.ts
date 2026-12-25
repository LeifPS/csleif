import { TAU, blatt, filter, gleitfilter, koerner, moden, rauschen, ring, schleife, stoss, streu, surren, zufallFuer, type Klang, type Puffer } from './grund.ts';
import type { Zufall } from '../../../../shared/mathe/zufall.ts';
import { aufLautheit } from './lautheit.ts';
import { schnarren } from './mechanik.ts';

/**
 * Endlose Klänge der Umgebung. Töne liegen auf Vielfachen von 1/Dauer und passen damit in die Schleife,
 * Rauschen wird überblendet, einzelne Stöße klingen über die Naht hinweg weiter.
 */
interface Dauerform {
  /** Länge der Schleife in s. */
  dauer: number;
  rate: number;
  laut: number;
  stereo?: boolean;
  baue(n: number, rate: number, z: Zufall): Puffer;
}

/** Gefiltertes Rauschen in Schleifenlänge, moduliert mit einer Funktion, deren Periode in die Schleife passt. */
function rauschband(n: number, rate: number, z: Zufall, unten: number, oben: number, pegel: (t: number) => number): Puffer {
  const vorlauf = 2048;
  const d = rauschen(vorlauf + Math.round(n * 1.25), z);
  filter(d, rate, 'tief', oben, 0.6);
  filter(d, rate, 'hoch', unten, 0.6);
  const aus = schleife(d.slice(vorlauf), n);
  for (let i = 0; i < n; i++) aus[i]! *= pegel(i / rate);
  return aus;
}

function toene(n: number, rate: number, liste: readonly (readonly [number, number])[], pegel: (t: number) => number = () => 1): Puffer {
  const b = { d: new Float32Array(n), rate };
  for (const [hz, p] of liste) surren(b, 0, n / rate, () => hz, (t) => p * pegel(t));
  return b.d;
}

const summe = (...teile: Puffer[]): Puffer => {
  const aus = teile[0]!;
  for (const t of teile.slice(1)) for (let i = 0; i < aus.length; i++) aus[i]! += t[i]!;
  return aus;
};

/** Stöße, die über das Ende hinausklingen dürfen. */
function stoesse(n: number, rate: number, baue: (b: { d: Puffer; rate: number }) => void): Puffer {
  const b = blatt((n / rate) * 1.3, rate);
  baue(b);
  return ring(b.d, n);
}

const DAUERFORMEN: Record<string, Dauerform> = {
  // Umspannwerk: 100 Hz mit allen Vielfachen, dazu leises Knistern der Isolatoren.
  trafo: {
    dauer: 3,
    rate: 24000,
    laut: -30,
    baue: (n, rate, z) =>
      summe(
        toene(n, rate, [[50, 0.12], [100, 0.5], [200, 0.34], [300, 0.22], [400, 0.24], [500, 0.08], [600, 0.12], [800, 0.07], [1000, 0.03], [1200, 0.035]], (t) => 1 + 0.08 * Math.sin((TAU * 2 * t) / 3)),
        rauschband(n, rate, z, 200, 1400, () => 0.05),
        stoesse(n, rate, (b) => koerner(b, z, 0, 0.05, { dauer: 3, anzahl: 40, von: 2500, bis: 8000, ab: 0.0008 })),
      ),
  },
  // Turbinenhalle: tiefes Rollen, Schaufelton und Luft im Kanal.
  turbine: {
    dauer: 4,
    rate: 24000,
    laut: -26,
    baue: (n, rate, z) =>
      summe(
        toene(n, rate, [[37.5, 0.32], [75, 0.4], [150, 0.18], [299.75, 0.12], [300.25, 0.12], [600, 0.05], [899.5, 0.028], [900.5, 0.028]], (t) => 1 + 0.12 * Math.sin((TAU * 3 * t) / 4)),
        rauschband(n, rate, z, 40, 420, (t) => 0.62 * (1 + 0.25 * Math.sin(TAU * 6.25 * t))),
        rauschband(n, rate, z, 900, 3600, (t) => 0.1 * (1 + 0.2 * Math.sin(TAU * 12.5 * t))),
      ),
  },
  wind: {
    dauer: 7,
    rate: 16000,
    laut: -34,
    stereo: true,
    baue: (n, rate, z) => {
      const T = n / rate;
      const phase = TAU * z.f();
      const boee = (t: number): number => 0.55 + 0.27 * Math.sin((TAU * t) / T + phase) + 0.18 * Math.sin((TAU * 3 * t) / T + 2 * phase);
      const pfeifen = rauschen(Math.round(n * 1.25) + 2048, z);
      gleitfilter(pfeifen, rate, 'band', (t) => 330 + 260 * boee((t + T - 2048 / rate) % T), 6);
      const heulen = schleife(pfeifen.slice(2048), n);
      for (let i = 0; i < n; i++) heulen[i]! *= 0.5 * boee(i / rate) ** 2;
      return summe(rauschband(n, rate, z, 60, 420, (t) => 0.9 * boee(t)), rauschband(n, rate, z, 700, 3200, (t) => 0.09 * boee(t) ** 2), heulen);
    },
  },
  // Rinne oder Überlauf: breites Rauschen mit Glucksen.
  wasser: {
    dauer: 4,
    rate: 24000,
    laut: -28,
    baue: (n, rate, z) =>
      summe(
        rauschband(n, rate, z, 300, 2600, (t) => 0.3 * (1 + 0.15 * Math.sin((TAU * 3 * t) / 4))),
        rauschband(n, rate, z, 2600, 9000, () => 0.12),
        stoesse(n, rate, (b) => {
          for (let i = 0; i < 150; i++) {
            const hz = 420 * 4 ** z.f();
            const ab = 0.004 + 5 / hz;
            const p = 0.16 * z.f() ** 2;
            surren(b, 3.9 * z.f(), ab * 5, (x) => hz * (1 + 8 * x), (x) => p * Math.exp(-x / ab) * Math.min(1, x / 0.001));
          }
        }),
      ),
  },
  // Vorschaltgerät einer Straßenlampe: leises Surren mit hohen Vielfachen von 100 Hz.
  lampe: {
    dauer: 2,
    rate: 24000,
    laut: -39,
    baue: (n, rate, z) =>
      summe(
        toene(n, rate, [[100, 0.3], [200, 0.36], [300, 0.1], [400, 0.24], [600, 0.2], [800, 0.13], [1200, 0.1], [1600, 0.07], [2400, 0.05], [3200, 0.028]], (t) => 1 + 0.1 * Math.sin(TAU * t) * Math.sin(TAU * 2.5 * t)),
        rauschband(n, rate, z, 1500, 7000, (t) => 0.05 * (0.4 + 0.6 * Math.abs(Math.sin(TAU * 50 * t)))),
      ),
  },
  // Fläche unter Strom: raues Schnarren, unregelmäßige Überschläge.
  lichtbogen: {
    dauer: 2.4,
    rate: 32000,
    laut: -21,
    baue: (n, rate, z) =>
      summe(
        stoesse(n, rate, (b) => {
          for (let i = 0; i < 12; i++) schnarren(b, z, i * 0.2, 0.2, streu(z, 0.5, 0.5), 9, [streu(z, 760, 0.1), streu(z, 1800, 0.1), 3400, 5900]);
          koerner(b, z, 0, 0.42, { dauer: 2.4, anzahl: 620, von: 1900, bis: 11000, ab: 0.0008 });
          for (let i = 0; i < 9; i++) stoss(b, z, 2.35 * z.f(), 1.1 * (0.4 + z.f()), { ab: 0.012, hell: 12000, dumpf: 4000, ueber: 900 });
        }),
        rauschband(n, rate, z, 1200, 8000, (t) => 0.1 * (0.3 + 0.7 * Math.abs(Math.sin(TAU * 50 * t)))),
      ),
  },
  // Tram: Räder rollen, der Fahrmotor singt, alle Sekunden zwei Schienenstöße.
  tram: {
    dauer: 4,
    rate: 24000,
    laut: -20,
    baue: (n, rate, z) =>
      summe(
        rauschband(n, rate, z, 35, 380, (t) => 1 * (1 + 0.15 * Math.sin(TAU * 9 * t))),
        rauschband(n, rate, z, 380, 2400, (t) => 0.22 * (1 + 0.25 * Math.sin(TAU * 13 * t))),
        toene(n, rate, [[100, 0.18], [212, 0.14], [424, 0.1], [636, 0.06], [848, 0.04]], (t) => 1 + 0.2 * Math.sin(TAU * 4.5 * t)),
        stoesse(n, rate, (b) => {
          for (let i = 0; i < 4; i++) {
            for (const versatz of [0, 0.16]) {
              stoss(b, z, i + versatz, 2.4, { an: 0.001, ab: 0.02, hell: 2200, dumpf: 500, ueber: 80 });
              moden(b, i + versatz, 0.35, [[streu(z, 310, 0.03), 0.06, 1], [streu(z, 870, 0.03), 0.04, 0.7], [streu(z, 1740, 0.03), 0.02, 0.4]], 0.0003);
            }
          }
        }),
      ),
  },
  laub: {
    dauer: 6,
    rate: 24000,
    laut: -35,
    baue: (n, rate, z) => {
      const T = n / rate;
      const boee = (t: number): number => 0.55 + 0.3 * Math.sin((TAU * t) / T) + 0.15 * Math.sin((TAU * 4 * t) / T + 1.3);
      return summe(
        rauschband(n, rate, z, 1400, 7500, (t) => 0.3 * boee(t) ** 1.6),
        stoesse(n, rate, (b) => {
          for (let i = 0; i < 420; i++) {
            const t = T * 0.99 * z.f();
            moden(b, t, 0.16 * boee(t) ** 2, [[1500 * 4.5 ** z.f(), 0.0014, z.f()]], 0);
          }
        }),
      );
    },
  },
  // Lüfter: Flügelton 75 Hz, Luftstrom, ein leicht schleifendes Lager.
  luefter: {
    dauer: 2,
    rate: 24000,
    laut: -33,
    baue: (n, rate, z) =>
      summe(
        toene(n, rate, [[75, 0.4], [150, 0.24], [225, 0.12], [300, 0.09], [450, 0.05], [1125, 0.02]], (t) => 1 + 0.15 * Math.sin(TAU * 12.5 * t)),
        rauschband(n, rate, z, 160, 1900, (t) => 0.3 * (1 + 0.3 * Math.sin(TAU * 75 * t))),
        rauschband(n, rate, z, 1900, 6000, () => 0.05),
      ),
  },
};

export const DAUERARTEN = Object.keys(DAUERFORMEN);

export function dauerklang(art: string): Klang {
  const f = DAUERFORMEN[art]!;
  const n = Math.round(f.dauer * f.rate);
  const kanaele = (f.stereo === true ? ['l', 'r'] : ['m']).map((seite) => f.baue(n, f.rate, zufallFuer(`dauer/${art}/${seite}`)));
  return aufLautheit({ rate: f.rate, kanaele }, f.laut);
}
