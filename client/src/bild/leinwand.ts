import { AgXToneMapping, PerspectiveCamera, RenderPipeline, Scene, SRGBColorSpace, Vector2, WebGPURenderer, type PassNode } from 'three/webgpu';
import { float, mix, pass, renderOutput, screenUV, uniform, vec3, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import type { V3 } from './schattierung.ts';

export interface BildWahl {
  webgl: boolean;
  /** Kantenglättung: 4 rechnet echte Zwischenpunkte, 0 glättet nur das fertige Bild. */
  proben: 0 | 4;
  ueberstrahlen: boolean;
  /** Bildpunkte je CSS-Punkt. */
  schaerfe: number;
  /** Glanzlichter, Fugen und gebrochene Kanten. */
  fein: boolean;
  /** Bildpunkte je Kachel der Oberflächenbilder. */
  stoffGroesse: 256 | 512 | 1024;
  /** Stufe der anisotropen Filterung. */
  stoffSchaerfe: number;
}

/**
 * Leinwand, Renderer und Nachbearbeitung. Welt und Waffe liegen in einer Szene, danach kommen Überstrahlen,
 * Farbabstimmung und Randeffekte.
 */
export class Leinwand {
  readonly renderer: WebGPURenderer;
  readonly szene = new Scene();
  readonly kamera = new PerspectiveCamera(59, 16 / 9, 0.05, 600);
  readonly canvas: HTMLCanvasElement;
  readonly wahl: BildWahl;
  private readonly kette: RenderPipeline;
  readonly durchgang: PassNode;
  private groesseNeu = true;
  private readonly waechter: ResizeObserver;

  /** Rand färbt sich bei Treffern. */
  readonly schmerz = uniform(0);
  /** Weißes Blenden 0..1. */
  readonly blendung = uniform(0);
  /** Farbe geht zurück, etwa nach dem Ausscheiden. */
  readonly entfaerbung = uniform(0);

  private constructor(canvas: HTMLCanvasElement, renderer: WebGPURenderer, wahl: BildWahl) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.wahl = wahl;
    this.kamera.rotation.order = 'YXZ';
    this.szene.add(this.kamera);

    this.durchgang = pass(this.szene, this.kamera, { samples: wahl.proben });
    const roh = this.durchgang.getTextureNode().rgb as unknown as V3;
    let farbe: V3 = roh;
    if (wahl.ueberstrahlen) farbe = farbe.add(bloom(vec4(roh, 1), 0.42, 0.55, 0.9).rgb) as V3;

    const rand = screenUV.sub(0.5).length().smoothstep(0.38, 0.95);
    farbe = farbe.mul(float(1).sub(rand.mul(0.28))) as V3;
    farbe = mix(farbe, vec3(0.9, 0.16, 0.05), rand.mul(this.schmerz).mul(0.55)) as V3;
    const grau = farbe.dot(vec3(0.2126, 0.7152, 0.0722));
    farbe = mix(farbe, vec3(grau).mul(vec3(0.82, 0.95, 1.18)), this.entfaerbung) as V3;
    farbe = mix(farbe, vec3(6), this.blendung) as V3;

    this.kette = new RenderPipeline(renderer);
    if (wahl.proben === 0) {
      this.kette.outputColorTransform = false;
      this.kette.outputNode = fxaa(renderOutput(vec4(farbe, 1)));
    } else {
      this.kette.outputNode = vec4(farbe, 1);
    }
    this.waechter = new ResizeObserver(() => {
      this.groesseNeu = true;
    });
    this.waechter.observe(canvas);
  }

  static async erstelle(canvas: HTMLCanvasElement, wahl: BildWahl, beiVerlust: (grund: string) => void): Promise<Leinwand> {
    const renderer = new WebGPURenderer({
      canvas,
      forceWebGL: wahl.webgl,
      antialias: false,
      samples: 0,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    renderer.toneMapping = AgXToneMapping;
    renderer.toneMappingExposure = 1.9;
    renderer.outputColorSpace = SRGBColorSpace;
    // Der eingebaute Umgang merkt sich den Verlust, deshalb nur ergänzen.
    const eingebaut = renderer.onDeviceLost;
    renderer.onDeviceLost = (info) => {
      eingebaut.call(renderer, info);
      beiVerlust(info.message);
    };
    await renderer.init();
    return new Leinwand(canvas, renderer, wahl);
  }

  get istWebGPU(): boolean {
    return (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  }

  private readonly alt = new Vector2();

  /** Im selben Bild anpassen, in dem gezeichnet wird: Eine frisch vergrößerte Leinwand ist leer. */
  passeGroesseAn(): boolean {
    if (!this.groesseNeu) return false;
    this.groesseNeu = false;
    const b = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    this.renderer.getSize(this.alt);
    const schaerfe = this.wahl.schaerfe;
    if (this.alt.x !== b || this.alt.y !== h || this.renderer.getPixelRatio() !== schaerfe) {
      this.renderer.setPixelRatio(schaerfe);
      this.renderer.setSize(b, h, false);
    }
    this.kamera.aspect = b / h;
    this.kamera.updateProjectionMatrix();
    return true;
  }

  /**
   * Übersetzt alle Schattierer vor dem ersten Bild. Unsichtbares und leere Gruppen würden sonst übersprungen
   * und beim ersten Auftauchen ruckeln.
   */
  async waermeVor(): Promise<void> {
    const zurueck: (() => void)[] = [];
    this.szene.traverse((o) => {
      const { visible, frustumCulled } = o;
      const m = o as typeof o & { count?: number };
      const zahl = m.count;
      zurueck.push(() => {
        o.visible = visible;
        o.frustumCulled = frustumCulled;
        if (zahl === 0) m.count = 0;
      });
      o.visible = true;
      o.frustumCulled = false;
      if (zahl === 0) m.count = 1;
    });
    try {
      await this.durchgang.compileAsync(this.renderer);
      this.kette.render();
    } finally {
      for (const f of zurueck) f();
    }
  }

  zeichne(): void {
    this.kette.render();
  }

  raeumeAuf(): void {
    this.waechter.disconnect();
    this.kette.dispose();
    this.durchgang.dispose();
    this.renderer.dispose();
  }
}
