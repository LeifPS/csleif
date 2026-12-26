import bewegungJson from './bewegung.json' with { type: 'json' };
import kapselnJson from './kapseln.json' with { type: 'json' };
import materialienJson from './materialien.json' with { type: 'json' };
import regelnJson from './regeln.json' with { type: 'json' };
import trefferJson from './treffer.json' with { type: 'json' };
import waffenJson from './waffen.json' with { type: 'json' };

/** Alle Tempi in m/s, Längen in m, Zeiten in s, Beschleunigungen in m/s². */
export type BewegungsDaten = typeof bewegungJson;
/** Zeiten in s, Preise und Löhne in Watt. */
export type RegelDaten = typeof regelnJson;
/** Was alle Kapseln haben. */
export interface KapselGrund {
  id: string;
  name: string;
  preis: number;
  hoechstens: number;
  abschussGeld: number;
  /** Anteil des Tempos, der beim Abprallen bleibt, und Reibung am Boden je Aufsetzer. */
  federn: number;
  reibung: number;
}
export interface NebelDaten extends KapselGrund {
  /** Löst spätestens nach so vielen Sekunden aus, sonst sobald sie liegt. */
  laengstens: number;
  /** Rauminhalt in m³. */
  volumen: number;
  dauer: number;
  wachsen: number;
  schwinden: number;
  /** Optische Tiefe je m im vollen Nebel. */
  dichte: number;
}
export interface BlitzDaten extends KapselGrund {
  zuender: number;
  reichweite: number;
  /** Sekunden völlig blind und danach bis zur klaren Sicht, wenn man aus der Nähe hineinschaut. */
  voll: number;
  ausklang: number;
}
export interface SplitterDaten extends KapselGrund {
  zuender: number;
  schaden: number;
  radius: number;
  abfall: number;
  ruestung: number;
  glasRadius: number;
}
export interface BogenDaten extends KapselGrund {
  laengstens: number;
  dauer: number;
  /** Reichweite über den Boden in m und wie viel davon ein Meter Metall kostet. */
  radius: number;
  leitung: number;
  zellen: number;
  schaden: number;
  schadenAlle: number;
}
export interface StoererDaten extends KapselGrund {
  laengstens: number;
  dauer: number;
  radius: number;
}
export interface WurfDaten {
  ziehen: number;
  halten: number;
  abgabe: number;
  danach: number;
  weit: number;
  kurz: number;
  /** Grad, um die über die Blickrichtung hinaus geworfen wird, wenn man geradeaus schaut. */
  anheben: number;
  /** Anteil des eigenen Tempos, den die Kapsel mitnimmt. */
  mitnahme: number;
  schwerkraft: number;
  halb: number;
}
export interface KapselnDaten {
  wurf: WurfDaten;
  arten: [NebelDaten, BlitzDaten, SplitterDaten, BogenDaten, StoererDaten];
  /** Anteil des Schadens, den das eigene Team abbekommt. */
  teamAnteil: number;
}

export interface MaterialDaten {
  id: string;
  name: string;
  /** Schadensanteil, der beim Eindringen sofort verloren geht. */
  grundVerlust: number;
  /** Weiterer Verlust je Meter Dicke bei Durchschlagskraft 1. */
  verlustProMeter: number;
  /** Größte Dicke in Metern, die Durchschlagskraft 1 schafft. */
  maxDicke: number;
  /** Klangart der Schritte. */
  schritt: string;
  /** Leitet Strom (Lichtbogen springt weiter). */
  leitet: boolean;
  /** Art der Einschlagswirkung. */
  einschlag: string;
  schrittLaut: number;
}

export interface TrefferDaten {
  lebenspunkte: number;
  ruestungMax: number;
  zonen: { kopf: number; brust: number; bauch: number; beine: number };
  ruestungVerschleiss: number;
  durchKoerperVerlust: number;
  mindestSchaden: number;
  rueckspulenMaxMs: number;
}

export type WaffenKlasse = 'nahkampf' | 'pistole' | 'mp' | 'flinte' | 'gewehr' | 'praezision' | 'mg';
export type SeitenWahl = 'nullphase' | 'netzwacht' | 'beide';

export interface StreuungsDaten {
  /** Halber Öffnungswinkel in Grad beim ersten Schuss im Stand. */
  stand: number;
  hocke: number;
  /** Zusätzlich bei vollem Lauftempo. */
  lauf: number;
  /** Zusätzlich in der Luft. */
  sprung: number;
  /** Zusätzlich direkt nach einer Landung, klingt schnell ab. */
  landung: number;
  /** Je Schuss, klingt über `erholung` Sekunden ab und wächst höchstens bis `max`. */
  proSchuss: number;
  max: number;
  erholung: number;
  /** Zusätzlich, wenn eine Waffe mit Zielfernrohr ohne Zoom abgefeuert wird. */
  ohneZoom: number;
}

export interface RueckstossDaten {
  /** So viel vom Rückstoß bewegt sichtbar die Kamera, der Rest zeigt sich nur in den Einschlägen. */
  sichtAnteil: number;
  /** Sekunden nach dem letzten Schuss, bis die Erholung einsetzt. */
  erholungAb: number;
  /** Erholung in Musterschritten je Sekunde: fester Teil und Teil im Verhältnis zur aktuellen Stufe. */
  erholungLinear: number;
  erholungAnteil: number;
  /** Je Schuss die Abweichung vom Zielpunkt in Grad: [rechts, hoch]. */
  muster: number[][];
}

export type NachladeDaten =
  | { art: 'magazin'; einsetzen: number; fertig: number }
  | { art: 'einzeln'; start: number; je: number; ende: number };

export interface WaffenDaten {
  id: string;
  name: string;
  klasse: WaffenKlasse;
  platz: 'primaer' | 'sekundaer' | 'nahkampf';
  seite: SeitenWahl;
  preis: number;
  abschussGeld: number;
  schaden: number;
  schadenRuecken?: number;
  kugeln: number;
  /** Schadensanteil gegen geschützte Zonen. */
  ruestung: number;
  /** Schadensfaktor je 10 m Entfernung. */
  abfallPro10m: number;
  reichweite: number;
  durchschlag: number;
  modus: 'dauer' | 'einzeln' | 'salve';
  schussProMinute: number;
  salve?: { anzahl: number; pause: number };
  magazin: number;
  reserve: number;
  nachladen: NachladeDaten | null;
  ziehen: number;
  /** Anteil am Lauftempo. */
  tempo: number;
  tempoZoom?: number;
  streuung: StreuungsDaten;
  rueckstoss: RueckstossDaten;
  /** Zoomstufen: senkrechtes Sichtfeld in Grad (bezogen auf 16:9) und Zeit bis zur vollen Genauigkeit. */
  zoom: { sichtfeld: number; zeit: number }[];
  /** Hörweite des Schusses in m. */
  laut: number;
  leuchtspur: boolean;
}

export interface Daten {
  bewegung: BewegungsDaten;
  materialien: MaterialDaten[];
  treffer: TrefferDaten;
  waffen: WaffenDaten[];
  regeln: RegelDaten;
  kapseln: KapselnDaten;
}

const VORLAGE: Daten = {
  bewegung: bewegungJson,
  materialien: materialienJson,
  treffer: trefferJson,
  waffen: waffenJson as unknown as WaffenDaten[],
  regeln: regelnJson,
  kapseln: kapselnJson as unknown as KapselnDaten,
};

/** Frische, veränderbare Kopie aller Spielwerte. Das Entwickler-Panel verstellt nur seine eigene Kopie. */
export function neueDaten(): Daten {
  return JSON.parse(JSON.stringify(VORLAGE)) as Daten;
}

/**
 * Übernimmt verstellte Werte in eine laufende Kopie. Aufbau und Typen bleiben, wie sie sind:
 * Unbekannte Schlüssel, falsche Typen und unsinnige Zahlen werden übergangen.
 */
export function uebernimmDaten(ziel: Daten, quelle: unknown): void {
  uebernimm(ziel as unknown as Baum, quelle);
}

type Baum = Record<string, unknown>;

function uebernimm(ziel: Baum | unknown[], quelle: unknown): void {
  if (typeof quelle !== 'object' || quelle === null) return;
  if (Array.isArray(ziel)) {
    if (!Array.isArray(quelle)) return;
    // Zahlenreihen (Rückstoßmuster) dürfen ihre Länge ändern, Listen von Dingen nicht.
    const zahlen = ziel.length > 0 && ziel.every((x) => Array.isArray(x) && x.every((y) => typeof y === 'number'));
    if (zahlen) {
      const neu = quelle.filter((x): x is number[] => Array.isArray(x) && x.length === 2 && x.every((y) => typeof y === 'number' && Number.isFinite(y)));
      if (neu.length > 0) ziel.splice(0, ziel.length, ...neu.map((x) => [...x]));
      return;
    }
    for (let i = 0; i < Math.min(ziel.length, quelle.length); i++) uebernimmWert(ziel as unknown as Baum, String(i), quelle[i]);
    return;
  }
  for (const k of Object.keys(ziel)) if (Object.hasOwn(quelle, k)) uebernimmWert(ziel, k, (quelle as Baum)[k]);
}

function uebernimmWert(ziel: Baum, k: string, neu: unknown): void {
  const alt = ziel[k];
  if (typeof alt === 'number') {
    if (typeof neu === 'number' && Number.isFinite(neu)) ziel[k] = neu;
  } else if (typeof alt === 'boolean') {
    if (typeof neu === 'boolean') ziel[k] = neu;
  } else if (typeof alt === 'object' && alt !== null) {
    uebernimm(alt as Baum, neu);
  }
}

const waffenNummern = new Map(VORLAGE.waffen.map((w, i) => [w.id, i]));
const materialNummern = new Map(VORLAGE.materialien.map((m, i) => [m.id, i]));

/** Nummer einer Waffe (Position in waffen.json). */
export function waffenNr(id: string): number {
  const nr = waffenNummern.get(id);
  if (nr === undefined) throw new Error(`Unbekannte Waffe: ${id}`);
  return nr;
}

export function materialNr(id: string): number {
  const nr = materialNummern.get(id);
  if (nr === undefined) throw new Error(`Unbekanntes Material: ${id}`);
  return nr;
}

/** Kennzahl für "keine Waffe". */
export const KEINE_WAFFE = 255;
export const ZANGE = waffenNr('zange');
