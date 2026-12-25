import type { Netz } from '../../client/src/bild/netzpaket.ts';
import { Schweisser, dreheNormale } from './koerper.ts';
import { EINHEIT, betrag, determinante, kreuz, normalenMatrix, punktMal, skalar, type Matrix, type Punkt3 } from './matrix.ts';
import { tausche } from './umriss.ts';

export interface VerdeckungsTeil {
  netz: Netz;
  /** Lage des Teils gegenüber den anderen. */
  lage?: Matrix;
  /** Wirft Schatten auf die anderen, bleibt selbst aber unverändert. */
  nurVerdecker?: boolean;
}

export interface VerdeckungsWahl {
  /**
   * Teilt Kanten bis herunter zu dieser Länge (Meter), wo sich die Verdeckung zwischen zwei Ecken stark ändert.
   * Ohne Angabe bleibt das Netz, wie es ist, und Kontaktschatten auf großen Flächen fehlen.
   */
  verfeinern?: number;
}

/** So hell ist eine Ecke, die in einem anderen Körper steckt, gleich neben dem Rand. Sie ist nie selbst zu sehen. */
const KONTAKT = 0.42;
/** Abweichung von der geraden Mischung, ab der eine Kante geteilt wird. */
const FEHLER = 0.09;

/**
 * Umgebungsverdeckung je Ecke. Schießt `strahlen` kosinusverteilte Strahlen gegen alle übergebenen Netze und
 * schreibt nach `stoff[3]`, wie frei die Ecke liegt. Treffer zählen weniger, je näher sie an `weite` Metern liegen.
 */
export function backeVerdeckung(teile: readonly (Netz | VerdeckungsTeil)[], strahlen = 64, weite = 0.06, wahl: VerdeckungsWahl = {}): void {
  const alle = teile.map((t): VerdeckungsTeil => ('netz' in t ? t : { netz: t }));
  const baum = new Strahlenbaum(alle);
  const messung = new Messung(baum, strahlen, weite);
  for (const t of alle) {
    if (t.nurVerdecker) continue;
    const f = new Backnetz(t, messung);
    if (wahl.verfeinern !== undefined) f.verfeinere(wahl.verfeinern);
    f.schreibe();
  }
}

// ---------------------------------------------------------------- Messen

interface Wert {
  /** 0 zu, 1 frei. */
  frei: number;
  /** Steckt in einem anderen Körper. */
  drin: boolean;
}

class Messung {
  readonly weite: number;
  private readonly baum: Strahlenbaum;
  private readonly richtungen: Float64Array;
  private readonly abstand: number;

  constructor(baum: Strahlenbaum, strahlen: number, weite: number) {
    this.baum = baum;
    this.weite = weite;
    this.abstand = Math.min(1e-4, weite * 0.003);
    // Überall dieselben Richtungen: So rauscht nichts zwischen Nachbarecken.
    this.richtungen = new Float64Array(strahlen * 3);
    for (let i = 0; i < strahlen; i++) {
      const u = (i + 0.5) / strahlen;
      const w = i * Math.PI * (3 - Math.sqrt(5));
      this.richtungen.set([Math.cos(w) * Math.sqrt(u), Math.sin(w) * Math.sqrt(u), Math.sqrt(1 - u)], i * 3);
    }
  }

  /** `innen` ist ein Punkt auf der eigenen Fläche. Ein kleiner Schritt längs der Fläche dorthin hält den Start von Nachbarwänden weg. */
  bei(p: Punkt3, n: Punkt3, innen: Punkt3): Wert {
    const { baum, richtungen, abstand, weite } = this;
    const [dx, dy, dz] = [innen[0] - p[0], innen[1] - p[1], innen[2] - p[2]];
    // Nur der Anteil quer zur Normalen: An runden Kanten liegt `innen` unter der Oberfläche.
    const h = dx * n[0] + dy * n[1] + dz * n[2];
    const [ix, iy, iz] = [dx - n[0] * h, dy - n[1] * h, dz - n[2] * h];
    const schritt = Math.min(0.2, (2 * abstand) / Math.max(Math.hypot(ix, iy, iz), 1e-12));
    const ox = p[0] + n[0] * abstand + ix * schritt;
    const oy = p[1] + n[1] * abstand + iy * schritt;
    const oz = p[2] + n[2] * abstand + iz * schritt;
    // Rahmen um die Normale ohne Sonderfälle (Duff u. a., 2017)
    const v = n[2] >= 0 ? 1 : -1;
    const a = -1 / (v + n[2]);
    const b = n[0] * n[1] * a;
    const [tx, ty, tz] = [1 + v * n[0] * n[0] * a, v * b, -v * n[0]];
    const [bx, by, bz] = [b, v + n[1] * n[1] * a, -n[1]];
    const zahl = richtungen.length / 3;
    let zu = 0;
    let rueck = 0;
    for (let i = 0; i < richtungen.length; i += 3) {
      const x = richtungen[i]!;
      const y = richtungen[i + 1]!;
      const z = richtungen[i + 2]!;
      const t = baum.treffer(ox, oy, oz, tx * x + bx * y + n[0] * z, ty * x + by * y + n[1] * z, tz * x + bz * y + n[2] * z, weite);
      if (t === 0) continue;
      if (t < 0) rueck++;
      zu += 1 - Math.abs(t) / weite;
    }
    return { frei: 1 - zu / zahl, drin: rueck > zahl / 2 };
  }
}

/** Dreiecke aller Teile in einem Baum aus Kästen. */
class Strahlenbaum {
  /** Je Dreieck: Ecke und zwei Kanten. */
  private readonly d: Float64Array;
  /** Je Knoten min und max. */
  private readonly kasten: number[] = [];
  /** Je Knoten: Nummer des ersten von zwei Kindern oder des ersten Dreiecks. */
  private readonly ab: number[] = [];
  /** Je Knoten: Zahl der Dreiecke, 0 bei inneren Knoten. */
  private readonly zahl: number[] = [];
  private readonly stapel = new Int32Array(96);

  constructor(teile: readonly VerdeckungsTeil[]) {
    const roh: number[] = [];
    for (const { netz, lage } of teile) {
      const m = lage ?? EINHEIT;
      const kehrt = determinante(m) < 0;
      const { index, ort } = netz;
      for (let i = 0; i < index.length; i += 3) {
        const ecke = (k: number): Punkt3 => {
          const e = index[i + (kehrt ? 2 - k : k)]! * 3;
          return punktMal(m, [ort[e]!, ort[e + 1]!, ort[e + 2]!]);
        };
        const [a, b, c] = [ecke(0), ecke(1), ecke(2)];
        roh.push(...a, b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      }
    }
    const n = roh.length / 9;
    const grenzen = new Float64Array(n * 6);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) {
        const [a, b, c] = [roh[i * 9 + k]!, roh[i * 9 + k]! + roh[i * 9 + 3 + k]!, roh[i * 9 + k]! + roh[i * 9 + 6 + k]!];
        grenzen[i * 6 + k] = Math.min(a, b, c);
        grenzen[i * 6 + 3 + k] = Math.max(a, b, c);
      }
    const reihenfolge = Uint32Array.from({ length: n }, (_, i) => i);
    this.kasten.push(0, 0, 0, 0, 0, 0);
    this.ab.push(0);
    this.zahl.push(0);
    this.baue(0, reihenfolge, grenzen, 0, n);
    this.d = new Float64Array(n * 9);
    reihenfolge.forEach((alt, neu) => {
      for (let k = 0; k < 9; k++) this.d[neu * 9 + k] = roh[alt * 9 + k]!;
    });
  }

  private baue(knoten: number, folge: Uint32Array, g: Float64Array, ab: number, bis: number): void {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    const mitteMin = [Infinity, Infinity, Infinity];
    const mitteMax = [-Infinity, -Infinity, -Infinity];
    for (let i = ab; i < bis; i++) {
      const o = folge[i]! * 6;
      for (let k = 0; k < 3; k++) {
        const [u, v] = [g[o + k]!, g[o + 3 + k]!];
        if (u < min[k]!) min[k] = u;
        if (v > max[k]!) max[k] = v;
        const m = u + v;
        if (m < mitteMin[k]!) mitteMin[k] = m;
        if (m > mitteMax[k]!) mitteMax[k] = m;
      }
    }
    for (let k = 0; k < 3; k++) {
      this.kasten[knoten * 6 + k] = min[k]! - 1e-9;
      this.kasten[knoten * 6 + 3 + k] = max[k]! + 1e-9;
    }
    const n = bis - ab;
    let mitte = -1;
    if (n > 4) mitte = this.teilung(folge, g, ab, bis, mitteMin, mitteMax);
    if (mitte < 0) {
      this.ab[knoten] = ab;
      this.zahl[knoten] = n;
      return;
    }
    const kind = this.ab.length;
    this.ab[knoten] = kind;
    this.zahl[knoten] = 0;
    this.ab.push(0, 0);
    this.zahl.push(0, 0);
    for (let i = 0; i < 12; i++) this.kasten.push(0);
    this.baue(kind, folge, g, ab, mitte);
    this.baue(kind + 1, folge, g, mitte, bis);
  }

  /** Günstigste Trennung nach Oberfläche mal Anzahl, geschätzt in 12 Fächern je Achse. */
  private teilung(folge: Uint32Array, g: Float64Array, ab: number, bis: number, von: number[], nach: number[]): number {
    const F = 12;
    let besteKosten = Infinity;
    let besteAchse = -1;
    let besterSchnitt = 0;
    const halbeFlaeche = (k: number[]): number => {
      const [x, y, z] = [k[3]! - k[0]!, k[4]! - k[1]!, k[5]! - k[2]!];
      return x < 0 ? 0 : x * y + y * z + z * x;
    };
    for (let a = 0; a < 3; a++) {
      const weit = nach[a]! - von[a]!;
      if (weit < 1e-12) continue;
      const kaesten = Array.from({ length: F }, () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
      const zahl = new Array<number>(F).fill(0);
      for (let i = ab; i < bis; i++) {
        const o = folge[i]! * 6;
        const f = Math.min(F - 1, Math.floor(((g[o + a]! + g[o + 3 + a]! - von[a]!) / weit) * F));
        zahl[f]!++;
        const k = kaesten[f]!;
        for (let j = 0; j < 3; j++) {
          k[j] = Math.min(k[j]!, g[o + j]!);
          k[3 + j] = Math.max(k[3 + j]!, g[o + 3 + j]!);
        }
      }
      const rechts: number[] = [];
      const lauf = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      const nimm = (k: number[]): void => {
        for (let j = 0; j < 3; j++) {
          lauf[j] = Math.min(lauf[j]!, k[j]!);
          lauf[3 + j] = Math.max(lauf[3 + j]!, k[3 + j]!);
        }
      };
      let summe = 0;
      for (let f = F - 1; f > 0; f--) {
        nimm(kaesten[f]!);
        summe += zahl[f]!;
        rechts[f] = summe * halbeFlaeche(lauf);
      }
      lauf.splice(0, 6, Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
      summe = 0;
      for (let f = 1; f < F; f++) {
        nimm(kaesten[f - 1]!);
        summe += zahl[f - 1]!;
        if (summe === 0 || summe === bis - ab) continue;
        const kosten = summe * halbeFlaeche(lauf) + rechts[f]!;
        if (kosten < besteKosten) {
          besteKosten = kosten;
          besteAchse = a;
          besterSchnitt = f;
        }
      }
    }
    if (besteAchse < 0) return -1;
    const [a, weit] = [besteAchse, nach[besteAchse]! - von[besteAchse]!];
    let i = ab;
    let j = bis - 1;
    while (i <= j) {
      const o = folge[i]! * 6;
      const f = Math.min(F - 1, Math.floor(((g[o + a]! + g[o + 3 + a]! - von[a]!) / weit) * F));
      if (f < besterSchnitt) i++;
      else {
        const t = folge[i]!;
        folge[i] = folge[j]!;
        folge[j--] = t;
      }
    }
    return i;
  }

  /** Entfernung zum nächsten Dreieck, negativ bei Treffern von hinten, 0 ohne Treffer innerhalb von `weite`. */
  treffer(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, weite: number): number {
    const { d, kasten, ab, zahl, stapel } = this;
    if (d.length === 0) return 0;
    const ix = 1 / (Math.abs(dx) < 1e-12 ? 1e-12 : dx);
    const iy = 1 / (Math.abs(dy) < 1e-12 ? 1e-12 : dy);
    const iz = 1 / (Math.abs(dz) < 1e-12 ? 1e-12 : dz);
    let nah = weite;
    let ergebnis = 0;
    let hoch = 1;
    stapel[0] = 0;
    while (hoch > 0) {
      const k = stapel[--hoch]!;
      const o = k * 6;
      const x0 = (kasten[o]! - ox) * ix;
      const x1 = (kasten[o + 3]! - ox) * ix;
      const y0 = (kasten[o + 1]! - oy) * iy;
      const y1 = (kasten[o + 4]! - oy) * iy;
      const z0 = (kasten[o + 2]! - oz) * iz;
      const z1 = (kasten[o + 5]! - oz) * iz;
      const rein = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0);
      const raus = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), nah);
      if (rein > raus) continue;
      const n = zahl[k]!;
      if (n === 0) {
        const kind = ab[k]!;
        // Zuerst das Kind, dessen Mitte in Strahlrichtung vorn liegt.
        const [p, q] = [kind * 6, kind * 6 + 6];
        const vorn = (kasten[q]! + kasten[q + 3]! - kasten[p]! - kasten[p + 3]!) * dx + (kasten[q + 1]! + kasten[q + 4]! - kasten[p + 1]! - kasten[p + 4]!) * dy + (kasten[q + 2]! + kasten[q + 5]! - kasten[p + 2]! - kasten[p + 5]!) * dz > 0;
        stapel[hoch++] = vorn ? kind + 1 : kind;
        stapel[hoch++] = vorn ? kind : kind + 1;
        continue;
      }
      for (let i = ab[k]! * 9, bis = i + n * 9; i < bis; i += 9) {
        // Möller-Trumbore
        const [ax, ay, az] = [d[i + 3]!, d[i + 4]!, d[i + 5]!];
        const [bx, by, bz] = [d[i + 6]!, d[i + 7]!, d[i + 8]!];
        const px = dy * bz - dz * by;
        const py = dz * bx - dx * bz;
        const pz = dx * by - dy * bx;
        const det = ax * px + ay * py + az * pz;
        if (det > -1e-18 && det < 1e-18) continue;
        const inv = 1 / det;
        const sx = ox - d[i]!;
        const sy = oy - d[i + 1]!;
        const sz = oz - d[i + 2]!;
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < -1e-9 || u > 1 + 1e-9) continue;
        const qx = sy * az - sz * ay;
        const qy = sz * ax - sx * az;
        const qz = sx * ay - sy * ax;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < -1e-9 || u + v > 1 + 1e-9) continue;
        const t = (bx * qx + by * qy + bz * qz) * inv;
        if (t <= 0 || t >= nah) continue;
        nah = t;
        ergebnis = det > 0 ? t : -t;
      }
    }
    return ergebnis;
  }
}

// ---------------------------------------------------------------- Netz mit wachsenden Listen

/** Ein Netz, dessen Ecken gemessen und dessen Kanten bei Bedarf geteilt werden. */
class Backnetz {
  private readonly netz: Netz;
  private readonly messung: Messung;
  private readonly m: Matrix;
  private readonly mn: number[];
  private readonly ort: number[];
  private readonly normale: number[];
  private readonly farbe: number[];
  private readonly stoff: number[];
  private index: number[];
  private readonly wert: Wert[] = [];
  /** Nummer des Orts je Ecke. Ecken mit verschiedenen Farben oder Normalen teilen sich ihn. */
  private readonly platz: number[] = [];
  private plaetze: number;
  private geteilt = false;

  constructor(teil: VerdeckungsTeil, messung: Messung) {
    const n = teil.netz;
    this.netz = n;
    this.messung = messung;
    this.m = teil.lage ?? EINHEIT;
    this.mn = normalenMatrix(this.m);
    this.ort = [...n.ort];
    this.normale = [...n.normale];
    this.farbe = [...n.farbe];
    this.stoff = [...n.stoff];
    this.index = [...n.index];

    // Gleicher Ort und gleiche Normale ergeben denselben Wert, auch wenn die Farbe wechselt.
    const orte = new Schweisser();
    const gleiche = new Map<string, { ecken: number[]; mitte: [number, number, number]; zahl: number }>();
    const gruppe: { ecken: number[]; mitte: [number, number, number]; zahl: number }[] = [];
    for (let i = 0; i < this.ort.length / 3; i++) {
      const nr = orte.nummer(this.ort[i * 3]!, this.ort[i * 3 + 1]!, this.ort[i * 3 + 2]!);
      this.platz.push(nr);
      const name = `${nr},${[0, 1, 2].map((k) => Math.round(this.normale[i * 3 + k]! * 500)).join()}`;
      const g = gleiche.get(name) ?? { ecken: [], mitte: [0, 0, 0], zahl: 0 };
      g.ecken.push(i);
      gleiche.set(name, g);
      gruppe.push(g);
    }
    this.plaetze = orte.orte.length;
    for (let i = 0; i < this.index.length; i += 3) {
      const e = [this.index[i]!, this.index[i + 1]!, this.index[i + 2]!];
      const s = this.schwerpunkt(e);
      for (const j of e) {
        const g = gruppe[j]!;
        for (let k = 0; k < 3; k++) g.mitte[k]! += s[k]!;
        g.zahl++;
      }
    }
    for (const g of gleiche.values()) {
      const i = g.ecken[0]!;
      const p = this.punkt(i);
      const innen: Punkt3 = g.zahl === 0 ? p : [g.mitte[0] / g.zahl, g.mitte[1] / g.zahl, g.mitte[2] / g.zahl];
      const w = messung.bei(p, this.richtung(i), innen);
      for (const j of g.ecken) this.wert[j] = w;
    }
  }

  private punkt(i: number): Punkt3 {
    return punktMal(this.m, [this.ort[i * 3]!, this.ort[i * 3 + 1]!, this.ort[i * 3 + 2]!]);
  }

  private richtung(i: number): Punkt3 {
    return dreheNormale(this.mn, [this.normale[i * 3]!, this.normale[i * 3 + 1]!, this.normale[i * 3 + 2]!]);
  }

  private schwerpunkt(e: readonly number[]): Punkt3 {
    const [a, b, c] = [this.punkt(e[0]!), this.punkt(e[1]!), this.punkt(e[2]!)];
    return [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
  }

  private hell(i: number): number {
    const w = this.wert[i]!;
    return w.drin ? KONTAKT : w.frei;
  }

  /** Größte Abweichung zwischen gemessener und gemischter Verdeckung an Punkten im Dreieck. `g` sind Anteile der Ecken. */
  private abweichung(e: readonly number[], g: readonly number[], mitte: Punkt3): number {
    const p: [number, number, number] = [0, 0, 0];
    const n: [number, number, number] = [0, 0, 0];
    let soll = 0;
    e.forEach((i, k) => {
      const [q, r] = [this.punkt(i), this.richtung(i)];
      for (let a = 0; a < 3; a++) {
        p[a]! += q[a]! * g[k]!;
        n[a]! += r[a]! * g[k]!;
      }
      soll += this.hell(i) * g[k]!;
    });
    const l = Math.hypot(...n);
    if (l < 1e-6) return 0;
    const w = this.messung.bei(p, [n[0] / l, n[1] / l, n[2] / l], mitte);
    const innen = e.filter((_, k) => g[k]! > 0).every((i) => this.wert[i]!.drin);
    if (innen && w.drin) return 0;
    return Math.abs((w.drin ? KONTAKT : w.frei) - soll);
  }

  verfeinere(kleinste: number): void {
    const { weite } = this.messung;
    const lang = (a: number, b: number): number => {
      const [p, q] = [this.punkt(a), this.punkt(b)];
      return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    };
    const kante = (a: number, b: number): string => {
      const [p, q] = [this.platz[a]!, this.platz[b]!];
      return p < q ? `${p},${q}` : `${q},${p}`;
    };
    const geprueft = new Set<string>();
    let neu: number[] = Array.from({ length: this.index.length / 3 }, (_, i) => i);
    for (let runde = 0; runde < 10 && neu.length > 0; runde++) {
      const teilen = new Set<string>();
      for (const d of neu) {
        const e = [this.index[d * 3]!, this.index[d * 3 + 1]!, this.index[d * 3 + 2]!];
        const s = this.schwerpunkt(e);
        const laengen = [lang(e[0]!, e[1]!), lang(e[1]!, e[2]!), lang(e[2]!, e[0]!)];
        let sauber = true;
        for (let k = 0; k < 3; k++) {
          const [a, b] = [e[k]!, e[(k + 1) % 3]!];
          if (laengen[k]! < 2 * kleinste) continue;
          const name = kante(a, b);
          const genau = a < b ? `${a}-${b}` : `${b}-${a}`;
          if (!teilen.has(name) && !geprueft.has(genau)) {
            geprueft.add(genau);
            const zahl = Math.max(1, Math.min(9, Math.round(laengen[k]! / (weite * 0.5)))) | 1;
            for (let i = 1; i <= zahl; i++) {
              const t = i / (zahl + 1);
              if (this.abweichung([a, b], [1 - t, t], s) > FEHLER) {
                teilen.add(name);
                break;
              }
            }
          }
          if (teilen.has(name)) sauber = false;
        }
        // Große Dreiecke mit ruhigem Rand können innen trotzdem etwas Aufgesetztes tragen.
        const groesste = Math.max(...laengen);
        if (!sauber || groesste < Math.max(weite, 2 * kleinste)) continue;
        const zahl = Math.min(8, Math.ceil(groesste / (weite * 0.6)));
        suche: for (let i = 1; i < zahl; i++)
          for (let j = 1; i + j < zahl; j++)
            if (this.abweichung(e, [i / zahl, j / zahl, (zahl - i - j) / zahl], s) > FEHLER) {
              const k = laengen.indexOf(groesste);
              teilen.add(kante(e[k]!, e[(k + 1) % 3]!));
              break suche;
            }
      }
      if (teilen.size === 0) break;
      const geteilt = this.teile(kante, teilen);
      neu = [...new Set([...geteilt, ...this.entzerre()])];
      this.geteilt = true;
    }
  }

  /** Ordnet die Dreiecke in ebenen Flächen neu, sonst zieht sich die Verdeckung an langen Splittern in Streifen. */
  private entzerre(): Set<number> {
    const { ort, normale } = this;
    const weg = (a: number, b: number): Punkt3 => [ort[b * 3]! - ort[a * 3]!, ort[b * 3 + 1]! - ort[a * 3 + 1]!, ort[b * 3 + 2]! - ort[a * 3 + 2]!];
    return tausche(
      this.index,
      ort.length / 3,
      (c, a, b) => {
        const [u, v] = [weg(c, a), weg(c, b)];
        const l = betrag(u) * betrag(v);
        return [betrag(kreuz(u, v)) / l, skalar(u, v) / l];
      },
      (a, q, b, c) => {
        const n: Punkt3 = [normale[a * 3]!, normale[a * 3 + 1]!, normale[a * 3 + 2]!];
        // Nur wo alle vier Ecken in einer Ebene liegen und auch so schattiert sind, bleibt die Form gleich.
        for (const e of [q, b, c]) {
          if (Math.abs(skalar(weg(a, e), n)) > 1e-7) return false;
          for (let k = 0; k < 3; k++) if (Math.abs(normale[e * 3 + k]! - n[k]!) > 1e-4) return false;
        }
        return skalar(kreuz(weg(a, q), weg(a, c)), n) > 1e-12 && skalar(kreuz(weg(q, b), weg(q, c)), n) > 1e-12;
      },
    );
  }

  /** Halbiert die genannten Kanten in allen Dreiecken und gibt die Nummern der veränderten zurück. */
  private teile(kante: (a: number, b: number) => string, teilen: ReadonlySet<string>): number[] {
    const orte = new Map<string, number>();
    const ecken = new Map<string, number>();
    const mitte = (a: number, b: number, s: Punkt3): number => {
      const genau = a < b ? `${a}-${b}` : `${b}-${a}`;
      const da = ecken.get(genau);
      if (da !== undefined) return da;
      const nr = this.ort.length / 3;
      const n = [0, 1, 2].map((k) => this.normale[a * 3 + k]! + this.normale[b * 3 + k]!);
      const l = Math.hypot(...n) || 1;
      for (let k = 0; k < 3; k++) {
        this.ort.push((this.ort[a * 3 + k]! + this.ort[b * 3 + k]!) / 2);
        this.normale.push(n[k]! / l);
      }
      for (const liste of [this.farbe, this.stoff]) for (let k = 0; k < 4; k++) liste.push(Math.round((liste[a * 4 + k]! + liste[b * 4 + k]!) / 2));
      const name = kante(a, b);
      if (!orte.has(name)) orte.set(name, this.plaetze++);
      this.platz.push(orte.get(name)!);
      this.wert.push(this.messung.bei(this.punkt(nr), this.richtung(nr), s));
      ecken.set(genau, nr);
      return nr;
    };
    const index: number[] = [];
    const neu: number[] = [];
    for (let i = 0; i < this.index.length; i += 3) {
      const e = [this.index[i]!, this.index[i + 1]!, this.index[i + 2]!];
      const wer = [0, 1, 2].map((k) => teilen.has(kante(e[k]!, e[(k + 1) % 3]!)));
      const zahl = wer.filter(Boolean).length;
      if (zahl === 0) {
        index.push(...e);
        continue;
      }
      const s = this.schwerpunkt(e);
      const start = index.length / 3;
      if (zahl === 3) {
        const [a, b, c] = [mitte(e[0]!, e[1]!, s), mitte(e[1]!, e[2]!, s), mitte(e[2]!, e[0]!, s)];
        index.push(e[0]!, a, c, a, e[1]!, b, c, b, e[2]!, a, b, c);
      } else {
        // So drehen, dass die erste Kante geteilt wird und bei zwei geteilten die letzte ganz bleibt.
        const r = zahl === 1 ? wer.indexOf(true) : (wer.indexOf(false) + 1) % 3;
        const [a, b, c] = [e[r]!, e[(r + 1) % 3]!, e[(r + 2) % 3]!];
        const ab = mitte(a, b, s);
        if (zahl === 1) index.push(a, ab, c, ab, b, c);
        else {
          const bc = mitte(b, c, s);
          index.push(ab, b, bc);
          const weit = (p: number, q: number): number => Math.hypot(...[0, 1, 2].map((k) => this.ort[p * 3 + k]! - this.ort[q * 3 + k]!));
          if (weit(a, bc) <= weit(ab, c)) index.push(a, ab, bc, a, bc, c);
          else index.push(a, ab, c, ab, bc, c);
        }
      }
      for (let d = start; d < index.length / 3; d++) neu.push(d);
    }
    this.index = index;
    return neu;
  }

  schreibe(): void {
    // Verdeckte Ecken übernehmen den Wert ihrer sichtbaren Nachbarn: dicht am Kontakt dunkel, bei langen Kanten hell.
    const summe = new Map<number, [wert: number, zahl: number]>();
    for (let i = 0; i < this.index.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [this.index[i + k]!, this.index[i + ((k + 1) % 3)]!];
        for (const [von, zu] of [[a, b], [b, a]] as const) {
          if (!this.wert[zu]!.drin || this.wert[von]!.drin) continue;
          const [p, q] = [this.punkt(von), this.punkt(zu)];
          const nah = Math.min(1, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / this.messung.weite);
          const s = summe.get(zu) ?? [0, 0];
          summe.set(zu, [s[0] + KONTAKT + (this.wert[von]!.frei - KONTAKT) * nah, s[1] + 1]);
        }
      }
    this.wert.forEach((w, i) => {
      const s = summe.get(i);
      const hell = w.drin && s !== undefined ? s[0] / s[1] : w.frei;
      this.stoff[i * 4 + 3] = Math.round(Math.max(0, Math.min(1, hell)) * 255);
    });
    if (this.geteilt) {
      this.netz.ort = new Float32Array(this.ort);
      this.netz.normale = new Float32Array(this.normale);
      this.netz.farbe = new Uint8Array(this.farbe);
      this.netz.index = new Uint32Array(this.index);
      this.netz.stoff = new Uint8Array(this.stoff);
    } else this.netz.stoff.set(this.stoff);
  }
}
