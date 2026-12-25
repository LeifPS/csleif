import { BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, Mesh, MeshBasicNodeMaterial, SrcColorFactor, ZeroFactor } from 'three/webgpu';
import { Fn, attribute, float, mix, mx_noise_float, positionGeometry, smoothstep, uv, varying, vec3, vec4 } from 'three/tsl';

const MAX = 256;

/** Einschussspuren. Sie dunkeln den Untergrund ab oder hellen ihn auf und übernehmen so automatisch sein Licht. */
export class SpurenBild {
  readonly mesh: Mesh;
  private naechste = 0;
  private zahl = 0;
  private readonly ort: InstancedBufferAttribute;
  private readonly achse: InstancedBufferAttribute;
  private readonly quer: InstancedBufferAttribute;

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const feld = (name: string): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.ort = feld('sOrt');
    this.achse = feld('sAchse');
    this.quer = feld('sQuer');

    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    m.name = 'spuren';
    m.fog = false;
    m.positionNode = Fn(() => {
      const o = attribute<'vec4'>('sOrt', 'vec4');
      const a = attribute<'vec4'>('sAchse', 'vec4').xyz;
      const q = attribute<'vec4'>('sQuer', 'vec4').xyz;
      return o.xyz.add(a.mul(positionGeometry.x)).add(q.mul(positionGeometry.y));
    })();
    m.colorNode = Fn(() => {
      const art = varying(attribute<'vec4'>('sAchse', 'vec4').w);
      const zufall = varying(attribute<'vec4'>('sQuer', 'vec4').w);
      const p = uv().mul(2).sub(1);
      const r = p.length();
      const w = p.y.atan(p.x);
      const zackig = mx_noise_float(vec3(w.cos().mul(2), w.sin().mul(2), zufall.mul(30))).mul(0.16);
      // art 0: Beton (heller, ausgeplatzter Rand), 1: Metall (blanker Ring), 2: Holz und Weiches (nur dunkel)
      const loch = smoothstep(0.34, 0.2, r.add(zackig));
      const ring = smoothstep(0.62, 0.36, r.add(zackig.mul(2))).mul(float(1).sub(loch));
      const russ = smoothstep(1, 0.3, r).mul(0.35);
      const randHell = mix(float(1.55), mix(float(2.3), float(0.72), smoothstep(1.4, 1.6, art)), smoothstep(0.4, 0.6, art));
      const wert = mix(mix(float(1).sub(russ), randHell, ring), float(0.06), loch);
      return vec4(vec3(wert), 1);
    })();
    this.mesh = new Mesh(g, m);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  /** Setzt eine Spur an einen Punkt mit Flächennormale. */
  setze(x: number, y: number, z: number, nx: number, ny: number, nz: number, gross: number, art: 0 | 1 | 2): void {
    const i = this.naechste;
    this.naechste = (i + 1) % MAX;
    this.zahl = Math.min(MAX, this.zahl + 1);
    // Zwei Achsen in der Fläche, zufällig gedreht
    let ax = Math.abs(ny) < 0.9 ? -nz : 1;
    let ay = 0;
    let az = Math.abs(ny) < 0.9 ? nx : 0;
    const p = ax * nx + ay * ny + az * nz;
    ax -= nx * p;
    ay -= ny * p;
    az -= nz * p;
    const l = 1 / Math.hypot(ax, ay, az);
    ax *= l;
    ay *= l;
    az *= l;
    const bx = ny * az - nz * ay;
    const by = nz * ax - nx * az;
    const bz = nx * ay - ny * ax;
    const w = Math.random() * 6.283;
    const c = Math.cos(w) * gross;
    const s = Math.sin(w) * gross;
    this.ort.setXYZW(i, x + nx * 0.004, y + ny * 0.004, z + nz * 0.004, 0);
    this.achse.setXYZW(i, ax * c + bx * s, ay * c + by * s, az * c + bz * s, art);
    this.quer.setXYZW(i, bx * c - ax * s, by * c - ay * s, bz * c - az * s, Math.random());
    for (const a of [this.ort, this.achse, this.quer]) {
      a.addUpdateRange(i * 4, 4);
      a.needsUpdate = true;
    }
    this.mesh.count = this.zahl;
  }

  leere(): void {
    this.zahl = 0;
    this.naechste = 0;
    this.mesh.count = 0;
  }

  raeumeAuf(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
    this.mesh.removeFromParent();
  }
}
