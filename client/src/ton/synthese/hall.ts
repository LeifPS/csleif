import { RATE, TAU, filter, rauschen, zufallFuer, type Klang, type Puffer } from './grund.ts';

interface Raumform {
  /** Innenmaß in m: Breite, Höhe, Länge. */
  mass: readonly [number, number, number];
  /** Anteil des Schalls, den Seitenwände, Boden und Decke, Stirnseiten zurückwerfen. 0 heißt offen. */
  wirft: readonly [number, number, number, number, number];
  /** Nachhallzeit (-60 dB) in s für 125, 500, 2000 und 8000 Hz. */
  nachhall: readonly [number, number, number, number];
  /** s bis der dichte Nachhall einsetzt, und seine Energie gegen die frühen Rückwürfe. */
  ab: number;
  dicht: number;
}

/** Länge der Antworten in s ergibt sich aus der längsten Nachhallzeit. */
export const RAEUME: Record<string, Raumform> = {
  // Offene Fläche in der Stadt: nur ferne Fassaden antworten, spät und dumpf.
  frei: { mass: [46, 60, 70], wirft: [0.32, 0.32, 0, 0, 0.26], nachhall: [1.5, 1.2, 0.8, 0.35], ab: 0.09, dicht: 0.9 },
  // Zwischen zwei Mauern: Flatterecho quer, nach oben und zu den Enden offen.
  gasse: { mass: [4.2, 40, 60], wirft: [0.8, 0.8, 0.7, 0, 0.2], nachhall: [1, 0.9, 0.7, 0.4], ab: 0.03, dicht: 0.6 },
  // Kleiner Betonraum: dicht und kurz.
  raum: { mass: [5.2, 2.9, 6.6], wirft: [0.74, 0.74, 0.7, 0.72, 0.74], nachhall: [0.55, 0.5, 0.42, 0.28], ab: 0.012, dicht: 1.6 },
  // Turbinenhalle: späte erste Rückwürfe, langer heller Schweif.
  halle: { mass: [24, 14, 52], wirft: [0.8, 0.8, 0.8, 0.72, 0.8], nachhall: [2.6, 2.4, 1.8, 0.9], ab: 0.035, dicht: 2.2 },
  // Wartungsgang: enge Röhre, färbt stark und trägt weit.
  gang: { mass: [2, 2.4, 34], wirft: [0.86, 0.86, 0.84, 0.86, 0.5], nachhall: [1.2, 1.15, 0.9, 0.45], ab: 0.014, dicht: 1.1 },
};

const SCHALL = 343;

/** Frühe Rückwürfe über Spiegelquellen: Quelle und Ohr sitzen leicht außermittig in einem Quader. */
function spiegel(l: Puffer, r: Puffer, f: Raumform): void {
  const [bx, by, bz] = f.mass;
  const quelle = [bx * 0.38, Math.min(1.5, by * 0.5), bz * 0.42];
  const ohr = [bx * 0.55, Math.min(1.6, by * 0.55), bz * 0.52];
  const direkt = Math.hypot(quelle[0]! - ohr[0]!, quelle[1]! - ohr[1]!, quelle[2]! - ohr[2]!);
  const [wl, wr, boden, decke, stirn] = f.wirft;
  const N = 7;
  for (let i = -N; i <= N; i++) {
    for (let j = -4; j <= 4; j++) {
      for (let k = -4; k <= 4; k++) {
        if (i === 0 && j === 0 && k === 0) continue;
        const x = (i % 2 === 0 ? i * bx + quelle[0]! : (i + 1) * bx - quelle[0]!) - ohr[0]!;
        const y = (j % 2 === 0 ? j * by + quelle[1]! : (j + 1) * by - quelle[1]!) - ohr[1]!;
        const z = (k % 2 === 0 ? k * bz + quelle[2]! : (k + 1) * bz - quelle[2]!) - ohr[2]!;
        const links = Math.abs(Math.floor(i / 2));
        const unten = Math.abs(Math.floor(j / 2));
        const dreh = wl ** links * wr ** (Math.abs(i) - Math.min(links, Math.abs(i))) * boden ** unten * decke ** (Math.abs(j) - Math.min(unten, Math.abs(j))) * stirn ** Math.abs(k);
        if (dreh < 0.004) continue;
        const weg = Math.hypot(x, y, z);
        const n = ((weg - direkt) / SCHALL) * RATE;
        const a = dreh * (direkt / weg);
        const seite = x / weg;
        // Ohrabstand: 0,3 ms Laufzeitunterschied und Pegelunterschied je Seite.
        const versatz = seite * 0.0003 * RATE * 0.5;
        tupfe(l, n + versatz, a * Math.sqrt(0.5 - 0.42 * seite));
        tupfe(r, n - versatz, a * Math.sqrt(0.5 + 0.42 * seite));
      }
    }
  }
}

/** Setzt einen Impuls zwischen zwei Abtastwerte. */
function tupfe(d: Puffer, ort: number, a: number): void {
  const i = Math.floor(ort);
  if (i < 0 || i + 1 >= d.length) return;
  d[i]! += a * (1 - (ort - i));
  d[i + 1]! += a * (ort - i);
}

const energie = (d: Puffer): number => d.reduce((s, x) => s + x * x, 0);

/** Impulsantwort eines Raums in Stereo, ohne den Direktschall. Die Energie ist auf 1 gebracht. */
export function raumantwort(art: string): Klang {
  const f = RAEUME[art]!;
  const n = Math.round(Math.max(...f.nachhall) * 0.95 * RATE);
  const frueh = [new Float32Array(n), new Float32Array(n)] as const;
  spiegel(frueh[0], frueh[1], f);
  const kanaele = frueh.map((fr, seite) => {
    // Vier Bänder mit eigener Nachhallzeit: Höhen verklingen zuerst.
    const z = zufallFuer(`hall/${art}/${seite}`);
    const spaet = rauschen(n, z);
    const grenzen = [250, 1000, 4000].map((hz) => 1 - Math.exp((-TAU * hz) / RATE));
    const abfall = f.nachhall.map((t) => Math.exp(-6.91 / (t * RATE)));
    const huelle = [1, 1, 1, 1];
    const tief = [0, 0, 0];
    let fruehTief = 0;
    const start = f.ab * RATE;
    for (let i = 0; i < n; i++) {
      let x = spaet[i]!;
      let y = 0;
      for (let b = 2; b >= 0; b--) {
        tief[b]! += grenzen[b]! * (x - tief[b]!);
        y += (x - tief[b]!) * huelle[b + 1]!;
        x = tief[b]!;
      }
      y += x * huelle[0]!;
      for (let b = 0; b < 4; b++) huelle[b]! *= abfall[b]!;
      const an = i < start ? (i / start) ** 2 : 1;
      spaet[i] = y * an;
      // Mauern schlucken Höhen: frühe Rückwürfe mit sanftem Tiefpass.
      fruehTief += 0.55 * (fr[i]! - fruehTief);
      fr[i] = fruehTief;
    }
    const g = Math.sqrt((f.dicht * energie(fr)) / energie(spaet));
    for (let i = 0; i < n; i++) spaet[i] = (fr[i]! + spaet[i]! * g) * Math.min(1, (n - i) / (0.1 * RATE));
    // Luft und Putz nehmen Höhen; unter 110 Hz bleibt es trocken, damit Schüsse nicht verschmieren.
    filter(spaet, RATE, 'hochregal', 2600, 0.6, -11);
    return filter(spaet, RATE, 'hoch', 110, 0.6);
  });
  const g = Math.sqrt(2 / (energie(kanaele[0]!) + energie(kanaele[1]!)));
  for (const d of kanaele) for (let i = 0; i < n; i++) d[i]! *= g;
  return { rate: RATE, kanaele };
}
