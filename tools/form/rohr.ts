import { Koerper } from './koerper.ts';
import { betrag, einheit, kreuz, minus, skalar, type Punkt3 } from './matrix.ts';
import { baueZug, linksherum, sauber, trianguliere, type Umriss } from './umriss.ts';

export type RohrEnde = 'rund' | 'flach';

export interface RohrMasse {
  /** Querschnitt in Vielfachen des Radius. */
  querschnitt: Umriss;
  radius: (anteil: number) => number;
  enden: readonly [RohrEnde, RohrEnde];
  geschlossen: boolean;
  /** Wohin die y-Richtung des Querschnitts am Anfang zeigt. */
  oben: Punkt3 | null;
  weich: number;
  /** Ringe je runder Kappe. */
  kappenStufen: number;
}

export function baueRohr(pfad: readonly Punkt3[], w: RohrMasse): Koerper {
  const p = pfad.filter((q, i) => i === 0 || betrag(minus(q, pfad[i - 1]!)) > 1e-9);
  if (w.geschlossen && p.length > 1 && betrag(minus(p[0]!, p[p.length - 1]!)) <= 1e-9) p.pop();
  const n = p.length;
  if (n < 2 || (w.geschlossen && n < 3)) throw new Error('rohr: Der Pfad hat zu wenige verschiedene Punkte.');
  const zahl = w.geschlossen ? n : n - 1;
  const strecke = Array.from({ length: zahl }, (_, i) => minus(p[(i + 1) % n]!, p[i]!));
  const richtung = strecke.map(einheit);

  // Tangente je Punkt. An Knicken liegt der Ring auf der Winkelhalbierenden und wird gedehnt, damit das Rohr nicht
  // dünner wird. `innen` begrenzt ihn zur Innenseite der Biegung hin, sonst klappten sehr enge Bögen um.
  const tangente: Punkt3[] = [];
  const knick: { nach: Punkt3; dehnung: number; innen: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = w.geschlossen ? richtung[(i + n - 1) % n]! : richtung[Math.max(0, i - 1)]!;
    const b = w.geschlossen ? richtung[i]! : richtung[Math.min(zahl - 1, i)]!;
    const summe: Punkt3 = [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const t = betrag(summe) > 1e-6 ? einheit(summe) : a;
    tangente.push(t);
    const kos = Math.max(skalar(t, a), 1e-6);
    const kurz = Math.min(betrag(strecke[w.geschlossen ? (i + n - 1) % n : Math.max(0, i - 1)]!), betrag(strecke[w.geschlossen ? i : Math.min(zahl - 1, i)]!));
    knick.push({ nach: einheit(minus(b, a)), dehnung: Math.min(1 / kos, 2.5), innen: (0.48 * kurz * kos) / Math.max(Math.sqrt(1 - Math.min(1, kos * kos)), 1e-9) });
  }

  // Rahmen ohne Verdrehen: je Schritt zweimal spiegeln (double reflection).
  const wunsch: Punkt3 = w.oben ?? (Math.abs(tangente[0]![1]) < 0.9 ? [0, 1, 0] : [0, 0, -1]);
  const quer = minus(wunsch, [0, 1, 2].map((k) => tangente[0]![k]! * skalar(wunsch, tangente[0]!)) as unknown as Punkt3);
  if (betrag(quer) < 1e-6) throw new Error('rohr: `oben` darf nicht in Richtung des Pfads zeigen.');
  const hoch: Punkt3[] = [einheit(quer)];
  const weiter = (r: Punkt3, i: number, j: number): Punkt3 => {
    const v1 = minus(p[j]!, p[i]!);
    const c1 = skalar(v1, v1);
    const f = (2 * skalar(v1, r)) / c1;
    const g = (2 * skalar(v1, tangente[i]!)) / c1;
    const rl: Punkt3 = [r[0] - f * v1[0], r[1] - f * v1[1], r[2] - f * v1[2]];
    const v2: Punkt3 = [tangente[j]![0] - tangente[i]![0] + g * v1[0], tangente[j]![1] - tangente[i]![1] + g * v1[1], tangente[j]![2] - tangente[i]![2] + g * v1[2]];
    const c2 = skalar(v2, v2);
    if (c2 < 1e-18) return rl;
    const h = (2 * skalar(v2, rl)) / c2;
    return einheit([rl[0] - h * v2[0], rl[1] - h * v2[1], rl[2] - h * v2[2]]);
  };
  for (let i = 1; i < n; i++) hoch.push(weiter(hoch[i - 1]!, i - 1, i));
  if (w.geschlossen) {
    // Der Rahmen kommt meist verdreht an. Der Rest verteilt sich gleichmäßig über den Umlauf.
    const an = weiter(hoch[n - 1]!, n - 1, 0);
    const rest = Math.atan2(skalar(kreuz(an, hoch[0]!), tangente[0]!), skalar(an, hoch[0]!));
    for (let i = 1; i < n; i++) {
      const c = Math.cos((rest * i) / n);
      const s = Math.sin((rest * i) / n);
      const h = hoch[i]!;
      const q = kreuz(tangente[i]!, h);
      hoch[i] = [h[0] * c + q[0] * s, h[1] * c + q[1] * s, h[2] * c + q[2] * s];
    }
  }

  const weg = [0];
  for (const s of strecke) weg.push(weg[weg.length - 1]! + betrag(s));
  const gesamt = weg[zahl]!;
  const radius = p.map((_, i) => w.radius(weg[i]! / gesamt));
  const steigung = radius.map((_, i) => {
    if (w.geschlossen) return (radius[(i + 1) % n]! - radius[(i + n - 1) % n]!) / (betrag(strecke[i]!) + betrag(strecke[(i + n - 1) % n]!));
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    return (radius[b]! - radius[a]!) / (weg[b]! - weg[a]!);
  });

  const quelle = linksherum(sauber(w.querschnitt, true));
  const zug = baueZug(quelle, true, 0, 1, w.weich);
  const m = zug.punkte.length;
  const seitlich = p.map((_, i) => kreuz(hoch[i]!, tangente[i]!));
  /** Punkt des Querschnitts: x zeigt seitlich, y nach oben, bezogen auf den Pfadpunkt i. */
  const versatz = (i: number, x: number, y: number): Punkt3 => {
    const [s, h] = [seitlich[i]!, hoch[i]!];
    return [s[0] * x + h[0] * y, s[1] * x + h[1] * y, s[2] * x + h[2] * y];
  };
  const ringe = p.map((q, i) =>
    zug.punkte.map(([x, y]): Punkt3 => {
      const v = versatz(i, x * radius[i]!, y * radius[i]!);
      const { nach, dehnung, innen } = knick[i]!;
      const hin = skalar(v, nach);
      const f = Math.min(hin, innen) * dehnung - hin;
      return [q[0] + v[0] + nach[0] * f, q[1] + v[1] + nach[1] * f, q[2] + v[2] + nach[2] * f];
    }),
  );
  const normale = (i: number, [x, y]: readonly [number, number]): Punkt3 => {
    const v = versatz(i, x, y);
    const [t, s] = [tangente[i]!, steigung[i]!];
    return einheit([v[0] - t[0] * s, v[1] - t[1] * s, v[2] - t[2] * s]);
  };

  const k = new Koerper();
  for (let i = 0; i < zahl; i++) {
    const i1 = (i + 1) % n;
    for (let j = 0; j < m; j++) {
      const j1 = (j + 1) % m;
      k.flaeche([ringe[i]![j]!, ringe[i]![j1]!, ringe[i1]![j1]!, ringe[i1]![j]!], [normale(i, zug.ab[j]!), normale(i, zug.an[j]!), normale(i1, zug.an[j]!), normale(i1, zug.ab[j]!)]);
    }
  }
  if (w.geschlossen) return k;

  for (const [ende, i, v] of [[w.enden[0], 0, -1], [w.enden[1], n - 1, 1]] as const) {
    const t: Punkt3 = [tangente[i]![0] * v, tangente[i]![1] * v, tangente[i]![2] * v];
    const lege = (pp: Punkt3[], nn: Punkt3[]): void => (v < 0 ? k.flaeche(pp.reverse(), nn.reverse()) : k.flaeche(pp, nn));
    if (ende === 'flach') {
      const d = trianguliere(zug.punkte);
      for (let a = 0; a < d.length; a += 3) lege([0, 1, 2].map((b) => ringe[i]![d[a + b]!]!), [t, t, t]);
      continue;
    }
    const stufe = (s: number): { ring: Punkt3[]; c: number; s: number } => {
      const f = (s / w.kappenStufen) * (Math.PI / 2);
      const [c, h] = [s === w.kappenStufen ? 0 : Math.cos(f), Math.sin(f)];
      const q = p[i]!;
      return { c, s: h, ring: zug.punkte.map(([x, y]) => {
        const o = versatz(i, x * radius[i]! * c, y * radius[i]! * c);
        return [q[0] + o[0] + t[0] * h * radius[i]!, q[1] + o[1] + t[1] * h * radius[i]!, q[2] + o[2] + t[2] * h * radius[i]!];
      }) };
    };
    const kippe = (e: readonly [number, number], c: number, s: number): Punkt3 => {
      const o = versatz(i, e[0] * c, e[1] * c);
      return einheit([o[0] + t[0] * s, o[1] + t[1] * s, o[2] + t[2] * s]);
    };
    for (let s = 0; s < w.kappenStufen; s++) {
      const a = stufe(s);
      const b = stufe(s + 1);
      const unten = s === 0 ? ringe[i]! : a.ring;
      for (let j = 0; j < m; j++) {
        const j1 = (j + 1) % m;
        lege([unten[j]!, unten[j1]!, b.ring[j1]!, b.ring[j]!], [kippe(zug.ab[j]!, a.c, a.s), kippe(zug.an[j]!, a.c, a.s), kippe(zug.an[j]!, b.c, b.s), kippe(zug.ab[j]!, b.c, b.s)]);
      }
    }
  }
  return k;
}
