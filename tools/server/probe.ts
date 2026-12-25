/**
 * Lässt künstliche Spieler in einem Raum auf einem echten Server spielen und misst, was über die Leitung geht.
 * Aufruf: node tools/server/probe.ts <adresse> [spieler=1] [sekunden=30]
 * Beispiel: node tools/server/probe.ts http://localhost:8787 10 30
 * Bricht eine Verbindung ab, steigt der Spieler mit seiner Marke wieder ein, so wie es das Spiel auch tun soll.
 */
import { Testspieler, raumAdresse, zufallsCode } from './testspieler.ts';

/** So lange dürfen sich die Uhren der Spieler einpendeln, bevor gemessen wird, in ms. */
const EINPENDELN = 3000;
const BILDER_JE_S = 144;
/** Wartezeiten vor dem ersten, zweiten … Wiedereinstieg in ms. Danach gibt der Spieler auf. */
const WARTEN = [500, 1000, 2000, 4000, 8000];

const [server, zahl = '1', dauer = '30'] = process.argv.slice(2);
if (server === undefined || !URL.canParse(server) || !(Number(zahl) >= 1) || !(Number(dauer) > 0)) {
  console.error('Aufruf: node tools/server/probe.ts <adresse> [spieler=1] [sekunden=30]');
  process.exit(2);
}

interface Platz {
  name: string;
  s: Testspieler;
  /** Alle Verbindungen dieses Spielers, die letzte ist die aktuelle. */
  alle: Testspieler[];
  marke: string;
  versuch: number;
  /** Zeitpunkt des nächsten Wiedereinstiegs oder 0. */
  wiederAb: number;
}

const code = zufallsCode();
const adresse = raumAdresse(server, code);
const meldungen: string[] = [];
const beginn = performance.now();
const melde = (text: string): void => {
  meldungen.push(`  ${((performance.now() - beginn) / 1000).toFixed(1).padStart(6)} s  ${text}`);
};

const plaetze: Platz[] = [];

function sorgeFuer(p: Platz): void {
  const jetzt = performance.now();
  const w = p.s.klient.willkommen;
  if (w !== null && w.marke !== p.marke) {
    if (p.marke !== '') melde(`${p.name} ist zurück und spielt in einer frischen Partie`);
    p.marke = w.marke;
  }
  if (p.s.ende === null) return;
  if (p.wiederAb === 0) {
    const { code: c, grund } = p.s.ende;
    const endgueltig = c >= 4000 && c < 4500;
    melde(`${p.name} getrennt: ${c} ${grund || '(ohne Grund)'}`);
    // Lief es vorher länger gut, zählen die Versuche wieder von vorn.
    if (p.s.angekommen.length > 300) p.versuch = 0;
    const warten = endgueltig ? undefined : WARTEN[p.versuch++];
    if (warten === undefined && !endgueltig) melde(`${p.name} gibt auf`);
    p.wiederAb = warten === undefined ? Infinity : jetzt + warten;
  } else if (jetzt >= p.wiederAb) {
    p.wiederAb = 0;
    p.s = new Testspieler(adresse, p.name, 1000 + plaetze.indexOf(p) + 100 * p.alle.length, p.marke);
    p.alle.push(p.s);
  }
}

interface Stand {
  zeit: number;
  empfangen: number;
  gesendet: number;
  korrekturen: number;
}
const summe = (p: Platz, wert: (s: Testspieler) => number): number => p.alle.reduce((n, s) => n + wert(s), 0);
const stand = (p: Platz): Stand => ({
  zeit: performance.now(),
  empfangen: summe(p, (s) => s.klient.empfangeneBytes),
  gesendet: summe(p, (s) => s.klient.gesendeteBytes),
  korrekturen: summe(p, (s) => s.klient.korrekturen),
});

const bilder = setInterval(() => {
  for (const p of plaetze) {
    sorgeFuer(p);
    p.s.bild();
  }
}, 1000 / BILDER_JE_S);

const schlafe = (ms: number): Promise<void> => new Promise((fertig) => setTimeout(fertig, ms));
for (let i = 0; i < Number(zahl); i++) {
  // Einer nach dem anderen: Alle rechnen hier in einem Faden, und beim Laden der Karte hielten sie sich gegenseitig auf.
  const name = `Probe ${i + 1}`;
  const s = new Testspieler(adresse, name, 1000 + i);
  plaetze.push({ name, s, alle: [s], marke: '', versuch: 0, wiederAb: 0 });
  await schlafe(100);
}
await schlafe(EINPENDELN);
const vorher = plaetze.map(stand);
await schlafe(Number(dauer) * 1000);
const nachher = plaetze.map(stand);
clearInterval(bilder);
for (const p of plaetze) p.s.ws.close(1000);

// -------------------------------------------------------------- Auswertung

const deutsch = (x: number, stellen: number): string => x.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });

function zeile(titel: string, werte: number[], stellen = 1): void {
  const mittel = werte.reduce((a, b) => a + b, 0) / werte.length;
  console.log(titel.padEnd(40) + [mittel, Math.min(...werte), Math.max(...werte)].map((x) => deutsch(x, stellen).padStart(10)).join(''));
}

/** Zeitpunkte aller Verbindungen eines Spielers innerhalb der Messung. */
function imFenster(i: number, zeiten: (s: Testspieler) => number[]): number[] {
  return plaetze[i]!.alle.flatMap(zeiten).filter((t) => t >= vorher[i]!.zeit && t < nachher[i]!.zeit);
}

function abstaende(zeiten: number[]): number[] {
  return zeiten
    .slice(1)
    .map((t, i) => t - zeiten[i]!)
    .sort((a, b) => a - b);
}

/** Meiste Zeitpunkte in irgendeiner Sekunde. */
function vollsteSekunde(zeiten: number[]): number {
  let ab = 0;
  let meiste = 0;
  for (let i = 0; i < zeiten.length; i++) {
    while (zeiten[i]! - zeiten[ab]! >= 1000) ab++;
    meiste = Math.max(meiste, i - ab + 1);
  }
  return meiste;
}

const je = (i: number, wert: (s: Stand) => number, sekunden = 1): number =>
  ((wert(nachher[i]!) - wert(vorher[i]!)) / ((nachher[i]!.zeit - vorher[i]!.zeit) / 1000)) * sekunden;
const alle = plaetze.map((_, i) => i);
const ankunft = alle.map((i) => imFenster(i, (s) => s.angekommen));
const abgang = alle.map((i) => imFenster(i, (s) => s.geschickt));
const sekunden = alle.map((i) => (nachher[i]!.zeit - vorher[i]!.zeit) / 1000);

console.log(`\nRaum ${code} auf ${adresse.host}: ${plaetze.length} Spieler, ${deutsch(Number(dauer), 0)} s gemessen nach ${EINPENDELN / 1000} s Einpendeln`);
console.log(`${'je Spieler'.padEnd(40)}${'Mittel'.padStart(10)}${'kleinster'.padStart(10)}${'größter'.padStart(10)}`);
zeile('Schnappschüsse je s', ankunft.map((t, i) => t.length / sekunden[i]!), 2);
zeile('  Abstand in ms, 99 % darunter', ankunft.map((t) => abstaende(t)[Math.floor((t.length - 1) * 0.99)] ?? NaN));
zeile('  größter Abstand in ms', ankunft.map((t) => abstaende(t).at(-1) ?? NaN));
zeile('Empfangen, Bytes je s (Nutzdaten)', alle.map((i) => je(i, (s) => s.empfangen)), 0);
zeile('Gesendet, Bytes je s (Nutzdaten)', alle.map((i) => je(i, (s) => s.gesendet)), 0);
zeile('Gesendete Nachrichten je s', abgang.map((t, i) => t.length / sekunden[i]!), 2);
zeile('  in der vollsten Sekunde', abgang.map(vollsteSekunde), 0);
zeile('Korrekturen der Vorhersage je Minute', alle.map((i) => je(i, (s) => s.korrekturen, 60)));
zeile('Laufzeit hin und zurück in ms', plaetze.map((p) => p.s.klient.laufzeit));
console.log(`Alle zusammen: ${deutsch(alle.reduce((n, i) => n + je(i, (s) => s.empfangen), 0) / 1024, 1)} KiB/s vom Server, ${deutsch(alle.reduce((n, i) => n + je(i, (s) => s.gesendet), 0) / 1024, 1)} KiB/s zum Server`);

for (const [i, p] of plaetze.entries()) {
  const nachrichten = abgang[i]!.length / sekunden[i]!;
  const bilderJeS = ankunft[i]!.length / sekunden[i]!;
  if (nachrichten > 30) melde(`${p.name} schickt mehr als 30 Nachrichten je Sekunde`);
  if (nachrichten < 20) melde(`${p.name} schickt kaum Eingaben, die Figur steht still`);
  if (bilderJeS < 29) melde(`${p.name} bekommt zu wenige Schnappschüsse`);
}
console.log(meldungen.length === 0 ? 'Keine Auffälligkeiten.' : `Auffällig:\n${meldungen.join('\n')}`);
process.exit(meldungen.length === 0 ? 0 : 1);
