import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  FrontSide,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicNodeMaterial,
  RGBAFormat,
  UnsignedByteType,
  Vector3,
  Vector4,
  type Node,
} from 'three/webgpu';
import {
  Discard,
  Fn,
  If,
  Loop,
  attribute,
  cameraPosition,
  dot,
  exp,
  float,
  floor,
  fract,
  fwidth,
  int,
  max,
  min,
  mix,
  normalize,
  positionWorld,
  reflect,
  renderGroup,
  smoothstep,
  texture,
  uint,
  uniform,
  uniformArray,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Karte } from '../../../shared/karten/karte.ts';
import { GEWICHT_SKALA, REST_SKALA } from '../../../shared/karten/paket.ts';
import type { KartenPaket } from './kartenpaket.ts';
import { lampenAchse, lampenFarbe, lampenOrt } from './lichtanlage.ts';
import { glanz, umgebungsGlanz, type F, type V2, type V3, type V4 } from './schattierung.ts';
import type { StoffTafeln } from './stofflader.ts';

/** Vektor, dessen Bestandteile über eine Nummer gelesen werden. Die Typen von three kennen das nur bei Matrizen. */
interface Feld<T extends 'uint' | 'float'> {
  element(i: Node<'int'>): Node<T>;
}

/** Werte, die für alles in der Welt gleich sind. */
export const weltWerte = {
  mondFarbe: uniform(new Vector3()).setGroup(renderGroup),
  mondRichtung: uniform(new Vector3(0, 1, 0)).setGroup(renderGroup),
  dunstFarbe: uniform(new Vector3()).setGroup(renderGroup),
  /** Kehrwert der Weite, bei der der Dunst 63 % übernimmt. */
  dunstDichte: uniform(0.005).setGroup(renderGroup),
  /** Gesamthelligkeit des indirekten Lichts. Hebt dunkle Ecken an, ohne die Lichtinseln zu verändern. */
  grundlicht: uniform(1.6).setGroup(renderGroup),
};

const blitzOrte = [new Vector4(), new Vector4()];
const blitzFarben = [new Vector4(), new Vector4()];
/** Zwei kurze Lichter ohne Schatten für Mündungsfeuer und Entladungen. w: Kehrwert der quadrierten Reichweite. */
export const blitzOrt = uniformArray<'vec4'>(blitzOrte, 'vec4').setGroup(renderGroup);
export const blitzFarbe = uniformArray<'vec4'>(blitzFarben, 'vec4').setGroup(renderGroup);

export function setzeBlitz(nr: 0 | 1, x: number, y: number, z: number, reichweite: number, r: number, g: number, b: number): void {
  blitzOrte[nr]!.set(x, y, z, 1 / (reichweite * reichweite));
  blitzFarben[nr]!.set(r, g, b, r + g + b);
}

/** Licht der kurzen Blitze an einem Punkt. */
export const blitzLicht = Fn(([ort, n]: [V3, V3]) => {
  const summe = vec3(0).toVar();
  Loop({ start: int(0), end: int(2), type: 'int', condition: '<' }, ({ i }) => {
    const f = blitzFarbe.element(i as unknown as Node<'int'>) as unknown as V4;
    If(f.w.greaterThan(0.001), () => {
      const o = blitzOrt.element(i as unknown as Node<'int'>) as unknown as V4;
      const zu = o.xyz.sub(ort).toVar();
      const d2 = dot(zu, zu).toVar();
      const fenster = max(float(1).sub(d2.mul(o.w)), 0);
      const kos = max(dot(n, zu.div(max(d2.sqrt(), 0.01))), 0).mul(0.85).add(0.15);
      summe.addAssign(f.rgb.mul(kos.mul(fenster).mul(fenster).div(max(d2, 0.35))));
    });
  });
  return summe;
});

export function setzeStimmung(k: Karte): void {
  const s = k.stimmung;
  weltWerte.mondFarbe.value.set(...s.mondFarbe);
  weltWerte.mondRichtung.value.set(...s.mondRichtung).normalize().negate();
  weltWerte.dunstFarbe.value.set(...s.dunstFarbe);
  weltWerte.dunstDichte.value = Math.LN2 / s.dunstWeite;
}

/** Mischt eine fertige Farbe mit dem Dunst. */
export const mitDunst = Fn(([farbe, ort]: [V3, V3]) => {
  const weit = ort.distance(cameraPosition);
  return mix(weltWerte.dunstFarbe, farbe, exp(weit.mul(weltWerte.dunstDichte).negate()));
});

export interface KartenBildWahl {
  /** Fugen, Glanzlichter und gebrochene Kanten. */
  fein: boolean;
}

/**
 * Lichtbild mit weichem Filter lesen (B-Spline aus vier linearen Zugriffen). Halbschatten bekommen so keine Treppen.
 */
function weich(t: DataTexture, uv: V2, groesse: Node<'vec2'>): V4 {
  const st = uv.mul(groesse).sub(0.5);
  const i = floor(st);
  const f = fract(st);
  const f2 = f.mul(f);
  const f3 = f2.mul(f);
  const w0 = f3.negate().add(f2.mul(3)).sub(f.mul(3)).add(1).div(6);
  const w1 = f3.mul(3).sub(f2.mul(6)).add(4).div(6);
  const w3 = f3.div(6);
  const w2 = float(1).sub(w0).sub(w1).sub(w3);
  const g0 = w0.add(w1);
  const g1 = w2.add(w3);
  const h0 = w1.div(g0).sub(0.5).add(i);
  const h1 = w3.div(g1).add(1.5).add(i);
  const p = (x: F, y: F): V4 => texture(t, vec2(x, y).div(groesse), 0) as unknown as V4;
  return p(h0.x, h0.y)
    .mul(g0.x)
    .add(p(h1.x, h0.y).mul(g1.x))
    .mul(g0.y)
    .add(p(h0.x, h1.y).mul(g0.x).add(p(h1.x, h1.y).mul(g1.x)).mul(g1.y)) as unknown as V4;
}

function lichtbild(daten: Uint8Array<ArrayBuffer>, b: number, h: number): DataTexture {
  const t = new DataTexture(daten, b, h, RGBAFormat, UnsignedByteType);
  t.magFilter = t.minFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

export class KartenBild {
  readonly gruppe = new Group();
  private readonly aufraeumen: { dispose(): void }[] = [];
  private readonly material = new Map<string, MeshBasicNodeMaterial>();

  constructor(p: KartenPaket, tafeln: StoffTafeln, wahl: KartenBildWahl) {
    const g = new BufferGeometry();
    const f32 = (name: string): Float32Array => new Float32Array(p.teil(name).buffer);
    g.setAttribute('position', new BufferAttribute(f32('ort'), 3));
    g.setAttribute('normal', new BufferAttribute(new Int8Array(p.teil('normale').buffer), 4, true));
    g.setAttribute('tangente', new BufferAttribute(new Int8Array(p.teil('tangente').buffer), 4, true));
    g.setAttribute('flaeche', new BufferAttribute(f32('uv'), 2));
    g.setAttribute('licht', new BufferAttribute(new Uint16Array(p.teil('licht').buffer), 2, true));
    g.setAttribute('lampen', new BufferAttribute(p.teil('lampen'), 4));
    g.setAttribute('stoff', new BufferAttribute(p.teil('stoff'), 4));
    g.setAttribute('kanten', new BufferAttribute(f32('kanten'), 4));
    g.setIndex(new BufferAttribute(new Uint32Array(p.teil('index').buffer), 1));
    this.aufraeumen.push(g);

    const { lichtBreite: b, lichtHoehe: h } = p.kopf;
    const bild1 = lichtbild(p.bild1, b, h);
    const bild2 = lichtbild(p.bild2, b, h);
    this.aufraeumen.push(bild1, bild2, { dispose: () => tafeln.raeumeAuf() });

    for (const gruppe of p.kopf.gruppen) {
      const teil = new BufferGeometry();
      for (const [name, a] of Object.entries(g.attributes)) teil.setAttribute(name, a);
      teil.setIndex(g.index);
      teil.setDrawRange(gruppe.ab, gruppe.anzahl);
      const m = this.baueMaterial(gruppe.art, bild1, bild2, new Vector4(b, h), tafeln, wahl);
      this.material.set(gruppe.art, m);
      const mesh = new Mesh(teil, m);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = gruppe.art === 'fest' ? 0 : gruppe.art === 'glas' || gruppe.art === 'wasser' ? 5 : 1;
      this.gruppe.add(mesh);
      this.aufraeumen.push(teil, m);
    }
  }

  private baueMaterial(art: string, bild1: DataTexture, bild2: DataTexture, groesse: Vector4, tafeln: StoffTafeln, wahl: KartenBildWahl): MeshBasicNodeMaterial {
    const durchsichtig = art === 'glas' || art === 'wasser';
    const loecher = art === 'gitter' || art === 'laub';
    const m = new MeshBasicNodeMaterial({ side: loecher || art === 'glas' ? DoubleSide : FrontSide, transparent: durchsichtig, depthWrite: !durchsichtig, forceSinglePass: true });
    m.name = `karte-${art}`;
    m.fog = false;
    const meter = uniformArray<'float'>(tafeln.meter.map((x) => 1 / x), 'float').setGroup(renderGroup);
    const schichten = uniformArray<'float'>(tafeln.schicht, 'float').setGroup(renderGroup);
    const bildGroesse = uniform(groesse);

    m.colorNode = Fn(() => {
      const stoffRoh = varying(attribute<'uvec4'>('stoff', 'uvec4')).setInterpolation('flat', 'either');
      const ids = varying(attribute<'uvec4'>('lampen', 'uvec4')).setInterpolation('flat', 'either') as unknown as Feld<'uint'>;
      const stoff = int(stoffRoh.x).toVar();
      const ton = float(stoffRoh.y).div(128);
      const uvm = varying(attribute<'vec2'>('flaeche', 'vec2'));
      const uvl = varying(attribute<'vec2'>('licht', 'vec2'));
      const schicht = int(schichten.element(stoff) as F).toVar();
      const kachel = uvm.mul(meter.element(stoff) as F).toVar();

      const ng = normalize(varying(attribute<'vec4'>('normal', 'vec4')).xyz).toVar();
      const tan = varying(attribute<'vec4'>('tangente', 'vec4'));
      const t = normalize(tan.xyz.sub(ng.mul(dot(ng, tan.xyz)))).toVar();
      const bi = ng.cross(t).mul(tan.w.sign()).toVar();

      const s1 = (texture(tafeln.farbe, kachel).depth(schicht) as unknown as V4).toVar();
      const s2 = (texture(tafeln.struktur, kachel).depth(schicht) as unknown as V4).toVar();
      if (loecher) If(s2.z.lessThan(0.5), () => Discard());

      const albedo = s1.rgb.mul(ton).toVar();
      const rau = s1.a.toVar();
      const metall = s2.a;
      const n = ng.toVar();
      const fuge = loecher ? float(1) : s2.z;

      if (wahl.fein) {
        // Grobe Abwechslung aus derselben Kachel in viel größerem Maßstab: So fällt die Wiederholung nicht auf.
        const gross = texture(tafeln.farbe, kachel.mul(0.137).add(0.37)).depth(schicht) as unknown as V4;
        const hell = dot(gross.rgb, vec3(1)).div(max(dot(s1.rgb, vec3(1)), 0.01));
        albedo.mulAssign(mix(1, hell.clamp(0.7, 1.35), 0.35));
        rau.assign(mix(rau, gross.a, 0.3));

        const nm = s2.xy.mul(2).sub(1);
        n.assign(normalize(ng.add(t.mul(nm.x)).add(bi.mul(nm.y))));

        // Gebrochene Kanten: Nahe an freien Außenkanten kippt die Fläche nach außen und fängt Licht.
        const k = varying(attribute<'vec4'>('kanten', 'vec4')).setInterpolation('flat', 'either');
        const breit = max(vec2(0.02), fwidth(uvm).mul(1.3));
        const fern = float(0.02).div(max(breit.x, breit.y)).saturate();
        const innen = smoothstep(vec2(0), breit, uvm.sub(k.xy)).oneMinus();
        const aussen = smoothstep(vec2(0), breit, k.zw.sub(uvm)).oneMinus();
        const kipp = aussen.sub(innen).mul(fern);
        n.assign(normalize(n.add(t.mul(kipp.x).add(bi.mul(kipp.y)).mul(0.75))));
        const rand = max(max(innen.x, innen.y), max(aussen.x, aussen.y)).mul(fern);
        albedo.mulAssign(rand.mul(0.3).add(1));
        rau.assign(mix(rau, rau.mul(0.7), rand));
      }

      const groesse2 = bildGroesse.xy as unknown as Node<'vec2'>;
      const l1 = (wahl.fein ? weich(bild1, uvl, groesse2) : (texture(bild1, uvl, 0) as unknown as V4)).toVar();
      const l2 = (wahl.fein ? weich(bild2, uvl, groesse2) : (texture(bild2, uvl, 0) as unknown as V4)).toVar();
      const anteil = l1.mul(l1).mul(GEWICHT_SKALA).toVar() as unknown as Feld<'float'>;
      const rest = l2.mul(l2).mul(REST_SKALA).toVar();

      const v = normalize(cameraPosition.sub(positionWorld)).toVar();
      const f0 = mix(vec3(0.04), albedo, metall).toVar();
      const a = max(rau.mul(rau), 0.02).toVar();
      const diffus = vec3(0).toVar();
      const spiegel = vec3(0).toVar();
      const leistung = float(0).toVar();
      const belegt = float(0).toVar();
      const refl = reflect(v.negate(), n).toVar();

      Loop({ start: int(0), end: int(4), type: 'int', condition: '<' }, ({ i }) => {
        const id = ids.element(i as unknown as Node<'int'>);
        If(id.lessThan(uint(128)), () => {
          const nr = int(id);
          const e = anteil.element(i as unknown as Node<'int'>);
          const farbe = lampenFarbe.element(nr) as unknown as V4;
          leistung.addAssign(farbe.w);
          belegt.addAssign(1);
          If(e.greaterThan(0.0005), () => {
            const achse = lampenAchse.element(nr) as unknown as V4;
            const zu = (lampenOrt.element(nr) as unknown as V4).xyz.sub(positionWorld).toVar();
            const e2 = farbe.rgb.mul(e).toVar();
            if (wahl.fein) {
              const l = normalize(zu);
              const flach = max(dot(ng, l), 0.12);
              diffus.addAssign(e2.mul(min(max(dot(n, l), 0).div(flach), 2)));
              // Punkt der Röhre, der dem Spiegelstrahl am nächsten liegt
              const halb = dot(achse.xyz, achse.xyz);
              const quer = dot(refl, achse.xyz);
              const t0 = dot(refl, zu).mul(quer).sub(dot(zu, achse.xyz)).div(max(halb.sub(quer.mul(quer)), 1e-4)).clamp(-1, 1);
              const ziel = zu.add(achse.xyz.mul(t0.mul(halb.greaterThan(1e-4).select(float(1), float(0))))).toVar();
              const weit = ziel.length();
              const a1 = a.add(achse.w.div(weit.mul(2))).min(1);
              const norm = a.div(a1);
              spiegel.addAssign(e2.div(flach).mul(glanz(n, v, ziel.div(weit), a1, f0)).mul(norm.mul(norm)));
            } else {
              diffus.addAssign(e2);
            }
          });
        });
      });

      const mittel = leistung.div(max(belegt, 1));
      const himmel = weltWerte.mondFarbe.mul(rest.a);
      const umgebung = rest.rgb.mul(belegt.greaterThan(0).select(mittel, float(1))).add(himmel).mul(weltWerte.grundlicht).toVar();
      diffus.addAssign(umgebung.mul(fuge));
      diffus.addAssign(blitzLicht(positionWorld, n));
      spiegel.addAssign(umgebung.mul(umgebungsGlanz(n, v, rau, f0)).mul(fuge));
      const farbe = albedo.mul(metall.oneMinus().mul(0.85).add(0.15)).mul(diffus.mul(mix(1, fuge, 0.5))).add(spiegel);
      const mitLuft = mitDunst(farbe, positionWorld);
      if (!durchsichtig) return vec4(mitLuft, 1);
      const schraeg = float(1).sub(max(dot(n, v).abs(), 0)).pow(3);
      return vec4(mitLuft, mix(art === 'glas' ? 0.16 : 0.75, 0.9, schraeg));
    })();
    return m;
  }

  raeumeAuf(): void {
    for (const x of this.aufraeumen) x.dispose();
    this.gruppe.removeFromParent();
  }
}
