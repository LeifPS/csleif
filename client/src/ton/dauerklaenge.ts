import type { Mischpult } from './mischpult.ts';
import { klangbild } from './raumklang.ts';
import { HOERWEITEN, type Hoerweite } from './reichweiten.ts';
import { Raumkette, type Hoerer, type Stimmen } from './stimmen.ts';
import type { Dauerklang, Ort } from './ton.ts';
import type { Vorrat } from './vorrat.ts';

export type DauerArt = 'trafo' | 'turbine' | 'wind' | 'wasser' | 'lampe' | 'lichtbogen' | 'tram' | 'laub' | 'luefter';

const WEITEN: Record<DauerArt, Hoerweite> = {
  trafo: HOERWEITEN.dauerTrafo,
  turbine: HOERWEITEN.dauerTurbine,
  wind: HOERWEITEN.dauerWind,
  wasser: HOERWEITEN.dauerWasser,
  lampe: HOERWEITEN.dauerLampe,
  lichtbogen: HOERWEITEN.dauerLichtbogen,
  tram: HOERWEITEN.dauerTram,
  laub: HOERWEITEN.dauerLaub,
  luefter: HOERWEITEN.dauerLuefter,
};

/** Eine Karte darf beliebig viele Quellen anmelden, es laufen nur die lautesten. */
const HOECHSTENS = 10;
const HOERBAR = 0.004;

class Quelle implements Dauerklang {
  readonly art: DauerArt;
  platz: Ort | null;
  laut: number;
  hoehe = 1;
  vorbei = false;
  verdeckung = 0;
  pegel = 0;
  kette: Raumkette | null = null;
  knoten: AudioBufferSourceNode | null = null;

  constructor(art: DauerArt, platz: Ort | null, laut: number) {
    this.art = art;
    this.platz = platz;
    this.laut = laut;
  }
  setze(lautstaerke: number, tonhoehe = this.hoehe): void {
    if (Number.isFinite(lautstaerke)) this.laut = Math.max(0, lautstaerke);
    if (tonhoehe > 0 && Number.isFinite(tonhoehe)) this.hoehe = tonhoehe;
  }
  ort(x: number, y: number, z: number): void {
    if (Number.isFinite(x + y + z)) this.platz = [x, y, z];
  }
  stoppe(): void {
    this.vorbei = true;
  }
}

/** Umgebungsgeräusche in Schleife. Neue Werte wirken beim nächsten Durchgang, also binnen 100 ms. */
export class Dauerklaenge {
  private readonly quellen = new Set<Quelle>();

  neu(art: DauerArt, ort: Ort | null, laut: number): Dauerklang {
    const q = new Quelle(art, ort, laut);
    this.quellen.add(q);
    return q;
  }

  fuehreNach(pult: Mischpult, stimmen: Stimmen, hoerer: Hoerer, vorrat: Vorrat): void {
    const da: Quelle[] = [];
    for (const q of this.quellen) {
      if (q.vorbei) {
        this.ruhe(q, pult);
        this.quellen.delete(q);
        continue;
      }
      q.pegel = q.laut * (q.platz === null ? 1 : klangbild(WEITEN[q.art], stimmen.weit(q.platz), 0, 0).pegel);
      if (q.pegel > HOERBAR) da.push(q);
      else this.ruhe(q, pult);
    }
    da.sort((a, b) => b.pegel - a.pegel);
    for (const q of da.splice(HOECHSTENS)) this.ruhe(q, pult);
    for (const q of da) this.klinge(q, pult, stimmen, hoerer, vorrat);
  }

  private klinge(q: Quelle, pult: Mischpult, stimmen: Stimmen, hoerer: Hoerer, vorrat: Vorrat): void {
    const puffer = vorrat.hole(`dauer/${q.art}`);
    if (puffer === null) return;
    if (q.kette === null) {
      q.kette = new Raumkette(pult, q.platz !== null);
      q.kette.leite('umgebung', q.platz === null ? [] : [stimmen.raumVon(q.platz)], q.platz);
      q.knoten = new AudioBufferSourceNode(pult.ctx, { buffer: puffer, loop: true });
      q.knoten.connect(q.kette.ein);
      // Zwei gleiche Trafos dürfen nicht im Gleichschritt laufen.
      q.knoten.start(0, Math.random() * puffer.duration);
      q.kette.stelle({ pegel: 0, hall: 0, grenze: 20000, unten: 0, oben: 0 }, 0);
    }
    const t = pult.ctx.currentTime;
    q.knoten!.playbackRate.setTargetAtTime(q.hoehe, t, 0.08);
    if (q.platz === null) {
      q.kette.stelle({ pegel: q.laut, hall: 0, grenze: 20000, unten: 0, oben: 0 }, 0.12);
      return;
    }
    q.verdeckung = stimmen.verdeckt(q.platz, false);
    const b = klangbild(WEITEN[q.art], stimmen.weit(q.platz), q.platz[1] - hoerer.y, q.verdeckung);
    q.kette.ort(q.platz[0], q.platz[1], q.platz[2]);
    q.kette.stelle({ ...b, pegel: b.pegel * q.laut, hall: b.hall * q.laut * 0.5 }, 0.12);
  }

  private ruhe(q: Quelle, pult: Mischpult): void {
    const { kette, knoten } = q;
    if (kette === null || knoten === null) return;
    q.kette = q.knoten = null;
    kette.verstumme(0.05);
    knoten.onended = () => kette.loese();
    knoten.stop(pult.ctx.currentTime + 0.4);
  }

  stille(): void {
    for (const q of this.quellen) q.vorbei = true;
  }
}
