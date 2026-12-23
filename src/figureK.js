// The page's side of kern/figure.cpp: a crew figure's body posed (body.js poseBody's blend) and the whole figure made on it (crew.js
// figureGeometry). One instance: a figure is built in one go.
import { WASM } from '../vendor/kern/figure.js';
import { always, burst } from './kernMod.js';
let helmets = null; const mod = burst(() => { const E = always('figure', WASM); if (E && helmets) putHelmets(E, helmets); return E; });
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
// ---- a whole figure (kern/cloth.h): its posed body, clothes, shoes, headgear and controls -> { material: { P, N, C, B, W, ix } } (points, normals, colours,
// bones, weights, triangles), what it has none of left out. n: what it is, by cloth.h's names (CLOTHSET): numbers, colours (0xrrggbb; null: none), vectors, lists
export const MATS = ['fabric', 'skin', 'paint', 'glass', 'rubber', 'metal', 'hair', 'tint', 'gold'];
const NAMES = {}; let nSpec = 0;
function names(E) { if (nSpec) return; const b = new Uint8Array(E.memory.buffer); let p = E.specNames() >>> 0, t = ''; while (b[p]) t += String.fromCharCode(b[p++]); for (const w of t.trim().split(' ')) { const [k, n] = w.split(':'); NAMES[k] = [nSpec, +n]; nSpec += +n; } }
export function dress(n, BP, lip) {
  const E = mod(); if (!E) throw new Error('figureK: no compiled code'); E.areset(); names(E); const S = new Float64Array(nSpec).fill(NaN);
  for (const [k, v] of Object.entries(n)) { const at = NAMES[k]; if (!at) throw new Error('figureK: ' + k); if (v == null || v === undefined) S[at[0]] = -1; else if (v.isVector3 || v.isQuaternion) v.toArray(S, at[0]); else if (typeof v === 'object') S.set(v, at[0]); else S[at[0]] = +v; }
  const nv = BP ? BP.pos.length / 3 : 0, ni = BP ? BP.index.length : 0, p = E.body(nv, ni) >>> 0, f = nv * 12, a = [S, ...(BP ? [BP.part, BP.eye, BP.along, BP.rest, lip] : [])].map((A) => put(E, A)); while (a.length < 6) a.push(0);
  if (BP) { const b = E.memory.buffer; new Float32Array(b, p, nv * 3).set(BP.pos); new Float32Array(b, p + f * 4, nv * 4).set(BP.skinWeight); new Uint32Array(b, p + f * 4 + nv * 16, ni).set(BP.index); new Uint16Array(b, p + f * 4 + nv * 16 + ni * 4, nv * 4).set(BP.skinIndex); }
  const o = E.figure(...a) >>> 0, b = E.memory.buffer, I = new Uint32Array(b, o, MATS.length * 8), out = {}, c = (T, q, m) => new T(b, q, m).slice();
  MATS.forEach((m, k) => { const [P, N, C, W, B, ix, v, t] = I.subarray(k * 8, k * 8 + 8); if (t) out[m] = { P: c(Float32Array, P, v * 3), N: c(Float32Array, N, v * 3), C: c(Float32Array, C, v * 3), B: c(Uint16Array, B, v * 4), W: c(Float32Array, W, v * 4), ix: v > 65535 ? c(Uint32Array, ix, t) : Uint16Array.from(new Uint32Array(b, ix, t)) }; });
  return out;
}
// the helmet models (assets/people/helmets.*), once: { meta: { road, mx, space }, pos, col, idx }
export function helmetModels(H) { const had = helmets, E = mod(); helmets = H; if (E && had !== H) putHelmets(E, H); }
function putHelmets(E, H) {
  const keep = (A) => { const p = E.halloc(A.byteLength) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; }, role = { shell: 0, accent: 1, visor: 2 }, L = ['road', 'mx', 'space'].map((k) => H.meta[k]), at = [0], P = []; for (const h of L) { for (const q of h.parts) P.push(role[q.role] ?? 3, MATS.indexOf(q.slot), q.v0, q.nv, q.i0, q.ni); at.push(P.length / 6); }
  const a = [H.pos, H.col, H.idx, Int32Array.from(P)].map(keep), R = L[2].ring, p = E.halloc(32 + 13 * 8) >>> 0; new Int32Array(E.memory.buffer, p, 8).set([...a, ...at]); new Float64Array(E.memory.buffer, p + 32, 13).set([...L[0].eye, ...L[1].eye, ...R.c, ...R.n, R.r]); E.helmets(p);
}

// threeFast.js's box of a posed figure: points P, their bones I (whole numbers) and weights W, the bones' matrices M, the mesh's bind matrix
// and its inverse -> [min, max] (6 numbers), or null: no compiled code, or a point that isn't a number
export function skinBoxK(P, I, W, n, M, bind, inv) {
  const wide = I instanceof Uint16Array, E = n > 64 && (wide || I instanceof Uint8Array) ? mod() : null; if (!E) return null; E.areset();
  const B = new Float64Array(32); B.set(bind); B.set(inv, 16); const o = E.room(48) >>> 0, a = [put(E, P), put(E, I), wide ? 2 : 1, put(E, W), n, put(E, M), M.length / 16, put(E, B), o]; return E.skinbox(...a) ? new Float64Array(E.memory.buffer, o, 6) : null;
}
