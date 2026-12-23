// The page's side of kern/skin.cpp: a vehicle's parts put in as numbers, the skins, glass, sills and tubs that join them read out
// (skinBlend.js), and two tubes' meshes faired across a seam.
import { WASM } from '../vendor/kern/skin.js';
import { always } from './kernMod.js';
const SIZE = { Part: 352, Mesh: 136, Geo: 32, Skin: 40, Seam: 200, Fitted: 112, Joined: 32 }; // (join.h's records, in this order: sizes())
let E0; function mod() {
  if (E0) return E0; E0 = always('skin', WASM);
  if (E0) Object.entries(SIZE).forEach(([k, n], i) => { if (E0.sizes(i) !== n) throw new Error(`skinK: ${k} is ${E0.sizes(i)} bytes, not ${n}`); }); return E0;
}
const put = (E, A) => { if (!A) return 0; const p = E.room(A.byteLength + 8) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; };
const frame = (F, o, W) => { const e = W.elements; for (let k = 0; k < 12; k++) F[o + k] = e[Math.floor(k / 3) * 4 + (k % 3)]; };
// records: each its arrays first (they may move the memory), then all the records in a row
function parts(E, P) {
  const at = P.map((p) => [p.prof, p.rise, p.tube, p.tubeRise].map((A) => put(E, A))), o = E.room(P.length * SIZE.Part + 8) >>> 0, F = new Float64Array(E.memory.buffer, o, P.length * SIZE.Part / 8), I = new Int32Array(E.memory.buffer, o, P.length * SIZE.Part / 4);
  P.forEach((p, i) => { const f = i * SIZE.Part / 8; F.fill(0, f, f + SIZE.Part / 8); frame(F, f, p.W); if (p.box) F.set([...p.box.min.toArray(), ...p.box.max.toArray()], f + 12); F.set(p.a, f + 18); if (p.w) F.set(p.w, f + 26); I.set(at[i], f * 2 + 72); I.set([p.kind, p.parent, p.w ? 1 : 0, p.prof ? p.prof.length / 2 : 0, p.segs || 0, p.tube ? p.tube.length / 2 : 0, p.joins || 0, 0], f * 2 + 76); if (p.tz) F.set(p.tz, f + 42); }); return o;
}
function meshes(E, L) {
  const at = L.map((m) => [m.P, m.N, m.ix, m.more].map((A) => put(E, A))), o = E.room(L.length * SIZE.Mesh + 8) >>> 0, F = new Float64Array(E.memory.buffer, o, L.length * SIZE.Mesh / 8), I = new Int32Array(E.memory.buffer, o, L.length * SIZE.Mesh / 4);
  L.forEach((m, i) => { const f = i * SIZE.Mesh / 8; frame(F, f, m.W); I.set([m.part || 0, m.role, m.P.length / 3, m.ix ? m.ix.length : 0, ...at[i], m.size || 0, m.decal ? 1 : 0], f * 2 + 24); }); return [o, at];
}
const c = (b, T, p, n) => new T(b, p, n).slice();
const geo = (b, at) => { const [P, N, M, ix, nv, ni, size] = new Uint32Array(b, at, 7); return { P: c(b, Float32Array, P, nv * 3), N: N ? c(b, Float32Array, N, nv * 3) : null, more: M ? c(b, Float32Array, M, nv * size) : null, ix: ix ? (nv > 65535 ? c(b, Uint32Array, ix, ni) : Uint16Array.from(new Uint32Array(b, ix, ni))) : null }; };
// P: a part each (skinBlend.js partOf). L: letters (role 1) and glass (role 2): { W, part, role, P, N, ix, more (size numbers a point) }. -> { skins: [{ part, opened, geo }],
// seams, fits: [{ part, seated, sill, rivets (a point and its normal each), scr, tub, rings }], cut: a mesh each, null as it was }
export function joinK(P, L, glass, quick, rivets) {
  const E = mod(); if (!E) return null; E.areset(); const g = put(E, glass), p = parts(E, P), [l] = meshes(E, L), J = E.join(p, P.length, l, L.length, g, glass.length / 2, quick ? 1 : 0, rivets ? 1 : 0) >>> 0, b = E.memory.buffer;
  const [sk, se, fi, cu, nk, ns, nf] = new Uint32Array(b, J, 7), rec = (at, n, z, f) => Array.from({ length: n }, (_, i) => f(at + i * z)), I = (at, n) => new Int32Array(b, at, n), F = (at, n) => c(b, Float64Array, at, n);
  return { skins: rec(sk, nk, SIZE.Skin, (a) => ({ part: I(a, 1)[0], opened: !!I(a, 2)[1], geo: geo(b, a + 8) })), seams: rec(se, ns, SIZE.Seam, (a) => ({ rec: F(a, 25), i: I(a + 192, 1)[0], j: I(a + 196, 1)[0], sA: F(a + 16, 1)[0], sB: F(a + 88, 1)[0] })),
    fits: rec(fi, nf, SIZE.Fitted, (a) => { const [part, , seated, nr] = I(a, 4), [rv, rg] = new Uint32Array(b, a + 80, 2), tub = I(a + 104, 1)[0]; return { part, seated: !!seated, sill: seated ? geo(b, a + 16) : null, tub: tub ? geo(b, a + 48) : null, rivets: nr ? F(rv, nr * 6) : null, rings: tub ? F(rg, 576) : null, scr: F(a + 88, 2) }; }),
    cut: L.map((_, i) => (new Uint32Array(b, cu + i * SIZE.Geo, 1)[0] ? geo(b, cu + i * SIZE.Geo) : null)) };
}
// a seam's two parts and their meshes (role 0, 1). -> a mesh each { P, N } or null
export function seamK(A, B, S, L) {
  const E = mod(); if (!E) return null; E.areset(); const s = put(E, S.rec), p = parts(E, [A, B]), [l, at] = meshes(E, L), h = E.seam(p, s, l, L.length) >>> 0, b = E.memory.buffer, hit = new Uint8Array(b, h, L.length);
  return L.map((m, i) => (hit[i] ? { P: c(b, Float32Array, at[i][0], m.P.length), N: m.N ? c(b, Float32Array, at[i][1], m.N.length) : null } : null));
}
