// A vehicle's geometry through the compiled module (kern/vehicle.cpp): the lean paint bake (gfx/layers/vehicleLean.js, its
// JavaScript twin), today's vertex layout (gfx/layers/vehicle.js layout) and a parked model's pieces joined (traffic.js).
// Plain arrays and three's BufferAttributes in, new typed arrays out; each returns null where there's no compiled code.
import { WASM } from '../vendor/kern/vehicle.js';
import { KMOD, instance } from './kernMod.js';

let E0; const mod = () => (!KMOD.on ? null : E0 && E0.memory.buffer.byteLength < 64e6 ? E0 : (E0 = instance('vehicle', WASM))); // (a big merge's memory isn't kept for good)
const TYPE = new Map([[Float32Array, 0], [Uint8Array, 1], [Uint8ClampedArray, 1], [Int8Array, 2], [Uint16Array, 3], [Int16Array, 4]]);
const put = (E, A) => { if (!A) return 0; const p = E.aalloc(A.byteLength) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; };
// a BufferAttribute's record [ptr, numbers a vertex, type, normalized] (an interleaved or odd one: copied out as floats)
function attr(E, a) {
  if (!a) return [0, 0, 0, 0]; const t = a.isInterleavedBufferAttribute ? undefined : TYPE.get(a.array.constructor);
  if (t !== undefined) return [put(E, a.array), a.itemSize, t, a.normalized ? 1 : 0];
  const w = a.itemSize, F = new Float32Array(a.count * w); for (let i = 0; i < a.count; i++) for (let c = 0; c < w; c++) F[i * w + c] = a.getComponent(i, c); return [put(E, F), w, 0, 0];
}
const NAMES = ['position', 'normal', 'uv', 'uv1', 'color', 'pvRM', 'livMaskA', 'livPos', 'cabinLight', 'cabinSun'];
const u32 = (l) => (l instanceof Uint32Array ? l : Uint32Array.from(l));
// the record both read (vehicle.cpp Job); J: { g, ranges, light, livM, ...the bake's }
function job(E, J) {
  const p = E.job() >>> 0, A = NAMES.map((k) => attr(E, J.g.attributes[k])), nr = J.ranges.length, one = new Float64Array(nr * 2).fill(1);
  const rg = put(E, Int32Array.from(J.ranges.flatMap((r) => [r.part, r.vs, r.vc]))), su = put(E, J.su || one), liv = J.livM ? put(E, Float64Array.from(J.livM.flatMap((m) => [...m]))) : 0;
  const light = put(E, J.light), cm = put(E, J.cm), rm = put(E, J.rm), lay = put(E, J.lay), full = J.full ? put(E, u32(J.full)) : 0, lod = J.lod ? put(E, u32(J.lod)) : 0, cf = J.rt ? put(E, Int32Array.from(J.rt.full)) : 0, cl = J.rt?.lod ? put(E, Int32Array.from(J.rt.lod)) : 0;
  const D = new Float64Array(E.memory.buffer, p, 26), I = new Int32Array(E.memory.buffer, p, 117);
  if (J.full) { D.set(J.diffuse); D.set([J.cc, J.w, J.rough, J.metal, J.subMin], 3); D.set(J.T, 8); if (J.T2) D.set(J.T2, 17); }
  A.forEach((a, i) => I.set(a, 52 + i * 4));
  I.set([rg, su, liv, light, cm, rm, lay, full, lod, cf, cl, nr, J.ch1 ? 1 : 0, J.T2 ? 1 : 0, J.winCh1 ? 1 : 0, J.livery ? 1 : 0, J.mask0 || 0, J.cab ? 1 : 0, J.sun ? 1 : 0, J.nLay || 0, J.full?.length || 0, J.lod?.length || 0, J.rt ? 1 : 0, J.sub || 0, J.many || 0], 92);
  return p;
}
// vehicle.js leanSource and vehicleLean.js bakeSteps in one: { buffers, n, full, lod, stats } (the attributes: LEAN_ATTRS there).
// J: { g, ranges, full, lod, rt } and what the material says (vehicle.js leanBakeOf)
export function leanBakeK(J) {
  const E = mod(); if (!E) return null;
  const p = E.bake(job(E, J)) >>> 0, b = E.memory.buffer, O = new Int32Array(b, p, 34), S = new Float64Array(b, p + 136, 3), n = O[0], nr = J.ranges.length, copy = (T, q, k) => new T(b, q >>> 0, k).slice();
  const lists = (at, run) => { const R = [0, 1, 2, 3, 4].map((k) => copy(Uint32Array, O[6 + at + k], O[16 + at + k])); if (run) { const c = copy(Int32Array, run, nr * 5); R.runs = R.map((_, k) => c.subarray(k * nr, (k + 1) * nr)); } return R; };
  const buffers = [copy(Float32Array, O[1], n * 3), copy(Int16Array, O[2], n * 4), copy(Float32Array, O[3], n * 2), copy(Float32Array, O[5], n * 12)]; if (J.T2) buffers.push(copy(Float32Array, O[4], n * 2));
  return { buffers, n, full: lists(0, O[26]), lod: J.lod ? lists(5, O[27]) : null, stats: { srcTris: O[28], tris: O[29], fallbackTris: O[30], trimTris: O[31], n0: O[32], verts: n, subTris: O[29] - O[28], plainArea: S[0], edgeArea: S[1], trimArea: S[2] } };
}
// vehicle.js layout's buffers, or null
export function layoutK(g, ranges, { partK, liv, livM, light }) {
  const E = mod(); if (!E) return null;
  const p = E.layout(job(E, { g, ranges, livM, light }), partK ?? NaN, liv ? 1 : 0) >>> 0, b = E.memory.buffer, O = new Int32Array(b, p, 6), n = O[0], c = (T, q, k) => new T(b, q >>> 0, k).slice();
  return { buffers: [c(Float32Array, O[1], n * 3), c(Int16Array, O[2], n * 4), c(Float32Array, O[3], n * 2), c(Float32Array, O[4], n * 2), c(Float32Array, O[5], n * 20)], n };
}
// pieces joined, unindexed: each { g (with a normal), m: its Matrix4's elements, nm: its normal matrix's, flip }: { position,
// normal, uv, uv1 (when every piece has it), livPos (the same) }, or null
export function joinK(pieces) {
  const E = mod(); if (!E) return null; E.areset();
  const n = pieces.map((q) => (q.g.index || q.g.attributes.position).count), N = n.reduce((s, k) => s + k, 0), has = (k) => pieces.every((q) => q.g.attributes[k]), u1 = has('uv1'), lv = has('livPos'), al = (w) => E.aalloc(N * w * 4) >>> 0;
  const out = [al(3), al(3), al(2), u1 ? al(2) : 0, lv ? al(3) : 0], a = E.aalloc(160) >>> 0, m = E.aalloc(200) >>> 0, ex = [u1, lv]; let at = 0;
  pieces.forEach((q, i) => {
    const A = q.g.attributes, R = [A.position, A.normal, A.uv, ex[0] ? A.uv1 : null, null, null, null, ex[1] ? A.livPos : null, null, null].map((x) => attr(E, x)), ix = q.g.index?.array, x = put(E, ix), b = E.memory.buffer;
    new Int32Array(b, a, 40).set(R.flat()); new Float64Array(b, m, 16).set(q.m); new Float64Array(b, m + 128, 9).set(q.nm);
    E.piece(a, x, ix ? ix.BYTES_PER_ELEMENT : 0, n[i], m, m + 128, q.flip ? 1 : 0, at, ...out); at += n[i];
  });
  const f = (p, w) => new Float32Array(E.memory.buffer, p, N * w).slice();
  return { position: f(out[0], 3), normal: f(out[1], 3), uv: f(out[2], 2), ...(u1 ? { uv1: f(out[3], 2) } : {}), ...(lv ? { livPos: f(out[4], 3) } : {}) };
}

// a geometry's area (farLod.js area): points P, corners ix (or none), n corners; or null
export function areaK(P, ix, n) { const E = P instanceof Float32Array && n > 300 && (!ix || ix instanceof Uint16Array || ix instanceof Uint32Array) ? mod() : null; if (!E) return null; E.areset(); return E.area(put(E, P), put(E, ix), ix ? ix.BYTES_PER_ELEMENT : 0, Math.floor(n / 3)); }
// farLod.js hull2: the convex hull of points (P: x, y, z in a row) seen along an axis, their numbers u and w: [[x, y], ...]
export function outlineK(P, u, w) {
  const E = mod(); if (!E) return null; E.areset(); const n = P.length / 3, p = E.aalloc(n * 16 + 16) >>> 0, q = new Float64Array(E.memory.buffer, p, n * 2); for (let i = 0; i < n; i++) { q[i * 2] = P[i * 3 + u]; q[i * 2 + 1] = P[i * 3 + w]; }
  const m = E.outline(p, n), r = new Float64Array(E.memory.buffer, p, m * 2), H = new Array(m); for (let i = 0; i < m; i++) H[i] = [r[i * 2], r[i * 2 + 1]]; return H;
}

// three's mergeVertices' numbers (mergeVerts.js): { remap: each corner's new vertex, first: each new vertex's source }, or null
export function weldK(attrs, index, n, nv, mul, add) {
  const E = mod(); if (!E) return null; E.areset();
  const R = attrs.flatMap((a) => attr(E, a)), x = put(E, index?.array), a = E.aalloc(R.length * 4) >>> 0, out = E.aalloc(n * 8 + 8) >>> 0; new Int32Array(E.memory.buffer, a, R.length).set(R);
  const m = E.weld(a, attrs.length, x, index ? index.array.BYTES_PER_ELEMENT : 0, n, nv, mul, add, out), b = E.memory.buffer; return { remap: new Uint32Array(b, out, n).slice(), first: new Uint32Array(b, out + n * 4, m).slice() };
}

// cabinLight.js sigOf's sample of an array (one number in `step`) into its two running hashes: the two after it, or null
export function sigK(A, step, h1, h2) {
  const ty = A instanceof Float32Array ? 0 : A instanceof Uint16Array ? 1 : A instanceof Uint32Array ? 2 : -1, E = ty < 0 || A.length < 256 ? null : mod(); if (!E) return null; E.areset();
  const p = put(E, A), h = put(E, Uint32Array.of(h1, h2)); E.sig(p, ty, A.length, step, h); return new Int32Array(E.memory.buffer, h, 2);
}
