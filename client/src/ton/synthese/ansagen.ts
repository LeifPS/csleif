import { filter, surren, zufallFuer, type Klang } from './grund.ts';
import { addiereHalbe, basston, flaeche, grossraum, kernstoss, kontakt, setze, spur, stab, ton } from './instrumente.ts';
import { aufLautheit } from './lautheit.ts';

const RATE = 24000;

/** Gongschlag: [Zeit in s, Halbton über dem mittleren G, Pegel, Ausklang in s]. */
type Schlag = readonly [number, number, number?, number?];

interface Ansage {
  dauer: number;
  laut: number;
  schlaege: readonly Schlag[];
  /** Liegender Akkord darunter: [Beginn, Länge, Halbtöne, Pegel, Helligkeit]. */
  liegt?: readonly (readonly [number, number, readonly number[], number, number])[];
  /** Kernstöße in s und tiefe Töne [Zeit, Halbton]. */
  stoesse?: readonly number[];
  bass?: readonly (readonly [number, number])[];
}

/**
 * Die Leitwarte spricht in Gongs, alle aus demselben Vorrat: Quinte G-D heißt Ordnung, kleine Sekunde As heißt Gefahr,
 * steigend ist gut für den Betrieb, fallend schlecht.
 */
const FORMEN = {
  rundenstart: { dauer: 1.5, laut: -20, schlaege: [[0, 0, 0.8, 0.2], [0.16, 7, 1, 0.32]], bass: [[0.16, -12]] },
  zehnSekunden: { dauer: 0.95, laut: -21, schlaege: [[0, 12, 1, 0.07], [0.15, 12, 1, 0.07], [0.3, 12, 1, 0.14]] },
  ueberladerAngeschlossen: { dauer: 2.3, laut: -17.5, schlaege: [[0, 8, 1, 0.18], [0.24, 7, 0.95, 0.18], [0.6, 8, 1, 0.18], [0.84, 7, 1, 0.4]], bass: [[0, -11], [0.6, -11], [0.84, -12]], stoesse: [0, 0.6] },
  entladen: { dauer: 2.3, laut: -18.5, schlaege: [[0, 0, 0.75, 0.2], [0.13, 4, 0.8, 0.2], [0.26, 7, 0.9, 0.24], [0.39, 12, 1, 0.45]], liegt: [[0.39, 0.5, [-12, -5, 0, 4], 0.05, 0.4]], bass: [[0.39, -24]] },
  hochgegangen: { dauer: 3, laut: -18.5, schlaege: [[0, 7, 1, 0.25], [0.24, 3, 1, 0.25], [0.48, 0, 1, 0.3], [0.84, -12, 1.1, 0.6]], liegt: [[0.84, 0.7, [-24, -12, -9], 0.07, 0.15]], bass: [[0.84, -24]] },
  // Kurze Schlussstücke, die zugleich die Musik am Rundenende sind.
  rundeGewonnen: {
    dauer: 4,
    laut: -17.5,
    schlaege: [[0, 7, 0.9, 0.3], [0.234, 8, 0.8, 0.2], [0.352, 7, 0.8, 0.2], [0.469, 10, 0.95, 0.35], [0.937, 12, 1.1, 0.6], [0.937, 4, 0.7, 0.6], [1.4, 19, 0.45, 0.4]],
    liegt: [[0, 0.44, [-12, -5, 0, 3], 0.05, 0.35], [0.469, 0.44, [-14, -10, -7, -2], 0.055, 0.5], [0.937, 1, [-12, -8, -5, 0, 4], 0.06, 0.75]],
    stoesse: [0, 0.469, 0.937],
    bass: [[0, -24], [0.234, -24], [0.469, -26], [0.703, -26], [0.937, -24], [1.17, -12]],
  },
  rundeVerloren: {
    dauer: 4,
    laut: -19,
    schlaege: [[0, 7, 0.9, 0.3], [0.234, 8, 0.8, 0.2], [0.352, 7, 0.8, 0.2], [0.469, 3, 0.9, 0.35], [1.1, 2, 0.85, 0.35], [1.75, 0, 0.9, 0.7]],
    liegt: [[0, 0.44, [-12, -9, -5, 0], 0.05, 0.3], [0.469, 0.6, [-16, -9, -4], 0.055, 0.25], [1.1, 0.62, [-17, -10, -5], 0.055, 0.2], [1.75, 0.7, [-24, -12, -9, -5], 0.06, 0.12]],
    stoesse: [0, 1.75],
    bass: [[0, -24], [0.469, -28], [1.1, -29], [1.75, -24]],
  },
  halbzeit: { dauer: 3, laut: -18.5, schlaege: [[0, 0, 0.9, 0.35], [0.32, 7, 0.9, 0.35], [0.64, 12, 1, 0.35], [0.96, 7, 0.9, 0.6]], liegt: [[0, 1.5, [-24, -12, -5], 0.06, 0.3]] },
  matchpunkt: { dauer: 3, laut: -17.5, schlaege: [[0, 7, 1, 0.12], [0.18, 7, 0.9, 0.12], [0.36, 7, 1, 0.12], [0.72, 11, 1.1, 0.5], [0.72, 5, 0.8, 0.5]], liegt: [[0.72, 1, [-17, -10, -7, -5], 0.06, 0.5]], stoesse: [0, 0.36, 0.72], bass: [[0.72, -29]] },
  // Das Menümotiv, einmal ganz nach oben und einmal ganz nach unten geführt.
  sieg: {
    dauer: 7,
    laut: -16,
    schlaege: [[0, 7, 1, 0.4], [0.6, 8, 0.85, 0.25], [0.8, 7, 0.85, 0.25], [1, 10, 0.95, 0.35], [1.2, 12, 1.1, 0.5], [1.8, 14, 0.95, 0.35], [2, 15, 1, 0.35], [2.4, 14, 1, 0.35], [2.6, 12, 0.9, 0.3], [2.8, 11, 1.05, 0.4], [3.2, 12, 1.2, 0.9], [3.2, 16, 0.9, 0.8], [3.8, 19, 0.7, 0.7], [4.4, 24, 0.4, 0.6]],
    liegt: [[0, 1.16, [-12, -9, -5, 0], 0.05, 0.3], [1.2, 1.16, [-9, -4, 0, 3], 0.055, 0.45], [2.4, 0.76, [-10, -5, -1, 5], 0.06, 0.6], [3.2, 2, [-12, -8, -5, 0, 4, 7], 0.055, 0.85]],
    stoesse: [0, 0.6, 1.2, 1.8, 2.4, 2.8, 3.2],
    bass: [[0, -24], [0.4, -24], [0.8, -24], [1.2, -28], [1.6, -28], [2, -28], [2.4, -29], [2.8, -29], [3.2, -24], [3.6, -12], [3.8, -24]],
  },
  niederlage: {
    dauer: 7,
    laut: -18,
    schlaege: [[0, 7, 1, 0.45], [0.75, 8, 0.85, 0.3], [1, 7, 0.85, 0.3], [1.25, 3, 0.9, 0.4], [1.5, 0, 0.95, 0.5], [2.25, 1, 0.8, 0.4], [3, 0, 0.85, 0.5], [3.75, -5, 0.8, 0.6], [4.4, -12, 0.95, 1]],
    liegt: [[0, 1.45, [-12, -9, -5], 0.055, 0.25], [1.5, 1.45, [-16, -9, -4], 0.055, 0.22], [3, 1.35, [-19, -12, -9], 0.055, 0.16], [4.4, 0.9, [-24, -12, -5], 0.06, 0.1]],
    stoesse: [0, 1.5, 3, 4.4],
    bass: [[0, -24], [1.5, -28], [3, -31], [4.4, -24]],
  },
} satisfies Record<string, Ansage>;

export type AnsageArt = keyof typeof FORMEN;
export const ANSAGEN = Object.keys(FORMEN) as AnsageArt[];

export function ansage(art: AnsageArt): Klang {
  const f: Ansage = FORMEN[art];
  const vorn = spur(f.dauer, RATE, false);
  const hinten = spur(f.dauer, RATE / 2, false);
  const z = zufallFuer(`ansage/${art}`);
  const klick = kontakt(RATE, z, 0.8);
  for (const [t, halbton, pegel = 1, ab = 0.3] of f.schlaege) {
    setze(vorn, stab(RATE, ton(halbton), ab), t, 0.3 * pegel);
    setze(vorn, klick, t, 0.06 * pegel);
  }
  for (const [t, dauer, toene, pegel, hell] of f.liegt ?? []) {
    for (const h of toene) flaeche(hinten, t, dauer, ton(h), pegel, { an: 0.05, ab: Math.min(1.4, f.dauer - t - dauer), hell: (x) => hell * Math.exp(-x / 0.9) });
  }
  const stoss = kernstoss(RATE / 2, z);
  for (const t of f.stoesse ?? []) setze(hinten, stoss, t, 0.32);
  for (const [t, halbton] of f.bass ?? []) setze(hinten, basston(RATE / 2, ton(halbton), 0.2), t, 0.28);
  surren({ d: hinten.l, rate: RATE / 2 }, 0, f.dauer, () => 100, (t) => 0.012 * Math.min(1, t / 0.02) * (1 - t / f.dauer) ** 2, [1, 0.6, 0.4, 0.3]);
  hinten.r.set(hinten.l.map((x, i) => 0.5 * (x + hinten.r[i]!)));
  const senden = spur(f.dauer, RATE / 2, false);
  for (let i = 0; i < senden.l.length; i++) senden.l[i] = senden.r[i] = 0.6 * vorn.l[2 * i]! + 0.4 * hinten.r[i]!;
  addiereHalbe(vorn, hinten, 1);
  addiereHalbe(vorn, grossraum(senden, 1.5), 0.32);
  // Einkanalig: Die Ansage kommt aus der Mitte, und es spart die Hälfte.
  const d = vorn.r;
  filter(d, RATE, 'hoch', 45);
  const aus = Math.round(Math.min(0.6, f.dauer * 0.3) * RATE);
  for (let i = 0; i < aus; i++) d[d.length - 1 - i]! *= (i / aus) ** 1.5;
  return aufLautheit({ rate: RATE, kanaele: [d] }, f.laut);
}
