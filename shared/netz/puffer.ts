/** Wird geworfen, wenn eine Nachricht kürzer ist als erwartet oder unsinnige Werte enthält. */
export class NachrichtenFehler extends Error {}

/** Schreibt eine Binärnachricht. Little-Endian, wächst bei Bedarf. */
export class Schreiber {
  private puffer: Uint8Array<ArrayBuffer>;
  private sicht: DataView;
  laenge = 0;

  constructor(groesse = 512) {
    this.puffer = new Uint8Array(groesse);
    this.sicht = new DataView(this.puffer.buffer);
  }

  leeren(): this {
    this.laenge = 0;
    return this;
  }

  private platz(n: number): number {
    const ab = this.laenge;
    const bis = ab + n;
    if (bis > this.puffer.length) {
      const neu = new Uint8Array(Math.max(bis, this.puffer.length * 2));
      neu.set(this.puffer.subarray(0, ab));
      this.puffer = neu;
      this.sicht = new DataView(neu.buffer);
    }
    this.laenge = bis;
    return ab;
  }

  u8(x: number): void {
    const o = this.platz(1);
    this.puffer[o] = x;
  }
  i8(x: number): void {
    const o = this.platz(1);
    this.sicht.setInt8(o, x);
  }
  u16(x: number): void {
    const o = this.platz(2);
    this.sicht.setUint16(o, x, true);
  }
  i16(x: number): void {
    const o = this.platz(2);
    this.sicht.setInt16(o, x, true);
  }
  u32(x: number): void {
    const o = this.platz(4);
    this.sicht.setUint32(o, x, true);
  }
  i32(x: number): void {
    const o = this.platz(4);
    this.sicht.setInt32(o, x, true);
  }
  f32(x: number): void {
    const o = this.platz(4);
    this.sicht.setFloat32(o, x, true);
  }
  wahr(x: boolean): void {
    this.u8(x ? 1 : 0);
  }

  /** Nicht negative Ganzzahl, kleine Werte brauchen weniger Platz. */
  var(x: number): void {
    let n = Math.max(0, Math.floor(x));
    while (n >= 128) {
      this.u8((n % 128) + 128);
      n = Math.floor(n / 128);
    }
    this.u8(n);
  }

  /** Text als UTF-8 mit vorangestellter Länge. */
  text(s: string): void {
    const bytes: number[] = [];
    for (const zeichen of s) {
      const c = zeichen.codePointAt(0)!;
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    this.var(bytes.length);
    const o = this.platz(bytes.length);
    this.puffer.set(bytes, o);
  }

  bytes(b: Uint8Array): void {
    const o = this.platz(b.length);
    this.puffer.set(b, o);
  }

  /** Setzt ein früher geschriebenes Byte nachträglich. */
  setzeU8(stelle: number, x: number): void {
    this.puffer[stelle] = x;
  }

  /** Fertige Nachricht als eigene Kopie. */
  fertig(): Uint8Array<ArrayBuffer> {
    return this.puffer.slice(0, this.laenge);
  }
}

/** Liest eine Binärnachricht. Zu kurze Nachrichten lösen einen NachrichtenFehler aus, nie falsche Werte. */
export class Leser {
  private readonly puffer: Uint8Array;
  private readonly sicht: DataView;
  stelle = 0;

  constructor(puffer: Uint8Array) {
    this.puffer = puffer;
    this.sicht = new DataView(puffer.buffer, puffer.byteOffset, puffer.byteLength);
  }

  get rest(): number {
    return this.puffer.length - this.stelle;
  }

  private nimm(n: number): number {
    const o = this.stelle;
    if (o + n > this.puffer.length) throw new NachrichtenFehler('Nachricht zu kurz');
    this.stelle = o + n;
    return o;
  }

  u8(): number {
    const o = this.nimm(1);
    return this.puffer[o]!;
  }
  i8(): number {
    return this.sicht.getInt8(this.nimm(1));
  }
  u16(): number {
    return this.sicht.getUint16(this.nimm(2), true);
  }
  i16(): number {
    return this.sicht.getInt16(this.nimm(2), true);
  }
  u32(): number {
    return this.sicht.getUint32(this.nimm(4), true);
  }
  i32(): number {
    return this.sicht.getInt32(this.nimm(4), true);
  }
  /** Kommazahl; NaN und unendlich sind nie erlaubt. */
  f32(): number {
    const x = this.sicht.getFloat32(this.nimm(4), true);
    if (!Number.isFinite(x)) throw new NachrichtenFehler('Ungültige Kommazahl');
    return x;
  }
  wahr(): boolean {
    return this.u8() !== 0;
  }

  var(): number {
    let wert = 0;
    let faktor = 1;
    for (let i = 0; i < 7; i++) {
      const b = this.u8();
      wert += (b & 127) * faktor;
      if (b < 128) return wert;
      faktor *= 128;
    }
    throw new NachrichtenFehler('Zahl zu lang');
  }

  text(maxBytes = 4096): string {
    const n = this.var();
    if (n > maxBytes) throw new NachrichtenFehler('Text zu lang');
    const o = this.nimm(n);
    let s = '';
    let i = o;
    const ende = o + n;
    const folge = (): number => {
      const b = i < ende ? this.puffer[i++]! : 0;
      if ((b & 0xc0) !== 0x80) throw new NachrichtenFehler('Ungültiges UTF-8');
      return b & 63;
    };
    while (i < ende) {
      const b = this.puffer[i++]!;
      let c: number;
      if (b < 0x80) c = b;
      else if (b >= 0xc2 && b < 0xe0) c = ((b & 31) << 6) | folge();
      else if (b >= 0xe0 && b < 0xf0) c = ((b & 15) << 12) | (folge() << 6) | folge();
      else if (b >= 0xf0 && b < 0xf5) c = ((b & 7) << 18) | (folge() << 12) | (folge() << 6) | folge();
      else throw new NachrichtenFehler('Ungültiges UTF-8');
      if (c > 0x10ffff || (c >= 0xd800 && c < 0xe000)) throw new NachrichtenFehler('Ungültiges UTF-8');
      s += String.fromCodePoint(c);
    }
    return s;
  }

  bytes(n: number): Uint8Array {
    const o = this.nimm(n);
    return this.puffer.slice(o, o + n);
  }
}
