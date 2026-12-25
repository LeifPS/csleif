import { BackSide, IcosahedronGeometry, Mesh, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';
import { Fn, cameraPosition, exp, float, floor, fract, hash, max, mix, normalize, positionLocal, positionWorld, sin, smoothstep, uint, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Karte } from '../../../shared/karten/karte.ts';
import { weltWerte } from './kartenbild.ts';
import type { F, V3 } from './schattierung.ts';

/**
 * Nachthimmel über der Stadt: warmer Dunst am Horizont, Hochhäuser als Scherenschnitt mit einzelnen
 * erleuchteten Fenstern, Mond und Wolkenbänder. Alles gerechnet, keine Bilddatei.
 */
export class Himmel {
  readonly mesh: Mesh;

  constructor(karte: Karte) {
    const g = new IcosahedronGeometry(400, 3);
    const m = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false });
    m.name = 'himmel';
    m.fog = false;
    const oben = uniform(new Vector3(...karte.stimmung.himmelFarbe));
    m.colorNode = Fn(() => {
      const d = normalize(positionWorld.sub(cameraPosition)).toVar();
      const hoch = d.y;
      const winkel = d.z.atan(d.x).div(Math.PI * 2).add(0.5);
      const glut = exp(max(hoch, 0).mul(-7));
      const farbe = mix(oben, vec3(0.075, 0.046, 0.036), glut.mul(0.75)).toVar();

      // Wolkenbänder, von der Stadt angeleuchtet
      const w = vec2(winkel.mul(26), hoch.mul(17));
      const band = sin(w.x.add(sin(w.y.mul(1.7).add(w.x.mul(0.6))).mul(1.4)))
        .mul(sin(w.y.mul(1.3).add(w.x.mul(0.35))))
        .mul(0.5)
        .add(0.5);
      farbe.addAssign(vec3(0.03, 0.03, 0.043).mul(smoothstep(0.45, 1, band)).mul(smoothstep(0.02, 0.25, hoch)).mul(float(1).sub(smoothstep(0.35, 0.8, hoch))));

      const zumMond = max(d.dot(weltWerte.mondRichtung), 0);
      farbe.addAssign(weltWerte.mondFarbe.mul(smoothstep(0.99945, 0.99965, zumMond).mul(2.4).add(zumMond.pow(420).mul(0.35)).add(zumMond.pow(24).mul(0.05))));

      // Zwei Reihen Hochhäuser
      const reihe = (teilung: number, grund: number, wuchs: number, ton: V3, fenster: number): void => {
        const s = winkel.mul(teilung);
        const nr = floor(s);
        const zufall = hash(uint(nr.add(teilung * 3)));
        const breite = hash(uint(nr.add(teilung * 7))).mul(0.4).add(0.6);
        const innen = fract(s).sub(0.5).abs().lessThan(breite.mul(0.5));
        const hoehe = zufall.mul(zufall).mul(wuchs).add(grund);
        const da = innen.and(hoch.lessThan(hoehe)).select(float(1), float(0)) as unknown as F;
        const raster = vec2(s.mul(9), hoch.mul(teilung * 1.6));
        const zelle = floor(raster);
        const an = hash(uint(zelle.x.add(zelle.y.mul(977)).add(5000))).greaterThan(0.86);
        const f = fract(raster);
        const scheibe = f.x.greaterThan(0.25).and(f.x.lessThan(0.75)).and(f.y.greaterThan(0.3)).and(f.y.lessThan(0.75));
        const licht = an.and(scheibe).select(float(fenster), float(0));
        const waerme = hash(uint(zelle.x.mul(31).add(zelle.y).add(9000)));
        const haus = ton.add(mix(vec3(1, 0.62, 0.25), vec3(0.55, 0.8, 1), smoothstep(0.55, 0.8, waerme)).mul(licht));
        farbe.assign(mix(farbe, haus, da));
      };
      reihe(150, 0.035, 0.11, vec3(0.017, 0.018, 0.026), 0.05);
      reihe(84, 0.012, 0.1, vec3(0.007, 0.009, 0.014), 0.13);
      return vec4(mix(weltWerte.dunstFarbe, farbe, smoothstep(-0.02, 0.03, hoch)), 1);
    })();
    // Immer um die Kamera herum und hinter allem anderen
    m.positionNode = positionLocal.add(cameraPosition);
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
  }

  raeumeAuf(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicNodeMaterial).dispose();
    this.mesh.removeFromParent();
  }
}
