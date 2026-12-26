import { TAU, cos, klemme, sin } from '../mathe/mathe.ts';
import { Zufall, streuwert } from '../mathe/zufall.ts';
import type { Befehl } from '../sim/befehl.ts';
import { TAKT_RATE } from '../sim/bewegung.ts';
import { D_UEBERLADER } from '../sim/dinge.ts';
import { PH_ENDE, PH_KAUF, PH_NACHSPIEL, PH_RUNDE, PH_SCHARF } from '../sim/einsatz.ts';
import type { Match } from '../sim/modi/match.ts';
import type { Pruefsumme } from '../sim/pruefsumme.ts';
import type { Simulation } from '../sim/simulation.ts';
import { HAND_ENTLADEN, TEAM_NETZWACHT, TEAM_NULLPHASE, type Spieler } from '../sim/spieler.ts';
import { KEINE_WAFFE } from '../daten/daten.ts';
import { FUNK_ARM, FUNK_GESCHENK, FUNK_HALTEN, FUNK_JA, FUNK_KNOTEN_A, FUNK_KNOTEN_B, FUNK_KONTAKT, FUNK_MITKOMMEN, FUNK_NEIN, FUNK_WAFFE } from '../sim/funk.ts';
import { MASKE_SPIELER } from '../welt/kollision.ts';
import { KAUF_KNAPP, eigenbedarf, kaufLinie, kaufeEin, waehleGeschenk } from './einkauf.ts';
import { AUFTRAG_ANSCHLIESSEN, AUFTRAG_ENTLADEN, AUFTRAG_GEHEN, BOT_DATEN, Gehirn, leereKenntnis, type Auftrag, type Kenntnis } from './gehirn.ts';
import { kartenWissen, type KartenWissen, type KnotenWissen, type Ort, type Stellung, type Weg } from './wissen.ts';

/** Springer: noch keinem Knoten zugeteilt, wartet dazwischen. */
const SPRINGER = -1;

/** Takte zwischen zwei Lagebesprechungen. */
const LAGE_ABSTAND = 10;

/** Alle zusammen einen Weg, ohne langes Warten. */
const PLAN_STURM = 0;
/** Zwei Gruppen auf verschiedenen Wegen zum selben Knoten. */
const PLAN_ZANGE = 1;
/** Erst überall vorfühlen, dann dorthin, wo weniger Gegenwehr war. */
const PLAN_TASTEN = 2;
/** Zwei lenken am anderen Knoten ab, der Rest kommt still. */
const PLAN_FINTE = 3;
/** Ohne Absprache: derselbe Knoten, aber jeder auf eigenem Weg und in eigenem Tempo. */
const PLAN_EINZELN = 4;

/** So weit trägt „Mitkommen“ und „Halten“: Wer weiter weg ist, bleibt bei seiner Aufgabe. */
const FUNK_WEITE = 24;
/** Höchstens so viele kommen mit, sonst bliebe der Rest der Karte leer. */
const FUNK_BEGLEITER = 3;
/** Spätestens so viele Sekunden vor dem Hochgehen zählt nur noch das Entladen. */
const FUNK_NOT = 18;

/** Kommando eines Menschen an einen Bot. */
interface Kommando {
  halten: boolean;
  /** Nummer des Menschen, der es gegeben hat. */
  von: number;
  ort: Ort | null;
  blicke: { x: number; y: number; z: number }[];
  /** Platz in der Reihe der Begleiter, damit nicht alle an derselben Stelle stehen. */
  rang: number;
  bis: number;
}

interface Angriff {
  plan: number;
  knoten: number;
  /** Knoten und Weg je Platz im Team. */
  ziele: number[];
  wege: Weg[];
  sturm: boolean;
  sturmAb: number;
  /** Spätestens dann geht es los. */
  sturmBis: number;
  gewechselt: boolean;
}

export function neueTruppen(sim: Simulation, match: Match, stufen: readonly [number, number]): [Truppe, Truppe] {
  const namen = new Zufall(streuwert(sim.seed, 99, 1)).mische([...BOT_DATEN.namen]);
  const wissen = kartenWissen(sim.karte, sim.welt);
  return [0, 1].map((m) => new Truppe(sim, match, wissen, m, stufen[m]!, namen.slice(m * 5, m * 5 + 5))) as [Truppe, Truppe];
}

/** Fünf Figuren einer Mannschaft: verteilt Aufgaben, sammelt Meldungen und kauft ein. */
export class Truppe {
  private readonly match: Match;
  private readonly wissen: KartenWissen;
  private readonly mannschaft: number;
  private readonly zufall: Zufall;
  readonly gehirne: Gehirn[] = [];
  /** Was das Team über jeden Gegner weiß. */
  private readonly meldungen: Kenntnis[] = [];
  private linie = 0;
  private readonly kaufAb: number[] = [];
  private angriff: Angriff | null = null;
  /** Verteidigung: zugeteilter Knoten je Platz oder SPRINGER. */
  private posten: number[] = [];
  private naechsteLage = 0;
  private umgezogen = 0;
  private entlader = -1;
  private flucht = false;
  /** Zurückerobern: Weg je Platz und ab welchem Takt es losgeht. 0 heißt, noch wird gewartet. */
  private rueckwege: (Weg | null)[] = [];
  private rueckAb: number[] = [];
  /** Ab wann jede Wache wieder die Stellung wechseln darf. */
  private neuAb: number[] = [];
  /** Kommandos aus dem Funkrad je Platz im Team. */
  private kommandos: (Kommando | null)[] = [];
  private kommandoPhase = -1;
  /** Funksprüche der Bots, die gleich hinausgehen. */
  private readonly antworten: { nr: number; was: number; wert: number; ab: number }[] = [];
  private kontaktAb = 0;
  private hilfeAb = Infinity;
  /** Spielt das Team in dieser Runde abgestimmt? Höhere Stufen tun das öfter. */
  private abgestimmt = false;

  constructor(sim: Simulation, match: Match, wissen: KartenWissen, mannschaft: number, stufe: number, namen: string[]) {
    this.match = match;
    this.wissen = wissen;
    this.mannschaft = mannschaft;
    this.zufall = new Zufall(streuwert(sim.seed, mannschaft, 815));
    for (let i = 0; i < 5; i++) {
      const s = sim.spieler[mannschaft * 5 + i]!;
      s.name = namen[i]!;
      this.gehirne.push(new Gehirn(sim, s, BOT_DATEN.stufen[stufe]!));
    }
    for (let i = 0; i < 16; i++) this.meldungen.push(leereKenntnis());
  }

  private takt = 0;
  private readonly helligkeit = (x: number, y: number, z: number): number => this.wissen.licht.bei(x, y, z, this.match.strom, this.takt);

  private leute(sim: Simulation): Spieler[] {
    return sim.spieler.slice(this.mannschaft * 5, this.mannschaft * 5 + 5);
  }

  private gehirn(s: Spieler): Gehirn {
    return this.gehirne[s.nr - this.mannschaft * 5]!;
  }

  private get team(): number {
    return this.match.teamVon(this.mannschaft);
  }

  // ---------------------------------------------------------------- Rundenablauf

  rundenBeginn(sim: Simulation): void {
    for (const k of this.meldungen) Object.assign(k, leereKenntnis());
    const leute = this.leute(sim);
    for (const g of this.gehirne) g.neueRunde(sim);
    this.linie = kaufLinie(sim, this.match, leute, this.zufall);
    for (let i = 0; i < 5; i++) this.kaufAb[i] = sim.takt + Math.floor(this.zufall.zwischen(0.8, 6) * TAKT_RATE);
    this.hilfeAb = sim.takt + Math.floor(7.5 * TAKT_RATE);
    this.kommandos = [null, null, null, null, null];
    this.antworten.length = 0;
    this.naechsteLage = sim.takt;
    this.umgezogen = 0;
    this.entlader = -1;
    this.flucht = false;
    this.rueckwege = [];
    this.rueckAb = [0, 0, 0, 0, 0];
    this.neuAb = [0, 0, 0, 0, 0];
    const st = this.gehirne[0]!.stufe;
    this.abgestimmt = this.zufall.wahr(this.team === TEAM_NETZWACHT ? st.absprache : st.zusammenspiel);
    this.angriff = null;
    if (this.team === TEAM_NULLPHASE) this.planeAngriff(sim);
    else this.verteileWachen();
  }

  rundenEnde(_sim: Simulation, _sieger: number): void {}

  private planeAngriff(sim: Simulation): void {
    const knoten = this.zufall.ganz(this.wissen.knoten.length);
    const anders = (knoten + 1) % this.wissen.knoten.length;
    const x = this.zufall.f();
    // Vorfühlen und Ablenken braucht Absprache.
    const plan = this.abgestimmt ? (x < 0.24 ? PLAN_STURM : x < 0.5 ? PLAN_ZANGE : x < 0.82 ? PLAN_TASTEN : PLAN_FINTE) : PLAN_EINZELN;
    const traeger = this.leute(sim).findIndex((s) => s.ueberlader);
    const reihe = this.zufall.mische([0, 1, 2, 3, 4].filter((i) => i !== traeger));
    const ziele = [knoten, knoten, knoten, knoten, knoten];
    const gruppe = [0, 0, 0, 0, 0];
    if (plan === PLAN_ZANGE) for (const i of reihe.slice(0, this.zufall.wahr(0.5) ? 2 : 3)) gruppe[i] = 1;
    if (plan === PLAN_EINZELN) {
      for (let i = 0; i < 5; i++) gruppe[i] = this.zufall.ganz(4);
      // Manche hören nicht hin und laufen erst einmal zum anderen Knoten.
      for (const i of reihe) if (this.zufall.wahr(0.42)) ziele[i] = anders;
    }
    if (plan === PLAN_TASTEN) {
      gruppe[reihe[0]!] = 1;
      for (const i of reihe.slice(1, 3)) ziele[i] = anders;
    }
    if (plan === PLAN_FINTE) for (const i of reihe.slice(0, 2)) ziele[i] = anders;
    const wege = ziele.map(() => null as unknown as Weg);
    const wahl = this.wissen.knoten.map((k) => this.zufall.mische([...k.wege[TEAM_NULLPHASE]!]));
    for (let i = 0; i < 5; i++) wege[i] = wahl[ziele[i]!]![gruppe[i]! % wahl[ziele[i]!]!.length]!;
    const start = sim.takt + sim.daten.regeln.kaufphase * TAKT_RATE;
    const warten = plan === PLAN_EINZELN ? this.zufall.zwischen(5, 16) : plan === PLAN_STURM ? this.zufall.zwischen(20, 30) : plan === PLAN_ZANGE ? this.zufall.zwischen(24, 38) : this.zufall.zwischen(26, 42);
    // Ohne Absprache läuft auch nicht jeder gleich los.
    if (plan === PLAN_EINZELN) for (const g of this.gehirne) g.startAb = start + Math.floor(this.zufall.zwischen(0, 8) * TAKT_RATE);
    this.angriff = { plan, knoten, ziele, wege, sturm: false, sturmAb: 0, sturmBis: start + warten * TAKT_RATE, gewechselt: false };
  }

  private verteileWachen(): void {
    const x = this.zufall.f();
    const a = x < 0.42 ? 3 : x < 0.84 ? 2 : x < 0.92 ? 4 : 1;
    let plaetze: number[] = [0, 0, 0, 0, 0].map((_, i) => (i < a ? 0 : 1));
    // Abgestimmte Teams besetzen beide Knoten dünn und halten zwei Springer bereit, die helfen, wo es knallt.
    if (this.abgestimmt && this.zufall.wahr(0.75)) plaetze = [0, 1, this.zufall.wahr(0.5) ? 0 : 1, SPRINGER, SPRINGER];
    this.posten = this.zufall.mische(plaetze);
  }

  // ---------------------------------------------------------------- Hören und melden

  /** Läuft nach jedem Takt: Was war zu hören? */
  hoere(sim: Simulation): void {
    while (this.antworten.length > 0 && this.antworten[0]!.ab <= sim.takt) {
      const a = this.antworten.shift()!;
      if (sim.spieler[a.nr]!.lebt) sim.melde({ art: 'funk', nr: a.nr, was: a.was, wert: a.wert });
    }
    const h = BOT_DATEN.hoeren;
    const team = this.team;
    for (const e of sim.ereignisse) {
      let von = -1;
      let weit = 0;
      let x = 0;
      let y = 0;
      let z = 0;
      if (e.art === 'schuss') {
        von = e.abgabe.schuetze;
        weit = sim.daten.waffen[e.abgabe.waffe]!.laut * h.schussFaktor;
        x = e.abgabe.ox;
        y = e.abgabe.oy - 1.5;
        z = e.abgabe.oz;
      } else if (e.art === 'schritt' || e.art === 'sprung' || e.art === 'landung' || e.art === 'hand' || e.art === 'einsatz') {
        von = e.nr;
        weit = h[e.art] * (e.art === 'schritt' ? sim.daten.materialien[e.material]!.schrittLaut : 1);
        x = e.x;
        y = e.y;
        z = e.z;
      } else if (e.art === 'treffer') {
        // Wer getroffen wird, weiß ungefähr, woher es kam.
        if (e.von < 0 || sim.spieler[e.an]!.team !== team || !sim.spieler[e.an]!.lebt) continue;
        const t = sim.spieler[e.von]!;
        this.gehirn(sim.spieler[e.an]!).hoere(sim, sim.spieler[e.an]!, e.von, t.x, t.y, t.z, 3);
        continue;
      } else continue;
      if (sim.spieler[von]!.team === team) continue;
      for (const g of this.gehirne) {
        const s = sim.spieler[g.nr]!;
        if (!s.lebt || this.match.istMensch(s)) continue;
        const dx = x - s.x;
        const dy = (y - s.y) * 1.5;
        const dz = z - s.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d > weit * g.stufe.gehoer) continue;
        g.hoere(sim, s, von, x, y, z, 0.6 + d * 0.12);
      }
    }
  }

  private tauscheMeldungen(sim: Simulation): void {
    for (const g of this.gehirne) {
      const s = sim.spieler[g.nr]!;
      if (!s.lebt || this.match.istMensch(s)) continue;
      for (let i = 0; i < sim.spieler.length; i++) {
        const k = g.kenntnis[i]!;
        const m = this.meldungen[i]!;
        if (k.takt > m.takt && sim.takt >= k.meldenAb) {
          if (k.sichtbar && sim.takt - m.gesehen > 7 * TAKT_RATE) this.meldeKontakt(sim, g.nr, k);
          m.takt = k.takt;
          m.gesehen = k.gesehen;
          m.x = k.x;
          m.y = k.y;
          m.z = k.z;
          m.ungenau = k.ungenau;
        }
      }
    }
    for (const g of this.gehirne) {
      const s = sim.spieler[g.nr]!;
      if (!s.lebt) continue;
      for (let i = 0; i < sim.spieler.length; i++) if (this.meldungen[i]!.takt > 0) g.erfahre(i, this.meldungen[i]!);
    }
  }

  // ---------------------------------------------------------------- Lage

  /** Eingabe für eine Figur dieses Teams. */
  steuere(sim: Simulation, s: Spieler, b: Befehl): void {
    if (sim.takt >= this.naechsteLage) {
      this.naechsteLage = sim.takt + LAGE_ABSTAND;
      this.tauscheMeldungen(sim);
      this.besprich(sim);
    }
    const i = s.nr - this.mannschaft * 5;
    if (this.match.phase === PH_KAUF && sim.takt >= this.kaufAb[i]!) {
      this.kaufAb[i] = Infinity;
      const g = this.gehirne[i]!;
      const praezision = this.gehirne.every((x) => x.vorliebe <= g.vorliebe);
      kaufeEin(sim, this.match, s, this.linie, g.vorliebe, praezision, g.zufall);
    }
    if (this.match.phase === PH_KAUF && sim.takt >= this.hilfeAb) {
      this.hilfeAb = Infinity;
      this.hilfPleiten(sim);
    }
    const g = this.gehirne[i]!;
    this.takt = sim.takt;
    g.schaue(sim, s, this.helligkeit);
    g.denke(sim, this.wissen, s, b);
  }

  private besprich(sim: Simulation): void {
    const phase = this.match.phase;
    if (phase === PH_KAUF || phase === PH_ENDE || phase === PH_NACHSPIEL) return;
    if (phase !== this.kommandoPhase) {
      this.kommandoPhase = phase;
      // Läuft der Überlader, gilt eine neue Lage. Wer jemanden begleitet, bleibt trotzdem bei ihm.
      if (phase === PH_SCHARF) this.kommandos = this.kommandos.map((k) => (k !== null && k.halten ? null : k));
    }
    const bots = this.leute(sim).filter((s) => s.lebt && !this.match.istMensch(s) && !this.befolgt(sim, s));
    if (bots.length === 0) return;
    if (this.team === TEAM_NULLPHASE) {
      if (phase === PH_SCHARF) this.deckeUeberlader(sim, bots);
      else this.greifeAn(sim, bots);
    } else if (phase === PH_SCHARF) this.erobereZurueck(sim, bots);
    else this.bewache(sim, bots);
  }

  // ---------------------------------------------------------------- Funk

  private antworte(sim: Simulation, s: Spieler, was: number, wert = 0): void {
    this.antworten.push({ nr: s.nr, was, wert, ab: sim.takt + Math.floor(this.zufall.zwischen(0.35, 0.8) * TAKT_RATE) });
    this.antworten.sort((a, b) => a.ab - b.ab || a.nr - b.nr);
  }

  /** Sagt Menschen im Team an, wo gerade jemand aufgetaucht ist. Bots untereinander brauchen den Spruch nicht. */
  private meldeKontakt(sim: Simulation, nr: number, k: Kenntnis): void {
    if (sim.takt < this.kontaktAb || !this.leute(sim).some((s) => this.match.istMensch(s))) return;
    this.kontaktAb = sim.takt + 3 * TAKT_RATE;
    const zone = sim.karte.zonen.findIndex((z) => k.x >= z.min[0] && k.x <= z.max[0] && k.z >= z.min[2] && k.z <= z.max[2] && k.y >= z.min[1] - 0.2 && k.y <= z.max[1]);
    sim.melde({ art: 'funk', nr, was: FUNK_KONTAKT, wert: zone < 0 ? 255 : zone });
  }

  /** Ein Mensch gibt ein Kommando. */
  funk(sim: Simulation, von: Spieler, was: number): void {
    const weit = (s: Spieler): number => (s.x - von.x) * (s.x - von.x) + (s.z - von.z) * (s.z - von.z) + (s.y - von.y) * (s.y - von.y) * 4;
    const bots = this.leute(sim)
      .filter((s) => s.lebt && !this.match.istMensch(s))
      .sort((a, b) => weit(a) - weit(b) || a.nr - b.nr);
    if (bots.length === 0) return;
    const platz = (s: Spieler): number => s.nr - this.mannschaft * 5;
    if (was === FUNK_WAFFE) {
      this.schenke(sim, von, bots);
      return;
    }
    if (was === FUNK_KNOTEN_A || was === FUNK_KNOTEN_B) {
      const k = this.wissen.knoten.findIndex((x) => x.knoten.id === (was === FUNK_KNOTEN_A ? 'A' : 'B'));
      if (k < 0 || !this.geheZuKnoten(sim, k, bots)) {
        this.antworte(sim, bots[0]!, FUNK_NEIN);
        return;
      }
      this.kommandos = [null, null, null, null, null];
      this.antworte(sim, bots[0]!, FUNK_JA);
      return;
    }
    const nah = bots.filter((s) => weit(s) < FUNK_WEITE * FUNK_WEITE);
    const halten = was === FUNK_HALTEN;
    // „Halten“ gilt vor allem denen, die gerade mitkommen.
    const begleiter = bots.filter((s) => this.kommandos[platz(s)]?.von === von.nr);
    const gruppe = halten && begleiter.length > 0 ? begleiter : nah.length > 0 ? nah.slice(0, halten ? nah.length : FUNK_BEGLEITER) : halten ? [] : [bots[0]!];
    if (gruppe.length === 0 || (was !== FUNK_MITKOMMEN && !halten)) {
      this.antworte(sim, bots[0]!, FUNK_NEIN);
      return;
    }
    gruppe.forEach((s, rang) => {
      const vor = (g: number): { x: number; y: number; z: number } => ({ x: s.x - sin(g) * 9, y: s.y + 1.5, z: s.z - cos(g) * 9 });
      this.kommandos[platz(s)] = {
        halten,
        von: von.nr,
        ort: halten && this.wissen.netz.flaecheBei(s.x, s.y, s.z) >= 0 ? this.ortBei(s.x, s.y, s.z) : null,
        blicke: halten ? [vor(s.gier), vor(von.gier)] : [],
        rang,
        bis: sim.takt + (halten ? 40 : 90) * TAKT_RATE,
      };
      this.gehirn(s).startAb = Math.min(this.gehirn(s).startAb, sim.takt + 20);
    });
    this.antworte(sim, gruppe[0]!, FUNK_JA);
    this.naechsteLage = Math.min(this.naechsteLage, sim.takt + 1);
  }

  /** Alle dorthin. Die Verteidigung lässt einen am anderen Knoten zurück. */
  private geheZuKnoten(sim: Simulation, k: number, bots: Spieler[]): boolean {
    const phase = this.match.phase;
    if (phase === PH_NACHSPIEL || phase === PH_ENDE) return false;
    if (phase === PH_SCHARF) {
      if (this.match.scharf!.knoten !== k) return false;
      for (let i = 0; i < 5; i++) if (this.rueckwege.length > 0) this.rueckAb[i] = Math.min(this.rueckAb[i] || Infinity, sim.takt + 1);
      return true;
    }
    if (this.team === TEAM_NULLPHASE) {
      const a = this.angriff!;
      if (a.knoten === k && a.ziele.every((z) => z === k)) return true;
      const w = this.zufall.wahl(this.wissen.knoten[k]!.wege[TEAM_NULLPHASE]!);
      const ab = Math.max(sim.takt, phase === PH_KAUF ? this.match.bis : 0);
      Object.assign(a, { plan: PLAN_STURM, knoten: k, ziele: [k, k, k, k, k], wege: a.wege.map(() => w), sturm: false, sturmBis: ab + 22 * TAKT_RATE, gewechselt: true });
      return true;
    }
    const weit = this.wissen.knoten[k]!.weit;
    const fern = [...bots].sort((a, b) => (weit[this.wissen.netz.flaecheBei(b.x, b.y, b.z)] ?? 0) - (weit[this.wissen.netz.flaecheBei(a.x, a.y, a.z)] ?? 0) || a.nr - b.nr);
    const bleibt = fern.length >= 3 ? fern[0] : undefined;
    for (const s of bots) this.posten[s.nr - this.mannschaft * 5] = s === bleibt ? (k + 1) % this.wissen.knoten.length : k;
    this.umgezogen = sim.takt + 10 * TAKT_RATE;
    return true;
  }

  /** Führt ein Kommando aus. Falsch heißt: Der Bot hat keines oder es zählt gerade nicht mehr. */
  private befolgt(sim: Simulation, s: Spieler): boolean {
    const i = s.nr - this.mannschaft * 5;
    const k = this.kommandos[i];
    if (k === null || k === undefined) return false;
    const von = sim.spieler[k.von]!;
    const m = this.match;
    const zeit = (m.bis - sim.takt) / TAKT_RATE;
    const not = m.phase === PH_SCHARF ? this.team === TEAM_NETZWACHT && (m.scharf!.bis - sim.takt) / TAKT_RATE < FUNK_NOT : s.ueberlader && zeit < 30;
    if (sim.takt > k.bis || not || !this.match.istMensch(von) || (!k.halten && !von.lebt)) {
      this.kommandos[i] = null;
      return false;
    }
    const g = this.gehirn(s);
    const n = this.wissen.netz;
    if (k.halten) {
      if (k.ort === null) return false;
      this.gehe(g, k.ort, { blicke: k.blicke });
      return true;
    }
    // Der Träger schließt an, sobald sein Mensch ihn an einen Knoten geführt hat.
    if (s.ueberlader && m.phase === PH_RUNDE) {
      for (const w of this.wissen.knoten) {
        const p = w.anschluesse[0]!;
        if ((p.x - von.x) * (p.x - von.x) + (p.z - von.z) * (p.z - von.z) > 100 || Math.abs(p.y - von.y) > 2) continue;
        g.gib({ art: AUFTRAG_ANSCHLIESSEN, ort: p, blicke: [], leiseAb: 0, eilig: false, weg: null });
        return true;
      }
    }
    const f = n.flaecheBei(von.x, von.y, von.z);
    const o = k.ort;
    if (f >= 0 && (o === null || (von.x - o.x) * (von.x - o.x) + (von.z - o.z) * (von.z - o.z) + (von.y - o.y) * (von.y - o.y) * 4 > 14)) {
      k.ort = this.nebenan(sim, von, k.rang);
      const vor = (w: number): { x: number; y: number; z: number } => ({ x: k.ort!.x - sin(von.gier + w) * 10, y: k.ort!.y + 1.5, z: k.ort!.z - cos(von.gier + w) * 10 });
      // Der erste schaut dorthin, wohin auch der Mensch schaut, die anderen sichern Seite und Rücken.
      k.blicke = [vor(k.rang === 0 ? 0 : k.rang === 1 ? TAU / 2 : TAU / 4), vor(0)];
    }
    if (k.ort === null) return false;
    const tempo2 = von.vx * von.vx + von.vz * von.vz;
    this.gehe(g, k.ort, { blicke: k.blicke, leiseAb: tempo2 > 0.5 && tempo2 < 10 ? 99 : 0 });
    return true;
  }

  /** Freier Platz zwei Schritte hinter einem Mitspieler. */
  private nebenan(sim: Simulation, von: Spieler, rang: number): Ort {
    for (const dreh of [0, 0.7, -0.7, 1.5, -1.5]) {
      const w = von.gier + (rang - 1) * 0.8 + dreh;
      const q = this.ortBei(von.x + sin(w) * 2.3, von.y, von.z + cos(w) * 2.3);
      if (this.wissen.standfest[q.flaeche] !== 1 || Math.abs(q.y - von.y) > 0.8) continue;
      if (sim.welt.streckeFrei(von.x, von.y + 0.8, von.z, q.x, q.y + 0.8, q.z, MASKE_SPIELER)) return q;
    }
    return this.ortBei(von.x, von.y, von.z);
  }

  /** Der Reichste gibt einem Mitspieler eine Waffe aus. */
  private schenke(sim: Simulation, fuer: Spieler, bots: Spieler[]): void {
    if (fuer.prim !== KEINE_WAFFE || !this.match.darfKaufen(sim, fuer)) {
      this.antworte(sim, bots[0]!, FUNK_NEIN);
      return;
    }
    const uebrig = (s: Spieler): number => s.geld - (this.kaufAb[s.nr - this.mannschaft * 5] === Infinity ? 0 : eigenbedarf(sim, s, this.linie));
    const reich = bots.filter((s) => this.match.darfKaufen(sim, s)).sort((a, b) => uebrig(b) - uebrig(a) || a.nr - b.nr)[0];
    const nr = reich === undefined ? -1 : waehleGeschenk(sim.daten, this.team, uebrig(reich), this.zufall);
    if (nr >= 0 && this.match.kaufe(sim, reich!, nr, fuer)) this.antworte(sim, reich!, FUNK_GESCHENK);
    else this.antworte(sim, reich ?? bots[0]!, FUNK_ARM);
  }

  /** Wenn alle eingekauft haben: Wer viel übrig hat, rüstet Mitspieler ohne Gewehr aus, die sich keines leisten können. */
  private hilfPleiten(sim: Simulation): void {
    if (this.linie < KAUF_KNAPP) return;
    const leute = this.leute(sim).filter((s) => s.lebt);
    for (const arm of leute) {
      if (arm.prim !== KEINE_WAFFE || arm.geld >= 2700) continue;
      const reich = leute.filter((s) => s !== arm && !this.match.istMensch(s) && s.prim !== KEINE_WAFFE).sort((a, b) => b.geld - a.geld || a.nr - b.nr)[0];
      if (reich === undefined) return;
      const nr = waehleGeschenk(sim.daten, this.team, reich.geld - 1200, this.zufall);
      if (nr >= 0 && this.match.kaufe(sim, reich, nr, arm) && this.match.istMensch(arm)) this.antworte(sim, reich, FUNK_GESCHENK);
    }
  }

  private gehe(g: Gehirn, ort: Ort, o?: Partial<Auftrag>): void {
    g.gib({ art: AUFTRAG_GEHEN, ort, blicke: [], leiseAb: 0, eilig: false, weg: null, ...o });
  }

  // ---------------------------------------------------------------- Angriff

  private greifeAn(sim: Simulation, bots: Spieler[]): void {
    const a = this.angriff!;
    const zeit = (this.match.bis - sim.takt) / TAKT_RATE;
    const alle = this.leute(sim).filter((s) => s.lebt);
    const traeger = alle.find((s) => s.ueberlader);
    const k = this.wissen.knoten[a.knoten]!;

    if (!a.sturm) {
      const da = bots.filter((s) => this.gehirn(s).amZiel).length;
      const kontakt = this.meldungen.some((m) => m.gesehen > sim.takt - 3 * TAKT_RATE);
      // Beim Vorfühlen und Ablenken wird die Zeit genutzt, sonst geht es los, sobald alle da sind.
      const geduldig = a.plan === PLAN_TASTEN || a.plan === PLAN_FINTE;
      const verlust = alle.length < 5;
      if ((!geduldig && (da === bots.length || (kontakt && da >= Math.ceil(bots.length / 2)))) || (geduldig && (verlust || alle.length <= 3)) || sim.takt > a.sturmBis || zeit < 38) {
        a.sturm = true;
        a.sturmAb = sim.takt;
        if (a.plan === PLAN_TASTEN) this.entscheideKnoten(sim, a);
        else if (a.plan === PLAN_FINTE) a.ziele.fill(a.knoten);
        const w = this.wissen.knoten[a.knoten]!.wege[TEAM_NULLPHASE]!;
        // Wer schon in der Nähe ist, behält seinen Weg, alle anderen schließen auf.
        a.wege = a.wege.map((alt) => (w.includes(alt) ? alt : w[0]!));
      }
    } else if (!a.gewechselt && zeit > 45 && alle.length >= 2 && alle.length <= 3 && traeger !== undefined && this.zufall.wahr(0.004)) {
      a.gewechselt = true;
      a.sturm = false;
      a.plan = PLAN_STURM;
      a.knoten = (a.knoten + 1) % this.wissen.knoten.length;
      a.ziele.fill(a.knoten);
      const w = this.zufall.wahl(this.wissen.knoten[a.knoten]!.wege[TEAM_NULLPHASE]!);
      a.wege = a.wege.map(() => w);
      a.sturmBis = sim.takt + 18 * TAKT_RATE;
    }

    // Liegt der Überlader am Boden, holt ihn der Nächste.
    let holer = -1;
    if (traeger === undefined) {
      const d = sim.dinge.find((x) => x.art === D_UEBERLADER);
      if (d !== undefined) {
        const f = this.wissen.netz.flaecheBei(d.x, d.y, d.z);
        const weit = this.wissen.netz.entfernungen(f, d.x, d.z);
        let nah = Infinity;
        for (const s of bots) {
          const w = weit[this.wissen.netz.flaecheBei(s.x, s.y, s.z)] ?? Infinity;
          if (w < nah) {
            nah = w;
            holer = s.nr;
          }
        }
        if (holer >= 0) this.gehe(this.gehirn(sim.spieler[holer]!), this.ortBei(d.x, d.y, d.z), { eilig: true });
      }
    }

    const stellungen = k.stellungen[TEAM_NETZWACHT]!;
    const vorhut = bots.some((s) => fernlage(sim, s) < 0);
    let n = 0;
    for (const s of bots) {
      if (s.nr === holer) continue;
      const g = this.gehirn(s);
      const i = s.nr - this.mannschaft * 5;
      const weg = a.wege[i]!;
      if (!a.sturm) {
        this.gehe(g, this.versetzt(weg.sammel, i), { blicke: weg.sammelBlicke, weg: this.menge(weg), leiseAb: 14 * g.stufe.geduld });
        continue;
      }
      if (s.ueberlader) {
        // Der Träger lässt den anderen etwas Vorsprung, solange die Zeit reicht.
        if (bots.length > 1 && zeit > 30 && sim.takt < a.sturmAb + 2.5 * TAKT_RATE) g.startAb = sim.takt + 12;
        const p = k.anschluesse[(this.match.runde + this.mannschaft) % k.anschluesse.length]!;
        g.gib({ art: AUFTRAG_ANSCHLIESSEN, ort: p, blicke: [], leiseAb: 0, eilig: zeit < 25, weg: this.menge(weg) });
      } else {
        // Mit kurzen Waffen geht es voran, Präzisionsgewehre sichern von hinten.
        const lage = fernlage(sim, s);
        if (this.abgestimmt && lage > 0 && sim.takt < a.sturmAb + 1.4 * TAKT_RATE) g.startAb = sim.takt + 12;
        else if (this.abgestimmt && lage === 0 && vorhut && sim.takt < a.sturmAb + 0.5 * TAKT_RATE) g.startAb = sim.takt + 12;
        const p = stellungen[(n * 2 + this.match.runde) % stellungen.length]!;
        this.gehe(g, p, { blicke: p.blicke, weg: this.menge(weg), eilig: true });
        n++;
      }
    }
  }

  /** Nach dem Vorfühlen dorthin, wo weniger Gegner bekannt sind. Bei Gleichstand bleibt es beim Knoten des Trägers. */
  private entscheideKnoten(sim: Simulation, a: Angriff): void {
    const da = this.wissen.knoten.map((k) => {
      let n = 0;
      for (let i = 0; i < sim.spieler.length; i++) {
        const m = this.meldungen[i]!;
        if (m.gesehen < sim.takt - 20 * TAKT_RATE || !sim.spieler[i]!.lebt) continue;
        const f = this.wissen.netz.flaecheBei(m.x, m.y, m.z);
        if (f >= 0 && k.weit[f]! < 24) n++;
      }
      return n;
    });
    da.forEach((n, k) => {
      if (n < da[a.knoten]!) a.knoten = k;
    });
    a.ziele.fill(a.knoten);
  }

  private deckeUeberlader(sim: Simulation, bots: Spieler[]): void {
    const p = this.match.scharf!;
    const k = this.wissen.knoten[p.knoten]!;
    const rest = (p.bis - sim.takt) / TAKT_RATE;
    const f = this.wissen.netz.flaecheBei(p.x, p.y, p.z);
    const gut = k.stellungen[TEAM_NETZWACHT]!.filter((s) => {
      const d2 = (s.x - p.x) * (s.x - p.x) + (s.z - p.z) * (s.z - p.z);
      return d2 > 16 && this.wissen.netz.sichtbar(s.flaeche, f);
    });
    const liste = gut.length >= bots.length ? gut : k.stellungen[TEAM_NETZWACHT]!;
    // Kurz vor Schluss in Sicherheit bringen, wenn niemand mehr entladen kann.
    const entlaedt = sim.spieler.some((s) => s.lebt && s.hand === HAND_ENTLADEN);
    if (rest < 5.5 && !entlaedt) {
      for (const s of bots) this.weiche(sim, s, p);
      return;
    }
    const frei = [...liste];
    for (const s of bots) {
      const g = this.gehirn(s);
      if (entlaedt) {
        this.gehe(g, this.ortBei(p.x, p.y, p.z), { eilig: true });
        continue;
      }
      const alt = frei.findIndex((x) => x === g.auftrag.ort);
      const st = alt >= 0 ? frei.splice(alt, 1)[0]! : this.naechste(frei, s);
      this.gehe(g, st, { blicke: [...st.blicke, { x: p.x, y: p.y + 1, z: p.z }] });
    }
  }

  private naechste(frei: Stellung[], s: Spieler): Stellung {
    let bi = 0;
    let bw = Infinity;
    for (let i = 0; i < frei.length; i++) {
      const p = frei[i]!;
      const w = Math.sqrt((p.x - s.x) * (p.x - s.x) + (p.z - s.z) * (p.z - s.z) + (p.y - s.y) * (p.y - s.y) * 4) - p.wert * 4;
      if (w < bw) {
        bw = w;
        bi = i;
      }
    }
    return frei.length > 1 ? frei.splice(bi, 1)[0]! : frei[0]!;
  }

  // ---------------------------------------------------------------- Verteidigung

  /** Wie stark ist jeder Knoten bedroht? Gezählt werden nur bekannte Gegner. */
  private bedrohung(sim: Simulation): number[] {
    const b = this.wissen.knoten.map(() => 0);
    for (let i = 0; i < sim.spieler.length; i++) {
      const m = this.meldungen[i]!;
      if (m.takt < sim.takt - 9 * TAKT_RATE || !sim.spieler[i]!.lebt) continue;
      const f = this.wissen.netz.flaecheBei(m.x, m.y, m.z);
      if (f < 0) continue;
      let bk = -1;
      let bw = 38;
      this.wissen.knoten.forEach((k, nr) => {
        if (k.weit[f]! < bw) {
          bw = k.weit[f]!;
          bk = nr;
        }
      });
      if (bk >= 0) b[bk]! += m.gesehen > sim.takt - 9 * TAKT_RATE ? 1 : 0.6;
    }
    return b;
  }

  private bewache(sim: Simulation, bots: Spieler[]): void {
    const drohung = this.bedrohung(sim);
    const posten = (s: Spieler): number => this.posten[s.nr - this.mannschaft * 5]!;
    const zahl = this.wissen.knoten.map((_, k) => bots.filter((s) => posten(s) === k).length);
    // Springer laufen los, sobald ein Knoten deutlicher bedroht ist als der andere.
    let heiss = 0;
    drohung.forEach((d, k) => {
      if (d > drohung[heiss]!) heiss = k;
    });
    if (drohung[heiss]! >= 0.9 && drohung.every((d, k) => k === heiss || d < drohung[heiss]! * 0.7)) this.posten = this.posten.map((p) => (p === SPRINGER ? heiss : p));
    if (sim.takt > this.umgezogen) {
      for (let k = 0; k < drohung.length; k++) {
        const anders = (k + 1) % drohung.length;
        const fehlt = drohung[k]! >= 3 || (drohung[k]! >= 1.8 && zahl[k]! < 3);
        if (!fehlt || drohung[anders]! >= drohung[k]! * 0.7) continue;
        // Einer bleibt, solange der Überlader noch auf die andere Seite kommen könnte. Sind fast alle Gegner hier gesehen, gehen alle.
        const bleiben = drohung[k]! >= 4 ? 0 : 1;
        const kandidaten = bots.filter((s) => posten(s) === anders);
        if (kandidaten.length <= bleiben) continue;
        const gehen = this.abgestimmt ? kandidaten.length - bleiben : 1;
        for (const s of this.zufall.mische([...kandidaten]).slice(0, gehen)) this.posten[s.nr - this.mannschaft * 5] = k;
        this.umgezogen = sim.takt + Math.floor(1.2 * TAKT_RATE);
        break;
      }
    }
    const besetzt = new Set<Stellung>();
    for (const s of bots) {
      const g = this.gehirn(s);
      if (posten(s) === SPRINGER) {
        this.gehe(g, this.versetzt(this.wissen.zentrum, s.nr % 5), { blicke: this.wissen.zentrum.blicke });
        continue;
      }
      const k = this.wissen.knoten[posten(s)]!;
      const liste = k.stellungen[TEAM_NULLPHASE]!;
      const i = s.nr - this.mannschaft * 5;
      let st = liste.find((x) => x === g.auftrag.ort && !besetzt.has(x));
      // Kommen die Gegner woanders durch, bringt die alte Stellung nichts mehr.
      const gefahr = this.gefahrBei(sim, k);
      if (st !== undefined && gefahr.length > 0 && g.ziel < 0 && sim.takt > this.neuAb[i]! && !gefahr.some((f) => this.wissen.netz.sichtbar(f, st!.flaeche))) st = undefined;
      if (st === undefined) {
        st = this.waehleStellung(sim, liste, besetzt, g, gefahr, s);
        this.neuAb[i] = sim.takt + 4 * TAKT_RATE;
      }
      besetzt.add(st);
      this.gehe(g, st, { blicke: st.blicke });
    }
  }

  /** Flächen, auf denen gerade gemeldete Gegner nahe am Knoten stehen. */
  private gefahrBei(sim: Simulation, k: KnotenWissen): number[] {
    const aus: number[] = [];
    for (let i = 0; i < sim.spieler.length; i++) {
      const m = this.meldungen[i]!;
      if (m.takt < sim.takt - 4 * TAKT_RATE || !sim.spieler[i]!.lebt) continue;
      const f = this.wissen.netz.flaecheBei(m.x, m.y, m.z);
      if (f >= 0 && k.weit[f]! < 26) aus.push(f);
    }
    return aus;
  }

  /** Eine Stellung, die zu denen der Mitspieler passt: ein noch offener Zugang oder dieselbe Stelle aus anderer Richtung. */
  private waehleStellung(sim: Simulation, liste: readonly Stellung[], besetzt: ReadonlySet<Stellung>, g: Gehirn, gefahr: readonly number[], s: Spieler): Stellung {
    const belegt = liste.map((x) => besetzt.has(x) || this.vergeben(x, g));
    const offen = new Set(liste.flatMap((x) => x.deckt));
    liste.forEach((x, i) => {
      if (belegt[i]) for (const w of x.deckt) offen.delete(w);
    });
    const lage = fernlage(sim, s);
    let bestes = liste[0]!;
    let wert = -Infinity;
    liste.forEach((x, i) => {
      if (belegt[i]) return;
      let w = x.wert + this.zufall.f() * 0.9;
      // Schrotflinten gehören an enge Ecken, Präzisionsgewehre dorthin, wo man weit sieht.
      if (lage !== 0) w += klemme((x.fern - 14) / 10, -1, 1) * lage * 1.3;
      if (this.abgestimmt) {
        for (const n of x.deckt) if (offen.has(n)) w += 0.6;
        let paar = 0;
        x.paar.forEach((p, j) => {
          if (belegt[j]) paar = Math.max(paar, p);
        });
        w += paar * 0.8;
      }
      if (gefahr.length > 0) {
        if (gefahr.some((f) => this.wissen.netz.sichtbar(f, x.flaeche))) w += 2.5;
        w -= Math.sqrt((x.x - s.x) * (x.x - s.x) + (x.z - s.z) * (x.z - s.z) + (x.y - s.y) * (x.y - s.y) * 4) * 0.08;
      }
      if (w > wert) {
        wert = w;
        bestes = x;
      }
    });
    return bestes;
  }

  private vergeben(p: Stellung, ausser: Gehirn): boolean {
    return this.gehirne.some((g) => g !== ausser && g.auftrag.ort === p);
  }

  private erobereZurueck(sim: Simulation, bots: Spieler[]): void {
    const p = this.match.scharf!;
    const r = sim.daten.regeln;
    const k = this.wissen.knoten[p.knoten]!;
    const n = this.wissen.netz;
    const rest = (p.bis - sim.takt) / TAKT_RATE;
    const ziel = this.ortBei(p.x, p.y, p.z);
    const weit = n.entfernungen(ziel.flaeche, p.x, p.z);
    const wegZeit = (s: Spieler): number => (weit[n.flaecheBei(s.x, s.y, s.z)] ?? 1e9) / 5.2;
    const dauer = (s: Spieler): number => (s.entladezange ? r.entladenZange : r.entladen);
    const brauche = (s: Spieler): number => wegZeit(s) + dauer(s);
    const schafft = bots.filter((s) => brauche(s) < rest - 0.3);
    if (schafft.length === 0 && !bots.some((s) => s.hand === HAND_ENTLADEN)) this.flucht = true;
    if (this.flucht) {
      for (const s of bots) this.weiche(sim, s, p);
      return;
    }
    // Entladen soll, wer am schnellsten fertig wäre. Alle anderen decken.
    let e = bots.find((s) => s.nr === this.entlader);
    if (e === undefined || brauche(e) > rest) {
      e = schafft.reduce((a, b) => (brauche(b) < brauche(a) ? b : a), schafft[0] ?? bots[0]!);
      this.entlader = e.nr;
    }
    const gegner = sim.spieler.filter((s) => s.lebt && s.team === TEAM_NULLPHASE).length;
    const platz = (s: Spieler): number => s.nr - this.mannschaft * 5;
    if (this.rueckwege.length === 0) this.planeRueckwege(k, bots, weit);
    if (!this.rueckAb.some((t) => t > 0)) {
      const nah = (s: Spieler): boolean => {
        const t = this.rueckwege[platz(s)]!.sammel;
        return (s.x - t.x) * (s.x - t.x) + (s.z - t.z) * (s.z - t.z) < 30 && Math.abs(s.y - t.y) < 2.5;
      };
      const strecke = (s: Spieler): number => weit[this.rueckwege[platz(s)]!.sammel.flaeche]!;
      const lang = Math.max(...bots.map(strecke));
      // Zehn Sekunden Luft für den Kampf am Knoten.
      if (gegner === 0 || rest - dauer(e) - lang / 5.2 < 10 || bots.every(nah)) {
        // Wer den kürzeren Weg hat, wartet noch, damit alle zugleich ankommen.
        for (const s of bots) this.rueckAb[platz(s)] = sim.takt + 1 + (gegner === 0 ? 0 : Math.floor(((lang - strecke(s)) / 5.2) * TAKT_RATE));
      }
    }
    const frei = k.stellungen[TEAM_NULLPHASE]!.filter((s) => n.sichtbar(s.flaeche, ziel.flaeche));
    // Gegen lebende Angreifer räumen erst alle gemeinsam auf. Entladen wird, wenn die Zeit drängt oder niemand mehr zu sehen ist.
    const sicher = gegner === 0 || !sim.spieler.some((x, i) => x.lebt && this.meldungen[i]!.gesehen > sim.takt - 2.5 * TAKT_RATE);
    const jetzt = rest - dauer(e) - wegZeit(e) < 4;
    for (const s of bots) {
      const g = this.gehirn(s);
      const ab = this.rueckAb[platz(s)]!;
      if (ab === 0 || sim.takt < ab) {
        const w = this.rueckwege[platz(s)]!;
        this.gehe(g, this.versetzt(w.sammel, s.nr % 5), { blicke: w.sammelBlicke, eilig: true });
      } else if (s === e && (sicher || jetzt || !this.abgestimmt || s.hand === HAND_ENTLADEN)) {
        g.gib({ art: AUFTRAG_ENTLADEN, ort: ziel, blicke: [], leiseAb: 0, eilig: true, weg: null });
      } else if (frei.length > 0) {
        const alt = frei.findIndex((x) => x === g.auftrag.ort);
        const st = alt >= 0 ? frei.splice(alt, 1)[0]! : this.naechste(frei, s);
        this.gehe(g, st, { blicke: st.blicke, eilig: true });
      } else this.gehe(g, ziel, { eilig: true });
    }
  }

  /**
   * Womit sind alle am schnellsten bereit? Abgestimmte Teams kommen ab vier Leuten von zwei Seiten zugleich,
   * sonst nimmt jeder den Weg, der ihm am nächsten liegt.
   */
  private planeRueckwege(k: KnotenWissen, bots: Spieler[], weit: Float64Array): void {
    const n = this.wissen.netz;
    const wege = k.wege[TEAM_NETZWACHT]!;
    const hin = wege.map((w) => n.entfernungen(w.sammel.flaeche, w.sammel.x, w.sammel.z));
    const strecke = (s: Spieler, w: number): number => hin[w]![n.flaecheBei(s.x, s.y, s.z)] ?? 1e9;
    const alle: number[][] = wege.map((_, i) => [i]);
    if (this.abgestimmt && bots.length >= 4) {
      for (let i = 0; i < wege.length; i++) {
        for (let j = i + 1; j < wege.length; j++) {
          const p = wege[i]!.sammel;
          const q = wege[j]!.sammel;
          if ((p.x - q.x) * (p.x - q.x) + (p.z - q.z) * (p.z - q.z) + (p.y - q.y) * (p.y - q.y) * 4 > 64) alle.push([i, j]);
        }
      }
    }
    if (!this.abgestimmt) alle.splice(0, alle.length, wege.map((_, i) => i));
    let bester = alle[0]!;
    let wert = Infinity;
    const zuteilung = (gruppe: number[]): number[] => bots.map((s) => gruppe.reduce((a, b) => (strecke(s, b) < strecke(s, a) ? b : a)));
    for (const gruppe of alle) {
      const z = zuteilung(gruppe);
      const letzter = Math.max(...bots.map((s, i) => strecke(s, z[i]!) + weit[wege[z[i]!]!.sammel.flaeche]!));
      const kleinste = Math.min(...gruppe.map((g) => z.filter((x) => x === g).length));
      // Zwei Richtungen sind viel wert, ein Einzelner auf der anderen Seite aber wenig.
      const w = letzter - (gruppe.length > 1 ? (kleinste >= 2 ? 25 : kleinste === 1 ? 5 : -1e6) : 0) + this.zufall.f() * 8;
      if (w < wert) {
        wert = w;
        bester = gruppe;
      }
    }
    this.rueckwege = this.gehirne.map(() => wege[0]!);
    const z = zuteilung(bester);
    bots.forEach((s, i) => (this.rueckwege[s.nr - this.mannschaft * 5] = wege[z[i]!]!));
  }

  // ---------------------------------------------------------------- Hilfen

  /** Weg von einer Gefahr, mindestens bis außerhalb ihrer Reichweite. */
  private weiche(sim: Simulation, s: Spieler, p: { x: number; y: number; z: number }): void {
    const g = this.gehirn(s);
    const r = sim.daten.regeln.hochRadius + 3;
    const weg = (o: { x: number; z: number }): number => (o.x - p.x) * (o.x - p.x) + (o.z - p.z) * (o.z - p.z);
    if (g.auftrag.ort !== null && g.auftrag.art === AUFTRAG_GEHEN && weg(g.auftrag.ort) > r * r) return;
    const n = this.wissen.netz;
    const weit = n.entfernungen(n.flaecheBei(s.x, s.y, s.z), s.x, s.z, 60);
    let bester = -1;
    let wert = Infinity;
    for (const f of n.flaechen) {
      if (f.geduckt || weit[f.nr] === Infinity) continue;
      const m = n.mitte(f.nr);
      if (weg(m) < r * r) continue;
      const w = weit[f.nr]! + (n.sichtbar(f.nr, n.flaecheBei(p.x, p.y, p.z)) ? 10 : 0);
      if (w < wert) {
        wert = w;
        bester = f.nr;
      }
    }
    if (bester >= 0) this.gehe(g, { ...n.mitte(bester), flaeche: bester }, { eilig: true });
  }

  private readonly orte = new Map<string, Ort>();
  /** Begehbarer Ort an einer Stelle. Gleiche Stelle ergibt dasselbe Objekt, damit Bots nicht ständig neu planen. */
  private ortBei(x: number, y: number, z: number): Ort {
    const s = `${x.toFixed(1)}|${y.toFixed(1)}|${z.toFixed(1)}`;
    let o = this.orte.get(s);
    if (o === undefined) {
      if (this.orte.size > 200) this.orte.clear();
      const f = this.wissen.netz.flaecheBei(x, y, z);
      if (f < 0) o = { ...this.wissen.start[this.team]! };
      else {
        const q = this.wissen.netz.flaechen[f]!;
        const nx = Math.max(q.x0, Math.min(q.x1, x));
        const nz = Math.max(q.z0, Math.min(q.z1, z));
        o = { x: nx, y: this.wissen.netz.hoehe(f, nx, nz), z: nz, flaeche: f };
      }
      this.orte.set(s, o);
    }
    return o;
  }

  /** Platz neben einem Sammelpunkt, damit sich nicht alle auf denselben Fleck drängen. */
  private versetzt(o: Ort, i: number): Ort {
    if (i === 0) return o;
    const w = (i / 5) * TAU;
    const q = this.ortBei(o.x + cos(w) * 1.4, o.y, o.z + sin(w) * 1.4);
    return this.wissen.standfest[q.flaeche] === 1 && Math.abs(q.y - o.y) < 0.6 ? q : o;
  }

  private readonly mengen = new Map<Weg, ReadonlySet<number>>();
  private menge(w: Weg): ReadonlySet<number> {
    let m = this.mengen.get(w);
    if (m === undefined) {
      m = new Set(w.flaechen);
      this.mengen.set(w, m);
    }
    return m;
  }

  pruefe(p: Pruefsumme): void {
    p.zahl(this.zufall.a);
    p.zahl(this.zufall.d);
    for (const g of this.gehirne) g.pruefe(p);
  }
}

/** Wofür die Waffe eines Spielers taugt: -1 für die Nähe, 1 für weite Sicht, sonst 0. */
function fernlage(sim: Simulation, s: Spieler): number {
  const k = s.prim === KEINE_WAFFE ? '' : sim.daten.waffen[s.prim]!.klasse;
  return k === 'praezision' ? 1 : k === 'flinte' ? -1 : k === 'mp' ? -0.5 : 0;
}
