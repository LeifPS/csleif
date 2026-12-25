import { describe, expect, it } from 'vitest';
import { neueDaten, waffenNr, type WaffenDaten } from '../shared/daten/daten.ts';
import { ladeKarte } from '../shared/karten/index.ts';
import { Zufall } from '../shared/mathe/zufall.ts';
import { kugelRichtung, type SchussAbgabe } from '../shared/sim/ballistik.ts';
import { PLATZ_NAHKAMPF, PLATZ_PRIMAER, PLATZ_SEKUNDAER, T_DUCKEN, T_LINKS, T_RECHTS, T_SCHLEICHEN, T_SPRUNG, T_VOR, T_ZURUECK, leererBefehl } from '../shared/sim/befehl.ts';
import { platzFrei } from '../shared/sim/bewegung.ts';
import { ANZAHL_GELENKE, ZONE_BEINE, ZONE_KOPF, berechneHaltung, trefferZone } from '../shared/sim/haltung.ts';
import { berechneStreuung, gibWaffe } from '../shared/sim/handhabung.ts';
import { neuerModus } from '../shared/sim/modi/index.ts';
import { Simulation } from '../shared/sim/simulation.ts';
import { koerperHoehe, waffenTempo, type Spieler } from '../shared/sim/spieler.ts';
import { folgen, huelle, quader, stehender, takt, tempoVon, umgebung } from './hilfe.ts';

const GRAD = Math.PI / 180;
const MS = 1000 / 60;
const daten = neueDaten();
const PLATZ = { primaer: PLATZ_PRIMAER, sekundaer: PLATZ_SEKUNDAER, nahkampf: PLATZ_NAHKAMPF } as const;
const waffe = (id: string): WaffenDaten => daten.waffen[waffenNr(id)]!;

/** Jemand mit dieser Waffe in der Hand, auf Wunsch am Zielfernrohr. */
function mit(w: WaffenDaten, zoom = false): Spieler {
  const s = stehender();
  s.amBoden = true;
  gibWaffe(s, waffenNr(w.id), daten);
  s.platz = PLATZ[w.platz];
  s.zoom = zoom ? 1 : 0;
  return s;
}

/** Ein Takt mit dem Tempo, das die Waffe erlaubt. */
const gehe = (s: Spieler, u: ReturnType<typeof umgebung>, tasten: number): void => takt(s, u, tasten, waffenTempo(s, daten));

/** Alle Waffen, die mit Zielfernrohr auch am Fernrohr. */
const mitUndOhneZoom = daten.waffen.flatMap((w): [string, WaffenDaten, boolean][] => (w.zoom.length > 0 ? [[w.id, w, false], [`${w.id} mit Zoom`, w, true]] : [[w.id, w, false]]));

describe('Anhalten', () => {
  /** Zeit in ms vom Loslassen bis zur vollen Genauigkeit und wie lange sie danach mindestens anhält. */
  function anhalten(w: WaffenDaten, zoom: boolean, danach: number): { bis: number; fenster: number } {
    const u = umgebung([]);
    const s = mit(w, zoom);
    const ruhe = berechneStreuung(s, w, daten);
    for (let i = 0; i < 90; i++) gehe(s, u, T_LINKS);
    expect(tempoVon(s), w.id).toBeCloseTo(waffenTempo(s, daten), 3);
    expect(berechneStreuung(s, w, daten), w.id).toBeCloseTo(ruhe + w.streuung.lauf, 6);
    let bis = 0;
    let fenster = 0;
    for (let i = 0; i < 40; i++) {
      gehe(s, u, danach);
      if (berechneStreuung(s, w, daten) > ruhe + 1e-9) {
        if (fenster > 0) break;
        bis++;
      } else fenster++;
    }
    return { bis: (bis + 1) * MS, fenster: fenster * MS };
  }

  it('Gegenlenken: mit jeder Waffe in unter 100 ms voll genau, und zwar lange genug für einen Schuss', () => {
    for (const [name, w, zoom] of mitUndOhneZoom) {
      if (w.klasse === 'nahkampf') continue;
      const { bis, fenster } = anhalten(w, zoom, T_RECHTS);
      expect(bis, name).toBeLessThan(100);
      expect(fenster, name).toBeGreaterThan(80);
    }
  });

  it('Loslassen: etwa 220 ms, mit schweren Waffen etwas weniger, immer deutlich langsamer als Gegenlenken', () => {
    for (const [name, w, zoom] of mitUndOhneZoom) {
      if (w.klasse === 'nahkampf') continue;
      const { bis } = anhalten(w, zoom, 0);
      // Am Zielfernrohr läuft man so langsam, dass auch das Ausrollen kürzer ist.
      expect(bis, name).toBeGreaterThan(zoom ? 100 : 180);
      expect(bis, name).toBeLessThan(240);
      expect(bis, name).toBeGreaterThan(anhalten(w, zoom, T_RECHTS).bis * 2);
    }
    expect(anhalten(waffe('lux'), false, 0).bis).toBeCloseTo(217, 0);
  });

  it('bremst so, wie man es von Hand rechnet, und steht nach 0,4 s wirklich still', () => {
    const verlauf = (danach: number, takte: number): number[] => {
      const u = umgebung([]);
      const s = mit(waffe('zange'));
      for (let i = 0; i < 90; i++) gehe(s, u, T_LINKS);
      return Array.from({ length: takte }, () => {
        gehe(s, u, danach);
        return -s.vx;
      });
    };
    // Je Takt nimmt die Reibung 5,46/60 = 9,1 %, Gegenlenken zusätzlich 34/60 = 0,567 m/s. Unter 1,8 m/s bremst die
    // Reibung gleichmäßig mit 1,8 × 9,1 % = 0,164 m/s je Takt.
    verlauf(T_RECHTS, 5).forEach((v, i) => expect(v).toBeCloseTo([4.5237, 3.5454, 2.6561, 1.8477, 1.1129][i]!, 3));
    const rollen = verlauf(0, 24);
    [5.0904, 4.6272, 4.2061, 3.8233].forEach((v, i) => expect(rollen[i]).toBeCloseTo(v, 3));
    expect(rollen[12]).toBeCloseTo(1.6184, 3);
    expect(Math.abs(rollen[22]!)).toBe(0);
  });
});

describe('Tempo', () => {
  /** Eingependeltes Tempo und Zahl der hörbaren Schritte in 5 s. */
  function dauerlauf(s: Spieler, tasten: number, u = umgebung([])): { tempo: number; schritte: number } {
    for (let i = 0; i < 90; i++) gehe(s, u, tasten);
    let schritte = 0;
    for (let i = 0; i < 300; i++) {
      gehe(s, u, tasten);
      if (folgen.schritt || folgen.leiterSchritt) schritte++;
    }
    return { tempo: tempoVon(s), schritte };
  }

  it('Laufen 5,6, Schleichen 2,8, Ducken 1,9 m/s, mit schwerer Waffe im selben Verhältnis langsamer; nur Laufen hört man', () => {
    expect(waffe('zange').tempo).toBe(1);
    for (const [name, w, zoom] of mitUndOhneZoom) {
      const faktor = zoom ? w.tempoZoom! : w.tempo;
      for (const richtung of [T_VOR, T_ZURUECK, T_LINKS | T_VOR]) {
        const lauf = dauerlauf(mit(w, zoom), richtung);
        expect(lauf.tempo, name).toBeCloseTo(5.6 * faktor, 2);
        // Ein Schritt alle 2,05 m.
        expect(Math.abs(lauf.schritte - (5.6 * faktor * 5) / 2.05), name).toBeLessThanOrEqual(1);
        const schleichen = dauerlauf(mit(w, zoom), richtung | T_SCHLEICHEN);
        expect([schleichen.tempo, schleichen.schritte], name).toEqual([expect.closeTo(2.8 * faktor, 2), 0]);
        const ducken = dauerlauf(mit(w, zoom), richtung | T_DUCKEN);
        expect([ducken.tempo, ducken.schritte], name).toEqual([expect.closeTo(1.9 * faktor, 2), 0]);
      }
    }
  });

  /** Dauerlauf, bei dem man im Winkel `grad` gegen eine lange Wand drückt. */
  function anDerWand(grad: number, tasten: number): { tempo: number; schritte: number } {
    const s = mit(waffe('zange'));
    s.x = -60;
    s.z = -1.6;
    s.gier = (grad - 90) * GRAD;
    return dauerlauf(s, tasten, umgebung([quader(-90, 0, -3, 90, 3, -2)]));
  }

  it('an einer Wand entlang gleitet man weiter, statt hängen zu bleiben, und läuft kaum schneller als frei', () => {
    for (const grad of [5, 15, 30, 45, 60]) {
      const { tempo } = anDerWand(grad, T_VOR);
      expect(tempo, `${grad}°`).toBeGreaterThan(5.6 * Math.cos(grad * GRAD));
      expect(tempo, `${grad}°`).toBeLessThan(5.6 * 1.05);
    }
  });

  it('Schleichen bleibt lautlos und Ducken langsam, auch wenn man dabei schräg gegen eine Wand drückt', () => {
    for (const grad of [15, 30, 45, 60]) {
      const schleichen = anDerWand(grad, T_VOR | T_SCHLEICHEN);
      expect(schleichen.schritte, `${grad}°`).toBe(0);
      expect(schleichen.tempo, `${grad}°`).toBeLessThan(2.8 * 1.06);
      expect(anDerWand(grad, T_VOR | T_DUCKEN).tempo, `${grad}°`).toBeLessThan(1.9 * 1.06);
    }
  });

  /** Luftlinie in 5 s beim Hoppeln: In der Luft lenkt man abwechselnd nach beiden Seiten und blickt immer in Flugrichtung. */
  function hoppeln(w: WaffenDaten, periode: number): number {
    const u = umgebung([]);
    const s = mit(w);
    s.x = -40;
    s.gier = -Math.PI / 2;
    for (let i = 0; i < 60; i++) gehe(s, u, T_VOR);
    const [x, z] = [s.x, s.z];
    for (let i = 0; i < 300; i++) {
      s.gier = Math.atan2(-s.vx, -s.vz);
      const seite = Math.floor(i / periode + 0.5) % 2 === 0 ? T_RECHTS : T_LINKS;
      gehe(s, u, seite | (s.amBoden || i % 2 === 0 ? T_SPRUNG : 0));
    }
    return Math.hypot(s.x - x, s.z - z);
  }

  it('dauerndes Springen geradeaus bringt mit keiner Waffe mehr als Laufen', () => {
    for (const w of daten.waffen) {
      const u = umgebung([]);
      const s = mit(w);
      for (let i = 0; i < 60; i++) gehe(s, u, T_VOR);
      const z = s.z;
      let spruenge = 0;
      for (let i = 0; i < 300; i++) {
        gehe(s, u, T_VOR | (s.amBoden ? T_SPRUNG : 0));
        if (folgen.sprung) spruenge++;
      }
      expect(spruenge, w.id).toBeGreaterThan(6);
      expect(z - s.z, w.id).toBeLessThan(5.6 * w.tempo * 5 * 1.001);
    }
  });

  it('auch mit Lenken in der Luft ist Hoppeln höchstens 10 % schneller als Laufen', () => {
    for (const w of daten.waffen) {
      for (const periode of [2, 4, 8, 14, 20]) expect(hoppeln(w, periode), `${w.id}, Seitenwechsel alle ${periode} Takte`).toBeLessThan(5.6 * w.tempo * 5 * 1.1);
    }
  });

  /** Läuft von einer 4 m hohen Kante auf eine Schräge darunter und gibt den Weg in den 5 s danach zurück, ab 6 m hinter der Kante. */
  function nachDemSturz(huepfen: boolean): number {
    const schraege = huelle([0, 0, -5], [0, 1.5, -5], [5, 0, -5], [0, 0, 5], [0, 1.5, 5], [5, 0, 5]);
    const u = umgebung([quader(-20, 0, -5, 0, 4, 5), schraege]);
    const s = stehender(-6, 4, 0);
    s.gier = -Math.PI / 2;
    const weiter = (): void => takt(s, u, T_VOR | (huepfen && s.amBoden && s.y < 3.5 ? T_SPRUNG : 0));
    for (let i = 0; i < 300 && s.x < 6; i++) weiter();
    const x = s.x;
    for (let i = 0; i < 300; i++) weiter();
    return s.x - x;
  }

  it('nach einem Sturz auf eine Schräge läuft man gleich wieder mit normalem Tempo', () => {
    expect(nachDemSturz(false)).toBeCloseTo(28, 0);
  });

  // Die Schräge lenkt die Fallgeschwindigkeit nach vorn um, und wer bei jeder Landung springt, umgeht die Reibung.
  it('Schwung aus einem Sturz auf eine Schräge lässt sich nicht mit Sprüngen über die Karte tragen', () => {
    expect(nachDemSturz(true)).toBeLessThan(28 * 1.1);
  });

  it('wer getroffen wird, ist kurz deutlich langsamer und nach 0,6 s wieder voll da', () => {
    const leer = { beginne: () => {}, steuere: () => false, vorTakt: () => {}, nachTakt: () => {}, beiAus: () => {} };
    const sim = new Simulation({ karte: ladeKarte('schiessstand'), modus: Object.assign(neuerModus('schiessstand'), leer), seed: 1 });
    const s = sim.neuerSpieler('Läufer', false);
    const gegner = sim.neuerSpieler('Gegner', false);
    sim.stelleAuf(s, 0, 0, -3, 0);
    sim.stelleAuf(gegner, 5, 0, 5, 0);
    const b = { ...leererBefehl(), tasten: T_VOR };
    for (let i = 0; i < 60; i++) sim.schritt([b]);
    expect(tempoVon(s)).toBeCloseTo(5.6, 2);
    sim.verletze(s, gegner, 20, 0, ZONE_BEINE, waffenNr('ohm'), s.x, s.y, s.z, false);
    const verlauf: number[] = [];
    for (let i = 0; i < 40; i++) {
      sim.schritt([b]);
      verlauf.push(tempoVon(s));
    }
    expect(Math.min(...verlauf.slice(0, 9))).toBeLessThan(3.8);
    expect(Math.min(...verlauf)).toBeGreaterThan(3);
    expect(verlauf[17]).toBeLessThan(5);
    expect(verlauf[36]).toBeCloseTo(5.6, 1);
  });
});

describe('Genauigkeit', () => {
  const u = umgebung([]);
  /** Zustand mitten im Laufen, im Sprung oder in Ruhe, wie er in der Bewegung wirklich entsteht. */
  function streuung(w: WaffenDaten, zoom: boolean, art: 'stand' | 'hocke' | 'lauf' | 'sprung'): number {
    const s = mit(w, zoom);
    for (let i = 0; i < 90; i++) gehe(s, u, art === 'lauf' ? T_LINKS : art === 'hocke' ? T_DUCKEN : 0);
    if (art === 'sprung') for (let i = 0; i < 12; i++) gehe(s, u, i === 0 ? T_SPRUNG : 0);
    return berechneStreuung(s, w, daten);
  }

  const gelenke = new Float64Array(ANZAHL_GELENKE * 3);
  /** Anteil der Kugeln in %, die ein stehendes Ziel treffen: irgendwo bei Schüssen auf die Brust, am Kopf bei Schüssen auf den Kopf. */
  function trefferanteil(grad: number, m: number): { koerper: number; kopf: number } {
    berechneHaltung({ x: 0, y: 0, z: -m, vx: 0, vz: 0, gier: Math.PI, neigung: 0, duck: 0, amBoden: true, gangPhase: 0, gangStaerke: 0 }, daten, gelenke);
    const z = new Zufall(m);
    const r = { x: 0, y: 0, z: 0 };
    const t = { t: 0, zone: 0 };
    const anteil = (hoehe: number, zaehlt: (zone: number) => boolean): number => {
      const a: SchussAbgabe = { schuetze: 0, waffe: 0, ox: 0, oy: 1.64, oz: 0, gier: 0, neigung: Math.atan2(hoehe - 1.64, m), streuung: grad, seed: 0, anteil: 0 };
      let n = 0;
      for (let i = 0; i < 4000; i++) {
        a.seed = z.u32();
        kugelRichtung(a, 0, r);
        if (trefferZone(gelenke, 0, 1.64, 0, r.x, r.y, r.z, t) && zaehlt(t.zone)) n++;
      }
      return n / 40;
    };
    return { koerper: anteil(1.25, () => true), kopf: anteil(1.66, (zone) => zone === ZONE_KOPF) };
  }

  it('der erste Schuss im Stand sitzt: Gewehre treffen jeden Kopf auf 50 m, Präzisionsgewehre auf 100 m, alle anderen auf 10 m', () => {
    for (const [name, w, zoom] of mitUndOhneZoom) {
      if (w.klasse === 'nahkampf' || w.klasse === 'flinte' || (w.zoom.length > 0 && !zoom)) continue;
      const grad = streuung(w, zoom, 'stand');
      expect(grad).toBeCloseTo(w.streuung.stand, 9);
      expect(trefferanteil(grad, w.klasse === 'gewehr' ? 50 : w.klasse === 'praezision' ? 100 : 10).kopf, name).toBe(100);
    }
  });

  it('Ducken ist genauer als Stehen, Laufen viel ungenauer, Springen am schlimmsten; nach der Landung dauert es 0,35 s', () => {
    for (const [name, w, zoom] of mitUndOhneZoom) {
      if (w.klasse === 'nahkampf') continue;
      const [hocke, stand, lauf, sprung] = (['hocke', 'stand', 'lauf', 'sprung'] as const).map((art) => streuung(w, zoom, art)) as [number, number, number, number];
      expect(hocke, name).toBeLessThan(stand);
      expect(lauf, name).toBeGreaterThan(stand * 1.2);
      expect(sprung, name).toBeGreaterThan(lauf);

      const s = mit(w, zoom);
      gehe(s, u, T_SPRUNG);
      while (!s.amBoden) gehe(s, u, 0);
      expect(berechneStreuung(s, w, daten), name).toBeGreaterThan(stand + w.streuung.landung * 0.8);
      for (let i = 0; i < 21; i++) gehe(s, u, 0);
      expect(berechneStreuung(s, w, daten), name).toBeCloseTo(stand, 6);
    }
  });

  it('im Laufen und Springen sind Gewehre unbrauchbar, Maschinenpistolen eingeschränkt brauchbar', () => {
    const zeilen = ['Treffer in % auf Körper/Kopf eines stehenden Ziels: Lauf 10 m, 20 m | Sprung 10 m, 20 m'];
    for (const [name, w, zoom] of mitUndOhneZoom) {
      if (w.klasse === 'nahkampf' || w.klasse === 'flinte') continue;
      const lauf = [10, 20].map((m) => trefferanteil(streuung(w, zoom, 'lauf'), m)) as [{ koerper: number; kopf: number }, { koerper: number; kopf: number }];
      const sprung = [10, 20].map((m) => trefferanteil(streuung(w, zoom, 'sprung'), m)) as typeof lauf;
      const text = (a: typeof lauf): string => a.map((x) => `${x.koerper.toFixed(0)}/${x.kopf.toFixed(0)}`.padStart(7)).join(' ');
      zeilen.push(`  ${name.padEnd(17)}${text(lauf)} | ${text(sprung)}`);

      if (w.klasse === 'gewehr' || w.klasse === 'mg' || w.klasse === 'praezision') {
        // Mit angelegtem Fernrohr geht man langsam, dafür ist die Kelvin etwas gutmütiger.
        const nachsicht = zoom ? 1.35 : 1;
        expect(lauf[0].koerper, name).toBeLessThan(40 * nachsicht);
        expect(lauf[1].koerper, name).toBeLessThan(20 * nachsicht);
        expect(lauf[0].kopf, name).toBeLessThan(11 * nachsicht);
        expect(lauf[1].kopf, name).toBeLessThan(5 * nachsicht);
        expect(sprung[0].koerper, name).toBeLessThan(20);
        expect(sprung[1].koerper, name).toBeLessThan(8);
        expect(sprung[0].kopf, name).toBeLessThan(5);
      } else if (w.klasse === 'mp') {
        expect(lauf[0].koerper, name).toBeGreaterThan(80);
        expect(lauf[0].kopf, name).toBeGreaterThan(20);
        expect(lauf[0].kopf, name).toBeLessThan(60);
        expect(lauf[1].koerper, name).toBeGreaterThan(35);
        expect(lauf[1].koerper, name).toBeLessThan(70);
        expect(sprung[0].koerper, name).toBeGreaterThan(20);
        expect(sprung[0].koerper, name).toBeLessThan(60);
        expect(sprung[1].koerper, name).toBeLessThan(30);
      }
    }
    console.log(zeilen.join('\n'));
  });
});

describe('Leitern', () => {
  /** Vier Meter hohe Leiter vor einer Kante. Ohne Wand kann man unter der Plattform hindurchgehen. */
  const leiter = (mitWand: boolean) => umgebung([quader(2, mitWand ? 0 : 3.7, -3, 6, 4, 3)], [{ min: [1.38, 0, -0.45], max: [2, 4.9, 0.45], nx: -1, nz: 0 }]);
  const davor = (x: number): Spieler => Object.assign(stehender(x), { gier: -Math.PI / 2 });

  it('tragen mit und ohne Wand dahinter, hinauf so schnell wie hinunter, geschlichen langsamer und lautlos', () => {
    for (const mitWand of [true, false]) {
      const u = leiter(mitWand);
      const klettern = (tasten: number, von: number, bis: number): { dauer: number; schritte: number } => {
        const s = davor(1.6 - 0.36);
        s.y = von;
        let [dauer, schritte] = [0, 0];
        while (Math.sign(bis - von) * (bis - s.y) > 0 && dauer < 400) {
          takt(s, u, tasten);
          expect(s.leiter, `bei ${s.y} m`).toBe(0);
          dauer++;
          if (folgen.leiterSchritt) schritte++;
        }
        return { dauer: dauer / 60, schritte };
      };
      for (const [tasten, von, bis] of [[T_VOR, 0.5, 3.4], [T_ZURUECK, 3.4, 0.5]] as const) {
        expect(klettern(tasten, von, bis)).toEqual({ dauer: expect.closeTo(1, 1), schritte: 3 });
        expect(klettern(tasten | T_SCHLEICHEN, von, bis)).toEqual({ dauer: expect.closeTo(1.93, 1), schritte: 0 });
      }
    }
  });

  it('oben steigt man ruhig auf die Plattform, statt darüber hinauszuschießen', () => {
    for (const mitWand of [true, false]) {
      const s = davor(0);
      const u = leiter(mitWand);
      let hoechstens = 0;
      let aufprall = 0;
      for (let i = 0; i < 300; i++) {
        takt(s, u, s.x > 3.5 ? 0 : T_VOR);
        hoechstens = Math.max(hoechstens, s.y);
        aufprall = Math.max(aufprall, folgen.landung);
      }
      expect([s.y, s.amBoden]).toEqual([expect.closeTo(4, 1), true]);
      expect(hoechstens).toBeLessThan(4.4);
      expect(aufprall).toBeLessThan(3.5);
    }
  });

  it('wer eine frei stehende Leiter im Sprung berührt, wird nicht auf die andere Seite gerissen', () => {
    const u = leiter(false);
    for (const [x, z] of [[3.5, 0], [2.3, -1.5], [2.3, 1.5]] as const) {
      const s = stehender(x, 0, z);
      s.gier = Math.atan2(s.x - 1.6, s.z);
      for (let i = 0; i < 90; i++) {
        const [vx, vz] = [s.x, s.z];
        takt(s, u, T_VOR | (i % 6 === 5 ? T_SPRUNG : 0));
        expect(Math.hypot(s.x - vx, s.z - vz), `Takt ${i} von x ${vx}`).toBeLessThan(0.15);
      }
    }
  });
});

describe('Ecken und Decken', () => {
  it('in keiner Innenecke bleibt man hängen, egal wie spitz sie ist und wie sie liegt', () => {
    const punkt = (grad: number, r: number): [number, number] => [Math.cos(grad * GRAD) * r, Math.sin(grad * GRAD) * r];
    /** Wand vom Ursprung aus in Richtung `grad`, nach außen einen halben Meter dick. */
    const wand = (grad: number, seite: number) => {
      const [ax, az] = punkt(grad, 12);
      const [qx, qz] = punkt(grad + 90 * seite, 0.5);
      return huelle([0, 0, 0], [0, 3, 0], [ax, 0, az], [ax, 3, az], [qx, 0, qz], [qx, 3, qz], [ax + qx, 0, az + qz], [ax + qx, 3, az + qz]);
    };
    for (const oeffnung of [25, 45, 90, 135, 160]) {
      for (let lage = 0; lage < 360; lage += 22.5) {
        const u = umgebung([wand(lage, -1), wand(lage + oeffnung, 1)]);
        const [x, z] = punkt(lage + oeffnung / 2, 5);
        const s = stehender(x, 0, z);
        s.gier = Math.atan2(x, z);
        const name = `Ecke ${oeffnung}° in Lage ${lage}°`;
        for (let i = 0; i < 120; i++) {
          takt(s, u, T_VOR | (i % 40 < 20 ? 0 : i < 60 ? T_LINKS : T_RECHTS) | (i === 90 ? T_SPRUNG : 0));
          expect(platzFrei(u, s.x, s.y, s.z, 0.36, koerperHoehe(s, daten)), name).toBe(true);
        }
        for (let i = 0; i < 40; i++) takt(s, u, 0);
        const [vx, vz] = [s.x, s.z];
        for (let i = 0; i < 40; i++) takt(s, u, T_ZURUECK);
        expect(Math.hypot(s.x - vx, s.z - vz), name).toBeGreaterThan(2);
      }
    }
  });

  it('unter niedrigen Decken steht man nur so weit auf, wie Platz ist, und kommt immer wieder heraus', () => {
    for (const decke of [1.31, 1.4, 1.5, 1.65, 1.79]) {
      const u = umgebung([quader(2, decke, -3, 8, 3, 3)]);
      const s = stehender();
      s.gier = -Math.PI / 2;
      const gehen = (n: number, tasten: number): void => {
        for (let i = 0; i < n; i++) {
          takt(s, u, tasten);
          expect(platzFrei(u, s.x, s.y, s.z, 0.36, koerperHoehe(s, daten)), `Decke ${decke} m bei x ${s.x}`).toBe(true);
        }
      };
      gehen(20, T_DUCKEN);
      gehen(150, T_VOR | T_DUCKEN);
      expect(s.x).toBeGreaterThan(4);
      expect(s.x).toBeLessThan(5.5);
      gehen(60, 0);
      // Höchstens 4 cm Luft: Aufgestanden wird in Schritten von einem Zwölftel.
      const hoehe = koerperHoehe(s, daten);
      expect(hoehe).toBeLessThanOrEqual(decke);
      expect(hoehe).toBeGreaterThan(decke - 0.05);
      gehen(30, T_SPRUNG);
      gehen(300, T_VOR);
      expect(s.x).toBeGreaterThan(9);
      expect(s.duck).toBe(0);
    }
    // 1,29 m sind zu niedrig, auch geduckt.
    const zu = umgebung([quader(2, 1.29, -3, 8, 3, 3)]);
    const s = stehender();
    s.gier = -Math.PI / 2;
    for (let i = 0; i < 200; i++) takt(s, zu, T_VOR | T_DUCKEN);
    expect(s.x).toBeLessThan(1.65);
  });

  it('wer sich in der Luft duckt und unter eine Kante gerät, steht dort nicht in die Decke hinein auf', () => {
    const z = new Zufall(3);
    for (let versuch = 0; versuch < 400; versuch++) {
      const kante = z.zwischen(1.35, 2.6);
      const u = umgebung([quader(z.zwischen(1, 2.5), kante, -3, 9, kante + 1, 3), quader(4, 0, -3, 9, z.zwischen(0.1, 1), 3)]);
      const s = stehender();
      s.gier = -Math.PI / 2;
      const [sprung, ducken, los] = [z.ganzBis(5, 40), z.ganzBis(5, 60), z.ganzBis(5, 60)];
      for (let i = 0; i < 150; i++) {
        takt(s, u, T_VOR | (i === sprung ? T_SPRUNG : 0) | (i > ducken && i < ducken + los ? T_DUCKEN : 0));
        if (!platzFrei(u, s.x, s.y, s.z, 0.36, koerperHoehe(s, daten))) expect.fail(`Versuch ${versuch}, Takt ${i}: steckt bei ${s.x}, ${s.y}, geduckt ${s.duck}`);
      }
    }
  });
});
