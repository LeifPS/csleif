import { neueDaten } from '../../shared/daten/daten.ts';
import { kartenSumme } from '../../shared/karten/index.ts';
import type { Karte } from '../../shared/karten/karte.ts';
import { GANG_FALL, GANG_GEHEN, GANG_LEITER, GANG_SPRUNG, nachBase64, type NavDatei } from '../../shared/nav/netz.ts';
import { LEITER_UEBERSTAND } from '../../shared/sim/bewegung.ts';
import { MASKE_SICHT, MASKE_SPIELER, neuerTreffer } from '../../shared/welt/kollision.ts';
import { Welt } from '../../shared/welt/welt.ts';

/** Kantenlänge der Tastpunkte in Metern. */
const C = 0.25;
/** Größte Seitenlänge einer Fläche in Tastpunkten. */
const MAX_SEITE = 28;
const RICHTUNGEN = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;

interface Punkt {
  ix: number;
  iz: number;
  y: number;
  geduckt: boolean;
  /** Je Richtung der Nachbar und wie man hinkommt. */
  nachbar: (Punkt | null)[];
  art: number[];
  flaeche: number;
  /** Seitenlänge des größten Quadrats, dessen obere linke Ecke dieser Punkt ist. */
  quadrat: number;
}

const daten = neueDaten();
const B = daten.bewegung;
const HALB = B.halbeBreite;
/** Mit angezogenen Beinen kommt man im Sprung so hoch, mit etwas Reserve. */
const SPRUNG_MAX = B.sprungHoehe + (B.hoeheStehend - B.hoeheGeduckt) - 0.12;
const FALL_MAX = 6.5;
const BODEN_NEIGUNG = Math.cos((B.steigungMaxGrad * Math.PI) / 180) - 0.001;

export interface Bauergebnis {
  datei: NavDatei;
  punkte: number;
}

/** Tastet alles ab, was ein Spieler von den Startpunkten aus erreicht, und fasst es zu Rechtecken zusammen. */
export function baueNavNetz(karte: Karte): Bauergebnis {
  const welt = new Welt(karte.bloecke, [], karte.glas.length);
  // Scheiben gelten als zerbrochen: Dahinter soll das Netz weitergehen.
  welt.kaputt.fill(1);
  const t = neuerTreffer();
  const saeulen = new Map<string, Punkt[]>();
  const punkte: Punkt[] = [];

  const fahre = (x: number, y: number, z: number, nx: number, ny: number, nz: number, hoehe: number): void =>
    welt.fahreKasten(x, y + hoehe / 2, z, nx, ny + hoehe / 2, nz, HALB, hoehe / 2, HALB, MASKE_SPIELER, t);

  const punktBei = (ix: number, iz: number, y: number): Punkt | null => {
    const k = `${ix},${iz}`;
    let s = saeulen.get(k);
    if (s === undefined) saeulen.set(k, (s = []));
    for (const p of s) if (Math.abs(p.y - y) < 0.2) return p;
    const x = (ix + 0.5) * C;
    const z = (iz + 0.5) * C;
    const steht = welt.istFrei(x, y + 0.02 + B.hoeheStehend / 2, z, HALB - 0.002, B.hoeheStehend / 2 - 0.002, HALB - 0.002, MASKE_SPIELER);
    if (!steht && !welt.istFrei(x, y + 0.02 + B.hoeheGeduckt / 2, z, HALB - 0.002, B.hoeheGeduckt / 2 - 0.002, HALB - 0.002, MASKE_SPIELER)) return null;
    const p: Punkt = { ix, iz, y, geduckt: !steht, nachbar: [null, null, null, null], art: [0, 0, 0, 0], flaeche: -1, quadrat: 0 };
    s.push(p);
    punkte.push(p);
    return p;
  };

  /** Boden unter einem Punkt suchen und dort beginnen. */
  const beginne = (x: number, y: number, z: number): Punkt | null => {
    for (let r = 0; r < 4; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          const ix = Math.floor(x / C) + dx;
          const iz = Math.floor(z / C) + dz;
          const px = (ix + 0.5) * C;
          const pz = (iz + 0.5) * C;
          fahre(px, y + 0.4, pz, px, y - 1, pz, B.hoeheGeduckt);
          if (t.startFest || t.anteil === 1 || t.ny < BODEN_NEIGUNG) continue;
          const p = punktBei(ix, iz, y + 0.4 - 1.4 * t.anteil);
          if (p !== null) return p;
        }
      }
    }
    return null;
  };

  const verbinde = (p: Punkt, r: number): void => {
    const [dx, dz] = RICHTUNGEN[r]!;
    const x = (p.ix + 0.5) * C;
    const z = (p.iz + 0.5) * C;
    const nx = x + dx * C;
    const nz = z + dz * C;
    for (const hoehe of p.geduckt ? [B.hoeheGeduckt] : [B.hoeheStehend, B.hoeheGeduckt]) {
      const y = p.y + 0.01;
      fahre(x, y, z, x, y + B.stufenHoehe, z, hoehe);
      const hoch = B.stufenHoehe * t.anteil;
      fahre(x, y + hoch, z, nx, y + hoch, nz, hoehe);
      if (t.anteil === 1) {
        const ab = y + hoch;
        fahre(nx, ab, nz, nx, y - FALL_MAX, nz, hoehe);
        if (t.anteil === 1) return;
        const unten = ab - (ab - y + FALL_MAX) * t.anteil;
        if (t.ny < BODEN_NEIGUNG) {
          if (unten > y - 0.5) continue;
          return;
        }
        const q = punktBei(p.ix + dx, p.iz + dz, unten);
        if (q === null) return;
        p.nachbar[r] = q;
        p.art[r] = unten > p.y - B.stufenHoehe - 0.02 ? GANG_GEHEN : GANG_FALL;
        return;
      }
    }
    // Zu hoch für eine Stufe: im Sprung, notfalls mit angezogenen Beinen.
    const h = B.hoeheGeduckt;
    fahre(x, p.y + 0.01, z, x, p.y + SPRUNG_MAX, z, h);
    const oben = p.y + 0.01 + (SPRUNG_MAX - 0.01) * t.anteil;
    if (oben < p.y + B.stufenHoehe + 0.1) return;
    fahre(x, oben, z, nx, oben, nz, h);
    if (t.anteil < 1) return;
    fahre(nx, oben, nz, nx, p.y, nz, h);
    if (t.anteil === 1 || t.startFest || t.ny < BODEN_NEIGUNG) return;
    const q = punktBei(p.ix + dx, p.iz + dz, oben - (oben - p.y) * t.anteil);
    if (q === null) return;
    p.nachbar[r] = q;
    p.art[r] = GANG_SPRUNG;
  };

  for (const s of karte.starts) beginne(s.pos[0], s.pos[1], s.pos[2]);
  const leitern = karte.leitern.map((l, nr) => {
    const cx = (l.min[0] + l.max[0]) / 2;
    const cz = (l.min[2] + l.max[2]) / 2;
    return { nr, l, ux: cx + l.nx * 0.35, uz: cz + l.nz * 0.35, ox: cx - l.nx * 0.95, oz: cz - l.nz * 0.95, unten: null as Punkt | null, oben: null as Punkt | null };
  });
  let stelle = 0;
  for (;;) {
    for (; stelle < punkte.length; stelle++) for (let r = 0; r < 4; r++) verbinde(punkte[stelle]!, r);
    let neu = false;
    for (const l of leitern) {
      if (l.unten !== null) continue;
      const u = beginne(l.ux, l.l.min[1], l.uz);
      const o = beginne(l.ox, l.l.max[1] - LEITER_UEBERSTAND, l.oz);
      if (u === null || o === null) continue;
      l.unten = u;
      l.oben = o;
      neu = true;
    }
    if (!neu) break;
  }

  // Zu Rechtecken zusammenfassen: das jeweils größte freie Quadrat zuerst, dann in die Länge gezogen.
  const geht = (p: Punkt, r: number): Punkt | null => {
    const q = p.nachbar[r]!;
    if (q === null || p.art[r] !== GANG_GEHEN || q.geduckt !== p.geduckt) return null;
    return q.nachbar[(r + 2) % 4] === p && q.art[(r + 2) % 4] === GANG_GEHEN ? q : null;
  };
  const nachRang = [...punkte].sort((a, b) => b.ix - a.ix || b.iz - a.iz);
  const messe = (p: Punkt): number => {
    if (p.flaeche >= 0) return 0;
    const a = geht(p, 0);
    const b = geht(p, 1);
    const c = a === null ? null : geht(a, 1);
    if (a === null || b === null || c === null || geht(b, 0) !== c) return 1;
    return Math.min(MAX_SEITE, 1 + Math.min(a.quadrat, b.quadrat, c.quadrat));
  };
  const flaechen: { p: Punkt[][]; geduckt: boolean }[] = [];
  const eben = (r: Punkt[][]): boolean => {
    const n = r.length;
    const m = r[0]!.length;
    const y00 = r[0]![0]!.y;
    const y10 = r[0]![m - 1]!.y;
    const y01 = r[n - 1]![0]!.y;
    const y11 = r[n - 1]![m - 1]!.y;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < m; k++) {
        const u = m > 1 ? k / (m - 1) : 0;
        const v = n > 1 ? i / (n - 1) : 0;
        const soll = (y00 * (1 - u) + y10 * u) * (1 - v) + (y01 * (1 - u) + y11 * u) * v;
        if (Math.abs(r[i]![k]!.y - soll) > 0.11) return false;
      }
    }
    return true;
  };
  const rechteck = (p: Punkt, breite: number, tiefe: number): Punkt[][] | null => {
    const r: Punkt[][] = [];
    let anfang: Punkt | null = p;
    for (let i = 0; i < tiefe; i++) {
      if (anfang === null) return null;
      const reihe: Punkt[] = [];
      let q: Punkt | null = anfang;
      for (let k = 0; k < breite; k++) {
        if (q === null || q.flaeche >= 0) return null;
        if (i > 0 && geht(r[i - 1]![k]!, 1) !== q) return null;
        reihe.push(q);
        if (k < breite - 1) q = geht(q, 0);
      }
      r.push(reihe);
      if (i < tiefe - 1) anfang = geht(anfang, 1);
    }
    return eben(r) ? r : null;
  };
  for (let seite = MAX_SEITE; seite >= 1; ) {
    for (const p of nachRang) p.quadrat = messe(p);
    let gross = 0;
    for (const p of nachRang) gross = Math.max(gross, p.quadrat);
    if (gross === 0) break;
    seite = Math.min(seite, gross);
    let gefunden = false;
    for (let i = nachRang.length - 1; i >= 0; i--) {
      const p = nachRang[i]!;
      if (p.flaeche >= 0 || p.quadrat < seite) continue;
      let r = rechteck(p, seite, seite);
      if (r === null) continue;
      gefunden = true;
      let b = seite;
      let h = seite;
      const grenze = Math.min(MAX_SEITE, Math.max(8, seite * 4));
      for (;;) {
        const breiter = b < grenze && h === seite ? rechteck(p, b + 1, h) : null;
        if (breiter !== null) {
          r = breiter;
          b++;
          continue;
        }
        const tiefer = h < grenze && b === seite ? rechteck(p, b, h + 1) : null;
        if (tiefer === null) break;
        r = tiefer;
        h++;
      }
      const nr = flaechen.length;
      for (const reihe of r) for (const q of reihe) q.flaeche = nr;
      flaechen.push({ p: r, geduckt: p.geduckt });
    }
    if (!gefunden) seite--;
  }

  // Übergänge: zusammenhängende Reihen von Punkten, die in dieselbe Nachbarfläche führen.
  const gaenge: number[][] = [];
  const rund = (v: number): number => Math.round(v * 100) / 100;
  flaechen.forEach((f, nr) => {
    for (let r = 0; r < 4; r++) {
      const [dx, dz] = RICHTUNGEN[r]!;
      const n = f.p.length;
      const m = f.p[0]!.length;
      const rand = r === 0 ? f.p.map((x) => x[m - 1]!) : r === 2 ? f.p.map((x) => x[0]!) : r === 1 ? f.p[n - 1]! : f.p[0]!;
      let i = 0;
      while (i < rand.length) {
        const ziel = rand[i]!.nachbar[r]!;
        const art = rand[i]!.art[r]!;
        if (ziel === null || ziel.flaeche < 0) {
          i++;
          continue;
        }
        let k = i;
        let hoehe = 0;
        while (k < rand.length && rand[k]!.nachbar[r] !== null && rand[k]!.nachbar[r]!.flaeche === ziel.flaeche && rand[k]!.art[r] === art) hoehe += rand[k]!.nachbar[r]!.y - rand[k++]!.y;
        const a = rand[i]!;
        const b = rand[k - 1]!;
        const v = art === GANG_GEHEN ? C / 2 : 0;
        gaenge.push([nr, ziel.flaeche, art, rund((a.ix + 0.5) * C + dx * v), rund((a.iz + 0.5) * C + dz * v), rund((b.ix + 0.5) * C + dx * v), rund((b.iz + 0.5) * C + dz * v), rund(hoehe / (k - i)), -1]);
        i = k;
      }
    }
  });
  for (const l of leitern) {
    if (l.unten === null || l.oben === null) continue;
    const u = l.unten;
    const o = l.oben;
    const h = rund(o.y - u.y);
    gaenge.push([u.flaeche, o.flaeche, GANG_LEITER, rund((u.ix + 0.5) * C), rund((u.iz + 0.5) * C), rund((u.ix + 0.5) * C), rund((u.iz + 0.5) * C), h, l.nr]);
    gaenge.push([o.flaeche, u.flaeche, GANG_LEITER, rund((o.ix + 0.5) * C), rund((o.iz + 0.5) * C), rund((o.ix + 0.5) * C), rund((o.iz + 0.5) * C), -h, l.nr]);
  }

  const reihen = flaechen.map((f) => {
    const n = f.p.length;
    const m = f.p[0]!.length;
    const a = f.p[0]![0]!;
    const d = f.p[n - 1]![m - 1]!;
    const x0 = (a.ix + 0.5) * C;
    const z0 = (a.iz + 0.5) * C;
    const x1 = (d.ix + 0.5) * C;
    const z1 = (d.iz + 0.5) * C;
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    const my = (a.y + d.y) / 2 + 0.5;
    const zone = karte.zonen.findIndex((q) => mx >= q.min[0] && mx <= q.max[0] && my >= q.min[1] && my <= q.max[1] && mz >= q.min[2] && mz <= q.max[2]);
    return [x0, z0, x1, z1, rund(a.y), rund(f.p[0]![m - 1]!.y), rund(f.p[n - 1]![0]!.y), rund(d.y), f.geduckt ? 1 : 0, zone];
  });
  return { datei: { summe: kartenSumme(karte), flaechen: reihen, gaenge, sicht: nachBase64(pruefeSicht(karte, reihen)) }, punkte: punkte.length };
}

/** Je zwei Flächen: Gibt es Punkte, von denen aus man einander sieht? Stehend oder geduckt, durch Glas hindurch. */
function pruefeSicht(karte: Karte, f: readonly (readonly number[])[]): Uint8Array {
  const welt = new Welt(karte.bloecke, [], karte.glas.length);
  const proben = f.map((a) => {
    const aus: number[][] = [];
    const nx = Math.max(1, Math.min(4, Math.round((a[2]! - a[0]!) / 1.6) + 1));
    const nz = Math.max(1, Math.min(4, Math.round((a[3]! - a[1]!) / 1.6) + 1));
    for (let i = 0; i < nx; i++) {
      for (let k = 0; k < nz; k++) {
        const u = nx > 1 ? i / (nx - 1) : 0.5;
        const v = nz > 1 ? k / (nz - 1) : 0.5;
        aus.push([a[0]! + (a[2]! - a[0]!) * u, (a[4]! * (1 - u) + a[5]! * u) * (1 - v) + (a[6]! * (1 - u) + a[7]! * u) * v, a[1]! + (a[3]! - a[1]!) * v]);
      }
    }
    // Mitte zuerst: Sie entscheidet die meisten Fälle.
    const mx = (a[0]! + a[2]!) / 2;
    const mz = (a[1]! + a[3]!) / 2;
    return aus.sort((p, q) => Math.hypot(p[0]! - mx, p[2]! - mz) - Math.hypot(q[0]! - mx, q[2]! - mz));
  });
  const n = f.length;
  const bits = new Uint8Array(Math.ceil((n * (n - 1)) / 2 / 8 / 3) * 3);
  for (let i = 1; i < n; i++) {
    for (let k = 0; k < i; k++) {
      let sieht = false;
      const augeI = f[i]![8] === 1 ? B.augeGeduckt : B.augeStehend;
      const augeK = f[k]![8] === 1 ? B.augeGeduckt : B.augeStehend;
      suche: for (const p of proben[i]!) {
        for (const q of proben[k]!) {
          if (welt.streckeFrei(p[0]!, p[1]! + augeI, p[2]!, q[0]!, q[1]! + augeK, q[2]!, MASKE_SICHT)) {
            sieht = true;
            break suche;
          }
        }
      }
      if (sieht) {
        const bit = (i * (i - 1)) / 2 + k;
        bits[bit >> 3] = bits[bit >> 3]! | (1 << (bit & 7));
      }
    }
  }
  return bits;
}
