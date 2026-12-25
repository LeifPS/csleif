import { describe, expect, it } from 'vitest';
import { neueDaten, waffenNr, type Daten, type WaffenDaten } from '../shared/daten/daten.ts';
import { kugelRichtung, type SchussAbgabe } from '../shared/sim/ballistik.ts';
import { PLATZ_NAHKAMPF, PLATZ_PRIMAER, PLATZ_SEKUNDAER, T_FEUER, T_LINKS, T_NACHLADEN, T_RECHTS, T_VOR, T_ZWEIT, leererBefehl, type Befehl } from '../shared/sim/befehl.ts';
import { HG_LEER, HG_PATRONE, aktiveReserve, aktivesMagazin, berechneStreuung, gibWaffe, type HandUmgebung } from '../shared/sim/handhabung.ts';
import { rechneSpieler } from '../shared/sim/simulation.ts';
import { waffenTempo } from '../shared/sim/spieler.ts';
import { folgen, stehender, tempoVon, umgebung } from './hilfe.ts';

const GRAD = Math.PI / 180;
/** Der Versuch beginnt nicht bei Takt 0, damit Fehler zwischen Uhrzeit und Dauer auffallen. */
const START = 1000;
const PLATZ = { primaer: PLATZ_PRIMAER, sekundaer: PLATZ_SEKUNDAER, nahkampf: PLATZ_NAHKAMPF } as const;

/** Ein Spieler mit Waffe auf freier Fläche. Alle Zeiten zählen in Takten ab Beginn des Versuchs. */
function stand(id: string, seed = 1, daten: Daten = neueDaten()) {
  const s = stehender();
  s.amBoden = true;
  const nr = waffenNr(id);
  const w = daten.waffen[nr]!;
  gibWaffe(s, nr, daten);
  s.platz = PLATZ[w.platz];
  const schuesse: { zeit: number; a: SchussAbgabe }[] = [];
  const schlaege: number[] = [];
  const geraeusche: { zeit: number; art: number }[] = [];
  const hand: HandUmgebung = {
    daten,
    takt: START,
    seed,
    schuss: (_s, _w, a) => schuesse.push({ zeit: hand.takt - START + a.anteil, a }),
    nahkampf: (_s, _w, a) => schlaege.push(hand.takt - START + a.anteil),
    handGeraeusch: (_s, art) => geraeusche.push({ zeit: hand.takt - START, art }),
  };
  const u = { ...umgebung([]), daten };
  const takt = (b: Partial<Befehl> = {}): void => {
    const blick = { gier: b.gier ?? s.gier, neigung: b.neigung ?? s.neigung };
    rechneSpieler(s, { ...leererBefehl(), ...blick, klickGier: blick.gier, klickNeigung: blick.neigung, ...b }, hand, u, folgen);
    hand.takt++;
  };
  return {
    s,
    w,
    daten,
    schuesse,
    schlaege,
    geraeusche,
    takt,
    warte: (n: number, b?: Partial<Befehl>): void => {
      for (let i = 0; i < n; i++) takt(b);
    },
    magazin: (): number => aktivesMagazin(s),
    reserve: (): number => aktiveReserve(s),
    zeiten: (): number[] => schuesse.map((x) => x.zeit),
  };
}

const klick = (anteil = 0): Partial<Befehl> => ({ klick: true, klickAnteil: anteil, tasten: T_FEUER });
const HALTEN: Partial<Befehl> = { tasten: T_FEUER };

const waffen = neueDaten().waffen;
const mitModus = (m: WaffenDaten['modus']): WaffenDaten[] => waffen.filter((w) => w.modus === m && w.klasse !== 'nahkampf');
const abstand = (w: WaffenDaten): number => 3600 / w.schussProMinute;

/** Richtung einer Kugel vom Auge aus, in Grad rechts und oberhalb der waagerechten Blickrichtung `gier`. */
function abweichung(a: SchussAbgabe, gier: number): [number, number] {
  const r = { x: 0, y: 0, z: 0 };
  kugelRichtung(a, 0, r);
  const vorn = -r.x * Math.sin(gier) - r.z * Math.cos(gier);
  const rechts = r.x * Math.cos(gier) - r.z * Math.sin(gier);
  return [Math.atan2(rechts, vorn) / GRAD, Math.asin(r.y) / GRAD];
}

describe('Feuerrate', () => {
  it('Dauerfeuer hält die Schüsse je Minute über 10 s genau ein, auch nach einem Klick mitten im Takt', () => {
    for (const vorlage of mitModus('dauer')) {
      for (const anteil of [0, 0.37, 0.93]) {
        const daten = neueDaten();
        daten.waffen[waffenNr(vorlage.id)]!.magazin = 5000;
        const h = stand(vorlage.id, 1, daten);
        h.takt(klick(anteil));
        h.warte(600, HALTEN);
        // Knapp vor 10 s gezählt: Bei Baud fällt ein Schuss genau auf die Grenze.
        const inZehnSekunden = h.zeiten().filter((t) => t < anteil + 599.9);
        expect(inZehnSekunden.length, vorlage.id).toBe(Math.ceil(599.9 / abstand(vorlage)));
        inZehnSekunden.forEach((t, i) => expect(Math.abs(t - anteil - i * abstand(vorlage)), `${vorlage.id} Schuss ${i}`).toBeLessThan(0.02));
      }
    }
  });

  it('halbautomatische Waffen feuern je Klick einmal, und Hämmern ist nie schneller als die Feuerrate', () => {
    for (const vorlage of mitModus('einzeln')) {
      const gehalten = stand(vorlage.id);
      gehalten.takt(klick());
      gehalten.warte(200, HALTEN);
      expect(gehalten.schuesse.length, vorlage.id).toBe(1);

      const daten = neueDaten();
      daten.waffen[waffenNr(vorlage.id)]!.magazin = 5000;
      const h = stand(vorlage.id, 1, daten);
      for (let i = 0; i < 600; i++) h.takt(klick(((i * 7) % 10) / 10));
      const z = h.zeiten();
      for (let i = 1; i < z.length; i++) expect(z[i]! - z[i - 1]!, vorlage.id).toBeGreaterThan(abstand(vorlage) - 0.001);
      // Der Klick im richtigen Takt kommt höchstens einen Takt später.
      expect(z.length).toBeGreaterThanOrEqual(Math.floor(600 / (abstand(vorlage) + 1)));
    }
  });

  it('ein etwas zu früher Klick zählt genau ab Feuerbereitschaft, ein viel zu früher gar nicht', () => {
    for (const [vorher, erwartet] of [
      [5, [0, 20]],
      [10, [0]],
    ] as const) {
      const h = stand('joule');
      h.takt(klick());
      h.warte(19 - vorher);
      h.takt(klick());
      h.warte(60);
      expect(h.zeiten()).toEqual(erwartet);
    }
  });

  it('Gray feuert je Klick genau drei Schuss, gehalten im festen Rhythmus, und lässt sich nicht unterbrechen', () => {
    const d = 3600 / 850;
    const kurz = stand('gray');
    kurz.takt(klick(0.25));
    kurz.takt();
    kurz.takt(klick());
    kurz.takt({ tasten: T_NACHLADEN });
    kurz.warte(60);
    expect(kurz.schuesse.length).toBe(3);
    [0.25, 0.25 + d, 0.25 + 2 * d].forEach((t, i) => expect(kurz.zeiten()[i]).toBeCloseTo(t, 2));

    const lang = stand('gray');
    lang.takt(klick());
    lang.warte(260, HALTEN);
    expect(lang.schuesse.length).toBe(24);
    lang.zeiten().forEach((t, i) => expect(t, `Schuss ${i}`).toBeCloseTo(Math.floor(i / 3) * (2 * d + 18) + (i % 3) * d, 1));

    // Vier Patronen: eine volle Salve, danach fällt nur noch ein Schuss.
    const rest = stand('gray');
    rest.s.primMag = 4;
    rest.s.primRes = 0;
    rest.takt(klick());
    rest.warte(120, HALTEN);
    expect(rest.schuesse.length).toBe(4);
    expect(rest.zeiten()[3]).toBeCloseTo(2 * d + 18, 1);
  });

  it('die Isolierzange schlägt höchstens 130-mal je Minute', () => {
    const h = stand('zange');
    h.warte(600, HALTEN);
    expect(h.schlaege.length).toBe(Math.ceil(130 / 6));
    h.schlaege.forEach((t, i) => expect(t).toBeCloseTo((i * 3600) / 130, 1));
  });

  it('vor der Freigabe steht man still und schießt nicht, danach sofort', () => {
    const h = stand('ampere');
    h.s.laufenAb = START + 30;
    h.s.feuernAb = START + 30;
    h.warte(30, { tasten: T_FEUER | T_VOR });
    expect([h.s.x, h.s.z]).toEqual([0, 0]);
    expect(h.schuesse).toEqual([]);
    h.warte(10, { tasten: T_FEUER | T_VOR });
    expect(h.zeiten()[0]).toBe(30);
    expect(h.s.z).toBeLessThan(-0.1);
  });
});

describe('Der Schuss gehört zum Augenblick des Klicks', () => {
  it('Klick mitten im Takt: Zeitpunkt, Blick und Standort des Klicks gelten', () => {
    const h = stand('lux');
    h.warte(30, { tasten: T_RECHTS });
    const vorletzter = h.s.x;
    h.takt({ tasten: T_RECHTS });
    const letzter = h.s.x;
    h.takt({ ...klick(0.6), tasten: T_FEUER | T_RECHTS, gier: 0.9, klickGier: 0.4, klickNeigung: -0.2 });
    const { zeit, a } = h.schuesse[0]!;
    expect(zeit).toBeCloseTo(31.6, 9);
    expect(a.gier).toBeCloseTo(0.4, 9);
    expect(a.neigung).toBeCloseTo(-0.2, 9);
    expect(letzter - vorletzter).toBeGreaterThan(0.08);
    expect(a.ox).toBeCloseTo(vorletzter + (letzter - vorletzter) * 0.6, 5);
    expect(a.oy).toBeCloseTo(1.64, 2);
  });

  it('Dauerfeuer in der Drehung folgt dem Blick zwischen den Takten, auch über 180° hinweg', () => {
    const h = stand('ampere');
    h.takt({ ...klick(0.5), gier: 3.1 });
    h.warte(5, { ...HALTEN, gier: 3.1 });
    // Der nächste Schuss fällt 6,207 Takte nach dem ersten, also bei 0,707 im siebten Takt.
    h.takt({ ...HALTEN, gier: -3.1 });
    const a = h.schuesse[1]!.a;
    expect(a.anteil).toBeCloseTo(0.707, 2);
    const drehung = 2 * Math.PI - 6.2;
    const muster = h.w.rueckstoss.muster[1]![0]! * GRAD;
    expect(a.gier).toBeCloseTo(3.1 + drehung * 0.7069 - muster, 3);
  });
});

describe('Rückstoß', () => {
  it('Dauerfeuer folgt Schuss für Schuss dem Muster der Waffe, bei jedem Seed gleich', () => {
    for (const vorlage of [...mitModus('dauer'), ...mitModus('salve')]) {
      expect(vorlage.rueckstoss.muster.length, `${vorlage.id}: ein Punkt je Patrone`).toBe(vorlage.magazin);
      if (vorlage.modus !== 'dauer') continue;
      for (const seed of [1, 99]) {
        const daten = neueDaten();
        Object.assign(daten.waffen[waffenNr(vorlage.id)]!.streuung, { stand: 0, proSchuss: 0 });
        const h = stand(vorlage.id, seed, daten);
        h.takt({ ...klick(0.2), gier: 0.7 });
        h.warte(Math.ceil(vorlage.magazin * abstand(vorlage)), { ...HALTEN, gier: 0.7 });
        expect(h.schuesse.length).toBe(vorlage.magazin);
        h.schuesse.forEach(({ a }, i) => {
          const [rechts, hoch] = abweichung(a, 0.7);
          expect(rechts, `${vorlage.id} Schuss ${i} rechts`).toBeCloseTo(vorlage.rueckstoss.muster[i]![0]!, 3);
          expect(hoch, `${vorlage.id} Schuss ${i} hoch`).toBeCloseTo(vorlage.rueckstoss.muster[i]![1]!, 3);
        });
      }
    }
  });

  it('mit Streuung liegt die Mitte vieler Salven auf dem Muster, und jede Kugel nah daran', () => {
    const RUNDEN = 240;
    for (const id of ['ampere', 'ohm']) {
      const w = waffen[waffenNr(id)]!;
      const summe = w.rueckstoss.muster.map(() => [0, 0] as [number, number]);
      const kegel: number[] = [];
      let weg = 0;
      for (let seed = 0; seed < RUNDEN; seed++) {
        const h = stand(id, seed * 977 + 5);
        h.takt(klick());
        h.warte(Math.ceil(w.magazin * abstand(w)), HALTEN);
        h.schuesse.forEach(({ a }, i) => {
          const [rechts, hoch] = abweichung(a, 0);
          const [mx, my] = w.rueckstoss.muster[i]! as [number, number];
          const daneben = Math.hypot(rechts - mx, hoch - my);
          expect(daneben, `${id} Schuss ${i}`).toBeLessThan(a.streuung * 1.02);
          weg += daneben;
          summe[i]![0] += rechts - mx;
          summe[i]![1] += hoch - my;
          kegel[i] = a.streuung;
        });
      }
      // Je Achse streut eine Kugel mit 0,46 Kegelradien, das Mittel aus 240 also mit 0,03. Erlaubt ist das Vierfache.
      summe.forEach(([x, y], i) => {
        expect(Math.abs(x / RUNDEN), `${id} Schuss ${i} rechts`).toBeLessThan(kegel[i]! * 0.12);
        expect(Math.abs(y / RUNDEN), `${id} Schuss ${i} hoch`).toBeLessThan(kegel[i]! * 0.12);
      });
      const hoehe = Math.max(...w.rueckstoss.muster.map((m) => m[1]!));
      expect(weg / (RUNDEN * w.magazin), `${id}: Streuung klein gegen das Muster`).toBeLessThan(hoehe * 0.08);
    }
  });

  it('gleicher Seed ergibt dieselben Kugeln, ein anderer Seed andere', () => {
    const salve = (seed: number): string => {
      const h = stand('ohm', seed);
      h.takt(klick());
      h.warte(60, HALTEN);
      return JSON.stringify(h.schuesse.map((x) => abweichung(x.a, 0)));
    };
    expect(salve(4)).toBe(salve(4));
    expect(salve(4)).not.toBe(salve(5));
  });

  it('die Streuung wächst im Dauerfeuer langsam und höchstens bis zur Grenze der Waffe', () => {
    for (const w of mitModus('dauer')) {
      const h = stand(w.id);
      h.takt(klick());
      h.warte(Math.ceil(w.magazin * abstand(w)), HALTEN);
      const kegel = h.schuesse.map((x) => x.a.streuung);
      expect(kegel[0]).toBeCloseTo(w.streuung.stand, 6);
      expect(kegel[1]).toBeCloseTo(w.streuung.stand + w.streuung.proSchuss, 6);
      for (let i = 1; i < kegel.length; i++) expect(kegel[i]).toBeGreaterThanOrEqual(kegel[i - 1]! - 1e-9);
      expect(kegel.at(-1)).toBeCloseTo(w.streuung.stand + Math.min(w.streuung.max, w.streuung.proSchuss * (w.magazin - 1)), 5);
    }
  });

  it('erholt sich nach dem Loslassen: erst nach kurzer Pause, dann stetig, nach spätestens 1 s ganz', () => {
    for (const w of [...mitModus('dauer'), ...mitModus('salve')]) {
      const h = stand(w.id);
      h.takt(klick());
      while (h.magazin() > 0) h.takt(HALTEN);
      const voll = h.s.stufe;
      expect(voll).toBeGreaterThan(w.modus === 'dauer' ? w.magazin - 1.01 : 2);
      const ruhe = Math.floor(w.rueckstoss.erholungAb * 60) - 2;
      h.warte(ruhe);
      expect(h.s.stufe, `${w.id} in der Pause`).toBe(voll);
      let vorher = voll;
      let bis = ruhe;
      while (h.s.stufe > 0 && bis < 200) {
        h.takt();
        bis++;
        expect(h.s.stufe).toBeLessThanOrEqual(vorher);
        vorher = h.s.stufe;
      }
      expect(bis / 60, `${w.id} Erholung in s`).toBeGreaterThan(0.2);
      expect(bis / 60, `${w.id} Erholung in s`).toBeLessThan(1);
      h.warte(20);
      expect(berechneStreuung(h.s, w, h.daten), w.id).toBeLessThan(w.streuung.stand + 0.03);
    }
  });

  it('wer mit den Gewehren einzeln tippt, trifft jedes Mal genau den Zielpunkt', () => {
    for (const id of ['ampere', 'ohm']) {
      const h = stand(id);
      for (let i = 0; i < 10; i++) {
        h.takt(klick());
        h.warte(20);
      }
      expect(h.schuesse.length).toBe(10);
      for (const { a } of h.schuesse) expect(Math.hypot(...abweichung(a, 0))).toBeLessThan(0.15);
    }
  });
});

describe('Nachladen', () => {
  const mitMagazin = waffen.filter((w) => w.nachladen?.art === 'magazin');

  it('Magazinwechsel: Patronen sitzen nach „einsetzen“, geschossen wird ab „fertig“, nichts geht verloren', () => {
    expect(mitMagazin.length).toBe(11);
    for (const w of mitMagazin) {
      if (w.nachladen?.art !== 'magazin') continue;
      const h = stand(w.id);
      if (w.platz === 'primaer') h.s.primMag = 1;
      else h.s.sekMag = 1;
      const einsetzen = Math.round(w.nachladen.einsetzen * 60);
      h.takt({ tasten: T_NACHLADEN });
      h.warte(einsetzen - 2);
      expect([h.magazin(), h.reserve()], w.id).toEqual([1, w.reserve]);
      h.warte(3);
      expect([h.magazin(), h.reserve()], w.id).toEqual([w.magazin, w.reserve - (w.magazin - 1)]);
      for (let i = 0; i < 300 && h.schuesse.length === 0; i++) h.takt(klick());
      expect(h.zeiten()[0], `${w.id} erster Schuss`).toBeCloseTo(w.nachladen.fertig * 60, 3);
    }
  });

  it('volles Magazin und leere Reserve lösen kein Nachladen aus, ein Rest in der Reserve füllt nur teilweise', () => {
    const voll = stand('ohm');
    voll.takt({ tasten: T_NACHLADEN });
    voll.takt(klick());
    expect(voll.zeiten()).toEqual([1]);

    const leer = stand('ohm');
    leer.s.primMag = 5;
    leer.s.primRes = 0;
    leer.takt({ tasten: T_NACHLADEN });
    leer.takt(klick());
    expect(leer.zeiten()).toEqual([1]);

    const rest = stand('ohm');
    rest.s.primMag = 5;
    rest.s.primRes = 4;
    rest.takt({ tasten: T_NACHLADEN });
    rest.warte(200);
    expect([rest.magazin(), rest.reserve()]).toEqual([9, 0]);
  });

  it('wer mit leerem Magazin abdrückt, hört es und lädt von selbst nach; ohne Reserve klickt es nur', () => {
    const h = stand('lux');
    h.s.sekMag = 1;
    h.takt(klick());
    h.warte(12);
    h.takt(klick());
    expect(h.geraeusche.filter((g) => g.art === HG_LEER).map((g) => g.zeit)).toEqual([13]);
    h.warte(130);
    expect([h.magazin(), h.reserve(), h.schuesse.length]).toEqual([13, 39 - 13, 1]);

    const nichts = stand('lux');
    nichts.s.sekMag = 0;
    nichts.s.sekRes = 0;
    for (let i = 0; i < 60; i++) nichts.takt(klick());
    expect([nichts.magazin(), nichts.reserve(), nichts.schuesse.length]).toEqual([0, 0, 0]);
    const klicks = nichts.geraeusche.filter((g) => g.art === HG_LEER).length;
    expect(klicks).toBeGreaterThan(3);
    expect(klicks).toBeLessThan(7);
  });

  it('Dauerfeuer bis zum leeren Magazin lädt nach und feuert danach weiter, solange die Taste gehalten wird', () => {
    const h = stand('ampere');
    h.takt(klick());
    h.warte(600, HALTEN);
    const w = h.w;
    if (w.nachladen?.art !== 'magazin') throw new Error('Ampere lädt Magazine');
    // Beim 29. Versuch ist das Magazin leer: Der Wechsel beginnt mit diesem Takt.
    const beginn = Math.floor(28 * abstand(w));
    expect(h.zeiten()[27]).toBeCloseTo(27 * abstand(w), 1);
    expect(h.zeiten()[28]).toBeCloseTo(beginn + w.nachladen.fertig * 60, 1);
    expect(h.magazin() + h.reserve() + h.schuesse.length).toBe(w.magazin + w.reserve);
  });

  it('Bar lädt Patrone für Patrone: 0,45 s bis zur ersten, je 0,5 s, danach 0,35 s bis zum Schuss', () => {
    const h = stand('bar');
    h.s.primMag = 2;
    h.takt({ tasten: T_NACHLADEN });
    for (let i = 0; i < 200 && h.schuesse.length === 0; i++) h.takt(i > 118 ? klick() : {});
    const patronen = h.geraeusche.filter((g) => g.art === HG_PATRONE).map((g) => g.zeit);
    [27, 57, 87, 117].forEach((t, i) => expect(Math.abs(patronen[i]! - t)).toBeLessThanOrEqual(1));
    expect(patronen.length).toBe(4);
    expect(h.reserve()).toBe(30 - 4);
    expect(h.magazin()).toBe(5);
    expect(h.schuesse.length).toBe(1);
  });

  it('ein Schuss bricht das Nachladen der Bar ab, die geladenen Patronen bleiben', () => {
    const h = stand('bar');
    h.s.primMag = 2;
    h.takt({ tasten: T_NACHLADEN });
    h.warte(60);
    expect(h.magazin()).toBe(4);
    h.takt(klick());
    h.warte(120);
    expect(h.magazin()).toBeGreaterThanOrEqual(3);
    expect(h.magazin() + h.reserve() + h.schuesse.length).toBe(2 + 30);
    h.takt(klick());
    h.warte(2);
    expect(h.schuesse.length).toBeGreaterThanOrEqual(1);
  });

  it('der Klick, der das Nachladen der Bar abbricht, löst auch den Schuss aus', () => {
    const h = stand('bar');
    h.s.primMag = 2;
    h.takt({ tasten: T_NACHLADEN });
    h.warte(60);
    h.takt(klick());
    h.warte(30);
    expect(h.schuesse.length).toBe(1);
  });

  it('Waffenwechsel bricht ab: vor dem Einsetzen umsonst, danach ist das Magazin voll', () => {
    for (const [dauer, erwartet] of [
      [90, 3],
      [100, 28],
    ] as const) {
      const h = stand('ampere');
      gibWaffe(h.s, waffenNr('bel'), h.daten);
      h.s.primMag = 3;
      h.takt({ tasten: T_NACHLADEN });
      h.warte(dauer - 1);
      h.takt({ platz: PLATZ_SEKUNDAER + 1 });
      h.warte(200);
      h.takt({ platz: PLATZ_PRIMAER + 1 });
      h.warte(200);
      expect(h.magazin(), `nach ${dauer} Takten`).toBe(erwartet);
      expect(h.magazin() + h.reserve()).toBe(3 + 84);
    }
  });
});

describe('Waffenwechsel', () => {
  it('jede Waffe schießt genau nach ihrer Ziehzeit, keinen Takt früher', () => {
    for (const w of waffen) {
      const h = stand(w.id);
      gibWaffe(h.s, waffenNr('lux'), h.daten);
      gibWaffe(h.s, waffenNr(w.id), h.daten);
      h.s.platz = w.platz === 'nahkampf' ? PLATZ_SEKUNDAER : PLATZ_NAHKAMPF;
      h.takt({ platz: PLATZ[w.platz] + 1 });
      for (let i = 0; i < 200 && h.schuesse.length + h.schlaege.length === 0; i++) h.takt(klick());
      expect(h.zeiten()[0] ?? h.schlaege[0], w.id).toBeCloseTo(w.ziehen * 60, 3);
    }
  });

  it('leere Plätze lassen sich nicht wählen, und ein Wechsel setzt Rückstoß, Zoom und Salve zurück', () => {
    const h = stand('ampere');
    h.takt({ platz: PLATZ_SEKUNDAER + 1 });
    expect(h.s.platz).toBe(PLATZ_PRIMAER);
    h.takt(klick());
    h.warte(60, HALTEN);
    expect(h.s.stufe).toBeGreaterThan(5);
    h.takt({ platz: PLATZ_NAHKAMPF + 1 });
    h.takt({ platz: PLATZ_PRIMAER + 1 });
    expect([h.s.stufe, h.s.hitze, h.s.salveRest, h.s.zoom]).toEqual([0, 0, 0, 0]);
  });

  it('Hin- und Herwechseln verkürzt den Schussabstand der Candela nicht', () => {
    const h = stand('candela');
    h.takt(klick());
    h.takt({ platz: PLATZ_NAHKAMPF + 1 });
    h.warte(3);
    h.takt({ platz: PLATZ_PRIMAER + 1 });
    for (let i = 0; i < 200 && h.schuesse.length < 2; i++) h.takt(klick());
    expect(h.zeiten()[1]! - h.zeiten()[0]!).toBeGreaterThan(3600 / 38 - 0.01);
  });

  it('nach einem Schuss der Candela ist die gezogene Pistole nach ihrer eigenen Ziehzeit bereit', () => {
    const h = stand('candela');
    gibWaffe(h.s, waffenNr('lux'), h.daten);
    h.takt(klick());
    h.takt({ platz: PLATZ_SEKUNDAER + 1 });
    for (let i = 0; i < 40; i++) h.takt(klick());
    expect(h.schuesse.length).toBeGreaterThanOrEqual(2);
  });
});

describe('Zielfernrohr', () => {
  const praezise = waffen.filter((w) => w.zoom.length > 0);

  it('jeder Druck schaltet eine Stufe weiter, Halten nicht; Nachladen und Wechseln setzen ab', () => {
    expect(praezise.map((w) => w.id)).toEqual(['kelvin', 'candela']);
    for (const w of praezise) {
      const h = stand(w.id);
      const stufen: number[] = [];
      for (let i = 0; i < 4; i++) {
        h.warte(5, { tasten: T_ZWEIT });
        h.warte(2);
        stufen.push(h.s.zoom);
      }
      expect(stufen).toEqual([1, 2, 0, 1]);
      h.s.primMag = 1;
      h.takt({ tasten: T_NACHLADEN });
      expect(h.s.zoom).toBe(0);
    }
    const ohne = stand('ampere');
    ohne.warte(3, { tasten: T_ZWEIT });
    expect(ohne.s.zoom).toBe(0);
  });

  it('genau wird der Schuss erst nach dem Anlegen: aus der Hüfte streut es stark, nach voller Zeit fast nicht', () => {
    for (const w of praezise) {
      const kegel = (warten: number, zoom: boolean): number => {
        const h = stand(w.id);
        if (zoom) h.takt({ tasten: T_ZWEIT });
        h.warte(warten);
        h.takt(klick());
        return h.schuesse[0]!.a.streuung;
      };
      const dauer = Math.ceil(w.zoom[0]!.zeit * 60);
      expect(kegel(30, false)).toBeCloseTo(w.streuung.stand + w.streuung.ohneZoom, 5);
      expect(kegel(2, true)).toBeGreaterThan(w.streuung.ohneZoom * 0.6);
      expect(kegel(dauer / 2 - 1, true)).toBeCloseTo(w.streuung.stand + w.streuung.ohneZoom * (1 - dauer / 2 / (w.zoom[0]!.zeit * 60)), 1);
      expect(kegel(dauer, true)).toBeCloseTo(w.streuung.stand, 5);
    }
  });

  it('mit Zielfernrohr läuft man langsamer', () => {
    for (const w of praezise) {
      const h = stand(w.id);
      h.warte(90, { tasten: T_LINKS });
      expect(tempoVon(h.s)).toBeCloseTo(5.6 * w.tempo, 2);
      h.warte(90, { tasten: T_LINKS | T_ZWEIT });
      expect(h.s.zoom).toBe(1);
      expect(tempoVon(h.s)).toBeCloseTo(5.6 * w.tempoZoom!, 2);
      expect(waffenTempo(h.s, h.daten)).toBeCloseTo(5.6 * w.tempoZoom!, 6);
    }
  });
});
