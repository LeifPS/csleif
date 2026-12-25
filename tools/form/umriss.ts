/**
 * Umrisse in der Ebene: Baukasten für Profile, Versatz, gebrochene Ecken und das Zerlegen in Dreiecke.
 * Maße in Metern, Winkel in Grad. Die Umlaufrichtung ist beim Eingeben egal, die Körper drehen sie selbst richtig.
 */

/** x, y und auf Wunsch `weich`: true glättet die Ecke immer, false nie. Ohne Angabe entscheidet der Winkel. */
export type Punkt2 = readonly [x: number, y: number, weich?: boolean];
export type Umriss = readonly Punkt2[];
export type Ort2 = [x: number, y: number];

const GRAD = Math.PI / 180;

const mitFlagge = (x: number, y: number, weich: boolean | undefined): Punkt2 => (weich === undefined ? [x, y] : [x, y, weich]);

/** Fläche mit Vorzeichen, positiv gegen den Uhrzeigersinn. */
export function inhalt(u: Umriss): number {
  let a = 0;
  for (let i = 0; i < u.length; i++) {
    const p = u[i]!;
    const q = u[(i + 1) % u.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

export function linksherum(u: Umriss): Umriss {
  return inhalt(u) < 0 ? [...u].reverse() : u;
}

// ---------------------------------------------------------------- Formen

/** Rechteck um den Ursprung. Radius für alle Ecken oder einzeln: unten links, unten rechts, oben rechts, oben links. */
export function rechteck(breite: number, hoehe: number, radius: number | readonly [number, number, number, number] = 0, stufen = 4): Punkt2[] {
  const x = breite / 2;
  const y = hoehe / 2;
  return rund([[-x, -y], [x, -y], [x, y], [-x, y]], radius, stufen);
}

/** Regelmäßiges Vieleck. `radius` reicht bis zu den Ecken, `drehung` legt den Winkel der ersten Ecke fest. */
export function vieleck(ecken: number, radius: number, drehung = 0): Punkt2[] {
  return Array.from({ length: ecken }, (_, i): Punkt2 => {
    const w = (drehung + (360 * i) / ecken) * GRAD;
    return [Math.cos(w) * radius, Math.sin(w) * radius];
  });
}

export function kreis(radius: number, segmente = 24): Punkt2[] {
  return oval(radius, radius, segmente);
}

/** Ellipse, mit `eckig` > 2 zunehmend kastenförmig. Gut für Querschnitte von Gliedern, Griffen und Helmen. */
export function oval(rx: number, ry: number, segmente = 24, eckig = 2): Punkt2[] {
  const hoch = 2 / eckig;
  return Array.from({ length: segmente }, (_, i): Punkt2 => {
    const w = (i / segmente) * 2 * Math.PI;
    const c = Math.cos(w);
    const s = Math.sin(w);
    return [Math.sign(c) * Math.abs(c) ** hoch * rx, Math.sign(s) * Math.abs(s) ** hoch * ry, true];
  });
}

/** Rechteck mit halbrunden Enden, liegt entlang x. `laenge` misst über alles. */
export function langloch(laenge: number, breite: number, stufen = 4): Punkt2[] {
  return rechteck(laenge, breite, breite / 2, stufen);
}

/** Kreisbogen als offener Zug, auch zum Einsetzen in eigene Umrisse. `von` > `bis` läuft im Uhrzeigersinn. */
export function bogen(mx: number, my: number, radius: number, von: number, bis: number, stufen = 6): Punkt2[] {
  return Array.from({ length: stufen + 1 }, (_, i): Punkt2 => {
    const w = (von + ((bis - von) * i) / stufen) * GRAD;
    const innen = i > 0 && i < stufen;
    return mitFlagge(mx + Math.cos(w) * radius, my + Math.sin(w) * radius, innen ? true : undefined);
  });
}

/**
 * Polygonzug mit gerundeten Ecken. `radius` gilt für alle Ecken oder einzeln, 0 lässt eine Ecke scharf.
 * `stufen` zählt je 90°; mit 1 entsteht eine gerade Abschrägung, deren Kanten wieder scharf sind.
 * Ist eine Strecke zu kurz, wird der Radius kleiner. Als `weich` markierte Punkte bleiben, wie sie sind.
 */
export function rund(punkte: Umriss, radius: number | readonly number[], stufen = 4, offen = false): Punkt2[] {
  const s = strecken(punkte, !offen);
  const tang = punkte.map((p, k) => (p[2] === true ? 0 : (typeof radius === 'number' ? radius : (radius[k] ?? 0)) * Math.abs(halbtangens(s.winkel[k]!))));
  kuerze(tang, s.laenge);
  const aus: Punkt2[] = [];
  const dazu = (p: Punkt2): void => {
    const l = aus[aus.length - 1];
    if (l === undefined || Math.hypot(l[0] - p[0], l[1] - p[1]) > 1e-9) aus.push(p);
  };
  punkte.forEach((p, k) => {
    const t = tang[k]!;
    if (t <= 1e-9) return dazu(p);
    const w = s.winkel[k]!;
    const zahl = stufen === 1 ? 1 : Math.max(2, Math.ceil((stufen * Math.abs(w)) / (90 * GRAD) - 1e-6));
    for (const q of eckbogen(s, p, k, t / Math.abs(halbtangens(w)), zahl)) dazu(mitFlagge(q.x, q.y, stufen > 1 ? true : undefined));
  });
  if (!offen && aus.length > 1) {
    const a = aus[0]!;
    const l = aus[aus.length - 1]!;
    if (Math.hypot(l[0] - a[0], l[1] - a[1]) <= 1e-9) aus.pop();
  }
  return aus;
}

/** Ergänzt eine rechte Hälfte (x >= 0, von unten nach oben) um ihr Spiegelbild. */
export function symmetrisch(haelfte: Umriss): Punkt2[] {
  const links = haelfte.filter((p) => p[0] > 1e-9).map((p) => mitFlagge(-p[0], p[1], p[2]));
  return [...haelfte, ...links.reverse()];
}

export const verschoben = (u: Umriss, dx: number, dy: number): Punkt2[] => u.map((p) => mitFlagge(p[0] + dx, p[1] + dy, p[2]));

/** Um den Ursprung gestreckt. Negative Werte spiegeln. */
export const gestreckt = (u: Umriss, sx: number, sy = sx): Punkt2[] => u.map((p) => mitFlagge(p[0] * sx, p[1] * sy, p[2]));

/** Gegen den Uhrzeigersinn um den Ursprung. */
export function gedreht(u: Umriss, grad: number): Punkt2[] {
  const c = Math.cos(grad * GRAD);
  const s = Math.sin(grad * GRAD);
  return u.map((p) => mitFlagge(p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]));
}

/** Mehrere Kopien im Abstand (dx, dy), mittig um das Original. */
export function reihe(u: Umriss, anzahl: number, dx: number, dy = 0): Punkt2[][] {
  return Array.from({ length: anzahl }, (_, i) => verschoben(u, (i - (anzahl - 1) / 2) * dx, (i - (anzahl - 1) / 2) * dy));
}

/** Rückt den Rand um `abstand` nach außen, negativ nach innen. Ecken bleiben spitz. */
export function versetzt(u: Umriss, abstand: number): Punkt2[] {
  const l = linksherum(u);
  const neu = einwaerts(l, -abstand);
  return l.flatMap((p, i): Punkt2[] => {
    const q = neu[i]!;
    const v = neu[(i + l.length - 1) % l.length]!;
    return q[0] === v[0] && q[1] === v[1] ? [] : [mitFlagge(q[0], q[1], p[2])];
  });
}

/**
 * Umriss mit genau `anzahl` gleichmäßig verteilten Punkten, Start in Richtung +x vom Schwerpunkt aus. Damit passen
 * verschiedene Formen für `huelle` zusammen. Scharfe Ecken bleiben erhalten, solange es genug Punkte gibt.
 */
export function abgetastet(u: Umriss, anzahl: number): Punkt2[] {
  const l = linksherum(sauber(u, true));
  const n = l.length;
  const [mx, my] = schwerpunkt(l);
  const s = strecken(l, true);
  const weg = [0];
  for (const x of s.laenge) weg.push(weg[weg.length - 1]! + x);
  const gesamt = weg[n]!;
  let start = 0;
  let weit = -Infinity;
  l.forEach((p, i) => {
    const q = l[(i + 1) % n]!;
    if (p[1] > my || q[1] <= my) return;
    const f = (my - p[1]) / (q[1] - p[1]);
    const x = p[0] + (q[0] - p[0]) * f - mx;
    if (x > weit) {
      weit = x;
      start = weg[i]! + s.laenge[i]! * f;
    }
  });
  // Jede scharfe Ecke zieht den nächsten Punkt zu sich, dazwischen verteilen sich die übrigen neu.
  const fest = new Map<number, number>();
  l.forEach((p, i) => {
    if (p[2] === true || (p[2] !== false && Math.abs(s.winkel[i]!) < 35 * GRAD)) return;
    const w = (((weg[i]! - start) % gesamt) + gesamt) % gesamt;
    const nr = Math.round((w / gesamt) * anzahl);
    if (!fest.has(nr % anzahl)) fest.set(nr % anzahl, nr === anzahl ? w - gesamt : w);
  });
  const anker = [...fest].sort((a, b) => a[0] - b[0]);
  if (anker.length === 0) anker.push([0, 0]);
  const aus: Punkt2[] = [];
  anker.forEach(([von, a], k) => {
    const [bis, b] = k + 1 < anker.length ? anker[k + 1]! : [anker[0]![0] + anzahl, anker[0]![1] + gesamt];
    for (let j = von; j < bis; j++) {
      const w = (((a + ((b - a) * (j - von)) / (bis - von) + start) % gesamt) + gesamt) % gesamt;
      let i = 0;
      while (i < n - 1 && w > weg[i + 1]!) i++;
      const [p, q] = [l[i]!, l[(i + 1) % n]!];
      const f = Math.min(1, (w - weg[i]!) / s.laenge[i]!);
      aus[j % anzahl] = mitFlagge(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, j === von && fest.size > 0 ? undefined : true);
    }
  });
  return aus;
}

export function schwerpunkt(u: Umriss): Ort2 {
  let x = 0;
  let y = 0;
  let a = 0;
  const [ox, oy] = u[0]!;
  for (let i = 1; i + 1 < u.length; i++) {
    const p = u[i]!;
    const q = u[i + 1]!;
    const f = (p[0] - ox) * (q[1] - oy) - (q[0] - ox) * (p[1] - oy);
    a += f;
    x += f * (ox + p[0] + q[0]);
    y += f * (oy + p[1] + q[1]);
  }
  if (Math.abs(a) < 1e-18) return [u.reduce((s, p) => s + p[0], 0) / u.length, u.reduce((s, p) => s + p[1], 0) / u.length];
  return [x / (3 * a), y / (3 * a)];
}

// ---------------------------------------------------------------- Rechnen mit Zügen

interface Strecken {
  laenge: number[];
  dx: number[];
  dy: number[];
  /** Knick je Punkt im Bogenmaß, positiv nach links. An offenen Enden 0. */
  winkel: number[];
}

/** Kürzere Strecken entstehen nur durch Zufall und werden geschlossen. */
const KURZ = 1e-6;

/** Entfernt doppelte Nachbarn. Alles Weitere verlässt sich darauf, dass jede Strecke eine Länge hat. */
export function sauber(p: Umriss, geschlossen: boolean): Umriss {
  const aus: Punkt2[] = [];
  const nah = (a: Punkt2, b: Punkt2): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < 2 * KURZ;
  for (const q of p) if (aus.length === 0 || !nah(q, aus[aus.length - 1]!)) aus.push(q);
  while (geschlossen && aus.length > 1 && nah(aus[0]!, aus[aus.length - 1]!)) aus.pop();
  return aus;
}

function strecken(p: Umriss, geschlossen: boolean): Strecken {
  const n = p.length;
  const zahl = geschlossen ? n : n - 1;
  const s: Strecken = { laenge: [], dx: [], dy: [], winkel: p.map(() => 0) };
  for (let i = 0; i < zahl; i++) {
    const a = p[i]!;
    const b = p[(i + 1) % n]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    s.laenge.push(l);
    s.dx.push(l > 0 ? (b[0] - a[0]) / l : 0);
    s.dy.push(l > 0 ? (b[1] - a[1]) / l : 0);
  }
  for (let k = geschlossen ? 0 : 1; k < (geschlossen ? n : n - 1); k++) {
    const v = (k + zahl - 1) % zahl;
    s.winkel[k] = Math.atan2(s.dx[v]! * s.dy[k]! - s.dy[v]! * s.dx[k]!, s.dx[v]! * s.dx[k]! + s.dy[v]! * s.dy[k]!);
  }
  return s;
}

/** Tangentenlänge je Radius, mit dem Vorzeichen des Knicks. */
const halbtangens = (winkel: number): number => Math.tan(Math.max(-3.1415, Math.min(3.1415, winkel)) / 2);
/** Längste Tangente je Radius. An spitzeren Ecken schrumpft der Radius, sonst fräße die Fase das halbe Teil. */
const SPITZ = 6;

/** Verkleinert Tangentenlängen, bis die beiden Enden jeder Strecke zusammen auf sie passen. */
function kuerze(t: number[], laenge: readonly number[]): void {
  const n = t.length;
  const wunsch = [...t];
  for (let i = 0; i < laenge.length; i++) {
    const j = (i + 1) % n;
    const platz = laenge[i]!;
    const a = wunsch[i]!;
    const b = wunsch[j]!;
    if (a + b <= platz) continue;
    const klein = Math.min(a, b, platz / 2);
    t[i] = Math.min(t[i]!, a <= b ? klein : platz - klein);
    t[j] = Math.min(t[j]!, a <= b ? platz - klein : klein);
  }
}

/** Punkte und Außennormalen eines Bogens, der die Ecke k mit Radius r ersetzt. */
function eckbogen(s: Strecken, p: Punkt2, k: number, r: number, zahl: number): { x: number; y: number; nx: number; ny: number }[] {
  const v = (k + s.laenge.length - 1) % s.laenge.length;
  const w = s.winkel[k]!;
  const seite = w > 0 ? 1 : -1;
  const t = r * Math.abs(halbtangens(w));
  // Außen (rechts der Laufrichtung) an der ankommenden Strecke
  const ax = s.dy[v]!;
  const ay = -s.dx[v]!;
  const mx = p[0] - s.dx[v]! * t - ax * r * seite;
  const my = p[1] - s.dy[v]! * t - ay * r * seite;
  const aus = [];
  for (let j = 0; j <= zahl; j++) {
    const c = Math.cos((w * j) / zahl);
    const d = Math.sin((w * j) / zahl);
    const nx = ax * c - ay * d;
    const ny = ax * d + ay * c;
    aus.push({ x: mx + nx * r * seite, y: my + ny * r * seite, nx, ny });
  }
  return aus;
}

/**
 * Schiebt alle Strecken eines geschlossenen Zugs um `d` nach links, bei Umläufen gegen den Uhrzeigersinn also nach
 * innen. Die Punktzahl bleibt: Verschwindet unterwegs eine Strecke, liegen ihre Punkte danach exakt aufeinander.
 */
export function einwaerts(p: Umriss, d: number): Ort2[] {
  const v = Math.sign(d);
  const s = strecken(p, true);
  // Je Knoten: Ort, Richtung der Strecke, die von ihm ausgeht, und die Punkte, die in ihm liegen.
  const knoten = p.map((q, i) => ({ x: q[0], y: q[1], dx: s.dx[i]!, dy: s.dy[i]!, von: [i] }));
  let rest = Math.abs(d);
  while (rest > 0 && knoten.length > 2) {
    const n = knoten.length;
    const tempo = knoten.map((k, i): Ort2 => {
      const a = knoten[(i + n - 1) % n]!;
      const lx = -a.dy - k.dy;
      const ly = a.dx + k.dx;
      const teiler = 1 + a.dx * k.dx + a.dy * k.dy;
      // Nur wegwachsende Spitzen brauchen eine Grenze. Schrumpfende enden von selbst, sobald ihre Strecke aufgebraucht ist.
      const waechst = (a.dx * k.dy - a.dy * k.dx) * v < 0;
      if (teiler > (waechst ? 0.02 : 1e-9)) return [(v * lx) / teiler, (v * ly) / teiler];
      const l = Math.hypot(lx, ly);
      return l > 1e-9 ? [(v * lx * 10) / l, (v * ly * 10) / l] : [0, 0];
    });
    let schritt = rest;
    let weg = -1;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const k = knoten[i]!;
      const rate = (tempo[j]![0] - tempo[i]![0]) * k.dx + (tempo[j]![1] - tempo[i]![1]) * k.dy;
      if (rate > -1e-9) continue;
      const lang = (knoten[j]!.x - k.x) * k.dx + (knoten[j]!.y - k.y) * k.dy;
      const t = Math.max(0, lang / -rate);
      if (t < schritt) {
        schritt = t;
        weg = i;
      }
    }
    knoten.forEach((k, i) => {
      k.x += tempo[i]![0] * schritt;
      k.y += tempo[i]![1] * schritt;
    });
    rest -= schritt;
    if (weg < 0) break;
    const k = knoten[weg]!;
    const q = knoten[(weg + 1) % n]!;
    q.x = (q.x + k.x) / 2;
    q.y = (q.y + k.y) / 2;
    q.von.push(...k.von);
    knoten.splice(weg, 1);
  }
  // Reste unter 1 µm ganz schließen, sonst verschweißen sie später nur an einem von zwei Rändern.
  knoten.forEach((k, i) => {
    const v = knoten[(i + knoten.length - 1) % knoten.length]!;
    if (Math.hypot(k.x - v.x, k.y - v.y) < KURZ) [k.x, k.y] = [v.x, v.y];
  });
  const aus: Ort2[] = p.map(() => [0, 0]);
  for (const k of knoten) for (const i of k.von) aus[i] = [k.x, k.y];
  return aus;
}

/** Ohne aufeinanderliegende Nachbarn. */
export function verdichtet(p: readonly Ort2[]): Ort2[] {
  return p.filter((q, i) => {
    const v = p[(i + p.length - 1) % p.length]!;
    return Math.hypot(q[0] - v[0], q[1] - v[1]) > 1e-9;
  });
}

const dreh = (a: Umriss[number], b: Umriss[number], c: Umriss[number]): number => (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);

const kreuzen = (a: Umriss[number], b: Umriss[number], c: Umriss[number], d: Umriss[number]): boolean =>
  dreh(a, b, c) * dreh(a, b, d) < -1e-24 && dreh(c, d, a) * dreh(c, d, b) < -1e-24;

/** Wahr, wenn der geschlossene Zug sich nicht selbst kreuzt und nirgends auf sich zurückläuft. */
export function kreuzungsfrei(z: Umriss): boolean {
  const n = z.length;
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [z[i]!, z[(i + 1) % n]!, z[(i + 2) % n]!];
    const vor = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
    if (vor < 0 && Math.abs(dreh(a, b, c)) < -vor * 1e-6) return false;
    for (let j = i + 2; j < n; j++) if (kreuzen(a, b, z[j]!, z[(j + 1) % n]!)) return false;
  }
  return true;
}

/** Wahr, wenn sich die Züge untereinander nirgends näher als `abstand` kommen. */
export function getrennt(zuege: readonly Umriss[], abstand: number): boolean {
  const s = zuege.flatMap((z, nr) => z.map((p, i) => ({ nr, p, q: z[(i + 1) % z.length]! })));
  const weit = (p: Punkt2, a: Punkt2, b: Punkt2): number => {
    const [x, y] = [b[0] - a[0], b[1] - a[1]];
    const f = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1)));
    return Math.hypot(p[0] - a[0] - x * f, p[1] - a[1] - y * f);
  };
  for (let i = 0; i < s.length; i++) {
    const { nr, p: a, q: b } = s[i]!;
    for (let j = i + 1; j < s.length; j++) {
      const { nr: andere, p: c, q: d } = s[j]!;
      if (nr === andere) continue;
      if (Math.max(a[0], b[0]) + abstand < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) + abstand < Math.min(a[0], b[0])) continue;
      if (Math.max(a[1], b[1]) + abstand < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) + abstand < Math.min(a[1], b[1])) continue;
      if (kreuzen(a, b, c, d) || Math.min(weit(a, c, d), weit(b, c, d), weit(c, a, b), weit(d, a, b)) < abstand) return false;
    }
  }
  return true;
}

export function enthaelt(u: Umriss, x: number, y: number): boolean {
  let drin = false;
  for (let i = 0; i < u.length; i++) {
    const p = u[i]!;
    const q = u[(i + 1) % u.length]!;
    if (p[1] > y !== q[1] > y && x < p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])) drin = !drin;
  }
  return drin;
}

// ---------------------------------------------------------------- Züge mit gebrochenen Ecken

/** Linienzug mit Normalen, dessen scharfe Außenecken durch Fasen ersetzt sind. Außen liegt rechts der Laufrichtung. */
export interface Zug {
  geschlossen: boolean;
  punkte: Ort2[];
  /** Zu jedem Punkt die Ecke des Ausgangszugs. */
  ecke: number[];
  /** Zu jeder Strecke die Normalen an Anfang und Ende. */
  ab: Ort2[];
  an: Ort2[];
  fase: boolean[];
  /** Zu jeder Strecke die Strecke des Ausgangszugs, bei Fasen die Ecke. */
  quelle: number[];
  /** Radius je Ecke des Ausgangszugs, 0 ohne Fase. */
  radius: number[];
}

/**
 * `radius` je Ecke bricht nur scharfe Außenecken (Knick nach links, über `weich` Grad). Eine einzelne Stufe ist eine
 * Fase; ihre Normalen kommen von den Nachbarflächen, damit sie wie eine Rundung wirkt und die Flächen eben bleiben.
 */
export function baueZug(p: Umriss, geschlossen: boolean, radius: number | readonly number[], stufen: number, weich: number): Zug {
  const s = strecken(p, geschlossen);
  const n = p.length;
  const zahl = s.laenge.length;
  const hart = p.map((q, k) => q[2] === false || (q[2] !== true && Math.abs(s.winkel[k]!) > weich * GRAD + 1e-9));
  // So weit lässt sich eine Strecke einrücken, bis sie verschwindet. Größere Radien würden dabei umklappen.
  const platz = s.laenge.map((l, i) => {
    const t = Math.max(0, halbtangens(s.winkel[i]!)) + Math.max(0, halbtangens(s.winkel[(i + 1) % n]!));
    return t > 0 ? (0.9 * l) / t : Infinity;
  });
  const tang = p.map((_, k) => {
    const wunsch = typeof radius === 'number' ? radius : radius[k]!;
    if (!hart[k] || s.winkel[k]! <= 0 || wunsch <= 0) return 0;
    const t = halbtangens(s.winkel[k]!);
    return Math.min(wunsch * Math.min(1, SPITZ / t), platz[geschlossen ? (k + zahl - 1) % zahl : k - 1]!, platz[k]!) * t;
  });
  const z: Zug = { geschlossen, punkte: [], ecke: [], ab: [], an: [], fase: [], quelle: [], radius: p.map(() => 0) };
  const normale = (i: number): Ort2 => [s.dy[i]!, -s.dx[i]!];
  const ein: Ort2[] = [];
  const aus: Ort2[] = [];
  p.forEach((q, k) => {
    const v = geschlossen ? (k + zahl - 1) % zahl : k - 1;
    const strecke = (von: Ort2, bis: Ort2, fase: boolean, quelle: number): void => {
      z.ab.push(von);
      z.an.push(bis);
      z.fase.push(fase);
      z.quelle.push(quelle);
    };
    const t = tang[k]!;
    if (t > 1e-9) {
      const r = t / halbtangens(s.winkel[k]!);
      z.radius[k] = r;
      const b = eckbogen(s, q, k, r, stufen);
      ein[k] = [b[0]!.nx, b[0]!.ny];
      aus[k] = [b[stufen]!.nx, b[stufen]!.ny];
      b.forEach((e, j) => {
        z.punkte.push([e.x, e.y]);
        z.ecke.push(k);
        if (j < stufen) strecke([e.nx, e.ny], [b[j + 1]!.nx, b[j + 1]!.ny], true, k);
      });
    } else {
      z.punkte.push([q[0], q[1]]);
      z.ecke.push(k);
      if (v < 0 || k >= zahl) {
        const einzig = normale(v < 0 ? 0 : zahl - 1);
        ein[k] = einzig;
        aus[k] = einzig;
      } else if (hart[k]) {
        ein[k] = normale(v);
        aus[k] = normale(k);
      } else {
        // Lange Strecken bestimmen die Normale fast allein, so bleiben ebene Flächen neben Rundungen eben.
        const a = s.laenge[v]! ** 2;
        const b = s.laenge[k]! ** 2;
        const x = s.dy[v]! * a + s.dy[k]! * b;
        const y = -s.dx[v]! * a - s.dx[k]! * b;
        const l = Math.hypot(x, y);
        ein[k] = l > 0 ? [x / l, y / l] : normale(k);
        aus[k] = ein[k]!;
      }
    }
    if (k < zahl) strecke(aus[k]!, [0, 0], false, k);
  });
  // Die Endnormale einer Fläche kennt man erst, wenn die nächste Ecke fertig ist.
  for (let i = 0; i < z.fase.length; i++) if (!z.fase[i]) z.an[i] = ein[(z.quelle[i]! + 1) % n]!;
  return z;
}

/** Lage aller Punkte eines Zugs, wenn der Rand um `d` in den Körper rückt. Gebrochene Ecken schrumpfen dabei auf einen Punkt. */
export function eingerueckt(p: Umriss, z: Zug, d: number): Ort2[] {
  const innen = einwaerts(p, d);
  return z.punkte.map((q, j): Ort2 => {
    const k = z.ecke[j]!;
    if (z.radius[k]! <= d + KURZ) return innen[k]!;
    const [nx, ny] = z.ab[j]!;
    return [q[0] - nx * d, q[1] - ny * d];
  });
}

/** Wahr, wenn der Rand Schritt für Schritt auf diese Tiefen einrücken kann, ohne dass ein Wandstück dabei umklappt. */
export function rueckbar(p: Umriss, z: Zug, tiefen: readonly number[]): boolean {
  let alt = z.punkte;
  const n = alt.length;
  for (const d of tiefen) {
    const neu = eingerueckt(p, z, d);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [dx, dy] = [z.punkte[j]![0] - z.punkte[i]![0], z.punkte[j]![1] - z.punkte[i]![1]];
      const [a, b, c, e] = [alt[i]!, alt[j]!, neu[i]!, neu[j]!];
      if (dx * (e[0] - c[0]) + dy * (e[1] - c[1]) < -1e-15) return false;
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) continue;
      const l = Math.hypot(dx, dy);
      const aussen = (q: Ort2): number => ((q[0] - a[0]) * dy - (q[1] - a[1]) * dx) / l;
      if (aussen(c) > 1e-9 || aussen(e) > 1e-9) return false;
    }
    alt = neu;
  }
  const dicht = verdichtet(alt);
  return dicht.length > 2 && inhalt(dicht) * inhalt(p) > 0 && kreuzungsfrei(dicht);
}

// ---------------------------------------------------------------- Dreiecke

/**
 * Zerlegt eine Fläche mit Löchern in Dreiecke (gegen den Uhrzeigersinn). Die Nummern zählen erst den Rand, dann die
 * Löcher der Reihe nach. Alle Punkte werden benutzt, auch solche auf geraden Strecken.
 */
export function trianguliere(aussen: Umriss, loecher: readonly Umriss[] = []): number[] {
  const p: Punkt2[] = [...aussen];
  let ring = aussen.map((_, i) => i);
  if (inhalt(aussen) < 0) ring.reverse();
  const offen = loecher.map((l) => {
    const nummern = l.map((_, i) => p.length + i);
    p.push(...l);
    return inhalt(l) > 0 ? nummern.reverse() : nummern;
  });
  while (offen.length > 0) ring = verbinde(p, ring, offen);
  const dreiecke = ohren(p, ring);
  const winkel: Winkelmesser = (c, a, b) => {
    const [ax, ay] = [p[a]![0] - p[c]![0], p[a]![1] - p[c]![1]];
    const [bx, by] = [p[b]![0] - p[c]![0], p[b]![1] - p[c]![1]];
    const l = Math.hypot(ax, ay) * Math.hypot(bx, by);
    return [(ax * by - ay * bx) / l, (ax * bx + ay * by) / l];
  };
  tausche(dreiecke, p.length, winkel, (a, q, b, c) => dreh(p[a]!, p[q]!, p[c]!) > 0 && dreh(p[q]!, p[b]!, p[c]!) > 0);
  return dreiecke;
}

/** Ob die Richtung von b nach q zwischen den Strecken a-b und b-c im Inneren (links) liegt. */
function imWinkel(p: readonly Punkt2[], a: number, b: number, c: number, q: Punkt2): boolean {
  const rein = dreh(p[a]!, p[b]!, q);
  const raus = dreh(p[b]!, p[c]!, q);
  return dreh(p[a]!, p[b]!, p[c]!) >= 0 ? rein > 0 && raus > 0 : rein > 0 || raus > 0;
}

/** Hängt ein Loch über die kürzeste freie Brücke an den Rand. */
function verbinde(p: readonly Punkt2[], ring: number[], offen: number[][]): number[] {
  const abstand = (a: number, b: number): number => Math.hypot(p[a]![0] - p[b]![0], p[a]![1] - p[b]![1]);
  const frei = (a: number, b: number): boolean => {
    for (const zug of [ring, ...offen]) {
      for (let i = 0; i < zug.length; i++) {
        const c = zug[i]!;
        const d = zug[(i + 1) % zug.length]!;
        if (c === a || c === b || d === a || d === b) continue;
        const o1 = dreh(p[a]!, p[b]!, p[c]!);
        const o2 = dreh(p[a]!, p[b]!, p[d]!);
        const o3 = dreh(p[c]!, p[d]!, p[a]!);
        const o4 = dreh(p[c]!, p[d]!, p[b]!);
        const e = 1e-16;
        if (((o1 <= e && o2 >= -e) || (o1 >= -e && o2 <= e)) && ((o3 <= e && o4 >= -e) || (o3 >= -e && o4 <= e))) {
          // Alle vier auf einer Geraden: nur schlimm, wenn sich die Strecken überdecken.
          const x = Math.abs(p[a]![0] - p[b]![0]) > Math.abs(p[a]![1] - p[b]![1]) ? 0 : 1;
          if (Math.max(p[c]![x], p[d]![x]) > Math.min(p[a]![x], p[b]![x]) && Math.min(p[c]![x], p[d]![x]) < Math.max(p[a]![x], p[b]![x])) return false;
          if (Math.abs(o1) > e || Math.abs(o2) > e) return false;
        }
      }
    }
    return true;
  };
  const naechste = offen.map((l, nr) => ({ nr, weit: Math.min(...l.map((a) => Math.min(...ring.map((b) => abstand(a, b))))) }));
  naechste.sort((a, b) => a.weit - b.weit);
  for (const { nr } of naechste) {
    const l = offen[nr]!;
    const paare: { i: number; j: number; weit: number }[] = [];
    l.forEach((a, i) => ring.forEach((b, j) => paare.push({ i, j, weit: abstand(a, b) })));
    paare.sort((a, b) => a.weit - b.weit);
    for (const { i, j } of paare) {
      const a = l[i]!;
      const b = ring[j]!;
      if (!imWinkel(p, ring[(j + ring.length - 1) % ring.length]!, b, ring[(j + 1) % ring.length]!, p[a]!)) continue;
      if (!imWinkel(p, l[(i + l.length - 1) % l.length]!, a, l[(i + 1) % l.length]!, p[b]!)) continue;
      if (!frei(a, b)) continue;
      offen.splice(nr, 1);
      return [...ring.slice(0, j + 1), ...l.slice(i), ...l.slice(0, i + 1), ...ring.slice(j)];
    }
  }
  throw new Error('trianguliere: Ein Loch liegt nicht innerhalb des Umrisses oder berührt ein anderes.');
}

function ohren(p: readonly Punkt2[], start: readonly number[]): number[] {
  const ring = [...start];
  const aus: number[] = [];
  const gleich = (a: number, b: number): boolean => a === b || (p[a]![0] === p[b]![0] && p[a]![1] === p[b]![1]);
  let groesse = 0;
  for (const i of ring) groesse = Math.max(groesse, Math.abs(p[i]![0] - p[ring[0]!]![0]), Math.abs(p[i]![1] - p[ring[0]!]![1]));
  const klein = groesse * groesse * 1e-12;
  let i = 0;
  let ohne = 0;
  while (ring.length > 3) {
    const n = ring.length;
    i %= n;
    const a = ring[(i + n - 1) % n]!;
    const b = ring[i]!;
    const c = ring[(i + 1) % n]!;
    let gut = dreh(p[a]!, p[b]!, p[c]!) > klein;
    for (let j = 0; gut && j < n; j++) {
      const q = ring[j]!;
      if (gleich(q, a) || gleich(q, b) || gleich(q, c)) continue;
      if (dreh(p[a]!, p[b]!, p[q]!) >= -klein && dreh(p[b]!, p[c]!, p[q]!) >= -klein && dreh(p[c]!, p[a]!, p[q]!) >= -klein) gut = false;
    }
    if (gut) {
      aus.push(a, b, c);
      ring.splice(i, 1);
      ohne = 0;
      // Von der anderen Seite weitermachen, sonst entstehen lange Fächer.
      i += 1;
    } else {
      i += 1;
      if (++ohne > n) throw new Error('trianguliere: Der Umriss überschneidet sich selbst.');
    }
  }
  aus.push(ring[0]!, ring[1]!, ring[2]!);
  return aus;
}

/** Sinus und Kosinus des Winkels an der Ecke c zwischen a und b. */
export type Winkelmesser = (c: number, a: number, b: number) => readonly [sinus: number, kosinus: number];

/**
 * Tauscht Diagonalen, bis keine spitzen Dreiecke mehr zu vermeiden sind (Delaunay). `darf` prüft das Viereck a-q-b-c,
 * in dem die Diagonale a-b durch q-c ersetzt würde. Ändert `t` und gibt die Nummern der geänderten Dreiecke zurück.
 */
export function tausche(t: number[], ecken: number, winkel: Winkelmesser, darf: (a: number, q: number, b: number, c: number) => boolean): Set<number> {
  const neu = new Set<number>();
  const kanten = new Map<number, number>();
  const merke = (d: number): void => {
    for (let k = 0; k < 3; k++) kanten.set(t[d + k]! * ecken + t[d + ((k + 1) % 3)]!, d + k);
  };
  for (let d = 0; d < t.length; d += 3) merke(d);
  const stapel = t.map((_, i) => i);
  for (let rest = t.length * 40; rest > 0 && stapel.length > 0; rest--) {
    const e = stapel.pop()!;
    const d = e - (e % 3);
    const a = t[e]!;
    const b = t[d + ((e + 1) % 3)]!;
    const c = t[d + ((e + 2) % 3)]!;
    const g = kanten.get(b * ecken + a);
    if (g === undefined) continue;
    const h = g - (g % 3);
    const q = t[h + ((g + 2) % 3)]!;
    const [s1, c1] = winkel(c, a, b);
    const [s2, c2] = winkel(q, b, a);
    if (s1 * c2 + c1 * s2 >= -1e-9 || !darf(a, q, b, c)) continue;
    for (let k = 0; k < 3; k++) {
      kanten.delete(t[d + k]! * ecken + t[d + ((k + 1) % 3)]!);
      kanten.delete(t[h + k]! * ecken + t[h + ((k + 1) % 3)]!);
    }
    t[d] = a;
    t[d + 1] = q;
    t[d + 2] = c;
    t[h] = q;
    t[h + 1] = b;
    t[h + 2] = c;
    merke(d);
    merke(h);
    neu.add(d / 3).add(h / 3);
    for (let k = 0; k < 3; k++) stapel.push(d + k, h + k);
  }
  return neu;
}
