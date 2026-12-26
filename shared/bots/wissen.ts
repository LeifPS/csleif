import type { Karte, Knoten } from '../karten/karte.ts';
import { atan2 } from '../mathe/mathe.ts';
import { ladeNavNetz } from '../nav/index.ts';
import { GANG_GEHEN, type NavGang, type NavNetz } from '../nav/netz.ts';
import { TEAM_NETZWACHT, TEAM_NULLPHASE } from '../sim/spieler.ts';
import { MASKE_SICHT, MASKE_SPIELER } from '../welt/kollision.ts';
import type { Welt } from '../welt/welt.ts';
import { BotLicht } from './licht.ts';

export interface Ort {
  x: number;
  y: number;
  z: number;
  flaeche: number;
}

/** Stellung, aus der man einen Knoten hält: wo man steht und wohin man schaut. */
export interface Stellung extends Ort {
  blicke: { x: number; y: number; z: number }[];
  /** Anteil der Karte, von dem aus man hier gesehen wird. */
  offen: number;
  siehtKnoten: boolean;
  wert: number;
  /** Wie gut jede andere Stellung derselben Liste diese ergänzt: 1 heißt, beide sehen dieselbe Stelle aus verschiedenen Richtungen. */
  paar: number[];
  /** Nummern der gegnerischen Wege, die man von hier aus einsieht. */
  deckt: number[];
  /** Mittlere Entfernung zu den Stellen, die man im Auge behält. */
  fern: number;
}

/** Angriffsweg vom Start eines Teams zu einem Knoten. */
export interface Weg {
  laenge: number;
  flaechen: number[];
  /** Wo man sich vor dem Sturm sammelt, noch außer Sicht des Knotens. */
  sammel: Ort;
  /** Von dort aus in Laufrichtung. */
  sammelBlicke: { x: number; y: number; z: number }[];
}

export interface KnotenWissen {
  knoten: Knoten;
  flaechen: number[];
  mitte: Ort;
  /** Gute Stellen zum Anschließen, die verstecktesten zuerst. */
  anschluesse: Ort[];
  /** Wege je angreifendem Team. */
  wege: Record<number, Weg[]>;
  /** Stellungen gegen das jeweilige Team. */
  stellungen: Record<number, Stellung[]>;
  /** Weglänge von überall zum Knoten. */
  weit: Float64Array;
}

/** Alles, was Bots über eine Karte wissen. Entsteht allein aus Geometrie und Navigationsnetz. */
export interface KartenWissen {
  netz: NavNetz;
  start: Record<number, Ort>;
  knoten: KnotenWissen[];
  /** Stelle mit dem kürzesten Weg zu allen Knoten zugleich: Hier wartet, wer noch nicht weiß, wohin es geht. */
  zentrum: Ort & { blicke: { x: number; y: number; z: number }[] };
  /** 1 je Fläche, auf der man stehen bleiben kann. Geländer, Kanten und Leiteröffnungen zählen nicht. */
  standfest: Uint8Array;
  licht: BotLicht;
}

const AUGE = 1.6;
const fertig = new Map<string, KartenWissen>();

export function kartenWissen(karte: Karte, welt: Welt): KartenWissen {
  let w = fertig.get(karte.id);
  if (w === undefined) {
    w = baue(karte, welt);
    fertig.set(karte.id, w);
  }
  return w;
}

function baue(karte: Karte, welt: Welt): KartenWissen {
  const netz = ladeNavNetz(karte.id);
  const start: Record<number, Ort> = {};
  for (const team of [TEAM_NULLPHASE, TEAM_NETZWACHT]) {
    const p = karte.starts.find((x) => x.team === team)!.pos;
    start[team] = { x: p[0], y: p[1], z: p[2], flaeche: netz.flaecheBei(p[0], p[1], p[2]) };
  }
  const groesse = netz.flaechen.map((f) => (f.x1 - f.x0 + 0.5) * (f.z1 - f.z0 + 0.5));
  const gesamt = groesse.reduce((a, b) => a + b, 0);
  const offen = netz.flaechen.map((f) => {
    let summe = 0;
    for (let i = 0; i < netz.flaechen.length; i++) if (netz.sichtbar(f.nr, i)) summe += groesse[i]!;
    return summe / gesamt;
  });
  const standfest = Uint8Array.from(netz.flaechen, (f) => (stehtFest(welt, netz, f.nr) ? 1 : 0));
  const knoten = karte.knoten.map((k) => baueKnoten(k, netz, welt, start, offen, standfest));
  return { netz, start, knoten, zentrum: sucheZentrum(netz, welt, knoten, standfest), standfest, licht: new BotLicht(karte, welt, netz) };
}

function sucheZentrum(netz: NavNetz, welt: Welt, knoten: readonly KnotenWissen[], standfest: Uint8Array): KartenWissen['zentrum'] {
  let bester = knoten[0]!.mitte.flaeche;
  let kurz = Infinity;
  for (const f of netz.flaechen) {
    if (standfest[f.nr] === 0 || f.geduckt) continue;
    const l = Math.max(...knoten.map((k) => k.weit[f.nr]!));
    if (l < kurz) {
      kurz = l;
      bester = f.nr;
    }
  }
  const o: Ort = { ...netz.mitte(bester), flaeche: bester };
  return { ...o, blicke: blickPunkte(netz, welt, o, knoten.flatMap((k) => k.wege[TEAM_NULLPHASE]!), []) };
}

/** Boden rund um die Mitte: Wer hier wartet, steht nicht auf einem Geländer oder über einer Leiter. */
function stehtFest(welt: Welt, netz: NavNetz, nr: number): boolean {
  const m = netz.mitte(nr);
  for (const [dx, dz] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]] as const) {
    if (welt.streckeFrei(m.x + dx, m.y + 0.5, m.z + dz, m.x + dx, m.y - 0.4, m.z + dz, MASKE_SPIELER)) return false;
  }
  return true;
}

function ortIn(netz: NavNetz, nr: number, x: number, z: number): Ort {
  return { x, y: netz.hoehe(nr, x, z), z, flaeche: nr };
}

function baueKnoten(k: Knoten, netz: NavNetz, welt: Welt, start: Record<number, Ort>, offen: number[], standfest: Uint8Array): KnotenWissen {
  const flaechen: number[] = [];
  const anschluesse: { o: Ort; wert: number }[] = [];
  for (const f of netz.flaechen) {
    const x0 = Math.max(f.x0, k.min[0]);
    const x1 = Math.min(f.x1, k.max[0]);
    const z0 = Math.max(f.z0, k.min[2]);
    const z1 = Math.min(f.z1, k.max[2]);
    if (x0 > x1 || z0 > z1) continue;
    const x = (x0 + x1) / 2;
    const z = (z0 + z1) / 2;
    const y = netz.hoehe(f.nr, x, z);
    if (y < k.min[1] - 0.3 || y > k.max[1]) continue;
    flaechen.push(f.nr);
    // Auf Kisten und Pulten schließt niemand an, und am Rand steht man schnell außerhalb.
    if (x - k.min[0] > 0.5 && k.max[0] - x > 0.5 && z - k.min[2] > 0.5 && k.max[2] - z > 0.5 && !f.geduckt && y < k.min[1] + 0.5 && x1 - x0 + z1 - z0 >= 0.5) anschluesse.push({ o: ortIn(netz, f.nr, x, z), wert: offen[f.nr]! });
  }
  if (flaechen.length === 0) throw new Error(`Knoten ${k.id} liegt auf keiner begehbaren Fläche.`);
  const mx = (k.min[0] + k.max[0]) / 2;
  const mz = (k.min[2] + k.max[2]) / 2;
  let mitte: Ort | null = null;
  let nah = Infinity;
  for (const nr of flaechen) {
    const m = netz.mitte(nr);
    const d = (m.x - mx) * (m.x - mx) + (m.z - mz) * (m.z - mz);
    if (d < nah) {
      nah = d;
      mitte = { ...m, flaeche: nr };
    }
  }
  const weit = netz.entfernungen(mitte!.flaeche, mitte!.x, mitte!.z);
  const wege: Record<number, Weg[]> = {};
  const stellungen: Record<number, Stellung[]> = {};
  for (const team of [TEAM_NULLPHASE, TEAM_NETZWACHT]) wege[team] = sucheWege(netz, start[team]!, mitte!, weit);
  for (const team of [TEAM_NULLPHASE, TEAM_NETZWACHT]) stellungen[team] = sucheStellungen(netz, welt, mitte!, flaechen, weit, wege[team]!, offen, standfest);
  for (const team of [TEAM_NULLPHASE, TEAM_NETZWACHT]) {
    for (const w of wege[team]!) {
      w.sammel = sammelPunkt(netz, w.flaechen, flaechen, stellungen[team]!, weit, standfest);
      w.sammelBlicke = sammelBlicke(netz, w.flaechen, w.sammel);
    }
  }
  anschluesse.sort((a, b) => a.wert - b.wert || a.o.flaeche - b.o.flaeche);
  return { knoten: k, flaechen, mitte: mitte!, anschluesse: anschluesse.slice(0, 8).map((a) => a.o), wege, stellungen, weit };
}

function flaechenDesPfads(von: number, pfad: readonly NavGang[]): number[] {
  return [von, ...pfad.map((g) => g.nach)];
}

function pfadLaenge(netz: NavNetz, pfad: readonly NavGang[], von: Ort, nach: Ort): number {
  let l = 0;
  let x = von.x;
  let z = von.z;
  for (const p of netz.glaette(pfad, von.x, von.z, nach.x, nach.z, nach.flaeche)) {
    l += Math.sqrt((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z)) + (p.art === GANG_GEHEN ? 0 : Math.abs(p.hoehe));
    x = p.x;
    z = p.z;
  }
  return l;
}

/** Mehrere deutlich verschiedene Wege: Jeder gefundene Weg macht seine Flächen für die nächsten teurer. */
function sucheWege(netz: NavNetz, von: Ort, nach: Ort, weit: Float64Array): Weg[] {
  const teuer = new Float64Array(netz.flaechen.length);
  const wege: Weg[] = [];
  let kuerzester = Infinity;
  for (let runde = 0; runde < 14 && wege.length < 4; runde++) {
    const pfad = netz.suchePfad(von.flaeche, nach.flaeche, von.x, von.z, nach.x, nach.z, (f) => teuer[f]!);
    if (pfad === null) break;
    const flaechen = flaechenDesPfads(von.flaeche, pfad);
    const laenge = pfadLaenge(netz, pfad, von, nach);
    kuerzester = Math.min(kuerzester, laenge);
    // Rund um Start und Ziel laufen alle Wege zusammen, das zählt nicht als Überschneidung.
    const eigen = (f: number): boolean => weit[f]! > 14 && weit[f]! < weit[von.flaeche]! - 12;
    const mittel = flaechen.filter(eigen);
    const neu = wege.every((w) => {
      const alt = new Set(w.flaechen);
      return mittel.filter((f) => alt.has(f)).length < mittel.length * 0.55;
    });
    if (neu && laenge < kuerzester * 1.6) wege.push({ laenge, flaechen, sammel: von, sammelBlicke: [] });
    for (const f of mittel) teuer[f]! += 2.5;
  }
  return wege;
}

/**
 * Letzte Stelle des Wegs, die weder vom Knoten noch aus den Stellungen des Gegners zu sehen ist. Danach beginnt der Kampf.
 * Gibt es keine, zählt die mit den wenigsten Einblicken.
 */
function sammelPunkt(netz: NavNetz, flaechen: readonly number[], knoten: readonly number[], gegner: readonly Stellung[], weit: Float64Array, standfest: Uint8Array): Ort {
  let bester = flaechen[0]!;
  let wenig = Infinity;
  for (let i = flaechen.length - 1; i >= 0; i--) {
    const f = flaechen[i]!;
    if (weit[f]! < 11 || netz.flaechen[f]!.geduckt || standfest[f] === 0) continue;
    if (weit[f]! > 45) break;
    let n = knoten.some((k) => netz.sichtbar(k, f)) ? 4 : 0;
    for (const g of gegner) if (netz.sichtbar(g.flaeche, f)) n++;
    if (n < wenig) {
      wenig = n;
      bester = f;
    }
    if (n === 0) break;
  }
  return { ...netz.mitte(bester), flaeche: bester };
}

/** Die am weitesten entfernte Stelle voraus, die man vom Sammelpunkt aus noch sieht. */
function sammelBlicke(netz: NavNetz, flaechen: readonly number[], sammel: Ort): { x: number; y: number; z: number }[] {
  let ziel = -1;
  for (let i = flaechen.indexOf(sammel.flaeche) + 1; i < flaechen.length; i++) if (netz.sichtbar(sammel.flaeche, flaechen[i]!)) ziel = flaechen[i]!;
  if (ziel < 0) return [];
  const m = netz.mitte(ziel);
  return [{ x: m.x, y: m.y + 1.45, z: m.z }];
}

function sucheStellungen(netz: NavNetz, welt: Welt, mitte: Ort, knoten: readonly number[], weit: Float64Array, wege: readonly Weg[], offen: number[], standfest: Uint8Array): Stellung[] {
  const alle: Stellung[] = [];
  for (const f of netz.flaechen) {
    if (f.geduckt || weit[f.nr]! > 24 || standfest[f.nr] === 0) continue;
    const punkte: [number, number][] = [[(f.x0 + f.x1) / 2, (f.z0 + f.z1) / 2]];
    if (f.x1 - f.x0 > 1.5 && f.z1 - f.z0 > 1.5) punkte.push([f.x0, f.z0], [f.x1, f.z0], [f.x0, f.z1], [f.x1, f.z1]);
    const siehtKnoten = knoten.some((k) => netz.sichtbar(k, f.nr));
    for (const [x, z] of punkte) {
      const o = ortIn(netz, f.nr, x, z);
      const deckt: number[] = [];
      const blicke = blickPunkte(netz, welt, o, wege, deckt);
      if (blicke.length === 0) continue;
      const wert = (tritt(welt, o, blicke[0]!) ? 0.6 : 0) + bruestung(welt, o, blicke) * 1.4 + (siehtKnoten ? 1 : 0) + Math.min(3, deckt.length) * 0.4 + deckung(welt, o, blicke[0]!) * 0.8 - offen[f.nr]! * 7 - weit[f.nr]! * 0.02;
      alle.push({ ...o, blicke, offen: offen[f.nr]!, siehtKnoten, wert, paar: [], deckt, fern: blicke.reduce((a, p) => a + Math.sqrt((p.x - o.x) * (p.x - o.x) + (p.z - o.z) * (p.z - o.z)), 0) / blicke.length });
    }
  }
  alle.sort((a, b) => b.wert - a.wert || a.flaeche - b.flaeche || a.x - b.x || a.z - b.z);
  const gut: Stellung[] = [];
  for (const s of alle) {
    if (gut.length >= 16) break;
    if (gut.every((g) => (g.x - s.x) * (g.x - s.x) + (g.z - s.z) * (g.z - s.z) + (g.y - s.y) * (g.y - s.y) > 9)) gut.push(s);
  }
  if (gut.length === 0) gut.push({ ...mitte, blicke: [], offen: 0, siehtKnoten: true, wert: 0, paar: [], deckt: [], fern: 0 });
  for (const s of gut) s.paar = gut.map((t) => (s === t ? 0 : ergaenzung(s, t)));
  return gut;
}

/** Anteil der Blickrichtungen, in denen nur Kopf und Schultern über einer Brüstung zu sehen sind. */
function bruestung(welt: Welt, o: Ort, blicke: readonly { x: number; y: number; z: number }[]): number {
  let n = 0;
  for (const b of blicke) if (!welt.streckeFrei(b.x, b.y, b.z, o.x, o.y + 0.95, o.z, MASKE_SICHT)) n++;
  return n / blicke.length;
}

/** Genügt ein Schritt zur Seite, um aus der Sicht zu sein? */
function tritt(welt: Welt, o: Ort, blick: { x: number; y: number; z: number }): boolean {
  const l = Math.sqrt((blick.x - o.x) * (blick.x - o.x) + (blick.z - o.z) * (blick.z - o.z)) || 1;
  const qx = -(blick.z - o.z) / l;
  const qz = (blick.x - o.x) / l;
  for (const r of [-1.5, 1.5]) {
    const x = o.x + qx * r;
    const z = o.z + qz * r;
    if (!welt.streckeFrei(o.x, o.y + 0.6, o.z, x, o.y + 0.6, z, MASKE_SPIELER)) continue;
    if (!welt.streckeFrei(x, o.y + AUGE, z, blick.x, blick.y, blick.z, MASKE_SICHT)) return true;
  }
  return false;
}

function ergaenzung(a: Stellung, b: Stellung): number {
  const d = Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z));
  if (d < 3.5 || d > 20) return 0;
  let bestes = 0;
  for (const p of a.blicke) {
    for (const q of b.blicke) {
      if ((p.x - q.x) * (p.x - q.x) + (p.z - q.z) * (p.z - q.z) > 25) continue;
      const w = winkelAbstand(atan2(-(p.x - a.x), -(p.z - a.z)), atan2(-(q.x - b.x), -(q.z - b.z)));
      bestes = Math.max(bestes, w > 0.45 ? 1 : 0.55);
    }
  }
  return bestes;
}

/** Wo ein Gegner auf jedem der Wege zuerst zu sehen wäre, höchstens drei verschiedene Richtungen. */
function blickPunkte(netz: NavNetz, welt: Welt, o: Ort, wege: readonly Weg[], deckt: number[]): { x: number; y: number; z: number }[] {
  const aus: { x: number; y: number; z: number }[] = [];
  for (const [nr, w] of wege.entries()) {
    for (const f of w.flaechen) {
      if (!netz.sichtbar(o.flaeche, f)) continue;
      const m = netz.mitte(f);
      const dx = m.x - o.x;
      const dz = m.z - o.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 45 * 45) continue;
      if (d2 < 9) break;
      if (!welt.streckeFrei(o.x, o.y + AUGE, o.z, m.x, m.y + 1.45, m.z, MASKE_SICHT)) continue;
      deckt.push(nr);
      const g = atan2(-dx, -dz);
      if (aus.every((a) => winkelAbstand(atan2(-(a.x - o.x), -(a.z - o.z)), g) > 0.3)) aus.push({ x: m.x, y: m.y + 1.45, z: m.z });
      break;
    }
  }
  return aus.slice(0, 3);
}

function winkelAbstand(a: number, b: number): number {
  let d = Math.abs(a - b);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return d;
}

/** Wände dicht neben oder hinter der Stellung, 0..1. Wer in der Ecke steht, wird nur von vorn gesehen. */
function deckung(welt: Welt, o: Ort, blick: { x: number; z: number }): number {
  const dx = blick.x - o.x;
  const dz = blick.z - o.z;
  const l = Math.sqrt(dx * dx + dz * dz) || 1;
  const vx = dx / l;
  const vz = dz / l;
  let n = 0;
  for (const [ax, az] of [[-vx, -vz], [vz, -vx], [-vz, vx]] as const) {
    if (!welt.streckeFrei(o.x, o.y + 1.2, o.z, o.x + ax * 2, o.y + 1.2, o.z + az * 2, MASKE_SPIELER)) n++;
  }
  return n / 3;
}
