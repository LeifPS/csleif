import { KEINE_WAFFE, waffenNr, type Daten } from '../daten/daten.ts';
import type { Zufall } from '../mathe/zufall.ts';
import { WARE_HELM, WARE_WESTE, WARE_ZANGE, darfSeite, pruefeKauf } from '../sim/kauf.ts';
import type { Match } from '../sim/modi/match.ts';
import type { Simulation } from '../sim/simulation.ts';
import { TEAM_NETZWACHT, TEAM_NULLPHASE, type Spieler } from '../sim/spieler.ts';

/** Gemeinsame Linie eines Teams beim Einkauf. */
export const KAUF_PISTOLE = 0;
export const KAUF_SPAREN = 1;
export const KAUF_KNAPP = 2;
export const KAUF_VOLL = 3;

/** Entscheidet für das ganze Team, damit nicht einer spart, während die anderen kaufen. */
export function kaufLinie(sim: Simulation, match: Match, leute: readonly Spieler[], z: Zufall): number {
  const r = sim.daten.regeln;
  const frisch = match.runde === 1 || match.runde === r.halbzeit + 1;
  if (frisch) return KAUF_PISTOLE;
  const m = match.mannschaft(leute[0]!);
  const geld = leute.map((s) => s.geld + (s.prim !== KEINE_WAFFE ? 2700 : 0) + (s.ruestung > 50 ? 700 : 0)).sort((a, b) => a - b);
  const mitte = geld[Math.floor(geld.length / 2)]!;
  const gewehr = leute[0]!.team === TEAM_NULLPHASE ? 2700 : 2900;
  if (mitte >= gewehr + r.preisWeste + 200) return KAUF_VOLL;
  // Letzte Runde vor dem Seitenwechsel oder Matchball: Sparen bringt nichts mehr.
  const letzte = match.runde === r.halbzeit || match.punkte[1 - m]! === r.siegRunden - 1;
  if (letzte) return KAUF_KNAPP;
  const naechste = mitte + Math.min(r.geldNiederlageMax, r.geldNiederlage + r.geldNiederlageMehr * match.pleiten[m]!);
  // Nach einem Sieg mit wenig Geld lohnen günstige Waffen, nach einer Niederlage nur, wenn es nächste Runde trotzdem reicht.
  if (match.pleiten[m] === 0) return mitte >= 1700 ? KAUF_KNAPP : KAUF_SPAREN;
  if (naechste - 1900 >= gewehr + r.preisWesteHelm && mitte >= 1900) return KAUF_KNAPP;
  return z.wahr(0.12) && mitte >= 1900 ? KAUF_KNAPP : KAUF_SPAREN;
}

interface Wunsch {
  id: string;
  gewicht: number;
}

const VOLL: Wunsch[] = [
  { id: 'ampere', gewicht: 10 },
  { id: 'ohm', gewicht: 10 },
  { id: 'gray', gewicht: 1.4 },
  { id: 'newton', gewicht: 0.8 },
];
const KNAPP: Wunsch[] = [
  { id: 'baud', gewicht: 3 },
  { id: 'pascal', gewicht: 2.4 },
  { id: 'bar', gewicht: 1.8 },
  { id: 'gray', gewicht: 2.4 },
  { id: 'kelvin', gewicht: 1 },
];

function waehle(daten: Daten, liste: readonly Wunsch[], team: number, geld: number, z: Zufall): number {
  const da = liste.map((w) => ({ nr: waffenNr(w.id), g: w.gewicht })).filter((w) => darfSeite(daten.waffen[w.nr]!.seite, team) && daten.waffen[w.nr]!.preis <= geld);
  let summe = 0;
  for (const w of da) summe += w.g;
  if (summe === 0) return -1;
  let x = z.f() * summe;
  for (const w of da) {
    x -= w.g;
    if (x <= 0) return w.nr;
  }
  return da[da.length - 1]!.nr;
}

/** Womit ein Bot einem Mitspieler ohne Waffe aushilft: ein Gewehr, wenn das Geld reicht, sonst etwas Günstiges. -1 heißt, es reicht nicht. */
export function waehleGeschenk(daten: Daten, team: number, geld: number, z: Zufall): number {
  const nr = waehle(daten, VOLL, team, geld, z);
  return nr >= 0 ? nr : waehle(daten, KNAPP, team, geld, z);
}

/** Was ein Bot für die eigene Ausrüstung zurückhält, solange er noch nicht eingekauft hat. */
export function eigenbedarf(sim: Simulation, s: Spieler, linie: number): number {
  if (linie < KAUF_KNAPP) return 0;
  const waffe = s.prim !== KEINE_WAFFE ? 0 : linie === KAUF_VOLL ? 2900 : 1500;
  return waffe + (s.ruestung < 60 ? sim.daten.regeln.preisWeste : 0);
}

/** Ein Bot kauft ein. Er benutzt dieselbe Kasse und dieselben Regeln wie ein Mensch. */
export function kaufeEin(sim: Simulation, match: Match, s: Spieler, linie: number, vorliebe: number, praezision: boolean, z: Zufall): void {
  const d = sim.daten;
  const r = d.regeln;
  const hol = (ware: number): boolean => match.kaufe(sim, s, ware, s);
  const preis = (ware: number): number => pruefeKauf(s, 1e9, ware, d).preis;
  if (linie === KAUF_PISTOLE) {
    if (s.team === TEAM_NETZWACHT && z.wahr(0.3)) hol(WARE_ZANGE);
    else if (z.wahr(0.85)) hol(WARE_WESTE);
    return;
  }
  if (linie === KAUF_SPAREN) {
    // Eine schwere Pistole ist drin, wenn das Gewehr in der nächsten Runde trotzdem reicht.
    if (s.prim === KEINE_WAFFE && s.geld > 1900 && z.wahr(0.4)) hol(waffenNr('joule'));
    return;
  }
  if (s.prim === KEINE_WAFFE || (linie === KAUF_VOLL && d.waffen[s.prim]!.preis < 2000 && s.geld > 4200)) {
    let nr = -1;
    if (linie === KAUF_VOLL) {
      const uebrig = s.geld - r.preisWeste;
      if (praezision && s.geld >= d.waffen[waffenNr('candela')]!.preis + r.preisWeste) nr = waffenNr('candela');
      else nr = waehle(d, VOLL, s.team, uebrig, z);
      if (nr < 0) nr = waehle(d, KNAPP, s.team, uebrig, z);
    } else {
      nr = waehle(d, KNAPP, s.team, s.geld - (vorliebe < 0.7 ? r.preisWeste : 0), z);
    }
    if (nr >= 0) hol(nr);
  }
  if (s.ruestung < 60 || !s.helm) {
    if (!(s.geld >= preis(WARE_HELM) && hol(WARE_HELM)) && s.ruestung < 60) hol(WARE_WESTE);
  }
  if (s.team === TEAM_NETZWACHT && !s.entladezange && s.geld > r.preisZange + 100 && z.wahr(0.75)) hol(WARE_ZANGE);
  if (s.geld > 3500 && s.sek !== waffenNr('joule') && z.wahr(0.35)) hol(waffenNr('joule'));
}
