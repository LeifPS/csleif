import { klemme, mix, weich } from '../../../../shared/mathe/mathe.ts';
import { Zufall } from '../../../../shared/mathe/zufall.ts';
import { fuge, linienAbstand, nutzeAb, type Leinwand } from './leinwand.ts';
import { rauschen, verteilt, wolken, type Feld } from './rauschen.ts';

// Metallanteile liegen bewusst unter 1: Ein Rest Streufarbe hält die Flächen auch dort lesbar, wo sich nichts spiegelt.
const BLANK = 0.8;
const ZINK = 0.7;
const LACK = 0.18;

/** Runder Kopf (Niet, Schraube) mit `r` Metern Radius und dunklem Hof. */
function kopf(l: Leinwand, x: number, y: number, r: number, hoch: number, ton: number, rau: number): void {
  const { px, h } = l;
  l.stempel(x, y, r * 2.2, r * 2.2, (i, dx, dy) => {
    const d = Math.sqrt(dx * dx + dy * dy) / r;
    const deckung = klemme(((1 - d) * r) / px + 0.5, 0, 1);
    const hof = 1 - weich(0.9, 2.1, d);
    l.frei[i]! *= 1 - 0.45 * hof * (1 - deckung);
    l.ton[i]! *= 1 - 0.22 * hof * (1 - deckung);
    if (deckung === 0) return;
    h[i]! += hoch * Math.sqrt(Math.max(0, 1 - d * d * 0.92)) * deckung;
    l.ton[i] = mix(l.ton[i]!, ton * (1 + 0.1 * (1 - d * d)), deckung);
    l.rau[i] = mix(l.rau[i]!, rau, deckung);
  });
}

/**
 * Reibt den Lack stellenweise bis aufs Blech ab. `kante` kommt aus `nutzeAb`. Sie wird zum Rauschen addiert statt damit
 * malgenommen: So wachsen die Stellen aus den Kanten heraus und haben keinen geraden Rand auf der Fläche.
 */
function reibeAb(l: Leinwand, kante: Feld, stellen: Feld): void {
  for (let i = 0; i < kante.length; i++) {
    const a = weich(1.9, 2, stellen[i]! + 2.4 * kante[i]!);
    if (a === 0) continue;
    l.r[i] = mix(l.r[i]!, 0.19, a);
    l.g[i] = mix(l.g[i]!, 0.195, a);
    l.b[i] = mix(l.b[i]!, 0.2, a);
    l.ton[i] = mix(l.ton[i]!, 1, a);
    l.rau[i] = mix(l.rau[i]!, 0.42, a);
    l.metall[i] = mix(l.metall[i]!, BLANK, a);
  }
}

/** Zieht feine, gerade Kratzer, höchstens um `neigung` gegen die Waagerechte gedreht. `mal` bekommt die Deckung. */
function verkratze(l: Leinwand, z: Zufall, zahl: number, von: number, bis: number, neigung: number, mal: (i: number, deckung: number) => void): void {
  const HALB = 0.0008;
  const { px, meter } = l;
  for (let k = 0; k < zahl; k++) {
    const lang = z.zwischen(von, bis) / 2;
    const w = z.zwischen(-neigung, neigung);
    const c = Math.cos(w);
    const s = Math.sin(w);
    // Schmaler als ein Pixel: Die Deckung sinkt, die Linie bleibt gleich breit.
    const staerke = z.zwischen(0.35, 1) * Math.min(1, (2 * HALB) / px);
    l.stempel(((k * 0.7548777) % 1) * meter, ((k * 0.5698403) % 1) * meter, lang * Math.abs(c) + px, lang * Math.abs(s) + px * 2, (i, dx, dy) => {
      const a = (dx * c + dy * s) / lang;
      const q = Math.abs(dy * c - dx * s);
      const deckung = klemme(1 - (q - HALB) / px, 0, 1) * (1 - a * a);
      if (deckung > 0) mal(i, deckung * staerke);
    });
  }
}

/** Schwere Stahlplatten, 2 mal 1 m im Verband, mit Schweißnähten und Anlauffarben daneben. */
export function stahl(l: Leinwand): void {
  const { n, px, h, ton, rau, metall } = l;
  const z = new Zufall(l.saat);
  const haut = wolken(n, 9, 9, 4, l.saat + 1);
  const wisch = wolken(n, 8, 8, 4, l.saat + 3);
  const beule = rauschen(n, 7, 7, l.saat + 4);
  const platten = [
    { ton: 0.02, rau: -0.02 },
    { ton: -0.02, rau: 0.02 },
  ];
  const NAHT = 0.0095;
  for (let y = 0; y < n; y++) {
    const v = (y + 0.5) * px;
    const reihe = Math.floor(v);
    const dv = linienAbstand(v, 1);
    const platte = platten[reihe]!;
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) * px;
      const du = linienAbstand(u + reihe, 2);
      const i = y * n + x;
      const d = Math.min(du, dv);
      const q = d / NAHT;
      const raupe = q < 1.4 ? 1 - weich(0.55, 1.4, q) : 0;
      // Schuppen der Raupe, quer zur Schweißrichtung
      const schuppe = Math.cos(((du < dv ? v : u) / 0.0157 + q * q * 0.35) * Math.PI * 2);
      const glut = d < 0.12 ? Math.exp(-((d / 0.036) ** 2)) * (1 - raupe) : 0;
      const blau = d < 0.15 ? Math.exp(-(((d - 0.06) / 0.018) ** 2)) : 0;
      h[i] = 0.0022 * raupe + 0.00035 * raupe * schuppe + 0.0012 * beule[i]!;
      ton[i] = 1 + platte.ton + 0.06 * haut[i]! - 0.12 * glut + 0.12 * raupe * (1 + 0.5 * schuppe);
      l.r[i]! *= 1 + 0.16 * glut - 0.05 * blau;
      l.b[i]! *= 1 - 0.22 * glut + 0.07 * blau;
      rau[i] = 0.42 + platte.rau + 0.05 * wisch[i]! + 0.09 * glut - 0.05 * raupe;
      metall[i] = BLANK;
    }
  }
  verkratze(l, z, 110, 0.12, 0.5, 0.5, (i, d) => {
    ton[i]! += 0.16 * d;
    rau[i]! += 0.1 * d;
  });
  nutzeAb(l, { radius: 0.03, mass: 0.002, dunkel: 0.12, matt: 0.04, schatten: 0.25 });
}

/** Dunkel beschichteter Stahl: alle 2 m ein senkrechter Stoß mit Nietreihe, sonst ruhig. */
export function stahlDunkel(l: Leinwand): void {
  const { n, px, h, ton, rau, metall } = l;
  const grob = wolken(n, 8, 8, 4, l.saat + 1);
  const lack = rauschen(n, 90, 90, l.saat + 2);
  const wisch = wolken(n, 10, 9, 3, l.saat + 3);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) * px;
      const i = y * n + x;
      const f = fuge(linienAbstand(u, 2), 0.001, 0.004, px);
      // Das rechte Blech liegt als Lasche über dem linken.
      const lasche = 1 - weich(0.115, 0.123, u);
      h[i] = 0.004 * lasche * (1 - f) - 0.002 * f + 0.0001 * lack[i]!;
      ton[i] = 1 + 0.085 * grob[i]! - 0.25 * f;
      rau[i] = 0.45 + 0.055 * wisch[i]! + 0.02 * lack[i]! + 0.15 * f;
      metall[i] = 0.45;
    }
  }
  nutzeAb(l, { radius: 0.02, mass: 0.003, hell: 0.35, blank: 0.06, dunkel: 0.2, matt: 0.05, schatten: 0.4 });
  for (let k = 0; k < 16; k++) kopf(l, 0.06, 0.0625 + k * 0.125, 0.018, 0.009, 1.15, 0.38);
}

/** Schräge Warnstreifen aus dickem Lack, an den Streifenkanten leicht abgesprungen und fein verkratzt. */
export function warnstreifen(l: Leinwand): void {
  const { n, px, h, ton, rau, r, g, b } = l;
  const z = new Zufall(l.saat);
  const grob = wolken(n, 9, 9, 3, l.saat + 1);
  const stellen = wolken(n, 12, 12, 2, l.saat + 2);
  const platz = wolken(n, 80, 80, 2, l.saat + 3, 0.6);
  const gelb = [0.58, 0.363, 0.0185] as const;
  const graphit = [0.0168, 0.0203, 0.0273] as const;
  const grundierung = [0.075, 0.076, 0.078] as const;
  const PERIODE = 0.25;
  const weg = new Float32Array(n * n);
  verkratze(l, z, 130, 0.08, 0.4, 0.35, (i, d) => {
    weg[i] = Math.max(weg[i]!, 0.7 * d);
  });
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const s = ((x + y + 1) * px) / PERIODE;
      const q = s - Math.floor(s);
      // Abstand quer zum Streifen, positiv im Gelben
      const d = (0.23 - Math.abs(q - 0.25)) * PERIODE * Math.SQRT1_2;
      const a = klemme(d / px + 0.5, 0, 1);
      const saum = Math.exp(-((d / 0.009) ** 2));
      const w = Math.max(weg[i]!, weich(1.4, 1.58, platz[i]! + 0.5 * stellen[i]! + 0.75 * saum));
      r[i] = mix(mix(graphit[0], gelb[0], a), grundierung[0], w);
      g[i] = mix(mix(graphit[1], gelb[1], a), grundierung[1], w);
      b[i] = mix(mix(graphit[2], gelb[2], a), grundierung[2], w);
      ton[i] = 1 + 0.1 * grob[i]!;
      h[i] = 0.0005 * weich(-0.004, 0.004, d) - 0.0004 * w;
      rau[i] = 0.54 + 0.06 * grob[i]! + 0.18 * w;
    }
  }
}

/** Tränenblech: linsenförmige Rippen, abwechselnd um 90 Grad gedreht und oben blank gelaufen. */
export function blech(l: Leinwand): void {
  const { n, px, h, ton, rau, metall } = l;
  const z = new Zufall(l.saat);
  const grob = wolken(n, 9, 9, 3, l.saat + 1);
  const wisch = wolken(n, 10, 10, 3, l.saat + 2);
  const ZELLEN = 20;
  const w = l.meter / ZELLEN;
  // Linse aus zwei Kreisbögen: halbe Länge L, halbe Breite B
  const L = 0.0225;
  const B = 0.0062;
  const R = (L * L + B * B) / (2 * B);
  for (let k = 0; k < ZELLEN * ZELLEN; k++) {
    const kx = k % ZELLEN;
    const ky = Math.floor(k / ZELLEN);
    const s = (kx + ky) % 2 === 0 ? Math.SQRT1_2 : -Math.SQRT1_2;
    const hoch = 0.0021 * z.zwischen(0.92, 1.05);
    l.stempel((kx + 0.5) * w, (ky + 0.5) * w, w * 0.6, w * 0.6, (i, dx, dy) => {
      const a = dx * Math.SQRT1_2 + dy * s;
      const q = Math.abs(dy * Math.SQRT1_2 - dx * s);
      const d = R - Math.sqrt(a * a + (q + R - B) * (q + R - B));
      h[i] = Math.max(h[i]!, hoch * weich(-0.0008 - px * 0.5, Math.max(0.0042, px * 1.5), d));
    });
  }
  for (let i = 0; i < ton.length; i++) {
    const oben = weich(0.6, 1, h[i]! / 0.0021);
    ton[i] = 0.94 + 0.045 * grob[i]! + 0.2 * oben;
    rau[i] = 0.405 + 0.035 * wisch[i]! - 0.14 * oben;
    metall[i] = BLANK;
  }
  nutzeAb(l, { radius: 0.012, mass: 0.0014, dunkel: 0.2, matt: 0.06, schatten: 0.4 });
}

/** Blau lackierte Blechtafeln, 1 m breit und 2 m hoch, mit gekanteten Rändern, zwei Sicken und Schrauben. */
export function blechBlau(l: Leinwand): void {
  const { n, px, h, ton, rau, metall } = l;
  const grob = wolken(n, 8, 8, 3, l.saat + 1);
  const wisch = wolken(n, 10, 8, 3, l.saat + 2);
  const lauf = wolken(n, 40, 5, 2, l.saat + 3);
  const beule = rauschen(n, 6, 4, l.saat + 4);
  const stellen = wolken(n, 60, 22, 3, l.saat + 5, 0.7);
  const toene = [0.025, -0.025];
  for (let y = 0; y < n; y++) {
    const v = (y + 0.5) * px;
    const dv = linienAbstand(v, 2);
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) * px;
      const du = linienAbstand(u, 1);
      const i = y * n + x;
      const eu = Math.max(0, 0.03 - du);
      const ev = Math.max(0, 0.03 - dv);
      const rand = 0.03 - Math.sqrt(eu * eu + ev * ev);
      const f = fuge(rand, 0.004, 0.003, px);
      const kante = fuge(rand, 0.004, 0.013, px);
      const sicke = 1 - weich(0.006, 0.026, linienAbstand(u + 0.25, 0.5));
      h[i] = 0.0016 * beule[i]! - 0.004 * kante * kante - 0.008 * f + 0.0045 * sicke * (1 - kante);
      ton[i] = 1 + toene[u < 1 ? 0 : 1]! + 0.07 * grob[i]! + 0.025 * lauf[i]! - 0.45 * f;
      rau[i] = 0.44 + 0.055 * wisch[i]! + 0.025 * lauf[i]! + 0.2 * f;
      metall[i] = LACK;
    }
  }
  const vor = nutzeAb(l, { radius: 0.022, mass: 0.004, hell: 0.3, blank: 0.08, dunkel: 0.25, matt: 0.05, schatten: 0.5 });
  reibeAb(l, vor, stellen);
  for (let t = 0; t < 2; t++) {
    for (let k = 0; k < 4; k++) {
      for (const s of [0.045, 0.955]) kopf(l, t + s, 0.25 + k * 0.5, 0.0095, 0.0035, 1.05, 0.4);
    }
  }
}

/** Orange lackiertes Kastenblech mit breiten, flachen Rippen. */
export function blechOrange(l: Leinwand): void {
  const { n, px, h, ton, rau, metall } = l;
  const z = new Zufall(l.saat);
  const grob = wolken(n, 8, 8, 3, l.saat + 1);
  const wisch = wolken(n, 10, 8, 3, l.saat + 2);
  const lauf = wolken(n, 40, 5, 2, l.saat + 3);
  const stellen = wolken(n, 50, 20, 4, l.saat + 4, 0.7);
  const W = 0.25;
  const toene = verteilt(8, 1, z);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) * px;
      const i = y * n + x;
      // Rinne mit schrägen Flanken zwischen den Rippen
      const rinne = 1 - weich(0.022, 0.044, linienAbstand(u, W));
      h[i] = -0.017 * rinne;
      ton[i] = 1 + 0.02 * toene[Math.floor(u / W)]! + 0.065 * grob[i]! + 0.03 * lauf[i]!;
      rau[i] = 0.49 + 0.055 * wisch[i]! + 0.03 * lauf[i]!;
      metall[i] = LACK;
    }
  }
  const vor = nutzeAb(l, { radius: 0.03, mass: 0.012, hell: 0.2, blank: 0.08, dunkel: 0.3, matt: 0.08, schatten: 0.4 });
  reibeAb(l, vor, stellen);
}

/** Verzinktes Wellblech, Wellen senkrecht: Tafeln von 1 mal 2 m, auf den Kämmen verschraubt. */
export function wellblech(l: Leinwand): void {
  const { n, px, h, ton, rau, metall } = l;
  const z = new Zufall(l.saat);
  const grob = wolken(n, 9, 9, 4, l.saat + 1);
  const lauf = wolken(n, 50, 5, 3, l.saat + 2);
  const WELLE = 0.125;
  const bahnen = [0.015, -0.015];
  for (let y = 0; y < n; y++) {
    const stoss = fuge(linienAbstand((y + 0.5) * px + 1, 2), 0.0005, 0.005, px);
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) * px;
      const i = y * n + x;
      const c = Math.cos((u / WELLE) * Math.PI * 2);
      const naht = 1 - weich(0, Math.max(0.004, px * 1.5), linienAbstand(u - 0.03, 1));
      h[i] = 0.013 * c - 0.003 * stoss - 0.002 * naht;
      const tal = 0.5 - 0.5 * c;
      ton[i] = 1 + bahnen[u < 1 ? 0 : 1]! + 0.07 * grob[i]! + 0.05 * lauf[i]! - 0.16 * tal * tal - 0.3 * stoss - 0.3 * naht;
      rau[i] = 0.44 + 0.045 * grob[i]! + 0.045 * lauf[i]! + 0.08 * tal;
      metall[i] = ZINK;
      l.frei[i] = 1 - 0.28 * tal * tal;
    }
  }
  for (let k = 0; k < 8; k++) {
    for (const v of [0.05, 1.05]) {
      const x = k * WELLE * 2 + (v > 1 ? WELLE : 0);
      kopf(l, x, v, 0.0105, 0.005, 1.02, 0.42);
      const lang = z.zwischen(0.1, 0.35);
      l.stempel(x, v - lang / 2, 0.03, lang / 2, (i, dx, dy) => {
        const s = (lang / 2 - dy) / lang;
        const q = dx / 0.009;
        ton[i]! -= (0.12 * (1 - s) * weich(0.03, 0.12, s)) / (1 + q * q * q * q);
      });
    }
  }
}

/** Gitterrost: hohe Tragstäbe entlang v, flachere Querstäbe entlang u. `frei` ist hier die Lochmaske, 0 = Loch. */
export function gitter(l: Leinwand): void {
  const { n, px, h, ton, rau, metall, frei } = l;
  const grob = wolken(n, 8, 8, 3, l.saat + 1);
  const TRAG = 1 / 24;
  const QUER = 1 / 8;
  const HALB_T = 0.0056;
  const HALB_Q = 0.0048;
  for (let y = 0; y < n; y++) {
    const dv = linienAbstand((y + 0.5) * px, QUER);
    for (let x = 0; x < n; x++) {
      const du = linienAbstand((x + 0.5) * px, TRAG);
      const i = y * n + x;
      const trag = klemme((HALB_T - du) / px + 0.5, 0, 1);
      const quer = klemme((HALB_Q - dv) / px + 0.5, 0, 1);
      const a = Math.max(trag, quer);
      frei[i] = a;
      const rt = Math.max(0, 1 - (du / (HALB_T * 1.35)) ** 2);
      const rq = Math.max(0, 1 - (dv / (HALB_Q * 1.35)) ** 2);
      h[i] = Math.max(0.0042 * Math.sqrt(rt), 0.0032 * Math.sqrt(rq) - 0.0016);
      // In den Löchern steht die mittlere Farbe, damit beim Verkleinern keine dunklen Säume entstehen.
      ton[i] = mix(1, mix(0.82, 1.08, trag) + 0.08 * grob[i]!, a);
      rau[i] = 0.52 + 0.05 * grob[i]! - 0.06 * trag;
      metall[i] = ZINK;
    }
  }
}
