import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  Mesh,
  MeshBasicNodeMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
} from 'three/webgpu';
import { Fn, If, attribute, cameraPosition, cos, cross, float, max, mx_noise_float, normalize, positionGeometry, sin, smoothstep, uv, varying, vec2, vec3, vec4, cameraWorldMatrix } from 'three/tsl';
import type { F, V3, V4 } from './schattierung.ts';

const MAX = 1400;

/** Formen der Teilchen. */
export const FORM_PUNKT = 0;
export const FORM_STREIF = 1;
export const FORM_RAUCH = 2;
export const FORM_FEUER = 3;
export const FORM_RING = 4;

interface Teilchen {
  form: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Abbremsen je Sekunde und Schwerkraft in m/s². */
  brems: number;
  fall: number;
  /** Höhe, an der das Teilchen abprallt. */
  boden: number;
  alter: number;
  dauer: number;
  gross: number;
  grossEnde: number;
  /** Streifen: Länge in m, sonst Drehung im Bogenmaß. */
  lang: number;
  dreh: number;
  r: number;
  g: number;
  b: number;
  /** Deckkraft, 0 leuchtet nur. */
  deck: number;
  phase: number;
  /** Restweg für Leuchtspuren, danach endet das Teilchen. */
  weg: number;
}

/**
 * Alle Funken, Rauchwölkchen, Mündungsfeuer und Leuchtspuren in einem einzigen Zeichenaufruf.
 * Reine Anzeige: Der Zufall hier hat keinen Einfluss auf das Spiel.
 */
export class TeilchenBild {
  readonly mesh: Mesh;
  private readonly liste: Teilchen[] = [];
  private zahl = 0;
  private readonly ort: InstancedBufferAttribute;
  private readonly streck: InstancedBufferAttribute;
  private readonly farbe: InstancedBufferAttribute;
  private readonly art: InstancedBufferAttribute;

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const feld = (n: number, name: string): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(MAX * n), n);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.ort = feld(4, 'tOrt');
    this.streck = feld(4, 'tStreck');
    this.farbe = feld(4, 'tFarbe');
    this.art = feld(2, 'tArt');

    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    m.name = 'teilchen';
    m.fog = false;
    m.positionNode = Fn(() => {
      const ort = attribute<'vec4'>('tOrt', 'vec4');
      const s = attribute<'vec4'>('tStreck', 'vec4');
      const e = positionGeometry.xy;
      const aus = vec3(0).toVar();
      const lang = s.xyz.length();
      If(lang.greaterThan(0.0001), () => {
        // Streifen: entlang der Bewegung gestreckt, quer immer zur Kamera
        const hin = s.xyz.div(lang);
        const quer = normalize(cross(hin, cameraPosition.sub(ort.xyz)).add(vec3(0, 1e-6, 0)));
        aus.assign(ort.xyz.add(s.xyz.mul(e.y.mul(0.5))).add(quer.mul(e.x.mul(ort.w))));
      }).Else(() => {
        const c = cos(s.w);
        const d = sin(s.w);
        const p = vec2(e.x.mul(c).sub(e.y.mul(d)), e.x.mul(d).add(e.y.mul(c))).mul(ort.w);
        aus.assign(ort.xyz.add((cameraWorldMatrix.mul(vec4(p, 0, 0)) as unknown as V4).xyz));
      });
      return aus;
    })();
    m.colorNode = Fn(() => {
      const farbe = varying(attribute<'vec4'>('tFarbe', 'vec4'));
      const art = varying(attribute<'vec2'>('tArt', 'vec2'));
      const form = art.x;
      const p = uv().mul(2).sub(1).toVar();
      const r = p.length();
      const dicht = float(0).toVar();
      const kern = float(0).toVar();
      If(form.lessThan(0.5), () => {
        dicht.assign(float(1).sub(r).max(0).pow(2));
        kern.assign(float(1).sub(r.mul(2.2)).max(0));
      })
        .ElseIf(form.lessThan(1.5), () => {
          // vorn spitz und hell, nach hinten auslaufend
          const l = uv().y;
          dicht.assign(float(1).sub(p.x.abs()).max(0).pow(1.5).mul(l.pow(1.6)).mul(smoothstep(1, 0.92, l)));
          kern.assign(float(1).sub(p.x.abs().mul(2.5)).max(0).mul(l.pow(3)));
        })
        .ElseIf(form.lessThan(2.5), () => {
          const n = mx_noise_float(vec3(p.mul(1.7), art.y.mul(9))).mul(0.5).add(0.5);
          dicht.assign(smoothstep(0, 0.75, float(1).sub(r).sub(n.mul(0.45))));
        })
        .ElseIf(form.lessThan(3.5), () => {
          // Mündungsfeuer: gezackter Stern, bei jedem Schuss anders
          const w = p.y.atan(p.x);
          const zacken = sin(w.mul(5).add(art.y.mul(40))).mul(0.5).add(0.5).pow(2).mul(0.5).add(sin(w.mul(3).sub(art.y.mul(17))).mul(0.5).add(0.5).mul(0.35));
          const rand = zacken.mul(0.6).add(0.32);
          dicht.assign(smoothstep(0, 1, float(1).sub(r.div(rand))).pow(1.4));
          kern.assign(float(1).sub(r.mul(3.4)).max(0).pow(0.7));
        })
        .Else(() => {
          dicht.assign(float(1).sub(r.sub(0.8).abs().mul(6)).max(0).pow(1.5));
        });
      const hell = max(farbe.r, max(farbe.g, farbe.b)) as F;
      const rgb = farbe.rgb.add(vec3(hell).sub(farbe.rgb).mul(kern.mul(0.75))) as V3;
      const deck = dicht.mul(farbe.a);
      return vec4(rgb.mul(dicht), deck);
    })();
    this.mesh = new Mesh(g, m);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    for (let i = 0; i < MAX; i++) {
      this.liste.push({ form: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, brems: 0, fall: 0, boden: -1e9, alter: 0, dauer: 1, gross: 0, grossEnde: 0, lang: 0, dreh: 0, r: 0, g: 0, b: 0, deck: 0, phase: 0, weg: 1e9 });
    }
  }

  neu(werte: Partial<Teilchen> & Pick<Teilchen, 'form' | 'x' | 'y' | 'z' | 'dauer' | 'gross'>): void {
    // Voll: das älteste überschreiben, denn das fällt am wenigsten auf.
    let t: Teilchen;
    if (this.zahl < MAX) t = this.liste[this.zahl++]!;
    else {
      let alt = 0;
      for (let i = 1; i < MAX; i += 7) if (this.liste[i]!.alter / this.liste[i]!.dauer > this.liste[alt]!.alter / this.liste[alt]!.dauer) alt = i;
      t = this.liste[alt]!;
    }
    Object.assign(t, GRUND, { grossEnde: werte.gross, phase: Math.random(), dreh: Math.random() * 6.283 }, werte);
  }

  leere(): void {
    this.zahl = 0;
  }

  /** Bewegt alles um `dt` Sekunden weiter und schreibt die Felder für die Grafikkarte. */
  schritt(dt: number): void {
    const o = this.ort.array as Float32Array;
    const s = this.streck.array as Float32Array;
    const f = this.farbe.array as Float32Array;
    const a = this.art.array as Float32Array;
    for (let i = 0; i < this.zahl; i++) {
      const t = this.liste[i]!;
      t.alter += dt;
      const tempo = Math.hypot(t.vx, t.vy, t.vz);
      if (t.weg < 1e8) t.weg -= tempo * dt;
      if (t.alter >= t.dauer || t.weg <= 0) {
        this.zahl--;
        this.liste[i] = this.liste[this.zahl]!;
        this.liste[this.zahl] = t;
        i--;
        continue;
      }
      const br = Math.exp(-t.brems * dt);
      t.vx *= br;
      t.vy = t.vy * br - t.fall * dt;
      t.vz *= br;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      t.z += t.vz * dt;
      if (t.y < t.boden && t.vy < 0) {
        t.y = t.boden;
        t.vy *= -0.35;
        t.vx *= 0.6;
        t.vz *= 0.6;
      }
      const p = t.alter / t.dauer;
      const weg = t.form === FORM_RAUCH ? Math.min(1, p * 8) * (1 - p) : t.form === FORM_STREIF && t.weg < 1e8 ? 1 : 1 - p * p;
      const j = i * 4;
      o[j] = t.x;
      o[j + 1] = t.y;
      o[j + 2] = t.z;
      o[j + 3] = t.gross + (t.grossEnde - t.gross) * p;
      if (t.form === FORM_STREIF) {
        const v = Math.max(1e-3, Math.hypot(t.vx, t.vy, t.vz));
        const l = Math.min(t.lang, t.weg < 1e8 ? t.weg + 0.5 : t.lang) / v;
        s[j] = t.vx * l;
        s[j + 1] = t.vy * l;
        s[j + 2] = t.vz * l;
      } else {
        s[j] = 0;
        s[j + 1] = 0;
        s[j + 2] = 0;
      }
      s[j + 3] = t.dreh;
      f[j] = t.r * weg;
      f[j + 1] = t.g * weg;
      f[j + 2] = t.b * weg;
      f[j + 3] = t.deck * weg;
      a[i * 2] = t.form;
      a[i * 2 + 1] = t.phase;
    }
    this.mesh.count = this.zahl;
    this.mesh.visible = this.zahl > 0;
    if (this.zahl === 0) return;
    for (const x of [this.ort, this.streck, this.farbe, this.art]) {
      x.clearUpdateRanges();
      x.addUpdateRange(0, this.zahl * x.itemSize);
      x.needsUpdate = true;
    }
  }

  raeumeAuf(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
    this.mesh.removeFromParent();
  }
}

const GRUND: Partial<Teilchen> = { vx: 0, vy: 0, vz: 0, brems: 0, fall: 0, boden: -1e9, alter: 0, lang: 0.1, r: 1, g: 1, b: 1, deck: 0, weg: 1e9 };
