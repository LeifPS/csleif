import { signal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { leererAnderer, type Klient } from '../../../shared/netz/klient.ts';
import { D_SCHARF, D_UEBERLADER } from '../../../shared/sim/dinge.ts';
import { TEAM_NULLPHASE } from '../../../shared/sim/spieler.ts';
import { einstellungen } from '../einstellungen.ts';
import type { Plan } from './plan.ts';

const PLAENE = import.meta.glob<{ default: Plan }>('../../erzeugt/plaene/*.json');

/** Bildpunkte je Meter, in denen jedes Stockwerk einmal vorgemalt wird. */
const FEIN = 8;
/** So viele Meter sieht man nach vorn. */
const WEIT = 30;
/** Der eigene Pfeil sitzt unter der Mitte: Wichtig ist, was vor einem liegt. */
const TIEFER = 0.66;

const EIGEN = '#dfe9f5';
const TEAM = ['', '#ff7ab9', '#1fe0cf'];
const NATRIUM = '#ffb45e';
const WARNUNG = '#ff5a36';

interface Gemalt {
  plan: Plan;
  /** Je Stockwerk einmal hervorgehoben und einmal zurückgenommen. */
  da: HTMLCanvasElement[];
  fern: HTMLCanvasElement[];
}

const da = signal(false);
let gemalt: Gemalt | null = null;
let feld: HTMLCanvasElement | null = null;
const z = leererAnderer();

function male(p: Plan, i: number, flaeche: string, rand: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = p.b * FEIN;
  c.height = p.t * FEIN;
  const g = c.getContext('2d')!;
  g.scale(FEIN / 10, FEIN / 10);
  const weg = new Path2D(p.stockwerke[i]!.d);
  g.fillStyle = flaeche;
  g.fill(weg, 'evenodd');
  g.strokeStyle = rand;
  g.lineWidth = 3.4;
  g.lineJoin = 'round';
  g.stroke(weg);
  return c;
}

/** Holt den Plan einer Karte. Karten ohne Plan zeigen keine Minikarte. */
export async function ladeMinikarte(karte: string): Promise<void> {
  gemalt = null;
  da.value = false;
  const hole = PLAENE[`../../erzeugt/plaene/${karte}.json`];
  if (hole === undefined) return;
  const plan = (await hole()).default;
  gemalt = {
    plan,
    da: plan.stockwerke.map((_, i) => male(plan, i, 'rgb(72 106 145 / 88%)', '#b9cbe0')),
    fern: plan.stockwerke.map((_, i) => male(plan, i, 'rgb(38 58 84 / 80%)', 'rgb(127 148 173 / 45%)')),
  };
  da.value = true;
}

/** Einmal je Bild: Karte um `b` herum, die Blickrichtung zeigt nach oben. */
export function zeichneMinikarte(k: Klient, b: { x: number; y: number; z: number; gier: number }, boden: number, jetzt: number): void {
  if (gemalt === null || feld === null) return;
  const { plan } = gemalt;
  const f = Math.min(2, devicePixelRatio);
  const w = Math.round(feld.clientWidth * f);
  const h = Math.round(feld.clientHeight * f);
  if (w === 0) return;
  if (feld.width !== w || feld.height !== h) {
    feld.width = w;
    feld.height = h;
  }
  const g = feld.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, w, h);
  const m = (h * TIEFER) / WEIT;
  const gier = einstellungen.peek().karteDrehen ? b.gier : 0;
  const cx = w / 2;
  const cy = einstellungen.peek().karteDrehen ? h * TIEFER : h / 2;
  const c = Math.cos(gier);
  const s = Math.sin(gier);
  const px = (x: number, zz: number): number => cx + ((x - b.x) * c - (zz - b.z) * s) * m;
  const py = (x: number, zz: number): number => cy + ((x - b.x) * s + (zz - b.z) * c) * m;

  let hier = plan.stockwerke.findIndex((q) => boden <= q.bis);
  if (hier < 0) hier = plan.stockwerke.length - 1;
  g.setTransform(c * m, s * m, -s * m, c * m, px(plan.x, plan.z), py(plan.x, plan.z));
  plan.stockwerke.forEach((_, i) => {
    if (i !== hier) g.drawImage(gemalt!.fern[i]!, 0, 0, plan.b, plan.t);
  });
  g.drawImage(gemalt.da[hier]!, 0, 0, plan.b, plan.t);
  g.setTransform(1, 0, 0, 1, 0, 0);

  const e = f * (feld.clientHeight / 200);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${Math.round(19 * e)}px "Barlow Condensed", sans-serif`;
  const rand = 13 * e;
  const st = k.stand?.modus === 'match' ? k.stand : null;
  k.karte!.knoten.forEach((q, i) => {
    const x = (q.min[0] + q.max[0]) / 2;
    const zz = (q.min[2] + q.max[2]) / 2;
    const u = Math.max(rand, Math.min(w - rand, px(x, zz)));
    const v = Math.max(rand, Math.min(h - rand, py(x, zz)));
    const laeuft = st?.scharf?.knoten === i;
    g.fillStyle = laeuft ? WARNUNG : 'rgb(11 18 29 / 78%)';
    g.fillRect(u - 9 * e, v - 10 * e, 18 * e, 20 * e);
    g.fillStyle = laeuft ? '#fff' : NATRIUM;
    g.fillText(q.id, u, v + e);
  });

  const team = k.ich.team;
  for (const { d } of k.dinge.values()) {
    if (d.art !== D_SCHARF && !(d.art === D_UEBERLADER && team === TEAM_NULLPHASE)) continue;
    raute(g, klemmeAuf(px(d.x, d.z), 7 * e, w), klemmeAuf(py(d.x, d.z), 7 * e, h), 5.5 * e);
  }

  const ich = k.willkommen!.nr;
  for (const p of k.mitspieler) {
    if (p.nr === ich || p.team !== team || !k.holeAnderen(p.nr, jetzt, z)) continue;
    const u = px(z.x, z.z);
    const v = py(z.x, z.z);
    // Wer außerhalb liegt, bleibt als halber Punkt am Rand sichtbar.
    const drin = u > 0 && u < w && v > 0 && v < h;
    const stock = plan.stockwerke.findIndex((q) => z.y <= q.bis);
    g.globalAlpha = drin ? (stock === hier ? 1 : 0.6) : 0.5;
    pfeil(g, klemmeAuf(u, 2 * e, w), klemmeAuf(v, 2 * e, h), gier - z.gier, 5.4 * e, TEAM[team]!);
    if (z.ueberlader) raute(g, klemmeAuf(u, 6 * e, w), klemmeAuf(v - 8 * e, 6 * e, h), 3.8 * e);
    g.globalAlpha = 1;
  }
  pfeil(g, cx, cy, gier - b.gier, 7 * e, EIGEN);
}

const klemmeAuf = (v: number, r: number, bis: number): number => Math.max(r, Math.min(bis - r, v));

/** Punkt mit Spitze in Blickrichtung. `w` zählt im Uhrzeigersinn ab oben. */
function pfeil(g: CanvasRenderingContext2D, x: number, y: number, w: number, r: number, farbe: string): void {
  g.save();
  g.translate(x, y);
  g.rotate(w);
  g.beginPath();
  g.moveTo(0, -1.7 * r);
  g.lineTo(0.92 * r, -0.4 * r);
  g.arc(0, 0, r, -0.41, Math.PI + 0.41);
  g.closePath();
  g.fillStyle = farbe;
  g.strokeStyle = '#0b121d';
  g.lineWidth = r * 0.4;
  g.stroke();
  g.fill();
  g.restore();
}

function raute(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  g.moveTo(x, y - r);
  g.lineTo(x + r, y);
  g.lineTo(x, y + r);
  g.lineTo(x - r, y);
  g.closePath();
  g.strokeStyle = '#0b121d';
  g.lineWidth = r * 0.5;
  g.stroke();
  g.fillStyle = WARNUNG;
  g.fill();
}

export function Minikarte() {
  const el = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    feld = el.current;
    return () => {
      feld = null;
    };
  }, [da.value]);
  return da.value ? <canvas ref={el} class="minikarte" aria-hidden="true" /> : null;
}
