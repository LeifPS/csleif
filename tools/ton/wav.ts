import type { Klang } from '../../client/src/ton/synthese/grund.ts';

/** WAV mit 16 Bit. Werte jenseits von ±1 werden abgeschnitten, wie es auch die Ausgabe täte. */
export function alsWav(k: Klang): Uint8Array {
  const kanaele = k.kanaele.length;
  const n = k.kanaele[0]!.length;
  const aus = new Uint8Array(44 + n * kanaele * 2);
  const v = new DataView(aus.buffer);
  const text = (ort: number, s: string): void => {
    for (let i = 0; i < s.length; i++) v.setUint8(ort + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  v.setUint32(4, 36 + n * kanaele * 2, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, kanaele, true);
  v.setUint32(24, k.rate, true);
  v.setUint32(28, k.rate * kanaele * 2, true);
  v.setUint16(32, kanaele * 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, n * kanaele * 2, true);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < kanaele; c++) v.setInt16(44 + (i * kanaele + c) * 2, Math.round(Math.max(-1, Math.min(1, k.kanaele[c]![i]!)) * 32767), true);
  }
  return aus;
}
