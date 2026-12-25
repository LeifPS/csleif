import { TEAM_NETZWACHT } from '../sim/spieler.ts';
import { Bau } from './bau.ts';
import type { Karte } from './karte.ts';

/**
 * Prüfstand der Netzwacht: Schussbahnen bis 50 m in der Mitte, links die Rückstoßwand und Durchschlagproben,
 * rechts ein kleiner Bewegungsparcours. Hier wird das Spielgefühl eingestellt.
 */
export function baueSchiessstand(): Karte {
  const b = new Bau();
  const H = 6.4;

  // Halle
  b.quader(-22, -0.6, -58, 24, 0, 10, 'estrich');
  b.quader(-22, H, -58, 24, H + 0.4, 10, 'beton_dunkel');
  b.quader(-22.4, -0.6, -58, -22, H, 10, 'beton');
  b.quader(24, -0.6, -58, 24.4, H, 10, 'beton');
  b.quader(-22.4, -0.6, -58.4, 24.4, H, -58, 'beton_dunkel');
  b.quader(-22.4, -0.6, 10, 24.4, H, 10.4, 'beton');

  // Tragwerk: Pfeiler und Unterzüge gliedern die Halle.
  for (let z = -52; z <= 6; z += 9.66) {
    b.quader(-8.4, 0, z - 0.3, -7.8, H, z + 0.3, 'beton_hell');
    b.quader(8, 0, z - 0.3, 8.6, H, z + 0.3, 'beton_hell');
    b.quader(-22, H - 0.5, z - 0.22, 24, H, z + 0.22, 'stahl_dunkel');
  }

  // Schützenlinie: hüfthohe Brüstung mit Durchgängen
  for (let i = -2; i <= 2; i++) {
    b.quader(i * 3 - 1, 0, -0.35, i * 3 + 1, 0.95, -0.05, 'blech_blau', { oben: 'stahl' });
  }
  // Bahnmarken alle 10 m am Boden
  for (let d = 10; d <= 50; d += 10) b.quader(-7.6, 0, -d - 0.06, 7.8, 0.012, -d + 0.06, 'warnstreifen', { maske: 0 });

  // Rückstoßwand links in genau 10 m Entfernung von der Linie bei z = 0
  b.quader(-19, 0, -10.6, -10, 5, -10, 'putz');
  b.quader(-19, 0, -0.35, -10, 0.12, -0.05, 'warnstreifen', { maske: 0 });

  // Durchschlagproben dahinter: Holz, Blech, Gips, Beton nebeneinander
  const proben = ['holz', 'blech', 'gips', 'beton'] as const;
  proben.forEach((stoff, i) => b.quader(-20.5 + i * 3, 0, -24.1 - (stoff === 'blech' ? 0.03 : 0.1), -18.5 + i * 3, 2.3, -24, stoff));

  // Bewegungsparcours rechts
  b.quader(11, 0, -8, 12.1, 1.1, -6.9, 'kiste');
  b.quader(12.1, 0, -8, 13.2, 1.1, -6.9, 'kiste');
  b.quader(12.1, 1.1, -8, 13.2, 2.2, -6.9, 'kiste');
  b.quader(15, 0, -9, 16.4, 1.45, -7, 'blech_orange');
  b.treppe(18, -14, 20.4, -8, 0, 3, '-z', 'beton_hell');
  b.quader(11, 2.7, -20, 24, 3, -14, 'beton_hell', { oben: 'gitter' });
  b.rampe(11, -28, 14, -20, 0, 3, '+z', 'stahl', { boden: -0.1 });
  b.quader(23.6, 0, -14.02, 24, 3, -14, 'stahl', { maske: 0 });
  b.leiter(15.5, -13.98, 0.9, 0, 3, 0, 1);
  for (const [x, z] of [
    [12, -18],
    [22.8, -18],
    [16, -19.4],
    [20, -19.4],
  ] as const) b.quader(x - 0.15, 0, z - 0.15, x + 0.15, 2.7, z + 0.15, 'stahl_dunkel');
  b.quader(18, 0, -34, 18.3, 2.6, -28, 'holz');
  b.quader(20.6, 0, -40, 20.9, 2.6, -34, 'holz');
  b.quader(18, 0, -46, 18.3, 2.6, -40, 'holz');
  b.quader(12, 0, -44, 13.2, 1.1, -42.8, 'kiste');
  b.quader(13.4, 0, -40, 14.6, 1.1, -38.8, 'kiste');

  // Licht: Natriumstrahler über den Bahnen, Röhren an der Linie
  for (let z = -52; z <= -4; z += 9.6) {
    b.lampe('haengelampe', 0, H - 0.9, z, { farbe: '#ffb45e', staerke: 34, reichweite: 16, kegel: [58, 88], kreis: 1 });
    b.lampe('haengelampe', -14.5, H - 0.9, z, { farbe: '#ffb45e', staerke: 26, reichweite: 15, kegel: [58, 88], kreis: 2 });
    b.lampe('haengelampe', 16.5, H - 0.9, z, { farbe: '#ffb45e', staerke: 26, reichweite: 15, kegel: [58, 88], kreis: 3 });
  }
  // Helles Licht flach auf die Rückstoßwand und die hinterste Wand, damit man jeden Einschlag sieht
  for (const x of [-17, -12]) b.lampe('strahler', x, H - 0.7, -5.4, { farbe: '#ffe2b8', staerke: 60, reichweite: 14, richtung: [0, -0.62, -0.78], kegel: [38, 62], kreis: 5 });
  for (const x of [-4, 4]) b.lampe('strahler', x, H - 0.7, -51.5, { farbe: '#ffe2b8', staerke: 50, reichweite: 16, richtung: [0, -0.5, -0.86], kegel: [40, 66], kreis: 5 });
  // Schwache Röhren über den Unterzügen hellen die Decke auf
  for (const z of [-17.7, -37]) for (const x of [-7.4, 7.6]) b.lampe('roehre', x, H - 0.62, z, { farbe: '#bfe4ff', staerke: 9, reichweite: 13, laenge: 3, achse: [0, 0, 1], kreis: 4 });
  for (const x of [-14, 0, 14]) b.lampe('roehre', x, H - 0.75, 3.5, { farbe: '#bfe4ff', staerke: 20, reichweite: 13, laenge: 4, achse: [1, 0, 0], kreis: 4 });

  b.start(TEAM_NETZWACHT, 0, 0, 2.2, 0);
  b.start(TEAM_NETZWACHT, 3, 0, 2.2, 0);
  b.start(TEAM_NETZWACHT, -3, 0, 2.2, 0);
  b.zone('Schützenlinie', -8, 0, -0.5, 8, 4, 10);
  b.zone('Schussbahn', -8, 0, -58, 8, 6, -0.5);
  b.zone('Rückstoßwand', -22, 0, -12, -8, 6, 10);
  b.zone('Durchschlagproben', -22, 0, -58, -8, 6, -12);
  b.zone('Parcours', 8, 0, -58, 24, 6, 10);
  b.kamera('Linie', 0, 1.64, 5, 0, -3);
  b.kamera('Parcours', 9.5, 2.4, 0, -38, -8);
  b.kamera('Rückstoßwand', -14.5, 1.64, 1, 0, 0);
  b.kamera('Bahnende', 4, 4.6, -50, 172, -14);

  b.stimmung = { ...b.stimmung, dunstWeite: 160 };
  return b.fertig('schiessstand', 'Prüfstand');
}
