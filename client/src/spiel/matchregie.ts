import type { Knoten } from '../../../shared/karten/karte.ts';
import type { Klient } from '../../../shared/netz/klient.ts';
import { TAKT_RATE } from '../../../shared/sim/bewegung.ts';
import { PH_ENDE, PH_KAUF, PH_NACHSPIEL, PH_RUNDE, PH_SCHARF, einsatzArt } from '../../../shared/sim/einsatz.ts';
import { WARE_WESTE, darfSeite, pruefeKauf } from '../../../shared/sim/kauf.ts';
import { AM_KAUFEN, GRUND_AUS, GRUND_ENTLADEN, GRUND_HOCH, GRUND_ZEIT, inKaufzone, waffeImBlick, type MatchStand } from '../../../shared/sim/modi/match.ts';
import { HAND_ANSCHLIESSEN, HAND_ENTLADEN, TEAM_NETZWACHT, TEAM_NULLPHASE } from '../../../shared/sim/spieler.ts';
import { STROM_RUHIG, STROM_UEBERLADEN, lampenLeistung, pulsStand } from '../../../shared/sim/stromnetz.ts';
import { KEINE_WAFFE } from '../../../shared/daten/daten.ts';
import type { Lichtanlage } from '../bild/lichtanlage.ts';
import { einstellungen } from '../einstellungen.ts';
import { setzeEinsatz } from '../oberflaeche/match.tsx';
import * as ui from '../oberflaeche/zustand.ts';

export const TEAM_NAMEN: Record<number, string> = { [TEAM_NULLPHASE]: 'Nullphase', [TEAM_NETZWACHT]: 'Netzwacht' };

const m = ui.match;

/** Was das Match auslöst und nicht nur anzeigt. */
export interface MatchFolgen {
  /** Ein Schlag des Überladers. */
  puls(ort: readonly [number, number, number], tempo: number): void;
  phase(neu: number, stand: MatchStand): void;
}

/** Übersetzt den Stand des Matches in Anzeige, Lampen und Meldungen. */
export class MatchRegie {
  private readonly k: Klient;
  private readonly folgen: MatchFolgen;
  private alterStand: MatchStand | null = null;
  private runde = -1;
  private phase = -1;
  private team = 0;
  private geld = -1;
  private puls = 0;
  private bereichAb = 0;
  /** Einkäufe der laufenden und der letzten Runde mit Einkauf. */
  private einkauf: { runde: number; waren: number[] } = { runde: 0, waren: [] };
  private davor: number[] = [];

  constructor(k: Klient, folgen: MatchFolgen) {
    this.k = k;
    this.folgen = folgen;
  }

  private get stand(): MatchStand | null {
    return this.k.stand?.modus === 'match' ? this.k.stand : null;
  }

  bild(jetzt: number, dt: number, licht: Lichtanlage): void {
    const st = this.stand;
    if (st === null) return;
    const k = this.k;
    const ich = k.ich;
    const takt = k.befehlsTakt(jetzt);
    this.lampen(st, k.anzeigeTakt(jetzt), dt, licht);

    if (st !== this.alterStand) {
      this.alterStand = st;
      this.uebertrage(st);
    }
    m.an.value = true;
    m.sekunden.value = Math.max(0, Math.ceil((st.bis - takt) / TAKT_RATE));
    m.zange.value = ich.entladezange;

    if (this.geld !== ich.geld) {
      if (this.geld >= 0) m.geldAenderung.value = { id: ui.neueId(), betrag: ich.geld - this.geld };
      this.geld = ich.geld;
      m.geld.value = ich.geld;
    }

    const ende = st.phase === PH_KAUF ? st.bis + k.daten.regeln.kaufenNach * TAKT_RATE : st.phase === PH_RUNDE ? st.ab + k.daten.regeln.kaufenNach * TAKT_RATE : 0;
    const darf = ich.lebt && takt < ende && inKaufzone({ karte: k.karte! }, ich);
    m.darfKaufen.value = darf;
    m.kaufSekunden.value = darf ? Math.max(0, Math.ceil((ende - takt) / TAKT_RATE)) : 0;
    if (!darf && ui.kaufOffen.peek()) ui.kaufOffen.value = false;

    if (jetzt > this.bereichAb) {
      this.bereichAb = jetzt + 200;
      m.bereich.value = k.karte!.zonen.find((z) => ich.x >= z.min[0] && ich.x <= z.max[0] && ich.z >= z.min[2] && ich.z <= z.max[2] && ich.y >= z.min[1] - 0.2 && ich.y <= z.max[1])?.name ?? m.bereich.peek();
      this.tipp(st, darf);
    }

    const im = ich.lebt && (ich.hand === HAND_ANSCHLIESSEN || ich.hand === HAND_ENTLADEN);
    m.einsatz.value = im ? (ich.hand === HAND_ANSCHLIESSEN ? 'anschliessen' : 'entladen') : null;
    if (im) setzeEinsatz(Math.max(0, Math.min(1, (takt - ich.handAb) / Math.max(1, ich.handBis - ich.handAb))));

    if (st.phase === PH_SCHARF && st.scharf !== null && st.strom.art === STROM_UEBERLADEN) {
      const n = Math.floor(pulsStand(st.strom, takt));
      if (n > this.puls) {
        const t = (takt - st.scharf.ab) / (st.scharf.bis - st.scharf.ab);
        this.folgen.puls([st.scharf.x, st.scharf.y, st.scharf.z], t);
        m.puls.value = n;
      }
      this.puls = n;
    } else this.puls = 0;
  }

  /** Setzt jede Lampe auf das, was Raum und Bots gerade auch annehmen. */
  private lampen(st: MatchStand, takt: number, dt: number, licht: Lichtanlage): void {
    const lampen = this.k.karte!.lampen;
    const s = st.strom;
    const mild = einstellungen.peek().flackernMildern && s.art === STROM_UEBERLADEN ? 0.3 : 1;
    const zurueck = 1 - Math.exp(-dt * 7);
    for (let i = 0; i < lampen.length; i++) {
      const alt = licht.zustand[i]!;
      // Zur neuen Runde fährt das Licht weich wieder hoch.
      if (s.art === STROM_RUHIG) licht.zustand[i] = Math.abs(1 - alt) < 0.004 ? 1 : alt + (1 - alt) * zurueck;
      else licht.zustand[i] = 1 + (lampenLeistung(s, takt, i, lampen[i]!) - 1) * mild;
    }
  }

  private uebertrage(st: MatchStand): void {
    const k = this.k;
    const nr = k.willkommen!.nr;
    const meine = nr < 5 ? 0 : 1;
    const team = k.ich.team;
    m.phase.value = st.phase;
    m.runde.value = st.runde;
    m.team.value = team;
    m.punkte.value = [st.punkte[meine]!, st.punkte[1 - meine]!];
    m.scharf.value = st.phase === PH_SCHARF && st.scharf !== null ? k.karte!.knoten[st.scharf.knoten]!.id : null;
    m.verlauf.value = st.ergebnisse.map((e) => ({ gewonnen: e.mannschaft === meine, team: e.team, grund: e.grund }));
    m.geldVerlauf.value = st.geldVerlauf.map((g) => ({ eigen: g[meine]!, gegner: g[1 - meine]! }));
    m.zeilen.value = st.spieler.map((s) => {
      const p = k.mitspieler.find((x) => x.nr === s.nr);
      return { ...s, name: p?.name ?? '', team: p?.team ?? 0, istBot: p?.istBot ?? true, ich: s.nr === nr, verbunden: p?.verbunden ?? true, ping: p?.ping ?? 0 };
    });

    if (st.runde !== this.runde || st.phase !== this.phase) {
      const neueRunde = st.runde !== this.runde;
      const erste = this.phase < 0;
      this.phase = st.phase;
      this.runde = st.runde;
      if (neueRunde && st.phase === PH_KAUF) this.rundenBeginn(st, team, erste);
      else if (st.phase === PH_SCHARF) this.melde({ art: 'ueberlader', team: TEAM_NULLPHASE, titel: 'Der Überlader läuft', text: this.knotenText(k.karte!.knoten[st.scharf?.knoten ?? 0]), bester: null }, 3500);
      else if (st.phase === PH_NACHSPIEL) this.rundenEnde(st, meine);
      this.team = team;
      this.folgen.phase(st.phase, st);
    }
  }

  private knotenText(n: Knoten | undefined): string {
    return n === undefined ? '' : `Knoten ${n.id}, ${n.name}`;
  }

  private rundenBeginn(st: MatchStand, team: number, erste: boolean): void {
    const tausch = !erste && this.team !== 0 && this.team !== team;
    const ich = st.spieler[this.k.willkommen!.nr];
    const auftrag =
      team === TEAM_NULLPHASE
        ? ich?.ueberlader === true
          ? 'Du trägst den Überlader. Schließ ihn an Knoten A oder B an.'
          : 'Bringt den Überlader zu Knoten A oder B.'
        : 'Haltet die Knoten A und B.';
    const r = this.k.daten.regeln;
    const matchball = Math.max(st.punkte[0], st.punkte[1]) === r.siegRunden - 1 && st.runde <= 2 * r.halbzeit;
    const titel = tausch ? 'Seitenwechsel' : matchball ? 'Entscheidende Runde' : `Runde ${st.runde}`;
    this.melde({ art: 'runde', team, titel, text: tausch || erste ? `Du spielst ${TEAM_NAMEN[team]}. ${auftrag}` : auftrag, bester: null }, tausch || erste ? 6000 : 4200);
  }

  private rundenEnde(st: MatchStand, meine: number): void {
    const e = st.ergebnisse[st.ergebnisse.length - 1];
    if (e === undefined) return;
    const gewonnen = e.mannschaft === meine;
    const text: Record<number, string> = {
      [GRUND_AUS]: gewonnen ? 'Alle Gegner sind ausgeschaltet.' : 'Dein Team ist ausgeschaltet.',
      [GRUND_HOCH]: 'Der Überlader ist hochgegangen.',
      [GRUND_ENTLADEN]: 'Der Überlader ist entladen.',
      [GRUND_ZEIT]: 'Die Zeit ist abgelaufen.',
    };
    const b = st.bester < 0 ? undefined : m.zeilen.peek()[st.bester];
    const aus = st.bester < 0 ? 0 : st.spieler[st.bester]!.rundenAus;
    const tat = st.bester === st.entlader ? 'hat den Überlader entladen' : e.grund === GRUND_HOCH && st.bester === st.anschliesser ? 'hat den Überlader angeschlossen' : aus > 0 ? `hat ${aus} ausgeschaltet` : 'hat den meisten Schaden gemacht';
    this.melde({ art: 'ende', team: e.team, titel: `${TEAM_NAMEN[e.team]} gewinnt die Runde`, text: text[e.grund] ?? '', bester: b === undefined ? null : { name: b.ich ? 'Du' : b.name, team: b.team, text: b.ich ? tat.replace('hat', 'hast') : tat } }, 5600);
  }

  private melde(a: Omit<ui.Ansage, 'id'>, dauer: number): void {
    const id = ui.neueId();
    m.ansage.value = { ...a, id };
    setTimeout(() => {
      if (m.ansage.peek()?.id === id) m.ansage.value = null;
    }, dauer);
  }

  /** Hinweis auf das, was die Benutzen-Taste gerade tun würde. */
  private tipp(st: MatchStand, darfKaufen: boolean): void {
    const k = this.k;
    const s = k.ich;
    let t: ui.Tipp | null = null;
    if (s.lebt && st.phase !== PH_ENDE) {
      const was = einsatzArt(k.karte!, st, s, k.daten.regeln.entladenReichweite);
      if (was === HAND_ANSCHLIESSEN) t = { aktion: 'benutzen', text: 'halten und Überlader anschließen' };
      else if (was === HAND_ENTLADEN) t = { aktion: 'benutzen', text: 'halten und Überlader entladen' };
      else {
        const dinge = [...k.dinge.values()].map((g) => g.d);
        const d = dinge.length === 0 ? null : waffeImBlick(dinge, k.welt!, k.daten.regeln.tauschenWeite, s);
        if (d !== null) t = { aktion: 'benutzen', text: `${k.daten.waffen[d.wert]!.name} aufheben` };
        else if (darfKaufen && !ui.kaufOffen.peek()) t = { aktion: 'kaufen', text: 'Einkaufen' };
      }
    }
    const alt = m.tipp.peek();
    if (alt?.text !== t?.text || alt?.aktion !== t?.aktion) m.tipp.value = t;
  }

  // -------------------------------------------------------------- Einkaufen

  /** Schickt einen Einkauf ab. `fuer` ist die Platznummer eines Mitspielers oder -1. */
  kaufe(ware: number, fuer = -1): boolean {
    const k = this.k;
    const ich = k.ich;
    const z = fuer < 0 ? undefined : m.zeilen.peek()[fuer];
    const kunde = z === undefined ? ich : { ...z, team: ich.team };
    if (pruefeKauf(kunde, ich.geld, ware, k.daten).grund !== 'ok') return false;
    k.aktion(AM_KAUFEN, ware, fuer < 0 ? 0 : fuer + 1);
    if (fuer < 0) {
      if (this.einkauf.runde !== m.runde.peek()) {
        this.davor = this.einkauf.waren;
        this.einkauf = { runde: m.runde.peek(), waren: [] };
      }
      if (ware < WARE_WESTE) {
        const platz = k.daten.waffen[ware]!.platz;
        this.einkauf.waren = this.einkauf.waren.filter((x) => x >= WARE_WESTE || k.daten.waffen[x]!.platz !== platz);
      }
      this.einkauf.waren.push(ware);
    }
    return true;
  }

  /** Der letzte Einkauf, passend zur jetzigen Seite. */
  letzterEinkauf(): number[] {
    const d = this.k.daten;
    const waren = this.einkauf.runde === m.runde.peek() ? this.davor : this.einkauf.waren;
    return waren
      .map((w) => {
        if (w >= WARE_WESTE) return w;
        const alt = d.waffen[w]!;
        if (darfSeite(alt.seite, this.k.ich.team)) return w;
        // Nach dem Seitenwechsel gibt es das Gegenstück der anderen Seite.
        const n = d.waffen.findIndex((x) => x.klasse === alt.klasse && x.seite !== 'beide' && darfSeite(x.seite, this.k.ich.team));
        return n < 0 ? KEINE_WAFFE : n;
      })
      .filter((w) => w !== KEINE_WAFFE);
  }

  /** Kauft alles vom letzten Mal, soweit das Geld reicht. */
  wiederhole(): void {
    const k = this.k;
    const s = k.ich;
    const kunde = { team: s.team, prim: s.prim, sek: s.sek, ruestung: s.ruestung, helm: s.helm, entladezange: s.entladezange };
    let geld = s.geld;
    for (const w of this.letzterEinkauf()) {
      const a = pruefeKauf(kunde, geld, w, k.daten);
      if (a.grund !== 'ok') continue;
      geld -= a.preis;
      this.kaufe(w);
      if (w < WARE_WESTE) kunde[k.daten.waffen[w]!.platz === 'primaer' ? 'prim' : 'sek'] = w;
      else if (w === WARE_WESTE) kunde.ruestung = k.daten.treffer.ruestungMax;
    }
  }
}

/** Setzt die Anzeige zurück, wenn ein Spiel endet. */
export function leereMatch(): void {
  m.an.value = false;
  m.zeilen.value = [];
  m.verlauf.value = [];
  m.geldVerlauf.value = [];
  m.ansage.value = null;
  m.tipp.value = null;
  m.einsatz.value = null;
  m.scharf.value = null;
  m.begleitet.value = -1;
  m.phase.value = 0;
  m.punkte.value = [0, 0];
  m.bereich.value = '';
  m.geldAenderung.value = null;
  ui.kaufOffen.value = false;
}
