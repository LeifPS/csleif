/** Tasten eines Befehls als Bits. */
export const T_VOR = 1;
export const T_ZURUECK = 2;
export const T_LINKS = 4;
export const T_RECHTS = 8;
export const T_SPRUNG = 16;
export const T_DUCKEN = 32;
export const T_SCHLEICHEN = 64;
export const T_FEUER = 128;
/** Rechte Maustaste: Zoom oder kurzer Wurf. */
export const T_ZWEIT = 256;
export const T_NACHLADEN = 512;
/** Benutzen: Überlader anschließen, entladen, Waffe aufheben. */
export const T_BENUTZEN = 1024;
export const T_ABLEGEN = 2048;
export const T_ANSEHEN = 4096;

/** Waffenplätze. */
export const PLATZ_PRIMAER = 0;
export const PLATZ_SEKUNDAER = 1;
export const PLATZ_NAHKAMPF = 2;
export const PLATZ_KAPSEL = 3;
export const PLATZ_UEBERLADER = 4;

/**
 * Eingabe eines Spielers für genau einen Takt. Nur diese Befehle verändern den eigenen Spieler,
 * deshalb können Client und Server denselben Verlauf berechnen.
 */
export interface Befehl {
  /** Servertakt, zu dem der Befehl ausgeführt werden soll. */
  nr: number;
  tasten: number;
  /** Blickrichtung am Ende des Takts im Bogenmaß. Gier 0 blickt nach -Z, positive Neigung nach oben. */
  gier: number;
  neigung: number;
  /** Gewünschter Waffenplatz + 1, 0 heißt keine Änderung. */
  platz: number;
  /** Gewünschte Kapselart + 1, 0 heißt keine Änderung. */
  kapsel: number;
  /** Wurde Feuer in diesem Takt gedrückt? Dann gelten Zeitpunkt (0..1 im Takt) und genaue Blickrichtung des Klicks. */
  klick: boolean;
  klickAnteil: number;
  klickGier: number;
  klickNeigung: number;
  /** Takt (mit Bruchteil), den der Client zu Beginn dieses Befehls von den anderen Spielern gezeigt hat. Grundlage des Lag-Ausgleichs. */
  sichtTakt: number;
}

export function leererBefehl(): Befehl {
  return { nr: 0, tasten: 0, gier: 0, neigung: 0, platz: 0, kapsel: 0, klick: false, klickAnteil: 0, klickGier: 0, klickNeigung: 0, sichtTakt: 0 };
}

export function kopiereBefehl(von: Befehl, nach: Befehl): void {
  nach.nr = von.nr;
  nach.tasten = von.tasten;
  nach.gier = von.gier;
  nach.neigung = von.neigung;
  nach.platz = von.platz;
  nach.kapsel = von.kapsel;
  nach.klick = von.klick;
  nach.klickAnteil = von.klickAnteil;
  nach.klickGier = von.klickGier;
  nach.klickNeigung = von.klickNeigung;
  nach.sichtTakt = von.sichtTakt;
}
