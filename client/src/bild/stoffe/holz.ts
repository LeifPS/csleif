import { klemme, mix, weich } from '../../../../shared/mathe/mathe.ts';
import { Zufall } from '../../../../shared/mathe/zufall.ts';
import { fuge, nutzeAb, type Leinwand } from './leinwand.ts';
import { verteilt, wolken, type Feld } from './rauschen.ts';

interface Schnitt {
  /** Bretter je Kachel. */
  zahl: number;
  /** Bretter laufen entlang u, sonst entlang v. */
  waagerecht: boolean;
  /** Abstand der Jahrringe in m, kleinster und größter. */
  ringe: [number, number];
  aeste: number;
}

/**
 * Zeichnung der Maserung. Jedes Brett ist ein ebener Schnitt durch einen Stamm, seine Linien sind die Jahrringe, die er
 * dabei trifft. Weil die Stammachse der Länge nach wandert, entstehen die typischen Bögen.
 * `spaet` ist 1 in den dunklen Linien, `kern` ist 1 in Ästen.
 */
export function maserung(l: Leinwand, a: Schnitt): { spaet: Feld; kern: Feld } {
  const { n, px, meter } = l;
  const z = new Zufall(l.saat + 50);
  const zug = wolken(n, a.waagerecht ? 5 : 48, a.waagerecht ? 48 : 5, 2, l.saat + 51);
  const breit = meter / a.zahl;
  const spaet = new Float32Array(n * n);
  const kern = new Float32Array(n * n);
  const reihe = verteilt(1, a.zahl, z);
  for (let k = 0; k < a.zahl; k++) {
    const mitte = z.zwischen(0.028, 0.075);
    const lage = z.zwischen(-0.4, 0.4) * breit;
    const hub = z.zwischen(0.013, 0.022);
    const [f1, f2, f3] = [z.f() * Math.PI * 2, z.f() * Math.PI * 2, z.f() * Math.PI * 2];
    const ring = z.zwischen(a.ringe[0], a.ringe[1]);
    const aeste: { s: number; q: number; r: number }[] = [];
    for (let j = 0; j < a.aeste; j++) {
      const s = ((j + 0.5) * 0.618) % 1;
      const r = z.zwischen(0.01, 0.017);
      // Äste kommen auf die Bretter mit den höchsten Losnummern, der Länge nach im goldenen Schnitt verteilt.
      if (reihe.filter((w) => w > reihe[k]!).length === j % a.zahl) aeste.push({ s: s * meter, q: z.zwischen(-0.24, 0.24) * breit, r });
    }
    const tiefe = new Float32Array(n);
    const achse = new Float32Array(n);
    for (let s = 0; s < n; s++) {
      const p = ((s + 0.5) / n) * Math.PI * 2;
      tiefe[s] = mitte + hub * Math.sin(p + f1) + hub * 0.45 * Math.sin(p * 2 + f2);
      achse[s] = lage + 0.018 * Math.sin(p + f3);
    }
    const bis = Math.ceil(((k + 1) * breit) / px - 0.5);
    for (let j = Math.ceil((k * breit) / px - 0.5); j < bis; j++) {
      const quer = (j + 0.5) * px - (k + 0.5) * breit;
      for (let s = 0; s < n; s++) {
        const i = a.waagerecht ? j * n + s : s * n + j;
        let seite = quer - achse[s]!;
        let enger = 1;
        let innen = 2;
        for (const ast of aeste) {
          let ds = (s + 0.5) * px - ast.s;
          if (ds > meter / 2) ds -= meter;
          else if (ds < -meter / 2) ds += meter;
          ds /= 2.4;
          const dq = quer - ast.q;
          const d2 = (ds * ds + dq * dq) / (ast.r * ast.r);
          if (d2 < 1) innen = Math.sqrt(d2);
          else {
            // Fasern weichen dem Ast aus wie Wasser einem Pfeiler.
            seite -= dq / d2;
            enger += 1 / d2;
          }
        }
        const radius = Math.sqrt(seite * seite + tiefe[s]! * tiefe[s]!) + 0.0035 * zug[i]!;
        if (innen <= 1) {
          const f = innen * 2.3 - Math.floor(innen * 2.3);
          spaet[i] = 0.25 + 0.6 * weich(0.2, 0.8, f) * (1 - weich(0.85, 1, f));
          kern[i] = 1 - weich(0.72, 1, innen) * 0.6;
          continue;
        }
        const f = radius / ring - Math.floor(radius / ring);
        // Wo Linien enger als ein paar Pixel liegen, laufen sie aus, statt zu flimmern.
        const weite = ring / Math.max(0.05, (Math.abs(seite) / radius) * enger) / px;
        spaet[i] = weich(0.22, 0.84, f) * (1 - weich(0.9, 1, f)) * klemme((weite - 2) / 3, 0, 1);
      }
    }
  }
  return { spaet, kern };
}

interface BrettArt extends Schnitt {
  spalt: number;
  rund: number;
  tief: number;
  kontrast: number;
  /** Helligkeitsunterschied zwischen den Brettern. */
  streuung: number;
  rau: number;
}

function legeBretter(l: Leinwand, a: BrettArt): void {
  const { n, um, px, h, ton, rau, r, g, b, meter } = l;
  const z = new Zufall(l.saat);
  const { spaet, kern } = maserung(l, a);
  const grob = wolken(n, 5, 5, 3, l.saat + 1);
  const zug = wolken(n, a.waagerecht ? 4 : 30, a.waagerecht ? 30 : 4, 2, l.saat + 2);
  const faser = wolken(n, a.waagerecht ? 7 : 130, a.waagerecht ? 130 : 7, 2, l.saat + 3, 0.8);
  const breit = meter / a.zahl;
  const toene = verteilt(1, a.zahl, z);
  const farben = verteilt(1, a.zahl, z);
  const bretter = toene.map((t, k) => ({
    ton: 1 + t * a.streuung,
    farbig: farben[k]! * 0.05,
    hoch: z.zwischen(-0.0008, 0.0008),
    kipp: z.zwischen(-0.006, 0.006),
    versatz: Math.floor(z.f() * n),
  }));
  const [R, G, B] = l.grund;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const p = ((a.waagerecht ? y : x) + 0.5) * px;
      const k = Math.floor(p / breit);
      const br = bretter[k]!;
      const q = p - (k + 0.5) * breit;
      const rand = breit / 2 - Math.abs(q);
      // Jedes Brett bekommt einen eigenen Ausschnitt der Fasern.
      const j = a.waagerecht ? y * n + ((x + br.versatz) & um) : ((y + br.versatz) & um) * n + x;
      const s = spaet[i]!;
      const spalt = fuge(rand, a.spalt / 2, a.rund * 0.35, px);
      const kante = fuge(rand, a.spalt / 2, a.rund, px);
      const e = q / (breit / 2);
      h[i] = br.hoch + br.kipp * q - 0.0007 * e * e + 0.00018 * s + 0.00014 * faser[j]! + 0.0004 * kern[i]! - a.tief * (0.3 * kante * kante + 0.7 * spalt);
      const dunkel = a.kontrast * s;
      const k2 = kern[i]! * a.kontrast;
      r[i] = R * (1 - 0.3 * dunkel) * (1 - 0.32 * k2);
      g[i] = G * (1 - 0.42 * dunkel) * (1 - 0.42 * k2);
      b[i] = B * (1 - 0.52 * dunkel) * (1 - 0.48 * k2);
      ton[i] = br.ton * (1 + 0.06 * grob[j]! + 0.06 * faser[j]! + 0.07 * zug[j]!) * mix(1, 0.3, spalt);
      l.stich(i, br.farbig);
      rau[i] = a.rau - 0.07 * s + 0.04 * faser[j]! + 0.05 * grob[i]! - 0.08 * kern[i]! + 0.15 * spalt;
    }
  }
}

/** Gehobelte Bretterwand, 20 cm breite Bretter, senkrecht. */
export function holz(l: Leinwand): void {
  legeBretter(l, { zahl: 10, waagerecht: false, spalt: 0.004, rund: 0.008, tief: 0.006, ringe: [0.015, 0.022], kontrast: 0.62, streuung: 0.1, aeste: 4, rau: 0.78 });
  nutzeAb(l, { radius: 0.02, mass: 0.003, hell: 0.12, blank: 0.05, dunkel: 0.15, matt: 0.03, schatten: 0.55 });
}

/** Geölte Dielen, 25 cm breit, waagerecht. */
export function holzDunkel(l: Leinwand): void {
  legeBretter(l, { zahl: 8, waagerecht: true, spalt: 0.0025, rund: 0.007, tief: 0.005, ringe: [0.017, 0.024], kontrast: 0.7, streuung: 0.12, aeste: 2, rau: 0.72 });
  nutzeAb(l, { radius: 0.02, mass: 0.003, hell: 0.25, blank: 0.1, dunkel: 0.15, matt: 0.03, schatten: 0.5 });
}

/** Kistenbretter, 22 cm breit: Fünf davon sind genau eine 1,10 m hohe Kiste. Alle 55 cm ein Nagelpaar. */
export function kiste(l: Leinwand): void {
  legeBretter(l, { zahl: 10, waagerecht: true, spalt: 0.009, rund: 0.009, tief: 0.011, ringe: [0.015, 0.022], kontrast: 0.75, streuung: 0.14, aeste: 7, rau: 0.8 });
  nutzeAb(l, { radius: 0.025, mass: 0.004, hell: 0.16, blank: 0.05, dunkel: 0.2, matt: 0.03, schatten: 0.6 });
  const z = new Zufall(l.saat + 9);
  for (let k = 0; k < 10; k++) {
    for (let j = 0; j < 4; j++) {
      for (const s of [-0.062, 0.062]) {
        l.stempel(0.11 + j * 0.55 + z.zwischen(-0.008, 0.008), (k + 0.5) * 0.22 + s + z.zwischen(-0.006, 0.006), 0.03, 0.03, (i, dx, dy) => {
          const d = Math.sqrt(dx * dx + dy * dy);
          const loch = fuge(d, 0.0045, 0.003, l.px);
          const hof = 1 - weich(0.004, 0.018, d);
          l.h[i]! -= 0.0012 * loch;
          l.ton[i]! *= (1 - 0.55 * loch) * (1 - 0.12 * hof);
          l.rau[i] = mix(l.rau[i]!, 0.5, loch);
        });
      }
    }
  }
}
