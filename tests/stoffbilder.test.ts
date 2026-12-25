import { beforeAll, describe, expect, it } from 'vitest';
import { maleStoff, stoffMeter, type StoffBild } from '../client/src/bild/stoffe/index.ts';
import { farbeLinear } from '../shared/karten/bau.ts';
import { ALLE_STOFFE, stoffArt, type Stoff } from '../shared/karten/stoffe.ts';

const N = 512;
const LOECHER = new Set<Stoff>(['gitter', 'laub']);

const LINEAR = Float64Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const nachSrgb = (x: number): number => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
/** Listenfarbe in Stufen von 0 bis 255. */
const liste = (s: Stoff): number[] => farbeLinear(stoffArt(s).farbe).map(nachSrgb);

function mittel(bild: Uint8Array, kanal: number, wert: (byte: number) => number = (b) => b): number {
  let summe = 0;
  for (let i = kanal; i < bild.length; i += 4) summe += wert(bild[i]!);
  return summe / (bild.length / 4);
}

/** Mittlerer Unterschied benachbarter Zeilen (oder Spalten). Der letzte Wert ist der Sprung über die Kachelkante. */
function spruenge(bild: Uint8Array, n: number, spalten: boolean): number[] {
  const quer = (spalten ? n : 1) * 4;
  const laengs = (spalten ? 1 : n) * 4;
  return Array.from({ length: n }, (_, a) => {
    const b = (a + 1) % n;
    let summe = 0;
    for (let q = 0; q < n; q++) for (let c = 0; c < 4; c++) summe += Math.abs(bild[a * laengs + q * quer + c]! - bild[b * laengs + q * quer + c]!);
    return summe / (n * 4);
  });
}

/** Sprung über die Kante geteilt durch den größten Sprung im Inneren, der schlechteste Wert aus beiden Bildern und Richtungen. */
function naht(b: StoffBild, n: number): number {
  let schlechtester = 0;
  for (const bild of [b.farbe, b.struktur]) {
    for (const spalten of [false, true]) {
      const s = spruenge(bild, n, spalten);
      const kante = s.pop()!;
      // Unter einer halben Stufe liegt nur noch das versetzte Runden.
      if (kante > 0.5) schlechtester = Math.max(schlechtester, kante / Math.max(...s));
    }
  }
  return schlechtester;
}

describe('Oberflächenbilder', () => {
  const bilder = new Map<Stoff, StoffBild>();
  let rechenzeit = 0;

  beforeAll(() => {
    // Rechenzeit dieses Fadens statt Uhr, damit andere Tests und Programme das Ergebnis nicht verfälschen.
    const start = process.threadCpuUsage();
    for (const s of ALLE_STOFFE) bilder.set(s, maleStoff(s, N));
    const { user, system } = process.threadCpuUsage(start);
    rechenzeit = (user + system) / 1e6;
  });

  it('malt alle Stoffe zusammen in unter 5 s auf einem Kern', () => {
    expect(rechenzeit).toBeLessThan(5);
  });

  it('nennt die Größe der Kachel auch ohne zu malen', () => {
    for (const s of ALLE_STOFFE) {
      expect(stoffMeter(s), s).toBe(bilder.get(s)!.meter);
      expect(stoffMeter(s), s).toBeGreaterThanOrEqual(1);
      expect(stoffMeter(s), s).toBeLessThanOrEqual(4);
    }
  });

  it.each(ALLE_STOFFE)('%s schließt nahtlos an sich selbst an', (s) => {
    // Etwas Luft, weil eine Fuge auf der Kante genauso stark springt wie ihre Schwester im Inneren.
    expect(naht(bilder.get(s)!, N)).toBeLessThan(1.05);
  });

  it('erkennt eine Kachel, die nicht anschließt', () => {
    // Ein Viertel der Laubkachel: Über die Kante hinweg stoßen dort Blätter an, die nicht zusammengehören.
    const { farbe, struktur, meter } = bilder.get('laub')!;
    const m = 256;
    const schnitt = (b: Uint8Array): Uint8Array<ArrayBuffer> => {
      const aus = new Uint8Array(m * m * 4);
      for (let y = 0; y < m; y++) aus.set(b.subarray(y * N * 4, (y * N + m) * 4), y * m * 4);
      return aus;
    };
    expect(naht({ meter, farbe: schnitt(farbe), struktur: schnitt(struktur) }, m)).toBeGreaterThan(1.05);
  });

  it.each(ALLE_STOFFE)('%s trifft im Mittel die Farbe der Liste', (s) => {
    const { farbe } = bilder.get(s)!;
    liste(s).forEach((soll, c) => {
      // Licht mittelt sich linear, deshalb zählt dieses Mittel.
      expect(Math.abs(nachSrgb(mittel(farbe, c, (b) => LINEAR[b]!)) - soll)).toBeLessThan(0.5);
      // Bei hartem Schwarz-Gelb liegen lineares Mittel und Mittel der Stufen zwangsläufig weit auseinander.
      if (s !== 'warnstreifen') expect(Math.abs(mittel(farbe, c) - soll)).toBeLessThan(3);
    });
  });

  it.each(ALLE_STOFFE)('%s hat Normalen der Länge 1, die im Mittel gerade aus der Fläche zeigen', (s) => {
    const { struktur } = bilder.get(s)!;
    let steilste = 0;
    for (let i = 0; i < struktur.length; i += 4) steilste = Math.max(steilste, Math.hypot(struktur[i]! - 128, struktur[i + 1]! - 128) / 127);
    // sin(70°): Steiler wird keine Kante, sonst bliebe für z nichts mehr übrig.
    expect(steilste).toBeLessThan(0.94);
    for (const c of [0, 1]) expect(Math.abs(mittel(struktur, c) - 128)).toBeLessThan(2);
  });

  it('legt Zeile 0 auf v = 0 und lässt Normalen von Erhebungen weg zeigen', () => {
    // Nietkopf des dunklen Stahls, 6 cm rechts und 6,25 cm über der Ecke der Kachel, Radius 18 mm
    const { struktur, meter } = bilder.get('stahl_dunkel')!;
    const normale = (u: number, v: number): [number, number] => {
      const i = (Math.floor((v / meter) * N) * N + Math.floor((u / meter) * N)) * 4;
      return [struktur[i]! - 128, struktur[i + 1]! - 128];
    };
    expect(normale(0.06 + 0.012, 0.0625)[0]).toBeGreaterThan(30);
    expect(normale(0.06 - 0.012, 0.0625)[0]).toBeLessThan(-30);
    expect(normale(0.06, 0.0625 + 0.012)[1]).toBeGreaterThan(30);
    expect(normale(0.06, 0.0625 - 0.012)[1]).toBeLessThan(-30);
    // Das helle Fertigteil hat nur waagerechte Fugen. Eine liegt auf v = 0.
    const hell = bilder.get('beton_hell')!.farbe;
    expect(hell[0]!).toBeLessThan(hell[40 * N * 4]! - 20);
    expect(Math.abs(hell[0]! - hell[40 * 4]!)).toBeLessThan(10);
  });

  it.each(ALLE_STOFFE)('%s hält sich an Rauheit und Metall der Liste', (s) => {
    const { farbe, struktur } = bilder.get(s)!;
    const { rau, metall } = stoffArt(s);
    expect(Math.abs(mittel(farbe, 3) / 255 - rau)).toBeLessThan(0.03);
    if (metall) expect(mittel(struktur, 3) / 255).toBeGreaterThan(0.1);
    else expect(mittel(struktur, 3)).toBe(0);
  });

  it('lässt nur in Gitter und Laub Löcher', () => {
    for (const s of ALLE_STOFFE) {
      const { struktur } = bilder.get(s)!;
      let loch = 0;
      let voll = 0;
      for (let i = 2; i < struktur.length; i += 4) {
        if (struktur[i] === 0) loch++;
        else if (struktur[i] === 255) voll++;
      }
      if (LOECHER.has(s)) {
        expect(loch, s).toBeGreaterThan(0.03 * N * N);
        expect(voll, s).toBeGreaterThan(0.2 * N * N);
      } else {
        expect(loch, s).toBe(0);
        // Der größte Teil der Fläche liegt frei, nur Fugen sind verdeckt.
        expect(mittel(struktur, 2), s).toBeGreaterThan(200);
      }
    }
  });

  it('malt bei jedem Aufruf dasselbe und in jeder Auflösung dieselbe Kachel', () => {
    for (const s of ['beton_dunkel', 'kiste', 'erde', 'laub'] as const) {
      const a = bilder.get(s)!;
      const b = maleStoff(s, N);
      expect(Buffer.compare(a.farbe, b.farbe), s).toBe(0);
      expect(Buffer.compare(a.struktur, b.struktur), s).toBe(0);
    }
    // 2 mal 2 Pixel der großen Kachel entsprechen einem der kleinen.
    const gross = bilder.get('kiste')!.farbe;
    const klein = maleStoff('kiste', 256).farbe;
    let abstand = 0;
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const q = (y * 2 * N + x * 2) * 4;
        const im4 = (gross[q]! + gross[q + 4]! + gross[q + N * 4]! + gross[q + N * 4 + 4]!) / 4;
        abstand += Math.abs(im4 - klein[(y * 256 + x) * 4]!);
      }
    }
    expect(abstand / 256 ** 2).toBeLessThan(5);
  });
});
