import type { Daten } from '../daten/daten.ts';
import { cos, klemme, mix, sin } from '../mathe/mathe.ts';

/**
 * Körperhaltung eines Spielers als Gelenkpunkte in der Welt.
 * Der Server prüft damit Treffer, der Client zeichnet damit die Figur: Getroffen wird genau, was man sieht.
 */
export const G_KOPF = 0;
export const G_HALS = 1;
export const G_BRUST_OBEN = 2;
export const G_BRUST_UNTEN = 3;
export const G_BECKEN = 4;
export const G_SCHULTER_L = 5;
export const G_SCHULTER_R = 6;
export const G_ELLBOGEN_L = 7;
export const G_ELLBOGEN_R = 8;
export const G_HAND_L = 9;
export const G_HAND_R = 10;
export const G_HUEFTE_L = 11;
export const G_HUEFTE_R = 12;
export const G_KNIE_L = 13;
export const G_KNIE_R = 14;
export const G_FUSS_L = 15;
export const G_FUSS_R = 16;
export const ANZAHL_GELENKE = 17;

/** Nur das, was die Haltung bestimmt. Spieler, Aufzeichnungen und Anzeigezustände erfüllen das alle. */
export interface HaltungsZustand {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  gier: number;
  neigung: number;
  duck: number;
  amBoden: boolean;
  gangPhase: number;
  gangStaerke: number;
}

const OBERSCHENKEL = 0.46;
const UNTERSCHENKEL = 0.46;
const OBERARM = 0.29;
const UNTERARM = 0.27;
const KNOECHEL = 0.09;

const p = { x: 0, y: 0, z: 0 };

function setze(g: Float64Array, i: number, x: number, y: number, z: number): void {
  g[i * 3] = x;
  g[i * 3 + 1] = y;
  g[i * 3 + 2] = z;
}

/** Gelenk zwischen a und b, das in Richtung (rx, ry, rz) ausknickt. Ergebnis in `p`. */
function knick(ax: number, ay: number, az: number, bx: number, by: number, bz: number, la: number, lb: number, rx: number, ry: number, rz: number): void {
  let dx = bx - ax;
  let dy = by - ay;
  let dz = bz - az;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d < 1e-6) {
    p.x = ax + rx * la;
    p.y = ay + ry * la;
    p.z = az + rz * la;
    return;
  }
  dx /= d;
  dy /= d;
  dz /= d;
  const l = klemme(d, Math.abs(la - lb) + 1e-4, la + lb - 1e-4);
  const c = klemme((la * la + l * l - lb * lb) / (2 * la * l), -1, 1);
  const s = Math.sqrt(1 - c * c);
  const punkt = rx * dx + ry * dy + rz * dz;
  let ux = rx - dx * punkt;
  let uy = ry - dy * punkt;
  let uz = rz - dz * punkt;
  const ul = Math.sqrt(ux * ux + uy * uy + uz * uz);
  if (ul > 1e-6) {
    ux /= ul;
    uy /= ul;
    uz /= ul;
  }
  p.x = ax + dx * la * c + ux * la * s;
  p.y = ay + dy * la * c + uy * la * s;
  p.z = az + dz * la * c + uz * la * s;
}

/** Berechnet alle Gelenke. `g` braucht ANZAHL_GELENKE * 3 Plätze. */
export function berechneHaltung(s: HaltungsZustand, daten: Daten, g: Float64Array): void {
  const b = daten.bewegung;
  const fx = -sin(s.gier);
  const fz = -cos(s.gier);
  const rx = cos(s.gier);
  const rz = -sin(s.gier);
  const ex = s.x;
  const ey = s.y + mix(b.augeStehend, b.augeGeduckt, s.duck);
  const ez = s.z;
  const lehne = klemme(s.neigung, -1.2, 1.2) * -0.11;

  setze(g, G_KOPF, ex, ey + 0.02, ez);
  setze(g, G_HALS, ex - fx * 0.03, ey - 0.15, ez - fz * 0.03);
  const boX = ex - fx * (0.045 + lehne * 0.3);
  const boY = ey - 0.27;
  const boZ = ez - fz * (0.045 + lehne * 0.3);
  setze(g, G_BRUST_OBEN, boX, boY, boZ);
  const zurueck = mix(0.05, 0.17, s.duck) + lehne;
  const bkX = ex - fx * zurueck;
  const bkY = ey - mix(0.74, 0.68, s.duck);
  const bkZ = ez - fz * zurueck;
  setze(g, G_BECKEN, bkX, bkY, bkZ);
  setze(g, G_BRUST_UNTEN, mix(boX, bkX, 0.55), mix(boY, bkY, 0.55), mix(boZ, bkZ, 0.55));

  // Arme halten die Waffe in Blickrichtung. Drehpunkt ist die Schulterlinie.
  const cn = cos(s.neigung);
  const sn = sin(s.neigung);
  const slX = boX - rx * 0.19 + fx * 0.05;
  const slZ = boZ - rz * 0.19 + fz * 0.05;
  const srX = boX + rx * 0.19 - fx * 0.02;
  const srZ = boZ + rz * 0.19 - fz * 0.02;
  const sY = boY + 0.06;
  setze(g, G_SCHULTER_L, slX, sY, slZ);
  setze(g, G_SCHULTER_R, srX, sY, srZ);
  const hand = (i: number, vor: number, seit: number, hoch: number): void => {
    const v = vor * cn - hoch * sn;
    const h = vor * sn + hoch * cn;
    setze(g, i, ex + fx * v + rx * seit, sY + h, ez + fz * v + rz * seit);
  };
  hand(G_HAND_R, 0.27, 0.13, 0.0);
  hand(G_HAND_L, 0.5, 0.03, 0.03);
  knick(slX, sY, slZ, g[G_HAND_L * 3]!, g[G_HAND_L * 3 + 1]!, g[G_HAND_L * 3 + 2]!, OBERARM, UNTERARM, -rx * 0.4, -1, -rz * 0.4);
  setze(g, G_ELLBOGEN_L, p.x, p.y, p.z);
  knick(srX, sY, srZ, g[G_HAND_R * 3]!, g[G_HAND_R * 3 + 1]!, g[G_HAND_R * 3 + 2]!, OBERARM, UNTERARM, rx * 0.8, -1, rz * 0.8);
  setze(g, G_ELLBOGEN_R, p.x, p.y, p.z);

  // Beine: Schrittstellung im Stand, Laufzyklus in Bewegungsrichtung.
  const tempo = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
  const lauf = tempo > 0.2 ? klemme(s.gangStaerke * 1.4, 0, 1) : 0;
  // Bei kleinem Tempo auch kleine Schritte: So wandern die Füße beim Gegenlenken durch die Mitte, statt umzuspringen.
  const mx = s.vx / Math.max(tempo, 3.6);
  const mz = s.vz / Math.max(tempo, 3.6);
  for (let seite = 0; seite < 2; seite++) {
    const vz = seite === 0 ? -1 : 1;
    const hx = bkX + rx * 0.1 * vz;
    const hy = bkY - 0.04;
    const hz = bkZ + rz * 0.1 * vz;
    setze(g, G_HUEFTE_L + seite, hx, hy, hz);
    const phase = s.gangPhase + (seite === 0 ? 0 : 3.141592653589793);
    const schwung = cos(phase) * 0.44 * lauf;
    const hub = Math.max(0, -sin(phase)) * 0.2 * lauf;
    const standVor = mix(0.13, 0.2, s.duck) * -vz * (1 - lauf);
    const standSeit = mix(mix(0.13, 0.15, s.duck), 0.08, lauf) * vz;
    let ax = s.x + fx * standVor + rx * standSeit + mx * schwung;
    let ay = s.y + KNOECHEL + hub;
    let az = s.z + fz * standVor + rz * standSeit + mz * schwung;
    if (!s.amBoden) {
      ay = s.y + KNOECHEL + 0.1 + (seite === 0 ? 0.12 : 0);
      ax -= fx * 0.12;
      az -= fz * 0.12;
    }
    // Der Fuß bleibt in Reichweite des Beins.
    const dx = ax - hx;
    const dy = ay - hy;
    const dz = az - hz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const max = OBERSCHENKEL + UNTERSCHENKEL - 0.005;
    if (d > max) {
      ax = hx + (dx / d) * max;
      ay = hy + (dy / d) * max;
      az = hz + (dz / d) * max;
    }
    setze(g, G_FUSS_L + seite, ax, ay, az);
    knick(hx, hy, hz, ax, ay, az, OBERSCHENKEL, UNTERSCHENKEL, fx + rx * 0.25 * vz, 0, fz + rz * 0.25 * vz);
    setze(g, G_KNIE_L + seite, p.x, p.y, p.z);
  }
}

export const ZONE_KOPF = 0;
export const ZONE_BRUST = 1;
export const ZONE_BAUCH = 2;
export const ZONE_BEINE = 3;
export const ZONEN_NAMEN = ['kopf', 'brust', 'bauch', 'beine'] as const;

/** Trefferkapseln: Zone, Gelenk a, Gelenk b, Radius, ob es nur ein Arm ist. */
const KAPSELN: readonly (readonly [number, number, number, number, boolean])[] = [
  [ZONE_KOPF, G_KOPF, G_KOPF, 0.135, false],
  [ZONE_BRUST, G_BRUST_OBEN, G_BRUST_UNTEN, 0.19, false],
  [ZONE_BRUST, G_SCHULTER_L, G_SCHULTER_R, 0.09, false],
  [ZONE_BRUST, G_HALS, G_BRUST_OBEN, 0.08, false],
  [ZONE_BAUCH, G_BRUST_UNTEN, G_BECKEN, 0.17, false],
  [ZONE_BEINE, G_HUEFTE_L, G_KNIE_L, 0.09, false],
  [ZONE_BEINE, G_HUEFTE_R, G_KNIE_R, 0.09, false],
  [ZONE_BEINE, G_KNIE_L, G_FUSS_L, 0.075, false],
  [ZONE_BEINE, G_KNIE_R, G_FUSS_R, 0.075, false],
  [ZONE_BRUST, G_SCHULTER_L, G_ELLBOGEN_L, 0.06, true],
  [ZONE_BRUST, G_SCHULTER_R, G_ELLBOGEN_R, 0.06, true],
  [ZONE_BRUST, G_ELLBOGEN_L, G_HAND_L, 0.055, true],
  [ZONE_BRUST, G_ELLBOGEN_R, G_HAND_R, 0.055, true],
];

function strahlKapsel(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r: number,
): number {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const oax = ox - ax;
  const oay = oy - ay;
  const oaz = oz - az;
  const baba = bax * bax + bay * bay + baz * baz;
  const bard = bax * dx + bay * dy + baz * dz;
  const baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = dx * oax + dy * oay + dz * oaz;
  const oaoa = oax * oax + oay * oay + oaz * oaz;
  const a = baba - bard * bard;
  let nahesEnde = rdoa * -1 > 0 ? 0 : 1;
  if (a > 1e-9) {
    const b = baba * rdoa - baoa * bard;
    const c = baba * oaoa - baoa * baoa - r * r * baba;
    const h = b * b - a * c;
    if (h < 0) return -1;
    const t = (-b - Math.sqrt(h)) / a;
    const y = baoa + t * bard;
    if (y > 0 && y < baba) return t;
    nahesEnde = y <= 0 ? 0 : 1;
  } else {
    // Strahl parallel zur Achse (oder Kugel): das nähere Ende zählt.
    nahesEnde = bard >= 0 ? 0 : 1;
  }
  const cx = nahesEnde === 0 ? oax : ox - bx;
  const cy = nahesEnde === 0 ? oay : oy - by;
  const cz = nahesEnde === 0 ? oaz : oz - bz;
  const b2 = dx * cx + dy * cy + dz * cz;
  const c2 = cx * cx + cy * cy + cz * cz - r * r;
  const h2 = b2 * b2 - c2;
  return h2 > 0 ? -b2 - Math.sqrt(h2) : -1;
}

export interface KoerperTreffer {
  /** Entfernung entlang des Strahls oder -1. */
  t: number;
  zone: number;
}

/**
 * Trifft der Strahl die Figur? Arme verdecken nichts: Liegt hinter dem Arm Kopf, Brust oder Bauch, zählt diese Zone.
 */
export function trefferZone(g: Float64Array, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, aus: KoerperTreffer): boolean {
  aus.t = -1;
  aus.zone = -1;
  let armT = -1;
  for (let i = 0; i < KAPSELN.length; i++) {
    const k = KAPSELN[i]!;
    const a = k[1] * 3;
    const b = k[2] * 3;
    const t = strahlKapsel(ox, oy, oz, dx, dy, dz, g[a]!, g[a + 1]!, g[a + 2]!, g[b]!, g[b + 1]!, g[b + 2]!, k[3]);
    if (t < 0) continue;
    if (k[4]) {
      if (armT < 0 || t < armT) armT = t;
    } else if (aus.t < 0 || t < aus.t) {
      aus.t = t;
      aus.zone = k[0];
    }
  }
  if (aus.t < 0 && armT >= 0) {
    aus.t = armT;
    aus.zone = ZONE_BRUST;
  }
  return aus.t >= 0;
}
