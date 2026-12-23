// Node suite: the interiors kept clear of other parts in compiled code (kern/cut.cpp) as in JavaScript (src/interior.js): the
// depth of points all round every cockpit's interior, and a vehicle built both ways: the same triangles taken out of the same
// meshes, every corner within 1/100 mm.
import * as THREE from 'three';
import { KMOD } from '../../src/kernMod.js';
import { interiorOf, depthsOf } from '../../src/interior.js';
import { buildDesign } from '../../src/hangar.js';
export const nodeSuite = { files: ['src/interior.js', 'src/obstacles.js', 'src/kernMod.js', 'kern/cut.cpp', 'kern/interior.h', 'kern/simd.h', 'kern/mem.h', 'kern/common.h', 'vendor/kern/works.js', 'kern/works.cpp', 'src/worksK.js', 'src/planeDetail.js', 'src/design.js', 'tools/test/cutk.js'] };
const KINDS = ['Kestrel', 'Twin Pod', 'Dragonfly', 'Chomper', 'Hornet', 'Fireboat', 'Dune Buggy']; // (tubes, tubs, walls and boxes, cockpits set into each other; all 22 presets passed when it was written)
export function cases({ presets }) { return presets.filter((d) => KINDS.includes(d.name)).map((d) => ({ id: d.name, cost: 3 })); }
const build = (d) => { const root = new THREE.Group(), t0 = performance.now(); buildDesign(structuredClone(d), root); root.updateMatrixWorld(true); const ms = []; root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.geometry?.attributes.position) ms.push(o); }); return { root, ms, t: performance.now() - t0 }; };
export async function runCase(c, { presets }) {
  const d = presets.find((q) => q.name === c.id), A = build(d); KMOD.on = false; let B; try { B = build(d); } finally { KMOD.on = true; }
  const bad = []; let cut = 0, n = 0, worst = 0; if (A.ms.length !== B.ms.length) bad.push(`${A.ms.length} meshes / ${B.ms.length}`);
  else A.ms.forEach((m, i) => { const q = B.ms[i], k = m.userData.keptOut || 0; if (k !== (q.userData.keptOut || 0)) return bad.push(`mesh ${i}: ${k} triangles taken out / ${q.userData.keptOut || 0}`); if (!k) return; cut += k; n++;
    const x = m.geometry.index.array, y = q.geometry.index.array; if (x.length !== y.length || x.some((v, j) => v !== y[j])) return bad.push(`mesh ${i}: other triangles (${x.length / 3} / ${y.length / 3})`);
    for (const a in q.geometry.attributes) { const u = m.geometry.attributes[a]?.array, v = q.geometry.attributes[a].array; if (!u || u.length !== v.length || u.constructor !== v.constructor) { bad.push(`mesh ${i}: ${a}`); continue; } let w = 0; for (let j = 0; j < v.length; j++) w = Math.max(w, Math.abs(u[j] - v[j])); worst = Math.max(worst, w); if (!(w < 1e-5)) bad.push(`mesh ${i}: ${a} ${w} apart`); } });
  let pts = 0, far = 0, ins = 0; const P = [], kinds = new Set();
  A.root.traverse((o) => { if (!o.userData.interior?.length && !o.userData.seats?.length) return; const I = interiorOf(o); if (!I) return; for (const r of I.regions) for (const f of r) kinds.add(['plane', 'box', 'tube', 'well'][f.rec[0]]); const b = I.box, L = b.getSize(new THREE.Vector3()), p = []; for (let i = 0; i < 1500; i++) for (const [k, g] of [['x', 0.7548776662], ['y', 0.5698402910], ['z', 0.4301597090]]) p.push(b.min[k] + L[k] * (((i * g) % 1) * 1.1 - 0.05)); P.push(p);
    const D = depthsOf(I, p), v = new THREE.Vector3(); for (let i = 0; i < D.length; i++) { const e = I.f(v.fromArray(p, i * 3)); pts++; if (e > 0) ins++; far = Math.max(far, Math.abs(e - D[i])); } });
  return [{ name: `${c.id}: cut as the JavaScript cuts it`, ok: !bad.length, why: bad.slice(0, 3).join('; ') || `${cut} triangles out of ${n} meshes, at most ${worst.toExponential(1)} m apart; built in ${A.t.toFixed(0)} ms, JavaScript ${B.t.toFixed(0)}` },
    { name: `${c.id}: its interiors' depths`, ok: far < 1e-9, why: `${pts} points (${ins} inside; ${[...kinds].join(' ')}), at most ${far.toExponential(1)} m apart` }];
}
