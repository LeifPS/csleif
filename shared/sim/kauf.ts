import { KEINE_WAFFE, type Daten } from '../daten/daten.ts';
import { TEAM_NETZWACHT, TEAM_NULLPHASE, kapselSumme, kapselZahl, type Spieler } from './spieler.ts';

/** Waren im Kaufmenü: 0..63 sind Waffennummern, darüber die Ausrüstung. */
export const WARE_WESTE = 64;
export const WARE_HELM = 65;
export const WARE_ZANGE = 66;
/** Kapseln: `WARE_KAPSEL + Art`. */
export const WARE_KAPSEL = 80;

/** `voll` heißt: Die Taschen für Kapseln sind voll. */
export type KaufGrund = 'ok' | 'geld' | 'seite' | 'hat' | 'voll' | 'unbekannt';

export interface Angebot {
  preis: number;
  grund: KaufGrund;
}

/** Was von einem Spieler für den Einkauf zählt. Der Client füllt es auch für Mitspieler. */
export type Kunde = Pick<Spieler, 'team' | 'prim' | 'sek' | 'ruestung' | 'helm' | 'entladezange' | 'kapsel0' | 'kapsel1' | 'kapsel2' | 'kapsel3' | 'kapsel4'>;

export function darfSeite(seite: string, team: number): boolean {
  return seite === 'beide' || (seite === 'nullphase' && team === TEAM_NULLPHASE) || (seite === 'netzwacht' && team === TEAM_NETZWACHT);
}

/** Preis einer Ware für diesen Kunden und ob sie mit so viel Geld zu haben ist. Raum und Kaufmenü fragen dieselbe Stelle. */
export function pruefeKauf(k: Kunde, geld: number, ware: number, daten: Daten): Angebot {
  const r = daten.regeln;
  let preis = 0;
  let grund: KaufGrund = 'ok';
  if (ware < WARE_WESTE) {
    const w = daten.waffen[ware];
    if (w === undefined || w.platz === 'nahkampf') return { preis: 0, grund: 'unbekannt' };
    preis = w.preis;
    if (!darfSeite(w.seite, k.team)) grund = 'seite';
    else if ((w.platz === 'primaer' ? k.prim : k.sek) === ware) grund = 'hat';
  } else if (ware === WARE_WESTE) {
    preis = r.preisWeste;
    if (k.ruestung >= daten.treffer.ruestungMax) grund = 'hat';
  } else if (ware === WARE_HELM) {
    const voll = k.ruestung >= daten.treffer.ruestungMax;
    preis = voll ? r.preisHelm : r.preisWesteHelm;
    if (voll && k.helm) grund = 'hat';
    else if (k.helm) preis = r.preisWeste;
  } else if (ware === WARE_ZANGE) {
    preis = r.preisZange;
    if (k.team !== TEAM_NETZWACHT) grund = 'seite';
    else if (k.entladezange) grund = 'hat';
  } else if (ware >= WARE_KAPSEL && ware < WARE_KAPSEL + daten.kapseln.arten.length) {
    const art = daten.kapseln.arten[ware - WARE_KAPSEL]!;
    preis = art.preis;
    if (kapselZahl(k, ware - WARE_KAPSEL) >= art.hoechstens) grund = 'hat';
    else if (kapselSumme(k) >= r.kapselnMax) grund = 'voll';
  } else {
    return { preis: 0, grund: 'unbekannt' };
  }
  if (grund === 'ok' && geld < preis) grund = 'geld';
  return { preis, grund };
}

/** Wert der Ausrüstung in Watt, für den Geldverlauf und die Entscheidungen der Bots. */
export function ausruestungsWert(s: Spieler, daten: Daten): number {
  let w = 0;
  if (s.prim !== KEINE_WAFFE) w += daten.waffen[s.prim]!.preis;
  if (s.sek !== KEINE_WAFFE) w += daten.waffen[s.sek]!.preis;
  if (s.ruestung > 0) w += s.helm ? daten.regeln.preisWesteHelm : daten.regeln.preisWeste;
  if (s.entladezange) w += daten.regeln.preisZange;
  for (let i = 0; i < daten.kapseln.arten.length; i++) w += kapselZahl(s, i) * daten.kapseln.arten[i]!.preis;
  return w;
}
