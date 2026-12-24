// Node suite: what joins a vehicle's parts up and stands on them (kern/fit.cpp, src/fitK.js) is what the JavaScript made (ref/fit): vehicles put together both
// ways, each triangle of one looked for in the other, by the part that carries it, what moves it, its material, and whether it's a small piece; and a car's links, a gear's doors.
import * as THREE from 'three';
import { FIT } from '../../src/planeDetail.js';
import { fitK } from '../../src/fitK.js';
import { PARTS } from '../../src/parts.js';
import { fitRef } from './ref/fit/joints.js';
import { buildDesign } from '../../src/hangar.js';
export const nodeSuite = { files: ['src/planeDetail.js', 'src/fitK.js', 'src/gearK.js', 'src/kernMod.js', 'src/partDetail.js', 'src/parts.js', 'src/carRig.js', 'src/interior.js', 'src/skinBlend.js', 'kern/fit.cpp', 'kern/fit.h', 'kern/joints.h', 'kern/gear.h', 'kern/fittings.h', 'kern/tris.h', 'kern/join.h', 'kern/interior.h', 'kern/fields.h', 'kern/prims.h', 'kern/earcut.h', 'kern/mem.h', 'kern/common.h', 'vendor/kern/works.js', 'kern/works.cpp', 'src/worksK.js', 'src/design.js', 'tools/test/fitk.js', 'tools/test/ref/fit/*.js'] };
const at = (id, x, y, z, parent = 0, o = {}) => ({ id, pos: [x, y, z], quat: [0, 0, 0, 1], mirror: false, color: 0x3366aa, parent, ...o }), turn = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)).toArray();
const two = (id, x, y, z, parent = 0, o = {}) => [at(id, x, y, z, parent, o), at(id, -x, y, z, parent, { ...o, mirror: true })];
// what no stock vehicle has
export const MADE = [
  { name: 'every leg', parts: [at('fus_light', 0, 0, 0, -1), ...two('w_taper', 0.4, -0.3, 0), at('g_nose', 0, -0.5, -1.6), ...two('g_bush', 0.9, -0.4, 0.3, 1), at('g_tail', 0, -0.2, 3), ...two('g_retract', 2.2, -0.35, 0.2, 1, { quat: turn(0.1, 0, 0.2) }), ...two('g_main', 3, -0.35, 0.9, 1), at('g_main', 0, -0.5, 1), ...two('x_tank', 1.6, -1.1, 0, 1), at('g_bogie', 0, -0.4, 1.8, 0, { scale: [0.5, 0.5, 0.5] })] },
  { name: 'on floats', parts: [at('fus_sport', 0, 0, 0, -1), ...two('w_trainer', 0.4, 0.3, 0), ...two('g_float', 1.2, -0.6, 0), at('ck_fighter', 0, 0.45, -0.6), at('e_jet_small', 0, 1.6, 1.5), at('e_electric', 0, 0, -3.6)] },
  { name: 'on skids', parts: [at('fus_heli', 0, 0, 0, -1), ...two('g_skid', 0.7, -0.7, 0), at('r_main', 0, 1.3, 0), at('fus_boom', 0, 0.3, 3), at('r_tail', 0.4, 0.4, 5.4, 4), ...two('x_smoke', 0.9, 0.8, 1)] },
  { name: 'a car of parts', parts: [at('b_buggy', 0, 0, 0, -1), at('ck_open', 0, 0.3, 0), at('c_motor', 0, 0.6, 1.3), ...two('c_wheel_steer', 0.9, -0.1, -1.4), ...two('c_wheel', 0.9, -0.1, 1.4), at('c_monster', 0, 0.4, -2.6)] },
];
export function cases({ presets }) { return [...presets, ...MADE].map((d) => ({ id: d.name, cost: 2 })); }
const _v = new THREE.Vector3();
function snapshot(root, objs) {
  let inst = 0; const S = new Map(), links = [], put = (key, m, W) => { let L = S.get(key); if (!L) S.set(key, (L = [])); const P = m.geometry.attributes.position, I = m.geometry.index, n = I ? I.count : P.count, Q = new Float64Array(P.count * 3); for (let i = 0; i < P.count; i++) _v.fromBufferAttribute(P, i).applyMatrix4(W).toArray(Q, i * 3);
    for (let t = 0; t < n; t += 3) { const f = new Float64Array(10); for (let e = 0; e < 3; e++) { const i = I ? I.getX(t + e) : t + e; f.set(Q.subarray(i * 3, i * 3 + 3), e * 3); } const x = f[3] - f[0], y = f[4] - f[1], z = f[5] - f[2], a = f[6] - f[0], b = f[7] - f[1], c = f[8] - f[2]; f[9] = Math.hypot(y * c - z * b, z * a - x * c, x * b - y * a) / 2; if (!(f[9] < 1e-9)) L.push(f); } };
  root.updateMatrixWorld(true); root.traverse((m) => {
    if (!m.isMesh || !m.geometry?.attributes.position) return; let shown = true; for (let q = m; q; q = q.parent) shown &&= q.visible;
    const mat = m.material.name || `${m.material.type} ${m.material.color?.getHexString()} ${m.material.roughness}`; if (m.isInstancedMesh) inst++; if (m.userData.rigLink) { links.push([mat + m.geometry.attributes.position.count, m.matrix.elements.slice()]); return; }
    let o = m, how = ''; while (o && !objs.includes(o)) { const p = o.parent; if (o.userData.route) how = 'exhaust'; if (p?.type === 'Object3D' && !o.userData.live) how ||= 'hinged'; o = p; } const u = o?.userData || {}; for (let q = m; q && q !== o; q = q.parent) { if (q === u.wheelsFixed) how = 'fixed'; if (q === u.wheels) how = 'wheels'; }
    put(`${objs.indexOf(o)} ${o ? '' : 'axle'}|${how}|${mat}|${m.userData.near ? 'near' : ''}${m.userData.cosmetic ? ' joint' : ''}${shown ? '' : ' hidden'}`, m, m.matrixWorld);
  });
  return { S, links, inst };
}
// the triangles of A that aren't in B, to a tenth of a millimetre; their area
function missing(A, B) {
  const G = new Map(), q = 0.002, mid = (f, c) => (f[c] + f[3 + c] + f[6 + c]) / 3, k = (x, y, z) => `${x},${y},${z}`; for (const f of B) { const s = k(...[0, 1, 2].map((c) => Math.floor(mid(f, c) / q))); (G.get(s) || G.set(s, []).get(s)).push(f); } let n = 0, a = 0, first = null;
  for (const f of A) { const c = [0, 1, 2].map((c) => mid(f, c) / q), r = c.map((x) => [...new Set([Math.floor(x - 0.06), Math.floor(x + 0.06)])]); let hit = false;
    for (const x of r[0]) for (const y of r[1]) for (const z of r[2]) for (const g of G.get(k(x, y, z)) || []) { if (hit) break; for (let s = 0; s < 3 && !hit; s++) { hit = true; for (let i = 0; i < 9 && hit; i++) hit = Math.abs(f[i] - g[(i + s * 3) % 9]) < 1.5e-4; } } if (!hit) { n++; a += f[9]; first ||= f; } }
  return { n, a, first };
}
// the corners of A's triangles that are nobody's in B (a flat shape may be cut into triangles another way: the same corners, the same area)
function strays(A, B) {
  const q = 0.002, G = new Map(), k = (x, y, z) => `${x},${y},${z}`, out = new Map(); for (const f of B) for (let e = 0; e < 9; e += 3) { const s = k(...[0, 1, 2].map((c) => Math.floor(f[e + c] / q))); (G.get(s) || G.set(s, []).get(s)).push(f[e], f[e + 1], f[e + 2]); }
  for (const f of A) for (let e = 0; e < 9; e += 3) { const p = f.slice(e, e + 3), s = [...p].map((x) => Math.round(x * 5e3)).join(); if (out.has(s)) continue; const r = [...p].map((x) => [...new Set([Math.floor(x / q - 0.08), Math.floor(x / q + 0.08)])]); let hit = false; for (const x of r[0]) for (const y of r[1]) for (const z of r[2]) { const L = G.get(k(x, y, z)) || []; for (let i = 0; i < L.length && !hit; i += 3) hit = Math.abs(L[i] - p[0]) < 1.5e-4 && Math.abs(L[i + 1] - p[1]) < 1.5e-4 && Math.abs(L[i + 2] - p[2]) < 1.5e-4; } if (!hit) out.set(s, p); } return [...out.values()];
}
export function build(d, run) {
  let out = null; const warns = [], w = console.warn; console.warn = (...a) => { warns.push(a.map((x) => x?.stack?.split('\n').slice(0, 2).join(' ') || String(x)).join(' ')); };
  FIT.run = (parts, objs, root, o) => { const t = performance.now(), r = run(parts, objs, root, o), ms = performance.now() - t; for (const D of r.doors) for (const k of D.doors) k.piv.rotation.set(0, 0, 0); out = { ...snapshot(root, objs), doors: r.doors.map((D) => [objs.indexOf(D.gobj), ...D.doors.flatMap((k) => [...k.piv.position.toArray(), ...k.axis.toArray(), k.sign])]), ms }; return r; };
  try { buildDesign(structuredClone(d), new THREE.Group(), { cabin: false }); } finally { FIT.run = fitK; console.warn = w; } return { S: new Map(), links: [], doors: [], ms: 0, ...out, warns };
}
export function compare(A, B) { // [what, triangles / the JavaScript's, how many of each the other hasn't, their area, the whole area of each]
  const L = []; for (const k of new Set([...A.S.keys(), ...B.S.keys()])) { const a = A.S.get(k) || [], b = B.S.get(k) || [], x = missing(a, b), y = missing(b, a), sum = (T) => T.reduce((s, f) => s + f[9], 0); if (x.n || y.n) L.push({ k, sa: strays(a, b), sb: strays(b, a), na: a.length, nb: b.length, x, y, aa: sum(a), ab: sum(b) }); } return L;
}
export async function runCase(c, { presets }) {
  const d = [...presets, ...MADE].find((q) => q.name === c.id), A = build(d, fitK), B = build(d, fitRef), L = compare(A, B), n = [...A.S.values()].reduce((s, T) => s + T.length, 0);
  const off = L.filter((q) => Math.abs(q.aa - q.ab) > 1e-3 * Math.max(q.ab, 0.05) || q.sa.length > 4 || q.sb.length > 4), num = (P, Q, lim) => (P.length !== Q.length ? `${P.length} / ${Q.length}` : P.some((x, i) => Math.abs(x - Q[i]) > lim) ? 'moved' : '');
  const order = (K) => K.map(([m, e]) => [m, ...e]).sort((p, q) => (p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : p.slice(1).reduce((s, x, i) => s || (Math.abs(x - q[i + 1]) > 1e-3 ? x - q[i + 1] : 0), 0))), la = order(A.links), lb = order(B.links);
  return [{ name: `${c.id}: put together as the JavaScript did`, ok: n > 1e3 && !off.length && !A.warns.length, why: [...A.warns, ...off.map((q) => `${q.k}: ${q.na} / ${q.nb} triangles, ${q.x.n} / ${q.y.n} not in the other, ${q.sa.length} / ${q.sb.length} corners, ${q.aa.toFixed(4)} / ${q.ab.toFixed(4)} m²`)].slice(0, 5).join('; ') || `${n} triangles; ${A.ms.toFixed(1)} ms, JavaScript ${B.ms.toFixed(1)}` },
    { name: `${c.id}: what moves on it is where the JavaScript had it`, ok: !num(A.doors.flat(), B.doors.flat(), 1e-4) && la.length === lb.length && la.every((l, i) => l[0] === lb[i][0] && !num(l.slice(1), lb[i].slice(1), 1e-3)), why: `${A.doors.length} / ${B.doors.length} pairs of doors, ${la.length} / ${lb.length} links` },
    { name: `${c.id}: nothing on it the renderer leaves out`, ok: !A.inst, why: A.inst ? `${A.inst} instanced meshes (layers/vehicle.js draws none: a car's arms and springs were missing)` : 'every piece a mesh' }];
}
