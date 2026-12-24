// Node suite: a vehicle's geometry in compiled code (kern/vehicle.cpp, src/vehicleK.js) is its JavaScript's: for a preset of each kind,
// the paint bake and today's layout of each of its meshes, every bit; and its pieces joined, every way gather.js joins them, as said the plain way (ref/gather.js).
import * as THREE from 'three';
import { KMOD } from '../../src/kernMod.js';
import { leanBakeOf, leanKind, layout, indicesOf, lodIndicesOf } from '../../src/gfx/layers/vehicle.js';
import { gather, same } from '../../src/gather.js';
import { gatherDiff } from './ref/gather.js';
import { buildDesign, standFit } from '../../src/hangar.js';
import { STOCK_FIT } from '../../src/launchpad.js';
import { analyze } from '../../src/design.js';
import { hull2, standIn, area } from '../../src/farLod.js';
import { outlineK } from '../../src/vehicleK.js';
import { sigOf } from '../../src/cabinLight.js';

export const nodeSuite = { files: ['src/vehicleK.js', 'src/kernMod.js', 'kern/vehicle.cpp', 'kern/mem.h', 'kern/common.h', 'vendor/kern/works.js', 'kern/works.cpp', 'src/worksK.js', 'src/gfx/layers/vehicle.js', 'src/gfx/layers/vehicleLean.js', 'src/gather.js', 'src/bundle.js', 'src/materialMerge.js', 'tools/test/ref/gather.js', 'src/farLod.js', 'src/liveries.js', 'src/cabinLight.js', 'src/hangar.js', 'src/launchpad.js', 'src/parts.js', 'src/design.js', 'tools/test/vehiclek.js'] };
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
    if (g.attributes.normal) { if (!mats.has(m)) mats.set(m, []); const M = o.matrixWorld; mats.get(m).push({ g, m: [...M.elements], nm: [...new THREE.Matrix3().getNormalMatrix(M).elements], turn: M.determinant() < 0 }); }
    const R = half ? [{ part: 3, vs: 0, vc: half, is: 0, ic: half }, { part: 9, vs: half, vc: nv - half, is: 0, ic: nv - half }] : [{ part: 5, vs: 0, vc: nv, is: 0, ic: g.index ? g.index.count : nv }], W = R.map(() => [...o.matrixWorld.elements]);
    const light = (x, y, z) => 0.6 + 0.4 * Math.sin(x + 2 * y + 3 * z), lo = { partK: 1, liv: true, livM: W, light, mats: W };
    { const A = layout(g, R, lo), B = js(() => layout(g, R, lo)); A.buffers.forEach((b, i) => { const d = diff(B.buffers[i], b); if (d) lay.push(`${m.name || m.type} buffer ${i}: ${d}`); }); }
    const kind = leanKind(m); if (!kind) return; kinds.add(kind); const full = indicesOf(g, R, nv), lod = lodIndicesOf(g, R, nv, R.map(() => 1), 0.006), opts = { kind, light: n % 2 ? light : null, mats: W, livM: W, skinM: W, rt: { full: R.map((r) => r.ic / 3), lod: lod.counts } };
    const t0 = performance.now(), A = run(leanBakeOf(m, g, R, full, lod, opts)), t1 = performance.now(), B = js(() => run(leanBakeOf(m, g, R, full, lod, opts))); tk += t1 - t0; tj += performance.now() - t1; n++; tris += A.stats.tris; sub += A.stats.subTris; fall += A.stats.fallbackTris; if (A.stats.edgeArea > 0) edge++;
    const at = (k, a, b) => { const d = diff(a, b); if (d) bad.push(`${m.name || kind} ${k}: ${d}`); };
    A.buffers.forEach((b, i) => at('buffer ' + i, B.buffers[i], b)); for (let k = 0; k < 5; k++) { at('list ' + k, B.full[k], A.full[k]); at('lod ' + k, B.lod[k], A.lod[k]); at('runs ' + k, B.full.runs[k], A.full.runs[k]); at('lod runs ' + k, B.lod.runs[k], A.lod.runs[k]); }
    for (const k in A.stats) if (Math.abs(A.stats[k] - (k === 'verts' ? B.n : B.stats[k])) > 1e-9 * Math.max(1, Math.abs(A.stats[k]))) bad.push(`${kind} ${k}: ${B.stats[k]} / ${A.stats[k]}`);
  });
  /* far stand-ins: the outline of each mesh along each axis, and the whole one's faces */
  let hulls = ''; root.traverse((o) => { const p = o.isMesh && o.geometry.attributes.position?.array; if (p) for (const [u, w] of [[0, 1], [1, 2], [2, 0]]) if (JSON.stringify(outlineK(p, u, w)) !== JSON.stringify(hull2(p, u, w))) hulls = `${o.material.name || 'a mesh'} along ${u}${w}`; if (p && area(o.geometry) !== js(() => area(o.geometry))) hulls ||= 'an area'; });
  const FA = standIn(root.children, root), FB = js(() => standIn(root.children, root)); if (JSON.stringify(FA) !== JSON.stringify(FB)) hulls ||= 'the stand-in';
  /* (every other one with a colour, so that some are short of it; placed and thinned as a parked model's, then as a vehicle's own: mirrored, doubled, with one value for all) */
  let np = 0; for (const P of mats.values()) { np += P.length; const ways = { placed: (q) => ({ A: q.g.attributes, ix: q.g.index, m: q.m, nm: q.nm, turn: q.turn }), thinned: (q) => ({ A: q.g.attributes, ix: q.g.index, m: q.m, nm: q.nm, turn: q.turn, thin: true }), 'one value': (q, i) => ({ A: { ...q.g.attributes, color: same([0.2, 0.4, i]), cabinSun: same([1, 0.5, 0, 0], { itemSize: 4, normalized: true, array: new Int8Array(0) }) }, ix: q.g.index, mirror: !!(i & 1), turn: !!(i & 1), two: !!(i & 2) }), 'as it is': (q) => ({ A: q.g.attributes, ix: q.g.index }) };
    const sig = (q) => Object.keys(q.g.attributes).sort().join(), alike = P.filter((q) => sig(q) === sig(P[0])); for (const w in ways) { const L = alike.map(ways[w]), G = gather(L); for (const d of gatherDiff(L, G)) join.push(`${w}: ${d}`); if (w === 'as it is' && G.lent !== (L.length === 1)) join.push('lent'); } }
  const all = []; root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material) && o.geometry.attributes.position) all.push(o); }); const sig = () => sigOf(all, [], new Map(), new THREE.Matrix4()), SA = sig(), SB = js(sig);
  return [{ name: `${c.id}: its cabin's fingerprint is the JavaScript's`, ok: SA === SB, why: `${SA} / ${SB}` }, { name: `${c.id}: the paint bake is the JavaScript's, every bit`, ok: n > 0 && !bad.length, why: bad.slice(0, 3).join('; ') || `${n} meshes, ${tris} triangles (${sub} by splitting, ${fall} fallback), ${edge} with edges, ${[...kinds].join(' ')}; ${tk.toFixed(0)} ms, JavaScript ${tj.toFixed(0)}` },
    { name: `${c.id}: its far stand-in is the JavaScript's`, ok: !hulls && FA.length > 0, why: hulls || `${FA.length} faces` },
    { name: `${c.id}: today's layout is the JavaScript's, every bit`, ok: !lay.length, why: lay.slice(0, 3).join('; ') }, { name: `${c.id}: its pieces joined are what was asked for`, ok: np > 0 && !join.length, why: join.slice(0, 3).join('; ') || `${np} pieces` }];
}
