import { kurve, rund, vieleck, type Punkt2 } from '../../form/form.ts';
import { DUNKEL, DUNKELSTAHL, GRAPHIT, GUMMI, KERAMIK, KUPFER, MESSING, STAHL, abzug, form, griff, lack, licht, pk, schlitze, schrauben, seite, walze, type WaffenModell } from './gemeinsam.ts';

/** Lux: schlank, runde Linse als Mündung, Lichtschlitz auf dem Rücken. */
export function lux(fein: boolean): WaffenModell {
  const k = form(fein);
  const v = form(fein);
  const m = form(fein);
  const weiss = licht('#eef6ff', 0.85);
  const b = 0.024;
  griff(k, { breite: 0.028, dick: 0.043, schraeg: 0.026, schale: KERAMIK });
  // Rahmen unter dem Schlitten
  seite(k, rund([[-0.036, 0.012], [-0.044, 0.03], [0.142, 0.03], [0.146, 0.016], [0.078, 0.006], [0.02, 0.006]], [0.004, 0.003, 0.002, 0.004, 0.01, 0.002], 3), b, 0.0018, {
    anstrich: GRAPHIT,
    relief: { beide: [{ umriss: rund([[0.088, 0.0155], [0.135, 0.021], [0.132, 0.025], [0.088, 0.025]], 0.0015, 2), hoehe: -0.0011, anstrich: DUNKEL }] },
  });
  abzug(k, GRAPHIT, { oben: 0.008, weit: 0.056 });
  schrauben(k, b, [[-0.03, 0.021], [0.074, 0.02]], 0.0024);
  // Linsenrohr als Mündung
  walze(k, 0.0135, 0.12, 0.162, 0.047, 0.0014, { anstrich: STAHL, innen: 0.0112, tiefe: 0.006, innenAnstrich: DUNKEL, fugen: [{ bei: 0.15, breite: 0.0022, tief: 0.0012, anstrich: DUNKEL }] });
  k.linse(0.0108, 0.0042, { achse: '-z', ort: pk(0.156, 0.047), anstrich: weiss });
  // Schlitten mit Lichtschlitz
  const oben: Punkt2[] = rund([[-b / 2, 0.0305], [b / 2, 0.0305], [b / 2, 0.0515], [b * 0.27, 0.0625], [-b * 0.27, 0.0625], [-b / 2, 0.0515]], [0.0006, 0.0006, 0.004, 0.003, 0.003, 0.004], 3);
  v.prisma(oben, 0.17, { achse: 'z', von: -0.128, fase: 0.0014, anstrich: STAHL });
  v.quader(0.0052, 0.0014, 0.118, 0.0004, { ort: [0, 0.0628, -0.052], anstrich: DUNKEL });
  v.quader(0.0028, 0.0014, 0.112, 0.0003, { ort: [0, 0.0633, -0.052], anstrich: weiss });
  // Griffrillen hinten, Auswurf rechts
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) v.quader(0.0012, 0.015, 0.0026, 0.0004, { ort: [s * (b / 2 + 0.0002), 0.0415, 0.034 - i * 0.0055], drehung: [12, 0, 0], anstrich: DUNKELSTAHL });
  v.quader(0.0012, 0.011, 0.03, 0.0004, { ort: [b / 2, 0.047, -0.032], anstrich: DUNKEL });
  // Kimme und Korn
  for (const s of [-1, 1]) v.quader(0.004, 0.005, 0.006, 0.0008, { ort: [s * 0.0062, 0.0645, 0.036], anstrich: DUNKEL });
  v.quader(0.003, 0.0052, 0.007, 0.0008, { ort: [0, 0.0658, -0.12], anstrich: DUNKEL });
  // Magazin
  seite(m, rund([[0.014, 0.0], [-0.012, 0.0], [-0.04, -0.104], [-0.008, -0.108]], 0.002, 2), 0.02, 0.0015, { anstrich: DUNKELSTAHL });
  seite(m, rund([[0.0, -0.106], [-0.052, -0.101], [-0.055, -0.112], [-0.002, -0.118]], 0.003, 3), 0.031, 0.002, { anstrich: KERAMIK });
  m.quader(0.012, 0.0016, 0.016, 0.0004, { ort: pk(-0.029, -0.1155), drehung: [-6, 0, 0], anstrich: weiss });
  return { teile: { koerper: k, verschluss: v, magazin: m }, punkte: { muendung: pk(0.166, 0.047), auswurf: pk(0.032, 0.05, 0.014), vorne: pk(-0.004, -0.045), magazin: pk(-0.03, -0.112) }, magazinWeg: [0, -0.13, 0.034], hub: 0.028, haltung: 'pistole' };
}

/** Bel: gedrungen, glockenförmige Mündung, breites Magazin. */
export function bel(fein: boolean): WaffenModell {
  const k = form(fein);
  const v = form(fein);
  const m = form(fein);
  const b = 0.031;
  griff(k, { breite: 0.037, dick: 0.05, schraeg: 0.02, tief: 0.102 });
  seite(k, rund([[-0.04, 0.01], [-0.048, 0.034], [0.104, 0.034], [0.108, 0.008], [0.07, 0.002], [0.02, 0.004]], [0.005, 0.004, 0.002, 0.008, 0.006, 0.002], 3), b, 0.0024, {
    anstrich: GRAPHIT,
    relief: { beide: [schlitze(3, 0.088, 0.021, 0.011, 0.0075, 0.35)] },
  });
  abzug(k, GRAPHIT, { oben: 0.004, weit: 0.05 });
  schrauben(k, b, [[-0.034, 0.024], [0.062, 0.018]], 0.003, MESSING);
  // Glocke
  k.drehkoerper([[0.0125, 0.098], [0.0145, 0.106], [0.0155, 0.118], [0.0185, 0.13], [0.0245, 0.139], [0.0262, 0.1415], [0.0258, 0.144], [0.0225, 0.1445], [0.0165, 0.134], [0.0095, 0.122]], 0, 360, { achse: '-z', ort: [0, 0.053, 0], fase: 0.0005, anstrich: MESSING });
  walze(k, 0.0096, 0.105, 0.1225, 0.053, 0.0003, { anstrich: { farbe: '#07080a', rau: 0.95 } });
  // Schlitten: rund wie ein Glockenstuhl
  v.prisma(rund([[-b / 2, 0.0345], [b / 2, 0.0345], [b / 2, 0.057], [b * 0.3, 0.0715], [-b * 0.3, 0.0715], [-b / 2, 0.057]], [0.0006, 0.0006, 0.008, 0.006, 0.006, 0.008], 4), 0.142, { achse: 'z', von: -0.097, fase: 0.002, anstrich: DUNKELSTAHL, fugen: [{ bei: -0.084, breite: 0.003, tief: 0.0014, anstrich: MESSING }, { bei: 0.012, breite: 0.003, tief: 0.0014, anstrich: MESSING }] });
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) v.quader(0.0016, 0.017, 0.0036, 0.0006, { ort: [s * (b / 2 + 0.0003), 0.0475, 0.0405 - i * 0.0068], anstrich: DUNKEL });
  v.quader(0.0014, 0.012, 0.032, 0.0005, { ort: [b / 2, 0.053, -0.03], anstrich: DUNKEL });
  for (const s of [-1, 1]) v.quader(0.005, 0.0055, 0.007, 0.001, { ort: [s * 0.0074, 0.073, 0.036], anstrich: DUNKEL });
  v.zylinder(0.0022, 0.006, 0.0006, { achse: 'y', von: 0.0705, ort: [0, 0, -0.088], anstrich: MESSING });
  // Breites Magazin, ragt unten heraus
  seite(m, rund([[0.016, 0.0], [-0.016, 0.0], [-0.036, -0.1], [0.004, -0.1]], 0.002, 2), 0.028, 0.002, { anstrich: DUNKELSTAHL });
  seite(m, rund([[0.012, -0.099], [-0.047, -0.099], [-0.052, -0.124], [0.004, -0.126]], 0.004, 3), 0.044, 0.004, { stufen: 2, anstrich: GRAPHIT, fugen: [{ bei: -0.01, breite: 0.0022, tief: 0.0012, anstrich: MESSING }, { bei: 0.01, breite: 0.0022, tief: 0.0012, anstrich: MESSING }] });
  return { teile: { koerper: k, verschluss: v, magazin: m }, punkte: { muendung: pk(0.148, 0.053), auswurf: pk(0.03, 0.056, 0.018), vorne: pk(-0.004, -0.045), magazin: pk(-0.02, -0.115) }, magazinWeg: [0, -0.13, 0.026], hub: 0.028, haltung: 'pistole' };
}

/** Joule: ein einzelner dicker Kondensator liegt über der Hand. */
export function joule(fein: boolean): WaffenModell {
  const k = form(fein);
  const v = form(fein);
  const m = form(fein);
  const rot = lack('#e2502a', 0.38);
  const b = 0.034;
  griff(k, { breite: 0.035, dick: 0.052, schraeg: 0.034, tief: 0.112 });
  // Kantiger Vorderbau, der nach vorn schmaler wird
  seite(k, rund([[-0.042, 0.008], [-0.052, 0.036], [0.05, 0.04], [0.06, 0.063], [0.212, 0.056], [0.216, 0.03], [0.11, 0.008], [0.07, 0.001], [0.02, 0.002]], [0.006, 0.006, 0.004, 0.005, 0.004, 0.006, 0.02, 0.008, 0.002], 3), b, 0.003, {
    anstrich: GRAPHIT,
    relief: {
      beide: [
        { umriss: rund([[0.075, 0.018], [0.112, 0.018], [0.195, 0.036], [0.195, 0.047], [0.075, 0.052]], 0.003, 2), hoehe: -0.0018, anstrich: DUNKEL, relief: [schlitze(9, 0.128, 0.0385, 0.0125, 0.0105, 0.3, -0.0015, { farbe: '#3a1710', rau: 0.6 })] },
      ],
    },
  });
  abzug(k, GRAPHIT, { oben: 0.003, weit: 0.056 });
  schrauben(k, b, [[-0.04, 0.024], [0.066, 0.034], [0.206, 0.05]], 0.0032);
  // Zwei Kontaktschienen an der Mündung
  for (const h of [0.0315, 0.0555]) k.quader(0.017, 0.006, 0.05, 0.0014, { ort: pk(0.222, h), anstrich: STAHL });
  k.quader(0.012, 0.0195, 0.012, 0.001, { ort: pk(0.212, 0.0435), anstrich: { farbe: '#07080a', rau: 0.95 } });
  k.zylinder(0.0052, 0.018, 0.0008, { achse: '-z', von: 0.21, ort: [0, 0.0435, 0], anstrich: KUPFER });
  // Sockel des Kondensators
  for (const s of [-0.03, 0.036]) k.prisma(rund([[-0.021, 0.034], [0.021, 0.034], [0.021, 0.052], [0.012, 0.058], [-0.012, 0.058], [-0.021, 0.052]], 0.002, 2), 0.009, { achse: '-z', von: s, fase: 0.0012, anstrich: DUNKELSTAHL });
  k.rohr(kurve([pk(0.052, 0.076, 0.006), pk(0.07, 0.078, 0.008), pk(0.08, 0.068, 0.007), pk(0.082, 0.056, 0.006)], 5), 0.0028, 8, { anstrich: KUPFER });
  k.rohr(kurve([pk(0.052, 0.076, -0.006), pk(0.07, 0.078, -0.008), pk(0.08, 0.068, -0.007), pk(0.082, 0.056, -0.006)], 5), 0.0028, 8, { anstrich: GUMMI });
  // Der Kondensator läuft beim Schuss zurück
  v.zylinder(0.0238, 0.1, 0.003, {
    achse: '-z',
    von: -0.046,
    ort: [0, 0.0735, 0],
    stufen: 2,
    anstrich: rot,
    fugen: [
      { bei: -0.034, breite: 0.003, tief: 0.0016, anstrich: DUNKEL },
      { bei: 0.0, breite: 0.017, tief: 0.0009, anstrich: licht('#ff8a4a', 0.35) },
      { bei: 0.04, breite: 0.003, tief: 0.0016, anstrich: DUNKEL },
    ],
  });
  v.zylinder(0.0205, 0.006, 0.0014, { achse: '-z', von: -0.051, ort: [0, 0.0735, 0], anstrich: STAHL });
  v.prisma(vieleck(3, 0.0085, 90), 0.0014, { achse: 'z', von: 0.0508, ort: [0, 0.0735, 0], anstrich: DUNKEL });
  v.zylinder(0.0195, 0.005, 0.0012, { achse: '-z', von: 0.052, ort: [0, 0.0735, 0], anstrich: STAHL });
  // Kimme auf den Schellen
  for (const s of [-1, 1]) v.quader(0.004, 0.006, 0.006, 0.001, { ort: [s * 0.0065, 0.0985, 0.03], anstrich: DUNKEL });
  k.quader(0.0034, 0.008, 0.009, 0.001, { ort: pk(0.2, 0.0605), anstrich: rot });
  // Magazin
  seite(m, rund([[0.016, 0], [-0.014, 0], [-0.046, -0.11], [-0.008, -0.112]], 0.002, 2), 0.026, 0.002, { anstrich: DUNKELSTAHL });
  seite(m, rund([[0.0, -0.11], [-0.06, -0.106], [-0.063, -0.119], [-0.003, -0.125]], 0.004, 3), 0.039, 0.003, { anstrich: rot });
  return { teile: { koerper: k, verschluss: v, magazin: m }, punkte: { muendung: pk(0.25, 0.0435), auswurf: pk(0.0, 0.06, 0.026), vorne: pk(-0.004, -0.045), magazin: pk(-0.034, -0.117) }, magazinWeg: [0, -0.14, 0.042], hub: 0.018, haltung: 'pistole' };
}

