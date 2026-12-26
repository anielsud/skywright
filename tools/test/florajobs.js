// What a Flora (src/flora.js, kern/flora.h) would send a stream worker for some of its cells, and a worker's answer read: for the checks (settingk.js, grovek.js, jobs/floraworker.js).
import { CELL, STRIDE, TUFT } from '../../src/woodsK.js';
import { CELLS, TUFTS } from '../../src/jobsK.js';
import { putIn } from '../../src/kernMod.js';

const answer = (E, n) => new Float64Array(E.memory.buffer, E.answer() >>> 0, n);
// ks: the cells' numbers in the grove (cellAt's k), or with cc (12 numbers a cell: their corners' colours) in the lawn
export function jobOf(F, ks, cc = null, id = 1) {
  const E = F.grown().on(F.w.kern), p = putIn(E, Int32Array.from(ks), E.halloc), c = cc ? putIn(E, Float64Array.from(cc), E.halloc) : 0; E.gnJob(F.p, p, ks.length, c); const [at, n] = answer(E, 2), b = new Uint8Array(E.memory.buffer, at, n).slice(); E.hfree(p); if (c) E.hfree(c); return { id, kind: cc ? TUFTS : CELLS, b };
}
// null: it stands on ground the worker hasn't got
export const cellsOf = (n, [t, f]) => { const T = new Int32Array(t); return Array.from({ length: n }, (_, k) => { const [n, nBase, nRest, at] = T.subarray(k * 5); return n < 0 ? null : { data: new Float32Array(f, at * 4, n * STRIDE), n, nBase, nRest }; }); };
export const tuftsOf = (n, [t, f]) => { const T = new Int32Array(t); return Array.from({ length: n }, (_, k) => { const [ok, ...m] = T.subarray(k * 5, k * 5 + 5), o = {}; if (ok < 0) return null; let at = m[3] * 4; ['g', 'e', 'f'].forEach((q, i) => { o[q] = new Float32Array(f, at, m[i] * TUFT); at += m[i] * TUFT * 4; }); o.b = new Float32Array(f, at, 18); return o; }); };
// a cell's fixed trees: { X: x, z, scale, variant each, or null, far: how many are the far layer's too }
export const fixedOf = (F, c) => { const { E } = F, n = E.gnFixed(F.p, c.ci, c.cj), [at, far] = answer(E, 2); return { X: n ? new Float64Array(E.memory.buffer, at, n * 4).slice() : null, far: far < 0 ? null : far }; };
// the outer tile a cell is on: null: none, it is in the core; undefined: not built yet
export const tileOf = (F, c) => { const T = F.w.tiles; if (!T) return null; const i = Math.floor(c.ci * CELL / T.size), j = Math.floor(c.cj * CELL / T.size); return T.inCore(i, j) ? null : T.tiles.get(T.key(i, j)); };
