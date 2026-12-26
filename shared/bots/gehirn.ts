import { knotenBei } from '../sim/einsatz.ts';
import type { WaffenDaten } from '../daten/daten.ts';
import botJson from '../daten/bots.json' with { type: 'json' };
import { GRAD, TAU, atan2, cos, klemme, mix, sin, winkelDiff, winkelNorm } from '../mathe/mathe.ts';
import { Zufall, streuwert } from '../mathe/zufall.ts';
import { GANG_FALL, GANG_GEHEN, GANG_LEITER, GANG_SPRUNG, type WegPunkt } from '../nav/netz.ts';
import {
  PLATZ_NAHKAMPF,
  PLATZ_PRIMAER,
  PLATZ_SEKUNDAER,
  PLATZ_UEBERLADER,
  T_BENUTZEN,
  T_DUCKEN,
  T_FEUER,
  T_LINKS,
  T_NACHLADEN,
  T_RECHTS,
  T_SCHLEICHEN,
  T_SPRUNG,
  T_VOR,
  T_ZURUECK,
  T_ZWEIT,
  type Befehl,
} from '../sim/befehl.ts';
import { TAKT, TAKT_RATE } from '../sim/bewegung.ts';
import { aktiveReserve, aktivesMagazin, musterPunkt } from '../sim/handhabung.ts';
import type { Pruefsumme } from '../sim/pruefsumme.ts';
import type { Simulation } from '../sim/simulation.ts';
import { HAND_ANSCHLIESSEN, HAND_BEREIT, HAND_ENTLADEN, HAND_NACHLADEN, aktiveWaffenDaten, augenHoehe, type Spieler } from '../sim/spieler.ts';
import { leereHaltung } from '../sim/verlauf.ts';
import { MASKE_SICHT, MASKE_SPIELER } from '../welt/kollision.ts';
import type { KartenWissen, Ort } from './wissen.ts';

export type BotStufe = (typeof botJson.stufen)[number];
export const BOT_DATEN = botJson;

/** Was ein Bot über einen Gegner weiß. Alles stammt aus eigenem Sehen und Hören oder aus einer Meldung. */
export interface Kenntnis {
  sichtbar: boolean;
  /** 0 nichts bemerkt, 1 sicher erkannt. */
  gewissheit: number;
  /** Takt der letzten Beobachtung, -1e9 heißt nie. */
  takt: number;
  /** Takt, in dem der Gegner zuletzt wirklich zu sehen war. */
  gesehen: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  /** Ungenauigkeit in m, bei Geräuschen größer. */
  ungenau: number;
  /** Takt, ab dem das Team davon weiß. */
  meldenAb: number;
}

export const AUFTRAG_WARTEN = 0;
/** Zu einem Ort laufen und dort bleiben. */
export const AUFTRAG_GEHEN = 1;
export const AUFTRAG_ANSCHLIESSEN = 2;
export const AUFTRAG_ENTLADEN = 3;

export interface Auftrag {
  art: number;
  ort: Ort | null;
  /** Wohin am Ziel geschaut wird. */
  blicke: { x: number; y: number; z: number }[];
  /** Leise gehen, sobald der Weg zum Ziel kürzer ist als das. */
  leiseAb: number;
  /** Zügig durchlaufen, keine Zeit hinter Ecken verlieren. */
  eilig: boolean;
  /** Bevorzugte Flächen: Alles andere wird bei der Wegsuche teurer. */
  weg: ReadonlySet<number> | null;
}

export const KEIN_AUFTRAG: Auftrag = { art: AUFTRAG_WARTEN, ort: null, blicke: [], leiseAb: 0, eilig: false, weg: null };

const haltung = leereHaltung();
const versatz = { x: 0, y: 0 };

/** Steuert eine Figur wie ein Mensch: nur über Tasten und Blickrichtung. */
export class Gehirn {
  readonly nr: number;
  stufe: BotStufe;
  readonly zufall: Zufall;
  readonly kenntnis: Kenntnis[] = [];
  auftrag: Auftrag = KEIN_AUFTRAG;
  /** Ist das Ziel des Auftrags erreicht? */
  amZiel = false;
  ziel = -1;
  /** Takt, ab dem ausgewichen wird: nach dem Kaufen kurz warten. */
  startAb = 0;
  /** Neigung zu Nahkampfwaffen, Gewehren, Präzisionsgewehren: Jeder Bot hat Vorlieben. */
  readonly vorliebe: number;

  private weg: WegPunkt[] = [];
  private wegNr = 0;
  private wegZiel: Ort | null = null;
  private wegVersuch = 0;
  private uebergang: WegPunkt | null = null;
  private uebergangBis = 0;
  private festX = 0;
  private festY = 0;
  private festZ = 0;
  private festTakt = 0;
  private festZahl = 0;
  private ausweichen = 0;
  private ausweichBis = 0;
  private gemieden = -1;

  private vGier = 0;
  private vNeigung = 0;
  private fehlerG = 0;
  private fehlerN = 0;
  private ruheG = 0;
  private ruheN = 0;
  private ruheBis = 0;
  private kopf = false;

  private kampfSeite = 1;
  private kampfWechsel = 0;
  private pauseBis = 0;
  private imBurst = 0;
  private stopptBis = 0;
  private stoppt = false;
  private duckt = false;

  private blickNr = 0;
  private blickBis = 0;
  private schrecken = 0;
  /** Platz hinter der Ecke, solange der Bot dort Schutz sucht. */
  private deckung: { x: number; z: number } | null = null;
  private deckungBis = 0;
  private deckungWieder = 0;
  /** Lebenspunkte zu Beginn des laufenden Schusswechsels. */
  private lpVorher = 100;
  private schreckX = 0;
  private schreckZ = 0;

  constructor(sim: Simulation, s: Spieler, stufe: BotStufe) {
    this.nr = s.nr;
    this.stufe = stufe;
    this.zufall = new Zufall(streuwert(sim.seed, s.nr, 4711));
    this.vorliebe = this.zufall.f();
    for (let i = 0; i < 16; i++) this.kenntnis.push(leereKenntnis());
  }

  neueRunde(sim: Simulation): void {
    for (const k of this.kenntnis) Object.assign(k, leereKenntnis());
    this.auftrag = KEIN_AUFTRAG;
    this.amZiel = false;
    this.ziel = -1;
    this.weg = [];
    this.wegNr = 0;
    this.wegZiel = null;
    this.uebergang = null;
    this.vGier = 0;
    this.vNeigung = 0;
    this.schrecken = 0;
    this.verdacht = null;
    this.deckung = null;
    this.deckungWieder = 0;
    this.imBurst = 0;
    this.festTakt = sim.takt;
    this.festZahl = 0;
    this.startAb = sim.takt + Math.floor(this.zufall.zwischen(0.05, 0.6) * TAKT_RATE);
  }

  gib(a: Auftrag): void {
    const alt = this.auftrag;
    const gleich = alt.art === a.art && alt.ort !== null && a.ort !== null && Math.abs(alt.ort.x - a.ort.x) + Math.abs(alt.ort.z - a.ort.z) + Math.abs(alt.ort.y - a.ort.y) < 0.3;
    this.auftrag = a;
    if (gleich) return;
    this.amZiel = false;
    this.wegZiel = null;
    this.blickNr = 0;
    this.blickBis = 0;
  }

  // ---------------------------------------------------------------- Wahrnehmung

  /** Schaut sich nach Gegnern um. Jeder Gegner kommt alle drei Takte dran. */
  schaue(sim: Simulation, s: Spieler, helligkeit: (x: number, y: number, z: number) => number): void {
    const auge = s.y + augenHoehe(s, sim.daten);
    const grenze = cos(this.stufe.sichtfeld * GRAD);
    const eigen2 = s.vx * s.vx + s.vz * s.vz;
    const cn = cos(s.neigung);
    const vx = -sin(s.gier) * cn;
    const vy = sin(s.neigung);
    const vz = -cos(s.gier) * cn;
    for (const g of sim.spieler) {
      if (g.team === s.team) continue;
      const k = this.kenntnis[g.nr]!;
      if (!g.lebt) {
        k.sichtbar = false;
        k.gewissheit = 0;
        if (this.ziel === g.nr) this.ziel = -1;
        continue;
      }
      if ((sim.takt + g.nr + s.nr) % 3 !== 0) continue;
      const oben = g.y + augenHoehe(g, sim.daten);
      const dx = g.x - s.x;
      const dy = oben - auge;
      const dz = g.z - s.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const c = d < 0.01 ? 1 : (dx * vx + dy * vy + dz * vz) / d;
      const sieht = c > grenze && this.freieSicht(sim, s.x, auge, s.z, g, oben);
      if (!sieht) {
        k.sichtbar = false;
        k.gewissheit = Math.max(0, k.gewissheit - 0.12);
        continue;
      }
      // Am Rand des Blickfelds, weit weg und im Dunkeln dauert das Erkennen länger. Bewegung fällt schneller auf.
      const rand = mix(1, 0.45, klemme((1 - c) / (1 - grenze), 0, 1));
      const weit = klemme(1.15 - d / 95, 0.35, 1);
      const hell = mix(0.5, 1, helligkeit(g.x, g.y + 1, g.z));
      const bewegt = g.vx * g.vx + g.vz * g.vz > 4 ? 1.15 : 0.9;
      const frisch = sim.takt - k.gesehen < TAKT_RATE * 1.5 ? 1.7 : 1;
      // Wer einen Winkel hält, ist auf genau diese Stelle gefasst. Im vollen Lauf sieht man schlechter.
      const gefasst = eigen2 < 1 ? (this.amZiel && c > 0.985 ? 2.2 : 1.1) : eigen2 > 16 ? 0.8 : 1;
      k.gewissheit = Math.min(1, k.gewissheit + ((3 * TAKT) / this.stufe.reaktion) * rand * weit * hell * bewegt * frisch * gefasst);
      if (k.gewissheit < 1) continue;
      if (!k.sichtbar && sim.takt - k.gesehen > TAKT_RATE) k.meldenAb = sim.takt + this.stufe.melden * TAKT_RATE * this.zufall.zwischen(0.7, 1.3);
      k.sichtbar = true;
      k.takt = sim.takt;
      k.gesehen = sim.takt;
      k.ungenau = 0;
      k.x = g.x;
      k.y = g.y;
      k.z = g.z;
      k.vx = g.vx;
      k.vz = g.vz;
    }
  }

  private freieSicht(sim: Simulation, x: number, auge: number, z: number, g: Spieler, oben: number): boolean {
    if (sim.welt.streckeFrei(x, auge, z, g.x, oben + 0.08, g.z, MASKE_SICHT)) return true;
    return sim.welt.streckeFrei(x, auge, z, g.x, g.y + 0.9, g.z, MASKE_SICHT);
  }

  /** Ein Geräusch eines Gegners. `genau` in m sagt, wie sicher sich der Ort bestimmen lässt. */
  hoere(sim: Simulation, s: Spieler, von: number, x: number, y: number, z: number, genau: number): void {
    const k = this.kenntnis[von]!;
    if (k.sichtbar || (sim.takt - k.takt < TAKT_RATE * 0.5 && k.ungenau <= genau)) return;
    if (sim.takt - k.takt > TAKT_RATE * 3) k.meldenAb = sim.takt + this.stufe.melden * 1.4 * TAKT_RATE;
    k.takt = sim.takt;
    k.ungenau = genau;
    k.x = x + this.zufall.glocke() * genau * 0.5;
    k.y = y;
    k.z = z + this.zufall.glocke() * genau * 0.5;
    k.vx = 0;
    k.vz = 0;
    const d2 = (x - s.x) * (x - s.x) + (z - s.z) * (z - s.z);
    if (d2 < 22 * 22) {
      this.schrecken = sim.takt + TAKT_RATE * this.zufall.zwischen(0.8, 1.6);
      this.schreckX = k.x;
      this.schreckZ = k.z;
    }
  }

  /** Meldung aus dem Team: ungenauer als eigene Beobachtung und nie frischer. */
  erfahre(nr: number, m: Kenntnis): void {
    const k = this.kenntnis[nr]!;
    if (k.sichtbar || k.takt >= m.takt) return;
    k.takt = m.takt;
    k.ungenau = m.ungenau + 1.5;
    k.x = m.x;
    k.y = m.y;
    k.z = m.z;
    k.vx = 0;
    k.vz = 0;
    k.meldenAb = Infinity;
  }

  /** Bester sichtbarer Gegner. Ein einmal gewähltes Ziel wird nicht grundlos gewechselt. */
  private waehleZiel(sim: Simulation, s: Spieler): void {
    let bestes = -1;
    let wert = Infinity;
    for (const g of sim.spieler) {
      if (g.team === s.team || !g.lebt) continue;
      const k = this.kenntnis[g.nr]!;
      if (!k.sichtbar) continue;
      const dx = g.x - s.x;
      const dz = g.z - s.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      const winkel = Math.abs(winkelDiff(s.gier, atan2(-dx, -dz)));
      const w = d + winkel * 14 - (g.nr === this.ziel ? 8 : 0);
      if (w < wert) {
        wert = w;
        bestes = g.nr;
      }
    }
    if (bestes === this.ziel) return;
    if (bestes < 0) {
      // Kurz auf die Stelle weiterzielen, an der der Gegner verschwunden ist.
      if (this.ziel >= 0 && sim.spieler[this.ziel]!.lebt && sim.takt - this.kenntnis[this.ziel]!.gesehen < 0.45 * TAKT_RATE) return;
      this.ziel = -1;
      this.imBurst = 0;
      return;
    }
    this.ziel = bestes;
    this.kopf = this.zufall.wahr(this.stufe.kopf);
    const k = this.kenntnis[bestes]!;
    const winkel = Math.abs(winkelDiff(s.gier, atan2(-(k.x - s.x), -(k.z - s.z)))) / GRAD;
    // Wer auf die Stelle gefasst war, zielt schon fast richtig. Im Lauf überrascht zu werden, kostet Genauigkeit.
    const tempo2 = s.vx * s.vx + s.vz * s.vz;
    const gefasst = tempo2 < 1 && winkel < 12 ? 0.4 : tempo2 > 9 ? 1.35 : 1;
    const grob = this.stufe.zielFehler * (0.5 + Math.min(1.5, winkel / 40)) * gefasst;
    this.fehlerG = this.zufall.glocke() * grob;
    this.fehlerN = this.zufall.glocke() * grob * 0.6;
    this.duckt = this.zufall.wahr(0.22);
    this.lpVorher = s.lp;
    this.imBurst = 0;
  }

  // ---------------------------------------------------------------- Hauptteil

  denke(sim: Simulation, wissen: KartenWissen, s: Spieler, b: Befehl): void {
    this.waehleZiel(sim, s);
    b.gier = s.gier;
    b.neigung = s.neigung;
    b.tasten = 0;
    const beschaeftigt = s.hand === HAND_ANSCHLIESSEN || s.hand === HAND_ENTLADEN;
    if (beschaeftigt && this.bleibtDran(sim, s)) {
      b.tasten = T_BENUTZEN;
      return;
    }
    if (this.deckung !== null && this.bleibInDeckung(sim, s, b)) {
      // Alles Weitere wartet, bis es wieder hinausgeht.
    } else if (this.ziel >= 0) this.kaempfe(sim, wissen, s, b);
    else this.erledige(sim, wissen, s, b);
    this.waehleWaffe(sim, s, b);
  }

  /** Beim Anschließen und Entladen nur loslassen, wenn ein Gegner da ist und genug Zeit bleibt. */
  private bleibtDran(sim: Simulation, s: Spieler): boolean {
    if (this.ziel < 0) return true;
    const rest = (s.handBis - sim.takt) / TAKT_RATE;
    return rest < 0.7;
  }

  private waehleWaffe(sim: Simulation, s: Spieler, b: Befehl): void {
    if (s.hand === HAND_ANSCHLIESSEN || s.hand === HAND_ENTLADEN || b.platz !== 0) return;
    const primVoll = s.prim !== 255 && s.primMag + s.primRes > 0;
    const sekVoll = s.sek !== 255 && s.sekMag + s.sekRes > 0;
    let will = primVoll ? PLATZ_PRIMAER : sekVoll ? PLATZ_SEKUNDAER : PLATZ_NAHKAMPF;
    // Magazin leer und Gegner nah: Die Pistole ist schneller als Nachladen.
    if (this.ziel >= 0 && primVoll && s.primMag === 0 && s.sekMag > 0 && sim.daten.waffen[s.prim]!.klasse !== 'mg') will = PLATZ_SEKUNDAER;
    if (this.ziel < 0 && s.platz === PLATZ_SEKUNDAER && primVoll && s.hand === HAND_NACHLADEN) return;
    if (s.platz !== will && s.platz !== PLATZ_UEBERLADER) b.platz = will + 1;
    else if (s.platz === PLATZ_UEBERLADER) b.platz = will + 1;
  }

  // ---------------------------------------------------------------- Kämpfen

  private kaempfe(sim: Simulation, wissen: KartenWissen, s: Spieler, b: Befehl): void {
    const k = this.kenntnis[this.ziel]!;
    const g = sim.spieler[this.ziel]!;
    const w = aktiveWaffenDaten(s, sim.daten);
    const st = this.stufe;
    // Gezielt wird auf das, was vor einer Reaktionszeit zu sehen war, vorgehalten nach Augenmaß.
    const lag = Math.min(9, st.reaktion * 0.42 * TAKT_RATE);
    let zx = k.x;
    let zy = k.y;
    let zz = k.z;
    let duck = 0;
    if (k.sichtbar && sim.verlauf.hole(g.nr, sim.takt - 1 - lag, haltung)) {
      zx = haltung.x + (g.vx * lag * TAKT) * st.vorhalt;
      zz = haltung.z + (g.vz * lag * TAKT) * st.vorhalt;
      zy = haltung.y;
      duck = haltung.duck;
      k.x = zx;
      k.y = zy;
      k.z = zz;
    }
    const auge = s.y + augenHoehe(s, sim.daten);
    const kopfhoehe = zy + mix(1.62, 1.12, duck);
    const dx = zx - s.x;
    const dz = zz - s.z;
    const flach = Math.max(0.3, Math.sqrt(dx * dx + dz * dz));
    const punkt = this.kopf ? kopfhoehe : kopfhoehe - 0.36;
    const zielGier = atan2(-dx, -dz);
    const zielNeigung = atan2(punkt - auge, flach);

    this.zittere(sim, flach);
    // Rückstoß gegenziehen, so gut es die Stufe kann.
    let gegenG = 0;
    let gegenN = 0;
    if (w !== null && w.klasse !== 'nahkampf') {
      musterPunkt(w, s.stufe, versatz);
      gegenG = versatz.x * GRAD * st.rueckstoss;
      gegenN = -versatz.y * GRAD * st.rueckstoss;
    }
    const gier = zielGier + (this.fehlerG + this.ruheG) * GRAD + gegenG;
    const neigung = zielNeigung + (this.fehlerN + this.ruheN) * GRAD + gegenN;
    this.drehe(s, b, gier, neigung, 1);

    if (w === null) return;
    const ab = Math.sqrt(winkelDiff(b.gier, gier) ** 2 + (b.neigung - neigung) ** 2);
    const breite = Math.max((this.kopf ? 0.13 : 0.24) / flach, 0.5 * GRAD);
    const drauf = ab < breite * 1.1;
    const nahkampf = w.klasse === 'nahkampf';

    const magazin = aktivesMagazin(s);
    if (!nahkampf && magazin === 0 && aktiveReserve(s) > 0 && s.hand === HAND_BEREIT && !(s.platz === PLATZ_PRIMAER && s.sekMag > 0)) b.tasten |= T_NACHLADEN;

    if (nahkampf) {
      this.laufeZu(s, b, zx, zz);
      if (flach < w.reichweite) b.tasten |= T_FEUER;
      return;
    }

    if (w.zoom.length > 0 && w.klasse === 'praezision') {
      this.schiesseGenau(sim, s, b, w, drauf, flach);
      return;
    }

    const imLauf = w.klasse === 'mp' || w.klasse === 'flinte' ? flach < 11 : flach < 4;
    const bereit = s.hand === HAND_BEREIT && sim.takt >= this.pauseBis;
    if (this.kampfWechsel <= sim.takt) {
      this.kampfWechsel = sim.takt + Math.floor(this.zufall.zwischen(0.28, 0.75) * TAKT_RATE);
      if (this.zufall.wahr(0.62)) this.kampfSeite = -this.kampfSeite;
      this.stoppt = this.zufall.wahr(st.stoppen);
    }
    const willSchiessen = bereit && drauf && (k.sichtbar || sim.takt - k.gesehen < 0.3 * TAKT_RATE);
    if (willSchiessen && !imLauf && this.stoppt) this.stopptBis = sim.takt + 14;
    const tempo2 = s.vx * s.vx + s.vz * s.vz;
    const genau = tempo2 < sim.daten.bewegung.genauTempo ** 2;
    if (sim.takt < this.stopptBis) {
      if (!genau) this.bremse(s, b);
      else if (this.duckt && flach > 9) b.tasten |= T_DUCKEN;
    } else {
      this.tanze(wissen, s, b, zielGier, flach, w);
    }

    if (this.suchtDeckung(sim, wissen, s, magazin, flach)) return;
    if (!willSchiessen) return;
    if (this.stoppt && !imLauf && !genau) return;
    this.feuere(sim, s, b, w, flach);
  }

  // ---------------------------------------------------------------- Deckung

  /** Hinter die Ecke: bei leerem Magazin oder schwer angeschlagen. Wer stürmt, tut das nur zum Nachladen. */
  private suchtDeckung(sim: Simulation, wissen: KartenWissen, s: Spieler, magazin: number, weit: number): boolean {
    if (sim.takt < this.deckungWieder || weit < 5 || (sim.takt + s.nr) % 6 !== 0) return false;
    const leer = s.hand === HAND_NACHLADEN || (magazin === 0 && s.hand === HAND_BEREIT);
    let grund = leer;
    if (!grund && !this.auftrag.eilig) grund = s.lp < 35 && s.lp < this.lpVorher;
    if (!grund) return false;
    this.deckungWieder = sim.takt + Math.floor(0.7 * TAKT_RATE);
    if (!this.zufall.wahr(this.stufe.deckung)) return false;
    const p = this.sucheDeckung(sim, wissen, s);
    if (p === null) return false;
    this.deckung = p;
    this.deckungBis = sim.takt + Math.floor(this.zufall.zwischen(0.9, 1.8) * TAKT_RATE);
    this.imBurst = 0;
    return true;
  }

  /** Nächste Stelle in wenigen Schritten, die keiner der bekannten Gegner einsieht. */
  private sucheDeckung(sim: Simulation, wissen: KartenWissen, s: Spieler): { x: number; z: number } | null {
    const auge = s.y + 1.6;
    for (const r of [1, 1.7, 2.5]) {
      let bestes: { x: number; z: number } | null = null;
      let wert = -Infinity;
      for (let i = 0; i < 8; i++) {
        const w = (i / 8) * TAU;
        const x = s.x + sin(w) * r;
        const z = s.z + cos(w) * r;
        const f = wissen.netz.flaecheBei(x, s.y, z);
        if (f < 0 || !nahAuf(wissen, f, x, s.y, z) || !sim.welt.streckeFrei(s.x, s.y + 0.6, s.z, x, s.y + 0.6, z, MASKE_SPIELER)) continue;
        let gesehen = false;
        for (const k of this.kenntnis) {
          if (sim.takt - k.gesehen < 1.5 * TAKT_RATE && sim.welt.streckeFrei(x, auge, z, k.x, k.y + 1.5, k.z, MASKE_SICHT)) {
            gesehen = true;
            break;
          }
        }
        if (gesehen) continue;
        // Was ohnehin schon in Laufrichtung liegt, ist schneller erreicht.
        const v = sin(w) * s.vx + cos(w) * s.vz;
        if (v > wert) {
          wert = v;
          bestes = { x, z };
        }
      }
      if (bestes !== null) return bestes;
    }
    return null;
  }

  /** Bleibt hinter der Ecke, lädt nach und behält die Stelle im Blick. Kommt jemand nach, wird gekämpft. */
  private bleibInDeckung(sim: Simulation, s: Spieler, b: Befehl): boolean {
    const p = this.deckung!;
    const dx = p.x - s.x;
    const dz = p.z - s.z;
    const da = dx * dx + dz * dz < 0.09;
    const k = this.ziel >= 0 ? this.kenntnis[this.ziel]! : null;
    if (sim.takt >= this.deckungBis || (da && k !== null && k.sichtbar)) {
      this.deckung = null;
      this.deckungWieder = sim.takt + Math.floor(this.zufall.zwischen(0.5, 1.1) * TAKT_RATE);
      return false;
    }
    let letzter: Kenntnis | null = null;
    for (const x of this.kenntnis) if (x.gesehen > 0 && (letzter === null || x.gesehen > letzter.gesehen)) letzter = x;
    if (letzter !== null) this.blickeZu(s, b, letzter.x, letzter.y + 1.5, letzter.z, 0.8);
    if (da) this.bremse(s, b);
    else this.laufeZu(s, b, p.x, p.z);
    const w = aktiveWaffenDaten(s, sim.daten);
    if (w !== null && w.magazin > 0 && s.hand === HAND_BEREIT && aktiveReserve(s) > 0 && aktivesMagazin(s) < w.magazin * 0.4) {
      b.tasten |= T_NACHLADEN;
      this.deckungBis = Math.max(this.deckungBis, sim.takt + Math.floor(((w.nachladen?.art === 'magazin' ? w.nachladen.einsetzen : 1) + 0.3) * TAKT_RATE));
    }
    return true;
  }

  /** Feuerstöße je nach Entfernung: nah durchziehen, weit in kurzen Stößen. */
  private feuere(sim: Simulation, s: Spieler, b: Befehl, w: WaffenDaten, weit: number): void {
    if (w.modus === 'einzeln') {
      if (sim.takt + 1 < s.naechsterSchuss) return;
      this.klicke(b);
      const menschlich = w.klasse === 'pistole' ? mix(0.02, 0.2, klemme(weit / 30, 0, 1)) * mix(1.8, 0.8, this.stufe.stoppen) : 0;
      this.pauseBis = sim.takt + Math.ceil(((60 / w.schussProMinute) + menschlich * this.zufall.zwischen(0.5, 1.5)) * TAKT_RATE);
      return;
    }
    if (w.modus === 'salve') {
      if (s.salveRest === 0 && sim.takt + 1 >= s.naechsterSchuss) {
        this.klicke(b);
        this.pauseBis = sim.takt + Math.ceil((w.salve!.pause + 0.1 + (weit > 20 ? 0.18 : 0)) * TAKT_RATE);
      }
      return;
    }
    const laenge = weit < 9 ? 99 : feuerstoss(w, weit < 17 ? 5.3 : weit < 28 ? 2.4 : 0.9);
    if (this.imBurst === 0) {
      this.klicke(b);
      this.imBurst = s.schussNr + 1;
    }
    b.tasten |= T_FEUER;
    if (s.schussNr - this.imBurst + 1 >= laenge) {
      b.tasten &= ~T_FEUER;
      this.imBurst = 0;
      this.pauseBis = sim.takt + Math.floor((0.18 + Math.min(0.4, weit * 0.008)) * this.zufall.zwischen(0.8, 1.35) * TAKT_RATE);
    }
  }

  private klicke(b: Befehl): void {
    b.klick = true;
    b.klickAnteil = 0.5;
    b.klickGier = b.gier;
    b.klickNeigung = b.neigung;
    b.tasten |= T_FEUER;
  }

  private schiesseGenau(sim: Simulation, s: Spieler, b: Befehl, w: WaffenDaten, drauf: boolean, weit: number): void {
    const tempo2 = s.vx * s.vx + s.vz * s.vz;
    if (tempo2 > 1) this.bremse(s, b);
    if (s.hand !== HAND_BEREIT) return;
    if (s.zoom === 0 && weit > 5) {
      if (!s.zweitTaste) b.tasten |= T_ZWEIT;
      return;
    }
    if (s.zoom > 1 && weit < 30 && !s.zweitTaste) b.tasten |= T_ZWEIT;
    const ruhig = s.zoom === 0 || sim.takt - s.zoomAb > w.zoom[0]!.zeit * TAKT_RATE;
    if (drauf && ruhig && tempo2 < 2 && sim.takt + 1 >= s.naechsterSchuss && sim.takt >= this.pauseBis) {
      this.klicke(b);
      this.pauseBis = sim.takt + Math.ceil(this.zufall.zwischen(0.08, 0.35) * TAKT_RATE);
    }
  }

  /** Zielfehler: grob nach dem Schwenk, dann ein ruhiges Restzittern. */
  private zittere(sim: Simulation, _weit: number): void {
    const f = TAKT / this.stufe.zielZeit;
    this.fehlerG -= this.fehlerG * f;
    this.fehlerN -= this.fehlerN * f;
    if (sim.takt >= this.ruheBis) {
      this.ruheBis = sim.takt + Math.floor(this.zufall.zwischen(0.18, 0.45) * TAKT_RATE);
      this.zielRuheG = this.zufall.glocke() * this.stufe.zielRuhe;
      this.zielRuheN = this.zufall.glocke() * this.stufe.zielRuhe * 0.75;
    }
    this.ruheG += (this.zielRuheG - this.ruheG) * 0.14;
    this.ruheN += (this.zielRuheN - this.ruheN) * 0.14;
  }
  private zielRuheG = 0;
  private zielRuheN = 0;

  /** Blick mit begrenztem Drehtempo und träger Hand, dadurch leicht überschießend. */
  private drehe(s: Spieler, b: Befehl, gier: number, neigung: number, eile: number): void {
    const max = this.stufe.drehTempo * GRAD * eile;
    const kraft = this.stufe.drehKraft * (0.55 + 0.45 * eile);
    const traege = klemme(kraft * 2.6 * TAKT, 0, 1);
    this.vGier += (klemme(winkelDiff(s.gier, gier) * kraft, -max, max) - this.vGier) * traege;
    this.vNeigung += (klemme((neigung - s.neigung) * kraft, -max, max) - this.vNeigung) * traege;
    b.gier = winkelNorm(s.gier + this.vGier * TAKT);
    b.neigung = klemme(s.neigung + this.vNeigung * TAKT, -1.5, 1.5);
  }

  /** Gegenlenken, bis die Figur steht. */
  private bremse(s: Spieler, b: Befehl): void {
    this.lenke(b, -s.vx, -s.vz);
  }

  /** Seitlich pendeln und den Abstand halten, der zur Waffe passt. */
  private tanze(wissen: KartenWissen, s: Spieler, b: Befehl, zielGier: number, weit: number, w: WaffenDaten): void {
    const wunsch = w.klasse === 'flinte' ? 4 : w.klasse === 'mp' ? 8 : 14;
    const vor = weit > wunsch + 6 && w.klasse !== 'gewehr' ? 0.7 : weit < wunsch * 0.4 ? -0.5 : 0;
    const sg = sin(zielGier);
    const cg = cos(zielGier);
    let x = cg * this.kampfSeite - sg * vor;
    let z = -sg * this.kampfSeite - cg * vor;
    // Nicht vom Rand fallen und nicht in die Wand laufen.
    const f = wissen.netz.flaecheBei(s.x + x * 0.9, s.y, s.z + z * 0.9);
    if (f < 0 || !nahAuf(wissen, f, s.x + x * 0.9, s.y, s.z + z * 0.9)) {
      this.kampfSeite = -this.kampfSeite;
      x = -x;
      z = -z;
      const f2 = wissen.netz.flaecheBei(s.x + x * 0.9, s.y, s.z + z * 0.9);
      if (f2 < 0 || !nahAuf(wissen, f2, s.x + x * 0.9, s.y, s.z + z * 0.9)) return;
    }
    this.lenke(b, x, z);
  }

  // ---------------------------------------------------------------- Auftrag ausführen

  private erledige(sim: Simulation, wissen: KartenWissen, s: Spieler, b: Befehl): void {
    const a = this.auftrag;
    this.zittere(sim, 10);
    this.sucheVerdacht(sim, s);
    if (sim.takt < s.laufenAb || a.ort === null || sim.takt < this.startAb) {
      this.schaueUm(sim, s, b);
      return;
    }
    const w = aktiveWaffenDaten(s, sim.daten);
    // Nachladen, sobald es ruhig ist.
    if (w !== null && w.magazin > 0 && s.hand === HAND_BEREIT && aktiveReserve(s) > 0) {
      const ruhe = sim.takt - this.letzterKontakt() > TAKT_RATE * 1.2;
      const anteil = aktivesMagazin(s) / w.magazin;
      if (anteil === 0 || (ruhe && anteil < 0.6) || (sim.takt - this.letzterKontakt() > TAKT_RATE * 8 && anteil < 0.9)) b.tasten |= T_NACHLADEN;
    }
    if (s.zoom > 0 && !s.zweitTaste && !this.amZiel && s.hand === HAND_BEREIT) b.tasten |= T_ZWEIT;

    const rest = this.folge(sim, wissen, s, b, a);
    if (rest > 0) {
      if (a.leiseAb > rest && !a.eilig) b.tasten |= T_SCHLEICHEN;
      return;
    }
    if (a.art === AUFTRAG_ANSCHLIESSEN || a.art === AUFTRAG_ENTLADEN) {
      b.tasten |= T_BENUTZEN;
      b.neigung = s.neigung + klemme(-0.9 - s.neigung, -3 * TAKT, 3 * TAKT);
      return;
    }
    this.schaueUm(sim, s, b);
  }

  private letzterKontakt(): number {
    let t = -1e9;
    for (const k of this.kenntnis) if (k.gesehen > t) t = k.gesehen;
    return t;
  }

  /** Letzter bekannter Ort eines Gegners, den man von hier aus einsehen kann. Meldungen der Mitspieler zählen mit. */
  private sucheVerdacht(sim: Simulation, s: Spieler): void {
    if ((sim.takt + s.nr) % 8 !== 0) return;
    this.verdacht = null;
    let wert = Infinity;
    for (const g of sim.spieler) {
      const k = this.kenntnis[g.nr]!;
      if (g.team === s.team || !g.lebt || k.sichtbar || sim.takt - k.takt > this.stufe.gedaechtnis * TAKT_RATE) continue;
      const d = Math.sqrt((k.x - s.x) * (k.x - s.x) + (k.z - s.z) * (k.z - s.z));
      if (d < 1.5 || d > 45) continue;
      const w = d + ((sim.takt - k.takt) / TAKT_RATE) * 5 + k.ungenau * 2;
      if (w >= wert || !sim.welt.streckeFrei(s.x, s.y + 1.6, s.z, k.x, k.y + 1.6, k.z, MASKE_SICHT)) continue;
      wert = w;
      this.verdacht = k;
    }
  }
  private verdacht: Kenntnis | null = null;

  /** Stehend die Zugänge abdecken und auf Geräusche reagieren. */
  private schaueUm(sim: Simulation, s: Spieler, b: Befehl): void {
    if (sim.takt < this.schrecken) {
      this.blickeZu(s, b, this.schreckX, s.y + 1.5, this.schreckZ, 0.55);
      return;
    }
    if (this.verdacht !== null) {
      this.blickeZu(s, b, this.verdacht.x, this.verdacht.y + 1.45, this.verdacht.z, 0.6);
      return;
    }
    const blicke = this.auftrag.blicke;
    if (blicke.length === 0 || !this.amZiel) return;
    if (sim.takt >= this.blickBis) {
      this.blickNr = blicke.length > 1 && this.zufall.wahr(0.55) ? this.zufall.ganz(blicke.length) : 0;
      this.blickBis = sim.takt + Math.floor(this.zufall.zwischen(1.4, 4) * TAKT_RATE);
    }
    const p = blicke[this.blickNr % blicke.length]!;
    this.blickeZu(s, b, p.x, p.y, p.z, 0.4);
  }

  private blickeZu(s: Spieler, b: Befehl, x: number, y: number, z: number, eile: number): void {
    const dx = x - s.x;
    const dz = z - s.z;
    const flach = Math.sqrt(dx * dx + dz * dz);
    if (flach < 0.05) return;
    const auge = s.y + 1.6;
    this.drehe(s, b, atan2(-dx, -dz) + this.ruheG * GRAD, klemme(atan2(y - auge, Math.max(1, flach)), -0.7, 0.7), eile);
  }

  // ---------------------------------------------------------------- Wege

  /** Läuft zum Ort des Auftrags. Gibt die restliche Weglänge zurück, 0 heißt angekommen. */
  private folge(sim: Simulation, wissen: KartenWissen, s: Spieler, b: Befehl, a: Auftrag): number {
    const ort = a.ort!;
    const dx = ort.x - s.x;
    const dz = ort.z - s.z;
    const nah = a.art === AUFTRAG_GEHEN ? 0.55 : a.art === AUFTRAG_ENTLADEN ? 0.4 : knotenBei(sim.karte, s.x, s.y, s.z) !== null ? 1.1 : 0;
    if (this.uebergang === null && dx * dx + dz * dz < nah * nah && Math.abs(ort.y - s.y) < 1) {
      this.amZiel = true;
      if (s.vx * s.vx + s.vz * s.vz > 0.5) this.bremse(s, b);
      return 0;
    }
    if (this.amZiel && dx * dx + dz * dz < 1.4 && a.art === AUFTRAG_GEHEN && Math.abs(ort.y - s.y) < 1) return 0;
    this.amZiel = false;
    if (this.wegZiel !== ort || this.wegNr >= this.weg.length) this.plane(sim, wissen, s, ort, a);
    if (this.weg.length === 0) return 1;

    if (this.uebergang !== null) this.gehUeber(sim, wissen, s, b);
    else {
      let p = this.weg[this.wegNr]!;
      // Punkte abhaken, die erreicht sind oder schon hinter uns liegen.
      while (this.wegNr < this.weg.length - 1) {
        const ex = p.x - s.x;
        const ez = p.z - s.z;
        const schwelle = p.art === GANG_GEHEN ? 0.45 : 0.4;
        if (ex * ex + ez * ez > schwelle * schwelle) break;
        this.wegNr++;
        if (p.art !== GANG_GEHEN) {
          this.uebergang = p;
          this.uebergangBis = sim.takt + (p.art === GANG_LEITER ? 6 : 2.2) * TAKT_RATE;
          this.gehUeber(sim, wissen, s, b);
          return this.restWeg(s);
        }
        p = this.weg[this.wegNr]!;
      }
      const v = this.vorausPunkt(s, 7);
      if (sim.takt < this.schrecken) this.blickeZu(s, b, this.schreckX, s.y + 1.5, this.schreckZ, 0.5);
      else if (this.verdacht !== null) this.blickeZu(s, b, this.verdacht.x, this.verdacht.y + 1.45, this.verdacht.z, 0.5);
      else this.blickeZu(s, b, v.x, v.y + 1.5, v.z, 0.45);
      this.laufeZu(s, b, p.x, p.z);
      this.weicheAus(sim, s, b);
      const f = wissen.netz.flaechen[p.flaeche];
      if (f !== undefined && f.geduckt) b.tasten |= T_DUCKEN;
    }
    this.pruefeFest(sim, s, b);
    return this.restWeg(s);
  }

  private restWeg(s: Spieler): number {
    let l = 0.01;
    let x = s.x;
    let z = s.z;
    for (let i = this.wegNr; i < this.weg.length; i++) {
      const p = this.weg[i]!;
      l += Math.sqrt((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z));
      x = p.x;
      z = p.z;
    }
    return l;
  }

  private plane(sim: Simulation, wissen: KartenWissen, s: Spieler, ort: Ort, a: Auftrag): void {
    if (sim.takt < this.wegVersuch) return;
    this.wegVersuch = sim.takt + 12;
    const n = wissen.netz;
    const von = n.flaecheBei(s.x, s.y, s.z);
    const gemieden = this.gemieden;
    const pfad = n.suchePfad(von, ort.flaeche, s.x, s.z, ort.x, ort.z, (f) => (f === gemieden ? 12 : 0) + (a.weg !== null && !a.weg.has(f) ? 2.2 : 0));
    this.weg = pfad === null ? [] : n.glaette(pfad, s.x, s.z, ort.x, ort.z, ort.flaeche);
    this.wegNr = 0;
    this.wegZiel = ort;
    this.uebergang = null;
  }

  /** Punkt auf dem Weg in einigen Metern Entfernung: Dorthin geht der Blick beim Laufen. */
  private vorausPunkt(s: Spieler, weit: number): { x: number; y: number; z: number } {
    let x = s.x;
    let z = s.z;
    let rest = weit;
    for (let i = this.wegNr; i < this.weg.length; i++) {
      const p = this.weg[i]!;
      const dx = p.x - x;
      const dz = p.z - z;
      const l = Math.sqrt(dx * dx + dz * dz);
      if (l >= rest) return { x: x + (dx / l) * rest, y: p.y, z: z + (dz / l) * rest };
      rest -= l;
      x = p.x;
      z = p.z;
    }
    const e = this.weg[this.weg.length - 1]!;
    return Math.abs(e.x - s.x) + Math.abs(e.z - s.z) < 1 ? { x: s.x - sin(s.gier) * 4, y: s.y, z: s.z - cos(s.gier) * 4 } : e;
  }

  /** Sprung, Fall oder Leiter zwischen zwei Flächen. */
  private gehUeber(sim: Simulation, wissen: KartenWissen, s: Spieler, b: Befehl): void {
    const u = this.uebergang!;
    const p = this.weg[Math.min(this.wegNr, this.weg.length - 1)]!;
    if (sim.takt > this.uebergangBis) {
      this.uebergang = null;
      this.wegZiel = null;
      return;
    }
    if (u.art === GANG_LEITER) {
      const l = sim.karte.leitern[u.leiter]!;
      const hoch = u.hoehe > 0;
      const zurWand = atan2(l.nx, l.nz);
      if (s.leiter < 0 && s.amBoden && (hoch ? s.y > u.y + u.hoehe - 0.5 : s.y < u.y + u.hoehe + 0.5)) {
        this.uebergang = null;
        return;
      }
      // Hinauf mit dem Gesicht zur Wand, hinunter vorwärts über die Kante: Beides ist "vor".
      const richtung = hoch ? zurWand : winkelNorm(zurWand + 3.14159265);
      this.drehe(s, b, richtung, hoch ? 0.3 : 0, 0.8);
      if (Math.abs(winkelDiff(s.gier, richtung)) < 0.6) b.tasten |= T_VOR;
      return;
    }
    if (s.amBoden && sim.takt > this.uebergangBis - 1.9 * TAKT_RATE) {
      const hier = wissen.netz.flaecheBei(s.x, s.y, s.z);
      if (hier >= 0 && hier !== u.flaeche) {
        this.uebergang = null;
        return;
      }
    }
    this.blickeZu(s, b, p.x, p.y + 1.5, p.z, 0.8);
    this.laufeZu(s, b, p.x, p.z);
    if (u.art === GANG_SPRUNG && s.amBoden && !s.sprungGesperrt) {
      const dx = p.x - s.x;
      const dz = p.z - s.z;
      const l = Math.sqrt(dx * dx + dz * dz) || 1;
      if ((s.vx * dx + s.vz * dz) / l > 1.2 || sim.takt > this.uebergangBis - 1.6 * TAKT_RATE) b.tasten |= T_SPRUNG;
    }
    if (u.art === GANG_FALL && s.amBoden && sim.takt < this.uebergangBis - 1.5 * TAKT_RATE) b.tasten |= 0;
  }

  /** Steckt die Figur fest? Erst springen, dann ausweichen, dann einen anderen Weg suchen. */
  private pruefeFest(sim: Simulation, s: Spieler, b: Befehl): void {
    if (sim.takt < this.ausweichBis) {
      const g = s.gier + (this.ausweichen > 0 ? -1.4 : 1.4);
      this.lenke(b, -sin(g), -cos(g));
    }
    if (sim.takt - this.festTakt < 40) return;
    const dx = s.x - this.festX;
    const dz = s.z - this.festZ;
    this.festTakt = sim.takt;
    this.festX = s.x;
    this.festZ = s.z;
    const dy = s.y - this.festY;
    this.festY = s.y;
    if (dx * dx + dz * dz > 0.35 || dy * dy > 0.35) {
      this.festZahl = 0;
      return;
    }
    this.festZahl++;
    if (this.festZahl === 1) b.tasten |= T_SPRUNG;
    else {
      this.ausweichen = this.zufall.wahr(0.5) ? 1 : -1;
      this.ausweichBis = sim.takt + Math.floor(this.zufall.zwischen(0.3, 0.7) * TAKT_RATE);
      this.uebergang = null;
      this.wegZiel = null;
      const p = this.weg[this.wegNr];
      this.gemieden = this.festZahl > 2 && p !== undefined ? p.flaeche : -1;
    }
  }

  /** Mitspielern im Weg seitlich ausweichen. */
  private weicheAus(sim: Simulation, s: Spieler, b: Befehl): void {
    if (s.vx * s.vx + s.vz * s.vz < 0.5 && this.festZahl === 0) return;
    for (const n of sim.spieler) {
      if (n === s || !n.lebt || n.team !== s.team) continue;
      const dx = n.x - s.x;
      const dz = n.z - s.z;
      if (Math.abs(n.y - s.y) > 1.5 || dx * dx + dz * dz > 1.1) continue;
      const vor = -(dx * sin(s.gier) + dz * cos(s.gier));
      if (vor < 0.2) continue;
      const rechts = dx * cos(s.gier) - dz * sin(s.gier);
      b.tasten &= ~(T_LINKS | T_RECHTS);
      b.tasten |= rechts > 0 || (rechts === 0 && s.nr > n.nr) ? T_LINKS : T_RECHTS;
      return;
    }
  }

  private laufeZu(s: Spieler, b: Befehl, x: number, z: number): void {
    this.lenke(b, x - s.x, z - s.z);
  }

  /** Weltrichtung in Tasten übersetzen, bezogen auf den Blick dieses Takts. */
  private lenke(b: Befehl, x: number, z: number): void {
    const l = Math.sqrt(x * x + z * z);
    if (l < 1e-4) return;
    const sg = sin(b.gier);
    const cg = cos(b.gier);
    const vor = -(x * sg + z * cg) / l;
    const rechts = (x * cg - z * sg) / l;
    b.tasten &= ~(T_VOR | T_ZURUECK | T_LINKS | T_RECHTS);
    if (vor > 0.38) b.tasten |= T_VOR;
    else if (vor < -0.38) b.tasten |= T_ZURUECK;
    if (rechts > 0.38) b.tasten |= T_RECHTS;
    else if (rechts < -0.38) b.tasten |= T_LINKS;
  }

  pruefe(p: Pruefsumme): void {
    p.zahl(this.zufall.a);
    p.zahl(this.zufall.d);
    p.zahl(this.ziel);
    p.zahl(this.wegNr);
    p.zahl(this.vGier);
    p.zahl(this.auftrag.art);
  }
}

/** So viele Schüsse, bis der Lauf um `hub` Grad gestiegen ist. Mit ruhigen Waffen lohnen sich längere Feuerstöße. */
function feuerstoss(w: WaffenDaten, hub: number): number {
  const m = w.rueckstoss.muster;
  let n = 2;
  while (n < 12 && n < m.length && m[n]![1]! < hub) n++;
  return n;
}

function nahAuf(wissen: KartenWissen, f: number, x: number, y: number, z: number): boolean {
  const q = wissen.netz.flaechen[f]!;
  return x > q.x0 - 0.3 && x < q.x1 + 0.3 && z > q.z0 - 0.3 && z < q.z1 + 0.3 && Math.abs(wissen.netz.hoehe(f, x, z) - y) < 0.7;
}

export function leereKenntnis(): Kenntnis {
  return { sichtbar: false, gewissheit: 0, takt: -1e9, gesehen: -1e9, x: 0, y: 0, z: 0, vx: 0, vz: 0, ungenau: 0, meldenAb: Infinity };
}

