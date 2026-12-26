import type { Daten } from '../daten/daten.ts';
import { GRAD, TAU, cos, klemme, mix, naehere, sin } from '../mathe/mathe.ts';
import { MASKE_SPIELER, neuerTreffer } from '../welt/kollision.ts';
import type { Welt } from '../welt/welt.ts';
import { T_DUCKEN, T_LINKS, T_RECHTS, T_SCHLEICHEN, T_SPRUNG, T_VOR, T_ZURUECK } from './befehl.ts';
import type { Spieler } from './spieler.ts';

export const TAKT_RATE = 60;
export const TAKT = 1 / TAKT_RATE;

/** Kletterbereich an einer Wand. (nx, nz) zeigt von der Wand zum Kletternden. */
/** So weit reicht der Kletterraum über die obere Kante hinaus. */
export const LEITER_UEBERSTAND = 0.9;

export interface Leiter {
  min: [number, number, number];
  max: [number, number, number];
  nx: number;
  nz: number;
}

export interface Nachbar {
  x: number;
  y: number;
  z: number;
  hoehe: number;
}

export interface BewegungsUmgebung {
  welt: Welt;
  daten: Daten;
  leitern: readonly Leiter[];
  /** Andere lebende Spieler, gegen die man sich abdrückt. */
  nachbarn: readonly Nachbar[];
}

/** Was in diesem Takt beim Bewegen passiert ist (für Geräusche, Kamera und Fallschaden). */
export interface BewegungsFolgen {
  schritt: boolean;
  leiterSchritt: boolean;
  sprung: boolean;
  /** Aufprallgeschwindigkeit bei einer Landung, sonst 0. */
  landung: number;
}

export function neueFolgen(): BewegungsFolgen {
  return { schritt: false, leiterSchritt: false, sprung: false, landung: 0 };
}

const t = neuerTreffer();
const BODEN_FUEHLER = 0.03;
const UEBERSCHWUNG = 1.001;
const MAX_EBENEN = 5;
const ebenen = new Float64Array(MAX_EBENEN * 3);

interface Kasten {
  halb: number;
  hoehe: number;
}
const kasten: Kasten = { halb: 0.36, hoehe: 1.8 };

/** Letzte Anfrage dieses Takts. Wer steht, prüft den Boden vor und nach der Bewegung an derselben Stelle. */
const zuletzt = { gilt: false, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, hoehe: 0 };

function fahre(u: BewegungsUmgebung, x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
  const a = zuletzt;
  if (a.gilt && a.x === x && a.y === y && a.z === z && a.nx === nx && a.ny === ny && a.nz === nz && a.hoehe === kasten.hoehe) return;
  a.gilt = true;
  a.x = x;
  a.y = y;
  a.z = z;
  a.nx = nx;
  a.ny = ny;
  a.nz = nz;
  a.hoehe = kasten.hoehe;
  const hh = kasten.hoehe / 2;
  u.welt.fahreKasten(x, y + hh, z, nx, ny + hh, nz, kasten.halb, hh, kasten.halb, MASKE_SPIELER, t);
}

export function platzFrei(u: { welt: Welt }, x: number, y: number, z: number, halb: number, hoehe: number): boolean {
  return u.welt.istFrei(x, y + hoehe / 2, z, halb - 0.001, hoehe / 2 - 0.001, halb - 0.001, MASKE_SPIELER);
}

/**
 * Bewegt den Spieler einen Takt weiter. `tempoMax` ist das Lauftempo mit der aktuellen Waffe.
 * `gesperrt` hält die Füße fest (Kaufphase, Anschließen), Umsehen und Ducken bleiben erlaubt.
 */
export function bewege(s: Spieler, tasten: number, tempoMax: number, gesperrt: boolean, u: BewegungsUmgebung, folgen: BewegungsFolgen): void {
  const b = u.daten.bewegung;
  folgen.schritt = false;
  folgen.leiterSchritt = false;
  folgen.sprung = false;
  folgen.landung = 0;
  zuletzt.gilt = false;
  kasten.halb = b.halbeBreite;
  kasten.hoehe = mix(b.hoeheStehend, b.hoeheGeduckt, s.duck);

  // Wunschrichtung in der Ebene.
  let vor = 0;
  let seit = 0;
  if (!gesperrt) {
    if ((tasten & T_VOR) !== 0) vor += 1;
    if ((tasten & T_ZURUECK) !== 0) vor -= 1;
    if ((tasten & T_RECHTS) !== 0) seit += 1;
    if ((tasten & T_LINKS) !== 0) seit -= 1;
  }
  const sg = sin(s.gier);
  const cg = cos(s.gier);
  let wx = -sg * vor + cg * seit;
  let wz = -cg * vor - sg * seit;
  if (vor !== 0 && seit !== 0) {
    wx *= Math.SQRT1_2;
    wz *= Math.SQRT1_2;
  }

  ducke(s, (tasten & T_DUCKEN) !== 0, u);
  fuehleBoden(s, u, folgen, false, -s.vy);

  // Sprungtaste: gilt erst nach dem Loslassen wieder, ein etwas zu früher Druck in der Luft zählt aber noch.
  if ((tasten & T_SPRUNG) !== 0 && !gesperrt) {
    if (!s.sprungGesperrt) s.sprungWunsch = 5;
    s.sprungGesperrt = true;
  } else {
    s.sprungGesperrt = false;
  }

  if (s.leiterSperre > 0) s.leiterSperre--;
  const leiter = findeLeiter(s, u, vor, wx, wz);
  if (leiter >= 0) {
    klettere(s, u, leiter, vor, seit, (tasten & T_SCHLEICHEN) !== 0 || s.duck > 0.5, folgen);
  } else {
    s.leiter = -1;
    let sprang = false;
    let aufprall = 0;
    if (s.sprungWunsch > 0) {
      s.sprungWunsch--;
      if (s.amBoden) {
        const hoehe = b.sprungHoehe * (1 - b.sprungErmuedungHoehe * s.sprungErmuedung);
        s.vy = Math.sqrt(2 * b.schwerkraft * hoehe);
        s.amBoden = false;
        s.sprungWunsch = 0;
        sprang = true;
        folgen.sprung = true;
      }
    }

    let tempo = tempoMax * (1 - (1 - b.trefferTempoFaktor) * s.langsam) * (1 - b.sprungErmuedungTempo * s.sprungErmuedung);
    if ((tasten & T_SCHLEICHEN) !== 0) tempo *= mix(b.tempoSchleichen / b.tempoLaufen, b.tempoDucken / b.tempoLaufen, s.duck);
    else tempo *= mix(1, b.tempoDucken / b.tempoLaufen, s.duck);

    if (s.amBoden) {
      reibe(s, b.reibung, b.bremsSchwelle);
      const vorher = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
      beschleunige(s, wx, wz, tempo, b.beschleunigung);
      // Schräg gegen eine Wand schluckt sie jeden Takt den Anteil in Wunschrichtung. Ohne Grenze würde man daran entlang immer schneller.
      begrenze(s, Math.max(vorher, tempo));
      weicheNachbarnAus(s, u, b.abdrueckenTempo);
      laufe(s, u);
    } else {
      const vorher = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
      beschleunige(s, wx, wz, Math.min(tempo, b.luftWunschTempo), b.luftBeschleunigung);
      const hoechstens = Math.max(vorher, (b.luftHoechstTempo * tempoMax) / b.tempoLaufen);
      begrenze(s, hoechstens);
      weicheNachbarnAus(s, u, b.abdrueckenTempo);
      s.vy = Math.max(-b.hoechstFallTempo, s.vy - 0.5 * b.schwerkraft * TAKT);
      aufprall = -s.vy;
      gleite(s, u, TAKT);
      // Eine Schräge lenkt den Sturz nach vorn um. Daraus darf kein Tempo werden, das man mit Sprüngen über die Karte trägt.
      begrenze(s, hoechstens);
      s.vy = Math.max(-b.hoechstFallTempo, s.vy - 0.5 * b.schwerkraft * TAKT);
    }
    if (!sprang) fuehleBoden(s, u, folgen, true, aufprall);
  }

  schreite(s, u.daten, folgen);

  s.duckErmuedung = Math.max(0, s.duckErmuedung - b.duckErmuedungErholung * TAKT);
  if (s.amBoden) s.sprungErmuedung = Math.max(0, s.sprungErmuedung - TAKT / b.sprungErmuedungErholung);
  s.langsam = Math.max(0, s.langsam - TAKT / b.trefferTempoErholung);
  s.landung = Math.max(0, s.landung - TAKT / 0.35);
}

function ducke(s: Spieler, will: boolean, u: BewegungsUmgebung): void {
  const b = u.daten.bewegung;
  if (will && !s.duckTaste) s.duckErmuedung = Math.min(1, s.duckErmuedung + b.duckErmuedungProDuck);
  s.duckTaste = will;
  if (will ? s.duck >= 1 : s.duck <= 0) return;
  // Wer die Taste hämmert, wird träger. Das verhindert das Zittern der Trefferzonen.
  const traege = 1 - 0.65 * s.duckErmuedung * s.duckErmuedung;
  const neu = will ? naehere(s.duck, 1, (TAKT / b.duckZeit) * traege) : naehere(s.duck, 0, (TAKT / b.aufstehZeit) * traege);
  const altHoehe = mix(b.hoeheStehend, b.hoeheGeduckt, s.duck);
  const neuHoehe = mix(b.hoeheStehend, b.hoeheGeduckt, neu);
  if (neu > s.duck) {
    // In der Luft werden die Beine angezogen: Der Kopf bleibt, die Füße kommen hoch.
    if (!s.amBoden && s.leiter < 0) s.y += altHoehe - neuHoehe;
    s.duck = neu;
  } else {
    const mehr = neuHoehe - altHoehe;
    if (!s.amBoden && s.leiter < 0 && platzFrei(u, s.x, s.y - mehr, s.z, b.halbeBreite, neuHoehe)) {
      s.y -= mehr;
      s.duck = neu;
    } else if (platzFrei(u, s.x, s.y, s.z, b.halbeBreite, neuHoehe)) {
      s.duck = neu;
    }
  }
  kasten.hoehe = mix(b.hoeheStehend, b.hoeheGeduckt, s.duck);
}

function reibe(s: Spieler, reibung: number, schwelle: number): void {
  const tempo = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
  if (tempo < 1e-4) {
    s.vx = 0;
    s.vz = 0;
    return;
  }
  const neu = Math.max(0, tempo - Math.max(tempo, schwelle) * reibung * TAKT);
  s.vx *= neu / tempo;
  s.vz *= neu / tempo;
}

function beschleunige(s: Spieler, wx: number, wz: number, tempo: number, beschleunigung: number): void {
  if (wx === 0 && wz === 0) return;
  const fehlt = tempo - (s.vx * wx + s.vz * wz);
  if (fehlt <= 0) return;
  const a = Math.min(beschleunigung * TAKT, fehlt);
  s.vx += wx * a;
  s.vz += wz * a;
}

function begrenze(s: Spieler, hoechstens: number): void {
  const tempo = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
  if (tempo <= hoechstens) return;
  s.vx *= hoechstens / tempo;
  s.vz *= hoechstens / tempo;
}

/** Spieler sind füreinander weich: Man schiebt sich aus dem Weg, statt aneinander hängen zu bleiben. */
function weicheNachbarnAus(s: Spieler, u: BewegungsUmgebung, tempo: number): void {
  const breite = u.daten.bewegung.halbeBreite * 2;
  for (let i = 0; i < u.nachbarn.length; i++) {
    const n = u.nachbarn[i]!;
    if (s.y >= n.y + n.hoehe || n.y >= s.y + kasten.hoehe) continue;
    let dx = s.x - n.x;
    let dz = s.z - n.z;
    let d = Math.sqrt(dx * dx + dz * dz);
    if (d >= breite) continue;
    if (d < 1e-3) {
      dx = 1;
      dz = 0;
      d = 1;
    }
    dx /= d;
    dz /= d;
    const hinein = -(s.vx * dx + s.vz * dz);
    const naehe = klemme((breite - d) / (breite * 0.35), 0, 1);
    if (hinein > 0) {
      s.vx += dx * hinein * naehe;
      s.vz += dz * hinein * naehe;
    }
    s.vx += dx * tempo * naehe * 0.35;
    s.vz += dz * tempo * naehe * 0.35;
  }
}

function klippe(s: Spieler, nx: number, ny: number, nz: number): void {
  let zurueck = s.vx * nx + s.vy * ny + s.vz * nz;
  zurueck = zurueck < 0 ? zurueck * UEBERSCHWUNG : zurueck / UEBERSCHWUNG;
  s.vx -= nx * zurueck;
  s.vy -= ny * zurueck;
  s.vz -= nz * zurueck;
}

/** Schiebt den Spieler mit seiner Geschwindigkeit durch die Welt und lässt ihn an Flächen entlanggleiten. */
function gleite(s: Spieler, u: BewegungsUmgebung, dauer: number): boolean {
  let rest = dauer;
  let zahl = 0;
  let gestossen = false;
  for (let stoss = 0; stoss < 4; stoss++) {
    if (s.vx === 0 && s.vy === 0 && s.vz === 0) break;
    const ex = s.x + s.vx * rest;
    const ey = s.y + s.vy * rest;
    const ez = s.z + s.vz * rest;
    fahre(u, s.x, s.y, s.z, ex, ey, ez);
    if (t.ganzFest) {
      s.vx = 0;
      s.vy = 0;
      s.vz = 0;
      return true;
    }
    if (t.anteil > 0) {
      s.x += (ex - s.x) * t.anteil;
      s.y += (ey - s.y) * t.anteil;
      s.z += (ez - s.z) * t.anteil;
    }
    if (t.anteil === 1) break;
    gestossen = true;
    rest -= rest * t.anteil;
    if (zahl >= MAX_EBENEN) {
      s.vx = 0;
      s.vy = 0;
      s.vz = 0;
      return true;
    }
    // Dieselbe Fläche noch einmal: minimal abdrücken, sonst verklemmt man an Rundungsfehlern.
    let bekannt = false;
    for (let i = 0; i < zahl; i++) {
      if (ebenen[i * 3]! * t.nx + ebenen[i * 3 + 1]! * t.ny + ebenen[i * 3 + 2]! * t.nz > 0.99) {
        s.vx += t.nx * 0.02;
        s.vy += t.ny * 0.02;
        s.vz += t.nz * 0.02;
        bekannt = true;
        break;
      }
    }
    if (bekannt) continue;
    ebenen[zahl * 3] = t.nx;
    ebenen[zahl * 3 + 1] = t.ny;
    ebenen[zahl * 3 + 2] = t.nz;
    zahl++;

    // Geschwindigkeit so ändern, dass sie in keine der berührten Flächen mehr zeigt.
    for (let i = 0; i < zahl; i++) {
      const ax = ebenen[i * 3]!;
      const ay = ebenen[i * 3 + 1]!;
      const az = ebenen[i * 3 + 2]!;
      if (s.vx * ax + s.vy * ay + s.vz * az >= 0.002) continue;
      const vx = s.vx;
      const vy = s.vy;
      const vz = s.vz;
      klippe(s, ax, ay, az);
      for (let j = 0; j < zahl; j++) {
        if (j === i) continue;
        const bx = ebenen[j * 3]!;
        const by = ebenen[j * 3 + 1]!;
        const bz = ebenen[j * 3 + 2]!;
        if (s.vx * bx + s.vy * by + s.vz * bz >= 0.002) continue;
        klippe(s, bx, by, bz);
        if (s.vx * ax + s.vy * ay + s.vz * az >= 0) continue;
        // Zwischen zwei Flächen: nur noch entlang der gemeinsamen Kante.
        let kx = ay * bz - az * by;
        let ky = az * bx - ax * bz;
        let kz = ax * by - ay * bx;
        const l = Math.sqrt(kx * kx + ky * ky + kz * kz);
        if (l < 1e-6) {
          s.vx = 0;
          s.vy = 0;
          s.vz = 0;
          return true;
        }
        kx /= l;
        ky /= l;
        kz /= l;
        const d = kx * vx + ky * vy + kz * vz;
        s.vx = kx * d;
        s.vy = ky * d;
        s.vz = kz * d;
        for (let k = 0; k < zahl; k++) {
          if (k === i || k === j) continue;
          if (s.vx * ebenen[k * 3]! + s.vy * ebenen[k * 3 + 1]! + s.vz * ebenen[k * 3 + 2]! >= 0.002) continue;
          s.vx = 0;
          s.vy = 0;
          s.vz = 0;
          return true;
        }
      }
      break;
    }
  }
  return gestossen;
}

const bodenN = { x: 0, y: 1, z: 0 };

/** Gehen am Boden: Stufen steigen, Schrägen mit gleichem Tempo nehmen, bergab am Boden bleiben. */
function laufe(s: Spieler, u: BewegungsUmgebung): void {
  const b = u.daten.bewegung;
  const tempo2 = s.vx * s.vx + s.vz * s.vz;
  if (tempo2 < 1e-8) {
    s.vx = 0;
    s.vz = 0;
    s.vy = 0;
    return;
  }
  const wunschX = s.vx;
  const wunschZ = s.vz;
  s.vy = -(s.vx * bodenN.x + s.vz * bodenN.z) / bodenN.y;
  const startX = s.x;
  const startY = s.y;
  const startZ = s.z;
  const startVy = s.vy;
  if (gleite(s, u, TAKT)) {
    // Angestoßen: dasselbe noch einmal eine Stufe höher versuchen und den weiteren Weg nehmen.
    const flachX = s.x;
    const flachY = s.y;
    const flachZ = s.z;
    const flachVx = s.vx;
    const flachVy = s.vy;
    const flachVz = s.vz;
    s.x = startX;
    s.y = startY;
    s.z = startZ;
    s.vx = wunschX;
    s.vz = wunschZ;
    s.vy = startVy > 0 ? startVy : 0;
    fahre(u, s.x, s.y, s.z, s.x, s.y + b.stufenHoehe, s.z);
    const hoch = t.ganzFest ? 0 : b.stufenHoehe * t.anteil;
    s.y += hoch;
    gleite(s, u, TAKT);
    const runter = hoch + 0.01;
    fahre(u, s.x, s.y, s.z, s.x, s.y - runter, s.z);
    const steil = cos(b.steigungMaxGrad * GRAD);
    const gut = !t.startFest && t.anteil < 1 && t.ny >= steil;
    s.y -= runter * t.anteil;
    const wegStufe = (s.x - startX) * (s.x - startX) + (s.z - startZ) * (s.z - startZ);
    const wegFlach = (flachX - startX) * (flachX - startX) + (flachZ - startZ) * (flachZ - startZ);
    if (!gut || wegFlach >= wegStufe) {
      s.x = flachX;
      s.y = flachY;
      s.z = flachZ;
      s.vx = flachVx;
      s.vy = flachVy;
      s.vz = flachVz;
    }
  }
  s.vy = 0;
  // Treppab und bergab nicht abheben.
  fahre(u, s.x, s.y, s.z, s.x, s.y - b.stufenHoehe - BODEN_FUEHLER, s.z);
  if (!t.startFest && t.anteil < 1 && t.ny >= cos(b.steigungMaxGrad * GRAD)) s.y -= (b.stufenHoehe + BODEN_FUEHLER) * t.anteil;
}

/** Stellt fest, ob und worauf der Spieler steht. `aufprall` ist die Fallgeschwindigkeit vor dem Aufsetzen. */
function fuehleBoden(s: Spieler, u: BewegungsUmgebung, folgen: BewegungsFolgen, nachBewegung: boolean, aufprall: number): void {
  const b = u.daten.bewegung;
  bodenN.x = 0;
  bodenN.y = 1;
  bodenN.z = 0;
  if (s.vy > 0.3) {
    s.amBoden = false;
    return;
  }
  fahre(u, s.x, s.y, s.z, s.x, s.y - BODEN_FUEHLER, s.z);
  if (t.ganzFest || t.anteil === 1 || t.ny < cos(b.steigungMaxGrad * GRAD)) {
    s.amBoden = false;
    return;
  }
  bodenN.x = t.nx;
  bodenN.y = t.ny;
  bodenN.z = t.nz;
  s.bodenMaterial = u.welt.block(t.block, t.koerper).material;
  if (!s.amBoden) {
    if (aufprall > 0.5) {
      folgen.landung = Math.max(folgen.landung, aufprall);
      const haerte = klemme(aufprall / Math.sqrt(2 * b.schwerkraft * b.sprungHoehe), 0, 1);
      s.landung = Math.max(s.landung, haerte);
      s.sprungErmuedung = Math.min(1, s.sprungErmuedung + haerte);
      s.schrittWeg = 0;
    }
  }
  s.amBoden = true;
  s.vy = 0;
  if (nachBewegung) s.y -= BODEN_FUEHLER * t.anteil;
}

function findeLeiter(s: Spieler, u: BewegungsUmgebung, vor: number, wx: number, wz: number): number {
  if (u.leitern.length === 0 || s.leiterSperre > 0) return -1;
  const h = kasten.halb;
  for (let i = 0; i < u.leitern.length; i++) {
    const l = u.leitern[i]!;
    if (s.x + h <= l.min[0] || s.x - h >= l.max[0] || s.z + h <= l.min[2] || s.z - h >= l.max[2]) continue;
    if (s.y >= l.max[1] || s.y + kasten.hoehe * 0.6 <= l.min[1]) continue;
    if (s.leiter === i) return i;
    // Von hinten greift man durch eine frei stehende Leiter nicht hindurch.
    if (vorDerWand(s, l) < 0) continue;
    const zurWand = -(wx * l.nx + wz * l.nz);
    if (s.amBoden ? vor !== 0 && zurWand > 0.4 && s.y < l.max[1] - LEITER_UEBERSTAND - 0.05 : s.vy < 2.5) return i;
  }
  return -1;
}

/** Abstand der Körpermitte zu der Ebene, an der die Leiter hängt. */
function vorDerWand(s: Spieler, l: BewegungsUmgebung['leitern'][number]): number {
  return l.nx !== 0 ? (l.nx > 0 ? s.x - l.min[0] : l.max[0] - s.x) : l.nz > 0 ? s.z - l.min[2] : l.max[2] - s.z;
}

function klettere(s: Spieler, u: BewegungsUmgebung, nr: number, vor: number, seit: number, leise: boolean, folgen: BewegungsFolgen): void {
  const b = u.daten.bewegung;
  const l = u.leitern[nr]!;
  s.leiter = nr;
  s.sprungErmuedung = 0;
  if (s.sprungWunsch > 0) {
    // Abspringen, weg von der Wand.
    s.sprungWunsch = 0;
    s.leiter = -1;
    s.leiterSperre = 18;
    s.amBoden = false;
    s.vx = l.nx * b.leiterAbsprung;
    s.vz = l.nz * b.leiterAbsprung;
    s.vy = 1.5;
    folgen.sprung = true;
    gleite(s, u, TAKT);
    return;
  }
  const tempo = leise ? b.leiterTempoLeise : b.leiterTempo;
  // Blick deutlich nach unten dreht die Kletterrichtung um. Zur Wand gewandt klettert "vor" hoch, abgewandt "zurück".
  const blickZurWand = sin(s.gier) * l.nx + cos(s.gier) * l.nz;
  const richtung = blickZurWand > -0.2 ? 1 : -1;
  const hoch = s.neigung < -0.7 && richtung > 0 ? -vor : vor * richtung;
  const tx = -l.nz;
  const tz = l.nx;
  const rechtsX = cos(s.gier);
  const rechtsZ = -sin(s.gier);
  // Wer beim Klettern nicht seitlich lenkt, rutscht zur Mitte. So bleibt oben niemand am Geländer hängen.
  const zurMitte = ((l.min[0] + l.max[0]) / 2 - s.x) * tx + ((l.min[2] + l.max[2]) / 2 - s.z) * tz;
  const quer = seit !== 0 ? seit * (rechtsX * tx + rechtsZ * tz >= 0 ? 1 : -1) * tempo * 0.6 : vor !== 0 ? klemme(zurMitte / TAKT, -b.leiterZurMitte, b.leiterZurMitte) : 0;
  // Bis die Füße oben sind, hält die Leiter selbst: Auch frei stehende, ohne Wand dahinter, tragen.
  const kante = l.max[1] - LEITER_UEBERSTAND;
  const oben = s.y >= kante - 0.02;
  const frei = oben ? Infinity : Math.max(-3, (vorDerWand(s, l) - kasten.halb - 0.005) / TAKT);
  // Sind die Füße oben, steigt man nach vorn auf die Kante, statt weiter in die Höhe zu klettern.
  const zuWand = Math.min(hoch > 0 ? (oben ? tempo : 1.8) : 0.4, frei);
  s.vx = tx * quer - l.nx * zuWand;
  s.vz = tz * quer - l.nz * zuWand;
  s.vy = hoch > 0 ? klemme((kante + 0.06 - s.y) / TAKT, 0, hoch * tempo) : hoch * tempo;
  s.amBoden = false;
  const vorY = s.y;
  gleite(s, u, TAKT);
  const geklettert = Math.abs(s.y - vorY);
  s.vx = 0;
  s.vz = 0;
  if (hoch < 0) {
    fahre(u, s.x, s.y, s.z, s.x, s.y - BODEN_FUEHLER, s.z);
    if (t.anteil < 1 && t.ny > 0.7) {
      s.leiter = -1;
      s.leiterSperre = 10;
      s.amBoden = true;
      s.vy = 0;
      return;
    }
  }
  s.vy = 0;
  if (!leise && geklettert > 0) {
    s.schrittWeg += geklettert;
    if (s.schrittWeg >= 0.75) {
      s.schrittWeg -= 0.75;
      folgen.leiterSchritt = true;
    }
  }
}

/** Schrittgeräusche und Laufzyklus. */
function schreite(s: Spieler, daten: Daten, folgen: BewegungsFolgen): void {
  const b = daten.bewegung;
  const tempo = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
  if (s.amBoden) {
    if (tempo > b.schrittHoerbarAb) {
      s.schrittWeg += tempo * TAKT;
      if (s.schrittWeg >= b.schrittWeite) {
        s.schrittWeg -= b.schrittWeite;
        folgen.schritt = true;
      }
    } else if (tempo < 0.5) {
      s.schrittWeg = b.schrittWeite * 0.6;
    }
    s.gangPhase += ((tempo * TAKT) / (b.schrittWeite * 2 * mix(0.62, 1, klemme(tempo / b.tempoLaufen, 0, 1)))) * TAU;
    if (s.gangPhase >= TAU) s.gangPhase -= TAU;
  }
  const ziel = s.amBoden ? klemme(tempo / b.tempoLaufen, 0, 1) : 0.25;
  s.gangStaerke = naehere(s.gangStaerke, ziel, TAKT * 6);
}
