// What the compiled code would have drawn, read from where it has it (kern/traffic.h Out; kern/movers.h; kern/wreck.h): the birds, the lights, the boats, the rigs, a knocked building's pieces.
import * as THREE from 'three';
import { putIn } from '../../src/kernMod.js';

// ---- the compiled code's records: where, how many, whether they changed since this was last asked, their box: 9 numbers of each
const OUT = 88, seen = new Map();
export function outs(E, p, n) {
  const I = new Float64Array(n * 9); for (let k = 0; k < n; k++) { const a = p + k * OUT, w = new Int32Array(E.memory.buffer, a, 6), f = new Float64Array(E.memory.buffer, a + 32, 6), was = seen.get(E)?.get(a); I.set([w[0] >>> 0, w[1], was === w[5] ? 0 : 1, ...f], k * 9); if (!seen.has(E)) seen.set(E, new Map()); seen.get(E).set(a, w[5]); } return I;
}
export const recordsOf = (E, I, k) => new Float32Array(E.memory.buffer, I[k * 9], I[k * 9 + 1] * 16);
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
// ---- a building knocked about (kern/wreck.h; src/destruction.js X): its records by kind, its burnt hollows
export function debrisDrawn(X) { const E = X.here(); return outs(E, E.wrDraw(X.p) >>> 0, 6); }
export const debrisOf = (X, I, k) => recordsOf(X.K.E, I, k);
