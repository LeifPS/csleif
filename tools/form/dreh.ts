import type { Anstrich } from './form.ts';
import { Koerper } from './koerper.ts';
import type { Punkt3 } from './matrix.ts';
import { baueZug, inhalt, kreuzungsfrei, sauber, trianguliere, type Punkt2, type Umriss } from './umriss.ts';

export interface DrehMasse {
  segmente: number;
  /** Grad. 360 schließt den Kreis. */
  winkel: number;
  fase: number;
  stufen: number;
  weich: number;
  /** Das Profil ist selbst geschlossen und muss die Achse nicht berühren. */
  ring: boolean;
  /** Farbe je Profilstrecke, gezählt wie die Punkte in `profil`. */
  farben: readonly (Anstrich | undefined)[];
}

/** Dreht ein Profil aus [Radius, Höhe] um die z-Achse. */
export function baueDrehkoerper(profil: Umriss, w: DrehMasse): Koerper {
  let p = sauber(profil, w.ring);
  let farben = w.farben;
  if (p.some((q) => q[0] < -1e-9)) throw new Error('drehkoerper: Der Radius darf nicht negativ sein.');
  if (!w.ring) {
    // Offene Enden werden mit einer ebenen Scheibe bis zur Achse geschlossen.
    const a = p[0]!;
    const l = p[p.length - 1]!;
    if (a[0] > 1e-9) farben = [undefined, ...farben];
    p = [...(a[0] > 1e-9 ? [[0, a[1]] as Punkt2] : []), ...p, ...(l[0] > 1e-9 ? [[0, l[1]] as Punkt2] : [])];
  }
  if (p.length < 3) throw new Error('drehkoerper: Das Profil braucht mindestens drei Punkte, die Achse mitgezählt.');
  if (Math.abs(inhalt(p)) < 1e-14) throw new Error('drehkoerper: Das Profil umschließt keine Fläche.');
  if (!kreuzungsfrei(p)) throw new Error('drehkoerper: Das Profil überschneidet sich selbst oder läuft auf sich zurück.');
  if (inhalt(p) < 0) {
    // Farben gehören zu Strecken, die beim Umdrehen um eins verrutschen.
    const n = p.length;
    const strecken = p.map((_, i) => farben[i]);
    p = [...p].reverse();
    farben = p.map((_, i) => strecken[(2 * n - 2 - i) % n]);
  }
  const zug = baueZug(p, w.ring, w.fase, w.stufen, w.weich);
  if (!w.ring) {
    // Flach auslaufende Kuppen bekommen an der Achse die Achse als Normale, spitze Kegel nicht.
    const ab = zug.ab[0]!;
    const an = zug.an[zug.an.length - 1]!;
    if (ab[1] < -0.913) zug.ab[0] = [0, -1];
    if (an[1] > 0.913) zug.an[zug.an.length - 1] = [0, 1];
  }
  const voll = w.winkel >= 360;
  const weite = (Math.min(w.winkel, 360) * Math.PI) / 180;
  const speichen = Array.from({ length: w.segmente + 1 }, (_, i): [number, number] => {
    if (voll && i === w.segmente) return [1, 0];
    return [Math.cos((weite * i) / w.segmente), Math.sin((weite * i) / w.segmente)];
  });
  const ort = (r: number, h: number, i: number): Punkt3 => [speichen[i]![0] * r, speichen[i]![1] * r, h];
  const mitte = (i: number): [number, number] => {
    const f = (weite * (i + 0.5)) / w.segmente;
    return [Math.cos(f), Math.sin(f)];
  };
  const k = new Koerper();
  zug.fase.forEach((fase, j) => {
    const [r0, h0] = zug.punkte[j]!;
    const [r1, h1] = zug.punkte[(j + 1) % zug.punkte.length]!;
    if (r0 < 1e-9 && r1 < 1e-9) return;
    k.anstrich = fase ? null : (farben[zug.quelle[j]!] ?? null);
    const [a, b] = [zug.ab[j]!, zug.an[j]!];
    for (let i = 0; i < w.segmente; i++) {
      // An der Achse fällt eine Ecke weg. Ihre Normale liegt in der Mitte des Segments.
      const richtung = (n: readonly [number, number], r: number, s: number): Punkt3 => {
        const [c, d] = r < 1e-9 ? mitte(i) : speichen[s]!;
        return [c * n[0], d * n[0], n[1]];
      };
      k.flaeche([ort(r0, h0, i), ort(r0, h0, i + 1), ort(r1, h1, i + 1), ort(r1, h1, i)], [richtung(a, r0, i), richtung(a, r0, i + 1), richtung(b, r1, i + 1), richtung(b, r1, i)], fase);
    }
  });
  k.anstrich = null;
  if (!voll) {
    const flach = trianguliere(zug.punkte);
    const [c, s] = speichen[w.segmente]!;
    for (let i = 0; i < flach.length; i += 3) {
      const d = [0, 1, 2].map((x) => zug.punkte[flach[i + x]!]!);
      k.flaeche(d.map((q) => ort(q[0], q[1], 0)), d.map(() => [0, -1, 0]));
      k.flaeche(d.map((q) => ort(q[0], q[1], w.segmente)).reverse(), d.map(() => [-s, c, 0]));
    }
  }
  return k;
}

/** Bogenpunkte für Kuppen, von `von` bis `bis` Grad, als [Radius, Höhe]. */
export function kuppe(mitte: number, radius: number, von: number, bis: number, stufen: number): Punkt2[] {
  return Array.from({ length: stufen + 1 }, (_, i): Punkt2 => {
    const w = ((von + ((bis - von) * i) / stufen) * Math.PI) / 180;
    const r = Math.cos(w) * radius;
    return [r < 1e-9 ? 0 : r, mitte + Math.sin(w) * radius, true];
  });
}
