import { atan2 } from '../mathe/mathe.ts';

/** Eine Seitenfläche eines konvexen Körpers. Ecken gegen den Uhrzeigersinn, von außen gesehen. */
export interface Flaeche {
  /** Eckpunkte hintereinander: x, y, z, x, y, z, ... */
  ecken: number[];
  nx: number;
  ny: number;
  nz: number;
  /** Ebenengleichung: n * p = d, innen ist n * p < d. */
  d: number;
}

/**
 * Konvexer Körper, der Grundbaustein aller Karten. Innen liegt ein Punkt, wenn n * p <= d für alle Ebenen gilt.
 * Die ersten `echteEbenen` Ebenen sind sichtbare Flächen. Danach folgen Hilfsebenen, die nur beim Verschieben
 * eines achsenparallelen Kastens (Spieler, Kapsel) gebraucht werden, damit er an schrägen Kanten nicht zu früh anstößt.
 */
export interface Konvex {
  ebenen: Float64Array;
  anzahlEbenen: number;
  echteEbenen: number;
  flaechen: Flaeche[];
  min: [number, number, number];
  max: [number, number, number];
}

export type Punkt = readonly [number, number, number];

const EPS = 1e-5;

function fuegeEbeneHinzu(liste: number[][], nx: number, ny: number, nz: number, d: number): boolean {
  for (const e of liste) {
    if (Math.abs(e[0]! - nx) < 1e-4 && Math.abs(e[1]! - ny) < 1e-4 && Math.abs(e[2]! - nz) < 1e-4 && Math.abs(e[3]! - d) < 1e-3) return false;
  }
  // Beinahe achsenparallele Normalen glattziehen, damit Böden exakt eben sind.
  const n = [nx, ny, nz];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(n[i]!) < 1e-7) n[i] = 0;
    else if (Math.abs(Math.abs(n[i]!) - 1) < 1e-7) n[i] = Math.sign(n[i]!);
  }
  liste.push([n[0]!, n[1]!, n[2]!, d]);
  return true;
}

function stuetzWert(punkte: readonly Punkt[], nx: number, ny: number, nz: number): number {
  let d = -Infinity;
  for (const p of punkte) d = Math.max(d, p[0] * nx + p[1] * ny + p[2] * nz);
  return d;
}

/** Sortiert die Punkte einer Ebene gegen den Uhrzeigersinn (von außen) und entfernt Punkte auf geraden Kanten. */
function ordneEcken(punkte: Punkt[], nx: number, ny: number, nz: number): number[] {
  let mx = 0;
  let my = 0;
  let mz = 0;
  for (const p of punkte) {
    mx += p[0];
    my += p[1];
    mz += p[2];
  }
  mx /= punkte.length;
  my /= punkte.length;
  mz /= punkte.length;
  // Zwei Achsen in der Ebene: u, v mit u x v = n.
  let ux: number;
  let uy: number;
  let uz: number;
  if (Math.abs(ny) > 0.9) {
    ux = 1;
    uy = 0;
    uz = 0;
  } else {
    ux = nz;
    uy = 0;
    uz = -nx;
  }
  const punktN = ux * nx + uy * ny + uz * nz;
  ux -= nx * punktN;
  uy -= ny * punktN;
  uz -= nz * punktN;
  const l = Math.sqrt(ux * ux + uy * uy + uz * uz);
  ux /= l;
  uy /= l;
  uz /= l;
  const vx = ny * uz - nz * uy;
  const vy = nz * ux - nx * uz;
  const vz = nx * uy - ny * ux;
  const mitWinkel = punkte.map((p) => {
    const dx = p[0] - mx;
    const dy = p[1] - my;
    const dz = p[2] - mz;
    return { p, w: atan2(dx * vx + dy * vy + dz * vz, dx * ux + dy * uy + dz * uz) };
  });
  mitWinkel.sort((a, b) => a.w - b.w);
  const reihe = mitWinkel.map((e) => e.p);
  const ergebnis: number[] = [];
  const n = reihe.length;
  for (let i = 0; i < n; i++) {
    const a = reihe[(i + n - 1) % n]!;
    const b = reihe[i]!;
    const c = reihe[(i + 1) % n]!;
    const e1x = b[0] - a[0];
    const e1y = b[1] - a[1];
    const e1z = b[2] - a[2];
    const e2x = c[0] - b[0];
    const e2y = c[1] - b[1];
    const e2z = c[2] - b[2];
    const kx = e1y * e2z - e1z * e2y;
    const ky = e1z * e2x - e1x * e2z;
    const kz = e1x * e2y - e1y * e2x;
    if (kx * kx + ky * ky + kz * kz > 1e-12) ergebnis.push(b[0], b[1], b[2]);
  }
  return ergebnis;
}

/** Baut den konvexen Körper, der alle Punkte umschließt. Für die kleinen Punktmengen der Karten reicht das direkte Verfahren. */
export function konvexAusPunkten(eingabe: readonly Punkt[]): Konvex {
  const punkte: Punkt[] = [];
  for (const p of eingabe) {
    if (!punkte.some((q) => Math.abs(p[0] - q[0]) < EPS && Math.abs(p[1] - q[1]) < EPS && Math.abs(p[2] - q[2]) < EPS)) punkte.push(p);
  }
  if (punkte.length < 4) throw new Error('Ein konvexer Körper braucht mindestens vier verschiedene Punkte.');
  const ebenen: number[][] = [];
  const n = punkte.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      for (let k = j + 1; k < n; k++) {
        const a = punkte[i]!;
        const b = punkte[j]!;
        const c = punkte[k]!;
        const e1x = b[0] - a[0];
        const e1y = b[1] - a[1];
        const e1z = b[2] - a[2];
        const e2x = c[0] - a[0];
        const e2y = c[1] - a[1];
        const e2z = c[2] - a[2];
        let nx = e1y * e2z - e1z * e2y;
        let ny = e1z * e2x - e1x * e2z;
        let nz = e1x * e2y - e1y * e2x;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (l < 1e-7) continue;
        nx /= l;
        ny /= l;
        nz /= l;
        const d = nx * a[0] + ny * a[1] + nz * a[2];
        let vorne = false;
        let hinten = false;
        for (const p of punkte) {
          const s = nx * p[0] + ny * p[1] + nz * p[2] - d;
          if (s > EPS) vorne = true;
          else if (s < -EPS) hinten = true;
          if (vorne && hinten) break;
        }
        if (vorne === hinten) continue;
        if (vorne) fuegeEbeneHinzu(ebenen, -nx, -ny, -nz, -d);
        else fuegeEbeneHinzu(ebenen, nx, ny, nz, d);
      }
    }
  }
  if (ebenen.length < 4) throw new Error('Die Punkte liegen in einer Ebene und bilden keinen Körper.');

  const flaechen: Flaeche[] = ebenen.map(([nx, ny, nz, d]) => {
    const drauf = punkte.filter((p) => Math.abs(nx! * p[0] + ny! * p[1] + nz! * p[2] - d!) < 1e-4);
    return { ecken: ordneEcken(drauf, nx!, ny!, nz!), nx: nx!, ny: ny!, nz: nz!, d: d! };
  });
  const echteEbenen = ebenen.length;

  // Hilfsebenen: die sechs Achsenrichtungen und alle Kreuzprodukte aus Kanten und Achsen, die den Körper stützen.
  const achsen: Punkt[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (const a of achsen) {
    fuegeEbeneHinzu(ebenen, a[0], a[1], a[2], stuetzWert(punkte, a[0], a[1], a[2]));
    fuegeEbeneHinzu(ebenen, -a[0], -a[1], -a[2], stuetzWert(punkte, -a[0], -a[1], -a[2]));
  }
  for (const f of flaechen) {
    const m = f.ecken.length / 3;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      const px = f.ecken[i * 3]!;
      const py = f.ecken[i * 3 + 1]!;
      const pz = f.ecken[i * 3 + 2]!;
      const ex = f.ecken[j * 3]! - px;
      const ey = f.ecken[j * 3 + 1]! - py;
      const ez = f.ecken[j * 3 + 2]! - pz;
      for (const a of achsen) {
        let nx = ey * a[2] - ez * a[1];
        let ny = ez * a[0] - ex * a[2];
        let nz = ex * a[1] - ey * a[0];
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (l < 1e-6) continue;
        nx /= l;
        ny /= l;
        nz /= l;
        for (let vz = 0; vz < 2; vz++) {
          const d = nx * px + ny * py + nz * pz;
          if (stuetzWert(punkte, nx, ny, nz) <= d + EPS) fuegeEbeneHinzu(ebenen, nx, ny, nz, d);
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
      }
    }
  }

  const daten = new Float64Array(ebenen.length * 4);
  ebenen.forEach((e, i) => daten.set(e, i * 4));
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of punkte) {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i]!, p[i]!);
      max[i] = Math.max(max[i]!, p[i]!);
    }
  }
  return { ebenen: daten, anzahlEbenen: ebenen.length, echteEbenen, flaechen, min, max };
}

/** Achsenparalleler Quader, der häufigste Baustein. Schneller als der allgemeine Weg. */
export function konvexQuader(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Konvex {
  const ax = Math.min(x0, x1);
  const bx = Math.max(x0, x1);
  const ay = Math.min(y0, y1);
  const by = Math.max(y0, y1);
  const az = Math.min(z0, z1);
  const bz = Math.max(z0, z1);
  if (bx - ax < 1e-4 || by - ay < 1e-4 || bz - az < 1e-4) throw new Error(`Quader ohne Ausdehnung: ${ax},${ay},${az} bis ${bx},${by},${bz}`);
  const f = (nx: number, ny: number, nz: number, d: number, ...ecken: number[]): Flaeche => ({ ecken, nx, ny, nz, d });
  const flaechen: Flaeche[] = [
    f(1, 0, 0, bx, bx, ay, bz, bx, ay, az, bx, by, az, bx, by, bz),
    f(-1, 0, 0, -ax, ax, ay, az, ax, ay, bz, ax, by, bz, ax, by, az),
    f(0, 1, 0, by, ax, by, bz, bx, by, bz, bx, by, az, ax, by, az),
    f(0, -1, 0, -ay, ax, ay, az, bx, ay, az, bx, ay, bz, ax, ay, bz),
    f(0, 0, 1, bz, ax, ay, bz, bx, ay, bz, bx, by, bz, ax, by, bz),
    f(0, 0, -1, -az, bx, ay, az, ax, ay, az, ax, by, az, bx, by, az),
  ];
  const ebenen = new Float64Array(24);
  flaechen.forEach((e, i) => ebenen.set([e.nx, e.ny, e.nz, e.d], i * 4));
  return { ebenen, anzahlEbenen: 6, echteEbenen: 6, flaechen, min: [ax, ay, az], max: [bx, by, bz] };
}
