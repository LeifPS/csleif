import { TEAM_NETZWACHT, TEAM_NULLPHASE } from '../sim/spieler.ts';
import { Bau, MASKE_GITTER } from './bau.ts';
import type { Karte } from './karte.ts';

/** Höhen der drei Ebenen: Tal, Stollen in der Mauer, Krone. */
const T = 0;
const M = 4;
const K = 8;
/** Unterkante aller massiven Teile. */
const U = -1;
/** Decke der Räume in der Mauer. */
const D = 7.4;

/**
 * Talsperre. Die Nullphase kommt von Westen (-x), die Netzwacht steht im Osten. Norden (-z) ist der Stausee.
 * Oben läuft die offene Krone zur Schaltwarte (B), in der Mauer liegen Stollen und Pumpenraum, unten im Tal
 * Umspannplatz und Turbinenhalle (A). Skizze und Laufzeiten: docs/karten/talsperre.md.
 */
export function baueTalsperre(): Karte {
  const b = new Bau();

  // ---------- Bauhof: Start der Nullphase ----------
  b.quader(-66, U, -8, -50, M, 12, 'beton_dunkel', { oben: 'asphalt' });
  b.quader(-66.6, U, -20.5, -66, K + 3, 36, 'beton_dunkel');
  b.quader(-66, U, -20.5, -58, K + 3, -8, 'beton_dunkel');
  b.quader(-58, U, -16, -56, K + 3, -8, 'beton_dunkel');
  b.quader(-52, U, -16, -50, K + 1.1, -8, 'beton_dunkel');
  // Auffahrt zur Krone
  b.rampe(-56, -16, -52, -8, M, K, '-z', 'beton', { boden: U, oben: 'asphalt' });
  b.quader(-58, U, -20, -50, K, -16, 'beton', { oben: 'asphalt' });
  // Abfahrt ins Tal
  b.rampe(-63, 12, -57, 23, T, M, '-z', 'beton', { boden: U, oben: 'asphalt' });
  b.quader(-66, U, 12, -63, M + 3, 23, 'beton_dunkel');
  b.quader(-57, U, 12, -48, D + 0.2, 23, 'beton_dunkel');
  // Brüstung über der Abfahrt
  b.quader(-57, M, 11.6, -50, M + 1.1, 12, 'beton');
  // Bauwagen und Material als Deckung am Start
  b.quader(-54.6, M, 5.5, -51.6, M + 2.7, 11, 'blech_orange');
  b.quader(-65.8, M, -7.8, -60.2, M + 2.6, -5.2, 'blech_blau');

  // ---------- Mauerkörper mit Weststollen ----------
  // Erst gerade nach Osten, dann mit einem Knick nach Süden: So reicht kein Blick durch den ganzen Stollen.
  b.quader(-50, U, -10, -14, D + 0.2, -6, 'beton_dunkel');
  b.quader(-31, U, -6, -14, D + 0.2, 4, 'beton_dunkel');
  b.quader(-50, U, -3, -34, D + 0.2, 12, 'beton_dunkel');
  b.quader(-34, U, 7, -14, D + 0.2, 12, 'beton_dunkel');
  b.quader(-50, U, -6, -31, M, -3, 'beton');
  b.quader(-34, U, -3, -31, M, 7, 'beton');
  b.quader(-31, U, 4, -14, M, 7, 'beton');
  b.quader(-50, 7, -6, -31, D + 0.2, -3, 'beton');
  b.quader(-34, 7, -3, -31, D + 0.2, 7, 'beton');
  b.quader(-31, 7, 4, -14, D + 0.2, 7, 'beton');
  // Engstellen: Portal und Schott
  b.quader(-50, M, -6, -49.6, 7, -5.6, 'warnstreifen');
  b.quader(-50, M, -3.4, -49.6, 7, -3, 'warnstreifen');
  b.quader(-14.5, M, 4, -14, 7, 4.4, 'stahl');
  b.quader(-14.5, M, 6.6, -14, 7, 7, 'stahl');
  b.quader(-14.5, 6.5, 4.4, -14, 7, 6.6, 'stahl');
  // Kabeltrommel und Kisten im Stollen
  b.quader(-33.9, M, -5.9, -32.9, M + 1.1, -4.9, 'kiste');
  b.quader(-24.5, M, 4, -23.2, M + 1.2, 5.1, 'kiste');

  // ---------- Krone ----------
  b.quader(-50, D, -20, 46, K, -10, 'beton', { oben: 'asphalt' });
  b.quader(46, D, -20, 52, K, -16, 'beton', { oben: 'asphalt' });
  b.quader(-14, U, -20, 46, D, -10, 'beton_dunkel');
  b.quader(-50, U, -20, -14, D, -10, 'beton_dunkel');
  b.quader(46, U, -20, 52, D, -16, 'beton_dunkel');
  // Brüstungen: See im Norden, Hang im Süden
  b.quader(-58, U, -20.5, 52, K + 1.1, -20, 'beton', { oben: 'beton_hell' });
  b.quader(-52, K, -10.4, -14.3, K + 1.1, -10, 'beton', { oben: 'beton_hell' });
  b.quader(-52, K, -16, -51.6, K + 1.1, -10, 'beton', { oben: 'beton_hell' });
  // Betonleitwände und Baumaterial auf der Westkrone
  b.quader(-42, K, -14.6, -39, K + 1.1, -14, 'beton_hell');
  b.quader(-33, K, -19.4, -30.4, K + 2.6, -16.8, 'blech_blau');
  b.quader(-24, K, -13.2, -21, K + 1.1, -12.6, 'beton_hell');

  // Schützenhaus: Das Hubwerk der Schleusentore versperrt den Blick, die Türen liegen versetzt.
  b.wand(-14, -20, -14, -2, K, K + 6, 0.3, 'beton', [{ ab: 1.4, breite: 2, unten: K, oben: K + 2.4 }]);
  b.wand(-8, -20, -8, -2, K, K + 6, 0.3, 'beton', [{ ab: 6.6, breite: 2, unten: K, oben: K + 2.4 }]);
  b.quader(-14.15, K, -2, -7.85, K + 6, -1.7, 'beton');
  b.quader(-14.15, K + 1.1, -20.4, -7.85, K + 6, -20, 'beton');
  b.quader(-14.3, K + 6, -20.6, -7.7, K + 6.4, -1.7, 'beton_dunkel');
  b.quader(-12.6, K, -17.2, -9.4, K + 2.1, -14.4, 'stahl_dunkel', { ton: 1.1 });
  b.walze('x', -15.8, K + 2.5, 0.6, -12.4, -9.6, 'stahl', 14);

  // ---------- Kronenplatz über dem Pumpenraum ----------
  b.quader(-11.4, D, -10, 2, K, 8, 'beton', { oben: 'asphalt' });
  b.quader(-14, D, -2, -11.4, K, 8, 'beton');
  b.quader(-14, D, -10, -13.6, K, -2, 'beton');
  b.quader(2, D, -10, 14, K, -1, 'beton', { oben: 'asphalt' });
  b.quader(-7.85, K, -1.4, 14, K + 4, -1, 'beton');
  // Fuß des Portalkrans und Lüftertürme
  b.quader(-1.2, K, -19.6, 0.6, K + 3.2, -17.8, 'blech_orange');
  b.quader(-1.2, K, -13.2, 0.6, K + 3.2, -11.4, 'blech_orange');
  b.quader(-1, K + 3.2, -19.4, 0.4, K + 4, -11.6, 'blech_orange', { maske: MASKE_GITTER });
  b.quader(6, K, -8, 8.4, K + 1.3, -5.6, 'blech');
  b.quader(9, K, -15.6, 12, K + 1.1, -15, 'beton_hell');
  b.quader(18, K, -19.4, 20.6, K + 2.6, -17, 'blech_blau');
  b.quader(32, K, -14.6, 35, K + 1.1, -14, 'beton_hell');

  // ---------- Schaltwarte: Knoten B ----------
  const HB = K + 4;
  b.quader(14, D, -10, 34, K, 3.4, 'beton', { oben: 'fliese' });
  b.quader(14, D, 3.4, 24.8, K, 6, 'beton', { oben: 'fliese' });
  b.quader(31.8, D, 3.4, 34, K, 6, 'beton', { oben: 'fliese' });
  b.wand(14, -10, 14, 6, K, HB, 0.3, 'beton', [{ ab: 3.6, breite: 1.8, unten: K, oben: K + 2.4 }]);
  b.wand(14, -10, 34, -10, K, HB, 0.3, 'beton', [
    { ab: 2, breite: 4.4, unten: K + 1.1, oben: K + 2.6 },
    { ab: 10.4, breite: 2.6, unten: K, oben: K + 2.6 },
  ]);
  b.glas(16.15, K + 1.1, -10.03, 20.25, K + 2.6, -9.97);
  b.wand(34, -10, 34, 6, K, HB, 0.3, 'beton', [{ ab: 5, breite: 1.8, unten: K, oben: K + 2.4 }]);
  b.wand(14, 6, 34, 6, K, HB, 0.3, 'beton', [{ ab: 2, breite: 2.4, unten: K, oben: K + 2.6 }]);
  b.quader(13.7, HB, -10.3, 34.3, HB + 0.4, 12, 'beton_dunkel');
  // Geländer um die Treppe
  b.quader(24.8, K, 3.2, 31.8, K + 1.05, 3.4, 'stahl');
  b.quader(31.8, K, 3.2, 32, K + 1.05, 5.85, 'stahl');
  // Schaltschränke und Pulte: Deckung um den Knoten
  b.quader(18, K, -7.6, 18.8, K + 2.2, -4.2, 'blech');
  b.quader(24.6, K, -5.4, 27.8, K + 1.1, -4.4, 'blech_blau', { oben: 'stahl' });
  b.quader(19.4, K, 1.4, 23.6, K + 1.1, 2.4, 'blech_blau', { oben: 'stahl' });
  b.quader(28.6, K, -1.6, 29.4, K + 2.2, 1.8, 'blech');
  // Leitstand mit Fenster zur Halle
  b.quader(14, D, 6, 24, K, 12, 'beton', { oben: 'fliese' });
  b.quader(13.85, K, 6, 14.15, HB, 12, 'beton');
  b.quader(24, K, 6.15, 24.3, HB, 12, 'beton');
  b.quader(16.4, K, 10, 20.8, K + 1, 10.8, 'blech_blau', { oben: 'stahl' });

  // ---------- Pumpenraum ----------
  b.quader(-14, U, -10, 2, M, 8, 'beton_dunkel', { oben: 'estrich' });
  b.treppe(-13.6, -10, -11.4, -2, M, K, '-z', 'beton', { boden: M });
  b.quader(-11.4, M, -10, -11.15, D, -4.2, 'gips');
  b.quader(-11.4, K, -10, -11.2, K + 1.05, -2, 'stahl');
  // Pumpen
  for (const [x, z] of [
    [-7.4, -6.6],
    [-7.4, -0.6],
    [-1.4, -1.6],
  ] as const) {
    b.zylinder(x, z, 1.35, M, M + 0.5, 'beton_hell', 16);
    b.zylinder(x, z, 0.95, M + 0.5, M + 2.5, 'blech_blau', 16);
  }
  b.quader(-1.4, M, 3.6, 0, M + 1.1, 5, 'kiste');

  // ---------- Kabelgang ----------
  b.quader(2, U, -8, 14, M, -5.4, 'beton_dunkel', { oben: 'gitter' });
  b.quader(2, U, -10, 14, D, -8, 'beton_dunkel');
  b.quader(2, U, -5.4, 14, D, -1, 'beton_dunkel');
  b.quader(2, U, -1, 14, K, 12, 'beton_dunkel');
  b.quader(6, M, -8, 6.3, M + 2.6, -7, 'blech');
  b.quader(9.4, M, -6.4, 9.7, M + 2.6, -5.4, 'blech');

  // ---------- Übergang vom Pumpenraum zur Halle ----------
  b.quader(-14, U, 8, -5, K, 12, 'beton_dunkel');
  b.quader(-3, U, 8, 2, K, 12, 'beton_dunkel');
  b.quader(-5, U, 8, -3, M, 12, 'beton');
  b.quader(-5, 6.6, 8, -3, K, 12, 'beton');

  // ---------- Kabelkeller unter der Schaltwarte ----------
  b.quader(14, U, -10, 34, M, 6, 'beton_dunkel', { oben: 'estrich' });
  b.treppe(24.8, 3.4, 31.8, 6, M, K, '-x', 'beton', { boden: M });
  b.quader(33, M, -10, 34, D, 0.4, 'beton');
  b.quader(33, M, 2.8, 34, D, 6, 'beton');
  b.quader(33, M + 2.5, 0.4, 34, D, 2.8, 'beton');
  b.quader(27, M, -10, 27.2, D, -4, 'gips');
  b.quader(24.8, M, 3.2, 31, D, 3.4, 'gips');
  b.quader(18, M, -5, 19, M + 2.4, -1.4, 'blech');
  b.quader(23, M, -8.6, 26.6, M + 2.4, -7.8, 'blech');
  b.quader(22.6, M, -1.4, 26, M + 1.1, -0.4, 'kiste');
  b.quader(14.2, M, 1.8, 17, M + 1.2, 3, 'kiste');

  // ---------- Steigschacht vom Kabelkeller zur Halle ----------
  b.quader(14, U, 6, 18.4, D, 12, 'beton_dunkel');
  b.quader(21.4, U, 6, 24, D, 12, 'beton_dunkel');
  b.quader(24, U, 6, 34, K, 12, 'beton_dunkel');
  b.quader(18.4, U, 6, 21.4, M, 12, 'beton');
  b.quader(18.4, 6.8, 6, 21.4, D, 12, 'beton');
  b.quader(18.4, M, 8.4, 19.1, 6.8, 9, 'stahl');

  // ---------- Ostgang ----------
  // Mit Knick, damit niemand vom Ostwerk aus in den Kabelkeller zielen kann.
  b.quader(34, U, -10, 46, D, 0.2, 'beton_dunkel');
  b.quader(40.4, U, 0.2, 46, D, 5.4, 'beton_dunkel');
  b.quader(34, U, 3, 37.4, D, 10, 'beton_dunkel');
  b.quader(37.4, U, 8.2, 46, D, 10, 'beton_dunkel');
  b.quader(37.4, U, 5.4, 46, M, 8.2, 'beton');
  b.quader(37.4, U, 3, 40.4, M, 5.4, 'beton');
  b.quader(34, U, 0.2, 40.4, M, 3, 'beton');
  b.quader(37.4, 6.9, 5.4, 46, D, 8.2, 'beton');
  b.quader(37.4, 6.9, 3, 40.4, D, 5.4, 'beton');
  b.quader(34, 6.9, 0.2, 40.4, D, 3, 'beton');
  b.quader(37.4, M, 0.2, 38.6, M + 1.1, 1.4, 'kiste');

  // ---------- Ostterrasse ----------
  b.quader(34, D, -10, 46, K, -2, 'beton', { oben: 'asphalt' });
  b.quader(34.15, K, -2.3, 46, K + 3.4, -2, 'beton');
  b.quader(46, K, -16, 46.3, K + 3.4, -2, 'beton');
  b.quader(39, K, -8.4, 41.4, K + 1.3, -6, 'blech');

  // ---------- Ostwerk: Start der Netzwacht ----------
  b.quader(46, U, -8, 60, M, 10, 'beton_dunkel', { oben: 'asphalt' });
  b.quader(46, D, -8, 46.3, K, -2, 'beton');
  b.quader(60, U, -20.5, 60.6, K + 3, 18, 'beton_dunkel');
  b.quader(52, U, -20.5, 60, K + 3, -8, 'beton_dunkel');
  b.quader(46.3, U, -16, 47, K + 3.4, -8, 'beton_dunkel');
  b.quader(51, U, -16, 52, K + 1.1, -8, 'beton_dunkel');
  b.treppe(47, -16, 51, -8, M, K, '-z', 'beton', { boden: M - 0.1 });
  b.quader(47, U, -16, 51, M - 0.1, -8, 'beton_dunkel');
  b.quader(52, U, -8, 52.01, M, -7.99, 'beton');
  b.quader(52, M, 5.4, 55.4, M + 2.5, 9.4, 'blech_blau');
  b.quader(46, D, -2, 46.3, K + 3.4, 10, 'beton');
  b.quader(46, U, 10, 47, K + 3, 18, 'beton_dunkel');

  // ---------- Ostlager ----------
  b.quader(34, U, 12, 51, T, 36, 'beton_dunkel', { oben: 'estrich' });
  b.quader(47, U, 10, 51, T, 12, 'beton_dunkel');
  b.treppe(47, 10, 51, 18, T, M, '-z', 'beton', { boden: T });
  b.quader(51, U, 10, 60, K + 3, 18, 'beton_dunkel');
  b.quader(51, U, 18, 51.4, 5.4, 36.4, 'beton');
  b.quader(34, U, 36, 51.4, 5.4, 36.4, 'beton');
  b.quader(34.4, 5, 12, 47, 5.4, 36, 'beton_dunkel');
  b.quader(47, 5, 18, 51, 5.4, 36, 'beton_dunkel');
  b.quader(47, 5.4, 18, 51, K + 3, 18.4, 'beton_dunkel');
  b.quader(34, U, 10, 46, 5.4, 12, 'beton_dunkel');
  b.quader(37.4, T, 19, 38.6, 2.4, 26, 'blech');
  b.quader(42, T, 21, 43.2, 2.4, 28, 'blech');
  b.quader(45, T, 30.6, 47.4, 1.2, 33, 'kiste');
  b.quader(36, T, 32.8, 38.4, 1.2, 35.2, 'kiste');

  // ---------- Turbinenhalle: Knoten A ----------
  const HH = 13;
  b.quader(-6, U, 12, 34, T, 36, 'beton_dunkel', { oben: 'fliese_dunkel' });
  b.wand(-6.2, 12, -6.2, 36.4, T, HH, 0.4, 'beton', [
    { ab: 6.5, breite: 5, unten: T, oben: 4.2 },
    { ab: 19.6, breite: 1.6, unten: T, oben: 2.3 },
  ]);
  b.wand(34.2, 12, 34.2, 36, T, HH, 0.4, 'beton', [
    { ab: 3.6, breite: 2.2, unten: T, oben: 2.4 },
    { ab: 16.6, breite: 3, unten: T, oben: 3 },
  ]);
  b.quader(-6, T, 36, 34, HH, 36.4, 'beton');
  b.wand(-6, 11.8, 34, 11.8, K, HH, 0.4, 'beton', [{ ab: 21.2, breite: 8, unten: K + 1, oben: K + 2.8 }]);
  b.glas(15.2, K + 1, 11.77, 23.2, K + 2.8, 11.83);
  // Der Riegel lässt Blicke und Kugeln durch, aber keine Spieler.
  b.quader(15.2, K + 1.86, 11.7, 23.2, K + 1.94, 11.9, 'stahl');
  b.quader(-6.4, HH, 11.6, 34.4, HH + 0.4, 36.4, 'stahl_dunkel');
  // Galerie an der Nordwand
  b.quader(-6, M - 0.25, 12, 31.4, M, 14.8, 'stahl', { oben: 'gitter' });
  b.quader(-6, M, 14.7, -4.75, M + 1.05, 14.8, 'stahl', { maske: MASKE_GITTER });
  b.quader(-3.65, M, 14.7, 14, M + 1.05, 14.8, 'stahl', { maske: MASKE_GITTER });
  // Vor dem Steigschacht reicht das Gitter hoch: Wer schnell hinunter will, läuft ein Stück zur Seite.
  b.quader(14, M, 14.7, 26, M + 2.3, 14.8, 'gitter', { maske: MASKE_GITTER });
  b.quader(26, M, 14.7, 28.4, M + 1.05, 14.8, 'stahl', { maske: MASKE_GITTER });
  b.quader(31.3, M, 12, 31.4, M + 1.05, 14.8, 'stahl', { maske: MASKE_GITTER });
  b.treppe(28.4, 14.8, 31.4, 22, T, M, '-z', 'stahl', { boden: T, oben: 'gitter' });
  b.leiter(-4.2, 14.82, 0.9, T, M, 0, 1);
  for (const x of [2, 10, 18, 26]) b.quader(x - 0.15, T, 14.4, x + 0.15, M - 0.25, 14.7, 'stahl_dunkel');
  // Zwei Generatoren, dazwischen der Knoten
  for (const x of [4.5, 22.5]) {
    b.zylinder(x, 25, 3.7, T, 0.45, 'beton_hell', 24);
    b.zylinder(x, 25, 2.9, 0.45, 2.7, 'blech_blau', 24);
    b.zylinder(x, 25, 1.2, 2.7, 4.2, 'stahl', 16);
  }
  b.quader(11.4, T, 17.6, 13.8, 1.2, 20, 'kiste');
  b.quader(13.8, T, 17.6, 15, 2.4, 18.8, 'kiste');
  b.quader(12.2, T, 29.6, 15.4, 1.1, 30.6, 'blech_orange');
  b.quader(25.6, T, 30.8, 28.8, 2.4, 32.8, 'blech');
  // Betonleitwände auf der Ostseite: Wer den Knoten hält oder zurückholt, hat brusthohe Deckung nach Westen und zur Galerie.
  b.quader(19.6, T, 28.4, 20.2, 1.15, 31, 'beton_hell');
  b.quader(16.6, T, 33.6, 19.4, 1.15, 34.2, 'beton_hell');
  b.quader(30.4, T, 25.2, 31, 1.15, 28, 'beton_hell');
  b.quader(19.4, T, 16.4, 22.2, 1.15, 17, 'beton_hell');
  // Werkstatt an der Südwestecke
  b.wand(4, 29.6, 4, 36, T, 3.2, 0.2, 'gips', [{ ab: 4.5, breite: 1.5, unten: T, oben: 2.3 }]);
  b.wand(-6, 29.6, 4, 29.6, T, 3.2, 0.2, 'gips', [{ ab: 3.6, breite: 1.6, unten: T, oben: 2.3 }]);
  b.quader(-6, 3.2, 29.5, 4.1, 3.4, 36, 'blech');
  b.quader(-5.6, T, 35, -2, 1, 36, 'holz');

  // ---------- Umspannplatz ----------
  b.quader(-66, U, 23, -48, T, 36, 'beton_dunkel', { oben: 'asphalt' });
  b.quader(-48, U, 12, -6, T, 36, 'beton_dunkel', { oben: 'kies' });
  b.quader(-66.6, U, 36, -6.4, 4.6, 36.5, 'beton');
  // Trafohaus, Trafos und Brandwand staffeln die Sicht
  b.quader(-37, T, 12, -26, 5, 23.4, 'beton', { oben: 'beton_dunkel' });
  b.quader(-22, T, 26, -17.4, 3, 30, 'blech');
  b.quader(-22, T, 14, -17.4, 3, 18, 'blech');
  b.quader(-15.4, T, 18, -15, 4.4, 30.4, 'beton');
  b.quader(-45, T, 25.4, -42.4, 2.6, 31.4, 'blech_blau');
  b.quader(-31.6, T, 30.6, -29, 1.2, 33.2, 'kiste');
  b.quader(-11, T, 14, -8.6, 1.2, 16.4, 'kiste');
  b.quader(-11, T, 27, -9.8, 1.2, 28.2, 'kiste');

  // ---------- Landschaft ----------
  const fern = { fern: true } as const;
  b.quader(-150, 5.4, -170, 150, 6.6, -20.5, 'wasser', fern);
  b.quader(-150, U, 36.5, 150, U + 0.6, 170, 'erde', fern);
  b.quader(-150, U, -20.5, -66.6, K + 2, 170, 'erde', fern);
  b.quader(60.6, U, -20.5, 150, K + 2, 170, 'erde', fern);
  // Bergrücken rund um Stausee und Tal
  const ruecken = (x0: number, z0: number, x1: number, z1: number, tiefe: number, hoehe: number): void => {
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    const lx = x1 - x0;
    const lz = z1 - z0;
    const l = Math.sqrt(lx * lx + lz * lz);
    const qx = (-lz / l) * tiefe;
    const qz = (lx / l) * tiefe;
    b.huelle(
      [
        [x0 - qx, U, z0 - qz],
        [x1 - qx, U, z1 - qz],
        [x0 + qx, U, z0 + qz],
        [x1 + qx, U, z1 + qz],
        [mx - lx * 0.24, hoehe * 0.86, mz - lz * 0.24],
        [mx + lx * 0.1, hoehe, mz + lz * 0.1],
        [mx + lx * 0.33, hoehe * 0.6, mz + lz * 0.33],
      ],
      'erde',
      fern,
    );
  };
  ruecken(-170, -150, -40, -176, 26, 34);
  ruecken(-80, -172, 70, -166, 24, 24);
  ruecken(30, -178, 170, -140, 28, 42);
  ruecken(-160, 40, -150, -170, 34, 46);
  ruecken(150, -170, 158, 60, 34, 38);
  ruecken(-170, 60, -120, 176, 30, 36);
  ruecken(-150, 168, 10, 182, 30, 30);
  ruecken(-30, 184, 120, 164, 28, 38);
  ruecken(100, 178, 165, 40, 32, 44);

  // ---------- Unsichtbare Grenzen über Brüstungen und Mauern ----------
  b.grenze(-58, K, -20.9, 52, K + 9, -20.4);
  b.grenze(-52, K, -10.4, -14.3, K + 9, -10.05);
  b.grenze(-52.3, K, -16, -51.6, K + 9, -10);
  b.grenze(-52, M, -16, -51.6, K + 9, -8);

  // ---------- Starts, Knoten, Bereiche ----------
  const reihe = (team: number, x: number, z: number, gier: number, dx: number): void => {
    for (let i = 0; i < 8; i++) b.start(team, x + (i % 2) * dx, M, z + Math.floor(i / 2) * 1.8, gier);
  };
  reihe(TEAM_NULLPHASE, -64.9, -3, -90, 1.8);
  reihe(TEAM_NETZWACHT, 59, -5, 90, -1.8);
  b.kaufzone(TEAM_NULLPHASE, -66, M - 0.5, -8, -50, M + 4, 12);
  b.kaufzone(TEAM_NETZWACHT, 46, M - 0.5, -8, 60, M + 4, 10);
  b.knoten('A', 'Turbinenhalle', 8.4, T, 18, 18.6, 3, 32);
  b.knoten('B', 'Schaltwarte', 19, K, -4.4, 28, K + 3, 2.6);

  b.zone('Bauhof', -66, M - 0.5, -8, -50, K, 12);
  b.zone('Auffahrt', -58, M - 0.5, -20, -50, K + 4, -8);
  b.zone('Westkrone', -50, K - 0.5, -20, -14, K + 6, -10);
  b.zone('Schützenhaus', -14, K - 0.5, -20, -8, K + 4, -1.7);
  b.zone('Kronenplatz', -8, K - 0.5, -10, 14, K + 6, -1);
  b.zone('Krone', -8, K - 0.5, -20, 34, K + 6, -10);
  b.zone('Ostkrone', 34, K - 0.5, -20, 52, K + 6, -2);
  b.zone('Leitstand', 14, K - 0.5, 6, 24, HB, 12);
  b.zone('Schaltwarte', 14, K - 0.5, -10, 34, HB, 6);
  b.zone('Weststollen', -50, M - 0.5, -6, -14, D, 7);
  b.zone('Pumpentreppe', -14, M - 0.5, -10, -11.2, K, -2);
  b.zone('Pumpenraum', -14, M - 0.5, -10, 2, D, 8);
  b.zone('Kabelgang', 2, M - 0.5, -8, 14, D, -5.4);
  b.zone('Kabelkeller', 14, M - 0.5, -10, 34, K, 6);
  b.zone('Übergang', -5, M - 0.5, 8, -3, D, 12);
  b.zone('Steigschacht', 18.4, M - 0.5, 6, 21.4, D, 12);
  b.zone('Ostgang', 33, M - 0.5, 0.2, 46, D, 8.2);
  b.zone('Ostwerk', 46, M - 0.5, -16, 60, K, 10);
  b.zone('Ostlager', 33.9, T - 0.5, 10, 51, 5, 36);
  b.zone('Galerie', -6, M - 0.5, 12, 31.4, M + 4, 14.8);
  b.zone('Werkstatt', -6, T - 0.5, 29.6, 4, 3.4, 36);
  b.zone('Turbinenhalle', -6, T - 0.5, 12, 34, HH, 36);
  b.zone('Umspannplatz', -48, T - 0.5, 12, -6, 6, 36);
  b.zone('Zufahrt', -66, T - 0.5, 12, -48, 6, 36);

  // ---------- Arbeitslicht des Rohbaus ----------
  const natrium = '#ffb35c';
  const kalt = '#bfe4ff';
  for (const x of [-46, -34, -22, 4, 16, 28, 40]) b.lampe('mast', x, K + 5, -19.6, { farbe: natrium, staerke: 46, reichweite: 20, richtung: [0, -1, 0.35], kegel: [50, 78], kreis: 1 });
  for (const [x, z] of [
    [-58, 9],
    [-58, -6],
    [-60, 30],
    [-40, 34.5],
    [-24, 34.5],
    [-10, 34.5],
    [-12, 13],
  ] as const) b.lampe('mast', x, z > 11 ? 6 : M + 5.5, z, { farbe: natrium, staerke: 44, reichweite: 20, richtung: [0, -1, z > 20 ? -0.35 : 0.2], kegel: [54, 80], kreis: 2 });
  for (const [x, z] of [
    [54, 0],
    [54, 8],
  ] as const) b.lampe('mast', x, M + 5.5, z, { farbe: kalt, staerke: 40, reichweite: 18, kegel: [56, 82], kreis: 3 });
  for (const x of [-1, 9, 19, 29]) for (const z of [19, 29]) b.lampe('haengelampe', x, 10.5, z, { farbe: natrium, staerke: 62, reichweite: 19, kegel: [56, 86], kreis: 4 });
  for (const x of [0, 13, 26]) b.lampe('roehre', x, 6.9, 12.4, { farbe: kalt, staerke: 9, reichweite: 9, laenge: 1.6, kreis: 4 });
  for (const [x, z] of [
    [18, -6],
    [27, -6],
    [18, 2.5],
    [27, 2.5],
    [19, 9],
  ] as const) b.lampe('roehre', x, HB - 0.3, z, { farbe: kalt, staerke: 17, reichweite: 12, laenge: 2.4, kreis: 5 });
  for (const [x, z] of [
    [-46, -4.5],
    [-38, -4.5],
    [-32.5, 1],
    [-26, 5.5],
    [-18, 5.5],
    [43, 6.8],
    [38.9, 3],
    [8, -6.7],
  ] as const) b.lampe('roehre', x, 6.85, z, { farbe: kalt, staerke: 11, reichweite: 10, laenge: 1.2, kreis: 6 });
  for (const [x, z] of [
    [-9, -4],
    [-4, 2],
    [-2, -7],
    [17, -8],
    [24, 2.5],
    [30, -6],
    [20, -2],
  ] as const) b.lampe('roehre', x, D - 0.25, z, { farbe: natrium, staerke: 13, reichweite: 11, laenge: 1.6, kreis: 7 });
  b.lampe('roehre', -4, 6.4, 10, { farbe: kalt, staerke: 8, reichweite: 8, laenge: 1, achse: [0, 0, 1], kreis: 6 });
  b.lampe('roehre', 20, 6.6, 10.6, { farbe: kalt, staerke: 8, reichweite: 8, laenge: 1, achse: [0, 0, 1], kreis: 6 });
  b.lampe('roehre', -11, K + 3.3, -12, { farbe: natrium, staerke: 15, reichweite: 10, laenge: 1.6, kreis: 1 });
  b.lampe('roehre', -11, K + 3.3, -18.6, { farbe: natrium, staerke: 13, reichweite: 9, laenge: 1.6, kreis: 1 });
  for (const [x, z] of [
    [36, 16],
    [40, 24],
    [47, 24],
    [40, 33],
  ] as const) b.lampe('roehre', x, 4.8, z, { farbe: kalt, staerke: 15, reichweite: 12, laenge: 1.6, kreis: 3 });
  b.lampe('roehre', -1, 3, 33, { farbe: kalt, staerke: 11, reichweite: 9, laenge: 1.6, kreis: 4 });
  for (const x of [-4, 4, 11]) b.lampe('wandlampe', x, K + 3, -1.7, { farbe: natrium, staerke: 16, reichweite: 12, richtung: [0, -0.7, -0.7], kegel: [60, 88], kreis: 1 });
  b.lampe('wandlampe', 40, K + 3, -2.6, { farbe: natrium, staerke: 16, reichweite: 12, richtung: [0, -0.7, -0.7], kegel: [60, 88], kreis: 1 });

  // ---------- Feste Kamerapunkte ----------
  b.kamera('Westkrone', -47, K + 1.64, -13, -88, -3);
  b.kamera('Kronenplatz', -6.6, K + 1.64, -12, -80, -4);
  b.kamera('Schaltwarte von Norden', 25.6, K + 1.64, -8.6, 172, -6);
  b.kamera('Schaltwarte von Osten', 33, K + 2.4, 5, 52, -12);
  b.kamera('Leitstand', 19, K + 1.64, 9.4, 180, -16);
  b.kamera('Weststollen', -48.5, M + 1.64, -4.5, -90, 0);
  b.kamera('Pumpenraum', -12.6, M + 1.64, 2.6, -62, -3);
  b.kamera('Kabelkeller', 15, M + 1.64, 5, -48, -3);
  b.kamera('Galerie', -5, M + 1.64, 13.4, -122, -10);
  b.kamera('Turbinenhalle vom Tor', -5, T + 1.64, 20, -98, 3);
  b.kamera('Knoten A von Osten', 32, T + 1.64, 30, 78, 0);
  b.kamera('Umspannplatz', -46, T + 1.64, 34, -76, 0);
  b.kamera('Umspannplatz vor dem Tor', -13, T + 1.64, 17, -100, 2);
  b.kamera('Bauhof', -64, M + 2, 10, -48, -6);
  b.kamera('Ostwerk', 58, M + 2, -6.4, 128, -6);

  b.stimmung = { ...b.stimmung, dunstWeite: 180 };
  return b.fertig('talsperre', 'Talsperre');
}
