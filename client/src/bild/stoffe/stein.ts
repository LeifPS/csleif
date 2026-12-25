import { klemme, mix, weich } from '../../../../shared/mathe/mathe.ts';
import { Zufall } from '../../../../shared/mathe/zufall.ts';
import { lege } from './brocken.ts';
import { maserung } from './holz.ts';
import { fuge, linienAbstand, nutzeAb, type Leinwand } from './leinwand.ts';
import { gemischt, rauschen, verteilt, wolken } from './rauschen.ts';

/** Sichtbeton aus glatten Schaltafeln, 2 m breit und 1 m hoch, mit zwei Ankerlöchern je Tafel. */
export function beton(l: Leinwand): void {
  const { n, um, px, h, ton, rau } = l;
  const z = new Zufall(l.saat);
  const grob = wolken(n, 9, 9, 4, l.saat + 1);
  const matt = wolken(n, 10, 10, 3, l.saat + 2);
  const lauf = wolken(n, 40, 5, 2, l.saat + 3);
  const B = 2;
  const H = 1;
  const tafeln = verteilt(2, 4, z).map((t) => ({
    ton: t * 0.05,
    hoch: z.zwischen(-0.0012, 0.0012),
    dx: Math.floor(z.f() * n),
    dy: Math.floor(z.f() * n),
    quer: z.zwischen(-0.04, 0.04),
    auf: z.zwischen(-0.01, 0.06),
  }));
  for (let y = 0; y < n; y++) {
    const v = (y + 0.5) * px;
    const reihe = Math.floor(v / H);
    const dv = linienAbstand(v, H);
    const gv = fuge(dv, 0.003, 0.011, px);
    const ev = v / H - reihe - 0.5;
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) * px;
      const spalte = u < B ? 0 : 1;
      const du = linienAbstand(u, B);
      const eu = u / B - spalte - 0.5;
      const t = tafeln[reihe * 2 + spalte]!;
      const i = y * n + x;
      const j = ((y + t.dy) & um) * n + ((x + t.dx) & um);
      const f = Math.max(gv, fuge(du, 0.003, 0.011, px));
      const rand = Math.min(du, dv) / 0.05;
      const saum = 1 / (1 + rand * rand);
      // Unter dem Druck des nassen Betons bauchen die Tafeln etwas aus. Streiflicht zeichnet das weich nach.
      const bauch = 0.0032 * (1 - 4 * eu * eu) * (1 - 4 * ev * ev);
      h[i] = (t.hoch + bauch) * (1 - f) - 0.005 * f;
      ton[i] = 1 + t.ton + 0.085 * grob[j]! + 0.022 * lauf[j]! + t.quer * eu + t.auf * ev - saum * (0.075 + 0.05 * matt[j]!) - 0.3 * f;
      rau[i] = 0.855 + 0.06 * matt[j]! + 0.05 * saum + 0.05 * f;
    }
  }
  // Ankerlöcher mit dem flachen Abdruck des Kunststoffkonus
  for (let k = 0; k < 16; k++) {
    l.stempel(0.5 + (k % 4), 0.5 + Math.floor(k / 4), 0.07, 0.07, (i, dx, dy) => {
      const d = Math.sqrt(dx * dx + dy * dy);
      const loch = fuge(d, 0.013, 0.01, px);
      const konus = fuge(d, 0.032, 0.008, px);
      h[i]! -= 0.013 * loch + 0.002 * konus;
      ton[i]! *= (1 - 0.5 * loch) * (1 - 0.07 * konus);
      rau[i]! -= 0.08 * konus * (1 - loch);
    });
  }
  nutzeAb(l, { radius: 0.035, mass: 0.004, hell: 0.1, blank: 0.06, dunkel: 0.25, matt: 0.06, schatten: 0.6 });
}

/**
 * Beton aus Bretterschalung: Felder von 2 mal 2 m, darin die Abdrücke waagerechter Bretter mit ihrer Maserung.
 * Zwischen den Brettern liegen nur kleine Stufen und feine Grate, keine Rillen, sonst sieht die Wand nach Holz aus.
 */
export function betonDunkel(l: Leinwand): void {
  const { n, um, px, h, ton, rau, meter } = l;
  const z = new Zufall(l.saat);
  const grob = wolken(n, 8, 8, 4, l.saat + 1);
  const matt = wolken(n, 9, 9, 3, l.saat + 2);
  const faser = wolken(n, 7, 120, 2, l.saat + 3, 0.8);
  const grat = rauschen(n, 20, 40, l.saat + 4);
  const zahl = 16;
  const H = meter / zahl;
  const FELD = 2;
  const { spaet } = maserung(l, { zahl, waagerecht: true, ringe: [0.022, 0.034], aeste: 0 });
  const spalten = [0, 1].map(() => {
    const toene = verteilt(1, zahl, z);
    const hoehen = verteilt(1, zahl, z);
    // Die Bretter sind verschieden breit. Nur an den vollen Metern liegt immer ein Stoß.
    const grenzen = Array.from({ length: zahl + 1 }, (_, k) => k * H + (k % 4 === 0 ? 0 : z.zwischen(-0.045, 0.045)));
    return toene.map((t, k) => ({
      unten: grenzen[k]!,
      hoehe: grenzen[k + 1]! - grenzen[k]!,
      ton: t * 0.055,
      hoch: hoehen[k]! * 0.0022,
      kipp: z.zwischen(-0.008, 0.008),
      versatz: Math.floor(z.f() * n),
    }));
  });
  for (let y = 0; y < n; y++) {
    const v = (y + 0.5) * px;
    const dv = linienAbstand(v, FELD);
    const gv = fuge(dv, 0.002, 0.009, px);
    for (const [f, spalte] of spalten.entries()) {
      const k = spalte.findIndex((b) => v < b.unten + b.hoehe);
      const br = spalte[k]!;
      const q = v - br.unten;
      const rand = Math.min(q, br.hoehe - q);
      const stoss = fuge(rand, 0.0005, 0.008, px);
      const saum = 1 / (1 + (rand / 0.014) ** 2);
      // Maserung des Bretts auf seine wirkliche Breite gezogen
      const zeile = (Math.floor(((k + q / br.hoehe) * H) / px) & um) * n;
      for (let x = (f * n) / 2; x < ((f + 1) * n) / 2; x++) {
        const u = (x + 0.5) * px;
        const i = y * n + x;
        const j = zeile + ((x + br.versatz) & um);
        const feld = Math.max(gv, fuge(linienAbstand(u, FELD), 0.002, 0.009, px));
        // Wo Bretter klafften, ist Zementleim ausgetreten und als Grat stehen geblieben.
        const steg = stoss * weich(0.1, 0.9, grat[i]!) * (1 - feld);
        h[i] = (br.hoch + br.kipp * (q - br.hoehe / 2) + 0.0006 * spaet[j]! + 0.0004 * faser[j]! + 0.003 * steg) * (1 - feld) - 0.004 * feld;
        ton[i] = 1 + br.ton + 0.085 * grob[i]! - 0.05 * spaet[j]! + 0.03 * faser[j]! - 0.055 * saum + 0.08 * steg - 0.26 * feld;
        rau[i] = 0.835 + 0.05 * matt[i]! + 0.03 * spaet[j]! + 0.05 * feld;
      }
    }
  }
  // Ankerlöcher, bündig verspachtelt
  for (let k = 0; k < 16; k++) {
    const br = spalten[(k % 4) >> 1]![Math.floor(k / 4) * 4 + 1 + (k % 2)]!;
    l.stempel(0.5 + (k % 4), br.unten + br.hoehe / 2, 0.06, 0.06, (i, dx, dy) => {
      const d = Math.sqrt(dx * dx + dy * dy);
      const pfropfen = fuge(d, 0.024, 0.006, px);
      const rille = 1 - weich(0.001, Math.max(0.006, px * 1.3), Math.abs(d - 0.028));
      h[i] = mix(h[i]!, -0.0035, pfropfen) - 0.0015 * rille;
      ton[i] = mix(ton[i]!, 1.1, pfropfen) * (1 - 0.3 * rille);
      rau[i] = mix(rau[i]!, 0.76, pfropfen);
    });
  }
  nutzeAb(l, { radius: 0.03, mass: 0.004, hell: 0.12, blank: 0.05, dunkel: 0.12, matt: 0.05, schatten: 0.4 });
}

/** Glattes Fertigteil: nur alle 2 m eine waagerechte Schattenfuge, damit auch Pfeiler und Stufen ruhig bleiben. */
export function betonHell(l: Leinwand): void {
  const { n, um, px, h, ton, rau } = l;
  const z = new Zufall(l.saat);
  const grob = wolken(n, 7, 6, 3, l.saat + 1, 0.4);
  const matt = wolken(n, 8, 8, 3, l.saat + 2);
  const teile = [1, -1].map((s) => ({ ton: 0.012 * s, dx: Math.floor(z.f() * n), dy: Math.floor(z.f() * n) }));
  for (let y = 0; y < n; y++) {
    const v = (y + 0.5) * px;
    const teil = teile[Math.floor(v / 2)]!;
    const dv = linienAbstand(v, 2);
    const f = fuge(dv, 0.005, 0.014, px);
    const e = v / 2 - Math.floor(v / 2) - 0.5;
    const saum = 1 / (1 + (dv / 0.09) ** 2);
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const j = ((y + teil.dy) & um) * n + ((x + teil.dx) & um);
      h[i] = 0.004 * (1 - 4 * e * e) * (1 - f) - 0.008 * f;
      ton[i] = 1 + teil.ton + 0.045 * grob[j]! + 0.05 * e - 0.05 * saum - 0.3 * f;
      rau[i] = 0.845 + 0.05 * matt[j]! + 0.05 * f;
    }
  }
  nutzeAb(l, { radius: 0.035, mass: 0.004, hell: 0.09, blank: 0.05, dunkel: 0.25, matt: 0.05, schatten: 0.6 });
}

/** Geglätteter Estrich: Felder von 4 m mit Schnittfugen, darauf die Bögen des Flügelglätters. */
export function estrich(l: Leinwand): void {
  const { n, px, h, ton, rau } = l;
  const z = new Zufall(l.saat);
  const grob = wolken(n, 8, 8, 4, l.saat + 1);
  const blank = wolken(n, 9, 9, 3, l.saat + 2);
  const bahn = new Float32Array(n * n);
  const grat = new Float32Array(n * n);
  const zahl = 190;
  // Dünner als ein Pixel darf die Spur der Flügelkante nicht werden, sonst flimmert sie.
  const dick = Math.max(0.0035, 0.7 * px);
  for (let k = 0; k < zahl; k++) {
    // Ein Flügel der Glättmaschine poliert eine Bahn. Zur Mitte läuft sie weich aus, außen endet sie an der Flügelkante.
    const radius = z.zwischen(0.5, 0.95);
    const breit = z.zwischen(0.14, 0.28);
    const innen = radius - breit;
    const aussen = radius + 3 * dick;
    const richtung = z.f() * Math.PI * 2;
    const cx = Math.cos(richtung);
    const cy = Math.sin(richtung);
    const offen = z.zwischen(0.6, 0.86);
    const staerke = z.zwischen(0.35, 1);
    // Der Mittelpunkt liegt so, dass die Bahnen selbst gleichmäßig verteilt sind.
    const ort = [((k * 0.7548777) % 1) * l.meter - cx * radius, ((k * 0.5698403) % 1) * l.meter - cy * radius] as const;
    l.stempel(ort[0], ort[1], aussen, aussen, (i, dx, dy) => {
      const d2 = dx * dx + dy * dy;
      if (d2 > aussen * aussen || d2 < innen * innen) return;
      const d = Math.sqrt(d2);
      const w = (dx * cx + dy * cy) / d;
      if (w < offen) return;
      const kraft = staerke * weich(offen, 0.5 * (1 + offen), w);
      const q = Math.min((d - innen) / breit, 1);
      bahn[i]! += kraft * q * q * (1 - weich(radius - dick, radius + dick, d));
      grat[i]! += kraft * Math.exp(-(((d - radius) / dick) ** 2));
    });
  }
  for (let y = 0; y < n; y++) {
    const dv = linienAbstand((y + 0.5) * px, 4);
    const gv = fuge(dv, 0.003, 0.007, px);
    for (let x = 0; x < n; x++) {
      const du = linienAbstand((x + 0.5) * px, 4);
      const i = y * n + x;
      const f = Math.max(gv, fuge(du, 0.003, 0.007, px));
      const poliert = Math.min(bahn[i]!, 1.4);
      const rand = 1 / (1 + (Math.min(du, dv) / 0.07) ** 2);
      h[i] = 0.0007 * blank[i]! + 0.00003 * Math.min(grat[i]!, 1.2) - 0.004 * f;
      ton[i] = 1 + 0.065 * grob[i]! - 0.016 * poliert - 0.05 * rand - 0.45 * f;
      rau[i] = 0.56 + 0.06 * blank[i]! - 0.05 * poliert + 0.05 * rand + 0.25 * f;
    }
  }
  nutzeAb(l, { radius: 0.025, mass: 0.004, hell: 0.12, dunkel: 0.2, schatten: 0.5 });
}

/** Asphalt: dicht gewalzter Splitt, dessen Köpfe blank gefahren sind und im Lampenlicht glimmen. */
export function asphalt(l: Leinwand): void {
  const { n, h, ton, rau, meter } = l;
  const z = new Zufall(l.saat);
  const grob = wolken(n, 9, 9, 3, l.saat + 1);
  const matt = wolken(n, 8, 8, 3, l.saat + 2);
  ton.fill(0.82);
  rau.fill(0.93);
  h.fill(-0.0011);
  // Gestreut wird über ein verwackeltes Raster, damit weder Nester noch kahle Stellen entstehen.
  const walze = (raster: number, von: number, bis: number, dichte: number): void => {
    const w = meter / raster;
    for (let k = 0; k < raster * raster; k++) {
      const x = ((k % raster) + z.f()) * w;
      const y = (Math.floor(k / raster) + z.f()) * w;
      const a = z.zwischen(von, bis);
      const stein = {
        x,
        y,
        a,
        b: a * z.zwischen(0.68, 0.95),
        winkel: z.f() * Math.PI,
        basis: z.zwischen(-0.0004, 0),
        hoch: 0.001,
        kx: z.zwischen(-0.05, 0.05),
        ky: z.zwischen(-0.05, 0.05),
        ton: z.zwischen(0.92, 1.14) + (z.wahr(0.04) ? 0.22 : 0),
        farbig: z.zwischen(-0.06, 0.07),
        rau: z.zwischen(0.68, 0.86),
        e3: z.zwischen(-0.3, 0.3),
        e4: z.zwischen(-0.2, 0.2),
      };
      if (z.wahr(dichte)) lege(l, stein);
    }
  };
  walze(120, 0.007, 0.012, 1);
  walze(66, 0.011, 0.018, 0.6);
  for (let i = 0; i < ton.length; i++) {
    ton[i]! *= 1 + 0.08 * grob[i]!;
    rau[i]! += 0.05 * matt[i]! - 0.02;
  }
  nutzeAb(l, { radius: 0.012, mass: 0.0016, dunkel: 0.18, matt: 0.04, schatten: 0.25 });
}

/** Gipskarton, matt gestrichen: liegende Platten von 2,5 mal 1,25 m im Verband, verspachtelte Stöße und Schrauben. */
export function gips(l: Leinwand): void {
  const { n, px, h, ton, rau } = l;
  const z = new Zufall(l.saat);
  const grob = wolken(n, 6, 6, 3, l.saat + 1);
  const rolle = wolken(n, 64, 56, 2, l.saat + 2);
  const wellig = wolken(n, 14, 14, 2, l.saat + 3);
  for (let y = 0; y < n; y++) {
    const v = (y + 0.5) * px;
    const dv = linienAbstand(v, 1.25);
    const versatz = v < 1.25 ? 0 : 1.25;
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const du = linienAbstand((x + 0.5) * px + versatz, 2.5);
      const breite = 0.13 + 0.035 * wellig[i]!;
      const spachtel = Math.max(1 - weich(0.02, breite, du), 1 - weich(0.02, breite, dv));
      const f = Math.max(fuge(du, 0.0006, 0.003, px), fuge(dv, 0.0006, 0.003, px));
      // Der Spachtel trägt ganz flach auf, das Streiflicht sieht nur den weichen Buckel.
      h[i] = 0.0011 * spachtel - 0.0011 * f + 0.00016 * rolle[i]!;
      ton[i] = 1 + 0.036 * grob[i]! + 0.012 * rolle[i]! + 0.03 * spachtel - 0.1 * f;
      rau[i] = 0.925 + 0.025 * grob[i]! - 0.05 * spachtel;
    }
  }
  // Senkrechte Ständer alle 62,5 cm, je Platte vier Schrauben
  for (let k = 0; k < 4; k++) {
    for (let j = 0; j < 8; j++) {
      l.stempel(0.3125 + k * 0.625 + z.zwischen(-0.006, 0.006), 0.156 + j * 0.3125 + z.zwischen(-0.01, 0.01), 0.05, 0.05, (i, dx, dy) => {
        const d = Math.sqrt(dx * dx + dy * dy);
        const fleck = 1 - weich(0.014, 0.036, d);
        ton[i]! += 0.025 * fleck;
        rau[i]! -= 0.04 * fleck;
        h[i]! -= 0.0004 * (1 - weich(0.004, 0.014, d));
      });
    }
  }
}

/** Kellenputz: weich gewellte Wand mit breiten, flachen Kellenzügen, von denen hier und da ein Grat stehen blieb. */
export function putz(l: Leinwand): void {
  const { n, px, h, ton, rau } = l;
  const z = new Zufall(l.saat);
  const grob = wolken(n, 8, 8, 3, l.saat + 1);
  const welle = wolken(n, 7, 7, 2, l.saat + 2);
  const luecke = rauschen(n, 20, 20, l.saat + 3);
  const koernung = wolken(n, 70, 70, 2, l.saat + 4);
  const zahl = 230;
  const hell = gemischt(zahl, z);
  for (let k = 0; k < zahl; k++) {
    const lang = z.zwischen(0.22, 0.48);
    const breit = z.zwischen(0.075, 0.15);
    const winkel = z.zwischen(-0.6, 0.6) + (z.wahr(0.5) ? Math.PI : 0);
    const c = Math.cos(winkel);
    const s = Math.sin(winkel);
    const krumm = z.zwischen(0.5, 1.4);
    const kipp = z.zwischen(0.0004, 0.0012);
    const r = lang + breit;
    l.stempel(((k * 0.7548777) % 1) * l.meter, ((k * 0.5698403) % 1) * l.meter, r, r, (i, dx, dy) => {
      const a = dx * c + dy * s;
      const q = (dy * c - dx * s - krumm * a * a * 0.5) / breit;
      const e = a / lang;
      const d = q * q + e * e * e * e;
      if (d >= 1) return;
      const rand = 1 - Math.sqrt(d);
      // Auf der einen Seite läuft der Zug flach aus, auf der anderen endet er knapp.
      const deckung = q > 0 ? klemme((rand * breit) / (px * 1.5), 0, 1) : weich(0, 0.7, rand);
      const grat = q > 0 ? (1 - weich(0.02, 0.16, rand)) * weich(0.15, 1, luecke[i]!) : 0;
      h[i] = mix(h[i]!, kipp * q + 0.0009 * grat, deckung);
      ton[i] = mix(ton[i]!, 1 + 0.028 * hell[k]!, deckung);
    });
  }
  for (let i = 0; i < ton.length; i++) {
    ton[i]! += 0.07 * grob[i]! + 0.01 * koernung[i]!;
    h[i]! += 0.0028 * welle[i]! + 0.0001 * koernung[i]!;
    rau[i] = 0.93 + 0.035 * grob[i]!;
  }
  nutzeAb(l, { radius: 0.025, mass: 0.0014, hell: 0.05, blank: 0.05, dunkel: 0.06, matt: 0.02, schatten: 0.12 });
}
