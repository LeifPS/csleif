import type { Anstrich } from './form.ts';
import { Koerper } from './koerper.ts';
import { einheit, type Punkt3 } from './matrix.ts';
import { baueZug, eingerueckt, enthaelt, getrennt, inhalt, kreuzungsfrei, linksherum, rueckbar, sauber, trianguliere, verdichtet, type Ort2, type Punkt2, type Umriss, type Zug } from './umriss.ts';

/** Knick in Grad, ab dem Ecken eines Umrisses als scharf gelten und eine Fase bekommen. */
export const WEICH = 35;
/** Schmalere Fasen fielen beim Verschweißen der Ecken teilweise zusammen und entfallen deshalb ganz. */
const SCHMALSTE = 2e-5;

/** Umlaufende Nut in der Außenwand. */
export interface Fuge {
  /** Mitte der Nut entlang der Achse. */
  bei: number;
  breite: number;
  tief: number;
  /** Fase am Rand der Nut. */
  fase?: number;
  /** Farbe im Inneren der Nut, zum Beispiel für Dichtungen oder Leuchtstreifen. */
  anstrich?: Anstrich;
}

/** Vertiefung, Erhebung oder nur andersfarbiges Feld auf einer ebenen Fläche. */
export interface Relief {
  /** Ein Umriss oder mehrere gleichartige, zum Beispiel aus `reihe`. */
  umriss: Umriss | readonly Umriss[];
  /** Meter. Negativ vertieft, positiv erhaben, 0 färbt nur um. */
  hoehe: number;
  /** Fase am oberen Rand. Ohne Angabe ein Drittel der Höhe, höchstens 1 mm. */
  fase?: number;
  /** Farbe des Felds samt Wänden. */
  anstrich?: Anstrich;
  /** Weitere Reliefs auf dem Boden oder der Oberseite dieses Felds. */
  relief?: readonly Relief[];
}

export interface PrismaMasse {
  von: number;
  bis: number;
  /** Fase an der Stirn bei `von`, bei `bis` und an den Längskanten. */
  anfang: number;
  ende: number;
  laengs: number;
  stufen: number;
  weich: number;
  loecher: readonly Umriss[];
  fugen: readonly Fuge[];
  reliefAnfang: readonly Relief[];
  reliefEnde: readonly Relief[];
  /** Größe und Verschiebung des Umrisses am Ende gegenüber dem Anfang. */
  verjuengt: readonly [number, number];
  versatz: readonly [number, number];
}

/** Bildet Ebenenkoordinaten (x, y) und die Höhe über der Ebene auf den Körper ab. */
interface Ebene {
  ort(x: number, y: number, h: number): Punkt3;
  richtung(x: number, y: number, h: number): Punkt3;
  /** Linkshändig: Flächen müssen andersherum laufen. */
  kehrt: boolean;
}

const VORN: Ebene = { ort: (x, y, h) => [x, y, h], richtung: (x, y, h) => [x, y, h], kehrt: false };
const HINTEN: Ebene = { ort: (x, y, h) => [x, y, -h], richtung: (x, y, h) => [x, y, -h], kehrt: true };

const rechtsherum = (u: Umriss): Umriss => (inhalt(u) > 0 ? [...u].reverse() : u);

function setze(k: Koerper, e: Ebene, p: Punkt3[], n: Punkt3[], fase: boolean): void {
  if (e.kehrt) k.flaeche(p.reverse(), n.reverse(), fase);
  else k.flaeche(p, n, fase);
}

/** Wand aus einem Umriss, der einem Schnitt folgt: x = -Einrückung, y = Höhe. Strecken in `ohne` fehlen. */
function mantel(k: Koerper, e: Ebene, rand: Umriss, zug: Zug, schnitt: Zug, farbe: (quelle: number) => Anstrich | null | false): void {
  const ringe = schnitt.punkte.map(([x]) => eingerueckt(rand, zug, -x));
  const normale = (a: Ort2, s: Ort2): Punkt3 => einheit(e.richtung(a[0] * s[0], a[1] * s[0], s[1]));
  const alt = k.anstrich;
  schnitt.fase.forEach((sFase, j) => {
    const ton = sFase ? null : farbe(schnitt.quelle[j]!);
    if (ton === false) return;
    k.anstrich = ton ?? alt;
    const [r0, r1] = [ringe[j]!, ringe[j + 1]!];
    const [h0, h1] = [schnitt.punkte[j]![1], schnitt.punkte[j + 1]![1]];
    zug.fase.forEach((zFase, i) => {
      const i1 = (i + 1) % zug.punkte.length;
      const p = [e.ort(...r0[i]!, h0), e.ort(...r0[i1]!, h0), e.ort(...r1[i1]!, h1), e.ort(...r1[i]!, h1)];
      const [a, b] = [zug.ab[i]!, zug.an[i]!];
      const [s, t] = [schnitt.ab[j]!, schnitt.an[j]!];
      setze(k, e, p, [normale(a, s), normale(b, s), normale(b, t), normale(a, t)], sFase || zFase);
    });
  });
  k.anstrich = alt;
}

const einzelne = (u: Umriss | readonly Umriss[]): readonly Umriss[] => (typeof u[0]?.[0] === 'number' ? [u as Umriss] : (u as readonly Umriss[]));

/** Ebene Stirnfläche mit Löchern und Reliefs auf der Höhe `h`. */
function deckel(k: Koerper, e: Ebene, h: number, aussen: Ort2[], loecher: readonly Ort2[][], reliefs: readonly Relief[]): void {
  const raender = [...loecher];
  const alt = k.anstrich;
  for (const r of reliefs) {
    const tief = r.hoehe < 0;
    const hub = Math.abs(r.hoehe);
    const felder = einzelne(r.umriss).map((roh) => {
      const u = sauber(roh, true);
      if (u.length < 3) throw new Error('relief: Ein Umriss hat weniger als drei verschiedene Punkte.');
      return tief ? rechtsherum(u) : linksherum(u);
    });
    // Die Fase weitet Vertiefungen auf. Sie schrumpft, bis alle Felder nebeneinander passen.
    let fase = Math.min(r.fase ?? Math.min(hub / 3, 0.001), hub * 0.9);
    let zuege: Zug[];
    let raeume: Ort2[][];
    for (;;) {
      if (fase < SCHMALSTE) fase = 0;
      zuege = felder.map((u) => baueZug(u, true, fase, 1, WEICH));
      raeume = felder.map((u, i) => verdichtet(eingerueckt(u, zuege[i]!, tief ? fase : 0)));
      if (fase === 0 || (felder.every((u, i) => rueckbar(u, zuege[i]!, [fase])) && getrennt([aussen, ...raender, ...raeume], SCHMALSTE))) break;
      fase *= 0.8;
    }
    raender.push(...raeume);
    felder.forEach((u, i) => {
      const innen = verdichtet(eingerueckt(u, zuege[i]!, tief ? 0 : fase));
      k.anstrich = r.anstrich ?? alt;
      if (hub > 0) {
        const weit = 1 + 10 * fase;
        const schnitt = baueZug([[0, tief ? h - hub : h], [0, tief ? h : h + hub], [-weit, tief ? h : h + hub]], false, [0, fase, 0], 1, WEICH);
        mantel(k, e, u, zuege[i]!, schnitt, (q) => (q === 0 ? null : false));
      }
      deckel(k, e, h + r.hoehe, tief ? innen.reverse() : innen, [], r.relief ?? []);
      k.anstrich = alt;
    });
  }
  if (raender.length > 0) pruefeRaender(aussen, raender);
  const p = [aussen, ...raender].flat();
  const n = einheit(e.richtung(0, 0, 1));
  const t = trianguliere(aussen, raender);
  for (let i = 0; i < t.length; i += 3) {
    setze(k, e, [0, 1, 2].map((j) => e.ort(...p[t[i + j]!]!, h)), [n, n, n], false);
  }
}

function pruefeRaender(aussen: Ort2[], raender: readonly Ort2[][]): void {
  if (!getrennt([aussen, ...raender], SCHMALSTE)) throw new Error('Ein Loch oder Relief berührt den Rand oder ein anderes.');
  raender.forEach((r, i) => {
    const [x, y] = r[0]!;
    if (!enthaelt(aussen, x, y)) throw new Error('Ein Loch oder Relief liegt außerhalb der Fläche.');
    if (raender.some((q, j) => j !== i && enthaelt(q, x, y))) throw new Error('Ein Loch oder Relief liegt in einem anderen. Dafür gibt es `relief` im Relief.');
  });
}

export function bauePrisma(profil: Umriss, w: PrismaMasse): Koerper {
  const aussen = linksherum(sauber(profil, true));
  const loecher = w.loecher.map((l) => rechtsherum(sauber(l, true)));
  if (aussen.length < 3) throw new Error('prisma: Der Umriss hat weniger als drei verschiedene Punkte.');
  if (![aussen, ...loecher].every(kreuzungsfrei)) throw new Error('prisma: Der Umriss oder ein Loch überschneidet sich selbst oder läuft auf sich zurück.');
  const lang = w.bis - w.von;
  if (!(lang > 0)) throw new Error('prisma: Die Tiefe muss größer als 0 sein.');

  // Zu große Fasen schrumpfen, bis sie in schmale Stellen passen.
  const raender = [aussen, ...loecher];
  let teil = Math.min(1, (0.45 * lang) / Math.max(w.anfang, w.ende, 1e-12));
  const breite = (fase: number): number => (fase * teil < SCHMALSTE ? 0 : fase * teil);
  let zuege: Zug[];
  for (;;) {
    const tief = breite(Math.max(w.anfang, w.ende));
    zuege = raender.map((r) => baueZug(r, true, breite(w.laengs), w.stufen, w.weich));
    if (tief === 0) break;
    const tiefen = Array.from({ length: w.stufen }, (_, i) => tief * (1 - Math.cos((((i + 1) / w.stufen) * Math.PI) / 2)));
    if (raender.every((r, i) => rueckbar(r, zuege[i]!, tiefen)) && getrennt(raender.map((r, i) => eingerueckt(r, zuege[i]!, tief)), SCHMALSTE)) break;
    teil *= 0.85;
  }
  const anfang = breite(w.anfang);
  const ende = breite(w.ende);

  const weit = 1;
  const punkte: Punkt2[] = [[-weit, w.von], [0, w.von]];
  const radien = [0, anfang];
  const farben: (Anstrich | undefined)[] = [undefined, undefined];
  let bisher = w.von + anfang;
  for (const f of [...w.fugen].sort((a, b) => a.bei - b.bei)) {
    const [a, b] = [f.bei - f.breite / 2, f.bei + f.breite / 2];
    if (a <= bisher || b >= w.bis - ende) throw new Error(`fuge: Die Nut bei ${f.bei} überschneidet eine andere oder ragt über den Körper (${w.von} bis ${w.bis}).`);
    if (!rueckbar(aussen, zuege[0]!, f.fase ? [f.fase, f.tief] : [f.tief]) || !getrennt([eingerueckt(aussen, zuege[0]!, f.tief), ...loecher], SCHMALSTE)) throw new Error(`fuge: Die Nut bei ${f.bei} ist tiefer, als der Körper dort dick ist.`);
    punkte.push([0, a], [-f.tief, a], [-f.tief, b], [0, b]);
    radien.push(f.fase ?? 0, 0, 0, f.fase ?? 0);
    farben.push(f.anstrich, f.anstrich, f.anstrich, undefined);
    bisher = b;
  }
  punkte.push([0, w.bis], [-weit, w.bis]);
  radien.push(ende, 0);

  const k = new Koerper();
  const letzte = punkte.length - 2;
  const schnitt = baueZug(punkte, false, radien, w.stufen, WEICH);
  const glatt = baueZug([[-weit, w.von], [0, w.von], [0, w.bis], [-weit, w.bis]], false, [0, anfang, ende, 0], w.stufen, WEICH);
  mantel(k, VORN, aussen, zuege[0]!, schnitt, (q) => (q === 0 || q === letzte ? false : (farben[q] ?? null)));
  loecher.forEach((l, i) => mantel(k, VORN, l, zuege[i + 1]!, glatt, (q) => (q === 1 ? null : false)));

  const stirn = (d: number): Ort2[][] => raender.map((r, i) => verdichtet(eingerueckt(r, zuege[i]!, d)));
  const [a0, ...aLoecher] = stirn(anfang);
  const [e0, ...eLoecher] = stirn(ende);
  if (loecher.length > 0) pruefeRaender(e0!, eLoecher);
  deckel(k, HINTEN, -w.von, a0!, aLoecher, w.reliefAnfang);
  deckel(k, VORN, w.bis, e0!, eLoecher, w.reliefEnde);

  const [sx, sy] = w.verjuengt;
  const [dx, dy] = w.versatz;
  if (sx !== 1 || sy !== 1 || dx !== 0 || dy !== 0) {
    // Die Fasen selbst bleiben unverzerrt, an stark schrägen Wänden klappten sie sonst um.
    const start = w.von + anfang;
    const mitte = w.bis - ende - start;
    k.verforme(
      (x, y, z) => {
        const t = Math.max(0, Math.min(1, (z - start) / mitte));
        return [x * (1 + (sx - 1) * t) + dx * t, y * (1 + (sy - 1) * t) + dy * t, z];
      },
      ([x, y, z]) => {
        const t = Math.max(0, Math.min(1, (z - start) / mitte));
        return [1 + (sx - 1) * t, 0, 0, 0, 0, 1 + (sy - 1) * t, 0, 0, (x * (sx - 1) + dx) / mitte, (y * (sy - 1) + dy) / mitte, 1, 0, 0, 0, 0, 1];
      },
    );
  }
  return k;
}

// ---------------------------------------------------------------- Quader

/** Seiten aus Sicht des Trägers: vorn ist -z, rechts +x, oben +y. */
export const SEITEN = ['rechts', 'links', 'oben', 'unten', 'hinten', 'vorn'] as const;
export type Seite = (typeof SEITEN)[number];
export type KantenName = Seite | `${Seite}-${Seite}`;

const NORMALE: readonly Punkt3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** Je Seite die Seiten, zu denen x und y ihrer Ebene zeigen, von außen gesehen nach rechts und nach oben. */
const RAHMEN: readonly (readonly [number, number])[] = [[5, 2], [4, 2], [0, 5], [0, 4], [0, 2], [1, 2]];

export interface QuaderMasse {
  groesse: Punkt3;
  /** Fasenbreite der Kanten entlang x, y und z. */
  fase: Punkt3;
  ohne: readonly KantenName[];
  relief: Partial<Record<Seite, readonly Relief[]>>;
}

export function baueQuader(w: QuaderMasse): Koerper {
  const halb = w.groesse.map((g) => g / 2) as [number, number, number];
  if (halb.some((h) => !(h > 0))) throw new Error('quader: Alle Maße müssen größer als 0 sein.');
  const aus = new Set<number>();
  for (const name of w.ohne) {
    const [a, b] = name.split('-').map((s) => SEITEN.indexOf(s as Seite)) as [number, number | undefined];
    if (a < 0 || (b !== undefined && (b < 0 || a >> 1 === b >> 1))) throw new Error(`quader: Die Kante „${name}“ gibt es nicht.`);
    for (let s = 0; s < 6; s++) if (s >> 1 !== a >> 1 && (b === undefined || s === b)) aus.add(a * 6 + s).add(s * 6 + a);
  }
  // Seiten zählen wie SEITEN: gerade Nummern zeigen in Plusrichtung, s ^ 1 liegt gegenüber.
  const breite = (s: number, t: number): number => {
    if (aus.has(s * 6 + t)) return 0;
    return Math.min(w.fase[3 - (s >> 1) - (t >> 1)]!, 0.96 * halb[s >> 1]!, 0.96 * halb[t >> 1]!);
  };
  const punkt = (f: number, g: number, dg: number, h: number, dh: number): Punkt3 => {
    const p: [number, number, number] = [0, 0, 0];
    p[f >> 1] = (f & 1 ? -1 : 1) * halb[f >> 1]!;
    p[g >> 1] = (g & 1 ? -1 : 1) * (halb[g >> 1]! - dg);
    p[h >> 1] = (h & 1 ? -1 : 1) * (halb[h >> 1]! - dh);
    return p;
  };
  /** Ende der Fase zwischen f und g auf der Fläche f, an der Ecke zu h. */
  const ende = (f: number, g: number, h: number): Punkt3 => {
    const a = breite(f, g);
    return punkt(f, g, a, h, Math.max(breite(f, h), breite(g, h) - a));
  };

  const k = new Koerper();
  for (let f = 0; f < 6; f++) {
    const [u, v] = RAHMEN[f]!;
    const [nu, nv, nf] = [NORMALE[u]!, NORMALE[v]!, NORMALE[f]!];
    const e: Ebene = {
      ort: (x, y, h) => [0, 1, 2].map((i) => nu[i]! * x + nv[i]! * y + nf[i]! * h) as [number, number, number],
      richtung: (x, y, h) => e.ort(x, y, h),
      kehrt: false,
    };
    const rand: Ort2[] = [ende(f, u ^ 1, v ^ 1), ende(f, v ^ 1, u ^ 1), ende(f, v ^ 1, u), ende(f, u, v ^ 1), ende(f, u, v), ende(f, v, u), ende(f, v, u ^ 1), ende(f, u ^ 1, v)].map((p) => [
      p[0] * nu[0] + p[1] * nu[1] + p[2] * nu[2],
      p[0] * nv[0] + p[1] * nv[1] + p[2] * nv[2],
    ]);
    deckel(k, e, halb[f >> 1]!, verdichtet(rand), [], w.relief[SEITEN[f]!] ?? []);
  }
  const lege = (p: Punkt3[], n: Punkt3[], hin: Punkt3): void => {
    // Die Umlaufrichtung hängt von der Ecke ab: einmal rechnen, notfalls umdrehen.
    let s = 0;
    for (let i = 1; i + 1 < p.length; i++) {
      const [a, b, c] = [p[0]!, p[i]!, p[i + 1]!];
      const x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const y = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      s += hin[0] * (x[1]! * y[2]! - x[2]! * y[1]!) + hin[1] * (x[2]! * y[0]! - x[0]! * y[2]!) + hin[2] * (x[0]! * y[1]! - x[1]! * y[0]!);
    }
    if (Math.abs(s) > 1e-15) k.flaeche(s < 0 ? p.reverse() : p, s < 0 ? n.reverse() : n, true);
  };
  const summe = (...s: number[]): Punkt3 => s.reduce<Punkt3>((a, b) => [a[0] + NORMALE[b]![0], a[1] + NORMALE[b]![1], a[2] + NORMALE[b]![2]], [0, 0, 0]);
  for (let f = 0; f < 6; f++)
    for (let g = f + 1; g < 6; g++) {
      if (f >> 1 === g >> 1) continue;
      const h = 2 * (3 - (f >> 1) - (g >> 1));
      lege([ende(f, g, h), ende(f, g, h + 1), ende(g, f, h + 1), ende(g, f, h)], [NORMALE[f]!, NORMALE[f]!, NORMALE[g]!, NORMALE[g]!], summe(f, g));
    }
  for (const a of [0, 1])
    for (const b of [2, 3])
      for (const c of [4, 5]) {
        const n = [a, a, b, b, c, c].map((s) => NORMALE[s]!);
        lege([ende(a, c, b), ende(a, b, c), ende(b, a, c), ende(b, c, a), ende(c, b, a), ende(c, a, b)], n, summe(a, b, c));
      }
  return k;
}
