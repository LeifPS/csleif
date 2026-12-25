import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  Group,
  InstancedBufferAttribute,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  Quaternion,
  TorusGeometry,
  Vector2,
  Vector3,
  DoubleSide,
} from 'three/webgpu';
import {
  Fn,
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  cameraViewMatrix,
  exp,
  float,
  instancedBufferAttribute,
  int,
  max,
  mix,
  normalize,
  positionGeometry,
  positionWorld,
  smoothstep,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Karte, Lampe } from '../../../shared/karten/karte.ts';
import { mitDunst, weltWerte } from './kartenbild.ts';
import { lampenFarbe, lampenOrt } from './lichtanlage.ts';
import type { F, V2, V3, V4 } from './schattierung.ts';

/** Sammelt Teile eines Gehäuses: Farbe des Materials oder Leuchtkraft je Teil. */
class Koerper {
  readonly ort: number[] = [];
  readonly normale: number[] = [];
  readonly farbe: number[] = [];
  readonly nr: number[] = [];
  readonly index: number[] = [];

  /** `leuchten` 0: Gehäuse in `farbe`. Größer 0: Glühkörper in Lampenfarbe. */
  dazu(g: BufferGeometry, m: Matrix4, farbe: readonly [number, number, number], leuchten: number, nr: number): void {
    const h = g.clone().applyMatrix4(m);
    const p = h.getAttribute('position');
    const n = h.getAttribute('normal');
    const ab = this.ort.length / 3;
    for (let i = 0; i < p.count; i++) {
      this.ort.push(p.getX(i), p.getY(i), p.getZ(i));
      this.normale.push(n.getX(i), n.getY(i), n.getZ(i));
      this.farbe.push(...farbe, leuchten);
      this.nr.push(nr);
    }
    const ix = h.getIndex();
    if (ix !== null) for (let i = 0; i < ix.count; i++) this.index.push(ab + ix.getX(i));
    else for (let i = 0; i < p.count; i++) this.index.push(ab + i);
    h.dispose();
  }
}

const GRAPHIT = [0.02, 0.024, 0.03] as const;
const STAHL = [0.09, 0.11, 0.14] as const;
const KERAMIK = [0.55, 0.52, 0.45] as const;

/** Baut die Leuchte so, dass ihr leuchtender Teil an `lampe.pos` sitzt. */
function baueLeuchte(k: Koerper, l: Lampe): void {
  const ort = new Vector3(...l.pos);
  const achse = new Vector3(...l.achse);
  const eins = new Matrix4();
  const setze = (g: BufferGeometry, m: Matrix4, f: readonly [number, number, number], leuchten: number): void => k.dazu(g, m, f, leuchten, l.nr);
  // Lokales Koordinatensystem: -Y ist die Leuchtrichtung.
  const richtung = new Vector3(...l.richtung).normalize();
  const dreh = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), richtung);
  const lokal = (x: number, y: number, z: number): Matrix4 => new Matrix4().compose(ort, dreh, new Vector3(1, 1, 1)).multiply(eins.clone().makeTranslation(x, y, z));

  if (l.art === 'roehre' || l.art === 'neon') {
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), achse);
    const stab = new CylinderGeometry(0.022, 0.022, l.laenge, 10, 1);
    setze(stab, new Matrix4().compose(ort, q, new Vector3(1, 1, 1)), KERAMIK, 1);
    if (l.art === 'neon') return;
    const hinten = richtung.clone().negate();
    // Gehäuse hinter der Röhre, an beiden Enden keramische Fassungen
    const quer = new Vector3().crossVectors(achse, richtung);
    const rahmen = new Matrix4().makeBasis(achse, hinten, quer.clone().negate());
    const kasten = (lang: number, hoch: number, breit: number, a: number, h: number, f: readonly [number, number, number]): void => {
      const m = rahmen.clone().setPosition(ort.clone().addScaledVector(achse, a).addScaledVector(hinten, h));
      setze(new BoxGeometry(lang, hoch, breit), m, f, 0);
    };
    kasten(l.laenge + 0.16, 0.05, 0.16, 0, 0.075, STAHL);
    kasten(l.laenge + 0.08, 0.06, 0.07, 0, 0.125, GRAPHIT);
    for (const s of [-1, 1]) kasten(0.05, 0.1, 0.07, s * (l.laenge / 2 + 0.03), 0.02, KERAMIK);
    for (const s of [-1, 1]) kasten(0.03, 0.5, 0.03, s * l.laenge * 0.32, 0.38, GRAPHIT);
    return;
  }

  if (l.art === 'haengelampe') {
    // Glocke als Drehkörper, innen hell
    const profil = [
      [0.06, 0.34],
      [0.075, 0.24],
      [0.12, 0.2],
      [0.2, 0.13],
      [0.27, 0.03],
      [0.285, -0.03],
      [0.275, -0.03],
      [0.255, 0.03],
      [0.18, 0.12],
      [0.1, 0.17],
    ].map(([r, y]) => new Vector2(r!, y!));
    setze(new LatheGeometry(profil, 22), lokal(0, 0.02, 0), STAHL, 0);
    setze(new CylinderGeometry(0.09, 0.05, 0.1, 14), lokal(0, 0.03, 0), KERAMIK, 1);
    // Isolator und Aufhängung
    for (let i = 0; i < 3; i++) setze(new TorusGeometry(0.055 - i * 0.006, 0.016, 6, 14).rotateX(Math.PI / 2), lokal(0, 0.38 + i * 0.042, 0), KERAMIK, 0);
    setze(new CylinderGeometry(0.014, 0.014, 0.55, 6), lokal(0, 0.7, 0), GRAPHIT, 0);
    return;
  }

  if (l.art === 'strahler' || l.art === 'wandlampe' || l.art === 'mast') {
    const b = l.art === 'mast' ? 0.32 : 0.2;
    setze(new BoxGeometry(b * 1.7, 0.1, b), lokal(0, 0.07, 0), GRAPHIT, 0);
    setze(new BoxGeometry(b * 1.55, 0.02, b * 0.82), lokal(0, 0.015, 0), KERAMIK, 1);
    for (let i = -2; i <= 2; i++) setze(new BoxGeometry(0.02, 0.06, b * 0.9), lokal(i * b * 0.32, 0.15, 0), STAHL, 0);
    if (l.art === 'strahler') setze(new CylinderGeometry(0.018, 0.018, 0.3, 6), lokal(0, 0.32, 0), GRAPHIT, 0);
    return;
  }

  // Signalleuchte: Kuppel im Käfig
  setze(new CylinderGeometry(0.05, 0.05, 0.1, 12), lokal(0, 0, 0), KERAMIK, 1);
  setze(new CylinderGeometry(0.075, 0.085, 0.05, 12), lokal(0, 0.07, 0), GRAPHIT, 0);
  for (const s of [-0.03, 0.03]) setze(new TorusGeometry(0.062, 0.006, 5, 14).rotateX(Math.PI / 2), lokal(0, s, 0), STAHL, 0);
}

/** Leuchten mit Gehäuse, ihr Schein in der Luft und die Lichtkegel darunter. */
export class LampenBild {
  readonly gruppe = new Group();
  private readonly weg: { dispose(): void }[] = [];

  constructor(karte: Karte, wahl: { kegel: boolean }) {
    this.baueGehaeuse(karte.lampen);
    this.baueSchein(karte.lampen);
    if (wahl.kegel) this.baueKegel(karte.lampen);
  }

  private baueGehaeuse(lampen: readonly Lampe[]): void {
    const k = new Koerper();
    for (const l of lampen) baueLeuchte(k, l);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(k.ort), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(k.normale), 3));
    g.setAttribute('stoff', new BufferAttribute(new Float32Array(k.farbe), 4));
    g.setAttribute('lampe', new BufferAttribute(new Float32Array(k.nr), 1));
    g.setIndex(k.index);
    const m = new MeshBasicNodeMaterial({ side: DoubleSide });
    m.name = 'leuchten';
    m.fog = false;
    m.colorNode = Fn(() => {
      const stoff = varying(attribute<'vec4'>('stoff', 'vec4'));
      const nr = int(varying(attribute<'float'>('lampe', 'float')).setInterpolation('flat', 'either').add(0.5));
      const licht = lampenFarbe.element(nr) as unknown as V4;
      const n = normalize(varying(attribute<'vec3'>('normal', 'vec3')));
      const v = normalize(cameraPosition.sub(positionWorld));
      const kante = float(1).sub(n.dot(v).abs()).pow(3);
      // Das Gehäuse streut etwas vom eigenen Licht zurück, sonst hinge ein schwarzes Loch um die Lampe.
      const streu = licht.rgb.mul(n.y.mul(-0.5).add(0.55)).mul(0.6).add(weltWerte.mondFarbe.mul(0.12));
      const gehaeuse = stoff.rgb.mul(streu).mul(float(1).add(kante.mul(2)));
      // Glühkörper: im Kern fast weiß, zum Rand hin in Lampenfarbe
      const kern = n.dot(v).abs().pow(2);
      const hell = max(licht.r, max(licht.g, licht.b));
      const glut = mix(licht.rgb.mul(3), vec3(hell).mul(vec3(5, 4.6, 4)), kern.mul(0.55));
      return vec4(mitDunst(mix(gehaeuse, glut.add(0.01), stoff.a), positionWorld), 1);
    })();
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    this.gruppe.add(mesh);
    this.weg.push(g, m);
  }

  /** Weicher Lichthof um jede Leuchte, immer zur Kamera gedreht. */
  private baueSchein(lampen: readonly Lampe[]): void {
    const g = new PlaneGeometry(2, 2);
    const daten = new Float32Array(lampen.length * 4);
    const achse = new Float32Array(lampen.length * 4);
    lampen.forEach((l, i) => {
      const gross = l.art === 'signal' ? 0.35 : l.art === 'neon' ? 0.3 : 0.75 + Math.sqrt(l.staerke) * 0.06;
      daten.set([l.pos[0] + l.richtung[0] * 0.05, l.pos[1] + l.richtung[1] * 0.05, l.pos[2] + l.richtung[2] * 0.05, gross], i * 4);
      achse.set([l.achse[0] * l.laenge * 0.5, l.achse[1] * l.laenge * 0.5, l.achse[2] * l.laenge * 0.5, l.nr], i * 4);
    });
    const ort = instancedBufferAttribute<'vec4'>(new InstancedBufferAttribute(daten, 4), 'vec4');
    const lang = instancedBufferAttribute<'vec4'>(new InstancedBufferAttribute(achse, 4), 'vec4');
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    m.name = 'schein';
    m.fog = false;
    // Beide Enden der Leuchtstrecke im Bild. Zeigt eine Röhre in die Tiefe, weicht ihre Richtung im Bild von der im Raum ab.
    const mitte = cameraViewMatrix.mul(vec4(ort.xyz, 1)).xyz as unknown as V3;
    const tiefe = max(mitte.z.negate(), 0.05);
    const ende = (vorzeichen: number): V2 => {
      const e = cameraViewMatrix.mul(vec4(ort.xyz.add(lang.xyz.mul(vorzeichen)), 1)) as unknown as V4;
      return e.xy.div(max(e.z.negate(), 0.3)).mul(tiefe) as unknown as V2;
    };
    const strecke = ende(1).sub(ende(-1)).mul(0.5);
    m.vertexNode = Fn(() => {
      const a = strecke.toVar();
      const halb = a.length();
      const hin = halb.greaterThan(0.001).select(a.div(max(halb, 0.001)), vec2(1, 0));
      const quer = vec2(hin.y.negate(), hin.x);
      const eck = positionGeometry.xy;
      const flach = hin.mul(eck.x.mul(ort.w.add(halb))).add(quer.mul(eck.y.mul(ort.w)));
      const ort2 = ende(1).add(ende(-1)).mul(0.5).add(flach);
      // Ein Stück zur Kamera hin, ohne die Größe im Bild zu ändern: Sonst schneidet der nächste Träger eine harte Kante hinein.
      const vor = max(tiefe.sub(ort.w.mul(0.7)), tiefe.mul(0.5)).div(tiefe);
      return cameraProjectionMatrix.mul(vec4(vec3(ort2, mitte.z).mul(vor), 1));
    })();
    m.colorNode = Fn(() => {
      const licht = varying(lampenFarbe.element(int(lang.w.add(0.5))) as unknown as V4);
      const gross = varying(ort.w);
      const halb = varying(strecke.length());
      const p = uv().mul(2).sub(1);
      // Abstand zur Leuchtstrecke in Vielfachen des Scheinradius
      const x = max(p.x.abs().mul(gross.add(halb)).sub(halb), 0).div(gross);
      const r = vec2(x, p.y).length();
      const kern = exp(r.mul(r).mul(-14)).mul(0.42);
      const hof = float(1).sub(r).max(0).pow(3).mul(0.075);
      return vec4(licht.rgb.mul(kern.add(hof)), 1);
    })();
    const mesh = new Mesh(g, m);
    mesh.count = lampen.length;
    mesh.frustumCulled = false;
    mesh.renderOrder = 8;
    this.gruppe.add(mesh);
    this.weg.push(g, m);
  }

  /** Staubige Luft unter gerichteten Lampen: ein sehr schwacher Kegel, der von der Seite kaum auffällt. */
  private baueKegel(lampen: readonly Lampe[]): void {
    const mit = lampen.filter((l) => l.kegelAussen < 90);
    if (mit.length === 0) return;
    const teile = new Koerper();
    for (const l of mit) {
      const lang = Math.min(4.2, l.reichweite * 0.4);
      const weit = Math.tan((Math.min(62, l.kegelInnen) * Math.PI) / 180) * lang * 0.55;
      const g = new CylinderGeometry(0.2, weit, lang, 28, 1, true);
      const dreh = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), new Vector3(...l.richtung).normalize());
      const m = new Matrix4().compose(new Vector3(...l.pos), dreh, new Vector3(1, 1, 1)).multiply(new Matrix4().makeTranslation(0, -lang / 2, 0));
      const ab = teile.ort.length / 3;
      teile.dazu(g, m, [0, 0, 0], 0, l.nr);
      const y = g.getAttribute('position');
      // Im ersten Farbkanal steht, wie weit man den Kegel hinab ist.
      for (let i = 0; i < y.count; i++) {
        teile.farbe[(ab + i) * 4] = 0.5 - y.getY(i) / lang;
        for (let k = 0; k < 3; k++) teile.normale[(ab + i) * 3 + k] = l.richtung[k]!;
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(teile.ort), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(teile.normale), 3));
    g.setAttribute('stoff', new BufferAttribute(new Float32Array(teile.farbe), 4));
    g.setAttribute('lampe', new BufferAttribute(new Float32Array(teile.nr), 1));
    g.setIndex(teile.index);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, forceSinglePass: true });
    m.name = 'kegel';
    m.fog = false;
    m.colorNode = Fn(() => {
      const nr = int(varying(attribute<'float'>('lampe', 'float')).setInterpolation('flat', 'either').add(0.5));
      const hinab = varying(attribute<'vec4'>('stoff', 'vec4')).x as unknown as F;
      const licht = (lampenFarbe.element(nr) as unknown as V4).rgb as unknown as V3;
      // Senkrecht zur Lampenachse, je Bildpunkt gerechnet: Aus den Ecken gemischt sähe man die Kanten des Kegels.
      const achse = varying(attribute<'vec3'>('normal', 'vec3')).setInterpolation('flat', 'either') as unknown as V3;
      const ab = positionWorld.sub((lampenOrt.element(nr) as unknown as V4).xyz);
      const n = normalize(ab.sub(achse.mul(ab.dot(achse))));
      const v = cameraPosition.sub(positionWorld);
      const nah = smoothstep(0.5, 3, v.length());
      const flaeche = n.dot(normalize(v)).abs().pow(2.2);
      const verlauf = float(1).sub(hinab).max(0).pow(1.8);
      return vec4(licht.mul(flaeche.mul(verlauf).mul(nah).mul(0.05)), 1);
    })();
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 7;
    this.gruppe.add(mesh);
    this.weg.push(g, m);
  }

  raeumeAuf(): void {
    for (const x of this.weg) x.dispose();
    this.gruppe.removeFromParent();
  }
}
