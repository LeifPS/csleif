import { describe, expect, it } from 'vitest';
import { waffenNr } from '../shared/daten/daten.ts';
import { ladeKarte } from '../shared/karten/index.ts';
import { Zufall } from '../shared/mathe/zufall.ts';
import type { EingabeQuelle } from '../shared/netz/klient.ts';
import { schreibeHallo } from '../shared/netz/nachrichten.ts';
import { Schreiber } from '../shared/netz/puffer.ts';
import { T_DUCKEN, T_FEUER, T_LINKS, T_NACHLADEN, T_RECHTS, T_SCHLEICHEN, T_SPRUNG, T_VOR, T_ZURUECK, leererBefehl, type Befehl } from '../shared/sim/befehl.ts';
import type { SchussAbgabe } from '../shared/sim/ballistik.ts';
import { AS_WAFFE } from '../shared/sim/modi/schiessstand.ts';
import { neuerModus } from '../shared/sim/modi/index.ts';
import { Simulation } from '../shared/sim/simulation.ts';
import { RUHIG, Testnetz, type Netzlage } from './netzwerk.ts';

/** Wilde, aber wiederholbare Eingaben: laufen, springen, ducken, umsehen, schießen, nachladen, Waffe wechseln. */
function wild(seed: number, waffenwechsel = true): EingabeQuelle {
  const z = new Zufall(seed);
  let tasten = 0;
  let gier = 0;
  let neigung = 0;
  return {
    baue(b: Befehl): void {
      if (z.wahr(0.06)) {
        tasten = 0;
        for (const t of [T_VOR, T_ZURUECK, T_LINKS, T_RECHTS]) if (z.wahr(0.4)) tasten |= t;
        if (z.wahr(0.15)) tasten |= T_DUCKEN;
        if (z.wahr(0.15)) tasten |= T_SCHLEICHEN;
        if (z.wahr(0.4)) tasten |= T_FEUER;
      }
      b.tasten = tasten;
      if (z.wahr(0.03)) b.tasten |= T_SPRUNG;
      if (z.wahr(0.01)) b.tasten |= T_NACHLADEN;
      if (waffenwechsel && z.wahr(0.01)) b.platz = z.ganzBis(1, 3);
      gier += z.glocke() * 0.05;
      neigung = Math.max(-1, Math.min(1, neigung + z.glocke() * 0.02));
      b.gier = gier;
      b.neigung = neigung;
      if ((tasten & T_FEUER) !== 0 && z.wahr(0.1)) {
        b.klick = true;
        b.klickAnteil = z.f();
        b.klickGier = gier;
        b.klickNeigung = neigung;
      }
    },
  };
}

describe('Determinismus', () => {
  const laufe = (seed: number, eingabe: number, takte: number): number[] => {
    const sim = new Simulation({ karte: ladeKarte('schiessstand'), modus: neuerModus('schiessstand'), seed });
    const spieler = [0, 1].map((i) => {
      const s = sim.neuerSpieler(`Test ${i}`, false);
      sim.modus.tritBei(sim, s);
      return { s, q: wild(eingabe + i) };
    });
    const summen: number[] = [];
    for (let i = 0; i < takte; i++) {
      const befehle: Befehl[] = [];
      for (const { s, q } of spieler) {
        const b = leererBefehl();
        q.baue(b, 0, 1);
        befehle[s.nr] = b;
      }
      sim.schritt(befehle);
      if (i % 600 === 599) summen.push(sim.pruefsumme());
    }
    return summen;
  };

  it('dieselbe Eingabefolge mit gleichem Seed ergibt zweimal denselben Endzustand', () => {
    const a = laufe(42, 7, 6000);
    const b = laufe(42, 7, 6000);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
  });

  it('anderer Seed oder andere Eingaben ergeben einen anderen Zustand', () => {
    const a = laufe(42, 7, 1200);
    expect(laufe(43, 7, 1200)).not.toEqual(a);
    expect(laufe(42, 8, 1200)).not.toEqual(a);
  });
});

describe('Raum und Klient', () => {
  it('ohne Verzögerung stimmt die Vorhersage nach dem Einschwingen immer', () => {
    const netz = new Testnetz();
    const t = netz.klient('Test', RUHIG, wild(3));
    netz.laufe(1500);
    const davor = t.klient.korrekturen;
    netz.laufe(20_000);
    expect(t.klient.willkommen?.karte).toBe('schiessstand');
    expect(t.klient.korrekturen).toBe(davor);
    expect(t.klient.naechste).toBeGreaterThan(1200);
  });

  const lagen: [string, Netzlage, number][] = [
    ['40 ms', { ping: 40, schwankung: 3, haenger: 0 }, 2],
    ['80 ms mit Schwankung', { ping: 80, schwankung: 12, haenger: 0 }, 4],
    ['150 ms mit Schwankung und 2 % Hängern', { ping: 150, schwankung: 20, haenger: 0.02 }, 40],
  ];
  for (const [name, lage, erlaubt] of lagen) {
    it(`bei ${name} Ping bleibt die Vorhersage fast immer richtig`, () => {
      const netz = new Testnetz({ abstand: 2 });
      const t = netz.klient('Test', lage, wild(5), {}, { je: 30 });
      netz.laufe(4000);
      const davor = t.klient.korrekturen;
      netz.laufe(30_000);
      expect(t.klient.korrekturen - davor).toBeLessThanOrEqual(erlaubt);
      expect(t.klient.laufzeit).toBeGreaterThan(lage.ping * 0.9);
      expect(t.klient.laufzeit).toBeLessThan(lage.ping + 60);
      // Die eigene Uhr läuft nur so weit voraus wie nötig.
      const voraus = t.klient.naechste - netz.raum.sim.takt;
      expect(voraus).toBeGreaterThan(0);
      expect(voraus * 16.7).toBeLessThan(lage.ping / 2 + lage.schwankung + (lage.haenger > 0 ? 160 : 70));
    });
  }

  it('höchstens 30 Nachrichten je Sekunde, auch bei 240 Bildern', () => {
    const netz = new Testnetz({ abstand: 2 });
    let zahl = 0;
    const t = netz.klient('Test', { ping: 40, schwankung: 0, haenger: 0 }, wild(9), {}, { je: 30, fps: 240 });
    netz.laufe(2000);
    const echt = t.kanal.empfange.bind(t.kanal);
    t.kanal.empfange = (d) => {
      zahl++;
      echt(d);
    };
    netz.laufe(10_000);
    expect(zahl).toBeLessThanOrEqual(305);
    expect(zahl).toBeGreaterThan(250);
  });

  it('eigene Schüsse erscheinen sofort und genau einmal, der Raum zählt gleich viele', () => {
    const netz = new Testnetz({ abstand: 2 });
    const schuesse: SchussAbgabe[] = [];
    const t = netz.klient('Test', { ping: 80, schwankung: 8, haenger: 0 }, wild(21, false), { eigenerSchuss: (_w, a) => schuesse.push(a) }, { je: 30 });
    netz.laufe(30_000);
    const s = t.kanal.spieler!;
    const gezaehlt = netz.raum.sim.statistik[s.nr]!.schuesse;
    expect(gezaehlt).toBeGreaterThan(60);
    expect(Math.abs(schuesse.length - gezaehlt)).toBeLessThanOrEqual(3);
    expect(new Set(schuesse.map((a) => a.seed)).size).toBe(schuesse.length);
  });

  it('wer bei 80 ms Ping auf ein laufendes Ziel hält, trifft das gesehene Bild', () => {
    const netz = new Testnetz({ abstand: 2 });
    const treffer: number[] = [];
    const ziel = 5;
    const zustand = { x: 0, y: 0, z: 0, vx: 0, vz: 0, gier: 0, neigung: 0, duck: 0, amBoden: true, gangPhase: 0, gangStaerke: 0, waffe: 0, hand: 0, handAnteil: 0, leiter: false, zoom: false, ueberlader: false };
    let gier = 0;
    let neigung = 0;
    let schiess = false;
    const t = netz.klient(
      'Test',
      { ping: 80, schwankung: 5, haenger: 0 },
      {
        baue(b, beginn, dauer) {
          // Zielt auf die Brust genau dort, wo das Ziel in diesem Augenblick gezeigt wird.
          const da = t.klient.holeAnderen(ziel, beginn + dauer * 0.5, zustand);
          const s = t.klient.ich;
          if (da) {
            const dx = zustand.x - s.x;
            const dy = zustand.y + 1.32 - (s.y + 1.64);
            const dz = zustand.z - s.z;
            gier = Math.atan2(-dx, -dz);
            neigung = Math.atan2(dy, Math.hypot(dx, dz));
          }
          b.gier = gier;
          b.neigung = neigung;
          if (schiess && da && b.nr % 40 === 0) {
            b.klick = true;
            b.klickAnteil = 0.5;
            b.klickGier = gier;
            b.klickNeigung = neigung;
          }
        },
      },
      { ereignis: (e) => e.art === 'treffer' && treffer.push(e.an) },
      { je: 30 },
    );
    netz.laufe(3000);
    t.klient.aktion(AS_WAFFE, waffenNr('candela'));
    netz.laufe(3000);
    // Zielfernrohr gibt es hier nicht: Streuung ausschalten, es geht nur um den Lag-Ausgleich.
    for (const d of [netz.raum.sim.daten, t.klient.daten]) Object.assign(d.waffen[waffenNr('candela')]!.streuung, { stand: 0, hocke: 0, ohneZoom: 0, proSchuss: 0, max: 0, lauf: 0 });
    schiess = true;
    netz.laufe(20_000);
    const st = netz.raum.sim.statistik[t.kanal.spieler!.nr]!;
    expect(st.schuesse).toBeGreaterThan(6);
    expect(st.treffer / st.schuesse).toBeGreaterThan(0.85);
  });

  it('Wiedereinstieg mit Marke landet auf demselben Platz', () => {
    const netz = new Testnetz();
    const a = netz.klient('Leif', RUHIG, wild(1));
    netz.laufe(1000);
    const nr = a.klient.willkommen!.nr;
    const marke = a.klient.willkommen!.marke;
    a.trenne();
    netz.laufe(500);
    const b = netz.klient('Leif', RUHIG, wild(2), {}, { marke });
    netz.laufe(1000);
    expect(b.klient.willkommen!.nr).toBe(nr);
    const c = netz.klient('Fremd', RUHIG, wild(2), {}, { marke });
    netz.laufe(500);
    expect(c.klient.willkommen!.nr).not.toBe(nr);
  });

  it('falsche Version und Datenmüll werden höflich abgewiesen, der Raum läuft weiter', () => {
    const netz = new Testnetz();
    const gruende: string[] = [];
    const kanal = netz.raum.verbinde({ sende: () => {}, schliesse: (g) => gruende.push(g) });
    const w = new Schreiber();
    schreibeHallo(w, { protokoll: 250, name: 'Alt', marke: '' });
    kanal.empfange(w.fertig());
    const muell = netz.raum.verbinde({ sende: () => {}, schliesse: (g) => gruende.push(g) });
    muell.empfange(new Uint8Array([99, 1, 2, 3]));
    muell.empfange(new Uint8Array([1]));
    expect(gruende).toHaveLength(2);
    expect(netz.raum.kanaele).toHaveLength(0);
    netz.laufe(100);
    expect(netz.raum.sim.takt).toBeGreaterThan(5);
  });
});
