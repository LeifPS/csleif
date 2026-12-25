/** Kopf einer fertig berechneten Karte. Entsteht mit `npm run karten`, der Client lädt nur noch. */
export interface KartenKopf {
  karte: string;
  /** Prüfsumme der Karte, aus der das Paket entstand. Ein Test schlägt an, wenn beide auseinanderlaufen. */
  summe: number;
  lichtBreite: number;
  lichtHoehe: number;
  ecken: number;
  dreiecke: number;
  /** Zeichenbereiche nach Art, in Einträgen der Eckenliste. */
  gruppen: { art: FlaechenArt; ab: number; anzahl: number }[];
  /** Raster des Umgebungslichts für Figuren: erster Punkt, Abstand und Anzahl je Achse. */
  raster: { min: [number, number, number]; zelle: [number, number, number]; zahl: [number, number, number] };
}

/** Undurchsichtig, ausgestanzt (Gitterrost, Laub) oder durchsichtig. */
export type FlaechenArt = 'fest' | 'gitter' | 'glas' | 'laub' | 'wasser';

/**
 * Lichtwerte sind quadratisch gestaucht, damit dunkle Stellen fein abgestuft bleiben: Wert = (x / 255)² * Skala.
 */
export const GEWICHT_SKALA = 6;
export const REST_SKALA = 2;

/** Raumarten in der Reihenfolge ihrer Kennzahl im Raster. */
export const RAUM_ARTEN = ['frei', 'gasse', 'raum', 'halle', 'gang'] as const;
export type RaumArt = (typeof RAUM_ARTEN)[number];

/**
 * Ersetzt jeden Bildwert durch den Fehler einer Vorhersage aus links, oben und links oben.
 * Weiche Lichtbilder bestehen danach fast nur aus kleinen Zahlen und lassen sich viel besser packen.
 */
export function glaetteBild(b: Uint8Array, breite: number, kanaele: number): Uint8Array<ArrayBuffer> {
  const aus = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) aus[i] = b[i]! - vorhersage(b, i, breite * kanaele, kanaele);
  return aus;
}

export function entglaetteBild(b: Uint8Array, breite: number, kanaele: number): void {
  for (let i = 0; i < b.length; i++) b[i] = b[i]! + vorhersage(b, i, breite * kanaele, kanaele);
}

function vorhersage(b: Uint8Array, i: number, zeile: number, kanaele: number): number {
  const l = i % zeile >= kanaele ? b[i - kanaele]! : 0;
  const o = i >= zeile ? b[i - zeile]! : 0;
  const lo = i % zeile >= kanaele && i >= zeile ? b[i - zeile - kanaele]! : 0;
  // Median aus links, oben und der Ebene durch alle drei
  if (lo >= Math.max(l, o)) return Math.min(l, o);
  if (lo <= Math.min(l, o)) return Math.max(l, o);
  return l + o - lo;
}
