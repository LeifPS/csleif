import { Form, kurve, rechteck, reihe, rund, type Anstrich, type PrismaWahl, type Punkt2, type Punkt3, type Relief, type Umriss } from '../../form/form.ts';

/** Bewegliche und feste Teile einer Waffe. Der Griff liegt am Ursprung, -z zeigt zur Mündung. */
export interface WaffenModell {
  teile: { koerper: Form; magazin?: Form; verschluss?: Form; dreher?: Form };
  punkte: {
    muendung: Punkt3;
    auswurf: Punkt3;
    /** Hier greift die linke Hand. */
    vorne: Punkt3;
    /** Hier fasst die linke Hand beim Nachladen an. */
    magazin: Punkt3;
  };
  /** Weg, auf dem das Magazin herausgezogen wird. */
  magazinWeg: Punkt3;
  /** Rücklauf des Verschlusses in Metern. */
  hub: number;
  /** Drehachse des Teils `dreher` und Grad je Schuss. */
  dreher?: { mitte: Punkt3; achse: Punkt3; grad: number };
  haltung: 'pistole' | 'gewehr' | 'werkzeug';
}

export const GRAPHIT: Anstrich = { farbe: '#2c323b', rau: 0.55, metall: 0.25, kante: 1.7 };
export const DUNKEL: Anstrich = { farbe: '#1a1e25', rau: 0.6, metall: 0.2, kante: 1.6 };
export const STAHL: Anstrich = { farbe: '#77879a', rau: 0.34, metall: 0.9, kante: 1.3 };
export const DUNKELSTAHL: Anstrich = { farbe: '#46525f', rau: 0.4, metall: 0.85, kante: 1.5 };
export const GUMMI: Anstrich = { farbe: '#14171c', rau: 0.92, metall: 0, kante: 1.5 };
export const KERAMIK: Anstrich = { farbe: '#d9d4c7', rau: 0.36, metall: 0, kante: 1.08 };
export const KUPFER: Anstrich = { farbe: '#c8743a', rau: 0.3, metall: 1, kante: 1.25 };
export const MESSING: Anstrich = { farbe: '#c9a24a', rau: 0.3, metall: 1, kante: 1.25 };
export const lack = (farbe: string, rau = 0.42): Anstrich => ({ farbe, rau, metall: 0.1, kante: 1.2 });
export const licht = (farbe: string, leuchten = 0.8): Anstrich => ({ farbe, rau: 0.3, metall: 0, leuchten, kante: 1 });

/** Punkt aus Seitenansicht: nach vorn, nach oben, nach rechts. */
export const pk = (vorn: number, hoch: number, rechts = 0): Punkt3 => [rechts, hoch, -vorn];

/** Körper aus dem Seitenriss [vorn, hoch], quer in die Breite gezogen. */
export function seite(f: Form, profil: Umriss, breite: number, fase = 0.0015, wahl: Omit<PrismaWahl, 'fase'> = {}): Form {
  return f.prisma(profil, breite, { ...wahl, achse: 'x', fase });
}

/** Walze entlang der Laufrichtung zwischen zwei Stellen. */
export function walze(f: Form, radius: number, von: number, bis: number, hoch: number, fase = 0.001, wahl: Parameters<Form['zylinder']>[3] = {}): Form {
  return f.zylinder(radius, bis - von, fase, { ...wahl, achse: '-z', von, ort: [wahl.ort?.[0] ?? 0, hoch, 0] });
}

/** Lauf mit Bohrung und dunklem Inneren. */
export function lauf(f: Form, radius: number, innen: number, von: number, bis: number, hoch: number, a: Anstrich = DUNKELSTAHL): Form {
  return walze(f, radius, von, bis, hoch, Math.min(0.0016, radius * 0.15), { innen, tiefe: 0.03, anstrich: a, innenAnstrich: { farbe: '#050608', rau: 0.9 } });
}

export interface GriffWahl {
  breite?: number;
  tief?: number;
  /** Rückversatz des unteren Endes. */
  schraeg?: number;
  dick?: number;
  farbe?: Anstrich;
  schale?: Anstrich;
}

/** Pistolengriff mit griffiger Schale. Oberkante bei y = 0.012. */
export function griff(f: Form, w: GriffWahl = {}): Form {
  const t = w.tief ?? 0.108;
  const s = w.schraeg ?? 0.03;
  const d = w.dick ?? 0.046;
  const b = w.breite ?? 0.03;
  const kante = (y: number): number => -s * (y / t) ** 1.15;
  const profil = rund(
    [
      [d * 0.45, 0.012],
      [d * 0.4, -0.012],
      [d * 0.5 + kante(t * 0.45), -t * 0.45],
      [d * 0.42 + kante(t), -t],
      [-d * 0.62 + kante(t), -t + 0.005],
      [-d * 0.52 + kante(t * 0.5), -t * 0.5],
      [-d * 0.42, -0.014],
      [-d * 0.62, 0.012],
    ],
    [0, 0.006, 0.02, 0.006, 0.006, 0.02, 0.012, 0],
    4,
  );
  f.prisma(profil, b, { achse: 'x', fase: b * 0.27, stufen: 3, anstrich: w.farbe ?? GUMMI });
  const schale: Punkt2[] = rund(
    [
      [d * 0.2, -0.018],
      [d * 0.22 + kante(t * 0.5), -t * 0.5],
      [d * 0.12 + kante(t * 0.88), -t * 0.88],
      [-d * 0.32 + kante(t * 0.88), -t * 0.88],
      [-d * 0.26 + kante(t * 0.5), -t * 0.5],
      [-d * 0.2, -0.018],
    ],
    0.005,
    3,
  );
  f.prisma(schale, b + 0.0035, { achse: 'x', fase: 0.0014, anstrich: w.schale ?? DUNKEL });
  for (let i = 0; i < 7; i++) {
    const y = -0.026 - i * ((t - 0.045) / 7);
    const v = -d * 0.1 * (-y / t) ** 2 + kante(-y);
    for (const x of [-1, 1]) f.quader(0.0018, 0.0034, d * 0.25, 0.0007, { ort: pk(v, y, x * (b / 2 + 0.0019)), anstrich: w.schale ?? DUNKEL });
  }
  return f;
}

/** Abzug mit Bügel vor dem Griff. */
export function abzug(f: Form, a: Anstrich = DUNKELSTAHL, wahl: { von?: number; weit?: number; oben?: number } = {}): Form {
  const von = wahl.von ?? 0.018;
  const w = wahl.weit ?? 0.052;
  const o = wahl.oben ?? 0.006;
  f.rohr(kurve([pk(von, -0.02), pk(von + w * 0.35, -0.031), pk(von + w * 0.8, -0.027), pk(von + w, o)], 5), 0.003, 8, { anstrich: a, querschnitt: rechteck(2.6, 1.1, 0.4, 2) });
  const zug: Punkt2[] = rund(
    [
      [von + 0.012, o + 0.002],
      [von + 0.02, o + 0.002],
      [von + 0.0185, -0.008],
      [von + 0.0235, -0.021],
      [von + 0.0195, -0.022],
      [von + 0.0125, -0.009],
    ],
    0.0025,
    3,
  );
  return seite(f, zug, 0.007, 0.0012, { anstrich: STAHL });
}

/** Lüftungsschlitze als Relief, schräg gestellt. */
export function schlitze(anzahl: number, vorn: number, hoch: number, laenge: number, abstand: number, schraeg = 0.3, tief = -0.002, anstrich: Anstrich = { farbe: '#08090c', rau: 0.9 }): Relief {
  const h = laenge / 2;
  const b = abstand * 0.27;
  const u: Punkt2[] = rund([[-b - h * schraeg, -h], [b - h * schraeg, -h], [b + h * schraeg, h], [-b + h * schraeg, h]], b * 0.8, 2);
  return { umriss: reihe(u, anzahl, abstand).map((x) => x.map((p): Punkt2 => [p[0] + vorn, p[1] + hoch, p[2] ?? false])), hoehe: tief, fase: 0.0004, anstrich };
}

/** Schrauben auf beiden Seiten. */
export function schrauben(f: Form, breite: number, stellen: readonly (readonly [number, number])[], radius = 0.0028, a: Anstrich = STAHL): Form {
  for (const [v, h] of stellen) {
    f.schraube(radius, 0.0013, { achse: 'x', ort: [breite / 2, h, -v], anstrich: a, segmente: 12 });
    f.schraube(radius, 0.0013, { achse: '-x', ort: [-breite / 2, h, -v], anstrich: a, segmente: 12 });
  }
  return f;
}

/** Schulterstütze: Rahmen mit Gummiplatte. */
export function stuetze(f: Form, profil: Umriss, breite: number, a: Anstrich, platte: { v: number; unten: number; oben: number }, loch?: Umriss): Form {
  seite(f, profil, breite, 0.003, { anstrich: a, ...(loch === undefined ? {} : { loecher: [loch] }) });
  const h = platte.oben - platte.unten;
  return seite(f, rund([[platte.v - 0.013, platte.unten], [platte.v + 0.002, platte.unten], [platte.v + 0.002, platte.oben], [platte.v - 0.013, platte.oben]], [0.006, 0, 0, 0.006], 3), breite + 0.004, 0.003, { anstrich: GUMMI, stufen: 2, relief: { beide: [schlitze(4, platte.v - 0.005, platte.unten + h / 2, 0.004, h / 5, 0, -0.0008, GUMMI)].slice(0, 0) } });
}

/** Zielfernrohr. */
export function fernrohr(f: Form, hoch: number, von: number, bis: number, radius: number, vorn: number, a: Anstrich, linse: Anstrich): Form {
  const l = bis - von;
  const glas: Anstrich = { farbe: '#05070b', rau: 0.08, metall: 0.4 };
  f.drehkoerper(
    [
      [radius * 0.72, von],
      [radius * 1.12, von + 0.003],
      [radius * 1.12, von + l * 0.17],
      [radius * 0.78, von + l * 0.23],
      [radius * 0.78, von + l * 0.62],
      [vorn * 0.98, bis - l * 0.2],
      [vorn, bis - 0.004],
      [vorn * 0.94, bis],
      [vorn * 0.84, bis],
      [vorn * 0.8, bis - 0.01],
    ],
    0,
    360,
    { achse: '-z', ort: [0, hoch, 0], fase: 0.0008, anstrich: a },
  );
  f.linse(vorn * 0.82, vorn * 0.16, { achse: '-z', ort: [0, hoch, -(bis - 0.0095)], anstrich: linse });
  f.linse(radius * 0.74, radius * 0.1, { achse: 'z', ort: [0, hoch, -von], anstrich: glas });
  // Stellräder
  const m = von + l * 0.42;
  f.zylinder(radius * 0.55, radius * 0.9, 0.0008, { achse: 'y', von: radius * 0.6, ort: [0, hoch, -m], anstrich: DUNKELSTAHL, fugen: [{ bei: radius * 1.2, breite: 0.002, tief: 0.0007 }] });
  f.zylinder(radius * 0.55, radius * 0.9, 0.0008, { achse: '-x', von: radius * 0.6, ort: [0, hoch, -m], anstrich: DUNKELSTAHL, fugen: [{ bei: radius * 1.2, breite: 0.002, tief: 0.0007 }] });
  return f;
}

export const form = (fein: boolean): Form => new Form(fein ? 0.00012 : 0.0009);
