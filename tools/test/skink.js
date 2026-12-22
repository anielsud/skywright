// Node suite: bodies blended into what's mounted on them in compiled code (kern/skin.cpp, src/skinK.js) as in JavaScript (src/skinBlend.js
// project): every projection a preset's build asks for, both ways, every bit.
import * as THREE from 'three';
import { KMOD } from '../../src/kernMod.js';
import { PROJECT } from '../../src/skinBlend.js';
import { PARTS } from '../../src/parts.js';
import { buildDesign } from '../../src/hangar.js';
export const nodeSuite = { files: ['src/skinBlend.js', 'src/skinK.js', 'src/kept.js', 'src/simplifyK.js', 'src/kernMod.js', 'src/partDetail.js', 'src/parts.js', 'kern/skin.cpp', 'kern/mem.h', 'kern/common.h', 'vendor/kern/skin.js', 'src/design.js', 'tools/test/skink.js'] };
const KINDS = ['Kestrel', 'Viper', 'Twin Pod', 'Jumbo', 'Centipede', 'Kite', 'Hornet']; // (pods, pedestals of each canopy, sponsons, seams; all 22 presets passed when it was written)
export function cases({ presets }) { return presets.filter((d) => KINDS.includes(d.name)).map((d) => ({ id: d.name, cost: 3 })).concat({ id: 'made up', cost: 2 }); }
const diff = (A, B) => { let n = 0, f = -1; for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) { n++; if (f < 0) f = i; } return n ? `${n} of ${A.length} differ, first at ${f}: ${A[f]} / ${B[f]}` : ''; };
export async function runCase(c, { presets }) {
  if (c.id === 'made up') return madeUp();
  const bad = [], kinds = new Set(); let n = 0, pts = 0, moved = 0, tk = 0, tj = 0;
  PROJECT.watch = (go, U, P, N) => { const p = P.slice(), m = N.slice(); KMOD.on = false; let t = performance.now(), B; try { B = go(p, m); } finally { KMOD.on = true; } tj += performance.now() - t; t = performance.now(); const A = go(P, N); tk += performance.now() - t;
    n++; pts += A.length; for (const v of A) if (v) moved++; for (const F of U.fields) kinds.add(F.kind); for (const [k, x, y] of [['points', p, P], ['normals', m, N], ['moved', B, A]]) { const d = diff(x, y); if (d) bad.push(`${k}: ${d}`); } return A; };
  try { buildDesign(structuredClone(presets.find((d) => d.name === c.id)), new THREE.Group()); } finally { PROJECT.watch = null; }
  return [{ name: `${c.id}: its skins are the JavaScript's, every bit`, ok: !bad.length, why: bad.slice(0, 3).join('; ') || `${n} skins, ${pts} points, ${moved} moved (${[...kinds].join(' ')}); ${tk.toFixed(1)} ms, JavaScript ${tj.toFixed(1)}` }];
}
// what no preset has: a wing of each planform, a fin, a mast, two bodies side by side, on a tube of points round a body with a rise
function madeUp() {
  const at = (x, y, z, r = 0) => { const o = new THREE.Group(); o.position.set(x, y, z); o.rotation.set(r, r * 0.7, r * 0.3); o.updateMatrixWorld(true); return o; };
  const body = (x, y) => { const o = at(x, y, 0, 0.1), skin = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 8)); o.add(skin); o.updateMatrixWorld(true); o.userData.body = { prof: [[-4, 0.05], [-3, 0.5], [0, 0.7], [3, 0.4], [4, 0.1]], sx: 1, sy: 1.1, yOff: (z) => 0.05 * z, segs: 24, skin }; return PROJECT.bodyField(o); };
  const B = body(0, 0), wings = Object.keys(PARTS).filter((k) => PARTS[k].wing), pick = [wings.find((k) => PARTS[k].wing.planform === 'ellipse'), wings.find((k) => PARTS[k].wing.planform !== 'ellipse' && PARTS[k].attach !== 'fin'), wings.find((k) => PARTS[k].attach === 'fin')].filter(Boolean), out = [];
  const F = [...pick.map((id, i) => { const o = PARTS[id].attach === 'fin' ? at(0.72, -0.8, 0.5, 0.05) : at(-1, 0.1 * i, i - 1.5, 0.05 * i); o.add(new THREE.Mesh(new THREE.BoxGeometry(6, 6, 6))); o.updateMatrixWorld(true); return [`wing ${id}`, { ...PROJECT.wingField(o, id), k: 0.2, reach: 0.4, stop: 'in' }]; }), ['mast', { ...PROJECT.coneField(at(0, 0.8, 0.5, 0.1), -0.8, 0.3, 0.6, 0.15), k: 0.2, reach: 0.9 }], ['body', { ...body(1.1, 0.1), k: 0.3, reach: 0.27, stop: 'bis' }]];
  for (const f of F) f[1].box = f[1].box.clone().expandByScalar(0.3);
  for (const [name, list] of [...F.map(([k, f]) => [k, [f]]), ['all of them', F.map((f) => f[1])]]) {
    const U = PROJECT.makeUnion(B, list), n = 4000, P = new Float32Array(n * 3), N = new Float32Array(n * 3), v = new THREE.Vector3(); for (let i = 0; i < n; i++) { const z = -3.9 + 7.8 * i / n, a = i * 2.39996, r = B.T.at(z); v.set(Math.cos(a) * r, Math.sin(a) * r * 1.1 + 0.05 * z, z).applyMatrix4(B.W).toArray(P, i * 3); v.set(Math.cos(a), Math.sin(a), 0).transformDirection(B.W).toArray(N, i * 3); }
    const p = P.slice(), m = N.slice(), A = PROJECT.push(U, B, P, N, {}); KMOD.on = false; let J; try { J = PROJECT.push(U, B, p, m, {}); } finally { KMOD.on = true; } let mv = 0; for (const x of A) if (x) mv++; const Q = Float64Array.from(p, (x, i) => x + (i % 7) * 0.013), D = U.ats(Q); KMOD.on = false; let DJ; try { DJ = U.ats(Q); } finally { KMOD.on = true; } const d = diff(p, P) || diff(m, N) || diff(J, A) || diff(DJ, D); out.push({ name: `made up, ${name}: the JavaScript's, every bit`, ok: !d && mv > 20, why: d || `${mv} of ${n} moved` });
  }
  return out;
}
