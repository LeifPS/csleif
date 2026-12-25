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
