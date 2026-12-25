import type { Mischpult } from './mischpult.ts';
import type { Vorrat } from './vorrat.ts';

export type Stueck = 'menue' | 'kauf' | 'countdown';

/** Das Menü ist die einzige Stelle ohne Schritte, dort darf die Musik vorn stehen. */
const PEGEL: Record<Stueck, number> = { menue: 1.35, kauf: 1, countdown: 1 };

/**
 * Spielt ein Stück zur Zeit. Kaufphase und Countdown sind auf ihr Ende hin komponiert, deshalb richtet sich der
 * Einsatz nach der Zeit bis zum Ende: Wer später dazukommt, steigt mitten im Stück ein.
 */
export class Musik {
  private wunsch: { stueck: Stueck; ende: number; einblenden: number } | null = null;
  private laeuft: { stueck: Stueck; knoten: AudioBufferSourceNode; regler: GainNode } | null = null;
  private readonly vorrat: Vorrat;

  constructor(vorrat: Vorrat) {
    this.vorrat = vorrat;
  }

  /** `dauer` in s: bei Kaufphase und Countdown die Zeit bis zum Ende, sonst die Länge der Blende. */
  wuensche(pult: Mischpult | null, stueck: Stueck | 'still', dauer: number | undefined): void {
    if (stueck === 'still') {
      this.wunsch = null;
      this.halte(pult, dauer ?? 0.8);
      return;
    }
    if (stueck === 'menue') this.wunsch = { stueck, ende: Infinity, einblenden: dauer ?? 1.5 };
    else this.wunsch = { stueck, ende: performance.now() + 1000 * (dauer ?? (stueck === 'kauf' ? 15 : 10)), einblenden: 0.03 };
    this.pruefe(pult);
  }

  /** Beginnt das gewünschte Stück, sobald Tonausgabe und Klang da sind. */
  pruefe(pult: Mischpult | null): void {
    const w = this.wunsch;
    if (w === null || pult === null || pult.ctx.state !== 'running') return;
    const puffer = this.vorrat.hole(`musik/${w.stueck}`);
    if (puffer === null) return;
    this.wunsch = null;
    if (w.stueck === 'menue' && this.laeuft?.stueck === 'menue') return;
    this.halte(pult, 0.5);
    const { ctx } = pult;
    const jetzt = ctx.currentTime;
    const rest = w.ende === Infinity ? puffer.duration : (w.ende - performance.now()) / 1000;
    if (rest < 0.2) return;
    const verzug = Math.max(0, rest - puffer.duration);
    const einstieg = Math.max(0, puffer.duration - rest);
    const knoten = new AudioBufferSourceNode(ctx, { buffer: puffer, loop: w.stueck === 'menue' });
    const regler = new GainNode(ctx, { gain: 0 });
    knoten.connect(regler).connect(pult.wege.musik);
    knoten.onended = () => regler.disconnect();
    regler.gain.setValueAtTime(0, jetzt + verzug);
    regler.gain.linearRampToValueAtTime(PEGEL[w.stueck], jetzt + verzug + Math.max(0.005, einstieg > 0 ? 0.25 : w.einblenden));
    knoten.start(jetzt + verzug, einstieg);
    this.laeuft = { stueck: w.stueck, knoten, regler };
  }

  private halte(pult: Mischpult | null, blende: number): void {
    const l = this.laeuft;
    this.laeuft = null;
    if (l === null || pult === null) return;
    const t = pult.ctx.currentTime;
    const { gain } = l.regler;
    const wert = gain.value;
    gain.cancelScheduledValues(t);
    gain.setValueAtTime(wert, t);
    gain.linearRampToValueAtTime(0, t + Math.max(0.02, blende));
    l.knoten.stop(t + Math.max(0.02, blende) + 0.05);
  }
}
