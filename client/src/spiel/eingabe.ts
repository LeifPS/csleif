import { klemme } from '../../../shared/mathe/mathe.ts';
import type { EingabeQuelle } from '../../../shared/netz/klient.ts';
import {
  PLATZ_KAPSEL,
  PLATZ_NAHKAMPF,
  PLATZ_PRIMAER,
  PLATZ_SEKUNDAER,
  PLATZ_UEBERLADER,
  T_ABLEGEN,
  T_ANSEHEN,
  T_BENUTZEN,
  T_DUCKEN,
  T_FEUER,
  T_LINKS,
  T_NACHLADEN,
  T_RECHTS,
  T_SCHLEICHEN,
  T_SPRUNG,
  T_VOR,
  T_ZURUECK,
  T_ZWEIT,
  type Befehl,
} from '../../../shared/sim/befehl.ts';
import type { Spieler } from '../../../shared/sim/spieler.ts';
import { platzBelegt } from '../../../shared/sim/handhabung.ts';
import { AKTIONEN, GRAD_JE_SCHRITT, einstellungen, type Aktion } from '../einstellungen.ts';

const RAD = Math.PI / 180;
const MAX_NEIGUNG = 89 * RAD;
/** So weit in Zählschritten lässt sich der Zeiger im Funkrad auslenken. */
export const RAD_RAND = 110;

const BITS: Partial<Record<Aktion, number>> = {
  vor: T_VOR,
  zurueck: T_ZURUECK,
  links: T_LINKS,
  rechts: T_RECHTS,
  sprung: T_SPRUNG,
  ducken: T_DUCKEN,
  schleichen: T_SCHLEICHEN,
  feuer: T_FEUER,
  zweit: T_ZWEIT,
  nachladen: T_NACHLADEN,
  benutzen: T_BENUTZEN,
  ablegen: T_ABLEGEN,
  ansehen: T_ANSEHEN,
};

const PLAETZE: Partial<Record<Aktion, number>> = {
  primaer: PLATZ_PRIMAER,
  sekundaer: PLATZ_SEKUNDAER,
  nahkampf: PLATZ_NAHKAMPF,
  kapsel: PLATZ_KAPSEL,
  ueberlader: PLATZ_UEBERLADER,
};
const KAPSELN: Partial<Record<Aktion, number>> = { nebel: 0, blitz: 1, splitter: 2, lichtbogen: 3, stoerer: 4 };

type Vorgang =
  | { zeit: number; art: 'bit'; bit: number; an: boolean; gier: number; neigung: number }
  | { zeit: number; art: 'platz'; platz: number }
  | { zeit: number; art: 'kapsel'; kapsel: number };

/**
 * Sammelt Maus und Tastatur mit genauen Zeitstempeln. Der Blick dreht sofort, Tasten und Klicks landen im
 * Simulationstakt, in dem sie wirklich gedrückt wurden.
 */
export class Eingabe implements EingabeQuelle {
  gier = 0;
  neigung = 0;
  /** Faktor auf die Mausdrehung, im Zielfernrohr kleiner. */
  zoomFaktor = 1;
  /** Nur wenn das Spiel die Maus hat, wirken Tasten und Bewegung. */
  aktiv = false;
  /** Die Maus liefert Zählschritte ohne Beschleunigung des Systems. */
  roh = true;
  /** Meldet Tasten, die nichts mit der Figur zu tun haben (Kaufen, Punktetafel, ...). */
  beiAktion: (a: Aktion, gedrueckt: boolean) => void = () => {};
  /** Jede gedrückte Aktion, auch die der Figur. Fürs Zuschauen. */
  beiDruck: (a: Aktion) => void = () => {};
  /** Solange ein Rad offen ist, wählt die Maus dort aus, statt den Blick zu drehen. Werte in Zählschritten von der Mitte aus. */
  rad: { x: number; y: number } | null = null;
  beiRad: (x: number, y: number) => void = () => {};
  /** Zifferntaste bei offenem Rad, 1 bis 9. */
  beiRadZiffer: (n: number) => void = () => {};
  /** Eigene Figur, damit das Mausrad nur auf belegte Plätze springt. */
  figur: Spieler | null = null;

  private readonly gehalten = new Set<Aktion>();
  private readonly vorgaenge: Vorgang[] = [];
  private bits = 0;
  private readonly blick: { zeit: number; gier: number; neigung: number }[] = [];
  private letzter = { gier: 0, neigung: 0 };
  private nachTaste = new Map<string, Aktion[]>();
  private radRest = 0;
  private readonly abmelden: (() => void)[] = [];

  constructor(ziel: HTMLElement) {
    this.abmelden.push(einstellungen.subscribe(() => this.lerneTasten()));
    const an = <K extends keyof WindowEventMap>(el: EventTarget, art: K, f: (e: WindowEventMap[K]) => void, wahl?: AddEventListenerOptions): void => {
      el.addEventListener(art, f as EventListener, wahl);
      this.abmelden.push(() => el.removeEventListener(art, f as EventListener, wahl));
    };
    an(window, 'pointermove', (e) => this.maus(e));
    an(window, 'mousedown', (e) => {
      if (!this.aktiv) return;
      e.preventDefault();
      this.taste(`Maus${e.button}`, true, e.timeStamp);
    });
    an(window, 'mouseup', (e) => {
      // Daumentasten blättern sonst im Browserverlauf, eingebettet sogar im Hub.
      if (e.button > 2) e.preventDefault();
      this.taste(`Maus${e.button}`, false, e.timeStamp);
    });
    // Strg+W lässt sich im Fenster nicht abfangen. Mitten im Spiel fragt der Browser dann wenigstens nach.
    an(window, 'beforeunload', (e) => {
      if (this.aktiv) e.preventDefault();
    });
    an(ziel, 'contextmenu', (e) => e.preventDefault());
    an(
      window,
      'wheel',
      (e) => {
        if (!this.aktiv) return;
        e.preventDefault();
        this.radRest += e.deltaMode === 0 ? e.deltaY / 100 : e.deltaY / 3;
        while (Math.abs(this.radRest) >= 0.99) {
          const code = this.radRest < 0 ? 'RadHoch' : 'RadRunter';
          this.radRest -= Math.sign(this.radRest);
          this.taste(code, true, e.timeStamp);
          this.taste(code, false, e.timeStamp + 0.01);
        }
      },
      { passive: false },
    );
    an(window, 'keydown', (e) => {
      if (!this.aktiv) return;
      // Browserkürzel wie Tab, Strg+D oder F-Tasten sollen im Spiel nichts auslösen. Neu laden und Vollbild bleiben möglich.
      if (!(e.code === 'F5' || e.code === 'F11' || e.code === 'F12' || e.code === 'Escape' || (e.ctrlKey && e.shiftKey) || e.metaKey)) e.preventDefault();
      if (!e.repeat) this.taste(e.code, true, e.timeStamp);
    });
    an(window, 'keyup', (e) => this.taste(e.code, false, e.timeStamp));
    an(window, 'blur', () => this.lasseAllesLos());
  }

  raeumeAuf(): void {
    for (const f of this.abmelden) f();
  }

  private lerneTasten(): void {
    this.nachTaste = new Map();
    const t = einstellungen.value.tasten;
    for (const a of AKTIONEN) {
      for (const code of t[a]) {
        const l = this.nachTaste.get(code);
        if (l === undefined) this.nachTaste.set(code, [a]);
        else l.push(a);
      }
    }
  }

  setzeBlick(gier: number, neigung: number): void {
    this.gier = gier;
    this.neigung = neigung;
    this.letzter = { gier, neigung };
    this.blick.length = 0;
  }

  private maus(e: PointerEvent): void {
    if (!this.aktiv) return;
    // Je Bild kommt ein Ereignis mit allen Messungen darin. Einzeln gezählt stimmt die Summe in jedem Browser,
    // und jeder Schuss kennt den Blick zu seinem genauen Zeitpunkt.
    const teile = e.getCoalescedEvents?.() ?? [];
    const brauchbar = teile.some((p) => p.movementX !== 0 || p.movementY !== 0);
    // Ohne Rohdaten setzt Chrome den unsichtbaren Zeiger manchmal in die Fenstermitte zurück. Solche Sprünge zählen nicht.
    const grenze = this.roh ? Infinity : brauchbar ? 0.25 : 0.75;
    for (const p of brauchbar ? teile : [e]) {
      if (Math.abs(p.movementX) > innerWidth * grenze || Math.abs(p.movementY) > innerHeight * grenze) continue;
      this.drehe(p.movementX, p.movementY, p.timeStamp);
    }
  }

  private drehe(dx: number, dy: number, zeit: number): void {
    if (this.rad !== null) {
      // Weiter als bis zum Rand wandert der Zeiger nicht, damit jede Umkehr sofort wirkt.
      const x = this.rad.x + dx;
      const y = this.rad.y + dy;
      const l = Math.max(1, Math.hypot(x, y) / RAD_RAND);
      this.rad = { x: x / l, y: y / l };
      this.beiRad(this.rad.x, this.rad.y);
      return;
    }
    const s = einstellungen.peek();
    const f = s.empfindlichkeit * GRAD_JE_SCHRITT * RAD * this.zoomFaktor;
    this.gier -= dx * f;
    this.neigung = klemme(this.neigung - dy * f * (s.mausUmkehren ? -1 : 1), -MAX_NEIGUNG, MAX_NEIGUNG);
    if (this.gier > Math.PI) this.gier -= 2 * Math.PI;
    else if (this.gier < -Math.PI) this.gier += 2 * Math.PI;
    this.blick.push({ zeit, gier: this.gier, neigung: this.neigung });
    if (this.blick.length > 4000) this.blick.splice(0, 2000);
  }

  private taste(code: string, an: boolean, zeit: number): void {
    if (this.rad !== null && an && /^Digit[1-9]$/.test(code)) {
      this.beiRadZiffer(Number(code[5]));
      return;
    }
    const l = this.nachTaste.get(code);
    if (l === undefined) return;
    for (const a of l) this.loese(a, an, zeit);
  }

  private loese(a: Aktion, an: boolean, zeit: number): void {
    if (an ? !this.aktiv || this.gehalten.has(a) : !this.gehalten.has(a)) return;
    if (an) this.beiDruck(a);
    if (an) this.gehalten.add(a);
    else this.gehalten.delete(a);
    const bit = BITS[a];
    if (bit !== undefined) {
      const s = einstellungen.peek();
      let wert = an;
      if ((a === 'ducken' && s.duckenUmschalten) || (a === 'schleichen' && s.schleichenUmschalten)) {
        if (!an) return;
        wert = !this.wunsch(bit);
      }
      this.vorgaenge.push({ zeit, art: 'bit', bit, an: wert, gier: this.gier, neigung: this.neigung });
      return;
    }
    const platz = PLAETZE[a];
    const kapsel = KAPSELN[a];
    if (platz !== undefined) {
      if (an) this.vorgaenge.push({ zeit, art: 'platz', platz });
    } else if (kapsel !== undefined) {
      if (an) this.vorgaenge.push({ zeit, art: 'kapsel', kapsel });
    } else if (a === 'letzteWaffe') {
      if (an && this.figur !== null) this.vorgaenge.push({ zeit, art: 'platz', platz: this.figur.vorPlatz });
    } else if (a === 'waffeVor' || a === 'waffeZurueck') {
      if (an) this.blaettere(a === 'waffeVor' ? -1 : 1, zeit);
    } else this.beiAktion(a, an);
  }

  /** Letzter Stand eines Bits samt noch nicht verarbeiteter Vorgänge. */
  private wunsch(bit: number): boolean {
    for (let i = this.vorgaenge.length - 1; i >= 0; i--) {
      const v = this.vorgaenge[i]!;
      if (v.art === 'bit' && v.bit === bit) return v.an;
    }
    return (this.bits & bit) !== 0;
  }

  private blaettere(richtung: number, zeit: number): void {
    const s = this.figur;
    if (s === null) return;
    let platz = s.platz;
    for (let i = this.vorgaenge.length - 1; i >= 0; i--) {
      const v = this.vorgaenge[i]!;
      if (v.art === 'platz') {
        platz = v.platz;
        break;
      }
    }
    for (let i = 0; i < 5; i++) {
      platz = (platz + richtung + 5) % 5;
      if (platzBelegt(s, platz)) break;
    }
    this.vorgaenge.push({ zeit, art: 'platz', platz });
  }

  /** Beim Öffnen eines Menüs oder Verlassen des Fensters: Nichts darf hängen bleiben. */
  lasseAllesLos(): void {
    const zeit = performance.now();
    for (const a of [...this.gehalten]) this.loese(a, false, zeit);
    this.radRest = 0;
  }

  /** Gibt es einen Klick, den noch kein Befehl enthält? */
  get klickWartet(): boolean {
    return this.vorgaenge.some((v) => v.art === 'bit' && v.bit === T_FEUER && v.an);
  }

  haelt(a: Aktion): boolean {
    return this.gehalten.has(a);
  }

  baue(b: Befehl, beginn: number, dauer: number): void {
    const ende = beginn + dauer;
    let kurz = 0;
    let n = 0;
    for (const v of this.vorgaenge) {
      if (v.zeit > ende) break;
      n++;
      if (v.art === 'platz') b.platz = v.platz + 1;
      else if (v.art === 'kapsel') b.kapsel = v.kapsel + 1;
      else {
        if (v.an) {
          this.bits |= v.bit;
          kurz |= v.bit;
          if (v.bit === T_FEUER && !b.klick) {
            b.klick = true;
            b.klickAnteil = klemme((v.zeit - beginn) / dauer, 0, 1);
            b.klickGier = v.gier;
            b.klickNeigung = v.neigung;
          }
        } else this.bits &= ~v.bit;
      }
    }
    this.vorgaenge.splice(0, n);
    b.tasten = this.bits | kurz;

    let k = 0;
    while (k < this.blick.length && this.blick[k]!.zeit <= ende) k++;
    if (k > 0) {
      const l = this.blick[k - 1]!;
      this.letzter = { gier: l.gier, neigung: l.neigung };
      this.blick.splice(0, k);
    }
    b.gier = this.letzter.gier;
    b.neigung = this.letzter.neigung;
  }
}
