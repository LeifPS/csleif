import { NETZ_STUFEN, type Netz, type NetzKopf } from '../../client/src/bild/netzpaket.ts';
import { packe } from '../../shared/paket.ts';

export { entpackeNetz, entpackeNetze } from '../../client/src/bild/netzpaket.ts';

/**
 * Mehrere benannte Netze in einem Paket. `zusatz` nimmt beliebige Angaben als JSON auf, zum Beispiel Lagen und
 * Ankerpunkte. Auf die Platte kommt das Ergebnis mit gzip.
 */
export function packeNetze(netze: Record<string, Netz>, zusatz: unknown = null): Uint8Array<ArrayBuffer> {
  const koepfe: Record<string, NetzKopf> = {};
  const teile: Record<string, Uint8Array> = {};
  for (const [name, n] of Object.entries(netze)) {
    const ecken = n.ort.length / 3;
    if (n.normale.length !== ecken * 3 || n.farbe.length !== ecken * 4 || n.stoff.length !== ecken * 4) throw new Error(`packeNetze: Die Listen von ${name} passen nicht zusammen.`);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    n.ort.forEach((x, i) => {
      if (!Number.isFinite(x)) throw new Error(`packeNetze: ${name} enthält einen ungültigen Ort.`);
      min[i % 3] = Math.min(min[i % 3]!, x);
      max[i % 3] = Math.max(max[i % 3]!, x);
    });
    const versatz = [0, 1, 2].map((a) => (ecken === 0 ? 0 : (min[a]! + max[a]!) / 2)) as [number, number, number];
    const massstab = [0, 1, 2].map((a) => (ecken === 0 ? 1 : (max[a]! - min[a]!) / 2 / NETZ_STUFEN || 1)) as [number, number, number];
    const ort = new Int16Array(ecken * 3);
    n.ort.forEach((x, i) => {
      ort[i] = Math.max(-NETZ_STUFEN, Math.min(NETZ_STUFEN, Math.round((x - versatz[i % 3]!) / massstab[i % 3]!)));
    });
    koepfe[name] = { ecken, dreiecke: n.index.length / 3, versatz, massstab };
    teile[`${name}/ort`] = bytes(ort);
    teile[`${name}/normale`] = bytes(packeNormalen(n.normale));
    teile[`${name}/farbe`] = n.farbe;
    teile[`${name}/stoff`] = n.stoff;
    teile[`${name}/index`] = ecken <= 65536 ? bytes(new Uint16Array(n.index)) : bytes(n.index);
  }
  return packe({ netze: koepfe, zusatz }, teile);
}

export const packeNetz = (netz: Netz): Uint8Array<ArrayBuffer> => packeNetze({ netz });

const bytes = (a: Int16Array | Uint16Array | Uint32Array): Uint8Array => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

function packeNormalen(n: Float32Array): Int16Array {
  const aus = new Int16Array((n.length / 3) * 2);
  for (let i = 0; i < n.length / 3; i++) {
    const [x, y, z] = [n[i * 3]!, n[i * 3 + 1]!, n[i * 3 + 2]!];
    const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
    let u = x / s;
    let v = y / s;
    if (z < 0) {
      const alt = u;
      u = (1 - Math.abs(v)) * (alt < 0 ? -1 : 1);
      v = (1 - Math.abs(alt)) * (v < 0 ? -1 : 1);
    }
    aus[i * 2] = Math.round(u * NETZ_STUFEN);
    aus[i * 2 + 1] = Math.round(v * NETZ_STUFEN);
  }
  return aus;
}
