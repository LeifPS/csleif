/** Grundriss einer Karte, wie ihn `tools/plan.ts` für die Minikarte ablegt. */
export interface Plan {
  /** Linke obere Ecke und Größe in Metern, Norden (-z) ist oben. */
  x: number;
  z: number;
  b: number;
  t: number;
  /** Von unten nach oben. `bis` ist die größte Fußhöhe im Stockwerk, der Pfad zählt in Dezimetern ab der Ecke. */
  stockwerke: { bis: number; d: string }[];
}
