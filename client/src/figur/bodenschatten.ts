/** Weiche Kontaktschatten unter Figuren und liegenden Dingen. Ohne sie scheint alles über dem Boden zu schweben. */
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, InstancedBufferAttribute, Mesh, MeshBasicNodeMaterial, type Node, type Scene } from 'three/webgpu';
import { Fn, attribute, cameraProjectionMatrix, cameraViewMatrix, varying, vec3, vec4 } from 'three/tsl';
import { MASKE_SPIELER, neuerTreffer } from '../../../shared/welt/kollision.ts';
import type { Welt } from '../../../shared/welt/welt.ts';

const HOECHSTENS = 96;
const REICHT = 1.6;

export class Bodenschatten {
  private readonly mesh: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
  private readonly ort = new InstancedBufferAttribute(new Float32Array(HOECHSTENS * 4), 4);
  private readonly lage = new InstancedBufferAttribute(new Float32Array(HOECHSTENS * 4), 4);
  private readonly treffer = neuerTreffer();
  private zahl = 0;

  constructor(szene: Scene) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), 3));
    g.setIndex(new BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1));
    this.ort.setUsage(DynamicDrawUsage);
    this.lage.setUsage(DynamicDrawUsage);
    g.setAttribute('schattenOrt', this.ort);
    g.setAttribute('schattenLage', this.lage);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    m.name = 'bodenschatten';
    m.fog = false;
    const ecke = attribute<'vec3'>('position', 'vec3');
    const o = attribute<'vec4'>('schattenOrt', 'vec4');
    const l = attribute<'vec4'>('schattenLage', 'vec4');
    m.vertexNode = Fn(() => {
      const n = l.xyz;
      const x = vec3(n.y, n.x.negate(), 0).normalize().toVar();
      const z = x.cross(n);
      const p = o.xyz.add(x.mul(ecke.x.mul(o.w))).add(z.mul(ecke.z.mul(o.w)));
      const c = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(p, 1)).toVar();
      // Eine Spur näher als der Boden, damit nichts flimmert
      c.z.subAssign(c.w.mul(0.00004));
      return c;
    })();
    const flach = varying(ecke.xz) as unknown as Node<'vec2'>;
    const deckung = varying(l.w);
    m.colorNode = Fn(() => {
      const r = flach.length().oneMinus().smoothstep(0, 0.85);
      return vec4(0.002, 0.004, 0.009, r.mul(deckung));
    })();
    this.mesh = new Mesh(g, m);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 2;
    szene.add(this.mesh);
  }

  beginne(): void {
    this.zahl = 0;
  }

  /** Sucht den Boden unter einem Punkt und legt dort einen Schatten hin. */
  wirf(welt: Welt, x: number, y: number, z: number, radius: number, deckung: number): void {
    if (this.zahl >= HOECHSTENS) return;
    const t = this.treffer;
    welt.fahreKasten(x, y, z, x, y - REICHT, z, 0.02, 0.02, 0.02, MASKE_SPIELER, t);
    if (t.startFest || t.anteil >= 1 || t.ny < 0.5) return;
    const tief = t.anteil * REICHT;
    const f = Math.min(1, 1.25 * (1 - tief / REICHT));
    const i = this.zahl++ * 4;
    this.ort.array.set([x, y - tief - 0.02 + 0.006, z, radius * (1 + tief * 0.4)], i);
    this.lage.array.set([t.nx, t.ny, t.nz, deckung * f], i);
  }

  beende(): void {
    this.mesh.count = this.zahl;
    this.mesh.visible = this.zahl > 0;
    this.ort.needsUpdate = true;
    this.lage.needsUpdate = true;
  }

  raeumeAuf(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
