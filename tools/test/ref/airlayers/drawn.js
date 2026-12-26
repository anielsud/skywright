// What the compiled code would have drawn, read from where it has it (kern/traffic.h Out; kern/movers.h): the cars, their lamps, the birds, the lights, the boats, the rigs. For the old layers here, and the tools.
import * as THREE from 'three';
import { WorldK } from '../../../../src/worldK.js';
import { putIn } from '../../../../src/kernMod.js';
// ---- the compiled code's records: where, how many, whether they changed since this was last asked, their box: 9 numbers of each
const OUT = 88, seen = new Map();
export function outs(E, p, n) {
  const I = new Float64Array(n * 9); for (let k = 0; k < n; k++) { const a = p + k * OUT, w = new Int32Array(E.memory.buffer, a, 6), f = new Float64Array(E.memory.buffer, a + 32, 6), was = seen.get(E)?.get(a); I.set([w[0] >>> 0, w[1], was === w[5] ? 0 : 1, ...f], k * 9); if (!seen.has(E)) seen.set(E, new Map()); seen.get(E).set(a, w[5]); } return I;
}
export const recordsOf = (E, I, k) => new Float32Array(E.memory.buffer, I[k * 9], I[k * 9 + 1] * 16);
// a street's shapes, then its contact shadows (trafficK.js StreetK); pl: the camera's planes, or none: all of it
export function carsDrawn(K, pl = null) { const E = K.E; E.areset(); E.trDraw(K.S, pl ? putIn(E, pl, E.aalloc) : 0); return outs(E, E.trAt(K.S, 5) >>> 0, K.nShapes); }
export function lampsLit(K) { const E = K.E, n = E.trAt(K.S, 8), f = (q) => new Float32Array(E.memory.buffer, E.trAt(K.S, q) >>> 0, n * 3); return { n, get p() { return f(6); }, get c() { return f(7); } }; }
export const birdsDrawn = (K) => outs(K.E, K.E.trAt(K.S, 13) >>> 0, 1);
export const signalsDrawn = (K) => outs(K.E, K.E.sgOut(K.p, 0) >>> 0, 4); // (poles, arms, heads, lamps)
// the boats' table and their sails' records; A: who asks
export function boatsDrawn(M, p, A) {
  const E = M.E; E.mvPlace(M.p); const T = new Float32Array(E.memory.buffer, E.mvAt(M.p, 2) >>> 0, M.nB * 16), I = outs(E, E.mvAt(M.p, 3) >>> 0, 1), moved = !A.lastT || A.lastT.some((x, i) => x !== T[i]); A.lastT = T.slice(); let d2 = Infinity; for (let i = 0; i < M.nB; i++) d2 = Math.min(d2, (T[i * 16 + 12] - p.x) ** 2 + (T[i * 16 + 13] - p.y) ** 2 + (T[i * 16 + 14] - p.z) ** 2);
  return { moved, d2, I, T: A.lastT, get R() { return recordsOf(E, I, 0).slice(); } };
}
// a rig: the module has a piece a mesh; here a matrix for each of A.L, by its mesh
export function rigAll(M, k, camera) { const E = M.E, p = camera.position, far = E.mvDraw(M.p, k, p.x, p.y, p.z, camera.isPerspectiveCamera ? camera.fov / 60 / (camera.zoom || 1) : 1); return { far: far !== 0, M: new Float32Array(E.memory.buffer, E.mvAt(M.p, 4 + k) >>> 0, E.mvPieces(M.p, k) * 16) }; }
// a rig's pieces told: L: [{ o (a mesh under root, which stands at the origin), when }], spins: [{ o, axis }]: what turns, in the order of the rig's spins (tools/traffic/rigs.mjs stores the same)
export function rigged(M, k, L, spins, dist) {
  const _m = new THREE.Matrix4(), rows = (m, out, o) => { const e = m.elements; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[o + r * 4 + c] = e[c * 4 + r]; }, d = new Float64Array(L.length * 24), n = new Int32Array(L.length * 3); L.forEach(({ o, when }, i) => {
    let s = -1; for (let a = o; a && s < 0; a = a.parent) s = spins.findIndex((x) => x.o === a); const A = s < 0 ? o.matrixWorld : spins[s].o.matrixWorld; rows(A, d, i * 24); rows(s < 0 ? new THREE.Matrix4() : _m.copy(A).invert().multiply(o.matrixWorld), d, i * 24 + 12); n.set([s < 0 ? -1 : spins[s].axis, Math.max(0, s), when], i * 3); });
  M.E.areset(); M.E.mvRig(M.p, k, M.tmp(d), M.tmp(n), L.length, dist);
}
export function rigDrawn(M, k, camera, A) {
  const { far, M: all } = rigAll(M, k, camera), of = [...new Set(A.L.map((l) => l.o))], R = new Float32Array(A.L.length * 16); if (of.length !== all.length / 16) throw new Error(`a rig of ${all.length / 16} pieces, not ${of.length}`);
  A.L.forEach((l, i) => R.set(all.subarray(of.indexOf(l.o) * 16, of.indexOf(l.o) * 16 + 16), i * 16)); return { far, M: R };
}
// ---- a building knocked about (kern/wreck.h; src/destruction.js X): its records by kind, its burnt hollows
export function debrisDrawn(X) { const E = X.here(); return outs(E, E.wrDraw(X.p) >>> 0, 6); }
export const debrisOf = (X, I, k) => recordsOf(X.K.E, I, k);
export function hollowsDrawn(X, A) { const E = X.here(), v = E.wrHollows(X.p), o = X.o, changed = A.hver !== v; A.hver = v; return { changed, n: o[1], R: new Float32Array(E.memory.buffer, o[0], o[1] * 20) }; }
// ---- a city's signs asked for and made one at a time (src/signs.js B; kern/signs.h, in W's module): { drop: groups gone, next(): one more, or null }, about where the camera is
export class SignsAsked {
  constructor(B) { this.B = B; this.live = new Map(); }
  at(x, z) { const { B, live } = this, E = B.E; E.snStep(B.p, x, z); const L = [...live.keys()].filter((id) => !E.snWanted(B.p, id)); for (const id of L) live.delete(id); return L; }
  get streets() { return [...this.live.keys()].filter((id) => id < 0); }
  next() {
    const { B } = this, { E } = WorldK.of(B.w), p = E.snNext(B.p) >>> 0; if (!p) return null; const b = E.memory.buffer, id = new Float64Array(b, E.answer() >>> 0, 1)[0], O = new Int32Array(b, p, 8), box = new Float32Array(b, p + 32, 18), nv = O[2]; this.live.set(id, nv); if (!nv) return { id, nv }; const [x, z] = new Float64Array(b, p + 104, 2);
    return { id, x, z, nv, vertices: new Uint8Array(b, O[0] >>> 0, nv * 28), indices: new (nv > 65535 ? Uint32Array : Uint16Array)(b, O[1] >>> 0, O[3]), runs: [0, 1, 2].map((k) => [O[4 + k], O[5 + k] - O[4 + k], box.subarray(k * 6, k * 6 + 6)]) };
  }
}
