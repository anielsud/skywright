// Node suite: a vehicle's geometry in compiled code (kern/vehicle.cpp, src/vehicleK.js) is its JavaScript's: for every preset,
// the paint bake and today's layout of each of its meshes, every bit; and a parked model's pieces joined as traffic.js joins them.
import * as THREE from 'three';
import { KMOD } from '../../src/kernMod.js';
import { leanBakeOf, leanKind, layout, indicesOf, lodIndicesOf } from '../../src/gfx/layers/vehicle.js';
import { joinK } from '../../src/vehicleK.js';
import { joinPieces } from '../../src/traffic.js';
import { buildDesign } from '../../src/hangar.js';

export const nodeSuite = { files: ['src/vehicleK.js', 'src/kernMod.js', 'kern/vehicle.cpp', 'kern/mem.h', 'kern/common.h', 'vendor/kern/vehicle.js', 'src/gfx/layers/vehicle.js', 'src/gfx/layers/vehicleLean.js', 'src/traffic.js', 'src/liveries.js', 'tools/test/vehiclek.js'] };
export function cases({ presets }) { return presets.map((d) => ({ id: d.name, cost: 2 })); }
const diff = (A, B) => { if (A.length !== B.length) return `${A.length} / ${B.length} long`; let n = 0, f = -1; for (let k = 0; k < A.length; k++) if (A[k] !== B[k] && !(A[k] !== A[k] && B[k] !== B[k])) { n++; if (f < 0) f = k; } return n ? `${n} of ${A.length} differ, first at ${f}: ${A[f]} / ${B[f]}` : ''; };
const run = (g) => { let r; while (!(r = g.next()).done); return r.value; };
const js = (f) => { KMOD.on = false; try { return f(); } finally { KMOD.on = true; } };

export async function runCase(c, { presets }) {
  const root = new THREE.Group(), bad = [], join = [], lay = []; buildDesign(structuredClone(presets.find((d) => d.name === c.id)), root); root.updateMatrixWorld(true); let n = 0, tris = 0, edge = 0, sub = 0, fall = 0, tk = 0, tj = 0; const kinds = new Set(), mats = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || !o.geometry.attributes.position?.count) return; const g = o.geometry, m = o.material, nv = g.attributes.position.count, half = g.index ? 0 : Math.floor(nv / 6) * 3;
    if (g.attributes.normal) { if (!mats.has(m)) mats.set(m, []); const M = o.matrixWorld; mats.get(m).push({ g, m: [...M.elements], nm: [...new THREE.Matrix3().getNormalMatrix(M).elements], flip: M.determinant() < 0 }); }
    const R = half ? [{ part: 3, vs: 0, vc: half, is: 0, ic: half }, { part: 9, vs: half, vc: nv - half, is: 0, ic: nv - half }] : [{ part: 5, vs: 0, vc: nv, is: 0, ic: g.index ? g.index.count : nv }], W = R.map(() => [...o.matrixWorld.elements]);
    const light = (x, y, z) => 0.6 + 0.4 * Math.sin(x + 2 * y + 3 * z), lo = { partK: 1, liv: true, livM: W, light, mats: W };
    { const A = layout(g, R, lo), B = js(() => layout(g, R, lo)); A.buffers.forEach((b, i) => { const d = diff(B.buffers[i], b); if (d) lay.push(`${m.name || m.type} buffer ${i}: ${d}`); }); }
    const kind = leanKind(m); if (!kind) return; kinds.add(kind); const full = indicesOf(g, R, nv), lod = lodIndicesOf(g, R, nv, R.map(() => 1), 0.006), opts = { kind, light: n % 2 ? light : null, mats: W, livM: W, skinM: W, rt: { full: R.map((r) => r.ic / 3), lod: lod.counts } };
    const t0 = performance.now(), A = run(leanBakeOf(m, g, R, full, lod, opts)), t1 = performance.now(), B = js(() => run(leanBakeOf(m, g, R, full, lod, opts))); tk += t1 - t0; tj += performance.now() - t1; n++; tris += A.stats.tris; sub += A.stats.subTris; fall += A.stats.fallbackTris; if (A.stats.edgeArea > 0) edge++;
    const at = (k, a, b) => { const d = diff(a, b); if (d) bad.push(`${m.name || kind} ${k}: ${d}`); };
    A.buffers.forEach((b, i) => at('buffer ' + i, B.buffers[i], b)); for (let k = 0; k < 5; k++) { at('list ' + k, B.full[k], A.full[k]); at('lod ' + k, B.lod[k], A.lod[k]); at('runs ' + k, B.full.runs[k], A.full.runs[k]); at('lod runs ' + k, B.lod.runs[k], A.lod.runs[k]); }
    for (const k in A.stats) if (Math.abs(A.stats[k] - (k === 'verts' ? B.n : B.stats[k])) > 1e-9 * Math.max(1, Math.abs(A.stats[k]))) bad.push(`${kind} ${k}: ${B.stats[k]} / ${A.stats[k]}`);
  });
  let np = 0; for (const P of mats.values()) { const A = joinK(P), B = joinPieces(P); np += P.length; for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) { const d = A[k] && B[k] ? diff(B[k], A[k]) : 'only one has it'; if (d) join.push(`${k}: ${d}`); } }
  return [{ name: `${c.id}: the paint bake is the JavaScript's, every bit`, ok: n > 0 && !bad.length, why: bad.slice(0, 3).join('; ') || `${n} meshes, ${tris} triangles (${sub} by splitting, ${fall} fallback), ${edge} with edges, ${[...kinds].join(' ')}; ${tk.toFixed(0)} ms, JavaScript ${tj.toFixed(0)}` },
    { name: `${c.id}: today's layout is the JavaScript's, every bit`, ok: !lay.length, why: lay.slice(0, 3).join('; ') }, { name: `${c.id}: its pieces joined are the JavaScript's, every bit`, ok: np > 0 && !join.length, why: join.slice(0, 3).join('; ') || `${np} pieces` }];
}
