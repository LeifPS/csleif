import type { Zufall } from '../../../../shared/mathe/zufall.ts';
import { blatt, bumm, moden, putze, stoss, surren, zufallFuer, type Blatt, type Klang } from './grund.ts';
import { aufLautheit } from './lautheit.ts';
import { gleiten, relais, schlag, schnarren } from './mechanik.ts';

/** Kurzer, weicher Ton auf dem 50-Hz-Raster. */
const ton = (b: Blatt, t: number, pegel: number, hz: number, ab: number): void =>
  surren(b, t, ab * 7, () => hz, (x) => pegel * Math.min(1, x / 0.003) * Math.exp(-x / ab), [1, 0.18, 0.1]);

/** Bedienklänge: Schalter und Relais, dazu höchstens ein kurzer Ton. */
const FORMEN: Record<string, { dauer: number; laut: number; baue(b: Blatt, z: Zufall): void }> = {
  zeigen: { dauer: 0.05, laut: -46, baue: (b, z) => relais(b, z, 0, 0.3, 0.75) },
  klick: {
    dauer: 0.13,
    laut: -34,
    baue(b, z) {
      relais(b, z, 0, 0.5, 1.2);
      ton(b, 0.001, 0.22, 600, 0.018);
    },
  },
  zurueck: {
    dauer: 0.14,
    laut: -35,
    baue(b, z) {
      relais(b, z, 0, 0.45, 1.7);
      ton(b, 0.001, 0.25, 400, 0.02);
    },
  },
  kauf: {
    dauer: 0.46,
    laut: -28,
    baue(b, z) {
      schlag(b, z, 0, 0.5, 1.2);
      ton(b, 0.012, 0.3, 600, 0.045);
      relais(b, z, 0.072, 0.4, 1.1);
      ton(b, 0.075, 0.32, 800, 0.07);
    },
  },
  // Zweimal dumpfes Schnarren: abgelehnt, aber nicht strafend.
  geht_nicht: {
    dauer: 0.26,
    laut: -30,
    baue(b, z) {
      for (const t of [0, 0.095]) {
        schnarren(b, z, t, 0.055, 0.5, 0.05, [310, 620]);
        bumm(b, t, 0.3, 160, 140, 0.02, 0.022, 0.002);
      }
    },
  },
  aufheben: {
    dauer: 0.34,
    laut: -29,
    baue(b, z) {
      gleiten(b, z, 0, 0.09, 0.3, 1);
      schlag(b, z, 0.07, 0.6, 1.25);
      relais(b, z, 0.13, 0.35, 1.1);
      ton(b, 0.13, 0.16, 800, 0.04);
    },
  },
  ablegen: {
    dauer: 0.4,
    laut: -30,
    baue(b, z) {
      stoss(b, z, 0, 0.5, { an: 0.02, ab: 0.03, hell: 3000, ueber: 600 });
      schlag(b, z, 0.09, 0.7, 1.7);
      schlag(b, z, 0.165, 0.3, 1.4);
    },
  },
  nachricht: {
    dauer: 0.42,
    laut: -31,
    baue(b) {
      ton(b, 0, 0.3, 800, 0.05);
      ton(b, 0.085, 0.3, 900, 0.075);
    },
  },
  umschalten: {
    dauer: 0.12,
    laut: -33,
    baue(b, z) {
      schlag(b, z, 0, 0.4, 0.8);
      relais(b, z, 0.028, 0.45, 1);
      moden(b, 0.028, 0.1, [[1200, 0.012, 1]]);
    },
  },
};

export const BEDIENKLAENGE = Object.keys(FORMEN);

export function bedienklang(name: string): Klang {
  const f = FORMEN[name]!;
  const b = blatt(f.dauer);
  f.baue(b, zufallFuer(`oberflaeche/${name}`));
  return aufLautheit({ rate: b.rate, kanaele: [putze(b.d, b.rate, 0.02)] }, f.laut);
}
