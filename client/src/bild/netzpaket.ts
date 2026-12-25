import { entpacke } from '../../../shared/paket.ts';

/** Fertig berechnetes Modell oder Modellteil. Alle Listen zählen je Ecke, `index` je Dreieck. */
export interface Netz {
  /** x, y, z in Metern. */
  ort: Float32Array;
  /** Länge 1. */
  normale: Float32Array;
  /** r, g, b (sRGB) und Leuchten. */
  farbe: Uint8Array;
  /** Rauheit, Metall, Teamanteil (hier ersetzt die Teamfarbe die Farbe) und Verdeckung (255 = frei). */
  stoff: Uint8Array;
  /** Dreiecke, von außen gesehen gegen den Uhrzeigersinn. */
  index: Uint32Array;
}

export interface NetzKopf {
  ecken: number;
  dreiecke: number;
  /** Ort = versatz + Ganzzahl * massstab */
  versatz: [number, number, number];
  massstab: [number, number, number];
}

export interface NetzeKopf<Z> {
  netze: Record<string, NetzKopf>;
  zusatz: Z;
}

/** Größter Betrag der gespeicherten Ganzzahlen. */
export const NETZ_STUFEN = 32767;

/** Alle Netze eines Pakets, dazu die freien Angaben aus `packeNetze` (Ankerpunkte, Lagen, ...). */
export function entpackeNetze<Z = unknown>(roh: Uint8Array): { netze: Record<string, Netz>; zusatz: Z } {
  const paket = entpacke<NetzeKopf<Z>>(roh);
  const netze: Record<string, Netz> = {};
  for (const [name, k] of Object.entries(paket.kopf.netze)) {
    const orte = new Int16Array(paket.teil(`${name}/ort`).buffer);
    const ort = new Float32Array(k.ecken * 3);
    for (let i = 0; i < ort.length; i++) ort[i] = k.versatz[i % 3]! + orte[i]! * k.massstab[i % 3]!;
    const roheIndizes = paket.teil(`${name}/index`);
    netze[name] = {
      ort,
      normale: entpackeNormalen(new Int16Array(paket.teil(`${name}/normale`).buffer)),
      farbe: paket.teil(`${name}/farbe`),
      stoff: paket.teil(`${name}/stoff`),
      index: k.ecken <= 65536 ? new Uint32Array(new Uint16Array(roheIndizes.buffer)) : new Uint32Array(roheIndizes.buffer),
    };
  }
  return { netze, zusatz: paket.kopf.zusatz };
}

/** Für Pakete aus `packeNetz` mit genau einem Netz. */
export function entpackeNetz(roh: Uint8Array): Netz {
  const [netz, zweites] = Object.values(entpackeNetze(roh).netze);
  if (netz === undefined || zweites !== undefined) throw new Error('Das Paket enthält nicht genau ein Netz');
  return netz;
}

/** Normalen liegen als Punkt auf einem aufgeklappten Oktaeder: zwei Zahlen statt drei, Fehler unter 0,01°. */
function entpackeNormalen(roh: Int16Array): Float32Array {
  const aus = new Float32Array((roh.length / 2) * 3);
  for (let i = 0; i < roh.length / 2; i++) {
    let x = roh[i * 2]! / NETZ_STUFEN;
    let y = roh[i * 2 + 1]! / NETZ_STUFEN;
    const z = 1 - Math.abs(x) - Math.abs(y);
    if (z < 0) {
      const alt = x;
      x = (1 - Math.abs(y)) * (alt < 0 ? -1 : 1);
      y = (1 - Math.abs(alt)) * (y < 0 ? -1 : 1);
    }
    const l = Math.hypot(x, y, z);
    aus[i * 3] = x / l;
    aus[i * 3 + 1] = y / l;
    aus[i * 3 + 2] = z / l;
  }
  return aus;
}
