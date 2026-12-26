import { KEINE_WAFFE, ZANGE, type Daten, type WaffenDaten } from '../daten/daten.ts';
import { klemme, mix } from '../mathe/mathe.ts';
import { PLATZ_KAPSEL, PLATZ_NAHKAMPF, PLATZ_PRIMAER, PLATZ_SEKUNDAER } from './befehl.ts';
import { WAFFE_KAPSEL } from './kapselarten.ts';

export const TEAM_KEINS = 0;
export const TEAM_NULLPHASE = 1;
export const TEAM_NETZWACHT = 2;

/** Was die Hände gerade tun. */
export const HAND_BEREIT = 0;
export const HAND_ZIEHEN = 1;
export const HAND_NACHLADEN = 2;
/** Einzelne Patronen nachschieben (Bar). */
export const HAND_PATRONEN = 3;
/** Kapsel ist scharf und wird gehalten. */
export const HAND_WURF_HALTEN = 4;
export const HAND_WURF = 5;
export const HAND_ANSCHLIESSEN = 6;
export const HAND_ENTLADEN = 7;

export const ANZAHL_KAPSELARTEN = 5;

export type FeldArt = 'f32' | 'u8' | 'i8' | 'u16' | 'bool';

/**
 * Alle Felder, die den Zustand eines Spielers ausmachen. Diese Tabelle steuert Kopieren, Prüfsumme und
 * Übertragung, damit nie ein Feld vergessen wird. Neue Felder gehören in die Klasse und hierher.
 */
export const SPIELER_FELDER = [
  ['team', 'u8'],
  ['lebt', 'bool'],
  ['lp', 'u8'],
  ['ruestung', 'u8'],
  ['helm', 'bool'],
  ['entladezange', 'bool'],
  ['geld', 'u16'],
  ['laufenAb', 'f32'],
  ['feuernAb', 'f32'],
  ['x', 'f32'],
  ['y', 'f32'],
  ['z', 'f32'],
  ['vx', 'f32'],
  ['vy', 'f32'],
  ['vz', 'f32'],
  ['vorX', 'f32'],
  ['vorY', 'f32'],
  ['vorZ', 'f32'],
  ['vorAuge', 'f32'],
  ['gier', 'f32'],
  ['neigung', 'f32'],
  ['vorGier', 'f32'],
  ['vorNeigung', 'f32'],
  ['duck', 'f32'],
  ['amBoden', 'bool'],
  ['bodenMaterial', 'u8'],
  ['leiter', 'i8'],
  ['leiterSperre', 'u8'],
  ['sprungGesperrt', 'bool'],
  ['sprungWunsch', 'u8'],
  ['duckTaste', 'bool'],
  ['duckErmuedung', 'f32'],
  ['sprungErmuedung', 'f32'],
  ['langsam', 'f32'],
  ['landung', 'f32'],
  ['schrittWeg', 'f32'],
  ['gangPhase', 'f32'],
  ['gangStaerke', 'f32'],
  ['platz', 'u8'],
  ['vorPlatz', 'u8'],
  ['prim', 'u8'],
  ['primMag', 'u8'],
  ['primRes', 'u8'],
  ['sek', 'u8'],
  ['sekMag', 'u8'],
  ['sekRes', 'u8'],
  ['kapsel0', 'u8'],
  ['kapsel1', 'u8'],
  ['kapsel2', 'u8'],
  ['kapsel3', 'u8'],
  ['kapsel4', 'u8'],
  ['kapselWahl', 'u8'],
  ['ueberlader', 'bool'],
  ['hand', 'u8'],
  ['handAb', 'f32'],
  ['handBis', 'f32'],
  ['magazinDrin', 'bool'],
  ['wurfKurz', 'bool'],
  ['naechsterSchuss', 'f32'],
  ['primSperre', 'f32'],
  ['letzterSchuss', 'f32'],
  ['blindBis', 'f32'],
  ['blindWeg', 'f32'],
  ['stufe', 'f32'],
  ['hitze', 'f32'],
  ['salveRest', 'u8'],
  ['zoom', 'u8'],
  ['zoomAb', 'f32'],
  ['zweitTaste', 'bool'],
  ['feuerTaste', 'bool'],
  ['benutzenTaste', 'bool'],
  ['ablegeTaste', 'bool'],
  ['abzugWunsch', 'u8'],
  ['schussNr', 'u16'],
] as const satisfies readonly (readonly [string, FeldArt])[];

export type SpielerFeld = (typeof SPIELER_FELDER)[number][0];

export class Spieler {
  /** Platz in der Partie, ändert sich nie. */
  readonly nr: number;
  name = '';
  istBot = false;

  team: number = TEAM_KEINS;
  lebt = false;
  lp = 0;
  ruestung = 0;
  helm = false;
  entladezange = false;
  geld = 0;
  /** Takt, ab dem die Füße bzw. die Waffe frei sind. So weiß auch die Vorhersage genau, wann die Kaufphase endet. */
  laufenAb = 0;
  feuernAb = 0;

  /** Fußpunkt (Mitte der Standfläche). */
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  /** Stand vor dem letzten Takt: Der Client zeigt Zwischenschritte, und Schüsse gehen von dort aus, wo man sich beim Klick gesehen hat. */
  vorX = 0;
  vorY = 0;
  vorZ = 0;
  vorAuge = 0;
  gier = 0;
  neigung = 0;
  vorGier = 0;
  vorNeigung = 0;
  /** 0 steht, 1 ist ganz geduckt. */
  duck = 0;
  amBoden = false;
  bodenMaterial = 0;
  /** Nummer der Leiter oder -1. */
  leiter = -1;
  leiterSperre = 0;
  sprungGesperrt = false;
  sprungWunsch = 0;
  duckTaste = false;
  duckErmuedung = 0;
  sprungErmuedung = 0;
  /** 1 direkt nach einem Treffer, klingt ab und bremst so lange. */
  langsam = 0;
  /** 1 direkt nach einer harten Landung, klingt ab und verschlechtert so lange die Genauigkeit. */
  landung = 0;
  schrittWeg = 0;
  /** Phase des Laufzyklus im Bogenmaß und seine Stärke 0..1, für Beinhaltung und Trefferzonen. */
  gangPhase = 0;
  gangStaerke = 0;

  platz = PLATZ_NAHKAMPF;
  vorPlatz = PLATZ_NAHKAMPF;
  prim: number = KEINE_WAFFE;
  primMag = 0;
  primRes = 0;
  sek: number = KEINE_WAFFE;
  sekMag = 0;
  sekRes = 0;
  kapsel0 = 0;
  kapsel1 = 0;
  kapsel2 = 0;
  kapsel3 = 0;
  kapsel4 = 0;
  kapselWahl = 0;
  ueberlader = false;
  hand = HAND_BEREIT;
  handAb = 0;
  handBis = 0;
  magazinDrin = false;
  wurfKurz = false;
  /** Frühester Takt (mit Bruchteil) für den nächsten Schuss. */
  naechsterSchuss = 0;
  /** `naechsterSchuss` der weggesteckten Hauptwaffe. Kurz zur Pistole und zurück verkürzt ihre Pause nicht. */
  primSperre = 0;
  letzterSchuss = -1000;
  /** Bis zu diesem Takt sieht der Spieler nach einem Blitz gar nichts, danach bis `blindWeg` immer mehr. */
  blindBis = 0;
  blindWeg = 0;
  /** Position im Rückstoßmuster (0 = erster Schuss). */
  stufe = 0;
  /** Aufgelaufene Streuung aus Dauerfeuer in Grad. */
  hitze = 0;
  salveRest = 0;
  zoom = 0;
  zoomAb = 0;
  zweitTaste = false;
  feuerTaste = false;
  benutzenTaste = false;
  ablegeTaste = false;
  /** Takte, die ein zu früher Klick noch gilt. */
  abzugWunsch = 0;
  schussNr = 0;

  constructor(nr: number) {
    this.nr = nr;
  }
}

type FeldZugriff = Record<string, number | boolean>;

const ALLE_FELDER: string[] = SPIELER_FELDER.map((f) => f[0]);

export function kopiereSpieler(von: Spieler, nach: Spieler): void {
  const a = von as unknown as FeldZugriff;
  const b = nach as unknown as FeldZugriff;
  for (let i = 0; i < ALLE_FELDER.length; i++) {
    const f = ALLE_FELDER[i]!;
    b[f] = a[f]!;
  }
  nach.name = von.name;
  nach.istBot = von.istBot;
}

/**
 * Rundet alle Kommazahlen auf 32 Bit. So ist der übertragene Zustand exakt der gerechnete,
 * und die Vorhersage des Clients weicht ohne echten Grund nie vom Server ab.
 */
export function festigeSpieler(s: Spieler): void {
  // Ausgeschrieben, weil der Zugriff über Feldnamen ein Achtel der ganzen Rechenzeit kostete. Ein Test vergleicht mit SPIELER_FELDER.
  s.laufenAb = Math.fround(s.laufenAb);
  s.feuernAb = Math.fround(s.feuernAb);
  s.x = Math.fround(s.x);
  s.y = Math.fround(s.y);
  s.z = Math.fround(s.z);
  s.vx = Math.fround(s.vx);
  s.vy = Math.fround(s.vy);
  s.vz = Math.fround(s.vz);
  s.vorX = Math.fround(s.vorX);
  s.vorY = Math.fround(s.vorY);
  s.vorZ = Math.fround(s.vorZ);
  s.vorAuge = Math.fround(s.vorAuge);
  s.gier = Math.fround(s.gier);
  s.neigung = Math.fround(s.neigung);
  s.vorGier = Math.fround(s.vorGier);
  s.vorNeigung = Math.fround(s.vorNeigung);
  s.duck = Math.fround(s.duck);
  s.duckErmuedung = Math.fround(s.duckErmuedung);
  s.sprungErmuedung = Math.fround(s.sprungErmuedung);
  s.langsam = Math.fround(s.langsam);
  s.landung = Math.fround(s.landung);
  s.schrittWeg = Math.fround(s.schrittWeg);
  s.gangPhase = Math.fround(s.gangPhase);
  s.gangStaerke = Math.fround(s.gangStaerke);
  s.handAb = Math.fround(s.handAb);
  s.handBis = Math.fround(s.handBis);
  s.naechsterSchuss = Math.fround(s.naechsterSchuss);
  s.primSperre = Math.fround(s.primSperre);
  s.letzterSchuss = Math.fround(s.letzterSchuss);
  s.blindBis = Math.fround(s.blindBis);
  s.blindWeg = Math.fround(s.blindWeg);
  s.stufe = Math.fround(s.stufe);
  s.hitze = Math.fround(s.hitze);
  s.zoomAb = Math.fround(s.zoomAb);
}

export function koerperHoehe(s: Spieler, daten: Daten): number {
  return mix(daten.bewegung.hoeheStehend, daten.bewegung.hoeheGeduckt, s.duck);
}

/** Augenhöhe über dem Fußpunkt. */
export function augenHoehe(s: Spieler, daten: Daten): number {
  return mix(daten.bewegung.augeStehend, daten.bewegung.augeGeduckt, s.duck);
}

/** Nummer der Waffe in der Hand oder KEINE_WAFFE (Kapsel, Überlader). */
export function aktiveWaffe(s: Spieler): number {
  if (s.platz === PLATZ_PRIMAER) return s.prim;
  if (s.platz === PLATZ_SEKUNDAER) return s.sek;
  if (s.platz === PLATZ_NAHKAMPF) return ZANGE;
  return KEINE_WAFFE;
}

/** Was man in der Hand sieht: Waffe, Kapsel (`WAFFE_KAPSEL + Art`) oder KEINE_WAFFE für den Überlader. */
export function inDerHand(s: Spieler): number {
  return s.platz === PLATZ_KAPSEL ? WAFFE_KAPSEL + s.kapselWahl : aktiveWaffe(s);
}

export function aktiveWaffenDaten(s: Spieler, daten: Daten): WaffenDaten | null {
  const nr = aktiveWaffe(s);
  return nr === KEINE_WAFFE ? null : daten.waffen[nr]!;
}

/** Höchsttempo mit der aktuellen Waffe in m/s (ohne Ducken und Schleichen). */
export function waffenTempo(s: Spieler, daten: Daten): number {
  const w = aktiveWaffenDaten(s, daten);
  if (w === null) return daten.bewegung.tempoLaufen;
  const faktor = s.zoom > 0 && w.tempoZoom !== undefined ? w.tempoZoom : w.tempo;
  return daten.bewegung.tempoLaufen * faktor;
}

/** Nur die Taschen für Kapseln. */
export type Kapseltaschen = Pick<Spieler, 'kapsel0' | 'kapsel1' | 'kapsel2' | 'kapsel3' | 'kapsel4'>;

export function kapselZahl(s: Kapseltaschen, art: number): number {
  switch (art) {
    case 0:
      return s.kapsel0;
    case 1:
      return s.kapsel1;
    case 2:
      return s.kapsel2;
    case 3:
      return s.kapsel3;
    default:
      return s.kapsel4;
  }
}

export function setzeKapselZahl(s: Spieler, art: number, zahl: number): void {
  const n = klemme(zahl, 0, 255);
  switch (art) {
    case 0:
      s.kapsel0 = n;
      break;
    case 1:
      s.kapsel1 = n;
      break;
    case 2:
      s.kapsel2 = n;
      break;
    case 3:
      s.kapsel3 = n;
      break;
    default:
      s.kapsel4 = n;
  }
}

export function kapselSumme(s: Kapseltaschen): number {
  return s.kapsel0 + s.kapsel1 + s.kapsel2 + s.kapsel3 + s.kapsel4;
}
