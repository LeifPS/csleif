import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KARTEN, kartenSumme, ladeKarte } from '../shared/karten/index.ts';

const stand = JSON.parse(readFileSync(new URL('../client/erzeugt/karten/stand.json', import.meta.url), 'utf8')) as Record<string, number | string | { summe: number }>;

describe('Kartenpakete', () => {
  it.each(KARTEN)('Das vorberechnete Licht von „%s“ passt zur Karte (sonst: npm run karten)', (id) => {
    const e = stand[id];
    const summe = typeof e === 'object' ? e.summe : e;
    expect(summe).toBe(kartenSumme(ladeKarte(id)));
  });
});
