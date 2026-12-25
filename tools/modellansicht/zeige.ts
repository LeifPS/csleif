/**
 * Zeichnet ein Modell aus mehreren Richtungen in ein PNG.
 *
 *   node tools/modellansicht/zeige.ts <modul.ts> <export> <ziel.png> [Optionen]
 *
 * Der Export ist ein Netz, eine Form, benannte Teile ({ lauf: Form, griff: { netz, lage } }) oder eine Funktion,
 * die eines davon liefert.
 *
 *   --ansichten vorn,links,...      vorn hinten links rechts oben unten schraeg-vorn schraeg-hinten
 *   --umriss rechts,vorn            schwarzer Umriss auf hellem Grund, zusätzlich zu den Ansichten
 *   --nah kamera/ziel[/winkel]      freie Kamera in Metern, z. B. 0.2,0.1,-0.3/0,0,0/30, mehrfach möglich
 *   --nur lauf,griff  --ohne arm    Teile auswählen
 *   --groesse 1600x1000             Bildgröße
 *   --team netzwacht|nullphase      oder eine Farbe #rrggbb
 *   --verdeckung strahlen,weite[,verfeinern]   vor dem Zeichnen backen, z. B. 64,0.06,0.004
 *   --faerbung stoff|verdeckung|normalen|grau
 *   --licht 1.5                     Faktor auf alle Lichter
 *   --draht                         Dreieckskanten einblenden
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { Form, backeVerdeckung, kennzahlen, packeNetze, type Matrix, type Netz } from '../form/form.ts';
import { EINHEIT, punktMal, type Punkt3 } from '../form/matrix.ts';
import { ANSICHTEN, FAERBUNGEN, type AnsichtName, type Auftrag, type Faerbung, type Lagen, type Zelle } from './auftrag.ts';

export interface Teil {
  netz: Netz | Form;
  lage?: Matrix;
}
export type Modell = Netz | Form | Teil | Record<string, Netz | Form | Teil>;

const TEAMS: Record<string, string> = { netzwacht: '#1fe0cf', nullphase: '#ff2f92' };
const istNetz = (x: object): x is Netz => 'ort' in x && 'index' in x;

function teileVon(m: Modell): Record<string, { netz: Netz; lage: Matrix }> {
  const eins = (t: Netz | Form | Teil): { netz: Netz; lage: Matrix } => {
    if (t instanceof Form) return { netz: t.fertig(), lage: EINHEIT };
    if (istNetz(t)) return { netz: t, lage: EINHEIT };
    if (t === null || typeof t !== 'object' || !('netz' in t)) throw new Error('Der Export ist weder Netz noch Form noch eine Sammlung davon.');
    return { netz: t.netz instanceof Form ? t.netz.fertig() : t.netz, lage: t.lage ?? EINHEIT };
  };
  if (m instanceof Form || istNetz(m) || ('netz' in m && ('lage' in m || Object.keys(m).length === 1))) return { modell: eins(m as Netz | Form | Teil) };
  return Object.fromEntries(Object.entries(m).map(([name, t]) => [name, eins(t)]));
}

interface Wahl {
  modul: string;
  name: string;
  ziel: string;
  ansichten: AnsichtName[];
  umriss: AnsichtName[];
  nah: Zelle[];
  nur: string[] | null;
  ohne: string[];
  breite: number;
  hoehe: number;
  team: string;
  verdeckung: number[] | null;
  faerbung: Faerbung;
  licht: number;
  draht: boolean;
}

function lies(argumente: readonly string[]): Wahl {
  const frei: string[] = [];
  const w: Omit<Wahl, 'modul' | 'name' | 'ziel'> = {
    ansichten: ['rechts', 'schraeg-vorn', 'links', 'vorn', 'hinten', 'oben', 'schraeg-hinten'],
    umriss: [],
    nah: [],
    nur: null,
    ohne: [],
    breite: 1600,
    hoehe: 1000,
    team: TEAMS['netzwacht']!,
    verdeckung: null,
    faerbung: 'stoff',
    licht: 1,
    draht: false,
  };
  const zahlen = (text: string, anzahl: number | null): number[] => {
    const z = text.split(',').map(Number);
    if (z.some((x) => !Number.isFinite(x)) || (anzahl !== null && z.length !== anzahl)) throw new Error(`„${text}“ sind keine ${anzahl ?? ''} Zahlen mit Komma dazwischen.`);
    return z;
  };
  const eines = <T extends string>(text: string, erlaubt: readonly T[]): T => {
    if (!erlaubt.includes(text as T)) throw new Error(`„${text}“ gibt es nicht. Möglich: ${erlaubt.join(', ')}.`);
    return text as T;
  };
  for (let i = 0; i < argumente.length; i++) {
    const a = argumente[i]!;
    if (!a.startsWith('--')) {
      frei.push(a);
      continue;
    }
    if (a === '--draht') {
      w.draht = true;
      continue;
    }
    const wert = argumente[++i];
    if (wert === undefined) throw new Error(`${a} braucht einen Wert.`);
    if (a === '--ansichten') w.ansichten = wert.split(',').map((n) => eines(n, ANSICHTEN));
    else if (a === '--umriss') w.umriss = wert.split(',').map((n) => eines(n, ANSICHTEN));
    else if (a === '--nah') {
      const [kamera, ziel, winkel] = wert.split('/');
      w.nah.push({ art: 'nah', kamera: zahlen(kamera ?? '', 3) as unknown as Punkt3, ziel: zahlen(ziel ?? '0,0,0', 3) as unknown as Punkt3, winkel: Number(winkel ?? 35) });
    } else if (a === '--nur') w.nur = wert.split(',');
    else if (a === '--ohne') w.ohne = wert.split(',');
    else if (a === '--groesse') [w.breite, w.hoehe] = zahlen(wert.replace('x', ','), 2) as [number, number];
    else if (a === '--team') w.team = wert.startsWith('#') ? wert : TEAMS[eines(wert, Object.keys(TEAMS))]!;
    else if (a === '--verdeckung') w.verdeckung = zahlen(wert, null);
    else if (a === '--faerbung') w.faerbung = eines(wert, FAERBUNGEN);
    else if (a === '--licht') w.licht = zahlen(wert, 1)[0]!;
    else throw new Error(`Die Option ${a} gibt es nicht.`);
  }
  const [modul, name, ziel] = frei;
  if (ziel === undefined || frei.length > 3) throw new Error('Aufruf: node tools/modellansicht/zeige.ts <modul.ts> <export> <ziel.png> [Optionen]');
  return { ...w, modul: modul!, name: name!, ziel };
}

async function lade(modul: string, name: string): Promise<Modell> {
  const m = (await import(pathToFileURL(resolve(modul)).href)) as Record<string, unknown>;
  const wert = m[name];
  if (wert === undefined) throw new Error(`${modul} exportiert kein „${name}“. Vorhanden: ${Object.keys(m).join(', ')}.`);
  return (typeof wert === 'function' ? await wert() : await wert) as Modell;
}

async function buendle(): Promise<string> {
  const aus = await build({
    configFile: false,
    root: import.meta.dirname,
    publicDir: false,
    logLevel: 'error',
    build: { write: false, minify: false, target: 'es2023', lib: { entry: resolve(import.meta.dirname, 'seite.ts'), formats: ['iife'], name: 'Ansicht' } },
  });
  return (Array.isArray(aus) ? aus : [aus]).map((a) => ('output' in a ? a.output[0].code : '')).join('');
}

/** Playwright liegt global neben Node, nicht im Projekt. */
interface Seite {
  setContent(html: string): Promise<void>;
  addScriptTag(o: { content: string }): Promise<unknown>;
  evaluate<A, B>(f: (a: A) => B, a: A): Promise<B>;
  screenshot(o: { path: string }): Promise<unknown>;
  on(name: 'console', f: (m: { type(): string; text(): string }) => void): void;
  on(name: 'pageerror', f: (e: Error) => void): void;
}
interface Browser {
  newPage(o: { viewport: { width: number; height: number } }): Promise<Seite>;
  close(): Promise<void>;
}

async function starteBrowser(): Promise<Browser> {
  const pfad = resolve(process.execPath, '../../lib/node_modules/playwright/index.mjs');
  const { chromium } = (await import(pathToFileURL(pfad).href)) as { chromium: { launch(o: { args: string[] }): Promise<Browser> } };
  return chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
}

async function hauptteil(): Promise<void> {
  const start = Date.now();
  const w = lies(process.argv.slice(2));
  const alle = teileVon(await lade(w.modul, w.name));
  const namen = Object.keys(alle).filter((n) => (w.nur === null || w.nur.includes(n)) && !w.ohne.includes(n));
  if (namen.length === 0) throw new Error(`Kein Teil ausgewählt. Vorhanden: ${Object.keys(alle).join(', ')}.`);
  const teile = namen.map((name) => ({ name, ...alle[name]! }));
  const gebaut = Date.now();
  if (w.verdeckung !== null) {
    const [strahlen, weite, verfeinern] = w.verdeckung;
    backeVerdeckung(teile, strahlen, weite, verfeinern === undefined ? {} : { verfeinern });
  }
  const gebacken = Date.now();

  let dreiecke = 0;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const zeilen: Record<string, Record<string, string | number>> = {};
  for (const { name, netz, lage } of teile) {
    const k = kennzahlen(netz);
    dreiecke += k.dreiecke;
    for (let i = 0; i < netz.ort.length; i += 3) {
      punktMal(lage, [netz.ort[i]!, netz.ort[i + 1]!, netz.ort[i + 2]!]).forEach((x, a) => {
        min[a] = Math.min(min[a]!, x);
        max[a] = Math.max(max[a]!, x);
      });
    }
    zeilen[name] = { Dreiecke: k.dreiecke, Ecken: k.ecken, 'Maße in cm': k.groesse.map((x) => (x * 100).toFixed(1)).join(' x '), 'offene Kanten': k.offeneKanten, 'falsch herum': k.falschHerum };
  }
  console.table(zeilen);

  const zellen: Zelle[] = [
    ...w.ansichten.map((name): Zelle => ({ art: 'ansicht', name, umriss: false })),
    ...w.nah,
    ...w.umriss.map((name): Zelle => ({ art: 'ansicht', name, umriss: true })),
  ];
  if (zellen.length > 14) throw new Error('Mehr als 14 Bilder passen nicht auf ein Blatt.');
  const paket = packeNetze(Object.fromEntries(teile.map((t) => [t.name, t.netz])), Object.fromEntries(teile.map((t) => [t.name, t.lage])) satisfies Lagen);
  const auftrag: Auftrag = {
    paket: Buffer.from(paket).toString('base64'),
    zellen,
    breite: w.breite,
    hoehe: w.hoehe,
    titel: `${w.name}   ${dreiecke.toLocaleString('de')} Dreiecke   ${max.map((x, a) => ((x - min[a]!) * 100).toFixed(1).replace('.', ',')).join(' × ')} cm (x, y, z)`,
    team: w.team,
    licht: w.licht,
    faerbung: w.faerbung,
    draht: w.draht,
  };

  const [code, browser] = await Promise.all([buendle(), starteBrowser()]);
  try {
    const seite = await browser.newPage({ viewport: { width: w.breite, height: w.hoehe } });
    const fehler: string[] = [];
    seite.on('pageerror', (e) => fehler.push(e.message));
    seite.on('console', (m) => {
      if (m.type() === 'error') fehler.push(m.text());
    });
    await seite.setContent('<body style="margin:0;background:#05080d;overflow:hidden"></body>');
    await seite.addScriptTag({ content: code });
    const e = await seite.evaluate((a) => (globalThis as unknown as { zeichneModell(a: Auftrag): { ms: number; fehler: number } }).zeichneModell(a), auftrag);
    mkdirSync(dirname(resolve(w.ziel)), { recursive: true });
    await seite.screenshot({ path: w.ziel });
    if (e.fehler !== 0) fehler.push(`WebGL-Fehler ${e.fehler}`);
    const s = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
    console.log(`${w.ziel}: Modell ${s(gebaut - start)}, Verdeckung ${s(gebacken - gebaut)}, Bild ${s(e.ms)}, gesamt ${s(Date.now() - start)}`);
    if (fehler.length > 0) throw new Error(`Fehler im Browser:\n${fehler.join('\n')}`);
  } finally {
    await browser.close();
  }
}

hauptteil().catch((e: unknown) => {
  // Die Aufrufzeilen zeigen, welcher Körper im Modell nicht aufgeht.
  const zeilen = e instanceof Error ? (e.stack ?? e.message).split('\n').filter((z) => !z.includes('node:internal')) : [String(e)];
  console.error(zeilen.slice(0, 12).join('\n'));
  process.exitCode = 1;
});
