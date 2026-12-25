// What showed of a frame, as the page worked it out before it was compiled (src/aircraft.js seen(), src/sonic.js): kept to compare with (tools/test/smallk.js). solos: a vehicle's loose pieces, or stand-ins with the same fields.
import * as THREE from 'three';
import { SOLO } from '../../../src/solo.js';
import { clamp } from '../../../src/noise.js';
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// flames, their cores and the wingtip lamps (aircraft.js)
export function shownRef(ac, solos) {
  const of = (i, what) => solos.filter((q) => q.part === i && q.what === what);
  for (const p of ac.parts) {
    if (!p.alive) continue; const e = p.engine;
    if (e) for (const q of of(p.i, SOLO.FLAME)) { q.clear = e.flame; (q.scale ||= new THREE.Vector3()).set(1, 0.8 + 0.3 * e.flare, 1); q.seen = q.clear > 0.02; for (const c of of(p.i, SOLO.CORE)) { c.clear = e.core; c.seen = q.seen; } }
    if (p.light?.type === 'nav') for (const q of of(p.i, SOLO.BULB)) q.seen = p.light.color !== 0xffffff || (ac.time % 1.2) < 0.08;
  }
}
// a vehicle's size about its middle (SonicFX): [nose, length, width, height]
export function sizeRef(ac) {
  const { min, max } = ac.extent(false, true), c = ac.com, none = !(min.z <= max.z), minZ = none ? -ac.radius : min.z - c.z, maxZ = none ? ac.radius : max.z - c.z, reach = (k) => (none ? 0.5 : Math.max(0.5, c[k] - min[k], max[k] - c[k]));
  return [minZ, Math.max(2, maxZ - minZ), reach('x'), reach('y')];
}
// how strongly a shock diamond shows (SonicFX.shown), r: the flicker's draw
export function diamondRef(ac, p, f, r) {
  const dead = ac.dead || !ac.root.visible, M = dead ? 0 : ac.mach || 0, on = p.alive && !dead && f.seen ? f.clear : 0, k = on * (0.45 + 0.55 * smooth(0.6, 1.4, M)) * (0.85 + r * 0.3);
  return [k > 0.03, Math.min(1, k * 1.2)];
}
