import { klemme, mix } from '../mathe/mathe.ts';

/** Wie man von einer Fläche in die nächste kommt. */
export const GANG_GEHEN = 0;
export const GANG_SPRUNG = 1;
export const GANG_FALL = 2;
export const GANG_LEITER = 3;

/** Begehbares Rechteck. Jeder Punkt darin ist ein gültiger Fußpunkt. */
export interface NavFlaeche {
  nr: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** Bodenhöhe an den Ecken (x0,z0), (x1,z0), (x0,z1), (x1,z1). */
  y: [number, number, number, number];
  /** Nur geduckt begehbar. */
  geduckt: boolean;
  /** Nummer des benannten Bereichs auf der Karte oder -1. */
  zone: number;
  gaenge: NavGang[];
}

export interface NavGang {
  von: number;
  nach: number;
  art: number;
  /** Schwelle zwischen den Flächen: von (ax, az) bis (bx, bz). */
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** Höhenunterschied, positiv nach oben. */
  hoehe: number;
  /** Nummer der Leiter oder -1. */
  leiter: number;
}

/** Gespeicherte Form: kurze Zahlenreihen statt benannter Felder. */
export interface NavDatei {
  summe: number;
  flaechen: number[][];
  gaenge: number[][];
  /** Welche Flächen einander sehen können, als Dreiecksmatrix in Base64. */
  sicht: string;
}

export interface WegPunkt {
  x: number;
  y: number;
  z: number;
  art: number;
  hoehe: number;
  leiter: number;
  flaeche: number;
}

/** Aufschlag in Metern, damit Springen und Klettern nur gewählt werden, wenn es sich lohnt. */
const AUFSCHLAG = [0, 3.5, 1, 4];

export class NavNetz {
  readonly flaechen: NavFlaeche[];
  private readonly raster = new Map<number, number[]>();
  private readonly sichtBits: Uint8Array;
  // Arbeitsspeicher der Suche. Die Suchnummer spart das Leeren.
  private readonly kosten: Float64Array;
  private readonly herkunft: (NavGang | null)[];
  private readonly px: Float64Array;
  private readonly pz: Float64Array;
  private readonly stempel: Int32Array;
  private readonly zu: Int32Array;
  private suche = 0;

  constructor(d: NavDatei) {
    this.flaechen = d.flaechen.map((f, nr) => ({
      nr,
      x0: f[0]!,
      z0: f[1]!,
      x1: f[2]!,
      z1: f[3]!,
      y: [f[4]!, f[5]!, f[6]!, f[7]!],
      geduckt: f[8] === 1,
      zone: f[9]!,
      gaenge: [],
    }));
    for (const g of d.gaenge) {
      const gang: NavGang = { von: g[0]!, nach: g[1]!, art: g[2]!, ax: g[3]!, az: g[4]!, bx: g[5]!, bz: g[6]!, hoehe: g[7]!, leiter: g[8]! };
      this.flaechen[gang.von]!.gaenge.push(gang);
    }
    for (const f of this.flaechen) {
      for (let ix = Math.floor(f.x0 / ZELLE); ix <= Math.floor(f.x1 / ZELLE); ix++) {
        for (let iz = Math.floor(f.z0 / ZELLE); iz <= Math.floor(f.z1 / ZELLE); iz++) {
          const k = schluessel(ix, iz);
          const l = this.raster.get(k);
          if (l === undefined) this.raster.set(k, [f.nr]);
          else l.push(f.nr);
        }
      }
    }
    this.sichtBits = vonBase64(d.sicht);
    const n = this.flaechen.length;
    this.kosten = new Float64Array(n);
    this.px = new Float64Array(n);
    this.pz = new Float64Array(n);
    this.herkunft = new Array<NavGang | null>(n).fill(null);
    this.stempel = new Int32Array(n);
    this.zu = new Int32Array(n);
  }

  /** Können sich zwei Spieler auf diesen Flächen grundsätzlich sehen? */
  sichtbar(a: number, b: number): boolean {
    if (a === b) return true;
    const i = Math.max(a, b);
    const bit = (i * (i - 1)) / 2 + Math.min(a, b);
    return ((this.sichtBits[bit >> 3]! >> (bit & 7)) & 1) === 1;
  }

  /** Fläche unter einem Punkt, sonst die nächste in der Umgebung. -1, wenn dort gar nichts ist. */
  flaecheBei(x: number, y: number, z: number): number {
    let beste = -1;
    let besterWert = 9;
    const ix = Math.floor(x / ZELLE);
    const iz = Math.floor(z / ZELLE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const l = this.raster.get(schluessel(ix + dx, iz + dz));
        if (l === undefined) continue;
        for (const nr of l) {
          const f = this.flaechen[nr]!;
          const nx = klemme(x, f.x0, f.x1);
          const nz = klemme(z, f.z0, f.z1);
          const h = hoeheAuf(f, nx, nz) - y;
          // Etwas darunter (im Sprung) ist in Ordnung, darüber kaum.
          const senkrecht = h > 0.5 ? h * 4 : Math.max(0, -h - 0.3) * 1.2;
          const wert = Math.sqrt((nx - x) * (nx - x) + (nz - z) * (nz - z)) * 1.5 + senkrecht;
          if (wert < besterWert) {
            besterWert = wert;
            beste = nr;
          }
        }
      }
    }
    return beste;
  }

  hoehe(nr: number, x: number, z: number): number {
    return hoeheAuf(this.flaechen[nr]!, x, z);
  }

  mitte(nr: number): { x: number; y: number; z: number } {
    const f = this.flaechen[nr]!;
    const x = (f.x0 + f.x1) / 2;
    const z = (f.z0 + f.z1) / 2;
    return { x, y: hoeheAuf(f, x, z), z };
  }

  /**
   * Kürzester Weg über die Flächen (A*). `aufpreis` verteuert einzelne Flächen, etwa weil dort Gefahr droht.
   * Gibt die Übergänge in Reihenfolge zurück oder null, wenn es keinen Weg gibt.
   */
  suchePfad(von: number, nach: number, vx: number, vz: number, zx: number, zz: number, aufpreis?: (flaeche: number) => number): NavGang[] | null {
    if (von < 0 || nach < 0) return null;
    const ziel = this.rechne(von, vx, vz, nach, zx, zz, Infinity, aufpreis);
    if (!ziel) return null;
    const pfad: NavGang[] = [];
    let hier = nach;
    while (hier !== von) {
      const g = this.herkunft[hier]!;
      pfad.push(g);
      hier = g.von;
    }
    return pfad.reverse();
  }

  /** Weglänge in Metern von einem Punkt zu allen Flächen, höchstens bis `grenze`. Nicht erreichte Flächen: Infinity. */
  entfernungen(von: number, vx: number, vz: number, grenze = Infinity): Float64Array {
    const aus = new Float64Array(this.flaechen.length).fill(Infinity);
    if (von < 0) return aus;
    this.rechne(von, vx, vz, -1, 0, 0, grenze);
    for (let i = 0; i < aus.length; i++) if (this.stempel[i] === this.suche && this.zu[i] === this.suche) aus[i] = this.kosten[i]!;
    return aus;
  }

  private rechne(von: number, vx: number, vz: number, nach: number, zx: number, zz: number, grenze: number, aufpreis?: (flaeche: number) => number): boolean {
    this.suche++;
    const s = this.suche;
    haufen.length = 0;
    haufenWert.length = 0;
    this.kosten[von] = 0;
    this.px[von] = vx;
    this.pz[von] = vz;
    this.stempel[von] = s;
    lege(von, 0);
    while (haufen.length > 0) {
      const nr = nimm();
      if (this.zu[nr] === s) continue;
      this.zu[nr] = s;
      if (nr === nach) return true;
      const x = this.px[nr]!;
      const z = this.pz[nr]!;
      const k = this.kosten[nr]!;
      if (k > grenze) return false;
      for (const g of this.flaechen[nr]!.gaenge) {
        if (this.zu[g.nach] === s) continue;
        // Durch die Schwelle dort, wo der gerade Weg zum Ziel sie kreuzt oder ihr am nächsten kommt.
        const t = nach >= 0 ? schwellenPunkt(g, x, z, zx, zz) : naechsterAuf(g, x, z);
        const qx = mix(g.ax, g.bx, t);
        const qz = mix(g.az, g.bz, t);
        const dx = qx - x;
        const dz = qz - z;
        const senkrecht = g.art === GANG_LEITER ? Math.abs(g.hoehe) * 1.9 : 0;
        let neu = k + Math.sqrt(dx * dx + dz * dz) + senkrecht + AUFSCHLAG[g.art]!;
        const f = this.flaechen[g.nach]!;
        if (f.geduckt) neu += 1 + (f.x1 - f.x0 + f.z1 - f.z0) * 0.7;
        if (aufpreis !== undefined) neu += aufpreis(g.nach);
        if (this.stempel[g.nach] === s && this.kosten[g.nach]! <= neu) continue;
        this.stempel[g.nach] = s;
        this.kosten[g.nach] = neu;
        this.px[g.nach] = qx;
        this.pz[g.nach] = qz;
        this.herkunft[g.nach] = g;
        lege(g.nach, neu + (nach >= 0 ? Math.sqrt((zx - qx) * (zx - qx) + (zz - qz) * (zz - qz)) : 0));
      }
    }
    return false;
  }

  /** Zieht den Pfad zu möglichst geraden Strecken zusammen. Der letzte Punkt ist das Ziel. */
  glaette(pfad: readonly NavGang[], vx: number, vz: number, zx: number, zz: number, zielFlaeche: number): WegPunkt[] {
    const aus: WegPunkt[] = [];
    let ab = 0;
    let x = vx;
    let z = vz;
    for (let i = 0; i <= pfad.length; i++) {
      const g = pfad[i];
      if (g !== undefined && g.art === GANG_GEHEN) continue;
      // Vor Sprung, Fall und Leiter endet ein gerades Stück genau an der Schwelle.
      let ex = zx;
      let ez = zz;
      if (g !== undefined) {
        const t = naechsterAuf(g, x, z);
        ex = mix(g.ax, g.bx, t);
        ez = mix(g.az, g.bz, t);
      }
      this.trichter(pfad, ab, i, x, z, ex, ez, aus);
      const flaeche = g === undefined ? zielFlaeche : g.von;
      aus.push({ x: ex, y: this.hoehe(flaeche, ex, ez), z: ez, art: g === undefined ? GANG_GEHEN : g.art, hoehe: g === undefined ? 0 : g.hoehe, leiter: g === undefined ? -1 : g.leiter, flaeche });
      x = ex;
      z = ez;
      ab = i + 1;
    }
    return aus;
  }

  private trichter(pfad: readonly NavGang[], von: number, bis: number, sx: number, sz: number, ex: number, ez: number, aus: WegPunkt[]): void {
    let ax = sx;
    let az = sz;
    let lx = sx;
    let lz = sz;
    let rx = sx;
    let rz = sz;
    let li = von;
    let ri = von;
    for (let i = von; i <= bis; i++) {
      let nlx = ex;
      let nlz = ez;
      let nrx = ex;
      let nrz = ez;
      if (i < bis) {
        const g = pfad[i]!;
        // Welche Seite links liegt, folgt aus der Gehrichtung.
        const f = this.flaechen[g.von]!;
        const nach = this.flaechen[g.nach]!;
        const rxn = (nach.x0 + nach.x1 - f.x0 - f.x1) / 2;
        const rzn = (nach.z0 + nach.z1 - f.z0 - f.z1) / 2;
        const laengsX = g.az === g.bz;
        const vorx = laengsX ? 0 : Math.sign(rxn) || 1;
        const vorz = laengsX ? Math.sign(rzn) || 1 : 0;
        const kreuz = vorx * (g.bz - g.az) - vorz * (g.bx - g.ax);
        if (kreuz >= 0) {
          nrx = g.ax;
          nrz = g.az;
          nlx = g.bx;
          nlz = g.bz;
        } else {
          nrx = g.bx;
          nrz = g.bz;
          nlx = g.ax;
          nlz = g.az;
        }
      }
      if (flaeche2(ax, az, rx, rz, nrx, nrz) >= 0) {
        if ((ax === rx && az === rz) || flaeche2(ax, az, lx, lz, nrx, nrz) < 0) {
          rx = nrx;
          rz = nrz;
          ri = i;
        } else {
          if (li >= bis) return;
          aus.push(this.wegpunkt(pfad[li]!, lx, lz));
          ax = lx;
          az = lz;
          i = li;
          rx = ax;
          rz = az;
          ri = i;
          continue;
        }
      }
      if (flaeche2(ax, az, lx, lz, nlx, nlz) <= 0) {
        if ((ax === lx && az === lz) || flaeche2(ax, az, rx, rz, nlx, nlz) > 0) {
          lx = nlx;
          lz = nlz;
          li = i;
        } else {
          if (ri >= bis) return;
          aus.push(this.wegpunkt(pfad[ri]!, rx, rz));
          ax = rx;
          az = rz;
          i = ri;
          lx = ax;
          lz = az;
          li = i;
        }
      }
    }
  }

  private wegpunkt(g: NavGang, x: number, z: number): WegPunkt {
    return { x, y: this.hoehe(g.nach, x, z), z, art: GANG_GEHEN, hoehe: 0, leiter: -1, flaeche: g.nach };
  }
}

/** Vorzeichen: positiv, wenn c links von a→b liegt (x nach rechts, z nach unten gesehen). */
function flaeche2(ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number {
  return (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
}

const ZELLE = 4;
const schluessel = (ix: number, iz: number): number => (ix + 2048) * 4096 + iz + 2048;

export function hoeheAuf(f: NavFlaeche, x: number, z: number): number {
  const u = f.x1 > f.x0 ? klemme((x - f.x0) / (f.x1 - f.x0), 0, 1) : 0;
  const v = f.z1 > f.z0 ? klemme((z - f.z0) / (f.z1 - f.z0), 0, 1) : 0;
  return mix(mix(f.y[0], f.y[1], u), mix(f.y[2], f.y[3], u), v);
}

function naechsterAuf(g: NavGang, x: number, z: number): number {
  const dx = g.bx - g.ax;
  const dz = g.bz - g.az;
  const l = dx * dx + dz * dz;
  return l < 1e-9 ? 0 : klemme(((x - g.ax) * dx + (z - g.az) * dz) / l, 0, 1);
}

function schwellenPunkt(g: NavGang, x: number, z: number, zx: number, zz: number): number {
  const dx = g.bx - g.ax;
  const dz = g.bz - g.az;
  if (Math.abs(dx) > Math.abs(dz)) {
    const tief = zz - z;
    if (Math.abs(tief) < 1e-6) return naechsterAuf(g, x, z);
    const t = (g.az - z) / tief;
    if (t < 0 || t > 1) return naechsterAuf(g, x, z);
    return klemme((x + (zx - x) * t - g.ax) / dx, 0, 1);
  }
  if (Math.abs(dz) < 1e-9) return 0;
  const tief = zx - x;
  if (Math.abs(tief) < 1e-6) return naechsterAuf(g, x, z);
  const t = (g.ax - x) / tief;
  if (t < 0 || t > 1) return naechsterAuf(g, x, z);
  return klemme((z + (zz - z) * t - g.az) / dz, 0, 1);
}

// Vorrangwarteschlange der Suche, einmal für alle Netze: Suchen laufen nie gleichzeitig.
const haufen: number[] = [];
const haufenWert: number[] = [];
function lege(nr: number, wert: number): void {
  let i = haufen.length;
  haufen.push(nr);
  haufenWert.push(wert);
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (haufenWert[p]! <= wert) break;
    haufen[i] = haufen[p]!;
    haufenWert[i] = haufenWert[p]!;
    i = p;
  }
  haufen[i] = nr;
  haufenWert[i] = wert;
}
function nimm(): number {
  const oben = haufen[0]!;
  const nr = haufen.pop()!;
  const wert = haufenWert.pop()!;
  const n = haufen.length;
  if (n > 0) {
    let i = 0;
    for (;;) {
      let k = 2 * i + 1;
      if (k >= n) break;
      if (k + 1 < n && haufenWert[k + 1]! < haufenWert[k]!) k++;
      if (haufenWert[k]! >= wert) break;
      haufen[i] = haufen[k]!;
      haufenWert[i] = haufenWert[k]!;
      i = k;
    }
    haufen[i] = nr;
    haufenWert[i] = wert;
  }
  return oben;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function nachBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i]! << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    s += ALPHABET[(n >> 18) & 63]! + ALPHABET[(n >> 12) & 63]! + ALPHABET[(n >> 6) & 63]! + ALPHABET[n & 63]!;
  }
  return s;
}
export function vonBase64(s: string): Uint8Array {
  const b = new Uint8Array((s.length / 4) * 3);
  for (let i = 0, k = 0; i < s.length; i += 4, k += 3) {
    const n = (ALPHABET.indexOf(s[i]!) << 18) | (ALPHABET.indexOf(s[i + 1]!) << 12) | (ALPHABET.indexOf(s[i + 2]!) << 6) | ALPHABET.indexOf(s[i + 3]!);
    b[k] = (n >> 16) & 255;
    b[k + 1] = (n >> 8) & 255;
    b[k + 2] = n & 255;
  }
  return b;
}
