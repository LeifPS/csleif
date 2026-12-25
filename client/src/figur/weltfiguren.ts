/** Zeichnet alle anderen Figuren, ihre Waffen und alles, was lose in der Welt liegt. */
import type { MeshBasicNodeMaterial, Scene, Vector3 } from 'three/webgpu';
import { KEINE_WAFFE, ZANGE, neueDaten } from '../../../shared/daten/daten.ts';
import { leererAnderer, type Klient } from '../../../shared/netz/klient.ts';
import type { AndererZustand } from '../../../shared/netz/nachrichten.ts';
import { D_SCHARF, D_UEBERLADER, D_WAFFE } from '../../../shared/sim/dinge.ts';
import { ANZAHL_GELENKE, G_BECKEN, G_BRUST_OBEN, G_ELLBOGEN_L, G_ELLBOGEN_R, G_FUSS_L, G_FUSS_R, G_HAND_L, G_HAND_R, G_KNIE_L, G_KNIE_R, berechneHaltung } from '../../../shared/sim/haltung.ts';
import { HAND_ANSCHLIESSEN, HAND_ENTLADEN, HAND_NACHLADEN, HAND_PATRONEN, HAND_ZIEHEN } from '../../../shared/sim/spieler.ts';
import type { FigurenAnzeige } from '../bild/buehne.ts';
import { LichtSpur, neuesPunktlicht, type Lichtanlage } from '../bild/lichtanlage.ts';
import { Bodenschatten } from './bodenschatten.ts';
import { FIGUR_TEILE, JE_TEIL, ZAHL_TEILE, figurMatrizen, haltWaffe, neueLage, punktIn, schreibe, type GriffDaten, type Haende, type HaltungsAktion, type Lage } from './haltungsbild.ts';
import type { ModellPaket } from './modelle.ts';
import { LAGE_FIGUR, LAGE_WAFFE, LICHT_DING, LICHT_FIGUR, MAX_DINGE, MAX_FIGUREN, Stapel, lagen, setzeLicht, weltStoff, type Leuchtzustand } from './stapel.ts';
import { teamLicht } from './teamfarben.ts';
import { Zusammensacken } from './zusammensacken.ts';

const PI = Math.PI;

class Figur {
  readonly z = leererAnderer();
  readonly g = new Float64Array(ANZAHL_GELENKE * 3);
  readonly waffe: Lage = neueLage();
  readonly haende: Haende = { links: neueLage(), rechts: neueLage() };
  readonly spur = new LichtSpur();
  readonly fall = new Zusammensacken();
  readonly akt: HaltungsAktion = { gesenkt: 0, laden: 0, stoss: 0, schlag: 0 };
  team = 0;
  platz: number;
  /** Steht oder läuft und wird vom Raum gemeldet. */
  da = false;
  liegt = false;
  zuletzt = -1e9;
  stossTempo = 0;
  schlagAb = -1e9;
  blitz = 0;
  muendung: [number, number, number] = [0, 0, 0];

  constructor(platz: number) {
    this.platz = platz;
  }
}

/** Kurve 0 → 1 → 0 mit weichem Anfang und Ende. */
const buckel = (t: number, auf: number, ab: number): number => {
  const s = (x: number): number => {
    const c = Math.max(0, Math.min(1, x));
    return c * c * (3 - 2 * c);
  };
  return s(t / auf) * (1 - s((t - (1 - ab)) / ab));
};

export class WeltFiguren implements FigurenAnzeige {
  private readonly material: MeshBasicNodeMaterial = weltStoff();
  private readonly teams: Record<number, Stapel>;
  private readonly waffen = new Map<string, Stapel>();
  private readonly griffe = new Map<string, GriffDaten & { muendung: number[] }>();
  private readonly figuren = new Map<number, Figur>();
  private readonly frei = Array.from({ length: MAX_FIGUREN }, (_, i) => MAX_FIGUREN - 1 - i);
  private readonly schatten: Bodenschatten;
  private readonly licht = neuesPunktlicht();
  private readonly dingSpur = new Map<number, LichtSpur>();
  private readonly leucht: Leuchtzustand = { farbe: [1, 1, 1], streifen: 1, saum: 0, mindest: 0, blitz: 0 };
  private readonly welt: () => Klient['welt'];
  private daten = neueDaten();

  constructor(szene: Scene, paket: ModellPaket, welt: () => Klient['welt']) {
    this.welt = welt;
    this.schatten = new Bodenschatten(szene);
    const figur = (team: number): Stapel => new Stapel(FIGUR_TEILE.map((t, i) => ({ netz: paket.netze[`figur${team}-${t}`]!, teil: i })), MAX_FIGUREN, this.material);
    this.teams = { 1: figur(1), 2: figur(2) };
    for (const [id, z] of Object.entries(paket.zusatz)) {
      this.waffen.set(id, new Stapel([{ netz: paket.netze[`waffe-${id}`]!, teil: 0 }], MAX_FIGUREN + MAX_DINGE, this.material));
      this.griffe.set(id, { haltung: z.haltung, vorne: z.vorne, magazin: z.magazin, muendung: z.muendung });
    }
    for (const s of this.stapel()) szene.add(s.mesh);
  }

  private *stapel(): Iterable<Stapel> {
    yield* Object.values(this.teams);
    yield* this.waffen.values();
  }

  private figur(nr: number): Figur | null {
    const f = this.figuren.get(nr);
    if (f !== undefined) return f;
    const platz = this.frei.pop();
    if (platz === undefined) return null;
    const neu = new Figur(platz);
    this.figuren.set(nr, neu);
    return neu;
  }

  zeige(k: Klient, jetzt: number, dt: number, licht: Lichtanlage): void {
    this.daten = k.daten;
    for (const s of this.stapel()) s.beginne();
    this.schatten.beginne();
    for (const nr of k.andere.keys()) {
      const f = this.figur(nr);
      if (f === null) continue;
      f.da = k.holeAnderen(nr, jetzt, f.z);
      if (f.da) f.zuletzt = jetzt;
    }
    for (const [nr, f] of this.figuren) {
      if (!k.andere.has(nr) && !f.liegt) {
        this.figuren.delete(nr);
        this.frei.push(f.platz);
        continue;
      }
      const m = k.mitspieler.find((x) => x.nr === nr);
      if (m !== undefined) f.team = m.team;
      this.zeigeFigur(k, f, jetzt, dt, licht);
    }
    this.zeigeDinge(k, jetzt, dt, licht);
    for (const s of this.stapel()) s.beende();
    this.schatten.beende();
  }

  private zeigeFigur(k: Klient, f: Figur, jetzt: number, dt: number, licht: Lichtanlage): void {
    // Kurz bevor die Meldung vom Ausschalten kommt, fehlt die Figur schon: Das überbrückt sie stehend.
    if (!f.liegt && !f.da && jetzt - f.zuletzt > 250) return;
    f.stossTempo *= Math.exp(-dt * 14);
    f.blitz *= Math.exp(-dt * 11);
    const l = this.leucht;
    const farbe = teamLicht(f.team);
    if (f.liegt) {
      const w = this.welt();
      if (w !== null) f.fall.rechne(dt, w);
      figurMatrizen(f.fall.g, null, null, lagen, LAGE_FIGUR(f.platz) * JE_TEIL);
      const t = f.fall.alter;
      // Die Streifen gehen flackernd aus, dann bleibt nur ein schwacher Rest.
      const flackern = t < 0.9 ? (Math.sin(t * 61) + Math.sin(t * 97 + 1) > 0.2 - t ? 1 : 0.12) * (1 - t / 0.9) : 0;
      l.streifen = 0.03 + flackern;
      l.saum = 0.18 * Math.max(0, 1 - t);
      l.mindest = 0.012;
    } else {
      this.stelle(k, f, jetzt);
      l.streifen = 1;
      l.saum = 0.26;
      l.mindest = 0.035;
    }
    l.farbe = farbe;
    l.blitz = f.blitz;
    const g = f.liegt ? f.fall.g : f.g;
    const w = this.welt();
    if (w !== null) {
      const wirf = (i: number, hoch: number, radius: number, deckung: number): void => this.schatten.wirf(w, g[i * 3]!, g[i * 3 + 1]! + hoch, g[i * 3 + 2]!, radius, deckung);
      if (f.liegt) {
        wirf(G_BRUST_OBEN, 0.05, 0.46, 0.9);
        wirf(G_BECKEN, 0.05, 0.42, 0.9);
        wirf(G_KNIE_L, 0.05, 0.24, 0.6);
        wirf(G_KNIE_R, 0.05, 0.24, 0.6);
      } else {
        wirf(G_BECKEN, 0, 0.5, 1);
        wirf(G_FUSS_L, 0.05, 0.27, 0.85);
        wirf(G_FUSS_R, 0.05, 0.27, 0.85);
      }
    }
    licht.beleuchte(g[6]!, g[7]!, g[8]!, f.spur, dt, this.licht);
    setzeLicht(LICHT_FIGUR(f.platz), this.licht, l);
    (this.teams[f.team] ?? this.teams[2]!).nimm(LAGE_FIGUR(f.platz), LICHT_FIGUR(f.platz));
  }

  /** Haltung, Hände und Waffe einer stehenden Figur. */
  private stelle(k: Klient, f: Figur, jetzt: number): void {
    const z = f.z;
    berechneHaltung(z, k.daten, f.g);
    const id = z.waffe === KEINE_WAFFE ? (z.ueberlader ? 'ueberlader' : 'zange') : (k.daten.waffen[z.waffe]?.id ?? 'zange');
    const griff = this.griffe.get(id)!;
    const a = f.akt;
    const h = z.handAnteil;
    a.laden = z.hand === HAND_NACHLADEN ? buckel(h, 0.22, 0.25) : z.hand === HAND_PATRONEN ? 0.5 + 0.5 * Math.sin(h * 2 * PI) : 0;
    a.gesenkt = z.hand === HAND_ZIEHEN ? 1 - Math.min(1, h * 1.15) : z.hand === HAND_ANSCHLIESSEN || z.hand === HAND_ENTLADEN ? 0.8 : z.hand === HAND_NACHLADEN ? 0.22 * buckel(h, 0.2, 0.2) : 0;
    a.stoss = Math.min(0.06, f.stossTempo);
    const s = (jetzt - f.schlagAb) / 380;
    a.schlag = s < 1 ? Math.sin(Math.min(1, s * 1.4) * PI) : 0;
    haltWaffe(f.g, z.gier, z.neigung, griff, a, f.waffe, f.haende);
    figurMatrizen(f.g, f.haende, z, lagen, LAGE_FIGUR(f.platz) * JE_TEIL);
    f.muendung = punktIn(f.waffe, griff.muendung);
    if (id !== 'ueberlader') {
      const p = LAGE_WAFFE(f.platz);
      schreibe(lagen, p * JE_TEIL, f.waffe.ort, f.waffe.rechts, f.waffe.oben, f.waffe.hinten);
      this.waffen.get(id)!.nimm(p, LICHT_FIGUR(f.platz));
    }
    if (z.ueberlader) this.zeigeUeberladerAmRuecken(f);
  }

  /** Wer den Überlader trägt, hat ihn quer auf dem Rücken. */
  private zeigeUeberladerAmRuecken(f: Figur): void {
    const b = LAGE_FIGUR(f.platz) * JE_TEIL + FIGUR_TEILE.indexOf('brust') * JE_TEIL;
    const p = LAGE_WAFFE(MAX_FIGUREN + MAX_DINGE);
    const zeile = (i: number): number => lagen[b + i]!;
    const achse = (i: number): [number, number, number] => [zeile(i), zeile(4 + i), zeile(8 + i)];
    const [r, o, h] = [achse(0), achse(1), achse(2)];
    const s = 0.72;
    const ort: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < 3; i++) ort[i] = zeile(i * 4 + 3) + o[i]! * -0.26 + h[i]! * 0.3;
    schreibe(lagen, p * JE_TEIL, ort, [r[0] * s, r[1] * s, r[2] * s], [o[0] * s, o[1] * s, o[2] * s], [h[0] * s, h[1] * s, h[2] * s]);
    this.waffen.get('ueberlader')!.nimm(p, LICHT_FIGUR(f.platz));
  }

  private zeigeDinge(k: Klient, jetzt: number, dt: number, licht: Lichtanlage): void {
    let i = 0;
    const anteil = Math.max(0, Math.min(1, k.anzeigeTakt(jetzt) - Math.floor(k.anzeigeTakt(jetzt))));
    for (const [nr, d] of k.dinge) {
      if (i >= MAX_DINGE) break;
      const { d: q } = d;
      const mische = (a: number, b: number): number => (q.ruht ? b : a + (b - a) * anteil);
      const x = mische(d.vx, q.x);
      const y = mische(d.vy, q.y);
      const z = mische(d.vz, q.z);
      const id = q.art === D_WAFFE ? (k.daten.waffen[q.wert]?.id ?? 'zange') : q.art === D_UEBERLADER || q.art === D_SCHARF ? 'ueberlader' : (k.daten.waffen[ZANGE]?.id ?? 'zange');
      const st = this.waffen.get(id);
      if (st === undefined) continue;
      let spur = this.dingSpur.get(nr);
      if (spur === undefined) this.dingSpur.set(nr, (spur = new LichtSpur()));
      const s = Math.sin(q.gier);
      const c = Math.cos(q.gier);
      const p = LAGE_WAFFE(MAX_FIGUREN + i);
      // Waffen liegen auf der rechten Seite, der Überlader steht.
      if (id === 'ueberlader') schreibe(lagen, p * JE_TEIL, [x, y, z], [c, 0, -s], [0, 1, 0], [s, 0, c]);
      else schreibe(lagen, p * JE_TEIL, [x, y + 0.03, z], [0, -1, 0], [c, 0, -s], [s, 0, c]);
      const w = this.welt();
      if (w !== null) this.schatten.wirf(w, x, y + 0.1, z, 0.34, 0.6);
      licht.beleuchte(x, y + 0.15, z, spur, dt, this.licht);
      const l = this.leucht;
      l.farbe = teamLicht(id === 'ueberlader' ? 1 : 0);
      l.streifen = 1;
      l.saum = id === 'ueberlader' ? 0.5 : 0.16;
      l.mindest = 0.04;
      l.blitz = 0;
      setzeLicht(LICHT_DING(i), this.licht, l);
      st.nimm(p, LICHT_DING(i));
      i++;
    }
    if (this.dingSpur.size > k.dinge.size) for (const nr of this.dingSpur.keys()) if (!k.dinge.has(nr)) this.dingSpur.delete(nr);
  }

  muendung(nr: number, aus: Vector3): boolean {
    const f = this.figuren.get(nr);
    if (f === undefined || f.liegt || !f.da) return false;
    aus.set(...f.muendung);
    return true;
  }

  schuss(nr: number): void {
    const f = this.figuren.get(nr);
    if (f === undefined) return;
    f.stossTempo = Math.min(0.08, f.stossTempo + 0.035);
    if (f.z.waffe === ZANGE) f.schlagAb = performance.now();
  }

  auftritt(nr: number): void {
    const f = this.figuren.get(nr);
    if (f === undefined) return;
    f.liegt = false;
    f.spur.frisch = true;
    f.zuletzt = -1e9;
  }

  getroffen(nr: number): void {
    const f = this.figuren.get(nr);
    if (f !== undefined) f.blitz = 0.35;
  }

  aus(nr: number, x: number, y: number, z: number, gier: number, stoss: number, kopf: boolean): void {
    const f = this.figur(nr);
    if (f === null || f.liegt) return;
    const frisch = performance.now() - f.zuletzt < 500;
    if (!frisch) {
      // Zuletzt nicht zu sehen: aufrecht am gemeldeten Ort beginnen.
      Object.assign(f.z, leererAnderer(), { x, y, z, gier } satisfies Partial<AndererZustand>);
      berechneHaltung(f.z, this.daten, f.g);
    }
    const g = f.g.slice();
    // Arme dort beginnen lassen, wo sie zuletzt zu sehen waren.
    const teil = (name: (typeof FIGUR_TEILE)[number]): number => (LAGE_FIGUR(f.platz) + FIGUR_TEILE.indexOf(name)) * JE_TEIL;
    if (frisch) for (const [name, e, h] of [['unterarmL', G_ELLBOGEN_L, G_HAND_L], ['unterarmR', G_ELLBOGEN_R, G_HAND_R]] as const) {
      const o = teil(name);
      for (let i = 0; i < 3; i++) {
        g[e * 3 + i] = lagen[o + i * 4 + 3]!;
        g[h * 3 + i] = lagen[o + i * 4 + 3]! - lagen[o + i * 4 + 1]! * 0.27;
      }
    }
    f.fall.beginne(g, f.z.vx, f.z.vz, stoss, kopf);
    f.liegt = true;
  }

  raeumeAuf(): void {
    for (const s of this.stapel()) s.raeumeAuf();
    this.schatten.raeumeAuf();
    this.material.dispose();
  }
}

export const TEILE_JE_FIGUR = ZAHL_TEILE;
