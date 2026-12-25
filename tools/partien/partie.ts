import { ladeKarte, type KartenId } from '../../shared/karten/index.ts';
import { TAKT_RATE } from '../../shared/sim/bewegung.ts';
import { PH_ENDE, PH_NACHSPIEL, PH_RUNDE, PH_SCHARF } from '../../shared/sim/einsatz.ts';
import { EINSATZ_ANGESCHLOSSEN } from '../../shared/sim/ereignisse.ts';
import { Match } from '../../shared/sim/modi/match.ts';
import { Simulation } from '../../shared/sim/simulation.ts';
import { TEAM_NULLPHASE } from '../../shared/sim/spieler.ts';

export interface RundenBericht {
  /** Stufe und Mannschaft des Siegers, Team, Grund. */
  mannschaft: number;
  team: number;
  grund: number;
  dauer: number;
  angeschlossen: number;
  knoten: number;
  ersterKontakt: number;
  aus: number;
}

export interface WaffenBericht {
  kaeufe: number;
  aus: number;
  schaden: number;
  schuesse: number;
  treffer: number;
  kopf: number;
  /** Runden, in denen jemand diese Waffe zu Beginn trug, und wie viele davon gewonnen wurden. */
  runden: number;
  siege: number;
}

export interface PartieBericht {
  seed: number;
  stufen: [number, number];
  punkte: [number, number];
  runden: RundenBericht[];
  waffen: WaffenBericht[];
  takte: number;
  rechenzeit: number;
  langsamsterTakt: number;
  pruefsumme: number;
  /** Figuren, die in einer Runde ohne Auftrag lange auf der Stelle standen. */
  fest: string[];
}

const neueWaffe = (): WaffenBericht => ({ kaeufe: 0, aus: 0, schaden: 0, schuesse: 0, treffer: 0, kopf: 0, runden: 0, siege: 0 });

/** Spielt ein ganzes Match nur mit Bots und prüft dabei laufend, ob der Zustand plausibel ist. */
export function spielePartie(karte: KartenId, seed: number, stufen: [number, number]): PartieBericht {
  const match = new Match({ stufen });
  const k = ladeKarte(karte);
  const sim = new Simulation({ karte: k, modus: match, seed, plaetze: 10 });
  const runden: RundenBericht[] = [];
  const waffen = sim.daten.waffen.map(neueWaffe);
  const fest: string[] = [];
  let kontakt = -1;
  let angeschlossen = -1;
  let knoten = -1;
  let aus = 0;
  let laufAb = 0;
  let getragen: { nr: number; waffe: number }[] = [];
  let langsam = 0;
  const ort = sim.spieler.map((s) => ({ x: s.x, z: s.z, seit: 0 }));
  const t0 = performance.now();
  const grenze = TAKT_RATE * 60 * 200;
  let phase = match.phase;
  while (match.phase !== PH_ENDE) {
    const a = performance.now();
    sim.schritt([]);
    langsam = Math.max(langsam, performance.now() - a);
    if (sim.takt > grenze) throw new Error(`Match endet nicht: Runde ${match.runde}, Stand ${match.punkte.join(':')}`);
    for (const e of sim.ereignisse) {
      if (e.art === 'treffer') {
        if (kontakt < 0 && e.von >= 0) kontakt = (sim.takt - laufAb) / TAKT_RATE;
        if (e.waffe >= 0) {
          const w = waffen[e.waffe]!;
          w.schaden += e.schaden;
          w.treffer++;
          if (e.zone === 0) w.kopf++;
          if (e.tot) w.aus++;
        }
        if (e.tot) aus++;
      } else if (e.art === 'schuss') waffen[e.abgabe.waffe]!.schuesse++;
      else if (e.art === 'einsatz' && e.was === EINSATZ_ANGESCHLOSSEN) {
        angeschlossen = (sim.takt - laufAb) / TAKT_RATE;
        knoten = match.scharf!.knoten;
      }
    }
    if (sim.takt % TAKT_RATE === 0) pruefeZustand(sim, match);
    if (match.phase !== phase) {
      if (match.phase === PH_RUNDE) {
        laufAb = sim.takt;
        kontakt = -1;
        angeschlossen = -1;
        knoten = -1;
        aus = 0;
        getragen = sim.spieler.map((s) => ({ nr: s.nr, waffe: s.prim !== 255 ? s.prim : s.sek }));
        sim.spieler.forEach((s, i) => (ort[i] = { x: s.x, z: s.z, seit: sim.takt }));
      } else if (match.phase === PH_NACHSPIEL) {
        const e = match.ergebnisse[match.ergebnisse.length - 1]!;
        runden.push({ mannschaft: e.mannschaft, team: e.team, grund: e.grund, dauer: (sim.takt - laufAb) / TAKT_RATE, angeschlossen, knoten, ersterKontakt: kontakt, aus });
        for (const g of getragen) {
          waffen[g.waffe]!.runden++;
          if ((g.nr < 5 ? 0 : 1) === e.mannschaft) waffen[g.waffe]!.siege++;
        }
      }
      phase = match.phase;
    }
    // Wer den Überlader trägt und 25 s lang keinen Meter weit kommt, hängt.
    if ((match.phase === PH_RUNDE || match.phase === PH_SCHARF) && sim.takt % 30 === 0) {
      sim.spieler.forEach((s, i) => {
        const o = ort[i]!;
        if (!s.lebt || !s.ueberlader || s.team !== TEAM_NULLPHASE || match.phase !== PH_RUNDE || (s.x - o.x) ** 2 + (s.z - o.z) ** 2 > 1) ort[i] = { x: s.x, z: s.z, seit: sim.takt };
        else if (sim.takt - o.seit === 25 * TAKT_RATE) fest.push(`Runde ${match.runde}, Platz ${s.nr} bei (${s.x.toFixed(1)}, ${s.y.toFixed(1)}, ${s.z.toFixed(1)})`);
      });
    }
  }
  return { seed, stufen, punkte: [...match.punkte], runden, waffen, takte: sim.takt, rechenzeit: performance.now() - t0, langsamsterTakt: langsam, pruefsumme: sim.pruefsumme(), fest };
}

function pruefeZustand(sim: Simulation, match: Match): void {
  const g = sim.karte.grenzen;
  const r = sim.daten.regeln;
  let ueberlader = sim.dinge.filter((d) => d.art === 2 || d.art === 3).length;
  for (const s of sim.spieler) {
    const wo = `Runde ${match.runde}, Platz ${s.nr}`;
    if (![s.x, s.y, s.z, s.vx, s.vy, s.vz, s.gier, s.neigung].every(Number.isFinite)) throw new Error(`${wo}: ungültige Zahl`);
    if (s.lebt && (s.y < g.min[1] - 2 || s.x < g.min[0] || s.x > g.max[0] || s.z < g.min[2] || s.z > g.max[2])) throw new Error(`${wo}: außerhalb der Karte (${s.x}, ${s.y}, ${s.z})`);
    if (s.geld < 0 || s.geld > r.geldMax || s.lp < 0 || s.lp > 100 || s.ruestung < 0 || s.ruestung > 100) throw new Error(`${wo}: Geld ${s.geld}, LP ${s.lp}, Rüstung ${s.ruestung}`);
    if (s.lebt !== s.lp > 0) throw new Error(`${wo}: lebt ${s.lebt} mit ${s.lp} LP`);
    if (s.ueberlader) ueberlader++;
  }
  if ((match.phase === PH_RUNDE || match.phase === PH_SCHARF) && ueberlader !== 1) throw new Error(`Runde ${match.runde}: ${ueberlader} Überlader im Spiel`);
}
