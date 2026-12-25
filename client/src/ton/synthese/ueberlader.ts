import type { Zufall } from '../../../../shared/mathe/zufall.ts';
import { TAU, blatt, bumm, druckstoss, gleitfilter, huelle, koerner, moden, putze, rauschen, ring, saettige, stoss, streu, surren, zufallFuer, type Blatt, type Klang, type Puffer } from './grund.ts';
import { aufLautheit } from './lautheit.ts';
import { STAB, gleiten, relais, schlag, schnarren } from './mechanik.ts';

/** s zwischen Beginn von "hochgehen" und dem Schlag. */
export const AUFLADEN = 0.6;
/** Länge der Arbeitsschleife beim Entladen in s. */
const ENTLADE_SCHLEIFE = 1.6;

interface Form {
  dauer: number;
  laut: number;
  varianten?: number;
  /** Endlos abspielbar: Der Klang darf über `dauer` hinausragen und klingt am Anfang weiter. */
  endlos?: boolean;
  baue(b: Blatt, z: Zufall): void;
}

const FORMEN: Record<string, Form> = {
  // Stecker ansetzen, drei Rasten, der Strom steigt bis zum Einrasten nach 3 s.
  'ueberlader/anschliessen': {
    dauer: 3.1,
    laut: -23,
    baue(b, z) {
      schlag(b, z, 0, 0.5, 1.9, 'kupfer');
      gleiten(b, z, 0.05, 0.35, 0.28, 1.5);
      for (let i = 0; i < 15; i++) relais(b, z, 0.5 + 2.35 * (i / 15) ** 0.85, 0.13 + 0.012 * i, 1.7 - 0.05 * i);
      for (const t of [0.95, 1.75, 2.45]) schlag(b, z, t, 0.5, 1.6, 'kupfer');
      surren(b, 0.3, 2.8, (t) => 50 + 50 * (t / 2.8) ** 2, (t) => 0.2 * (t / 2.8) ** 1.2 * Math.min(1, (2.8 - t) / 0.05), [0.5, 1, 0.5, 0.8, 0.3, 0.5, 0.2, 0.3]);
      koerner(b, z, 0.5, 0.2, { dauer: 2.5, anzahl: 120, von: 2500, bis: 9000, ab: 0.0009, drang: 0.6 });
    },
  },
  // Das Schütz schließt, der Umformer läuft hoch: Jetzt zählt die Zeit.
  'ueberlader/angeschlossen': {
    dauer: 1.9,
    laut: -15,
    baue(b, z) {
      schlag(b, z, 0, 0.9, 2.6, 'kupfer');
      relais(b, z, 0.004, 0.8, 3);
      druckstoss(b, 0, 0.0016, 0.6);
      bumm(b, 0, 0.75, 130, 50, 0.03, 0.12);
      schnarren(b, z, 0.02, 0.5, 0.5, 0.16, [500, 1250, 2600]);
      koerner(b, z, 0.01, 0.34, { dauer: 0.5, anzahl: 90, von: 2300, bis: 9500, ab: 0.0011, drang: 1.7 });
      surren(b, 0.12, 1.7, (t) => 100 + 500 * (1 - Math.exp(-t / 0.55)), (t) => 0.17 * Math.min(1, t / 0.4) * Math.min(1, (1.7 - t) / 0.7), [1, 0.4, 0.5, 0.2, 0.25]);
      schlag(b, z, 0.34, 0.45, 2.2);
    },
  },
  // Herzschlag eines Transformators: weicher Stoß auf 100 Hz, darüber eine Quinte im Netzraster.
  'ueberlader/puls': {
    dauer: 0.55,
    laut: -24,
    varianten: 2,
    baue(b, z) {
      bumm(b, 0, 0.42, 150, 100, 0.02, 0.06, 0.003);
      relais(b, z, 0.001, 0.34, 2);
      surren(b, 0, 0.55, () => 400, (t) => 0.3 * Math.min(1, t / 0.004) * Math.exp(-t / 0.095), [1, 0, 0.5, 0, 0.16]);
      surren(b, 0, 0.55, () => 604, (t) => 0.26 * Math.min(1, t / 0.004) * Math.exp(-t / 0.12), [1, 0.36, 0, 0.16]);
      stoss(b, z, 0, 0.5, { an: 0.002, ab: 0.02, hell: 2600, dumpf: 900, ueber: 300 });
    },
  },
  // Arbeitsgeräusch: Spannung wird Schlag für Schlag abgelassen. Die Tonhöhe steigt beim Abspielen mit dem Fortschritt.
  'ueberlader/entladen': {
    dauer: ENTLADE_SCHLEIFE,
    laut: -23,
    endlos: true,
    baue(b, z) {
      const schlaege = 8;
      for (let i = 0; i < schlaege; i++) {
        const t = (i * ENTLADE_SCHLEIFE) / schlaege;
        relais(b, z, t, i % 4 === 0 ? 0.42 : 0.26, 1.5);
        koerner(b, z, t + 0.004, 0.3, { dauer: 0.13, anzahl: 26, von: 1900, bis: 7000, ab: 0.0012, drang: 1.8 });
        surren(b, t, 0.19, () => 300 + 50 * (i % 4), (x) => 0.12 * Math.min(1, x / 0.004) * Math.exp(-x / 0.05), [1, 0.5, 0.3, 0.2]);
      }
      surren(b, 0, ENTLADE_SCHLEIFE, () => 100, (t) => 0.085 * (1 + 0.35 * Math.cos((TAU * 5 * t) / ENTLADE_SCHLEIFE)), [1, 0.7, 0.4, 0.45, 0.2, 0.2]);
    },
  },
  // Gerettet: Das Schütz fällt ab, dann fährt das Licht in reinem G-Dur hoch.
  'ueberlader/gerettet': {
    dauer: 2.6,
    laut: -16.5,
    baue(b, z) {
      schlag(b, z, 0, 0.8, 2.4, 'kupfer');
      relais(b, z, 0.03, 0.6, 2.6);
      bumm(b, 0, 0.5, 120, 50, 0.04, 0.1);
      surren(b, 0.02, 0.5, (t) => 60 + 540 * Math.exp(-t / 0.13), (t) => 0.2 * Math.exp(-t / 0.16), [1, 0.5, 0.3]);
      [200, 300, 400, 500, 600, 800].forEach((hz, i) =>
        surren(b, 0.26 + i * 0.075, 2.1, (t) => hz * (1 - 0.03 * Math.exp(-t / 0.08)), (t) => 0.12 * Math.min(1, t / 0.12) * Math.exp(-t / 0.62), [1, 0.3, 0.16, 0.06]),
      );
      const auf = blatt(1.2, b.rate);
      auf.d.set(rauschen(auf.d.length, z));
      gleitfilter(auf.d, b.rate, 'band', (t) => 500 * 9 ** (t / 1.2), 2);
      huelle(auf.d, b.rate, [[0, 0], [0.75, 0.16], [1.2, 0]]);
      for (let i = 0; i < auf.d.length; i++) b.d[i + Math.round(0.15 * b.rate)]! += auf.d[i]!;
    },
  },
  // Abgerutscht: Klemme los, Restspannung verpufft.
  'ueberlader/abbruch': {
    dauer: 0.5,
    laut: -23,
    baue(b, z) {
      schlag(b, z, 0, 0.7, 1.7, 'kupfer');
      gleiten(b, z, 0.01, 0.08, 0.3, 1.4);
      surren(b, 0.01, 0.4, (t) => 60 + 380 * Math.exp(-t / 0.09), (t) => 0.25 * Math.exp(-t / 0.09), [1, 0.6, 0.4, 0.25]);
      koerner(b, z, 0.005, 0.3, { dauer: 0.2, anzahl: 30, von: 2000, bis: 7000, ab: 0.0011, drang: 1.8 });
    },
  },

  // Eine Lampe fällt aus: Relais, das Brummen sackt weg, das Glas entspannt sich.
  'lampe/aus': {
    dauer: 0.6,
    laut: -27,
    varianten: 3,
    baue(b, z) {
      relais(b, z, 0, 0.6, streu(z, 1.7, 0.2));
      surren(b, 0, 0.45, (t) => 40 + 160 * Math.exp(-t / 0.12), (t) => 0.3 * Math.exp(-t / 0.1), [0.6, 1, 0.5, 0.7, 0.3, 0.4]);
      moden(b, streu(z, 0.16, 0.5), 0.07, [[streu(z, 5200, 0.2), 0.02, 1], [streu(z, 7600, 0.2), 0.012, 0.6]]);
    },
  },
  // Und wieder an: Zünden in zwei Anläufen, dann steht das Brummen.
  'lampe/an': {
    dauer: 0.8,
    laut: -27,
    varianten: 3,
    baue(b, z) {
      relais(b, z, 0, 0.5, streu(z, 1.4, 0.2));
      for (const t of [0.05, streu(z, 0.13, 0.2)]) schnarren(b, z, t, 0.04, 0.4, 0.03, [1700, 3600]);
      relais(b, z, 0.21, 0.3, 1);
      surren(b, 0.2, 0.58, (t) => 100 + 100 * (1 - Math.exp(-t / 0.05)), (t) => 0.16 * Math.min(1, t / 0.06) * Math.exp(-t / 0.2), [0.6, 1, 0.3, 0.6, 0.2, 0.3]);
      moden(b, 0.21, 0.12, [[streu(z, 1600, 0.01), 0.12, 1], [streu(z, 3200, 0.01), 0.06, 0.5]], 0.0004);
    },
  },
  'lampe/flackern': {
    dauer: 0.22,
    laut: -31,
    varianten: 4,
    baue(b, z) {
      schnarren(b, z, 0, streu(z, 0.09, 0.4), 0.5, 0.07, [streu(z, 1500, 0.2), streu(z, 3300, 0.2), 6000]);
      relais(b, z, streu(z, 0.09, 0.3), 0.3, 1);
    },
  },
};

const RATE = 32000;

export const UEBERLADERKLANG: readonly (readonly [string, number])[] = Object.entries(FORMEN).map(([name, f]) => [name, f.varianten ?? 1]);

export function ueberladerKlang(name: string, variante: number): Klang {
  const f = FORMEN[name]!;
  const b = blatt(f.endlos === true ? f.dauer * 1.25 : f.dauer, RATE);
  f.baue(b, zufallFuer(`${name}/${variante}`));
  const d = f.endlos === true ? ring(b.d, Math.round(f.dauer * RATE)) : putze(b.d, RATE, 0.06);
  return aufLautheit({ rate: RATE, kanaele: [d] }, f.laut);
}

/**
 * Der Überlader geht hoch, in Stereo und ohne Ort, weil es die ganze Stadt trifft: 0,6 s Aufladen, Schlag,
 * dann laufen alle Umformer aus und ein sehr tiefer Ton verklingt.
 */
export function hochgehen(): Klang {
  const rate = 24000;
  const dauer = 7;
  const seite = (name: string): Puffer => {
    const z = zufallFuer(`hochgehen/${name}`);
    const b = blatt(dauer, rate);
    const sog = blatt(AUFLADEN, rate);
    sog.d.set(rauschen(sog.d.length, z));
    gleitfilter(sog.d, rate, 'band', (t) => 220 * 24 ** (t / AUFLADEN), 1.4);
    huelle(sog.d, rate, [[0, 0], [AUFLADEN * 0.97, 0.75], [AUFLADEN, 0]]);
    b.d.set(sog.d);
    // Kurz vor dem Schlag ist es 15 ms lang still: Das macht ihn größer.
    surren(b, 0, AUFLADEN - 0.015, (t) => 50 * 2 ** (1 + (3.2 * t) / AUFLADEN), (t) => 0.22 * (t / AUFLADEN) ** 1.5, [1, 0.7, 0.5, 0.5, 0.35, 0.3]);
    const knall = blatt(dauer - AUFLADEN, rate);
    druckstoss(knall, 0, 0.0004, 1);
    druckstoss(knall, 0.0003, 0.006, 1.4);
    druckstoss(knall, 0.011, 0.007, 0.8);
    stoss(knall, z, 0, 5, { ab: 0.12, nach: 0.7, rest: 0.22, hell: 12000, dumpf: 420, gleit: 0.16, ueber: 40 });
    stoss(knall, z, 0.002, 4, { ab: 0.22, nach: 0.8, rest: 0.3, hell: 900, dumpf: 260, gleit: 0.3, ueber: 110 });
    saettige(knall.d, 2.6);
    bumm(knall, 0, 1, 110, 31, 0.09, 0.5);
    for (const hz of [98, 99.3, 147]) moden(knall, 0.002, 0.07, STAB.map((r) => [hz * r * streu(z, 1, 0.004), 1.5 * r ** -0.5, r ** -0.3] as const), 0.0002);
    koerner(knall, z, 0.08, 0.3, { dauer: 1.8, anzahl: 260, von: 1600, bis: 9000, ab: 0.0013, drang: 2.2 });
    // Die Stadt läuft aus: drei Umformergruppen fallen nacheinander in den Keller.
    for (const [ab, hz, fall] of [[0.18, 200, 0.55], [0.34, 300, 0.7], [0.5, 100, 0.9]] as const) {
      surren(knall, ab, 3.4, (t) => 24 + hz * Math.exp(-t / fall), (t) => 0.1 * Math.min(1, t / 0.08) * Math.exp(-t / 0.8), [1, 0.6, 0.4, 0.35, 0.2]);
    }
    surren(knall, 0.6, dauer - AUFLADEN - 0.65, () => (name === 'l' ? 37.5 : 38), (t) => 0.3 * Math.min(1, t / 0.7) * Math.exp(-t / 1.7), [1, 0.35, 0.15]);
    const ab = Math.round(AUFLADEN * rate);
    for (let i = 0; i < knall.d.length && ab + i < b.d.length; i++) b.d[ab + i]! += knall.d[i]!;
    return putze(b.d, rate, 1);
  };
  return aufLautheit({ rate, kanaele: [seite('l'), seite('r')] }, -8);
}
