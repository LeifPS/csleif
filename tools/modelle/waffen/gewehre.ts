import { kurve, rechteck, rund, vieleck, type Punkt2 } from '../../form/form.ts';
import { DUNKEL, DUNKELSTAHL, GRAPHIT, GUMMI, KERAMIK, KUPFER, MESSING, STAHL, abzug, form, griff, lack, lauf, licht, pk, schlitze, schrauben, seite, stuetze, walze, type WaffenModell } from './gemeinsam.ts';

/** Gray: sechseckiges Gehäuse, dreizackige Mündung, Magazin hinten. */
export function gray(fein: boolean): WaffenModell {
  const k = form(fein);
  const v = form(fein);
  const m = form(fein);
  const gelb = lack('#d8cf3a', 0.42);
  const h = 0.05;
  griff(k, { breite: 0.034, dick: 0.05, schraeg: 0.022 });
  const sechs = (r: number): Punkt2[] => vieleck(6, r, 0);
  // Gehäuse aus sechseckigen Schüssen
  k.prisma(sechs(0.041), 0.2, { achse: '-z', von: -0.235, ort: [0, h, 0], fase: 0.003, anstrich: GRAPHIT, fugen: [{ bei: -0.205, breite: 0.004, tief: 0.0022, anstrich: DUNKEL }, { bei: -0.06, breite: 0.004, tief: 0.0022, anstrich: DUNKEL }] });
  k.prisma(sechs(0.037), 0.075, { achse: '-z', von: -0.035, ort: [0, h, 0], fase: 0.002, anstrich: DUNKELSTAHL });
  k.prisma(sechs(0.042), 0.2, { achse: '-z', von: 0.04, ort: [0, h, 0], fase: 0.003, verjuengt: 0.8, anstrich: GRAPHIT });
  // Gelbe Felder auf den schrägen Seiten
  for (const s of [-1, 1]) {
    k.gruppe(() => {
      k.schiebe(0, h, 0).drehe('z', s * -30);
      k.quader(0.0015, 0.026, 0.12, 0.0006, { ort: pk(-0.13, 0, s * 0.0362), anstrich: gelb });
      k.quader(0.0015, 0.0045, 0.05, 0.0006, { ort: pk(-0.13, 0, s * 0.0372), anstrich: DUNKEL });
      for (let i = 0; i < 4; i++) k.quader(0.002, 0.018, 0.012, 0.0006, { ort: pk(0.075 + i * 0.026, 0, s * (0.0358 - i * 0.001)), anstrich: DUNKEL });
    });
  }
  k.quader(0.03, 0.024, 0.09, 0.004, { ort: pk(0.03, 0.008), anstrich: GRAPHIT });
  abzug(k, GRAPHIT, { oben: 0.0, weit: 0.062 });
  // Lauf und drei Zacken
  lauf(k, 0.0125, 0.0065, 0.23, 0.29, h);
  k.zylinder(0.021, 0.02, 0.0025, { achse: '-z', von: 0.252, ort: [0, h, 0], anstrich: DUNKELSTAHL, segmente: 6 });
  k.gruppe(() => {
    k.schiebe(0, h, 0);
    k.rundum(3, 'z', () => {
      k.prisma(rund([[0.262, 0.012], [0.262, 0.024], [0.3, 0.026], [0.348, 0.014], [0.348, 0.0095], [0.3, 0.015]], [0.001, 0.003, 0.006, 0.002, 0.002, 0.006], 2), 0.0075, { achse: 'x', fase: 0.0012, anstrich: STAHL });
      k.quader(0.004, 0.0012, 0.03, 0.0003, { ort: pk(0.322, 0.0108), drehung: [-5, 0, 0], anstrich: licht('#f2ea6a', 0.6) });
    });
  });
  // Tragebügel mit Visier
  seite(k, rund([[-0.05, 0.08], [-0.05, 0.088], [-0.026, 0.108], [0.09, 0.108], [0.116, 0.086], [0.116, 0.078], [0.104, 0.078], [0.084, 0.098], [-0.02, 0.098], [-0.036, 0.08]], [0, 0.002, 0.008, 0.008, 0.002, 0, 0, 0.006, 0.006, 0], 3), 0.014, 0.002, { anstrich: DUNKELSTAHL });
  k.zylinder(0.0085, 0.05, 0.001, { achse: '-z', von: 0.01, ort: [0, 0.117, 0], innen: 0.0068, anstrich: GRAPHIT, innenAnstrich: DUNKEL });
  k.quader(0.032, 0.06, 0.012, 0.004, { ort: pk(-0.24, 0.045), anstrich: GUMMI });
  seite(k, rund([[-0.246, 0.05], [-0.234, 0.05], [-0.226, -0.03], [-0.246, -0.034]], 0.004, 3), 0.032, 0.004, { anstrich: GUMMI });
  // Vordergriff
  seite(k, rund([[0.12, 0.022], [0.166, 0.022], [0.176, -0.012], [0.156, -0.022], [0.128, -0.014]], [0, 0, 0.008, 0.008, 0.01], 3), 0.03, 0.007, { stufen: 3, anstrich: GUMMI });
  // Magazin hinten
  seite(k, rund([[-0.165, 0.03], [-0.095, 0.03], [-0.1, -0.012], [-0.16, -0.012]], 0.004, 2), 0.04, 0.004, { anstrich: DUNKELSTAHL });
  seite(m, rund([[-0.154, 0.02], [-0.106, 0.02], [-0.11, -0.098], [-0.15, -0.104]], 0.003, 2), 0.028, 0.003, { anstrich: DUNKEL, relief: { beide: [schlitze(3, -0.13, -0.055, 0.05, 0.011, 0.06, -0.0014, licht('#e9e05a', 0.35))] } });
  seite(m, rund([[-0.156, -0.092], [-0.104, -0.085], [-0.104, -0.103], [-0.156, -0.112]], 0.004, 3), 0.036, 0.003, { anstrich: gelb });
  v.quader(0.013, 0.009, 0.03, 0.002, { ort: pk(-0.0, 0.052, 0.036), anstrich: STAHL });
  return { teile: { koerper: k, verschluss: v, magazin: m }, punkte: { muendung: pk(0.35, h), auswurf: pk(-0.09, 0.052, 0.036), vorne: pk(0.148, 0.004), magazin: pk(-0.13, -0.094) }, magazinWeg: [0, -0.16, 0.01], hub: 0.03, haltung: 'gewehr' };
}

/** Ampere: freiliegende Kupferspulen um den Lauf, schräg stehender Akkublock, kantig. */
export function ampere(fein: boolean): WaffenModell {
  const k = form(fein);
  const v = form(fein);
  const m = form(fein);
  const b = 0.044;
  griff(k, { breite: 0.034, dick: 0.05, schraeg: 0.034 });
  // Kantiges Gehäuse
  seite(k, rund([[-0.1, 0.014], [-0.112, 0.05], [-0.09, 0.086], [0.05, 0.086], [0.066, 0.1], [0.15, 0.1], [0.172, 0.08], [0.172, 0.018], [0.118, 0.0], [0.02, -0.002], [-0.04, 0.002]], [0.003, 0.003, 0.003, 0.003, 0.003, 0.003, 0.003, 0.003, 0.004, 0.002, 0.004], 2), b, 0.0035, {
    anstrich: GRAPHIT,
    relief: {
      beide: [
        { umriss: rund([[-0.09, 0.046], [-0.078, 0.07], [0.05, 0.07], [0.066, 0.05], [0.052, 0.026], [-0.076, 0.026]], 0.002, 2), hoehe: 0.0016, anstrich: DUNKELSTAHL, relief: [schlitze(5, -0.03, 0.048, 0.02, 0.0125, 0.55, -0.0014)] },
        { umriss: rund([[0.086, 0.05], [0.096, 0.082], [0.144, 0.082], [0.156, 0.07], [0.156, 0.03], [0.1, 0.03]], 0.002, 2), hoehe: -0.0024, anstrich: DUNKEL, relief: [schlitze(4, 0.125, 0.056, 0.03, 0.011, 0.35, 0.0014, KUPFER)] },
      ],
    },
  });
  abzug(k, GRAPHIT, { oben: 0.0, weit: 0.058 });
  schrauben(k, b, [[-0.096, 0.05], [0.162, 0.024], [0.074, 0.09]], 0.0032);
  // Lauf mit drei Spulenpaketen zwischen Keramikscheiben
  const h = 0.058;
  lauf(k, 0.0105, 0.0062, 0.16, 0.5, h);
  for (let i = 0; i < 3; i++) {
    const s = 0.188 + i * 0.072;
    k.spule(0.0205, 0.0031, 7, 0.0435, { achse: '-z', von: s, ort: [0, h, 0], anstrich: KUPFER, draht: fein ? 8 : 5, segmente: fein ? 24 : 10 });
    k.zylinder(0.0172, 0.05, 0.0005, { achse: '-z', von: s - 0.003, ort: [0, h, 0], anstrich: { farbe: '#5b2c13', rau: 0.6, metall: 0.4 } });
  }
  for (let i = 0; i < 4; i++) {
    const s = 0.172 + i * 0.072;
    k.prisma(rund([[-0.026, -0.018], [-0.016, -0.028], [0.016, -0.028], [0.026, -0.018], [0.026, 0.018], [0.016, 0.028], [-0.016, 0.028], [-0.026, 0.018]], 0.001, 1), 0.0105, { achse: '-z', von: s, ort: [0, h, 0], fase: 0.0016, anstrich: i === 0 || i === 3 ? DUNKELSTAHL : KERAMIK });
  }
  // Oberer und unterer Holm halten die Pakete
  k.quader(0.014, 0.008, 0.23, 0.0015, { ort: pk(0.285, h + 0.031), anstrich: DUNKELSTAHL });
  seite(k, rund([[0.165, 0.032], [0.165, 0.016], [0.2, 0.008], [0.35, 0.012], [0.398, 0.028], [0.398, 0.033]], 0.002, 2), 0.03, 0.003, { anstrich: GRAPHIT, relief: { beide: [schlitze(6, 0.27, 0.0215, 0.01, 0.02, 0.5)] } });
  // Mündung
  k.prisma(rund([[-0.014, -0.009], [-0.009, -0.014], [0.009, -0.014], [0.014, -0.009], [0.014, 0.009], [0.009, 0.014], [-0.009, 0.014], [-0.014, 0.009]], 0.001, 1), 0.052, { achse: '-z', von: 0.458, ort: [0, h, 0], fase: 0.0018, anstrich: DUNKELSTAHL, fugen: [{ bei: 0.476, breite: 0.0045, tief: 0.002, anstrich: KUPFER }, { bei: 0.488, breite: 0.0045, tief: 0.002, anstrich: KUPFER }] });
  k.zylinder(0.0072, 0.003, 0.0004, { achse: '-z', von: 0.5085, ort: [0, h, 0], anstrich: { farbe: '#050608', rau: 0.95 } });
  // Visier
  seite(k, rund([[-0.07, 0.084], [-0.066, 0.1], [-0.04, 0.1], [-0.034, 0.084]], 0.002, 2), 0.02, 0.002, { anstrich: DUNKELSTAHL });
  for (const s of [-1, 1]) k.quader(0.005, 0.012, 0.008, 0.001, { ort: pk(-0.05, 0.104, s * 0.007), anstrich: DUNKEL });
  seite(k, rund([[0.382, 0.09], [0.402, 0.09], [0.396, 0.114], [0.388, 0.114]], 0.001, 2), 0.0045, 0.0008, { anstrich: DUNKELSTAHL });
  // Kupferleitung vom Akku zur ersten Spule
  k.rohr(kurve([pk(0.1, 0.012, -0.024), pk(0.13, 0.018, -0.0265), pk(0.16, 0.038, -0.027), pk(0.186, 0.05, -0.021)], 6), 0.0032, 8, { anstrich: KUPFER });
  stuetze(k, rund([[-0.092, 0.018], [-0.1, 0.078], [-0.29, 0.07], [-0.29, -0.044], [-0.258, -0.044], [-0.2, 0.004]], [0, 0, 0.004, 0.004, 0.006, 0.006], 2), 0.03, GRAPHIT, { v: -0.29, unten: -0.05, oben: 0.074 }, rund([[-0.15, 0.024], [-0.15, 0.05], [-0.262, 0.046], [-0.262, -0.014], [-0.215, 0.02]], 0.003, 2));
  // Akkublock, vorn schräg angestellt
  seite(m, rund([[0.052, 0.006], [0.108, 0.006], [0.158, -0.108], [0.096, -0.124]], 0.004, 2), 0.034, 0.004, {
    anstrich: { ...DUNKELSTAHL, farbe: '#3a434e' },
    relief: { beide: [{ umriss: rund([[0.082, -0.026], [0.108, -0.026], [0.138, -0.094], [0.105, -0.1]], 0.003, 2), hoehe: -0.0018, anstrich: DUNKEL, relief: [{ umriss: [0, 1, 2, 3].map((i): Punkt2[] => rechteck(0.017, 0.006, 0.001, 1).map((p): Punkt2 => [p[0] + 0.0975 + i * 0.0055, p[1] - 0.0385 - i * 0.0135])), hoehe: 0.0008, anstrich: licht('#ff9a4a', 0.55) }] }] },
  });
  seite(m, rund([[0.092, -0.112], [0.162, -0.094], [0.166, -0.11], [0.096, -0.13]], 0.003, 2), 0.041, 0.003, { anstrich: KUPFER });
  v.quader(0.012, 0.012, 0.03, 0.002, { ort: pk(0.03, 0.077, 0.024), anstrich: STAHL });
  v.quader(0.02, 0.009, 0.011, 0.002, { ort: pk(0.038, 0.077, 0.034), anstrich: DUNKEL });
  return { teile: { koerper: k, verschluss: v, magazin: m }, punkte: { muendung: pk(0.514, h), auswurf: pk(0.0, 0.07, 0.025), vorne: pk(0.275, 0.004), magazin: pk(0.128, -0.108) }, magazinWeg: [0, -0.15, -0.055], hub: 0.034, haltung: 'gewehr' };
}

/** Ohm: glatte Keramiksegmente, Farbringe wie auf einem Widerstand. */
export function ohm(fein: boolean): WaffenModell {
  const k = form(fein);
  const v = form(fein);
  const m = form(fein);
  const h = 0.06;
  const b = 0.046;
  griff(k, { breite: 0.034, dick: 0.05, schraeg: 0.028, schale: KERAMIK });
  // Dunkler Unterbau, glatte Schale darüber
  seite(k, rund([[-0.09, 0.012], [-0.1, 0.04], [0.15, 0.04], [0.15, 0.012], [0.11, -0.002], [0.02, -0.002], [-0.04, 0.0]], [0.014, 0.004, 0.004, 0.01, 0.014, 0.003, 0.02], 4), 0.036, 0.004, { stufen: 2, anstrich: GRAPHIT });
  seite(k, rund([[-0.118, 0.036], [-0.13, 0.066], [-0.09, 0.092], [0.02, 0.096], [0.13, 0.094], [0.148, 0.08], [0.148, 0.034], [0.1, 0.026], [-0.06, 0.028]], [0.016, 0.018, 0.03, 0.05, 0.014, 0.008, 0.008, 0.02, 0.02], 5), b, 0.013, { stufen: 4, anstrich: KERAMIK });
  seite(k, rund([[-0.05, 0.05], [-0.05, 0.068], [0.03, 0.068], [0.03, 0.05]], 0.0088, 4), b + 0.001, 0.0008, { anstrich: DUNKEL });
  k.quader(0.0476, 0.0035, 0.056, 0.0012, { ort: pk(-0.01, 0.059), anstrich: licht('#ffe9c4', 0.55) });
  abzug(k, GRAPHIT, { oben: 0.0, weit: 0.058 });
  // Der Widerstand: Hantelform mit Farbringen
  const ringe = ['#7a4a22', '#e07b1f', '#2f7d3c', '#c9a24a'];
  const profil: Punkt2[] = [[0.016, 0.156], [0.026, 0.158, true], [0.031, 0.168, true], [0.0312, 0.182, true], [0.0275, 0.196, true], [0.0245, 0.208, true]];
  const farben: ({ farbe: string; rau?: number } | undefined)[] = profil.map(() => undefined);
  ringe.forEach((farbe, i) => {
    const s = 0.219 + i * 0.024 + (i === 3 ? 0.012 : 0);
    profil.push([0.0242, s, true], [0.0242, s + 0.011, true]);
    farben.push({ farbe, rau: 0.36 }, undefined);
  });
  profil.push([0.0245, 0.33, true], [0.0275, 0.342, true], [0.0312, 0.356, true], [0.031, 0.37, true], [0.026, 0.38, true], [0.0155, 0.382]);
  k.drehkoerper(profil, fein ? 32 : 14, 360, { achse: '-z', ort: [0, h, 0], anstrich: KERAMIK, farben });
  walze(k, 0.0225, 0.142, 0.16, h, 0.002, { anstrich: DUNKELSTAHL });
  lauf(k, 0.0112, 0.0062, 0.375, 0.47, h, STAHL);
  k.drehkoerper([[0.011, 0.436], [0.0165, 0.44, true], [0.0178, 0.45, true], [0.0178, 0.468, true], [0.0165, 0.478, true], [0.011, 0.482], [0.0072, 0.482], [0.0068, 0.46]], 0, 360, { achse: '-z', ort: [0, h, 0], anstrich: KERAMIK });
  // Flache Visierschiene
  seite(k, rund([[-0.07, 0.09], [-0.062, 0.104], [0.1, 0.104], [0.114, 0.092]], [0.002, 0.006, 0.006, 0.002], 3), 0.013, 0.002, { anstrich: GRAPHIT });
  for (const s of [-1, 1]) k.quader(0.0045, 0.011, 0.008, 0.0014, { ort: pk(-0.05, 0.107, s * 0.0068), anstrich: DUNKEL });
  seite(k, rund([[0.352, 0.088], [0.374, 0.088], [0.368, 0.115], [0.36, 0.115]], 0.0014, 2), 0.0045, 0.0008, { anstrich: GRAPHIT });
  // Weich geschwungene Stütze
  stuetze(k, rund([[-0.1, 0.03], [-0.1, 0.08], [-0.16, 0.08], [-0.292, 0.076], [-0.292, -0.036], [-0.268, -0.04], [-0.2, 0.01], [-0.15, 0.024]], [0, 0, 0.04, 0.014, 0.012, 0.012, 0.06, 0.04], 5), 0.034, KERAMIK, { v: -0.292, unten: -0.042, oben: 0.078 });
  seite(k, rund([[-0.17, 0.034], [-0.17, 0.056], [-0.262, 0.052], [-0.262, 0.004]], 0.009, 4), 0.0352, 0.0006, { anstrich: GRAPHIT });
  // Gerades Magazin mit Keramikboden
  seite(m, rund([[0.066, 0.006], [0.116, 0.006], [0.124, -0.104], [0.076, -0.108]], 0.004, 3), 0.028, 0.004, { stufen: 2, anstrich: GRAPHIT, relief: { beide: [{ umriss: rund([[0.088, -0.02], [0.097, -0.02], [0.103, -0.088], [0.094, -0.088]], 0.004, 3), hoehe: -0.0012, anstrich: licht('#ffe9c4', 0.35) }] } });
  seite(m, rund([[0.07, -0.098], [0.129, -0.094], [0.13, -0.112], [0.074, -0.118]], 0.006, 4), 0.036, 0.004, { stufen: 2, anstrich: KERAMIK });
  v.quader(0.012, 0.01, 0.03, 0.003, { ort: pk(0.05, 0.08, 0.0235), anstrich: STAHL });
  v.kugel(0.0062, { ort: pk(0.058, 0.08, 0.0325), anstrich: MESSING });
  return { teile: { koerper: k, verschluss: v, magazin: m }, punkte: { muendung: pk(0.484, h), auswurf: pk(0.0, 0.075, 0.025), vorne: pk(0.265, 0.036), magazin: pk(0.1, -0.106) }, magazinWeg: [0, -0.16, -0.012], hub: 0.032, haltung: 'gewehr' };
}

