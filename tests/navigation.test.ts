import { describe, expect, it } from 'vitest';
import { kartenWissen } from '../shared/bots/wissen.ts';
import { KARTEN, kartenSumme, ladeKarte } from '../shared/karten/index.ts';
import { ladeNavNetz, navDatei } from '../shared/nav/index.ts';
import type { NavNetz } from '../shared/nav/netz.ts';
import { TEAM_NETZWACHT, TEAM_NULLPHASE } from '../shared/sim/spieler.ts';
import { neueDaten } from '../shared/daten/daten.ts';
import { Welt } from '../shared/welt/welt.ts';

const LAUFEN = neueDaten().bewegung.tempoLaufen;

describe.each(KARTEN.filter((k) => k !== 'schiessstand'))('Laufzeiten: %s', (id) => {
  const karte = ladeKarte(id);
  const netz: NavNetz = ladeNavNetz(id);
  const ab = (team: number): Float64Array => {
    // Der vorderste Startplatz zählt: Wer zuerst da sein kann, bestimmt den ersten Kontakt.
    const alle = karte.starts.filter((s) => s.team === team).map((s) => netz.entfernungen(netz.flaecheBei(...s.pos), s.pos[0], s.pos[2]));
    return alle[0]!.map((_, i) => Math.min(...alle.map((d) => d[i]!)));
  };
  const angriff = ab(TEAM_NULLPHASE);
  const abwehr = ab(TEAM_NETZWACHT);
  const wissen = kartenWissen(karte, new Welt(karte.bloecke, [], karte.glas.length));

  it('das Navigationsnetz passt zur Karte (sonst: npm run nav)', () => {
    expect(navDatei(id)!.summe).toBe(kartenSumme(karte));
  });

  it('jede Fläche ist von beiden Seiten erreichbar, niemand ist irgendwo gefangen, alles hat einen Namen', () => {
    for (const f of netz.flaechen) {
      const m = netz.mitte(f.nr);
      const wo = `Fläche ${f.nr} bei ${m.x.toFixed(1)}, ${m.y.toFixed(1)}, ${m.z.toFixed(1)}`;
      expect(angriff[f.nr], wo).toBeLessThan(1000);
      expect(abwehr[f.nr], wo).toBeLessThan(1000);
      expect(f.zone, wo).toBeGreaterThanOrEqual(0);
    }
    // Der Rückweg: Von überall kommt man wieder zum eigenen Start.
    const start = karte.starts[0]!.pos;
    for (const f of netz.flaechen) {
      const m = netz.mitte(f.nr);
      expect(netz.suchePfad(f.nr, netz.flaecheBei(...start), m.x, m.z, start[0], start[2]), `Fläche ${f.nr}`).not.toBeNull();
    }
  });

  it('Verteidiger sind vor den Angreifern an beiden Knoten', () => {
    for (const k of wissen.knoten) {
      const a = Math.min(...k.flaechen.map((f) => angriff[f]!)) / LAUFEN;
      const v = Math.min(...k.flaechen.map((f) => abwehr[f]!)) / LAUFEN;
      expect(v, `Knoten ${k.knoten.id}: Angreifer ${a.toFixed(1)} s`).toBeLessThan(a - 2);
    }
  });

  it('der erste mögliche Kontakt kommt nach 10 bis 14 s', () => {
    let erster = Infinity;
    for (const f of netz.flaechen) {
      for (const g of netz.flaechen) {
        const t = Math.max(angriff[f.nr]!, abwehr[g.nr]!) / LAUFEN;
        if (t < erster && netz.sichtbar(f.nr, g.nr)) erster = t;
      }
    }
    expect(erster).toBeGreaterThan(10);
    expect(erster).toBeLessThan(14);
  });

  it('zwischen den Knoten läuft man 9 bis 13 s', () => {
    const [a, b] = wissen.knoten;
    const hin = a!.weit[b!.mitte.flaeche]! / LAUFEN;
    const her = b!.weit[a!.mitte.flaeche]! / LAUFEN;
    for (const t of [hin, her]) {
      expect(t, `${hin.toFixed(1)} s hin, ${her.toFixed(1)} s zurück`).toBeGreaterThan(9);
      expect(t).toBeLessThan(13);
    }
  });

  it('es gibt mehrere Wege zu jedem Knoten und aus den Startbereichen keine Sicht aufeinander', () => {
    for (const k of wissen.knoten) {
      expect(k.wege[TEAM_NULLPHASE]!.length, `Knoten ${k.knoten.id}`).toBeGreaterThanOrEqual(3);
      expect(k.wege[TEAM_NETZWACHT]!.length, `Knoten ${k.knoten.id}`).toBeGreaterThanOrEqual(2);
      expect(k.anschluesse.length).toBeGreaterThanOrEqual(3);
    }
    const flaechen = (team: number): number[] => karte.starts.filter((s) => s.team === team).map((s) => netz.flaecheBei(...s.pos));
    for (const f of flaechen(TEAM_NULLPHASE)) for (const g of flaechen(TEAM_NETZWACHT)) expect(netz.sichtbar(f, g)).toBe(false);
  });
});
