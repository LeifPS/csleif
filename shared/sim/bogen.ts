import type { BogenDaten, MaterialDaten } from '../daten/daten.ts';
import { MASKE_SPIELER, neuerTreffer } from '../welt/kollision.ts';
import type { Welt } from '../welt/welt.ts';
import { TAKT_RATE } from './bewegung.ts';

/** Kantenlänge eines Feldes in m. */
export const BOGEN_FELD = 0.5;
/** Höher als das greift der Strom nicht: Wer springt oder auf einer Kiste steht, ist sicher. */
const GREIFT = 0.4;
/** Größte Stufe, über die der Strom springt. */
const STUFE = 0.5;

export interface BogenFeld {
  x: number;
  y: number;
  z: number;
  /** Weg vom Einschlag, für die Ausbreitung im Bild. */
  weg: number;
  leitet: boolean;
}

const t = neuerTreffer();

/**
 * Boden unter Strom. Der Strom kriecht vom Einschlag über den Boden, auf Metall und Wasser fast dreimal so weit.
 * Raum, Client und Bots rechnen dieselben Felder aus.
 */
export class Bogenflaeche {
  readonly nr: number;
  readonly von: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly ab: number;
  readonly bis: number;
  readonly felder: BogenFeld[] = [];
  private readonly nach = new Map<number, BogenFeld[]>();

  constructor(nr: number, von: number, welt: Welt, daten: BogenDaten, materialien: readonly MaterialDaten[], x: number, y: number, z: number, ab: number) {
    this.nr = nr;
    this.von = von;
    this.x = x;
    this.y = y;
    this.z = z;
    this.ab = ab;
    this.bis = ab + daten.dauer * TAKT_RATE;
    const erstes = boden(welt, materialien, Math.round(x / BOGEN_FELD), Math.round(z / BOGEN_FELD), y, 1.5) ?? { x, y, z, weg: 0, leitet: false };
    const offen: BogenFeld[] = [erstes];
    const beste = new Map<number, number>();
    const nummern = new Map<BogenFeld, number>();
    const kennung = (ix: number, iz: number, iy: number): number => (iy + 512) * 4194304 + (iz + 1024) * 2048 + (ix + 1024);
    const nummer = (f: BogenFeld): number => kennung(Math.round(f.x / BOGEN_FELD), Math.round(f.z / BOGEN_FELD), Math.round(f.y / 1.5));
    beste.set(nummer(erstes), 0);
    nummern.set(erstes, 0);
    let folge = 1;
    while (offen.length > 0 && this.felder.length < daten.zellen) {
      let k = 0;
      for (let i = 1; i < offen.length; i++) {
        const a = offen[i]!;
        const b = offen[k]!;
        if (a.weg < b.weg || (a.weg === b.weg && nummern.get(a)! < nummern.get(b)!)) k = i;
      }
      const f = offen[k]!;
      offen[k] = offen[offen.length - 1]!;
      offen.pop();
      if (beste.get(nummer(f)) !== f.weg) continue;
      this.felder.push(f);
      const ix = Math.round(f.x / BOGEN_FELD);
      const iz = Math.round(f.z / BOGEN_FELD);
      const spalte = (iz + 1024) * 2048 + ix + 1024;
      const liste = this.nach.get(spalte);
      if (liste === undefined) this.nach.set(spalte, [f]);
      else liste.push(f);
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const n = boden(welt, materialien, ix + dx, iz + dz, f.y, STUFE);
          if (n === null) continue;
          const lang = Math.sqrt(dx * dx + dz * dz) * BOGEN_FELD;
          n.weg = f.weg + lang * (n.leitet && f.leitet ? daten.leitung : 1);
          if (n.weg > daten.radius) continue;
          const nr2 = nummer(n);
          const bisher = beste.get(nr2);
          if (bisher !== undefined && bisher <= n.weg) continue;
          if (!welt.streckeFrei(f.x, f.y + 0.3, f.z, n.x, n.y + 0.3, n.z, MASKE_SPIELER)) continue;
          beste.set(nr2, n.weg);
          nummern.set(n, folge++);
          offen.push(n);
        }
    }
  }

  /** Steht jemand mit den Füßen hier (Höhe `y`) auf einem Feld unter Strom? */
  trifft(x: number, y: number, z: number): boolean {
    const liste = this.nach.get((Math.round(z / BOGEN_FELD) + 1024) * 2048 + Math.round(x / BOGEN_FELD) + 1024);
    if (liste === undefined) return false;
    for (const f of liste) if (y > f.y - 0.35 && y < f.y + GREIFT) return true;
    return false;
  }
}

/** Boden nahe der Höhe `y`, oder null, wenn dort eine Wand oder ein Abgrund ist. */
function boden(welt: Welt, materialien: readonly MaterialDaten[], ix: number, iz: number, y: number, tiefer: number): BogenFeld | null {
  const x = ix * BOGEN_FELD;
  const z = iz * BOGEN_FELD;
  welt.fahreKasten(x, y + STUFE + 0.05, z, x, y - tiefer - 0.05, z, 0, 0, 0, MASKE_SPIELER, t);
  if (t.startFest || t.anteil === 1 || t.ny < 0.6) return null;
  const b = welt.block(t.block, t.koerper);
  return { x, y: Math.fround(y + STUFE + 0.05 - (STUFE + tiefer + 0.1) * t.anteil), z, weg: 0, leitet: materialien[b.material]!.leitet };
}
