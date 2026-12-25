/**
 * Alle beweglichen Modelle zeichnen mit einem gemeinsamen Schattierer: Figuren, Waffen in der Welt und die eigene
 * Waffe. Lagen und Licht stehen in zwei Feldern, jede Instanz kennt nur ihre Plätze darin. So kostet eine Figur
 * keinen eigenen Zeichenaufruf und kein eigenes Material.
 */
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, InstancedBufferAttribute, Mesh, MeshBasicNodeMaterial, PerspectiveCamera, WebGPUCoordinateSystem, type Node, type Vector4 } from 'three/webgpu';
import { Fn, Loop, attribute, buffer, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, dot, float, int, max, mix, normalize, renderGroup, uniform, varying, varyingProperty, vec3, vec4 } from 'three/tsl';
import type { Netz } from '../bild/netzpaket.ts';
import type { Punktlicht } from '../bild/lichtanlage.ts';
import { blitzLicht, mitDunst, weltWerte } from '../bild/kartenbild.ts';
import type { Leinwand } from '../bild/leinwand.ts';
import { glanz, umgebungsGlanz, type F, type V3, type V4 } from '../bild/schattierung.ts';
import { JE_TEIL, ZAHL_TEILE } from './haltungsbild.ts';

export const MAX_FIGUREN = 16;
export const MAX_DINGE = 30;
const MAX_WELTWAFFEN = MAX_FIGUREN + MAX_DINGE + 2;
const EGO_TEILE = 10;

/** Plätze im Feld der Lagen. */
export const LAGE_FIGUR = (i: number): number => i * ZAHL_TEILE;
export const LAGE_WAFFE = (i: number): number => MAX_FIGUREN * ZAHL_TEILE + i;
export const LAGE_EGO = MAX_FIGUREN * ZAHL_TEILE + MAX_WELTWAFFEN;
const LAGEN = LAGE_EGO + EGO_TEILE;

/** Plätze im Feld der Lichter. */
export const LICHT_FIGUR = (i: number): number => i;
export const LICHT_DING = (i: number): number => MAX_FIGUREN + i;
export const LICHT_EGO = MAX_FIGUREN + MAX_DINGE;
const LICHTER = LICHT_EGO + 1;
const JE_LICHT = 10;

/** Zeilenweise 3x4-Matrizen aller Teile. */
export const lagen = new Float32Array(LAGEN * JE_TEIL);
const lichter = new Float32Array(LICHTER * JE_LICHT * 4);

interface Feld {
  element(i: Node<'int'>): V4;
}
const lagenFeld = buffer(lagen, 'vec4', LAGEN * 3).setGroup(renderGroup) as unknown as Feld;
const lichterFeld = buffer(lichter, 'vec4', LICHTER * JE_LICHT).setGroup(renderGroup) as unknown as Feld;

export interface Leuchtzustand {
  /** Teamfarbe, linear. */
  farbe: readonly [number, number, number];
  /** Helligkeit der Leuchtstreifen, 1 = normal. */
  streifen: number;
  /** Stärke des Lichtsaums in Teamfarbe. */
  saum: number;
  /** So hell ist es für dieses Modell mindestens, auch im Dunkeln. */
  mindest: number;
  /** Kurzes Aufleuchten bei einem Treffer. */
  blitz: number;
}

/** Überträgt Licht und Leuchten auf einen Platz. */
export function setzeLicht(platz: number, l: Punktlicht, z: Leuchtzustand): void {
  let o = platz * JE_LICHT * 4;
  const v = (w: Vector4): void => {
    lichter[o++] = w.x;
    lichter[o++] = w.y;
    lichter[o++] = w.z;
    lichter[o++] = w.w;
  };
  for (let i = 0; i < 3; i++) {
    v(l.richtung[i]!);
    v(l.farbe[i]!);
  }
  v(l.oben);
  v(l.unten);
  lichter[o++] = z.farbe[0];
  lichter[o++] = z.farbe[1];
  lichter[o++] = z.farbe[2];
  lichter[o++] = z.streifen;
  lichter[o++] = z.saum;
  lichter[o++] = z.mindest;
  lichter[o++] = z.blitz;
  lichter[o++] = 0;
}

const vNormal = varyingProperty('vec3', 'modellNormale') as unknown as V3;
const vOrt = varyingProperty('vec3', 'modellOrt') as unknown as V3;

/** Lage des Teils lesen und Ort und Normale drehen. */
const gestellt = (): { ort: V3; normale: V3 } => {
  const platz = attribute<'uvec2'>('platz', 'uvec2');
  const teil = attribute<'uvec4'>('teil', 'uvec4');
  const o = int(platz.x).add(int(teil.x)).mul(3).toVar();
  const r0 = lagenFeld.element(o).toVar();
  const r1 = lagenFeld.element(o.add(1)).toVar();
  const r2 = lagenFeld.element(o.add(2)).toVar();
  const p = vec4(attribute<'vec3'>('position', 'vec3'), 1);
  const n = attribute<'vec4'>('normal', 'vec4').xyz;
  return { ort: vec3(dot(r0, p), dot(r1, p), dot(r2, p)) as V3, normale: vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n)) as V3 };
};

function farbKnoten(ego: boolean): Node<'vec4'> {
  return Fn(() => {
    const platz = varying(attribute<'uvec2'>('platz', 'uvec2')).setInterpolation('flat', 'either') as unknown as Node<'uvec2'>;
    const basis = int(platz.y).mul(JE_LICHT).toVar();
    const lies = (i: number): V4 => lichterFeld.element(basis.add(i));
    const roh = varying(attribute<'vec4'>('farbe', 'vec4')) as V4;
    const stoff = (varying(attribute<'vec4'>('stoff', 'vec4')) as V4).toVar();
    const team = lies(8).toVar();
    const zustand = lies(9).toVar();
    const n = normalize(vNormal).toVar();
    const v = normalize(cameraPosition.sub(vOrt)).toVar();

    const farbe = mix(roh.rgb.pow(vec3(2.2)), team.rgb, stoff.z).toVar();
    const rau = max(stoff.x, 0.08).toVar();
    const metall = stoff.y;
    const frei = stoff.w.toVar();
    const f0 = mix(vec3(0.04), farbe, metall).toVar();
    const a = max(rau.mul(rau), 0.03).toVar();

    const diffus = vec3(0).toVar();
    const spiegel = vec3(0).toVar();
    Loop({ start: int(0), end: int(3), type: 'int', condition: '<' }, ({ i }) => {
      const nr = i as unknown as Node<'int'>;
      const l = lichterFeld.element(basis.add(nr.mul(2))).xyz.toVar() as V3;
      const c = lichterFeld.element(basis.add(nr.mul(2)).add(1)).xyz.toVar() as V3;
      // Der Schatten setzt weich ein, sonst wirken runde Teile wie abgeschnitten.
      const nl = dot(n, l).mul(0.95).add(0.05).saturate();
      diffus.addAssign(c.mul(nl));
      spiegel.addAssign(c.mul(glanz(n, v, l, a, f0)));
    });
    diffus.mulAssign(mix(0.55, 1, frei));
    const umgebung = mix(lies(7).xyz, lies(6).xyz, n.y.mul(0.5).add(0.5)).mul(weltWerte.grundlicht).toVar();
    umgebung.assign(max(umgebung, vec3(0.8, 0.95, 1.2).mul(zustand.y).mul(n.y.mul(0.3).add(0.7))));
    diffus.addAssign(umgebung.mul(frei));
    diffus.addAssign(blitzLicht(vOrt, n).mul(ego ? 0.35 : 1));
    spiegel.addAssign(umgebung.mul(umgebungsGlanz(n, v, rau, f0)).mul(frei));

    const leuchten = roh.a.mul(mix(float(1.6), team.w.mul(2.4), stoff.z));
    const saum = float(1).sub(max(dot(n, v), 0)).pow(2.6).mul(zustand.x);
    const licht = farbe
      .mul(metall.oneMinus().mul(0.85).add(0.15))
      .mul(diffus)
      .add(spiegel)
      .mul(roh.a.oneMinus())
      .add(farbe.mul(leuchten))
      .add(team.rgb.mul(saum))
      .add(mix(team.rgb, vec3(1), 0.5).mul(zustand.z));
    if (ego) return vec4(licht, 1);
    // Dunst nur halb: Figuren sollen auch in der Ferne lesbar bleiben.
    return vec4(mix(licht, mitDunst(licht as V3, vOrt), 0.5), 1);
  })() as Node<'vec4'>;
}

/** Material für Figuren, Waffen und Dinge in der Welt. */
export function weltStoff(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.name = 'modell-welt';
  m.fog = false;
  m.vertexNode = Fn(() => {
    const { ort, normale } = gestellt();
    const p = ort.toVar();
    vNormal.assign(normale);
    vOrt.assign(p);
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1));
  })();
  m.colorNode = farbKnoten(false);
  return m;
}

/**
 * Die eigene Waffe liegt im Raum der Kamera und hat ein eigenes, festes Sichtfeld. Ihre Tiefe wird ganz nach vorn
 * gestaucht: So steckt sie nie in einer Wand.
 */
export class EgoStoff {
  readonly material = new MeshBasicNodeMaterial();
  private readonly kamera = new PerspectiveCamera(58, 1, 0.01, 10);
  private readonly projektion = uniform(this.kamera.projectionMatrix);
  private readonly leinwand: Leinwand;

  constructor(leinwand: Leinwand) {
    this.leinwand = leinwand;
    const m = this.material;
    m.name = 'modell-ego';
    m.fog = false;
    const nullBisEins = leinwand.renderer.coordinateSystem === WebGPUCoordinateSystem;
    m.vertexNode = Fn(() => {
      const { ort, normale } = gestellt();
      const p = ort.toVar();
      vNormal.assign(cameraWorldMatrix.mul(vec4(normale, 0)).xyz);
      vOrt.assign(cameraWorldMatrix.mul(vec4(p, 1)).xyz);
      const c = this.projektion.mul(vec4(p, 1)).toVar();
      const z: F = nullBisEins ? c.z.mul(0.05) : c.z.add(c.w).mul(0.05).sub(c.w);
      return vec4(c.xy, z, c.w);
    })();
    m.colorNode = farbKnoten(true);
  }

  stelle(): void {
    const seiten = this.leinwand.kamera.aspect;
    if (this.kamera.aspect === seiten && this.kamera.coordinateSystem === this.leinwand.renderer.coordinateSystem) return;
    this.kamera.aspect = seiten;
    this.kamera.coordinateSystem = this.leinwand.renderer.coordinateSystem;
    this.kamera.updateProjectionMatrix();
  }

  /** Um so viel liegt ein Punkt der Waffe in der Welt weiter außen, damit er auf dem Bildschirm gleich steht. */
  streckung(): number {
    return Math.tan((this.leinwand.kamera.fov * Math.PI) / 360) / Math.tan((this.kamera.fov * Math.PI) / 360);
  }
}

/** Ein Modell aus nummerierten Teilen, das mehrfach gezeichnet wird. */
export class Stapel {
  readonly mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  private readonly platz: InstancedBufferAttribute;
  private zahl = 0;

  /** `teile`: Netz und Nummer des Teils innerhalb der Lagen einer Instanz. */
  constructor(teile: readonly { netz: Netz; teil: number }[], hoechstens: number, material: MeshBasicNodeMaterial) {
    const ecken = teile.reduce((s, t) => s + t.netz.ort.length / 3, 0);
    const ort = new Float32Array(ecken * 3);
    const normale = new Int8Array(ecken * 4);
    const farbe = new Uint8Array(ecken * 4);
    const stoff = new Uint8Array(ecken * 4);
    const nummer = new Uint8Array(ecken * 4);
    const index = new Uint32Array(teile.reduce((s, t) => s + t.netz.index.length, 0));
    let e = 0;
    let i = 0;
    for (const { netz, teil } of teile) {
      ort.set(netz.ort, e * 3);
      farbe.set(netz.farbe, e * 4);
      stoff.set(netz.stoff, e * 4);
      const n = netz.ort.length / 3;
      for (let j = 0; j < n; j++) {
        for (let c = 0; c < 3; c++) normale[(e + j) * 4 + c] = Math.round(netz.normale[j * 3 + c]! * 127);
        nummer[(e + j) * 4] = teil;
      }
      for (const x of netz.index) index[i++] = x + e;
      e += n;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(ort, 3));
    g.setAttribute('normal', new BufferAttribute(normale, 4, true));
    g.setAttribute('farbe', new BufferAttribute(farbe, 4, true));
    g.setAttribute('stoff', new BufferAttribute(stoff, 4, true));
    g.setAttribute('teil', new BufferAttribute(nummer, 4));
    this.platz = new InstancedBufferAttribute(new Uint32Array(hoechstens * 2), 2);
    this.platz.setUsage(DynamicDrawUsage);
    g.setAttribute('platz', this.platz);
    g.setIndex(new BufferAttribute(index, 1));
    this.mesh = new Mesh(g, material);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }

  beginne(): void {
    this.zahl = 0;
  }

  /** Noch einmal zeichnen, mit den Lagen ab `lage` und dem Licht auf Platz `licht`. */
  nimm(lage: number, licht: number): void {
    const a = this.platz.array;
    if (this.zahl * 2 >= a.length) return;
    if (a[this.zahl * 2] !== lage || a[this.zahl * 2 + 1] !== licht) {
      a[this.zahl * 2] = lage;
      a[this.zahl * 2 + 1] = licht;
      this.platz.needsUpdate = true;
    }
    this.zahl++;
  }

  beende(): void {
    this.mesh.count = this.zahl;
    this.mesh.visible = this.zahl > 0;
  }

  raeumeAuf(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
  }
}
