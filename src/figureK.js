// A crew figure's body and clothes through compiled code (kern/figure.cpp): body.js poseBody's blend and crew.js bodyShell's
// garments, whose JavaScript is their twin. One instance: a figure is built in one go.
import { WASM } from '../vendor/kern/figure.js';
import { KMOD, instance } from './kernMod.js';
let E0; const mod = () => (!KMOD.on ? null : (E0 ??= instance('figure', WASM)));
const put = (E, A) => { const p = E.room(A.byteLength) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; };

// poseBody's blend: S the body (n, pos, bi, bw), dq (per bone: 8 numbers or null), segs (the segments in order, each { dq, M, src:
// its frame's inverse, len, bone, as }), segOf (per bone: a segment's index), knees [{ kn, a, th, sh }], spine: that
// segment's index. -> { pos, along, skinIndex, skinWeight, segI (per vertex: a segment's index) }, or null
export function poseK({ S, scale, KR, dq, segs, segOf, knees, rigid, spine }) {
  const E = mod(); if (!E) return null; E.areset(); const n = S.n, nP = 80, nS = 344, nK = 56, /* (figure.cpp Pose, Seg, Knee) */ nb = dq.length, al = (b) => E.room(b) >>> 0;
  const D = new Float64Array(nb * 8), has = new Uint8Array(256); dq.forEach((d, i) => { if (d) { D.set(d, i * 8); has[i] = 1; } });
  const G = new Float64Array(segs.length * nS / 8), Gi = new Int32Array(G.buffer), at = new Map(segs.map((g, i) => [g, i])); segs.forEach((g, i) => { const o = i * nS / 8; G.set(g.dq, o); G.set(g.M.elements, o + 8); G.set(g.src.elements, o + 24); G[o + 40] = g.len ? g.len[0] : 1; Gi.set([g.bone, g.as ? at.get(g.as) : -1, g.len ? 1 : 0, 0], (o + 41) * 2); });
  const K = new Float64Array(2 * nK / 8), Ki = new Int32Array(K.buffer); knees.forEach((k, i) => { const o = i * nK / 8; K.set([k.kn.x, k.kn.y, k.kn.z, k.a.x, k.a.y, k.a.z], o); Ki.set([at.get(k.th), at.get(k.sh)], (o + 6) * 2); });
  const ptr = [put(E, S.pos), put(E, S.bi), put(E, S.bw), put(E, has), put(E, D), put(E, Int32Array.from(segOf, (g) => at.get(g))), put(E, G), put(E, K), al(n * 12), al(n * 4), al(n * 16), al(n * 8), al(n)], p = al(nP);
  const b = E.memory.buffer, [out, along, skW, skI, segI] = ptr.slice(8); new Uint8Array(b, along, n * 4).fill(0); new Uint8Array(b, skW, n * 16).fill(0); new Uint8Array(b, skI, n * 8).fill(0);
  new Float64Array(b, p, 2).set([scale, KR]); new Int32Array(b, p + 16, 16).set([...ptr, n, rigid ? 1 : 0, at.get(spine)]); E.pose(p);
  const c = (T, q, m) => new T(b, q, m).slice(); return { pos: c(Float32Array, out, n * 3), along: c(Float32Array, along, n), skinWeight: c(Float32Array, skW, n * 4), skinIndex: c(Uint16Array, skI, n * 4), segI: c(Uint8Array, segI, n) };
}
// the clothes of a posed body BP (pos, nrm, skinIndex, skinWeight, index): shell(fields (Float32Arrays), { base, off, hem, smooth, skinHem }) ->
// { Q, nrm, skinIndex, skinWeight, ix, open: its open edges' ends in pairs }, or null: nothing of it. null without compiled code
export function clothier(BP) {
  const E = mod(); if (!E) return null; E.areset(); const n = BP.pos.length / 3, ni = BP.index.length; E.body(n, ni); const f = n * 12, p = E.bodyAt() >>> 0, b0 = E.memory.buffer;
  new Float32Array(b0, p, n * 3).set(BP.pos); new Float32Array(b0, p + f, n * 3).set(BP.nrm); new Float32Array(b0, p + f * 4, n * 4).set(BP.skinWeight); new Uint32Array(b0, p + f * 4 + n * 16, ni).set(BP.index); new Uint16Array(b0, p + f * 4 + n * 16 + ni * 4, n * 4).set(BP.skinIndex); const own = (LAST = {});
  return (FL, { base, off, hem, smooth, skinHem }) => {
    if (LAST !== own) throw new Error('figureK: another figure was begun'); E.areset(); const F = E.room(n * 4 * FL.length) >>> 0; FL.forEach((A, j) => new Float32Array(E.memory.buffer, F + j * n * 4, n).set(A));
    const r = E.shell(F, FL.length, base ? 1 : 0, off, hem, smooth, skinHem ? 1 : 0) >>> 0; if (!r) return null; const b = E.memory.buffer, [Q, N, W, I, ix, op, nv, nt, no] = new Int32Array(b, r, 9), c = (T, q, m) => new T(b, q >>> 0, m).slice();
    return { Q: c(Float32Array, Q, nv * 3), nrm: c(Float32Array, N, nv * 3), skinIndex: c(Uint16Array, I, nv * 4), skinWeight: c(Float32Array, W, nv * 4), ix: c(Uint32Array, ix, nt), open: c(Uint32Array, op, no) };
  };
}
let LAST = null;

// threeFast.js's box of a posed figure: points P, their bones I (whole numbers) and weights W, the bones' matrices M, the mesh's bind matrix
// and its inverse -> [min, max] (6 numbers), or null: no compiled code, or a point that isn't a number
export function skinBoxK(P, I, W, n, M, bind, inv) {
  const wide = I instanceof Uint16Array, E = n > 64 && (wide || I instanceof Uint8Array) ? mod() : null; if (!E) return null; E.areset();
  const B = new Float64Array(32); B.set(bind); B.set(inv, 16); const o = E.room(48) >>> 0, a = [put(E, P), put(E, I), wide ? 2 : 1, put(E, W), n, put(E, M), M.length / 16, put(E, B), o]; return E.skinbox(...a) ? new Float64Array(E.memory.buffer, o, 6) : null;
}
