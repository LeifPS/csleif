/**
 * Rechnet Flächen und Licht der Karten vor: `node tools/karten.ts [karte ...] [--schnell]`.
 * Ergebnis liegt in client/erzeugt/karten/ und gehört ins Repo, weil das Backen beim Veröffentlichen zu lange dauert.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { dreiecke, ort } from '../shared/karten/flaechen.ts';
import { KARTEN, kartenSumme, ladeKarte, type KartenId } from '../shared/karten/index.ts';
import { GEWICHT_SKALA, REST_SKALA, glaetteBild, type FlaechenArt, type KartenKopf } from '../shared/karten/paket.ts';
import { ALLE_STOFFE } from '../shared/karten/stoffe.ts';
import { packe } from '../shared/paket.ts';
import { type Felder, type Raster, type RasterFelder } from './licht/backen.ts';
import type { Arbeit, FadenDaten } from './licht/faden.ts';
import { Szene } from './licht/szene.ts';

/** Lichtpixel je Meter. */
const DICHTE = 6;
const ZIEL = new URL('../client/erzeugt/karten/', import.meta.url);

const wahl = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const schnell = process.argv.includes('--schnell');
const nurAlte = process.argv.includes('--alte');
mkdirSync(ZIEL, { recursive: true });
for (const id of KARTEN) {
  if (wahl.length > 0 && !wahl.includes(id)) continue;
  if (nurAlte && istAktuell(id)) continue;
  await backe(id);
}

function istAktuell(id: KartenId): boolean {
  try {
    const stand = JSON.parse(readFileSync(new URL('stand.json', ZIEL), 'utf8')) as Record<string, number>;
    return stand[id] === kartenSumme(ladeKarte(id));
  } catch {
    return false;
  }
}

async function backe(id: KartenId): Promise<void> {
  const beginn = performance.now();
  const karte = ladeKarte(id);
  const dichte = schnell ? 2.5 : DICHTE;
  const szene = new Szene(karte, dichte);
  const pixel = szene.breite * szene.hoehe;
  const sab = (bytes: number): SharedArrayBuffer => new SharedArrayBuffer(bytes);
  const speicher: Record<keyof Felder, SharedArrayBuffer> = {
    direkt: sab(pixel * 16),
    quelle: sab(pixel * 16),
    indirekt: sab(pixel * 16),
    gewichte: sab(pixel * 16),
    rest: sab(pixel * 16),
    lampen: sab(szene.stuecke.length * 4),
  };
  const zelle: Raster['zelle'] = [2, 1.5, 2];
  const g = karte.grenzen;
  const zahl = zelle.map((z, i) => Math.max(1, Math.ceil((g.max[i]! - g.min[i]!) / z))) as Raster['zahl'];
  const raster: Raster = { min: g.min.map((m, i) => (m + g.max[i]! - (zahl[i]! - 1) * zelle[i]!) / 2) as Raster['min'], zelle, zahl };
  const zellen = zahl[0] * zahl[1] * zahl[2];
  const rasterSpeicher: Record<keyof RasterFelder, SharedArrayBuffer> = { licht: sab(zellen * 32), gueltig: sab(zellen), weite: sab(zellen * 4), offen: sab(zellen * 4) };
  const zaehlerSpeicher = sab(4);
  const zaehler = new Int32Array(zaehlerSpeicher);

  const daten: FadenDaten = { karte: id, dichte, speicher, raster, rasterSpeicher, zaehler: zaehlerSpeicher };
  const faeden = Array.from({ length: availableParallelism() }, () => new Worker(new URL('./licht/faden.ts', import.meta.url), { workerData: daten }));
  const alle = async (a: Arbeit): Promise<void> => {
    const t = performance.now();
    zaehler[0] = 0;
    await Promise.all(
      faeden.map(
        (w) =>
          new Promise<void>((ja, nein) => {
            w.once('message', () => ja());
            w.once('error', nein);
            w.postMessage(a);
          }),
      ),
    );
    console.log(`  ${a.art.padEnd(12)} ${((performance.now() - t) / 1000).toFixed(1)} s`);
  };
  console.log(`${karte.name}: ${karte.bloecke.length} Blöcke, ${szene.stuecke.length} Flächenstücke, Lichtbild ${szene.breite}x${szene.hoehe}`);
  await alle({ art: 'direkt' });
  await alle({ art: 'weitergeben' });
  for (let runde = 0; runde < 2; runde++) {
    await alle({ art: 'sammle', strahlen: 48, schritt: 4 });
    await alle({ art: 'weitergeben' });
  }
  await alle({ art: 'sammle', strahlen: schnell ? 32 : 96, schritt: 1 });
  await alle({ art: 'weitergeben' });
  await alle({ art: 'raster' });
  await Promise.all(faeden.map((w) => w.terminate()));

  // Lichtbilder verkleinern: vier Anteile, dazu Restlicht und Himmel
  const f32 = (b: SharedArrayBuffer): Float32Array => new Float32Array(b);
  const gewichte = f32(speicher.gewichte);
  const rest = f32(speicher.rest);
  const direkt = f32(speicher.direkt);
  const indirekt = f32(speicher.indirekt);
  const bild1 = new Uint8Array(pixel * 4);
  const bild2 = new Uint8Array(pixel * 4);
  let zuHell = 0;
  const stauche = (w: number, skala: number): number => {
    if (w > skala) zuHell++;
    return Math.min(255, Math.round(Math.sqrt(Math.max(0, w) / skala) * 255));
  };
  szene.plaetze.forEach((p) => {
    for (let y = 0; y < p.h; y++) {
      for (let x = 0; x < p.w; x++) {
        const o = ((p.y + y) * szene.breite + p.x + x) * 4;
        for (let c = 0; c < 4; c++) {
          bild1[o + c] = stauche(gewichte[o + c]!, GEWICHT_SKALA);
          bild2[o + c] = stauche(c < 3 ? rest[o + c]! + indirekt[o + c]! : direkt[o + 3]! + indirekt[o + 3]!, REST_SKALA);
        }
      }
    }
    // Der Rand setzt den Verlauf gerade fort. Weiches Filtern trifft so an der Kante genau den Kantenwert.
    for (const b of [bild1, bild2]) {
      const setze = (x: number, y: number, dx: number, dy: number): void => {
        const o = ((p.y + y) * szene.breite + p.x + x) * 4;
        const a = o - (dy * szene.breite + dx) * 4;
        const v = a - (dy * szene.breite + dx) * 4;
        for (let c = 0; c < 4; c++) b[o + c] = Math.max(0, Math.min(255, 2 * b[a + c]! - b[v + c]!));
      };
      for (let y = 0; y < p.h; y++) {
        setze(-1, y, -1, 0);
        setze(p.w, y, 1, 0);
      }
      for (let x = -1; x <= p.w; x++) {
        setze(x, -1, 0, -1);
        setze(x, p.h, 0, 1);
      }
    }
  });

  const paket = baueNetz(szene, new Uint8Array(speicher.lampen));
  const licht = baueRaster(raster, rasterSpeicher);
  const kopf: KartenKopf = {
    karte: id,
    summe: kartenSumme(karte),
    lichtBreite: szene.breite,
    lichtHoehe: szene.hoehe,
    ecken: paket.ecken,
    dreiecke: paket.index.length / 3,
    gruppen: paket.gruppen,
    raster,
  };
  const b = (a: Float32Array | Uint32Array | Uint16Array | Int8Array): Uint8Array => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const roh = packe(kopf, {
    ort: b(paket.ort),
    normale: b(paket.normale),
    tangente: b(paket.tangente),
    uv: b(paket.uv),
    licht: b(paket.licht),
    lampen: paket.lampen,
    stoff: paket.stoff,
    kanten: b(paket.kanten),
    index: b(paket.index),
    bild1: glaetteBild(bild1, szene.breite, 4),
    bild2: glaetteBild(bild2, szene.breite, 4),
    rasterLicht: licht.licht,
    rasterRaum: licht.raum,
  });
  const fertig = gzipSync(roh, { level: 9 });
  writeFileSync(new URL(`${id}.bin`, ZIEL), fertig);
  let stand: Record<string, number> = {};
  try {
    stand = JSON.parse(readFileSync(new URL('stand.json', ZIEL), 'utf8')) as Record<string, number>;
  } catch {
    // Erster Lauf
  }
  stand[id] = kopf.summe;
  writeFileSync(new URL('stand.json', ZIEL), `${JSON.stringify(stand, null, 2)}\n`);
  console.log(`  ${paket.ecken} Ecken, ${kopf.dreiecke} Dreiecke, ${(fertig.length / 1e6).toFixed(2)} MB gepackt (${(roh.length / 1e6).toFixed(1)} MB roh), ${zuHell} überstrahlte Pixel, ${((performance.now() - beginn) / 1000).toFixed(0)} s`);
}

function baueNetz(szene: Szene, lampen: Uint8Array) {
  const ARTEN: FlaechenArt[] = ['fest', 'gitter', 'laub', 'wasser', 'glas'];
  const artVon = (stoff: number): FlaechenArt => {
    const name = ALLE_STOFFE[stoff]!;
    return name === 'gitter' || name === 'laub' || name === 'wasser' || name === 'glas' ? name : 'fest';
  };
  const reihe = szene.stuecke.map((_, i) => i);
  // Nahe beieinander liegende Stücke stehen auch im Speicher beieinander.
  const ort8 = (i: number): number => {
    const p = ort(szene.stuecke[i]!, szene.plaetze[i]!.u0, szene.plaetze[i]!.v0);
    return Math.floor(p[0] / 8) * 1e6 + Math.floor(p[2] / 8) * 1e3 + Math.floor(p[1] / 4);
  };
  reihe.sort((a, b) => ARTEN.indexOf(artVon(szene.stuecke[a]!.stoff)) - ARTEN.indexOf(artVon(szene.stuecke[b]!.stoff)) || ort8(a) - ort8(b) || a - b);

  const o: number[] = [];
  const no: number[] = [];
  const ta: number[] = [];
  const uv: number[] = [];
  const li: number[] = [];
  const la: number[] = [];
  const st: number[] = [];
  const ka: number[] = [];
  const index: number[] = [];
  const gruppen: KartenKopf['gruppen'] = [];
  const n = new Float64Array(3);
  const kantenJeFlaeche = new Map<number, [number, number, number, number]>();
  for (const i of reihe) {
    const s = szene.stuecke[i]!;
    const p = szene.plaetze[i]!;
    const art = artVon(s.stoff);
    if (gruppen.at(-1)?.art !== art) gruppen.push({ art, ab: index.length, anzahl: 0 });
    const schluessel = szene.schluessel(s.block, s.n);
    let kanten = kantenJeFlaeche.get(schluessel);
    if (kanten === undefined) {
      kanten = szene.kanten(s);
      kantenJeFlaeche.set(schluessel, kanten);
    }
    const rund = szene.karte.bilder[s.block]!.rund;
    const { index: ecken, mitte } = dreiecke(s);
    const start = o.length / 3;
    const e = mitte === null ? s.ecken : [...s.ecken, ...mitte];
    let bogen0 = 0;
    for (let k = 0; k < e.length; k += 2) {
      const u = e[k]!;
      const v = e[k + 1]!;
      const q = ort(s, u, v);
      o.push(...q);
      szene.normale(s, q[0], q[1], q[2], n);
      no.push(Math.round(n[0]! * 127), Math.round(n[1]! * 127), Math.round(n[2]! * 127), 0);
      if (rund !== null && Math.abs(s.n[rund.achse]) < 0.5) {
        // Auf runden Körpern läuft u um den Umfang und v entlang der Achse.
        const a1 = (rund.achse + 1) % 3;
        const a2 = (rund.achse + 2) % 3;
        const r = Math.hypot(q[a1]! - rund.mitte[a1]!, q[a2]! - rund.mitte[a2]!);
        let bogen = Math.atan2(q[a2]! - rund.mitte[a2]!, q[a1]! - rund.mitte[a1]!);
        if (k === 0) bogen0 = bogen;
        if (bogen - bogen0 > Math.PI) bogen -= 2 * Math.PI;
        if (bogen - bogen0 < -Math.PI) bogen += 2 * Math.PI;
        uv.push(bogen * r, q[rund.achse]!);
        const t = [0, 0, 0];
        t[a1] = -n[a2]!;
        t[a2] = n[a1]!;
        // b = Achse. Vorzeichen so, dass t x b = n gilt oder gespiegelt wird.
        const b = [0, 0, 0];
        b[rund.achse] = 1;
        const kx = t[1]! * b[2]! - t[2]! * b[1]!;
        const ky = t[2]! * b[0]! - t[0]! * b[2]!;
        const kz = t[0]! * b[1]! - t[1]! * b[0]!;
        ta.push(Math.round(t[0]! * 127), Math.round(t[1]! * 127), Math.round(t[2]! * 127), kx * n[0]! + ky * n[1]! + kz * n[2]! >= 0 ? 127 : -127);
      } else {
        uv.push(u, v);
        ta.push(Math.round(s.t[0] * 127), Math.round(s.t[1] * 127), Math.round(s.t[2] * 127), 127);
      }
      li.push(Math.round(((p.x + 0.5 + (u - p.u0) * p.dichteU) / szene.breite) * 65535), Math.round(((p.y + 0.5 + (v - p.v0) * p.dichteV) / szene.hoehe) * 65535));
      la.push(lampen[i * 4]!, lampen[i * 4 + 1]!, lampen[i * 4 + 2]!, lampen[i * 4 + 3]!);
      st.push(s.stoff, Math.max(0, Math.min(255, Math.round(s.ton * 128))), 0, 0);
      ka.push(...kanten);
    }
    for (const k of ecken) index.push(start + k);
    gruppen.at(-1)!.anzahl += ecken.length;
  }
  return {
    ecken: o.length / 3,
    ort: new Float32Array(o),
    normale: new Int8Array(no),
    tangente: new Int8Array(ta),
    uv: new Float32Array(uv),
    licht: new Uint16Array(li),
    lampen: new Uint8Array(la),
    stoff: new Uint8Array(st),
    kanten: new Float32Array(ka),
    index: new Uint32Array(index),
    gruppen,
  };
}

/** Füllt Zellen in Wänden aus der Nachbarschaft und bestimmt die Raumart für den Nachhall. */
function baueRaster(r: Raster, s: Record<keyof RasterFelder, SharedArrayBuffer>): { licht: Uint8Array; raum: Uint8Array } {
  const licht = new Float32Array(s.licht);
  const gueltig = new Uint8Array(s.gueltig);
  const weite = new Float32Array(s.weite);
  const offen = new Float32Array(s.offen);
  const [nx, ny, nz] = r.zahl;
  for (let runde = 0; runde < 4; runde++) {
    const alt = gueltig.slice();
    for (let y = 0; y < ny; y++) {
      for (let z = 0; z < nz; z++) {
        for (let x = 0; x < nx; x++) {
          const i = (y * nz + z) * nx + x;
          if (alt[i] !== 0) continue;
          const summe = new Float32Array(8);
          let zahl = 0;
          let w = 0;
          let h = 0;
          for (const [dx, dy, dz] of [
            [1, 0, 0],
            [-1, 0, 0],
            [0, 1, 0],
            [0, -1, 0],
            [0, 0, 1],
            [0, 0, -1],
          ] as const) {
            const xx = x + dx;
            const yy = y + dy;
            const zz = z + dz;
            if (xx < 0 || yy < 0 || zz < 0 || xx >= nx || yy >= ny || zz >= nz) continue;
            const j = (yy * nz + zz) * nx + xx;
            if (alt[j] === 0) continue;
            for (let k = 0; k < 8; k++) summe[k]! += licht[j * 8 + k]!;
            w += weite[j]!;
            h += offen[j]!;
            zahl++;
          }
          if (zahl === 0) continue;
          for (let k = 0; k < 8; k++) licht[i * 8 + k] = summe[k]! / zahl;
          weite[i] = w / zahl;
          offen[i] = h / zahl;
          gueltig[i] = 1;
        }
      }
    }
  }
  const aus = new Uint8Array(licht.length);
  for (let i = 0; i < licht.length; i++) aus[i] = Math.min(255, Math.round(Math.sqrt(licht[i]! / REST_SKALA) * 255));
  const raum = new Uint8Array(nx * ny * nz);
  for (let i = 0; i < raum.length; i++) {
    // Kennzahlen wie in RAUM_ARTEN: frei, gasse, raum, halle, gang
    raum[i] = offen[i]! > 0.45 ? 0 : offen[i]! > 0.12 ? 1 : weite[i]! > 5.5 ? 3 : weite[i]! > 2.6 ? 2 : 4;
  }
  return { licht: aus, raum };
}
