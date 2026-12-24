// What a part's size does to its mass, strength, engine, wheels and surfaces: the JavaScript kern/bench.h (grown, sized) and kern/made.h were ported from
import * as THREE from 'three';
import { PARTS } from '../../../src/parts.js';
import { partScale } from '../../../src/design.js';

const isFin = (id) => PARTS[id].attach === 'fin';
const volScale = (p) => { const [sx, sy, sz] = partScale(p); return sx * sy * sz; };
// Mass follows what the part is: bodies by volume, wings by area, engines and gear by size² (so thrust/weight stays put)
function massScale(p) {
  const d = PARTS[p.id], [sx, sy, sz] = partScale(p);
  if (d.wing) return (isFin(p.id) ? sy : sx) * sz;
  if (d.engine || d.gear) return Math.cbrt(sx * sy * sz) ** 2;
  return sx * sy * sz;
}
export const partMass = (p) => PARTS[p.id].mass * massScale(p);
export const partHp = (p) => PARTS[p.id].hp * Math.sqrt(massScale(p)); // bigger parts are a bit tougher
export const linScale = (p) => Math.cbrt(volScale(p)); // gear: wheel radius and strut length
// A lifting surface (part-local arrays) after the part is scaled: span/chord stretch area, chord and aspect ratio;
// n comes back pre-divided by scale², so transformDirection(partMatrix) yields R·S⁻¹·n: still perpendicular to the stretched skin.
const _sv = new THREE.Vector3();
export function scaleSurface(s, [sx, sy, sz]) {
  if (sx === 1 && sy === 1 && sz === 1) return s;
  const span = _sv.set(s.s[0] * sx, s.s[1] * sy, s.s[2] * sz).length(), chord = _sv.set(s.f[0] * sx, s.f[1] * sy, s.f[2] * sz).length();
  return { ...s, n: _sv.set(s.n[0] / (sx * sx), s.n[1] / (sy * sy), s.n[2] / (sz * sz)).normalize().toArray(),
    area: s.area * span * chord, chord: s.chord * chord, ar: s.ar && Math.max(1, s.ar * span / chord) };
}
