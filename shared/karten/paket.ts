/** Fertig berechnete Karte: Dreiecke mit Lichtpixeln. Entsteht mit `npm run karten`, der Client lädt nur noch. */
export interface PaketKopf {
  karte: string;
  /** Prüfsumme der Karte, aus der das Paket entstand. Ein Test schlägt an, wenn beide auseinanderlaufen. */
  summe: number;
  lichtBreite: number;
  lichtHoehe: number;
  ecken: number;
  dreiecke: number;
  /** Zeichenbereiche nach Art. */
  gruppen: { art: string; ab: number; anzahl: number }[];
  /** Name, Beginn und Länge jedes Datenblocks in Bytes. */
  teile: { name: string; ab: number; laenge: number }[];
}

/** Lichtpixel sind quadratisch gestaucht, damit dunkle Stellen fein abgestuft bleiben: Wert = (x / 255)² * Skala. */
export const GEWICHT_SKALA = 6;
export const REST_SKALA = 2;

export interface Paket {
  kopf: PaketKopf;
  teil(name: string): Uint8Array<ArrayBuffer>;
}

export function packe(kopf: Omit<PaketKopf, 'teile'>, teile: Record<string, Uint8Array>): Uint8Array<ArrayBuffer> {
  const liste: PaketKopf['teile'] = [];
  let ab = 0;
  for (const [name, daten] of Object.entries(teile)) {
    liste.push({ name, ab, laenge: daten.length });
    ab += (daten.length + 3) & ~3;
  }
  const text: number[] = [];
  for (const z of JSON.stringify({ ...kopf, teile: liste })) text.push(z.charCodeAt(0) & 127);
  while (text.length % 4 !== 0) text.push(32);
  const aus = new Uint8Array(4 + text.length + ab);
  new DataView(aus.buffer).setUint32(0, text.length, true);
  aus.set(text, 4);
  Object.values(teile).forEach((daten, i) => aus.set(daten, 4 + text.length + liste[i]!.ab));
  return aus;
}

export function entpacke(roh: Uint8Array): Paket {
  const laenge = new DataView(roh.buffer, roh.byteOffset, roh.byteLength).getUint32(0, true);
  let text = '';
  for (let i = 0; i < laenge; i++) text += String.fromCharCode(roh[4 + i]!);
  const kopf = JSON.parse(text) as PaketKopf;
  return {
    kopf,
    teil(name) {
      const t = kopf.teile.find((x) => x.name === name);
      if (t === undefined) throw new Error(`Im Kartenpaket fehlt ${name}`);
      const ab = 4 + laenge + t.ab;
      return roh.slice(ab, ab + t.laenge);
    },
  };
}
