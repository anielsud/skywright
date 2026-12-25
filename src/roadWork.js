// The roads' jobs (kern/roads.h): a road tile's meshes, the network's junctions, a square's railways, each made whole by one
// compiled call. roadWorker() -> handle(message) -> [reply, transfer list] or null: the stream workers run it
// (streamWorker.js), and the very same in place on the page (roadJobs.js: under the test stepper, or for a tile wanted now).
//  in:  { type: 'net' | 'tile', id, B: its arrays in one block (roadsK.js, kern/roadTiles.h) } or { type: 'rail', id, A: its arrays (kern/roads.h says what each is) }
//  out: { id, B: its answer in one block (kern/roads.h packAnswer) }, or { id, ...its answer }, finished: positions, normals, index, bounds
//       or { id, ask: [x, z, what, ...] }: points this worker has no ground for (past the core; or none at all, the page not
//       cross-origin isolated): the page answers { type: 'heights', id, h } and the job runs again with them. what: 0 the
//       ground's height, 1 the baked grid's own, 2 whether two roads' footprints overlap there
// Given the ground (#404: 'ground', ground.js Ground.data(), shared memory; then 'chunk' / 'drop' as the baked layout's chunks go
// active and are dropped, in order with the jobs; or the worker's one, workerGround.js) it reads it itself, bit for bit as the page.
import { build, buildOnce } from './buildK.js';
import { putIn, outOf } from './kernMod.js';
import { GroundK } from './groundK.js';
import { Ground } from './ground.js';
import { WG } from './workerGround.js';

const KIND = { net: 0, tile: 1, rail: 2 }, NONE = new Float64Array(0), KP = 16;

// what a module says is one block of bytes (kern/roads.h PK), copied out of it, each array once
export function blockOut(E, at) {
  const mem = new Uint8Array(E.memory.buffer), [bytes, n] = new Int32Array(E.memory.buffer, (at >>>= 0), 2), L = new Uint32Array(E.memory.buffer, at + 8, n * 3), o = new Uint8Array(bytes); for (let k = 0; k < n * 3; k += 3) o.set(mem.subarray(L[k], L[k] + L[k + 1]), L[k + 2]); return o.buffer;
}
// one run: 0 made (the answer in E's memory), else what it needs: { ask, chunks }
function runIn(E, K, job) {
  E.areset(); let absent = NONE; if (K && K.G.chunks.size) { const L2 = []; for (const k of K.G.chunks.keys()) if (!K.at.has(k)) L2.push(k); absent = Float64Array.from(L2); }
  if (job.B) { const p = (a) => (a.length ? putIn(E, a, E.aalloc) : 0), b = putIn(E, new Uint8Array(job.B), E.aalloc), kp = p(job.kp), kh = p(job.kh), ab = p(absent); return E.roadBlock(KIND[job.type], b, kp, kh, job.kh.length, ab, absent.length, K ? 1 : 0) ? needs(E) : null; }
  const A = job.A, n = 19, p = E.aalloc(n * 4) >>> 0, l = E.aalloc(n * 4) >>> 0, P = new Int32Array(n), L = new Int32Array(n), all = [...A]; while (all.length < KP) all.push(null);
  all.push(job.kp, job.kh, absent); all.forEach((a, q) => { if (a?.length) { P[q] = putIn(E, a, E.aalloc); L[q] = a.length; } });
  new Int32Array(E.memory.buffer, p, n).set(P); new Int32Array(E.memory.buffer, l, n).set(L);
  if (!E.roadJob(KIND[job.type], p, l, K ? 1 : 0)) return null; return needs(E);
}
function needs(E) { const R = new Int32Array(E.memory.buffer, E.roadOut() >>> 0, 256); return { ask: outOf(E, Float64Array, R[0], R[1]), chunks: outOf(E, Float64Array, R[254], R[255]) };
}
const cat = (a, b) => { const c = new Float64Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };

export function roadWorker() {
  const jobs = new Map(); let Gown = null;
  function run(job) {
    const net = job.type === 'net', G = net ? null : Gown || WG.G, K = G ? GroundK.of(G) : null; if (K) K.begin();
    const E = K ? K.E : net ? buildOnce() : build(); /* (without a ground: every height asked for) */ if (!E) throw new Error('no WebAssembly here'); // (the network's numbers are 16 MB at New York, once: an instance of its own, let go after)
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
      if (m.type === 'forget' || m.type === 'init') { jobs.clear(); Gown?.kern?.free(); Gown = null; return null; } /* (its World gone, pool.js forget; or a place's start) */
      if (m.type === 'ground') { Gown?.kern?.free(); Gown = new Ground(m.data); for (const c of m.chunks) Gown.addChunk(c); return null; } // (its own: in place, a test's worker)
      if (m.type === 'chunk') { Gown?.addChunk(m.c); return null; }
      if (m.type === 'drop') { Gown?.dropChunk(m.ix, m.iz); return null; }
      if (m.type === 'heights') { const job = jobs.get(m.id); if (!job) return null; job.kp = cat(job.kp, job.asked); job.kh = cat(job.kh, m.h); return run(job); }
      return run({ type: m.type, id: m.id, A: m.A, B: m.B, kp: NONE, kh: NONE });
    } catch (err) { jobs.delete(m.id); return [{ id: m.id, err: String(err?.stack || err) }, []]; }
  };
}

// a job's answer out of the module's memory: a block, or arrays of its own
function answer(E, job) {
  if (job.B) { const B = blockOut(E, E.roadPacked(KIND[job.type])); return [{ id: job.id, B }, [B]]; }
  const mem = E.memory.buffer, R = new Int32Array(mem, E.roadOut() >>> 0, 256).slice(), tr = [], get = (T, s) => { const a = R[s * 2 + 1] ? outOf(E, T, R[s * 2], R[s * 2 + 1]) : new T(0); tr.push(a.buffer); return a; };
  const geos = ['ballast', 'coarse', 'steel'].map((key, q) => { const s = 8 + q * 8, n = R[s * 2 + 1] / 3; return n ? { key, attrs: [['position', get(Float32Array, s), 3], ['normal', get(Float32Array, s + 1), 3]], index: get(n > 65535 ? Uint32Array : Uint16Array, s + 5), box: outOf(E, Float64Array, R[(s + 6) * 2], 10) } : null; }).filter(Boolean); return [{ id: job.id, geos }, tr];
}
