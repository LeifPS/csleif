import { kurve, rechteck, rund, type Punkt2 } from '../../form/form.ts';
import { DUNKEL, DUNKELSTAHL, GRAPHIT, GUMMI, KERAMIK, KUPFER, MESSING, STAHL, abzug, fernrohr, form, griff, lack, lauf, licht, pk, schlitze, schrauben, seite, stuetze, walze, type WaffenModell } from './gemeinsam.ts';

/** Kelvin: dünner langer Lauf in einer Kühlspirale. */
export function kelvin(fein: boolean): WaffenModell {
  const k = form(fein);
  const v = form(fein);
  const m = form(fein);
  const eis = lack('#a9d8ea', 0.3);
  const b = 0.036;
  const h = 0.052;
  griff(k, { breite: 0.032, dick: 0.048, schraeg: 0.036 });
  seite(k, rund([[-0.1, 0.016], [-0.108, 0.05], [-0.07, 0.072], [0.17, 0.072], [0.186, 0.058], [0.186, 0.026], [0.14, 0.006], [0.02, 0.0], [-0.04, 0.004]], [0.012, 0.01, 0.016, 0.006, 0.006, 0.01, 0.016, 0.003, 0.02], 4), b, 0.006, {
    stufen: 2,
    anstrich: GRAPHIT,
    relief: { beide: [{ umriss: rund([[0.06, 0.03], [0.06, 0.054], [0.166, 0.054], [0.166, 0.034], [0.14, 0.026]], 0.004, 3), hoehe: 0.0012, anstrich: eis }, { umriss: rund([[-0.08, 0.03], [-0.076, 0.052], [0.044, 0.052], [0.044, 0.024]], 0.004, 3), hoehe: -0.0014, anstrich: DUNKEL }] },
  });
  abzug(k, GRAPHIT, { oben: 0.002, weit: 0.054 });
  schrauben(k, b, [[-0.094, 0.044], [0.174, 0.046]], 0.0028);
  // Lauf und Spirale
  lauf(k, 0.0082, 0.0048, 0.17, 0.665, h, STAHL);
  k.spule(0.0205, 0.0036, 15, 0.33, { achse: '-z', von: 0.215, ort: [0, h, 0], anstrich: eis, draht: fein ? 8 : 5, segmente: fein ? 24 : 10 });
  for (const s of [0.196, 0.55]) k.zylinder(0.0245, 0.014, 0.003, { achse: '-z', von: s, ort: [0, h, 0], anstrich: DUNKELSTAHL, fugen: [{ bei: s + 0.007, breite: 0.003, tief: 0.0015, anstrich: eis }] });
  walze(k, 0.0132, 0.63, 0.678, h, 0.002, { innen: 0.0062, tiefe: 0.03, anstrich: DUNKELSTAHL, innenAnstrich: DUNKEL, fugen: [0.642, 0.651, 0.66].map((bei) => ({ bei, breite: 0.004, tief: 0.003, anstrich: DUNKEL })) });
  // Vorlage der Spirale aus dem Gehäuse
  k.rohr(kurve([pk(0.13, 0.066, -0.014), pk(0.16, 0.08, -0.015), pk(0.19, 0.082, -0.012), pk(0.215, h + 0.0205, 0)], 6), 0.0036, 8, { anstrich: eis });
  // Schlanker Vorderschaft
  seite(k, rund([[0.15, 0.024], [0.15, 0.004], [0.2, 0.002], [0.36, 0.012], [0.38, 0.024]], [0.001, 0.008, 0.02, 0.01, 0.001], 3), 0.03, 0.006, { stufen: 2, anstrich: GRAPHIT, relief: { beide: [schlitze(4, 0.212, 0.0135, 0.005, 0.016, 0.4)] } });
  // Fernrohr
  for (const s of [-0.02, 0.075]) k.prisma(rund([[-0.011, 0.07], [0.011, 0.07], [0.016, 0.09], [-0.016, 0.09]], 0.002, 2), 0.012, { achse: '-z', von: s, fase: 0.0012, anstrich: DUNKELSTAHL });
  fernrohr(k, 0.102, -0.085, 0.17, 0.0175, 0.02, GRAPHIT, { farbe: '#5fa8c8', rau: 0.06, metall: 0.5 });
  // Skelettstütze
  stuetze(k, rund([[-0.09, 0.022], [-0.09, 0.066], [-0.15, 0.074], [-0.28, 0.074], [-0.3, 0.066], [-0.3, -0.04], [-0.276, -0.044], [-0.19, 0.008]], [0, 0, 0.03, 0.008, 0.01, 0.01, 0.01, 0.04], 4), 0.028, GRAPHIT, { v: -0.3, unten: -0.046, oben: 0.068 }, rund([[-0.15, 0.032], [-0.15, 0.05], [-0.274, 0.05], [-0.274, -0.01], [-0.2, 0.026]], 0.007, 3));
  // Magazin
  seite(m, rund([[0.062, 0.006], [0.12, 0.006], [0.122, -0.036], [0.066, -0.044]], 0.004, 3), 0.027, 0.003, { anstrich: DUNKELSTAHL });
  seite(m, rund([[0.061, -0.033], [0.126, -0.026], [0.126, -0.04], [0.061, -0.049]], 0.004, 3), 0.033, 0.003, { anstrich: eis });
  // Kammerstängel rechts
  v.zylinder(0.0062, 0.05, 0.001, { achse: '-z', von: -0.02, ort: pk(0, 0.06, 0.014), anstrich: STAHL });
  v.rohr(kurve([pk(-0.012, 0.06, 0.016), pk(-0.014, 0.056, 0.03), pk(-0.016, 0.046, 0.041)], 5), 0.0036, 8, { anstrich: STAHL });
  v.kugel(0.0078, { ort: pk(-0.016, 0.043, 0.043), anstrich: eis });
  return { teile: { koerper: k, verschluss: v, magazin: m }, punkte: { muendung: pk(0.68, h), auswurf: pk(0.02, 0.062, 0.02), vorne: pk(0.25, 0.002), magazin: pk(0.094, -0.038) }, magazinWeg: [0, -0.14, 0], hub: 0.055, haltung: 'gewehr' };
}

/** Candela: zwei lange Schienen statt eines Laufs, große Linse als Zielfernrohr. */
export function candela(fein: boolean): WaffenModell {
  const k = form(fein);
  const v = form(fein);
  const m = form(fein);
  const warm = licht('#ffd9a0', 0.75);
  const b = 0.05;
  const h = 0.054;
  griff(k, { breite: 0.036, dick: 0.052, schraeg: 0.03 });
  seite(k, rund([[-0.12, 0.012], [-0.13, 0.05], [-0.1, 0.084], [0.14, 0.088], [0.2, 0.084], [0.216, 0.07], [0.216, 0.03], [0.17, 0.004], [0.02, -0.004], [-0.05, 0.0]], [0.014, 0.012, 0.016, 0.02, 0.01, 0.006, 0.01, 0.02, 0.003, 0.02], 4), b, 0.007, {
    stufen: 2,
    anstrich: GRAPHIT,
    relief: { beide: [{ umriss: rund([[-0.1, 0.032], [-0.092, 0.064], [0.12, 0.068], [0.14, 0.05], [0.12, 0.022], [-0.08, 0.02]], 0.006, 3), hoehe: 0.0018, anstrich: { ...DUNKELSTAHL, farbe: '#4d5561' }, relief: [{ umriss: rund([[-0.05, 0.0425], [-0.05, 0.0465], [0.1, 0.0465], [0.1, 0.0425]], 0.0015, 2), hoehe: -0.0008, anstrich: warm }] }] },
  });
  abzug(k, GRAPHIT, { oben: -0.002, weit: 0.06 });
  schrauben(k, b, [[-0.114, 0.044], [0.2, 0.036], [0.2, 0.074]], 0.0036);
  // Schienenpaar, übereinander
  for (const s of [-1, 1]) {
    const y = h + s * 0.0215;
    k.prisma(rund([[-0.013, -0.0075], [0.013, -0.0075], [0.013, 0.0075], [-0.013, 0.0075]], 0.002, 2), 0.56, { achse: '-z', von: 0.2, ort: [0, y, 0], fase: 0.002, verjuengt: [0.8, 0.86], anstrich: STAHL });
    k.quader(0.0055, 0.0014, 0.5, 0.0004, { ort: pk(0.48, y - s * 0.0074), anstrich: warm });
  }
  // Isolierende Joche
  for (const s of [0.232, 0.362, 0.492, 0.622]) {
    k.prisma(rund([[-0.019, -0.034], [0.019, -0.034], [0.021, 0], [0.019, 0.034], [-0.019, 0.034], [-0.021, 0]], 0.005, 3), 0.018, {
      achse: '-z',
      von: s,
      ort: [0, h, 0],
      fase: 0.002,
      anstrich: KERAMIK,
      loecher: [rechteck(0.014, 0.018, 0.004, 3)],
    });
  }
  k.prisma(rund([[-0.017, -0.034], [0.017, -0.034], [0.017, 0.034], [-0.017, 0.034]], 0.005, 3), 0.03, { achse: '-z', von: 0.736, ort: [0, h, 0], fase: 0.003, anstrich: DUNKELSTAHL, loecher: [rechteck(0.013, 0.026, 0.004, 3)] });
  k.quader(0.026, 0.05, 0.05, 0.003, { ort: pk(0.21, h), anstrich: DUNKELSTAHL });
  // Schweres Kabel links
  k.rohr(kurve([pk(0.12, 0.012, -0.024), pk(0.17, 0.0, -0.028), pk(0.22, 0.014, -0.022), pk(0.25, 0.03, -0.014)], 6), 0.0052, 10, { anstrich: KUPFER });
  // Vorderschaft
  seite(k, rund([[0.17, 0.022], [0.17, 0.0], [0.24, -0.01], [0.4, 0.002], [0.42, 0.018], [0.38, 0.026]], [0.001, 0.008, 0.02, 0.01, 0.006, 0.004], 3), 0.036, 0.007, { stufen: 2, anstrich: GUMMI });
  // Große Linse
  for (const s of [-0.01, 0.1]) k.prisma(rund([[-0.013, 0.084], [0.013, 0.084], [0.019, 0.108], [-0.019, 0.108]], 0.002, 2), 0.016, { achse: '-z', von: s, fase: 0.0014, anstrich: DUNKELSTAHL });
  fernrohr(k, 0.126, -0.09, 0.235, 0.0215, 0.036, GRAPHIT, { farbe: '#e0a04a', rau: 0.05, metall: 0.6 });
  k.ring(0.0345, 0.0028, { achse: '-z', ort: [0, 0.126, -0.232], anstrich: MESSING });
  // Stütze mit Wangenauflage
  stuetze(k, rund([[-0.11, 0.018], [-0.11, 0.076], [-0.2, 0.07], [-0.33, 0.07], [-0.33, -0.058], [-0.296, -0.06], [-0.23, -0.004]], [0, 0, 0.02, 0.008, 0.01, 0.012, 0.03], 4), 0.036, GRAPHIT, { v: -0.33, unten: -0.062, oben: 0.074 }, rund([[-0.18, 0.018], [-0.18, 0.04], [-0.3, 0.04], [-0.3, -0.03], [-0.25, 0.006]], 0.007, 3));
  seite(k, rund([[-0.17, 0.068], [-0.17, 0.086], [-0.19, 0.094], [-0.29, 0.092], [-0.3, 0.068]], [0.001, 0.008, 0.008, 0.008, 0.001], 3), 0.03, 0.008, { stufen: 3, anstrich: GUMMI });
  // Magazin
  seite(m, rund([[0.064, 0.004], [0.142, 0.004], [0.146, -0.07], [0.068, -0.078]], 0.005, 3), 0.034, 0.004, { stufen: 2, anstrich: DUNKELSTAHL, relief: { beide: [{ umriss: rund([[0.084, -0.02], [0.126, -0.018], [0.128, -0.052], [0.086, -0.056]], 0.004, 2), hoehe: -0.0014, anstrich: warm }] } });
  seite(m, rund([[0.062, -0.068], [0.151, -0.06], [0.152, -0.078], [0.062, -0.088]], 0.005, 3), 0.042, 0.004, { anstrich: KERAMIK });
  v.zylinder(0.0075, 0.055, 0.001, { achse: '-z', von: -0.02, ort: pk(-0.02, 0.07, 0.019), anstrich: STAHL });
  v.rohr(kurve([pk(-0.032, 0.07, 0.02), pk(-0.034, 0.066, 0.038), pk(-0.036, 0.054, 0.051)], 5), 0.0044, 8, { anstrich: STAHL });
  v.kugel(0.0098, { ort: pk(-0.036, 0.05, 0.053), anstrich: KERAMIK });
  return { teile: { koerper: k, verschluss: v, magazin: m }, punkte: { muendung: pk(0.77, h), auswurf: pk(0.0, 0.07, 0.027), vorne: pk(0.3, -0.006), magazin: pk(0.106, -0.076) }, magazinWeg: [0, -0.17, 0], hub: 0.06, haltung: 'gewehr' };
}

/** Newton: großes Schwungrad als Trommel, dicke Rückholfeder. */
export function newton(fein: boolean): WaffenModell {
  const k = form(fein);
  const v = form(fein);
  const m = form(fein);
  const d = form(fein);
  const gruen = lack('#3f6b4c', 0.45);
  const b = 0.054;
  const h = 0.064;
  griff(k, { breite: 0.037, dick: 0.052, schraeg: 0.026 });
  seite(k, rund([[-0.13, 0.01], [-0.14, 0.05], [-0.12, 0.096], [0.17, 0.1], [0.2, 0.086], [0.2, 0.026], [0.05, 0.012], [0.02, -0.002], [-0.05, 0.0]], [0.012, 0.012, 0.012, 0.01, 0.01, 0.008, 0.01, 0.003, 0.02], 4), b, 0.006, {
    stufen: 2,
    anstrich: gruen,
    relief: { beide: [{ umriss: rund([[-0.11, 0.03], [-0.104, 0.074], [0.02, 0.078], [0.04, 0.05], [0.02, 0.026]], 0.006, 3), hoehe: -0.0022, anstrich: DUNKEL, relief: [schlitze(6, -0.04, 0.052, 0.026, 0.0155, 0.2, 0.0016, DUNKELSTAHL)] }] },
  });
  abzug(k, GRAPHIT, { oben: 0.0, weit: 0.06 });
  schrauben(k, b, [[-0.122, 0.05], [0.186, 0.036], [0.186, 0.082], [0.06, 0.086]], 0.0038);
  // Schwerer Lauf, darüber die Rückholfeder auf ihrer Stange
  lauf(k, 0.0162, 0.0072, 0.19, 0.6, h, DUNKELSTAHL);
  for (const s of [0.24, 0.285, 0.33]) k.zylinder(0.02, 0.022, 0.003, { achse: '-z', von: s, ort: [0, h, 0], anstrich: DUNKELSTAHL });
  walze(k, 0.0215, 0.56, 0.612, h, 0.003, { innen: 0.0095, tiefe: 0.03, anstrich: STAHL, innenAnstrich: DUNKEL, fugen: [0.574, 0.585, 0.596].map((bei) => ({ bei, breite: 0.0045, tief: 0.0035, anstrich: DUNKEL })) });
  k.zylinder(0.0085, 0.3, 0.001, { achse: '-z', von: 0.18, ort: [0, h + 0.04, 0], anstrich: STAHL });
  k.spule(0.0165, 0.0042, 14, 0.21, { achse: '-z', von: 0.208, ort: [0, h + 0.04, 0], anstrich: STAHL, draht: fein ? 8 : 5, segmente: fein ? 24 : 10 });
  k.prisma(rund([[-0.022, -0.024], [0.022, -0.024], [0.022, 0.044], [0.013, 0.062], [-0.013, 0.062], [-0.022, 0.044]], 0.004, 2), 0.024, { achse: '-z', von: 0.424, ort: [0, h, 0], fase: 0.003, anstrich: gruen });
  k.quader(0.005, 0.02, 0.01, 0.0012, { ort: pk(0.436, h + 0.07), anstrich: DUNKELSTAHL });
  // Tragegriff
  k.rohr(kurve([pk(0.03, 0.096, 0), pk(0.034, 0.128, 0), pk(0.05, 0.142, 0), pk(0.11, 0.142, 0), pk(0.128, 0.128, 0), pk(0.132, 0.096, 0)], 7), 0.0066, 12, { anstrich: GUMMI });
  for (const s of [-1, 1]) k.quader(0.005, 0.014, 0.01, 0.0012, { ort: pk(-0.07, 0.102, s * 0.0085), anstrich: DUNKEL });
  // Vordergriff
  seite(k, rund([[0.235, 0.05], [0.235, 0.028], [0.258, 0.02], [0.262, -0.05], [0.292, -0.05], [0.298, 0.02], [0.33, 0.03], [0.33, 0.05]], [0.001, 0.006, 0.01, 0.008, 0.008, 0.012, 0.006, 0.001], 3), 0.032, 0.007, { stufen: 2, anstrich: GUMMI });
  stuetze(k, rund([[-0.12, 0.016], [-0.12, 0.09], [-0.2, 0.08], [-0.31, 0.078], [-0.31, -0.052], [-0.28, -0.054], [-0.21, 0.0]], [0, 0, 0.02, 0.008, 0.01, 0.012, 0.03], 4), 0.04, GRAPHIT, { v: -0.31, unten: -0.056, oben: 0.082 });
  // Schwungrad als Trommel
  const mitte = pk(0.115, -0.03);
  const speichen: Punkt2[][] = [0, 1, 2, 3, 4].map((i) => {
    const w = (i * 72 * Math.PI) / 180;
    const u: Punkt2[] = [];
    for (let j = 0; j <= 5; j++) u.push([Math.cos(w + 0.18 + (j / 5) * 0.9) * 0.052, Math.sin(w + 0.18 + (j / 5) * 0.9) * 0.052, true]);
    for (let j = 5; j >= 0; j--) u.push([Math.cos(w + 0.32 + (j / 5) * 0.62) * 0.024, Math.sin(w + 0.32 + (j / 5) * 0.62) * 0.024, true]);
    return u;
  });
  d.drehkoerper([[0.05, -0.025], [0.074, -0.025], [0.079, -0.02], [0.079, -0.008], [0.0755, -0.005], [0.0755, 0.005], [0.079, 0.008], [0.079, 0.02], [0.074, 0.025], [0.05, 0.025]], fein ? 44 : 18, 360, { achse: 'x', ort: mitte, ring: true, fase: 0.0014, anstrich: DUNKELSTAHL });
  d.prisma(Array.from({ length: 40 }, (_, i): Punkt2 => [Math.cos((i * Math.PI) / 20) * 0.056, Math.sin((i * Math.PI) / 20) * 0.056, true]), 0.03, { achse: 'x', ort: mitte, fase: 0.001, loecher: speichen, anstrich: gruen });
  d.zylinder(0.017, 0.054, 0.003, { achse: 'x', ort: mitte, anstrich: STAHL });
  for (const s of [-1, 1]) d.schraube(0.0085, 0.004, { achse: s > 0 ? 'x' : '-x', ort: [mitte[0] + s * 0.027, mitte[1], mitte[2]], anstrich: MESSING });
  for (let i = 0; i < 10; i++) {
    const w = (i * Math.PI) / 5;
    for (const s of [-1, 1]) d.linse(0.0042, 0.0016, { achse: s > 0 ? 'x' : '-x', ort: [s * 0.0248, mitte[1] + Math.sin(w) * 0.0645, mitte[2] - Math.cos(w) * 0.0645], anstrich: MESSING });
  }
  // Halter der Trommel
  seite(m, rund([[0.075, 0.03], [0.155, 0.03], [0.14, -0.03], [0.128, -0.044], [0.102, -0.044], [0.09, -0.03]], [0.002, 0.002, 0.01, 0.008, 0.008, 0.01], 3), 0.02, 0.003, { anstrich: GRAPHIT });
  for (const s of [-1, 1]) seite(m, rund([[0.092, 0.024], [0.138, 0.024], [0.126, -0.04], [0.104, -0.04]], 0.005, 3), 0.006, 0.0015, { anstrich: DUNKELSTAHL, ort: [s * 0.031, 0, 0] });
  v.quader(0.013, 0.014, 0.036, 0.002, { ort: pk(0.06, 0.084, 0.03), anstrich: STAHL });
  v.quader(0.024, 0.011, 0.013, 0.003, { ort: pk(0.07, 0.084, 0.042), anstrich: gruen });
  return {
    teile: { koerper: k, verschluss: v, magazin: m, dreher: d },
    punkte: { muendung: pk(0.614, h), auswurf: pk(0.02, 0.05, 0.03), vorne: pk(0.277, 0.0), magazin: pk(0.115, -0.108) },
    magazinWeg: [0, -0.2, 0],
    hub: 0.04,
    dreher: { mitte, achse: [1, 0, 0], grad: 24 },
    haltung: 'gewehr',
  };
}

/** Der Überlader: ein Tragegestell mit Spule, zwei Greifklemmen und Warnleuchte. Steht mit y = 0 auf dem Boden. */
export function ueberlader(fein: boolean): WaffenModell {
  const k = form(fein);
  const rot = licht('#ff5a36', 0.9);
  const gelb = lack('#e8a51f', 0.5);
  // Kufen und Rahmen
  for (const s of [-1, 1]) {
    k.rohr(kurve([[s * 0.15, 0.03, 0.18], [s * 0.15, 0.014, 0.15], [s * 0.15, 0.013, 0], [s * 0.15, 0.014, -0.15], [s * 0.15, 0.03, -0.18]], 6), 0.013, 10, { anstrich: GUMMI });
    k.rohr(kurve([[s * 0.15, 0.02, 0.14], [s * 0.152, 0.15, 0.13], [s * 0.145, 0.29, 0.09], [s * 0.06, 0.335, 0.0], [s * 0.0, 0.34, 0.0]], 7), 0.0095, 10, { anstrich: gelb });
    k.rohr(kurve([[s * 0.15, 0.02, -0.14], [s * 0.152, 0.15, -0.13], [s * 0.145, 0.29, -0.09], [s * 0.06, 0.335, 0.0], [s * 0.0, 0.34, 0.0]], 7), 0.0095, 10, { anstrich: gelb });
  }
  k.zylinder(0.018, 0.13, 0.004, { achse: 'x', ort: [0, 0.34, 0], anstrich: GUMMI, fugen: [-0.04, -0.02, 0, 0.02, 0.04].map((bei) => ({ bei, breite: 0.006, tief: 0.002 })) });
  // Gehäuse
  k.quader(0.26, 0.13, 0.29, 0.016, {
    ort: [0, 0.095, 0],
    anstrich: GRAPHIT,
    relief: {
      vorn: [{ umriss: rund([[-0.09, -0.04], [0.09, -0.04], [0.09, 0.04], [-0.09, 0.04]], 0.008, 3), hoehe: -0.006, anstrich: DUNKEL, relief: [{ umriss: [-0.06, -0.03, 0, 0.03, 0.06].map((x) => rechteck(0.012, 0.055, 0.003, 2).map((p): Punkt2 => [p[0] + x, p[1]])), hoehe: 0.002, anstrich: rot }] }],
      hinten: [{ umriss: rund([[-0.09, -0.04], [0.09, -0.04], [0.09, 0.04], [-0.09, 0.04]], 0.008, 3), hoehe: -0.006, anstrich: DUNKEL, relief: [{ umriss: [-0.06, -0.03, 0, 0.03, 0.06].map((x) => rechteck(0.012, 0.055, 0.003, 2).map((p): Punkt2 => [p[0] + x, p[1]])), hoehe: 0.002, anstrich: rot }] }],
    },
  });
  for (const s of [-1, 1]) for (const z of [-0.11, 0.11]) k.schraube(0.009, 0.004, { achse: 'y', ort: [s * 0.105, 0.16, z], anstrich: STAHL });
  // Spule zwischen Isolatoren
  k.zylinder(0.052, 0.012, 0.003, { achse: 'y', von: 0.158, anstrich: KERAMIK });
  k.zylinder(0.03, 0.13, 0.001, { achse: 'y', von: 0.165, anstrich: licht('#ff7a3a', 0.6) });
  k.spule(0.041, 0.0062, 8, 0.1, { achse: 'y', von: 0.178, anstrich: KUPFER, draht: fein ? 10 : 6, segmente: fein ? 28 : 12 });
  k.drehkoerper([[0, 0.286], [0.05, 0.286], [0.054, 0.292, true], [0.05, 0.299, true], [0.036, 0.302], [0.04, 0.308, true], [0.036, 0.314, true], [0.02, 0.316], [0, 0.318]], 0, 360, { achse: 'y', anstrich: KERAMIK });
  // Greifklemmen mit Kabeln
  for (const s of [-1, 1]) {
    k.rohr(kurve([[s * 0.06, 0.16, s * 0.08], [s * 0.09, 0.22, s * 0.12], [s * 0.05, 0.24, s * 0.175], [s * 0.05, 0.17, s * 0.21], [s * 0.05, 0.1, s * 0.215]], 8), 0.0095, 10, { anstrich: s > 0 ? KUPFER : GUMMI });
    k.gruppe(() => {
      k.schiebe(s * 0.05, 0.07, s * 0.215);
      k.zylinder(0.014, 0.04, 0.003, { achse: 'y', ort: [0, 0.02, 0], anstrich: rot });
      for (const t of [-1, 1]) k.prisma(rund([[0.002 * t, 0.01], [0.012 * t, 0.01], [0.016 * t, -0.02], [0.006 * t, -0.05], [0.002 * t, -0.05], [0.008 * t, -0.02]], 0.0015, 2), 0.014, { achse: 'z', fase: 0.0014, anstrich: STAHL });
    });
  }
  return { teile: { koerper: k }, punkte: { muendung: [0, 0.3, 0], auswurf: [0, 0.3, 0], vorne: [-0.05, 0.34, 0], magazin: [0, 0, 0] }, magazinWeg: [0, 0, 0], hub: 0, haltung: 'werkzeug' };
}
