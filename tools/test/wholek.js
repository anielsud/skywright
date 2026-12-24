// Node suite: whole vehicles built in compiled code (kern/build/, src/shop.js) against the JavaScript that builds them out of objects, a step at a time: the same
// meshes, each where it was, every number of them to a hundredth of a millimetre or so, painted and shown alike.
import * as THREE from 'three';
import { partMatrix } from '../../src/design.js';
import { PARTS } from '../../src/parts.js';
import { FILE_ } from '../../src/partModels.js';
import { assembleGen } from '../../src/planeDetail.js';
import { keepOut } from '../../src/interior.js';
import { FITTINGS, kitMaterial, kitSlot } from '../../src/partDetail.js';
import { mergeStatic } from '../../src/planeDetail.js';
import { batchAircraft } from '../../src/acBatch.js';
import { LIVERY, RELIEF_K, SHARED, TINTED, innermost } from '../../src/materialMerge.js';
import { JOIN } from '../../src/skinBlend.js';
import { Shop } from '../../src/shop.js';
import { MADE } from './fitk.js';
import { tableOf } from '../models/table.mjs';
export const nodeSuite = { files: ['kern/build/tree.h', 'kern/build/joins.h', 'kern/build/tub.h', 'kern/build/defs.h', 'kern/build/paint.h', 'kern/build/tags.h', 'kern/works.cpp', 'vendor/kern/works.js', 'src/shop.js', 'src/paints.js', 'src/planeDetail.js', 'src/skinBlend.js', 'tools/test/wholek.js'] };
const STEPS = ['joined', 'fitted', 'cut out of its cabins', 'crewed', 'drawn'];
const at = (id, x, y, z, parent = 0, o = {}) => ({ id, pos: [x, y, z], quat: [0, 0, 0, 1], mirror: false, color: 0x3366aa, parent, ...o });
// what no stock vehicle has: fitk.js's, and two cockpits in each other
const MORE = [...MADE, { name: 'two cockpits in one', parts: [at('fus_light', 0, 0, 0, -1), at('ck_bubble', -0.25, 0.4, -0.5), at('ck_bubble', 0.25, 0.42, -0.3), at('ck_fighter', 0, 0.5, 0.5), at('w_trainer', 0.4, 0.3, 0)] }];
export const cases = ({ presets }) => [...presets, ...MORE].map((p, k) => ({ id: p.name, k, cost: 2 }));
let T = null; const shop = () => Shop.of(() => { const F = FILE_(), { bytes, words } = (T ||= tableOf(F.H, F.base, F.bytes(0, F.size))); return { table: bytes, words, bytes: F.bytes, has: (id) => !!F.H.parts[id] }; });

// the JavaScript's: its meshes after step `step` (0: joined)
function* wasOf(design) {
  const root = new THREE.Group(), objs = []; design.parts.forEach((p, i) => { const d = PARTS[p.id]; if (!d) return; const o = (objs[i] = d.build(p.color, { detail: 2 })); partMatrix(p).decompose(o.position, o.quaternion, o.scale); root.add(o); });
  const run = JOIN.run; JOIN.run = function* (...a) { const g = run(...a); for (;;) { const r = g.next(); if (r.done) return r.value; } }; const g = assembleGen(design, objs, root, {}); try { g.next(); } finally { JOIN.run = run; } yield { root, objs }; g.next(); yield { root, objs };
  root.updateMatrixWorld(true); keepOut(objs); yield { root, objs }; /* (its own is sliced: a part a step) */ globalThis.__noKeepOut = true; try { g.next(); } finally { delete globalThis.__noKeepOut; }
  g.next(); yield { root, objs };
  while (!g.next().done); mergeStatic(objs, root); yield { root, objs, B: batchAircraft({ root, parts: objs.filter(Boolean).map((obj) => ({ obj })) }) };
}
const NAMES = ['position', 'normal', 'uv', 'uv1'];
function meshesOf(objs) { const L = []; objs.forEach((o, part) => { o.updateMatrixWorld(true); o.traverse((m) => { if (!m.isMesh || m.isSkinnedMesh) return; const A = m.geometry.attributes; L.push({ part, nv: A.position.count, ni: m.geometry.index?.count ?? A.position.count, W: m.matrixWorld.elements, A: NAMES.map((k) => A[k]?.array.slice()), ix: m.geometry.index?.array.slice(), seen: m.visible, name: m.name }); }); }); return L; }
// (what hangs on the vehicle itself: a car's links and axles)
function extras(root, objs) { const L = []; root.updateMatrixWorld(true); for (const c of root.children) if (!objs.includes(c)) c.traverse((m) => { if (m.isMesh) L.push({ part: -1, any: !!m.userData.rigLink, nv: m.geometry.attributes.position.count, ni: m.geometry.index?.count ?? 0, W: m.matrixWorld.elements, A: NAMES.map((k) => m.geometry.attributes[k]?.array.slice()), ix: m.geometry.index?.array.slice(), seen: m.visible, name: 'link' }); }); return L; }
function theirs(P, V) {
  const N = P.see(V, 0), H = P.see(V, 1), D = P.see(V, 2), B = P.E.memory.buffer, f = new Float64Array(N.b), I = new Int32Array(N.b), si = new Uint32Array(H.b), pi = new Int32Array(D.b), z = N.z, L = [], gone = [];
  for (let i = 0; i < N.n; i++) { const a = (i * z) / 8, b = a * 2 + 52, up = I[b], how = I[b + 5], part = I[b + 1]; gone[i] = (how & 1) || (how & 64) || (up >= 0 && gone[up]); const sh = I[b + 3]; if (gone[i] || sh < 0) continue; const s = (sh * H.z) / 4, nv = si[s + 9]; L.push({ node: i, part, nv, ni: si[s + 8] ? si[s + 10] : nv, W: f.subarray(a + 10, a + 26), A: [0, 1, 2, 3].map((k) => (si[s + k] ? new Float32Array(B, si[s + k], nv * (k < 2 ? 3 : 2)) : undefined)), ix: si[s + 8] ? new (si[s + 11] === 2 ? Uint16Array : Uint32Array)(B, si[s + 8], si[s + 10]) : undefined, seen: !!(how & 2) }); }
  return L;
}
// its people: as many, each where it was, as it was (its posture, its clothes, every point of it)
function people(P, V, objs, crew, ids) {
  const N = P.see(V, 0), f = new Float64Array(N.b), bad = [], A = objs.flatMap((o) => o?.userData.crew || []); if (A.length !== crew.length) return [`${crew.length} people, not ${A.length}`];
  A.forEach((a, i) => { const b = crew[i], r = b.root.userData.crewRig.rig, say = (w) => bad.push(`${ids[a.part]}'s ${a.kind} (${a.ctl}): ${w}`); if (a.part !== b.part || a.seat !== b.seat || a.kind !== b.kind || a.ctl !== b.ctl || a.role !== b.role) return say(`is ${b.kind}, ${b.ctl}, ${b.role}`); a.root.updateMatrixWorld(true); const w = near(a.root.matrixWorld.elements, f.subarray((b.node * N.z) / 8 + 10, (b.node * N.z) / 8 + 26), 1e-6); if (w) say(`place ${w}`);
    const p = near(Object.values(a.rig.v), Object.values(r.v), 1e-3); if (p) say(`posture ${p}`); const m = a.root.children.filter((c) => c.isSkinnedMesh), n = b.root.children.filter((c) => c.isSkinnedMesh); if (m.length !== n.length) return say(`${n.length} meshes not ${m.length}`); m.forEach((c, k) => { const d = n[k], g = c.geometry.attributes, h = d.geometry.attributes; if (c.material !== d.material) say('another material'); for (const q of ['position', 'color']) { const x = near(g[q].array, h[q].array, 1e-3); if (x) say(`${c.material.name} ${q} ${x}`); } }); }); return bad;
}
// ---- what's drawn: every corner of every triangle, in lots alike in all but what a vertex can have of its own; each lot's corners as sums, whatever order they come in
const WIDE = [3, 3, 2, 2, 3, 2, 1, 1], LISTS = ['position', 'normal', 'uv', 'uv1', 'color', 'pvRM', 'relK', 'livMaskA'], DIM = WIDE.reduce((a, b) => a + b);
class Sums {
  constructor() { this.n = 0; this.s = new Float64Array(DIM * 4); this.r = new Float64Array(DIM); }
  corner(A, i, m, flat) { const r = this.r; let at = 0; for (let k = 0; k < 8; k++) { const a = A[k], w = WIDE[k]; for (let c = 0; c < w; c++) r[at + c] = a ? a[i * w + c] : flat[k] ? flat[k][c] : 0; at += w; }
    const [x, y, z, p, q, l] = r, X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13], Z = m[2] * x + m[6] * y + m[10] * z + m[14]; const N = this.N(m), a = N[0] * p + N[3] * q + N[6] * l, b = N[1] * p + N[4] * q + N[7] * l, c = N[2] * p + N[5] * q + N[8] * l, h = 1 / (Math.hypot(a, b, c) || 1); r[0] = X; r[1] = Y; r[2] = Z; r[3] = a * h; r[4] = b * h; r[5] = c * h;
    this.n++; for (let k = 0; k < DIM; k++) { const v = r[k]; this.s[k] += v; this.s[DIM + k] += v * X; this.s[DIM * 2 + k] += v * Y; this.s[DIM * 3 + k] += v * Z; } }
  N(m) { if (this.m !== m) { this.m = m; this.q = new THREE.Matrix3().getNormalMatrix(new THREE.Matrix4().fromArray(m)).elements; } return this.q; }
}
// (no canvas here to draw the fittings' strip of colours on: its bytes, as they'd be)
{ const m = kitMaterial(), n = FITTINGS.length, of = (f) => Uint8Array.from(FITTINGS.flatMap((k) => [...f(k), 255])); m.map.image = { width: n, height: 1, data: of((k) => [k[1] >> 16, (k[1] >> 8) & 255, k[1] & 255]) }; m.roughnessMap.image = { width: n, height: 1, data: of((k) => [0, Math.round(k[3] * 255), Math.round(k[2] * 255)]) }; }
const BLANK = [7, 8]; /* (roughness and metal: the vertices') */
function lotName(d, i, pics, look, pictured) { const e = [...d].map((v) => +v.toFixed(4)); for (let k = 0; k < 3; k++) e[k] = 0; for (const k of BLANK) e[k] = 0; if (!e[6] || (!e[3] && !e[4] && !e[5])) e[3] = e[4] = e[5] = e[6] = 0; return JSON.stringify([e, i[0], i[1], i[2] & ~(8 | 64 | 512), i[3], i[4], i[5], pics, look]); }
function lotsOf(B, P) {
  const L = new Map(); for (const b of B.batches) { let m = b.material; const sh = SHARED.get(m); if (sh) m = sh.src; m = TINTED.get(innermost(m)) || m; const f = kitSlot(B.entries.find((e) => e.batch === b).mat); if (f >= 0) m = new THREE.MeshStandardMaterial({ color: FITTINGS[f][1], metalness: FITTINGS[f][2], roughness: FITTINGS[f][3] }); /* (one the merge passed over) */ const [d, i] = P.paints.record(m), inner = innermost(m), lv = LIVERY.get(inner), rel = RELIEF_K.get(inner), pics = [...i.slice(6, 14)].map((k) => (k && P.paints.pics[k].userData?.neutral ? 0 : k)), look = lv ? 'livery' : rel !== undefined ? 'relief' : inner.look?.share || (inner.look ? 'own' : ''), pictured = pics.some(Boolean) || look;
    const A = LISTS.map((k, q) => (q > 1 && q < 4 && !pictured ? null : b.geometry.attributes[k]?.array.slice())), ix = b.geometry.index.array.slice(), flat = [0, 0, 0, 0, [m.color.r, m.color.g, m.color.b], [m.roughness ?? 1, m.metalness ?? 0], [rel ?? 0], [lv?.mask ?? 0]];
    const name = lotName(d, i, pics, look); let S = L.get(name); if (!S) L.set(name, (S = new Sums())); for (const r of b.ranges()) { const at = [...b.at.subarray(r.id * 16, r.id * 16 + 16)]; const o = B.entries.find((e) => e.batch === b && e.id === r.id).o; if (!o.visible || o.userData.live || o.parent.userData.live) continue; /* (a live panel draws itself) */ for (let k = r.is; k < r.is + r.ic; k++) S.corner(A, ix[k], at, flat); } } for (const [k, v] of L) if (!v.n) L.delete(k); return L;
}
function lotsIn(P, V, say) {
  const E = P.E, G = P.see(V, 3), W = new Int32Array(P.see(V, 4).b), R = new Int32Array(P.see(V, 5).b), N = P.see(V, 0), f = new Float64Array(N.b), g = new Int32Array(G.b), L = new Map(), Z = E.paintSize(), mem = E.memory.buffer, T = [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
  for (let i = 0; i < G.n; i++) { const [paint, per, fold, first, n, nv, ni, w, ...a] = g.subarray((i * G.z) / 4, ((i + 1) * G.z) / 4), p = E.paintAt(paint) >>> 0, buf = E.memory.buffer, d = new Float64Array(buf, p, 24).slice(), q = new Int32Array(buf, p + 192, 32).slice(), did = q[24], look = did & 16 ? 'livery' : q[18] === 2 ? 'relief' : q[14] === 0 ? '' : [...P.paints.kinds].find(([, v]) => v === q[14])[0], name = lotName(d, q, [...q.slice(6, 14)], typeof look === 'string' ? look.replace('safe:', '') : 'own');
    const A = T.map((X, k) => (a[k] ? new X(buf, a[k] >>> 0, nv * WIDE[k]) : null)), ix = new (w === 4 ? Uint32Array : Uint16Array)(buf, a[11] >>> 0, ni), flat = [0, 0, 0, 0, [d[0], d[1], d[2]], [d[7], d[8]], [Math.max(0, q[17])], [q[29]]]; let S = L.get(name); if (!S) L.set(name, (S = new Sums())); if (say) console.log(`lot ${i}: paint ${paint} per ${per} fold ${fold} ${n} runs ${nv} points ${ni / 3} triangles ${name}`);
    for (let r = first; r < first + n; r++) { const [row, vs, vc, is, ic] = R.subarray(r * 7, r * 7 + 7), node = W[row * 4], at = [...f.subarray((node * N.z) / 8 + 10, (node * N.z) / 8 + 26)]; if (W[row * 4 + 1]) for (let k = 0; k < 3; k++) at[k] = -at[k]; for (let k = is; k < is + ic; k++) S.corner(A, ix[k], at, flat); } } return L;
}
function drawnAlike(A, B) {
  const bad = []; for (const [k, a] of A) { const b = B.get(k); if (!b) { bad.push(`none like ${k} (${a.n})`); continue; } if (a.n !== b.n) { bad.push(`${b.n} corners not ${a.n}: ${k}`); continue; } let w = 0, at = 0; for (let i = 0; i < a.s.length; i++) { const c = i % DIM, e = Math.abs(a.s[i] - b.s[i]) / a.n / (c === 13 || c === 14 ? 40 : 1); if (!(e <= w)) { w = e; at = i; } } if (!(w <= 2e-4)) bad.push(`${LISTS[WIDE.reduce((q, z, j) => (q[1] >= 0 ? q : at % DIM < q[0] + z ? [0, j] : [q[0] + z, -1]), [0, -1])[1]]} ${w.toExponential(1)} out: ${k}`); }
  for (const [k, b] of B) if (!A.has(k)) bad.push(`one too many: ${k} (${b.n})`); return bad;
}
const near = (a, b, e) => { if (!a !== !b) return a ? 'not there' : 'there'; if (!a) return ''; if (a.length !== b.length) return `${b.length} numbers not ${a.length}`; let w = 0, at = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (!(d <= w)) { w = d; at = i; } } return w <= e ? '' : `${w.toExponential(1)} off at ${at} of ${a.length}`; };
function compared(A, B, ids) {
  const bad = [], used = new Set(); for (const a of A) { let best = null; for (const b of B) { if (used.has(b) || b.part !== a.part) continue; if (a.any) { const w = near(a.W, b.W, 1e-5); if (!w) { best = { b, w: [] }; break; } continue; } if (b.nv !== a.nv || b.ni !== a.ni) continue; const w = [near(a.W, b.W, 1e-6) && `place ${near(a.W, b.W, 1e-6)}`, ...NAMES.map((n, k) => { const x = near(a.A[k], b.A[k], k === 1 ? 2e-3 : 2e-5); return x && `${n} ${x}`; }), a.ix && b.ix && near(a.ix, b.ix, 0) && 'corners', a.seen !== b.seen && 'shown'].filter(Boolean); if (!best || w.length < best.w.length) best = { b, w }; if (!w.length) break; }
    if (!best) bad.push(`${ids[a.part]}: no mesh of ${a.nv} points, ${a.ni} corners ${a.name}`); else { used.add(best.b); if (best.w.length) bad.push(`${ids[a.part]} (${a.nv} points): ${best.w.join(', ')}`); } } for (const b of B) if (!used.has(b)) bad.push(`${ids[b.part]}: one too many, ${b.nv} points, ${b.ni} corners (node ${b.node})`); return bad;
}
export function runCase(c, ctx) {
  const d = [...ctx.presets, ...MORE][c.k], ids = d.parts.map((p) => p.id), P = shop(), out = []; let k = 0;
  for (const { root, objs, B } of wasOf(d)) { if (B) { const V = P.build(d.parts, { livery: d.livery }); P.crew(V); P.draw(V); const A = lotsOf(B, P), Q = lotsIn(P, V, process.env.SAY), bad = drawnAlike(A, Q), G = P.see(V, 3).n; P.end(V); out.push({ name: `${c.id}: ${STEPS[k++]} as the JavaScript has it`, ok: A.size > 0 && !bad.length, why: bad.length ? `${bad.length} of ${A.size}: ${bad.slice(0, 6).join('; ')}` : `${A.size} lots, ${G} draws not ${B.batches.length}` }); continue; }
    const V = P.build(d.parts, { livery: d.livery, steps: k + 1 }), crew = STEPS[k] === 'crewed' ? P.crew(V) : null, A = [...meshesOf(objs), ...extras(root, objs)], bad = compared(A, theirs(P, V), ids); if (crew) bad.push(...people(P, V, objs, crew, ids)); P.end(V); out.push({ name: `${c.id}: ${STEPS[k++]} as the JavaScript has it`, ok: A.length > 0 && !bad.length, why: bad.length ? `${bad.length} of ${A.length}: ${bad.slice(0, 5).join('; ')}` : `${A.length} meshes` }); }
  return out;
}
