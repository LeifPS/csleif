import { TAU, dB, filter, gleitfilter, huelle, rauschen, surren, zufallFuer, type Klang, type Puffer } from './grund.ts';
import { addiereHalbe, alsKlang, basston, flaeche, grossraum, kernstoss, kontakt, pendelecho, setze, spur, stab, ton, type Spur } from './instrumente.ts';
import { aufLautheit } from './lautheit.ts';

/** Die Musik ist dunkel: 10 kHz Bandbreite genügen und sparen Speicher. Flächen, Bass und Hall rechnen mit der Hälfte. */
const RATE = 20000;

/** Note der Melodie: [Schlag, Halbton über dem mittleren G, Pegel]. */
type Note = readonly [number, number, number?];

interface Akkord {
  /** Länge in Schlägen. */
  laenge: number;
  bass: number;
  toene: readonly number[];
  /** F-Dur: f und a ein Komma tiefer, siehe `ton`. */
  komma?: boolean;
}

/** Die Spuren eines Stücks. `tiefe` und `flaechen` laufen mit halber Rate. */
interface Pult {
  flaechen: Spur;
  tiefe: Spur;
  vorn: Spur;
  schalter: Spur;
}

const pult = (sekunden: number, ring: boolean): Pult => ({
  flaechen: spur(sekunden, RATE / 2, ring),
  tiefe: spur(sekunden, RATE / 2, ring),
  vorn: spur(sekunden, RATE, ring),
  schalter: spur(sekunden, RATE, ring),
});

/** Pegel der tickenden Relais in der Mischung. */
const SCHALTER = 2;

/** Netzbrummen als Orgelpunkt: 50 Hz und die Vielfachen, die zu jedem Akkord auf G passen. */
function brummen(s: Spur, sekunden: number, pegel: (t: number) => number): void {
  const periode = new Float32Array(s.rate / 50);
  for (const [k, p] of [[1, 0.8], [2, 0.62], [3, 0.3], [4, 0.4], [6, 0.26], [8, 0.17], [12, 0.08]] as const) {
    for (let i = 0; i < periode.length; i++) periode[i]! += p * Math.sin((TAU * k * i) / periode.length);
  }
  const n = Math.round(sekunden * s.rate);
  let a = 0;
  for (let i = 0; i < n; i++) {
    if (i % 64 === 0) a = pegel(i / s.rate);
    const x = periode[i % periode.length]! * a;
    s.l[i]! += x;
    s.r[i]! += x;
  }
}

/** Flächen weichen nach jedem Kernstoß kurz zurück, dadurch atmet das Stück. */
function atme(s: Spur, stoesse: readonly number[], tiefe: number): void {
  const n = s.l.length;
  for (const t of stoesse) {
    const ab = Math.round(t * s.rate);
    const laenge = Math.round(0.42 * s.rate);
    for (let i = 0; i < laenge; i++) {
      const j = s.ring ? (ab + i) % n : ab + i;
      if (j >= n) break;
      const g = 1 - tiefe * Math.min(1, i / (0.004 * s.rate)) * (1 - i / laenge) ** 2;
      s.l[j]! *= g;
      s.r[j]! *= g;
    }
  }
}

/** Rauschen, das zu einem Einsatz hin ansteigt. */
function anlauf(s: Spur, name: string, t: number, dauer: number, pegel: number): void {
  for (const [kanal, seite] of [['l', -1], ['r', 1]] as const) {
    const d = rauschen(Math.round(dauer * s.rate), zufallFuer(`${name}/${kanal}`));
    gleitfilter(d, s.rate, 'band', (x) => 260 * 22 ** (x / dauer), 2.2);
    huelle(d, s.rate, [[0, 0], [dauer * 0.6, 0.2], [dauer * 0.98, 1], [dauer, 0]]);
    setze(s, d, t, pegel, seite);
  }
}

/** Mischt die Spuren, legt Hall dazu und bringt das Stück auf Pegel. `luecke` senkt den Bereich der Schritte ab (dB). */
function mische(p: Pult, laut: number, o: { nachhall: number; hall: number; luecke?: number }): Klang {
  const senden = spur(p.flaechen.l.length / p.flaechen.rate, RATE / 2, p.flaechen.ring);
  for (let i = 0; i < senden.l.length; i++) {
    senden.l[i] = 0.5 * p.flaechen.l[i]! + 0.55 * p.vorn.l[2 * i]! + 0.35 * p.schalter.l[2 * i]!;
    senden.r[i] = 0.5 * p.flaechen.r[i]! + 0.55 * p.vorn.r[2 * i]! + 0.35 * p.schalter.r[2 * i]!;
  }
  const raum = grossraum(senden, o.nachhall);
  const ziel = p.vorn;
  addiereHalbe(ziel, p.flaechen, 1);
  addiereHalbe(ziel, p.tiefe, 1);
  addiereHalbe(ziel, raum, o.hall);
  for (let i = 0; i < ziel.l.length; i++) {
    ziel.l[i]! += SCHALTER * p.schalter.l[i]!;
    ziel.r[i]! += SCHALTER * p.schalter.r[i]!;
  }
  if (o.luecke !== undefined) for (const d of [ziel.l, ziel.r]) filter(d, RATE, 'glocke', 2300, 0.55, -o.luecke);
  const klang = alsKlang(ziel);
  if (!ziel.ring) for (const d of klang.kanaele) filter(d, RATE, 'hoch', 25);
  return aufLautheit(klang, laut, 0.9);
}

/** Vorrat an Kontakten: hell, mittel, Schütz. */
function kontakte(name: string): Puffer[] {
  const z = zufallFuer(name);
  return [kontakt(RATE, z, 0.55), kontakt(RATE, z, 0.7), kontakt(RATE, z, 1.7), kontakt(RATE, z, 3.2)];
}

function spieleMelodie(p: Pult, schlag: number, noten: readonly Note[], harmonie: readonly Akkord[], ausklang: number): void {
  const vorrat = new Map<number, Puffer>();
  noten.forEach(([wann, halbton, pegel = 1], i) => {
    let ende = 0;
    const akkord = harmonie.find((a) => (ende += a.laenge) > wann);
    const hz = ton(halbton, akkord?.komma);
    if (!vorrat.has(hz)) vorrat.set(hz, stab(RATE, hz, ausklang * (400 / hz) ** 0.4));
    setze(p.vorn, vorrat.get(hz)!, wann * schlag, 0.27 * pegel, 0.28 * Math.sin(i * 2.4));
  });
}

// ---- Menü ----

const SCHLAG = 0.7;
const TAKTE = 32;

const GM9 = [-9, -5, -2, 2] as const;
const ES7 = [-12, -9, -5, 0] as const;
const CM7 = [-12, -9, -4, 0] as const;
const DSUS = [-10, -7, -5, 0] as const;
const D7 = [-10, -7, -5, -1] as const;
/** Bass: G, F, Es, D, C, Fis, B unter dem tiefen G (100 Hz). */
const [G, F, ES, D, C, FIS, B] = [-24, -26, -28, -29, -31, -25, -21];

/** Vier Teile zu acht Takten: Leerlauf, Motiv, Volllast, Auslaufen. Jede Zeile ist ein Akkord. */
const MENUE_HARMONIE: readonly Akkord[] = [
  { laenge: 8, bass: G!, toene: GM9 },
  { laenge: 8, bass: ES!, toene: ES7 },
  { laenge: 8, bass: C!, toene: CM7 },
  { laenge: 4, bass: D!, toene: DSUS },
  { laenge: 4, bass: D!, toene: D7 },

  { laenge: 8, bass: G!, toene: [-12, -9, -5, 2] },
  { laenge: 8, bass: F!, toene: [-10, -7, -2, 0], komma: true },
  { laenge: 8, bass: ES!, toene: ES7 },
  { laenge: 4, bass: D!, toene: DSUS },
  { laenge: 4, bass: D!, toene: D7 },

  { laenge: 4, bass: ES!, toene: [-9, -5, 0, 3] },
  { laenge: 4, bass: F!, toene: [-10, -7, -2, 2], komma: true },
  { laenge: 4, bass: G!, toene: [-9, -5, 0, 3] },
  { laenge: 4, bass: G!, toene: [-9, -5, -2, 3] },
  { laenge: 4, bass: C!, toene: [-9, -4, 0, 3] },
  { laenge: 4, bass: F!, toene: [-10, -7, -2, 2], komma: true },
  { laenge: 4, bass: B!, toene: [-10, -5, -2, 3] },
  { laenge: 4, bass: FIS!, toene: [-10, -7, -1, 2] },

  { laenge: 8, bass: G!, toene: GM9 },
  { laenge: 8, bass: ES!, toene: ES7 },
  { laenge: 8, bass: C!, toene: CM7 },
  { laenge: 4, bass: D!, toene: DSUS },
  { laenge: 4, bass: D!, toene: D7 },
];

/**
 * Das Motiv: Quinte, kurz zur Sexte hinauf wie ein überspringender Funke, dann durch den Dreiklang hinab.
 * Teil zwei führt es stufenweise abwärts (g, F, Es) und antwortet steigend, Teil drei hebt es eine Oktave.
 */
const motiv = (takt: number, versatz: number, funke: number, terz: number, grund: number, pegel = 1): Note[] => [
  [takt * 4, 7 + versatz, pegel],
  [takt * 4 + 2, 7 + versatz + funke, 0.8 * pegel],
  [takt * 4 + 2.5, 7 + versatz, 0.75 * pegel],
  [takt * 4 + 3, terz, 0.85 * pegel],
  [takt * 4 + 4, grund, pegel],
];

const MENUE_MELODIE: readonly Note[] = [
  [6, 7, 0.4], [7, 8, 0.32], [22, 3, 0.4], [23, 5, 0.32], [30, 2, 0.4],

  ...motiv(8, 0, 1, 3, 0),
  ...motiv(10, -2, 2, 2, -2),
  ...motiv(12, -4, 2, 0, 8),
  [53.5, 7, 0.8], [54, 3, 0.9],
  [56, 2], [57.5, 3, 0.8], [58, 5, 0.9], [59, 7, 0.95],
  [60, 11, 1.1], [61.5, 8, 0.85], [62, 7, 0.9], [63, 5, 0.8],

  ...motiv(16, 5, 2, 7, 10, 1.1),
  [74, 12, 0.85], [74.5, 10, 0.8], [75, 5, 0.9],
  ...motiv(18, 0, 1, 3, 12, 1.1),
  [81.5, 10, 0.85], [82, 7, 0.95],
  [84, 8, 1.1], [86, 10, 0.85], [86.5, 8, 0.8], [87, 5, 0.9],
  [88, 14, 1.1], [89.5, 12, 0.85], [90, 10, 0.95], [91, 8, 0.9],
  [92, 7, 1], [93.5, 10, 0.9], [94, 14, 1.05], [95, 15, 1.2],
  [96, 14, 1.1], [97.5, 11, 1], [99, 7, 0.9],

  [100, 12, 0.9], [100, 0, 0.7], [106, 7, 0.6], [107, 8, 0.5], [108, 7, 0.65], [112, 3, 0.55], [116, 0, 0.55], [124, 2, 0.45], [126, 5, 0.4],
];

/** Schaltmuster je Teil, in Sechzehnteln des Takts: [hell, mittel, Schütz, Kernstoß]. */
const MENUE_MUSTER = [
  [[0, 6, 10], [8], [], []],
  [[0, 3, 6, 10, 14], [4, 12], [8], [0, 10]],
  [[0, 2, 3, 6, 8, 10, 11, 14], [5, 13], [4, 12], [0, 6, 10]],
  [[0, 6, 10, 13], [8], [], [0]],
] as const;

export const MENUE_DAUER = TAKTE * 4 * SCHLAG;

export function menue(): Klang {
  const p = pult(MENUE_DAUER, true);
  const z = zufallFuer('musik/menue');
  const teilVon = (t: number): number => Math.floor(t / (8 * 4 * SCHLAG)) % 4;

  let schlag = 0;
  for (const a of MENUE_HARMONIE) {
    const teil = teilVon(schlag * SCHLAG);
    const dauer = a.laenge * SCHLAG;
    const t = schlag * SCHLAG;
    const hell = [0.1, 0.3, 0.62, 0.16][teil]!;
    a.toene.forEach((h, i) => {
      flaeche(p.flaechen, t, dauer, ton(h, a.komma), [0.095, 0.054, 0.058, 0.074][teil]!, {
        an: teil === 2 ? 0.35 : 0.9,
        ab: teil === 2 ? 0.8 : 1.5,
        hell: (x) => hell * (0.75 + 0.35 * Math.sin((TAU * (t + x)) / (8 * SCHLAG) + i * 1.3)),
      });
    });
    const tief = basston(p.tiefe.rate, ton(a.bass, a.komma), 0.3);
    const lang = teil === 0 || teil === 3;
    if (lang) flaeche(p.tiefe, t, dauer - 0.2, ton(a.bass), 0.085, { an: 0.25, ab: 0.5, breite: 0.0008, hell: () => 0 });
    else {
      const schritte = teil === 1 ? [0, 1.5, 3] : [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
      for (let takt = 0; takt < a.laenge / 4; takt++) {
        for (const s of schritte) {
          const oktave = teil === 2 && s % 1 === 0.5 && s !== 1.5;
          const klang = oktave ? basston(p.tiefe.rate, ton(a.bass + 12, a.komma), 0.16) : tief;
          setze(p.tiefe, klang, t + (takt * 4 + s) * SCHLAG, (s === 0 ? 0.25 : 0.19) * (oktave ? 0.6 : 1));
        }
      }
    }
    schlag += a.laenge;
  }

  const [hell, mittel, tief, schuetz] = kontakte('musik/menue/kontakte') as [Puffer, Puffer, Puffer, Puffer];
  const stossKlang = kernstoss(p.tiefe.rate, z);
  const stoesse: number[] = [];
  for (let takt = 0; takt < TAKTE; takt++) {
    const teil = Math.floor(takt / 8);
    const muster = MENUE_MUSTER[teil]!;
    const bei = (s: number): number => (takt * 4 + s / 4) * SCHLAG;
    for (const s of muster[0]) setze(p.schalter, s % 4 === 2 ? tief : hell, bei(s), (s % 8 === 0 ? 0.075 : 0.05) * (0.8 + 0.4 * z.f()), s % 4 === 2 ? 0.5 : -0.55);
    for (const s of muster[1]) setze(p.schalter, mittel, bei(s), 0.07, 0.65);
    for (const s of muster[2]) setze(p.schalter, schuetz, bei(s), teil === 2 ? 0.17 : 0.12, 0.1);
    // Der letzte Takt eines Teils lässt den Kernstoß aus und holt Luft.
    if (takt % 8 === 7) continue;
    if (teil === 3 && takt % 2 === 1) continue;
    for (const s of muster[3]) {
      stoesse.push(bei(s));
      setze(p.tiefe, stossKlang, bei(s), s === 0 ? 0.36 : 0.25);
    }
  }
  atme(p.flaechen, stoesse, 0.45);

  spieleMelodie(p, SCHLAG, MENUE_MELODIE, MENUE_HARMONIE, 0.85);
  pendelecho(p.vorn, SCHLAG * 0.75, 0.46, 0.5);
  anlauf(p.vorn, 'menue/a', 6 * 4 * SCHLAG, 8 * SCHLAG, 0.035);
  anlauf(p.vorn, 'menue/b', 14 * 4 * SCHLAG, 8 * SCHLAG, 0.075);
  brummen(p.tiefe, MENUE_DAUER, (t) => 0.034 * (1 + 0.25 * Math.sin((TAU * t) / (8 * SCHLAG))) * (teilVon(t) === 0 ? 1.7 : 1));
  return mische(p, -18, { nachhall: 3.4, hall: 0.55 });
}

// ---- Kaufphase ----

const KAUF_SCHLAG = 15 / 32;

const KAUF_HARMONIE: readonly Akkord[] = [
  { laenge: 4, bass: G!, toene: [-9, -5, 0] },
  { laenge: 4, bass: ES!, toene: [-9, -4, 0] },
  { laenge: 4, bass: C!, toene: [-9, -4, 0, 2] },
  { laenge: 4, bass: D!, toene: [-10, -5, 0] },
  { laenge: 4, bass: G!, toene: [-9, -5, 0, 3] },
  { laenge: 4, bass: ES!, toene: [-9, -4, 0, 3] },
  { laenge: 4, bass: D!, toene: [-10, -5, -1, 5] },
];

const KAUF_MELODIE: readonly Note[] = [
  ...motiv(0, 0, 1, 3, 0),
  ...motiv(2, -2, 2, 3, 2, 0.95),
  [14, 5, 0.8], [15, 7, 0.9],
  ...motiv(4, 5, 1, 7, 8, 1.05),
  [22, 7, 0.85], [22.5, 5, 0.8], [23, 3, 0.85],
  [24, 2, 0.95], [25, 5, 0.95], [26, 7, 1], [27, 11, 1.1],
  // Auflösung: Der Leitton findet nach Hause.
  [28, 12, 1.25], [28, 3, 0.8], [28, 7, 0.8], [30, 0, 0.6],
];

/** 15 s: treibt mit den Schaltern voran und löst sich im letzten Takt in g-Moll auf, bevor die Runde beginnt. */
export function kauf(): Klang {
  const p = pult(15, false);
  const s = KAUF_SCHLAG;
  let schlag = 0;
  for (const a of KAUF_HARMONIE) {
    const t = schlag * s;
    const fort = schlag / 28;
    for (const h of a.toene) flaeche(p.flaechen, t, a.laenge * s, ton(h), 0.044 + 0.026 * fort, { an: 0.12, ab: 0.4, hell: () => 0.12 + 0.6 * fort });
    const klang = basston(p.tiefe.rate, ton(a.bass), 0.16);
    const oben = basston(p.tiefe.rate, ton(a.bass + 12), 0.1);
    for (let k = 0; k < 8; k++) setze(p.tiefe, k % 4 === 3 ? oben : klang, t + (k * s) / 2, k === 0 ? 0.24 : 0.17);
    schlag += a.laenge;
  }
  const ende = 28 * s;
  for (const h of [-12, -9, -5, 0]) flaeche(p.flaechen, ende, 0.35, ton(h), 0.085, { an: 0.01, ab: 1.45, hell: (x) => 0.75 * Math.exp(-x / 0.35) });
  flaeche(p.tiefe, ende, 0.3, ton(G!), 0.2, { an: 0.01, ab: 1.4, breite: 0.0008, hell: () => 0 });

  const z = zufallFuer('musik/kauf');
  const [hell, mittel, tief, schuetz] = kontakte('musik/kauf/kontakte') as [Puffer, Puffer, Puffer, Puffer];
  const stossKlang = kernstoss(p.tiefe.rate, z);
  const stoesse: number[] = [ende];
  for (let i = 0; i < 28 * 4; i++) {
    const takt = Math.floor(i / 16);
    const s16 = i % 16;
    const t = (i * s) / 4;
    // Das Sechzehntelraster füllt sich von Takt zu Takt.
    if (s16 % 4 === 0 || (takt > 0 && s16 % 2 === 0) || (takt > 3 && z.wahr(0.75))) setze(p.schalter, s16 % 4 === 2 ? mittel : hell, t, s16 % 4 === 0 ? 0.075 : 0.048, s16 % 2 === 0 ? -0.45 : 0.5);
    if (s16 === 4 || s16 === 12) setze(p.schalter, takt < 2 ? tief : schuetz, t, 0.13, 0.12);
    if (s16 === 0 || s16 === 8 || (takt % 2 === 1 && s16 === 14)) {
      stoesse.push(t);
      setze(p.tiefe, stossKlang, t, 0.3);
    }
  }
  setze(p.tiefe, stossKlang, ende, 0.5);
  setze(p.schalter, schuetz, ende, 0.2);
  atme(p.flaechen, stoesse.slice(1), 0.35);
  spieleMelodie(p, s, KAUF_MELODIE, KAUF_HARMONIE, 0.5);
  pendelecho(p.vorn, s * 0.75, 0.3, 0.35);
  anlauf(p.vorn, 'kauf', 20 * s, 8 * s, 0.05);
  brummen(p.tiefe, 15, (t) => 0.026 * Math.min(1, t / 0.3) * Math.min(1, (15 - t) / 1.2));
  const k = mische(p, -21, { nachhall: 1.6, hall: 0.4, luecke: 7 });
  for (const d of k.kanaele) huelle(d, RATE, [[0, 1], [14, 1], [15, 0]]);
  return k;
}

// ---- Letzte zehn Sekunden ----

/**
 * 10 s, die nicht nach Hause finden: Über dem liegenden G steigt eine Mittelstimme in Halbtönen d, es, e, f, fis.
 * Das erwartete g ist der Schlag des Überladers. Die Schalter verdoppeln ihr Tempo dreimal.
 */
export function countdown(): Klang {
  const p = pult(10, false);
  const stufen: readonly (readonly [readonly number[], number])[] = [
    [[-9, 0], -5],
    [[-9, 0], -4],
    [[-9, 0], -3],
    [[-8, 0], -2],
    [[-7, 2, 8], -1],
  ];
  stufen.forEach(([halt, steigt], i) => {
    const pegel = 0.045 + 0.009 * i;
    const hell = (x: number): number => 0.1 + 0.16 * i + 0.05 * x;
    for (const h of halt) flaeche(p.flaechen, i * 2, 2, ton(h), pegel, { an: 0.25, ab: 0.3, hell });
    flaeche(p.flaechen, i * 2, 2, ton(steigt), pegel * 1.5, { an: 0.06, ab: 0.25, hell: (x) => hell(x) + 0.15 });
    flaeche(p.flaechen, i * 2, 2, ton(steigt - 12), pegel * 1.1, { an: 0.06, ab: 0.25, hell });
    setze(p.vorn, stab(RATE, ton(steigt + 12), 0.5), i * 2, 0.16 + 0.025 * i, i % 2 === 0 ? -0.3 : 0.3);
  });
  const z = zufallFuer('musik/countdown');
  const [hell, , tief, schuetz] = kontakte('musik/countdown/kontakte') as [Puffer, Puffer, Puffer, Puffer];
  const stossKlang = kernstoss(p.tiefe.rate, z);
  const bass = basston(p.tiefe.rate, 50, 0.12);
  const bassHoch = basston(p.tiefe.rate, 100, 0.1);
  const stoesse: number[] = [];
  for (let i = 0; i < 160; i++) {
    const t = i / 16;
    const abstand = t < 4 ? 8 : t < 7 ? 4 : t < 9 ? 2 : 1;
    if (i % abstand === 0) {
      setze(p.schalter, i % (abstand * 2) === 0 ? hell : tief, t, 0.06 + 0.005 * t, i % (abstand * 2) === 0 ? -0.35 : 0.35);
      if (t < 9 || i % 2 === 0) setze(p.tiefe, i % 8 === 0 ? bass : bassHoch, t, 0.14 + 0.012 * t);
    }
    if (i % 16 === 0 || (t >= 6 && i % 8 === 0)) {
      stoesse.push(t);
      setze(p.tiefe, stossKlang, t, 0.4);
      if (t >= 8) setze(p.schalter, schuetz, t, 0.12);
    }
  }
  atme(p.flaechen, stoesse, 0.4);
  anlauf(p.vorn, 'countdown', 3, 7, 0.13);
  // Endloser Aufstieg: Oktaven schieben sich nach oben, unten blendet die nächste ein.
  for (let k = 0; k < 5; k++) {
    const lage = (t: number): number => (k + (t / 10) * 1.5) % 5;
    for (const [d, versatz] of [[p.flaechen.l, 0.998], [p.flaechen.r, 1.002]] as const) {
      surren({ d, rate: p.flaechen.rate }, 0, 10, (t) => versatz * 50 * 2 ** lage(t), (t) => 0.05 * (0.25 + t / 13) * Math.sin((Math.PI * lage(t)) / 5) ** 2, [1, 0.4, 0.2]);
    }
  }
  brummen(p.tiefe, 10, (t) => 0.035 + 0.003 * t);
  const k = mische(p, -21, { nachhall: 1.3, hall: 0.35, luecke: 8 });
  for (const d of k.kanaele) huelle(d, RATE, [[0, dB(-5)], [9.97, 1], [10, 0]]);
  return k;
}

export const STUECKE: Record<string, () => Klang> = { menue, kauf, countdown };
