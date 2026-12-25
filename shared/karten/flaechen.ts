import type { Karte } from './karte.ts';
import { ALLE_STOFFE } from './stoffe.ts';

/**
 * Macht aus den Blöcken einer Karte sichtbare Flächenstücke: Verdecktes fällt weg, Doppeltes auch, große Flächen
 * werden im 8-m-Raster geteilt. Jedes Stück ist konvex, eben und bekommt später eigene Lichtpixel.
 */
export interface Flaechenstueck {
  block: number;
  /** Nummer in ALLE_STOFFE. */
  stoff: number;
  ton: number;
  n: [number, number, number];
  /** Achsen in der Ebene, t x b = n. Punkte gelten als n * d + t * u + b * v. */
  t: [number, number, number];
  b: [number, number, number];
  d: number;
  /** Ecken gegen den Uhrzeigersinn als u, v, u, v, ... */
  ecken: number[];
}

/** Raster, in dem große Flächen geteilt werden. */
export const STUECK_GROESSE = 8;
const FERN_GROESSE = 64;

/** Stoffe, durch die man hindurchsieht. Sie verdecken keine Flächen und werden gesondert gezeichnet. */
export const DURCHSICHTIG: ReadonlySet<string> = new Set(['glas', 'gitter', 'laub', 'wasser']);

type Poly = number[];

const FLAECHE_MIN = 2e-5;

export function achsen(nx: number, ny: number, nz: number): { t: [number, number, number]; b: [number, number, number] } {
  // Böden und Decken: t zeigt nach +X. Wände: b zeigt nach oben. So laufen Muster überall gerade.
  if (Math.abs(ny) > 0.9) {
    const l = Math.sqrt(nx * nx + ny * ny);
    const t: [number, number, number] = [ny / l, -nx / l, 0];
    if (ny < 0) {
      t[0] = -t[0];
      t[1] = -t[1];
    }
    return { t, b: kreuz([nx, ny, nz], t) };
  }
  const l = Math.sqrt(nx * nx + nz * nz);
  const t: [number, number, number] = [nz / l, 0, -nx / l];
  return { t, b: kreuz([nx, ny, nz], t) };
}

function kreuz(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Behält den Teil mit a * u + b * v <= c. */
function schneide(p: Poly, a: number, b: number, c: number): Poly {
  const n = p.length / 2;
  const aus: Poly = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const u0 = p[i * 2]!;
    const v0 = p[i * 2 + 1]!;
    const u1 = p[j * 2]!;
    const v1 = p[j * 2 + 1]!;
    const d0 = a * u0 + b * v0 - c;
    const d1 = a * u1 + b * v1 - c;
    if (d0 <= 1e-7) aus.push(u0, v0);
    if ((d0 < -1e-7 && d1 > 1e-7) || (d0 > 1e-7 && d1 < -1e-7)) {
      const f = d0 / (d0 - d1);
      aus.push(u0 + (u1 - u0) * f, v0 + (v1 - v0) * f);
    }
  }
  return aus;
}

export function polyFlaeche(p: Poly): number {
  let a = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += p[i * 2]! * p[j * 2 + 1]! - p[j * 2]! * p[i * 2 + 1]!;
  }
  return a / 2;
}

/** Halbebenen eines Blocks in der Ebene eines Stücks. Null, wenn der Block die Ebene nicht schneidet. */
function schnittBild(ebenen: Float64Array, anzahl: number, s: Flaechenstueck, versatz: number): number[] | null {
  const linien: number[] = [];
  const d = s.d + versatz;
  for (let i = 0; i < anzahl; i++) {
    const nx = ebenen[i * 4]!;
    const ny = ebenen[i * 4 + 1]!;
    const nz = ebenen[i * 4 + 2]!;
    const a = nx * s.t[0] + ny * s.t[1] + nz * s.t[2];
    const b = nx * s.b[0] + ny * s.b[1] + nz * s.b[2];
    const c = ebenen[i * 4 + 3]! - (nx * s.n[0] + ny * s.n[1] + nz * s.n[2]) * d;
    const l = Math.sqrt(a * a + b * b);
    if (l < 1e-6) {
      if (c < 0) return null;
      continue;
    }
    linien.push(a / l, b / l, c / l);
  }
  return linien;
}

/** Zieht ein konvexes Gebiet ab und hängt die konvexen Reste an. */
function ziehAb(p: Poly, linien: number[], aus: Poly[]): void {
  const reste: Poly[] = [];
  let innen = p;
  for (let i = 0; i < linien.length; i += 3) {
    const a = linien[i]!;
    const b = linien[i + 1]!;
    const c = linien[i + 2]!;
    const aussen = schneide(innen, -a, -b, -c);
    if (aussen.length >= 6 && polyFlaeche(aussen) > FLAECHE_MIN) reste.push(aussen);
    innen = schneide(innen, a, b, c);
    if (innen.length < 6 || polyFlaeche(innen) <= FLAECHE_MIN) {
      aus.push(p);
      return;
    }
  }
  aus.push(...reste);
}

function teileRaster(p: Poly, groesse: number, aus: Poly[]): void {
  let stuecke = [p];
  for (const achse of [0, 1]) {
    const neu: Poly[] = [];
    for (const q of stuecke) {
      let min = Infinity;
      let max = -Infinity;
      for (let i = achse; i < q.length; i += 2) {
        min = Math.min(min, q[i]!);
        max = Math.max(max, q[i]!);
      }
      // Leicht überstehende Flächen bleiben ganz.
      if (max - min <= groesse * 1.25) {
        neu.push(q);
        continue;
      }
      let rest = q;
      for (let k = Math.floor(min / groesse) + 1; k * groesse < max - 0.5; k++) {
        const g = k * groesse;
        if (g - min < 0.5) continue;
        const links = achse === 0 ? schneide(rest, 1, 0, g) : schneide(rest, 0, 1, g);
        const rechts = achse === 0 ? schneide(rest, -1, 0, -g) : schneide(rest, 0, -1, -g);
        if (links.length >= 6 && polyFlaeche(links) > FLAECHE_MIN) neu.push(links);
        rest = rechts;
        if (rest.length < 6) break;
      }
      if (rest.length >= 6 && polyFlaeche(rest) > FLAECHE_MIN) neu.push(rest);
    }
    stuecke = neu;
  }
  aus.push(...stuecke);
}

export function baueFlaechen(karte: Karte): Flaechenstueck[] {
  const { bloecke, bilder } = karte;
  const stoffNr = new Map(ALLE_STOFFE.map((s, i) => [s as string, i]));
  const deckt = bilder.map((b) => b.sichtbar && !DURCHSICHTIG.has(b.seite) && !DURCHSICHTIG.has(b.oben));

  // Grobes Raster, um schnell die Blöcke in der Nähe zu finden.
  const ZELLE = 4;
  const raster = new Map<string, number[]>();
  bloecke.forEach((bl, i) => {
    if (!deckt[i]) return;
    const { min, max } = bl.form;
    for (let x = Math.floor((min[0] - 0.01) / ZELLE); x <= Math.floor((max[0] + 0.01) / ZELLE); x++) {
      for (let z = Math.floor((min[2] - 0.01) / ZELLE); z <= Math.floor((max[2] + 0.01) / ZELLE); z++) {
        const k = `${x},${z}`;
        const l = raster.get(k);
        if (l === undefined) raster.set(k, [i]);
        else l.push(i);
      }
    }
  });
  const inDerNaehe = (min: readonly number[], max: readonly number[]): number[] => {
    const gefunden = new Set<number>();
    for (let x = Math.floor((min[0]! - 0.01) / ZELLE); x <= Math.floor((max[0]! + 0.01) / ZELLE); x++) {
      for (let z = Math.floor((min[2]! - 0.01) / ZELLE); z <= Math.floor((max[2]! + 0.01) / ZELLE); z++) {
        for (const i of raster.get(`${x},${z}`) ?? []) gefunden.add(i);
      }
    }
    return [...gefunden].sort((a, b) => a - b);
  };

  const ergebnis: Flaechenstueck[] = [];
  bloecke.forEach((bl, i) => {
    const bild = bilder[i]!;
    if (!bild.sichtbar) return;
    const nachbarn = inDerNaehe(bl.form.min, bl.form.max);
    for (const f of bl.form.flaechen) {
      const { t, b } = achsen(f.nx, f.ny, f.nz);
      const stoff = f.ny > 0.7 ? bild.oben : f.ny < -0.7 ? bild.unten : bild.seite;
      const vorlage: Flaechenstueck = { block: i, stoff: stoffNr.get(stoff) ?? 0, ton: bild.ton, n: [f.nx, f.ny, f.nz], t, b, d: f.d, ecken: [] };
      const poly: Poly = [];
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < f.ecken.length; k += 3) {
        const x = f.ecken[k]!;
        const y = f.ecken[k + 1]!;
        const z = f.ecken[k + 2]!;
        poly.push(x * t[0] + y * t[1] + z * t[2], x * b[0] + y * b[1] + z * b[2]);
        [x, y, z].forEach((w, a) => {
          min[a] = Math.min(min[a]!, w);
          max[a] = Math.max(max[a]!, w);
        });
      }
      let stuecke: Poly[] = [poly];
      for (const j of nachbarn) {
        if (j === i || stuecke.length === 0) continue;
        const o = bloecke[j]!.form;
        if (o.min[0] > max[0]! + 0.004 || o.max[0] < min[0]! - 0.004 || o.min[1] > max[1]! + 0.004 || o.max[1] < min[1]! - 0.004 || o.min[2] > max[2]! + 0.004 || o.max[2] < min[2]! - 0.004) continue;
        // Liegt direkt davor ein anderer Block, ist die Fläche dort nicht zu sehen.
        let linien = schnittBild(o.ebenen, o.echteEbenen, vorlage, 0.003);
        // Zwei Blöcke mit derselben Außenfläche: Der frühere zeichnet sie.
        if (linien === null && j < i && deckt[i]) linien = schnittBild(o.ebenen, o.echteEbenen, vorlage, -0.003);
        if (linien === null) continue;
        const neu: Poly[] = [];
        for (const p of stuecke) ziehAb(p, linien, neu);
        stuecke = neu;
      }
      const geteilt: Poly[] = [];
      for (const p of stuecke) teileRaster(p, bild.fern ? FERN_GROESSE : STUECK_GROESSE, geteilt);
      for (const p of geteilt) ergebnis.push({ ...vorlage, ecken: p });
    }
  });
  schliesseKanten(ergebnis);
  return ergebnis;
}

/** Punkt eines Stücks in der Welt. */
export function ort(s: Flaechenstueck, u: number, v: number): [number, number, number] {
  return [s.n[0] * s.d + s.t[0] * u + s.b[0] * v, s.n[1] * s.d + s.t[1] * u + s.b[1] * v, s.n[2] * s.d + s.t[2] * u + s.b[2] * v];
}

/**
 * Stößt eine Ecke mitten auf die Kante eines Nachbarn, blitzen dort beim Zeichnen einzelne Bildpunkte durch.
 * Deshalb bekommt der Nachbar an dieser Stelle auch eine Ecke.
 */
function schliesseKanten(stuecke: Flaechenstueck[]): void {
  const ZELLE = 1;
  const FEIN = 1024;
  const punkte = new Map<string, [number, number, number]>();
  const zellen = new Map<string, [number, number, number][]>();
  for (const s of stuecke) {
    for (let i = 0; i < s.ecken.length; i += 2) {
      const p = ort(s, s.ecken[i]!, s.ecken[i + 1]!);
      const k = `${Math.round(p[0] * FEIN)},${Math.round(p[1] * FEIN)},${Math.round(p[2] * FEIN)}`;
      if (punkte.has(k)) continue;
      punkte.set(k, p);
      const z = `${Math.floor(p[0] / ZELLE)},${Math.floor(p[1] / ZELLE)},${Math.floor(p[2] / ZELLE)}`;
      const l = zellen.get(z);
      if (l === undefined) zellen.set(z, [p]);
      else l.push(p);
    }
  }
  for (const s of stuecke) {
    const n = s.ecken.length / 2;
    const neu: number[] = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const u0 = s.ecken[i * 2]!;
      const v0 = s.ecken[i * 2 + 1]!;
      const u1 = s.ecken[j * 2]!;
      const v1 = s.ecken[j * 2 + 1]!;
      neu.push(u0, v0);
      const a = ort(s, u0, v0);
      const e = ort(s, u1, v1);
      const dx = e[0] - a[0];
      const dy = e[1] - a[1];
      const dz = e[2] - a[2];
      const l2 = dx * dx + dy * dy + dz * dz;
      const l = Math.sqrt(l2);
      if (l < 0.01) continue;
      const dazwischen: number[] = [];
      const schritte = Math.ceil(l / (ZELLE * 0.5));
      const besucht = new Set<string>();
      for (let k = 0; k <= schritte; k++) {
        const f = k / schritte;
        const cx = Math.floor((a[0] + dx * f) / ZELLE);
        const cy = Math.floor((a[1] + dy * f) / ZELLE);
        const cz = Math.floor((a[2] + dz * f) / ZELLE);
        for (let ox = -1; ox <= 1; ox++) {
          for (let oy = -1; oy <= 1; oy++) {
            for (let oz = -1; oz <= 1; oz++) {
              const z = `${cx + ox},${cy + oy},${cz + oz}`;
              if (besucht.has(z)) continue;
              besucht.add(z);
              for (const p of zellen.get(z) ?? []) {
                const px = p[0] - a[0];
                const py = p[1] - a[1];
                const pz = p[2] - a[2];
                const t = (px * dx + py * dy + pz * dz) / l2;
                if (t * l < 0.002 || (1 - t) * l < 0.002) continue;
                const qx = px - dx * t;
                const qy = py - dy * t;
                const qz = pz - dz * t;
                if (qx * qx + qy * qy + qz * qz < 1e-6) dazwischen.push(t);
              }
            }
          }
        }
      }
      if (dazwischen.length === 0) continue;
      dazwischen.sort((x, y) => x - y);
      let letzte = -1;
      for (const t of dazwischen) {
        if ((t - letzte) * l < 0.002) continue;
        letzte = t;
        neu.push(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t);
      }
    }
    s.ecken = neu;
  }
}

/** Dreiecke eines konvexen Stücks als Eckennummern. `mitte` heißt: Nummer `anzahl` steht für den Mittelpunkt. */
export function dreiecke(s: Flaechenstueck): { index: number[]; mitte: [number, number] | null } {
  const n = s.ecken.length / 2;
  const e = s.ecken;
  // Ohne Ecken auf geraden Kanten reicht ein einfacher Fächer.
  let gerade = false;
  for (let i = 0; i < n && !gerade; i++) {
    const a = (i + n - 1) % n;
    const c = (i + 1) % n;
    const ux = e[i * 2]! - e[a * 2]!;
    const uy = e[i * 2 + 1]! - e[a * 2 + 1]!;
    const vx = e[c * 2]! - e[i * 2]!;
    const vy = e[c * 2 + 1]! - e[i * 2 + 1]!;
    if (Math.abs(ux * vy - uy * vx) < 1e-4 * Math.sqrt((ux * ux + uy * uy) * (vx * vx + vy * vy))) gerade = true;
  }
  const index: number[] = [];
  if (!gerade) {
    for (let i = 1; i + 1 < n; i++) index.push(0, i, i + 1);
    return { index, mitte: null };
  }
  let mu = 0;
  let mv = 0;
  for (let i = 0; i < n; i++) {
    mu += e[i * 2]!;
    mv += e[i * 2 + 1]!;
  }
  for (let i = 0; i < n; i++) index.push(n, i, (i + 1) % n);
  return { index, mitte: [mu / n, mv / n] };
}
