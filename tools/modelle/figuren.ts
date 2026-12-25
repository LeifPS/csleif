import { Form, kurve, oval, rund, type Anstrich, type Punkt2, type Punkt3 } from '../form/form.ts';
import type { FigurTeil } from '../../client/src/figur/haltungsbild.ts';
import { STREIFEN, faust, stuetzhand } from './haende.ts';

/**
 * Figuren aus starren Teilen. Jedes Teil liegt an seinem Gelenk, Knochen laufen nach -y, vorn ist -z.
 * Maße passen zu den Gelenken in shared/sim/haltung.ts: Was man sieht, wird getroffen.
 */
const KUPFER: Anstrich = { farbe: '#c8743a', rau: 0.32, metall: 1, kante: 1.2 };
const GUMMI: Anstrich = { farbe: '#1c2027', rau: 0.9, metall: 0, kante: 1.5 };
const GLAS: Anstrich = { farbe: '#0b1018', rau: 0.12, metall: 0.4, kante: 1 };

interface Farben {
  stoff: Anstrich;
  platte: Anstrich;
  dunkel: Anstrich;
}
const NETZWACHT: Farben = {
  stoff: { farbe: '#46566f', rau: 0.88, metall: 0, kante: 1.2 },
  platte: { farbe: '#c4c8c8', rau: 0.45, metall: 0.05, kante: 1.1 },
  dunkel: { farbe: '#2c3542', rau: 0.6, metall: 0.2, kante: 1.5 },
};
const NULLPHASE: Farben = {
  stoff: { farbe: '#584f60', rau: 0.9, metall: 0, kante: 1.2 },
  platte: { farbe: '#7d7680', rau: 0.5, metall: 0.35, kante: 1.25 },
  dunkel: { farbe: '#332e39', rau: 0.65, metall: 0.2, kante: 1.5 },
};

type Ring = readonly [y: number, rx: number, rz: number, dx?: number, dz?: number, eckig?: number];

/** Weiche Hülle aus ovalen Schnitten entlang y. dz verschiebt nach vorn. */
function huelle(f: Form, ringe: readonly Ring[], a: Anstrich, wahl: { kappe?: number | [number, number]; zwischen?: number; ecken?: number; fase?: number } = {}): void {
  f.huelle(
    ringe.map(([y, rx, rz, dx = 0, dz = 0, eckig = 2]) => ({ bei: y, umriss: oval(rx, rz, wahl.ecken ?? 20, eckig), versatz: [dx, dz] as const })),
    { achse: 'y', zwischen: wahl.zwischen ?? 1, anstrich: a, ...(wahl.kappe === undefined ? { fase: wahl.fase ?? 0.006 } : { kappe: wahl.kappe }) },
  );
}

/** Teil eines Rings um die Hochachse, mittig auf eine Richtung (0 = vorn, 90 = links, 180 = hinten). */
function bogenband(f: Form, r: number, dicke: number, von: number, bis: number, winkel: number, richtung: number, a: Anstrich, tief = 1, rOben = r): void {
  f.gruppe(() => {
    f.skaliere(1, 1, tief);
    f.drehkoerper([[r, von], [r + dicke, von + dicke * 0.4], [rOben + dicke, bis - dicke * 0.4], [rOben, bis], [rOben - 0.004, bis], [r - 0.004, von]], Math.max(4, Math.round(winkel / 14)), winkel, { achse: 'y', ring: true, drehung: [0, 90 - winkel / 2 + richtung, 0], anstrich: a });
  });
}

function kopf(f: Form, netz: boolean, c: Farben): void {
  const tief = 1.1;
  f.gruppe(() => {
    f.skaliere(1, 1, tief);
    if (netz) {
      // Keramikisolator: Schirme übereinander
      f.drehkoerper(
        [[0, -0.125], [0.07, -0.125], [0.092, -0.11, true], [0.104, -0.075, true], [0.112, -0.03], [0.114, 0.024], [0.113, 0.03], [0.131, 0.034, true], [0.133, 0.041, true], [0.115, 0.053, true], [0.108, 0.057], [0.122, 0.062, true], [0.123, 0.069, true], [0.102, 0.081, true], [0.094, 0.084], [0.105, 0.089, true], [0.105, 0.096, true], [0.078, 0.11, true], [0.045, 0.122, true], [0, 0.127, true]],
        24,
        360,
        { achse: 'y', anstrich: c.platte },
      );
    } else {
      f.drehkoerper([[0, -0.125], [0.072, -0.125], [0.094, -0.108, true], [0.108, -0.06, true], [0.119, 0.0, true], [0.117, 0.045, true], [0.1, 0.09, true], [0.066, 0.117, true], [0, 0.129, true]], 20, 360, { achse: 'y', anstrich: c.platte });
    }
  });
  if (netz) {
    // Breites Visierband rundherum bis hinter die Schläfen
    bogenband(f, 0.1115, 0.012, -0.034, 0.026, 214, 0, GLAS, tief);
    bogenband(f, 0.1225, 0.0035, -0.01, 0.004, 196, 0, STREIFEN, tief);
    bogenband(f, 0.1125, 0.0045, -0.012, 0.004, 90, 180, STREIFEN, tief);
    for (const s of [-1, 1]) {
      f.zylinder(0.027, 0.02, 0.005, { achse: s > 0 ? 'x' : '-x', von: 0.098, ort: [0, -0.055, -0.012], anstrich: c.dunkel });
      f.zylinder(0.016, 0.006, 0.002, { achse: s > 0 ? 'x' : '-x', von: 0.116, ort: [0, -0.055, -0.012], anstrich: c.platte });
    }
    f.prisma(rund([[-0.036, -0.03], [0.036, -0.03], [0.05, 0.026], [-0.05, 0.026]], 0.01, 3), 0.045, { achse: '-z', von: 0.075, ort: [0, -0.074, 0], fase: 0.008, stufen: 2, anstrich: c.dunkel });
    for (const y of [-0.086, -0.074, -0.062]) f.quader(0.044, 0.005, 0.004, 0.001, { ort: [0, y, -0.1205], anstrich: GUMMI });
  } else {
    // Schmales, schräg geteiltes Visier
    f.gruppe(() => {
      f.drehe('z', -9);
      bogenband(f, 0.115, 0.009, -0.026, 0.016, 150, 0, GLAS, tief);
      bogenband(f, 0.1225, 0.0035, -0.012, 0.004, 56, 38, STREIFEN, tief);
      bogenband(f, 0.1225, 0.0035, -0.003, 0.006, 42, -34, STREIFEN, tief);
      f.quader(0.012, 0.062, 0.02, 0.003, { ort: [-0.008, -0.004, -0.131], drehung: [0, 0, 24], anstrich: c.dunkel });
    });
    bogenband(f, 0.1155, 0.0045, 0.0, 0.014, 70, 172, STREIFEN, tief);
    // Einseitiger Filter und angesetzte Scheitelplatte
    f.zylinder(0.03, 0.034, 0.006, { achse: '-z', von: 0.086, ort: [-0.038, -0.078, 0], drehung: [0, 22, 0], anstrich: c.dunkel, fugen: [{ bei: 0.104, breite: 0.004, tief: 0.003 }] });
    f.prisma(rund([[-0.05, -0.024], [0.02, -0.03], [0.04, 0.018], [-0.03, 0.026]], 0.008, 3), 0.03, { achse: '-z', von: 0.08, ort: [0.01, -0.082, 0], fase: 0.007, stufen: 2, anstrich: c.dunkel });
    f.prisma(rund([[-0.1, 0.03], [0.055, 0.052], [0.075, 0.09], [0.03, 0.127], [-0.07, 0.122], [-0.112, 0.08]], 0.02, 4), 0.032, { achse: 'x', ort: [0.036, 0.006, 0], drehung: [0, 0, -14], fase: 0.009, stufen: 2, anstrich: c.dunkel });
    // Kabel vom Rückenmodul stecken im Hinterkopf
    for (const [x, y, a] of [[-0.045, -0.06, KUPFER], [0.0, -0.05, GUMMI], [0.05, -0.066, GUMMI]] as const) {
      f.rohr(kurve([[x, y, 0.105], [x * 1.1, y - 0.004, 0.14], [x * 1.2, y - 0.045, 0.158], [x * 1.25, y - 0.09, 0.15]], 5), 0.0095, 8, { anstrich: a });
      f.zylinder(0.014, 0.018, 0.003, { achse: 'z', von: 0.1, ort: [x, y, 0], anstrich: c.dunkel });
    }
  }
}

function brust(f: Form, netz: boolean, c: Farben): void {
  huelle(f, [[-0.285, 0.142, 0.106], [-0.16, 0.162, 0.115], [-0.03, 0.178, 0.12], [0.05, 0.155, 0.105], [0.095, 0.08, 0.078]], c.stoff);
  // Hals mit Faltenbalg
  for (let i = 0; i < 5; i++) f.ring(0.058, 0.014, { achse: 'y', ort: [0, 0.105 + i * 0.02, -0.012 - i * 0.004], anstrich: GUMMI, segmente: 16, wulst: 6 });
  if (netz) {
    // Symmetrische Brustschale und Kragenring
    huelle(f, [[-0.2, 0.128, 0.106, 0, 0.03, 3], [-0.09, 0.16, 0.117, 0, 0.032, 3], [0.02, 0.162, 0.11, 0, 0.026, 3], [0.056, 0.126, 0.088, 0, 0.014, 3]], c.platte, { fase: 0.012, ecken: 24 });
    f.ring(0.087, 0.021, { achse: 'y', ort: [0, 0.1, -0.004], anstrich: c.platte, segmente: 22, wulst: 10 });
    f.ring(0.0925, 0.0095, { achse: 'y', ort: [0, 0.118, -0.004], anstrich: STREIFEN, segmente: 22, wulst: 6 });
    f.quader(0.1, 0.012, 0.006, 0.002, { ort: [0, -0.02, -0.149], anstrich: STREIFEN });
    f.prisma(rund([[-0.05, -0.05], [0.05, -0.05], [0.062, 0.03], [-0.062, 0.03]], 0.012, 3), 0.012, { achse: '-z', von: 0.142, ort: [0, -0.095, 0], fase: 0.004, anstrich: c.dunkel });
  } else {
    // Schräg übereinandergesteckte Platten mit Gurt
    f.prisma(rund([[-0.13, 0.05], [0.05, 0.062], [0.09, 0.0], [0.05, -0.17], [-0.08, -0.15], [-0.15, -0.05]], 0.022, 4), 0.05, { achse: '-z', von: 0.085, ort: [0, 0, 0], fase: 0.014, stufen: 2, anstrich: c.platte });
    f.prisma(rund([[-0.02, 0.03], [0.14, 0.035], [0.15, -0.06], [0.04, -0.11], [-0.03, -0.06]], 0.018, 4), 0.05, { achse: '-z', von: 0.097, ort: [0, -0.02, 0], drehung: [0, -10, 0], fase: 0.012, stufen: 2, anstrich: c.dunkel });
    f.quader(0.085, 0.011, 0.006, 0.002, { ort: [0.066, -0.05, -0.1485], drehung: [0, -10, -20], anstrich: STREIFEN });
    f.rohr(kurve([[0.13, 0.07, -0.06], [0.06, 0.0, -0.14], [-0.06, -0.13, -0.145], [-0.135, -0.22, -0.07]], 6), 0.017, 8, { anstrich: GUMMI, querschnitt: [[-1, -0.35], [1, -0.35], [1, 0.35], [-1, 0.35]] as Punkt2[], enden: 'flach' });
    f.ring(0.083, 0.016, { achse: 'y', ort: [0, 0.096, -0.004], anstrich: c.dunkel, segmente: 20, wulst: 8 });
  }
  // Rückenmodul
  if (netz) {
    f.quader(0.21, 0.27, 0.075, 0.018, { ort: [0, -0.075, 0.138], anstrich: c.dunkel });
    for (let i = 0; i < 4; i++) f.quader(0.15, 0.018, 0.02, 0.005, { ort: [0, 0.018 - i * 0.034, 0.174], anstrich: c.platte });
    for (const s of [-1, 1]) f.quader(0.014, 0.2, 0.012, 0.003, { ort: [s * 0.091, -0.07, 0.175], anstrich: STREIFEN });
    f.quader(0.15, 0.014, 0.012, 0.003, { ort: [0, -0.165, 0.175], anstrich: STREIFEN });
  } else {
    f.quader(0.2, 0.25, 0.055, 0.012, { ort: [-0.012, -0.085, 0.132], drehung: [0, 0, 4], anstrich: c.dunkel });
    f.zylinder(0.035, 0.2, 0.004, { achse: 'y', ort: [-0.045, -0.08, 0.182], anstrich: GUMMI });
    f.spule(0.043, 0.0085, 9, 0.17, { achse: 'y', ort: [-0.045, -0.08, 0.182], anstrich: KUPFER, draht: 6, segmente: 12 });
    for (const y of [-0.185, 0.025]) f.zylinder(0.055, 0.016, 0.004, { achse: 'y', ort: [-0.045, y, 0.182], anstrich: c.platte });
    f.quader(0.07, 0.17, 0.05, 0.01, { ort: [0.058, -0.08, 0.172], anstrich: c.platte });
    f.quader(0.014, 0.13, 0.012, 0.003, { ort: [0.043, -0.08, 0.199], anstrich: STREIFEN });
    f.quader(0.014, 0.08, 0.012, 0.003, { ort: [0.073, -0.1, 0.199], anstrich: STREIFEN });
    f.quader(0.012, 0.012, 0.16, 0.003, { ort: [-0.1, -0.21, 0.1], anstrich: STREIFEN });
    for (const [x, a] of [[-0.055, KUPFER], [0.0, GUMMI], [0.06, GUMMI]] as const) f.rohr(kurve([[x, 0.0, 0.16], [x, 0.06, 0.178], [x * 1.05, 0.11, 0.165], [x * 1.1, 0.15, 0.15]], 5), 0.0095, 8, { anstrich: a });
  }
}

function becken(f: Form, netz: boolean, c: Farben): void {
  huelle(f, [[-0.11, 0.09, 0.08], [-0.07, 0.138, 0.108], [0.0, 0.15, 0.114], [0.08, 0.138, 0.106], [0.23, 0.143, 0.108]], c.stoff);
  // Bauchpanzer aus Lamellen
  const lamellen = netz ? 3 : 4;
  for (let i = 0; i < lamellen; i++) {
    const y = 0.094 + i * (netz ? 0.042 : 0.032);
    const h = netz ? 0.034 : 0.022;
    const dx = netz ? 0 : i % 2 === 0 ? 0.012 : -0.012;
    huelle(f, [[y, 0.112, 0.094, dx, 0.028, 2.8], [y + h, 0.114, 0.096, dx, 0.028, 2.8]], netz || i % 2 === 0 ? c.platte : c.dunkel, { fase: 0.006, zwischen: 0 });
  }
  huelle(f, [[0.02, 0.158, 0.122, 0, 0, 2.6], [0.066, 0.156, 0.12, 0, 0, 2.6]], c.dunkel, { fase: 0.005, zwischen: 0 });
  f.quader(0.05, 0.036, 0.02, 0.005, { ort: [0, 0.043, -0.122], anstrich: c.platte });
  const taschen: [number, number, number, number][] = netz ? [[0.144, -0.055, 35, 1], [-0.144, -0.055, -35, 1], [0.106, 0.094, 145, 1], [-0.106, 0.094, -145, 1]] : [[-0.15, -0.04, -48, 1.2], [0.128, 0.076, 125, 1.1], [0.03, 0.12, 180, 1]];
  for (const [x, z, w, g] of taschen) f.quader(0.066 * g, 0.085 * g, 0.036, 0.008, { ort: [x, 0.012, z], drehung: [0, -w, 0], anstrich: c.dunkel });
  if (netz) for (const s of [-1, 1]) huelle(f, [[-0.13, 0.05, 0.03, s * 0.095, 0.075, 3], [-0.02, 0.062, 0.03, s * 0.075, 0.09, 3]], c.platte, { fase: 0.01, zwischen: 0 });
  else huelle(f, [[-0.15, 0.052, 0.032, 0.1, 0.075, 3], [-0.01, 0.066, 0.032, 0.075, 0.092, 3]], c.platte, { fase: 0.01, zwischen: 0 });
}

function oberarm(f: Form, netz: boolean, c: Farben, s: number): void {
  huelle(f, [[-0.29, 0.043, 0.045], [-0.2, 0.05, 0.053], [-0.08, 0.057, 0.06], [0.0, 0.058, 0.06]], c.stoff, { kappe: [0.03, 0.045] });
  f.ring(0.048, 0.012, { achse: 'y', ort: [0, -0.27, 0], anstrich: c.dunkel, segmente: 16, wulst: 6 });
  if (netz) {
    // Gewölbte Schulterschale mit zwei Rippen
    huelle(f, [[-0.135, 0.062, 0.068, s * 0.014, 0, 2.6], [-0.08, 0.07, 0.078, s * 0.014, 0, 2.6], [0.0, 0.07, 0.078, s * 0.01, 0, 2.6], [0.045, 0.054, 0.062, s * 0.002, 0, 2.6]], c.platte, { kappe: [0.001, 0.028] });
    huelle(f, [[-0.112, 0.073, 0.081, s * 0.014, 0, 2.6], [-0.098, 0.073, 0.081, s * 0.014, 0, 2.6]], STREIFEN, { fase: 0.002, zwischen: 0 });
    huelle(f, [[-0.044, 0.077, 0.085, s * 0.013, 0, 2.6], [-0.03, 0.077, 0.085, s * 0.012, 0, 2.6]], c.platte, { fase: 0.004, zwischen: 0 });
  } else if (s < 0) {
    // Große, kantige Platte nur links
    f.prisma(rund([[-0.1, 0.05], [-0.04, 0.09], [0.06, 0.09], [0.11, 0.04], [0.09, -0.12], [0.0, -0.175], [-0.085, -0.12]], 0.014, 3), 0.034, { achse: '-x', von: 0.044, drehung: [0, 0, 8], fase: 0.012, stufen: 2, anstrich: c.platte });
    f.prisma(rund([[-0.07, 0.03], [0.08, 0.03], [0.068, -0.02], [-0.06, -0.02]], 0.008, 3), 0.012, { achse: '-x', von: 0.074, drehung: [0, 0, 8], fase: 0.004, anstrich: c.dunkel });
    f.quader(0.008, 0.014, 0.12, 0.003, { ort: [-0.084, -0.068, 0], drehung: [0, 0, 8], anstrich: STREIFEN });
    f.quader(0.07, 0.03, 0.12, 0.009, { ort: [-0.026, 0.066, 0], drehung: [0, 0, 22], anstrich: c.platte });
  } else {
    huelle(f, [[-0.1, 0.062, 0.066, 0.004], [-0.06, 0.064, 0.068, 0.004]], c.dunkel, { fase: 0.005, zwischen: 0 });
    huelle(f, [[-0.088, 0.0665, 0.0705, 0.004], [-0.073, 0.0665, 0.0705, 0.004]], STREIFEN, { fase: 0.002, zwischen: 0 });
  }
}

function unterarm(f: Form, netz: boolean, c: Farben, s: number): void {
  huelle(f, [[-0.265, 0.033, 0.034], [-0.17, 0.041, 0.043], [-0.05, 0.047, 0.05], [0.0, 0.045, 0.047]], c.stoff, { kappe: [0.01, 0.035] });
  if (netz || s > 0) huelle(f, [[-0.215, 0.042, 0.045, s * 0.004, 0, 2.6], [-0.06, 0.052, 0.056, s * 0.004, 0, 2.6]], c.platte, { fase: 0.007, zwischen: 0 });
  else {
    for (const y of [-0.08, -0.13, -0.18]) f.ring(0.046, 0.009, { achse: 'y', ort: [0, y, 0], anstrich: c.dunkel, segmente: 14, wulst: 6 });
    f.rohr(kurve([[-0.05, -0.05, 0.02], [-0.056, -0.12, 0.012], [-0.048, -0.2, 0.0]], 4), 0.007, 6, { anstrich: KUPFER });
  }
}

function oberschenkel(f: Form, netz: boolean, c: Farben, s: number): void {
  huelle(f, [[-0.455, 0.058, 0.062], [-0.3, 0.071, 0.076], [-0.12, 0.084, 0.09], [0.02, 0.086, 0.094]], c.stoff, { kappe: [0.03, 0.05] });
  if (netz || s < 0) huelle(f, [[-0.34, 0.056, 0.05, s * 0.018, 0.036, 2.8], [-0.12, 0.066, 0.058, s * 0.02, 0.042, 2.8]], c.platte, { fase: 0.012, zwischen: 0 });
  else {
    f.quader(0.045, 0.14, 0.09, 0.012, { ort: [0.088, -0.19, 0], anstrich: c.dunkel });
    for (const y of [-0.13, -0.25]) huelle(f, [[y - 0.011, 0.083, 0.088], [y + 0.011, 0.084, 0.089]], GUMMI, { fase: 0.003, zwischen: 0 });
  }
}

function unterschenkel(f: Form, netz: boolean, c: Farben, s: number): void {
  huelle(f, [[-0.45, 0.046, 0.052], [-0.3, 0.056, 0.064, 0, -0.008], [-0.14, 0.062, 0.072, 0, -0.012], [0.0, 0.058, 0.062]], c.stoff, { kappe: [0.01, 0.045] });
  // Knieschale
  huelle(f, [[-0.075, 0.046, 0.036, 0, 0.042, 2.8], [0.0, 0.055, 0.044, 0, 0.042, 2.8], [0.055, 0.044, 0.034, 0, 0.04, 2.8]], c.platte, { fase: 0.012 });
  // Schienbeinplatte mit Leuchtstreifen ringsum
  huelle(f, [[-0.38, 0.045, 0.042, 0, 0.028, 2.8], [-0.11, 0.056, 0.05, 0, 0.032, 2.8]], netz || s > 0 ? c.platte : c.dunkel, { fase: 0.01, zwischen: 0 });
  const y = netz ? -0.2 : s > 0 ? -0.17 : -0.25;
  huelle(f, [[y - 0.009, 0.0665, 0.08, 0, 0.006, 2.4], [y + 0.009, 0.0675, 0.082, 0, 0.006, 2.4]], STREIFEN, { fase: 0.002, zwischen: 0 });
  if (!netz) f.rohr(kurve([[s * 0.06, -0.06, 0.02], [s * 0.074, -0.16, 0.026], [s * 0.062, -0.3, 0.03]], 5), 0.007, 6, { anstrich: s > 0 ? KUPFER : GUMMI });
}

function fuss(f: Form, c: Farben): void {
  const sohle: Punkt2[] = rund([[-0.085, -0.09], [0.13, -0.09], [0.178, -0.078], [0.178, -0.056], [0.08, -0.05], [-0.085, -0.052]], 0.008, 3);
  f.gruppe(() => {
    f.skaliere(1.14, 1, 1.1);
    f.prisma(sohle, 0.098, { achse: 'x', fase: 0.008, anstrich: GUMMI });
  const schaft: Punkt2[] = rund([[-0.07, -0.056], [0.165, -0.056], [0.165, -0.03], [0.12, -0.006], [0.06, 0.018], [0.05, 0.075], [-0.058, 0.075], [-0.076, 0.0]], [0, 0.01, 0.018, 0.04, 0.03, 0.012, 0.012, 0.03], 4);
  f.prisma(schaft, 0.088, { achse: 'x', fase: 0.02, stufen: 3, anstrich: c.dunkel });
  f.prisma(rund([[0.085, -0.05], [0.172, -0.05], [0.17, -0.03], [0.13, -0.006], [0.09, 0.006]], 0.007, 3), 0.092, { achse: 'x', fase: 0.012, stufen: 2, anstrich: c.platte });
  });
}

export function baueFigur(team: 1 | 2): Record<FigurTeil, Form> {
  const netz = team === 2;
  const c = netz ? NETZWACHT : NULLPHASE;
  const neu = (bau: (f: Form) => void): Form => {
    const f = new Form(0.0016);
    bau(f);
    return f;
  };
  return {
    kopf: neu((f) => kopf(f, netz, c)),
    brust: neu((f) => brust(f, netz, c)),
    becken: neu((f) => becken(f, netz, c)),
    oberarmL: neu((f) => oberarm(f, netz, c, -1)),
    oberarmR: neu((f) => oberarm(f, netz, c, 1)),
    unterarmL: neu((f) => unterarm(f, netz, c, -1)),
    unterarmR: neu((f) => unterarm(f, netz, c, 1)),
    handL: neu((f) => stuetzhand(f)),
    handR: neu((f) => faust(f, 1, true)),
    oberschenkelL: neu((f) => oberschenkel(f, netz, c, -1)),
    oberschenkelR: neu((f) => oberschenkel(f, netz, c, 1)),
    unterschenkelL: neu((f) => unterschenkel(f, netz, c, -1)),
    unterschenkelR: neu((f) => unterschenkel(f, netz, c, 1)),
    fussL: neu((f) => fuss(f, c)),
    fussR: neu((f) => fuss(f, c)),
  };
}

export type { Punkt3 };
