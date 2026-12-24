// Node suite: whole vehicles built in compiled code (kern/build/, src/shop.js) against the JavaScript that builds them out of objects, a step at a time: the same
// meshes, each where it was, every number of them to a hundredth of a millimetre or so, painted and shown alike.
import * as THREE from 'three';
import { partMatrix } from '../../src/design.js';
import { PARTS } from '../../src/parts.js';
import { FILE_ } from '../../src/partModels.js';
import { assembleGen } from '../../src/planeDetail.js';
import { keepOut } from '../../src/interior.js';
import { JOIN } from '../../src/skinBlend.js';
import { Shop } from '../../src/shop.js';
import { MADE } from './fitk.js';
import { tableOf } from '../models/table.mjs';
export const nodeSuite = { files: ['kern/build/tree.h', 'kern/build/joins.h', 'kern/build/tub.h', 'kern/build/defs.h', 'kern/build/paint.h', 'kern/build/tags.h', 'kern/works.cpp', 'vendor/kern/works.js', 'src/shop.js', 'src/paints.js', 'src/planeDetail.js', 'src/skinBlend.js', 'tools/test/wholek.js'] };
const STEPS = ['joined', 'fitted', 'cut out of its cabins', 'crewed'];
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
const near = (a, b, e) => { if (!a !== !b) return a ? 'not there' : 'there'; if (!a) return ''; if (a.length !== b.length) return `${b.length} numbers not ${a.length}`; let w = 0, at = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (!(d <= w)) { w = d; at = i; } } return w <= e ? '' : `${w.toExponential(1)} off at ${at} of ${a.length}`; };
function compared(A, B, ids) {
  const bad = [], used = new Set(); for (const a of A) { let best = null; for (const b of B) { if (used.has(b) || b.part !== a.part) continue; if (a.any) { const w = near(a.W, b.W, 1e-5); if (!w) { best = { b, w: [] }; break; } continue; } if (b.nv !== a.nv || b.ni !== a.ni) continue; const w = [near(a.W, b.W, 1e-6) && `place ${near(a.W, b.W, 1e-6)}`, ...NAMES.map((n, k) => { const x = near(a.A[k], b.A[k], k === 1 ? 2e-3 : 2e-5); return x && `${n} ${x}`; }), a.ix && b.ix && near(a.ix, b.ix, 0) && 'corners', a.seen !== b.seen && 'shown'].filter(Boolean); if (!best || w.length < best.w.length) best = { b, w }; if (!w.length) break; }
    if (!best) bad.push(`${ids[a.part]}: no mesh of ${a.nv} points, ${a.ni} corners ${a.name}`); else { used.add(best.b); if (best.w.length) bad.push(`${ids[a.part]} (${a.nv} points): ${best.w.join(', ')}`); } } for (const b of B) if (!used.has(b)) bad.push(`${ids[b.part]}: one too many, ${b.nv} points, ${b.ni} corners (node ${b.node})`); return bad;
}
export function runCase(c, ctx) {
  const d = [...ctx.presets, ...MORE][c.k], ids = d.parts.map((p) => p.id), P = shop(), out = []; let k = 0;
  for (const { root, objs } of wasOf(d)) { const V = P.build(d.parts, { livery: d.livery, steps: k + 1 }), crew = STEPS[k] === 'crewed' ? P.crew(V) : null, A = [...meshesOf(objs), ...extras(root, objs)], bad = compared(A, theirs(P, V), ids); if (crew) bad.push(...people(P, V, objs, crew, ids)); P.end(V); out.push({ name: `${c.id}: ${STEPS[k++]} as the JavaScript has it`, ok: A.length > 0 && !bad.length, why: bad.length ? `${bad.length} of ${A.length}: ${bad.slice(0, 5).join('; ')}` : `${A.length} meshes` }); }
  return out;
}
