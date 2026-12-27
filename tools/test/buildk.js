// Node suite: a vehicle built in compiled code (kern/build/, src/shop.js) against the JavaScript that builds it out of objects. Every stored part at every
// detail: the same nodes on the same nodes, at the same places, with the same tags; the same shapes, every number; what it says of itself, all of it.
import * as THREE from 'three';
import { modelOf, FILE_ } from '../../src/partModels.js';
import { conesOf } from '../../src/built.js';
import { REST } from '../../src/liveDisplays.js';
import { Shop } from '../../src/shop.js';
import { tableOf, LAYOUT, TAGS, YES } from '../models/table.mjs';
export const nodeSuite = { files: ['kern/build/model.h', 'kern/build/tree.h', 'kern/build/live.h', 'kern/build/tags.h', 'src/paints.js', 'kern/works.cpp', 'vendor/kern/works.js', 'src/shop.js', 'src/partModels.js', 'src/worksK.js', 'tools/models/table.mjs', 'assets/models/parts.bin.gz', 'tools/test/buildk.js'] };
const ids = Object.keys(FILE_().H.parts); export const cases = () => Array.from({ length: 8 }, (_, k) => ({ id: `stored parts ${k + 1}/8`, k }));
let T = null; const table = () => (T ||= (() => { const F = FILE_(); return tableOf(F.H, F.base, F.bytes(0, F.size)); })());
// numbers read back by a tag's layout, compared with the object it was
function said(Q, at, L, v, nodeOf, words, bad, path) {
  const no = (w) => { if (bad.length < 9) bad.push(`${path}: ${w}`); }, num = (x, y) => Object.is(x, y ?? NaN) || (x === y);
  if (Array.isArray(L)) { const n = Q[at++]; if (n !== (v == null ? -1 : v.length)) { no(`${n} of them`); return at; } for (let i = 0; i < n; i++) at = said(Q, at, L[0], v[i], nodeOf, words, bad, `${path}.${i}`); return at; }
  if (typeof L === 'object') { if (Q[at++] !== (v == null ? 0 : 1)) no('there or not'); if (v != null) for (const k in L) at = said(Q, at, L[k], v[k], nodeOf, words, bad, `${path}.${k}`); return at; }
  const wide = { v3: 3, v4: 4, m4: 16 }[L]; if (wide) { const a = v == null ? null : v.isMatrix4 ? v.elements : v.toArray ? v.toArray() : v; for (let k = 0; k < wide; k++) if (!num(Q[at + k], a ? a[k] : NaN)) no(`${Q[at + k]} not ${a?.[k]}`); return at + wide; }
  const x = Q[at]; if (L === 'n' ? !num(x, v) : L === 'w' ? words[x] !== (v ?? '') : L === 'b' ? !!x !== !!v : L === 'o' ? (v == null ? x !== -1 : nodeOf.get(v) !== x) : v == null ? x !== -1 : x < 0) no(`${x} not ${v?.isObject3D ? 'that node' : v}`); return at + 1;
}
export function runCase(c) {
  const F = FILE_(), { bytes, words } = table(), shop = Shop.of(() => ({ table: bytes, words, bytes: F.bytes, has: (id) => !!F.H.parts[id], cones: conesOf(F.H) })), bad = [], h = new Int32Array(bytes.buffer, 0, 24), Q = new Float64Array(bytes.buffer, h[3 + 5 * 2], h[2 + 5 * 2]), says = new Int32Array(bytes.buffer, h[3 + 4 * 2], h[2 + 4 * 2] * 3); let nodes = 0, panels = 0, shapes = 0, tags = 0;
  const M = new THREE.Matrix4().compose(new THREE.Vector3(1, -2, 0.5), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.2, -0.4)), new THREE.Vector3(-1.1, 1.2, 0.9));
  for (const id of ids.filter((_, i) => i % 8 === c.k)) for (let detail = 0; detail < 3; detail++) {
    const o = modelOf(id, 0x123456, detail), top = new THREE.Group(), list = [], say = (w) => bad.push(`${id} ${detail}: ${w}`); top.matrixAutoUpdate = false; top.matrix.copy(M); top.add(o); top.updateMatrixWorld(true);
    const V = shop.vehicle(); shop.part(V, id, detail, 0x123456, { pos: [1, -2, 0.5], quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.2, -0.4)).toArray(), scale: [1.1, 1.2, 0.9] }, -1, true); const N = shop.see(V, 0), S = shop.see(V, 1), f = new Float64Array(N.b), I = new Int32Array(N.b), z = N.z, si = new Uint32Array(S.b), E = shop.E;
    const names = F.H.trees[F.H.parts[id][detail]]; if (N.n !== names.length) say(`${N.n} nodes, not ${names.length}`); /* (the stored order: what modelOf made them in; found again by walking down, children in the order they were hung) */
    const kids = names.map(() => []); names.forEach((d, i) => { if (d.h !== undefined) kids[d.h].push(i); }); const at = new Map(), walk = (i, q) => { at.set(q, i); list[i] = q; const own = q.children; if (own.length !== kids[i].length) say(`node ${i}: ${own.length} on it, not ${kids[i].length}`); kids[i].forEach((k, j) => own[j] && walk(k, own[j])); }; walk(0, o);
    names.forEach((d, i) => { if (d.h === undefined && i) { for (const q of list) for (const v of Object.values(q?.userData || {})) if (v?.isObject3D && !at.has(v)) walk(i, v); } });
    for (let i = 0; i < N.n; i++) { const q = list[i], a = (i * z) / 8, b = a * 2 + 52; if (!q) { say(`node ${i} not found`); continue; } nodes++; const up = I[b], how = I[b + 5], yes = I[b + 6];
      if (up !== (at.get(q.parent) ?? -1)) say(`node ${i} is on ${up}`); if (up < 0 && i) q.updateMatrixWorld(true); const W = q.matrixWorld.elements, base = up < 0 && i ? null : W; if (base) for (let k = 0; k < 16; k++) if (!(Math.abs(f[a + 10 + k] - W[k]) <= 1e-12 * Math.max(1, Math.abs(W[k])))) { say(`node ${i} stands elsewhere: ${f[a + 10 + k]} not ${W[k]}`); break; }
      if (!!(how & 2) !== q.visible || !!(how & 4) !== q.castShadow || !!(how & 8) !== q.receiveShadow || I[b + 7] !== q.renderOrder) say(`node ${i}: shown or shaded otherwise`);
      const d = names[i]; if (d.t !== 3) { const was = q.userData; YES.forEach((k, j) => { const v = was[k], y = typeof v === 'object' ? false : !!v; if (!!(yes >> j & 1) !== y) say(`node ${i}: ${k}`); }); const have = new Set(); for (let r = 0; r < I[b + 9]; r++) { const [tag, from, to] = says.subarray((I[b + 8] + r) * 3), k = TAGS[tag] === 'navLensOf' ? 'navLens' : TAGS[tag]; have.add(k); tags++; if (said(Q, from, k === 'navLens' ? 'o' : LAYOUT[k], was[k], at, words, bad, `${id} ${detail} ${k}`) !== to) say(`${k}: its numbers end elsewhere`); }
        for (const k in was) if (!have.has(k) && !(YES.includes(k) && typeof was[k] !== 'object') && was[k] !== undefined) say(`node ${i}: ${k} left out`); }
      if (d.t) { if (d.t === 2) continue; const g = q.geometry, s = (I[b + 3] * S.z) / 4, A = [g.attributes.position, g.attributes.normal, g.attributes.uv, g.attributes.uv1, g.attributes.color], made = d.t === 3; shapes++; A.forEach((x, k) => { const p = si[s + k]; if (!x !== !p && !(made && k === 3)) { say(`node ${i}: list ${k} there or not`); return; } if (!p || !x) return; const n = new Float32Array(E.memory.buffer, p, x.array.length); if (si[s + 9] !== x.count || !n.every((v, j) => (made ? Math.abs(v - x.array[j]) < 1e-6 : Object.is(v, x.array[j])))) say(`node ${i}: list ${k} differs`); });
        const ix = g.index, w = si[s + 11]; if (si[s + 10] !== (ix ? ix.count : A[0].count) || !ix !== !si[s + 8] || (ix && !new (w === 2 ? Uint16Array : Uint32Array)(E.memory.buffer, si[s + 8], ix.count).every((v, j) => v === ix.array[j]))) say(`node ${i}: corners differ`); } }
    /* (the needles followed through a few frames) */ const lp = list.find((q) => q?.userData.live?.pos)?.userData.live; if (lp) { const R = { ...REST }; let t = 0; for (const dt of [0.016, 0.03, 0.2, 0.016]) { t++; Object.keys(R).forEach((k, i) => { R[k] = Math.sin(i * 1.7 + t) * (k === 'roll' ? 3 : k === 'pitch' ? 0.7 : 40); }); lp.step(R, dt); shop.live(V, Float64Array.from(Object.values(R)), dt); } const i = list.indexOf(lp.mesh), S2 = shop.see(V, 1), p = new Uint32Array(S2.b)[(new Int32Array(shop.see(V, 0).b)[(i * z) / 4 + 55] * S2.z) / 4], P = lp.pos.array, n = new Float32Array(E.memory.buffer, p, P.length); let far = 0; P.forEach((v, j) => { far = Math.max(far, Math.abs(v - n[j])); }); panels++; if (!(far < 2e-6)) say(`its needles are ${far} off`); }
    shop.end(V);
  }
  return [{ name: `${c.id}: as the JavaScript makes them, every node, tag and number`, ok: nodes > 0 && shapes > 0 && !bad.length, why: bad.length ? `${bad.length}: ${bad.slice(0, 5).join('; ')}` : `${nodes} nodes, ${shapes} meshes, ${tags} tags, ${panels} panels followed` }];
}
