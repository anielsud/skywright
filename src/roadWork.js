// The roads' jobs (kern/roads.h): a road tile's meshes, the network's junctions, a square's railways, the outer sea's depths (tiles.js), each made whole by one
// compiled call. roadWorker() -> handle(message) -> [reply, transfer list] or null: the stream workers run it
// (streamWorker.js), and the very same in place on the page (roadJobs.js: under the test stepper, or for a tile wanted now).
//  in:  { type: 'net' | 'tile' | 'rail' | 'depth', id, A: its arrays (roadJobs.js; kern/roads.h says what each is) }
//  out: { id, ...its answer } finished: positions, normals, the shaders' attributes, index, bounds, cull pieces
//       or { id, ask: [x, z, what, ...] }: points this worker has no ground for (past the core; or none at all, the page not
//       cross-origin isolated): the page answers { type: 'heights', id, h } and the job runs again with them. what: 0 the
//       ground's height, 1 the baked grid's own, 2 whether two roads' footprints overlap there
// Given the ground (#404: 'ground', ground.js Ground.data(), shared memory; then 'chunk' / 'drop' as the baked layout's chunks go
// active and are dropped, in order with the jobs; or the worker's one, workerGround.js) it reads it itself, bit for bit as the page.
import { WASM } from '../vendor/kern/ground.js';
import { instance, putIn, outOf } from './kernMod.js';
import { GroundK } from './groundK.js';
import { Ground } from './ground.js';
import { WG } from './workerGround.js';

const KIND = { net: 0, tile: 1, rail: 2, depth: 3 }, MATS = ['tarmac', 'shoulder', 'sidewalk', null, 'deck', 'paths', 'skirt'], NONE = new Float64Array(0), KP = 16;
let bare; // (an instance without a ground: every height asked for)

// one run: 0 made (the answer in E's memory), else what it needs: { ask, chunks }
function runIn(E, K, job) {
  E.areset(); const A = job.A, n = 19, p = E.aalloc(n * 4) >>> 0, l = E.aalloc(n * 4) >>> 0, P = new Int32Array(n), L = new Int32Array(n), all = [...A]; while (all.length < KP) all.push(null);
  let absent = NONE; if (K && K.G.chunks.size) { const L2 = []; for (const k of K.G.chunks.keys()) if (!K.at.has(k)) L2.push(k); absent = Float64Array.from(L2); }
  all.push(job.kp, job.kh, absent); all.forEach((a, q) => { if (a?.length) { P[q] = putIn(E, a, E.aalloc); L[q] = a.length; } });
  new Int32Array(E.memory.buffer, p, n).set(P); new Int32Array(E.memory.buffer, l, n).set(L);
  if (!E.roadJob(KIND[job.type], p, l, K ? 1 : 0)) return null;
  const R = new Int32Array(E.memory.buffer, E.roadOut() >>> 0, 256); return { ask: outOf(E, Float64Array, R[0], R[1]), chunks: outOf(E, Float64Array, R[254], R[255]) };
}
const cat = (a, b) => { const c = new Float64Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };

export function roadWorker() {
  const jobs = new Map(); let Gown = null;
  function run(job) {
    const net = job.type === 'net', G = net || job.type === 'depth' ? null : Gown || WG.G, K = G ? GroundK.of(G) : null; if (K) K.begin();
    const E = K ? K.E : net ? instance('ground', WASM) : (bare ||= instance('ground', WASM)); if (!E) throw new Error('no WebAssembly here'); // (the network's numbers are 16 MB at New York, once: an instance of its own, let go after)
    for (;;) {
      const need = runIn(E, K, job); if (!need) break;
      if (need.chunks.length) K.put(need.chunks);
      const Q = need.ask, n = Q.length / 3; if (!n) continue;
      const h = new Float64Array(n).fill(NaN); let left = 0;
      if (G) for (let k = 0; k < n; k++) { const x = Q[k * 3], z = Q[k * 3 + 1]; h[k] = Q[k * 3 + 2] === 1 ? G.meshH(x, z) : G.sampleGrid(x, z); if (h[k] !== h[k]) left++; } else left = n; // (the outer tiles' heights: workerGround.js outside)
      if (!left) { job.kp = cat(job.kp, Q); job.kh = cat(job.kh, h); continue; }
      const out = new Float64Array(left * 3); let o = 0; if (left < n) { const kp = [], kh = []; for (let k = 0; k < n; k++) if (h[k] === h[k]) { kp.push(Q[k * 3], Q[k * 3 + 1], Q[k * 3 + 2]); kh.push(h[k]); } job.kp = cat(job.kp, kp); job.kh = cat(job.kh, kh); }
      for (let k = 0; k < n; k++) if (h[k] !== h[k]) { out[o++] = Q[k * 3]; out[o++] = Q[k * 3 + 1]; out[o++] = Q[k * 3 + 2]; }
      job.asked = out; jobs.set(job.id, job); E.atrim(); return [{ id: job.id, ask: out.slice() }, []];
    }
    jobs.delete(job.id); const R = answer(E, job); if (!net) E.atrim(); return R;
  }
  return (m) => {
    try {
      if (m.type === 'forget' || m.type === 'init') { jobs.clear(); Gown = null; return null; } /* (its World gone, pool.js forget; or a place's start) */
      if (m.type === 'ground') { Gown = new Ground(m.data); for (const c of m.chunks) Gown.addChunk(c); return null; } // (its own: in place, a test's worker)
      if (m.type === 'chunk') { Gown?.addChunk(m.c); return null; }
      if (m.type === 'drop') { Gown?.dropChunk(m.ix, m.iz); return null; }
      if (m.type === 'heights') { const job = jobs.get(m.id); if (!job) return null; job.kp = cat(job.kp, job.asked); job.kh = cat(job.kh, m.h); return run(job); }
      return run({ type: m.type, id: m.id, A: m.A, kp: NONE, kh: NONE });
    } catch (err) { jobs.delete(m.id); return [{ id: m.id, err: String(err?.stack || err) }, []]; }
  };
}

// a job's answer out of the module's memory, as arrays of its own
function answer(E, job) {
  const mem = E.memory.buffer, R = new Int32Array(mem, E.roadOut() >>> 0, 256).slice(), tr = [], get = (T, s) => { const a = R[s * 2 + 1] ? outOf(E, T, R[s * 2], R[s * 2 + 1]) : new T(0); tr.push(a.buffer); return a; };
  if (job.type === 'net') return [{ id: job.id, start: get(Int32Array, 1), J: get(Float64Array, 2), near: get(Int32Array, 3), ids: get(Int32Array, 4) }, tr];
  if (job.type === 'depth') return [{ id: job.id, map: get(Uint16Array, 1), left: get(Int32Array, 2) }, tr];
  const geo = (s) => { const n = R[s * 2 + 1] / 3; if (!n) return null; const b = outOf(E, Float64Array, R[(s + 6) * 2], 10); return { attrs: [['position', get(Float32Array, s), 3], ['normal', get(Float32Array, s + 1), 3]], index: get(n > 65535 ? Uint32Array : Uint16Array, s + 5), box: b }; };
  const mesh = (s, key) => { const g = geo(s); if (!g) return null; for (const [q, name, z] of [[2, 'uv', 2], [3, 'rinfo', 3], [4, 'rjunc', 4]]) if (R[(s + q) * 2 + 1]) g.attrs.push([name, get(Float32Array, s + q), z]); [g.order, g.split] = outOf(E, Int32Array, R[(s + 7) * 2], 2); g.key = key; return g; };
  const all = (job.type === 'rail' ? ['ballast', 'coarse', 'steel'] : MATS).map((k, q) => (k ? mesh(8 + q * 8, k) : null)).filter(Boolean).sort((a, b) => a.order - b.order); if (job.type === 'rail') return [{ id: job.id, geos: all }, tr];
  const soup = (s, key) => { const g = geo(s); if (!g) return null; g.key = key; const A = outOf(E, Float64Array, R[(s + 2) * 2], R[(s + 2) * 2 + 1]); g.parts = []; for (let a = 0; a < A.length; a += 11) g.parts.push({ offset: A[a], count: A[a + 1], box: Array.from(A.subarray(a + 4, a + 10)) });
    if (R[(s + 3) * 2 + 1]) g.far = { index: get(Uint32Array, s + 3), runs: get(Int32Array, s + 4) }; return g; }; /* (its far form: kern/weld.h coarse) */
  return [{ id: job.id, geos: all, structs: [soup(64, 'bridge'), soup(72, 'tube'), soup(80, 'light')].filter(Boolean) }, tr];
}
