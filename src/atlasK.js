// The facade atlas's pixel passes through compiled code (kern/atlas.cpp): the lean atlas (gfx/layers/leanAtlas.js) and
// the packed one (buildings.js packAtlas). An instance a bake, its memory given up with it (some 20-90 MB).
import { WASM } from '../vendor/kern/atlas.js';
import { instance } from './kernMod.js';

const put = (E, A) => { if (!A) return 0; const p = E.aalloc(A.byteLength) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; };
// J: { src, w, codes, ncell, cutA, nrm, n, sizes, layers: [{ kind (0 a code's own, 1 band, 2 corn, 3 awn), c, cut, rooms (0 none, 1 a flat's, 2 a shop's) }], cells, s2l, l2s, k: the
// constants } -> { arr, lc, mips }, or null
export function leanAtlasK(J) {
  const E = instance('atlas', WASM); if (!E) return null; const S = E.atlas(0) >>> 0, { n, sizes, layers: Ls, k } = J, NL = Ls.length, al = (b) => E.aalloc(b) >>> 0;
  const arr = al(n * n * NL * 4), lc = al(J.cells * 32), mips = sizes.map((s) => al(s * s * NL * 4)), P = [put(E, J.s2l), put(E, J.l2s), put(E, J.src), put(E, J.cutA), put(E, J.nrm), put(E, J.codes), arr, lc, put(E, Uint32Array.from(mips)), put(E, Int32Array.from(sizes)), put(E, Float64Array.from(sizes, (_, i) => k.far[Math.min(i, k.far.length - 1)]))];
  new Uint8Array(E.memory.buffer, lc, J.cells * 32).fill(0); // (the arena isn't zeroed)
  new Float64Array(E.memory.buffer, S, 6).set([J.rs, k.bandV, k.relief.k, k.relief.up, k.relief.left, k.winT]); const I = new Int32Array(E.memory.buffer, S, E.sizes() / 4); I.set(P, 12); I.set([J.w, n, J.cp, J.pd, sizes.length, J.ncell, J.cells, k.rim0, k.rim0g, k.rimMin, k.edgeA, 0], 37);
  E.begin(S);
  Ls.forEach((l, L) => { const any = E.base(S, L, l.kind, l.c, l.cut ? 1 : 0); if (any && l.rooms) E.rooms(S, L, l.c, l.rooms - 1); E.rest(S, L, l.c, l.cut ? 1 : 0); });
  const b = E.memory.buffer, c = (T, p, q) => new T(b, p, q).slice(); return { arr: c(Uint8Array, arr, n * n * NL * 4), lc: c(Float32Array, lc, J.cells * 8), mips: sizes.map((s, i) => ({ size: s, data: c(Uint8Array, mips[i], s * s * NL * 4) })) };
}
export function packK(col, d, W, H, out) {
  const E = instance('atlas', WASM); if (!E) return false; E.areset(); const a = put(E, col), b = put(E, d), o = E.aalloc(W * H * 4) >>> 0; E.pack(a, b, W, H, o); out.set(new Uint8Array(E.memory.buffer, o, W * H * 4)); return true;
}
