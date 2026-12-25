import { farbeLinear } from '../../shared/karten/bau.ts';
import { DURCHSICHTIG, baueFlaechen, ort, polyFlaeche, type Flaechenstueck } from '../../shared/karten/flaechen.ts';
import type { Karte, Lampe } from '../../shared/karten/karte.ts';
import { ALLE_STOFFE, stoffArt } from '../../shared/karten/stoffe.ts';
import { Blockwelt, MASKE_ALLES, leereTreffer, neuerTreffer, type Block } from '../../shared/welt/kollision.ts';

/**
 * Platz eines Stücks im Lichtbild, ohne Rand. Die äußeren Lichtpixel liegen genau auf den Kanten des Stücks:
 * So rechnen Nachbarstücke dort mit denselben Punkten und es entsteht keine sichtbare Naht.
 */
export interface Platz {
  x: number;
  y: number;
  w: number;
  h: number;
  u0: number;
  v0: number;
  /** Lichtpixel je Meter: Pixel x liegt bei u0 + x / dichteU. */
  dichteU: number;
  dichteV: number;
}

const RAND = 1;

/** Anteil der Lichtpixel für Kulisse in der Ferne. */
const FERN_DICHTE = 0.04;

/** Alles, was fürs Backen gebraucht wird. Jeder Faden baut sich dieselbe Szene selbst. */
export class Szene {
  readonly karte: Karte;
  readonly stuecke: Flaechenstueck[];
  readonly plaetze: Platz[] = [];
  breite = 1024;
  hoehe = 0;
  /** Lichtdichte Blöcke. */
  private readonly dicht: Blockwelt;
  /** Gitter und Laub lassen einen Teil durch. */
  private readonly locker: Blockwelt | null;
  private readonly lockerDurch: number[] = [];
  private readonly dichtUrsprung: number[] = [];
  private readonly jeFlaeche = new Map<number, number[]>();
  readonly stoffFarbe: [number, number, number][];
  private readonly t = neuerTreffer();

  constructor(karte: Karte, dichte: number) {
    this.karte = karte;
    const dicht: Block[] = [];
    const locker: Block[] = [];
    karte.bloecke.forEach((b, i) => {
      const bild = karte.bilder[i]!;
      if (!bild.sichtbar || b.maske === 0) return;
      const roh: Block = { form: b.form, material: i, maske: MASKE_ALLES, glas: -1 };
      if (!DURCHSICHTIG.has(bild.seite) && !DURCHSICHTIG.has(bild.oben)) {
        dicht.push(roh);
        this.dichtUrsprung.push(i);
      } else if (bild.seite !== 'glas') {
        locker.push(roh);
        this.lockerDurch.push(bild.seite === 'laub' ? 0.35 : bild.seite === 'wasser' ? 0.2 : 0.6);
      }
    });
    this.dicht = new Blockwelt(dicht);
    this.locker = locker.length > 0 ? new Blockwelt(locker) : null;
    this.stuecke = this.nurSichtbare(baueFlaechen(karte));
    this.stoffFarbe = ALLE_STOFFE.map((s) => farbeLinear(stoffArt(s).farbe));
    this.packe(dichte);
    this.stuecke.forEach((s, i) => {
      const k = this.schluessel(s.block, s.n);
      const l = this.jeFlaeche.get(k);
      if (l === undefined) this.jeFlaeche.set(k, [i]);
      else l.push(i);
    });
  }

  /** Normale für die Beleuchtung: auf runden Körpern weich, sonst die der Fläche. */
  normale(s: Flaechenstueck, x: number, y: number, z: number, aus: Float64Array): void {
    const rund = this.karte.bilder[s.block]!.rund;
    aus[0] = s.n[0];
    aus[1] = s.n[1];
    aus[2] = s.n[2];
    if (rund === null || Math.abs(s.n[rund.achse]) > 0.5) return;
    const d = [x - rund.mitte[0], y - rund.mitte[1], z - rund.mitte[2]];
    d[rund.achse] = 0;
    const l = Math.sqrt(d[0]! * d[0]! + d[1]! * d[1]! + d[2]! * d[2]!);
    if (l < 1e-6) return;
    for (let i = 0; i < 3; i++) aus[i] = d[i]! / l;
  }

  /**
   * Freie Außenkanten der ganzen Blockfläche als Schranken u0, v0, u1, v1. Dort bekommt die Fläche im Bild eine
   * gebrochene Kante. Seiten, die an etwas anstoßen oder bündig weitergehen, liegen im Unendlichen.
   */
  kanten(s: Flaechenstueck): [number, number, number, number] {
    const WEIT = 1e4;
    const aus: [number, number, number, number] = [-WEIT, -WEIT, WEIT, WEIT];
    if (this.karte.bilder[s.block]!.rund !== null) return aus;
    const f = this.karte.bloecke[s.block]!.form.flaechen[this.schluessel(s.block, s.n) & 255]!;
    if (f.ecken.length !== 12) return aus;
    const uv: [number, number][] = [];
    for (let i = 0; i < 12; i += 3) {
      const x = f.ecken[i]!;
      const y = f.ecken[i + 1]!;
      const z = f.ecken[i + 2]!;
      uv.push([x * s.t[0] + y * s.t[1] + z * s.t[2], x * s.b[0] + y * s.b[1] + z * s.b[2]]);
    }
    const u0 = Math.min(...uv.map((p) => p[0]));
    const u1 = Math.max(...uv.map((p) => p[0]));
    const v0 = Math.min(...uv.map((p) => p[1]));
    const v1 = Math.max(...uv.map((p) => p[1]));
    if (u1 - u0 < 0.02 || v1 - v0 < 0.02) return aus;
    const eckig = uv.every((p) => (p[0] - u0 < 1e-3 || u1 - p[0] < 1e-3) && (p[1] - v0 < 1e-3 || v1 - p[1] < 1e-3));
    if (!eckig) return aus;
    const luft = 0.02;
    const frei = (u: number, v: number): boolean => {
      for (const h of [luft, -luft]) {
        const p = ort(s, u, v);
        if (this.dicht.ueberlappung(p[0] + s.n[0] * h, p[1] + s.n[1] * h, p[2] + s.n[2] * h, 0.004, 0.004, 0.004, MASKE_ALLES, null) >= 0) return false;
      }
      return true;
    };
    const pruefe = (stelle: (t: number) => [number, number]): boolean => {
      let zahl = 0;
      for (let i = 0; i < 7; i++) if (frei(...stelle((i + 0.5) / 7))) zahl++;
      return zahl >= 5;
    };
    if (pruefe((t) => [u0 - luft, v0 + (v1 - v0) * t])) aus[0] = u0;
    if (pruefe((t) => [u0 + (u1 - u0) * t, v0 - luft])) aus[1] = v0;
    if (pruefe((t) => [u1 + luft, v0 + (v1 - v0) * t])) aus[2] = u1;
    if (pruefe((t) => [u0 + (u1 - u0) * t, v1 + luft])) aus[3] = v1;
    return aus;
  }

  schluessel(block: number, n: readonly [number, number, number]): number {
    const f = this.karte.bloecke[block]!.form.flaechen;
    let beste = 0;
    let wert = -2;
    for (let i = 0; i < f.length; i++) {
      const d = f[i]!.nx * n[0] + f[i]!.ny * n[1] + f[i]!.nz * n[2];
      if (d > wert) {
        wert = d;
        beste = i;
      }
    }
    return block * 256 + beste;
  }

  /** Flutet die Luft von den Startpunkten aus. Was nur von außen zu sehen wäre, wird nie gezeichnet. */
  private nurSichtbare(alle: Flaechenstueck[]): Flaechenstueck[] {
    const k = this.karte;
    const Z = 0.5;
    const min = k.grenzen.min.map((x) => Math.floor(x / Z) - 2);
    const max = k.grenzen.max.map((x) => Math.ceil(x / Z) + 2);
    const nx = max[0]! - min[0]! + 1;
    const ny = max[1]! - min[1]! + 1;
    const nz = max[2]! - min[2]! + 1;
    // 0 unbekannt, 1 erreicht, 2 fest
    const feld = new Uint8Array(nx * ny * nz);
    const stapel: number[] = [];
    const frei = (x: number, y: number, z: number): boolean => this.dicht.ueberlappung((x + min[0]! + 0.5) * Z, (y + min[1]! + 0.5) * Z, (z + min[2]! + 0.5) * Z, 0.02, 0.02, 0.02, MASKE_ALLES, null) < 0;
    const betritt = (x: number, y: number, z: number): void => {
      if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return;
      const i = (y * nz + z) * nx + x;
      if (feld[i] !== 0) return;
      feld[i] = frei(x, y, z) ? 1 : 2;
      if (feld[i] === 1) stapel.push(i);
    };
    const zelle = (p: readonly number[]): void => betritt(Math.floor(p[0]! / Z) - min[0]!, Math.floor(p[1]! / Z) - min[1]!, Math.floor(p[2]! / Z) - min[2]!);
    for (const s of k.starts) zelle([s.pos[0], s.pos[1] + 1, s.pos[2]]);
    for (const l of k.lampen) zelle([l.pos[0] + l.richtung[0] * 0.5, l.pos[1] + l.richtung[1] * 0.5, l.pos[2] + l.richtung[2] * 0.5]);
    while (stapel.length > 0) {
      const i = stapel.pop()!;
      const x = i % nx;
      const z = Math.floor(i / nx) % nz;
      const y = Math.floor(i / (nx * nz));
      betritt(x - 1, y, z);
      betritt(x + 1, y, z);
      betritt(x, y - 1, z);
      betritt(x, y + 1, z);
      betritt(x, y, z - 1);
      betritt(x, y, z + 1);
    }
    const erreicht = (p: readonly number[]): boolean => {
      const x = Math.floor(p[0]! / Z) - min[0]!;
      const y = Math.floor(p[1]! / Z) - min[1]!;
      const z = Math.floor(p[2]! / Z) - min[2]!;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const xx = x + a;
            const yy = y + b;
            const zz = z + c;
            if (xx < 0 || yy < 0 || zz < 0 || xx >= nx || yy >= ny || zz >= nz) continue;
            if (feld[(yy * nz + zz) * nx + xx] !== 1) continue;
            const w = [(xx + min[0]! + 0.5) * Z, (yy + min[1]! + 0.5) * Z, (zz + min[2]! + 0.5) * Z];
            if (this.dicht.streckeFrei(p[0]!, p[1]!, p[2]!, w[0]!, w[1]!, w[2]!, MASKE_ALLES, null)) return true;
          }
      return false;
    };
    return alle.filter((s) => {
      const n = s.ecken.length / 2;
      let mu = 0;
      let mv = 0;
      for (let i = 0; i < n; i++) {
        mu += s.ecken[i * 2]! / n;
        mv += s.ecken[i * 2 + 1]! / n;
      }
      for (let i = -1; i < n; i++) {
        const u = i < 0 ? mu : mu + (s.ecken[i * 2]! - mu) * 0.85;
        const v = i < 0 ? mv : mv + (s.ecken[i * 2 + 1]! - mv) * 0.85;
        const p = ort(s, u, v);
        if (erreicht([p[0] + s.n[0] * 0.03, p[1] + s.n[1] * 0.03, p[2] + s.n[2] * 0.03])) return true;
      }
      return false;
    });
  }

  /** Verteilt alle Stücke auf ein gemeinsames Lichtbild (Regalverfahren, nach Höhe sortiert). */
  private packe(dichte: number): void {
    let pixel = 0;
    const je = this.stuecke.map((s) => dichte * (this.karte.bilder[s.block]!.fern ? FERN_DICHTE : 1));
    this.stuecke.forEach((s, i) => (pixel += polyFlaeche(s.ecken) * je[i]! * je[i]!));
    this.breite = pixel > 700_000 ? 2048 : 1024;
    const reihe = this.stuecke.map((s, i) => {
      let u0 = Infinity;
      let v0 = Infinity;
      let u1 = -Infinity;
      let v1 = -Infinity;
      for (let k = 0; k < s.ecken.length; k += 2) {
        u0 = Math.min(u0, s.ecken[k]!);
        u1 = Math.max(u1, s.ecken[k]!);
        v0 = Math.min(v0, s.ecken[k + 1]!);
        v1 = Math.max(v1, s.ecken[k + 1]!);
      }
      const w = Math.max(2, Math.ceil((u1 - u0) * je[i]!) + 1);
      const h = Math.max(2, Math.ceil((v1 - v0) * je[i]!) + 1);
      this.plaetze.push({ x: 0, y: 0, w, h, u0, v0, dichteU: (w - 1) / Math.max(1e-3, u1 - u0), dichteV: (h - 1) / Math.max(1e-3, v1 - v0) });
      return i;
    });
    reihe.sort((a, b) => this.plaetze[b]!.h - this.plaetze[a]!.h || this.plaetze[b]!.w - this.plaetze[a]!.w || a - b);
    let x = 0;
    let y = 0;
    let zeile = 0;
    for (const i of reihe) {
      const p = this.plaetze[i]!;
      if (x + p.w + RAND * 2 > this.breite) {
        x = 0;
        y += zeile;
        zeile = 0;
      }
      p.x = x + RAND;
      p.y = y + RAND;
      x += p.w + RAND * 2;
      zeile = Math.max(zeile, p.h + RAND * 2);
    }
    this.hoehe = Math.ceil((y + zeile) / 64) * 64;
  }

  imBlock(x: number, y: number, z: number): boolean {
    return this.dicht.ueberlappung(x, y, z, 0.05, 0.05, 0.05, MASKE_ALLES, null) >= 0;
  }

  /** Anteil des Lichts, der auf der Strecke durchkommt. */
  durchlass(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    if (!this.dicht.streckeFrei(ax, ay, az, bx, by, bz, MASKE_ALLES, null)) return 0;
    if (this.locker === null) return 1;
    const t = this.t;
    leereTreffer(t);
    this.locker.fahreKasten(ax, ay, az, bx, by, bz, 0, 0, 0, MASKE_ALLES, null, t);
    return t.block < 0 ? 1 : this.lockerDurch[t.block]!;
  }

  /** Nächste lichtdichte Fläche entlang eines Strahls. Gibt den Lichtpixel zurück, -1 ohne Treffer, -2 bei unbekannter Fläche. */
  triff(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, weit: number, aus: { stueck: number; weite: number }): number {
    const t = this.t;
    leereTreffer(t);
    this.dicht.fahreKasten(ox, oy, oz, ox + dx * weit, oy + dy * weit, oz + dz * weit, 0, 0, 0, MASKE_ALLES, null, t);
    aus.weite = weit * t.anteil;
    if (t.block < 0) return -1;
    const block = this.dichtUrsprung[t.block]!;
    const px = ox + dx * weit * t.anteil;
    const py = oy + dy * weit * t.anteil;
    const pz = oz + dz * weit * t.anteil;
    for (const i of this.jeFlaeche.get(this.schluessel(block, [t.nx, t.ny, t.nz])) ?? []) {
      const s = this.stuecke[i]!;
      const u = px * s.t[0] + py * s.t[1] + pz * s.t[2];
      const v = px * s.b[0] + py * s.b[1] + pz * s.b[2];
      const p = this.plaetze[i]!;
      const x = Math.round((u - p.u0) * p.dichteU);
      const y = Math.round((v - p.v0) * p.dichteV);
      if (x < 0 || y < 0 || x >= p.w || y >= p.h) continue;
      if (!inPoly(s.ecken, u, v, 0.02)) continue;
      aus.stueck = i;
      return (p.y + y) * this.breite + p.x + x;
    }
    return -2;
  }
}

export function inPoly(e: readonly number[], u: number, v: number, luft: number): boolean {
  const n = e.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const du = e[j * 2]! - e[i * 2]!;
    const dv = e[j * 2 + 1]! - e[i * 2 + 1]!;
    const l = Math.sqrt(du * du + dv * dv);
    if (l < 1e-9) continue;
    if ((du * (v - e[i * 2 + 1]!) - dv * (u - e[i * 2]!)) / l < -luft) return false;
  }
  return true;
}

/** Nächster Punkt im Stück, ein kleines Stück vom Rand weg. */
export function klemmeInPoly(e: readonly number[], u: number, v: number, aus: { u: number; v: number }): void {
  aus.u = u;
  aus.v = v;
  if (inPoly(e, u, v, -0.004)) return;
  const n = e.length / 2;
  let beste = Infinity;
  let mu = 0;
  let mv = 0;
  for (let i = 0; i < n; i++) {
    mu += e[i * 2]! / n;
    mv += e[i * 2 + 1]! / n;
    const j = (i + 1) % n;
    const du = e[j * 2]! - e[i * 2]!;
    const dv = e[j * 2 + 1]! - e[i * 2 + 1]!;
    const l2 = du * du + dv * dv;
    if (l2 < 1e-12) continue;
    const t = Math.max(0, Math.min(1, ((u - e[i * 2]!) * du + (v - e[i * 2 + 1]!) * dv) / l2));
    const pu = e[i * 2]! + du * t;
    const pv = e[i * 2 + 1]! + dv * t;
    const d = (pu - u) * (pu - u) + (pv - v) * (pv - v);
    if (d < beste) {
      beste = d;
      aus.u = pu;
      aus.v = pv;
    }
  }
  const zu = mu - aus.u;
  const zv = mv - aus.v;
  const l = Math.sqrt(zu * zu + zv * zv);
  if (l > 1e-6) {
    const rein = Math.min(0.012, l * 0.5);
    aus.u += (zu / l) * rein;
    aus.v += (zv / l) * rein;
  }
}

/** Halbe Ausdehnung der leuchtenden Fläche in m, je Lampenart. */
const LEUCHT_RADIUS: Record<Lampe['art'], number> = { roehre: 0.06, strahler: 0.13, haengelampe: 0.2, wandlampe: 0.13, mast: 0.22, neon: 0.05, signal: 0.05 };

/** Verteilte Leuchtpunkte einer Lampe. Röhren und Neonschrift leuchten auf ganzer Länge. */
export function leuchtPunkte(l: Lampe, zahl: number): number[] {
  const punkte: number[] = [];
  const r = LEUCHT_RADIUS[l.art];
  for (let i = 0; i < zahl; i++) {
    const a = i * 2.399963;
    const h = 1 - (2 * (i + 0.5)) / zahl;
    const q = Math.sqrt(1 - h * h) * r;
    const laengs = l.laenge > 0 ? ((i + 0.5) / zahl - 0.5) * l.laenge : 0;
    punkte.push(l.pos[0] + Math.cos(a) * q + l.achse[0] * laengs, l.pos[1] + h * r * 0.5 + l.achse[1] * laengs, l.pos[2] + Math.sin(a) * q + l.achse[2] * laengs);
  }
  return punkte;
}

/** Beleuchtungsstärke ohne Schatten: Abstandsgesetz, Kegel und Reichweite. */
export function helligkeit(l: Lampe, cosInnen: number, cosAussen: number, px: number, py: number, pz: number, nx: number, ny: number, nz: number, qx: number, qy: number, qz: number): number {
  const dx = qx - px;
  const dy = qy - py;
  const dz = qz - pz;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > l.reichweite * l.reichweite) return 0;
  const d = Math.sqrt(d2);
  const c = (dx * nx + dy * ny + dz * nz) / Math.max(1e-4, d);
  if (c <= 0) return 0;
  let kegel = 1;
  if (l.kegelAussen < 180) {
    const k = -(dx * l.richtung[0] + dy * l.richtung[1] + dz * l.richtung[2]) / Math.max(1e-4, d);
    const f = Math.max(0, Math.min(1, (k - cosAussen) / Math.max(1e-4, cosInnen - cosAussen)));
    kegel = f * f * (3 - 2 * f);
    if (kegel === 0) return 0;
  }
  const w = d / l.reichweite;
  const fenster = 1 - w * w * w * w;
  return ((l.staerke * c) / Math.max(0.09, d2)) * kegel * fenster * fenster;
}
