// The page's side of kern/skin.cpp: a vehicle's parts put in as numbers, the skins, glass, sills and tubs that join them read out
// (skinBlend.js), and two tubes' meshes faired across a seam.
import { works, put, shape, weave, unweave } from './worksK.js';
const SIZE = { Part: 352, Mesh: 136, Geo: 32, Skin: 40, Seam: 200, Fitted: 112, Joined: 32 }; // (join.h's records, in this order: sizes())
let told; function mod() {
  const E = works(); if (!told) { Object.entries(SIZE).forEach(([k, n], i) => { if (E.skinSizes(i) !== n) throw new Error(`skinK: ${k} is ${E.skinSizes(i)} bytes, not ${n}`); }); told = true; } return E;
}
const frame = (F, o, W) => { const e = W.elements; for (let k = 0; k < 12; k++) F[o + k] = e[Math.floor(k / 3) * 4 + (k % 3)]; };
// records: each its arrays first (they may move the memory), then all the records in a row
function parts(E, P) {
  const at = P.map((p) => [p.prof, p.rise, p.tube, p.tubeRise].map((A) => put(E, A))), o = E.room(P.length * SIZE.Part + 8) >>> 0, F = new Float64Array(E.memory.buffer, o, P.length * SIZE.Part / 8), I = new Int32Array(E.memory.buffer, o, P.length * SIZE.Part / 4);
  P.forEach((p, i) => { const f = i * SIZE.Part / 8; F.fill(0, f, f + SIZE.Part / 8); frame(F, f, p.W); if (p.box) F.set([...p.box.min.toArray(), ...p.box.max.toArray()], f + 12); F.set(p.a, f + 18); if (p.w) F.set(p.w, f + 26); I.set(at[i], f * 2 + 72); I.set([p.kind, p.parent, p.w ? 1 : 0, p.prof ? p.prof.length / 2 : 0, p.segs || 0, p.tube ? p.tube.length / 2 : 0, p.joins || 0, 0], f * 2 + 76); if (p.tz) F.set(p.tz, f + 42); }); return o;
}
// (own: their points and normals are written where they are, so they're copies)
function meshes(E, L, own = false) {
  const at = L.map((m) => { const more = m.names?.length ? weave(E, m.names.map(([k]) => m.m.geometry.attributes[k]), m.P.length / 3, m.size) : 0; return [put(E, own ? m.P.slice() : m.P), put(E, own ? m.N?.slice() : m.N), put(E, m.ix), more]; }), o = E.room(L.length * SIZE.Mesh + 8) >>> 0, F = new Float64Array(E.memory.buffer, o, L.length * SIZE.Mesh / 8), I = new Int32Array(E.memory.buffer, o, L.length * SIZE.Mesh / 4);
  L.forEach((m, i) => { const f = i * SIZE.Mesh / 8; frame(F, f, m.W); I.set([m.part || 0, m.role, m.P.length / 3, m.ix ? m.ix.length : 0, ...at[i], m.size || 0, m.decal ? 1 : 0], f * 2 + 24); }); return [o, at];
}
const c = (E, T, p, n) => new T(E.memory.buffer, p, n).slice();
// a Geo of join.h's as a geometry that lies there; names: its other numbers a point, [name, how many] each
const geo = (E, at, names = []) => { const [P, N, M, ix, nv, ni] = c(E, Uint32Array, at, 6), g = shape(E, P, N, ix, nv, ni); return M ? unweave(E, g, names, M, nv) : g; };
// P: a part each (skinBlend.js partOf). L: letters (role 1) and glass (role 2): { m, W, part, role, P, N, ix, names (its other numbers a point: [name, how many] each), size of them }.
// -> geometries, all lying in the works: { skins: [{ part, opened, geo }],
// seams, fits: [{ part, seated, sill, rivets (a point and its normal each), scr, tub, rings }], cut: a mesh each, null as it was }
export function joinK(P, L, glass, quick, rivets) {
  const E = mod(); E.areset(); const g = put(E, glass), p = parts(E, P), [l] = meshes(E, L), J = E.join(p, P.length, l, L.length, g, glass.length / 2, quick ? 1 : 0, rivets ? 1 : 0) >>> 0;
  const [sk, se, fi, cu, nk, ns, nf] = c(E, Uint32Array, J, 7), rec = (at, n, z, f) => Array.from({ length: n }, (_, i) => f(at + i * z)), I = (at, n) => c(E, Int32Array, at, n), F = (at, n) => c(E, Float64Array, at, n);
  return { skins: rec(sk, nk, SIZE.Skin, (a) => { const [part, opened] = I(a, 2); return { part, opened: !!opened, geo: geo(E, a + 8, UVS) }; }), seams: rec(se, ns, SIZE.Seam, (a) => { const rec = F(a, 25), [i, j] = I(a + 192, 2); return { rec, i, j, sA: rec[2], sB: rec[11] }; }),
    fits: rec(fi, nf, SIZE.Fitted, (a) => { const [part, , seated, nr] = I(a, 4), [rv, rg] = c(E, Uint32Array, a + 80, 2), tub = I(a + 104, 1)[0]; return { part, seated: !!seated, sill: seated ? geo(E, a + 16, UV) : null, tub: tub ? geo(E, a + 48) : null, rivets: nr ? F(rv, nr * 6) : null, rings: tub ? F(rg, 576) : null, scr: F(a + 88, 2) }; }),
    cut: L.map((m, i) => (c(E, Uint32Array, cu + i * SIZE.Geo, 1)[0] ? geo(E, cu + i * SIZE.Geo, m.names) : null)) };
}
const UV = [['uv', 2]], UVS = [['uv', 2], ['uv1', 2]];
// a seam's two parts and their meshes (role 0, 1). -> a mesh each { P, N } or null
export function seamK(A, B, S, L) {
  const E = mod(); E.areset(); const s = put(E, S.rec), p = parts(E, [A, B]), [l, at] = meshes(E, L, true), h = E.seam(p, s, l, L.length) >>> 0, hit = c(E, Uint8Array, h, L.length);
  return L.map((m, i) => (hit[i] ? { P: c(E, Float32Array, at[i][0], m.P.length), N: m.N ? c(E, Float32Array, at[i][1], m.N.length) : null } : null));
}
