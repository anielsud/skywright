// Node suite: a finished vehicle's meshes merged from its tree (kern/tree.cpp, src/treeK.js): the same meshes gone, the same made on the same pieces, and
// every number of them, as the JavaScript it was said (ref/merge.js); its shapes joined as asked (vehiclek has that on its own).
import * as THREE from 'three';
import { mergeStatic } from '../../src/planeDetail.js';
import { gather } from '../../src/gather.js';
import { buildDesign } from '../../src/hangar.js';
import { dent, undent, refaced } from '../../src/treeK.js';
import { mergeRef } from './ref/merge.js';
export const nodeSuite = { files: ['kern/tree.cpp', 'src/treeK.js', 'kern/works.cpp', 'kern/vehicle.cpp', 'vendor/kern/works.js', 'src/planeDetail.js', 'src/partDetail.js', 'src/gather.js', 'src/worksK.js', 'src/hangar.js', 'tools/test/ref/merge.js', 'tools/test/treek.js'] };
export const cases = ({ presets }) => presets.map((d) => ({ id: d.name, cost: 2 }));
// every mesh knocked, where it is and out of reach: its points and normals as aircraft.js had them (three's own sums), rough only by a little, and mended as it was
function dents(root) {
  const bad = [], at = new THREE.Vector3(), way = new THREE.Vector3(0.3, -0.9, 0.2), v = new THREE.Vector3(), inv = new THREE.Matrix4(), lp = new THREE.Vector3(), ld = new THREE.Vector3(); let n = 0, moved = 0; root.updateMatrixWorld(true);
  const same = (a, b) => a.length === b.length && a.every((x, i) => Object.is(x, b[i])), seen = new Set();
  root.traverse((o) => { const g = o.geometry, P = g?.attributes.position, N = g?.attributes.normal; if (!o.isMesh || o.isSkinnedMesh || !P?.count || !N || seen.has(P)) return; seen.add(P); const p0 = P.array.slice(), n0 = N.array.slice(), amount = 0.1 + 0.1 * (n % 5), radius = 0.6 + amount * 3, name = o.material.name || o.material.type;
    at.fromBufferAttribute(P, (n * 37) % P.count).applyMatrix4(o.matrixWorld).x += 0.05; inv.copy(o.matrixWorld).invert(); lp.copy(at).applyMatrix4(inv); ld.copy(way).transformDirection(inv); const ref = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p0.slice(), 3)); if (g.index) ref.setIndex(new THREE.BufferAttribute(g.index.array.slice(), 1)); const R = ref.attributes.position, close = [];
    for (let i = 0; i < R.count; i++) { v.fromBufferAttribute(R, i); const d = v.distanceTo(lp); if (d > radius) continue; const f = (1 - d / radius) ** 2 * amount; close.push([i, f]); v.addScaledVector(ld, f); R.setXYZ(i, v.x, v.y, v.z); } ref.computeVertexNormals(); n++; moved += close.length;
    if (dent(o, at.clone().addScalar(1e4), way, amount) || P.undented) bad.push(`${name}: dented from afar`); if (!!dent(o, at, way, amount, 0) !== close.length > 0) bad.push(`${name}: reached or not`); refaced(o); if (!same(P.array, R.array)) bad.push(`${name}: points`); if (N.array.some((x, i) => x !== ref.attributes.normal.array[i])) bad.push(`${name}: normals`);
    if (close.length) { undent(o); dent(o, at, way, amount); if (close.some(([i, f]) => [0, 1, 2].some((c) => !(Math.abs(P.array[i * 3 + c] - R.array[i * 3 + c]) <= f * 0.2 + 1e-5)))) bad.push(`${name}: too rough`); if (close.length > 20 && same(P.array, R.array)) bad.push(`${name}: not rough`); undent(o); if (!same(P.array, p0) || !same(N.array, n0)) bad.push(`${name}: not mended`); } });
  return { ok: n > 0 && moved > 0 && !bad.length, why: bad.length ? `${bad.length}: ${bad.slice(0, 4).join('; ')}` : `${n} meshes, ${moved} points moved` };
}
export function runCase(c, { presets }) {
  const root = new THREE.Group(), objs = buildDesign(structuredClone(presets.find((d) => d.name === c.id)), root).parts, bad = [], R = mergeRef(objs, root); let n = 0, tris = 0, mirrored = 0;
  const want = R.made.map((q) => { const g = gather(q.shapes).geometry; mirrored += q.shapes.filter((s) => s.turn).length; return { ...q, ix: g.index.array.slice(), A: Object.fromEntries(Object.entries(g.attributes).map(([k, a]) => [k, { a: a.array.slice(), z: a.itemSize, n: a.normalized }])) }; }), had = new Map(R.made.map((q) => [q.on, new Set(q.on.children)]));
  const t0 = performance.now(); mergeStatic(objs, root); const ms = performance.now() - t0;
  if (R.gone.some((o) => o.parent && !R.gone.includes(o.parent))) bad.push('one still there'); const left = new Set(R.gone); let extra = 0; for (const q of had.values()) for (const o of q) if (o.isMesh && !left.has(o) && !o.parent) extra++; if (extra) bad.push(`${extra} gone too many`);
  const fresh = new Map(); for (const [on, was] of had) fresh.set(on, on.children.filter((o) => !was.has(o)));
  for (const w of want) {
    const m = fresh.get(w.on).shift(); if (!m) { bad.push('one not made'); continue; } n++; tris += w.ix.length / 3; const g = m.geometry, A = g.attributes;
    if (m.material !== w.mat || !!m.userData.near !== w.near || !!m.userData.planeLight !== w.light || !m.userData.cosmetic) bad.push(`${w.mat.name || w.mat.type}: painted or marked otherwise`);
    const alike = (k, a, b) => { if (a.constructor !== b.constructor || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]))) bad.push(`${w.mat.name || w.mat.type} ${k}: ${a.length} / ${b.length}${a.length === b.length ? `, ${a.filter((v, i) => !Object.is(v, b[i])).length} differ` : ''}`); };
    alike('corners', w.ix, g.index.array); if (Object.keys(A).sort().join() !== Object.keys(w.A).sort().join()) bad.push(`has ${Object.keys(A)}, not ${Object.keys(w.A)}`); else for (const k in w.A) { alike(k, w.A[k].a, A[k].array); if (A[k].itemSize !== w.A[k].z || A[k].normalized !== w.A[k].n) bad.push(k + ' stored otherwise'); }
  }
  const D = dents(root);
  for (const L of fresh.values()) if (L.length) bad.push(`${L.length} more made`);
  return [{ name: `${c.id}: merged as the JavaScript did, every bit`, ok: n > 0 && !bad.length, why: bad.length ? `${bad.length}: ${bad.slice(0, 4).join('; ')}` : `${R.gone.length} meshes into ${n}, ${tris} triangles, ${mirrored} mirrored, ${ms.toFixed(1)} ms` }, { name: `${c.id}: dented and mended as the JavaScript did`, ...D }];
}
