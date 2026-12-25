import { describe, expect, it } from 'vitest';
import { konvexAusPunkten, konvexQuader, type Punkt } from '../shared/welt/konvex.ts';
import { Blockwelt, MASKE_ALLES, StrahlListe, neuerTreffer, leereTreffer, type Block } from '../shared/welt/kollision.ts';
import { Zufall } from '../shared/mathe/zufall.ts';
import { cos, sin } from '../shared/mathe/mathe.ts';

const block = (form: Block['form']): Block => ({ form, material: 0, maske: MASKE_ALLES, glas: -1 });

function quaderPunkte(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Punkt[] {
  const p: Punkt[] = [];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) p.push([x, y, z]);
  return p;
}

function zufallsWelt(seed: number, anzahl: number): Block[] {
  const z = new Zufall(seed);
  const liste: Block[] = [];
  for (let i = 0; i < anzahl; i++) {
    const cx = z.zwischen(-20, 20);
    const cy = z.zwischen(-5, 5);
    const cz = z.zwischen(-20, 20);
    const hx = z.zwischen(0.1, 3);
    const hy = z.zwischen(0.1, 2);
    const hz = z.zwischen(0.1, 3);
    if (z.wahr(0.5)) {
      liste.push(block(konvexQuader(cx - hx, cy - hy, cz - hz, cx + hx, cy + hy, cz + hz)));
    } else {
      const w = z.zwischen(0, 6);
      const schraeg = z.zwischen(-0.8, 0.8);
      const p = quaderPunkte(-hx, -hy, -hz, hx, hy, hz).map(([x, y, zz]): Punkt => {
        const yy = y > 0 ? y + x * schraeg * 0.3 : y;
        return [cx + x * cos(w) - zz * sin(w), cy + yy, cz + x * sin(w) + zz * cos(w)];
      });
      liste.push(block(konvexAusPunkten(p)));
    }
  }
  return liste;
}

describe('konvexe Körper', () => {
  it('ein Quader aus Punkten hat dieselben Flächen wie der direkte Weg', () => {
    const a = konvexAusPunkten(quaderPunkte(-1, 0, 2, 3, 4, 5));
    const b = konvexQuader(-1, 0, 2, 3, 4, 5);
    expect(a.echteEbenen).toBe(6);
    expect(a.anzahlEbenen).toBe(6);
    expect(a.min).toEqual(b.min);
    expect(a.max).toEqual(b.max);
    for (const f of a.flaechen) expect(f.ecken.length).toBe(12);
  });

  it('Flächen zeigen nach außen und sind gegen den Uhrzeigersinn sortiert', () => {
    const koerper = [konvexQuader(0, 0, 0, 2, 1, 3), konvexAusPunkten([[0, 0, 0], [4, 0, 0], [0, 0, 2], [4, 0, 2], [4, 1.5, 0], [4, 1.5, 2]])];
    for (const k of koerper) {
      for (const f of k.flaechen) {
        const e = f.ecken;
        const u = [e[3]! - e[0]!, e[4]! - e[1]!, e[5]! - e[2]!];
        const v = [e[6]! - e[3]!, e[7]! - e[4]!, e[8]! - e[5]!];
        const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
        expect(n[0]! * f.nx + n[1]! * f.ny + n[2]! * f.nz).toBeGreaterThan(0);
      }
    }
  });
});

describe('Blockwelt', () => {
  it('Kasten hält vor einer Wand und gibt ihre Normale zurück', () => {
    const w = new Blockwelt([block(konvexQuader(5, -1, -5, 6, 3, 5))]);
    const t = neuerTreffer();
    w.fahreKasten(0, 0, 0, 10, 0, 0, 0.36, 0.9, 0.36, MASKE_ALLES, null, t);
    expect(t.anteil * 10).toBeCloseTo(5 - 0.36, 2);
    expect(t.nx).toBe(-1);
    expect(t.anteil * 10).toBeLessThan(5 - 0.36);
  });

  it('Strahl liefert Ein- und Austritt für den Durchschlag', () => {
    const w = new Blockwelt([block(konvexQuader(5, -1, -5, 5.2, 3, 5)), block(konvexQuader(8, -1, -5, 9, 3, 5))]);
    const l = new StrahlListe();
    w.sammleStrahl(0, 0, 0, 1, 0, 0, 100, MASKE_ALLES, null, -1, l);
    expect(l.anzahl).toBe(2);
    expect(l.ein[0]).toBeCloseTo(5, 9);
    expect(l.aus[0]).toBeCloseTo(5.2, 9);
    expect(l.ein[1]).toBeCloseTo(8, 9);
    expect(l.einN[0]).toBe(-1);
    expect(l.ausN[0]).toBe(1);
  });

  it('der Baum findet genau dasselbe wie das Prüfen aller Blöcke einzeln', () => {
    const bloecke = zufallsWelt(7, 220);
    const baum = new Blockwelt(bloecke);
    const einzeln = bloecke.map((b) => new Blockwelt([b]));
    const z = new Zufall(99);
    const a = neuerTreffer();
    const b = neuerTreffer();
    const la = new StrahlListe();
    const lb = new StrahlListe();
    let treffer = 0;
    for (let i = 0; i < 3000; i++) {
      const s = [z.zwischen(-22, 22), z.zwischen(-7, 7), z.zwischen(-22, 22)] as const;
      const e = [z.zwischen(-22, 22), z.zwischen(-7, 7), z.zwischen(-22, 22)] as const;
      const h: readonly [number, number, number] = z.wahr(0.4) ? [0, 0, 0] : [0.36, 0.9, 0.36];
      leereTreffer(a);
      leereTreffer(b);
      baum.fahreKasten(...s, ...e, ...h, MASKE_ALLES, null, a);
      for (const w of einzeln) w.fahreKasten(...s, ...e, ...h, MASKE_ALLES, null, b);
      expect(a.anteil).toBeCloseTo(b.anteil, 9);
      expect(a.startFest).toBe(b.startFest);
      if (a.anteil < 1) treffer++;
      const dx = e[0] - s[0];
      const dy = e[1] - s[1];
      const dz = e[2] - s[2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      la.leeren();
      lb.leeren();
      baum.sammleStrahl(...s, dx / l, dy / l, dz / l, l, MASKE_ALLES, null, -1, la);
      for (const w of einzeln) w.sammleStrahl(...s, dx / l, dy / l, dz / l, l, MASKE_ALLES, null, -1, lb);
      expect(la.anzahl).toBe(lb.anzahl);
      for (let k = 0; k < la.anzahl; k++) expect(la.ein[k]).toBeCloseTo(lb.ein[k]!, 9);
      const frei = einzeln.every((w) => w.streckeFrei(...s, ...e, MASKE_ALLES, null));
      expect(baum.streckeFrei(...s, ...e, MASKE_ALLES, null)).toBe(frei);
      const belegt = einzeln.some((w) => w.ueberlappung(...s, 0.36, 0.9, 0.36, MASKE_ALLES, null) >= 0);
      expect(baum.ueberlappung(...s, 0.36, 0.9, 0.36, MASKE_ALLES, null) >= 0).toBe(belegt);
    }
    expect(treffer).toBeGreaterThan(500);
  });

  it('nach einer Fahrt steckt der Kasten nie in einem Block', () => {
    const bloecke = zufallsWelt(21, 200);
    const w = new Blockwelt(bloecke);
    const z = new Zufall(5);
    const t = neuerTreffer();
    let geprueft = 0;
    for (let i = 0; i < 6000; i++) {
      const s = [z.zwischen(-22, 22), z.zwischen(-7, 7), z.zwischen(-22, 22)] as const;
      if (w.ueberlappung(...s, 0.36, 0.9, 0.36, MASKE_ALLES, null) >= 0) continue;
      const e = [z.zwischen(-22, 22), z.zwischen(-7, 7), z.zwischen(-22, 22)] as const;
      leereTreffer(t);
      w.fahreKasten(...s, ...e, 0.36, 0.9, 0.36, MASKE_ALLES, null, t);
      const p = [s[0] + (e[0] - s[0]) * t.anteil, s[1] + (e[1] - s[1]) * t.anteil, s[2] + (e[2] - s[2]) * t.anteil] as const;
      expect(w.ueberlappung(...p, 0.36, 0.9, 0.36, MASKE_ALLES, null)).toBe(-1);
      geprueft++;
    }
    expect(geprueft).toBeGreaterThan(2000);
  });

  it('zerbrochenes Glas hält nichts mehr auf', () => {
    const scheibe: Block = { form: konvexQuader(2, 0, -1, 2.05, 2, 1), material: 0, maske: MASKE_ALLES, glas: 0 };
    const w = new Blockwelt([scheibe]);
    const kaputt = new Uint8Array(1);
    expect(w.streckeFrei(0, 1, 0, 4, 1, 0, MASKE_ALLES, kaputt)).toBe(false);
    kaputt[0] = 1;
    expect(w.streckeFrei(0, 1, 0, 4, 1, 0, MASKE_ALLES, kaputt)).toBe(true);
  });
});
