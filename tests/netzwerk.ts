import { Zufall } from '../shared/mathe/zufall.ts';
import { Klient, type EingabeQuelle, type KlientFolgen } from '../shared/netz/klient.ts';
import { Raum, type Kanal, type RaumOptionen } from '../shared/raum/raum.ts';

export interface Netzlage {
  /** Laufzeit hin und zurück in ms. */
  ping: number;
  /** Zusätzliche zufällige Verzögerung bis zu so vielen ms. */
  schwankung: number;
  /** Anteil der Pakete, die deutlich hängen bleiben (bei TCP kommt alles danach auch später). */
  haenger: number;
}

export const RUHIG: Netzlage = { ping: 0, schwankung: 0, haenger: 0 };

interface Paket {
  zeit: number;
  los: () => void;
}

/** Eine Richtung einer geordneten Verbindung mit Verzögerung, wie ein WebSocket. */
class Rohr {
  private readonly pakete: Paket[] = [];
  private letzte = 0;
  private readonly lage: Netzlage;
  private readonly z: Zufall;
  constructor(lage: Netzlage, z: Zufall) {
    this.lage = lage;
    this.z = z;
  }
  schicke(jetzt: number, los: () => void): void {
    let ab = jetzt + this.lage.ping / 2 + this.z.f() * this.lage.schwankung;
    if (this.z.f() < this.lage.haenger) ab += 120;
    // Reihenfolge bleibt erhalten.
    this.letzte = Math.max(this.letzte, ab);
    this.pakete.push({ zeit: this.letzte, los });
  }
  liefere(jetzt: number): void {
    while (this.pakete.length > 0 && this.pakete[0]!.zeit <= jetzt) this.pakete.shift()!.los();
  }
}

export interface TestKlient {
  klient: Klient;
  kanal: Kanal;
  /** Letzter Grund einer Ablehnung. */
  abgelehnt: string;
  trenne(): void;
}

/** Ein Raum mit künstlicher Uhr und künstlichem Netz. Alles läuft in einem Faden und ist wiederholbar. */
export class Testnetz {
  jetzt = 1000;
  readonly raum: Raum;
  private readonly rohre: { hin: Rohr; her: Rohr }[] = [];
  private readonly bilder: { k: Klient; quelle: EingabeQuelle; naechstes: number; abstand: number }[] = [];
  private raumFaellig = 0;
  /** Der Raum rechnet gerade nicht, etwa weil der Rechner überlastet ist. */
  raumSteht = false;
  private readonly z = new Zufall(77);
  private marke = 0;

  constructor(o: Partial<RaumOptionen> = {}) {
    this.raum = new Raum({
      karte: 'schiessstand',
      modus: 'schiessstand',
      seed: 1,
      abstand: 1,
      entwickler: false,
      uhr: () => this.jetzt,
      neueMarke: () => `marke${++this.marke}`,
      ...o,
    });
  }

  klient(name: string, lage: Netzlage, quelle: EingabeQuelle, folgen: KlientFolgen = {}, o: { fps?: number; je?: number; marke?: string } = {}): TestKlient {
    const hin = new Rohr(lage, new Zufall(this.z.u32()));
    const her = new Rohr(lage, new Zufall(this.z.u32()));
    const rohr = { hin, her };
    this.rohre.push(rohr);
    const t = { abgelehnt: '' } as TestKlient;
    const k = new Klient({
      sende: (d) => hin.schicke(this.jetzt, () => kanal.empfange(d)),
      folgen: { ...folgen, abgelehnt: (g) => (t.abgelehnt = g) },
      nachrichtenJeSekunde: o.je ?? 1000,
    });
    const kanal = this.raum.verbinde({
      sende: (d) => her.schicke(this.jetzt, () => k.empfange(d, this.jetzt)),
      schliesse: () => {},
    });
    k.begruesse(name, o.marke ?? '');
    const bild = { k, quelle, naechstes: this.jetzt, abstand: 1000 / (o.fps ?? 144) };
    this.bilder.push(bild);
    t.klient = k;
    t.kanal = kanal;
    t.trenne = () => {
      kanal.geschlossen();
      this.rohre.splice(this.rohre.indexOf(rohr), 1);
      this.bilder.splice(this.bilder.indexOf(bild), 1);
    };
    return t;
  }

  /** Lässt die Uhr in Millisekundenschritten laufen. */
  laufe(ms: number, jeMs?: (jetzt: number) => void): void {
    const ende = this.jetzt + ms;
    while (this.jetzt < ende) {
      this.jetzt += 1;
      for (const r of this.rohre) {
        r.hin.liefere(this.jetzt);
        r.her.liefere(this.jetzt);
      }
      if (!this.raumSteht && this.jetzt >= this.raumFaellig) this.raumFaellig = this.jetzt + this.raum.vorwaerts(this.jetzt);
      for (const b of this.bilder) {
        if (this.jetzt < b.naechstes) continue;
        b.naechstes += b.abstand;
        b.k.bild(this.jetzt, b.quelle);
      }
      jeMs?.(this.jetzt);
    }
  }
}
