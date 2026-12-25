import type { Mischpult, Weg } from './mischpult.ts';
import { klangbild, type Klangbild } from './raumklang.ts';
import { pegelIn, type Hoerweite } from './reichweiten.ts';
import type { Ort, RaumArt, TonUmgebung } from './ton.ts';

/** Vorrang und Höchstzahl je Klasse. Bei Gedränge weicht der niedrigste Rang zuerst. */
const KLASSEN = {
  getroffen: { rang: 11, hoechstens: 2 },
  ueberlader: { rang: 10, hoechstens: 5 },
  schritt: { rang: 9, hoechstens: 8 },
  schuss: { rang: 8, hoechstens: 10 },
  kapsel: { rang: 7, hoechstens: 6 },
  figur: { rang: 6, hoechstens: 5 },
  hand: { rang: 5, hoechstens: 5 },
  glas: { rang: 4, hoechstens: 3 },
  einschlag: { rang: 2, hoechstens: 7 },
  lampe: { rang: 1, hoechstens: 6 },
} as const;
export type Klasse = keyof typeof KLASSEN;

const STIMMEN = 28;
/** Leiser als das (−66 dB) lohnt keine Stimme. */
const UNHOERBAR = 0.0005;
/** Augenhöhe in m: Schritte entstehen am Boden, Stockwerke vergleicht man von Ohr zu Ohr. */
const OHRHOEHE = 1.6;
/** Schüsse derselben Waffe innerhalb dieser Strecke (m) und Zeit (s) gehören zu einem Schützen. */
const GLEICHER_SCHUETZE = 3;
const FEUERPAUSE = 0.6;

export interface Hoerer {
  x: number;
  y: number;
  z: number;
  raum: RaumArt;
}

/** Filter, Pegel und Ortung für eine Quelle im Raum. Einmal gebaut, wird sie immer wieder benutzt. */
export class Raumkette {
  readonly ein: GainNode;
  private readonly tief: BiquadFilterNode;
  private readonly unten: BiquadFilterNode;
  private readonly oben: BiquadFilterNode;
  private readonly pegel: GainNode;
  private readonly hall: GainNode;
  private readonly mitOrt: boolean;
  private richtung: PannerNode | null = null;
  private readonly pult: Mischpult;
  private raeume = '';

  constructor(pult: Mischpult, mitOrt: boolean) {
    this.pult = pult;
    this.mitOrt = mitOrt;
    const { ctx } = pult;
    this.ein = new GainNode(ctx);
    this.tief = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 20000, Q: 0.6 });
    this.unten = new BiquadFilterNode(ctx, { type: 'lowshelf', frequency: 300 });
    this.oben = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 2800 });
    for (const p of [this.tief.frequency, this.unten.gain, this.oben.gain]) p.automationRate = 'k-rate';
    this.pegel = new GainNode(ctx);
    this.hall = new GainNode(ctx, { gain: 0 });
    this.ein.connect(this.tief).connect(this.unten).connect(this.oben);
    this.oben.connect(this.pegel);
    this.oben.connect(this.hall);
  }

  ort(x: number, y: number, z: number): void {
    const r = this.richtung;
    if (r === null) return;
    r.positionX.value = x;
    r.positionY.value = y;
    r.positionZ.value = z;
  }

  /**
   * Verbindet mit Weg und Räumen. Jeder neue Klang braucht einen frischen Richtungsknoten: Chrome blendet einen
   * benutzten 43 ms lang aus der alten Richtung herüber, der Anschlag käme von der falschen Seite.
   */
  leite(weg: Weg, raeume: readonly RaumArt[], ort: Ort | null): void {
    this.pegel.disconnect();
    this.richtung?.disconnect();
    if (this.mitOrt && ort !== null) {
      // Die Entfernung rechnet das Spiel selbst, der Knoten liefert nur die Richtung.
      this.richtung = new PannerNode(this.pult.ctx, { panningModel: 'HRTF', distanceModel: 'linear', rolloffFactor: 0, positionX: ort[0], positionY: ort[1], positionZ: ort[2] });
      this.pegel.connect(this.richtung).connect(this.pult.wege[weg]);
    } else this.pegel.connect(this.pult.wege[weg]);
    const neu = raeume.join();
    if (neu === this.raeume) return;
    this.raeume = neu;
    this.hall.disconnect();
    for (const r of new Set(raeume)) this.hall.connect(this.pult.raeume[r]);
  }

  /** `glatt` ist die Zeitkonstante in s, 0 stellt sofort um. */
  stelle(b: Klangbild, glatt: number): void {
    const t = this.pult.ctx.currentTime;
    const setze = (p: AudioParam, wert: number): void => {
      if (glatt > 0) p.setTargetAtTime(wert, t, glatt);
      else p.cancelScheduledValues(0).setValueAtTime(wert, t);
    };
    setze(this.pegel.gain, b.pegel);
    setze(this.hall.gain, b.hall);
    setze(this.tief.frequency, b.grenze);
    setze(this.unten.gain, b.unten);
    setze(this.oben.gain, b.oben);
  }

  /** Blendet aus, ohne den Klang dabei zu verfärben. */
  verstumme(glatt: number): void {
    const t = this.pult.ctx.currentTime;
    this.pegel.gain.setTargetAtTime(0, t, glatt);
    this.hall.gain.setTargetAtTime(0, t, glatt);
  }

  loese(): void {
    this.ein.disconnect();
    this.pegel.disconnect();
    this.richtung?.disconnect();
    this.hall.disconnect();
  }
}

export interface Teilklang {
  puffer: AudioBuffer;
  pegel: number;
}

export interface Auftritt {
  klasse: Klasse;
  weg: Weg;
  ort: Ort;
  weite: Hoerweite;
  klaenge: readonly Teilklang[];
  /** Tonhöhe, 1 ist unverändert. */
  rate?: number;
  /** Zusätzliche Lautstärke, für kurze Klänge auch über 1. */
  pegel?: number;
  /** Quelle liegt am Boden, z. B. Füße. */
  boden?: boolean;
  /** Gleicher Schlüssel nahe am letzten Ort nutzt dieselbe Stimme weiter und blendet deren Rest aus. */
  schuetze?: string;
  endlos?: boolean;
}

interface Quelle {
  knoten: AudioBufferSourceNode;
  regler: GainNode;
}

class Stimme {
  readonly kette: Raumkette;
  quellen: Quelle[] = [];
  klasse: Klasse = 'lampe';
  nr = 0;
  ab = 0;
  ende = 0;
  laut = 0;
  schuetze = '';
  ort: Ort = [0, 0, 0];
  weite: Hoerweite | null = null;
  boden = false;
  verdeckung = 0;
  geprueft = 0;

  constructor(pult: Mischpult) {
    this.kette = new Raumkette(pult, true);
  }
}

/** Verweis auf einen laufenden Klang. Wird die Stimme neu vergeben, zeigt er ins Leere. */
export interface Lauf {
  nr: number;
  quellen: readonly Quelle[];
}

/** Verwaltet alle verorteten Klänge und die eigenen ohne Ort. */
export class Stimmen {
  private readonly pult: Mischpult;
  private readonly umgebung: TonUmgebung;
  private readonly hoerer: Hoerer;
  private readonly liste: Stimme[];
  private readonly eigene: { klasse: Klasse; quelle: Quelle; ende: number }[] = [];
  /** Der erste HRTF-Knoten lässt den Browser die Ohrkurven laden. Bis dahin klänge alles aus der Mitte. */
  readonly vorlauf: PannerNode;
  private zaehler = 0;
  /** Zuletzt geprüfte Orte: Folgen Schritte dicht aufeinander, gleitet die Verdeckung statt zu springen. */
  private readonly gemerkt: { ort: Ort; zeit: number; v: number }[] = [];

  constructor(pult: Mischpult, umgebung: TonUmgebung, hoerer: Hoerer) {
    this.pult = pult;
    this.umgebung = umgebung;
    this.hoerer = hoerer;
    this.liste = Array.from({ length: STIMMEN }, () => new Stimme(pult));
    this.vorlauf = new PannerNode(pult.ctx, { panningModel: 'HRTF' });
  }

  weit(ort: Ort): number {
    const h = this.hoerer;
    return Math.hypot(ort[0] - h.x, ort[1] - h.y, ort[2] - h.z);
  }

  raumVon(ort: Ort): RaumArt {
    try {
      return this.umgebung.raum(ort[0], ort[1], ort[2]);
    } catch {
      return 'frei';
    }
  }

  /** Verdeckung vom Hörer zur Quelle. Bodenquellen werden angehoben, sonst träfe der Strahl den Boden selbst. */
  verdeckt(ort: Ort, boden: boolean): number {
    const h = this.hoerer;
    try {
      const v = this.umgebung.verdeckung(ort[0], ort[1] + (boden ? 0.4 : 0), ort[2], h.x, h.y, h.z);
      return v > 0 ? Math.min(1, v) : 0;
    } catch {
      return 0;
    }
  }

  private weicheVerdeckung(ort: Ort, boden: boolean, jetzt: number): number {
    let v = this.verdeckt(ort, boden);
    const i = this.gemerkt.findIndex((m) => jetzt - m.zeit < 0.8 && Math.hypot(m.ort[0] - ort[0], m.ort[1] - ort[1], m.ort[2] - ort[2]) < 2.6);
    if (i >= 0) {
      v = 0.35 * this.gemerkt[i]!.v + 0.65 * v;
      this.gemerkt.splice(i, 1);
    }
    this.gemerkt.push({ ort, zeit: jetzt, v });
    if (this.gemerkt.length > 24) this.gemerkt.shift();
    return v;
  }

  private bild(s: { ort: Ort; weite: Hoerweite; boden: boolean; verdeckung: number }): Klangbild {
    const hoehe = s.ort[1] + (s.boden ? OHRHOEHE : 0) - this.hoerer.y;
    return klangbild(s.weite, this.weit(s.ort), hoehe, s.verdeckung);
  }

  /** Startet einen Klang im Raum. Liefert null, wenn er nicht zu hören wäre oder keine Stimme frei ist. */
  spiele(a: Auftritt): Lauf | null {
    const jetzt = this.pult.ctx.currentTime;
    const laut = pegelIn(a.weite, this.weit(a.ort)) * (a.pegel ?? 1);
    // Verneint geprüft, damit auch NaN hier endet.
    if (!(laut >= UNHOERBAR) || a.klaenge.length === 0) return null;

    const alt = a.schuetze === undefined ? undefined : this.liste.find((s) => s.schuetze === a.schuetze && jetzt - s.ab < FEUERPAUSE && Math.hypot(s.ort[0] - a.ort[0], s.ort[1] - a.ort[1], s.ort[2] - a.ort[2]) < GLEICHER_SCHUETZE);
    const s = alt ?? this.vergib(a.klasse, laut, jetzt);
    if (s === null) return null;
    // Der Rest des vorigen Schusses geht im neuen unter, eine geraubte Stimme verstummt sofort.
    this.blendeAus(s.quellen, alt === undefined ? 0.004 : 0.05);

    s.klasse = a.klasse;
    s.nr = ++this.zaehler;
    s.ab = s.geprueft = jetzt;
    s.laut = laut;
    s.schuetze = a.schuetze ?? '';
    s.ort = a.ort;
    s.weite = a.weite;
    s.boden = a.boden === true;
    s.verdeckung = this.weicheVerdeckung(a.ort, s.boden, jetzt);
    const bild = this.bild(s as { ort: Ort; weite: Hoerweite; boden: boolean; verdeckung: number });
    if (alt === undefined) s.kette.leite(a.weg, [this.raumVon(a.ort), this.hoerer.raum], a.ort);
    else s.kette.ort(a.ort[0], a.ort[1], a.ort[2]);
    s.kette.stelle(bild, 0);

    const rate = a.rate ?? 1;
    s.quellen = a.klaenge.filter((k) => k.pegel > 0.004).map((k) => this.quelle(k.puffer, k.pegel * (a.pegel ?? 1), rate, s.kette.ein, a.endlos === true));
    s.ende = a.endlos === true ? Infinity : jetzt + Math.max(0, ...a.klaenge.map((k) => k.puffer.duration)) / rate;
    return { nr: s.nr, quellen: s.quellen };
  }

  /** Freie Stimme, sonst die unwichtigste. Null, wenn alles Laufende wichtiger ist. */
  private vergib(klasse: Klasse, laut: number, jetzt: number): Stimme | null {
    const { rang, hoechstens } = KLASSEN[klasse];
    let frei: Stimme | null = null;
    let leiseste: Stimme | null = null;
    let opfer: Stimme | null = null;
    let anzahl = 0;
    // Was gerade erst anfing, ist wichtiger als ein Ausklang.
    const wert = (s: Stimme): number => s.laut * (s.ende === Infinity ? 1 : Math.max(0.05, (s.ende - jetzt) / (s.ende - s.ab)));
    for (const s of this.liste) {
      if (s.ende <= jetzt) {
        frei ??= s;
        continue;
      }
      if (s.klasse === klasse) {
        anzahl++;
        if (leiseste === null || wert(s) < wert(leiseste)) leiseste = s;
      }
      const r = KLASSEN[s.klasse].rang;
      if (r > rang) continue;
      const bisher = opfer === null ? Infinity : KLASSEN[opfer.klasse].rang;
      if (r < bisher || (r === bisher && wert(s) < wert(opfer!))) opfer = s;
    }
    if (anzahl >= hoechstens) return leiseste !== null && wert(leiseste) < laut ? leiseste : null;
    if (frei !== null) return frei;
    if (opfer === null) return null;
    return KLASSEN[opfer.klasse].rang < rang || wert(opfer) < laut ? opfer : null;
  }

  private quelle(puffer: AudioBuffer, pegel: number, rate: number, ziel: AudioNode, endlos = false, ab = 0): Quelle {
    const { ctx } = this.pult;
    const knoten = new AudioBufferSourceNode(ctx, { buffer: puffer, playbackRate: rate, loop: endlos });
    const regler = new GainNode(ctx, { gain: pegel });
    knoten.connect(regler).connect(ziel);
    knoten.onended = () => regler.disconnect();
    knoten.start(ab);
    return { knoten, regler };
  }

  private blendeAus(quellen: readonly Quelle[], glatt: number): void {
    const t = this.pult.ctx.currentTime;
    for (const q of quellen) {
      q.regler.gain.setTargetAtTime(0, t, glatt);
      q.knoten.stop(t + glatt * 7);
    }
  }

  /** Klang ohne Ort: eigene Figur, Rückmeldung, Oberfläche. `hall` ist der Anteil, der in den Raum geht, `ab` der Beginn. */
  spieleEigen(klasse: Klasse, weg: Weg, puffer: AudioBuffer | null, o: { pegel?: number; rate?: number; hall?: number; ab?: number } = {}): Lauf | null {
    const pegel = o.pegel ?? 1;
    if (puffer === null || !(pegel > 0)) return null;
    const jetzt = this.pult.ctx.currentTime;
    const quelle = this.quelle(puffer, pegel, o.rate ?? 1, this.pult.wege[weg], false, o.ab);
    if (o.hall !== undefined && o.hall > 0) {
      const hall = new GainNode(this.pult.ctx, { gain: o.hall });
      quelle.regler.connect(hall).connect(this.pult.raeume[this.hoerer.raum]);
      quelle.knoten.onended = () => {
        quelle.regler.disconnect();
        hall.disconnect();
      };
    }
    for (let i = this.eigene.length - 1; i >= 0; i--) if (this.eigene[i]!.ende <= jetzt) this.eigene.splice(i, 1);
    // Wie bei fremden Schützen geht der Rest des vorigen Schusses im neuen unter, sonst türmt sich Dauerfeuer auf.
    const alt = klasse === 'schuss' ? this.eigene.findIndex((e) => e.klasse === klasse) : -1;
    if (alt >= 0) this.blendeAus(this.eigene.splice(alt, 1).map((e) => e.quelle), 0.05);
    this.eigene.push({ klasse, quelle, ende: Math.max(jetzt, o.ab ?? 0) + puffer.duration / (o.rate ?? 1) });
    return { nr: ++this.zaehler, quellen: [quelle] };
  }

  laeuft(lauf: Lauf | null): boolean {
    return lauf !== null && this.liste.some((s) => s.nr === lauf.nr && s.ende > this.pult.ctx.currentTime);
  }

  beende(lauf: Lauf | null, glatt: number): void {
    if (lauf === null) return;
    this.blendeAus(lauf.quellen, glatt);
    const s = this.liste.find((x) => x.nr === lauf.nr);
    if (s !== undefined) s.ende = Math.min(s.ende, this.pult.ctx.currentTime + glatt * 7);
  }

  /** Lange Klänge folgen dem Hörer: höchstens zehnmal je Sekunde, weich nachgeführt. */
  fuehreNach(): void {
    const jetzt = this.pult.ctx.currentTime;
    for (const s of this.liste) {
      if (s.ende <= jetzt + 0.15 || jetzt - s.geprueft < 0.1 || s.weite === null) continue;
      s.geprueft = jetzt;
      s.verdeckung = this.verdeckt(s.ort, s.boden);
      s.kette.stelle(this.bild(s as { ort: Ort; weite: Hoerweite; boden: boolean; verdeckung: number }), 0.09);
    }
  }

  stille(): void {
    for (const s of this.liste) {
      this.blendeAus(s.quellen, 0.05);
      s.quellen = [];
      s.ende = 0;
    }
    this.blendeAus(this.eigene.map((e) => e.quelle), 0.05);
    this.eigene.length = 0;
  }

  /** Belegte Stimmen, für Messungen. */
  get belegt(): number {
    return this.liste.filter((s) => s.ende > this.pult.ctx.currentTime).length;
  }
}
