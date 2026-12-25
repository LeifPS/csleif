import type { Lampe } from '../../shared/karten/karte.ts';
import { ort } from '../../shared/karten/flaechen.ts';
import { helligkeit, klemmeInPoly, leuchtPunkte, type Szene } from './szene.ts';

/** Gemeinsamer Speicher aller Fäden. Vier Werte je Lichtpixel. */
export interface Felder {
  /** Direktes Licht: RGB Lampen bei voller Leistung, A Mond und Himmel. */
  direkt: Float32Array;
  /** Was die Flächen in der laufenden Runde weitergeben. */
  quelle: Float32Array;
  indirekt: Float32Array;
  /** Anteile der vier wichtigsten Lampen des Stücks, ohne Lampenfarbe. */
  gewichte: Float32Array;
  /** RGB direktes Licht der übrigen Lampen. */
  rest: Float32Array;
  /** Vier Lampennummern je Stück, 255 heißt keine. */
  lampen: Uint8Array;
}

export const FELD_WERTE = 4;

export interface Raster {
  min: [number, number, number];
  zelle: [number, number, number];
  zahl: [number, number, number];
}

/** Umgebungslicht im Raum: acht Werte je Zelle (RGB und Himmel von oben, dann von unten), dazu die Raumart. */
export interface RasterFelder {
  licht: Float32Array;
  gueltig: Uint8Array;
  /** Mittlere freie Weglänge und Anteil offener Himmel, für den Nachhall. */
  weite: Float32Array;
  offen: Float32Array;
}

const VERSATZ = 0.012;
const n = new Float64Array(3);
const klemm = { u: 0, v: 0 };

function streu(i: number): number {
  let x = Math.imul(i ^ (i >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}

interface LampenVorrat {
  l: Lampe;
  cosInnen: number;
  cosAussen: number;
  punkte: number[];
  zahl: number;
  hell: number;
}

export class Baecker {
  private readonly szene: Szene;
  private readonly felder: Felder;
  private readonly lampen: LampenVorrat[];
  private readonly richtungen: Float64Array;

  constructor(szene: Szene, felder: Felder) {
    this.szene = szene;
    this.felder = felder;
    this.lampen = szene.karte.lampen.map((l) => {
      const zahl = l.laenge > 1 ? 24 : 16;
      return {
        l,
        cosInnen: Math.cos((l.kegelInnen * Math.PI) / 180),
        cosAussen: Math.cos((l.kegelAussen * Math.PI) / 180),
        punkte: leuchtPunkte(l, zahl),
        zahl,
        hell: 0.2126 * l.farbe[0] + 0.7152 * l.farbe[1] + 0.0722 * l.farbe[2],
      };
    });
    // Kosinusverteilte Richtungen über +Z, gleichmäßig nach dem goldenen Winkel.
    const N = 256;
    this.richtungen = new Float64Array(N * 3);
    for (let i = 0; i < N; i++) {
      const r = Math.sqrt((i + 0.5) / N);
      const a = i * 2.399963229728653;
      this.richtungen[i * 3] = Math.cos(a) * r;
      this.richtungen[i * 3 + 1] = Math.sin(a) * r;
      this.richtungen[i * 3 + 2] = Math.sqrt(1 - r * r);
    }
  }

  /** Mitte eines Lichtpixels in der Welt, ein Stück vor der Fläche. */
  private pixel(i: number, x: number, y: number, versatzX: number, versatzY: number, aus: Float64Array): void {
    const s = this.szene.stuecke[i]!;
    const p = this.szene.plaetze[i]!;
    klemmeInPoly(s.ecken, p.u0 + (x + versatzX) / p.dichteU, p.v0 + (y + versatzY) / p.dichteV, klemm);
    const q = ort(s, klemm.u, klemm.v);
    this.szene.normale(s, q[0], q[1], q[2], n);
    aus[0] = q[0] + s.n[0] * VERSATZ;
    aus[1] = q[1] + s.n[1] * VERSATZ;
    aus[2] = q[2] + s.n[2] * VERSATZ;
  }

  direkt(i: number): void {
    const { szene, felder } = this;
    const s = szene.stuecke[i]!;
    const p = szene.plaetze[i]!;
    const st = szene.karte.stimmung;
    const w = p.w;
    const h = p.h;
    // Hüllkugel des Stücks für die Vorauswahl der Lampen
    const mitte = ort(s, p.u0 + (w - 1) / p.dichteU / 2, p.v0 + (h - 1) / p.dichteV / 2);
    const radius = Math.hypot((w - 1) / p.dichteU, (h - 1) / p.dichteV) / 2;
    const punkt = new Float64Array(3);
    const teile: { nr: number; e: Float32Array; summe: number }[] = [];
    for (let k = 0; k < this.lampen.length; k++) {
      const v = this.lampen[k]!;
      const l = v.l;
      const dx = l.pos[0] - mitte[0];
      const dy = l.pos[1] - mitte[1];
      const dz = l.pos[2] - mitte[2];
      if (Math.hypot(dx, dy, dz) > l.reichweite + radius + l.laenge / 2) continue;
      if (dx * s.n[0] + dy * s.n[1] + dz * s.n[2] < -radius - l.laenge / 2 && szene.karte.bilder[s.block]!.rund === null) continue;
      const e = new Float32Array(w * h);
      let summe = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const dreh = Math.floor(streu(((p.y + y) * 4099 + p.x + x) ^ (k * 7919)) * v.zahl);
          let hell = 0;
          let gesehen = 0;
          let gleich = true;
          let erste = -1;
          // Erst vier Strahlen. Sind sich alle einig, reicht das, sonst folgen die übrigen für den Halbschatten.
          let proben = 0;
          for (let j = 0; j < v.zahl; j++) {
            if (j === 4 && gleich) break;
            const q = ((j * 7 + dreh) % v.zahl) * 3;
            const ox = ((j & 3) - 1.5) * 0.25;
            const oy = (((j * 3) & 3) - 1.5) * 0.25;
            this.pixel(i, x, y, ox, oy, punkt);
            const b = helligkeit(l, v.cosInnen, v.cosAussen, punkt[0]!, punkt[1]!, punkt[2]!, n[0]!, n[1]!, n[2]!, v.punkte[q]!, v.punkte[q + 1]!, v.punkte[q + 2]!);
            proben++;
            if (b < 2e-4) {
              if (erste === -1) erste = 0;
              else if (erste !== 0) gleich = false;
              continue;
            }
            const d = szene.durchlass(punkt[0]!, punkt[1]!, punkt[2]!, v.punkte[q]!, v.punkte[q + 1]!, v.punkte[q + 2]!);
            const sichtbar = d > 0 ? 1 : 0;
            if (erste === -1) erste = sichtbar;
            else if (erste !== sichtbar) gleich = false;
            hell += b * d;
            gesehen += sichtbar;
          }
          if (gesehen === 0) continue;
          e[y * w + x] = hell / proben;
          summe += hell / proben;
        }
      }
      if (summe > 0) teile.push({ nr: k, e, summe: summe * v.hell });
    }
    teile.sort((a, b) => b.summe - a.summe || a.nr - b.nr);
    felder.lampen.fill(255, i * 4, i * 4 + 4);
    teile.forEach((t, platz) => {
      const f = this.lampen[t.nr]!.l.farbe;
      if (platz < 4) felder.lampen[i * 4 + platz] = t.nr;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const e = t.e[y * w + x]!;
          if (e === 0) continue;
          const z = ((p.y + y) * szene.breite + p.x + x) * FELD_WERTE;
          for (let c = 0; c < 3; c++) felder.direkt[z + c]! += e * f[c]!;
          if (platz < 4) felder.gewichte[z + platz] = e;
          else for (let c = 0; c < 3; c++) felder.rest[z + c]! += e * f[c]!;
        }
      }
    });

    if (st.mondStaerke <= 0) return;
    const m = st.mondRichtung;
    const ml = Math.hypot(m[0], m[1], m[2]);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let hell = 0;
        const PROBEN = 8;
        for (let j = 0; j < PROBEN; j++) {
          this.pixel(i, x, y, ((j & 1) - 0.5) * 0.5, (((j >> 1) & 1) - 0.5) * 0.5, punkt);
          const a = (j + streu((p.y + y) * 4099 + p.x + x)) * 2.39996;
          const r = 0.03 * Math.sqrt((j + 0.5) / PROBEN);
          const lx = -m[0] / ml + Math.cos(a) * r;
          const ly = -m[1] / ml;
          const lz = -m[2] / ml + Math.sin(a) * r;
          const c = n[0]! * lx + n[1]! * ly + n[2]! * lz;
          if (c <= 0) continue;
          hell += c * szene.durchlass(punkt[0]!, punkt[1]!, punkt[2]!, punkt[0]! + lx * 220, punkt[1]! + ly * 220, punkt[2]! + lz * 220);
        }
        felder.direkt[((p.y + y) * szene.breite + p.x + x) * FELD_WERTE + 3]! = (hell / PROBEN) * st.mondStaerke;
      }
    }
  }

  /** Was ein Stück an Licht weitergibt: Farbe mal alles, was ankommt. */
  weitergeben(i: number): void {
    const { szene, felder } = this;
    const s = szene.stuecke[i]!;
    const p = szene.plaetze[i]!;
    const f = szene.stoffFarbe[s.stoff]!;
    const grau = 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
    for (let y = 0; y < p.h; y++) {
      for (let x = 0; x < p.w; x++) {
        const z = ((p.y + y) * szene.breite + p.x + x) * FELD_WERTE;
        for (let c = 0; c < 4; c++) felder.quelle[z + c] = (felder.direkt[z + c]! + felder.indirekt[z + c]!) * (c < 3 ? f[c]! : grau) * s.ton;
      }
    }
  }

  /** Sammelt das Licht aus allen Richtungen. `schritt` > 1 rechnet nur jeden so vielten Pixel und mischt dazwischen. */
  sammle(i: number, strahlen: number, schritt: number): void {
    const { szene, felder } = this;
    const p = szene.plaetze[i]!;
    const punkt = new Float64Array(3);
    const gw = Math.max(2, Math.ceil((p.w - 1) / schritt) + 1);
    const gh = Math.max(2, Math.ceil((p.h - 1) / schritt) + 1);
    const grob = new Float32Array(gw * gh * 4);
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        const x = (gx / (gw - 1)) * (p.w - 1);
        const y = (gy / (gh - 1)) * (p.h - 1);
        this.pixel(i, x, y, 0, 0, punkt);
        this.halbkugel(punkt[0]!, punkt[1]!, punkt[2]!, n[0]!, n[1]!, n[2]!, strahlen, streu(((p.y + gy) * 7841 + p.x + gx) ^ 0x51ed), grob, (gy * gw + gx) * 4);
      }
    }
    glaette(grob, gw, gh);
    for (let y = 0; y < p.h; y++) {
      const fy = (y / (p.h - 1)) * (gh - 1);
      const y0 = Math.min(gh - 2, Math.floor(fy));
      for (let x = 0; x < p.w; x++) {
        const fx = (x / (p.w - 1)) * (gw - 1);
        const x0 = Math.min(gw - 2, Math.floor(fx));
        const a = fx - x0;
        const b = fy - y0;
        const z = ((p.y + y) * szene.breite + p.x + x) * FELD_WERTE;
        for (let c = 0; c < 4; c++) {
          const o = (y0 * gw + x0) * 4 + c;
          const u = grob[o]! * (1 - a) + grob[o + 4]! * a;
          const v = grob[o + gw * 4]! * (1 - a) + grob[o + gw * 4 + 4]! * a;
          felder.indirekt[z + c] = u * (1 - b) + v * b;
        }
      }
    }
  }

  private readonly treffer = { stueck: -1, weite: 0 };
  /** Ergebnis der letzten Halbkugel: mittlere Weite und Anteil Himmel. */
  letzteWeite = 0;
  letzterHimmel = 0;

  private halbkugel(ox: number, oy: number, oz: number, nx: number, ny: number, nz: number, strahlen: number, dreh: number, aus: Float32Array, stelle: number): void {
    const { szene, felder } = this;
    const st = szene.karte.stimmung;
    let ux = Math.abs(ny) > 0.9 ? 1 : 0;
    let uy = Math.abs(ny) > 0.9 ? 0 : 1;
    let uz = 0;
    const d = ux * nx + uy * ny;
    ux -= nx * d;
    uy -= ny * d;
    uz -= nz * d;
    const l = Math.sqrt(ux * ux + uy * uy + uz * uz);
    ux /= l;
    uy /= l;
    uz /= l;
    const vx = ny * uz - nz * uy;
    const vy = nz * ux - nx * uz;
    const vz = nx * uy - ny * ux;
    const ca = Math.cos(dreh * 6.2831853);
    const sa = Math.sin(dreh * 6.2831853);
    const r = this.richtungen;
    const sprung = 256 / strahlen;
    let a0 = 0;
    let a1 = 0;
    let a2 = 0;
    let a3 = 0;
    let weite = 0;
    let himmel = 0;
    for (let j = 0; j < strahlen; j++) {
      const k = Math.floor((j + dreh) * sprung) * 3;
      const px = r[k]! * ca - r[k + 1]! * sa;
      const py = r[k]! * sa + r[k + 1]! * ca;
      const pz = r[k + 2]!;
      const dx = ux * px + vx * py + nx * pz;
      const dy = uy * px + vy * py + ny * pz;
      const dz = uz * px + vz * py + nz * pz;
      const t = szene.triff(ox, oy, oz, dx, dy, dz, 120, this.treffer);
      if (t >= 0) {
        const z = t * FELD_WERTE;
        a0 += felder.quelle[z]!;
        a1 += felder.quelle[z + 1]!;
        a2 += felder.quelle[z + 2]!;
        a3 += felder.quelle[z + 3]!;
        weite += this.treffer.weite;
      } else if (t === -1) {
        // Freier Himmel, zum Horizont hin etwas heller. Unter dem Horizont liegt Dunst.
        a3 += st.himmelStaerke * (dy > 0 ? 1.15 - 0.4 * dy : 0.5);
        himmel++;
        weite += 60;
      } else {
        weite += this.treffer.weite;
      }
    }
    aus[stelle] = a0 / strahlen;
    aus[stelle + 1] = a1 / strahlen;
    aus[stelle + 2] = a2 / strahlen;
    aus[stelle + 3] = a3 / strahlen;
    this.letzteWeite = weite / strahlen;
    this.letzterHimmel = himmel / strahlen;
  }

  /** Umgebungslicht in einer Ebene des Rasters. */
  rasterEbene(ebene: number, r: Raster, aus: RasterFelder): void {
    const [zx, , zz] = r.zahl;
    const puffer = new Float32Array(4);
    for (let iz = 0; iz < zz; iz++) {
      for (let ix = 0; ix < zx; ix++) {
        const i = (ebene * zz + iz) * zx + ix;
        const x = r.min[0] + ix * r.zelle[0];
        const y = r.min[1] + ebene * r.zelle[1];
        const z = r.min[2] + iz * r.zelle[2];
        if (this.szene.imBlock(x, y, z)) continue;
        aus.gueltig[i] = 1;
        let weite = 0;
        for (const [seite, ny] of [
          [0, 1],
          [1, -1],
        ] as const) {
          this.halbkugel(x, y, z, 0, ny, 0, 64, streu(i * 31 + seite), puffer, 0);
          aus.licht.set(puffer, (i * 2 + seite) * 4);
          weite += this.letzteWeite / 2;
          if (seite === 0) aus.offen[i] = this.letzterHimmel;
        }
        aus.weite[i] = weite;
      }
    }
  }
}

/** Leichte Glättung gegen das Rauschen der Strahlen (3 x 3, Rand gespiegelt). */
function glaette(f: Float32Array, w: number, h: number): void {
  const t = new Float32Array(f.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 4; c++) {
        const o = (y * w + x) * 4 + c;
        const l = x > 0 ? f[o - 4]! : f[o]!;
        const r = x < w - 1 ? f[o + 4]! : f[o]!;
        t[o] = (l + 2 * f[o]! + r) / 4;
      }
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 4; c++) {
        const o = (y * w + x) * 4 + c;
        const l = y > 0 ? t[o - w * 4]! : t[o]!;
        const r = y < h - 1 ? t[o + w * 4]! : t[o]!;
        f[o] = (l + 2 * t[o]! + r) / 4;
      }
    }
  }
}
