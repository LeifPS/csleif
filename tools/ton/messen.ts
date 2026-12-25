import { fft } from '../../client/src/ton/synthese/fft.ts';
import type { Klang, Puffer } from '../../client/src/ton/synthese/grund.ts';
import { lautheit, spitze } from '../../client/src/ton/synthese/lautheit.ts';

export interface Kennzahlen {
  /** s */
  dauer: number;
  /** dBFS */
  spitze: number;
  /** LUFS, lautestes Fenster von 0,4 s */
  lautheit: number;
  /** Hz, nach Leistung gewichtet */
  schwerpunkt: number;
  /** ms vom ersten Wert über 10 % bis zum ersten über 90 % der Spitze */
  anstieg: number;
  /** s, bis die Energie um 20 dB unter das lauteste Stück gefallen ist */
  abklingen: number;
  /** Betrag des Mittelwerts in dB gegen Vollaussteuerung */
  gleichanteil: number;
  /** Anteil der Bänder unter 150, 600, 2400, 9600 Hz und darüber in dB */
  baender: number[];
}

const inDb = (x: number): number => 20 * Math.log10(Math.max(x, 1e-9));

/** Beide Kanäle zu einem gemittelt. */
export function einkanalig(k: Klang): Puffer {
  const [l, r] = k.kanaele;
  if (r === undefined) return l!;
  return l!.map((x, i) => (x + r[i]!) / 2);
}

/** Leistung je Linie für einen Abschnitt ab `von` mit Hann-Fenster der Länge `n` (Zweierpotenz). */
export function leistung(d: Puffer, von: number, n: number): Float64Array {
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = (d[von + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n));
  fft(re, im);
  const p = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) p[i] = (re[i]! ** 2 + im[i]! ** 2) / n;
  return p;
}

/** Mittleres Leistungsspektrum über den ganzen Klang. */
export function spektrum(d: Puffer, n = 2048): Float64Array {
  const summe = new Float64Array(n / 2);
  for (let von = -n / 2; von < d.length; von += n / 2) {
    const p = leistung(d, von, n);
    for (let i = 0; i < summe.length; i++) summe[i]! += p[i]!;
  }
  return summe;
}

export function messe(k: Klang): Kennzahlen {
  const d = einkanalig(k);
  const p = spektrum(d);
  let oben = 0;
  let unten = 0;
  const baender = [0, 0, 0, 0, 0];
  for (let i = 1; i < p.length; i++) {
    const hz = (i * k.rate) / (p.length * 2);
    oben += p[i]! * hz;
    unten += p[i]!;
    baender[[150, 600, 2400, 9600, Infinity].findIndex((grenze) => hz < grenze)]! += p[i]!;
  }

  let max = 0;
  for (const x of d) max = Math.max(max, Math.abs(x));
  const erste = (anteil: number): number => d.findIndex((x) => Math.abs(x) >= max * anteil);
  const anstieg = ((erste(0.9) - erste(0.1)) / k.rate) * 1000;

  const fenster = Math.round(0.01 * k.rate);
  const stuecke: number[] = [];
  for (let i = 0; i < d.length; i += fenster) {
    let e = 0;
    for (let j = i; j < Math.min(d.length, i + fenster); j++) e += d[j]! ** 2;
    stuecke.push(e);
  }
  const lautestes = Math.max(...stuecke);
  let letztes = stuecke.length - 1;
  while (letztes > 0 && stuecke[letztes]! < lautestes * 0.01) letztes--;

  let mittel = 0;
  for (const kanal of k.kanaele) mittel = Math.max(mittel, Math.abs(kanal.reduce((a, x) => a + x, 0) / kanal.length));
  return {
    dauer: d.length / k.rate,
    spitze: inDb(spitze(k)),
    lautheit: lautheit(k),
    schwerpunkt: oben / unten,
    anstieg,
    abklingen: (letztes + 1) * 0.01,
    gleichanteil: inDb(mittel),
    baender: baender.map((x) => 10 * Math.log10(x / unten + 1e-9)),
  };
}

const BAENDER = 24;
/** Zeitfenster des Fingerabdrucks in s: fein am Anschlag, grob im Nachklang. */
const SCHNITTE = [0, 0.006, 0.02, 0.05, 0.1, 0.2, 0.4, 0.8];

/**
 * Fingerabdruck aus Spektrum und Hüllkurve: Pegel in dB für 24 gehörgerechte Bänder in sieben Zeitfenstern,
 * bezogen auf die lauteste Zelle, nach unten auf -60 dB begrenzt.
 */
export function fingerabdruck(k: Klang): Float64Array {
  const d = einkanalig(k);
  const mel = (f: number): number => 2595 * Math.log10(1 + f / 700);
  const melMin = mel(40);
  const melMax = mel(14000);
  const aus = new Float64Array(BAENDER * (SCHNITTE.length - 1));
  for (let s = 0; s + 1 < SCHNITTE.length; s++) {
    const von = Math.round(SCHNITTE[s]! * k.rate);
    const bis = Math.min(d.length, Math.round(SCHNITTE[s + 1]! * k.rate));
    const stueck = new Float32Array(Math.max(0, bis - von));
    if (stueck.length > 0) stueck.set(d.subarray(von, bis));
    let n = 1024;
    while (n < stueck.length) n *= 2;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    re.set(stueck);
    fft(re, im);
    for (let i = 1; i < n / 2; i++) {
      const b = Math.floor(((mel((i * k.rate) / n) - melMin) / (melMax - melMin)) * BAENDER);
      if (b >= 0 && b < BAENDER) aus[s * BAENDER + b]! += (re[i]! ** 2 + im[i]! ** 2) / (n * (SCHNITTE[s + 1]! - SCHNITTE[s]!));
    }
  }
  const max = Math.max(...aus);
  return aus.map((x) => Math.max(-60, 10 * Math.log10(x / max + 1e-12)));
}

/** Mittlerer Unterschied zweier Fingerabdrücke in dB. */
export function abstand(a: Float64Array, b: Float64Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i]! - b[i]!) ** 2;
  return Math.sqrt(s / a.length);
}
