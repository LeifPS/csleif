/** Die eigene Waffe mit Händen: Halten, Schwanken, Rückstoß, Ziehen, Nachladen, Zuschlagen. */
import type { Vector3 } from 'three/webgpu';
import { KEINE_WAFFE, type WaffenDaten } from '../../../shared/daten/daten.ts';
import { winkelDiff } from '../../../shared/mathe/mathe.ts';
import type { Klient } from '../../../shared/netz/klient.ts';
import { TAKT_RATE } from '../../../shared/sim/bewegung.ts';
import { HAND_ANSCHLIESSEN, HAND_ENTLADEN, HAND_NACHLADEN, HAND_PATRONEN, HAND_ZIEHEN, aktiveWaffe } from '../../../shared/sim/spieler.ts';
import type { WaffenAnzeige } from '../bild/buehne.ts';
import type { Leinwand } from '../bild/leinwand.ts';
import { LichtSpur, neuesPunktlicht, type Lichtanlage } from '../bild/lichtanlage.ts';
import type { Blick } from '../spiel/blick.ts';
import { JE_TEIL, einheit, kreuz, minus, plus, punktIn, schreibe, skalar, type Lage, type V, type WaffenZusatz } from './haltungsbild.ts';
import { ladeModelle, type ModellPaket } from './modelle.ts';
import { EgoStoff, LAGE_EGO, LICHT_EGO, Stapel, lagen, setzeLicht, type Leuchtzustand } from './stapel.ts';
import { teamLicht } from './teamfarben.ts';

const T_KOERPER = 0;
const T_VERSCHLUSS = 1;
const T_MAGAZIN = 2;
const T_DREHER = 3;
const T_HAND_R = 4;
const T_ARM_R = 5;
const T_STUETZ_L = 6;
const T_FAUST_L = 7;
const T_ARM_L = 8;
const RAD = Math.PI / 180;

/** Handgelenk innerhalb der Handmodelle. */
const GELENK: Record<'griffR' | 'faustL' | 'stuetzL', V> = { griffR: [0.026, -0.056, 0.068], faustL: [-0.033, -0.056, 0.068], stuetzL: [0, -0.036, 0.082] };
/** So sitzt die linke Hand am Griff einer Pistole. */
const FAUST_AM_GRIFF: V = [-0.004, -0.004, -0.006];

interface Halteart {
  ort: V;
  /** Nicken, Gieren, Rollen in Grad. */
  dreh: V;
}
const HALTEN: Record<WaffenZusatz['haltung'], Halteart> = {
  pistole: { ort: [0.1, -0.125, -0.4], dreh: [1.2, 2.2, 0] },
  gewehr: { ort: [0.125, -0.155, -0.33], dreh: [0.8, 1.6, 0] },
  werkzeug: { ort: [0.15, -0.15, -0.36], dreh: [24, 16, -14] },
};

const weich = (x: number): number => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
};
/** Anteil zwischen zwei Zeitpunkten, weich an beiden Enden. */
const von = (t: number, a: number, b: number): number => weich((t - a) / Math.max(1e-3, b - a));

/** Gedämpfte Feder, exakt gelöst: gleich bei jeder Bildrate. */
class Feder {
  wert = 0;
  private tempo = 0;
  private readonly haerte: number;
  constructor(haerte: number) {
    this.haerte = haerte;
  }
  stoss(v: number): void {
    this.tempo += v;
  }
  schritt(dt: number): number {
    const w = this.haerte;
    const e = Math.exp(-w * dt);
    const a = this.tempo + w * this.wert;
    this.wert = (this.wert + a * dt) * e;
    this.tempo = (this.tempo - w * a * dt) * e;
    return this.wert;
  }
}

/** Lage aus Ort und Winkeln: erst Rollen, dann Nicken, dann Gieren. */
function lageAus(ort: V, nick: number, gier: number, roll: number): Lage {
  const [sx, cx, sy, cy, sz, cz] = [Math.sin(nick), Math.cos(nick), Math.sin(gier), Math.cos(gier), Math.sin(roll), Math.cos(roll)];
  return {
    ort,
    rechts: [cy * cz + sy * sx * sz, cx * sz, -sy * cz + cy * sx * sz],
    oben: [-cy * sz + sy * sx * cz, cx * cz, sy * sz + cy * sx * cz],
    hinten: [sy * cx, -sx, cy * cx],
  };
}

/** Lage eines Teils, das sich um `mitte` dreht, in den Achsen der Waffe. */
function gedrehtUm(w: Lage, mitte: readonly number[], achse: readonly number[], winkel: number): Lage {
  const [x, y, z] = einheit([achse[0]!, achse[1]!, achse[2]!]);
  const c = Math.cos(winkel);
  const s = Math.sin(winkel);
  const t = 1 - c;
  const spalten: V[] = [
    [t * x * x + c, t * x * y + s * z, t * x * z - s * y],
    [t * x * y - s * z, t * y * y + c, t * y * z + s * x],
    [t * x * z + s * y, t * y * z - s * x, t * z * z + c],
  ];
  const inWelt = (v: V): V => minus(punktIn(w, v), w.ort);
  const m: V = [mitte[0]!, mitte[1]!, mitte[2]!];
  const versatz = [0, 1, 2].map((i) => m[i]! - (spalten[0]![i]! * m[0] + spalten[1]![i]! * m[1] + spalten[2]![i]! * m[2])) as V;
  return { ort: punktIn(w, versatz), rechts: inWelt(spalten[0]!), oben: inWelt(spalten[1]!), hinten: inWelt(spalten[2]!) };
}

interface Satz {
  stapel: Stapel;
  z: WaffenZusatz;
}

export class EgoWaffe implements WaffenAnzeige {
  private readonly stoff: EgoStoff;
  private readonly leinwand: Leinwand;
  private readonly haende: Stapel;
  private readonly haendePistole: Stapel;
  private readonly saetze = new Map<string, Satz | null>();
  private readonly spur = new LichtSpur();
  private readonly licht = neuesPunktlicht();
  private readonly leucht: Leuchtzustand = { farbe: [1, 1, 1], streifen: 0.55, saum: 0, mindest: 0.025, blitz: 0 };
  private readonly zurueck = new Feder(24);
  private readonly nick = new Feder(20);
  private readonly roll = new Feder(22);
  private readonly senke = new Feder(13);
  private readonly ruck = new Feder(26);
  private schwankX = 0;
  private schwankY = 0;
  private altGier = 0;
  private altNeigung = 0;
  private lauf = 0;
  private luft = 0;
  private schussAb = -1e9;
  private schlagAb = -1e9;
  private schlagSeite = 1;
  private schussNr = 0;
  private dreher = 0;
  private altId = '';
  private magazinDrin = false;
  private readonly muendungsPunkt: V = [0.12, -0.1, -0.6];

  constructor(leinwand: Leinwand, haende: ModellPaket) {
    this.leinwand = leinwand;
    this.stoff = new EgoStoff(leinwand);
    const n = haende.netze;
    const teile = (links: 'stuetzL' | 'faustL'): Stapel =>
      new Stapel(
        [
          { netz: n['griffR']!, teil: T_HAND_R },
          { netz: n['unterarm']!, teil: T_ARM_R },
          { netz: n[links]!, teil: links === 'stuetzL' ? T_STUETZ_L : T_FAUST_L },
          { netz: n['unterarm']!, teil: T_ARM_L },
        ],
        1,
        this.stoff.material,
      );
    this.haende = teile('stuetzL');
    this.haendePistole = teile('faustL');
    this.haengeEin(this.haende);
    this.haengeEin(this.haendePistole);
  }

  private haengeEin(s: Stapel): void {
    s.mesh.renderOrder = -1;
    this.leinwand.szene.add(s.mesh);
  }

  /** Lädt eine Waffe. Mehrfach rufen ist erlaubt. */
  async lade(id: string): Promise<void> {
    if (this.saetze.has(id)) return;
    this.saetze.set(id, null);
    try {
      const p = await ladeModelle(`ego-${id}`);
      const teil = (name: string, nr: number): { netz: ModellPaket['netze'][string]; teil: number }[] => (p.netze[name] === undefined ? [] : [{ netz: p.netze[name], teil: nr }]);
      const stapel = new Stapel([...teil('koerper', T_KOERPER), ...teil('verschluss', T_VERSCHLUSS), ...teil('magazin', T_MAGAZIN), ...teil('dreher', T_DREHER)], 1, this.stoff.material);
      this.haengeEin(stapel);
      this.saetze.set(id, { stapel, z: p.zusatz[id]! });
    } catch (e) {
      this.saetze.delete(id);
      throw e;
    }
  }

  schuss(): void {
    this.schussAb = performance.now();
    this.schussNr++;
    this.zurueck.stoss(1.5);
    this.nick.stoss(0.9);
    this.roll.stoss((this.schussNr * 0.618) % 1 > 0.5 ? 0.5 : -0.5);
  }

  schlag(): void {
    this.schlagAb = performance.now();
    this.schlagSeite = -this.schlagSeite;
  }

  landung(staerke: number): void {
    this.senke.stoss(-Math.min(1.1, staerke * 0.16));
  }

  zeige(k: Klient, blick: Blick, _eingabe: unknown, jetzt: number, dt: number, licht: Lichtanlage): void {
    const s = k.ich;
    for (const x of this.saetze.values()) x?.stapel.beginne();
    this.haende.beginne();
    this.haendePistole.beginne();
    this.stoff.stelle();

    const nr = aktiveWaffe(s);
    const d = nr === KEINE_WAFFE ? undefined : k.daten.waffen[nr];
    const satz = d === undefined ? undefined : this.saetze.get(d.id);
    if (d !== undefined && satz === undefined) this.lade(d.id).catch(() => undefined);
    // Im Zielfernrohr ist die Waffe weg, das Bild kommt vom Fernrohr.
    if (s.lebt && d !== undefined && satz !== undefined && satz !== null && !(s.zoom > 0 && blick.zoomGrad > 0.55)) {
      if (d.id !== this.altId) {
        this.altId = d.id;
        this.schussAb = -1e9;
      }
      this.stelle(k, d, satz, blick, jetzt, dt);
      const hell = this.leucht;
      hell.farbe = teamLicht(s.team);
      licht.beleuchte(blick.x, blick.y - 0.1, blick.z, this.spur, dt, this.licht);
      setzeLicht(LICHT_EGO, this.licht, hell);
    }
    for (const x of this.saetze.values()) x?.stapel.beende();
    this.haende.beende();
    this.haendePistole.beende();
  }

  private stelle(k: Klient, d: WaffenDaten, { stapel, z }: Satz, blick: Blick, jetzt: number, dt: number): void {
    const s = k.ich;
    const halte = HALTEN[z.haltung];
    const takt = k.naechste + k.anteil(jetzt);

    // Die Waffe hängt dem Blick eine Spur hinterher.
    const dGier = winkelDiff(this.altGier, blick.gier);
    const dNeigung = blick.neigung - this.altNeigung;
    this.altGier = blick.gier;
    this.altNeigung = blick.neigung;
    const zieh = Math.exp(-dt * 11);
    this.schwankX = Math.max(-0.07, Math.min(0.07, (this.schwankX - dGier * 0.32) * zieh));
    this.schwankY = Math.max(-0.06, Math.min(0.06, (this.schwankY - dNeigung * 0.32) * zieh));

    // Laufen: liegende Acht im Takt der Schritte. Im Schleichen kaum, in der Luft gar nicht.
    const tempo = Math.hypot(s.vx, s.vz);
    const laufZiel = s.amBoden ? Math.min(1, tempo / 5.2) : 0;
    this.lauf += (laufZiel - this.lauf) * (1 - Math.exp(-dt * 9));
    this.luft += ((s.amBoden || s.leiter >= 0 ? 0 : Math.max(-1, Math.min(1, s.vy / 5))) - this.luft) * (1 - Math.exp(-dt * 12));
    const ph = s.gangPhase;
    const bobX = Math.sin(ph) * 0.0085 * this.lauf;
    const bobY = -Math.abs(Math.cos(ph)) * 0.0075 * this.lauf;
    const atem = Math.sin(jetzt * 0.0013) * 0.0011 * (1 - this.lauf);

    const rz = this.zurueck.schritt(dt);
    const rn = this.nick.schritt(dt);
    const rr = this.roll.schritt(dt);
    const se = this.senke.schritt(dt);
    const ru = this.ruck.schritt(dt);
    const wucht = d.klasse === 'pistole' ? 1.15 : d.klasse === 'praezision' || d.klasse === 'flinte' ? 1.9 : d.klasse === 'mp' ? 0.75 : 1;

    const ort: V = [halte.ort[0] + bobX + this.schwankX * 0.5, halte.ort[1] + bobY + atem + se + ru * 0.5 - this.luft * 0.02 + this.schwankY * -0.4, halte.ort[2] + rz * wucht + this.lauf * 0.012];
    let nick = halte.dreh[0] * RAD + rn * wucht + this.schwankY * 1.1 - this.luft * 0.06 + ru * 0.9;
    let gier = halte.dreh[1] * RAD + this.schwankX * 1.2 + bobX * 1.6;
    let roll = halte.dreh[2] * RAD + rr * wucht * 0.5 - this.schwankX * 0.9 - this.lauf * 0.018 - s.duck * 0.05;

    // ------------------------------------------------ Was die Hände gerade tun
    let magazin: V = [0, 0, 0];
    let linksZiel: V | null = null;
    let linksAnteil = 0;
    let verschluss = 0;
    const seitSchuss = (jetzt - this.schussAb) / 1000;
    const feuerAbstand = 60 / d.schussProMinute;
    if (d.klasse === 'praezision' || d.klasse === 'flinte') {
      // Von Hand durchladen, während die Waffe kurz zur Seite kippt
      const f = Math.min(1, seitSchuss / Math.min(1.1, feuerAbstand * 0.95));
      const zug = von(f, 0.24, 0.46) * (1 - von(f, 0.54, 0.76));
      const kipp = von(f, 0.14, 0.3) * (1 - von(f, 0.72, 0.95));
      verschluss = zug;
      roll -= kipp * 0.2;
      nick += kipp * 0.07;
      ort[1] -= kipp * 0.012;
      if (d.klasse === 'flinte') {
        linksAnteil = 1;
        linksZiel = [z.vorne[0]!, z.vorne[1]!, z.vorne[2]! + zug * z.hub];
      }
    } else if (seitSchuss < 0.12) {
      verschluss = Math.max(0, 1 - Math.abs(seitSchuss - 0.022) / 0.05);
    }

    if (s.hand === HAND_ZIEHEN) {
      const f = weich((takt - s.handAb) / Math.max(1, (s.handBis - s.handAb) * 0.85));
      const rest = 1 - f;
      ort[1] -= rest * rest * 0.26;
      ort[2] += rest * 0.05;
      nick -= rest * 0.75;
      gier -= rest * 0.3;
      roll += rest * 0.25;
      // Zum Schluss einmal durchladen
      const v = (takt - s.handAb) / Math.max(1, s.handBis - s.handAb);
      if (d.klasse !== 'nahkampf') verschluss = Math.max(verschluss, von(v, 0.55, 0.7) * (1 - von(v, 0.78, 0.88)));
    } else if (s.hand === HAND_NACHLADEN && d.nachladen?.art === 'magazin') {
      const t = (takt - s.handAb) / TAKT_RATE;
      const rein = d.nachladen.einsetzen;
      const ende = d.nachladen.fertig;
      const kipp = von(t, 0, 0.28) * (1 - von(t, ende - 0.38, ende - 0.05));
      const pistole = z.haltung === 'pistole';
      roll -= kipp * (pistole ? 0.55 : 0.62);
      nick += kipp * (pistole ? 0.34 : 0.24);
      gier += kipp * (pistole ? 0.1 : 0.16);
      ort[0] -= kipp * (pistole ? 0.02 : 0.02);
      ort[1] += kipp * (pistole ? 0.045 : 0.055);
      // Weg des Magazins: heraus, aus dem Bild, mit einem neuen zurück
      const raus = von(t, rein * 0.24, rein * 0.4);
      const weg = von(t, rein * 0.36, rein * 0.56);
      const wieder = von(t, rein * 0.6, rein * 0.86);
      const setzen = von(t, rein * 0.84, rein);
      const m = z.magazinWeg;
      const aus = raus * (1 - setzen);
      const fern = weg * (1 - wieder);
      magazin = [m[0]! * aus - 0.09 * fern, m[1]! * aus - 0.32 * fern, m[2]! * aus + 0.13 * fern];
      const am: V = [z.magazin[0]! + magazin[0], z.magazin[1]! + magazin[1], z.magazin[2]! + magazin[2]];
      const zumMagazin = von(t, 0.04, rein * 0.22);
      const vomMagazin = von(t, rein + 0.04, rein + 0.24);
      linksZiel = am;
      linksAnteil = zumMagazin * (1 - vomMagazin);
      // Danach greift die Hand zum Verschluss und zieht durch
      const griffAb = rein + 0.2;
      const griffBis = ende - 0.16;
      const hin = von(t, griffAb - 0.12, griffAb + (griffBis - griffAb) * 0.35);
      const zug = von(t, griffAb + (griffBis - griffAb) * 0.36, griffAb + (griffBis - griffAb) * 0.62);
      const los = von(t, griffAb + (griffBis - griffAb) * 0.64, griffAb + (griffBis - griffAb) * 0.72);
      const zurueck = von(t, griffAb + (griffBis - griffAb) * 0.7, griffBis + 0.12);
      verschluss = Math.max(verschluss, zug * (1 - los));
      if (vomMagazin > 0) {
        const a = z.auswurf;
        const amVerschluss: V = [-Math.abs(a[0]!) - 0.02, a[1]! + (pistole ? -0.012 : -0.02), a[2]! + (pistole ? 0.05 : 0.02) + verschluss * z.hub];
        const f = von(hin, 0, 1);
        linksZiel = [am[0] + (amVerschluss[0] - am[0]) * f, am[1] + (amVerschluss[1] - am[1]) * f, am[2] + (amVerschluss[2] - am[2]) * f];
        linksAnteil = 1 - zurueck;
      }
      if (s.magazinDrin && !this.magazinDrin) this.ruck.stoss(0.55);
      nick -= zug * (1 - los) * 0.05;
    } else if (s.hand === HAND_PATRONEN && d.nachladen?.art === 'einzeln') {
      const t = (takt - s.handAb) / Math.max(1, s.handBis - s.handAb);
      const start = this.patronenKipp;
      this.patronenKipp += ((s.magazinDrin ? 0 : 1) - start) * (1 - Math.exp(-dt * 11));
      const m = z.magazinWeg;
      const f = 1 - von(t, 0.35, 0.95);
      const zu = von(t, 0, 0.35);
      const fern = s.magazinDrin ? 0 : f * zu + (t < 0.35 ? 0 : 0);
      magazin = [m[0]! * fern - 0.05 * fern, m[1]! * fern, m[2]! * fern + 0.06 * fern];
      linksZiel = [z.magazin[0]! + magazin[0], z.magazin[1]! + magazin[1] - 0.012, z.magazin[2]! + magazin[2]];
      linksAnteil = this.patronenKipp;
      if (s.magazinDrin) verschluss = von(t, 0.1, 0.4) * (1 - von(t, 0.5, 0.8));
    } else if (s.hand === HAND_ANSCHLIESSEN || s.hand === HAND_ENTLADEN) {
      const f = weich((takt - s.handAb) / 14);
      ort[1] -= f * 0.3;
      nick -= f * 0.9;
    }
    if (s.hand !== HAND_PATRONEN) this.patronenKipp *= Math.exp(-dt * 11);
    if (this.patronenKipp > 0.001) {
      roll -= this.patronenKipp * 0.75;
      nick += this.patronenKipp * 0.22;
      ort[1] += this.patronenKipp * 0.05;
    }
    this.magazinDrin = s.magazinDrin;

    // Zuschlagen: ausholen, quer durchs Bild, zurück
    const schlag = (jetzt - this.schlagAb) / 420;
    if (schlag < 1) {
      const hol = von(schlag, 0, 0.16) * (1 - von(schlag, 0.16, 0.36));
      const hieb = von(schlag, 0.14, 0.4) * (1 - von(schlag, 0.5, 1));
      ort[0] += hol * 0.05 - hieb * 0.2 * (this.schlagSeite > 0 ? 1 : 0.5);
      ort[1] += hol * 0.07 - hieb * 0.02 + (this.schlagSeite > 0 ? 0 : hieb * 0.05);
      ort[2] -= hieb * 0.2;
      gier += hol * -0.35 + hieb * 0.95;
      nick += hol * 0.3 - hieb * 0.35;
      roll += hieb * 0.5 * this.schlagSeite;
    }
    // Zielfernrohr anlegen: Die Waffe wandert zur Bildmitte, bevor das Fernrohr übernimmt.
    if (s.zoom > 0) {
      const f = weich(blick.zoomGrad / 0.55);
      ort[0] *= 1 - f;
      ort[1] += f * 0.03;
      gier *= 1 - f;
    }

    // ------------------------------------------------ Lagen setzen
    const w = lageAus(ort, nick, gier, roll);
    const setze = (teil: number, l: Lage): void => schreibe(lagen, (LAGE_EGO + teil) * JE_TEIL, l.ort, l.rechts, l.oben, l.hinten);
    const versetzt = (v: V): Lage => ({ ...w, ort: punktIn(w, v) });
    setze(T_KOERPER, w);
    setze(T_VERSCHLUSS, versetzt([0, 0, verschluss * z.hub]));
    const zeigtMagazin = d.klasse !== 'flinte' || this.patronenKipp > 0.35;
    setze(T_MAGAZIN, zeigtMagazin ? versetzt(magazin) : { ort: [0, 0, 5], rechts: [0, 0, 0], oben: [0, 0, 0], hinten: [0, 0, 0] });
    if (z.dreher !== null) {
      const ziel = this.schussNr * z.dreher.grad * RAD;
      this.dreher += (ziel - this.dreher) * (1 - Math.exp(-dt * 26));
      const l = gedrehtUm(w, z.dreher.mitte, z.dreher.achse, this.dreher);
      setze(T_DREHER, { ...l, ort: plus(l.ort, minus(punktIn(w, magazin), w.ort)) });
    }

    const pistole = z.haltung === 'pistole';
    setze(T_HAND_R, w);
    this.arm(T_ARM_R, punktIn(w, GELENK.griffR), [0.3, -0.4, 0.22], w.oben);
    const ruhe: V = pistole ? FAUST_AM_GRIFF : z.haltung === 'gewehr' ? [z.vorne[0]!, z.vorne[1]!, z.vorne[2]!] : [-0.4, -0.35, 0.2];
    let links = punktIn(w, ruhe);
    let linksLage: Lage = { ...w, ort: links };
    if (linksZiel !== null && linksAnteil > 0) {
      const ziel = punktIn(w, linksZiel);
      links = [links[0] + (ziel[0] - links[0]) * linksAnteil, links[1] + (ziel[1] - links[1]) * linksAnteil, links[2] + (ziel[2] - links[2]) * linksAnteil];
      // Unterwegs weicht die Hand nach unten aus, statt durch die Waffe zu fahren.
      links = plus(links, w.oben, -0.05 * 4 * linksAnteil * (1 - linksAnteil));
      linksLage = { ...w, ort: links };
    }
    setze(pistole ? T_FAUST_L : T_STUETZ_L, linksLage);
    this.arm(T_ARM_L, punktIn(linksLage, pistole ? GELENK.faustL : GELENK.stuetzL), pistole ? [-0.24, -0.4, 0.2] : [-0.34, -0.46, -0.02], w.oben);

    const p = punktIn(w, z.muendung);
    this.muendungsPunkt[0] = p[0];
    this.muendungsPunkt[1] = p[1];
    this.muendungsPunkt[2] = p[2];
    stapel.nimm(LAGE_EGO, LICHT_EGO);
    (pistole ? this.haendePistole : this.haende).nimm(LAGE_EGO, LICHT_EGO);
  }

  private patronenKipp = 0;

  /** Unterarm vom Handgelenk zum Ellbogen, der fest neben der Kamera sitzt. */
  private arm(teil: number, hand: V, ellbogen: V, oben: V): void {
    const h = einheit(minus(ellbogen, hand), [0, 0, 1]);
    const o = einheit(plus(oben, h, -skalar(oben, h)), [0, 1, 0]);
    // Beginnt ein Stück in der Manschette, damit beim Abwinkeln keine Lücke bleibt
    schreibe(lagen, (LAGE_EGO + teil) * JE_TEIL, plus(hand, h, -0.022), kreuz(o, h), o, h);
  }

  muendung(aus: Vector3): Vector3 {
    const f = this.stoff.streckung();
    return aus.set(this.muendungsPunkt[0] * f, this.muendungsPunkt[1] * f, this.muendungsPunkt[2]).applyMatrix4(this.leinwand.kamera.matrixWorld);
  }

  raeumeAuf(): void {
    for (const x of this.saetze.values()) x?.stapel.raeumeAuf();
    this.haende.raeumeAuf();
    this.haendePistole.raeumeAuf();
    this.stoff.material.dispose();
  }
}
