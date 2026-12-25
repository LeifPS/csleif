import { betrag, einheit, kreuz, minus, normalenMatrix, determinante, skalar, type Matrix, type Punkt3 } from './matrix.ts';
import type { Anstrich } from './form.ts';

/** Fasst Punkte zusammen, die sich nur durch Rundung unterscheiden, und nummeriert sie. `nah` in Metern. */
export class Schweisser {
  readonly orte: Punkt3[] = [];
  private readonly zellen = new Map<number, number[]>();
  private readonly nah: number;
  private readonly weite: number;

  constructor(nah = 1e-7) {
    this.nah = nah;
    this.weite = nah * 8;
  }

  nummer(x: number, y: number, z: number): number {
    const { nah, weite, orte } = this;
    const x1 = Math.floor((x + nah) / weite);
    const y1 = Math.floor((y + nah) / weite);
    const z1 = Math.floor((z + nah) / weite);
    for (let i = Math.floor((x - nah) / weite); i <= x1; i++)
      for (let j = Math.floor((y - nah) / weite); j <= y1; j++)
        for (let k = Math.floor((z - nah) / weite); k <= z1; k++)
          for (const nr of this.zellen.get(streue(i, j, k)) ?? []) {
            const o = orte[nr]!;
            if (Math.abs(o[0] - x) <= nah && Math.abs(o[1] - y) <= nah && Math.abs(o[2] - z) <= nah) return nr;
          }
    const s = streue(Math.floor(x / weite), Math.floor(y / weite), Math.floor(z / weite));
    const zelle = this.zellen.get(s);
    if (zelle === undefined) this.zellen.set(s, [orte.length]);
    else zelle.push(orte.length);
    return orte.push([x, y, z]) - 1;
  }
}

const streue = (i: number, j: number, k: number): number => Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791);

/** Eine Fläche gegen den Uhrzeigersinn. Ohne Normalen werden sie später nach Winkel berechnet. */
export interface Vieleck {
  p: readonly Punkt3[];
  n: readonly Punkt3[] | null;
  fase: boolean;
  anstrich: Anstrich | null;
}

/** Rohe Flächen eines Körpers in seinem eigenen Koordinatensystem. */
export class Koerper {
  vielecke: Vieleck[] = [];
  /** Gilt für die nächsten Flächen. Null heißt: aktueller Anstrich der Form. */
  anstrich: Anstrich | null = null;

  /** Zusammenfallende Nachbarpunkte fallen weg, von der Fläche bleibt dann ein Dreieck oder nichts. */
  flaeche(p: readonly Punkt3[], n: readonly Punkt3[] | null, fase = false): void {
    const bleibt = p.map((q, i) => betrag(minus(q, p[(i + p.length - 1) % p.length]!)) > 1e-9);
    const zahl = bleibt.reduce((s, b) => s + (b ? 1 : 0), 0);
    if (zahl < 3) return;
    const alle = zahl === p.length;
    this.vielecke.push({
      p: alle ? p : p.filter((_, i) => bleibt[i]),
      n: n === null || alle ? n : n.filter((_, i) => bleibt[i]),
      fase,
      anstrich: this.anstrich,
    });
  }

  /** Verbiegt den Körper mit einer beliebigen Abbildung. Die Normalen folgen über deren Ableitung (spaltenweise). */
  verforme(abbildung: (x: number, y: number, z: number) => Punkt3, steigung: (p: Punkt3) => Matrix = (p) => ableitung(abbildung, p)): void {
    this.vielecke = this.vielecke.map((v) => {
      let kehrt = false;
      const p = v.p.map((q) => abbildung(q[0], q[1], q[2]));
      const n = v.p.map((q, i): Punkt3 => {
        const m = steigung(q);
        kehrt = determinante(m) < 0;
        return v.n === null ? [0, 0, 0] : dreheNormale(normalenMatrix(m), v.n[i]!);
      });
      if (kehrt) {
        p.reverse();
        n.reverse();
      }
      return { ...v, p, n: v.n === null ? null : n };
    });
  }

  /** Ergänzt fehlende Normalen: Kanten über `weich` Grad bleiben hart, der Rest wird geglättet. */
  glaette(weich: number): void {
    const offen = this.vielecke.filter((v) => v.n === null);
    if (offen.length === 0) return;
    const s = new Schweisser();
    const normalen = glatteNormalen(
      offen.map((v) => glaettbar(v.p.map((q) => s.nummer(q[0], q[1], q[2])), v.p, v.fase)),
      weich,
    );
    offen.forEach((v, i) => {
      v.n = normalen[i]!;
    });
  }
}

function ableitung(f: (x: number, y: number, z: number) => Punkt3, [x, y, z]: Punkt3): Matrix {
  const h = 1e-5;
  const spalte = (a: Punkt3, b: Punkt3): number[] => [(a[0] - b[0]) / (2 * h), (a[1] - b[1]) / (2 * h), (a[2] - b[2]) / (2 * h), 0];
  return [...spalte(f(x + h, y, z), f(x - h, y, z)), ...spalte(f(x, y + h, z), f(x, y - h, z)), ...spalte(f(x, y, z + h), f(x, y, z - h)), 0, 0, 0, 1];
}

export function dreheNormale(m: readonly number[], [x, y, z]: Punkt3): Punkt3 {
  return einheit([m[0]! * x + m[3]! * y + m[6]! * z, m[1]! * x + m[4]! * y + m[7]! * z, m[2]! * x + m[5]! * y + m[8]! * z]);
}

/** Flächennormale eines auch leicht verzogenen Vielecks, Länge = doppelte Fläche. */
export function vieleckNormale(p: readonly Punkt3[]): Punkt3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 1; i + 1 < p.length; i++) {
    const k = kreuz(minus(p[i]!, p[0]!), minus(p[i + 1]!, p[0]!));
    x += k[0];
    y += k[1];
    z += k[2];
  }
  return [x, y, z];
}

export interface Glaettbar {
  /** Geschweißte Nummern der Ecken. */
  ecken: readonly number[];
  n: Punkt3;
  /** Innenwinkel mal Fläche je Ecke: Große Flächen bestimmen die Normale, kleine schmiegen sich an. */
  gewicht: readonly number[];
  fase: boolean;
}

export function glaettbar(ecken: readonly number[], p: readonly Punkt3[], fase: boolean): Glaettbar {
  const roh = vieleckNormale(p);
  const flaeche = betrag(roh);
  const gewicht = p.map((q, i) => {
    const a = einheit(minus(p[(i + 1) % p.length]!, q));
    const b = einheit(minus(p[(i + p.length - 1) % p.length]!, q));
    return Math.acos(Math.max(-1, Math.min(1, skalar(a, b)))) * flaeche;
  });
  return { ecken, n: einheit(roh), gewicht, fase };
}

/** Ab diesem Winkel übernimmt eine Fase die Normale einer Nachbarfläche nicht mehr. */
const FASE_FOLGT = Math.cos((78 * Math.PI) / 180);

/**
 * Normalen je Fläche und Ecke. Flächen, die sich an einer Kante unter `weich` Grad treffen, teilen sich die Normale.
 * Fasen richten sich nach den Flächen neben ihnen, statt sie zu verbiegen.
 */
export function glatteNormalen(flaechen: readonly Glaettbar[], weich: number): Punkt3[][] {
  const grenze = Math.cos((weich * Math.PI) / 180) - 1e-9;
  const aus = flaechen.map((f) => f.ecken.map((): Punkt3 => f.n));
  const jeEcke = new Map<number, [flaeche: number, ecke: number][]>();
  flaechen.forEach((f, i) =>
    f.ecken.forEach((e, j) => {
      const l = jeEcke.get(e);
      if (l === undefined) jeEcke.set(e, [[i, j]]);
      else l.push([i, j]);
    }),
  );
  const gruppen = (l: readonly (readonly [number, number])[]): { wer: (readonly [number, number])[]; n: Punkt3 }[] => {
    const chef = l.map((_, i) => i);
    const finde = (i: number): number => {
      while (chef[i] !== i) i = chef[i]!;
      return i;
    };
    const nachbarn = l.map(([f, e]) => {
      const k = flaechen[f]!.ecken;
      return [k[(e + 1) % k.length]!, k[(e + k.length - 1) % k.length]!] as const;
    });
    for (let a = 0; a < l.length; a++)
      for (let b = a + 1; b < l.length; b++) {
        const [a0, a1] = nachbarn[a]!;
        const [b0, b1] = nachbarn[b]!;
        if (a0 !== b0 && a0 !== b1 && a1 !== b0 && a1 !== b1) continue;
        if (skalar(flaechen[l[a]![0]]!.n, flaechen[l[b]![0]]!.n) >= grenze) chef[finde(a)] = finde(b);
      }
    const g = new Map<number, { wer: (readonly [number, number])[]; n: Punkt3 }>();
    l.forEach((w, i) => {
      const c = finde(i);
      const f = flaechen[w[0]]!;
      const v = f.gewicht[w[1]]!;
      const alt = g.get(c) ?? { wer: [], n: [0, 0, 0] };
      alt.wer.push(w);
      alt.n = [alt.n[0] + f.n[0] * v, alt.n[1] + f.n[1] * v, alt.n[2] + f.n[2] * v];
      g.set(c, alt);
    });
    return [...g.values()].map((x) => ({ wer: x.wer, n: einheit(x.n) }));
  };
  for (const l of jeEcke.values()) {
    const haupt = gruppen(l.filter(([f]) => !flaechen[f]!.fase));
    for (const g of haupt) if (betrag(g.n) > 0) for (const [f, e] of g.wer) aus[f]![e] = g.n;
    const rest: [number, number][] = [];
    for (const [f, e] of l) {
      if (!flaechen[f]!.fase) continue;
      let beste: Punkt3 | null = null;
      let wert = FASE_FOLGT;
      for (const g of haupt) {
        const w = skalar(g.n, flaechen[f]!.n);
        if (w > wert) {
          wert = w;
          beste = g.n;
        }
      }
      if (beste === null) rest.push([f, e]);
      else aus[f]![e] = beste;
    }
    for (const g of gruppen(rest)) if (betrag(g.n) > 0) for (const [f, e] of g.wer) aus[f]![e] = g.n;
  }
  return aus;
}
