import type { Daten, WaffenDaten } from '../../../shared/daten/daten.ts';
import { EINSCHLAG_AUS, KugelBahn, kugelRichtung, verfolgeKugel, type Richtung, type SchussAbgabe } from '../../../shared/sim/ballistik.ts';
import { MASKE_SPIELER, neuerTreffer } from '../../../shared/welt/kollision.ts';
import type { Welt } from '../../../shared/welt/welt.ts';
import { setzeBlitz } from '../bild/kartenbild.ts';
import type { SpurenBild } from '../bild/spuren.ts';
import { FORM_FEUER, FORM_PUNKT, FORM_RAUCH, FORM_RING, FORM_STREIF, type TeilchenBild } from '../bild/teilchen.ts';

/** Farbe von Mündungsfeuer und Leuchtspur je Waffe, linear. Jede Waffe entlädt sich anders. */
const FEUER: Record<string, readonly [number, number, number]> = {
  lux: [0.95, 0.95, 1],
  bel: [1, 0.72, 0.36],
  joule: [1, 0.42, 0.2],
  baud: [1, 0.85, 0.35],
  pascal: [0.55, 0.7, 1],
  bar: [1, 0.55, 0.25],
  gray: [0.85, 1, 0.35],
  ampere: [1, 0.55, 0.22],
  ohm: [0.55, 0.85, 1],
  kelvin: [0.5, 0.8, 1],
  candela: [1, 0.9, 0.7],
  newton: [0.8, 0.9, 0.6],
};
const VORGABE = [1, 0.7, 0.4] as const;
/** Farbe des Überladers, linear. */
const MAGENTA = [1, 0.05, 0.3] as const;

export type EinschlagArt = 'staub' | 'funken' | 'splitter' | 'glas' | 'erde' | 'spritzer';

/** Was die Ohren von einem Einschlag mitbekommen. */
export interface WirkungFolgen {
  einschlag(art: EinschlagArt, x: number, y: number, z: number): void;
}

/** Sichtbare Folgen von Schüssen: Mündungsfeuer, Leuchtspur, Einschläge, Funken. */
export class Wirkung {
  private readonly teilchen: TeilchenBild;
  private readonly spuren: SpurenBild;
  private readonly welt: Welt;
  private readonly daten: () => Daten;
  private readonly folgen: WirkungFolgen;
  private readonly bahn = new KugelBahn();
  private readonly richtung: Richtung = { x: 0, y: 0, z: 0 };
  private readonly blitze = [
    { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, reich: 6, rest: 0, dauer: 0.05 },
    { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, reich: 6, rest: 0, dauer: 0.05 },
  ];

  constructor(teilchen: TeilchenBild, spuren: SpurenBild, welt: Welt, daten: () => Daten, folgen: WirkungFolgen) {
    this.teilchen = teilchen;
    this.spuren = spuren;
    this.welt = welt;
    this.daten = daten;
    this.folgen = folgen;
  }

  /** Kurzes Licht. Der eigene Schuss benutzt Platz 0, alles andere Platz 1. */
  blitz(platz: 0 | 1, x: number, y: number, z: number, farbe: readonly [number, number, number], staerke: number, reich: number, dauer: number): void {
    const b = this.blitze[platz]!;
    if (b.rest > 0 && platz === 1 && staerke < (b.r + b.g + b.b) * (b.rest / b.dauer) * 0.5) return;
    b.x = x;
    b.y = y;
    b.z = z;
    b.r = farbe[0] * staerke;
    b.g = farbe[1] * staerke;
    b.b = farbe[2] * staerke;
    b.reich = reich;
    b.rest = dauer;
    b.dauer = dauer;
  }

  /** Mündungsfeuer. `eigen` ist kleiner und kürzer, damit es das Ziel nie verdeckt. */
  muendung(w: WaffenDaten, x: number, y: number, z: number, dx: number, dy: number, dz: number, eigen: boolean): void {
    const f = FEUER[w.id] ?? VORGABE;
    const leise = w.laut < 20;
    const kraft = leise ? 0.25 : Math.min(1.3, w.laut / 65);
    if (!leise) {
      this.teilchen.neu({ form: FORM_FEUER, x: x + dx * 0.05, y: y + dy * 0.05, z: z + dz * 0.05, dauer: 0.045, gross: (eigen ? 0.1 : 0.26) * (0.7 + kraft * 0.5), r: f[0] * 9, g: f[1] * 9, b: f[2] * 9 });
      this.teilchen.neu({ form: FORM_PUNKT, x, y, z, dauer: 0.06, gross: (eigen ? 0.14 : 0.42) * kraft, r: f[0] * 3, g: f[1] * 3, b: f[2] * 3 });
    }
    for (let i = 0; i < (leise ? 1 : 4); i++) {
      this.teilchen.neu({
        form: FORM_STREIF,
        x,
        y,
        z,
        vx: dx * (6 + Math.random() * 9) + zufall(2.4),
        vy: dy * (6 + Math.random() * 9) + zufall(2.4),
        vz: dz * (6 + Math.random() * 9) + zufall(2.4),
        dauer: 0.06 + Math.random() * 0.08,
        gross: 0.004,
        lang: 0.018,
        brems: 6,
        r: f[0] * 7,
        g: f[1] * 7,
        b: f[2] * 7,
      });
    }
    // Ein Hauch Dampf, der schnell verzieht
    this.teilchen.neu({ form: FORM_RAUCH, x: x + dx * 0.1, y: y + dy * 0.1, z: z + dz * 0.1, vx: dx * 1.6, vy: dy * 1.6 + 0.35, vz: dz * 1.6, brems: 3, dauer: 0.5, gross: 0.04, grossEnde: 0.2, r: 0.05, g: 0.055, b: 0.065, deck: eigen ? 0.07 : 0.16 });
    this.blitz(eigen ? 0 : 1, x, y, z, f, (leise ? 0.6 : 3.4) * kraft, eigen ? 7 : 9, 0.05);
  }

  /**
   * Verfolgt alle Kugeln einer Abgabe und zeigt Leuchtspuren und Einschläge.
   * `bis` begrenzt eine Kugel, wenn vorher schon eine Figur im Weg stand.
   */
  kugeln(w: WaffenDaten, a: SchussAbgabe, vonX: number, vonY: number, vonZ: number, eigen: boolean, bis: (dx: number, dy: number, dz: number) => number): void {
    const f = FEUER[w.id] ?? VORGABE;
    const r = this.richtung;
    let geraeusche = 0;
    for (let i = 0; i < w.kugeln; i++) {
      kugelRichtung(a, i, r);
      verfolgeKugel(this.welt, this.daten(), a.ox, a.oy, a.oz, r.x, r.y, r.z, w.reichweite, w.durchschlag, this.bahn);
      const figur = bis(r.x, r.y, r.z);
      const ende = Math.min(this.bahn.ende, figur);
      const ex = a.ox + r.x * ende;
      const ey = a.oy + r.y * ende;
      const ez = a.oz + r.z * ende;
      if (w.leuchtspur) this.leuchtspur(vonX, vonY, vonZ, ex, ey, ez, f, eigen, w.klasse === 'praezision');
      for (let k = 0; k < this.bahn.anzahl; k++) {
        const t = this.bahn.t[k]!;
        if (t > ende + 0.001) break;
        const m = this.daten().materialien[this.bahn.material[k]!]!;
        const nx = this.bahn.n[k * 3]!;
        const ny = this.bahn.n[k * 3 + 1]!;
        const nz = this.bahn.n[k * 3 + 2]!;
        const ort = [a.ox + r.x * t, a.oy + r.y * t, a.oz + r.z * t] as const;
        const fest = this.bahn.koerper[k]! < 0;
        const block = fest ? this.welt.fest.bloecke[this.bahn.block[k]!]! : null;
        const zerbrochen = block !== null && block.glas >= 0;
        this.einschlag(m.einschlag as EinschlagArt, ort[0], ort[1], ort[2], nx, ny, nz, fest && !zerbrochen, w.kugeln > 1 ? 0.55 : 1);
        if (geraeusche++ < 3 && this.bahn.art[k] !== EINSCHLAG_AUS) this.folgen.einschlag(m.einschlag as EinschlagArt, ort[0], ort[1], ort[2]);
      }
    }
  }

  private leuchtspur(x: number, y: number, z: number, ex: number, ey: number, ez: number, f: readonly [number, number, number], eigen: boolean, stark: boolean): void {
    const dx = ex - x;
    const dy = ey - y;
    const dz = ez - z;
    const weit = Math.hypot(dx, dy, dz);
    if (weit < 2.5) return;
    const v = stark ? 520 : 340;
    const hell = eigen ? 2.4 : 4.2;
    this.teilchen.neu({
      form: FORM_STREIF,
      x,
      y,
      z,
      vx: (dx / weit) * v,
      vy: (dy / weit) * v,
      vz: (dz / weit) * v,
      dauer: 1,
      weg: weit,
      gross: stark ? 0.016 : 0.009,
      lang: stark ? 9 : 5,
      r: f[0] * hell,
      g: f[1] * hell,
      b: f[2] * hell,
    });
  }

  private readonly fall = neuerTreffer();

  /** Höhe des Bodens darunter, damit Funken darauf abprallen. */
  private bodenUnter(x: number, y: number, z: number): number {
    this.welt.fahreKasten(x, y, z, x, y - 6, z, 0, 0, 0, MASKE_SPIELER, this.fall);
    return y - 6 * this.fall.anteil + 0.01;
  }

  einschlag(art: EinschlagArt, x: number, y: number, z: number, nx: number, ny: number, nz: number, spur: boolean, menge: number): void {
    const t = this.teilchen;
    const ox = x + nx * 0.02;
    const oy = y + ny * 0.02;
    const oz = z + nz * 0.02;
    const boden = this.bodenUnter(ox, oy, oz);
    const funken = (n: number, tempo: number, r: number, g: number, b: number): void => {
      for (let i = 0; i < n; i++) {
        const v = tempo * (0.35 + Math.random());
        t.neu({ form: FORM_STREIF, x: ox, y: oy, z: oz, vx: nx * v + zufall(tempo * 0.8), vy: ny * v + zufall(tempo * 0.8) + 1, vz: nz * v + zufall(tempo * 0.8), brems: 1.5, fall: 14, boden, dauer: 0.18 + Math.random() * 0.4, gross: 0.0055, lang: 0.02, r, g, b });
      }
    };
    const staub = (n: number, r: number, g: number, b: number, gross: number, deck: number): void => {
      for (let i = 0; i < n; i++) {
        const v = 0.8 + Math.random() * 2;
        t.neu({ form: FORM_RAUCH, x: ox, y: oy, z: oz, vx: nx * v + zufall(0.5), vy: ny * v + zufall(0.5) + 0.2, vz: nz * v + zufall(0.5), brems: 4, fall: 0.4, dauer: 0.45 + Math.random() * 0.5, gross: gross * 0.3, grossEnde: gross, r: r * deck, g: g * deck, b: b * deck, deck });
      }
    };
    const brocken = (n: number, r: number, g: number, b: number): void => {
      for (let i = 0; i < n; i++) {
        const v = 1.5 + Math.random() * 3;
        t.neu({ form: FORM_PUNKT, x: ox, y: oy, z: oz, vx: nx * v + zufall(1.6), vy: ny * v + zufall(1.6) + 1.2, vz: nz * v + zufall(1.6), brems: 0.6, fall: 16, boden, dauer: 0.5 + Math.random() * 0.5, gross: 0.012 + Math.random() * 0.012, r, g, b, deck: 1 });
      }
    };
    const n = (x0: number): number => Math.max(1, Math.round(x0 * menge));
    switch (art) {
      case 'funken':
        funken(n(9), 5.5, 6, 3.4, 1.2);
        t.neu({ form: FORM_PUNKT, x: ox, y: oy, z: oz, dauer: 0.09, gross: 0.14, r: 3, g: 1.9, b: 0.8 });
        break;
      case 'splitter':
        brocken(n(6), 0.09, 0.055, 0.03);
        staub(n(1), 0.1, 0.075, 0.05, 0.3, 0.35);
        break;
      case 'glas':
        funken(n(5), 3, 1.6, 2, 2.4);
        break;
      case 'erde':
        brocken(n(5), 0.03, 0.022, 0.016);
        staub(n(2), 0.05, 0.04, 0.03, 0.4, 0.4);
        break;
      case 'spritzer':
        funken(n(6), 3.2, 0.5, 0.7, 0.9);
        break;
      default:
        funken(n(2), 3.5, 4, 2.4, 1);
        brocken(n(3), 0.07, 0.07, 0.075);
        staub(n(2), 0.1, 0.1, 0.11, 0.42, 0.4);
    }
    if (spur) this.spuren.setze(x, y, z, nx, ny, nz, art === 'funken' ? 0.05 : 0.065, art === 'funken' ? 1 : art === 'splitter' || art === 'erde' ? 2 : 0);
  }

  /** Funken aus einem Schutzanzug, in der Farbe des Teams. Kopftreffer sprühen mehr und ziehen einen Ring. */
  koerper(x: number, y: number, z: number, dx: number, dy: number, dz: number, team: readonly [number, number, number], kopf: boolean, aus: boolean): void {
    const n = aus ? 26 : kopf ? 18 : 9;
    const boden = this.bodenUnter(x, y, z);
    for (let i = 0; i < n; i++) {
      const v = 2 + Math.random() * (kopf ? 7 : 5);
      const eigen = i % 3 === 0;
      this.teilchen.neu({
        form: FORM_STREIF,
        x,
        y,
        z,
        vx: -dx * v * 0.6 + zufall(3.2),
        vy: -dy * v * 0.6 + zufall(3.2) + 1.2,
        vz: -dz * v * 0.6 + zufall(3.2),
        brems: 2,
        fall: 12,
        boden,
        dauer: 0.2 + Math.random() * 0.35,
        gross: 0.007,
        lang: 0.024,
        r: eigen ? team[0] * 6 : 7,
        g: eigen ? team[1] * 6 : 4.6,
        b: eigen ? team[2] * 6 : 2.2,
      });
    }
    this.teilchen.neu({ form: FORM_PUNKT, x, y, z, dauer: 0.1, gross: kopf ? 0.3 : 0.18, r: 4, g: 3, b: 1.8 });
    if (kopf || aus) this.teilchen.neu({ form: FORM_RING, x, y, z, dauer: 0.2, gross: 0.08, grossEnde: 0.42, r: team[0] * 3 + 1, g: team[1] * 3 + 1, b: team[2] * 3 + 1 });
    this.blitz(1, x - dx * 0.3, y - dy * 0.3, z - dz * 0.3, [1, 0.75, 0.45], kopf ? 2 : 1, 4, 0.08);
  }

  /** Ein Schlag des laufenden Überladers. `t` 0..1: wie viel vom Countdown um ist. */
  ueberladerPuls(x: number, y: number, z: number, t: number): void {
    const f = MAGENTA;
    this.teilchen.neu({ form: FORM_RING, x, y: y + 0.3, z, dauer: 0.42 - 0.18 * t, gross: 0.12, grossEnde: 1.1 + 1.3 * t, r: f[0] * 3, g: f[1] * 3, b: f[2] * 3 });
    this.teilchen.neu({ form: FORM_PUNKT, x, y: y + 0.32, z, dauer: 0.16, gross: 0.5 + 0.4 * t, r: f[0] * 3, g: f[1] * 3, b: f[2] * 3 });
    this.funken(x, y + 0.35, z, 2 + Math.round(9 * t), 2.2 + 3 * t, [2.5 + f[0] * 5, 2.5 + f[1] * 5, 2.5 + f[2] * 5], y);
    this.blitz(1, x, y + 0.6, z, f, 3 + 4 * t, 9, 0.16);
  }

  /** Der Überlader ist hochgegangen: Entladung mit Funkenregen und zwei Druckwellen. */
  hochgehen(x: number, y: number, z: number): void {
    const t = this.teilchen;
    const f = MAGENTA;
    const hell = [f[0] + 0.55, f[1] + 0.5, f[2] + 0.6] as const;
    t.neu({ form: FORM_PUNKT, x, y: y + 1, z, dauer: 0.34, gross: 3.2, grossEnde: 7, r: hell[0] * 5, g: hell[1] * 5, b: hell[2] * 5 });
    t.neu({ form: FORM_RING, x, y: y + 0.8, z, dauer: 0.55, gross: 0.5, grossEnde: 15, r: hell[0] * 3.5, g: hell[1] * 3.5, b: hell[2] * 3.5 });
    t.neu({ form: FORM_RING, x, y: y + 0.8, z, dauer: 0.95, gross: 0.3, grossEnde: 9, r: f[0] * 3, g: f[1] * 3, b: f[2] * 3 });
    this.funken(x, y + 0.6, z, 150, 15, [6, 5, 7], y);
    this.funken(x, y + 0.6, z, 90, 8, [f[0] * 8, f[1] * 8 + 1, f[2] * 8], y);
    for (let i = 0; i < 26; i++) {
      const w = Math.random() * Math.PI * 2;
      const v = 1.5 + Math.random() * 6;
      const g = 0.05 + Math.random() * 0.05;
      t.neu({ form: FORM_RAUCH, x: x + Math.cos(w) * 0.5, y: y + 0.4 + Math.random(), z: z + Math.sin(w) * 0.5, vx: Math.cos(w) * v, vy: 0.8 + Math.random() * 2.4, vz: Math.sin(w) * v, brems: 2.4, fall: -0.3, dauer: 1.4 + Math.random() * 1.8, gross: 0.5, grossEnde: 2.6 + Math.random() * 1.4, r: g, g, b: g * 1.2, deck: 0.42 });
    }
    this.blitz(1, x, y + 1.4, z, hell, 60, 42, 0.5);
  }

  /** Entladen: Die Energie fließt ruhig ins Netz zurück. */
  gerettet(x: number, y: number, z: number): void {
    const f = [0.35, 0.85, 1] as const;
    this.teilchen.neu({ form: FORM_RING, x, y: y + 0.4, z, dauer: 0.7, gross: 0.2, grossEnde: 5, r: f[0] * 3, g: f[1] * 3, b: f[2] * 3 });
    this.funken(x, y + 0.4, z, 24, 4, [2.5, 5, 6], y);
    this.blitz(1, x, y + 0.8, z, f, 12, 16, 0.35);
  }

  private funken(x: number, y: number, z: number, n: number, tempo: number, farbe: readonly [number, number, number], boden: number): void {
    for (let i = 0; i < n; i++) {
      const w = Math.random() * Math.PI * 2;
      const h = Math.random();
      const v = tempo * (0.3 + 0.8 * Math.random());
      const q = Math.sqrt(1 - h * h) * v;
      this.teilchen.neu({ form: FORM_STREIF, x, y, z, vx: Math.cos(w) * q, vy: h * v + 1, vz: Math.sin(w) * q, brems: 1.4, fall: 13, boden: boden + 0.01, dauer: 0.3 + Math.random() * 0.8, gross: 0.008, lang: 0.026, r: farbe[0], g: farbe[1], b: farbe[2] });
    }
  }

  /** Neue Runde: nichts von der alten bleibt in der Luft. */
  leere(): void {
    for (const b of this.blitze) b.rest = 0;
    this.teilchen.leere();
  }

  /** Einmal je Bild: Blitze abklingen lassen und Teilchen bewegen. */
  schritt(dt: number): void {
    for (let i = 0; i < 2; i++) {
      const b = this.blitze[i]!;
      if (b.rest <= 0) {
        setzeBlitz(i as 0 | 1, 0, 0, 0, 1, 0, 0, 0);
        continue;
      }
      const f = b.rest / b.dauer;
      setzeBlitz(i as 0 | 1, b.x, b.y, b.z, b.reich, b.r * f, b.g * f, b.b * f);
      b.rest -= dt;
    }
    this.teilchen.schritt(dt);
  }
}

function zufall(weite: number): number {
  return (Math.random() * 2 - 1) * weite;
}
