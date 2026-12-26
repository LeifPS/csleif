import { neueTruppen, type Truppe } from '../../bots/truppe.ts';
import { KEINE_WAFFE, waffenNr } from '../../daten/daten.ts';
import { cos, klemme, sin } from '../../mathe/mathe.ts';
import type { Leser, Schreiber } from '../../netz/puffer.ts';
import { PLATZ_NAHKAMPF, PLATZ_PRIMAER, PLATZ_SEKUNDAER, PLATZ_UEBERLADER, type Befehl } from '../befehl.ts';
import { TAKT_RATE } from '../bewegung.ts';
import { D_SCHARF, D_UEBERLADER, D_WAFFE, D_ZANGE, type Ding } from '../dinge.ts';
import { PH_ENDE, PH_KAUF, PH_NACHSPIEL, PH_RUNDE, PH_SCHARF, einsatzArt, knotenBei } from '../einsatz.ts';
import { EINSATZ_ABBRUCH, EINSATZ_ANGESCHLOSSEN, EINSATZ_ANSCHLIESSEN, EINSATZ_ENTLADEN, EINSATZ_ENTLADEN_FERTIG } from '../ereignisse.ts';
import { HG_ABLEGEN, HG_AUFHEBEN, gibWaffe, wechsle, zieheBeste, zieheWaffe } from '../handhabung.ts';
import { WARE_HELM, WARE_KAPSEL, WARE_WESTE, WARE_ZANGE, ausruestungsWert, pruefeKauf } from '../kauf.ts';
import { WAFFE_KAPSEL } from '../kapselarten.ts';
import type { Pruefsumme } from '../pruefsumme.ts';
import type { Welt } from '../../welt/welt.ts';
import type { Modus, Simulation } from '../simulation.ts';
import { AM_FUNK, FUNK_PAUSE, FUNK_WAFFE } from '../funk.ts';
import { STROM_AUS, STROM_HELL, STROM_RUHIG, STROM_UEBERLADEN, neuerStrom, type Strom } from '../stromnetz.ts';
import { HAND_ANSCHLIESSEN, HAND_BEREIT, HAND_ENTLADEN, TEAM_NETZWACHT, TEAM_NULLPHASE, kapselZahl, setzeKapselZahl, type Spieler } from '../spieler.ts';

/** Aktionen im Match. */
export const AM_KAUFEN = 10;

/** Warum eine Runde zu Ende ging. */
export const GRUND_AUS = 0;
export const GRUND_HOCH = 1;
export const GRUND_ENTLADEN = 2;
export const GRUND_ZEIT = 3;

export interface MatchOptionen {
  /** Stufe der Bots 0..3 je Mannschaft. */
  stufen: [number, number];
}

export interface RundenErgebnis {
  /** Mannschaft 0 oder 1. */
  mannschaft: number;
  /** Team, das sie in dieser Runde war. */
  team: number;
  grund: number;
}

/** Ohne Mensch an der Tastatur führen Bots die Figur. */
const KEIN_SPIELER = 255;
/** So lange kann man Abgelegtes nicht selbst wieder aufnehmen, in Takten. */
const SPERRE_EIGEN = 45;
const SPERRE_ANDERE = 12;

/**
 * Rundenbasiertes Match, 5 gegen 5. Zwei Mannschaften mit festen Plätzen (0–4 und 5–9) tauschen zur Halbzeit die Seite.
 * Phasen: Kaufen, Runde, laufender Überlader, Nachspiel, Ende.
 */
export class Match implements Modus {
  readonly id = 'match' as const;
  phase = PH_KAUF;
  /** Beginn und Ende der Phase als Takt. */
  ab = 0;
  bis = 0;
  /** Laufende Runde ab 1. */
  runde = 0;
  readonly punkte: [number, number] = [0, 0];
  /** Seite von Mannschaft 0. */
  seite0: number = TEAM_NULLPHASE;
  /** Niederlagen in Folge je Mannschaft. */
  readonly pleiten: [number, number] = [0, 0];
  readonly ergebnisse: RundenErgebnis[] = [];
  /** Wert von Geld und Ausrüstung je Mannschaft zu Beginn jeder Runde. */
  readonly geldVerlauf: [number, number][] = [];
  scharf: { x: number; y: number; z: number; ab: number; bis: number; knoten: number; ding: Ding } | null = null;
  /** Was die Lampen der Karte gerade tun. */
  readonly strom: Strom = neuerStrom();
  /** Wer in dieser Runde angeschlossen bzw. entladen hat. */
  anschliesser = -1;
  entlader = -1;
  bester = -1;
  readonly rundenAus: number[] = new Array<number>(10).fill(0);
  private readonly rundenSchadenAb: number[] = new Array<number>(10).fill(0);
  private readonly optionen: MatchOptionen;
  private truppen!: [Truppe, Truppe];
  /** Figuren, an denen gerade ein Mensch sitzt. */
  private readonly mensch: boolean[] = new Array<boolean>(10).fill(false);
  private fertigerEinsatz = 0;
  /** Ab wann jeder wieder funken darf. */
  private readonly funkAb: number[] = new Array<number>(10).fill(0);

  constructor(o?: Partial<MatchOptionen>) {
    this.optionen = { stufen: o?.stufen ?? [1, 1] };
  }

  mannschaft(s: Spieler): number {
    return s.nr < 5 ? 0 : 1;
  }

  teamVon(mannschaft: number): number {
    return mannschaft === 0 ? this.seite0 : TEAM_NULLPHASE + TEAM_NETZWACHT - this.seite0;
  }

  mannschaftVon(team: number): number {
    return team === this.seite0 ? 0 : 1;
  }

  istMensch(s: Spieler): boolean {
    return this.mensch[s.nr] === true;
  }

  beginne(sim: Simulation): void {
    this.seite0 = sim.zufall.wahr(0.5) ? TEAM_NULLPHASE : TEAM_NETZWACHT;
    for (let i = 0; i < sim.daten.regeln.jeTeam * 2; i++) sim.neuerSpieler('', true);
    for (const s of sim.spieler) s.team = this.teamVon(this.mannschaft(s));
    this.truppen = neueTruppen(sim, this, this.optionen.stufen);
    this.neueRunde(sim);
  }

  // -------------------------------------------------------------- Menschen kommen und gehen

  tritBei(sim: Simulation, name: string, wunsch: number): Spieler | null {
    const zahl = [0, 0];
    for (const s of sim.spieler) if (!s.istBot) zahl[this.mannschaft(s)]!++;
    let m = zahl[0]! <= zahl[1]! ? 0 : 1;
    if (wunsch === TEAM_NULLPHASE || wunsch === TEAM_NETZWACHT) m = this.mannschaftVon(wunsch);
    for (const seite of [m, 1 - m]) {
      const frei = sim.spieler.filter((s) => s.istBot && this.mannschaft(s) === seite);
      if (frei.length === 0) continue;
      // Lieber eine Figur, die noch steht.
      const s = frei.find((x) => x.lebt) ?? frei[0]!;
      s.name = name;
      s.istBot = false;
      this.mensch[s.nr] = true;
      return s;
    }
    return null;
  }

  verlasse(_sim: Simulation, s: Spieler): void {
    this.mensch[s.nr] = false;
  }

  kehrtZurueck(_sim: Simulation, s: Spieler): void {
    this.mensch[s.nr] = true;
  }

  steuere(sim: Simulation, s: Spieler, b: Befehl): boolean {
    if (this.istMensch(s) || !s.lebt) return false;
    this.truppen[this.mannschaft(s)]!.steuere(sim, s, b);
    return true;
  }

  // -------------------------------------------------------------- Ablauf

  private halbzeitVor(sim: Simulation, runde: number): { tausch: boolean; frisch: boolean; verlaengerung: boolean } {
    const r = sim.daten.regeln;
    if (runde === 1) return { tausch: false, frisch: true, verlaengerung: false };
    if (runde === r.halbzeit + 1) return { tausch: true, frisch: true, verlaengerung: false };
    const n = runde - 2 * r.halbzeit - 1;
    if (n < 0 || n % r.verlaengerungJeSeite !== 0) return { tausch: false, frisch: false, verlaengerung: n >= 0 };
    return { tausch: n % (2 * r.verlaengerungJeSeite) !== 0, frisch: true, verlaengerung: true };
  }

  private neueRunde(sim: Simulation): void {
    const r = sim.daten.regeln;
    this.runde++;
    const h = this.halbzeitVor(sim, this.runde);
    if (h.tausch) this.seite0 = TEAM_NULLPHASE + TEAM_NETZWACHT - this.seite0;
    if (h.frisch) {
      this.pleiten[0] = 0;
      this.pleiten[1] = 0;
    }
    this.phase = PH_KAUF;
    this.ab = sim.takt;
    this.bis = sim.takt + r.kaufphase * TAKT_RATE;
    this.scharf = null;
    this.strom.art = STROM_RUHIG;
    this.anschliesser = -1;
    this.entlader = -1;
    this.bester = -1;
    this.fertigerEinsatz = 0;
    sim.welt.kaputt.fill(0);
    sim.raeumeDinge();

    for (const team of [TEAM_NULLPHASE, TEAM_NETZWACHT]) {
      const starts = sim.zufall.mische(sim.karte.starts.filter((p) => p.team === team));
      let i = 0;
      for (const s of sim.spieler) {
        if (this.teamVon(this.mannschaft(s)) !== team) continue;
        this.ruesteAus(sim, s, team, h.frisch || !s.lebt, h.frisch);
        if (h.frisch) s.geld = h.verlaengerung ? r.geldVerlaengerung : r.geldStart;
        const p = starts[i++ % starts.length]!;
        sim.stelleAuf(s, p.pos[0], p.pos[1], p.pos[2], p.gier);
        s.laufenAb = this.bis;
        s.feuernAb = this.bis;
        s.ueberlader = false;
        this.rundenAus[s.nr] = 0;
        this.rundenSchadenAb[s.nr] = sim.statistik[s.nr]!.schaden;
        zieheBeste(s, sim.still());
      }
    }
    sim.zufall.wahl(sim.spieler.filter((s) => s.team === TEAM_NULLPHASE)).ueberlader = true;
    for (const t of this.truppen) t.rundenBeginn(sim);
  }

  /** Wer überlebt hat, behält alles und bekommt volle Magazine. Alle anderen beginnen mit der Startpistole. */
  private ruesteAus(sim: Simulation, s: Spieler, team: number, neu: boolean, frisch: boolean): void {
    s.team = team;
    if (neu) {
      this.leere(s);
      s.ruestung = 0;
      s.helm = false;
      gibWaffe(s, waffenNr(team === TEAM_NULLPHASE ? 'bel' : 'lux'), sim.daten);
    } else {
      if (s.sek === KEINE_WAFFE) gibWaffe(s, waffenNr(team === TEAM_NULLPHASE ? 'bel' : 'lux'), sim.daten);
      if (s.prim !== KEINE_WAFFE) gibWaffe(s, s.prim, sim.daten);
      gibWaffe(s, s.sek, sim.daten);
    }
    if (frisch) s.entladezange = false;
    s.hand = HAND_BEREIT;
  }

  private leere(s: Spieler): void {
    s.prim = KEINE_WAFFE;
    s.primMag = 0;
    s.primRes = 0;
    s.sek = KEINE_WAFFE;
    s.sekMag = 0;
    s.sekRes = 0;
    s.kapsel0 = 0;
    s.kapsel1 = 0;
    s.kapsel2 = 0;
    s.kapsel3 = 0;
    s.kapsel4 = 0;
    s.entladezange = false;
    s.ueberlader = false;
    s.platz = PLATZ_NAHKAMPF;
    s.vorPlatz = PLATZ_NAHKAMPF;
  }

  vorTakt(sim: Simulation): void {
    const r = sim.daten.regeln;
    if (this.phase === PH_NACHSPIEL && this.scharf !== null && this.entlader < 0 && sim.takt === this.scharf.bis) this.geheHoch(sim);
    if (sim.takt < this.bis) return;
    switch (this.phase) {
      case PH_KAUF:
        this.phase = PH_RUNDE;
        this.ab = sim.takt;
        this.bis = sim.takt + r.runde * TAKT_RATE;
        this.geldVerlauf.push([this.vermoegen(sim, 0), this.vermoegen(sim, 1)]);
        break;
      case PH_RUNDE:
        this.beendeRunde(sim, TEAM_NETZWACHT, GRUND_ZEIT);
        break;
      case PH_SCHARF:
        this.geheHoch(sim);
        break;
      case PH_NACHSPIEL:
        if (this.entschieden(sim)) {
          this.phase = PH_ENDE;
          this.ab = sim.takt;
          this.bis = sim.takt + r.matchEnde * TAKT_RATE;
          for (const s of sim.spieler) {
            s.laufenAb = 1e9;
            s.feuernAb = 1e9;
          }
        } else this.neueRunde(sim);
        break;
    }
  }

  private vermoegen(sim: Simulation, mannschaft: number): number {
    let w = 0;
    for (const s of sim.spieler) if (this.mannschaft(s) === mannschaft) w += s.geld + ausruestungsWert(s, sim.daten);
    return w;
  }

  /** Steht der Sieger fest? In der Verlängerung zählt immer ein ganzer Block mit gleich vielen Runden je Seite. */
  entschieden(sim: Simulation): boolean {
    const r = sim.daten.regeln;
    const [a, b] = this.punkte;
    const mehr = Math.max(a, b);
    if (mehr < r.siegRunden) return false;
    if (a + b <= 2 * r.halbzeit) return true;
    const block = 2 * r.verlaengerungJeSeite;
    const gespielt = ((a + b - 2 * r.halbzeit - 1) % block) + 1;
    const offen = block - gespielt;
    return Math.abs(a - b) - offen >= r.verlaengerungVorsprung;
  }

  nachTakt(sim: Simulation): void {
    this.sammleAuf(sim);
    if (this.fertigerEinsatz !== 0) {
      const art = this.fertigerEinsatz;
      this.fertigerEinsatz = 0;
      if (art === HAND_ENTLADEN && this.phase === PH_SCHARF) this.beendeRunde(sim, TEAM_NETZWACHT, GRUND_ENTLADEN);
    }
    if (this.phase === PH_RUNDE || this.phase === PH_SCHARF) {
      let null1 = 0;
      let netz = 0;
      for (const s of sim.spieler) {
        if (!s.lebt) continue;
        if (s.team === TEAM_NULLPHASE) null1++;
        else netz++;
      }
      if (netz === 0) this.beendeRunde(sim, TEAM_NULLPHASE, GRUND_AUS);
      else if (null1 === 0 && this.phase === PH_RUNDE) this.beendeRunde(sim, TEAM_NETZWACHT, GRUND_AUS);
    }
    for (const t of this.truppen) t.hoere(sim);
  }

  private geheHoch(sim: Simulation): void {
    const p = this.scharf!;
    const r = sim.daten.regeln;
    this.strom.art = STROM_AUS;
    this.strom.ab = sim.takt;
    sim.entferneDing(p.ding);
    sim.melde({ art: 'hoch', x: p.x, y: p.y, z: p.z });
    if (this.phase === PH_SCHARF) this.beendeRunde(sim, TEAM_NULLPHASE, GRUND_HOCH);
    this.scharf = null;
    for (const s of sim.spieler) {
      if (!s.lebt) continue;
      const dx = s.x - p.x;
      const dy = (s.y - p.y) * 1.6;
      const dz = s.z - p.z;
      const rest = 1 - Math.sqrt(dx * dx + dy * dy + dz * dz) / r.hochRadius;
      if (rest <= 0) continue;
      const roh = r.hochSchaden * rest * Math.sqrt(rest);
      sim.verletze(s, null, Math.floor(s.ruestung > 0 ? roh * 0.7 : roh), 0, 1, -1, s.x, s.y + 1, s.z, false);
    }
  }

  private beendeRunde(sim: Simulation, team: number, grund: number): void {
    const r = sim.daten.regeln;
    const sieger = this.mannschaftVon(team);
    this.punkte[sieger]!++;
    this.pleiten[sieger] = 0;
    this.pleiten[1 - sieger]!++;
    this.ergebnisse.push({ mannschaft: sieger, team, grund });
    const trost = Math.min(r.geldNiederlageMax, r.geldNiederlage + r.geldNiederlageMehr * (this.pleiten[1 - sieger]! - 1));
    for (const s of sim.spieler) this.gibGeld(sim, s, s.team === team ? r.geldSieg : trost);
    this.bester = this.waehleBesten(sim, team, grund);
    this.phase = PH_NACHSPIEL;
    this.ab = sim.takt;
    this.bis = sim.takt + r.nachspiel * TAKT_RATE;
    for (const t of this.truppen) t.rundenEnde(sim, team);
  }

  private waehleBesten(sim: Simulation, team: number, grund: number): number {
    if (grund === GRUND_ENTLADEN) return this.entlader;
    if (grund === GRUND_HOCH && this.anschliesser >= 0) return this.anschliesser;
    let bester = -1;
    let wert = -1;
    for (const s of sim.spieler) {
      if (s.team !== team) continue;
      const w = this.rundenAus[s.nr]! * 1000 + this.rundenSchaden(sim, s.nr);
      if (w > wert) {
        wert = w;
        bester = s.nr;
      }
    }
    return bester;
  }

  rundenSchaden(sim: Simulation, nr: number): number {
    return sim.statistik[nr]!.schaden - this.rundenSchadenAb[nr]!;
  }

  private gibGeld(sim: Simulation, s: Spieler, betrag: number): void {
    s.geld = klemme(s.geld + betrag, 0, sim.daten.regeln.geldMax);
  }

  beiAus(sim: Simulation, opfer: Spieler, taeter: Spieler | null, waffe: number): void {
    if (opfer.hand === HAND_ANSCHLIESSEN || opfer.hand === HAND_ENTLADEN) this.einsatzEnde(sim, opfer, opfer.hand, false);
    opfer.hand = HAND_BEREIT;
    // Hauptwaffe (sonst Pistole), Zange und Überlader bleiben liegen, der Rest ist verloren.
    if (opfer.prim !== KEINE_WAFFE) this.wirf(sim, opfer, D_WAFFE, opfer.prim, opfer.primMag, opfer.primRes, 1.4);
    else if (opfer.sek !== KEINE_WAFFE) this.wirf(sim, opfer, D_WAFFE, opfer.sek, opfer.sekMag, opfer.sekRes, 1.4);
    if (opfer.entladezange) this.wirf(sim, opfer, D_ZANGE, 0, 0, 0, 1.1);
    if (opfer.ueberlader) this.wirf(sim, opfer, D_UEBERLADER, 0, 0, 0, 0.8);
    this.leere(opfer);
    if (taeter === null || taeter.team === opfer.team) return;
    this.rundenAus[taeter.nr]!++;
    if (waffe >= WAFFE_KAPSEL) this.gibGeld(sim, taeter, sim.daten.kapseln.arten[waffe - WAFFE_KAPSEL]!.abschussGeld);
    else if (waffe >= 0) this.gibGeld(sim, taeter, sim.daten.waffen[waffe]!.abschussGeld);
  }

  // -------------------------------------------------------------- Überlader

  einsatz(sim: Simulation, s: Spieler): number {
    return einsatzArt(sim.karte, this, s, sim.daten.regeln.entladenReichweite);
  }

  einsatzBeginn(sim: Simulation, s: Spieler, art: number): void {
    sim.melde({ art: 'einsatz', nr: s.nr, was: art === HAND_ANSCHLIESSEN ? EINSATZ_ANSCHLIESSEN : EINSATZ_ENTLADEN, x: s.x, y: s.y, z: s.z });
  }

  einsatzEnde(sim: Simulation, s: Spieler, art: number, geschafft: boolean): void {
    if (!geschafft) {
      sim.melde({ art: 'einsatz', nr: s.nr, was: EINSATZ_ABBRUCH, x: s.x, y: s.y, z: s.z });
      return;
    }
    const r = sim.daten.regeln;
    if (art === HAND_ANSCHLIESSEN) {
      if (this.phase !== PH_RUNDE) return;
      const x = Math.fround(s.x - sin(s.gier) * 0.45);
      const z = Math.fround(s.z - cos(s.gier) * 0.45);
      const ding = sim.neuesDing({ art: D_SCHARF, wert: 0, mag: 0, res: 0, von: s.nr, x: s.x, y: Math.fround(s.y + 0.3), z: s.z, vx: 0, vy: 0, vz: 0, gier: s.gier });
      // Steht der Knoten dicht vor einer Wand, liegt der Überlader zu Füßen, sonst eine Armlänge weiter.
      if (sim.welt.streckeFrei(s.x, s.y + 0.4, s.z, x, s.y + 0.4, z, 1)) {
        ding.x = x;
        ding.z = z;
      }
      const k = knotenBei(sim.karte, s.x, s.y, s.z);
      this.scharf = { x: ding.x, y: s.y, z: ding.z, ab: sim.takt, bis: sim.takt + r.countdown * TAKT_RATE, knoten: k === null ? 0 : sim.karte.knoten.indexOf(k), ding };
      Object.assign(this.strom, { art: STROM_UEBERLADEN, x: this.scharf.x, y: this.scharf.y, z: this.scharf.z, ab: this.scharf.ab, bis: this.scharf.bis });
      this.phase = PH_SCHARF;
      this.ab = this.scharf.ab;
      this.bis = this.scharf.bis;
      this.anschliesser = s.nr;
      this.gibGeld(sim, s, r.geldAnschliessen);
      sim.melde({ art: 'einsatz', nr: s.nr, was: EINSATZ_ANGESCHLOSSEN, x: s.x, y: s.y, z: s.z });
    } else {
      if (this.phase !== PH_SCHARF || this.entlader >= 0) return;
      this.entlader = s.nr;
      this.strom.art = STROM_HELL;
      this.strom.ab = sim.takt;
      this.gibGeld(sim, s, r.geldEntladen);
      sim.melde({ art: 'einsatz', nr: s.nr, was: EINSATZ_ENTLADEN_FERTIG, x: s.x, y: s.y, z: s.z });
      this.fertigerEinsatz = HAND_ENTLADEN;
    }
  }

  // -------------------------------------------------------------- Dinge

  private wirf(sim: Simulation, s: Spieler, art: number, wert: number, mag: number, res: number, tempo: number): void {
    const streu = sim.zufall.zwischen(-0.5, 0.5);
    const hoch = s.lebt ? 1.35 : 0.9;
    sim.neuesDing({
      art,
      wert,
      mag,
      res,
      von: s.nr,
      x: s.x,
      y: Math.fround(s.y + hoch),
      z: s.z,
      vx: Math.fround(s.vx * 0.6 - sin(s.gier + (s.lebt ? 0 : streu)) * tempo),
      vy: s.lebt ? 1.6 : 1.1,
      vz: Math.fround(s.vz * 0.6 - cos(s.gier + (s.lebt ? 0 : streu)) * tempo),
      gier: Math.fround(s.gier + streu),
    });
  }

  ablegen(sim: Simulation, s: Spieler, platz: number, waffe: number, mag: number, res: number): void {
    if (platz === PLATZ_UEBERLADER) this.wirf(sim, s, D_UEBERLADER, 0, 0, 0, 4.2);
    else this.wirf(sim, s, D_WAFFE, waffe, mag, res, 4.2);
    this.hoerbar(sim, s, HG_ABLEGEN, waffe);
  }

  private hoerbar(sim: Simulation, s: Spieler, was: number, waffe: number): void {
    sim.melde({ art: 'hand', nr: s.nr, x: s.x, y: s.y + 1, z: s.z, was, waffe });
  }

  /** Nimmt eine Waffe vom Boden. Der Platz muss frei sein. */
  private nimmWaffe(sim: Simulation, s: Spieler, d: Ding): void {
    const w = sim.daten.waffen[d.wert]!;
    const platz = w.platz === 'primaer' ? PLATZ_PRIMAER : PLATZ_SEKUNDAER;
    if (platz === PLATZ_PRIMAER) {
      s.prim = d.wert;
      s.primMag = d.mag;
      s.primRes = d.res;
      s.primSperre = 0;
    } else {
      s.sek = d.wert;
      s.sekMag = d.mag;
      s.sekRes = d.res;
    }
    sim.entferneDing(d);
    this.hoerbar(sim, s, HG_AUFHEBEN, d.wert);
    if (platz < s.platz && s.platz !== PLATZ_UEBERLADER && s.hand === HAND_BEREIT) wechsle(s, platz, sim.still());
  }

  /** Aufheben im Vorbeigehen, wenn der Platz dafür frei ist. */
  private sammleAuf(sim: Simulation): void {
    if (sim.dinge.length === 0 || this.phase === PH_ENDE) return;
    const weit = sim.daten.regeln.aufhebenWeite;
    for (const s of sim.spieler) {
      if (!s.lebt) continue;
      for (const d of [...sim.dinge]) {
        if (d.art > D_UEBERLADER || sim.takt < d.ab + (d.von === s.nr ? SPERRE_EIGEN : SPERRE_ANDERE)) continue;
        const dy = d.y - s.y;
        if ((d.x - s.x) * (d.x - s.x) + (d.z - s.z) * (d.z - s.z) > weit * weit || dy < -0.6 || dy > 1.6) continue;
        if (d.art === D_WAFFE) {
          const prim = sim.daten.waffen[d.wert]!.platz === 'primaer';
          if ((prim ? s.prim : s.sek) === KEINE_WAFFE) this.nimmWaffe(sim, s, d);
        } else if (d.art === D_ZANGE) {
          if (s.team !== TEAM_NETZWACHT || s.entladezange) continue;
          s.entladezange = true;
          sim.entferneDing(d);
          this.hoerbar(sim, s, HG_AUFHEBEN, 0);
        } else if (s.team === TEAM_NULLPHASE) {
          s.ueberlader = true;
          sim.entferneDing(d);
          this.hoerbar(sim, s, HG_AUFHEBEN, 0);
        }
      }
    }
  }

  /** Benutzen-Taste: die Waffe am Boden gegen die eigene tauschen. */
  benutzen(sim: Simulation, s: Spieler): void {
    if (this.phase === PH_ENDE) return;
    const beste = waffeImBlick(sim.dinge, sim.welt, sim.daten.regeln.tauschenWeite, s);
    if (beste === null) return;
    this.gibHer(sim, s, sim.daten.waffen[beste.wert]!.platz === 'primaer');
    this.nimmWaffe(sim, s, beste);
    zieheWaffe(s, sim.still());
  }

  /** Legt die bisherige Waffe eines Platzes vor die Füße. */
  private gibHer(sim: Simulation, s: Spieler, prim: boolean): void {
    const alt = prim ? s.prim : s.sek;
    if (alt === KEINE_WAFFE) return;
    this.wirf(sim, s, D_WAFFE, alt, prim ? s.primMag : s.sekMag, prim ? s.primRes : s.sekRes, 1.5);
    if (prim) s.prim = KEINE_WAFFE;
    else s.sek = KEINE_WAFFE;
  }

  // -------------------------------------------------------------- Kaufen

  /** Darf gerade eingekauft werden? In der Kaufphase und kurz danach, solange man in der eigenen Kaufzone steht. */
  darfKaufen(sim: Simulation, s: Spieler): boolean {
    if (!s.lebt) return false;
    if (this.phase !== PH_KAUF && !(this.phase === PH_RUNDE && sim.takt < this.ab + sim.daten.regeln.kaufenNach * TAKT_RATE)) return false;
    return inKaufzone(sim, s);
  }

  /** `a` ist die Ware, `b` der Platz des beschenkten Mitspielers + 1 oder 0 für sich selbst. */
  aktion(sim: Simulation, s: Spieler, art: number, a: number, b: number): void {
    if (art === AM_KAUFEN) this.kaufe(sim, s, a, b === 0 ? s : sim.spieler[b - 1]);
    else if (art === AM_FUNK) this.funke(sim, s, a);
  }

  /** Funkspruch eines Menschen. Wer ausgeschaltet ist, schweigt: Er sähe sonst mehr, als er wissen darf. */
  private funke(sim: Simulation, s: Spieler, was: number): void {
    if (!s.lebt || was > FUNK_WAFFE || this.phase === PH_ENDE || sim.takt < this.funkAb[s.nr]!) return;
    this.funkAb[s.nr] = sim.takt + FUNK_PAUSE;
    sim.melde({ art: 'funk', nr: s.nr, was, wert: 0 });
    this.truppen[this.mannschaft(s)]!.funk(sim, s, was);
  }

  kaufe(sim: Simulation, s: Spieler, ware: number, fuer: Spieler | undefined): boolean {
    if (fuer === undefined || fuer.team !== s.team || !this.darfKaufen(sim, s) || !fuer.lebt) return false;
    // Verschenken kann man nur Waffen.
    if (fuer !== s && (ware >= WARE_WESTE || !this.darfKaufen(sim, fuer))) return false;
    const angebot = pruefeKauf(fuer, s.geld, ware, sim.daten);
    if (angebot.grund !== 'ok') return false;
    s.geld -= angebot.preis;
    if (ware < WARE_WESTE) {
      const prim = sim.daten.waffen[ware]!.platz === 'primaer';
      this.gibHer(sim, fuer, prim);
      gibWaffe(fuer, ware, sim.daten);
      const platz = prim ? PLATZ_PRIMAER : PLATZ_SEKUNDAER;
      if (fuer.platz !== platz) {
        fuer.vorPlatz = fuer.platz;
        fuer.platz = platz;
      }
      zieheWaffe(fuer, sim.still());
      this.hoerbar(sim, fuer, HG_AUFHEBEN, ware);
    } else if (ware === WARE_WESTE) {
      s.ruestung = sim.daten.treffer.ruestungMax;
    } else if (ware === WARE_HELM) {
      s.ruestung = sim.daten.treffer.ruestungMax;
      s.helm = true;
    } else if (ware === WARE_ZANGE) {
      s.entladezange = true;
    } else if (ware >= WARE_KAPSEL) {
      setzeKapselZahl(s, ware - WARE_KAPSEL, kapselZahl(s, ware - WARE_KAPSEL) + 1);
    }
    return true;
  }

  // -------------------------------------------------------------- Stand

  schreibeStand(sim: Simulation, w: Schreiber, betrachter: Spieler): void {
    w.u8(this.phase);
    w.u32(this.ab);
    w.u32(this.bis);
    w.u8(this.runde);
    w.u8(this.punkte[0]);
    w.u8(this.punkte[1]);
    w.u8(this.seite0);
    w.u8(this.bester < 0 ? KEIN_SPIELER : this.bester);
    w.u8(this.anschliesser < 0 ? KEIN_SPIELER : this.anschliesser);
    w.u8(this.entlader < 0 ? KEIN_SPIELER : this.entlader);
    w.u8(this.ergebnisse.length);
    for (const e of this.ergebnisse) w.u8(e.mannschaft | (e.team << 1) | (e.grund << 3));
    w.wahr(this.scharf !== null);
    if (this.scharf !== null) {
      w.f32(this.scharf.x);
      w.f32(this.scharf.y);
      w.f32(this.scharf.z);
      w.u32(this.scharf.ab);
      w.u32(this.scharf.bis);
      w.u8(this.scharf.knoten);
    }
    w.u8(this.strom.art);
    if (this.strom.art !== STROM_RUHIG) {
      w.f32(this.strom.x);
      w.f32(this.strom.y);
      w.f32(this.strom.z);
      w.u32(this.strom.ab);
      w.u32(this.strom.bis);
    }
    const alles = this.phase === PH_ENDE;
    w.u8(sim.spieler.length);
    for (const s of sim.spieler) {
      const st = sim.statistik[s.nr]!;
      const offen = alles || s.team === betrachter.team;
      w.u8((s.lebt ? 1 : 0) | (offen ? 2 : 0) | (offen && s.ueberlader ? 4 : 0) | (offen && s.entladezange ? 8 : 0) | (offen && s.helm ? 16 : 0));
      w.u8(klemme(st.aus, 0, 255));
      w.u8(klemme(st.tode, 0, 255));
      w.u8(klemme(st.hilfen, 0, 255));
      w.u16(klemme(st.schaden, 0, 0xffff));
      w.u8(this.rundenAus[s.nr]!);
      if (offen) {
        w.u16(s.geld);
        w.u8(s.prim);
        w.u8(s.sek);
        w.u8(s.ruestung);
        w.u8(s.lp);
      }
      if (alles) {
        w.u16(klemme(st.schuesse, 0, 0xffff));
        w.u16(klemme(st.treffer, 0, 0xffff));
        w.u16(klemme(st.kopftreffer, 0, 0xffff));
      }
    }
    if (alles) {
      w.u8(this.geldVerlauf.length);
      for (const [a, b] of this.geldVerlauf) {
        w.u32(a);
        w.u32(b);
      }
    }
  }

  pruefe(p: Pruefsumme): void {
    for (const x of [this.phase, this.ab, this.bis, this.runde, ...this.punkte, this.seite0, ...this.pleiten, this.anschliesser, this.entlader, this.bester, ...this.rundenAus]) p.zahl(x);
    for (const x of [this.strom.art, this.strom.ab]) p.zahl(x);
    if (this.scharf !== null) for (const x of [this.scharf.x, this.scharf.y, this.scharf.z, this.scharf.bis]) p.zahl(x);
    for (const m of this.mensch) p.wahr(m);
    for (const t of this.truppen) t.pruefe(p);
  }
}

/** Die Waffe am Boden, auf die jemand gerade schaut, oder null. Raum und Anzeige fragen dieselbe Stelle. */
export function waffeImBlick(dinge: Iterable<Ding>, welt: Welt, weit: number, s: Pick<Spieler, 'x' | 'y' | 'z' | 'gier' | 'neigung'>): Ding | null {
  let beste: Ding | null = null;
  let wert = 0.35;
  const vx = -sin(s.gier) * cos(s.neigung);
  const vy = sin(s.neigung);
  const vz = -cos(s.gier) * cos(s.neigung);
  const auge = s.y + 1.5;
  for (const d of dinge) {
    if (d.art !== D_WAFFE) continue;
    const dx = d.x - s.x;
    const dy = d.y + 0.1 - auge;
    const dz = d.z - s.z;
    if (dx * dx + dz * dz > weit * weit || dy > 0.6 || dy < -2.4) continue;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const passt = l < 0.3 ? 1 : (dx * vx + dy * vy + dz * vz) / l;
    if (passt <= wert || !welt.streckeFrei(s.x, auge, s.z, d.x, d.y + 0.15, d.z, 1)) continue;
    wert = passt;
    beste = d;
  }
  return beste;
}

export function inKaufzone(sim: Pick<Simulation, 'karte'>, s: Pick<Spieler, 'team' | 'x' | 'y' | 'z'>): boolean {
  return sim.karte.kaufzonen.some((z) => z.team === s.team && s.x >= z.min[0] && s.x <= z.max[0] && s.z >= z.min[2] && s.z <= z.max[2] && s.y >= z.min[1] - 0.5 && s.y <= z.max[1]);
}

// ---------------------------------------------------------------- Lesen im Client

export interface MatchSpieler {
  nr: number;
  lebt: boolean;
  /** Sind Geld und Ausrüstung bekannt? Nur beim eigenen Team, am Ende bei allen. */
  offen: boolean;
  ueberlader: boolean;
  entladezange: boolean;
  helm: boolean;
  aus: number;
  tode: number;
  hilfen: number;
  schaden: number;
  rundenAus: number;
  geld: number;
  prim: number;
  sek: number;
  ruestung: number;
  lp: number;
  schuesse: number;
  treffer: number;
  kopftreffer: number;
}

export interface MatchStand {
  phase: number;
  ab: number;
  bis: number;
  runde: number;
  punkte: [number, number];
  seite0: number;
  /** Platznummern oder -1. */
  bester: number;
  anschliesser: number;
  entlader: number;
  ergebnisse: RundenErgebnis[];
  scharf: { x: number; y: number; z: number; ab: number; bis: number; knoten: number } | null;
  strom: Strom;
  spieler: MatchSpieler[];
  geldVerlauf: [number, number][];
}

export function liesMatch(r: Leser): MatchStand {
  const nr = (): number => {
    const n = r.u8();
    return n === KEIN_SPIELER ? -1 : n;
  };
  const phase = r.u8();
  const ab = r.u32();
  const bis = r.u32();
  const runde = r.u8();
  const punkte: [number, number] = [r.u8(), r.u8()];
  const seite0 = r.u8();
  const bester = nr();
  const anschliesser = nr();
  const entlader = nr();
  const ergebnisse: RundenErgebnis[] = [];
  for (let n = r.u8(); n > 0; n--) {
    const e = r.u8();
    ergebnisse.push({ mannschaft: e & 1, team: (e >> 1) & 3, grund: e >> 3 });
  }
  const scharf = r.wahr() ? { x: r.f32(), y: r.f32(), z: r.f32(), ab: r.u32(), bis: r.u32(), knoten: r.u8() } : null;
  const strom = neuerStrom();
  strom.art = r.u8();
  if (strom.art !== STROM_RUHIG) Object.assign(strom, { x: r.f32(), y: r.f32(), z: r.f32(), ab: r.u32(), bis: r.u32() });
  const alles = phase === PH_ENDE;
  const spieler: MatchSpieler[] = [];
  const anzahl = r.u8();
  for (let i = 0; i < anzahl; i++) {
    const m = r.u8();
    const offen = (m & 2) !== 0;
    const s: MatchSpieler = {
      nr: i,
      lebt: (m & 1) !== 0,
      offen,
      ueberlader: (m & 4) !== 0,
      entladezange: (m & 8) !== 0,
      helm: (m & 16) !== 0,
      aus: r.u8(),
      tode: r.u8(),
      hilfen: r.u8(),
      schaden: r.u16(),
      rundenAus: r.u8(),
      geld: offen ? r.u16() : 0,
      prim: offen ? r.u8() : KEINE_WAFFE,
      sek: offen ? r.u8() : KEINE_WAFFE,
      ruestung: offen ? r.u8() : 0,
      lp: offen ? r.u8() : 0,
      schuesse: alles ? r.u16() : 0,
      treffer: alles ? r.u16() : 0,
      kopftreffer: alles ? r.u16() : 0,
    };
    spieler.push(s);
  }
  const geldVerlauf: [number, number][] = [];
  if (alles) for (let n = r.u8(); n > 0; n--) geldVerlauf.push([r.u32(), r.u32()]);
  return { phase, ab, bis, runde, punkte, seite0, bester, anschliesser, entlader, ergebnisse, scharf, strom, spieler, geldVerlauf };
}
