import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

/** Schreibt ein Bild mit 8 Bit je Farbe, drei Bytes je Pixel, oberste Zeile zuerst. */
export function schreibePng(datei: string, rgb: Uint8Array, breite: number, hoehe: number): void {
  const teil = (art: string, inhalt: Buffer): Buffer => {
    const rumpf = Buffer.concat([Buffer.from(art, 'latin1'), inhalt]);
    const aus = Buffer.alloc(rumpf.length + 8);
    aus.writeUInt32BE(inhalt.length, 0);
    rumpf.copy(aus, 4);
    aus.writeUInt32BE(crc32(rumpf), rumpf.length + 4);
    return aus;
  };
  const kopf = Buffer.alloc(13);
  kopf.writeUInt32BE(breite, 0);
  kopf.writeUInt32BE(hoehe, 4);
  kopf[8] = 8;
  kopf[9] = 2;
  const zeile = breite * 3;
  const roh = Buffer.alloc((zeile + 1) * hoehe);
  for (let y = 0; y < hoehe; y++) {
    // Filter 1: jedes Byte als Unterschied zum linken Nachbarn, das packt besser.
    const o = y * (zeile + 1);
    roh[o] = 1;
    for (let x = 0; x < zeile; x++) roh[o + 1 + x] = rgb[y * zeile + x]! - (x < 3 ? 0 : rgb[y * zeile + x - 3]!);
  }
  writeFileSync(datei, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), teil('IHDR', kopf), teil('IDAT', deflateSync(roh, { level: 6 })), teil('IEND', Buffer.alloc(0))]));
}
