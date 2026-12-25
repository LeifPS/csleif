import { describe, expect, it } from 'vitest';
import { Zufall } from '../shared/mathe/zufall.ts';
import {
  Form, abgetastet, backeVerdeckung, bogenzug, entpackeNetz, entpackeNetze, kennzahlen, kreis, kurve, lage, langloch, oval, packeNetz, packeNetze, rechteck, reihe, rund, verlauf,
  verschoben, versetzt, vieleck, type Achse, type Kennzahlen, type Netz, type Punkt2, type Punkt3, type Umriss,
} from '../tools/form/form.ts';
import { inhalt, trianguliere } from '../tools/form/umriss.ts';

const baue = (bau: (f: Form) => void): Netz => {
  const f = new Form();
  bau(f);
  return f.fertig();
};

/** Geschlossen, richtig herum und mit Normalen der Länge 1. */
function heil(n: Netz): Kennzahlen {
  const k = kennzahlen(n);
  expect(k.offeneKanten).toBe(0);
  expect(k.falschHerum).toBe(0);
  expect(k.volumen).toBeGreaterThan(0);
  let krumm = 0;
  for (let i = 0; i < n.normale.length; i += 3) krumm = Math.max(krumm, Math.abs(Math.hypot(n.normale[i]!, n.normale[i + 1]!, n.normale[i + 2]!) - 1));
  expect(krumm).toBeLessThan(1e-6);
  expect(n.ort.every(Number.isFinite)).toBe(true);
  return k;
}

const ecken = (n: Netz): { p: Punkt3; n: Punkt3; stoff: number[]; farbe: number[] }[] =>
  Array.from({ length: n.ort.length / 3 }, (_, i) => ({
    p: [n.ort[i * 3]!, n.ort[i * 3 + 1]!, n.ort[i * 3 + 2]!],
    n: [n.normale[i * 3]!, n.normale[i * 3 + 1]!, n.normale[i * 3 + 2]!],
    stoff: [...n.stoff.subarray(i * 4, i * 4 + 4)],
    farbe: [...n.farbe.subarray(i * 4, i * 4 + 4)],
  }));

/** Fläche eines regelmäßigen Vielecks geteilt durch r². Damit gelten die Formeln für runde Körper exakt. */
const rundung = (segmente: number): number => (segmente / 2) * Math.sin((2 * Math.PI) / segmente);
const WINKEL: Umriss = [[0, 0], [0.05, 0], [0.05, 0.01], [0.01, 0.01], [0.01, 0.05], [0, 0.05]];

describe('Körper: geschlossen, nach außen gerichtet, Volumen nach Formel', () => {
  const [a, b, c, f] = [0.1, 0.06, 0.04, 0.004];
  const innen = [a - 2 * f, b - 2 * f, c - 2 * f] as const;
  const gefast = innen[0] * innen[1] * innen[2] + 2 * f * (innen[0] * innen[1] + innen[1] * innen[2] + innen[2] * innen[0]) + 2 * f * f * (innen[0] + innen[1] + innen[2]) + (4 / 3) * f ** 3;
  const kegel = (g: number, d: number, h: number): number => (h / 3) * (g + d + Math.sqrt(g * d));
  const pi = Math.PI;

  it.each<[string, (f: Form) => void, soll: number, genau: number]>([
    ['Quader', (q) => q.quader(a, b, c), a * b * c, 1e-5],
    ['Quader mit Fase', (q) => q.quader(a, b, c, f), gefast, 1e-5],
    ['Quader mit Fase nur entlang y', (q) => q.quader(a, b, c, [0, f, 0]), a * b * c - 2 * f * f * b, 1e-5],
    ['Quader mit vertieftem und erhabenem Feld', (q) => q.quader(a, b, c, 0, { relief: { vorn: [{ umriss: rechteck(0.02, 0.03), hoehe: -0.01, fase: 0 }], oben: [{ umriss: kreis(0.01, 32), hoehe: 0.005, fase: 0 }] } }), a * b * c - 0.000006 + rundung(32) * 0.0001 * 0.005, 1e-5],
    ['Prisma, nicht konvex', (q) => q.prisma(WINKEL, 0.03), 0.0009 * 0.03, 1e-5],
    ['Prisma mit Löchern', (q) => q.prisma(rechteck(0.08, 0.05), 0.02, { loecher: reihe(kreis(0.005, 24), 3, 0.02) }), (0.004 - 3 * rundung(24) * 0.000025) * 0.02, 1e-5],
    ['Prisma, verjüngt', (q) => q.prisma(rechteck(0.04, 0.04), 0.1, { verjuengt: 0.5 }), kegel(0.0016, 0.0004, 0.1), 1e-5],
    ['Prisma, geschert', (q) => q.prisma(WINKEL, 0.03, { versatz: [0.03, 0.01] }), 0.0009 * 0.03, 1e-5],
    ['Prisma mit Nut', (q) => q.prisma(rechteck(0.04, 0.03), 0.1, { fugen: [{ bei: 0.01, breite: 0.01, tief: 0.005 }] }), 0.0012 * 0.1 - (0.0012 - 0.03 * 0.02) * 0.01, 1e-5],
    ['Keil', (q) => q.keil(0.04, 0.05, 0.1, 0.01), 0.04 * 0.1 * 0.03, 1e-5],
    ['Drehkörper aus Zylinder und Kegel', (q) => q.drehkoerper([[0.02, 0], [0.02, 0.03], [0.01, 0.05]], 40), rundung(40) * (0.0004 * 0.03 + kegel(0.0004, 0.0001, 0.02)), 1e-5],
    ['Drehkörper über 90°', (q) => q.drehkoerper([[0.02, 0], [0.02, 0.03]], 10, 90), (rundung(40) / 4) * 0.0004 * 0.03, 1e-5],
    ['Zylinder mit durchgehender Bohrung', (q) => q.zylinder(0.02, 0.1, 0, { innen: 0.012, segmente: 32 }), rundung(32) * (0.0004 - 0.000144) * 0.1, 1e-5],
    ['Zylinder mit Sackloch', (q) => q.zylinder(0.02, 0.1, 0, { innen: 0.012, tiefe: 0.05, segmente: 32 }), rundung(32) * (0.0004 * 0.1 - 0.000144 * 0.05), 1e-5],
    ['Zylinder mit Nut', (q) => q.zylinder(0.02, 0.1, 0, { fugen: [{ bei: 0, breite: 0.01, tief: 0.01 }], segmente: 32 }), rundung(32) * (0.0004 * 0.09 + 0.0001 * 0.01), 1e-5],
    ['Kugel', (q) => q.kugel(0.05, { segmente: 48 }), (4 / 3) * pi * 0.05 ** 3, 0.015],
    ['Linse', (q) => q.linse(0.02, 0.004, { segmente: 48 }), (pi * 0.004 * (3 * 0.0004 + 0.000016)) / 6, 0.02],
    ['Kapsel', (q) => q.kapsel(0.02, 0.06, { segmente: 48 }), pi * 0.0004 * 0.06 + (4 / 3) * pi * 0.02 ** 3, 0.015],
    ['Wulstring', (q) => q.ring(0.05, 0.01, { segmente: 48, wulst: 24 }), rundung(24) * 0.0001 * 2 * pi * 0.05, 0.01],
    ['Rohr mit flachen Enden', (q) => q.rohr([[0, 0, 0], [0, 0, 0.1]], 0.01, 24, { enden: 'flach' }), rundung(24) * 0.0001 * 0.1, 1e-5],
    ['Rohr mit scharfem Knick', (q) => q.rohr([[0, 0, 0], [0.1, 0, 0], [0.1, 0.1, 0]], 0.01, 24, { enden: 'flach' }), rundung(24) * 0.0001 * 0.2, 1e-5],
    ['Rohr mit runden Enden', (q) => q.rohr([[0, 0, 0], [0, 0, 0.1]], 0.01, 48), pi * 0.0001 * 0.1 + (4 / 3) * pi * 1e-6, 0.01],
    ['Spule', (q) => q.spule(0.02, 0.002, 6, 0.05, { segmente: 48, draht: 24 }), rundung(24) * 0.000004 * Math.hypot(6 * 2 * pi * 0.02, 0.05), 0.02],
    ['Hülle', (q) => q.huelle([{ bei: 0, umriss: rechteck(0.04, 0.04) }, { bei: 0.1, umriss: rechteck(0.04, 0.04), skala: 0.5 }]), kegel(0.0016, 0.0004, 0.1), 1e-5],
    ['Hülle, Schnitte in fallender Folge', (q) => q.huelle([{ bei: 0.1, umriss: rechteck(0.04, 0.04) }, { bei: 0, umriss: rechteck(0.02, 0.02) }]), kegel(0.0016, 0.0004, 0.1), 1e-5],
    ['Haube als Pyramidenstumpf', (q) => q.haube(rechteck(0.08, 0.06), 0.5, 0.03, { stufen: 1, rundung: 1 }), kegel(0.0048, 0.0012, 0.03), 1e-5],
    ['Haube als Halbkugel', (q) => q.haube(kreis(0.05, 48), 0, 0.05, { stufen: 12 }), (2 / 3) * pi * 0.05 ** 3, 0.015],
  ])('%s', (_name, bau, soll, genau) => {
    expect(Math.abs(heil(baue(bau)).volumen / soll - 1)).toBeLessThan(genau);
  });

  it.each<[string, (f: Form) => void]>([
    ['Fase schrumpft, wo der Umriss zu schmal ist', (q) => q.prisma([[0, 0], [0.05, 0], [0.05, 0.002], [0.01, 0.002], [0.01, 0.05], [0, 0.05]], 0.02, { fase: 0.01 })],
    ['Rundung aus mehreren Stufen', (q) => q.prisma(rechteck(0.06, 0.04, 0.01), 0.03, { fase: 0.008, stufen: 4, loecher: [kreis(0.006)] })],
    ['Relief im Relief auf beiden Stirnen', (q) => q.prisma(langloch(0.08, 0.03), 0.02, { fase: 0.001, relief: { beide: [{ umriss: langloch(0.05, 0.012), hoehe: -0.004, relief: [{ umriss: reihe(kreis(0.002), 4, 0.008), hoehe: 0.002 }] }] } })],
    ['Verjüngung mit Fase und Nut', (q) => q.prisma(rechteck(0.05, 0.04, 0.006), 0.08, { fase: 0.003, verjuengt: [0.6, 0.8], versatz: [0.01, 0], fugen: [{ bei: 0, breite: 0.004, tief: 0.002, fase: 0.0005 }] })],
    ['Kanten einzeln ohne Fase', (q) => q.quader(0.05, 0.04, 0.03, 0.004, { ohne: ['unten', 'oben-links'] })],
    ['Drehkörper als Ring über 200° mit Fase', (q) => q.drehkoerper([[0.02, 0], [0.03, 0], [0.03, 0.01], [0.02, 0.01]], 24, 200, { ring: true, fase: 0.002 })],
    ['Rohr mit wechselndem Radius', (q) => q.rohr(kurve([[0, 0, 0], [0.05, 0.02, 0], [0.1, 0, 0.05], [0.12, 0.08, 0]]), [0.01, 0.004, 0.008])],
    ['Geschlossenes Rohr mit eigenem Querschnitt', (q) => q.rohr(kurve([[0.05, 0, 0], [0, 0.05, 0.02], [-0.05, 0, 0], [0, -0.05, 0.02]], 8, true), 0.006, 0, { geschlossen: true, querschnitt: rechteck(2, 0.8, 0.2) })],
    ['Hülle mit Kappen und Zwischenringen', (q) => q.huelle([{ bei: 0, umriss: oval(0.03, 0.02) }, { bei: 0.05, umriss: oval(0.04, 0.03), drehung: 10 }, { bei: 0.1, umriss: oval(0.02, 0.02), versatz: [0.01, 0] }], { zwischen: 3, kappe: [0.01, 0], fase: 0.002 })],
    ['Hülle von eckig nach rund', (q) => q.huelle([{ bei: 0, umriss: abgetastet(rechteck(0.06, 0.04), 24) }, { bei: 0.05, umriss: kreis(0.015, 24) }], { zwischen: 4, fase: 0.002 })],
    ['Schrauben', (q) => (['sechskant', 'schlitz', 'kreuz', 'keiner'] as const).forEach((antrieb, i) => q.schraube(0.004, 0.0025, { antrieb, ort: [i * 0.02, 0, 0] }))],
    ['Verbogenes', (q) => q.verforme((x, y, z) => [x, y + z * z * 4, z], 0.01, () => q.quader(0.02, 0.04, 0.1, 0.002).zylinder(0.004, 0.03, 0.001, { achse: 'y', von: 0.02 }))],
  ])('%s', (_name, bau) => {
    heil(baue(bau));
  });

  it('auch zufällige Umrisse mit zufälligen Fasen gehen auf', () => {
    const z = new Zufall(7);
    for (let i = 0; i < 40; i++) {
      const winkel = Array.from({ length: 5 + z.ganz(8) }, () => z.zwischen(0, 360)).sort((p, q) => p - q);
      const zacken = z.zwischen(0, 0.7);
      const stern = winkel.map((w): Punkt2 => {
        const r = 0.04 * (1 - zacken * z.f());
        return [Math.cos((w * Math.PI) / 180) * r, Math.sin((w * Math.PI) / 180) * r];
      });
      if (inhalt(stern) < 5e-4) continue;
      const fase = z.zwischen(0, 0.01);
      heil(baue((f) => f.prisma(stern, z.zwischen(0.005, 0.08), { fase, stufen: 1 + z.ganz(3) })));
      heil(baue((f) => f.prisma(rund(stern, z.zwischen(0, 0.02)), 0.02, { fase })));
      heil(baue((f) => f.prisma(rechteck(0.1, 0.1, 0.01), 0.02, { fase: fase / 3, loecher: [stern], relief: { ende: [{ umriss: verschoben(kreis(0.003), 0.04, 0.04), hoehe: -0.002 }] } })));
      heil(baue((f) => f.haube(stern, z.zwischen(0, 0.9), 0.02, { rundung: z.zwischen(1, 4) })));
      heil(baue((f) => f.drehkoerper(verschoben(stern, 0.05, 0), 12, z.wahr(0.5) ? 360 : z.zwischen(20, 340), { ring: true, fase: fase / 2 })));
    }
  });
});

describe('Lage und Richtung', () => {
  const klotz: Umriss = [[0, 0], [0.03, 0], [0.03, 0.01], [0, 0.02]];

  it('Achsen: Umrisse gelten von der Spitze der Achse aus gesehen', () => {
    // Je Achse: wohin die x- und die y-Richtung des Umrisses und die Tiefe zeigen.
    const richtungen: Record<Achse, [Punkt3, Punkt3, Punkt3]> = {
      z: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
      x: [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
      y: [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
      '-z': [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
      '-x': [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
      '-y': [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
    };
    for (const [achse, [x, y, t]] of Object.entries(richtungen) as [Achse, [Punkt3, Punkt3, Punkt3]][]) {
      const k = heil(baue((f) => f.prisma(klotz, 0.05, { achse, von: 0 })));
      for (let a = 0; a < 3; a++) expect(k.min[a]! + k.max[a]!).toBeCloseTo(0.03 * x[a]! + 0.02 * y[a]! + 0.05 * t[a]!, 6);
    }
  });

  it('Spiegelung dreht die Dreiecke mit', () => {
    const bau = (f: Form): Form => f.prisma(klotz, 0.05, { achse: 'x', von: 0, fase: 0.001 });
    const a = heil(baue(bau));
    for (const achse of ['x', 'y', 'z'] as const) {
      const n = baue((f) => bau(f.spiegle(achse)));
      const b = heil(n);
      const i = 'xyz'.indexOf(achse);
      expect(b.volumen).toBeCloseTo(a.volumen, 9);
      expect(b.min[i]).toBeCloseTo(-a.max[i]!, 6);
      expect(b.max[i]).toBeCloseTo(-a.min[i]!, 6);
    }
    const paar = heil(baue((f) => f.beidseitig('x', () => bau(f.schiebe(0.01, 0, 0)))));
    expect(paar.min[0]).toBeCloseTo(-0.06, 6);
    expect(paar.max[0]).toBeCloseTo(0.06, 6);
    expect(paar.volumen).toBeCloseTo(2 * a.volumen, 9);
  });

  it('Gruppen stellen Lage und Anstrich wieder her', () => {
    const f = new Form().anstrich({ farbe: '#102030' });
    f.gruppe(() => f.schiebe(1, 0, 0).drehe('y', 90).skaliere(2).anstrich({ farbe: '#ffffff' }));
    f.quader(0.1, 0.1, 0.1);
    const n = f.fertig();
    expect(kennzahlen(n).max[0]).toBeCloseTo(0.05, 6);
    expect([...n.farbe.subarray(0, 4)]).toEqual([16, 32, 48, 0]);
  });

  it('Wiederholungen liegen mittig und im richtigen Abstand', () => {
    const wuerfel = (f: Form) => (): void => void f.quader(0.01, 0.01, 0.01);
    expect(kennzahlen(baue((f) => f.wiederhole(5, [0.02, 0, 0], wuerfel(f)))).min[0]).toBeCloseTo(-0.045, 6);
    const r = kennzahlen(baue((f) => f.raster(3, 2, 0.02, 0.03, wuerfel(f), 'y')));
    expect([r.groesse[0], r.groesse[1], r.groesse[2]].map((x) => Math.round(x * 1000))).toEqual([50, 10, 40]);
    expect(kennzahlen(baue((f) => f.rundum(4, 'z', () => f.quader(0.01, 0.01, 0.01, 0, { ort: [0.05, 0, 0] })))).min[0]).toBeCloseTo(-0.055, 6);
  });

  it('fuege setzt eine Form oder ein Netz mit eigener Lage und eigenen Farben ein', () => {
    const teil = new Form().anstrich({ farbe: '#ff0000', team: 1 }).quader(0.02, 0.02, 0.02, 0.002);
    const n = baue((f) => f.schiebe(0, 0.1, 0).fuege(teil, lage([0.1, 0, 0], [0, 45, 0])).fuege(teil.fertig(), lage([-0.1, 0, 0], [0, 0, 0], [-1, 1, 1])));
    const k = heil(n);
    expect(k.dreiecke).toBe(2 * teil.dreiecke);
    expect(k.min[1]).toBeCloseTo(0.09, 6);
    expect(k.max[0]).toBeCloseTo(0.1 + (0.02 * Math.SQRT2) / 2 - 0.002 * Math.SQRT1_2, 5);
    expect(ecken(n).every((e) => e.stoff[2] === 255 && e.farbe[1] === 0)).toBe(true);
  });
});

describe('Normalen und Farben', () => {
  it('Fasen leihen sich die Normalen der Nachbarflächen, große Flächen bleiben eben', () => {
    const n = baue((f) => f.quader(0.1, 0.06, 0.04, 0.004));
    for (const e of ecken(n)) expect(Math.max(...e.n.map(Math.abs))).toBeCloseTo(1, 6);
  });

  it('Kugel und Zylinder sind glatt, die Stirn bleibt hart', () => {
    for (const { p, n } of ecken(baue((f) => f.kugel(0.05)))) {
      expect(Math.hypot(...p)).toBeCloseTo(0.05, 6);
      expect((p[0] * n[0] + p[1] * n[1] + p[2] * n[2]) / 0.05).toBeGreaterThan(0.99);
    }
    for (const { p, n } of ecken(baue((f) => f.zylinder(0.02, 0.1)))) {
      const laengs = Math.abs(n[2]);
      expect(laengs < 1e-6 || laengs > 1 - 1e-6).toBe(true);
      if (laengs < 0.5) expect((p[0] * n[0] + p[1] * n[1]) / 0.02).toBeCloseTo(1, 5);
    }
  });

  it('verforme dreht die Normalen mit der Biegung', () => {
    const n = baue((f) => f.verforme((x, y, z) => [x, y + 3 * z * z, z], 0.01, () => f.quader(0.05, 0.004, 0.1)));
    const oben = ecken(n).filter((e) => e.n[1] > 0.5);
    expect(oben.length).toBeGreaterThan(20);
    for (const { p, n: r } of oben) expect(r[2] / r[1]).toBeCloseTo(-6 * p[2], 4);
  });

  it('glaette fasst nach Winkel zusammen', () => {
    expect(baue((f) => f.quader(0.1, 0.1, 0.1).glaette(100)).ort.length / 3).toBe(8);
    expect(baue((f) => f.quader(0.1, 0.1, 0.1).glaette(30)).ort.length / 3).toBe(24);
    const rund8 = baue((f) => f.prisma(vieleck(8, 0.05), 0.1, { weich: 10 }).glaette(50));
    for (const { p, n } of ecken(rund8)) if (Math.abs(n[2]) < 0.5) expect((p[0] * n[0] + p[1] * n[1]) / 0.05).toBeCloseTo(1, 4);
  });

  it('Fasen sind heller, die übrigen Angaben landen in den richtigen Bytes', () => {
    const n = baue((f) => f.anstrich({ farbe: '#404040', kante: 1.5, rau: 0.2, metall: 1, team: 0.5, leuchten: 0.4 }).quader(0.1, 0.1, 0.1, 0.01));
    expect([...new Set(ecken(n).map((e) => e.farbe.join()))].sort()).toEqual(['64,64,64,102', '96,96,96,102']);
    expect(new Set(ecken(n).map((e) => e.stoff.join()))).toEqual(new Set(['51,255,128,255']));
    expect(() => baue((f) => f.anstrich({ farbe: 'rot' }).kugel(1))).toThrow(/#rrggbb/);
  });

  it('verlauf ändert nur die Helligkeit', () => {
    const n = baue((f) => f.anstrich({ farbe: '#806040', leuchten: 1 }).quader(0.1, 0.1, 0.1));
    verlauf(n, (_x, y) => (y > 0 ? 1 : 0.5));
    for (const e of ecken(n)) expect(e.farbe).toEqual(e.p[1] > 0 ? [128, 96, 64, 255] : [64, 48, 32, 255]);
  });
});

describe('Umrisse und Pfade', () => {
  it('Zerlegung deckt Flächen mit Löchern genau ab', () => {
    const rand = rechteck(0.05, 0.05);
    const loecher = [0, 1, 2, 3].flatMap((i) => reihe(rechteck(0.004, 0.004), 4, 0.01).map((l) => verschoben(l, 0, (i - 1.5) * 0.01)));
    const p = [rand, ...loecher].flat();
    const t = trianguliere(rand, loecher);
    let flaeche = 0;
    for (let i = 0; i < t.length; i += 3) {
      const teil = inhalt([p[t[i]!]!, p[t[i + 1]!]!, p[t[i + 2]!]!]);
      expect(teil).toBeGreaterThan(0);
      flaeche += teil;
    }
    expect(flaeche).toBeCloseTo(0.0025 - 16 * 0.000016, 12);
    expect(t.length / 3).toBe(4 + 16 * 4 + 2 * 16 - 2);
  });

  it('versetzt und abgetastet halten Maß und Ecken', () => {
    expect(inhalt(versetzt(rechteck(0.06, 0.04), 0.005))).toBeCloseTo(0.07 * 0.05, 9);
    expect(inhalt(versetzt(rechteck(0.06, 0.04), -0.005))).toBeCloseTo(0.05 * 0.03, 9);
    const u = abgetastet(rechteck(0.06, 0.04), 20);
    expect(u.length).toBe(20);
    expect(inhalt(u)).toBeCloseTo(0.0024, 9);
  });

  it('kurve läuft durch alle Punkte, bogenzug hält den Radius', () => {
    const punkte: Punkt3[] = [[0, 0, 0], [0.05, 0.02, 0], [0.1, 0, 0.05], [0.12, 0.08, 0]];
    const k = kurve(punkte, 5);
    punkte.forEach((p, i) => p.forEach((x, a) => expect(k[i * 5]![a]).toBeCloseTo(x, 9)));
    const b = bogenzug([[0, 0, 0], [0.1, 0, 0], [0.1, 0.1, 0]], 0.03);
    for (const p of b.slice(1, -1)) expect(Math.hypot(p[0] - 0.07, p[1] - 0.03)).toBeCloseTo(0.03, 9);
  });

  it('Unmögliches bricht mit einer Erklärung ab', () => {
    const f = new Form();
    expect(() => f.prisma([[0, 0], [1, 1], [1, 0], [0, 1]], 0.1)).toThrow(/überschneidet sich selbst/);
    expect(() => f.prisma(rechteck(0.1, 0.1), 0.1, { loecher: [verschoben(kreis(0.01), 0.2, 0)] })).toThrow(/außerhalb/);
    expect(() => f.prisma(rechteck(0.1, 0.1), 0.1, { loecher: [verschoben(kreis(0.01), 0.045, 0)] })).toThrow(/berührt den Rand/);
    expect(() => f.prisma(rechteck(0.1, 0.1), 0.1, { fugen: [{ bei: 0.05, breite: 0.01, tief: 0.01 }] })).toThrow(/ragt über den Körper/);
    expect(() => f.huelle([{ bei: 0, umriss: kreis(0.1, 8) }, { bei: 1, umriss: kreis(0.1, 9) }])).toThrow(/abgetastet/);
    expect(() => f.drehkoerper([[0.1, 0], [0, 0.1], [0.05, 0.1]], 8)).toThrow(/läuft auf sich zurück/);
    expect(f.dreiecke).toBe(0);
  });
});

describe('Verdeckung', () => {
  const hell = (n: Netz, wahl: (p: Punkt3, n: Punkt3) => boolean): number[] => ecken(n).filter((e) => wahl(e.p, e.n)).map((e) => e.stoff[3]!);

  it('freie Körper bleiben ganz hell', () => {
    const n = baue((f) => f.prisma(rechteck(0.06, 0.04, 0.01), 0.03, { fase: 0.004, stufen: 3 }).kugel(0.01, { ort: [0.2, 0, 0] }));
    backeVerdeckung([n], 32, 0.06);
    expect(new Set(hell(n, () => true))).toEqual(new Set([255]));
  });

  it('der Grund einer Bohrung sieht genau den Anteil des Himmels, der durch die Öffnung passt', () => {
    for (const [r, t] of [[0.02, 0.005], [0.01, 0.01], [0.005, 0.02]] as const) {
      const n = baue((f) => f.zylinder(0.04, 0.04, 0, { innen: r, tiefe: t }));
      backeVerdeckung([n], 256, 1);
      const mitte = hell(n, (p, q) => q[2] > 0.9 && p[2] < 0.0199 && Math.hypot(p[0], p[1]) < 1e-6);
      expect(mitte.length).toBeGreaterThan(0);
      for (const h of mitte) expect(Math.abs(h - (255 * r * r) / (r * r + t * t))).toBeLessThan(4);
    }
  });

  it('Teile verdecken einander erst in ihrer Lage, reine Verdecker bleiben unberührt', () => {
    const [platte, turm] = [new Form().quader(0.2, 0.02, 0.2).verfeinere(0.02), new Form().quader(0.04, 0.1, 0.04)];
    const fern = platte.fertig();
    backeVerdeckung([fern, { netz: turm.fertig(), lage: lage([0, 1, 0]) }], 32, 0.05);
    expect(Math.min(...fern.stoff.filter((_, i) => i % 4 === 3))).toBe(255);
    const [nah, verdecker] = [platte.fertig(), turm.fertig()];
    backeVerdeckung([nah, { netz: verdecker, lage: lage([0.005, 0.05, 0.005]), nurVerdecker: true }], 32, 0.05);
    const oben = (von: number, bis: number): number[] => hell(nah, (p, q) => q[1] > 0.9 && Math.max(Math.abs(p[0]), Math.abs(p[2])) > von && Math.max(Math.abs(p[0]), Math.abs(p[2])) < bis);
    expect(Math.max(...oben(0.02, 0.032))).toBeLessThan(245);
    expect(Math.min(...oben(0.02, 0.032))).toBeLessThan(180);
    expect(Math.min(...oben(0.08, 0.2))).toBe(255);
    expect(new Set(hell(verdecker, () => true))).toEqual(new Set([255]));
  });

  it('verfeinern legt Kontaktschatten auf große Flächen und lässt die Form dabei gleich', () => {
    const form = new Form().quader(0.2, 0.02, 0.2, 0.002).zylinder(0.02, 0.05, 0.001, { achse: 'y', von: 0.005 });
    const [grob, fein] = [form.fertig(), form.fertig()];
    const vorher = kennzahlen(fein);
    backeVerdeckung([grob], 32, 0.03);
    backeVerdeckung([fein], 32, 0.03, { verfeinern: 0.004 });
    const nachher = heil(fein);
    expect(nachher.volumen).toBeCloseTo(vorher.volumen, 9);
    expect(nachher.dreiecke).toBeLessThan(vorher.dreiecke * 6);
    const boden = (n: Netz): number[] => hell(n, (p, q) => q[1] > 0.9 && Math.abs(p[1] - 0.01) < 1e-6 && Math.hypot(p[0], p[2]) > 0.021);
    expect(Math.min(...boden(grob))).toBe(255);
    expect(Math.min(...boden(fein))).toBeLessThan(190);
  });
});

describe('Kennzahlen', () => {
  const kugel = (): Netz => baue((f) => f.kugel(0.05));

  it('findet Löcher', () => {
    const n = kugel();
    n.index = n.index.slice(3);
    expect(kennzahlen(n).offeneKanten).toBe(3);
  });

  it('findet einzelne verdrehte Dreiecke und umgestülpte Körper', () => {
    const n = kugel();
    [n.index[0], n.index[1]] = [n.index[1]!, n.index[0]!];
    expect(kennzahlen(n)).toMatchObject({ falschHerum: 1, offeneKanten: 6 });
    const m = kugel();
    m.index.reverse();
    m.normale.forEach((x, i) => (m.normale[i] = -x));
    expect(kennzahlen(m)).toMatchObject({ falschHerum: m.index.length / 3, offeneKanten: 0 });
  });
});

describe('Netzpaket', () => {
  it('übersteht die Rundreise', () => {
    const f = new Form().anstrich({ farbe: '#c8743a', metall: 1, rau: 0.3, team: 0.25 });
    const n = f.schiebe(0.3, -0.2, 1).huelle([{ bei: 0, umriss: oval(0.03, 0.02) }, { bei: 0.1, umriss: oval(0.02, 0.03) }], { zwischen: 3, kappe: 0.01 }).kugel(0.04).fertig();
    backeVerdeckung([n], 16, 0.05);
    const m = entpackeNetz(packeNetz(n));
    expect(m.index).toEqual(n.index);
    expect(m.farbe).toEqual(n.farbe);
    expect(m.stoff).toEqual(n.stoff);
    // Eine halbe Stufe von 65534 über das größte Maß, dazu die Rundung von Float32 bei Orten um 1 m
    const erlaubt = (Math.max(...kennzahlen(n).groesse) / 65534) * 0.51 + 1e-7;
    expect(Math.max(...n.ort.map((x, i) => Math.abs(x - m.ort[i]!)))).toBeLessThan(erlaubt);
    expect(Math.max(...n.normale.map((x, i) => Math.abs(x - m.normale[i]!)))).toBeLessThan(1e-4);
    heil(m);
  });

  it('trägt mehrere Netze, freie Angaben und auch leere Netze', () => {
    const [a, b] = [baue((f) => f.quader(0.1, 0.1, 0.1)), baue((f) => f.zylinder(0.1, 1))];
    const { netze, zusatz } = entpackeNetze<{ muendung: number[] }>(packeNetze({ lauf: a, 'Griff für links': b, leer: baue(() => {}) }, { muendung: [0, 0.02, -0.4] }));
    expect(Object.keys(netze)).toEqual(['lauf', 'Griff für links', 'leer']);
    expect(zusatz).toEqual({ muendung: [0, 0.02, -0.4] });
    expect(netze['Griff für links']!.index).toEqual(b.index);
    expect(netze['leer']!.index.length).toBe(0);
    expect(() => entpackeNetz(packeNetze({ a, b }))).toThrow();
  });

  it('nutzt über 65536 Ecken 32 Bit je Index', () => {
    const [breite, hoehe] = [300, 240];
    const zahl = breite * hoehe;
    const n: Netz = { ort: new Float32Array(zahl * 3), normale: new Float32Array(zahl * 3), farbe: new Uint8Array(zahl * 4), stoff: new Uint8Array(zahl * 4), index: new Uint32Array([0, 1, breite, 65535, 65536, zahl - 1]) };
    for (let i = 0; i < zahl; i++) {
      n.ort.set([i % breite, Math.floor(i / breite), 0], i * 3);
      n.normale[i * 3 + 2] = 1;
    }
    const m = entpackeNetz(packeNetz(n));
    expect(m.index).toEqual(n.index);
    expect([...m.ort.subarray(65536 * 3, 65536 * 3 + 2)].map(Math.round)).toEqual([65536 % breite, Math.floor(65536 / breite)]);
  });
});
