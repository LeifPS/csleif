import { deflateSync } from 'node:zlib';
import type { Klang } from '../../client/src/ton/synthese/grund.ts';
import { einkanalig, leistung } from './messen.ts';

/** Buchstaben im Raster 3 x 5, je Zeile eine Oktalziffer. */
const SCHRIFT: Record<string, string> = {
  a: '25755', b: '65656', c: '34443', d: '65556', e: '74647', f: '74644', g: '34553', h: '55755', i: '72227', j: '11152', k: '55655', l: '44447', m: '57755',
  n: '65555', o: '25552', p: '65644', q: '25563', r: '65655', s: '34216', t: '72222', u: '55557', v: '55552', w: '55775', x: '55255', y: '55222', z: '71247',
  0: '75557', 1: '26227', 2: '61247', 3: '61216', 4: '55711', 5: '74616', 6: '34757', 7: '71222', 8: '75757', 9: '75716', '-': '00700', '.': '00002', '/': '11244', ':': '02020',
};

/** Eine Farbe von dunkel nach hell: Helligkeit allein trägt den Pegel. */
const STUFEN = [[11, 18, 29], [44, 38, 48], [104, 66, 48], [178, 110, 58], [255, 180, 94], [255, 226, 180], [255, 252, 244]] as const;

export class Bild {
  readonly breite: number;
  readonly hoehe: number;
  private readonly d: Uint8Array;

  constructor(breite: number, hoehe: number) {
    this.breite = breite;
    this.hoehe = hoehe;
    this.d = new Uint8Array(breite * hoehe * 3).fill(16);
  }

  punkt(x: number, y: number, r: number, g: number, b: number): void {
    if (x < 0 || y < 0 || x >= this.breite || y >= this.hoehe) return;
    const i = (y * this.breite + x) * 3;
    this.d[i] = r;
    this.d[i + 1] = g;
    this.d[i + 2] = b;
  }

  /** `w` von 0 (dunkel) bis 1 (hell). */
  pegel(x: number, y: number, w: number): void {
    const p = Math.max(0, Math.min(0.9999, w)) * (STUFEN.length - 1);
    const a = STUFEN[Math.floor(p)]!;
    const b = STUFEN[Math.floor(p) + 1]!;
    const f = p - Math.floor(p);
    this.punkt(x, y, a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
  }

  text(x: number, y: number, s: string, gross = 2): void {
    for (const z of s.toLowerCase().replace(/[äöü]/g, (u) => ({ ä: 'ae', ö: 'oe', ü: 'ue' })[u]!)) {
      const muster = SCHRIFT[z] ?? '00000';
      for (let i = 0; i < 15 * gross * gross; i++) {
        const px = i % (3 * gross);
        const py = Math.floor(i / (3 * gross));
        if (((Number(muster[Math.floor(py / gross)]) >> (2 - Math.floor(px / gross))) & 1) === 1) this.punkt(x + px, y + py, 223, 233, 245);
      }
      x += 4 * gross;
    }
  }

  png(): Uint8Array {
    const roh = new Uint8Array((this.breite * 3 + 1) * this.hoehe);
    for (let y = 0; y < this.hoehe; y++) roh.set(this.d.subarray(y * this.breite * 3, (y + 1) * this.breite * 3), y * (this.breite * 3 + 1) + 1);
    const kopf = new DataView(new ArrayBuffer(13));
    kopf.setUint32(0, this.breite);
    kopf.setUint32(4, this.hoehe);
    kopf.setUint8(8, 8);
    kopf.setUint8(9, 2);
    return Buffer.concat([
      Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
      abschnitt('IHDR', new Uint8Array(kopf.buffer)),
      abschnitt('IDAT', deflateSync(roh)),
      abschnitt('IEND', new Uint8Array(0)),
    ]);
  }
}

function abschnitt(name: string, inhalt: Uint8Array): Uint8Array {
  const aus = Buffer.alloc(12 + inhalt.length);
  aus.writeUInt32BE(inhalt.length, 0);
  aus.write(name, 4, 'latin1');
  aus.set(inhalt, 8);
  let c = 0xffffffff;
  for (let i = 4; i < 8 + inhalt.length; i++) {
    c ^= aus[i]!;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  aus.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + inhalt.length);
  return aus;
}

const F_MIN = 40;
const F_MAX = 20000;
/** Dargestellter Pegelbereich in dB. */
const TIEFE = 80;

export interface Kachel {
  titel: string;
  klang: Klang;
}

/**
 * Bogen mit Spektrogrammen: oben die Wellenform, darunter 40 Hz bis 20 kHz logarithmisch, Marken bei 100, 1000 und 10000 Hz.
 * Tiefe Zeilen nutzen lange Fenster, hohe kurze, damit Ton und Anschlag beide scharf sind.
 */
export function bogen(kacheln: readonly Kachel[], spalten: number, breite: number, hoehe: number, sekunden?: number): Bild {
  const welle = 28;
  const kopf = 14;
  const zeilen = Math.ceil(kacheln.length / spalten);
  const bild = new Bild(spalten * (breite + 6), zeilen * (hoehe + welle + kopf + 6));
  kacheln.forEach(({ titel, klang }, nr) => {
    const x0 = (nr % spalten) * (breite + 6);
    const y0 = Math.floor(nr / spalten) * (hoehe + welle + kopf + 6);
    const d = einkanalig(klang);
    const zeit = sekunden ?? d.length / klang.rate;
    bild.text(x0 + 2, y0 + 2, `${titel}  ${zeit.toFixed(2)}s`);
    const jeSpalte = (zeit * klang.rate) / breite;
    for (let x = 0; x < breite; x++) {
      let max = 0;
      for (let i = Math.floor(x * jeSpalte); i < (x + 1) * jeSpalte; i++) max = Math.max(max, Math.abs(d[i] ?? 0));
      const h = Math.round((max * welle) / 2);
      for (let y = -h; y <= h; y++) bild.punkt(x0 + x, y0 + kopf + welle / 2 + y, 107, 115, 124);
    }
    const spektren = [512, 1024, 4096].map((n) => {
      const reihe: Float64Array[] = [];
      for (let x = 0; x < breite; x++) reihe.push(leistung(d, Math.round((x + 0.5) * jeSpalte - n / 2), n));
      return { n, reihe };
    });
    const zellen = new Float64Array(breite * hoehe);
    let lautestes = 1e-12;
    for (let y = 0; y < hoehe; y++) {
      const f0 = F_MIN * (F_MAX / F_MIN) ** ((hoehe - 1 - y) / hoehe);
      const f1 = F_MIN * (F_MAX / F_MIN) ** ((hoehe - y) / hoehe);
      const { n, reihe } = spektren[f0 > 2500 ? 0 : f0 > 500 ? 1 : 2]!;
      const a = Math.floor((f0 * n) / klang.rate);
      const b = Math.max(a + 1, Math.ceil((f1 * n) / klang.rate));
      for (let x = 0; x < breite; x++) {
        let max = 0;
        for (let i = a; i < b && i < n / 2; i++) max = Math.max(max, reihe[x]![i]!);
        // Leistungsdichte statt Linienpegel, sonst sprängen die Zeilen an den Fensterwechseln.
        zellen[y * breite + x] = max;
        lautestes = Math.max(lautestes, max);
      }
    }
    for (let y = 0; y < hoehe; y++) for (let x = 0; x < breite; x++) bild.pegel(x0 + x, y0 + kopf + welle + y, 1 + (10 * Math.log10(zellen[y * breite + x]! / lautestes + 1e-12)) / TIEFE);
    for (const [f, name] of [[100, '100'], [1000, '1k'], [10000, '10k']] as const) {
      const y = y0 + kopf + welle + Math.round(hoehe * (1 - Math.log(f / F_MIN) / Math.log(F_MAX / F_MIN)));
      for (let x = 0; x < breite; x += 8) bild.punkt(x0 + x, y, 107, 115, 124);
      bild.text(x0 + 2, y - 6, name, 1);
    }
  });
  return bild;
}
