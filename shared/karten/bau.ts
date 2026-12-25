import { GRAD, TAU, cos, sin } from '../mathe/mathe.ts';
import { konvexAusPunkten, konvexQuader, type Konvex, type Punkt } from '../welt/konvex.ts';
import { MASKE_ALLES, MASKE_KAPSEL, MASKE_KUGEL, MASKE_NEBEL, MASKE_SICHT, MASKE_SPIELER, type Block } from '../welt/kollision.ts';
import { LEITER_UEBERSTAND, type Leiter } from '../sim/bewegung.ts';
import type { BlockBild, Deko, GlasScheibe, KameraPunkt, Karte, KaufZone, Knoten, Lampe, LampenArt, StartPunkt, Stimmung, Vek, Zone } from './karte.ts';
import { stoffMaterial, type Stoff } from './stoffe.ts';

export type Himmelsrichtung = '+x' | '-x' | '+z' | '-z';

export interface BlockWahl {
  /** Abweichender Stoff für Ober- oder Unterseite. */
  oben?: Stoff;
  unten?: Stoff;
  maske?: number;
  unsichtbar?: boolean;
  ton?: number;
  rund?: BlockBild['rund'];
  fern?: boolean;
}

export interface LampenWahl {
  richtung?: Vek;
  achse?: Vek;
  laenge?: number;
  /** Farbe als #rrggbb. */
  farbe?: string;
  staerke?: number;
  reichweite?: number;
  kegel?: [number, number];
  kreis?: number;
  notlicht?: boolean;
}

/** Öffnung in einer Wand: Abstand vom Wandanfang, Breite, Unterkante und Oberkante (absolut). */
export interface Oeffnung {
  ab: number;
  breite: number;
  unten: number;
  oben: number;
}

/** Durchschlagsichere, aber durchsichtige Bauteile wie Gitterroste. */
export const MASKE_GITTER = MASKE_SPIELER | MASKE_KAPSEL;
/** Glas: hält Spieler, Kugeln (dünn), Kapseln und Nebel auf, nicht aber die Sicht. */
export const MASKE_GLAS = MASKE_SPIELER | MASKE_KUGEL | MASKE_KAPSEL | MASKE_NEBEL;

function srgbNachLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function farbeLinear(hex: string): Vek {
  const n = parseInt(hex.slice(1), 16);
  return [srgbNachLinear(((n >> 16) & 255) / 255), srgbNachLinear(((n >> 8) & 255) / 255), srgbNachLinear((n & 255) / 255)];
}

function kreis(a: number, b: number, radius: number, ecken: number): [number, number][] {
  const punkte: [number, number][] = [];
  for (let i = 0; i < ecken; i++) {
    const w = ((i + 0.5) / ecken) * TAU;
    punkte.push([a + cos(w) * radius, b + sin(w) * radius]);
  }
  return punkte;
}

const STANDARD_STIMMUNG: Stimmung = {
  mondRichtung: [-0.42, -0.78, -0.46],
  mondFarbe: farbeLinear('#a9c0ee'),
  mondStaerke: 0.3,
  himmelStaerke: 0.1,
  himmelFarbe: farbeLinear('#1a2742'),
  dunstFarbe: farbeLinear('#0d1626'),
  dunstWeite: 140,
};

/** Werkzeugkasten zum Bauen einer Karte. Maße in Metern, y zeigt nach oben. */
export class Bau {
  private readonly bloecke: Block[] = [];
  private readonly bilder: BlockBild[] = [];
  private readonly leitern: Leiter[] = [];
  private readonly lampen: Lampe[] = [];
  private readonly zonen: Zone[] = [];
  private readonly knotenListe: Knoten[] = [];
  private readonly kaufzonen: KaufZone[] = [];
  private readonly starts: StartPunkt[] = [];
  private readonly glasListe: GlasScheibe[] = [];
  private readonly dekoListe: Deko[] = [];
  private readonly kameras: KameraPunkt[] = [];
  stimmung: Stimmung = { ...STANDARD_STIMMUNG };

  /** Fügt einen fertigen konvexen Körper hinzu und gibt seine Nummer zurück. */
  form(form: Konvex, stoff: Stoff, w: BlockWahl = {}): number {
    const nr = this.bloecke.length;
    this.bloecke.push({ form, material: stoffMaterial(w.oben ?? stoff), kern: stoffMaterial(stoff), maske: w.maske ?? MASKE_ALLES, glas: -1 });
    this.bilder.push({ oben: w.oben ?? stoff, unten: w.unten ?? stoff, seite: stoff, sichtbar: w.unsichtbar !== true, ton: w.ton ?? 1, rund: w.rund ?? null, fern: w.fern === true });
    return nr;
  }

  quader(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, stoff: Stoff, w: BlockWahl = {}): number {
    return this.form(konvexQuader(x0, y0, z0, x1, y1, z1), stoff, w);
  }

  /** Konvexer Körper aus beliebigen Eckpunkten. */
  huelle(punkte: readonly Punkt[], stoff: Stoff, w: BlockWahl = {}): number {
    return this.form(konvexAusPunkten(punkte), stoff, w);
  }

  /** Quader um seine senkrechte Mittelachse gedreht. (cx, cz) ist die Mitte, y0 die Unterkante. */
  drehQuader(cx: number, y0: number, cz: number, breite: number, hoehe: number, tiefe: number, grad: number, stoff: Stoff, w: BlockWahl = {}): number {
    if (grad % 90 === 0) {
      const quer = Math.abs(grad % 180) === 90;
      const bx = quer ? tiefe : breite;
      const bz = quer ? breite : tiefe;
      return this.quader(cx - bx / 2, y0, cz - bz / 2, cx + bx / 2, y0 + hoehe, cz + bz / 2, stoff, w);
    }
    const c = cos(grad * GRAD);
    const s = sin(grad * GRAD);
    const punkte: Punkt[] = [];
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      const lx = (sx * breite) / 2;
      const lz = (sz * tiefe) / 2;
      const x = cx + lx * c + lz * s;
      const z = cz - lx * s + lz * c;
      punkte.push([x, y0, z], [x, y0 + hoehe, z]);
    }
    return this.huelle(punkte, stoff, w);
  }

  /** Senkrechtes Prisma über einem konvexen Grundriss. */
  prisma(grundriss: readonly (readonly [number, number])[], y0: number, y1: number, stoff: Stoff, w: BlockWahl = {}): number {
    const punkte: Punkt[] = [];
    for (const [x, z] of grundriss) punkte.push([x, y0, z], [x, y1, z]);
    return this.huelle(punkte, stoff, w);
  }

  /** Stehender Zylinder. */
  zylinder(cx: number, cz: number, radius: number, y0: number, y1: number, stoff: Stoff, ecken = 16, w: BlockWahl = {}): number {
    return this.prisma(kreis(cx, cz, radius, ecken), y0, y1, stoff, { rund: { achse: 1, mitte: [cx, 0, cz] }, ...w });
  }

  /** Liegender Zylinder entlang x oder z. (quer, y) ist die Mittelachse. */
  walze(achse: 'x' | 'z', quer: number, y: number, radius: number, von: number, bis: number, stoff: Stoff, ecken = 16, w: BlockWahl = {}): number {
    const punkte: Punkt[] = [];
    for (const [q, h] of kreis(quer, y, radius, ecken)) {
      if (achse === 'x') punkte.push([von, h, q], [bis, h, q]);
      else punkte.push([q, h, von], [q, h, bis]);
    }
    return this.huelle(punkte, stoff, { rund: { achse: achse === 'x' ? 0 : 2, mitte: achse === 'x' ? [0, y, quer] : [quer, y, 0] }, ...w });
  }

  /** Massive Rampe, die in `richtung` von y0 auf y1 ansteigt. `boden` ist die Unterkante. */
  rampe(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, richtung: Himmelsrichtung, stoff: Stoff, w: BlockWahl & { boden?: number } = {}): number {
    const unten = w.boden ?? Math.min(y0, y1) - 0.2;
    const hoehe = (x: number, z: number): number => {
      const t = richtung === '+x' ? (x - x0) / (x1 - x0) : richtung === '-x' ? (x1 - x) / (x1 - x0) : richtung === '+z' ? (z - z0) / (z1 - z0) : (z1 - z) / (z1 - z0);
      return y0 + (y1 - y0) * t;
    };
    const punkte: Punkt[] = [];
    for (const [x, z] of [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ] as const) {
      punkte.push([x, unten, z], [x, hoehe(x, z), z]);
    }
    return this.huelle(punkte, stoff, w);
  }

  /**
   * Treppe, die in `richtung` von y0 auf y1 steigt. Sichtbar sind Stufen, laufen tut man auf einer unsichtbaren
   * Schräge darüber: So ruckelt die Kamera nicht und Bots kommen sauber hoch.
   */
  treppe(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, richtung: Himmelsrichtung, stoff: Stoff, w: BlockWahl & { stufen?: number; boden?: number } = {}): void {
    const stufen = w.stufen ?? Math.max(1, Math.round((y1 - y0) / 0.18));
    const boden = w.boden ?? y0 - 0.2;
    const hoehe = (y1 - y0) / stufen;
    const laengsX = richtung === '+x' || richtung === '-x';
    const laenge = laengsX ? x1 - x0 : z1 - z0;
    const maske = (w.maske ?? MASKE_ALLES) & ~MASKE_SPIELER;
    for (let i = 0; i < stufen; i++) {
      const a = (i / stufen) * laenge;
      const oben = y0 + (i + 1) * hoehe;
      const wahl: BlockWahl = { ...w, maske };
      if (richtung === '+x') this.quader(x0 + a, boden, z0, x0 + a + laenge / stufen, oben, z1, stoff, wahl);
      else if (richtung === '-x') this.quader(x1 - a - laenge / stufen, boden, z0, x1 - a, oben, z1, stoff, wahl);
      else if (richtung === '+z') this.quader(x0, boden, z0 + a, x1, oben, z0 + a + laenge / stufen, stoff, wahl);
      else this.quader(x0, boden, z1 - a - laenge / stufen, x1, oben, z1 - a, stoff, wahl);
    }
    this.rampe(x0, z0, x1, z1, y0, y1, richtung, stoff, { ...w, maske: MASKE_SPIELER, unsichtbar: true, boden });
  }

  /**
   * Gerade Wand von (x0, z0) nach (x1, z1), parallel zu einer Achse, mit rechteckigen Öffnungen für Türen und Fenster.
   */
  wand(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, dicke: number, stoff: Stoff, oeffnungen: readonly Oeffnung[] = [], w: BlockWahl = {}): void {
    const laengsX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const laenge = laengsX ? x1 - x0 : z1 - z0;
    const richtung = Math.sign(laenge);
    const l = Math.abs(laenge);
    const teil = (a: number, b: number, u: number, o: number): void => {
      if (b - a < 0.005 || o - u < 0.005) return;
      if (laengsX) this.quader(x0 + a * richtung, u, z0 - dicke / 2, x0 + b * richtung, o, z0 + dicke / 2, stoff, w);
      else this.quader(x0 - dicke / 2, u, z0 + a * richtung, x0 + dicke / 2, o, z0 + b * richtung, stoff, w);
    };
    const sortiert = [...oeffnungen].sort((a, b) => a.ab - b.ab);
    let stelle = 0;
    for (const o of sortiert) {
      teil(stelle, o.ab, y0, y1);
      teil(o.ab, o.ab + o.breite, y0, o.unten);
      teil(o.ab, o.ab + o.breite, o.oben, y1);
      stelle = o.ab + o.breite;
    }
    teil(stelle, l, y0, y1);
  }

  /** Zerbrechliche Scheibe. */
  glas(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number {
    const block = this.quader(x0, y0, z0, x1, y1, z1, 'glas', { maske: MASKE_GLAS });
    const nr = this.glasListe.length;
    this.bloecke[block]!.glas = nr;
    this.glasListe.push({ nr, block });
    return nr;
  }

  /** Unsichtbare Grenze, die nur Spieler (und auf Wunsch Kapseln) aufhält. */
  grenze(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, auchKapseln = false): void {
    this.quader(x0, y0, z0, x1, y1, z1, 'beton', { maske: auchKapseln ? MASKE_SPIELER | MASKE_KAPSEL : MASKE_SPIELER, unsichtbar: true });
  }

  /** Leiter an einer Wand. (nx, nz) zeigt von der Wand weg. Der Kletterbereich reicht 0,9 m über y1 hinaus. */
  leiter(x: number, z: number, breite: number, y0: number, y1: number, nx: number, nz: number): void {
    const tief = 0.62;
    const hx = nx !== 0 ? 0 : breite / 2;
    const hz = nz !== 0 ? 0 : breite / 2;
    const ax = x - hx + Math.min(0, nx * tief);
    const bx = x + hx + Math.max(0, nx * tief);
    const az = z - hz + Math.min(0, nz * tief);
    const bz = z + hz + Math.max(0, nz * tief);
    this.leitern.push({ min: [ax, y0, az], max: [bx, y1 + LEITER_UEBERSTAND, bz], nx, nz });
    this.dekoListe.push({ typ: 'leiter', pos: [x, y0, z], gier: 0, werte: { breite, hoehe: y1 - y0, nx, nz } });
  }

  lampe(art: LampenArt, x: number, y: number, z: number, w: LampenWahl = {}): number {
    const nr = this.lampen.length;
    const r = w.richtung ?? [0, -1, 0];
    const l = Math.sqrt(r[0] * r[0] + r[1] * r[1] + r[2] * r[2]);
    this.lampen.push({
      nr,
      art,
      pos: [x, y, z],
      richtung: [r[0] / l, r[1] / l, r[2] / l],
      achse: w.achse ?? [1, 0, 0],
      laenge: w.laenge ?? 0,
      farbe: farbeLinear(w.farbe ?? '#ffb35c'),
      staerke: w.staerke ?? 20,
      reichweite: w.reichweite ?? 14,
      kegelInnen: w.kegel?.[0] ?? 180,
      kegelAussen: w.kegel?.[1] ?? 180,
      kreis: w.kreis ?? 0,
      notlicht: w.notlicht ?? false,
    });
    return nr;
  }

  deko(typ: string, x: number, y: number, z: number, gierGrad = 0, werte: Deko['werte'] = {}): void {
    this.dekoListe.push({ typ, pos: [x, y, z], gier: gierGrad * GRAD, werte });
  }

  zone(name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    this.zonen.push({ name, min: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], max: [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)] });
  }

  knoten(id: 'A' | 'B', name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    this.knotenListe.push({ id, name, min: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], max: [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)] });
  }

  start(team: number, x: number, y: number, z: number, gierGrad: number): void {
    this.starts.push({ team, pos: [x, y, z], gier: gierGrad * GRAD });
  }

  kaufzone(team: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    this.kaufzonen.push({ team, min: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], max: [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)] });
  }

  kamera(name: string, x: number, y: number, z: number, gierGrad: number, neigungGrad: number): void {
    this.kameras.push({ name, pos: [x, y, z], gier: gierGrad * GRAD, neigung: neigungGrad * GRAD });
  }

  fertig(id: string, name: string): Karte {
    const min: Vek = [Infinity, Infinity, Infinity];
    const max: Vek = [-Infinity, -Infinity, -Infinity];
    this.bloecke.forEach((b, i) => {
      if (!this.bilder[i]!.sichtbar || this.bilder[i]!.fern) return;
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k]!, b.form.min[k]!);
        max[k] = Math.max(max[k]!, b.form.max[k]!);
      }
    });
    return {
      id,
      name,
      bloecke: this.bloecke,
      bilder: this.bilder,
      leitern: this.leitern,
      lampen: this.lampen,
      zonen: this.zonen,
      knoten: this.knotenListe,
      kaufzonen: this.kaufzonen,
      starts: this.starts,
      glas: this.glasListe,
      deko: this.dekoListe,
      kameras: this.kameras,
      stimmung: this.stimmung,
      grenzen: { min, max },
    };
  }
}

export { MASKE_ALLES, MASKE_KAPSEL, MASKE_KUGEL, MASKE_NEBEL, MASKE_SICHT, MASKE_SPIELER };
