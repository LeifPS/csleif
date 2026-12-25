import { klemme, winkelNorm, TAU } from '../mathe/mathe.ts';
import type { Befehl } from '../sim/befehl.ts';
import type { HaltungsZustand } from '../sim/haltung.ts';
import { HAND_BEREIT, SPIELER_FELDER, aktiveWaffe, type Spieler } from '../sim/spieler.ts';
import { NachrichtenFehler, type Leser, type Schreiber } from './puffer.ts';

/** Erhöhen, sobald sich irgendein Format ändert. Alte Clients bekommen dann eine klare Meldung statt Datensalat. */
export const PROTOKOLL = 2;

/** Vom Client zum Raum. */
export const C_HALLO = 1;
export const C_EINGABE = 2;
export const C_AKTION = 3;
/** Neue Spielwerte aus dem Entwickler-Panel. Nur Räume mit `entwickler` nehmen sie an. */
export const C_DATEN = 5;

/** Vom Raum zum Client. */
export const S_WILLKOMMEN = 1;
export const S_SCHNAPPSCHUSS = 2;
export const S_MITSPIELER = 3;
export const S_ABLEHNUNG = 4;
export const S_DATEN = 5;

export const MAX_BEFEHLE = 16;
export const MAX_NAME = 20;

// ---------------------------------------------------------------- Eingabe

const B_TASTEN = 1;
const B_BLICK = 2;
const B_KLICK = 4;
const B_PLATZ = 8;
const B_KAPSEL = 16;

export interface EingabeKopf {
  /** Uhr des Clients in ms (16 Bit), kommt im nächsten Schnappschuss zurück und ergibt die Laufzeit. */
  stempel: number;
  /** Vom Client gemessene Laufzeit in ms, nur für die Punktetafel. */
  laufzeit: number;
}

/** Schreibt aufeinanderfolgende Befehle. Gleichbleibendes kostet fast nichts. */
export function schreibeEingabe(w: Schreiber, kopf: EingabeKopf, befehle: readonly Befehl[]): void {
  w.u8(C_EINGABE);
  w.u16(kopf.stempel & 0xffff);
  w.u16(klemme(Math.round(kopf.laufzeit), 0, 9999));
  w.u8(befehle.length);
  if (befehle.length === 0) return;
  w.u32(befehle[0]!.nr);
  let tasten = 0;
  let gier = NaN;
  let neigung = NaN;
  for (const b of befehle) {
    let art = 0;
    if (b.tasten !== tasten) art |= B_TASTEN;
    if (!Object.is(b.gier, gier) || !Object.is(b.neigung, neigung)) art |= B_BLICK;
    if (b.klick) art |= B_KLICK;
    if (b.platz > 0) art |= B_PLATZ;
    if (b.kapsel > 0) art |= B_KAPSEL;
    w.u8(art);
    if (art & B_TASTEN) w.var(b.tasten);
    if (art & B_BLICK) {
      w.f32(b.gier);
      w.f32(b.neigung);
    }
    if (art & B_KLICK) {
      w.f32(b.klickAnteil);
      w.f32(b.klickGier);
      w.f32(b.klickNeigung);
    }
    if (art & B_PLATZ) w.u8(b.platz);
    if (art & B_KAPSEL) w.u8(b.kapsel);
    // Abstand zum angezeigten Takt der anderen in 1/256 Takten.
    w.u16(klemme(Math.round((b.nr - b.sichtTakt) * 256), 0, 0xffff));
    tasten = b.tasten;
    gier = b.gier;
    neigung = b.neigung;
  }
}

export function liesEingabe(r: Leser, neu: (b: Befehl) => void): EingabeKopf {
  const stempel = r.u16();
  const laufzeit = r.u16();
  const n = r.u8();
  if (n > MAX_BEFEHLE) throw new NachrichtenFehler('Zu viele Befehle');
  if (n === 0) return { stempel, laufzeit };
  const erste = r.u32();
  let tasten = 0;
  let gier = 0;
  let neigung = 0;
  for (let i = 0; i < n; i++) {
    const art = r.u8();
    if (art & B_TASTEN) tasten = r.var();
    if (art & B_BLICK) {
      gier = r.f32();
      neigung = r.f32();
    }
    const b: Befehl = { nr: erste + i, tasten, gier, neigung, platz: 0, kapsel: 0, klick: false, klickAnteil: 0, klickGier: 0, klickNeigung: 0, sichtTakt: 0 };
    if (art & B_KLICK) {
      b.klick = true;
      b.klickAnteil = klemme(r.f32(), 0, 1);
      b.klickGier = r.f32();
      b.klickNeigung = r.f32();
    }
    if (art & B_PLATZ) b.platz = r.u8();
    if (art & B_KAPSEL) b.kapsel = r.u8();
    b.sichtTakt = b.nr - r.u16() / 256;
    neu(b);
  }
  return { stempel, laufzeit };
}

/** Bringt einen Befehl auf genau die Werte, die auch beim Raum ankommen. Muss vor der Vorhersage laufen. */
export function rundeBefehl(b: Befehl): void {
  b.gier = Math.fround(winkelNorm(b.gier));
  b.neigung = Math.fround(b.neigung);
  b.klickAnteil = Math.fround(klemme(b.klickAnteil, 0, 1));
  b.klickGier = Math.fround(winkelNorm(b.klickGier));
  b.klickNeigung = Math.fround(b.klickNeigung);
}

// ---------------------------------------------------------------- Eigener Zustand

type Felder = Record<string, number | boolean>;
const MASKEN_BYTES = Math.ceil(SPIELER_FELDER.length / 8);

function schreibeFeld(w: Schreiber, art: string, x: number | boolean): void {
  if (art === 'f32') w.f32(x as number);
  else if (art === 'u8') w.u8(x as number);
  else if (art === 'i8') w.i8(x as number);
  else if (art === 'u16') w.u16(x as number);
  else w.u8(x === true ? 1 : 0);
}

function liesFeld(r: Leser, art: string): number | boolean {
  if (art === 'f32') return r.f32();
  if (art === 'u8') return r.u8();
  if (art === 'i8') return r.i8();
  if (art === 'u16') return r.u16();
  return r.u8() !== 0;
}

/** Überträgt alle Felder, die sich gegenüber `alt` geändert haben, und bringt `alt` auf den neuen Stand. */
export function schreibeSpieler(w: Schreiber, s: Spieler, alt: Spieler): void {
  const neu = s as unknown as Felder;
  const vorher = alt as unknown as Felder;
  const maskeAb = w.laenge;
  for (let i = 0; i < MASKEN_BYTES; i++) w.u8(0);
  let maske = 0;
  for (let i = 0; i < SPIELER_FELDER.length; i++) {
    const [name, art] = SPIELER_FELDER[i]!;
    const x = neu[name]!;
    if (!Object.is(x, vorher[name])) {
      maske |= 1 << (i & 7);
      schreibeFeld(w, art, x);
      vorher[name] = x;
    }
    if ((i & 7) === 7 || i === SPIELER_FELDER.length - 1) {
      w.setzeU8(maskeAb + (i >> 3), maske);
      maske = 0;
    }
  }
}

export function liesSpieler(r: Leser, s: Spieler): void {
  const ziel = s as unknown as Felder;
  const masken = r.bytes(MASKEN_BYTES);
  for (let i = 0; i < SPIELER_FELDER.length; i++) {
    if ((masken[i >> 3]! & (1 << (i & 7))) === 0) continue;
    const [name, art] = SPIELER_FELDER[i]!;
    ziel[name] = liesFeld(r, art);
  }
}

// ---------------------------------------------------------------- Andere Spieler

/** Was man von einem anderen Spieler sehen kann. */
export interface AndererZustand extends HaltungsZustand {
  waffe: number;
  hand: number;
  /** Fortschritt der Handlung 0..1. */
  handAnteil: number;
  leiter: boolean;
  zoom: boolean;
  ueberlader: boolean;
}

const A_BODEN = 1;
const A_LEITER = 2;
const A_ZOOM = 4;
const A_UEBERLADER = 8;

/** Größter darstellbarer Abstand vom Kartenmittelpunkt in m. */
export const ORT_GRENZE = 127.9;

export function schreibeOrt(w: Schreiber, x: number, y: number, z: number): void {
  w.i16(Math.round(klemme(x, -ORT_GRENZE, ORT_GRENZE) * 256));
  w.i16(Math.round(klemme(y, -ORT_GRENZE, ORT_GRENZE) * 256));
  w.i16(Math.round(klemme(z, -ORT_GRENZE, ORT_GRENZE) * 256));
}
export const liesOrt = (r: Leser): number => r.i16() / 256;

export function schreibeWinkel(w: Schreiber, a: number): void {
  const n = winkelNorm(a);
  w.u16(Math.round(((n < 0 ? n + TAU : n) / TAU) * 65536) & 0xffff);
}
export function liesWinkel(r: Leser): number {
  return winkelNorm((r.u16() / 65536) * TAU);
}

export function schreibeAnderen(w: Schreiber, s: Spieler, takt: number): void {
  w.u8(s.nr);
  w.u8((s.amBoden ? A_BODEN : 0) | (s.leiter >= 0 ? A_LEITER : 0) | (s.zoom > 0 ? A_ZOOM : 0) | (s.ueberlader ? A_UEBERLADER : 0));
  schreibeOrt(w, s.x, s.y, s.z);
  w.i8(Math.round(klemme(s.vx, -7.9, 7.9) * 16));
  w.i8(Math.round(klemme(s.vz, -7.9, 7.9) * 16));
  schreibeWinkel(w, s.gier);
  w.i16(Math.round(klemme(s.neigung, -1.6, 1.6) * 20000));
  w.u8(Math.round(s.duck * 255));
  w.u8(Math.round((s.gangPhase / TAU) * 256) & 255);
  w.u8(Math.round(klemme(s.gangStaerke, 0, 1) * 255));
  w.u8(aktiveWaffe(s));
  w.u8(s.hand);
  w.u8(s.hand === HAND_BEREIT ? 0 : Math.round(klemme((takt + 1 - s.handAb) / Math.max(1, s.handBis - s.handAb), 0, 1) * 255));
}

export function liesAnderen(r: Leser): { nr: number; zustand: AndererZustand } {
  const nr = r.u8();
  const art = r.u8();
  const x = liesOrt(r);
  const y = liesOrt(r);
  const z = liesOrt(r);
  const vx = r.i8() / 16;
  const vz = r.i8() / 16;
  const gier = liesWinkel(r);
  const neigung = r.i16() / 20000;
  const duck = r.u8() / 255;
  const gangPhase = (r.u8() / 256) * TAU;
  const gangStaerke = r.u8() / 255;
  const waffe = r.u8();
  const hand = r.u8();
  const handAnteil = r.u8() / 255;
  return {
    nr,
    zustand: {
      x,
      y,
      z,
      vx,
      vz,
      gier,
      neigung,
      duck,
      amBoden: (art & A_BODEN) !== 0,
      gangPhase,
      gangStaerke,
      waffe,
      hand,
      handAnteil,
      leiter: (art & A_LEITER) !== 0,
      zoom: (art & A_ZOOM) !== 0,
      ueberlader: (art & A_UEBERLADER) !== 0,
    },
  };
}

// ---------------------------------------------------------------- Mitspielerliste

export interface Mitspieler {
  nr: number;
  name: string;
  team: number;
  istBot: boolean;
  verbunden: boolean;
  /** Laufzeit hin und zurück in ms. */
  ping: number;
}

export function schreibeMitspieler(w: Schreiber, liste: readonly Mitspieler[]): void {
  w.u8(S_MITSPIELER);
  w.u8(liste.length);
  for (const m of liste) {
    w.u8(m.nr);
    w.u8(m.team | (m.istBot ? 16 : 0) | (m.verbunden ? 32 : 0));
    w.u16(klemme(Math.round(m.ping), 0, 9999));
    w.text(m.name);
  }
}

export function liesMitspieler(r: Leser): Mitspieler[] {
  const n = r.u8();
  const liste: Mitspieler[] = [];
  for (let i = 0; i < n; i++) {
    const nr = r.u8();
    const art = r.u8();
    const ping = r.u16();
    liste.push({ nr, name: r.text(120), team: art & 15, istBot: (art & 16) !== 0, verbunden: (art & 32) !== 0, ping });
  }
  return liste;
}

// ---------------------------------------------------------------- Willkommen und Schnappschuss

export interface Willkommen {
  protokoll: number;
  nr: number;
  karte: string;
  modus: string;
  seed: number;
  takt: number;
  /** Takte zwischen zwei Schnappschüssen. */
  abstand: number;
  /** Kennung für den Wiedereinstieg. */
  marke: string;
  entwickler: boolean;
}

export function schreibeWillkommen(w: Schreiber, d: Willkommen): void {
  w.u8(S_WILLKOMMEN);
  w.u8(d.protokoll);
  w.u8(d.nr);
  w.text(d.karte);
  w.text(d.modus);
  w.i32(d.seed);
  w.u32(d.takt);
  w.u8(d.abstand);
  w.text(d.marke);
  w.wahr(d.entwickler);
}

export function liesWillkommen(r: Leser): Willkommen {
  return { protokoll: r.u8(), nr: r.u8(), karte: r.text(64), modus: r.text(64), seed: r.i32(), takt: r.u32(), abstand: r.u8(), marke: r.text(64), entwickler: r.wahr() };
}

export interface Hallo {
  protokoll: number;
  name: string;
  /** Kennung aus einem früheren Willkommen oder leer. */
  marke: string;
  /** Gewünschtes Team oder 0 für "egal". */
  wunsch: number;
}

export function schreibeHallo(w: Schreiber, d: Hallo): void {
  w.u8(C_HALLO);
  w.u8(d.protokoll);
  w.text(d.name);
  w.text(d.marke);
  w.u8(d.wunsch);
}

export function liesHallo(r: Leser): Hallo {
  const protokoll = r.u8();
  // Ältere Versionen brechen hier ab: Der Rest der Nachricht kann anders aussehen.
  if (protokoll !== PROTOKOLL) return { protokoll, name: '', marke: '', wunsch: 0 };
  return { protokoll, name: r.text(200), marke: r.text(64), wunsch: r.u8() };
}

/** Abschnitte eines Schnappschusses, die nur bei Änderungen dabei sind. */
export const X_STAND = 1;
export const X_WELT = 2;
export const X_DINGE = 4;

/** Entfernt Steuerzeichen und überzählige Leerzeichen und kürzt auf die erlaubte Länge. */
export function saeubereName(roh: string): string {
  let s = '';
  for (const z of roh) {
    const c = z.codePointAt(0)!;
    const unsichtbar = c < 32 || (c >= 0x7f && c < 0xa0) || (c >= 0x200b && c <= 0x200f) || (c >= 0x2028 && c <= 0x202e) || (c >= 0x2060 && c <= 0x206f) || c === 0xfeff;
    s += unsichtbar ? ' ' : z;
  }
  s = s.replace(/\s+/g, ' ').trim();
  const zeichen = [...s];
  return zeichen.length > MAX_NAME ? zeichen.slice(0, MAX_NAME).join('').trim() : s;
}
