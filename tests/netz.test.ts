import { describe, expect, it } from 'vitest';
import { Zufall } from '../shared/mathe/zufall.ts';
import { liesEreignis, schreibeEreignis } from '../shared/netz/ereignisnetz.ts';
import { C_EINGABE, liesAnderen, liesEingabe, liesSpieler, rundeBefehl, saeubereName, schreibeAnderen, schreibeEingabe, schreibeSpieler } from '../shared/netz/nachrichten.ts';
import { Leser, NachrichtenFehler, Schreiber } from '../shared/netz/puffer.ts';
import { T_VOR, leererBefehl, type Befehl } from '../shared/sim/befehl.ts';
import type { Ereignis } from '../shared/sim/ereignisse.ts';
import { SPIELER_FELDER, Spieler, festigeSpieler } from '../shared/sim/spieler.ts';
import { RUHIG, Testnetz } from './netzwerk.ts';

function zufallsSpieler(z: Zufall): Spieler {
  const s = new Spieler(z.ganzBis(0, 15));
  const f = s as unknown as Record<string, number | boolean>;
  for (const [name, art] of SPIELER_FELDER) {
    if (art === 'bool') f[name] = z.wahr(0.5);
    else if (art === 'u8') f[name] = z.ganzBis(0, 255);
    else if (art === 'i8') f[name] = z.ganzBis(-1, 100);
    else if (art === 'u16') f[name] = z.ganzBis(0, 65535);
    else f[name] = z.zwischen(-100, 100);
  }
  festigeSpieler(s);
  return s;
}

describe('Puffer', () => {
  it('liest genau, was geschrieben wurde', () => {
    const w = new Schreiber(4);
    w.u8(200);
    w.i8(-100);
    w.u16(60000);
    w.i16(-30000);
    w.u32(4_000_000_000);
    w.i32(-2_000_000_000);
    w.f32(1.5);
    for (const n of [0, 127, 128, 16383, 16384, 5_000_000, 2 ** 40]) w.var(n);
    w.text('Überlader läuft – 10 € 🔌');
    const r = new Leser(w.fertig());
    expect([r.u8(), r.i8(), r.u16(), r.i16(), r.u32(), r.i32(), r.f32()]).toEqual([200, -100, 60000, -30000, 4_000_000_000, -2_000_000_000, 1.5]);
    for (const n of [0, 127, 128, 16383, 16384, 5_000_000, 2 ** 40]) expect(r.var()).toBe(n);
    expect(r.text()).toBe('Überlader läuft – 10 € 🔌');
    expect(r.rest).toBe(0);
  });

  it('wirft bei zu kurzen und unsinnigen Daten einen NachrichtenFehler, nie etwas anderes', () => {
    const z = new Zufall(3);
    for (let i = 0; i < 4000; i++) {
      const daten = new Uint8Array(z.ganzBis(0, 60));
      for (let k = 0; k < daten.length; k++) daten[k] = z.ganzBis(0, 255);
      const r = new Leser(daten);
      try {
        if (i % 3 === 0) liesEingabe(r, () => {});
        else if (i % 3 === 1) liesEreignis(r);
        else r.text();
      } catch (f) {
        expect(f).toBeInstanceOf(NachrichtenFehler);
      }
    }
  });
});

describe('Nachrichten', () => {
  it('Befehle kommen unverändert an', () => {
    const z = new Zufall(11);
    for (let runde = 0; runde < 200; runde++) {
      const befehle: Befehl[] = [];
      const nr = z.ganzBis(1, 200000);
      let letzter = leererBefehl();
      const n = z.ganzBis(1, 16);
      for (let i = 0; i < n; i++) {
        const b = { ...letzter, nr: nr + i, klick: false, klickAnteil: 0, klickGier: 0, klickNeigung: 0, platz: 0, kapsel: 0 };
        if (z.wahr(0.4)) b.tasten = z.ganzBis(0, 8191);
        if (z.wahr(0.6)) {
          b.gier = z.zwischen(-20, 20);
          b.neigung = z.zwischen(-1.5, 1.5);
        }
        if (z.wahr(0.2)) {
          b.klick = true;
          b.klickAnteil = z.f();
          b.klickGier = z.zwischen(-3, 3);
          b.klickNeigung = z.zwischen(-1.5, 1.5);
        }
        if (z.wahr(0.1)) b.platz = z.ganzBis(1, 5);
        if (z.wahr(0.1)) b.kapsel = z.ganzBis(1, 5);
        b.sichtTakt = b.nr - z.ganzBis(0, 4000) / 256;
        rundeBefehl(b);
        befehle.push(b);
        letzter = b;
      }
      const w = new Schreiber();
      schreibeEingabe(w, { stempel: 70000, laufzeit: 42.4 }, befehle);
      const r = new Leser(w.fertig());
      expect(r.u8()).toBe(C_EINGABE);
      const da: Befehl[] = [];
      expect(liesEingabe(r, (b) => da.push(b))).toEqual({ stempel: 70000 & 0xffff, laufzeit: 42 });
      expect(da).toEqual(befehle);
      expect(r.rest).toBe(0);
    }
  });

  it('zwei Takte Laufen mit Umsehen passen in unter 40 Bytes', () => {
    const w = new Schreiber();
    schreibeEingabe(w, { stempel: 1, laufzeit: 1 }, [
      { ...leererBefehl(), nr: 5, tasten: 3, gier: 0.1, sichtTakt: 1 },
      { ...leererBefehl(), nr: 6, tasten: 3, gier: 0.2, sichtTakt: 2 },
    ]);
    expect(w.laenge).toBeLessThan(40);
  });

  it('der Spielerzustand kommt über Unterschiede exakt an', () => {
    const z = new Zufall(5);
    const alt = new Spieler(1);
    const ziel = new Spieler(1);
    for (let i = 0; i < 200; i++) {
      const s = zufallsSpieler(z);
      const w = new Schreiber();
      schreibeSpieler(w, s, alt);
      const r = new Leser(w.fertig());
      liesSpieler(r, ziel);
      expect(r.rest).toBe(0);
      const a = s as unknown as Record<string, unknown>;
      const b = ziel as unknown as Record<string, unknown>;
      for (const [name] of SPIELER_FELDER) expect(b[name], name).toBe(a[name]);
      // Ohne Änderung bleibt nur die Maske.
      const leer = new Schreiber();
      schreibeSpieler(leer, s, alt);
      expect(leer.laenge).toBe(Math.ceil(SPIELER_FELDER.length / 8));
    }
  });

  it('andere Spieler kommen auf wenige Millimeter genau an', () => {
    const z = new Zufall(8);
    for (let i = 0; i < 300; i++) {
      const s = zufallsSpieler(z);
      s.x = z.zwischen(-120, 120);
      s.y = z.zwischen(-20, 40);
      s.z = z.zwischen(-120, 120);
      s.vx = z.zwischen(-6, 6);
      s.gier = z.zwischen(-3.1, 3.1);
      s.neigung = z.zwischen(-1.5, 1.5);
      s.duck = z.f();
      const w = new Schreiber();
      schreibeAnderen(w, s, 100);
      const r = new Leser(w.fertig());
      const { nr, zustand } = liesAnderen(r);
      expect(r.rest).toBe(0);
      expect(nr).toBe(s.nr);
      expect(Math.abs(zustand.x - s.x)).toBeLessThan(0.0021);
      expect(Math.abs(zustand.y - s.y)).toBeLessThan(0.0021);
      expect(Math.abs(zustand.z - s.z)).toBeLessThan(0.0021);
      expect(Math.abs(zustand.gier - s.gier)).toBeLessThan(0.0001);
      expect(Math.abs(zustand.neigung - s.neigung)).toBeLessThan(0.0001);
    }
  });

  it('alle Ereignisse überstehen die Übertragung', () => {
    const alle: Ereignis[] = [
      { art: 'schuss', abgabe: { schuetze: 3, waffe: 8, ox: 1.5, oy: 2.25, oz: -30.5, gier: 0.5, neigung: -0.25, streuung: 0.3, seed: 4_000_000_001, anteil: 0 } },
      { art: 'schlag', nr: 2, x: 1, y: 2, z: 3, getroffen: -1 },
      { art: 'treffer', von: -1, an: 4, zone: 3, schaden: 77, ruestung: 5, waffe: -1, x: 4, y: 5, z: 6, tot: true },
      { art: 'aus', opfer: 1, taeter: 2, helfer: -1, waffe: 9, kopf: true, durchWand: false, x: 1, y: 2, z: 3, gier: 0.5, stoss: -0.5 },
      { art: 'schritt', nr: 1, x: 1, y: 0, z: 1, material: 13, leiter: true },
      { art: 'sprung', nr: 1, x: 1, y: 0, z: 1, material: 2 },
      { art: 'landung', nr: 1, x: 1, y: 0, z: 1, material: 2, wucht: 5.5 },
      { art: 'hand', nr: 1, x: 1, y: 0, z: 1, was: 3, waffe: 7 },
      { art: 'glas', scheibe: 300, x: 1, y: 2, z: 3 },
      { art: 'auftritt', nr: 9, gier: 1.25 },
    ];
    for (const e of alle) {
      const w = new Schreiber();
      schreibeEreignis(w, e);
      const r = new Leser(w.fertig());
      const da = liesEreignis(r);
      expect(r.rest).toBe(0);
      expect(da.art).toBe(e.art);
      const vergleiche = (a: Record<string, unknown>, b: Record<string, unknown>): void => {
        expect(Object.keys(b).sort()).toEqual(Object.keys(a).sort());
        for (const k of Object.keys(a)) {
          if (typeof a[k] === 'number') expect(b[k] as number, `${e.art}.${k}`).toBeCloseTo(a[k], 3);
          else if (typeof a[k] === 'object') vergleiche(a[k] as Record<string, unknown>, b[k] as Record<string, unknown>);
          else expect(b[k]).toBe(a[k]);
        }
      };
      vergleiche(e as unknown as Record<string, unknown>, da as unknown as Record<string, unknown>);
    }
  });

  it('Namen werden von Steuerzeichen befreit und gekürzt', () => {
    expect(saeubereName('  Leif\u0000\n  P  ')).toBe('Leif P');
    expect(saeubereName('a'.repeat(50))).toHaveLength(20);
    expect(saeubereName('\u202eabc')).toBe('abc');
    expect(saeubereName('🔌'.repeat(30))).toBe('🔌'.repeat(20));
  });
});

describe('Uhr des Clients', () => {
  /** Läuft enge Kreise, damit keine Wand im Weg ist. */
  const imKreis = {
    baue: (b: Befehl): void => {
      b.tasten = T_VOR;
      b.gier = ((b.nr * 0.1) % (2 * Math.PI)) - Math.PI;
    },
  };

  it.each([0, 80])('kommt bei %i ms Ping in Gang, auch wenn das Spiel vor dem allerersten Befehl angehalten wurde', (ping) => {
    const n = new Testnetz();
    const { klient } = n.klient('A', { ping, schwankung: 0, haenger: 0 }, imKreis);
    while (klient.letzterSchnappschuss < 0) n.laufe(1);
    // Der Raum lief beim Anhalten noch kurz weiter: Danach liegt er vor der Uhr des Clients.
    klient.verschiebeUhr(150);
    n.laufe(1500);
    const [x, z] = [klient.ich.x, klient.ich.z];
    n.laufe(300);
    expect(Math.hypot(klient.ich.x - x, klient.ich.z - z)).toBeGreaterThan(0.4);
  });

  it.each([0, 80])('holt bei %i ms Ping auf, wenn die eigene Uhr weit hinter den Raum fällt', (ping) => {
    const n = new Testnetz();
    const { klient } = n.klient('A', { ping, schwankung: 0, haenger: 0 }, imKreis);
    n.laufe(800);
    klient.verschiebeUhr(400);
    n.laufe(2500);
    const k = klient.korrekturen;
    const [x, z] = [klient.ich.x, klient.ich.z];
    n.laufe(300);
    expect(Math.hypot(klient.ich.x - x, klient.ich.z - z)).toBeGreaterThan(0.4);
    expect(klient.korrekturen - k).toBe(0);
  });

  it.each([
    [0, 400],
    [0, 1500],
    [80, 1500],
    [80, 6000],
  ])('bei %i ms Ping und %i ms Stillstand des Raums geht es danach zügig weiter', (ping, still) => {
    const n = new Testnetz();
    const { klient } = n.klient('A', { ping, schwankung: 0, haenger: 0 }, imKreis);
    n.laufe(800);
    n.raumSteht = true;
    n.laufe(still);
    n.raumSteht = false;
    n.laufe(1500);
    const k = klient.korrekturen;
    const [x, z] = [klient.ich.x, klient.ich.z];
    n.laufe(300);
    expect(Math.hypot(klient.ich.x - x, klient.ich.z - z)).toBeGreaterThan(0.4);
    expect(klient.korrekturen - k).toBe(0);
    expect(klient.naechste - n.raum.sim.takt).toBeLessThan(12);
  });

  it('wer in ein laufendes Spiel kommt, erfährt seine Blickrichtung', () => {
    const n = new Testnetz({ karte: 'talsperre', modus: 'match' });
    n.laufe(300);
    const { klient } = n.klient('A', RUHIG, imKreis);
    const gier: number[] = [];
    n.laufe(300, (jetzt) => {
      for (const { e } of klient.holeEreignisse(jetzt)) if (e.art === 'auftritt' && e.nr === klient.willkommen!.nr) gier.push(e.gier);
    });
    expect(gier.length).toBeGreaterThan(0);
    expect(Math.abs(gier[0]!)).toBeCloseTo(Math.PI / 2, 3);
  });
});
