import { klemme, mix, weich } from '../../../../shared/mathe/mathe.ts';
import { Zufall } from '../../../../shared/mathe/zufall.ts';
import { lege, type Brocken } from './brocken.ts';
import { linienAbstand, nutzeAb, type Leinwand } from './leinwand.ts';
import { glaette, rauschen, wolken } from './rauschen.ts';

/** Schüttung aus runden Kieseln. Große liegen oben, kleine füllen die Lücken. */
export function kies(l: Leinwand): void {
  const z = new Zufall(l.saat);
  l.ton.fill(0.34);
  l.rau.fill(1);
  const steine: Brocken[] = [];
  const schuette = (zahl: number, von: number, bis: number, tief: number): void => {
    for (let k = 0; k < zahl; k++) {
      const a = z.zwischen(von, bis);
      const hell = z.f();
      steine.push({
        x: z.f() * l.meter,
        y: z.f() * l.meter,
        a,
        b: a * z.zwischen(0.62, 0.95),
        winkel: z.f() * Math.PI,
        basis: tief + z.zwischen(0, 0.012),
        hoch: a * z.zwischen(0.45, 0.7),
        kx: z.zwischen(-0.22, 0.22),
        ky: z.zwischen(-0.22, 0.22),
        ton: 0.7 + 0.62 * hell + (hell > 0.95 ? 0.2 : 0),
        farbig: z.zwischen(-0.12, 0.12),
        rau: z.zwischen(0.84, 1),
        e3: z.zwischen(-0.16, 0.16),
        e4: z.zwischen(-0.12, 0.05),
      });
    }
  };
  schuette(7000, 0.009, 0.015, 0);
  schuette(3600, 0.015, 0.023, 0.004);
  schuette(1000, 0.023, 0.036, 0.008);
  steine.sort((p, q) => p.basis - q.basis);
  for (const s of steine) lege(l, s);
  nutzeAb(l, { radius: 0.03, mass: 0.018, hell: 0.08, dunkel: 0.52, matt: 0.03, schatten: 0.75 });
}

/** Lockere Erde: Krümel in drei Größen, Mulden dunkel und feucht. */
export function erde(l: Leinwand): void {
  const { n, h, ton, rau } = l;
  const z = new Zufall(l.saat);
  const huegel = wolken(n, 7, 7, 3, l.saat + 1);
  const feucht = wolken(n, 8, 8, 3, l.saat + 2);
  const biegX = rauschen(n, 56, 56, l.saat + 3);
  const biegY = rauschen(n, 56, 56, l.saat + 4);
  const fein = wolken(n, 90, 90, 2, l.saat + 5, 0.8);
  const kruemle = (zahl: number, von: number, bis: number, streuung: number): void => {
    for (let k = 0; k < zahl; k++) {
      const a = z.zwischen(von, bis);
      const quer = a * z.zwischen(0.65, 1);
      const winkel = z.f() * Math.PI;
      const c = Math.cos(winkel);
      const s = Math.sin(winkel);
      const basis = z.zwischen(-0.35, 0.05) * a;
      const hoch = a * z.zwischen(0.5, 0.75);
      const hell = 1 + z.zwischen(-streuung, streuung);
      l.stempel(z.f() * l.meter, z.f() * l.meter, a * 1.5, a * 1.5, (i, dx, dy) => {
        // Verbogene Koordinaten machen aus Eiern Klumpen.
        const ex = dx + biegX[i]! * a * 0.4;
        const ey = dy + biegY[i]! * a * 0.4;
        const p = (ex * c + ey * s) / a;
        const q = (ey * c - ex * s) / quer;
        const d2 = p * p + q * q;
        if (d2 >= 1) return;
        const hier = basis + hoch * Math.sqrt(1 - d2);
        if (hier <= h[i]!) return;
        h[i] = hier;
        ton[i] = hell;
      });
    }
  };
  h.fill(-0.004);
  kruemle(11000, 0.006, 0.013, 0.2);
  kruemle(2600, 0.013, 0.024, 0.16);
  kruemle(300, 0.024, 0.042, 0.1);
  // Weichgezeichnet haben die Klumpen keine harten Kanten mehr, der feine Grus kommt danach darüber.
  const weiche = glaette(h, n, 0.005 / l.px);
  for (let i = 0; i < ton.length; i++) {
    h[i] = 0.3 * h[i]! + 0.55 * weiche[i]! + 0.011 * huegel[i]! + 0.0008 * fein[i]!;
    ton[i]! *= 1 + 0.12 * feucht[i]! + 0.09 * fein[i]!;
    rau[i] = 0.965 + 0.06 * feucht[i]!;
    l.stich(i, 0.05 * feucht[i]!);
  }
  // Kiesel und Rindenstücke, im goldenen Schnitt verteilt und halb eingesunken
  for (let k = 0; k < 360; k++) {
    const rinde = k % 2 > 0;
    const a = rinde ? z.zwischen(0.01, 0.022) : z.zwischen(0.006, 0.013);
    const x = ((k * 0.7548777) % 1) * l.meter;
    const y = ((k * 0.5698403) % 1) * l.meter;
    lege(l, {
      x,
      y,
      a,
      b: a * (rinde ? z.zwischen(0.2, 0.34) : z.zwischen(0.65, 0.95)),
      winkel: z.f() * Math.PI,
      basis: h[Math.floor(y / l.px) * n + Math.floor(x / l.px)]!,
      hoch: rinde ? 0.002 : a * 0.4,
      kx: z.zwischen(-0.1, 0.1),
      ky: z.zwischen(-0.1, 0.1),
      ton: z.zwischen(1.2, 1.9),
      farbig: rinde ? z.zwischen(0, 0.2) : z.zwischen(-0.35, -0.1),
      rau: 0.88,
      e3: rinde ? 0 : z.zwischen(-0.2, 0.2),
      e4: rinde ? 0 : z.zwischen(-0.15, 0.1),
    });
  }
  nutzeAb(l, { radius: 0.03, mass: 0.01, hell: 0.16, dunkel: 0.42, schatten: 0.55 });
}

/** Noppenbelag aus Gummi. */
export function gummi(l: Leinwand): void {
  const { n, px, h, ton, rau } = l;
  const grob = wolken(n, 9, 9, 3, l.saat + 1);
  const wisch = wolken(n, 10, 10, 3, l.saat + 2);
  const W = 0.05;
  const R = 0.0165;
  for (let y = 0; y < n; y++) {
    const dy = linienAbstand((y + 0.5) * px + W / 2, W);
    for (let x = 0; x < n; x++) {
      const dx = linienAbstand((x + 0.5) * px + W / 2, W);
      const i = y * n + x;
      const d = Math.sqrt(dx * dx + dy * dy);
      const noppe = 1 - weich(R - Math.max(0.0035, px * 1.3), R, d);
      h[i] = 0.0026 * noppe;
      ton[i] = 0.92 + 0.08 * grob[i]! + 0.22 * noppe * (1 + 0.4 * wisch[i]!);
      rau[i] = 0.94 + 0.03 * grob[i]! - 0.16 * noppe * (0.75 + 0.5 * wisch[i]!);
    }
  }
  nutzeAb(l, { radius: 0.012, mass: 0.0016, hell: 0.2, dunkel: 0.25, schatten: 0.45 });
}

/** Dichtes Blattwerk in drei Schichten. `frei` ist hier die Lochmaske, 0 = Loch. */
export function laub(l: Leinwand): void {
  const { px, h, ton, rau, r, g, b, frei } = l;
  const z = new Zufall(l.saat);
  const [R, G, B] = l.grund;
  frei.fill(0);
  h.fill(-0.02);
  // Halbe Breite des Blatts vom Stiel (0) bis zur Spitze (1)
  const STUFEN = 256;
  const umriss = Float32Array.from({ length: STUFEN + 1 }, (_, k) => Math.max(0, Math.sin(Math.PI * (k / STUFEN) ** 0.78)) ** 0.85);
  const lagen = [
    { zahl: 300, ton: 0.42, basis: -0.02 },
    { zahl: 200, ton: 0.8, basis: -0.009 },
    { zahl: 130, ton: 1.25, basis: 0.002 },
  ];
  for (const lage of lagen) {
    for (let k = 0; k < lage.zahl; k++) {
      const lang = z.zwischen(0.07, 0.12);
      const breit = lang * z.zwischen(0.28, 0.38);
      const w = z.f() * Math.PI * 2;
      const c = Math.cos(w);
      const s = Math.sin(w);
      const hell = lage.ton * z.zwischen(0.8, 1.22);
      const jung = z.zwischen(-0.1, 0.22);
      const kx = z.zwischen(-0.3, 0.3);
      const ky = z.zwischen(-0.3, 0.3);
      const falz = z.zwischen(0.18, 0.36);
      const krumm = z.zwischen(-0.5, 0.5) * lang;
      // Gleichmäßig gestreut, sonst klaffen Löcher, die sich mit der Kachel wiederholen.
      const x = ((k * 0.7548777 + z.f() * 0.06) % 1) * l.meter;
      const y = ((k * 0.5698403 + z.f() * 0.06 + lage.basis * 20 + 1) % 1) * l.meter;
      const quer = breit + Math.abs(krumm) / 4 + px;
      l.stempel(x, y, Math.abs(c) * lang + Math.abs(s) * quer, Math.abs(s) * lang + Math.abs(c) * quer, (i, dx, dy) => {
        // t läuft vom Stiel (0) zur Spitze (1)
        const t = (dx * c + dy * s) / (2 * lang) + 0.5;
        if (t <= 0 || t >= 1) return;
        const q = dy * c - dx * s - krumm * (t - 0.5) * (t - 0.5);
        const aq = Math.abs(q);
        const rand = breit * umriss[Math.round(t * STUFEN)]!;
        const deckung = klemme((rand - aq) / px + 0.5, 0, 1);
        if (deckung === 0) return;
        const e = aq / Math.max(1e-4, rand);
        const rippe = 1 - weich(0.0008, 0.0008 + Math.max(0.002, px), aq);
        const nerv = linienAbstand(t * 2 * lang - aq * 0.95, 0.017);
        const ader = (1 - weich(0.0004, 0.0004 + Math.max(0.0018, px * 0.9), nerv)) * (1 - e * 0.7);
        const hier = lage.basis + kx * dx + ky * dy - falz * aq - 0.05 * (t - 0.45) * (t - 0.45) - 0.0011 * ader + 0.0008 * rippe;
        h[i] = mix(h[i]!, hier, deckung);
        ton[i] = mix(ton[i]!, hell * (1 + 0.22 * rippe + 0.08 * ader - 0.12 * e * e), deckung);
        r[i] = mix(r[i]!, R * (1 + jung * 1.6), deckung);
        g[i] = mix(g[i]!, G * (1 + jung * 0.25), deckung);
        b[i] = mix(b[i]!, B * (1 - jung * 0.8), deckung);
        rau[i] = mix(rau[i]!, 0.88 - 0.1 * (1 - e), deckung);
        frei[i] = Math.max(frei[i]!, deckung);
      });
    }
  }
  for (let i = 0; i < ton.length; i++) {
    // In den Löchern steht dunkles Laub statt Schwarz, damit Ränder beim Verkleinern nicht ausfransen.
    if (frei[i] === 0) ton[i] = 0.5;
  }
}
