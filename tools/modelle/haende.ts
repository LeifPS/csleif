import { Form, kurve, oval, rund, type Anstrich, type Punkt3 } from '../form/form.ts';

const HANDSCHUH: Anstrich = { farbe: '#2b323d', rau: 0.85, metall: 0, kante: 1.35 };
const LEDER: Anstrich = { farbe: '#4a4038', rau: 0.8, metall: 0, kante: 1.3 };
const PLATTE: Anstrich = { farbe: '#8e98a3', rau: 0.45, metall: 0.35, kante: 1.25 };
export const STREIFEN: Anstrich = { farbe: '#ffffff', team: 1, leuchten: 1, rau: 0.4, kante: 1 };

/** Finger als Schlauch mit Gelenkwülsten, dazu eine Kuppe aus Leder. */
function finger(f: Form, p: readonly Punkt3[], dick: number, s: number): void {
  const pfad = kurve(p.map((q): Punkt3 => [q[0] * s, q[1], q[2]]), 5);
  f.rohr(pfad, (t) => dick * (1.04 - 0.24 * t + 0.07 * Math.max(0, Math.cos(t * Math.PI * 4))), 10, { anstrich: HANDSCHUH });
  const ende = pfad.slice(Math.floor(pfad.length * 0.72));
  if (ende.length > 1) f.rohr(ende, (t) => dick * (0.93 - 0.08 * t), 10, { anstrich: LEDER });
}

/**
 * Geschlossene Hand um einen Griff am Ursprung, wie ihn die rechte Hand hält. `s` -1 spiegelt zur linken.
 * `zeigefinger` liegt am Abzug, sonst greift er mit zu.
 */
export function faust(f: Form, s: 1 | -1, zeigefinger: boolean, weite = 0): void {
  const schraeg = (y: number): number => 0.026 * (-y / 0.1);
  const w = weite;
  // Handfläche an der Seite, Ballen hinten
  const platte = rund([[-0.042 - w, 0.008], [0.012, 0.004], [0.016, -0.03], [-0.004, -0.086], [-0.056 - w, -0.08], [-0.052 - w, -0.03]], [0.014, 0.008, 0.02, 0.012, 0.016, 0.03], 4);
  f.prisma(platte, 0.026, { achse: 'x', fase: 0.0085, stufen: 3, ort: [s * (0.031 + w), 0, 0], anstrich: HANDSCHUH });
  f.rohr(kurve([[s * (0.03 + w), -0.012, 0.03], [s * 0.014, -0.008, 0.044 + w], [s * -0.012, -0.004, 0.036 + w], [s * (-0.024 - w), -0.002, 0.018]], 5), 0.0145, 10, { anstrich: HANDSCHUH });
  // Rückenplatte mit Teamstreifen
  f.prisma(rund([[-0.034, -0.012], [0.002, -0.012], [0.002, -0.036], [-0.012, -0.064], [-0.042, -0.06], [-0.04, -0.034]], 0.007, 3), 0.007, { achse: 'x', fase: 0.002, ort: [s * (0.0445 + w), 0, 0], anstrich: PLATTE });
  f.quader(0.004, 0.0065, 0.026, 0.001, { ort: [s * (0.0485 + w), -0.036, 0.021], drehung: [16, 0, 0], anstrich: STREIFEN });
  // Drei oder vier Finger um den Griff
  const reihen = zeigefinger ? [-0.031, -0.052, -0.071] : [-0.012, -0.031, -0.051, -0.069];
  reihen.forEach((y, i) => {
    const z = schraeg(y);
    const d = 0.0108 - (i === reihen.length - 1 ? 0.0016 : 0);
    finger(f, [[0.034 + w, y + 0.002, z + 0.002], [0.036 + w, y, z - 0.026 - w], [0.02 + w, y - 0.001, z - 0.043 - w], [-0.006, y - 0.001, z - 0.043 - w], [-0.024 - w, y, z - 0.03 - w], [-0.027 - w, y, z - 0.01]], d, s);
    f.quader(0.008, 0.017, 0.018, 0.0028, { ort: [s * (0.043 + w), y + 0.001, z - 0.018 - w], anstrich: PLATTE });
  });
  if (zeigefinger) finger(f, [[0.034, -0.012, 0.004], [0.033, -0.008, -0.022], [0.026, -0.009, -0.04], [0.01, -0.011, -0.046], [0.0, -0.012, -0.044]], 0.0098, s);
  finger(f, [[-0.022 - w, -0.002, 0.024], [-0.028 - w, 0.001, 0.004], [-0.027 - w, 0.0, -0.02], [-0.022 - w, -0.004, -0.036]], 0.0108, s);
  // Manschette
  f.huelle([{ bei: 0.03, umriss: oval(0.03, 0.034, 20) }, { bei: 0.05, umriss: oval(0.034, 0.037, 20) }, { bei: 0.062, umriss: oval(0.035, 0.038, 20) }], { achse: 'z', ort: [s * (0.026 + w), -0.044, 0], drehung: [-14, 0, 0], kappe: [0.001, 0.026], anstrich: LEDER });
}

/** Linke Hand, flach unter dem Vorderschaft. Ursprung ist die Auflage oben auf der Handfläche. */
export function stuetzhand(f: Form): void {
  f.prisma(rund([[-0.034, -0.052], [0.036, -0.05], [0.036, 0.036], [0.02, 0.046], [-0.024, 0.046], [-0.036, 0.03]], 0.014, 4), 0.027, { achse: '-y', von: 0.002, fase: 0.009, stufen: 3, anstrich: HANDSCHUH });
  f.prisma(rund([[-0.026, -0.034], [0.026, -0.034], [0.026, 0.02], [-0.026, 0.02]], 0.008, 3), 0.006, { achse: '-y', von: 0.0265, fase: 0.002, anstrich: PLATTE });
  f.quader(0.008, 0.004, 0.04, 0.001, { ort: [0, -0.0325, 0.006], anstrich: STREIFEN });
  // Vier Finger kommen rechts hoch, der Daumen links
  for (let i = 0; i < 4; i++) {
    const z = -0.034 + i * 0.0215;
    finger(f, [[0.022, -0.017, z], [0.042, -0.012, z], [0.0465, 0.006, z - 0.001], [0.039, 0.023, z - 0.002], [0.027, 0.032, z - 0.003]], 0.0108 - (i === 3 ? 0.0014 : 0), 1);
    f.quader(0.016, 0.008, 0.017, 0.0026, { ort: [0.033, -0.0255, z], drehung: [0, 0, 18], anstrich: PLATTE });
  }
  finger(f, [[-0.024, -0.016, 0.022], [-0.041, -0.007, 0.008], [-0.042, 0.011, -0.01], [-0.034, 0.022, -0.026]], 0.0118, 1);
  f.huelle([{ bei: 0.04, umriss: oval(0.033, 0.024, 20) }, { bei: 0.06, umriss: oval(0.036, 0.031, 20) }, { bei: 0.078, umriss: oval(0.036, 0.034, 20) }], { achse: 'z', ort: [0, -0.019, 0], drehung: [12, 0, 0], kappe: [0.001, 0.026], anstrich: LEDER });
}

/** Unterarm für die eigene Sicht: vom Handgelenk am Ursprung nach +z zum Ellbogen. */
export function unterarm(f: Form): void {
  const stoff: Anstrich = { farbe: '#39455a', rau: 0.9, metall: 0, kante: 1.2 };
  f.huelle([{ bei: 0.0, umriss: oval(0.037, 0.039, 22) }, { bei: 0.05, umriss: oval(0.039, 0.041, 22) }, { bei: 0.16, umriss: oval(0.047, 0.05, 22) }, { bei: 0.3, umriss: oval(0.052, 0.056, 22) }], { achse: 'z', zwischen: 2, kappe: [0.024, 0.01], anstrich: stoff });
  for (const z of [0.012, 0.03]) f.ring(0.039, 0.0055, { achse: 'z', ort: [0, 0, z], anstrich: { farbe: '#23272e', rau: 0.9 } });
  // Schale mit Leuchtstreifen auf der Oberseite
  f.huelle(
    [
      { bei: 0.055, umriss: rund([[-0.03, 0.02], [0.03, 0.02], [0.036, 0.034], [0.024, 0.047], [-0.024, 0.047], [-0.036, 0.034]], 0.006, 3) },
      { bei: 0.2, umriss: rund([[-0.036, 0.024], [0.036, 0.024], [0.045, 0.042], [0.03, 0.06], [-0.03, 0.06], [-0.045, 0.042]], 0.006, 3) },
    ],
    { achse: 'z', fase: 0.004, anstrich: PLATTE },
  );
  f.quader(0.009, 0.004, 0.11, 0.0012, { ort: [0, 0.0545, 0.128], drehung: [-5.1, 0, 0], anstrich: STREIFEN });
}

export const baueHand = (art: 'griffR' | 'faustL' | 'stuetzL' | 'unterarm', fein: boolean): Form => {
  const f = new Form(fein ? 0.00018 : 0.0012);
  if (art === 'griffR') faust(f, 1, true);
  else if (art === 'faustL') faust(f, -1, false, 0.007);
  else if (art === 'stuetzL') stuetzhand(f);
  else unterarm(f);
  return f;
};
