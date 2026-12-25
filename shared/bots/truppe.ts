import { TAU, cos, sin } from '../mathe/mathe.ts';
import { Zufall, streuwert } from '../mathe/zufall.ts';
import type { Befehl } from '../sim/befehl.ts';
import { TAKT_RATE } from '../sim/bewegung.ts';
import { D_UEBERLADER } from '../sim/dinge.ts';
import { PH_ENDE, PH_KAUF, PH_NACHSPIEL, PH_SCHARF } from '../sim/einsatz.ts';
import type { Match } from '../sim/modi/match.ts';
import type { Pruefsumme } from '../sim/pruefsumme.ts';
import type { Simulation } from '../sim/simulation.ts';
import { HAND_ENTLADEN, TEAM_NETZWACHT, TEAM_NULLPHASE, type Spieler } from '../sim/spieler.ts';
import { kaufLinie, kaufeEin } from './einkauf.ts';
import { AUFTRAG_ANSCHLIESSEN, AUFTRAG_ENTLADEN, AUFTRAG_GEHEN, BOT_DATEN, Gehirn, leereKenntnis, type Auftrag, type Kenntnis } from './gehirn.ts';
import { kartenWissen, type KartenWissen, type Ort, type Stellung, type Weg } from './wissen.ts';

/** Takte zwischen zwei Lagebesprechungen. */
const LAGE_ABSTAND = 10;

interface Angriff {
  knoten: number;
  /** Weg je Platz im Team. */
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
  /** Verteidigung: zugeteilter Knoten je Platz. */
  private posten: number[] = [];
  private naechsteLage = 0;
  private umgezogen = 0;
  private entlader = -1;
  private flucht = false;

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
    this.naechsteLage = sim.takt;
    this.umgezogen = 0;
    this.entlader = -1;
    this.flucht = false;
    this.angriff = null;
    if (this.team === TEAM_NULLPHASE) this.planeAngriff(sim);
    else this.verteileWachen();
  }

  rundenEnde(_sim: Simulation, _sieger: number): void {}

  private planeAngriff(sim: Simulation): void {
    const knoten = this.zufall.ganz(this.wissen.knoten.length);
    const alle = this.wissen.knoten[knoten]!.wege[TEAM_NULLPHASE]!;
    const stil = this.zufall.f();
    const haupt = this.zufall.wahl(alle);
    const neben = this.zufall.wahl(alle);
    const wege: Weg[] = [];
    // Alle zusammen, in zwei Gruppen oder mit einem Einzelgänger.
    for (let i = 0; i < 5; i++) wege.push(stil < 0.4 ? haupt : stil < 0.8 ? (i < 3 ? haupt : neben) : i < 4 ? haupt : neben);
    const start = sim.takt + sim.daten.regeln.kaufphase * TAKT_RATE;
    this.angriff = { knoten, wege, sturm: false, sturmAb: 0, sturmBis: start + this.zufall.zwischen(28, 62) * TAKT_RATE, gewechselt: false };
  }

  private verteileWachen(): void {
    const x = this.zufall.f();
    const a = x < 0.42 ? 3 : x < 0.84 ? 2 : x < 0.92 ? 4 : 1;
    const plaetze = [0, 0, 0, 0, 0].map((_, i) => (i < a ? 0 : 1));
    this.posten = this.zufall.mische(plaetze);
  }

  // ---------------------------------------------------------------- Hören und melden

  /** Läuft nach jedem Takt: Was war zu hören? */
  hoere(sim: Simulation): void {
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
    const g = this.gehirne[i]!;
    g.schaue(sim, s, () => 1);
    g.denke(sim, this.wissen, s, b);
  }

  private besprich(sim: Simulation): void {
    const phase = this.match.phase;
    if (phase === PH_KAUF || phase === PH_ENDE || phase === PH_NACHSPIEL) return;
    const bots = this.leute(sim).filter((s) => s.lebt && !this.match.istMensch(s));
    if (bots.length === 0) return;
    if (this.team === TEAM_NULLPHASE) {
      if (phase === PH_SCHARF) this.deckeUeberlader(sim, bots);
      else this.greifeAn(sim, bots);
    } else if (phase === PH_SCHARF) this.erobereZurueck(sim, bots);
    else this.bewache(sim, bots);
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
      if (da === bots.length || (kontakt && da >= Math.ceil(bots.length / 2)) || sim.takt > a.sturmBis || zeit < 38) {
        a.sturm = true;
        a.sturmAb = sim.takt;
      }
    } else if (!a.gewechselt && zeit > 45 && alle.length >= 2 && alle.length <= 3 && traeger !== undefined && this.zufall.wahr(0.004)) {
      a.gewechselt = true;
      a.sturm = false;
      a.knoten = (a.knoten + 1) % this.wissen.knoten.length;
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
    let n = 0;
    for (const s of bots) {
      if (s.nr === holer) continue;
      const g = this.gehirn(s);
      const i = s.nr - this.mannschaft * 5;
      const weg = a.wege[i]!;
      if (!a.sturm) {
        this.gehe(g, this.versetzt(weg.sammel, i), { weg: this.menge(weg), leiseAb: 14 * g.stufe.geduld });
        continue;
      }
      if (s.ueberlader) {
        // Der Träger lässt den anderen etwas Vorsprung, solange die Zeit reicht.
        if (bots.length > 1 && zeit > 30 && sim.takt < a.sturmAb + 2.5 * TAKT_RATE) g.startAb = sim.takt + 12;
        const p = k.anschluesse[(this.match.runde + this.mannschaft) % k.anschluesse.length]!;
        g.gib({ art: AUFTRAG_ANSCHLIESSEN, ort: p, blicke: [], leiseAb: 0, eilig: zeit < 25, weg: this.menge(weg) });
      } else {
        const p = stellungen[(n * 2 + this.match.runde) % stellungen.length]!;
        this.gehe(g, p, { blicke: p.blicke, weg: this.menge(weg), eilig: true });
        n++;
      }
    }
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
    const zahl = this.wissen.knoten.map((_, k) => bots.filter((s) => this.posten[s.nr - this.mannschaft * 5] === k).length);
    if (sim.takt > this.umgezogen) {
      for (let k = 0; k < drohung.length; k++) {
        const anders = (k + 1) % drohung.length;
        const fehlt = drohung[k]! >= 3 || (drohung[k]! >= 1.8 && zahl[k]! < 3);
        if (!fehlt || drohung[anders]! >= drohung[k]! * 0.7) continue;
        // Einer bleibt, bis der Überlader sicher auf der anderen Seite ist.
        const kandidaten = bots.filter((s) => this.posten[s.nr - this.mannschaft * 5] === anders);
        if (kandidaten.length <= (drohung[k]! >= 3 ? 1 : 1)) continue;
        const s = this.zufall.wahl(kandidaten);
        this.posten[s.nr - this.mannschaft * 5] = k;
        this.umgezogen = sim.takt + Math.floor(1.2 * TAKT_RATE);
        break;
      }
    }
    const besetzt = new Set<Stellung>();
    for (const s of bots) {
      const g = this.gehirn(s);
      const k = this.wissen.knoten[this.posten[s.nr - this.mannschaft * 5]!]!;
      const liste = k.stellungen[TEAM_NULLPHASE]!;
      let st = liste.find((x) => x === g.auftrag.ort && !besetzt.has(x));
      if (st === undefined) {
        const frei = liste.filter((x) => !besetzt.has(x) && !this.vergeben(x, g));
        const auswahl = frei.length > 0 ? frei : liste;
        st = auswahl[Math.min(auswahl.length - 1, this.zufall.ganz(Math.min(9, auswahl.length)))]!;
      }
      besetzt.add(st);
      this.gehe(g, st, { blicke: st.blicke });
    }
  }

  private vergeben(p: Stellung, ausser: Gehirn): boolean {
    return this.gehirne.some((g) => g !== ausser && g.auftrag.ort === p);
  }

  private erobereZurueck(sim: Simulation, bots: Spieler[]): void {
    const p = this.match.scharf!;
    const r = sim.daten.regeln;
    const k = this.wissen.knoten[p.knoten]!;
    const rest = (p.bis - sim.takt) / TAKT_RATE;
    const ziel = this.ortBei(p.x, p.y, p.z);
    const weit = this.wissen.netz.entfernungen(ziel.flaeche, p.x, p.z);
    const wegZeit = (s: Spieler): number => (weit[this.wissen.netz.flaecheBei(s.x, s.y, s.z)] ?? 1e9) / 5.2;
    const brauche = (s: Spieler): number => wegZeit(s) + (s.entladezange ? r.entladenZange : r.entladen);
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
    const nah = bots.filter((s) => wegZeit(s) < 4).length;
    const eilt = rest - brauche(e) < 5;
    const los = eilt || nah >= Math.min(bots.length, 3) || gegner === 0;
    const frei = k.stellungen[TEAM_NULLPHASE]!.filter((s) => this.wissen.netz.sichtbar(s.flaeche, ziel.flaeche));
    for (const s of bots) {
      const g = this.gehirn(s);
      if (!los) {
        const w = k.wege[TEAM_NETZWACHT]![s.nr % k.wege[TEAM_NETZWACHT]!.length]!;
        this.gehe(g, this.versetzt(w.sammel, s.nr % 5), { eilig: true });
      } else if (s === e) {
        g.gib({ art: AUFTRAG_ENTLADEN, ort: ziel, blicke: [], leiseAb: 0, eilig: true, weg: null });
      } else if (frei.length > 0) {
        const alt = frei.findIndex((x) => x === g.auftrag.ort);
        const st = alt >= 0 ? frei.splice(alt, 1)[0]! : this.naechste(frei, s);
        this.gehe(g, st, { blicke: st.blicke, eilig: true });
      } else this.gehe(g, ziel, { eilig: true });
    }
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

