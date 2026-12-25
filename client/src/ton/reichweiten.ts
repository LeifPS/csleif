/**
 * Alle Hörweiten des Spiels in Metern. Reine Zahlen und Rechnungen ohne DOM: Bots hören damit genau so weit wie
 * Spieler, und der Server weiß, wessen Geräusche er schicken muss.
 */
export interface Hoerweite {
  /** Bis hierhin volle Lautstärke. */
  nah: number;
  /** Ab hier ist es still. */
  ende: number;
  /** Abfall dazwischen: 1 halbiert den Schalldruck je Verdopplung der Entfernung (6 dB), 0,5 nur auf 71 % (3 dB). */
  abfall: number;
}

/** Laufschritte. Bis etwa 22 m brauchbar, danach blenden sie auf null aus. */
export const SCHRITT: Hoerweite = { nah: 1.6, ende: 24, abfall: 0.7 };

/** Schüsse trägt es bis zu "laut" aus waffen.json mal diesem Faktor. */
export const SCHUSS_FAKTOR = 1.6;
const SCHUSS_NAH = 3;
const SCHUSS_ABFALL = 0.75;

/** Überblendung vom nahen zum fernen Schussklang: Anteile der Hörweite, begrenzt in Metern. */
const FERN_AB = { anteil: 0.12, hoechstens: 10 };
const FERN_GANZ = { anteil: 0.55, hoechstens: 48 };

export const HOERWEITEN = {
  sprung: { nah: 1.6, ende: 18, abfall: 0.75 },
  landung: { nah: 1.8, ende: 28, abfall: 0.7 },
  hand: { nah: 1.2, ende: 16, abfall: 0.8 },
  schlag: { nah: 1.5, ende: 20, abfall: 0.8 },
  einschlag: { nah: 2, ende: 32, abfall: 0.9 },
  vorbeiflug: { nah: 1.5, ende: 12, abfall: 0.6 },
  glasbruch: { nah: 3, ende: 45, abfall: 0.7 },
  abschalten: { nah: 2.5, ende: 40, abfall: 0.7 },
  wurf: { nah: 1.5, ende: 15, abfall: 0.8 },
  abprall: { nah: 2, ende: 30, abfall: 0.75 },
  nebel: { nah: 3, ende: 38, abfall: 0.75 },
  blitz: { nah: 4, ende: 95, abfall: 0.75 },
  splitter: { nah: 5, ende: 130, abfall: 0.75 },
  lichtbogen: { nah: 3, ende: 38, abfall: 0.75 },
  stoerer: { nah: 3, ende: 45, abfall: 0.7 },
  anschliessen: { nah: 3, ende: 32, abfall: 0.75 },
  angeschlossen: { nah: 5, ende: 70, abfall: 0.55 },
  puls: { nah: 4, ende: 60, abfall: 0.6 },
  entladen: { nah: 3, ende: 32, abfall: 0.75 },
  gerettet: { nah: 5, ende: 80, abfall: 0.55 },
  abbruch: { nah: 3, ende: 28, abfall: 0.75 },
  lampe: { nah: 3, ende: 34, abfall: 0.9 },
  dauerTrafo: { nah: 2.5, ende: 26, abfall: 0.9 },
  dauerTurbine: { nah: 8, ende: 60, abfall: 0.8 },
  dauerWind: { nah: 6, ende: 45, abfall: 0.8 },
  dauerWasser: { nah: 6, ende: 55, abfall: 0.8 },
  dauerLampe: { nah: 1.2, ende: 9, abfall: 1 },
  dauerLichtbogen: { nah: 2, ende: 26, abfall: 0.9 },
  dauerTram: { nah: 5, ende: 48, abfall: 0.8 },
  dauerLaub: { nah: 3, ende: 24, abfall: 0.9 },
  dauerLuefter: { nah: 2, ende: 20, abfall: 0.9 },
} satisfies Record<string, Hoerweite>;

export type HoerweitenName = keyof typeof HOERWEITEN;

/** Bei diesem Anteil von `ende` beginnt das Ausblenden auf null. */
const AUSBLENDEN = 0.84;

/** Lautstärke 0..1 in `weit` Metern Entfernung. */
export function pegelIn(h: Hoerweite, weit: number): number {
  if (!(weit < h.ende)) return 0;
  const g = weit <= h.nah ? 1 : (h.nah / weit) ** h.abfall;
  const rand = h.ende * AUSBLENDEN;
  if (weit <= rand) return g;
  const x = (h.ende - weit) / (h.ende - rand);
  return g * x * x * (3 - 2 * x);
}

/** `laut` ist der Wert aus waffen.json. */
export function schussWeite(laut: number): Hoerweite {
  return { nah: SCHUSS_NAH, ende: laut * SCHUSS_FAKTOR, abfall: SCHUSS_ABFALL };
}

/** Anteil des fernen Klangs an einem Schuss, 0..1. Nah und fern werden leistungsgleich überblendet. */
export function fernAnteil(laut: number, weit: number): number {
  const ende = laut * SCHUSS_FAKTOR;
  const ab = Math.min(FERN_AB.hoechstens, ende * FERN_AB.anteil);
  const ganz = Math.min(FERN_GANZ.hoechstens, ende * FERN_GANZ.anteil);
  const x = Math.min(1, Math.max(0, (weit - ab) / (ganz - ab)));
  return x * x * (3 - 2 * x);
}

/** Luft schluckt Höhen: Grenzfrequenz in Hz nach `weit` Metern. */
export const luftGrenze = (weit: number): number => 20000 / (1 + (weit / 42) ** 1.4);
