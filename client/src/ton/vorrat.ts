import type { KlangNachricht } from './arbeiter.ts';

/** Alle gerechneten Klänge. Was noch fehlt, kommt als null zurück und bleibt damit stumm. */
export class Vorrat {
  bereit = false;
  private readonly einzeln = new Map<string, AudioBuffer>();
  /** Klänge mit Varianten unter ihrem Stamm: "schritt/kies" führt zu fünf Schritten. */
  private readonly reihen = new Map<string, AudioBuffer[]>();
  private readonly zuletzt = new Map<string, number>();
  private laden: Promise<void> | null = null;
  private readonly horcher = new Set<(anteil: number) => void>();
  private anteil = 0;

  lade(fortschritt?: (anteil: number) => void): Promise<void> {
    if (fortschritt !== undefined) {
      if (this.anteil > 0) fortschritt(this.anteil);
      this.horcher.add(fortschritt);
    }
    this.laden ??= new Promise((fertig) => {
      let arbeiter: Worker;
      try {
        arbeiter = new Worker(new URL('./arbeiter.ts', import.meta.url), { type: 'module' });
      } catch {
        fertig();
        return;
      }
      arbeiter.onmessage = (e: MessageEvent<KlangNachricht>) => {
        this.nimm(e.data);
        if (e.data.anteil < 1) return;
        this.bereit = true;
        this.horcher.clear();
        fertig();
      };
      // Ohne Klänge läuft das Spiel stumm weiter.
      arbeiter.onerror = () => {
        arbeiter.terminate();
        fertig();
      };
    });
    return this.laden;
  }

  private nimm(n: KlangNachricht): void {
    for (const k of n.klaenge) {
      const puffer = new AudioBuffer({ length: k.kanaele[0]!.length, numberOfChannels: k.kanaele.length, sampleRate: k.rate });
      k.kanaele.forEach((d, i) => puffer.copyToChannel(d, i));
      this.einzeln.set(k.kennung, puffer);
      const stamm = /^(.*)\/\d+$/.exec(k.kennung)?.[1];
      if (stamm === undefined) continue;
      const reihe = this.reihen.get(stamm);
      if (reihe === undefined) this.reihen.set(stamm, [puffer]);
      else reihe.push(puffer);
    }
    this.anteil = n.anteil;
    for (const h of this.horcher) h(n.anteil);
  }

  hole(kennung: string): AudioBuffer | null {
    return this.einzeln.get(kennung) ?? null;
  }

  /** Eine Variante, nie zweimal hintereinander dieselbe. Gibt es keine Varianten, den Klang selbst. */
  variante(stamm: string): AudioBuffer | null {
    const reihe = this.reihen.get(stamm);
    if (reihe === undefined) return this.hole(stamm);
    let i = Math.floor(Math.random() * reihe.length);
    if (i === this.zuletzt.get(stamm)) i = (i + 1) % reihe.length;
    this.zuletzt.set(stamm, i);
    return reihe[i]!;
  }
}
