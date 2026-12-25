import { Koerper } from './koerper.ts';
import type { Punkt3 } from './matrix.ts';
import { einwaerts, gedreht, gestreckt, kreuzungsfrei, linksherum, sauber, schwerpunkt, trianguliere, verdichtet, verschoben, type Ort2, type Umriss } from './umriss.ts';

/** Ein Schnitt durch die Hülle quer zur Achse. */
export interface Querschnitt {
  /** Lage entlang der Achse. */
  bei: number;
  umriss: Umriss;
  /** Wirken in dieser Reihenfolge auf den Umriss: strecken, drehen (Grad), verschieben. */
  skala?: number | readonly [number, number];
  drehung?: number;
  versatz?: readonly [number, number];
}

export interface HuellenMasse {
  /** Zusätzliche, weich interpolierte Ringe zwischen zwei Querschnitten. */
  zwischen: number;
  /** Höhe der runden Kappen am Anfang und am Ende, 0 bleibt flach. */
  kappen: readonly [number, number];
  /** Fase an flachen Enden. */
  fasen: readonly [number, number];
  weich: number;
}

interface Ring {
  z: number;
  p: Ort2[];
}

export function baueHuelle(schnitte: readonly Querschnitt[], w: HuellenMasse): Koerper {
  if (schnitte.length < 2) throw new Error('huelle: Es braucht mindestens zwei Querschnitte.');
  const steigend = schnitte[schnitte.length - 1]!.bei >= schnitte[0]!.bei;
  const folge = steigend ? schnitte : [...schnitte].reverse();
  const [kappen, fasen] = steigend ? [w.kappen, w.fasen] : [[...w.kappen].reverse(), [...w.fasen].reverse()];
  const zahlen = folge.map((s) => sauber(s.umriss, true).length);
  if (zahlen.some((z) => z !== zahlen[0])) throw new Error(`huelle: Alle Querschnitte brauchen gleich viele Punkte, hier sind es ${zahlen.join(', ')}. \`abgetastet\` gleicht sie an.`);
  let bisher: Umriss | null = null;
  const fest = folge.map((s, i): Ring => {
    if (i > 0 && s.bei < folge[i - 1]!.bei) throw new Error('huelle: `bei` muss von Schnitt zu Schnitt steigen oder durchgehend fallen.');
    let u = linksherum(sauber(s.umriss, true));
    if (bisher !== null) u = eingepasst(u, bisher);
    bisher = u;
    const [sx, sy] = typeof s.skala === 'object' ? s.skala : [s.skala ?? 1, s.skala ?? 1];
    const [dx, dy] = s.versatz ?? [0, 0];
    return { z: s.bei, p: verschoben(gedreht(gestreckt(u, sx, sy), s.drehung ?? 0), dx, dy).map((q): Ort2 => [q[0], q[1]]) };
  });
  const ringe = w.zwischen > 0 ? verfeinert(fest, w.zwischen) : fest;

  const k = new Koerper();
  const an = (r: Ring, i: number): Punkt3 => [...r.p[i]!, r.z];
  const band = (a: Ring, b: Ring, fase: boolean): void => {
    a.p.forEach((_, i) => {
      const j = (i + 1) % a.p.length;
      viereck(k, an(a, i), an(a, j), an(b, j), an(b, i), fase);
    });
  };
  const flach = (r: Ring, richtung: number): void => {
    const p = verdichtet(r.p);
    if (p.length < 3) return;
    const t = trianguliere(p);
    for (let i = 0; i < t.length; i += 3) {
      const d = [0, 1, 2].map((j): Punkt3 => [...p[t[i + j]!]!, r.z]);
      k.flaeche(richtung < 0 ? d.reverse() : d, null);
    }
  };
  // Enden: Fase kürzt den Körper, die runde Kappe kommt obendrauf.
  for (const [ende, richtung] of [[0, -1], [1, 1]] as const) {
    const rand = ende === 0 ? ringe[0]! : ringe[ringe.length - 1]!;
    const innen = ende === 0 ? ringe[1]! : ringe[ringe.length - 2]!;
    const [hoehe, wunsch] = [kappen[ende]!, fasen[ende]!];
    if (hoehe > 0) {
      const [mx, my] = schwerpunkt(rand.p);
      const stufen = Math.max(3, Math.round(rand.p.length / 5));
      let unten = rand;
      for (let s = 1; s <= stufen; s++) {
        const f = ((s / stufen) * Math.PI) / 2;
        const c = s === stufen ? 0 : Math.cos(f);
        const oben: Ring = { z: rand.z + richtung * hoehe * Math.sin(f), p: rand.p.map((q): Ort2 => [mx + (q[0] - mx) * c, my + (q[1] - my) * c]) };
        if (richtung > 0) band(unten, oben, false);
        else band(oben, unten, false);
        unten = oben;
      }
      continue;
    }
    let fase = Math.min(wunsch, 0.45 * Math.abs(rand.z - innen.z));
    while (fase > 1e-6 && !faseGeht(rand.p, fase)) fase *= 0.8;
    if (fase > 1e-6) {
      const f = fase / Math.abs(rand.z - innen.z);
      const kante: Ring = { z: rand.z - richtung * fase, p: rand.p.map((q, i): Ort2 => [q[0] + (innen.p[i]![0] - q[0]) * f, q[1] + (innen.p[i]![1] - q[1]) * f]) };
      const stirn: Ring = { z: rand.z, p: einwaerts(rand.p, fase) };
      if (richtung > 0) band(kante, stirn, true);
      else band(stirn, kante, true);
      flach(stirn, richtung);
      if (ende === 0) ringe[0] = kante;
      else ringe[ringe.length - 1] = kante;
    } else flach(rand, richtung);
  }
  for (let i = 0; i + 1 < ringe.length; i++) band(ringe[i]!, ringe[i + 1]!, false);
  k.glaette(w.weich);
  return k;
}

function faseGeht(p: Umriss, d: number): boolean {
  const neu = verdichtet(einwaerts(p, d));
  return neu.length > 2 && kreuzungsfrei(neu);
}

/** Verzogene Vierecke werden entlang der kürzeren Diagonale geteilt, sonst knicken sie sichtbar falsch. */
export function viereck(k: Koerper, a: Punkt3, b: Punkt3, c: Punkt3, d: Punkt3, fase: boolean): void {
  const lang = (p: Punkt3, q: Punkt3): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  if (lang(a, c) <= lang(b, d) + 1e-9) {
    k.flaeche([a, b, c], null, fase);
    k.flaeche([a, c, d], null, fase);
  } else {
    k.flaeche([a, b, d], null, fase);
    k.flaeche([b, c, d], null, fase);
  }
}

/** Wählt den Startpunkt so, dass die Hülle zwischen zwei Umrissen nicht verdreht. */
function eingepasst(u: Umriss, bezug: Umriss): Umriss {
  const mitte = (p: Umriss): { x: number; y: number; r: number } => {
    const [x, y] = schwerpunkt(p);
    return { x, y, r: Math.max(...p.map((q) => Math.hypot(q[0] - x, q[1] - y)), 1e-12) };
  };
  const [a, b] = [mitte(u), mitte(bezug)];
  const n = u.length;
  let beste = 0;
  let wert = Infinity;
  for (let v = 0; v < n; v++) {
    let s = 0;
    for (let i = 0; i < n; i++) {
      const p = u[(i + v) % n]!;
      const q = bezug[i]!;
      s += ((p[0] - a.x) / a.r - (q[0] - b.x) / b.r) ** 2 + ((p[1] - a.y) / a.r - (q[1] - b.y) / b.r) ** 2;
    }
    if (s < wert - 1e-9) {
      wert = s;
      beste = v;
    }
  }
  return beste === 0 ? u : [...u.slice(beste), ...u.slice(0, beste)];
}

/** Weiche Zwischenringe, die nie über die Querschnitte hinausschießen (monotone kubische Interpolation). */
function verfeinert(ringe: readonly Ring[], zwischen: number): Ring[] {
  const n = ringe.length;
  const steigung = (hole: (r: Ring) => number): number[] => {
    const h = ringe.slice(1).map((r, i) => r.z - ringe[i]!.z);
    const d = ringe.slice(1).map((r, i) => (h[i]! > 1e-9 ? (hole(r) - hole(ringe[i]!)) / h[i]! : 0));
    return ringe.map((_, i) => {
      // An den Enden und an Stufen (gleiches `bei`) läuft die Kurve gerade aus.
      if (i === 0 || h[i - 1]! <= 1e-9) return d[i] ?? 0;
      if (i === n - 1 || h[i]! <= 1e-9) return d[i - 1]!;
      const [a, b] = [d[i - 1]!, d[i]!];
      if (a * b <= 0) return 0;
      const [g, f] = [2 * h[i]! + h[i - 1]!, h[i]! + 2 * h[i - 1]!];
      return (g + f) / (g / a + f / b);
    });
  };
  const m = ringe[0]!.p.length;
  const sx = Array.from({ length: m }, (_, j) => steigung((r) => r.p[j]![0]));
  const sy = Array.from({ length: m }, (_, j) => steigung((r) => r.p[j]![1]));
  const aus: Ring[] = [];
  for (let i = 0; i + 1 < n; i++) {
    const [a, b] = [ringe[i]!, ringe[i + 1]!];
    aus.push(a);
    const h = b.z - a.z;
    if (h <= 1e-9) continue;
    for (let s = 1; s <= zwischen; s++) {
      const t = s / (zwischen + 1);
      const [h0, h1, g0, g1] = [(1 + 2 * t) * (1 - t) ** 2, t * t * (3 - 2 * t), t * (1 - t) ** 2 * h, t * t * (t - 1) * h];
      aus.push({
        z: a.z + h * t,
        p: a.p.map((p, j): Ort2 => [
          h0 * p[0] + h1 * b.p[j]![0] + g0 * sx[j]![i]! + g1 * sx[j]![i + 1]!,
          h0 * p[1] + h1 * b.p[j]![1] + g0 * sy[j]![i]! + g1 * sy[j]![i + 1]!,
        ]),
      });
    }
  }
  aus.push(ringe[n - 1]!);
  return aus;
}

/**
 * Gewölbter Körper: Die Wand läuft vom unteren Umriss in einem Viertelbogen zum oberen, der flach abschließt.
 * `rundung` 2 ist eine Ellipse, 1 eine gerade Schräge, größere Werte werden kastenförmiger.
 */
export function baueHaube(unten: Umriss, oben: Umriss, hoehe: number, stufen: number, rundung: number, weich: number): Koerper {
  const u = linksherum(sauber(unten, true));
  let o = linksherum(sauber(oben, true));
  // Eine winzige Deckfläche fiele beim Verschweißen halb zusammen, dann lieber gleich ein Punkt.
  if (o.every((p) => Math.hypot(p[0] - o[0]![0], p[1] - o[0]![1]) < 2e-4)) o = [schwerpunkt(o)];
  const eins = o.length === 1;
  if (!eins && u.length !== o.length) throw new Error(`haube: Beide Umrisse brauchen gleich viele Punkte, hier ${u.length} und ${o.length}.`);
  const ziel = eins ? u.map(() => o[0]!) : eingepasst(o, u);
  const k = new Koerper();
  const ringe = Array.from({ length: stufen + 1 }, (_, i): Ring => {
    const f = ((i / stufen) * Math.PI) / 2;
    const c = i === stufen ? 0 : Math.cos(f) ** (2 / rundung);
    return { z: hoehe * Math.sin(f) ** (2 / rundung), p: u.map((q, j): Ort2 => [ziel[j]![0] + (q[0] - ziel[j]![0]) * c, ziel[j]![1] + (q[1] - ziel[j]![1]) * c]) };
  });
  ringe.slice(1).forEach((b, i) => {
    const a = ringe[i]!;
    a.p.forEach((_, j) => {
      const l = (j + 1) % a.p.length;
      viereck(k, [...a.p[j]!, a.z], [...a.p[l]!, a.z], [...b.p[l]!, b.z], [...b.p[j]!, b.z], false);
    });
  });
  for (const [r, kehrt] of [[ringe[0]!, true], [ringe[stufen]!, false]] as const) {
    const p = verdichtet(r.p);
    if (p.length < 3) continue;
    const t = trianguliere(p);
    for (let i = 0; i < t.length; i += 3) {
      const d = [0, 1, 2].map((j): Punkt3 => [...p[t[i + j]!]!, r.z]);
      k.flaeche(kehrt ? d.reverse() : d, null);
    }
  }
  k.glaette(weich);
  return k;
}
