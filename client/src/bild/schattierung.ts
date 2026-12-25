/** Beleuchtungsrechnung, die Karte, Figuren und Waffen gemeinsam nutzen. Alles in TSL, läuft auf WebGPU und WebGL2. */
import type { Node } from 'three/webgpu';
import { Fn, dot, float, max, mix, vec3 } from 'three/tsl';

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;

/**
 * Glanzlicht einer Lampe (GGX) mal Kosinus. `a` ist die quadrierte Rauheit.
 * Beleuchtungsstärken im Spiel sind schon durch Pi geteilt, deshalb steht hier kein weiteres Pi im Nenner.
 */
export const glanz = Fn(([n, v, l, a, f0]: [V3, V3, V3, F, V3]) => {
  const h = v.add(l).normalize();
  const nh = max(dot(n, h), 0);
  const nl = max(dot(n, l), 0);
  const nv = max(dot(n, v), 1e-3);
  const lh = max(dot(l, h), 0);
  const a2 = a.mul(a);
  const d = nh.mul(nh).mul(a2.sub(1)).add(1);
  const verteilung = a2.div(d.mul(d));
  // Näherung nach Karis für Abschattung und Verdeckung
  const k = a.mul(0.5);
  const sicht = float(0.25).div(nl.mul(float(1).sub(k)).add(k).mul(nv.mul(float(1).sub(k)).add(k)));
  const fresnel = f0.add(vec3(1).sub(f0).mul(float(1).sub(lh).pow(5)));
  return fresnel.mul(verteilung.mul(sicht).mul(nl)).min(vec3(24));
});

/** Spiegelanteil des Umgebungslichts: flach gesehene glatte Flächen werfen mehr davon zurück. */
export const umgebungsGlanz = Fn(([n, v, rau, f0]: [V3, V3, F, V3]) => {
  const nv = max(dot(n, v), 0);
  const f = float(1).sub(nv).pow(5).mul(float(1).sub(rau));
  return mix(f0, vec3(1), f).mul(float(1).sub(rau.mul(0.6)));
});
