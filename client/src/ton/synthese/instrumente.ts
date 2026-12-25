import type { Zufall } from '../../../../shared/mathe/zufall.ts';
import { TAU, blatt, bumm, moden, saettige, stoss, type Klang, type Puffer } from './grund.ts';
import { relais } from './mechanik.ts';

/**
 * Reine Stimmung auf dem Raster des Stromnetzes: G liegt auf 50 Hz und seinen Oktaven, die Dreiklänge auf G, Es, C, B
 * und D haben ganzzahlige Verhältnisse und schweben nicht gegen das Brummen.
 */
const STUFEN = [1, 16 / 15, 9 / 8, 6 / 5, 5 / 4, 4 / 3, 45 / 32, 3 / 2, 8 / 5, 5 / 3, 9 / 5, 15 / 8] as const;

/**
 * Halbtöne über oder unter dem mittleren G (400 Hz) in Hz.
 * `komma` rückt f und a für den F-Dur-Akkord um ein syntonisches Komma tiefer, sonst wäre dessen Quinte zu C unrein.
 */
export function ton(halbton: number, komma = false): number {
  const oktave = Math.floor(halbton / 12);
  const stufe = halbton - oktave * 12;
  return 400 * STUFEN[stufe]! * 2 ** oktave * (komma && (stufe === 2 || stufe === 10) ? 80 / 81 : 1);
}

/** Stereospur. Eine ringförmige Spur nimmt Ausklänge hinter dem Ende am Anfang wieder auf. */
export interface Spur {
  readonly l: Puffer;
  readonly r: Puffer;
  readonly rate: number;
  readonly ring: boolean;
}

export function spur(sekunden: number, rate: number, ring: boolean): Spur {
  const n = Math.round(sekunden * rate);
  return { l: new Float32Array(n), r: new Float32Array(n), rate, ring };
}

/** Legt einen einkanaligen Klang auf die Spur. `seite` von -1 (links) bis 1 (rechts). */
export function setze(s: Spur, klang: Puffer, t: number, pegel: number, seite = 0): void {
  const n = s.l.length;
  const pl = pegel * Math.sqrt(0.5 - 0.5 * seite) * Math.SQRT2;
  const pr = pegel * Math.sqrt(0.5 + 0.5 * seite) * Math.SQRT2;
  let j = Math.round(t * s.rate);
  if (s.ring) j = ((j % n) + n) % n;
  for (let i = 0; i < klang.length; i++, j++) {
    if (j >= n) {
      if (!s.ring) return;
      j -= n;
    }
    s.l[j]! += klang[i]! * pl;
    s.r[j]! += klang[i]! * pr;
  }
}

const TAFEL = 1024;
const SINUS = Float32Array.from({ length: TAFEL }, (_, i) => Math.sin((TAU * i) / TAFEL));
const tafeln = new Map<string, Puffer>();

/** Eine Periode mit Sägezahn-Obertönen, die ab `grenze` Hz mit 12 dB je Oktave abfallen. */
function tafel(hz: number, grenze: number, rate: number): Puffer {
  const schluessel = `${hz}/${grenze}/${rate}`;
  const fertig = tafeln.get(schluessel);
  if (fertig) return fertig;
  const d = new Float32Array(TAFEL + 1);
  tafeln.set(schluessel, d);
  const max = Math.min(40, Math.floor((rate * 0.42) / hz));
  for (let k = 1; k <= max; k++) {
    const a = 1 / k / (1 + ((k * hz) / grenze) ** 2);
    // Jeder Oberton startet mit eigener Phase, sonst stünde am Periodenanfang eine Spitze.
    const s = a * Math.cos(k * k);
    const c = a * Math.sin(k * k);
    for (let i = 0; i <= TAFEL; i++) d[i]! += s * SINUS[(k * i) & (TAFEL - 1)]! + c * SINUS[(k * i + TAFEL / 4) & (TAFEL - 1)]!;
  }
  return d;
}

export interface FlaechenForm {
  /** Ein- und Ausblenden in s. Ausgeblendet wird hinter der Dauer. */
  an: number;
  ab: number;
  /** Verstimmung der äußeren Stimmen als Anteil. */
  breite?: number;
  /** Helligkeit 0..1 über die Zeit seit Tonbeginn. */
  hell: (t: number) => number;
}

/** Warmer Flächenton aus drei leicht verstimmten Schwingern: links, Mitte, rechts. */
export function flaeche(s: Spur, t: number, dauer: number, hz: number, pegel: number, f: FlaechenForm): void {
  const n = s.l.length;
  const dunkel = tafel(hz, 420, s.rate);
  const hell = tafel(hz, 2300, s.rate);
  const laenge = Math.round((dauer + f.ab) * s.rate);
  const breite = f.breite ?? 0.0032;
  const schritt = (hz * TAFEL) / s.rate;
  const phasen = [0.13 * TAFEL, 0.55 * TAFEL, 0.81 * TAFEL];
  const weiten = [schritt * (1 - breite), schritt, schritt * (1 + breite * 0.9)];
  let j = Math.round(t * s.rate);
  if (s.ring) j = ((j % n) + n) % n;
  let a = 0;
  let h = 0;
  let da = 0;
  let [p0, p1, p2] = phasen as [number, number, number];
  const [w0, w1, w2] = weiten as [number, number, number];
  const pegelBei = (x: number): number => {
    const auf = Math.min(1, x / f.an);
    const zu = x < dauer ? 1 : Math.max(0, 1 - (x - dauer) / f.ab);
    return pegel * Math.sin((auf * Math.PI) / 2) * zu * zu;
  };
  for (let i = 0; i < laenge; i++, j++) {
    if (j >= n) {
      if (!s.ring) return;
      j -= n;
    }
    if ((i & 63) === 0) {
      const x = i / s.rate;
      a = pegelBei(x);
      da = (pegelBei(x + 64 / s.rate) - a) / 64;
      h = f.hell(x);
    }
    const i0 = p0 | 0;
    const i1 = p1 | 0;
    const i2 = p2 | 0;
    const f0 = p0 - i0;
    const f1 = p1 - i1;
    const f2 = p2 - i2;
    const d0 = dunkel[i0]! + f0 * (dunkel[i0 + 1]! - dunkel[i0]!);
    const d1 = dunkel[i1]! + f1 * (dunkel[i1 + 1]! - dunkel[i1]!);
    const d2 = dunkel[i2]! + f2 * (dunkel[i2 + 1]! - dunkel[i2]!);
    const b0 = hell[i0]! + f0 * (hell[i0 + 1]! - hell[i0]!);
    const b1 = hell[i1]! + f1 * (hell[i1 + 1]! - hell[i1]!);
    const b2 = hell[i2]! + f2 * (hell[i2 + 1]! - hell[i2]!);
    const mitte = 0.7 * (d1 + h * (b1 - d1));
    s.l[j]! += a * (d0 + h * (b0 - d0) + mitte);
    s.r[j]! += a * (d2 + h * (b2 - d2) + mitte);
    a += da;
    if ((p0 += w0) >= TAFEL) p0 -= TAFEL;
    if ((p1 += w1) >= TAFEL) p1 -= TAFEL;
    if ((p2 += w2) >= TAFEL) p2 -= TAFEL;
  }
}

/** Klangstab wie in einem Pausengong: weicher Anschlag, Grundton mit Doppeloktave. `ab` ist der Ausklang in s. */
export function stab(rate: number, hz: number, ab: number, pegel = 1): Puffer {
  const b = blatt(ab * 5, rate);
  moden(b, 0, pegel, [[hz, ab, 1], [hz * 1.0021, ab * 0.8, 0.35], [hz * 2.003, ab * 0.4, 0.16], [hz * 4, ab * 0.22, 0.2], [hz * 9.7, ab * 0.03, 0.09]], 0.00022);
  return b.d;
}

/** Bass: Sinus mit etwas Zerre, kurz gezupft. */
export function basston(rate: number, hz: number, dauer: number): Puffer {
  const b = blatt(dauer + 0.12, rate);
  const w = (TAU * hz) / rate;
  for (let i = 0; i < b.d.length; i++) {
    const t = i / rate;
    const a = Math.min(1, t / 0.006) * (0.45 + 0.55 * Math.exp(-t / 0.11)) * (t < dauer ? 1 : Math.max(0, 1 - (t - dauer) / 0.12) ** 2);
    b.d[i] = a * (Math.sin(w * i) + 0.42 * Math.exp(-t / 0.09) * Math.sin(2 * w * i) + 0.24 * Math.exp(-t / 0.05) * Math.sin(3 * w * i));
  }
  return saettige(b.d, 1.6);
}

/** Tiefer Stoß wie von einem Transformatorkern, die Bassdrum der Stücke. */
export function kernstoss(rate: number, z: Zufall): Puffer {
  const b = blatt(0.42, rate);
  bumm(b, 0, 1, 135, 50, 0.022, 0.085, 0.0015);
  stoss(b, z, 0, 0.5, { ab: 0.006, hell: 2400, dumpf: 700, ueber: 200 });
  return saettige(b.d, 1.5);
}

/** Schaltkontakt als Schlagzeug. */
export function kontakt(rate: number, z: Zufall, groesse: number): Puffer {
  const b = blatt(0.03 + 0.045 * groesse, rate);
  relais(b, z, 0, 0.7, groesse);
  if (groesse > 2.4) stoss(b, z, 0, 0.8, { an: 0.001, ab: 0.032, hell: 5200, dumpf: 2600, ueber: 700 });
  return b.d;
}

/** Zeit in s, die ein ringförmiger Effekt vor dem eigentlichen Durchlauf einschwingt. */
const VORLAUF = 7;

/** Pendelndes Echo auf Links und Rechts, bei jeder Wiederholung dumpfer. Verändert die Spur. */
export function pendelecho(s: Spur, zeit: number, rueck: number, pegel: number): void {
  const n = s.l.length;
  const v = Math.round(zeit * s.rate);
  const el = new Float32Array(n);
  const er = new Float32Array(n);
  let tl = 0;
  let tr = 0;
  const lauf = (von: number): void => {
    for (let i = von; i < n; i++) {
      const j = i - v < 0 ? (s.ring ? i - v + n : -1) : i - v;
      tl += 0.32 * ((j < 0 ? 0 : er[j]! * rueck + s.l[j]!) - tl);
      tr += 0.32 * ((j < 0 ? 0 : el[j]! * rueck) - tr);
      el[i] = tl;
      er[i] = tr;
    }
  };
  if (s.ring) lauf(Math.max(0, n - Math.round(VORLAUF * s.rate)));
  lauf(0);
  for (let i = 0; i < n; i++) {
    s.l[i]! += el[i]! * pegel;
    s.r[i]! += er[i]! * pegel;
  }
}

/** Nachhall aus acht verkoppelten Verzögerungen. Liefert nur den Hallanteil. `nachhall` in s bis -60 dB. */
export function grossraum(s: Spur, nachhall: number, daempfung = 0.35): Spur {
  const n = s.l.length;
  const aus: Spur = { l: new Float32Array(n), r: new Float32Array(n), rate: s.rate, ring: s.ring };
  const laengen = [0.0297, 0.0371, 0.0411, 0.0437, 0.0531, 0.0613, 0.0677, 0.0739].map((t) => Math.round(t * s.rate));
  const leitungen = laengen.map((m) => new Float32Array(m));
  const rueck = laengen.map((m) => 10 ** ((-3 * m) / (nachhall * s.rate)));
  const ort = new Int32Array(8);
  const tief = new Float64Array(8);
  const y = new Float64Array(8);
  const vor = Math.round(0.022 * s.rate);
  const lauf = (von: number): void => {
    for (let i = von; i < n; i++) {
      let summe = 0;
      for (let k = 0; k < 8; k++) {
        tief[k]! += (1 - daempfung) * (leitungen[k]![ort[k]!]! - tief[k]!);
        y[k] = tief[k]! * rueck[k]!;
        summe += y[k]!;
      }
      summe *= 0.25;
      const j = i - vor < 0 ? (s.ring ? i - vor + n : -1) : i - vor;
      const xl = j < 0 ? 0 : s.l[j]!;
      const xr = j < 0 ? 0 : s.r[j]!;
      for (let k = 0; k < 8; k++) {
        leitungen[k]![ort[k]!] = (k & 1) === 0 ? xl + y[k]! - summe : xr + y[k]! - summe;
        if (++ort[k]! >= laengen[k]!) ort[k] = 0;
      }
      aus.l[i] = 0.35 * (y[0]! - y[2]! + y[4]! - y[6]!) + 0.12 * (y[1]! - y[5]!);
      aus.r[i] = 0.35 * (y[1]! - y[3]! + y[5]! - y[7]!) + 0.12 * (y[2]! - y[6]!);
    }
  };
  if (s.ring) lauf(Math.max(0, n - Math.round(VORLAUF * s.rate)));
  lauf(0);
  return aus;
}

/** Addiert eine Spur mit halber Rate auf eine mit voller. */
export function addiereHalbe(ziel: Spur, halb: Spur, pegel: number): void {
  for (const [z, q] of [[ziel.l, halb.l], [ziel.r, halb.r]] as const) {
    const m = q.length;
    const hole = (i: number): number => q[ziel.ring ? (i + m) % m : i < 0 ? 0 : i >= m ? m - 1 : i]!;
    for (let i = 0; i < m; i++) {
      z[2 * i]! += pegel * q[i]!;
      const innen = i > 0 && i < m - 2;
      const a = innen ? q[i - 1]! : hole(i - 1);
      const b = innen ? q[i + 1]! : hole(i + 1);
      const c = innen ? q[i + 2]! : hole(i + 2);
      if (2 * i + 1 < z.length) z[2 * i + 1]! += (pegel * (9 * (q[i]! + b) - a - c)) / 16;
    }
  }
}

export const alsKlang = (s: Spur): Klang => ({ rate: s.rate, kanaele: [s.l, s.r] });
