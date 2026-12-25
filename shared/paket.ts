/**
 * Behälter für vorberechnete Daten (Karten, Modelle): JSON-Kopf und danach benannte Datenblöcke, auf 4 Byte ausgerichtet.
 * Auf der Platte liegt das Ganze gepackt mit gzip.
 */
export interface PaketTeil {
  name: string;
  /** Beginn und Länge in Bytes, gerechnet ab dem Ende des Kopfs. */
  ab: number;
  laenge: number;
}

export interface Paket<K extends object> {
  kopf: K;
  /** Eigene Kopie des Datenblocks, frei für `new Float32Array(teil.buffer)` und Ähnliches. */
  teil(name: string): Uint8Array<ArrayBuffer>;
}

export function packe(kopf: object, teile: Record<string, Uint8Array>): Uint8Array<ArrayBuffer> {
  const liste: PaketTeil[] = [];
  let ab = 0;
  for (const [name, daten] of Object.entries(teile)) {
    liste.push({ name, ab, laenge: daten.length });
    ab += (daten.length + 3) & ~3;
  }
  // Umlaute im Kopf werden als \uXXXX geschrieben, damit jedes Zeichen genau ein Byte ist.
  const text = JSON.stringify({ kopf, teile: liste }).replace(/[\u007f-\uffff]/g, (z) => `\\u${z.charCodeAt(0).toString(16).padStart(4, '0')}`);
  const laenge = (text.length + 3) & ~3;
  const aus = new Uint8Array(4 + laenge + ab);
  new DataView(aus.buffer).setUint32(0, laenge, true);
  for (let i = 0; i < laenge; i++) aus[4 + i] = i < text.length ? text.charCodeAt(i) : 32;
  Object.values(teile).forEach((daten, i) => aus.set(daten, 4 + laenge + liste[i]!.ab));
  return aus;
}

export function entpacke<K extends object>(roh: Uint8Array): Paket<K> {
  const laenge = new DataView(roh.buffer, roh.byteOffset, roh.byteLength).getUint32(0, true);
  let text = '';
  for (let i = 0; i < laenge; i++) text += String.fromCharCode(roh[4 + i]!);
  const { kopf, teile } = JSON.parse(text) as { kopf: K; teile: PaketTeil[] };
  return {
    kopf,
    teil(name) {
      const t = teile.find((x) => x.name === name);
      if (t === undefined) throw new Error(`Im Paket fehlt ${name}`);
      const ab = 4 + laenge + t.ab;
      const kopie = new Uint8Array(t.laenge);
      kopie.set(roh.subarray(ab, ab + t.laenge));
      return kopie;
    },
  };
}
