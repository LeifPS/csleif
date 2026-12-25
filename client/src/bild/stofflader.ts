import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType } from 'three/webgpu';
import { ALLE_STOFFE, type Stoff } from '../../../shared/karten/stoffe.ts';
import type { MalAntwort, MalAuftrag } from '../arbeiter/maler.ts';

/** Oberflächenbilder einer Karte: nur die Stoffe, die dort vorkommen, je Stoff eine Schicht. */
export interface StoffTafeln {
  /** RGB Farbe, A Rauheit. */
  farbe: DataArrayTexture;
  /** RG Normale, B Verdeckung oder Lochmaske, A Metall. */
  struktur: DataArrayTexture;
  /** Kantenlänge einer Kachel in m, je Stoff in der Reihenfolge von ALLE_STOFFE. */
  meter: number[];
  /** Schicht im Bild, je Stoff in der Reihenfolge von ALLE_STOFFE. */
  schicht: number[];
  raeumeAuf(): void;
}

interface Bilder {
  farbe: Uint8Array<ArrayBuffer>;
  struktur: Uint8Array<ArrayBuffer>;
  meter: number[];
  schicht: number[];
  groesse: number;
  schichten: number;
}

/** Zuletzt gemalte Bilder. Geht die Grafikkarte verloren oder wechselt die Stufe, muss nicht neu gemalt werden. */
let zuletzt: { schluessel: string; bilder: Promise<Bilder> } | null = null;

function tafel(daten: Uint8Array<ArrayBuffer>, b: Bilder, srgb: boolean, schaerfe: number): DataArrayTexture {
  const t = new DataArrayTexture(daten, b.groesse, b.groesse, b.schichten);
  t.format = RGBAFormat;
  t.type = UnsignedByteType;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = schaerfe;
  t.needsUpdate = true;
  return t;
}

/** Verteilt die Stoffe auf mehrere Arbeiter. Aufwendige zuerst, damit am Ende keiner allein wartet. */
async function male(stoffe: Stoff[], groesse: 256 | 512 | 1024, fortschritt: (anteil: number) => void): Promise<Bilder> {
  const je = groesse * groesse * 4;
  const b: Bilder = { farbe: new Uint8Array(je * stoffe.length), struktur: new Uint8Array(je * stoffe.length), meter: ALLE_STOFFE.map(() => 1), schicht: ALLE_STOFFE.map(() => 0), groesse, schichten: stoffe.length };
  const offen = [...stoffe].sort((x, y) => Number(y === 'laub') - Number(x === 'laub'));
  let fertig = 0;
  const zahl = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1, stoffe.length));
  await Promise.all(
    Array.from({ length: zahl }, async () => {
      const w = new Worker(new URL('../arbeiter/maler.ts', import.meta.url), { type: 'module', name: 'maler' });
      try {
        for (let s = offen.shift(); s !== undefined; s = offen.shift()) {
          const stoff = s;
          const a = await new Promise<MalAntwort>((gut, schlecht) => {
            w.onmessage = (e: MessageEvent<MalAntwort>) => gut(e.data);
            w.onerror = (e) => schlecht(new Error(e.message || 'Eine Oberfläche ließ sich nicht malen.'));
            w.postMessage({ stoff, groesse } satisfies MalAuftrag);
          });
          const nr = stoffe.indexOf(stoff);
          b.farbe.set(a.farbe, nr * je);
          b.struktur.set(a.struktur, nr * je);
          b.meter[ALLE_STOFFE.indexOf(stoff)] = a.meter;
          b.schicht[ALLE_STOFFE.indexOf(stoff)] = nr;
          fortschritt(++fertig / stoffe.length);
        }
      } finally {
        w.terminate();
      }
    }),
  );
  return b;
}

/** `nummern`: Stoffnummern (Stelle in ALLE_STOFFE), die auf der Karte vorkommen. */
export async function ladeTafeln(nummern: readonly number[], groesse: 256 | 512 | 1024, schaerfe: number, fortschritt: (anteil: number) => void): Promise<StoffTafeln> {
  const schluessel = `${groesse}:${nummern.join()}`;
  if (zuletzt?.schluessel !== schluessel) zuletzt = { schluessel, bilder: male(nummern.map((n) => ALLE_STOFFE[n]!), groesse, fortschritt) };
  let b: Bilder;
  try {
    b = await zuletzt.bilder;
  } catch (e) {
    zuletzt = null;
    throw e;
  }
  const farbe = tafel(b.farbe, b, true, schaerfe);
  const struktur = tafel(b.struktur, b, false, schaerfe);
  return {
    farbe,
    struktur,
    meter: b.meter,
    schicht: b.schicht,
    raeumeAuf: () => {
      farbe.dispose();
      struktur.dispose();
    },
  };
}
