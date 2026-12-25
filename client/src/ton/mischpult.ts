import type { RaumArt } from './ton.ts';
import type { Vorrat } from './vorrat.ts';

/** Wege durch das Mischpult. Fremde Schüsse werden verdichtet, Schritte laufen immer daran vorbei. */
export type Weg = 'schuesse' | 'schritte' | 'wirkung' | 'umgebung' | 'ueberlader' | 'eigen' | 'direkt' | 'ansagen' | 'musik';

export const RAUMARTEN: readonly RaumArt[] = ['frei', 'gasse', 'raum', 'halle', 'gang'];

/** Hallanteil je Raum. Die Raumantworten haben alle dieselbe Energie. */
const HALL: Record<RaumArt, number> = { frei: 0.2, gasse: 0.34, raum: 0.36, halle: 0.62, gang: 0.5 };

/** Eingebauter Ausgleich des DynamicsCompressorNode bei Knie 0 laut Web-Audio-Spezifikation, als Kehrwert. */
const ohneAusgleich = (schwelle: number, verhaeltnis: number): number => 10 ** ((0.6 * schwelle * (1 - 1 / verhaeltnis)) / 20);

const SCHUSS_SCHWELLE = -11;
const SCHUSS_VERHAELTNIS = 4;
const GRENZE_SCHWELLE = -5;
const GRENZE_VERHAELTNIS = 20;

/** Der Verstärker am Ausgang rechnet bis zum Vierfachen der Vollaussteuerung, danach ist die Kurve flach. */
const KURVE_BIS = 4;

function weicheKurve(): Float32Array<ArrayBuffer> {
  const n = 8193;
  const k = new Float32Array(n);
  const knick = 0.8;
  const raum = 0.985 - knick;
  for (let i = 0; i < n; i++) {
    const x = ((2 * i) / (n - 1) - 1) * KURVE_BIS;
    const a = Math.abs(x);
    k[i] = a <= knick ? x : Math.sign(x) * (knick + raum * Math.tanh((a - knick) / raum));
  }
  return k;
}

/**
 * Feste Verdrahtung vom Weg bis zum Lautsprecher:
 * Welt (Schüsse, Schritte, Wirkung, Umgebung, Überlader, Hall) -> Blendung -> Begrenzer -> weiche Kurve.
 * Eigene Klänge umgehen beide Verdichter, weil deren Vorausschau 6 ms kostet.
 */
export class Mischpult {
  readonly ctx: AudioContext;
  readonly wege: Record<Weg, GainNode>;
  /** Eingänge der fünf Räume. Unbenutzte Räume rechnet der Browser nicht. */
  readonly raeume = {} as Record<RaumArt, GainNode>;
  readonly ausgang: AudioNode;
  private readonly falter = {} as Record<RaumArt, ConvolverNode>;
  private readonly gesamt: GainNode;
  private readonly effekte: readonly GainNode[];
  private readonly musikRegler: GainNode;
  private readonly musikPlatz: GainNode;
  private readonly ansagenRegler: GainNode;
  private readonly umgebungPlatz: GainNode;
  private readonly stadt: GainNode;
  private readonly nachhall: GainNode;
  private readonly blendTief: readonly BiquadFilterNode[];
  private readonly blendPegel: readonly GainNode[];

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    const g = (wert = 1): GainNode => new GainNode(ctx, { gain: wert });
    const kette = (...knoten: AudioNode[]): void => {
      for (let i = 1; i < knoten.length; i++) knoten[i - 1]!.connect(knoten[i]!);
    };

    const kurve = new WaveShaperNode(ctx, { curve: weicheKurve() });
    const vor = g(1 / KURVE_BIS);
    this.gesamt = g();
    kette(this.gesamt, vor, kurve, ctx.destination);
    this.ausgang = kurve;

    const grenze = new DynamicsCompressorNode(ctx, { threshold: GRENZE_SCHWELLE, ratio: GRENZE_VERHAELTNIS, knee: 0, attack: 0.001, release: 0.09 });
    kette(grenze, g(ohneAusgleich(GRENZE_SCHWELLE, GRENZE_VERHAELTNIS)), this.gesamt);

    // Zwei gleiche Blendungen: eine vor dem Begrenzer für die Welt, eine dahinter für eigene Klänge.
    const welt = g();
    const eigen = g();
    const effekteWelt = g();
    const effekteEigen = g();
    const effekteDirekt = g();
    this.effekte = [effekteWelt, effekteEigen, effekteDirekt];
    this.blendTief = [0, 1].map(() => new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 20000, Q: 0.5 }));
    for (const f of this.blendTief) f.frequency.automationRate = 'k-rate';
    this.blendPegel = [g(), g()];
    kette(welt, this.blendTief[0]!, this.blendPegel[0]!, effekteWelt, grenze);
    kette(eigen, this.blendTief[1]!, this.blendPegel[1]!, effekteEigen, this.gesamt);

    const schuesse = g();
    const dichte = new DynamicsCompressorNode(ctx, { threshold: SCHUSS_SCHWELLE, ratio: SCHUSS_VERHAELTNIS, knee: 0, attack: 0.002, release: 0.14 });
    kette(schuesse, dichte, g(ohneAusgleich(SCHUSS_SCHWELLE, SCHUSS_VERHAELTNIS)), welt);

    const umgebung = g();
    this.umgebungPlatz = g();
    this.stadt = g();
    kette(umgebung, this.umgebungPlatz, this.stadt, welt);

    const schritte = g();
    const wirkung = g();
    const ueberlader = g();
    schritte.connect(welt);
    wirkung.connect(welt);
    ueberlader.connect(welt);

    this.nachhall = g();
    this.nachhall.connect(welt);
    for (const art of RAUMARTEN) {
      const ein = g(HALL[art]);
      // Stereo bleibt Stereo, Mono wird auf beide Seiten verteilt; die Antwort ist schon auf Energie 1 gebracht.
      const falter = new ConvolverNode(ctx, { disableNormalization: true });
      kette(ein, falter, this.nachhall);
      this.raeume[art] = ein;
      this.falter[art] = falter;
    }

    const direkt = g();
    kette(direkt, effekteDirekt, this.gesamt);

    const ansagen = g();
    this.ansagenRegler = g();
    kette(ansagen, this.ansagenRegler, grenze);

    const musik = g();
    this.musikPlatz = g();
    this.musikRegler = g();
    kette(musik, this.musikPlatz, this.musikRegler, grenze);

    this.wege = { schuesse, schritte, wirkung, umgebung, ueberlader, eigen, direkt, ansagen, musik };
  }

  /** Setzt die Raumantworten ein, sobald sie gerechnet sind. */
  raeumeEin(vorrat: Vorrat): void {
    for (const art of RAUMARTEN) {
      const f = this.falter[art];
      const a = vorrat.hole(`hall/${art}`);
      if (f.buffer !== null || a === null) continue;
      if (a.sampleRate === this.ctx.sampleRate) {
        f.buffer = a;
        continue;
      }
      // Der Falter verlangt die Rate des Geräts. Bei 44,1 kHz klingt der Raum 8 % größer, das ist egal.
      const b = new AudioBuffer({ length: a.length, numberOfChannels: a.numberOfChannels, sampleRate: this.ctx.sampleRate });
      for (let k = 0; k < a.numberOfChannels; k++) b.copyToChannel(a.getChannelData(k), k);
      f.buffer = b;
    }
  }

  /** Regler von 0 bis 1. Die Potenz macht den Weg gleichmäßiger laut: halb aufgedreht sind -9 dB. */
  lautstaerken(l: { gesamt: number; effekte: number; musik: number; ansagen: number }): void {
    const stelle = (p: AudioParam, x: number): void => {
      p.setTargetAtTime((x > 0 ? Math.min(1, x) : 0) ** 1.5, this.ctx.currentTime, 0.02);
    };
    stelle(this.gesamt.gain, l.gesamt);
    for (const e of this.effekte) stelle(e.gain, l.effekte);
    stelle(this.musikRegler.gain, l.musik);
    stelle(this.ansagenRegler.gain, l.ansagen);
  }

  /** Ein Schritt ist zu hören: Musik und Umgebung machen Platz, bei laufenden Schritten durchgehend statt pumpend. */
  platzFuerSchritt(): void {
    const t = this.ctx.currentTime;
    weiche(this.musikPlatz.gain, t, 0.4, 0.012, 0.42, 0.3);
    weiche(this.umgebungPlatz.gain, t, 0.6, 0.012, 0.42, 0.3);
  }

  /** Unter einer Ansage liegt die Musik leiser. */
  platzFuerAnsage(ab: number, dauer: number): void {
    weiche(this.musikPlatz.gain, ab, 0.4, 0.05, dauer, 0.4);
  }

  blende(staerke: number, sekunden: number): void {
    const t = this.ctx.currentTime;
    const s = Math.min(1, Math.max(0, staerke));
    for (const f of this.blendTief) weiche(f.frequency, t, 20000 * 0.018 ** s, 0.015, sekunden * 0.35, sekunden * 0.3, 20000);
    for (const p of this.blendPegel) weiche(p.gain, t, 1 - 0.78 * s, 0.015, sekunden * 0.35, sekunden * 0.25);
  }

  /** Nach dem Hochgehen fällt die Umgebung in Stille und kommt erst nach `stille` Sekunden zurück. */
  stadtAus(verzug: number, stille: number): void {
    weiche(this.stadt.gain, this.ctx.currentTime + verzug, 0, 0.45, stille, 1.3);
  }
  /** Schneidet ausklingenden Hall ab. Danach bleibt es trocken, bis auch der längste Raum leer ist. */
  hallAus(): void {
    weiche(this.nachhall.gain, this.ctx.currentTime, 0, 0.05, 2.5, 0.1);
  }
  stadtAn(): void {
    const p = this.stadt.gain;
    p.cancelScheduledValues(this.ctx.currentTime);
    p.setTargetAtTime(1, this.ctx.currentTime, 0.3);
  }
}

/** Fährt einen Regler ab `t` auf `wert`, hält ihn `halten` Sekunden und lässt ihn auf `ruhe` zurück. Zeiten sind Zeitkonstanten in s. */
function weiche(p: AudioParam, t: number, wert: number, hin: number, halten: number, zurueck: number, ruhe = 1): void {
  p.cancelScheduledValues(t);
  p.setTargetAtTime(wert, t, hin);
  p.setTargetAtTime(ruhe, t + halten, zurueck);
}
