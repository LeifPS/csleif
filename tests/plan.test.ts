import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Plan } from '../client/src/oberflaeche/plan.ts';
import { KARTEN, ladeKarte } from '../shared/karten/index.ts';
import { ladeNavNetz } from '../shared/nav/index.ts';

describe('Minikarte', () => {
  for (const id of KARTEN) {
    if (id === 'schiessstand') continue;
    it(`der Plan von ${id} passt zur Karte: npm run plan`, () => {
      const p = JSON.parse(readFileSync(new URL(`../client/erzeugt/plaene/${id}.json`, import.meta.url), 'utf8')) as Plan;
      const stufen = p.stockwerke.map((s) => s.bis);
      expect(stufen).toEqual([...stufen].sort((a, b) => a - b));
      // Alle Wege im Plan als Ecken, gerade/ungerade wie beim Malen.
      const wege = p.stockwerke.map((s) => s.d.split('M').filter(Boolean).map((w) => w.replace('Z', '').split('L').map((q) => q.split(' ').map(Number) as [number, number])));
      const drin = (stock: number, x: number, z: number): boolean => {
        const [u, v] = [(x - p.x) * 10, (z - p.z) * 10];
        let n = false;
        for (const w of wege[stock]!) {
          for (let i = 0, j = w.length - 1; i < w.length; j = i++) {
            const [[ax, ay], [bx, by]] = [w[i]!, w[j]!];
            if (ay > v !== by > v && u < ((bx - ax) * (v - ay)) / (by - ay) + ax) n = !n;
          }
        }
        return n;
      };
      const n = ladeNavNetz(id);
      let daneben = 0;
      for (const f of n.flaechen) {
        const m = n.mitte(f.nr);
        if (!drin(stufen.findIndex((s) => m.y <= s), m.x, m.z)) daneben++;
      }
      expect(daneben).toBe(0);
      for (const s of ladeKarte(id).starts) expect(drin(stufen.findIndex((b) => s.pos[1] <= b), s.pos[0], s.pos[2])).toBe(true);
    });
  }
});
