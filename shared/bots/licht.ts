import type { Karte, Lampe } from '../karten/karte.ts';
import { GRAD, cos, exp, klemme, weich } from '../mathe/mathe.ts';
import type { NavNetz } from '../nav/netz.ts';
import { lampenLeistung, type Strom } from '../sim/stromnetz.ts';
import { MASKE_SICHT } from '../welt/kollision.ts';
import type { Welt } from '../welt/welt.ts';

/** Lampen, die auf einer Fläche zusammen fast das ganze Licht machen. */
const LAMPEN_JE_FLAECHE = 5;
/** Beleuchtung, bei der man rund zwei Drittel so gut sieht wie im vollen Licht. */
const HALB_HELL = 0.45;
/** Mondlicht und Streulicht: Ganz schwarz wird es nirgends. */
const GRUNDLICHT = 0.08;

/**
 * Wie hell es für Bots auf jeder Fläche der Karte ist. Welche Lampe wohin scheint, wird einmal berechnet;
 * wie stark sie gerade brennt, kommt aus dem Stromnetz des Matches. So sehen Bots dasselbe Licht wie die Spieler.
 */
export class BotLicht {
  private readonly lampen: readonly Lampe[];
  private readonly nr: Uint16Array;
  private readonly anteil: Float32Array;
  private readonly netz: NavNetz;

  constructor(karte: Karte, welt: Welt, netz: NavNetz) {
    this.lampen = karte.lampen;
    this.netz = netz;
    const n = netz.flaechen.length;
    this.nr = new Uint16Array(n * LAMPEN_JE_FLAECHE);
    this.anteil = new Float32Array(n * LAMPEN_JE_FLAECHE);
    for (let f = 0; f < n; f++) {
      const m = netz.mitte(f);
      const beste = karte.lampen
        .map((l) => ({ nr: l.nr, hell: beitrag(l, welt, m.x, m.y + 1, m.z) }))
        .filter((l) => l.hell > 0.01)
        .sort((a, b) => b.hell - a.hell || a.nr - b.nr)
        .slice(0, LAMPEN_JE_FLAECHE);
      beste.forEach((l, i) => {
        this.nr[f * LAMPEN_JE_FLAECHE + i] = l.nr;
        this.anteil[f * LAMPEN_JE_FLAECHE + i] = l.hell;
      });
    }
  }

  /** 0 ist finster, 1 gut beleuchtet. */
  bei(x: number, y: number, z: number, strom: Strom, takt: number): number {
    const f = this.netz.flaecheBei(x, y, z);
    if (f < 0) return 1;
    let summe = GRUNDLICHT;
    for (let i = f * LAMPEN_JE_FLAECHE; i < (f + 1) * LAMPEN_JE_FLAECHE; i++) {
      const a = this.anteil[i]!;
      if (a === 0) break;
      const l = this.nr[i]!;
      summe += a * lampenLeistung(strom, takt, l, this.lampen[l]!);
    }
    return 1 - exp(-summe / HALB_HELL);
  }
}

function beitrag(l: Lampe, welt: Welt, x: number, y: number, z: number): number {
  const dx = l.pos[0] - x;
  const dy = l.pos[1] - y;
  const dz = l.pos[2] - z;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 >= l.reichweite * l.reichweite) return 0;
  const d = Math.sqrt(d2);
  let kegel = 1;
  if (l.kegelAussen < 180) {
    const c = -(dx * l.richtung[0] + dy * l.richtung[1] + dz * l.richtung[2]) / Math.max(1e-3, d);
    kegel = weich(cos(l.kegelAussen * GRAD), cos(l.kegelInnen * GRAD), c);
  }
  if (kegel <= 0) return 0;
  if (!welt.streckeFrei(x, y, z, l.pos[0] + l.richtung[0] * 0.05, l.pos[1] + l.richtung[1] * 0.05, l.pos[2] + l.richtung[2] * 0.05, MASKE_SICHT)) return 0;
  const w = klemme(d / l.reichweite, 0, 1);
  const fenster = 1 - w * w * w * w;
  return (l.staerke / Math.max(0.25, d2)) * fenster * fenster * kegel;
}
