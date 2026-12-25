/** Nach Escape lehnt Chrome neue Anfragen für 1250 ms ab. */
const ESC_PAUSE = 1250;

export type SperrFehler = 'geste' | 'pause' | 'gesperrt' | 'fehlt' | 'sonst';

/**
 * Fängt die Maus mit Rohdaten ohne Beschleunigung ein. Kann der Rechner das nicht, geht es mit den Daten des Systems weiter.
 */
export class Zeigersperre {
  /** true: Zählwerte der Maus ohne Beschleunigung. */
  roh = true;
  private readonly el: HTMLElement;
  private readonly beiWechsel: (gesperrt: boolean) => void;
  private rohMoeglich = true;
  private verlorenUm = -Infinity;
  private laeuft: Promise<SperrFehler | null> | null = null;
  private leise = false;
  private gemeldet = false;

  constructor(el: HTMLElement, beiWechsel: (gesperrt: boolean) => void) {
    this.el = el;
    this.beiWechsel = beiWechsel;
    document.addEventListener('pointerlockchange', () => {
      if (!this.gesperrt && !this.leise) this.verlorenUm = performance.now();
      this.melde();
    });
  }

  get gesperrt(): boolean {
    return document.pointerLockElement === this.el;
  }

  private melde(): void {
    if (this.leise || this.gesperrt === this.gemeldet) return;
    this.gemeldet = this.gesperrt;
    this.beiWechsel(this.gemeldet);
  }

  /** Nur aus einem Klick oder Tastendruck heraus rufen, nie aus Escape. Gibt null zurück, wenn es geklappt hat. */
  hole(): Promise<SperrFehler | null> {
    this.laeuft ??= this.versuche().finally(() => {
      this.laeuft = null;
    });
    return this.laeuft;
  }

  loese(): void {
    if (this.gesperrt) document.exitPointerLock();
  }

  /** Vollbild und Maus aus einem einzigen Klick. Das Vollbild löst in eingebetteten Seiten die Maus, deshalb wird sie danach erneut geholt. */
  async holeMitVollbild(): Promise<SperrFehler | null> {
    if (document.fullscreenElement !== null) return this.hole();
    this.leise = true;
    try {
      const f = await this.hole();
      if (f !== null) return f;
      await einmal('pointerlockchange', () => document.exitPointerLock());
      await einmal('fullscreenchange', () => document.documentElement.requestFullscreen({ navigationUI: 'hide' }));
      return await this.hole();
    } finally {
      this.leise = false;
      this.melde();
    }
  }

  private async versuche(): Promise<SperrFehler | null> {
    if (!('requestPointerLock' in this.el)) return 'fehlt';
    let gewartet = false;
    for (;;) {
      const roh = this.rohMoeglich;
      try {
        await this.rufe(roh);
        if (!this.gesperrt) return 'sonst';
        this.roh = roh;
        this.melde();
        return null;
      } catch (f) {
        const name = f instanceof DOMException ? f.name : '';
        if (roh && name === 'NotSupportedError') {
          this.rohMoeglich = false;
          continue;
        }
        const warte = ESC_PAUSE - (performance.now() - this.verlorenUm);
        if (name === 'SecurityError' && !gewartet && warte > -200) {
          gewartet = true;
          await new Promise((ja) => setTimeout(ja, Math.max(0, warte) + 60));
          continue;
        }
        if (name === 'NotAllowedError') return 'geste';
        if (name === 'SecurityError') return /sandbox/i.test((f as DOMException).message) ? 'gesperrt' : 'pause';
        return name === 'NotSupportedError' ? 'fehlt' : 'sonst';
      }
    }
  }

  private rufe(roh: boolean): Promise<void> {
    // Ältere Browser geben kein Promise zurück, sondern melden sich nur über Ereignisse.
    const ueberEreignis = new Promise<void>((ja, nein) => {
      const fertig = (e: Event): void => {
        document.removeEventListener('pointerlockchange', fertig);
        document.removeEventListener('pointerlockerror', fertig);
        if (e.type === 'pointerlockchange' && this.gesperrt) ja();
        else nein(new DOMException('pointerlockerror', 'UnknownError'));
      };
      document.addEventListener('pointerlockchange', fertig);
      document.addEventListener('pointerlockerror', fertig);
    });
    ueberEreignis.catch(() => undefined);
    const p = this.el.requestPointerLock(roh ? { unadjustedMovement: true } : undefined) as Promise<void> | undefined;
    return p instanceof Promise ? p : ueberEreignis;
  }
}

function einmal(ereignis: string, tu: () => void | Promise<void>): Promise<void> {
  return new Promise((ja) => {
    const frist = setTimeout(ja, 1500);
    const fertig = (): void => {
      clearTimeout(frist);
      ja();
    };
    document.addEventListener(ereignis, fertig, { once: true });
    // Wird das Vollbild verweigert, spielt man eben im Fenster.
    Promise.resolve(tu()).catch(fertig);
  });
}
