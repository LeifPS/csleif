import { kurve, rechteck, rund, type Punkt2 } from '../../form/form.ts';
import { DUNKEL, DUNKELSTAHL, GRAPHIT, GUMMI, KERAMIK, KUPFER, MESSING, STAHL, abzug, form, griff, lack, lauf, licht, pk, schlitze, schrauben, seite, stuetze, walze, type WaffenModell } from './gemeinsam.ts';

/** Baud: Kamm aus Kühlrippen, Magazin seitlich. */
export function baud(fein: boolean): WaffenModell {
  const k = form(fein);
  const v = form(fein);
  const m = form(fein);
  const gelb = lack('#e8b51f', 0.45);
  const b = 0.04;
  griff(k, { breite: 0.034, dick: 0.05, schraeg: 0.024 });
  seite(k, rund([[-0.09, 0.02], [-0.095, 0.066], [0.03, 0.072], [0.215, 0.072], [0.22, 0.03], [0.17, 0.012], [0.02, 0.002], [-0.04, 0.006]], [0.008, 0.008, 0.004, 0.006, 0.008, 0.02, 0.003, 0.02], 3), b, 0.004, {
    stufen: 2,
    anstrich: GRAPHIT,
    relief: { beide: [{ umriss: rund([[-0.07, 0.03], [-0.072, 0.052], [0.026, 0.056], [0.026, 0.024]], 0.004, 3), hoehe: 0.0014, anstrich: gelb, relief: [schlitze(3, 0.004, 0.04, 0.014, 0.008, 0.25, -0.0012)] }] },
  });
  abzug(k, GRAPHIT, { oben: 0.004, weit: 0.056 });
  schrauben(k, b, [[-0.084, 0.044], [0.206, 0.05]], 0.003);
  // Kamm
  const n = 13;
  for (let i = 0; i < n; i++) {
    const s = 0.052 + i * 0.0125;
    const h = 0.112 - (i / n) * 0.014;
    k.prisma(rund([[-0.024, 0.05], [0.024, 0.05], [0.024, h - 0.012], [0.014, h], [-0.014, h], [-0.024, h - 0.012]], 0.002, 2), 0.0045, { achse: '-z', von: s, fase: 0.0007, anstrich: i === 0 || i === n - 1 ? gelb : STAHL });
  }
  walze(k, 0.0125, 0.045, 0.215, 0.086, 0.001, { anstrich: DUNKELSTAHL });
  lauf(k, 0.0115, 0.0062, 0.2, 0.262, 0.056);
  walze(k, 0.0148, 0.238, 0.268, 0.056, 0.002, { innen: 0.009, tiefe: 0.02, anstrich: DUNKELSTAHL, innenAnstrich: DUNKEL, fugen: [{ bei: 0.246, breite: 0.0025, tief: 0.0014, anstrich: gelb }, { bei: 0.2535, breite: 0.0025, tief: 0.0014, anstrich: gelb }] });
  // Drahtstütze
  for (const s of [-1, 1]) k.rohr(kurve([pk(-0.08, 0.058, s * 0.012), pk(-0.15, 0.054, s * 0.013), pk(-0.222, 0.046, s * 0.014), pk(-0.234, 0.034, s * 0.014), pk(-0.234, -0.02, s * 0.014)], 6), 0.0042, 10, { anstrich: DUNKELSTAHL });
  k.quader(0.036, 0.085, 0.011, 0.004, { ort: pk(-0.236, 0.006), anstrich: GUMMI });
  // Vordergriff
  seite(k, rund([[0.128, 0.02], [0.164, 0.02], [0.16, -0.05], [0.134, -0.052]], [0, 0, 0.009, 0.009], 3), 0.03, 0.008, { stufen: 3, anstrich: GUMMI });
  // Magazinschacht links
  k.prisma(rechteck(0.05, 0.036, 0.005, 3), 0.02, { achse: '-x', von: 0.014, ort: pk(0.088, 0.036), fase: 0.002, anstrich: DUNKELSTAHL });
  m.prisma(rechteck(0.04, 0.026, 0.004, 3), 0.15, { achse: '-x', von: 0.02, ort: pk(0.088, 0.036), fase: 0.003, versatz: [0, -0.012], anstrich: DUNKEL, fugen: [{ bei: 0.135, breite: 0.004, tief: 0.001, anstrich: gelb }] });
  m.quader(0.075, 0.003, 0.012, 0.0006, { ort: [-0.088, 0.0455, -0.088], drehung: [0, 0, 4.6], anstrich: licht('#ffd34a', 0.5) });
  // Verschluss
  v.quader(0.012, 0.011, 0.034, 0.002, { ort: pk(0.012, 0.064, 0.024), anstrich: STAHL });
  v.quader(0.022, 0.009, 0.01, 0.003, { ort: pk(0.022, 0.064, 0.034), anstrich: gelb });
  return { teile: { koerper: k, verschluss: v, magazin: m }, punkte: { muendung: pk(0.27, 0.056), auswurf: pk(0.02, 0.06, 0.024), vorne: pk(0.147, -0.012), magazin: pk(0.088, 0.026, -0.15) }, magazinWeg: [-0.17, -0.02, 0], hub: 0.035, haltung: 'gewehr' };
}

/** Pascal: geripptes Druckrohr umschließt die ganze vordere Hälfte. */
export function pascal(fein: boolean): WaffenModell {
  const k = form(fein);
  const v = form(fein);
  const m = form(fein);
  const blau = lack('#6f8fae', 0.4);
  const b = 0.042;
  griff(k, { breite: 0.034, dick: 0.05, schraeg: 0.026 });
  seite(k, rund([[-0.1, 0.022], [-0.106, 0.068], [-0.06, 0.082], [0.135, 0.082], [0.135, 0.02], [0.1, 0.004], [0.02, 0.002], [-0.04, 0.006]], [0.012, 0.012, 0.02, 0.004, 0.008, 0.012, 0.003, 0.02], 4), b, 0.01, {
    stufen: 3,
    anstrich: GRAPHIT,
    relief: { beide: [{ umriss: rund([[-0.08, 0.034], [-0.08, 0.058], [0.02, 0.058], [0.036, 0.034]], 0.005, 3), hoehe: -0.0014, anstrich: DUNKEL }] },
  });
  abzug(k, GRAPHIT, { oben: 0.004, weit: 0.054 });
  // Rippen als durchgehende Welle
  const r0 = 0.0265;
  const profil: Punkt2[] = [[0.017, 0.128], [r0, 0.13]];
  const n = 13;
  for (let i = 0; i < n; i++) {
    const s = 0.142 + i * 0.0165;
    profil.push([r0, s], [r0 + 0.0052, s + 0.0028, true], [r0 + 0.0058, s + 0.0055, true], [r0 + 0.0052, s + 0.0082, true], [r0, s + 0.011]);
  }
  profil.push([r0, 0.362], [0.0215, 0.37], [0.012, 0.37], [0.0105, 0.352]);
  k.drehkoerper(profil, fein ? 28 : 12, 360, { achse: '-z', ort: [0, 0.052, 0], anstrich: blau });
  for (const s of [0.131, 0.36]) k.zylinder(0.0335, 0.0085, 0.0015, { achse: '-z', von: s - 0.004, ort: [0, 0.052, 0], anstrich: DUNKELSTAHL });
  walze(k, 0.0104, 0.34, 0.3535, 0.052, 0.0004, { anstrich: { farbe: '#060709', rau: 0.95 } });
  // Druckmesser links
  k.zylinder(0.0145, 0.01, 0.0014, { achse: '-x', von: 0.018, ort: pk(0.085, 0.056), anstrich: STAHL, innen: 0.0118, tiefe: 0.0028, innenAnstrich: { farbe: '#0a0d12', rau: 0.4 } });
  k.zylinder(0.0117, 0.0012, 0.0002, { achse: '-x', von: 0.0245, ort: pk(0.085, 0.056), anstrich: licht('#cfe6ff', 0.45) });
  k.quader(0.001, 0.0095, 0.0018, 0.0002, { ort: pk(0.0835, 0.0585, -0.0262), drehung: [32, 0, 0], anstrich: lack('#d23c22') });
  k.rohr(kurve([pk(0.085, 0.072, -0.021), pk(0.1, 0.086, -0.016), pk(0.12, 0.09, -0.008), pk(0.134, 0.084, -0.004)], 5), 0.0026, 8, { anstrich: KUPFER });
  // Schiene mit Kimme und Korn
  k.quader(0.011, 0.006, 0.13, 0.0015, { ort: pk(0.02, 0.084), anstrich: DUNKELSTAHL });
  for (const s of [-1, 1]) k.quader(0.004, 0.01, 0.007, 0.001, { ort: pk(-0.034, 0.091, s * 0.0065), anstrich: DUNKEL });
  k.quader(0.0034, 0.012, 0.008, 0.001, { ort: pk(0.36, 0.09), anstrich: DUNKELSTAHL });
  stuetze(k, rund([[-0.09, 0.03], [-0.09, 0.07], [-0.25, 0.068], [-0.262, 0.055], [-0.262, -0.028], [-0.236, -0.028], [-0.2, 0.026]], [0, 0, 0.01, 0.006, 0.006, 0.008, 0.03], 4), 0.024, GRAPHIT, { v: -0.262, unten: -0.032, oben: 0.07 });
  schrauben(k, 0.024, [[-0.13, 0.05], [-0.24, 0.02]], 0.003);
  // Leicht gebogenes Magazin
  seite(k, rund([[0.076, 0.016], [0.122, 0.016], [0.118, -0.012], [0.078, -0.01]], 0.003, 2), 0.034, 0.003, { anstrich: DUNKELSTAHL });
  const mag: Punkt2[] = rund([[0.082, 0.01], [0.114, 0.01], [0.116, -0.05], [0.126, -0.116], [0.092, -0.122], [0.082, -0.054]], [0.001, 0.001, 0.05, 0.005, 0.005, 0.05], 4);
  seite(m, mag, 0.025, 0.003, { anstrich: DUNKEL, relief: { beide: [{ umriss: rund([[0.094, -0.03], [0.102, -0.03], [0.1105, -0.1], [0.1025, -0.1]], 0.003, 2), hoehe: -0.0012, anstrich: licht('#9fc8ee', 0.3) }] } });
  seite(m, rund([[0.0885, -0.114], [0.129, -0.109], [0.131, -0.121], [0.0905, -0.127]], 0.003, 2), 0.031, 0.003, { anstrich: blau });
  v.quader(0.01, 0.012, 0.03, 0.002, { ort: pk(0.0, 0.07, 0.022), anstrich: STAHL });
  v.zylinder(0.005, 0.016, 0.0012, { achse: 'x', von: 0.024, ort: pk(0.008, 0.07), anstrich: blau });
  return { teile: { koerper: k, verschluss: v, magazin: m }, punkte: { muendung: pk(0.372, 0.052), auswurf: pk(0.0, 0.066, 0.024), vorne: pk(0.225, 0.028), magazin: pk(0.107, -0.11) }, magazinWeg: [0, -0.16, -0.01], hub: 0.032, haltung: 'gewehr' };
}

/** Bar: zwei Druckflaschen unter dem Lauf. */
export function bar(fein: boolean): WaffenModell {
  const k = form(fein);
  const v = form(fein);
  const m = form(fein);
  const rot = lack('#b5452e', 0.4);
  const b = 0.046;
  griff(k, { breite: 0.035, dick: 0.05, schraeg: 0.036 });
  seite(k, rund([[-0.1, 0.018], [-0.106, 0.066], [-0.07, 0.092], [0.12, 0.094], [0.13, 0.08], [0.13, 0.014], [0.02, 0.0], [-0.04, 0.004]], [0.01, 0.01, 0.014, 0.004, 0.004, 0.006, 0.003, 0.02], 3), b, 0.005, {
    stufen: 2,
    anstrich: GRAPHIT,
    relief: { ende: [{ umriss: rund([[-0.03, 0.045], [-0.03, 0.074], [0.05, 0.074], [0.05, 0.045]], 0.004, 3), hoehe: -0.005, anstrich: DUNKEL }], anfang: [{ umriss: rund([[-0.08, 0.03], [-0.078, 0.062], [-0.06, 0.074], [0.05, 0.074], [0.076, 0.03]], 0.005, 3), hoehe: 0.0014, anstrich: rot }] },
  });
  abzug(k, GRAPHIT, { oben: 0.002, weit: 0.056 });
  schrauben(k, b, [[0.112, 0.03], [0.112, 0.08], [-0.09, 0.046]], 0.0034);
  // Dicker Lauf
  lauf(k, 0.0168, 0.0118, 0.12, 0.47, 0.074, DUNKELSTAHL);
  walze(k, 0.0205, 0.44, 0.476, 0.074, 0.002, { innen: 0.0135, tiefe: 0.03, anstrich: STAHL, innenAnstrich: DUNKEL, fugen: [{ bei: 0.458, breite: 0.003, tief: 0.0015, anstrich: DUNKEL }] });
  k.quader(0.004, 0.009, 0.01, 0.001, { ort: pk(0.45, 0.098), anstrich: rot });
  k.quader(0.007, 0.004, 0.3, 0.001, { ort: pk(0.29, 0.093), anstrich: DUNKELSTAHL });
  // Zwei Flaschen
  for (const s of [-1, 1]) {
    k.drehkoerper([[0, 0.128], [0.012, 0.1285, true], [0.0178, 0.135, true], [0.0195, 0.146, true], [0.0195, 0.372], [0.0182, 0.385, true], [0.013, 0.396, true], [0.0075, 0.402], [0.0075, 0.416], [0, 0.416]], 0, 360, { achse: '-z', ort: [s * 0.0205, 0.032, 0], fase: 0.0008, anstrich: rot });
    for (const z of [0.165, 0.352]) k.zylinder(0.0203, 0.007, 0.0008, { achse: '-z', von: z, ort: [s * 0.0205, 0.032, 0], anstrich: DUNKELSTAHL });
    k.zylinder(0.0098, 0.009, 0.0014, { achse: '-z', von: 0.405, ort: [s * 0.0205, 0.032, 0], anstrich: MESSING, segmente: 6 });
  }
  k.rohr(kurve([pk(0.416, 0.032, -0.0205), pk(0.43, 0.034, -0.018), pk(0.435, 0.036, 0), pk(0.43, 0.034, 0.018), pk(0.416, 0.032, 0.0205)], 6), 0.0036, 8, { anstrich: MESSING });
  k.zylinder(0.005, 0.03, 0.001, { achse: 'y', von: 0.034, ort: pk(0.435, 0), anstrich: MESSING });
  // Vorderschaft umgreift alles und gleitet beim Durchladen
  v.prisma(rund([[-0.047, 0.03], [-0.04, 0.008], [0.04, 0.008], [0.047, 0.03], [0.04, 0.054], [-0.04, 0.054]], 0.008, 3), 0.115, { achse: '-z', von: 0.2, fase: 0.004, stufen: 2, anstrich: GUMMI, fugen: [0.216, 0.233, 0.25, 0.267, 0.284, 0.301].map((bei) => ({ bei, breite: 0.0055, tief: 0.0025 })) });
  stuetze(k, rund([[-0.09, 0.024], [-0.09, 0.078], [-0.14, 0.066], [-0.29, 0.056], [-0.29, -0.05], [-0.262, -0.05], [-0.17, 0.008]], [0, 0, 0.03, 0.008, 0.01, 0.012, 0.04], 4), 0.034, GRAPHIT, { v: -0.29, unten: -0.056, oben: 0.06 }, rund([[-0.165, 0.028], [-0.165, 0.048], [-0.25, 0.04], [-0.25, -0.012]], 0.007, 3));
  // Einzelne Patrone in der Hand beim Nachladen
  m.zylinder(0.0105, 0.05, 0.0012, { achse: '-z', ort: pk(0.02, -0.02), anstrich: rot });
  m.zylinder(0.0112, 0.016, 0.001, { achse: '-z', von: -0.032, ort: pk(0.02, -0.02), anstrich: MESSING });
  return { teile: { koerper: k, verschluss: v, magazin: m }, punkte: { muendung: pk(0.48, 0.074), auswurf: pk(0.01, 0.06, 0.028), vorne: pk(0.256, 0.012), magazin: pk(0.02, -0.03) }, magazinWeg: [0, -0.12, 0], hub: 0.06, haltung: 'gewehr' };
}

/** Isolierzange: lange Zange mit gummierten Griffen. */
export function zange(fein: boolean): WaffenModell {
  const k = form(fein);
  const v = form(fein);
  const orange = { farbe: '#f07a1c', rau: 0.75, metall: 0, kante: 1.25 };
  const halb = (f: typeof k, s: number): void => {
    // Griff mit Gummi, schwingt unten nach außen
    f.rohr(kurve([pk(-0.085, 0.012 * s + 0.012 * s), pk(-0.03, 0.024 * s), pk(0.05, 0.021 * s), pk(0.115, 0.01 * s), pk(0.14, 0.003 * s)], 8), (t) => 0.0098 - t * 0.0016, 12, { anstrich: orange });
    f.kugel(0.0118, { ort: pk(-0.085, 0.024 * s), anstrich: orange });
    f.rohr(kurve([pk(-0.03, 0.024 * s), pk(0.0, 0.0235 * s), pk(0.05, 0.021 * s)], 5), 0.0104, 12, { anstrich: DUNKEL, enden: 'flach' });
    f.zylinder(0.0135, 0.005, 0.0012, { achse: '-z', ort: pk(0.122, 0.009 * s), drehung: [s * 9, 0, 0], anstrich: orange });
    // Backe
    f.prisma(rund([[0.135, 0.002 * s], [0.15, 0.018 * s], [0.18, 0.019 * s], [0.255, 0.009 * s], [0.262, 0.0012 * s], [0.205, 0.0012 * s], [0.2, 0.0045 * s], [0.186, 0.0045 * s], [0.18, 0.0012 * s]].map((p): Punkt2 => [p[0]!, p[1]!]), 0.0015, 2), 0.014, { achse: 'x', fase: 0.0016, anstrich: STAHL });
    f.quader(0.0146, 0.0016, 0.045, 0.0003, { ort: pk(0.232, 0.0018 * s), anstrich: DUNKELSTAHL });
  };
  halb(k, 1);
  halb(v, -1);
  k.zylinder(0.017, 0.02, 0.0016, { achse: 'x', ort: pk(0.152, 0), anstrich: DUNKELSTAHL });
  k.schraube(0.0085, 0.003, { achse: 'x', ort: pk(0.152, 0, 0.01), anstrich: MESSING });
  k.schraube(0.0085, 0.003, { achse: '-x', ort: pk(0.152, 0, -0.01), anstrich: MESSING });
  k.zylinder(0.0145, 0.0205, 0.0008, { achse: 'x', ort: pk(0.152, 0), anstrich: KERAMIK });
  return { teile: { koerper: k, verschluss: v }, punkte: { muendung: pk(0.262, 0), auswurf: pk(0.15, 0), vorne: pk(0, 0), magazin: pk(0, 0) }, magazinWeg: [0, 0, 0], hub: 0, haltung: 'werkzeug' };
}

