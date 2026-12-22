// Node suite: a mesh simplified in compiled code (kern/simplify.cpp) is meshoptimizer's own answer (vendor/addons/
// meshopt_simplifier.module.js), the same corners in the same order: every mesh of a few vehicles as each of its callers asks
// (the parked planes and the player's parts, the chase view's lists, a crew figure's levels), and shapes made to be awkward.
import * as THREE from 'three';
import { MeshoptSimplifier as MS } from '../../vendor/addons/meshopt_simplifier.module.js';
import { KMOD } from '../../src/kernMod.js';
import { simplifier, contentHash } from '../../src/simplifyK.js';
import { mergeVertices } from '../../src/mergeVerts.js';
import { lodIndicesOf } from '../../src/gfx/layers/vehicle.js';
import { buildDesign } from '../../src/hangar.js';
import { batchAircraft } from '../../src/acBatch.js';

export const nodeSuite = { files: ['src/simplifyK.js', 'src/simplified.js', 'src/meshSimplify.js', 'src/crewLod.js', 'kern/simplify.cpp', 'kern/mem.h', 'kern/common.h', 'vendor/kern/simplify.js', 'vendor/addons/meshopt_simplifier.module.js', 'src/gfx/layers/vehicle.js', 'tools/test/simplifyk.js'] };
export function cases({ presets }) { return [{ id: 'odd shapes' }, ...presets.filter((d) => ['Kestrel', 'Dune Buggy', 'Jumbo', 'Dragonfly'].includes(d.name)).map((d) => ({ id: d.name, cost: 4 }))]; }
const NONE = { get() {}, set() {} };
const ASKS = [[3, [0.02, 0.02, 0.02], 0.004, []], [5, [0.05, 0.05, 0.05, 0.05, 0.05], 0.006, ['Permissive']], [6, [0.02, 0.02, 0.02, 0.1, 0.1, 0.1], 0.015, []]];
export async function runCase(c, { presets }) {
  await MS.ready; const L = [], bad = []; let left = 0, n = 0, tris = 0, tk = 0, tj = 0, lists = 0;
  if (c.id === 'odd shapes') {
    let q = 7; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, soup = (k, v) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: v * 3 }, () => Math.round(rnd() * 9) / 100 - 0.04), 3)); g.setIndex(Array.from({ length: k * 3 }, () => Math.floor(rnd() * v))); g.computeVertexNormals(); return g; };
    for (const [k, v] of [[1, 3], [40, 12], [300, 90], [2000, 700], [2000, 60]]) L.push(soup(k, v)); L.push(new THREE.PlaneGeometry(1, 1, 40, 40), new THREE.SphereGeometry(0.3, 60, 40), new THREE.TorusKnotGeometry(0.4, 0.1, 200, 16), new THREE.CylinderGeometry(0.2, 0.2, 1, 90, 8), new THREE.BoxGeometry(1, 1, 1, 9, 9, 9));
  } else { const root = new THREE.Group(); buildDesign(structuredClone(presets.find((d) => d.name === c.id)), root); root.traverse((o) => { const g = o.geometry; if (!o.isMesh || !g.attributes.position?.count || !g.attributes.normal || !(g.attributes.position.array instanceof Float32Array) || g.attributes.position.isInterleavedBufferAttribute) return; L.push(g.index ? g : mergeVertices(g));
    if (g.index?.count >= 48) { const nv = g.attributes.position.count, R = [{ part: 0, vs: 0, vc: nv, is: 0, ic: g.index.count }], A = lodIndicesOf(g, R, nv, [1.5], 0.006); KMOD.on = false; const B = lodIndicesOf(g, R, nv, [1.5], 0.006); KMOD.on = true; lists++; if (A.length !== B.length || A.some((v, i) => v !== B[i])) bad.push(`a chase view's list (${g.index.count / 3} triangles)`); } });
    /* (as it is drawn: a cockpit's pieces are one part there, with over a hundred vertices in one place) */
    for (const b of batchAircraft({ root, parts: root.children.map((obj) => ({ obj })) }).batches) { const G = b.geometry, A = G.attributes; if (!G.index || !A.normal) continue; for (const q of b._geometryInfo) { if (!(q.indexCount > 0)) continue; const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) if (A[k]) g.setAttribute(k, new THREE.BufferAttribute(A[k].array.slice(q.vertexStart * A[k].itemSize, (q.vertexStart + q.vertexCount) * A[k].itemSize), A[k].itemSize)); g.setIndex(Array.from(G.index.array.subarray(q.indexStart, q.indexStart + q.indexCount), (v) => v - q.vertexStart)); L.push(g); } } }
  for (const g of L) for (const [w, wt, err, fl] of ASKS) {
    if (!g.index.count) continue; // (a mesh without triangles: nothing to ask)
    const A = g.attributes, nv = A.position.count, at = new Float32Array(nv * w), ix = new Uint32Array(g.index.array); for (let i = 0; i < nv; i++) { at.set([A.normal.getX(i), A.normal.getY(i), A.normal.getZ(i)], i * w); for (let k = 3; k < w; k++) at[i * w + k] = k < 5 && A.uv ? (k === 3 ? A.uv.getX(i) : A.uv.getY(i)) : (i % 7) / 7; }
    const t0 = performance.now(), K = simplifier(A.position.array, [{ a: at, n: w }], wt, fl.length > 0).part(ix, 0, ix.length, 0, nv, err, NONE), t1 = performance.now(), [J] = MS.simplifyWithAttributes(ix, A.position.array, 3, at, w, wt, null, 0, err, ['ErrorAbsolute', ...fl]); tk += t1 - t0; tj += performance.now() - t1; n++; tris += ix.length / 3;
    if (!K) left++; else if (K.length !== J.length || K.some((v, i) => v !== J[i])) bad.push(`${ix.length / 3} triangles, ${w} numbers a vertex: ${K.length / 3} left, meshoptimizer ${J.length / 3}`);
  }
  { // two at once, and a key made between a mesh's parts (a part left to meshoptimizer asks again in the middle of a list): each its own answer
    const T = [new THREE.SphereGeometry(0.3, 60, 40), new THREE.TorusKnotGeometry(0.4, 0.1, 200, 16)], ask = (g) => { const S = simplifier(g.attributes.position.array, [{ a: g.attributes.normal.array, n: 3 }], ASKS[0][1], false), I = S.list(g.index.array); return () => S.part(I, 0, g.index.count, 0, g.attributes.position.count, 0.004, NONE).join(); };
    const alone = T.map((g) => ask(g)()), both = T.map(ask); for (const k of [0, 1, 1, 0]) { contentHash([new Float32Array(9e4).fill(k + 7)]); if (both[k]() !== alone[k]) bad.push('a mesh with another asked for between'); }
  }
  const u = Float32Array.from([1, 2, 3, 4, 5]), h = contentHash([u]), keys = new Set([h, ...[0, 1, 2, 3, 4].map((k) => { const v = u.slice(); v[k] += 1e-6; return contentHash([v]); }), contentHash([u.slice(0, 4)]), contentHash([u.slice(0, 4), u.slice(4)])]);
  return [{ name: `${c.id}: simplified as meshoptimizer does, every corner`, ok: n > 0 && !bad.length && (c.id === 'odd shapes' || left === 0), why: bad.slice(0, 3).join('; ') || `${n} meshes, ${tris} triangles, ${lists} chase view's lists, ${left} left to it; ${tk.toFixed(0)} ms, meshoptimizer ${tj.toFixed(0)}` }, { name: `${c.id}: a content's key is its own`, ok: keys.size === 8 && h === contentHash([u.slice()]), why: `${keys.size} of 8` }];
}
