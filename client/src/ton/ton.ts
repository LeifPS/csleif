import waffen from '../../../shared/daten/waffen.json' with { type: 'json' };
import { Dauerklaenge, type DauerArt } from './dauerklaenge.ts';
import { Mischpult, type Weg } from './mischpult.ts';
import { Musik } from './musik.ts';
import { HOERWEITEN, SCHRITT, fernAnteil, pegelIn, schussWeite, type Hoerweite, type HoerweitenName } from './reichweiten.ts';
import { Stimmen, type Auftritt, type Hoerer, type Klasse, type Lauf, type Teilklang } from './stimmen.ts';
import { HANDGRIFFE } from './synthese/haende.ts';
import { AUFLADEN } from './synthese/ueberlader.ts';
import { Vorrat } from './vorrat.ts';

export type Ort = readonly [number, number, number];
export type RaumArt = 'frei' | 'gasse' | 'raum' | 'halle' | 'gang';
export interface TonUmgebung {
  /** Dämpfung durch Wände zwischen zwei Punkten: 0 frei, 1 ganz verdeckt. */
  verdeckung(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number;
  raum(x: number, y: number, z: number): RaumArt;
}
/** Regler, je 0..1. */
export interface Lautstaerken {
  gesamt: number;
  effekte: number;
  musik: number;
  ansagen: number;
}
export interface Dauerklang {
  setze(lautstaerke: number, tonhoehe?: number): void;
  ort(x: number, y: number, z: number): void;
  stoppe(): void;
}

type KapselArt = 'wurf' | 'abprall' | 'nebel' | 'blitz' | 'splitter' | 'lichtbogen' | 'stoerer';
type UeberladerWas = 'anschliessen' | 'angeschlossen' | 'puls' | 'entladen' | 'gerettet' | 'hochgehen' | 'abbruch';
type AnsageWas = 'rundenstart' | 'zehnSekunden' | 'ueberladerAngeschlossen' | 'entladen' | 'hochgegangen' | 'rundeGewonnen' | 'rundeVerloren' | 'halbzeit' | 'matchpunkt' | 'sieg' | 'niederlage';

/** Eigene Geräusche ohne Ort: Anteil am Pegel, den eine fremde Figur direkt am Ohr hätte. */
const EIGEN = { schuss: 0.66, hand: 0.8, schritt: 0.3, sprung: 0.34, landung: 0.42, schlag: 0.7, wurf: 0.8 };

/** Kurze Klänge spielen nie zweimal gleich: Tonhöhe und Pegel streuen um diese Anteile. */
const STREU_HOEHE = 0.028;
const STREU_PEGEL = 0.09;
const streu = (anteil: number): number => 1 + anteil * (2 * Math.random() - 1);

const LAUT = new Map(waffen.map((w) => [w.id, w.laut]));

/** Hörweite für Klänge, deren Pegel nicht von der Entfernung abhängt. */
const UEBERALL: Hoerweite = { nah: 1e6, ende: 2e6, abfall: 0 };

/** Stille der Umgebung in s, nachdem der Überlader hochgegangen ist. */
const STADT_STILL = 8.5;

const endlich = (o: Ort): boolean => Number.isFinite(o[0] + o[1] + o[2]);

/** Alles Hörbare im Spiel. Ohne Tonausgabe oder vor dem Laden bleiben alle Aufrufe folgenlos. */
export class Ton {
  private readonly umgebung: TonUmgebung;
  private readonly vorrat = new Vorrat();
  private readonly musiker = new Musik(this.vorrat);
  private readonly dauerklaenge = new Dauerklaenge();
  private readonly hoererOrt: Hoerer = { x: 0, y: 0, z: 0, raum: 'frei' };
  private pult: Mischpult | null = null;
  private stimmen: Stimmen | null = null;
  private regler: Lautstaerken = { gesamt: 1, effekte: 1, musik: 1, ansagen: 1 };
  /** Laufendes Anschließen oder Entladen. */
  private vorgang: { was: UeberladerWas; ort: Ort; lauf: Lauf | null } | null = null;
  private griff: Lauf | null = null;
  private rueckmeldung: { lauf: Lauf | null; zeit: number } = { lauf: null, zeit: -1 };
  private einschlagZeit = -1;
  private einschlagZahl = 0;
  /** Lautester Schuss der letzten Zeit, klingt mit 0,4 s ab. Dagegen werden Schritte angehoben. */
  private laerm = { wert: 0, zeit: 0 };
  private ansageLauf: Lauf | null = null;
  private ansageFrei = 0;

  constructor(umgebung: TonUmgebung) {
    this.umgebung = umgebung;
  }

  get bereit(): boolean {
    return this.vorrat.bereit;
  }

  /** Nach einem Klick oder Tastendruck. Mehrfaches Rufen schadet nicht. */
  async starte(): Promise<void> {
    try {
      if (this.pult === null) {
        this.pult = new Mischpult(neueAusgabe());
        this.pult.lautstaerken(this.regler);
        this.pult.raeumeEin(this.vorrat);
        this.stimmen = new Stimmen(this.pult, this.umgebung, this.hoererOrt);
        setInterval(() => this.fuehreNach(), 100);
      }
      const { ctx } = this.pult;
      // Ohne Klick lässt der Browser resume() ewig offen; darauf darf niemand warten müssen.
      if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1000))]);
      this.musiker.pruefe(this.pult);
    } catch {
      // Kein Tongerät oder vom Browser verweigert: Das Spiel läuft stumm weiter.
    }
  }

  /** Rechnet alle Klänge im Hintergrund. Klänge, die noch fehlen, bleiben stumm. */
  lade(fortschritt?: (anteil: number) => void): Promise<void> {
    return this.vorrat.lade((anteil) => {
      this.pult?.raeumeEin(this.vorrat);
      this.musiker.pruefe(this.pult);
      fortschritt?.(anteil);
    });
  }

  lautstaerken(l: Lautstaerken): void {
    this.regler = { ...l };
    this.pult?.lautstaerken(l);
  }

  /** Je Bild. Gier 0 blickt nach -Z, positive Gier dreht nach links, positive Neigung nach oben (Bogenmaß). */
  hoerer(x: number, y: number, z: number, gier: number, neigung: number): void {
    if (!Number.isFinite(x + y + z + gier + neigung)) return;
    const h = this.hoererOrt;
    h.x = x;
    h.y = y;
    h.z = z;
    if (this.pult === null) return;
    const l = this.pult.ctx.listener;
    const [sg, cg, sn, cn] = [Math.sin(gier), Math.cos(gier), Math.sin(neigung), Math.cos(neigung)];
    // Firefox kennt am Hörer nur die alten Methoden.
    if ((l.positionX as AudioParam | undefined) === undefined) {
      l.setPosition(x, y, z);
      l.setOrientation(-sg * cn, sn, -cg * cn, sg * sn, cn, cg * sn);
      return;
    }
    l.positionX.value = x;
    l.positionY.value = y;
    l.positionZ.value = z;
    l.forwardX.value = -sg * cn;
    l.forwardY.value = sn;
    l.forwardZ.value = -cg * cn;
    l.upX.value = sg * sn;
    l.upY.value = cn;
    l.upZ.value = cg * sn;
  }

  /** Zehnmal je Sekunde: Raum des Hörers, lange Klänge und Umgebung nachführen. */
  private fuehreNach(): void {
    const s = this.hoerbar();
    if (s === null) return;
    const h = this.hoererOrt;
    h.raum = s.raumVon([h.x, h.y, h.z]);
    s.fuehreNach();
    this.dauerklaenge.fuehreNach(this.pult!, s, h, this.vorrat);
  }

  /** Die Stimmen, solange die Ausgabe läuft. Angehalten würde sich alles stauen und beim Weiterlaufen auf einmal losgehen. */
  private hoerbar(): Stimmen | null {
    return this.pult !== null && this.pult.ctx.state === 'running' ? this.stimmen : null;
  }

  private spiele(klasse: Klasse, weg: Weg, weite: Hoerweite, stamm: string, ort: Ort, mehr: Partial<Auftritt> = {}): Lauf | null {
    const puffer = this.vorrat.variante(stamm);
    const s = this.hoerbar();
    if (s === null || puffer === null || !endlich(ort)) return null;
    return s.spiele({ klasse, weg, weite, ort, klaenge: [{ puffer, pegel: 1 }], rate: streu(STREU_HOEHE), ...mehr });
  }

  private spieleEigen(klasse: Klasse, weg: Weg, stamm: string, pegel: number, hall = 0, rate = streu(STREU_HOEHE)): Lauf | null {
    const s = this.hoerbar();
    return s === null ? null : s.spieleEigen(klasse, weg, this.vorrat.variante(stamm), { pegel, hall, rate });
  }

  /** ort null heißt immer: eigene Figur, ohne Ortung. waffe ist die id aus waffen.json. */
  schuss(waffe: string, ort: Ort | null): void {
    const laut = LAUT.get(waffe) ?? 60;
    if (ort === null) {
      this.merkeLaerm(1);
      this.spieleEigen('schuss', 'eigen', `schuss/${waffe}/nah`, EIGEN.schuss * streu(STREU_PEGEL), 0.8);
      return;
    }
    const s = this.hoerbar();
    if (s === null || !endlich(ort)) return;
    const weit = s.weit(ort);
    const weite = schussWeite(laut);
    const klaenge = this.nahUndFern(`schuss/${waffe}`, fernAnteil(laut, weit));
    s.spiele({ klasse: 'schuss', weg: 'schuesse', weite, ort, klaenge, rate: streu(STREU_HOEHE), pegel: streu(STREU_PEGEL), schuetze: waffe });
    this.merkeLaerm(pegelIn(weite, weit));
  }

  /** Leistungsgleiche Überblendung zwischen nahem und fernem Klang. */
  private nahUndFern(stamm: string, fern: number): Teilklang[] {
    const nah = this.vorrat.variante(`${stamm}/nah`);
    const weit = this.vorrat.variante(`${stamm}/fern`);
    if (weit === null) return nah === null ? [] : [{ puffer: nah, pegel: 1 }];
    const klaenge: Teilklang[] = [{ puffer: weit, pegel: Math.sin((fern * Math.PI) / 2) }];
    if (nah !== null) klaenge.push({ puffer: nah, pegel: Math.cos((fern * Math.PI) / 2) });
    return klaenge;
  }

  private merkeLaerm(wert: number): void {
    const zeit = performance.now();
    this.laerm = { wert: Math.max(wert, this.laermJetzt()), zeit };
  }
  private laermJetzt(): number {
    return this.laerm.wert * Math.exp((this.laerm.zeit - performance.now()) / 400);
  }

  /** geraeusch ist HG_* aus shared/sim/handhabung.ts. */
  hand(geraeusch: number, waffe: string, ort: Ort | null): void {
    const griff = HANDGRIFFE[geraeusch];
    if (griff === undefined) return;
    const stamm = `hand/${griff}/${waffe}`;
    if (ort !== null) {
      this.spiele('hand', 'schritte', HOERWEITEN.hand, stamm, ort);
      return;
    }
    // Ein neuer Griff unterbricht den alten, etwa beim schnellen Waffenwechsel.
    this.stimmen?.beende(this.griff, 0.02);
    this.griff = this.spieleEigen('hand', 'eigen', stamm, EIGEN.hand, 0.12);
  }

  schlag(getroffen: 'nichts' | 'wand' | 'figur', ort: Ort | null): void {
    if (ort === null) this.spieleEigen('hand', 'eigen', `schlag/${getroffen}`, EIGEN.schlag, 0.2);
    else this.spiele('hand', 'schritte', HOERWEITEN.schlag, `schlag/${getroffen}`, ort);
  }

  /** art aus materialien.json "schritt" oder 'leiter', staerke 0..1. */
  schritt(art: string, ort: Ort | null, staerke: number, eigen: boolean): void {
    const pegel = Math.min(1, Math.max(0, staerke)) ** 1.2;
    if (eigen || ort === null) {
      this.spieleEigen('schritt', 'eigen', `schritt/${art}`, EIGEN.schritt * pegel * streu(0.12), 0.15);
      return;
    }
    this.fuesse(`schritt/${art}`, SCHRITT, ort, pegel);
  }

  /** Geräusche fremder Füße haben Vorfahrt: Musik weicht aus, und im Schusslärm werden sie angehoben. */
  private fuesse(stamm: string, weite: Hoerweite, ort: Ort, pegel: number): void {
    const s = this.hoerbar();
    if (s === null || !endlich(ort)) return;
    const da = pegelIn(weite, s.weit(ort)) * pegel;
    const hebung = Math.min(1 + 0.8 * this.laermJetzt(), Math.max(1, 0.8 / da));
    const lauf = this.spiele('schritt', 'schritte', weite, stamm, ort, { boden: true, pegel: pegel * hebung * streu(STREU_PEGEL) });
    if (lauf !== null) this.pult!.platzFuerSchritt();
  }

  sprung(art: string, ort: Ort | null): void {
    if (ort === null) this.spieleEigen('schritt', 'eigen', `sprung/${art}`, EIGEN.sprung, 0.15);
    else this.fuesse(`sprung/${art}`, HOERWEITEN.sprung, ort, 1);
  }

  /** wucht in m/s. */
  landung(art: string, ort: Ort | null, wucht: number): void {
    const kraft = Math.min(1, Math.max(0.35, wucht / 9));
    if (ort === null) this.spieleEigen('schritt', 'eigen', `landung/${art}`, EIGEN.landung * kraft, 0.2);
    else this.fuesse(`landung/${art}`, HOERWEITEN.landung, ort, kraft);
  }

  /** art aus materialien.json "einschlag". */
  einschlag(art: string, ort: Ort): void {
    // Von den Kugeln einer Schrotladung klingen drei, mehr wäre nur lauter.
    const jetzt = performance.now();
    if (jetzt - this.einschlagZeit > 30) {
      this.einschlagZeit = jetzt;
      this.einschlagZahl = 0;
    }
    if (++this.einschlagZahl > 3) return;
    this.spiele('einschlag', 'wirkung', HOERWEITEN.einschlag, `einschlag/${art}`, ort, { pegel: streu(0.2), rate: streu(0.06) });
  }

  /** Kugel fliegt dicht am Kopf vorbei. ort ist der nächste Punkt der Flugbahn. */
  vorbeiflug(ort: Ort): void {
    this.spiele('figur', 'wirkung', HOERWEITEN.vorbeiflug, 'vorbeiflug', ort, { rate: streu(0.06) });
  }

  /** Rückmeldung für den Schützen. */
  treffer(art: 'koerper' | 'kopf' | 'helm' | 'aus' | 'ausKopf'): void {
    const jetzt = performance.now();
    // Treffen mehrere Kugeln zugleich, zählt die wichtigste Meldung.
    if (jetzt - this.rueckmeldung.zeit < 40) {
      if (art === 'koerper') return;
      this.stimmen?.beende(this.rueckmeldung.lauf, 0.004);
    }
    this.rueckmeldung = { lauf: this.spieleEigen('getroffen', 'direkt', `treffer/${art}`, 1, 0, 1), zeit: jetzt };
  }

  /** Man selbst wurde getroffen, staerke 0..1. */
  getroffen(staerke: number, von: Ort | null): void {
    const pegel = 0.5 + 0.5 * Math.min(1, Math.max(0, staerke));
    if (von === null) this.spieleEigen('getroffen', 'direkt', 'getroffen', pegel);
    else this.spiele('getroffen', 'direkt', UEBERALL, 'getroffen', von, { pegel });
  }

  glasbruch(ort: Ort): void {
    this.spiele('glas', 'wirkung', HOERWEITEN.glasbruch, 'glasbruch', ort);
  }

  /** Anzug einer Figur schaltet ab. */
  abschalten(ort: Ort): void {
    this.spiele('figur', 'wirkung', HOERWEITEN.abschalten, 'abschalten', ort);
  }

  kapsel(art: KapselArt, ort: Ort | null, staerke = 1): void {
    const s = this.hoerbar();
    if (s === null) return;
    const pegel = Math.min(1, Math.max(0, staerke));
    if (ort === null) {
      this.spieleEigen('kapsel', 'eigen', `kapsel/${art}/nah`, EIGEN.wurf * pegel, 0.2);
      return;
    }
    if (!endlich(ort)) return;
    const weite = HOERWEITEN[art];
    const knall = art === 'splitter' || art === 'blitz';
    // Nur Knaller haben einen fernen Klang; ihre Hörweite ist schon die der Schüsse mit eingerechnetem Faktor.
    const klaenge = this.nahUndFern(`kapsel/${art}`, knall ? fernAnteil(weite.ende / 1.6, s.weit(ort)) : 0);
    s.spiele({ klasse: 'kapsel', weg: knall ? 'schuesse' : 'wirkung', weite, ort, klaenge, rate: streu(STREU_HOEHE), pegel });
    if (knall) this.merkeLaerm(pegelIn(weite, s.weit(ort)));
  }

  /** Pfeifen, alles andere kurz gedämpft. staerke 0..1. */
  geblendet(staerke: number, sekunden: number): void {
    if (this.hoerbar() === null || !(staerke > 0) || !(sekunden > 0)) return;
    this.pult!.blende(staerke, sekunden);
    const lauf = this.spieleEigen('getroffen', 'direkt', 'pfeifen', Math.min(1, staerke), 0, 1);
    const regler = lauf?.quellen[0]?.regler.gain;
    regler?.setTargetAtTime(0, this.pult!.ctx.currentTime + sekunden * 0.5, sekunden * 0.3);
  }

  /** tempo: bei 'puls' Pulse je Sekunde, bei 'anschliessen' und 'entladen' die Geschwindigkeit (1 normal, 2 mit der Zange). */
  ueberlader(was: UeberladerWas, ort: Ort, tempo = 1): void {
    const s = this.hoerbar();
    if (s === null || !endlich(ort)) return;
    const v = this.vorgang;
    // Wer den Zustand jeden Takt meldet statt nur beim Beginn, startet den Klang nicht neu.
    if (v !== null && v.was === was && s.laeuft(v.lauf) && Math.hypot(v.ort[0] - ort[0], v.ort[2] - ort[2]) < 1) return;
    if (was !== 'puls') {
      s.beende(v?.lauf ?? null, 0.03);
      this.vorgang = null;
    }
    const t = tempo > 0 ? Math.min(12, Math.max(0.25, tempo)) : 1;
    if (was === 'hochgehen') {
      this.musiker.wuensche(this.pult, 'still', AUFLADEN);
      this.pult!.stadtAus(AUFLADEN, STADT_STILL);
      this.merkeLaerm(1);
      s.spieleEigen('ueberlader', 'ueberlader', this.vorrat.hole('ueberlader/hochgehen'), { pegel: Math.max(0.5, Math.min(1, (25 / Math.max(1, s.weit(ort))) ** 0.4)) });
      return;
    }
    const mehr: Partial<Auftritt> = was === 'puls' ? { rate: 1 + 0.045 * (t - 1) } : { rate: was === 'entladen' || was === 'anschliessen' ? t : 1, endlos: was === 'entladen' };
    // Beim schnellen Entladen steigt das Tempo, nicht die Tonlage auf das Doppelte: Der Anstieg beginnt tiefer.
    if (was === 'entladen') mehr.rate = t ** 0.5;
    const lauf = this.spiele('ueberlader', 'ueberlader', HOERWEITEN[was satisfies HoerweitenName], `ueberlader/${was}`, ort, mehr);
    if (was === 'anschliessen' || was === 'entladen') this.vorgang = { was, ort, lauf };
    if (was === 'entladen' && lauf !== null) {
      const p = lauf.quellen[0]!.knoten.playbackRate;
      const ab = this.pult!.ctx.currentTime;
      p.setValueAtTime(t ** 0.5, ab);
      p.linearRampToValueAtTime(1.8 * t ** 0.5, ab + 8 / t);
    }
  }

  /** Welle des Stromausfalls bzw. Hochfahrens an einer Lampe. */
  lampe(was: 'aus' | 'an' | 'flackern', ort: Ort): void {
    this.spiele('lampe', 'wirkung', HOERWEITEN.lampe, `lampe/${was}`, ort, { rate: streu(0.05) });
  }

  dauer(art: DauerArt, ort: Ort | null, lautstaerke: number): Dauerklang {
    return this.dauerklaenge.neu(art, ort, lautstaerke);
  }

  oberflaeche(was: 'zeigen' | 'klick' | 'zurueck' | 'kauf' | 'geht_nicht' | 'aufheben' | 'ablegen' | 'nachricht' | 'umschalten'): void {
    this.spieleEigen('hand', 'direkt', `oberflaeche/${was}`, 1, 0, streu(0.01));
  }

  /** Zwei Ansagen zugleich folgen aufeinander, statt sich zu überlagern. */
  ansage(was: AnsageWas): void {
    const s = this.hoerbar();
    const puffer = this.vorrat.hole(`ansage/${was}`);
    if (was === 'rundenstart') this.pult?.stadtAn();
    if (s === null || puffer === null) return;
    const jetzt = this.pult!.ctx.currentTime;
    const ab = Math.max(jetzt, this.ansageFrei);
    if (ab - jetzt > 3) return;
    const alt = this.ansageLauf;
    for (const q of alt?.quellen ?? []) q.regler.gain.setTargetAtTime(0, ab, 0.12);
    this.ansageLauf = s.spieleEigen('getroffen', 'ansagen', puffer, { ab });
    this.ansageFrei = ab + Math.min(1.7, puffer.duration * 0.6);
    this.pult!.platzFuerAnsage(ab, puffer.duration * 0.5);
  }

  /**
   * dauer in s: bei 'kauf' und 'countdown' die Zeit bis zum Ende der Phase (sonst 15 bzw. 10), damit der Schluss
   * genau passt; bei 'menue' und 'still' die Länge der Blende.
   */
  musik(stueck: 'menue' | 'kauf' | 'countdown' | 'still', dauer?: number): void {
    this.musiker.wuensche(this.pult, stueck, dauer !== undefined && dauer >= 0 ? dauer : undefined);
  }

  /** Blendet alles Laufende aus (Kartenwechsel), auch Dauerklänge und Musik. */
  stille(): void {
    this.dauerklaenge.stille();
    this.vorgang = null;
    this.stimmen?.stille();
    this.musiker.wuensche(this.pult, 'still', 0.3);
    this.pult?.hallAus();
    this.pult?.stadtAn();
    this.ansageFrei = 0;
  }
}

function neueAusgabe(): AudioContext {
  try {
    return new AudioContext({ latencyHint: 'interactive', sampleRate: 48000 });
  } catch {
    // Manche Geräte erlauben keine eigene Rate.
    return new AudioContext({ latencyHint: 'interactive' });
  }
}
