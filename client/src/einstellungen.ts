import { signal, type Signal } from '@preact/signals';

/** Alles, was man auf eine Taste legen kann. */
export const AKTIONEN = [
  'vor',
  'zurueck',
  'links',
  'rechts',
  'sprung',
  'ducken',
  'schleichen',
  'feuer',
  'zweit',
  'nachladen',
  'benutzen',
  'ablegen',
  'ansehen',
  'primaer',
  'sekundaer',
  'nahkampf',
  'kapsel',
  'ueberlader',
  'letzteWaffe',
  'waffeVor',
  'waffeZurueck',
  'nebel',
  'blitz',
  'splitter',
  'lichtbogen',
  'stoerer',
  'kaufen',
  'punkte',
  'funk',
  'chat',
  'teamchat',
  'werkstatt',
  'leistung',
] as const;
export type Aktion = (typeof AKTIONEN)[number];

export interface Fadenkreuz {
  farbe: string;
  /** Alles in CSS-Punkten. */
  laenge: number;
  dicke: number;
  luecke: number;
  punkt: boolean;
  umriss: boolean;
  deckkraft: number;
  /** Linien wandern mit der Streuung nach außen. */
  dynamisch: boolean;
  /** T-Form ohne oberen Strich. */
  ohneOben: boolean;
}

export type GrafikStufe = 'niedrig' | 'mittel' | 'hoch' | 'sehrHoch';

export interface Einstellungen {
  name: string;
  empfindlichkeit: number;
  /** Zusätzlicher Faktor im Zielfernrohr. */
  empfindlichkeitZoom: number;
  mausUmkehren: boolean;
  /** Waagerechtes Sichtfeld bei 16:9 in Grad. */
  sichtfeld: number;
  duckenUmschalten: boolean;
  schleichenUmschalten: boolean;
  tasten: Record<Aktion, string[]>;
  fadenkreuz: Fadenkreuz;
  grafik: GrafikStufe;
  /** Anteil der Bildschirmauflösung. */
  aufloesung: number;
  webgl: boolean;
  farbenblind: 'aus' | 'rotgruen' | 'blaugelb';
  tonGesamt: number;
  tonEffekte: number;
  tonMusik: number;
  tonAnsagen: number;
  leistungZeigen: boolean;
  /** Letzte Wahl im Startmenü. */
  botStufe: number;
  seite: 'egal' | 'nullphase' | 'netzwacht';
  /** Lampen flackern bei laufendem Überlader nur schwach. */
  flackernMildern: boolean;
  /** Die Minikarte dreht sich mit dem Blick, sonst liegt Norden oben. */
  karteDrehen: boolean;
  bewegungReduzieren: 'system' | 'an' | 'aus';
}

export const STANDARD_TASTEN: Record<Aktion, string[]> = {
  vor: ['KeyW'],
  zurueck: ['KeyS'],
  links: ['KeyA'],
  rechts: ['KeyD'],
  sprung: ['Space'],
  ducken: ['KeyC'],
  schleichen: ['ShiftLeft'],
  feuer: ['Maus0'],
  zweit: ['Maus2'],
  nachladen: ['KeyR'],
  benutzen: ['KeyE'],
  ablegen: ['KeyG'],
  ansehen: ['KeyF'],
  primaer: ['Digit1'],
  sekundaer: ['Digit2'],
  nahkampf: ['Digit3'],
  kapsel: ['Digit4'],
  ueberlader: ['Digit5'],
  letzteWaffe: ['KeyQ'],
  waffeVor: ['RadHoch'],
  waffeZurueck: ['RadRunter'],
  nebel: ['Digit6'],
  blitz: ['Digit7'],
  splitter: ['Digit8'],
  lichtbogen: ['Digit9'],
  stoerer: ['Digit0'],
  kaufen: ['KeyB'],
  punkte: ['Tab'],
  funk: ['KeyX'],
  chat: ['Enter'],
  teamchat: ['KeyU'],
  werkstatt: ['KeyP'],
  leistung: ['F3'],
};

export const STANDARD_FADENKREUZ: Fadenkreuz = {
  farbe: '#c9ff6b',
  laenge: 5,
  dicke: 2,
  luecke: 3,
  punkt: false,
  umriss: true,
  deckkraft: 1,
  dynamisch: false,
  ohneOben: false,
};

export function standardEinstellungen(): Einstellungen {
  return {
    name: '',
    empfindlichkeit: 1.2,
    empfindlichkeitZoom: 1,
    mausUmkehren: false,
    sichtfeld: 100,
    duckenUmschalten: false,
    schleichenUmschalten: false,
    tasten: structuredClone(STANDARD_TASTEN),
    fadenkreuz: { ...STANDARD_FADENKREUZ },
    grafik: 'hoch',
    aufloesung: 1,
    webgl: false,
    farbenblind: 'aus',
    tonGesamt: 0.8,
    tonEffekte: 1,
    tonMusik: 0.6,
    tonAnsagen: 0.9,
    leistungZeigen: false,
    botStufe: 1,
    seite: 'egal',
    flackernMildern: false,
    karteDrehen: true,
    bewegungReduzieren: 'system',
  };
}

const ABLAGE = 'kurzschluss.einstellungen';

/** Übernimmt nur Bekanntes mit passendem Typ. Alte oder kaputte Ablagen richten so keinen Schaden an. */
function mische<T extends object>(ziel: T, roh: unknown): T {
  if (typeof roh !== 'object' || roh === null) return ziel;
  const q = roh as Record<string, unknown>;
  const z = ziel as Record<string, unknown>;
  for (const k of Object.keys(z)) {
    const a = z[k];
    const b = q[k];
    if (b === undefined) continue;
    if (Array.isArray(a)) {
      if (Array.isArray(b) && b.every((x) => typeof x === 'string')) z[k] = b;
    } else if (typeof a === 'object' && a !== null) mische(a, b);
    else if (typeof a === typeof b && (typeof b !== 'number' || Number.isFinite(b))) z[k] = b;
  }
  return ziel;
}

function lade(): Einstellungen {
  const e = standardEinstellungen();
  try {
    return mische(e, JSON.parse(localStorage.getItem(ABLAGE) ?? 'null'));
  } catch {
    return e;
  }
}

export const einstellungen: Signal<Einstellungen> = signal(lade());

export function aendere(teil: Partial<Einstellungen>): void {
  einstellungen.value = { ...einstellungen.peek(), ...teil };
  try {
    localStorage.setItem(ABLAGE, JSON.stringify(einstellungen.peek()));
  } catch {
    // Ohne Speicher (privates Fenster) gelten die Werte nur bis zum Schließen.
  }
}

/** Grad je Zählschritt der Maus bei Empfindlichkeit 1. */
export const GRAD_JE_SCHRITT = 0.022;

/** Senkrechtes Sichtfeld in Grad. Breitere Bildschirme sehen seitlich mehr, oben und unten gleich viel. */
export function sichtfeldSenkrecht(waagerecht: number): number {
  return (2 * Math.atan(Math.tan((waagerecht * Math.PI) / 360) * (9 / 16)) * 180) / Math.PI;
}
