import type { Lampe } from '../karten/karte.ts';
import { TAU, exp, klemme, sin, weich } from '../mathe/mathe.ts';
import { streu01 } from '../mathe/zufall.ts';
import { TAKT_RATE } from './bewegung.ts';

/** Was gerade mit dem Netz der Karte passiert. */
export const STROM_RUHIG = 0;
/** Der Überlader läuft: Alle Lampen flackern, immer schneller. */
export const STROM_UEBERLADEN = 1;
/** Er ging hoch: Das Licht fällt in einer Welle aus. */
export const STROM_AUS = 2;
/** Er wurde entladen: Das Licht fährt hell hoch. */
export const STROM_HELL = 3;

export interface Strom {
  art: number;
  /** Ort des Überladers. */
  x: number;
  y: number;
  z: number;
  /** Beginn als Takt, bei laufendem Überlader auch das Ende. */
  ab: number;
  bis: number;
}

/** Ein Störer hat gezündet: Lampen im Umkreis sind eine Zeit lang aus. */
export interface Stoerung {
  nr: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  ab: number;
  bis: number;
}

/** Bruchteil der Leistung, den Störer einer Lampe lassen. Notlicht brennt aus dem Akku weiter. */
export function stoerFaktor(stoerungen: readonly Stoerung[], takt: number, nr: number, l: Pick<Lampe, 'pos' | 'notlicht'>): number {
  if (stoerungen.length === 0 || l.notlicht) return 1;
  let f = 1;
  for (const s of stoerungen) {
    const dx = l.pos[0] - s.x;
    const dy = l.pos[1] - s.y;
    const dz = l.pos[2] - s.z;
    if (dx * dx + dy * dy + dz * dz > s.radius * s.radius) continue;
    const an = (takt - s.ab) / TAKT_RATE;
    const rest = (s.bis - takt) / TAKT_RATE;
    if (an < 0 || rest <= 0) continue;
    if (an < 0.35) f *= streu01(nr, Math.floor(an * 26), 4) < 0.5 ? 0.15 : 0.9 - an * 2;
    // Am Ende springen die Lampen eine nach der anderen flackernd wieder an.
    else if (rest < 0.7 && streu01(nr, Math.floor(rest * 18), 5) < 0.75 - rest) f *= 0.8;
    else f = 0;
  }
  return f;
}

export function neuerStrom(): Strom {
  return { art: STROM_RUHIG, x: 0, y: 0, z: 0, ab: 0, bis: 0 };
}

/** Tempo der Wellen in Metern je Sekunde. */
const WELLE_AUS = 42;
const WELLE_HELL = 60;
/** Mehr gemeinsame Blitze je Sekunde wären für manche Menschen gefährlich. Schneller knistern nur einzelne Lampen. */
const PULS_MAX = 2.8;
const PULS_MIN = 0.5;

/** Pulse je Sekunde, wenn der Anteil `t` 0..1 des Countdowns um ist. */
export function pulsTempo(t: number): number {
  return PULS_MIN + (PULS_MAX - PULS_MIN) * t * t;
}

/** Zahl der Pulse seit dem Anschließen, für Lampen, Ton und Anzeige dieselbe. */
export function pulsStand(s: Strom, takt: number): number {
  const dauer = (s.bis - s.ab) / TAKT_RATE;
  const t = klemme((takt - s.ab) / (s.bis - s.ab), 0, 1);
  return dauer * (PULS_MIN * t + ((PULS_MAX - PULS_MIN) * t * t * t) / 3);
}

/**
 * Leistung einer Lampe, 1 ist normal. Reine Funktion von Zustand und Zeit: Client, Server und Bots sehen dasselbe Licht.
 * `takt` darf ein Bruchteil sein. Notlicht hängt nicht am Netz und brennt immer gleich.
 */
export function lampenLeistung(s: Strom, takt: number, nr: number, l: Pick<Lampe, 'pos' | 'notlicht'>): number {
  if (s.art === STROM_RUHIG || l.notlicht) return 1;
  const dx = l.pos[0] - s.x;
  const dy = l.pos[1] - s.y;
  const dz = l.pos[2] - s.z;
  const weit = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const zeit = (takt - s.ab) / TAKT_RATE;
  const eigen = streu01(nr, 7, 1);
  if (s.art === STROM_UEBERLADEN) {
    if (zeit < 0) return 1;
    const t = klemme((takt - s.ab) / (s.bis - s.ab), 0, 1);
    // Der Puls läuft vom Überlader nach außen und kommt bei jeder Lampe etwas anders an.
    const p = pulsStand(s, takt) - weit * 0.006 - eigen * 0.12;
    const phase = p - Math.floor(p);
    const tief = (0.3 + 0.55 * t) * (0.55 + 0.45 * eigen) * (p > 0 ? 1 : 0);
    // Schnell dunkel, langsamer wieder hell.
    const einbruch = phase < 0.12 ? weich(0, 0.12, phase) : 1 - weich(0.12, 0.62, phase);
    let hell = 1 + 0.12 * t - tief * einbruch;
    // Gegen Ende knistern einzelne Lampen dazwischen.
    const stueck = Math.floor(zeit * 14 + eigen * 5);
    if (streu01(nr, stueck, 2) < 0.16 * t * t) hell *= 0.35;
    return Math.max(0.04, hell);
  }
  if (s.art === STROM_AUS) {
    const da = zeit - weit / WELLE_AUS - eigen * 0.05;
    if (da < -0.18) return 1.1;
    // Kurz vor dem Ausfall reißt es jede Lampe noch einmal hoch.
    if (da < 0) return 1.1 + 1.3 * weich(-0.18, -0.02, da);
    if (da < 0.5 && streu01(nr, Math.floor(da * 24), 3) < 0.25) return 0.4 * (1 - da * 2);
    return 0;
  }
  const da = zeit - weit / WELLE_HELL;
  if (da < 0) return 0.5;
  return 1 + 0.75 * (1 - exp(-da * 14)) * exp(-da * 1.1) + 0.04 * sin(da * TAU * 3) * exp(-da * 2);
}
