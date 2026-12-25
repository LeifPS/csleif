import { ladeKarte, type KartenId } from '../../shared/karten/index.ts';
import { Welt } from '../../shared/welt/welt.ts';
import { bildWahl } from './bildwahl.ts';
import { Buehne } from './bild/buehne.ts';
import { einstellungen, sichtfeldSenkrecht } from './einstellungen.ts';

/** Werkzeug für Prüfbilder: zeigt eine Karte ohne Spiel, gesteuert von außen über `window.ansicht`. */
export interface Ansicht {
  bereit: boolean;
  technik: string;
  kameras: [number, number, number, number, number][];
  /** Ort und Blick in Grad. */
  zeige(x: number, y: number, z: number, gier: number, neigung: number): Promise<void>;
  buehne: Buehne;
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
  // Nur auf Abruf zeichnen: Ein Dauerlauf würde ohne Grafikkarte jeden Kern auslasten.
  const zeige = async (x: number, y: number, z: number, gier: number, neigung: number): Promise<void> => {
    k.position.set(x, y, z);
    k.rotation.set((neigung * Math.PI) / 180, (gier * Math.PI) / 180, 0);
    for (let i = 0; i < 2; i++) {
      await new Promise(requestAnimationFrame);
      b.zeichne();
    }
    await new Promise(requestAnimationFrame);
  };
  const kameras = karte.kameras.map((c): [number, number, number, number, number] => [...c.pos, (c.gier * 180) / Math.PI, (c.neigung * 180) / Math.PI]);
  const a: Ansicht = { bereit: false, technik: b.leinwand.istWebGPU ? 'WebGPU' : 'WebGL2', kameras, zeige, buehne: b };
  (window as unknown as { ansicht: Ansicht }).ansicht = a;
  await zeige(...kameras[0]!);
  a.bereit = true;
}
