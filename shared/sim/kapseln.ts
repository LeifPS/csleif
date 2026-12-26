import type { Daten } from '../daten/daten.ts';
import { GRAD, PI, acos, cos, hoch, klemme, sin } from '../mathe/mathe.ts';
import { MASKE_KAPSEL, MASKE_KUGEL, neuerTreffer } from '../welt/kollision.ts';
import type { Welt } from '../welt/welt.ts';
import { schadenNachRuestung, type SchadensErgebnis } from './ballistik.ts';
import { TAKT_RATE } from './bewegung.ts';
import { D_BOGEN, D_NEBEL, D_STOERUNG, aufprall, type Ding } from './dinge.ts';
import { KAPSEL_BLITZ, KAPSEL_LICHTBOGEN, KAPSEL_LOEST_AUS, KAPSEL_NEBEL, KAPSEL_SPLITTER, KAPSEL_STOERER, WAFFE_KAPSEL } from './kapselarten.ts';
import type { Simulation } from './simulation.ts';
import { augenHoehe, koerperHoehe, type Spieler } from './spieler.ts';

export interface Wurf {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

const start = neuerTreffer();

/** Start einer Kapsel aus der Hand. Raum, Flugbahn-Anzeige und Bots benutzen dieselbe Rechnung. */
export function wurfStart(s: Pick<Spieler, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz' | 'duck' | 'gier' | 'neigung'>, kurz: boolean, welt: Welt, daten: Daten, aus: Wurf): void {
  const w = daten.kapseln.wurf;
  // Beim Blick nach oben oder unten geht der Wurf immer genauer dorthin, wo man hinschaut.
  const n = klemme(s.neigung + w.anheben * GRAD * (1 - Math.abs(s.neigung) / (PI / 2)), -1.5, 1.5);
  const c = cos(n);
  const rx = -sin(s.gier) * c;
  const ry = sin(n);
  const rz = -cos(s.gier) * c;
  const auge = s.y + augenHoehe(s as Spieler, daten) - (kurz ? 0.35 : 0.08);
  const vor = 0.45;
  welt.fahreKasten(s.x, auge, s.z, s.x + rx * vor, auge + ry * vor, s.z + rz * vor, w.halb, w.halb, w.halb, MASKE_KAPSEL, start);
  const a = start.startFest ? 0 : start.anteil * vor;
  const tempo = kurz ? w.kurz : w.weit;
  aus.x = Math.fround(s.x + rx * a);
  // Dinge haben ihren Fußpunkt unten.
  aus.y = Math.fround(auge + ry * a - w.halb);
  aus.z = Math.fround(s.z + rz * a);
  aus.vx = Math.fround(rx * tempo + s.vx * w.mitnahme);
  aus.vy = Math.fround(ry * tempo + klemme(s.vy, -6, 6) * w.mitnahme);
  aus.vz = Math.fround(rz * tempo + s.vz * w.mitnahme);
}

/** Soll die Kapsel in diesem Takt auslösen? Direkt nach `rechneDing` fragen: Es zählt der letzte Aufprall. */
export function loestAus(d: Ding, takt: number, daten: Daten): boolean {
  const alter = (takt + 1 - d.ab) / TAKT_RATE;
  const art = daten.kapseln.arten[d.wert]!;
  if ('zuender' in art) return alter >= art.zuender;
  if (d.ruht || alter >= art.laengstens) return true;
  if (d.wert === KAPSEL_LICHTBOGEN) return aufprall.ny > 0.7;
  if (d.wert === KAPSEL_STOERER) return aufprall.wucht > 0;
  return false;
}

/** Eine Kapsel löst aus: Sie verschwindet, und ihre Wirkung beginnt. */
export function loese(sim: Simulation, d: Ding): void {
  sim.entferneDing(d);
  const y = d.y + sim.daten.kapseln.wurf.halb;
  sim.melde({ art: 'kapsel', nr: d.von, kapsel: d.wert, was: KAPSEL_LOEST_AUS, x: d.x, y, z: d.z });
  const bleibt = d.wert === KAPSEL_NEBEL ? D_NEBEL : d.wert === KAPSEL_LICHTBOGEN ? D_BOGEN : d.wert === KAPSEL_STOERER ? D_STOERUNG : -1;
  if (bleibt >= 0) {
    const w = sim.neuesDing({ art: bleibt, wert: d.wert, mag: 0, res: 0, von: d.von, x: d.x, y: d.y, z: d.z, vx: 0, vy: 0, vz: 0, gier: 0 });
    w.ruht = true;
  } else if (d.wert === KAPSEL_BLITZ) blende(sim, d.x, y, d.z);
  else zerlege(sim, d.von, d.x, y, d.z);
}

/** Wie stark ein Blitz an diesem Ort jemanden trifft, der in die gegebene Richtung schaut: 0 gar nicht, 1 voll. */
export function blendStaerke(sim: Simulation, x: number, y: number, z: number, ax: number, ay: number, az: number, gier: number, neigung: number): number {
  const b = sim.daten.kapseln.arten[KAPSEL_BLITZ];
  const dx = x - ax;
  const dy = y - ay;
  const dz = z - az;
  const weit = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (weit >= b.reichweite) return 0;
  // Etwas über dem Boden, damit eine Kante oder Stufe den Blitz nicht ganz schluckt.
  if (!sim.sichtFrei(ax, ay, az, x, y + 0.12, z)) return 0;
  const c = cos(neigung);
  const blick = weit < 0.3 ? 1 : (-sin(gier) * c * dx + sin(neigung) * dy - cos(gier) * c * dz) / weit;
  const winkel = acos(klemme(blick, -1, 1)) / GRAD;
  // Im Bild voll, am Rand des Blickfelds halb, mit dem Rücken dazu nur noch ein Schimmer.
  const nachWinkel = winkel < 45 ? 1 : winkel < 95 ? 1 - 0.55 * ((winkel - 45) / 50) : winkel < 130 ? 0.45 - 0.3 * ((winkel - 95) / 35) : 0.15;
  const nachWeite = weit < 9 ? 1 : 1 - 0.75 * ((weit - 9) / (b.reichweite - 9));
  return nachWinkel * nachWeite;
}

function blende(sim: Simulation, x: number, y: number, z: number): void {
  const b = sim.daten.kapseln.arten[KAPSEL_BLITZ];
  for (const s of sim.spieler) {
    if (!s.lebt) continue;
    const st = blendStaerke(sim, x, y, z, s.x, s.y + augenHoehe(s, sim.daten), s.z, s.gier, s.neigung);
    if (st <= 0.02) continue;
    const voll = Math.max(s.blindBis, sim.takt + b.voll * Math.max(0, st * 1.25 - 0.25) * TAKT_RATE);
    s.blindWeg = Math.max(s.blindWeg, voll + b.ausklang * (0.25 + 0.75 * st) * TAKT_RATE);
    s.blindBis = voll;
  }
}

/** Blendung eines Spielers zu einem Zeitpunkt: 1 sieht nichts, 0 sieht alles. */
export function blendung(s: Pick<Spieler, 'blindBis' | 'blindWeg'>, takt: number): number {
  if (takt >= s.blindWeg) return 0;
  if (takt <= s.blindBis) return 1;
  const r = 1 - (takt - s.blindBis) / (s.blindWeg - s.blindBis);
  return r * r * (3 - 2 * r);
}

/** Anteil des Schadens: Gegner ganz, das eigene Team wenig, sich selbst ganz. */
export function kapselAnteil(sim: Simulation, von: number, opfer: Spieler): number {
  const taeter = sim.spieler[von];
  return taeter !== undefined && taeter !== opfer && taeter.team === opfer.team ? sim.daten.kapseln.teamAnteil : 1;
}

const schaden: SchadensErgebnis = { lp: 0, ruestung: 0 };
/** Punkte am Körper (Anteil der Größe) und wie viel jeder zählt, wenn der Splitter freie Bahn dorthin hat. */
const KOERPER: readonly (readonly [number, number])[] = [
  [0.12, 0.25],
  [0.6, 0.45],
  [0.9, 0.3],
];

function zerlege(sim: Simulation, von: number, x: number, y: number, z: number): void {
  const sp = sim.daten.kapseln.arten[KAPSEL_SPLITTER];
  sim.zerbrichGlasUm(x, y, z, sp.glasRadius);
  const taeter = sim.spieler[von] ?? null;
  for (const s of sim.spieler) {
    if (!s.lebt) continue;
    const h = koerperHoehe(s, sim.daten);
    const dx = s.x - x;
    const dy = klemme(y, s.y, s.y + h) - y;
    const dz = s.z - z;
    const weit = Math.max(0, Math.sqrt(dx * dx + dy * dy + dz * dz) - 0.3);
    if (weit >= sp.radius) continue;
    let frei = 0;
    for (const [hoehe, zaehlt] of KOERPER) if (sim.welt.streckeFrei(x, y + 0.1, z, s.x, s.y + h * hoehe, s.z, MASKE_KUGEL)) frei += zaehlt;
    if (frei === 0) continue;
    const roh = sp.schaden * hoch(1 - weit / sp.radius, sp.abfall) * frei * kapselAnteil(sim, von, s);
    schadenNachRuestung(sim.daten, roh, 1, sp.ruestung, s, schaden);
    sim.verletze(s, taeter, schaden.lp, schaden.ruestung, 1, WAFFE_KAPSEL + KAPSEL_SPLITTER, s.x, s.y + h * 0.6, s.z, false);
  }
}
