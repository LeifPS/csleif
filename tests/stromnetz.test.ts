import { describe, expect, it } from 'vitest';
import { ladeKarte } from '../shared/karten/index.ts';
import { TAKT_RATE } from '../shared/sim/bewegung.ts';
import { STROM_AUS, STROM_HELL, STROM_RUHIG, STROM_UEBERLADEN, lampenLeistung, pulsStand, pulsTempo, type Strom } from '../shared/sim/stromnetz.ts';

const AB = 600;
const strom = (art: number): Strom => ({ art, x: 10, y: 0, z: 20, ab: AB, bis: AB + 35 * TAKT_RATE });
const lampe = (weit: number, notlicht = false): { pos: [number, number, number]; notlicht: boolean } => ({ pos: [10 + weit, 0, 20], notlicht });

describe('Stromnetz', () => {
  it('ohne Überlader brennt alles normal, Notlicht in jeder Lage', () => {
    expect(lampenLeistung(strom(STROM_RUHIG), 1234, 3, lampe(5))).toBe(1);
    for (const art of [STROM_UEBERLADEN, STROM_AUS, STROM_HELL]) for (let t = AB; t < AB + 2100; t += 7) expect(lampenLeistung(strom(art), t, 3, lampe(5, true))).toBe(1);
  });

  it('die Pulse werden immer schneller, aber nie schneller als drei je Sekunde', () => {
    const s = strom(STROM_UEBERLADEN);
    let vorher = 0;
    for (let sek = 1; sek <= 35; sek++) {
      const jetzt = pulsStand(s, AB + sek * TAKT_RATE) - pulsStand(s, AB + (sek - 1) * TAKT_RATE);
      expect(jetzt).toBeGreaterThan(vorher);
      expect(jetzt).toBeLessThan(3);
      vorher = jetzt;
    }
    expect(pulsTempo(0)).toBeLessThan(0.6);
    expect(pulsTempo(1)).toBeLessThan(3);
  });

  it('alle Lampen bleiben in vernünftigen Grenzen und werden gegen Ende tiefer dunkel als am Anfang', () => {
    const s = strom(STROM_UEBERLADEN);
    const lampen = ladeKarte('talsperre').lampen;
    let tiefAnfang = 0;
    let tiefEnde = 0;
    for (let nr = 0; nr < lampen.length; nr++) {
      if (lampen[nr]!.notlicht) continue;
      let a = 9;
      let e = 9;
      for (let t = 0; t < 35 * TAKT_RATE; t++) {
        const w = lampenLeistung(s, AB + t, nr, lampen[nr]!);
        expect(w).toBeGreaterThanOrEqual(0.04);
        expect(w).toBeLessThanOrEqual(1.2);
        if (t < 5 * TAKT_RATE) a = Math.min(a, w);
        else if (t > 30 * TAKT_RATE) e = Math.min(e, w);
      }
      tiefAnfang += a;
      tiefEnde += e;
    }
    expect(tiefEnde).toBeLessThan(tiefAnfang * 0.7);
  });

  it('beim Hochgehen fällt das Licht als Welle aus: nah zuerst, nach drei Sekunden überall', () => {
    const s = strom(STROM_AUS);
    const aus = (weit: number): number => {
      for (let t = 0; t < 600; t++) if (lampenLeistung(s, AB + t, 1, lampe(weit)) === 0) return t;
      return Infinity;
    };
    expect(aus(5)).toBeLessThan(aus(40));
    expect(aus(40)).toBeLessThan(aus(90));
    for (const [nr, l] of ladeKarte('talsperre').lampen.entries()) expect(lampenLeistung(s, AB + 4 * TAKT_RATE, nr, l)).toBe(l.notlicht ? 1 : 0);
  });

  it('nach dem Entladen fährt das Licht hell hoch und beruhigt sich wieder', () => {
    const s = strom(STROM_HELL);
    expect(lampenLeistung(s, AB + 30, 1, lampe(3))).toBeGreaterThan(1.3);
    expect(lampenLeistung(s, AB + 8 * TAKT_RATE, 1, lampe(3))).toBeCloseTo(1, 2);
  });
});
