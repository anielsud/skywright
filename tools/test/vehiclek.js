// Node suite: a vehicle's geometry in compiled code (kern/vehicle.cpp, src/vehicleK.js) is its JavaScript's: for a preset of each kind,
// the paint bake and today's layout of each of its meshes, every bit; and a parked model's pieces joined as traffic.js joins them.
import * as THREE from 'three';
import { KMOD } from '../../src/kernMod.js';
import { leanBakeOf, leanKind, layout, indicesOf, lodIndicesOf } from '../../src/gfx/layers/vehicle.js';
import { joinPieces } from '../../src/traffic.js';
import { buildDesign, standFit } from '../../src/hangar.js';
import { STOCK_FIT } from '../../src/launchpad.js';
import { analyze } from '../../src/design.js';
import { cast } from '../../src/planeDetail.js';
import { hull2, standIn, area } from '../../src/farLod.js';
import { joinK, outlineK } from '../../src/vehicleK.js';
import { sigOf } from '../../src/cabinLight.js';

export const nodeSuite = { files: ['src/vehicleK.js', 'src/rayK.js', 'src/planeDetail.js', 'src/kernMod.js', 'kern/rays.cpp', 'vendor/kern/rays.js', 'kern/vehicle.cpp', 'kern/mem.h', 'kern/common.h', 'vendor/kern/vehicle.js', 'src/gfx/layers/vehicle.js', 'src/gfx/layers/vehicleLean.js', 'src/traffic.js', 'src/farLod.js', 'src/liveries.js', 'src/cabinLight.js', 'src/hangar.js', 'src/launchpad.js', 'src/parts.js', 'src/design.js', 'tools/test/vehiclek.js'] };
const KINDS = ['Kestrel', 'Centipede', 'Dune Buggy', 'Sport Bike', 'Jumbo', 'Speedboat', 'Dragonfly', 'SR-71 Blackbird']; // (every kind of vehicle, every lean kind of paint; all 22 presets passed when it was written)
export function cases({ presets }) { return presets.filter((d) => KINDS.includes(d.name)).map((d) => ({ id: d.name, cost: 3 })).concat({ id: 'the stock rocket', cost: 1 }); }
const diff = (A, B) => { if (A.length !== B.length) return `${A.length} / ${B.length} long`; let n = 0, f = -1; for (let k = 0; k < A.length; k++) if (A[k] !== B[k] && !(A[k] !== A[k] && B[k] !== B[k])) { n++; if (f < 0) f = k; } return n ? `${n} of ${A.length} differ, first at ${f}: ${A[f]} / ${B[f]}` : ''; };
const run = (g) => { let r; while (!(r = g.next()).done); return r.value; };
const js = (f) => { KMOD.on = false; try { return f(); } finally { KMOD.on = true; } };

// the launch pad's stand is sized by the stock Rocket's kept measurements (launchpad.js STOCK_FIT): they're the built one's
function stock(presets) {
  const v = new THREE.Group(); buildDesign(presets.find((d) => analyze(d).vertical), v, { near: false }); v.rotation.x = Math.PI / 2; v.updateMatrixWorld(true);
  const f = standFit(v), A = { c: { x: f.c.x, z: f.c.z }, Rf: f.Rf, yRest: f.yRest, y0: f.y0, y1: f.y1, reach: f.reach }, flat = (o) => [o.c.x, o.c.z, o.Rf, o.yRest, o.y0, o.y1, o.reach], a = flat(A), b = flat(STOCK_FIT);
  return [{ name: "the launch pad's kept measurements are the stock Rocket's", ok: a.every((x, i) => Math.abs(x - b[i]) < 1e-6), why: `launchpad.js STOCK_FIT should be ${JSON.stringify(A)}` }];
}
export async function runCase(c, { presets }) {
  if (c.id === 'the stock rocket') return stock(presets);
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
  /* rays: at the vehicle from round it, both ways of culling, a short reach among them */
  const rays = []; { const ms = []; root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !Array.isArray(o.material) && o.geometry.attributes.position?.count) ms.push(o); }); const B = new THREE.Box3().setFromObject(root), C = B.getCenter(new THREE.Vector3()), R = B.getSize(new THREE.Vector3()).length() / 2; let hits = 0; const N = 160;
    for (let i = 0; i < N; i++) { const a = i * 2.39996, y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), from = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r).multiplyScalar(R).add(C), to = C.clone().add(new THREE.Vector3(Math.sin(i * 7.1), Math.sin(i * 3.3), Math.sin(i * 5.7)).multiplyScalar(R * 0.4)), dir = to.sub(from).normalize(), far = i % 5 ? Infinity : R * 0.8, both = i % 2 === 1;
      const A = cast(ms, from, dir, far, both), Q = js(() => cast(ms, from, dir, far, both)); if (A) hits++; if (!A !== !Q || (A && (A.d !== Q.d || A.m !== Q.m || !A.p.equals(Q.p) || !A.n.equals(Q.n) || A.uv1?.x !== Q.uv1?.x || A.uv1?.y !== Q.uv1?.y))) rays.push(i); }
    rays.note = `${hits} of ${N} rays hit, ${ms.length} meshes`; if (!hits) rays.push('none hit'); }
  /* far stand-ins: the outline of each mesh along each axis, and the whole one's faces */
  let hulls = ''; root.traverse((o) => { const p = o.isMesh && o.geometry.attributes.position?.array; if (p) for (const [u, w] of [[0, 1], [1, 2], [2, 0]]) if (JSON.stringify(outlineK(p, u, w)) !== JSON.stringify(hull2(p, u, w))) hulls = `${o.material.name || 'a mesh'} along ${u}${w}`; if (p && area(o.geometry) !== js(() => area(o.geometry))) hulls ||= 'an area'; });
  const FA = standIn(root.children, root), FB = js(() => standIn(root.children, root)); if (JSON.stringify(FA) !== JSON.stringify(FB)) hulls ||= 'the stand-in';
  let np = 0; for (const P of mats.values()) { const A = joinK(P), B = joinPieces(P); np += P.length; for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) { const d = A[k] && B[k] ? diff(B[k], A[k]) : 'only one has it'; if (d) join.push(`${k}: ${d}`); } }
  const all = []; root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material) && o.geometry.attributes.position) all.push(o); }); const sig = () => sigOf(all, [], new Map(), new THREE.Matrix4()), SA = sig(), SB = js(sig);
  return [{ name: `${c.id}: its cabin's fingerprint is the JavaScript's`, ok: SA === SB, why: `${SA} / ${SB}` }, { name: `${c.id}: the paint bake is the JavaScript's, every bit`, ok: n > 0 && !bad.length, why: bad.slice(0, 3).join('; ') || `${n} meshes, ${tris} triangles (${sub} by splitting, ${fall} fallback), ${edge} with edges, ${[...kinds].join(' ')}; ${tk.toFixed(0)} ms, JavaScript ${tj.toFixed(0)}` },
    { name: `${c.id}: its far stand-in is the JavaScript's`, ok: !hulls && FA.length > 0, why: hulls || `${FA.length} faces` },
    { name: `${c.id}: today's layout is the JavaScript's, every bit`, ok: !lay.length, why: lay.slice(0, 3).join('; ') }, { name: `${c.id}: rays hit what the JavaScript's do, every bit`, ok: !rays.length, why: rays.length ? `${rays.length} differ, first ray ${rays[0]}` : rays.note }, { name: `${c.id}: its pieces joined are the JavaScript's, every bit`, ok: np > 0 && !join.length, why: join.slice(0, 3).join('; ') || `${np} pieces` }];
}
