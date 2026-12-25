import { describe, expect, it } from 'vitest';
import * as m from '../shared/mathe/mathe.ts';
import { Zufall, streu01, streuwert } from '../shared/mathe/zufall.ts';

describe('eigene Winkelfunktionen', () => {
  it('stimmen auf 1e-12 mit Math überein', () => {
    let maxFehler = 0;
    for (let x = -60; x <= 60; x += 0.01237) {
      maxFehler = Math.max(maxFehler, Math.abs(m.sin(x) - Math.sin(x)), Math.abs(m.cos(x) - Math.cos(x)), Math.abs(m.atan(x) - Math.atan(x)));
      maxFehler = Math.max(maxFehler, Math.abs(m.exp(x / 10) / Math.exp(x / 10) - 1));
      if (x > 0) maxFehler = Math.max(maxFehler, Math.abs(m.ln(x) - Math.log(x)), Math.abs(m.hoch(x, 0.73) / Math.pow(x, 0.73) - 1));
    }
    for (let i = 0; i < 2000; i++) {
      const a = (i / 1000 - 1) * 1.0000001;
      const c = Math.max(-1, Math.min(1, a));
      maxFehler = Math.max(maxFehler, Math.abs(m.asin(a) - Math.asin(c)), Math.abs(m.acos(a) - Math.acos(c)));
    }
    expect(maxFehler).toBeLessThan(1e-12);
  });

  it('atan2 deckt alle vier Quadranten ab', () => {
    for (const y of [-3, -0.2, 0, 0.2, 3]) {
      for (const x of [-5, -0.1, 0, 0.1, 5]) {
        if (x === 0 && y === 0) continue;
        expect(m.atan2(y, x)).toBeCloseTo(Math.atan2(y, x), 12);
      }
    }
  });

  it('winkelNorm und winkelDiff bleiben im Bereich', () => {
    for (let w = -30; w < 30; w += 0.37) {
      const n = m.winkelNorm(w);
      expect(n).toBeGreaterThan(-Math.PI - 1e-9);
      expect(n).toBeLessThanOrEqual(Math.PI + 1e-9);
      expect(Math.cos(n)).toBeCloseTo(Math.cos(w), 9);
    }
    expect(m.winkelDiff(3, -3)).toBeCloseTo(2 * Math.PI - 6, 9);
  });
});

describe('Zufall', () => {
  it('ist mit gleichem Seed gleich, mit anderem verschieden, und gleichmäßig verteilt', () => {
    const a = new Zufall(42);
    const b = new Zufall(42);
    const c = new Zufall(43);
    let gleich = 0;
    let summe = 0;
    const kisten = new Array(10).fill(0);
    for (let i = 0; i < 20000; i++) {
      const x = a.f();
      expect(b.f()).toBe(x);
      if (c.f() === x) gleich++;
      summe += x;
      kisten[Math.floor(x * 10)]++;
    }
    expect(gleich).toBeLessThan(3);
    expect(summe / 20000).toBeCloseTo(0.5, 2);
    for (const k of kisten) expect(Math.abs(k - 2000)).toBeLessThan(200);
  });

  it('streuwert verteilt benachbarte Eingaben gleichmäßig', () => {
    const kisten = new Array(16).fill(0);
    for (let i = 0; i < 16000; i++) kisten[Math.floor(streu01(7, i, 3) * 16)]++;
    for (const k of kisten) expect(Math.abs(k - 1000)).toBeLessThan(160);
    expect(streuwert(1, 2, 3)).toBe(streuwert(1, 2, 3));
    expect(streuwert(1, 2, 3)).not.toBe(streuwert(1, 2, 4));
  });
});
