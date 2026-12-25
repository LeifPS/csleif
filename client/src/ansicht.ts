import { neueDaten, waffenNr } from '../../shared/daten/daten.ts';
import { leererAnderer, type Klient } from '../../shared/netz/klient.ts';
import type { AndererZustand } from '../../shared/netz/nachrichten.ts';
import { Spieler } from '../../shared/sim/spieler.ts';
import { ladeKarte, type KartenId } from '../../shared/karten/index.ts';
import { Welt } from '../../shared/welt/welt.ts';
import { bildWahl } from './bildwahl.ts';
import { Buehne } from './bild/buehne.ts';
import { einstellungen, sichtfeldSenkrecht } from './einstellungen.ts';
import type { Blick } from './spiel/blick.ts';
import type { Eingabe } from './spiel/eingabe.ts';

/** Eine Figur für ein Prüfbild. */
export type Puppe = Partial<AndererZustand> & { team: number; waffe: number };

/** Werkzeug für Prüfbilder: zeigt eine Karte ohne Spiel, gesteuert von außen über `window.ansicht`. */
export interface Ansicht {
  bereit: boolean;
  technik: string;
  kameras: [number, number, number, number, number][];
  /** Ort und Blick in Grad. */
  zeige(x: number, y: number, z: number, gier: number, neigung: number): Promise<void>;
  buehne: Buehne;
  waffenNr(id: string): number;
  /** Stellt Figuren auf. Gilt ab dem nächsten Bild. */
  puppen(liste: Puppe[]): void;
  /** Lässt eine Figur zusammensacken und rechnet `sekunden` weiter. */
  schalteAus(nr: number, stoss: number, sekunden: number): Promise<void>;
  /** Zeigt die eigene Waffe. `sekunden` nach Beginn der Handlung `hand`, die `dauer` Sekunden braucht. */
  ego(id: string | null, felder?: Partial<Spieler>, hand?: { was: number; sekunden: number; dauer: number }): Promise<void>;
}

export async function starteAnsicht(id: KartenId): Promise<void> {
  const canvas = document.createElement('canvas');
  const huelle = document.createElement('div');
  huelle.className = 'leinwand';
  huelle.append(canvas);
  document.body.append(huelle);
  const karte = ladeKarte(id);
  const b = await Buehne.lade(canvas, id, new Welt(karte.bloecke, [], karte.glas.length), bildWahl(einstellungen.peek(), new URLSearchParams(location.search).has('webgl')), {
    verlust: () => console.error('Grafikkarte verloren'),
    fortschritt: () => {},
  });
  const k = b.leinwand.kamera;
  k.fov = sichtfeldSenkrecht(einstellungen.peek().sichtfeld);

  // Tut so, als wäre ein Spiel verbunden: Figuren und eigene Waffe sehen keinen Unterschied.
  const daten = neueDaten();
  const andere = new Map<number, Puppe>();
  const ich = new Spieler(99);
  ich.lebt = true;
  let egoAn = false;
  const TAKT0 = 1000;
  const puppenKlient = {
    daten,
    andere,
    mitspieler: [] as { nr: number; team: number }[],
    dinge: new Map(),
    ich,
    naechste: TAKT0,
    welt: b.welt,
    anteil: () => 0,
    anzeigeTakt: () => TAKT0,
    holeAnderen: (nr: number, _jetzt: number, aus: AndererZustand) => {
      Object.assign(aus, leererAnderer(), andere.get(nr));
      return true;
    },
  };
  const alsKlient = puppenKlient as unknown as Klient;
  const stelleModelle = (dt: number): void => {
    const jetzt = performance.now();
    b.zeigeFiguren(alsKlient, jetzt, dt);
    ich.lebt = egoAn;
    const p = k.position;
    b.zeigeWaffe(alsKlient, { x: p.x, y: p.y, z: p.z, gier: k.rotation.y, neigung: k.rotation.x, zoomGrad: 0 } as Blick, null as unknown as Eingabe, jetzt, dt);
  };
  // Nur auf Abruf zeichnen: Ein Dauerlauf würde ohne Grafikkarte jeden Kern auslasten.
  const zeige = async (x: number, y: number, z: number, gier: number, neigung: number): Promise<void> => {
    k.position.set(x, y, z);
    k.rotation.set((neigung * Math.PI) / 180, (gier * Math.PI) / 180, 0);
    for (let i = 0; i < 2; i++) {
      await new Promise(requestAnimationFrame);
      k.updateMatrixWorld();
      stelleModelle(1);
      b.zeichne();
    }
    await new Promise(requestAnimationFrame);
  };
  const nochmal = (): Promise<void> => zeige(k.position.x, k.position.y, k.position.z, (k.rotation.y * 180) / Math.PI, (k.rotation.x * 180) / Math.PI);
  const puppen = (liste: Puppe[]): void => {
    for (const nr of andere.keys()) b.figuren?.auftritt(nr, 0);
    andere.clear();
    liste.forEach((z, i) => andere.set(i, z));
    puppenKlient.mitspieler = liste.map((z, nr) => ({ nr, team: z.team }));
  };
  const schalteAus = async (nr: number, stoss: number, sekunden: number): Promise<void> => {
    const z = andere.get(nr)!;
    stelleModelle(0);
    b.figuren?.aus(nr, z.x ?? 0, z.y ?? 0, z.z ?? 0, z.gier ?? 0, stoss, false);
    for (let t = 0; t < sekunden; t += 1 / 60) stelleModelle(1 / 60);
    b.zeichne();
    await new Promise(requestAnimationFrame);
  };
  const ego: Ansicht['ego'] = async (id, felder = {}, hand) => {
    egoAn = id !== null;
    if (id !== null) {
      await b.ladeWaffe(id);
      const pistole = daten.waffen[waffenNr(id)]!.platz;
      ich.platz = pistole === 'primaer' ? 0 : pistole === 'sekundaer' ? 1 : 2;
      ich.prim = ich.sek = waffenNr(id);
      ich.hand = 0;
      ich.team = 2;
      Object.assign(ich, felder);
      if (hand !== undefined) {
        ich.hand = hand.was;
        ich.handAb = TAKT0 - hand.sekunden * 60;
        ich.handBis = ich.handAb + hand.dauer * 60;
      }
    }
    await nochmal();
  };
  const kameras = karte.kameras.map((c): [number, number, number, number, number] => [...c.pos, (c.gier * 180) / Math.PI, (c.neigung * 180) / Math.PI]);
  const a: Ansicht = { bereit: false, technik: b.leinwand.istWebGPU ? 'WebGPU' : 'WebGL2', kameras, zeige, buehne: b, waffenNr, puppen, schalteAus, ego };
  (window as unknown as { ansicht: Ansicht }).ansicht = a;
  await zeige(...kameras[0]!);
  a.bereit = true;
}
