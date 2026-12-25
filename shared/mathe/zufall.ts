/**
 * Zufallsgenerator mit Seed (sfc32). Der Zustand sind vier 32-Bit-Zahlen und Teil des Spielstands,
 * damit gleiche Eingaben mit gleichem Seed immer denselben Ablauf ergeben.
 */
export class Zufall {
  a = 0;
  b = 0;
  c = 0;
  d = 1;

  constructor(seed: number) {
    this.setzeSeed(seed);
  }

  setzeSeed(seed: number): void {
    this.a = 0x9e3779b9 | 0;
    this.b = 0x243f6a88 | 0;
    this.c = seed | 0;
    this.d = 1;
    for (let i = 0; i < 15; i++) this.u32();
  }

  /** Ganze Zahl 0 .. 2^32-1. */
  u32(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }

  /** Kommazahl in [0, 1). */
  f(): number {
    return this.u32() / 4294967296;
  }

  /** Kommazahl in [min, max). */
  zwischen(min: number, max: number): number {
    return min + (max - min) * this.f();
  }

  /** Ganze Zahl in [0, n). */
  ganz(n: number): number {
    return Math.floor(this.f() * n);
  }

  /** Ganzzahl von `min` bis einschließlich `max`. */
  ganzBis(min: number, max: number): number {
    return min + this.ganz(max - min + 1);
  }

  wahr(wahrscheinlichkeit: number): boolean {
    return this.f() < wahrscheinlichkeit;
  }

  wahl<T>(liste: readonly T[]): T {
    return liste[this.ganz(liste.length)]!;
  }

  /** Zufallswert mit Glockenverteilung (Mittel 0, Streuung etwa 1), begrenzt auf +-3. */
  glocke(): number {
    return (this.f() + this.f() + this.f() + this.f() + this.f() + this.f() - 3) * 1.4142135623730951;
  }

  mische<T>(liste: T[]): T[] {
    for (let i = liste.length - 1; i > 0; i--) {
      const j = this.ganz(i + 1);
      const t = liste[i]!;
      liste[i] = liste[j]!;
      liste[j] = t;
    }
    return liste;
  }
}

/** Zustandslose Mischung dreier Zahlen zu einer gut verteilten 32-Bit-Zahl. */
export function streuwert(a: number, b: number, c = 0): number {
  let h = 0x811c9dc5 ^ (a | 0);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h ^= b | 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= c | 0;
  h = Math.imul(h ^ (h >>> 16), 0x27d4eb2f);
  h ^= h >>> 15;
  return h >>> 0;
}

/** Wie streuwert, aber als Kommazahl in [0, 1). */
export function streu01(a: number, b: number, c = 0): number {
  return streuwert(a, b, c) / 4294967296;
}
