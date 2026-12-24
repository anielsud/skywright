// What the compiled code would have drawn, read from where it has it (kern/traffic.h Out; kern/movers.h): the cars, their lamps, the birds, the lights, the boats, the rigs. For the old layers here, and the tools.
// ---- the compiled code's records: where, how many, whether they changed since this was last asked, their box: 9 numbers of each
const OUT = 88, seen = new Map();
export function outs(E, p, n) {
  const I = new Float64Array(n * 9); for (let k = 0; k < n; k++) { const a = p + k * OUT, w = new Int32Array(E.memory.buffer, a, 6), f = new Float64Array(E.memory.buffer, a + 32, 6), was = seen.get(E)?.get(a); I.set([w[0] >>> 0, w[1], was === w[5] ? 0 : 1, ...f], k * 9); if (!seen.has(E)) seen.set(E, new Map()); seen.get(E).set(a, w[5]); } return I;
}
export const recordsOf = (E, I, k) => new Float32Array(E.memory.buffer, I[k * 9], I[k * 9 + 1] * 16);
// a street's shapes, then its contact shadows (trafficK.js StreetK); pl: the camera's planes, or none: all of it
export function carsDrawn(K, pl = null) { const E = K.E; E.areset(); E.trDraw(K.S, pl ? K.put(pl) : 0); return outs(E, E.trAt(K.S, 5) >>> 0, K.nShapes); }
export function lampsLit(K) { const E = K.E, n = E.trAt(K.S, 8), f = (q) => new Float32Array(E.memory.buffer, E.trAt(K.S, q) >>> 0, n * 3); return { n, get p() { return f(6); }, get c() { return f(7); } }; }
export const birdsDrawn = (K) => outs(K.E, K.E.trAt(K.S, 13) >>> 0, 1);
export const signalsDrawn = (K) => outs(K.E, K.E.sgOut(K.p, 0) >>> 0, 4); // (poles, arms, heads, lamps)
// the boats' table and their sails' records; A: who asks
export function boatsDrawn(M, p, A) {
  const E = M.E; E.mvPlace(M.p); const T = new Float32Array(E.memory.buffer, E.mvAt(M.p, 2) >>> 0, M.nB * 16), I = outs(E, E.mvAt(M.p, 3) >>> 0, 1), moved = !A.lastT || A.lastT.some((x, i) => x !== T[i]); A.lastT = T.slice(); let d2 = Infinity; for (let i = 0; i < M.nB; i++) d2 = Math.min(d2, (T[i * 16 + 12] - p.x) ** 2 + (T[i * 16 + 13] - p.y) ** 2 + (T[i * 16 + 14] - p.z) ** 2);
  return { moved, d2, I, T: A.lastT, get R() { return recordsOf(E, I, 0).slice(); } };
}
// a rig: the module has a piece a mesh; here a matrix for each of A.L, by its mesh
export function rigAll(M, k, camera) { const E = M.E, p = camera.position, far = E.mvDraw(M.p, k, p.x, p.y, p.z, camera.isPerspectiveCamera ? camera.fov / 60 / (camera.zoom || 1) : 1); return { far: far !== 0, M: new Float32Array(E.memory.buffer, E.mvAt(M.p, 4 + k) >>> 0, M.n[k] * 16) }; }
export function rigDrawn(M, k, camera, A) {
  const { far, M: all } = rigAll(M, k, camera), of = [...new Set(A.L.map((l) => l.o))], R = new Float32Array(A.L.length * 16); if (of.length !== M.n[k]) throw new Error(`a rig of ${M.n[k]} pieces, not ${of.length}`);
  A.L.forEach((l, i) => R.set(all.subarray(of.indexOf(l.o) * 16, of.indexOf(l.o) * 16 + 16), i * 16)); return { far, M: R };
}
