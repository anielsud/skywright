// A vehicle's geometry through the compiled module (kern/vehicle.cpp): the lean paint bake (what gfx/layers/vehicleLean.js explains) and today's vertex
// layout (gfx/layers/vehicle.js). three's BufferAttributes in, read where they lie; what's made is read where it lies too: views of the works' room,
// good until it's next asked for anything, so they're sent at once (vehicle.js meshOf) and copied nowhere.
import { works, worksIf as mod, put, nums, attr } from './worksK.js';

const NAMES = ['position', 'normal', 'uv', 'uv1', 'color', 'pvRM', 'livMaskA', 'livPos', 'cabinLight', 'cabinSun'];
// an sRGB texel's byte as the GPU decodes it; a palette's maps (acBatch.js, vehicle.js paletteOf) as the compiled code reads them (vehicle.cpp Texels)
let LIN = null; export const linear = (E) => put(E, (LIN ||= Float64Array.from({ length: 256 }, (_, b) => { const x = b / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); })));
export const texelsOf = (E, P) => put(E, Int32Array.from([P.map, P.roughnessMap, P.metalnessMap].flatMap((p) => (p ? [put(E, p.d), p.W, p.H, p.t.flipY ? 1 : 0, p.t.colorSpace === 'srgb' ? 1 : 0] : [0, 0, 0, 0, 0]))));
// the record both read (vehicle.cpp Job); J: { g, ranges: { part, vs, vc, is, ic } each, ...the rest by name there }; lod: vehicle.js lodIndicesOf's list; only: [list, list]; mats, livM: a matrix a range; pal: a palette's maps
function job(E, J) {
  const p = E.paintJob() >>> 0, { g } = J, ix = g.index, A = NAMES.flatMap((k) => attr(E, g.attributes[k])), nr = J.ranges.length, mats = (L) => (L ? nums(E, L.flatMap((m) => [...m])) : 0), only = J.only && [J.only[0], J.only[1] || []];
  const ptr = [put(E, Int32Array.from(J.ranges.flatMap((r) => [r.part, r.vs, r.vc, r.is, r.ic]))), put(E, J.su || new Float64Array(nr * 2).fill(1)), mats(J.livM), J.key ? mats(J.mats) : 0, nums(E, J.key), J.pal ? linear(E) : 0, J.pal ? texelsOf(E, J.pal) : 0, put(E, J.lay), put(E, ix), put(E, J.lod), J.lod ? put(E, Int32Array.from(J.lod.counts)) : 0, only ? put(E, Uint32Array.from([...only[0], ...only[1], 0])) : 0];
  const on = (x) => (x ? 1 : 0), D = new Float64Array(E.memory.buffer, p, 26), I = new Int32Array(E.memory.buffer, p, 122);
  if (J.diffuse) { D.set(J.diffuse); D.set([J.cc, J.w, J.rough, J.metal, J.subMin], 3); D.set(J.T, 8); if (J.T2) D.set(J.T2, 17); }
  I.set(A, 52); I.set(ptr, 92);
  I.set([nr, on(J.ch1), on(J.T2), on(J.winCh1), on(J.livery), J.mask0 || 0, on(J.cab), on(J.sun), J.nLay || 0, ix ? ix.array.BYTES_PER_ELEMENT : 0, J.lod?.length || 0, on(J.runs), J.sub || 0, J.many || 0, on(J.palCh1), only?.[0].length || 0, only?.[1].length || 0, on(J.compact)], 104);
  return p;
}
const viewed = (E, L) => L.map(([T, p, n]) => new T(E.memory.buffer, p >>> 0, n)), indexed = (n, p, k) => [n > 65535 ? Uint32Array : Uint16Array, p, k], bytes = (o) => { o.bytes = o.buffers.reduce((s, b) => s + b.byteLength, 0) + o.indices.byteLength; return o; };
// the paint bake: { buffers, indices (vehicleLean.js LEAN_ATTRS: every list the programs draw), n, bytes, full, lod: each { at: [first, how many] a program's list (0 plain, 1 to 3 the
// edge programs), fall: the fallback triangles' own list, source vertices (vehicle.js layout's only), runs: with J.runs, the triangles a range in each of the five }, stats }
export function leanBakeK(J) {
  const E = works(), p = E.paint(job(E, J)) >>> 0, b = E.memory.buffer, O = new Int32Array(b, p, 52), S = new Float64Array(b, p + 136, 3), n = O[0], nr = J.ranges.length;
  const lists = (at, run) => ({ at: [0, 1, 2, 3].map((k) => [O[42 + at + k], O[16 + at + k]]), fall: new Uint32Array(b, O[10 + at] >>> 0, O[20 + at]).slice(), runs: run ? [0, 1, 2, 3, 4].map((k) => new Int32Array(b, (run >>> 0) + k * nr * 4, nr).slice()) : null });
  const [indices, ...buffers] = viewed(E, [indexed(n, O[40], O[41]), [Float32Array, O[1], n * 3], [Int16Array, O[2], n * 4], [Float32Array, O[3], n * 2], [Float32Array, O[5], n * 12], ...(J.T2 ? [[Float32Array, O[4], n * 2]] : [])]);
  return bytes({ buffers, indices, n, full: lists(0, O[26]), lod: J.lod ? lists(5, O[27]) : null, stats: { srcTris: O[28], tris: O[29], fallbackTris: O[30], trimTris: O[31], n0: O[32], verts: n, subTris: O[29] - O[28], plainArea: S[0], edgeArea: S[1], trimArea: S[2] } });
}
// today's layout: { buffers, indices, n, bytes, at: [first, how many] of the full list and the chase view's }. J: also partK, liv; only: these lists in place of the ranges' own; compact: only the vertices they use
export function layoutK(J) {
  const E = works(), p = E.lay(job(E, J), J.partK ?? NaN, J.liv ? 1 : 0) >>> 0, O = new Int32Array(E.memory.buffer, p, 10), n = O[0], all = J.ranges.reduce((s, r) => s + (J.g.index ? r.ic : r.vc), 0), nL = J.only ? [J.only[0].length, J.only[1]?.length || 0] : [all, J.lod?.length || 0];
  const [indices, ...buffers] = viewed(E, [indexed(n, O[6], O[7]), [Float32Array, O[1], n * 3], [Int16Array, O[2], n * 4], [Float32Array, O[3], n * 2], [Float32Array, O[4], n * 2], [Float32Array, O[5], n * 20]]);
  return bytes({ buffers, indices, n, at: nL.map((k, i) => [O[8 + i], k]) });
}

// a geometry's area (farLod.js area): attributes P, its points, and ix, its corners (or none), n of them; or null
export function areaK(P, ix, n) { const w = ix?.array.BYTES_PER_ELEMENT ?? 0, E = P.array instanceof Float32Array && n > 300 && w !== 1 ? mod() : null; if (!E) return null; E.areset(); return E.area(put(E, P), put(E, ix), w, Math.floor(n / 3)); }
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

// cabinLight.js sigOf's sample of an attribute's array (one number in `step`) into its two running hashes: the two after it, or null
export function sigK(a, step, h1, h2) {
  const A = a.array, len = A.length, ty = A instanceof Float32Array ? 0 : A instanceof Uint16Array ? 1 : A instanceof Uint32Array ? 2 : -1, E = ty < 0 || len < 256 ? null : mod(); if (!E) return null; E.areset();
  const p = put(E, a), h = put(E, Uint32Array.of(h1, h2)); E.sig(p, ty, len, step, h); return new Int32Array(E.memory.buffer, h, 2);
}
