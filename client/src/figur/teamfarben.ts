/** Teamfarben linear: Nullphase magenta, Netzwacht türkis. Alles, was in Teamfarbe leuchtet, fragt hier. */
export type Farbe3 = readonly [number, number, number];

const FARBEN: Record<number, Farbe3> = {
  0: [0.6, 0.6, 0.6],
  1: [1, 0.028, 0.287],
  2: [0.014, 0.745, 0.624],
};

export const teamLicht = (team: number): Farbe3 => FARBEN[team] ?? FARBEN[0]!;
