import { beforeAll, describe, expect, it } from 'vitest';
import { klangbild } from '../client/src/ton/raumklang.ts';
import { HOERWEITEN, SCHRITT, SCHUSS_FAKTOR, fernAnteil, pegelIn, schussWeite } from '../client/src/ton/reichweiten.ts';
import { filter, type Klang, type Puffer } from '../client/src/ton/synthese/grund.ts';
import { HANDGRIFFE } from '../client/src/ton/synthese/haende.ts';
import { auftraege } from '../client/src/ton/synthese/katalog.ts';
import { lautheit } from '../client/src/ton/synthese/lautheit.ts';
import { MENUE_DAUER } from '../client/src/ton/synthese/stuecke.ts';
import { AUFLADEN } from '../client/src/ton/synthese/ueberlader.ts';
import { neueDaten } from '../shared/daten/daten.ts';
import { HG_DURCHLADEN, HG_LEER, HG_MAGAZIN_RAUS, HG_MAGAZIN_REIN, HG_PATRONE, HG_ZIEHEN, HG_ZOOM } from '../shared/sim/handhabung.ts';
import { abstand, einkanalig, fingerabdruck, messe } from '../tools/ton/messen.ts';

const daten = neueDaten();
const schusswaffen = daten.waffen.filter((w) => w.klasse !== 'nahkampf');
const klaenge = new Map<string, Klang>();
/** Rechenzeit des Prozesses in s für alle Klänge. */
let rechenzeit = 0;

beforeAll(() => {
  const vorher = process.cpuUsage().user;
  for (const a of auftraege()) a.rechne().forEach((k, i) => klaenge.set(a.kennungen[i]!, k));
  rechenzeit = (process.cpuUsage().user - vorher) / 1e6;
});

const klang = (kennung: string): Klang => {
  const k = klaenge.get(kennung);
  if (k === undefined) throw new Error(`Klang fehlt: ${kennung}`);
  return k;
};
const gruppe = (stamm: string): Klang[] => [...klaenge].filter(([k]) => k.startsWith(`${stamm}/`)).map(([, k]) => k);
const dB = (x: number): number => 10 * Math.log10(x + 1e-20);

/** Leistung in einem Band, in dB. */
function band(d: Puffer, rate: number, von: number, bis: number): number {
  const b = filter(filter(d.slice(), rate, 'hoch', von), rate, 'tief', bis);
  return dB(b.reduce((s, x) => s + x * x, 0) / b.length);
}

/** Leistung bei genau einer Frequenz (Goertzel), in dB. */
function linie(d: Puffer, rate: number, hz: number): number {
  let re = 0;
  let im = 0;
  for (let i = 0; i < d.length; i++) {
    const fenster = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / d.length);
    re += d[i]! * fenster * Math.cos((2 * Math.PI * hz * i) / rate);
    im += d[i]! * fenster * Math.sin((2 * Math.PI * hz * i) / rate);
  }
  return dB((re * re + im * im) / d.length ** 2);
}

/** Kleinster Abstand zwischen zwei Gruppen über alle Varianten. */
function naechste(namen: readonly string[], stamm: (n: string) => string): { paar: string; dB: number } {
  const abdruecke = namen.map((n) => gruppe(stamm(n)).map(fingerabdruck));
  let beste = { paar: '', dB: Infinity };
  for (let i = 0; i < namen.length; i++) {
    for (let j = i + 1; j < namen.length; j++) {
      for (const a of abdruecke[i]!) for (const b of abdruecke[j]!) if (abstand(a, b) < beste.dB) beste = { paar: `${namen[i]}-${namen[j]}`, dB: abstand(a, b) };
    }
  }
  return beste;
}

describe('alle Klänge', () => {
  it('sind endlich, nicht übersteuert, ohne Gleichanteil und enden leise', () => {
    const schlecht: string[] = [];
    for (const [name, k] of klaenge) {
      const m = messe(k);
      if (!k.kanaele.every((d) => d.every(Number.isFinite))) schlecht.push(`${name}: nicht endlich`);
      if (m.spitze > -0.3) schlecht.push(`${name}: Spitze ${m.spitze.toFixed(1)} dB`);
      if (m.gleichanteil > -50 && !name.startsWith('hall/')) schlecht.push(`${name}: Gleichanteil ${m.gleichanteil.toFixed(0)} dB`);
      const schleife = name.startsWith('dauer/') || name === 'musik/menue' || name === 'ueberlader/entladen/0';
      if (!schleife && k.kanaele.some((d) => Math.abs(d.at(-1)!) > 0.002 || Math.abs(d[0]!) > 0.96)) schlecht.push(`${name}: Ende knackt`);
    }
    expect(schlecht).toEqual([]);
  });

  it('sind schnell gerechnet und passen in den Speicher', () => {
    let bytes = 0;
    for (const k of klaenge.values()) for (const d of k.kanaele) bytes += d.byteLength;
    expect(bytes / 1e6).toBeLessThan(60);
    // Ziel sind 4 s auf einem freien Kern (2,1 GHz). Der Spielraum gilt ausgelasteten Prüfrechnern, nicht dem Ziel.
    expect(rechenzeit).toBeLessThan(10);
  });

  it('kommen bei gleicher Kennung immer gleich heraus', () => {
    for (const kennung of ['schuss/ampere/nah/2', 'schritt/kies/1', 'glasbruch/0', 'dauer/wasser', 'ansage/entladen']) {
      const nochmal = auftraege().find((a) => a.kennungen[0] === kennung)!.rechne()[0]!;
      expect(nochmal.kanaele[0]).toEqual(klang(kennung).kanaele[0]);
    }
  });

  it('decken alle Waffen, Untergründe, Einschläge und Griffe aus den Spieldaten ab', () => {
    for (const w of schusswaffen) {
      expect(gruppe(`schuss/${w.id}/nah`).length, w.id).toBeGreaterThanOrEqual(3);
      expect(gruppe(`schuss/${w.id}/fern`).length, w.id).toBeGreaterThanOrEqual(2);
      klang(`hand/leer/${w.id}`);
      klang(`hand/durchladen/${w.id}`);
      if (w.nachladen?.art === 'einzeln') expect(gruppe(`hand/patrone/${w.id}`).length).toBeGreaterThan(1);
      else for (const g of ['raus', 'rein']) klang(`hand/${g}/${w.id}`);
      if (w.zoom.length > 0) klang(`hand/zoom/${w.id}`);
    }
    for (const w of daten.waffen) klang(`hand/ziehen/${w.id}`);
    for (const art of [...new Set(daten.materialien.map((m) => m.schritt)), 'leiter']) {
      expect(gruppe(`schritt/${art}`).length, art).toBeGreaterThanOrEqual(4);
      expect(gruppe(`sprung/${art}`).length + gruppe(`landung/${art}`).length, art).toBeGreaterThanOrEqual(2);
    }
    for (const m of daten.materialien) expect(gruppe(`einschlag/${m.einschlag}`).length, m.einschlag).toBeGreaterThanOrEqual(3);
    expect(HANDGRIFFE[HG_ZIEHEN]).toBe('ziehen');
    expect(HANDGRIFFE[HG_LEER]).toBe('leer');
    expect(HANDGRIFFE[HG_MAGAZIN_RAUS]).toBe('raus');
    expect(HANDGRIFFE[HG_MAGAZIN_REIN]).toBe('rein');
    expect(HANDGRIFFE[HG_DURCHLADEN]).toBe('durchladen');
    expect(HANDGRIFFE[HG_PATRONE]).toBe('patrone');
    expect(HANDGRIFFE[HG_ZOOM]).toBe('zoom');
  });
});

describe('Waffen', () => {
  const namen = schusswaffen.map((w) => w.id);

  it('unterscheiden sich in Spektrum und Hüllkurve', () => {
    const nah = naechste(namen, (n) => `schuss/${n}/nah`);
    const fern = naechste(namen, (n) => `schuss/${n}/fern`);
    expect(nah.dB, nah.paar).toBeGreaterThan(5.5);
    expect(fern.dB, fern.paar).toBeGreaterThan(4);
  });

  it('klingen bei jedem Schuss etwas anders', () => {
    for (const n of namen) {
      const [a, b] = gruppe(`schuss/${n}/nah`);
      expect(abstand(fingerabdruck(a!), fingerabdruck(b!)), n).toBeGreaterThan(0.8);
    }
  });

  it('schlagen sofort an, nur Pascal kommt weich', () => {
    for (const n of namen) {
      const d = klang(`schuss/${n}/nah/0`).kanaele[0]!;
      const max = d.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
      const ms = (d.findIndex((x) => Math.abs(x) > max / 2) / 48000) * 1000;
      expect(ms, n).toBeLessThan(n === 'pascal' ? 60 : 3);
    }
  });

  it('sind so laut, wie die Hörweite in den Spieldaten sagt', () => {
    const laut = (n: string): number => lautheit(klang(`schuss/${n}/nah/0`));
    expect(laut('pascal')).toBeLessThan(Math.min(...namen.filter((n) => n !== 'pascal').map(laut)) - 6);
    expect(laut('candela')).toBeGreaterThan(Math.max(...namen.filter((n) => n !== 'candela').map(laut)));
  });

  it('sind fern dumpfer und halliger als nah', () => {
    for (const n of namen) {
      const nah = messe(klang(`schuss/${n}/nah/0`));
      const fern = messe(klang(`schuss/${n}/fern/0`));
      expect(fern.schwerpunkt, n).toBeLessThan(nah.schwerpunkt * 0.7);
    }
  });
});

describe('Schritte', () => {
  const arten = [...new Set(daten.materialien.map((m) => m.schritt)), 'leiter'];

  it('verraten ihren Untergrund', () => {
    const n = naechste(arten, (a) => `schritt/${a}`);
    expect(n.dB, n.paar).toBeGreaterThan(6.5);
  });

  it('stechen in 15 m noch aus der Musik der Kaufphase heraus', () => {
    // Die Musik weicht Schritten um 8 dB aus (Mischpult.platzFuerSchritt).
    const musik = klang('musik/kauf');
    const grund = Math.max(...musik.kanaele.map((d) => band(d, musik.rate, 1000, 5000))) - 8;
    const weit = 20 * Math.log10(pegelIn(SCHRITT, 15));
    for (const a of arten) {
      const s = klang(`schritt/${a}/0`);
      const anschlag = band(s.kanaele[0]!.slice(0, 0.08 * s.rate), s.rate, 1000, 5000) + weit;
      expect(anschlag - grund, a).toBeGreaterThan(3);
    }
  });
});

describe('Rückmeldung für den Schützen', () => {
  it('hat für Körper, Kopf, Helm und Ausschalten eigene kurze Töne', () => {
    const arten = ['koerper', 'kopf', 'helm', 'aus', 'ausKopf'];
    const drucke = arten.map((a) => fingerabdruck(klang(`treffer/${a}`)));
    for (let i = 0; i < arten.length; i++) for (let j = i + 1; j < arten.length; j++) expect(abstand(drucke[i]!, drucke[j]!), `${arten[i]}-${arten[j]}`).toBeGreaterThan(6);
    for (const a of arten) expect(messe(klang(`treffer/${a}`)).dauer, a).toBeLessThan(0.45);
  });
});

describe('Überlader', () => {
  it('schlägt nach dem Aufladen ein und verklingt tief', () => {
    const k = klang('ueberlader/hochgehen');
    const d = k.kanaele[0]!;
    let ort = 0;
    for (let i = 0; i < d.length; i++) if (Math.abs(d[i]!) > Math.abs(d[ort]!)) ort = i;
    expect(ort / k.rate).toBeGreaterThan(AUFLADEN - 0.01);
    expect(ort / k.rate).toBeLessThan(AUFLADEN + 0.12);
    const ende = d.slice(4 * k.rate, 6 * k.rate);
    expect(band(ende, k.rate, 20, 200) - band(ende, k.rate, 1000, 6000)).toBeGreaterThan(20);
  });
});

/** Größter Knick (zweite Differenz) in einem Fenster von 2 ms um `ort`, ringförmig gelesen. */
function knick(d: Puffer, ort: number, breite: number): number {
  const n = d.length;
  const bei = (i: number): number => d[((i % n) + n) % n]!;
  let m = 0;
  for (let i = ort - breite; i <= ort + breite; i++) m = Math.max(m, Math.abs(bei(i + 1) - 2 * bei(i) + bei(i - 1)));
  return m;
}

describe('Schleifen', () => {
  it('haben keine hörbare Naht', () => {
    for (const [name, k] of klaenge) {
      if (!(name.startsWith('dauer/') || name === 'musik/menue' || name === 'ueberlader/entladen/0')) continue;
      const breite = Math.round(0.002 * k.rate);
      for (const d of k.kanaele) {
        const naht = knick(d, 0, breite);
        const sonst: number[] = [];
        for (let i = 1; i < 400; i++) sonst.push(knick(d, Math.floor((i * d.length) / 400), breite));
        sonst.sort((a, b) => a - b);
        // Beim Entladen fällt einer der acht Relaisschläge genau auf die Naht, er darf so laut sein wie die anderen.
        expect(naht, name).toBeLessThanOrEqual(sonst.at(name.startsWith('ueberlader/') ? -1 : -3)! * 1.05);
      }
    }
  });

  it('laufen über die Naht gleich laut weiter', () => {
    const k = klang('musik/menue');
    expect(k.kanaele[0]!.length / k.rate).toBeCloseTo(MENUE_DAUER, 3);
    const d = einkanalig(k);
    const n = Math.round(0.35 * k.rate);
    const pegel = (t: Puffer): number => dB(t.reduce((s, x) => s + x * x, 0) / t.length);
    expect(Math.abs(pegel(d.slice(0, n)) - pegel(d.slice(-n)))).toBeLessThan(4);
  });
});

describe('Musik', () => {
  it('brummt genau im 50-Hz-Raster', () => {
    const k = klang('musik/menue');
    const d = einkanalig(k).slice(0, 10 * k.rate);
    for (const hz of [50, 100, 200]) for (const daneben of [0.985, 1.015]) expect(linie(d, k.rate, hz) - linie(d, k.rate, hz * daneben), `${hz} Hz`).toBeGreaterThan(12);
  });

  it('löst die Kaufphase in g-Moll auf und endet pünktlich', () => {
    const k = klang('musik/kauf');
    expect(k.kanaele[0]!.length / k.rate).toBeCloseTo(15, 3);
    const d = einkanalig(k);
    const schluss = d.slice(13.3 * k.rate, 14.6 * k.rate);
    const davor = d.slice(11.4 * k.rate, 13 * k.rate);
    // Leitton fis (375 Hz) vorher deutlich, im Schluss weg; dafür g und b.
    expect(linie(davor, k.rate, 375) - linie(schluss, k.rate, 375)).toBeGreaterThan(12);
    expect(linie(schluss, k.rate, 400) - linie(schluss, k.rate, 375)).toBeGreaterThan(20);
    expect(linie(schluss, k.rate, 480) - linie(schluss, k.rate, 500)).toBeGreaterThan(10);
  });

  it('steigert den Countdown', () => {
    const k = klang('musik/countdown');
    const teile = [0, 2, 4, 6, 8].map((t) => lautheit({ rate: k.rate, kanaele: k.kanaele.map((d) => d.slice(t * k.rate, (t + 2) * k.rate)) }));
    for (let i = 1; i < teile.length; i++) expect(teile[i]!, `${2 * i} s`).toBeGreaterThan(teile[i - 1]! + 0.5);
    expect(k.kanaele[0]!.length / k.rate).toBeCloseTo(10, 3);
  });
});

describe('Hörweiten', () => {
  it('fallen stetig ab und enden bei null', () => {
    const alle = [SCHRITT, ...Object.values(HOERWEITEN), ...schusswaffen.map((w) => schussWeite(w.laut))];
    for (const h of alle) {
      let vorher = 1;
      for (let m = 0; m <= h.ende + 1; m += 0.25) {
        const p = pegelIn(h, m);
        expect(p).toBeLessThanOrEqual(vorher);
        expect(vorher - p).toBeLessThan(0.17);
        vorher = p;
      }
      expect(pegelIn(h, h.ende)).toBe(0);
    }
    expect(pegelIn(SCHRITT, NaN)).toBe(0);
  });

  it('lassen Schritte bis 22 m hören und Schüsse bis zum 1,6-Fachen von "laut"', () => {
    expect(20 * Math.log10(pegelIn(SCHRITT, 20))).toBeGreaterThan(-17);
    expect(20 * Math.log10(pegelIn(SCHRITT, 22))).toBeGreaterThan(-24);
    expect(pegelIn(SCHRITT, 24)).toBe(0);
    for (const w of schusswaffen) {
      expect(pegelIn(schussWeite(w.laut), w.laut * SCHUSS_FAKTOR * 0.8), w.id).toBeGreaterThan(0.02);
      expect(pegelIn(schussWeite(w.laut), w.laut * SCHUSS_FAKTOR), w.id).toBe(0);
      expect(fernAnteil(w.laut, 1)).toBe(0);
      expect(fernAnteil(w.laut, w.laut)).toBe(1);
    }
  });

  it('machen Wände und Stockwerke hörbar', () => {
    const frei = klangbild(SCHRITT, 6, 0, 0);
    const wand = klangbild(SCHRITT, 6, 0, 1);
    const oben = klangbild(SCHRITT, 6, 3.2, 0);
    const unten = klangbild(SCHRITT, 6, -3.2, 0);
    expect(wand.pegel).toBeLessThan(frei.pegel * 0.5);
    expect(wand.grenze).toBeLessThan(2000);
    expect(oben.oben - unten.oben).toBeGreaterThan(12);
    expect(unten.unten - oben.unten).toBeGreaterThan(12);
    // Auf demselben Stockwerk, auch geduckt oder auf einer Kiste, ändert sich nichts.
    expect(klangbild(SCHRITT, 6, 1, 0)).toEqual(frei);
  });
});
