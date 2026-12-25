import type { Daten } from '../../shared/daten/daten.ts';
import type { Karte } from '../../shared/karten/karte.ts';
import { TAKT_RATE } from '../../shared/sim/bewegung.ts';
import { TEAM_NULLPHASE } from '../../shared/sim/spieler.ts';
import type { PartieBericht } from './partie.ts';

const GRUENDE = ['ausgeschaltet', 'hochgegangen', 'entladen', 'Zeit'];
const proz = (a: number, b: number): string => (b === 0 ? '–' : `${((100 * a) / b).toFixed(1)} %`);
const mittel = (l: number[]): number => (l.length === 0 ? 0 : l.reduce((a, b) => a + b, 0) / l.length);

export function werteAus(berichte: PartieBericht[], fehler: string[], daten: Daten, karte: Karte, dauer: number): void {
  berichte.sort((a, b) => a.seed - b.seed);
  const runden = berichte.flatMap((b) => b.runden);
  const takte = berichte.reduce((a, b) => a + b.takte, 0);
  const rechen = berichte.reduce((a, b) => a + b.rechenzeit, 0);
  console.log(`${berichte.length} Matches, ${runden.length} Runden, ${fehler.length} Fehler, ${dauer.toFixed(0)} s (${(rechen / takte).toFixed(3)} ms je Takt, langsamster ${Math.max(0, ...berichte.map((b) => b.langsamsterTakt)).toFixed(1)} ms, Spielzeit je Match ${(takte / berichte.length / TAKT_RATE / 60).toFixed(0)} min)`);
  for (const f of fehler.slice(0, 5)) console.log(f);
  const n = runden.filter((r) => r.team === TEAM_NULLPHASE).length;
  console.log(`Nullphase gewinnt ${proz(n, runden.length)} der Runden. ${GRUENDE.map((g, i) => `${g} ${proz(runden.filter((r) => r.grund === i).length, runden.length)}`).join(', ')}`);
  const an = runden.filter((r) => r.angeschlossen >= 0);
  console.log(
    `Angeschlossen in ${proz(an.length, runden.length)}, nach ${mittel(an.map((r) => r.angeschlossen)).toFixed(0)} s, ${karte.knoten.map((k, i) => `${k.id} ${proz(an.filter((r) => r.knoten === i).length, an.length)} (Nullphase gewinnt ${proz(an.filter((r) => r.knoten === i && r.team === TEAM_NULLPHASE).length, an.filter((r) => r.knoten === i).length)})`).join(', ')}`,
  );
  console.log(`Runde dauert ${mittel(runden.map((r) => r.dauer)).toFixed(0)} s, erster Treffer nach ${mittel(runden.filter((r) => r.ersterKontakt >= 0).map((r) => r.ersterKontakt)).toFixed(1)} s, ${mittel(runden.map((r) => r.aus)).toFixed(1)} Ausgeschaltete`);
  const [s0, s1] = berichte[0]?.stufen ?? [0, 0];
  if (s0 !== s1) {
    const m0 = runden.filter((r) => r.mannschaft === 0).length;
    console.log(`Stufe ${s0} gegen ${s1}: ${proz(m0, runden.length)} der Runden, ${berichte.filter((b) => b.punkte[0] > b.punkte[1]).length} von ${berichte.length} Matches`);
  }
  console.log('Waffe      Runden  Siegquote  Aus/Runde  Schaden/Schuss  Treffer  Kopf');
  daten.waffen.forEach((w, i) => {
    let r = 0;
    let s = 0;
    let aus = 0;
    let sch = 0;
    let schaden = 0;
    let tr = 0;
    let ko = 0;
    for (const b of berichte) {
      const x = b.waffen[i]!;
      r += x.runden;
      s += x.siege;
      aus += x.aus;
      sch += x.schuesse;
      schaden += x.schaden;
      tr += x.treffer;
      ko += x.kopf;
    }
    if (r + aus === 0) return;
    console.log(`${w.name.padEnd(12)}${String(r).padStart(5)}${proz(s, r).padStart(10)}${(aus / Math.max(1, r)).toFixed(2).padStart(10)}${(schaden / Math.max(1, sch)).toFixed(1).padStart(14)}${proz(tr, sch).padStart(12)}${proz(ko, tr).padStart(9)}`);
  });
  const fest = berichte.flatMap((b) => b.fest.map((f) => `Seed ${b.seed}: ${f}`));
  if (fest.length > 0) console.log(`Lange auf der Stelle: ${fest.length}\n  ${fest.slice(0, 12).join('\n  ')}`);
}
