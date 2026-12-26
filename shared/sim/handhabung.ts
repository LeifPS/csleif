import { KEINE_WAFFE, ZANGE, type Daten, type WaffenDaten } from '../daten/daten.ts';
import { GRAD, cos, exp, hoch, klemme, mix, sin, winkelDiff } from '../mathe/mathe.ts';
import { streuwert } from '../mathe/zufall.ts';
import type { SchussAbgabe } from './ballistik.ts';
import { PLATZ_KAPSEL, PLATZ_NAHKAMPF, PLATZ_PRIMAER, PLATZ_SEKUNDAER, PLATZ_UEBERLADER, T_ABLEGEN, T_BENUTZEN, T_FEUER, T_NACHLADEN, T_ZWEIT, type Befehl } from './befehl.ts';
import { TAKT, TAKT_RATE } from './bewegung.ts';
import { ANZAHL_KAPSELARTEN, HAND_ANSCHLIESSEN, HAND_BEREIT, HAND_ENTLADEN, HAND_NACHLADEN, HAND_PATRONEN, HAND_WURF, HAND_WURF_HALTEN, HAND_ZIEHEN, aktiveWaffe, aktiveWaffenDaten, augenHoehe, kapselSumme, kapselZahl, setzeKapselZahl, waffenTempo, type Spieler } from './spieler.ts';

/** Geräusche der Hände, die auch andere hören können. */
export const HG_ZIEHEN = 0;
export const HG_LEER = 1;
export const HG_MAGAZIN_RAUS = 2;
export const HG_MAGAZIN_REIN = 3;
export const HG_DURCHLADEN = 4;
export const HG_PATRONE = 5;
export const HG_ZOOM = 6;
export const HG_ABLEGEN = 7;
export const HG_AUFHEBEN = 8;
/** Kapsel entsichert. */
export const HG_ENTSICHERN = 9;

export interface HandUmgebung {
  daten: Daten;
  /** Takt, der gerade gerechnet wird. Ein Zeitpunkt t mit takt <= t < takt + 1 liegt in diesem Takt. */
  takt: number;
  /** Seed der Partie für die Streuung. */
  seed: number;
  schuss(s: Spieler, w: WaffenDaten, abgabe: SchussAbgabe): void;
  nahkampf(s: Spieler, w: WaffenDaten, abgabe: SchussAbgabe): void;
  handGeraeusch(s: Spieler, art: number): void;
  /** Eine Kapsel verlässt die Hand. */
  werfen?(s: Spieler, kapsel: number, kurz: boolean): void;
  /** Kann der Spieler hier und jetzt anschließen oder entladen? Antwort ist HAND_ANSCHLIESSEN, HAND_ENTLADEN oder 0. */
  einsatz?(s: Spieler): number;
  einsatzBeginn?(s: Spieler, art: number): void;
  einsatzEnde?(s: Spieler, art: number, geschafft: boolean): void;
  /** Benutzen gedrückt, ohne dass es etwas anzuschließen oder zu entladen gibt. */
  benutzen?(s: Spieler): void;
  /** Darf der Spieler gerade etwas fallen lassen? Ohne diese Funktion geht es nicht. */
  ablegen?(s: Spieler, platz: number, waffe: number, mag: number, res: number): void;
}

/** Klicks, die höchstens so viele Takte zu früh kommen, lösen aus, sobald die Waffe bereit ist. */
const KLICK_PUFFER = 7;
/** Sekunden vom Abbruch des Patronenladens bis zum Schuss. */
const LADE_ABBRUCH = 0.2;

function magazin(s: Spieler): number {
  return s.platz === PLATZ_PRIMAER ? s.primMag : s.sekMag;
}
function setzeMagazin(s: Spieler, n: number): void {
  if (s.platz === PLATZ_PRIMAER) s.primMag = n;
  else s.sekMag = n;
}
export function aktivesMagazin(s: Spieler): number {
  return s.platz === PLATZ_PRIMAER || s.platz === PLATZ_SEKUNDAER ? magazin(s) : 0;
}
export function aktiveReserve(s: Spieler): number {
  return s.platz === PLATZ_PRIMAER ? s.primRes : s.platz === PLATZ_SEKUNDAER ? s.sekRes : 0;
}
function setzeReserve(s: Spieler, n: number): void {
  if (s.platz === PLATZ_PRIMAER) s.primRes = n;
  else s.sekRes = n;
}

/** Gibt dem Spieler eine Waffe mit vollem Magazin und legt sie auf ihren Platz. */
export function gibWaffe(s: Spieler, nr: number, daten: Daten): void {
  const w = daten.waffen[nr]!;
  if (w.platz === 'primaer') {
    s.prim = nr;
    s.primMag = w.magazin;
    s.primRes = w.reserve;
    s.primSperre = 0;
  } else if (w.platz === 'sekundaer') {
    s.sek = nr;
    s.sekMag = w.magazin;
    s.sekRes = w.reserve;
  }
}

export function platzBelegt(s: Spieler, platz: number): boolean {
  if (platz === PLATZ_PRIMAER) return s.prim !== KEINE_WAFFE;
  if (platz === PLATZ_SEKUNDAER) return s.sek !== KEINE_WAFFE;
  if (platz === PLATZ_UEBERLADER) return s.ueberlader;
  if (platz === PLATZ_KAPSEL) return kapselSumme(s) > 0;
  return platz === PLATZ_NAHKAMPF;
}

/** Wechselt die Waffe. Laufendes Nachladen bricht ab. */
export function wechsle(s: Spieler, platz: number, u: Pick<HandUmgebung, 'daten' | 'takt' | 'handGeraeusch'>): void {
  if (platz === s.platz || !platzBelegt(s, platz) || wirftGerade(s)) return;
  if (platz === PLATZ_KAPSEL) s.kapselWahl = naechsteKapsel(s, s.kapselWahl);
  if (s.platz === PLATZ_PRIMAER) s.primSperre = s.naechsterSchuss;
  s.naechsterSchuss = platz === PLATZ_PRIMAER ? s.primSperre : 0;
  s.vorPlatz = s.platz;
  s.platz = platz;
  zieheWaffe(s, u);
}

/** Der Arm schwingt schon, die Kapsel ist aber noch in der Hand. */
const wirftGerade = (s: Spieler): boolean => s.hand === HAND_WURF && !s.magazinDrin;

/** Die erste vorhandene Kapselart ab `ab`. */
function naechsteKapsel(s: Spieler, ab: number): number {
  for (let i = 0; i < ANZAHL_KAPSELARTEN; i++) {
    const art = (ab + i) % ANZAHL_KAPSELARTEN;
    if (kapselZahl(s, art) > 0) return art;
  }
  return ab;
}

/** Nimmt eine bestimmte Kapsel zur Hand. */
function waehleKapsel(s: Spieler, art: number, u: HandUmgebung): void {
  if (art >= ANZAHL_KAPSELARTEN || kapselZahl(s, art) === 0 || wirftGerade(s)) return;
  if (s.platz !== PLATZ_KAPSEL) {
    s.kapselWahl = art;
    wechsle(s, PLATZ_KAPSEL, u);
  } else if (s.kapselWahl !== art) {
    s.kapselWahl = art;
    zieheWaffe(s, u);
  }
}

/** Nimmt die beste Waffe zur Hand, etwa nachdem die bisherige weg ist. */
export function zieheBeste(s: Spieler, u: Pick<HandUmgebung, 'daten' | 'takt' | 'handGeraeusch'>): void {
  if (s.platz === PLATZ_PRIMAER) s.primSperre = s.naechsterSchuss;
  s.platz = s.prim !== KEINE_WAFFE ? PLATZ_PRIMAER : s.sek !== KEINE_WAFFE ? PLATZ_SEKUNDAER : PLATZ_NAHKAMPF;
  s.naechsterSchuss = s.platz === PLATZ_PRIMAER ? s.primSperre : 0;
  if (!platzBelegt(s, s.vorPlatz) || s.vorPlatz === s.platz) s.vorPlatz = s.platz === PLATZ_PRIMAER && s.sek !== KEINE_WAFFE ? PLATZ_SEKUNDAER : PLATZ_NAHKAMPF;
  zieheWaffe(s, u);
}

/** Dauer des Anschließens oder Entladens in Takten. */
export function einsatzDauer(s: Spieler, art: number, daten: Daten): number {
  const r = daten.regeln;
  return (art === HAND_ANSCHLIESSEN ? r.anschliessen : s.entladezange ? r.entladenZange : r.entladen) * TAKT_RATE;
}

/** Anschließen und Entladen: Taste halten, stehen bleiben. Gibt true zurück, solange die Hände damit beschäftigt sind. */
function fuehreEinsatz(s: Spieler, b: Befehl, u: HandUmgebung): boolean {
  const will = (b.tasten & T_BENUTZEN) !== 0 || (s.platz === PLATZ_UEBERLADER && (b.tasten & T_FEUER) !== 0);
  const laeuft = s.hand === HAND_ANSCHLIESSEN || s.hand === HAND_ENTLADEN;
  if (!laeuft && (!will || wirftGerade(s))) return false;
  const art = u.einsatz?.(s) ?? 0;
  if (!laeuft) {
    if (art === 0 || !s.amBoden || u.takt < s.feuernAb) return false;
    s.hand = art;
    s.handAb = u.takt;
    s.handBis = u.takt + einsatzDauer(s, art, u.daten);
    s.zoom = 0;
    s.salveRest = 0;
    s.abzugWunsch = 0;
    u.einsatzBeginn?.(s, art);
    return true;
  }
  const war = s.hand;
  if (!will || art !== war) {
    zieheWaffe(s, u);
    u.einsatzEnde?.(s, war, false);
    return true;
  }
  if (u.takt + 1 >= s.handBis) {
    if (war === HAND_ANSCHLIESSEN) {
      s.ueberlader = false;
      zieheBeste(s, u);
    } else {
      zieheWaffe(s, u);
    }
    u.einsatzEnde?.(s, war, true);
  }
  return true;
}

/** Beginnt das Ziehen der aktuellen Waffe (nach Wechsel, Kauf oder Rundenstart). */
export function zieheWaffe(s: Spieler, u: Pick<HandUmgebung, 'daten' | 'takt' | 'handGeraeusch'>): void {
  const w = aktiveWaffenDaten(s, u.daten);
  s.hand = HAND_ZIEHEN;
  s.handAb = u.takt;
  s.handBis = u.takt + (w !== null ? w.ziehen : s.platz === PLATZ_KAPSEL ? u.daten.kapseln.wurf.ziehen : 0.5) * TAKT_RATE;
  s.magazinDrin = false;
  s.zoom = 0;
  s.stufe = 0;
  s.hitze = 0;
  s.salveRest = 0;
  s.abzugWunsch = 0;
  u.handGeraeusch(s, HG_ZIEHEN);
}

/** Streukegel (halber Winkel in Grad) der aktuellen Waffe im jetzigen Zustand. */
export function berechneStreuung(s: Spieler, w: WaffenDaten, daten: Daten): number {
  const b = daten.bewegung;
  const st = w.streuung;
  let grad = mix(st.stand, st.hocke, s.duck) + s.hitze;
  const tempo = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
  const voll = waffenTempo(s, daten) * 0.95;
  const f = klemme((tempo - b.genauTempo) / Math.max(0.5, voll - b.genauTempo), 0, 1);
  if (f > 0) grad += st.lauf * hoch(f, 0.75);
  if (s.leiter >= 0) grad += st.sprung * 0.5;
  else if (!s.amBoden) grad += st.sprung;
  grad += st.landung * s.landung;
  if (w.zoom.length > 0) {
    if (s.zoom === 0) grad += st.ohneZoom;
  }
  return grad;
}

/** Zusätzliche Streuung direkt nach dem Anlegen des Zielfernrohrs. */
function zoomUnruhe(s: Spieler, w: WaffenDaten, zeit: number): number {
  if (w.zoom.length === 0 || s.zoom === 0) return 0;
  const dauer = w.zoom[0]!.zeit * TAKT_RATE;
  return w.streuung.ohneZoom * klemme(1 - (zeit - s.zoomAb) / dauer, 0, 1);
}

/** Rückstoßversatz [rechts, hoch] in Grad für eine Stufe im Muster. */
export function musterPunkt(w: WaffenDaten, stufe: number, aus: { x: number; y: number }): void {
  const m = w.rueckstoss.muster;
  const s = klemme(stufe, 0, m.length - 1);
  const i = Math.floor(s);
  const j = Math.min(m.length - 1, i + 1);
  const f = s - i;
  aus.x = mix(m[i]![0]!, m[j]![0]!, f);
  aus.y = mix(m[i]![1]!, m[j]![1]!, f);
}

const versatz = { x: 0, y: 0 };

/** Baut die Schussabgabe für den Zeitpunkt `zeit` (Takt mit Bruchteil). */
export function baueAbgabe(s: Spieler, w: WaffenDaten, b: Befehl, zeit: number, u: HandUmgebung): SchussAbgabe {
  const anteil = klemme(zeit - u.takt, 0, 1);
  const amKlick = b.klick && Math.abs(anteil - b.klickAnteil) < 1e-6;
  const gier = amKlick ? b.klickGier : s.vorGier + winkelDiff(s.vorGier, s.gier) * anteil;
  const neigung = amKlick ? b.klickNeigung : mix(s.vorNeigung, s.neigung, anteil);
  musterPunkt(w, s.stufe, versatz);
  const auge = s.y + augenHoehe(s, u.daten);
  return {
    schuetze: s.nr,
    waffe: aktiveWaffe(s),
    ox: mix(s.vorX, s.x, anteil),
    oy: mix(s.vorAuge, auge, anteil),
    oz: mix(s.vorZ, s.z, anteil),
    gier: gier - versatz.x * GRAD,
    neigung: klemme(neigung + versatz.y * GRAD, -1.5533, 1.5533),
    streuung: berechneStreuung(s, w, u.daten) + zoomUnruhe(s, w, zeit),
    seed: streuwert(u.seed, s.nr, s.schussNr),
    anteil,
  };
}

function starteNachladen(s: Spieler, w: WaffenDaten, u: HandUmgebung): boolean {
  if (w.nachladen === null || magazin(s) >= w.magazin || aktiveReserve(s) === 0) return false;
  s.zoom = 0;
  s.salveRest = 0;
  s.abzugWunsch = 0;
  s.handAb = u.takt;
  s.magazinDrin = false;
  if (w.nachladen.art === 'magazin') {
    s.hand = HAND_NACHLADEN;
    s.handBis = u.takt + w.nachladen.fertig * TAKT_RATE;
    u.handGeraeusch(s, HG_MAGAZIN_RAUS);
  } else {
    s.hand = HAND_PATRONEN;
    s.handBis = u.takt + w.nachladen.start * TAKT_RATE;
  }
  return true;
}

/** Nachladen und Ziehen fortführen. Danach ist `hand` BEREIT, sobald die Waffe wieder feuern kann. */
function fuehreHandWeiter(s: Spieler, w: WaffenDaten | null, u: HandUmgebung): void {
  const jetzt = u.takt + 1;
  if (s.hand === HAND_ZIEHEN) {
    if (jetzt > s.handBis) {
      s.hand = HAND_BEREIT;
      s.naechsterSchuss = Math.max(s.naechsterSchuss, s.handBis);
    }
    return;
  }
  if (w === null || w.nachladen === null) return;
  if (s.hand === HAND_NACHLADEN && w.nachladen.art === 'magazin') {
    if (!s.magazinDrin && jetzt > s.handAb + w.nachladen.einsetzen * TAKT_RATE) {
      const nimm = Math.min(w.magazin - magazin(s), aktiveReserve(s));
      setzeMagazin(s, magazin(s) + nimm);
      setzeReserve(s, aktiveReserve(s) - nimm);
      s.magazinDrin = true;
      u.handGeraeusch(s, HG_MAGAZIN_REIN);
    }
    if (jetzt > s.handBis) {
      s.hand = HAND_BEREIT;
      s.naechsterSchuss = Math.max(s.naechsterSchuss, s.handBis);
      u.handGeraeusch(s, HG_DURCHLADEN);
    }
  } else if (s.hand === HAND_PATRONEN && w.nachladen.art === 'einzeln') {
    if (jetzt <= s.handBis) return;
    if (s.magazinDrin) {
      // Abschließendes Durchladen vorbei.
      s.hand = HAND_BEREIT;
      s.naechsterSchuss = Math.max(s.naechsterSchuss, s.handBis);
      return;
    }
    if (magazin(s) < w.magazin && aktiveReserve(s) > 0) {
      setzeMagazin(s, magazin(s) + 1);
      setzeReserve(s, aktiveReserve(s) - 1);
      u.handGeraeusch(s, HG_PATRONE);
    }
    const weiter = magazin(s) < w.magazin && aktiveReserve(s) > 0;
    s.magazinDrin = !weiter;
    s.handAb = s.handBis;
    s.handBis += (weiter ? w.nachladen.je : w.nachladen.ende) * TAKT_RATE;
    if (!weiter) u.handGeraeusch(s, HG_DURCHLADEN);
  }
}

function erhole(s: Spieler, w: WaffenDaten, takt: number): void {
  const r = w.rueckstoss;
  if (takt + 1 - s.letzterSchuss < r.erholungAb * TAKT_RATE) return;
  if (s.stufe > 0) s.stufe = Math.max(0, s.stufe - (r.erholungLinear + r.erholungAnteil * s.stufe) * TAKT);
  if (s.hitze > 0) {
    s.hitze *= exp((-2.3 * TAKT) / w.streuung.erholung);
    if (s.hitze < 0.002) s.hitze = 0;
  }
}

/** Lässt die Waffe in der Hand oder den Überlader fallen. Die Zange bleibt am Gürtel. */
function legeAb(s: Spieler, u: HandUmgebung): void {
  if (u.ablegen === undefined) return;
  if (s.platz === PLATZ_PRIMAER && s.prim !== KEINE_WAFFE) {
    u.ablegen(s, s.platz, s.prim, s.primMag, s.primRes);
    s.prim = KEINE_WAFFE;
    s.primMag = 0;
    s.primRes = 0;
  } else if (s.platz === PLATZ_SEKUNDAER && s.sek !== KEINE_WAFFE) {
    u.ablegen(s, s.platz, s.sek, s.sekMag, s.sekRes);
    s.sek = KEINE_WAFFE;
    s.sekMag = 0;
    s.sekRes = 0;
  } else if (s.platz === PLATZ_UEBERLADER && s.ueberlader) {
    u.ablegen(s, s.platz, KEINE_WAFFE, 0, 0);
    s.ueberlader = false;
  } else return;
  zieheBeste(s, u);
}

/** Waffenwechsel, Nachladen, Zoom und Feuern für einen Takt. Läuft vor der Bewegung. */
export function fuehreHaende(s: Spieler, b: Befehl, u: HandUmgebung): void {
  const benutzt = (b.tasten & T_BENUTZEN) !== 0 && !s.benutzenTaste;
  const legtAb = (b.tasten & T_ABLEGEN) !== 0 && !s.ablegeTaste;
  s.benutzenTaste = (b.tasten & T_BENUTZEN) !== 0;
  s.ablegeTaste = (b.tasten & T_ABLEGEN) !== 0;
  if (fuehreEinsatz(s, b, u)) {
    s.zweitTaste = (b.tasten & T_ZWEIT) !== 0;
    s.feuerTaste = (b.tasten & T_FEUER) !== 0;
    return;
  }
  if (benutzt) u.benutzen?.(s);
  if (legtAb) legeAb(s, u);
  if (b.kapsel > 0) waehleKapsel(s, b.kapsel - 1, u);
  else if (b.platz - 1 === PLATZ_KAPSEL && s.platz === PLATZ_KAPSEL) waehleKapsel(s, naechsteKapsel(s, s.kapselWahl + 1), u);
  else if (b.platz > 0) wechsle(s, b.platz - 1, u);
  const w = aktiveWaffenDaten(s, u.daten);
  fuehreHandWeiter(s, w, u);

  const zweit = (b.tasten & T_ZWEIT) !== 0;
  const feuer = (b.tasten & T_FEUER) !== 0;
  if (w === null) {
    if (s.platz === PLATZ_KAPSEL) fuehreWurf(s, b, feuer, zweit, u);
    s.zweitTaste = zweit;
    s.feuerTaste = feuer;
    return;
  }

  if ((b.tasten & T_NACHLADEN) !== 0 && s.hand === HAND_BEREIT && s.salveRest === 0) starteNachladen(s, w, u);

  if (zweit && !s.zweitTaste && w.zoom.length > 0 && s.hand === HAND_BEREIT) {
    s.zoom = (s.zoom + 1) % (w.zoom.length + 1);
    if (s.zoom === 1) s.zoomAb = u.takt;
    u.handGeraeusch(s, HG_ZOOM);
  }
  s.zweitTaste = zweit;

  erhole(s, w, u.takt);
  if (u.takt >= s.feuernAb) feuere(s, w, b, feuer, u);
  s.feuerTaste = feuer;
}

/** Kapsel entsichern, halten und beim Loslassen werfen: mit der Feuertaste weit, mit der zweiten kurz. */
function fuehreWurf(s: Spieler, b: Befehl, feuer: boolean, zweit: boolean, u: HandUmgebung): void {
  const w = u.daten.kapseln.wurf;
  if (s.hand === HAND_BEREIT) {
    if (u.takt < s.feuernAb || !(feuer || zweit || b.klick) || kapselZahl(s, s.kapselWahl) === 0) return;
    s.hand = HAND_WURF_HALTEN;
    s.handAb = u.takt;
    s.handBis = u.takt + w.halten * TAKT_RATE;
    s.wurfKurz = zweit && !feuer;
    u.handGeraeusch(s, HG_ENTSICHERN);
  } else if (s.hand === HAND_WURF_HALTEN) {
    if (feuer !== zweit) s.wurfKurz = zweit;
    if (feuer || zweit || u.takt + 1 < s.handBis) return;
    s.hand = HAND_WURF;
    s.handAb = u.takt;
    s.handBis = u.takt + w.danach * TAKT_RATE;
    s.magazinDrin = false;
  } else if (s.hand === HAND_WURF) {
    if (!s.magazinDrin && u.takt + 1 >= s.handAb + w.abgabe * TAKT_RATE) {
      setzeKapselZahl(s, s.kapselWahl, kapselZahl(s, s.kapselWahl) - 1);
      s.magazinDrin = true;
      u.werfen?.(s, s.kapselWahl, s.wurfKurz);
    }
    if (u.takt + 1 < s.handBis) return;
    // Danach kommt die Waffe von vorher zurück.
    if (s.vorPlatz !== PLATZ_KAPSEL && s.vorPlatz !== PLATZ_UEBERLADER && platzBelegt(s, s.vorPlatz)) {
      s.hand = HAND_BEREIT;
      wechsle(s, s.vorPlatz, u);
      s.vorPlatz = s.platz === PLATZ_PRIMAER && s.sek !== KEINE_WAFFE ? PLATZ_SEKUNDAER : PLATZ_NAHKAMPF;
    } else zieheBeste(s, u);
  }
}

function feuere(s: Spieler, w: WaffenDaten, b: Befehl, gehalten: boolean, u: HandUmgebung): void {
  const ende = u.takt + 1;
  const klickZeit = u.takt + b.klickAnteil;
  if (b.klick) s.abzugWunsch = KLICK_PUFFER;
  else if (s.abzugWunsch > 0) s.abzugWunsch--;

  // Eine angefangene Patronen-Nachladung lässt sich durch Feuern abbrechen.
  if (s.hand === HAND_PATRONEN && b.klick && magazin(s) > 0) {
    s.hand = HAND_BEREIT;
    s.naechsterSchuss = Math.max(s.naechsterSchuss, klickZeit + LADE_ABBRUCH * TAKT_RATE);
    // Derselbe Klick soll auch schießen, sobald die Hand wieder am Griff ist.
    s.abzugWunsch = Math.ceil(LADE_ABBRUCH * TAKT_RATE) + 2;
  }

  let will = false;
  if (s.salveRest > 0) will = true;
  else if (s.abzugWunsch > 0) will = true;
  else if (gehalten && w.modus !== 'einzeln') will = true;
  if (!will) return;

  // Frühester möglicher Zeitpunkt in diesem Takt.
  let zeit = Math.max(u.takt, s.naechsterSchuss);
  if (b.klick) zeit = Math.max(zeit, klickZeit);
  if (s.hand === HAND_ZIEHEN) zeit = Math.max(zeit, s.handBis);
  else if (s.hand !== HAND_BEREIT) return;
  if (zeit >= ende) return;

  if (w.klasse === 'nahkampf') {
    s.abzugWunsch = 0;
    s.letzterSchuss = zeit;
    s.naechsterSchuss = zeit + (60 / w.schussProMinute) * TAKT_RATE;
    u.nahkampf(s, w, baueAbgabe(s, w, b, zeit, u));
    s.schussNr = (s.schussNr + 1) & 0xffff;
    return;
  }

  if (magazin(s) === 0) {
    s.salveRest = 0;
    if (s.abzugWunsch > 0 && b.klick) u.handGeraeusch(s, HG_LEER);
    s.abzugWunsch = 0;
    s.naechsterSchuss = zeit + 0.18 * TAKT_RATE;
    starteNachladen(s, w, u);
    return;
  }

  const abgabe = baueAbgabe(s, w, b, zeit, u);
  setzeMagazin(s, magazin(s) - 1);
  s.abzugWunsch = 0;
  s.letzterSchuss = zeit;
  const abstand = (60 / w.schussProMinute) * TAKT_RATE;
  if (w.modus === 'salve' && w.salve !== undefined) {
    s.salveRest = s.salveRest > 0 ? s.salveRest - 1 : w.salve.anzahl - 1;
    if (magazin(s) === 0) s.salveRest = 0;
    s.naechsterSchuss = zeit + (s.salveRest > 0 ? abstand : w.salve.pause * TAKT_RATE);
  } else {
    s.naechsterSchuss = zeit + abstand;
  }
  s.stufe = Math.min(w.rueckstoss.muster.length - 1, s.stufe + 1);
  s.hitze = Math.min(w.streuung.max, s.hitze + w.streuung.proSchuss);
  s.schussNr = (s.schussNr + 1) & 0xffff;
  u.schuss(s, w, abgabe);
}

/** Blickrichtung als Einheitsvektor. */
export function blick(gier: number, neigung: number, aus: { x: number; y: number; z: number }): void {
  const c = cos(neigung);
  aus.x = -sin(gier) * c;
  aus.y = sin(neigung);
  aus.z = -cos(gier) * c;
}

export { ZANGE };
