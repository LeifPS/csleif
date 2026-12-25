import { describe, expect, it } from 'vitest';
import { T_DUCKEN, T_LINKS, T_RECHTS, T_SCHLEICHEN, T_SPRUNG, T_VOR, T_ZURUECK } from '../shared/sim/befehl.ts';
import { Zufall } from '../shared/mathe/zufall.ts';
import { platzFrei } from '../shared/sim/bewegung.ts';
import { folgen, huelle, quader, rampe, stehender, takt, tempoVon, umgebung } from './hilfe.ts';

const ms = (takte: number): number => (takte * 1000) / 60;

describe('Tempo und Anhalten', () => {
  it('erreicht 5,6 m/s, geschlichen 2,8 m/s, geduckt 1,9 m/s', () => {
    const u = umgebung([]);
    for (const [tasten, ziel] of [
      [T_VOR, 5.6],
      [T_VOR | T_SCHLEICHEN, 2.8],
      [T_VOR | T_DUCKEN, 1.9],
      [T_VOR | T_RECHTS, 5.6],
    ] as const) {
      const s = stehender();
      for (let i = 0; i < 120; i++) takt(s, u, tasten);
      expect(tempoVon(s)).toBeCloseTo(ziel, 2);
    }
  });

  it('braucht spürbar Zeit bis zum vollen Tempo', () => {
    const u = umgebung([]);
    const s = stehender();
    let bis95 = 0;
    for (let i = 1; i < 120 && bis95 === 0; i++) {
      takt(s, u, T_VOR);
      if (tempoVon(s) >= 5.6 * 0.95) bis95 = i;
    }
    expect(ms(bis95)).toBeGreaterThan(200);
    expect(ms(bis95)).toBeLessThan(420);
  });

  it('Loslassen stoppt in etwa 220 ms, Gegenlenken in unter 100 ms bis zur vollen Genauigkeit', () => {
    const u = umgebung([]);
    const schwelle = u.daten.bewegung.genauTempo;
    const stoppe = (tasten: number): number => {
      const s = stehender();
      for (let i = 0; i < 120; i++) takt(s, u, T_LINKS);
      for (let i = 1; i < 60; i++) {
        takt(s, u, tasten);
        if (tempoVon(s) <= schwelle) return ms(i);
      }
      return Infinity;
    };
    const los = stoppe(0);
    const gegen = stoppe(T_RECHTS);
    expect(los).toBeGreaterThanOrEqual(190);
    expect(los).toBeLessThanOrEqual(240);
    expect(gegen).toBeLessThan(100);
    expect(gegen).toBeGreaterThan(50);
  });

  it('nach dem Gegenlenken bleibt ein Fenster von mindestens 80 ms mit voller Genauigkeit', () => {
    const u = umgebung([]);
    const s = stehender();
    for (let i = 0; i < 120; i++) takt(s, u, T_LINKS);
    let fenster = 0;
    for (let i = 0; i < 30; i++) {
      takt(s, u, T_RECHTS);
      if (tempoVon(s) <= u.daten.bewegung.genauTempo) fenster++;
    }
    expect(ms(fenster)).toBeGreaterThanOrEqual(80);
  });
});

describe('Springen und Ducken', () => {
  it('springt 1,15 m hoch, mit angezogenen Beinen kommt man auf 1,5 m', () => {
    const u = umgebung([]);
    const s = stehender();
    takt(s, u, 0);
    let hoch = 0;
    for (let i = 0; i < 80; i++) {
      takt(s, u, T_SPRUNG);
      hoch = Math.max(hoch, s.y);
    }
    expect(hoch).toBeGreaterThan(1.1);
    expect(hoch).toBeLessThan(1.18);
    expect(s.amBoden).toBe(true);

    // Mit Anlauf und angezogenen Beinen auf eine 1,5-m-Kiste, ohne Ducken reicht es nicht.
    const kiste = umgebung([quader(1, 0, -5, 9, 1.5, 5)]);
    for (const mitDucken of [true, false]) {
      const h = stehender(-3, 0, 0);
      h.gier = -Math.PI / 2;
      for (let i = 0; i < 110; i++) {
        takt(h, kiste, T_VOR | (i >= 26 && i < 29 ? T_SPRUNG : 0) | (mitDucken && i > 30 && i < 70 ? T_DUCKEN : 0));
      }
      if (mitDucken) expect(h.y).toBeGreaterThan(1.49);
      else expect(h.y).toBeLessThan(0.1);
    }
  });

  it('gehaltene Sprungtaste hüpft nicht dauernd, Springen in Folge macht nicht schneller', () => {
    const u = umgebung([]);
    const s = stehender();
    let spruenge = 0;
    for (let i = 0; i < 200; i++) {
      takt(s, u, T_SPRUNG | T_VOR);
      if (folgen.sprung) spruenge++;
    }
    expect(spruenge).toBe(1);
    const h = stehender();
    let max = 0;
    for (let i = 0; i < 600; i++) {
      h.gier += 0.02 * (Math.floor(i / 20) % 2 === 0 ? 1 : -1);
      takt(h, u, T_VOR | (Math.floor(i / 20) % 2 === 0 ? T_LINKS : T_RECHTS) | (i % 2 === 0 ? T_SPRUNG : 0));
      if (i > 120) max = Math.max(max, tempoVon(h));
    }
    expect(max).toBeLessThan(6.1);
  });

  it('steht unter niedriger Decke nicht auf', () => {
    const u = umgebung([quader(-2, 1.4, -2, 2, 3, 2)]);
    const s = stehender();
    s.duck = 1;
    for (let i = 0; i < 60; i++) takt(s, u, 0);
    expect(s.duck).toBeGreaterThan(0.75);
    for (let i = 0; i < 90; i++) takt(s, u, T_VOR);
    expect(s.duck).toBe(0);
  });

  it('Landung wird gemeldet und ihre Härte hängt von der Fallhöhe ab', () => {
    const u = umgebung([]);
    const hart: number[] = [];
    for (const h of [0.5, 2, 6]) {
      const s = stehender(0, h, 0);
      let stoss = 0;
      for (let i = 0; i < 120; i++) {
        takt(s, u, 0);
        stoss = Math.max(stoss, folgen.landung);
      }
      hart.push(stoss);
      expect(stoss).toBeCloseTo(Math.sqrt(2 * 19 * h), 0);
    }
    expect(hart[2]!).toBeGreaterThan(hart[1]!);
  });
});

describe('Gelände', () => {
  it('steigt Stufen ohne Stocken und bleibt treppab am Boden', () => {
    const stufen = Array.from({ length: 10 }, (_, i) => quader(2 + i * 0.3, 0, -2, 20, (i + 1) * 0.18, 2));
    const u = umgebung(stufen);
    const s = stehender();
    s.gier = -Math.PI / 2;
    let langsamstes = 9;
    for (let i = 0; i < 150; i++) {
      takt(s, u, T_VOR);
      if (i > 40) langsamstes = Math.min(langsamstes, tempoVon(s));
    }
    expect(s.y).toBeCloseTo(1.8, 1);
    expect(langsamstes).toBeGreaterThan(5.2);
    s.gier = Math.PI / 2;
    let inDerLuft = 0;
    for (let i = 0; i < 200; i++) {
      takt(s, u, T_VOR);
      if (!s.amBoden) inDerLuft++;
    }
    expect(s.y).toBeLessThan(0.01);
    expect(inDerLuft).toBe(0);
  });

  it('läuft Rampen mit vollem Tempo hinauf und hinunter', () => {
    const u = umgebung([rampe(2, 0, -2, 10, 3, 2), quader(10, -0.5, -2, 30, 3, 2)]);
    const s = stehender();
    s.gier = -Math.PI / 2;
    for (let i = 0; i < 180; i++) takt(s, u, T_VOR);
    expect(s.y).toBeCloseTo(3, 1);
    const xOben = s.x;
    expect(xOben).toBeGreaterThan(14);
    s.gier = Math.PI / 2;
    let luft = 0;
    for (let i = 0; i < 180; i++) {
      takt(s, u, T_VOR);
      if (!s.amBoden) luft++;
    }
    expect(s.y).toBeLessThan(0.01);
    expect(luft).toBe(0);
    expect(tempoVon(s)).toBeCloseTo(5.6, 1);
  });

  it('klettert eine Leiter hoch und kommt oben auf der Plattform an', () => {
    const u = umgebung([quader(2, 0, -3, 6, 4, 3)], [{ min: [1.2, 0, -0.5], max: [2, 4.9, 0.5], nx: -1, nz: 0 }]);
    const s = stehender(0, 0, 0);
    s.gier = -Math.PI / 2;
    // Oben angekommen stehen bleiben, sonst läuft man über die 4 m lange Plattform hinaus.
    for (let i = 0; i < 200; i++) takt(s, u, s.x < 3 ? T_VOR : 0);
    expect(s.y).toBeCloseTo(4, 1);
    expect(s.x).toBeGreaterThan(2.2);
    expect(s.leiter).toBe(-1);
  });

  it('gleitet an schrägen Wänden entlang, statt hängen zu bleiben', () => {
    const u = umgebung([huelle([3, 0, -6], [9, 0, 6], [10, 0, -6], [12, 0, 6], [3, 3, -6], [9, 3, 6], [10, 3, -6], [12, 3, 6])]);
    const s = stehender(0, 0, -2);
    s.gier = -Math.PI / 2;
    for (let i = 0; i < 180; i++) takt(s, u, T_VOR);
    expect(s.z).toBeGreaterThan(1.5);
    expect(tempoVon(s)).toBeGreaterThan(1.8);
  });

  it('Zufallslauf: steckt nach 60 000 Takten nie in einer Wand und fällt nie durch den Boden', () => {
    const z = new Zufall(11);
    const bloecke = [quader(-21, 0, -21, -20, 6, 21), quader(20, 0, -21, 21, 6, 21), quader(-21, 0, -21, 21, 6, -20), quader(-21, 0, 20, 21, 6, 21)];
    for (let i = 0; i < 70; i++) {
      const x = z.zwischen(-18, 18);
      const y = z.zwischen(0, 1.5);
      const zz = z.zwischen(-18, 18);
      if (z.wahr(0.5)) bloecke.push(quader(x, y, zz, x + z.zwischen(0.2, 3), y + z.zwischen(0.1, 2), zz + z.zwischen(0.2, 3)));
      else if (z.wahr(0.5)) bloecke.push(rampe(x, 0, zz, x + z.zwischen(1, 4), z.zwischen(0.5, 3), zz + z.zwischen(1, 3)));
      else {
        const a = z.zwischen(0.5, 2);
        bloecke.push(huelle([x, 0, zz - a], [x + a, 0, zz], [x, 0, zz + a], [x - a, 0, zz], [x, 2, zz - a], [x + a, 2, zz], [x, 2, zz + a], [x - a, 2, zz]));
      }
    }
    const u = umgebung(bloecke);
    let geprueft = 0;
    for (let lauf = 0; lauf < 20; lauf++) {
      let s = stehender(z.zwischen(-19, 19), z.zwischen(0, 5), z.zwischen(-19, 19));
      while (!platzFrei(u, s.x, s.y, s.z, 0.37, 1.82)) s = stehender(z.zwischen(-19, 19), z.zwischen(0, 5), z.zwischen(-19, 19));
      let tasten = T_VOR;
      for (let i = 0; i < 3000; i++) {
        if (i % 17 === 0) {
          tasten = T_VOR;
          if (z.wahr(0.3)) tasten |= T_SPRUNG;
          if (z.wahr(0.3)) tasten |= T_DUCKEN;
          if (z.wahr(0.3)) tasten |= T_LINKS;
          if (z.wahr(0.1)) tasten = T_ZURUECK;
          s.gier += z.zwischen(-1.5, 1.5);
        }
        takt(s, u, tasten);
        geprueft++;
        const hoehe = 1.8 - 0.5 * s.duck;
        if (!platzFrei(u, s.x, s.y, s.z, 0.358, hoehe - 0.004)) throw new Error(`steckt bei ${s.x},${s.y},${s.z} in Takt ${i} von Lauf ${lauf}`);
        expect(s.y).toBeGreaterThan(-0.01);
        expect(Math.abs(s.x)).toBeLessThan(20);
        expect(Math.abs(s.z)).toBeLessThan(20);
      }
    }
    expect(geprueft).toBe(60000);
  });
});
