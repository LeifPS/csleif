/** Bringt die starren Teile einer Figur an ihre Gelenke. Reine Rechnung ohne three, deshalb auch in Prüfbildern nutzbar. */
import {
  G_BECKEN,
  G_BRUST_OBEN,
  G_BRUST_UNTEN,
  G_ELLBOGEN_L,
  G_ELLBOGEN_R,
  G_FUSS_L,
  G_FUSS_R,
  G_HAND_L,
  G_HAND_R,
  G_HUEFTE_L,
  G_HUEFTE_R,
  G_KNIE_L,
  G_KNIE_R,
  G_KOPF,
  G_SCHULTER_L,
  G_SCHULTER_R,
} from '../../../shared/sim/haltung.ts';

export const FIGUR_TEILE = ['kopf', 'brust', 'becken', 'oberarmL', 'oberarmR', 'unterarmL', 'unterarmR', 'handL', 'handR', 'oberschenkelL', 'oberschenkelR', 'unterschenkelL', 'unterschenkelR', 'fussL', 'fussR'] as const;
export type FigurTeil = (typeof FIGUR_TEILE)[number];
export const ZAHL_TEILE = FIGUR_TEILE.length;
/** Zahlen je Teil: drei Zeilen einer 3x4-Matrix. */
export const JE_TEIL = 12;

export type V = [number, number, number];

const T = Object.fromEntries(FIGUR_TEILE.map((n, i) => [n, i])) as Record<FigurTeil, number>;

export const minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const plus = (a: V, b: V, f = 1): V => [a[0] + b[0] * f, a[1] + b[1] * f, a[2] + b[2] * f];
export const kreuz = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const skalar = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const laenge = (a: V): number => Math.sqrt(skalar(a, a));
export const einheit = (a: V, ersatz: V = [0, 1, 0]): V => {
  const l = laenge(a);
  return l < 1e-6 ? ersatz : [a[0] / l, a[1] / l, a[2] / l];
};
const gelenk = (g: Float64Array, i: number): V => [g[i * 3]!, g[i * 3 + 1]!, g[i * 3 + 2]!];

/** Schreibt eine Lage aus Ort, rechter und oberer Achse. Vorn ist -z. */
export function schreibe(aus: Float32Array, o: number, ort: V, rechts: V, oben: V, hinten: V): void {
  for (let z = 0; z < 3; z++) {
    aus[o + z * 4] = rechts[z]!;
    aus[o + z * 4 + 1] = oben[z]!;
    aus[o + z * 4 + 2] = hinten[z]!;
    aus[o + z * 4 + 3] = ort[z]!;
  }
}

/** Achsen aus der Richtung `oben` und einer ungefähren Richtung nach vorn. */
function achsen(oben: V, vorn: V): [V, V, V] {
  const h = einheit(plus([0, 0, 0], plus(vorn, oben, -skalar(vorn, oben)), -1), [0, 0, 1]);
  return [einheit(kreuz(oben, h)), oben, h];
}

/** Abgewinkeltes Gelenk zwischen a und b. */
export function knick(a: V, b: V, la: number, lb: number, hin: V): V {
  const r = minus(b, a);
  const d = Math.max(1e-5, laenge(r));
  const n: V = [r[0] / d, r[1] / d, r[2] / d];
  const l = Math.min(la + lb - 1e-4, Math.max(Math.abs(la - lb) + 1e-4, d));
  const c = Math.max(-1, Math.min(1, (la * la + l * l - lb * lb) / (2 * la * l)));
  const s = Math.sqrt(1 - c * c);
  const q = einheit(plus(hin, n, -skalar(hin, n)), [0, -1, 0]);
  return [a[0] + (n[0] * c + q[0] * s) * la, a[1] + (n[1] * c + q[1] * s) * la, a[2] + (n[2] * c + q[2] * s) * la];
}

export interface KopfRichtung {
  gier: number;
  neigung: number;
}

/** Lage einer Hand oder Waffe: Ort und Achsen. */
export interface Lage {
  ort: V;
  rechts: V;
  oben: V;
  hinten: V;
}
export const punktIn = (l: Lage, p: readonly number[]): V => [
  l.ort[0] + l.rechts[0] * p[0]! + l.oben[0] * p[1]! + l.hinten[0] * p[2]!,
  l.ort[1] + l.rechts[1] * p[0]! + l.oben[1] * p[1]! + l.hinten[1] * p[2]!,
  l.ort[2] + l.rechts[2] * p[0]! + l.oben[2] * p[1]! + l.hinten[2] * p[2]!,
];

export interface Haende {
  links: Lage;
  rechts: Lage;
}

/** Handgelenk in der Hand: Hier endet der Unterarm. */
const GELENK_R: V = [0.026, -0.05, 0.05];
const GELENK_L: V = [0, -0.02, 0.06];
const OBERARM = 0.29;
const UNTERARM = 0.27;

/**
 * Rechnet aus den Gelenken die Lage aller Teile. Mit `haende` greifen die Arme an die Waffe,
 * ohne folgen sie den Gelenken (zusammengesackte Figur). `kopf` null: Der Kopf folgt dem Rumpf.
 */
export function figurMatrizen(g: Float64Array, haende: Haende | null, kopf: KopfRichtung | null, aus: Float32Array, ab = 0): void {
  const setze = (teil: number, ort: V, a: readonly [V, V, V]): void => schreibe(aus, ab + teil * JE_TEIL, ort, a[0], a[1], a[2]);
  const sl = gelenk(g, G_SCHULTER_L);
  const sr = gelenk(g, G_SCHULTER_R);
  const bo = gelenk(g, G_BRUST_OBEN);
  const bu = gelenk(g, G_BRUST_UNTEN);
  const be = gelenk(g, G_BECKEN);
  const hl = gelenk(g, G_HUEFTE_L);
  const hr = gelenk(g, G_HUEFTE_R);
  const rechtsOben = minus(sr, sl);
  const rueckgrat = einheit(minus(bo, bu));
  const vornBrust = einheit(kreuz(rueckgrat, einheit(rechtsOben)), [0, 0, -1]);
  const brust = achsen(rueckgrat, vornBrust);
  setze(T.brust, bo, brust);
  const lende = einheit(minus(bu, be));
  const vornBecken = einheit(kreuz(lende, einheit(minus(hr, hl))), vornBrust);
  setze(T.becken, be, achsen(lende, vornBecken));

  const ko = gelenk(g, G_KOPF);
  if (kopf !== null) {
    // Kopf nickt etwas weniger als die Waffe
    const n = kopf.neigung * 0.8;
    const [sg, cg, sn, cn] = [Math.sin(kopf.gier), Math.cos(kopf.gier), Math.sin(n), Math.cos(n)];
    setze(T.kopf, ko, [[cg, 0, -sg], [sg * sn, cn, cg * sn], [sg * cn, -sn, cg * cn]]);
  } else setze(T.kopf, ko, achsen(einheit(minus(ko, bo), rueckgrat), vornBrust));

  const arm = (schulter: V, links: boolean): void => {
    const s = links ? -1 : 1;
    const h = haende === null ? null : links ? haende.links : haende.rechts;
    let hand: V;
    let ellbogen: V;
    if (h === null) {
      ellbogen = gelenk(g, links ? G_ELLBOGEN_L : G_ELLBOGEN_R);
      hand = gelenk(g, links ? G_HAND_L : G_HAND_R);
    } else {
      hand = punktIn(h, links ? GELENK_L : GELENK_R);
      const hin: V = [brust[0][0] * s * (links ? 0.35 : 0.75), -1, brust[0][2] * s * (links ? 0.35 : 0.75)];
      ellbogen = knick(schulter, hand, OBERARM, UNTERARM, hin);
    }
    const oa = einheit(minus(schulter, ellbogen));
    setze(links ? T.oberarmL : T.oberarmR, schulter, achsen(oa, plus(vornBrust, [0, 0.6, 0])));
    const ua = einheit(minus(ellbogen, hand));
    setze(links ? T.unterarmL : T.unterarmR, ellbogen, achsen(ua, plus(vornBrust, [0, 0.6, 0])));
    if (h !== null) setze(links ? T.handL : T.handR, h.ort, [h.rechts, h.oben, h.hinten]);
    else {
      const a = achsen(einheit(plus(vornBrust, ua, -skalar(vornBrust, ua))), einheit(minus(hand, ellbogen)));
      const o = links ? GELENK_L : GELENK_R;
      const l: Lage = { ort: [0, 0, 0], rechts: a[0], oben: a[1], hinten: a[2] };
      setze(links ? T.handL : T.handR, minus(hand, punktIn(l, o)), a);
    }
  };
  arm(sl, true);
  arm(sr, false);

  const bein = (h: number, k: number, f: number, ot: number, ut: number, ft: number): void => {
    const huefte = gelenk(g, h);
    const knie = gelenk(g, k);
    const fuss = gelenk(g, f);
    const vorKnie = einheit(plus(minus(knie, plus(huefte, minus(fuss, huefte), 0.5)), vornBecken, 0.05), vornBecken);
    const o = einheit(minus(huefte, knie));
    const u = einheit(minus(knie, fuss));
    setze(ot, huefte, achsen(o, vorKnie));
    setze(ut, knie, achsen(u, vorKnie));
    // Fuß flach, beim Abrollen folgt er dem Schienbein ein Stück
    const flach = einheit([u[0] * 0.35, 1, u[2] * 0.35]);
    setze(ft, fuss, kopf !== null ? achsen(einheit([flach[0], flach[1], flach[2]]), einheit([vornBecken[0], 0, vornBecken[2]], vornBrust)) : achsen(u, vorKnie));
  };
  bein(G_HUEFTE_L, G_KNIE_L, G_FUSS_L, T.oberschenkelL, T.unterschenkelL, T.fussL);
  bein(G_HUEFTE_R, G_KNIE_R, G_FUSS_R, T.oberschenkelR, T.unterschenkelR, T.fussR);
}

export type Haltung = 'pistole' | 'gewehr' | 'werkzeug';

/** Was die Darstellung über eine Waffe wissen muss, um sie zu halten. */
export interface GriffDaten {
  haltung: Haltung;
  vorne: readonly number[];
  magazin: readonly number[];
}

/** Ankerpunkte und Bewegungswege einer Waffe. Der Griff liegt am Ursprung, -z zeigt zur Mündung. */
export interface WaffenZusatz {
  haltung: Haltung;
  muendung: number[];
  auswurf: number[];
  vorne: number[];
  magazin: number[];
  magazinWeg: number[];
  hub: number;
  dreher: { mitte: number[]; achse: number[]; grad: number } | null;
}

export interface HaltungsAktion {
  /** 0 bis 1: Waffe gesenkt (beim Ziehen, Anschließen, Entladen). */
  gesenkt: number;
  /** 0 bis 1: linke Hand am Magazin. */
  laden: number;
  /** Rückstoß in Metern nach hinten. */
  stoss: number;
  /** 0 bis 1: Ausholen und Zuschlagen. */
  schlag: number;
}

/** Lage der Waffe in den Händen einer Figur und der Hände daran. */
export function haltWaffe(g: Float64Array, gier: number, neigung: number, w: GriffDaten, a: HaltungsAktion, waffe: Lage, haende: Haende): void {
  const bo = gelenk(g, G_BRUST_OBEN);
  const kopf = gelenk(g, G_KOPF);
  const n = neigung - a.gesenkt * 0.95 + a.schlag * 0.8;
  const gi = gier + (a.gesenkt * 0.35 + (w.haltung === 'werkzeug' ? 0.12 : 0));
  const [sg, cg, sn, cn] = [Math.sin(gi), Math.cos(gi), Math.sin(n), Math.cos(n)];
  const rechts: V = [cg, 0, -sg];
  const vorn: V = [-sg * cn, sn, -cg * cn];
  const oben: V = [sg * sn, cn, cg * sn];
  // Drehpunkt ist die Schulterlinie in Kopfmitte, wie bei den Gelenken der Simulation.
  const [vor, seit, hoch] = w.haltung === 'gewehr' ? [0.25, 0.115, 0.0] : w.haltung === 'pistole' ? [0.43, 0.05, 0.075] : [0.36, 0.17, -0.02];
  const drehpunkt: V = [kopf[0], bo[1] + 0.06, kopf[2]];
  let ort = plus(plus(plus(drehpunkt, vorn, vor - a.stoss), rechts, seit), oben, hoch);
  ort = plus(ort, [0, -1, 0], a.gesenkt * 0.1);
  waffe.ort = ort;
  waffe.rechts = rechts;
  waffe.oben = oben;
  waffe.hinten = [-vorn[0], -vorn[1], -vorn[2]];
  haende.rechts.ort = ort;
  haende.rechts.rechts = rechts;
  haende.rechts.oben = oben;
  haende.rechts.hinten = waffe.hinten;
  // Linke Hand: am Vorderschaft, am Griff oder unterwegs zum Magazin
  const l = haende.links;
  const am: V = w.haltung === 'gewehr' ? [w.vorne[0]!, w.vorne[1]!, w.vorne[2]!] : w.haltung === 'pistole' ? [-0.012, -0.07, 0.004] : [-0.3, -0.06, 0.12];
  const mag: V = [w.magazin[0]!, w.magazin[1]! - 0.03, w.magazin[2]!];
  const t = a.laden;
  let ziel = punktIn(waffe, [am[0] + (mag[0] - am[0]) * t, am[1] + (mag[1] - am[1]) * t, am[2] + (mag[2] - am[2]) * t]);
  // Nur so weit, wie der Arm reicht: Die Hand rutscht am Schaft zurück.
  const schulter = gelenk(g, G_SCHULTER_L);
  for (let i = 0; i < 6 && laenge(minus(ziel, schulter)) > OBERARM + UNTERARM + 0.03; i++) ziel = plus(ziel, waffe.hinten, 0.03);
  l.ort = ziel;
  l.rechts = rechts;
  l.oben = oben;
  l.hinten = waffe.hinten;
}

export const neueLage = (): Lage => ({ ort: [0, 0, 0], rechts: [1, 0, 0], oben: [0, 1, 0], hinten: [0, 0, 1] });
