// Node suite (#404): a worker given the World's Ground (src/ground.js: its data posted once, its arrays in
// SharedArrayBuffers) answers the ground's heights bit for bit as the page does, from its own thread.
//  - shared:  every big array of it is shared memory (posting it copies nothing): the fine and coarse grids, a city's
//             open ground
//  - compiled: the same heights asked in one call of the compiled ground (kern/ground.cpp): Ground's own, every bit
//  - heights: the ground with no square in (World.sampleToday: the grids, a city's open ground) at random points over the core and
//             along every road, from a worker_threads worker: the same as the page's, every bit
import { Worker } from 'node:worker_threads';
import { isShared, Ground } from '../../src/ground.js';
import { GroundK, TODAY, COARSE } from '../../src/groundK.js';

export const nodeSuite = { files: ['src/ground.js', 'src/groundK.js', 'kern/ground.cpp', 'kern/ground.h', 'kern/mem.h', 'vendor/kern/build.js', 'kern/build.cpp', 'src/buildK.js', 'src/world.js', 'tools/test/ground.js'] };
const PLACES = ['islands', 'lauterbrunnen', 'canyon', 'nyc'];
export function cases() { return PLACES.map((id) => ({ id, world: id, cost: id === 'nyc' ? 6 : 3 })); }

const WORKER = `
import { parentPort } from 'node:worker_threads';
const { Ground } = await import(process.env.GROUND_URL);
let G = null;
parentPort.on('message', (m) => {
  if (m.data) { G = new Ground(m.data); return parentPort.postMessage('ready'); }
  const P = m.pts, out = new Float64Array(P.length / 2);
  for (let k = 0; k < out.length; k++) out[k] = G.sampleToday(P[k * 2], P[k * 2 + 1]);
  parentPort.postMessage(out);
});`;

// what a worker is sent to make its own (src/pool.js groundTo)
export const arraysOf = (G) => ({ half: G.half, N: G.N, step: G.step, H: G.H, hR: G.hR, hStep: G.hStep, Hh: G.Hh, cityD: G.cityD });
export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs'), w = (await worldAt(c.world)).world, G = w.ground, d = arraysOf(G);
  const arrays = { H: d.H, Hh: d.Hh, ...(d.cityD ? { 'city L': d.cityD.L, 'city t': d.cityD.t } : {}) };
  const notShared = Object.entries(arrays).filter(([, a]) => !isShared(a)).map(([k]) => k);
  const out = [{ name: `${c.id}: the ground's arrays are shared memory`, ok: !notShared.length, why: notShared.length ? `not shared: ${notShared.join(', ')}` : `${Object.keys(arrays).join(', ')}: ${(Object.values(arrays).reduce((s, a) => s + a.byteLength, 0) / 1e6).toFixed(1)} MB` }];
  // points: random over the core; every few road points, and either side of them (the embankments)
  let r = 12345; const rnd = () => ((r = Math.imul(r ^ (r >>> 15), 2654435761) >>> 0) / 4294967296), pts = [], half = w.half;
  for (let k = 0; k < 40000; k++) pts.push((rnd() * 2 - 1) * half, (rnd() * 2 - 1) * half);
  { const D = w.roadHash.d; for (let i = 0; i < D.length && pts.length < 160000; i += 21) for (const o of [0, 3, 9, 20]) pts.push(D[i] + o * (rnd() - 0.5), D[i + 1] + o * (rnd() - 0.5)); }
  const P = Float64Array.from(pts);
  const page = Float64Array.from({ length: P.length / 2 }, (_, k) => w.sampleToday(P[k * 2], P[k * 2 + 1]));
  // (the compiled ground, in calls of 4096 points as its callers ask, against Ground's own code)
  { const A = new Ground(d), B = new Ground(d); const K = GroundK.of(B), all = P, bad = {}; let n = 0, tj = 0, tk = 0;
    for (const [name, mode, f] of [['sampleGrid', 0, (x, z) => A.sampleGrid(x, z)], ['sampleToday', TODAY, (x, z) => A.sampleToday(x, z)], ['sampleCoarse', COARSE, (x, z) => A.sampleCoarse(x, z)]])
      for (let o = 0; o < all.length; o += 8192) { const Q = all.slice(o, o + 8192), t0 = performance.now(), H = K ? K.heights(Q, mode) : [], t1 = performance.now(), J = new Float64Array(Q.length / 2); for (let k = 0; k < J.length; k++) J[k] = f(Q[k * 2], Q[k * 2 + 1]); tk += t1 - t0; tj += performance.now() - t1; for (let k = 0; k < J.length; k++, n++) if (!Object.is(H[k], J[k]) && !(H[k] === J[k])) (bad[name] ||= []).push([Q[k * 2], Q[k * 2 + 1], J[k], H[k]]); }
    const b = Object.entries(bad); out.push({ name: `${c.id}: the compiled ground's heights are Ground's, bit for bit`, ok: !!K && !b.length, why: b.length ? b.map(([k, l]) => `${k}: ${l.length} differ, first ${l[0]}`).join('; ') : `${n} heights (${tj.toFixed(0)} ms in JavaScript, ${tk.toFixed(0)} compiled)` });
    // (asked all over again: no memory taken for it; then let go of, and taken in again as the next flight's is: the same heights)
    const Q = all.slice(0, 8192), h0 = K.heights(Q, TODAY), was = K.E.memory.buffer.byteLength; for (let o = 0; o < all.length; o += 8192) K.heights(all.slice(o, o + 8192)); const now = K.E.memory.buffer.byteLength; K.free(); const K2 = GroundK.of(B), h1 = K2.heights(Q, TODAY), own = K2 !== K && K2.E !== K.E; K2.free();
    out.push({ name: `${c.id}: a ground asked twice takes no more memory, and one taken in after it was let go of reads the same`, ok: own && now === was && h0.every((v, k) => Object.is(v, h1[k])), why: `${was} bytes, then ${now}` }); }
  const wk = new Worker(WORKER, { eval: true, env: { ...process.env, GROUND_URL: new URL('../../src/ground.js', import.meta.url).href } }), ask = (m) => new Promise((res) => { wk.once('message', res); wk.postMessage(m); });
  try {
    await ask({ data: d });
    const a = await ask({ pts: P });
    // (past the core the page reads its streamed terrain tiles, which a worker hasn't got: NaN there, by design; inside it, every bit)
    const inCore = (k, Q) => Math.abs(Q[k * 2]) < half && Math.abs(Q[k * 2 + 1]) < half;
    const diff = (A, B, Q) => { let n = 0, first = -1, past = 0; for (let k = 0; k < A.length; k++) { if (Q && !inCore(k, Q)) { past++; if (B[k] === B[k]) { n++; if (first < 0) first = k; } continue; } if (!Object.is(A[k], B[k])) { n++; if (first < 0) first = k; } } diff.past = past; return [n, first]; };
    const [n1, f1] = diff(page, a, P), past = diff.past;
    out.push({ name: `${c.id}: a worker's ground heights are the page's, bit for bit`, ok: !n1, why: n1 ? `${n1} of ${a.length} differ, first at (${P[f1 * 2].toFixed(1)}, ${P[f1 * 2 + 1].toFixed(1)}): page ${page[f1]}, worker ${a[f1]}` : `${a.length - past} points in the core (${pts.length / 2 - 40000} along the roads); ${past} past it NaN, as they should be` });
  } finally { await wk.terminate(); }
  return out;
}
