import { Vector3 } from 'three/webgpu';
import type { Karte } from '../../../shared/karten/karte.ts';
import { ladeKarte, type KartenId } from '../../../shared/karten/index.ts';
import type { Welt } from '../../../shared/welt/welt.ts';
import { Himmel } from './himmel.ts';
import { KartenBild, setzeStimmung } from './kartenbild.ts';
import { ladeKartenPaket } from './kartenpaket.ts';
import { LampenBild } from './lampenbild.ts';
import { Leinwand, type BildWahl } from './leinwand.ts';
import { Lichtanlage } from './lichtanlage.ts';
import { SpurenBild } from './spuren.ts';
import { ladeTafeln } from './stofflader.ts';
import { TeilchenBild } from './teilchen.ts';
import type { Klient } from '../../../shared/netz/klient.ts';
import type { Blick } from '../spiel/blick.ts';
import type { Eingabe } from '../spiel/eingabe.ts';
import { EgoWaffe } from '../figur/egowaffe.ts';
import { ladeModelle } from '../figur/modelle.ts';
import { WeltFiguren } from '../figur/weltfiguren.ts';

export interface LadeFolgen {
  /** Die Grafikkarte ist weg. Danach muss eine neue Bühne her. */
  verlust(): void;
  fortschritt(anteil: number, text: string): void;
}

/** Die eigene Waffe mit Händen. */
export interface WaffenAnzeige {
  lade(id: string): Promise<void>;
  zeige(k: Klient, blick: Blick, eingabe: Eingabe, jetzt: number, dt: number, licht: Lichtanlage): void;
  /** Ort der Mündung in der Welt. */
  muendung(aus: Vector3): Vector3;
  schuss(): void;
  schlag(): void;
  landung(staerke: number): void;
  raeumeAuf(): void;
}

/** Alle anderen Figuren mit ihren Waffen. */
export interface FigurenAnzeige {
  zeige(k: Klient, jetzt: number, dt: number, licht: Lichtanlage): void;
  /** false, wenn die Figur gerade nicht zu sehen ist. */
  muendung(nr: number, aus: Vector3): boolean;
  schuss(nr: number): void;
  auftritt(nr: number, jetzt: number): void;
  getroffen(nr: number): void;
  aus(nr: number, x: number, y: number, z: number, gier: number, stoss: number, kopf: boolean): void;
  raeumeAuf(): void;
}

/** Alles Sichtbare der Welt einer Karte. Kennt keine Spielregeln, nur Orte, Zustände und Zeiten. */
export class Buehne {
  readonly leinwand: Leinwand;
  readonly karte: Karte;
  readonly licht: Lichtanlage;
  readonly welt: Welt;
  readonly teilchen = new TeilchenBild();
  readonly spuren = new SpurenBild();
  waffe: WaffenAnzeige | null = null;
  figuren: FigurenAnzeige | null = null;
  private readonly kartenbild: KartenBild;
  private readonly lampenbild: LampenBild;
  private readonly himmel: Himmel;

  private constructor(leinwand: Leinwand, karte: Karte, welt: Welt, licht: Lichtanlage, kartenbild: KartenBild) {
    this.welt = welt;
    this.leinwand = leinwand;
    this.karte = karte;
    this.licht = licht;
    this.kartenbild = kartenbild;
    this.lampenbild = new LampenBild(karte, { kegel: true });
    this.himmel = new Himmel(karte);
    leinwand.szene.add(kartenbild.gruppe, this.lampenbild.gruppe, this.himmel.mesh, this.spuren.mesh, this.teilchen.mesh);
    setzeStimmung(karte);
  }

  /** `waffen`: diese Waffen sollen vom ersten Bild an da sein, alle anderen laden bei Bedarf nach. */
  static async lade(canvas: HTMLCanvasElement, id: KartenId, welt: Welt, wahl: BildWahl, folgen: LadeFolgen, waffen: readonly string[] = []): Promise<Buehne> {
    folgen.fortschritt(0.15, 'Karte wird geladen');
    const [leinwand, paket] = await Promise.all([Leinwand.erstelle(canvas, wahl, folgen.verlust), ladeKartenPaket(id)]);
    const modelle = Promise.all([ladeModelle('welt'), ladeModelle('haende')]);
    modelle.catch(() => undefined);
    folgen.fortschritt(0.25, 'Oberflächen werden gemalt');
    const stoffBytes = paket.teil('stoff');
    const vorhanden = new Set<number>();
    for (let i = 0; i < stoffBytes.length; i += 4) vorhanden.add(stoffBytes[i]!);
    const nummern = [...vorhanden].sort((a, b) => a - b);
    const tafeln = await ladeTafeln(nummern, wahl.stoffGroesse, wahl.stoffSchaerfe, (a) => folgen.fortschritt(0.25 + a * 0.6, 'Oberflächen werden gemalt'));
    folgen.fortschritt(0.88, 'Licht wird eingeschaltet');
    const karte = ladeKarte(id);
    const licht = new Lichtanlage(karte, welt, paket.kopf.raster, paket.teil('rasterLicht'), paket.teil('rasterRaum'));
    const bild = new KartenBild(paket, tafeln, { fein: wahl.fein });
    const b = new Buehne(leinwand, karte, welt, licht, bild);
    const [figuren, haende] = await modelle;
    b.figuren = new WeltFiguren(leinwand.szene, figuren, () => welt);
    const ego = new EgoWaffe(leinwand, haende);
    b.waffe = ego;
    await Promise.all(waffen.map((w) => ego.lade(w)));
    leinwand.passeGroesseAn();
    await leinwand.waermeVor();
    folgen.fortschritt(1, 'Bereit');
    return b;
  }

  /** Holt eine Waffe für die eigene Sicht, bevor sie gebraucht wird. */
  async ladeWaffe(id: string): Promise<void> {
    await this.waffe?.lade(id);
  }

  private readonly muendungsOrt = new Vector3();

  /** Mündung der eigenen Waffe in der Welt. */
  muendungIch(): Vector3 {
    if (this.waffe !== null) return this.waffe.muendung(this.muendungsOrt);
    return this.muendungsOrt.set(0.12, -0.1, -0.6).applyMatrix4(this.leinwand.kamera.matrixWorld);
  }

  /** Mündung einer anderen Figur. Ist sie nicht zu sehen, ein Punkt kurz vor ihrem Auge. */
  muendungVon(nr: number, ox: number, oy: number, oz: number, gier: number, neigung: number): Vector3 {
    if (this.figuren?.muendung(nr, this.muendungsOrt) === true) return this.muendungsOrt;
    const c = Math.cos(neigung);
    return this.muendungsOrt.set(ox - Math.sin(gier) * c * 0.6, oy + Math.sin(neigung) * 0.6 - 0.15, oz - Math.cos(gier) * c * 0.6);
  }

  zeigeWaffe(k: Klient, blick: Blick, eingabe: Eingabe, jetzt: number, dt: number): void {
    this.waffe?.zeige(k, blick, eingabe, jetzt, dt, this.licht);
  }

  zeigeFiguren(k: Klient, jetzt: number, dt: number): void {
    this.figuren?.zeige(k, jetzt, dt, this.licht);
  }

  zeichne(): void {
    this.leinwand.passeGroesseAn();
    this.licht.uebertrage();
    this.leinwand.zeichne();
  }

  raeumeAuf(): void {
    this.kartenbild.raeumeAuf();
    this.lampenbild.raeumeAuf();
    this.himmel.raeumeAuf();
    this.teilchen.raeumeAuf();
    this.spuren.raeumeAuf();
    this.waffe?.raeumeAuf();
    this.figuren?.raeumeAuf();
    this.leinwand.raeumeAuf();
  }
}
