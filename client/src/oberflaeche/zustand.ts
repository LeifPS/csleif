import { signal } from '@preact/signals';
import type { Daten } from '../../../shared/daten/daten.ts';

/** Welche Ansicht gerade zu sehen ist. */
export type Ansicht = 'menue' | 'laden' | 'spiel' | 'fehler';

export const ansicht = signal<Ansicht>('menue');
export const ladeText = signal('');
export const ladeAnteil = signal(0);
export const fehlerText = signal('');

/** Hat das Spiel die Maus? Wenn nicht, liegt das Pausenmenü darüber. */
export const imSpiel = signal(false);
export const sperrHinweis = signal('');
/** Hat das Spiel die Maus schon einmal gehabt? Vorher heißt es nicht „Pause“. */
export const begonnen = signal(false);

export const hud = {
  lebt: signal(true),
  lp: signal(100),
  ruestung: signal(0),
  helm: signal(false),
  waffe: signal(''),
  klasse: signal(''),
  magazin: signal(0),
  magazinGroesse: signal(0),
  reserve: signal(0),
  laedt: signal(false),
  unendlich: signal(false),
  /** Zoomstufe, 0 ohne Zielfernrohr. */
  zoom: signal(0),
  zoomBereit: signal(false),
  plaetze: signal<{ platz: number; name: string; aktiv: boolean }[]>([]),
};

export interface Abschuss {
  id: number;
  taeter: string;
  taeterTeam: number;
  opfer: string;
  opferTeam: number;
  helfer: string;
  waffe: string;
  /** Leer, wenn keine Waffe im Spiel war. */
  waffenId: string;
  kopf: boolean;
  durchWand: boolean;
  ich: boolean;
}
export const abschuesse = signal<Abschuss[]>([]);

export interface TrefferZeichen {
  id: number;
  art: 'koerper' | 'kopf' | 'aus';
}
export const trefferZeichen = signal<TrefferZeichen | null>(null);

export interface SchadensRichtung {
  id: number;
  winkel: number;
  staerke: number;
}
export const schadensRichtungen = signal<SchadensRichtung[]>([]);

/** Auswertung am Schießstand. */
export const stand = {
  schuesse: signal(0),
  treffer: signal(0),
  kopf: signal(0),
  aus: signal(0),
  letzter: signal<{ zone: number; schaden: number; weit: number; tot: boolean } | null>(null),
  geruestet: signal(true),
  /** Meter je Sekunde, geglättet nur für die Anzeige. */
  tempo: signal(0),
  /** Dauer des letzten Abbremsens bis zur vollen Genauigkeit in ms. */
  stoppzeit: signal<number | null>(null),
  streuung: signal(0),
};

/** Ein Spieler in der Punktetafel. Geld, Ausrüstung und LP kennt man nur vom eigenen Team. */
export interface MatchZeile {
  nr: number;
  name: string;
  team: number;
  istBot: boolean;
  ich: boolean;
  verbunden: boolean;
  ping: number;
  lebt: boolean;
  offen: boolean;
  ueberlader: boolean;
  entladezange: boolean;
  helm: boolean;
  aus: number;
  tode: number;
  hilfen: number;
  schaden: number;
  geld: number;
  prim: number;
  sek: number;
  ruestung: number;
  lp: number;
  schuesse: number;
  treffer: number;
  kopftreffer: number;
}

/** Große Meldung oben in der Mitte. */
export interface Ansage {
  id: number;
  art: 'runde' | 'ueberlader' | 'ende';
  team: number;
  titel: string;
  text: string;
  bester: { name: string; team: number; text: string } | null;
}

export interface Tipp {
  aktion: 'benutzen' | 'kaufen';
  text: string;
}

/** Zeile im Teamfunk. */
export interface Funkspruch {
  id: number;
  name: string;
  team: number;
  text: string;
  /** Ein Gegner wurde gesichtet. */
  warnung: boolean;
}
export const funk = signal<Funkspruch[]>([]);
/** Funkrad offen? `wahl` ist der Sektor unter dem Zeiger oder -1. */
export const funkrad = signal<{ wahl: number } | null>(null);

/** Alles, was nur ein Match hat. */
export const match = {
  an: signal(false),
  phase: signal(0),
  runde: signal(0),
  /** Volle Sekunden bis zum Ende der Phase. */
  sekunden: signal(0),
  team: signal(0),
  /** Eigenes Team, Gegner. */
  punkte: signal<readonly [number, number]>([0, 0]),
  zeilen: signal<MatchZeile[]>([]),
  /** Alle bisherigen Runden aus eigener Sicht. */
  verlauf: signal<{ gewonnen: boolean; team: number; grund: number }[]>([]),
  geldVerlauf: signal<{ eigen: number; gegner: number }[]>([]),
  geld: signal(0),
  geldAenderung: signal<{ id: number; betrag: number } | null>(null),
  zange: signal(false),
  darfKaufen: signal(false),
  kaufSekunden: signal(0),
  /** Knoten, an dem der Überlader läuft. */
  scharf: signal<'A' | 'B' | null>(null),
  /** Zählt mit jedem Schlag des Überladers hoch. */
  puls: signal(0),
  bereich: signal(''),
  einsatz: signal<'anschliessen' | 'entladen' | null>(null),
  tipp: signal<Tipp | null>(null),
  ansage: signal<Ansage | null>(null),
  begleitet: signal<number>(-1),
};
export const kaufOffen = signal(false);

export const werkstattOffen = signal(false);
export const spielDaten = signal<Daten | null>(null);
export const punkteOffen = signal(false);

export interface Leistung {
  fps: number;
  bildzeit: number;
  schlimmste: number;
  rechenzeit: number;
  gpu: number | null;
  aufrufe: number;
  dreiecke: number;
  ping: number;
  korrekturen: number;
  technik: string;
  aufloesung: string;
}
export const leistung = signal<Leistung | null>(null);

let laufend = 0;
export const neueId = (): number => ++laufend;

/** Zeigt einen Funkspruch für ein paar Sekunden. */
export function zeigeFunk(f: Omit<Funkspruch, 'id'>): void {
  const id = neueId();
  funk.value = [...funk.peek().slice(-4), { ...f, id }];
  setTimeout(() => (funk.value = funk.peek().filter((x) => x.id !== id)), 6000);
}
