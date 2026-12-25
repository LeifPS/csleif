/** Läuft im Browser: zeichnet alle Ansichten eines Modells auf eine Leinwand. `zeige.ts` bündelt und startet das. */
import {
  AgXToneMapping,
  BackSide,
  BoxGeometry,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Euler,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NoToneMapping,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  WireframeGeometry,
  type Material,
} from 'three';
import { entpackeNetze, type Netz } from '../../client/src/bild/netzpaket.ts';
import { ANSICHT_TEXT, FAERBUNGEN, type AnsichtName, type Auftrag, type Lagen, type Zelle } from './auftrag.ts';

// Das Verzeichnis tools/ kennt keine Browsertypen, deshalb nur das Nötige.
interface Element {
  style: { cssText: string };
  textContent: string | null;
  append(...kinder: Element[]): void;
}
declare const document: { body: Element; createElement(name: string): Element };
declare const atob: (text: string) => string;

const KOPF = 26;
const LUFT = 8;

/** Seite, von der die Kamera schaut, und wohin im Bild oben ist. */
const BLICK: Record<AnsichtName, { von: [number, number, number]; oben: [number, number, number]; tiefe: boolean }> = {
  vorn: { von: [0, 0, -1], oben: [0, 1, 0], tiefe: false },
  hinten: { von: [0, 0, 1], oben: [0, 1, 0], tiefe: false },
  links: { von: [-1, 0, 0], oben: [0, 1, 0], tiefe: false },
  rechts: { von: [1, 0, 0], oben: [0, 1, 0], tiefe: false },
  oben: { von: [0, 1, 0], oben: [0, 0, -1], tiefe: false },
  unten: { von: [0, -1, 0], oben: [0, 0, -1], tiefe: false },
  'schraeg-vorn': { von: [0.72, 0.42, -0.9], oben: [0, 1, 0], tiefe: true },
  'schraeg-hinten': { von: [-0.72, 0.42, 0.9], oben: [0, 1, 0], tiefe: true },
};

interface Kasten {
  x: number;
  y: number;
  b: number;
  h: number;
}

/** Verteilt die Bilder zeilenweise so, dass alle möglichst groß werden, auch das kleinste. `seiten` ist Breite zu Höhe. */
function verteile(seiten: readonly number[], breite: number, hoehe: number): Kasten[] {
  let beste: Kasten[] = [];
  let bester = -Infinity;
  for (let schnitt = 0; schnitt < 1 << (seiten.length - 1); schnitt++) {
    const zeilen: number[][] = [[]];
    seiten.forEach((_, i) => {
      zeilen[zeilen.length - 1]!.push(i);
      if ((schnitt >> i) & 1) zeilen.push([]);
    });
    // Eine Zeile, die die Breite füllt, hat genau eine passende Höhe. Danach auf die Bildhöhe strecken oder stauchen.
    const hoehen = zeilen.map((z) => (breite - LUFT * (z.length + 1)) / z.reduce((s, i) => s + seiten[i]!, 0));
    const mal = (hoehe - LUFT * (zeilen.length + 1)) / hoehen.reduce((a, b) => a + b, 0);
    if (mal <= 0) continue;
    // Logarithmen summieren heißt: Ein Bild doppelt so groß zu machen lohnt nicht, wenn ein anderes dafür halb so groß wird.
    const wert = zeilen.reduce((s, z, r) => s + z.length * Math.log(hoehen[r]! * Math.min(1, mal)), 0);
    if (wert <= bester) continue;
    bester = wert;
    beste = [];
    let y = LUFT;
    for (const [r, z] of zeilen.entries()) {
      let x = LUFT;
      for (const i of z) {
        beste[i] = { x, y, b: seiten[i]! * hoehen[r]!, h: hoehen[r]! * mal };
        x += seiten[i]! * hoehen[r]! + LUFT;
      }
      y += hoehen[r]! * mal + LUFT;
    }
  }
  return beste;
}

function zeichne(a: Auftrag): { ms: number; fehler: number } {
  const start = performance.now();
  const roh = Uint8Array.from(atob(a.paket), (z) => z.charCodeAt(0));
  const { netze, zusatz: lagen } = entpackeNetze<Lagen>(roh);

  const leinwand = document.createElement('canvas');
  leinwand.style.cssText = `display:block;width:${a.breite}px;height:${a.hoehe}px`;
  document.body.append(leinwand);
  const maler = new WebGLRenderer({ canvas: leinwand as never, antialias: true, preserveDrawingBuffer: true });
  maler.setSize(a.breite, a.hoehe, false);
  maler.setScissorTest(false);
  maler.setClearColor(0x05080d, 1);
  maler.clear();
  maler.autoClear = false;
  maler.setScissorTest(true);
  maler.toneMapping = AgXToneMapping;
  maler.toneMappingExposure = 1.9;
  maler.shadowMap.enabled = true;
  maler.shadowMap.type = PCFShadowMap;

  const szene = new Scene();
  szene.environment = umgebung(maler);
  szene.environmentIntensity = 0.75 * a.licht;
  const farbig = stoffMaterial(a);
  const schwarz = new MeshBasicMaterial({ color: 0x05080d, side: DoubleSide });
  const teile: Mesh[] = [];
  const linien: LineSegments[] = [];
  for (const [name, netz] of Object.entries(netze)) {
    const g = geometrie(netz);
    const m = new Matrix4().fromArray(lagen[name]!);
    const teil = new Mesh(g, farbig);
    teil.matrixAutoUpdate = false;
    teil.matrix.copy(m);
    teil.castShadow = true;
    teil.receiveShadow = true;
    teile.push(teil);
    szene.add(teil);
    if (a.draht) {
      const l = new LineSegments(new WireframeGeometry(g), new LineBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.35 }));
      l.matrixAutoUpdate = false;
      l.matrix.copy(m);
      linien.push(l);
      szene.add(l);
    }
  }
  szene.updateMatrixWorld(true);
  const kasten = new Box3();
  for (const t of teile) kasten.expandByObject(t, true);
  const mitte = kasten.getCenter(new Vector3());
  const radius = Math.max(kasten.getSize(new Vector3()).length() / 2, 1e-3);

  // Warmes Hauptlicht von oben links, kühles Gegenlicht von hinten rechts, blaues Grundlicht. Alles folgt der Kamera.
  const haupt = new DirectionalLight(0xffc988, 3.1 * a.licht);
  haupt.castShadow = true;
  haupt.shadow.mapSize.set(2048, 2048);
  haupt.shadow.camera = new OrthographicCamera(-radius, radius, radius, -radius, 0.01, radius * 6);
  haupt.shadow.radius = 2.5;
  haupt.shadow.intensity = 0.8;
  haupt.shadow.normalBias = radius * 0.0012;
  haupt.shadow.bias = -0.0006;
  const gegen = new DirectionalLight(0x8fb8ff, 2.6 * a.licht);
  const grund = new HemisphereLight(0x4b6c9c, 0x1b2436, 0.75 * a.licht);
  szene.add(haupt, haupt.target, gegen, gegen.target, grund);

  const seiten = a.zellen.map((z) => {
    if (z.art === 'nah') return 1.45;
    const [b, h] = ausmasse(teile, BLICK[z.name], kasten);
    return Math.max(0.42, Math.min(3.4, (b + radius * 0.12) / (h + radius * 0.12)));
  });
  const plaetze = verteile(seiten, a.breite, a.hoehe - KOPF);
  a.zellen.forEach((z, i) => {
    const p = { ...plaetze[i]!, y: plaetze[i]!.y + KOPF };
    const umriss = z.art === 'ansicht' && z.umriss;
    maler.setViewport(p.x, a.hoehe - p.y - p.h, p.b, p.h);
    maler.setScissor(p.x, a.hoehe - p.y - p.h, p.b, p.h);
    maler.setClearColor(umriss ? 0xdfe9f5 : 0x131c2a, 1);
    maler.clear();
    const { kamera, proMeter } = z.art === 'nah' ? { kamera: freieKamera(z, p, radius), proMeter: 0 } : kameraFuer(z.name, teile, kasten, p, radius);
    richteLicht(kamera, mitte, radius, haupt, gegen, szene);
    maler.toneMapping = umriss || a.faerbung === 'verdeckung' || a.faerbung === 'normalen' ? NoToneMapping : AgXToneMapping;
    for (const t of teile) t.material = umriss ? schwarz : farbig;
    for (const l of linien) l.visible = !umriss;
    maler.render(szene, kamera);
    beschrifte(p, z.art === 'nah' ? `Nah ${a.zellen.slice(0, i + 1).filter((q) => q.art === 'nah').length}` : ANSICHT_TEXT[z.name] + (umriss ? ' (Umriss)' : ''), proMeter, umriss);
  });
  schreibe(a.titel, `left:${LUFT}px;top:5px;color:#dfe9f5;font-size:14px`);
  const gl = maler.getContext();
  gl.finish();
  return { ms: Math.round(performance.now() - start), fehler: gl.getError() };
}

// ---------------------------------------------------------------- Kamera

type Blick = (typeof BLICK)[AnsichtName];

function achsenVon({ von, oben }: Blick): { hin: Vector3; rechts: Vector3; hoch: Vector3 } {
  const hin = new Vector3(...von).normalize();
  const rechts = new Vector3(...oben).cross(hin).normalize();
  return { hin, rechts, hoch: hin.clone().cross(rechts) };
}

/** Lange Modelle liegen in der Aufsicht quer, sonst blieben sie winzig. Vorn zeigt dann nach rechts. */
function gelegt(blick: Blick, kasten: Box3): Blick {
  const g = kasten.getSize(new Vector3());
  if (blick.von[1] === 0 || blick.tiefe || g.z < g.x * 1.2) return blick;
  return { ...blick, oben: [blick.von[1] > 0 ? -1 : 1, 0, 0] };
}

function grenzen(teile: readonly Mesh[], blick: Blick): { min: Vector3; max: Vector3 } {
  const { hin, rechts, hoch } = achsenVon(blick);
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const q = new Vector3();
  jedeEcke(teile, (v) => {
    q.set(v.dot(rechts), v.dot(hoch), v.dot(hin));
    min.min(q);
    max.max(q);
  });
  return { min, max };
}

function jedeEcke(teile: readonly Mesh[], tu: (v: Vector3) => void): void {
  const v = new Vector3();
  for (const t of teile) {
    const ort = t.geometry.getAttribute('position');
    for (let i = 0; i < ort.count; i++) tu(v.fromBufferAttribute(ort, i).applyMatrix4(t.matrixWorld));
  }
}

function ausmasse(teile: readonly Mesh[], blick: Blick, kasten: Box3): [number, number] {
  const { min, max } = grenzen(teile, gelegt(blick, kasten));
  return [max.x - min.x, max.y - min.y];
}

function kameraFuer(name: AnsichtName, teile: readonly Mesh[], kasten: Box3, p: Kasten, radius: number): { kamera: OrthographicCamera | PerspectiveCamera; proMeter: number } {
  const blick = gelegt(BLICK[name], kasten);
  const { min, max } = grenzen(teile, blick);
  const { hin, rechts, hoch } = achsenVon(blick);
  const mitte = new Vector3()
    .addScaledVector(rechts, (min.x + max.x) / 2)
    .addScaledVector(hoch, (min.y + max.y) / 2)
    .addScaledVector(hin, (min.z + max.z) / 2);
  const rand = 0.9;
  const kamera = blick.tiefe ? new PerspectiveCamera(26, p.b / p.h, radius * 0.02, radius * 40) : new OrthographicCamera();
  let proMeter = 0;
  let weit = radius * 3;
  if (kamera instanceof PerspectiveCamera) {
    const t = Math.tan((kamera.fov * Math.PI) / 360) * rand;
    // Erst so nah heran, dass die äußerste Ecke den Rand berührt, dann das Ziel in die Bildmitte rücken.
    for (let runde = 0; runde < 4; runde++) {
      weit = 0;
      jedeEcke(teile, (v) => {
        const q = v.clone().sub(mitte);
        weit = Math.max(weit, q.dot(hin) + Math.max(Math.abs(q.dot(rechts)) / (t * kamera.aspect), Math.abs(q.dot(hoch)) / t));
      });
      const [von, bis] = [new Vector2(Infinity, Infinity), new Vector2(-Infinity, -Infinity)];
      jedeEcke(teile, (v) => {
        const q = v.clone().sub(mitte);
        const p = new Vector2(q.dot(rechts), q.dot(hoch)).divideScalar(weit - q.dot(hin));
        von.min(p);
        bis.max(p);
      });
      mitte.addScaledVector(rechts, ((von.x + bis.x) / 2) * weit).addScaledVector(hoch, ((von.y + bis.y) / 2) * weit);
    }
  } else {
    proMeter = Math.min((p.b * rand) / (max.x - min.x), ((p.h - 22) * rand) / (max.y - min.y));
    kamera.right = p.b / 2 / proMeter;
    kamera.left = -kamera.right;
    kamera.top = p.h / 2 / proMeter;
    kamera.bottom = -kamera.top;
    kamera.near = 0;
    kamera.far = radius * 8;
  }
  kamera.up.copy(hoch);
  kamera.position.copy(mitte).addScaledVector(hin, weit);
  kamera.lookAt(mitte);
  kamera.updateProjectionMatrix();
  kamera.updateMatrixWorld(true);
  return { kamera, proMeter };
}

function freieKamera(z: Extract<Zelle, { art: 'nah' }>, p: Kasten, radius: number): PerspectiveCamera {
  const kamera = new PerspectiveCamera(z.winkel, p.b / p.h, radius * 0.004, radius * 40);
  kamera.position.set(...z.kamera);
  kamera.lookAt(...z.ziel);
  kamera.updateMatrixWorld(true);
  return kamera;
}

// ---------------------------------------------------------------- Licht

function richteLicht(kamera: OrthographicCamera | PerspectiveCamera, mitte: Vector3, radius: number, haupt: DirectionalLight, gegen: DirectionalLight, szene: Scene): void {
  const [r, h, z] = [new Vector3(), new Vector3(), new Vector3()];
  kamera.matrixWorld.extractBasis(r, h, z);
  const stelle = (l: DirectionalLight, x: number, y: number, t: number): void => {
    l.target.position.copy(mitte);
    l.position.copy(mitte).addScaledVector(new Vector3().addScaledVector(r, x).addScaledVector(h, y).addScaledVector(z, t).normalize(), radius * 3);
    l.updateMatrixWorld(true);
    l.target.updateMatrixWorld(true);
  };
  stelle(haupt, -0.55, 0.85, 0.7);
  stelle(gegen, 0.8, 0.45, -0.75);
  szene.environmentRotation = new Euler().setFromRotationMatrix(new Matrix4().makeBasis(r, h, z));
}

/** Gerechnete Umgebung für Spiegelungen: dunkler Raum mit warmem Lichtfeld oben links, kühlem Streifen rechts und Boden. */
function umgebung(maler: WebGLRenderer): Scene['environment'] {
  const raum = new Scene();
  const feld = (farbe: Color, b: number, h: number, t: number, x: number, y: number, z: number): void => {
    const m = new Mesh(new BoxGeometry(b, h, t), new MeshBasicMaterial({ color: farbe }));
    m.position.set(x, y, z);
    raum.add(m);
  };
  raum.add(new Mesh(new BoxGeometry(12, 12, 12), new MeshBasicMaterial({ color: new Color(0.05, 0.075, 0.12), side: BackSide })));
  feld(new Color(9, 6, 3.2), 4.5, 0.1, 3, -1.8, 5.6, 1.5);
  feld(new Color(0.7, 1.3, 2.6), 0.1, 6, 1.6, 5.7, 0.5, -1.5);
  feld(new Color(0.9, 1.1, 1.5), 1.2, 5, 0.1, -3.6, 0.6, 5.7);
  feld(new Color(0.09, 0.1, 0.12), 12, 0.1, 12, 0, -5.8, 0);
  const pmrem = new PMREMGenerator(maler);
  const t = pmrem.fromScene(raum, 0.03).texture;
  pmrem.dispose();
  return t;
}

// ---------------------------------------------------------------- Modell

function geometrie(n: Netz): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(n.ort, 3));
  g.setAttribute('normal', new BufferAttribute(n.normale, 3));
  g.setAttribute('farbe', new BufferAttribute(n.farbe, 4, true));
  g.setAttribute('stoff', new BufferAttribute(n.stoff, 4, true));
  g.setIndex(new BufferAttribute(n.index, 1));
  return g;
}

function stoffMaterial(a: Auftrag): Material {
  const m = new MeshPhysicalMaterial({ roughness: 1, metalness: 1, clearcoat: 0 });
  // Farbe, Leuchten, Rauheit, Metall, Teamanteil und Verdeckung stehen in den Ecken.
  m.onBeforeCompile = (s) => {
    s.uniforms['teamFarbe'] = { value: new Color(a.team) };
    s.uniforms['faerbung'] = { value: FAERBUNGEN.indexOf(a.faerbung) };
    const linear = 'vec3 linear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }';
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 farbe;\nattribute vec4 stoff;\nvarying vec4 vFarbe;\nvarying vec4 vStoff;\n${linear}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFarbe = vec4(linear(farbe.rgb), farbe.a);\nvStoff = stoff;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vFarbe;\nvarying vec4 vStoff;\nuniform vec3 teamFarbe;\nuniform int faerbung;')
      // Verdeckte Wände genau in Blickrichtung haben eine so steile Tiefe, dass einzelne Punkte nach vorn durchschlagen.
      .replace('#include <clipping_planes_fragment>', 'if (abs(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))).z) < 0.002) discard;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb = faerbung == 3 ? vec3(0.32) : mix(vFarbe.rgb, teamFarbe, vStoff.z);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = faerbung == 3 ? 0.55 : vStoff.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = faerbung == 3 ? 0.0 : vStoff.y;')
      .replace('#include <emissivemap_fragment>', 'if (faerbung != 3) totalEmissiveRadiance += diffuseColor.rgb * vFarbe.a * 3.5;')
      .replace(
        '#include <aomap_fragment>',
        `float frei = vStoff.w;
reflectedLight.indirectDiffuse *= frei;
reflectedLight.indirectSpecular *= clamp(pow(saturate(dot(normal, normalize(vViewPosition))) + frei, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + frei, 0.0, 1.0);
reflectedLight.directDiffuse *= mix(0.45, 1.0, frei);
reflectedLight.directSpecular *= mix(0.45, 1.0, frei);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `if (faerbung == 1) outgoingLight = vec3(vStoff.w * vStoff.w);
if (faerbung == 2) outgoingLight = pow(normalize(inverseTransformDirection(normal, viewMatrix)) * 0.5 + 0.5, vec3(2.2));
#include <opaque_fragment>`,
      );
  };
  if (a.draht) Object.assign(m, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  return m;
}

// ---------------------------------------------------------------- Schrift

function schreibe(text: string, stil: string): void {
  const e = document.createElement('div');
  e.textContent = text;
  e.style.cssText = `position:absolute;font-family:sans-serif;white-space:pre;${stil}`;
  document.body.append(e);
}

function beschrifte(p: Kasten, text: string, proMeter: number, hell: boolean): void {
  const farbe = hell ? '#23272e' : '#9fb2c8';
  // In Nahaufnahmen liegt das Modell auch unter der Schrift.
  schreibe(text, `left:${p.x}px;top:${p.y}px;padding:5px 8px;background:${hell ? '#dfe9f5' : '#131c2a'};color:${farbe};font-size:13px`);
  if (proMeter === 0) return;
  const laenge = [2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001].find((l) => l * proMeter < Math.min(130, p.b * 0.4)) ?? 0.001;
  schreibe('', `left:${p.x + 10}px;top:${p.y + p.h - 10}px;width:${laenge * proMeter}px;height:2px;background:${farbe}`);
  schreibe(laenge >= 1 ? `${laenge} m` : laenge >= 0.01 ? `${laenge * 100} cm` : `${laenge * 1000} mm`, `left:${p.x + 10}px;top:${p.y + p.h - 27}px;color:${farbe};font-size:12px`);
}

(globalThis as { zeichneModell?: typeof zeichne }).zeichneModell = zeichne;
