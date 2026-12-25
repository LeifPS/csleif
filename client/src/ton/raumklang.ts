import { luftGrenze, pegelIn, type Hoerweite } from './reichweiten.ts';

/** Wie eine Quelle am Ohr ankommt. Frequenz in Hz, Regale in dB. */
export interface Klangbild {
  pegel: number;
  hall: number;
  /** Tiefpass für Luft und Wände. */
  grenze: number;
  /** Regale unter 300 Hz und über 2,8 kHz, sie machen das Stockwerk hörbar. */
  unten: number;
  oben: number;
}

/** Ganz verdeckt: so viel leiser (dB) und so dumpf (Hz). Schritte hinter der Wand müssen hörbar bleiben. */
const WAND_PEGEL = -8;
const WAND_GRENZE = 1300;

/** Bis zu dieser Höhe über oder unter dem Ohr (m) gilt eine Quelle als gleiches Stockwerk, ein Stockwerk weiter wirkt alles. */
const EBENE = 1.2;
const STOCKWERK = 3.2;

const stufe = (hoehe: number): number => {
  const x = Math.min(1, Math.max(0, (hoehe - EBENE) / (STOCKWERK - EBENE)));
  return x * x * (3 - 2 * x);
};

/** `hoehe` ist die Höhe der Quelle über dem Ohr in m, bei Füßen auf Ohrhöhe umgerechnet. `verdeckung` 0..1. */
export function klangbild(h: Hoerweite, weit: number, hoehe: number, verdeckung: number): Klangbild {
  const p = pegelIn(h, weit);
  const v = Math.min(1, Math.max(0, verdeckung));
  const oben = stufe(hoehe);
  const unten = stufe(-hoehe);
  const wand = 20000 * (WAND_GRENZE / 20000) ** v;
  return {
    pegel: p * 10 ** ((WAND_PEGEL * v) / 20),
    // Der Raum antwortet auch auf ferne Quellen: Mit der Entfernung wächst der Hallanteil.
    hall: p ** 0.7 * (1 - 0.4 * v),
    grenze: Math.min(20000, Math.min(luftGrenze(weit), wand) * (1 + 0.9 * oben) * (1 - 0.4 * unten)),
    unten: 6 * unten - 12 * oben,
    oben: 7 * oben - 11 * unten,
  };
}
