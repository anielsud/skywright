// A mesh simplified in compiled code (kern/simplify.cpp): meshoptimizer's own answer, the same corners in the same order
// (tools/test/simplifyk.js), without the work it does again each round. Asked through simplified.js, which keeps the answers.
import { WASM } from '../vendor/kern/simplify.js';
import { KMOD, instance, putIn } from './kernMod.js';

let E0, turn = 0; const mod = () => (!KMOD.on ? null : E0 && E0.memory.buffer.byteLength < 64e6 ? E0 : (E0 = instance('simplify', WASM))); // (a big mesh's memory isn't kept for good)
/* what a mesh's parts share: P (3 numbers a vertex), the attributes as { a: Float32Array or null (zeros), n: numbers a vertex } (one or
   two of them), a weight for each number, how; null: no compiled code, or a weight of 0 (left to meshoptimizer) */
export function simplifier(P, attrs, weights, permissive) {
  const E = weights.length > 16 || weights.some((w) => !(w > 0)) ? null : mod(); if (!E) return null; const al = (A) => putIn(E, A, E.aalloc), n = [0, 1].map((k) => attrs[k]?.n || 0), lists = [];
  let p, at, w, h, mine = 0; /* (put in again when another asked in between: one arena for them all) */
  const load = () => { E.areset(); p = al(P); at = [0, 1].map((k) => (attrs[k]?.a ? al(attrs[k].a) : 0)); w = al(Float32Array.from(weights)); h = E.aalloc(16) >>> 0; for (const l of lists) l.q = al(l.I); E.keep(); mine = ++turn; };
  load();
  /* kept: Map-like { get(key), set(key, corners) }; I: the shared list's corners put in by list(), or a part's own Uint32Array */
  return {
    list: (I) => { const l = { I, q: 0, w: I.BYTES_PER_ELEMENT }; lists.push(l); if (mine !== turn) load(); else { E.back(); l.q = al(I); E.keep(); } return l; },
    part(I, is, ic, vs, vc, err, kept) {
      if (mine !== turn) load(); E.back(); let l; if (I instanceof Uint32Array) l = al(I); else { l = E.aalloc(ic * 4) >>> 0; E.local(I.q, I.w, is, ic, vs, l); }
      const q = p + vs * 12, a = at.map((x, k) => (x ? x + vs * n[k] * 4 : 0)); new Uint32Array(E.memory.buffer, h, 4).set([ic, vc, 0x811c9dc5, 0x1234567]);
      E.hash(l, ic * 4, h); E.hash(q, vc * 12, h); a.forEach((x, k) => x && E.hash(x, vc * n[k] * 4, h));
      const key = `${new Uint32Array(E.memory.buffer, h, 4).join()},${ic},${vc},${err},${weights.join()},${permissive},${a.map((x) => !!x)}`; let r = kept.get(key); if (r) return r;
      const o = E.aalloc(ic * 4) >>> 0, m = E.run(l, ic, q, vc, a[0], n[0], a[1], n[1], w, err, permissive ? 1 : 0, o); if (m < 0) return null;
      r = new Uint32Array(E.memory.buffer, o, m).slice(); kept.set(key, r); return r;
    },
  };
}
// a key for arrays' content (128 bits: two contents never share one), or null
export function contentHash(arrays) {
  const E = mod(); if (!E) return null; turn++; E.areset(); const h = E.aalloc(16) >>> 0; E.keep(); new Uint32Array(E.memory.buffer, h, 4).set([arrays.length, 0, 0x811c9dc5, 0x1234567]);
  for (const A of arrays) { E.back(); E.hash(putIn(E, A, E.aalloc), A.byteLength, h); } return new Uint32Array(E.memory.buffer, h, 4).join();
}
