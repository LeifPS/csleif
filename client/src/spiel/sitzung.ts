import { KEINE_WAFFE, ZANGE, type WaffenDaten } from '../../../shared/daten/daten.ts';
import { RAUM_ARTEN, type RaumArt } from '../../../shared/karten/paket.ts';
import type { KartenId } from '../../../shared/karten/index.ts';
import { klemme, winkelDiff } from '../../../shared/mathe/mathe.ts';
import { Klient, leererAnderer } from '../../../shared/netz/klient.ts';
import { TAKT_RATE } from '../../../shared/sim/bewegung.ts';
import type { SchussAbgabe } from '../../../shared/sim/ballistik.ts';
import { ANZAHL_GELENKE, ZONE_KOPF, berechneHaltung, trefferZone, type KoerperTreffer } from '../../../shared/sim/haltung.ts';
import type { Ereignis } from '../../../shared/sim/ereignisse.ts';
import { aktivesMagazin, aktiveReserve, berechneStreuung, platzBelegt } from '../../../shared/sim/handhabung.ts';
import type { ModusId } from '../../../shared/sim/simulation.ts';
import { PH_ENDE, PH_KAUF, PH_NACHSPIEL, PH_RUNDE, PH_SCHARF } from '../../../shared/sim/einsatz.ts';
import { EINSATZ_ABBRUCH, EINSATZ_ANGESCHLOSSEN, EINSATZ_ANSCHLIESSEN, EINSATZ_ENTLADEN, EINSATZ_ENTLADEN_FERTIG } from '../../../shared/sim/ereignisse.ts';
import type { MatchOptionen, MatchStand } from '../../../shared/sim/modi/match.ts';
import { FUNK_KONTAKT } from '../../../shared/sim/funk.ts';
import { funkText } from '../oberflaeche/funkrad.ts';
import { pulsTempo } from '../../../shared/sim/stromnetz.ts';
import { PLATZ_UEBERLADER } from '../../../shared/sim/befehl.ts';
import { HAND_BEREIT, HAND_NACHLADEN, HAND_PATRONEN, HAND_ZIEHEN, aktiveWaffe, aktiveWaffenDaten } from '../../../shared/sim/spieler.ts';
import { MASKE_SICHT } from '../../../shared/welt/kollision.ts';
import type { Buehne } from '../bild/buehne.ts';
import { einstellungen } from '../einstellungen.ts';
import { setzeKreuzLuecke } from '../oberflaeche/hud.tsx';
import { teamLicht } from '../figur/teamfarben.ts';
import * as ui from '../oberflaeche/zustand.ts';
import { Blick } from './blick.ts';
import { Eingabe } from './eingabe.ts';
import { verbindeLokal, verbindeServer, type Verbindung } from './verbindung.ts';
import type { Klang } from './klang.ts';
import { ladeMinikarte, zeichneMinikarte } from '../oberflaeche/minikarte.tsx';
import { MatchRegie, leereMatch } from './matchregie.ts';
import { Zuschauer } from './zuschauen.ts';
import { Wirkung } from './wirkung.ts';

export interface SitzungsWahl {
  karte: KartenId;
  modus: ModusId;
  /** Raumcode für ein Online-Spiel, sonst läuft alles im eigenen Browser. */
  code: string | null;
  entwickler: boolean;
  name: string;
  /** Stufen der Bots je Mannschaft im Match. */
  match?: Partial<MatchOptionen>;
  /** Gewünschtes Team oder 0. */
  wunsch?: number;
}

/** Ein laufendes Spiel: verbindet Raum, Eingabe, Darstellung, Ton und Anzeige. */
export class Sitzung {
  readonly klient: Klient;
  readonly eingabe: Eingabe;
  readonly blick = new Blick();
  readonly wahl: SitzungsWahl;
  /** Löst aus, sobald der Raum geantwortet hat und die Karte feststeht. */
  readonly aufgenommen: Promise<void>;
  private readonly verbindung: Verbindung;
  private buehne: Buehne | null = null;
  private wirkung: Wirkung | null = null;
  private ton: Klang | null = null;
  private laeuft = false;
  private letztesBild = 0;
  private raf = 0;
  private readonly anderer = leererAnderer();
  private readonly gelenke = new Float64Array(ANZAHL_GELENKE * 3);
  private readonly treffer: KoerperTreffer = { t: -1, zone: -1 };
  /** Nummer des Schusses, dessen Knall und Feuer schon gezeigt wurden, bevor sein Takt gerechnet war. */
  private vorgezogen = -1;
  readonly regie: MatchRegie | null;
  private readonly zuschauer = new Zuschauer();
  /** Zeitpunkt, zu dem das Spiel angehalten wurde, sonst -1. */
  private pauseSeit = -1;
  private pauseWunsch = false;
  private endspurt = false;
  /** Bis zu diesem Befehl muss der vorgezogene Schuss gefallen sein. */
  private vorgezogenBis = 0;
  private lebte = true;
  private bremsTakt = -1;
  private letztesTempo = 0;
  private letzterTakt = 0;
  private readonly bildzeiten = new Float32Array(240);
  private bildNr = 0;
  private rechenzeit = 0;
  private naechsteLeistung = 0;
  /** Meldet das Ende der Verbindung. */
  beiEnde: (grund: string) => void = () => {};

  constructor(leinwandHuelle: HTMLElement, wahl: SitzungsWahl) {
    this.wahl = wahl;
    this.eingabe = new Eingabe(leinwandHuelle);
    let da!: () => void;
    let weg!: (e: Error) => void;
    this.aufgenommen = new Promise((ja, nein) => {
      da = ja;
      weg = nein;
    });
    this.aufgenommen.catch(() => undefined);
    const folgen = {
      offen: () => this.klient.begruesse(wahl.name, '', wahl.wunsch ?? 0),
      daten: (d: Uint8Array) => {
        this.klient.empfange(d, this.pauseSeit >= 0 ? this.pauseSeit : performance.now());
        this.pruefePause();
      },
      weg: (grund: string) => {
        weg(new Error(grund));
        this.beiEnde(grund);
      },
    };
    this.verbindung =
      wahl.code === null
        ? verbindeLokal({ karte: wahl.karte, modus: wahl.modus, seed: crypto.getRandomValues(new Uint32Array(1))[0]!, entwickler: wahl.entwickler, ...(wahl.match === undefined ? {} : { match: wahl.match }) }, folgen)
        : verbindeServer(wahl.code, folgen);
    this.klient = new Klient({
      sende: (d) => this.verbindung.sende(d),
      nachrichtenJeSekunde: this.verbindung.nachrichtenJeSekunde,
      folgen: {
        willkommen: () => da(),
        abgelehnt: (grund) => weg(new Error(grund)),
        daten: (d) => {
          ui.spielDaten.value = structuredClone(d);
        },
        eigenerSchuss: (w, a) => this.eigenerSchuss(w, a),
        eigenerSchlag: () => this.buehne?.waffe?.schlag(),
        eigenesHandGeraeusch: (art) => {
          this.ton?.hand(art, this.waffenId(aktiveWaffe(this.klient.ich)), null);
        },
        eigeneBewegung: (art, staerke, s) => {
          const boden = this.klient.daten.materialien[s.bodenMaterial]!.schritt;
          if (art === 'landung') {
            this.blick.landung(staerke);
            this.buehne?.waffe?.landung(staerke);
            this.ton?.landung(boden, null, staerke);
          } else if (art === 'sprung') this.ton?.sprung(boden, null);
          else this.ton?.schritt(art === 'leiter' ? 'leiter' : boden, null, staerke, true);
        },
      },
    });
    this.regie =
      wahl.modus === 'match'
        ? new MatchRegie(this.klient, {
            puls: (ort, t) => {
              this.ton?.ueberlader('puls', ort, pulsTempo(t));
              this.wirkung?.ueberladerPuls(ort[0], ort[1], ort[2], t);
            },
            phase: (ph, st) => this.phase(ph, st),
          })
        : null;
    if (wahl.modus === 'match') void ladeMinikarte(wahl.karte);
    this.eingabe.beiDruck = (a) => {
      if (this.klient.ich.lebt) return;
      if (a === 'feuer') this.zuschauer.weiter(this.klient, 1);
      else if (a === 'zweit') this.zuschauer.weiter(this.klient, -1);
    };
    this.eingabe.figur = this.klient.ich;
  }

  /** Hängt eine fertig geladene Bühne an und startet die Bildschleife. */
  zeige(buehne: Buehne): void {
    this.buehne = buehne;
    this.wirkung = new Wirkung(buehne.teilchen, buehne.spuren, this.klient.welt!, () => this.klient.daten, {
      einschlag: (art, x, y, z) => this.ton?.einschlag(art, [x, y, z]),
    });
    if (this.laeuft) return;
    this.laeuft = true;
    this.letztesBild = performance.now();
    const schleife = (): void => {
      this.raf = requestAnimationFrame(schleife);
      this.bild(performance.now());
    };
    this.raf = requestAnimationFrame(schleife);
  }

  /** Holt eine Waffe für die eigene Sicht im Hintergrund, damit sie beim ersten Griff da ist. */
  async ladeWaffe(id: string): Promise<void> {
    await this.buehne?.ladeWaffe(id).catch(() => undefined);
  }

  setzeTon(ton: Klang): void {
    this.ton = ton;
  }

  /** Hält ein Spiel gegen Bots an, solange das Menü offen ist. Online läuft es für alle weiter. */
  setzePause(an: boolean): void {
    this.pauseWunsch = an;
    this.pruefePause();
  }

  private pruefePause(): void {
    if (this.verbindung?.pausiere === undefined) return;
    if (this.pauseWunsch && this.pauseSeit < 0) {
      // Erst wenn der erste Stand da ist, gibt es etwas zu zeigen.
      if (this.klient.letzterSchnappschuss < 0) return;
      this.pauseSeit = performance.now();
      this.verbindung.pausiere(true);
    } else if (!this.pauseWunsch && this.pauseSeit >= 0) {
      this.klient.verschiebeUhr(performance.now() - this.pauseSeit);
      this.pauseSeit = -1;
      this.verbindung.pausiere(false);
    }
  }

  /** Ansagen und Musik zum Ablauf der Runde. */
  private phase(ph: number, st: MatchStand): void {
    const t = this.ton;
    this.endspurt = false;
    if (ph === PH_KAUF) {
      ui.abschuesse.value = [];
      this.wirkung?.leere();
      this.buehne?.spuren.leere();
      const r = this.klient.daten.regeln;
      if (st.runde === r.halbzeit + 1) t?.ansage('halbzeit');
      else if (Math.max(...st.punkte) === r.siegRunden - 1 && st.runde <= 2 * r.halbzeit) t?.ansage('matchpunkt');
      t?.musik('kauf', Math.max(1, (st.bis - this.klient.befehlsTakt(performance.now())) / TAKT_RATE));
    } else if (ph === PH_RUNDE) {
      t?.musik('still', 1.2);
      t?.ansage('rundenstart');
    } else if (ph === PH_SCHARF) t?.ansage('ueberladerAngeschlossen');
    else if (ph === PH_NACHSPIEL) {
      const e = st.ergebnisse[st.ergebnisse.length - 1];
      t?.musik('still', 0.4);
      if (e !== undefined) t?.ansage(e.team === this.klient.ich.team ? 'rundeGewonnen' : 'rundeVerloren');
    } else if (ph === PH_ENDE) {
      const [wir, sie] = ui.match.punkte.peek();
      t?.ansage(wir > sie ? 'sieg' : 'niederlage');
    }
  }

  /** Auskunft für den räumlichen Klang. */
  readonly tonUmgebung = {
    verdeckung: (ax: number, ay: number, az: number, bx: number, by: number, bz: number): number => {
      const w = this.klient.welt;
      if (w === null) return 0;
      // Drei Wege statt einem: Um eine Ecke klingt es dumpfer, aber nicht wie durch eine dicke Wand.
      let zu = 0;
      const quer = Math.hypot(bx - ax, bz - az) || 1;
      const nx = (-(bz - az) / quer) * 0.9;
      const nz = ((bx - ax) / quer) * 0.9;
      if (!w.streckeFrei(ax, ay, az, bx, by, bz, MASKE_SICHT)) zu += 0.5;
      if (!w.streckeFrei(ax, ay, az, bx + nx, by, bz + nz, MASKE_SICHT)) zu += 0.25;
      if (!w.streckeFrei(ax, ay, az, bx - nx, by, bz - nz, MASKE_SICHT)) zu += 0.25;
      return zu;
    },
    raum: (x: number, y: number, z: number): RaumArt => RAUM_ARTEN[this.buehne?.licht.raumArt(x, y, z) ?? 0] ?? 'frei',
  };

  // ------------------------------------------------------------ Eigene Schüsse

  private eigenerSchuss(w: WaffenDaten, a: SchussAbgabe): void {
    ui.stand.schuesse.value++;
    if (this.vorgezogen !== this.klient.ich.schussNr) this.knall(w);
    this.vorgezogen = -1;
    const b = this.buehne;
    if (b === null || this.wirkung === null) return;
    const m = b.muendungIch();
    this.wirkung.kugeln(w, a, m.x, m.y, m.z, true, (dx, dy, dz) => this.figurImWeg(a, dx, dy, dz));
  }

  /** Alles, was man beim Abdrücken sofort spürt. */
  private knall(w: WaffenDaten): void {
    this.ton?.schuss(w.id, null);
    const b = this.buehne;
    if (b === null || this.wirkung === null) return;
    b.waffe?.schuss();
    const m = b.muendungIch();
    const e = b.leinwand.kamera.matrixWorld.elements;
    this.wirkung.muendung(w, m.x, m.y, m.z, -e[8]!, -e[9]!, -e[10]!, true);
  }

  /**
   * Der Takt mit dem Schuss wird erst gerechnet, wenn er vorbei ist. Knall und Feuer warten nicht so lange:
   * Sobald feststeht, dass die Waffe jetzt feuert, sind sie da.
   */
  private zieheSchussVor(jetzt: number): void {
    const k = this.klient;
    const s = k.ich;
    const w = aktiveWaffenDaten(s, k.daten);
    // Kam der Schuss doch nicht zustande, zählt er nicht länger als abgegeben.
    if (this.vorgezogen >= 0 && k.naechste > this.vorgezogenBis) this.vorgezogen = -1;
    const klick = this.eingabe.klickWartet;
    if (w === null || w.klasse === 'nahkampf' || !s.lebt || this.vorgezogen >= 0) return;
    const takt = k.befehlsTakt(jetzt);
    const haelt = this.eingabe.haelt('feuer') && w.modus !== 'einzeln';
    if (!(klick || haelt || s.salveRest > 0)) return;
    if (aktivesMagazin(s) === 0 || takt < s.naechsterSchuss || takt < s.feuernAb) return;
    if (!(s.hand === HAND_BEREIT || (s.hand === HAND_ZIEHEN && takt >= s.handBis))) return;
    this.vorgezogen = (s.schussNr + 1) & 0xffff;
    this.vorgezogenBis = k.naechste + 2;
    this.knall(w);
  }

  /** Entfernung zur ersten sichtbaren Figur auf dem Weg einer Kugel. */
  private figurImWeg(a: SchussAbgabe, dx: number, dy: number, dz: number): number {
    let bis = Infinity;
    const jetzt = performance.now();
    for (const nr of this.klient.andere.keys()) {
      if (nr === a.schuetze || !this.klient.holeAnderen(nr, jetzt, this.anderer)) continue;
      berechneHaltung(this.anderer, this.klient.daten, this.gelenke);
      if (trefferZone(this.gelenke, a.ox, a.oy, a.oz, dx, dy, dz, this.treffer) && this.treffer.t < bis) bis = this.treffer.t;
    }
    return bis;
  }

  // ------------------------------------------------------------ Ereignisse

  private waffenId(nr: number): string {
    return this.klient.daten.waffen[nr]?.id ?? 'zange';
  }
  private team(nr: number): number {
    return this.klient.mitspieler.find((m) => m.nr === nr)?.team ?? 0;
  }
  private name(nr: number): string {
    return this.klient.mitspieler.find((m) => m.nr === nr)?.name ?? '';
  }

  private ereignis(e: Ereignis, jetzt: number): void {
    const k = this.klient;
    const ich = k.willkommen!.nr;
    const b = this.buehne!;
    const w = this.wirkung!;
    switch (e.art) {
      case 'schuss': {
        const a = e.abgabe;
        if (a.schuetze === ich) return;
        const d = k.daten.waffen[a.waffe]!;
        const m = b.muendungVon(a.schuetze, a.ox, a.oy, a.oz, a.gier, a.neigung);
        this.ton?.schuss(d.id, [m.x, m.y, m.z]);
        const c = Math.cos(a.neigung);
        const dx = -Math.sin(a.gier) * c;
        const dy = Math.sin(a.neigung);
        const dz = -Math.cos(a.gier) * c;
        w.muendung(d, m.x, m.y, m.z, dx, dy, dz, false);
        b.figuren?.schuss(a.schuetze);
        w.kugeln(d, a, m.x, m.y, m.z, false, (x, y, z) => this.figurImWeg(a, x, y, z));
        // Pfeift die Kugel dicht am Ohr vorbei?
        const zx = this.blick.x - a.ox;
        const zy = this.blick.y - a.oy;
        const zz = this.blick.z - a.oz;
        const l = zx * dx + zy * dy + zz * dz;
        const quer = Math.hypot(zx - dx * l, zy - dy * l, zz - dz * l);
        if (l > 3 && quer < 2.2 && k.welt!.streckeFrei(a.ox, a.oy, a.oz, a.ox + dx * l, a.oy + dy * l, a.oz + dz * l, MASKE_SICHT)) this.ton?.vorbeiflug([a.ox + dx * l, a.oy + dy * l, a.oz + dz * l]);
        return;
      }
      case 'schlag':
        if (e.nr !== ich) {
          b.figuren?.schuss(e.nr);
          this.ton?.schlag(e.getroffen >= 0 ? 'figur' : 'nichts', [e.x, e.y, e.z]);
        } else this.ton?.schlag(e.getroffen >= 0 ? 'figur' : 'nichts', null);
        return;
      case 'treffer':
        this.trefferEreignis(e);
        return;
      case 'aus':
        this.ausEreignis(e);
        return;
      case 'schritt':
        if (e.nr !== ich) this.ton?.schritt(e.leiter ? 'leiter' : k.daten.materialien[e.material]!.schritt, [e.x, e.y, e.z], 1, false);
        return;
      case 'sprung':
        if (e.nr !== ich) this.ton?.sprung(k.daten.materialien[e.material]!.schritt, [e.x, e.y, e.z]);
        return;
      case 'landung':
        if (e.nr !== ich) this.ton?.landung(k.daten.materialien[e.material]!.schritt, [e.x, e.y, e.z], e.wucht);
        return;
      case 'hand':
        if (e.nr !== ich) this.ton?.hand(e.was, this.waffenId(e.waffe), [e.x, e.y, e.z]);
        return;
      case 'glas':
        k.welt!.kaputt[e.scheibe] = 1;
        this.ton?.glasbruch([e.x, e.y, e.z]);
        return;
      case 'auftritt':
        if (e.nr === ich) {
          this.eingabe.setzeBlick(e.gier, 0);
          this.blick.neu();
        }
        b.figuren?.auftritt(e.nr, jetzt);
        return;
      case 'funk': {
        const wo = e.was === FUNK_KONTAKT ? k.karte!.zonen[e.wert]?.name : undefined;
        ui.zeigeFunk({ name: e.nr === ich ? 'Du' : this.name(e.nr), team: this.team(e.nr), text: funkText(e.was, wo), warnung: e.was === FUNK_KONTAKT });
        if (e.nr !== ich) this.ton?.oberflaeche('nachricht');
        return;
      }
      case 'einsatz': {
        const ort = [e.x, e.y + 0.4, e.z] as const;
        const zange = ui.match.zeilen.peek()[e.nr]?.entladezange === true;
        if (e.was === EINSATZ_ANSCHLIESSEN) this.ton?.ueberlader('anschliessen', ort);
        else if (e.was === EINSATZ_ENTLADEN) this.ton?.ueberlader('entladen', ort, zange ? 2 : 1);
        else if (e.was === EINSATZ_ABBRUCH) this.ton?.ueberlader('abbruch', ort);
        else if (e.was === EINSATZ_ANGESCHLOSSEN) this.ton?.ueberlader('angeschlossen', ort);
        else if (e.was === EINSATZ_ENTLADEN_FERTIG) {
          this.ton?.ueberlader('gerettet', ort);
          this.ton?.ansage('entladen');
          w.gerettet(e.x, e.y, e.z);
        }
        return;
      }
      case 'hoch': {
        this.ton?.ueberlader('hochgehen', [e.x, e.y, e.z]);
        this.ton?.ansage('hochgegangen');
        w.hochgehen(e.x, e.y, e.z);
        const weit = Math.hypot(e.x - this.blick.x, e.y - this.blick.y, e.z - this.blick.z);
        if (einstellungen.peek().bewegungReduzieren !== 'an') this.blick.wucht(klemme(1.2 - weit / 45, 0, 1));
      }
    }
  }

  private trefferEreignis(e: Extract<Ereignis, { art: 'treffer' }>): void {
    const k = this.klient;
    const ich = k.willkommen!.nr;
    const kopf = e.zone === ZONE_KOPF;
    if (e.an === ich) {
      const von = k.andere.get(e.von)?.neuester();
      const dx = (von?.x ?? e.x) - k.ich.x;
      const dz = (von?.z ?? e.z) - k.ich.z;
      // Winkel im Uhrzeigersinn von der Blickrichtung aus
      const winkel = -winkelDiff(this.eingabe.gier, Math.atan2(-dx, -dz));
      if (e.von >= 0) this.zeigeRichtung(winkel, klemme(e.schaden / 50, 0.4, 1));
      this.blick.getroffen(e.schaden, Math.sin(winkel));
      this.schmerz = Math.min(1, this.schmerz + klemme(e.schaden / 70, 0.25, 0.8));
      this.ton?.getroffen(e.schaden / 100, von === undefined || von === null ? null : [von.x, von.y + 1.3, von.z]);
      return;
    }
    const x = this.blick.x;
    const z = this.blick.z;
    const y = this.blick.y;
    const l = Math.hypot(e.x - x, e.y - y, e.z - z) || 1;
    this.wirkung!.koerper(e.x, e.y, e.z, (e.x - x) / l, (e.y - y) / l, (e.z - z) / l, teamLicht(this.team(e.an)), kopf, e.tot);
    this.buehne!.figuren?.getroffen(e.an);
    if (e.von !== ich) return;
    ui.stand.treffer.value++;
    if (kopf) ui.stand.kopf.value++;
    ui.stand.letzter.value = { zone: e.zone, schaden: e.schaden, weit: l, tot: e.tot };
    ui.trefferZeichen.value = { id: ui.neueId(), art: e.tot ? 'aus' : kopf ? 'kopf' : 'koerper' };
    this.ton?.treffer(e.tot ? (kopf ? 'ausKopf' : 'aus') : kopf ? (e.ruestung > 0 ? 'helm' : 'kopf') : 'koerper');
  }

  private ausEreignis(e: Extract<Ereignis, { art: 'aus' }>): void {
    const k = this.klient;
    const ich = k.willkommen!.nr;
    if (e.taeter === ich) ui.stand.aus.value++;
    this.ton?.abschalten([e.x, e.y + 1, e.z]);
    // Auch die eigene Figur: Die Kamera fährt zurück und zeigt, wie sie zusammensackt.
    if (e.opfer !== ich || k.modus === 'match') this.buehne!.figuren?.aus(e.opfer, e.x, e.y, e.z, e.gier, e.stoss, e.kopf);
    const eintrag: ui.Abschuss = {
      id: ui.neueId(),
      taeter: e.taeter < 0 ? '' : this.name(e.taeter),
      taeterTeam: this.team(e.taeter),
      opfer: this.name(e.opfer),
      opferTeam: this.team(e.opfer),
      helfer: e.helfer < 0 ? '' : this.name(e.helfer),
      waffe: e.waffe >= 0 ? k.daten.waffen[e.waffe]!.name : k.stand?.modus === 'match' && k.stand.phase === PH_NACHSPIEL ? 'Überlader' : 'Sturz',
      waffenId: e.waffe < 0 ? '' : k.daten.waffen[e.waffe]!.id,
      kopf: e.kopf,
      durchWand: e.durchWand,
      ich: e.taeter === ich || e.opfer === ich,
    };
    ui.abschuesse.value = [...ui.abschuesse.peek().slice(-4), eintrag];
    setTimeout(() => {
      ui.abschuesse.value = ui.abschuesse.peek().filter((x) => x.id !== eintrag.id);
    }, 6000);
  }

  private zeigeRichtung(winkel: number, staerke: number): void {
    const r = { id: ui.neueId(), winkel, staerke };
    ui.schadensRichtungen.value = [...ui.schadensRichtungen.peek().slice(-3), r];
    setTimeout(() => {
      ui.schadensRichtungen.value = ui.schadensRichtungen.peek().filter((x) => x.id !== r.id);
    }, 900);
  }

  // ------------------------------------------------------------ Jedes Bild

  private schmerz = 0;

  private bild(uhrzeit: number): void {
    const b = this.buehne;
    const k = this.klient;
    if (b === null || k.karte === null) return;
    const roh = uhrzeit - this.letztesBild;
    this.letztesBild = uhrzeit;
    // In der Pause steht die Zeit: gleiches Bild, keine neuen Befehle.
    const steht = this.pauseSeit >= 0;
    const jetzt = steht ? this.pauseSeit : uhrzeit;
    const dt = steht ? 0 : klemme(roh / 1000, 0, 0.1);
    this.bildzeiten[this.bildNr++ % this.bildzeiten.length] = roh;

    if (!steht) {
      k.bild(jetzt, this.eingabe);
      this.zieheSchussVor(jetzt);
    }
    this.blick.berechne(k, this.eingabe, jetzt, dt);
    if (!k.ich.lebt && this.regie !== null) {
      if (this.lebte) this.zuschauer.beginne(this.blick, jetzt);
      this.zuschauer.stelle(k, this.blick, jetzt, dt);
    }
    ui.match.begleitet.value = k.ich.lebt ? -1 : this.zuschauer.ziel;
    this.regie?.bild(jetzt, dt, b.licht);
    this.endspurtMusik(jetzt);
    if (this.regie !== null) zeichneMinikarte(k, this.blick, k.ich.lebt ? k.ich.y : this.blick.y - 1.7, jetzt);
    const kam = b.leinwand.kamera;
    kam.position.set(this.blick.x, this.blick.y, this.blick.z);
    kam.rotation.set(this.blick.neigung, this.blick.gier, this.blick.rollen);
    if (kam.fov !== this.blick.sichtfeld) {
      kam.fov = this.blick.sichtfeld;
      kam.updateProjectionMatrix();
    }
    kam.updateMatrixWorld();
    this.ton?.hoerer(this.blick.x, this.blick.y, this.blick.z, this.blick.gier, this.blick.neigung);

    b.zeigeWaffe(k, this.blick, this.eingabe, jetzt, dt);
    b.zeigeFiguren(k, jetzt, dt);
    // Auch in der Pause: Der eigene Auftritt gibt schon vor dem ersten Klick die Blickrichtung vor.
    for (const { e } of k.holeEreignisse(jetzt)) this.ereignis(e, jetzt);
    this.wirkung!.schritt(dt);

    const s = k.ich;
    if (this.lebte !== s.lebt) {
      this.lebte = s.lebt;
      if (s.lebt) this.schmerz = 0;
    }
    this.schmerz = Math.max(0, this.schmerz - dt * 1.8);
    b.leinwand.schmerz.value = this.schmerz;
    const grau = b.leinwand.entfaerbung;
    grau.value += ((s.lebt ? 0 : this.zuschauer.ziel >= 0 ? 0.12 : 0.85) - grau.value) * (1 - Math.exp(-dt * 5));
    b.zeichne();
    this.rechenzeit += (performance.now() - uhrzeit - this.rechenzeit) * 0.05;
    this.anzeige(jetzt);
  }

  /** In den letzten zehn Sekunden des Überladers setzt die Musik ein. */
  private endspurtMusik(jetzt: number): void {
    const st = this.klient.stand;
    if (this.endspurt || st?.modus !== 'match' || st.phase !== PH_SCHARF) return;
    const rest = (st.bis - this.klient.befehlsTakt(jetzt)) / TAKT_RATE;
    if (rest > 10) return;
    this.endspurt = true;
    this.ton?.musik('countdown', Math.max(0.5, rest));
  }

  /** Überträgt den Zustand in die Anzeige. Signale melden sich nur, wenn sich etwas geändert hat. */
  private anzeige(jetzt: number): void {
    const k = this.klient;
    const s = k.ich;
    const h = ui.hud;
    const w = aktiveWaffenDaten(s, k.daten);
    h.lebt.value = s.lebt;
    h.lp.value = s.lp;
    h.ruestung.value = s.ruestung;
    h.helm.value = s.helm;
    h.waffe.value = w?.name ?? '';
    h.klasse.value = w?.klasse ?? '';
    // Ein vorgezogener Schuss fehlt im Magazin sofort.
    h.magazin.value = aktivesMagazin(s) - (this.vorgezogen >= 0 ? 1 : 0);
    h.magazinGroesse.value = w?.magazin ?? 0;
    h.reserve.value = aktiveReserve(s);
    h.laedt.value = s.hand === HAND_NACHLADEN || s.hand === HAND_PATRONEN;
    h.unendlich.value = k.modus === 'schiessstand';
    h.zoom.value = s.zoom;
    h.zoomBereit.value = this.blick.zoomGrad >= 1;

    const plaetze = ui.hud.plaetze.peek();
    const neu = [0, 1, 2, PLATZ_UEBERLADER]
      .filter((p) => platzBelegt(s, p))
      .map((p) => {
        const nr = p === 0 ? s.prim : p === 1 ? s.sek : ZANGE;
        if (p === PLATZ_UEBERLADER) return { platz: p, name: 'Überlader', aktiv: s.platz === p };
        return { platz: p, name: nr === KEINE_WAFFE ? '' : k.daten.waffen[nr]!.name, aktiv: s.platz === p };
      });
    if (neu.length !== plaetze.length || neu.some((p, i) => p.name !== plaetze[i]!.name || p.aktiv !== plaetze[i]!.aktiv)) h.plaetze.value = neu;

    if (w !== null) {
      const grad = berechneStreuung(s, w, k.daten);
      ui.stand.streuung.value = Math.round(grad * 100) / 100;
      if (einstellungen.peek().fadenkreuz.dynamisch) {
        const hoehe = window.innerHeight / 2;
        const punkte = (Math.tan((grad * Math.PI) / 180) / Math.tan((this.blick.sichtfeld * Math.PI) / 360)) * hoehe;
        setzeKreuzLuecke(Math.min(punkte, 160), s.lebt);
      } else setzeKreuzLuecke(0, s.lebt);
    }
    this.messeStopp();
    if (jetzt > this.naechsteLeistung) {
      this.naechsteLeistung = jetzt + 400;
      ui.stand.tempo.value = Math.round(Math.hypot(s.vx, s.vz) * 10) / 10;
      if (einstellungen.peek().leistungZeigen) this.meldeLeistung();
    }
  }

  /** Misst am Schießstand, wie lange das Abbremsen aus vollem Lauf bis zur vollen Genauigkeit dauert. */
  private messeStopp(): void {
    const k = this.klient;
    if (k.naechste === this.letzterTakt) return;
    this.letzterTakt = k.naechste;
    const s = k.ich;
    const tempo = Math.hypot(s.vx, s.vz);
    if (tempo >= 4.5 && s.amBoden && tempo >= this.letztesTempo - 0.02) this.bremsTakt = -1;
    else if (this.letztesTempo >= 4.5 && this.bremsTakt < 0) this.bremsTakt = k.naechste - 1;
    if (this.bremsTakt >= 0 && tempo <= k.daten.bewegung.genauTempo) {
      ui.stand.stoppzeit.value = Math.round(((k.naechste - this.bremsTakt) / TAKT_RATE) * 1000);
      this.bremsTakt = -1;
    }
    this.letztesTempo = tempo;
  }

  private meldeLeistung(): void {
    const n = Math.min(this.bildNr, this.bildzeiten.length);
    if (n < 10) return;
    const l = this.bildzeiten.slice(0, n).sort();
    let summe = 0;
    for (const x of l) summe += x;
    const b = this.buehne!;
    const r = b.leinwand.renderer;
    ui.leistung.value = {
      fps: (1000 * n) / summe,
      bildzeit: summe / n,
      schlimmste: l[Math.floor(n * 0.99)]!,
      rechenzeit: this.rechenzeit,
      gpu: null,
      aufrufe: r.info.render.drawCalls,
      dreiecke: r.info.render.triangles,
      ping: this.klient.laufzeit,
      korrekturen: this.klient.korrekturen,
      technik: b.leinwand.istWebGPU ? 'WebGPU' : 'WebGL2',
      aufloesung: `${r.domElement.width} × ${r.domElement.height}`,
    };
  }

  /** Bühne abbauen, das Spiel läuft weiter. Danach kommt eine neue über `zeige`. */
  legeAb(): void {
    this.buehne?.raeumeAuf();
    this.buehne = null;
    this.wirkung = null;
  }

  beende(): void {
    cancelAnimationFrame(this.raf);
    this.ton?.stille();
    leereMatch();
    this.laeuft = false;
    this.eingabe.raeumeAuf();
    this.verbindung.schliesse();
    this.buehne?.raeumeAuf();
    this.buehne = null;
  }
}

