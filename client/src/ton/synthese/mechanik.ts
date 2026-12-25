import type { Zufall } from '../../../../shared/mathe/zufall.ts';
import { TAU, klemme, moden, stoss, streu, type Blatt, type Mode } from './grund.ts';

/** Obertonreihen angeschlagener Körper, bezogen auf den tiefsten Ton. */
export const STAB = [1, 2.756, 5.404, 8.933, 13.34] as const;
export const PLATTE = [1, 1.59, 2.14, 2.65, 3.16, 3.89, 4.73, 5.98, 7.4, 9.2] as const;
export const GLOCKE = [1, 1.183, 1.506, 2, 2.514, 3.011, 4.166, 5.43] as const;
export const FEDER = [1, 1.66, 2.48, 3.46, 4.6, 5.93, 7.4] as const;

/**
 * Eigenschwingungen eines Körpers mit Grundton `hz` und Ausklang `ab`. Hohe Töne klingen schneller aus und sind leiser
 * (`leiser` als Exponent). Jeder Ton streut leicht, damit Varianten verschieden sind.
 */
export function koerper(z: Zufall, hz: number, reihe: readonly number[], ab: number, leiser = 0.5): Mode[] {
  return reihe.map((r) => [streu(z, hz * r, 0.025), streu(z, ab * r ** -0.65, 0.15), streu(z, r ** -leiser, 0.3)]);
}

/** Kleiner Schaltkontakt: harter Schlag mit zwei schnellen Prellern. `groesse` 1 ist ein Relais, 3 ein Schütz. */
export function relais(b: Blatt, z: Zufall, t: number, pegel: number, groesse = 1): void {
  let wann = t;
  let p = pegel;
  for (let i = 0; i < 3; i++) {
    moden(b, wann, p, koerper(z, 2100 / groesse, [1, 1.47, 2.36, 3.7], 0.0055 * groesse, 0.25), 0.00008 * groesse);
    stoss(b, z, wann, p * 1.2, { ab: 0.0012 * groesse, hell: 9000, ueber: 900 / groesse });
    wann += streu(z, 0.0032 * groesse, 0.4) / (i + 1);
    p *= 0.38;
  }
}

/** Stoff eines Bauteils: Obertonreihe, Klanghöhe, Ausklang und Härte des Anschlags. */
export const STOFFE = {
  stahl: { reihe: PLATTE, hoch: 1, ab: 1, kontakt: 0.00012 },
  kupfer: { reihe: FEDER, hoch: 0.72, ab: 1.25, kontakt: 0.0002 },
  keramik: { reihe: STAB, hoch: 1.55, ab: 0.42, kontakt: 0.00007 },
  messing: { reihe: GLOCKE, hoch: 0.9, ab: 1.7, kontakt: 0.00015 },
} as const;
export type Stoff = keyof typeof STOFFE;

/** Bauteil schlägt an oder rastet ein. `groesse` 1 ist ein Pistolenschlitten, 2 ein schwerer Verschluss. */
export function schlag(b: Blatt, z: Zufall, t: number, pegel: number, groesse: number, stoff: Stoff = 'stahl'): void {
  const s = STOFFE[stoff];
  moden(b, t, pegel * 0.55, koerper(z, (980 * s.hoch) / groesse, s.reihe, 0.016 * s.ab * groesse ** 0.6, 0.35), s.kontakt * groesse);
  moden(b, t, pegel * 0.5, [[streu(z, 260 / groesse ** 0.7, 0.06), 0.011 * groesse, 1]], 0.0004);
  stoss(b, z, t, pegel * 1.3, { ab: 0.0022 * groesse, hell: 11000 / groesse ** 0.5, dumpf: 2500, ueber: 350 });
}

/** Teile gleiten aneinander: rauschend und mit feinem Rattern. */
export function gleiten(b: Blatt, z: Zufall, t: number, dauer: number, pegel: number, groesse: number): void {
  const { d, rate } = b;
  const start = Math.round(t * rate);
  const n = Math.min(d.length - start, Math.round(dauer * rate));
  const c1 = 1 - Math.exp((-TAU * klemme(5200 / groesse, 800, 9000)) / rate);
  const c2 = 1 - Math.exp((-TAU * (900 / groesse)) / rate);
  const rattern = streu(z, 95 / groesse, 0.2);
  let s = z.u32() | 1;
  let t1 = 0;
  let t2 = 0;
  for (let i = 0; i < n; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    t1 += c1 * (s * 4.656612873077393e-10 - t1);
    t2 += c2 * (t1 - t2);
    const f = i / n;
    const zahn = 0.55 + 0.45 * Math.cos(TAU * rattern * (i / rate) * (1 + 0.6 * f)) ** 3;
    d[start + i]! += (t1 - t2) * pegel * zahn * Math.sin(Math.PI * f ** 0.8);
  }
}

/** Spule entlädt sich: ein in Millisekunden abstürzender, rauer Ton. Zu kurz und zu rau, um als Piepen zu gelten. */
export function spule(b: Blatt, z: Zufall, t: number, pegel: number, von: number, nach: number, fall: number, ab: number, rau = 0.35): void {
  const { d, rate } = b;
  const start = Math.round(t * rate);
  const n = Math.min(d.length - start, Math.ceil(ab * 7 * rate));
  const kf = Math.exp(-1 / (fall * rate));
  const ka = Math.exp(-1 / (ab * rate));
  let df = von - nach;
  let e = pegel;
  let p = 0;
  let r = 0;
  let s = z.u32() | 1;
  for (let i = 0; i < n; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    r += 0.3 * (s * 4.656612873077393e-10 - r);
    const x = Math.sin(p);
    d[start + i]! += e * x * (1.4 - 0.4 * x * x);
    p += (TAU * (nach + df) * (1 + rau * 4 * r)) / rate;
    df *= kf;
    e *= ka;
  }
}

/**
 * Magnetisches Schnarren im Raster des Stromnetzes: 100 Kernschläge je Sekunde, jeder weckt die Töne in `faerbung` (Hz).
 */
export function schnarren(b: Blatt, z: Zufall, t: number, dauer: number, pegel: number, ab: number, faerbung: readonly number[]): void {
  for (let i = 0; i * 0.01 < dauer; i++) {
    const p = pegel * Math.exp((-i * 0.01) / ab) * streu(z, 1, 0.15);
    moden(b, t + i * 0.01 + 0.0002 * z.f(), i % 2 === 0 ? p : -p * 0.8, faerbung.map((hz, k): Mode => [streu(z, hz, 0.01), 0.0035, 1 / (1 + k * 0.4)]), 0.0001);
  }
}
