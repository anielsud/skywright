// A road job's block of bytes, and its answer's (kern/roads.h packJob, packAnswer), as arrays: put together and taken apart in JavaScript.
const F32 = Float32Array, F64 = Float64Array, I32 = Int32Array, U32 = Uint32Array, U16 = Uint16Array, U8 = Uint8Array;
const JOB = { net: [F64, I32, F64, U8, F64, U8, I32, I32, I32, I32, I32, F64, I32, I32], tile: [F64, I32, F64, F64, U8, F64, F64, I32, F64, I32, I32, F64, I32, I32, F64, I32] };
export function pack(pairs, L) { /* (L: [[slot, array], ...]) */
  let at = pairs * 8; const to = L.map(([, a]) => { if (!a?.length) return 0; const o = (at + 15) & ~15; at = o + a.byteLength; return o; }), B = new ArrayBuffer(at), H = new I32(B, 0, pairs * 2); L.forEach(([s, a], k) => { if (!to[k]) return; H[s * 2] = to[k]; H[s * 2 + 1] = a.length; new a.constructor(B, to[k], a.length).set(a); }); return B;
}
export const packJob = (type, A) => pack(16, A.map((a, q) => [q, a]));
// (at: where in a buffer the block is)
const reader = (B, at = 0) => { const H = new I32(B, at, 256); return (T, s) => (H[s * 2 + 1] ? new T(B.slice(at + H[s * 2], at + H[s * 2] + H[s * 2 + 1] * T.BYTES_PER_ELEMENT)) : new T(0)); };
export function jobOf(type, B) { const H = new I32(B, 0, 32); return JOB[type].map((T, s) => (H[s * 2 + 1] ? new T(B.slice(H[s * 2], H[s * 2] + H[s * 2 + 1] * T.BYTES_PER_ELEMENT)) : new T(0))); }
const MATS = ['tarmac', 'shoulder', 'sidewalk', null, 'deck', 'paths', 'skirt'], SOUPS = ['bridge', 'tube', 'light'], NAMES = [['position', 3], ['normal', 3], ['uv', 2], ['rinfo', 3], ['rjunc', 4]];
export function answerOf(type, B, at = 0) {
  const get = reader(B, at); if (type === 'net') return { start: get(I32, 1), J: get(F64, 2), near: get(I32, 3), ids: get(I32, 4) };
  const geo = (s) => { const pos = get(F32, s); return pos.length && { attrs: [['position', pos, 3], ['normal', get(F32, s + 1), 3]], index: get(pos.length / 3 > 65535 ? U32 : U16, s + 5), box: get(F64, s + 6) }; };
  const geos = MATS.map((key, q) => { const s = 8 + q * 8, g = key && geo(s); if (!g) return null; for (let k = 2; k < 5; k++) { const a = get(F32, s + k); if (a.length) g.attrs.push([NAMES[k][0], a, NAMES[k][1]]); } [g.order, g.split] = get(I32, s + 7); g.key = key; return g; }).filter(Boolean).sort((a, b) => a.order - b.order);
  const structs = SOUPS.map((key, q) => { const s = 64 + q * 8, g = geo(s); if (!g) return null; g.key = key; const A = get(F64, s + 2); g.parts = []; for (let a = 0; a < A.length; a += 11) g.parts.push({ offset: A[a], count: A[a + 1], box: Array.from(A.subarray(a + 4, a + 10)) }); const far = get(U32, s + 3); if (far.length) g.far = { index: far, runs: get(I32, s + 4) }; return g; }).filter(Boolean);
  return { geos, structs };
}
// the other way: { geos, structs } -> its block
export function packAnswer({ geos = [], structs = [] }) {
  const L = [], one = (g, s) => { for (const [n, a] of g.attrs) L.push([s + NAMES.findIndex(([k]) => k === n), a]); L.push([s + 5, g.index], [s + 6, F64.from(g.box)]); };
  for (const g of geos) { const s = 8 + MATS.indexOf(g.key) * 8; one(g, s); L.push([s + 7, I32.of(g.order, g.split || 0)]); }
  for (const g of structs) { const s = 64 + SOUPS.indexOf(g.key) * 8; one(g, s); if (g.parts?.length) L.push([s + 2, F64.from(g.parts.flatMap((q) => [q.offset, q.count, 0, 0, ...q.box, 0]))]); if (g.far) L.push([s + 3, U32.from(g.far.index)], [s + 4, I32.from(g.far.runs)]); }
  return pack(128, L.sort((a, b) => a[0] - b[0]));
}
// what a World's road tiles have made (U: its roadsK.js; in Node nothing takes them), a mesh each: { tile, key, kind (t: tarmac, s: gravel and paths, p: pavements), pos, uv, ri, rj, idx, box }
const READ = new WeakMap(), KIND = { tarmac: 't', deck: 't', shoulder: 's', paths: 's', sidewalk: 'p' };
export function ribbonsOf(U) {
  const seen = READ.get(U) || READ.set(U, new Map()).get(U); return U.fresh(1).flatMap((q) => { if (!seen.has(q.at)) seen.set(q.at, answerOf('tile', U.E.memory.buffer.slice(q.at, q.at + q.bytes)).geos.map((g) => { const A = Object.fromEntries(g.attrs); return { tile: q.tile, key: g.key, kind: KIND[g.key], pos: A.position, uv: A.uv, ri: A.rinfo, rj: A.rjunc, idx: g.index, box: g.box }; })); return seen.get(q.at); });
}
// a three.js geometry as one of its meshes; and such blocks given to the layers as roadsK.js does (fresh, took), all of them again to a layer just made (which reads structs)
export function recOf(g, key, o = {}) { if (!g.boundingBox) g.computeBoundingBox(); const { min, max } = g.boundingBox; return { key, attrs: Object.entries(g.attributes).map(([n, a]) => [n, a.array, a.itemSize]), index: g.index.array, box: [min.x, min.y, min.z, max.x, max.y, max.z, 0, 0, 0, 0], order: 0, ...o }; }
export function lender(E, putIn, structs) {
  const L = [], had = new Map(), p = E.rgBare() >>> 0; let sent = 0; /* (how many a layer of structures has had: all of them again to the next) */ const hand = (q) => { if (q.A) E.rgGive(p, q.tile, putIn(E, q.A), 2); else if (!q.at) { E.areset(); E.rgLight(p, q.tile, q.n, q.n ? putIn(E, q.P, E.aalloc) : 0, q.n ? putIn(E, q.H, E.aalloc) : 0); } };
  return { E, p, /* (read in C++: kern/scene.h, stood.h) */ get structs() { had.clear(); const n = sent; sent = 0; L.slice(0, n).forEach(hand); return structs; }, fresh: (who) => L.slice(had.get(who) || 0), took: (who) => { had.set(who, L.length); E.rgTook(p, who); if (who === 2) sent = L.length; },
    give(tile, A) { const B = new U8(packAnswer(A)); const q = { tile, at: putIn(E, B), bytes: B.length, A: A.structs?.length ? B : null, n: 0 }; L.push(q); if (A.geos?.length) E.rgGive(p, tile, putIn(E, B), 1); hand(q); }, light(tile, P, H) { const q = { tile, at: 0, n: P.length / 4, P: F32.from(P), H: F32.from(H) }; L.push(q); hand(q); } };
}
