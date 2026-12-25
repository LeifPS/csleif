import { klemme, mix } from '../../../shared/mathe/mathe.ts';
import type { Klient } from '../../../shared/netz/klient.ts';
import { musterPunkt } from '../../../shared/sim/handhabung.ts';
import { TAKT_RATE } from '../../../shared/sim/bewegung.ts';
import { aktiveWaffenDaten, augenHoehe } from '../../../shared/sim/spieler.ts';
import { einstellungen, sichtfeldSenkrecht } from '../einstellungen.ts';
import type { Eingabe } from './eingabe.ts';

const RAD = Math.PI / 180;

/** Feder für kurze Kamerabewegungen: schlägt aus und kehrt ohne Nachschwingen zurück. */
class Feder {
  wert = 0;
  private tempo = 0;
  private readonly haerte: number;

  constructor(haerte: number) {
    this.haerte = haerte;
  }

  stoss(v: number): void {
    this.tempo += v;
  }

  schritt(dt: number): void {
    // Kritisch gedämpft, exakt gelöst: gleich bei jeder Bildrate.
    const w = this.haerte;
    const e = Math.exp(-w * dt);
    const a = this.tempo + w * this.wert;
    this.wert = (this.wert + a * dt) * e;
    this.tempo = (this.tempo - w * a * dt) * e;
  }
}

/** Auge der eigenen Figur zwischen zwei Takten, mit Rückstoß, Zoom und kurzen Stößen. */
export class Blick {
  x = 0;
  y = 0;
  z = 0;
  /** Blickrichtung samt sichtbarem Rückstoß, in Bogenmaß. */
  gier = 0;
  neigung = 0;
  rollen = 0;
  /** Senkrechtes Sichtfeld in Grad. */
  sichtfeld = 0;
  /** 0 ohne, 1 ganz im Zielfernrohr. */
  zoomGrad = 0;

  private rueckX = 0;
  private rueckY = 0;
  private stufe = 0;
  private stufenHoehe = 0;
  private letzteY = 0;
  private letzterTakt = -1;
  private readonly senke = new Feder(16);
  private readonly schlagRoll = new Feder(22);
  private readonly schlagNick = new Feder(22);
  private readonly punkt = { x: 0, y: 0 };

  /** Weiche Knie bei der Landung. */
  landung(wucht: number): void {
    this.senke.stoss(-klemme(wucht * 0.11, 0, 1.1));
  }

  /** Dezenter Stoß bei einem Treffer. `seite` -1..1: woher er kam. */
  getroffen(schaden: number, seite: number): void {
    const s = klemme(schaden / 60, 0.25, 1);
    this.schlagRoll.stoss(seite * s * 0.55);
    this.schlagNick.stoss(s * 0.35);
  }

  /** Der Überlader geht in der Nähe hoch. `staerke` 0..1. */
  wucht(staerke: number): void {
    this.schlagRoll.stoss(staerke * (Math.random() < 0.5 ? -1.6 : 1.6));
    this.schlagNick.stoss(staerke * 1.5);
    this.senke.stoss(-staerke * 0.7);
  }

  neu(): void {
    this.letzterTakt = -1;
    this.stufenHoehe = 0;
    this.rueckX = 0;
    this.rueckY = 0;
  }

  berechne(k: Klient, e: Eingabe, jetzt: number, dt: number): void {
    const s = k.ich;
    const a = k.anteil(jetzt);
    const auge = s.y + augenHoehe(s, k.daten);
    this.x = mix(s.vorX, s.x, a) + k.fehlerX;
    this.z = mix(s.vorZ, s.z, a) + k.fehlerZ;
    let y = mix(s.vorAuge, auge, a) + k.fehlerY;

    // Stufen heben die Figur ruckartig an. Das Auge zieht weich nach.
    const takt = k.naechste;
    if (takt !== this.letzterTakt) {
      const sprung = s.y - this.letzteY;
      if (this.letzterTakt >= 0 && takt - this.letzterTakt < 4 && s.amBoden && Math.abs(sprung) > 0.06 && Math.abs(sprung) < 0.6) this.stufenHoehe -= sprung;
      this.letzteY = s.y;
      this.letzterTakt = takt;
    }
    this.stufenHoehe = klemme(this.stufenHoehe, -0.5, 0.5) * Math.exp(-dt * 18);
    y += this.stufenHoehe;

    this.senke.schritt(dt);
    this.schlagRoll.schritt(dt);
    this.schlagNick.schritt(dt);
    this.y = y + this.senke.wert;

    const w = aktiveWaffenDaten(s, k.daten);
    if (w !== null && s.lebt) {
      musterPunkt(w, s.stufe, this.punkt);
      const teil = w.rueckstoss.sichtAnteil;
      // Hoch geht es schnell, zurück sanfter. So ist der Schlag spürbar, ohne zu zittern.
      const f = 1 - Math.exp(-dt * (s.stufe >= this.stufe ? 55 : 24));
      this.rueckX += (this.punkt.x * teil - this.rueckX) * f;
      this.rueckY += (this.punkt.y * teil - this.rueckY) * f;
      this.stufe = s.stufe;
    } else {
      this.rueckX *= Math.exp(-dt * 24);
      this.rueckY *= Math.exp(-dt * 24);
    }
    this.gier = e.gier - this.rueckX * RAD;
    this.neigung = klemme(e.neigung + this.rueckY * RAD + this.schlagNick.wert * RAD * 14, -1.5533, 1.5533);
    this.rollen = this.schlagRoll.wert * RAD * 16;

    const st = einstellungen.peek();
    const normal = sichtfeldSenkrecht(st.sichtfeld);
    let ziel = normal;
    let zeit = 0.12;
    if (w !== null && s.zoom > 0 && w.zoom.length > 0) {
      const z = w.zoom[s.zoom - 1]!;
      ziel = z.sichtfeld;
      zeit = z.zeit;
    }
    this.sichtfeld = this.sichtfeld === 0 ? normal : ziel + (this.sichtfeld - ziel) * Math.exp((-dt * 4.5) / zeit);
    if (Math.abs(this.sichtfeld - ziel) < 0.05) this.sichtfeld = ziel;
    const tan = (g: number): number => Math.tan((g * Math.PI) / 360);
    e.zoomFaktor = this.sichtfeld < normal - 0.5 ? (tan(this.sichtfeld) / tan(normal)) * st.empfindlichkeitZoom : 1;
    const unruhig = s.zoom > 0 && w !== null ? klemme((k.befehlsTakt(jetzt) - s.zoomAb) / (w.zoom[0]!.zeit * TAKT_RATE), 0, 1) : 0;
    this.zoomGrad = unruhig;
  }
}
