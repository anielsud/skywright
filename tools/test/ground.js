// Node suite (#404): a worker given the World's Ground (src/ground.js: its data posted once, its arrays in
// SharedArrayBuffers) answers the ground's heights bit for bit as the page does, from its own thread.
//  - shared:  every big array of it is shared memory (posting it copies nothing): the fine and coarse grids, a city's
//             open ground, the road surface's index
//  - compiled: the same heights asked in one call of the compiled ground (kern/ground.cpp): Ground's own, every bit
//  - heights: today's ground (World.sampleToday: the grids, a city's open ground, the roads and their embankments) at
//             random points over the core and along every road, and the baked layout's surface (World.layout.heightAt)
//             at random points in its active chunks, from a worker_threads worker: the same as the page's, every bit
import { Worker } from 'node:worker_threads';
import { isShared, Ground } from '../../src/ground.js';
import { GroundK, TODAY, MESH, COARSE } from '../../src/groundK.js';
import { build, heapTop, SHARE } from '../../src/buildK.js';

export const nodeSuite = { files: ['src/ground.js', 'src/groundK.js', 'kern/ground.cpp', 'kern/ground.h', 'kern/mem.h', 'vendor/kern/build.js', 'kern/build.cpp', 'src/buildK.js', 'src/world.js', 'src/roads.js', 'src/roadgrade.js', 'src/layout/mesh.js', 'tools/test/ground.js'] };
const PLACES = ['islands', 'lauterbrunnen', 'canyon', 'nyc'];
export function cases() { return PLACES.map((id) => ({ id, world: id, cost: id === 'nyc' ? 6 : 3 })); }

const WORKER = `
import { parentPort } from 'node:worker_threads';
const { Ground } = await import(process.env.GROUND_URL);
let G = null;
parentPort.on('message', (m) => {
  if (m.data) { G = new Ground(m.data); for (const c of m.chunks) G.addChunk(c); return parentPort.postMessage('ready'); }
  const P = m.pts, out = new Float64Array(P.length / 2);
  for (let k = 0; k < out.length; k++) out[k] = m.layout ? G.layoutAt(P[k * 2], P[k * 2 + 1]) : G.sampleToday(P[k * 2], P[k * 2 + 1]);
  parentPort.postMessage(out);
});`;

export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs'), w = (await worldAt(c.world)).world, G = w.ground, d = G.data();
  const arrays = { H: d.H, Hh: d.Hh, ...(d.cityD ? { 'city L': d.cityD.L, 'city t': d.cityD.t } : {}), ...(d.rs ? { 'roads seg': d.rs.seg, 'roads start': d.rs.start, 'roads ids': d.rs.ids } : {}) };
  const notShared = Object.entries(arrays).filter(([, a]) => !isShared(a)).map(([k]) => k);
  const out = [{ name: `${c.id}: the ground's arrays are shared memory`, ok: !notShared.length, why: notShared.length ? `not shared: ${notShared.join(', ')}` : `${Object.keys(arrays).join(', ')}: ${(Object.values(arrays).reduce((s, a) => s + a.byteLength, 0) / 1e6).toFixed(1)} MB` }];
  // points: random over the core; every few road points, and either side of them (the embankments)
  let r = 12345; const rnd = () => ((r = Math.imul(r ^ (r >>> 15), 2654435761) >>> 0) / 4294967296), pts = [], half = w.half;
  for (let k = 0; k < 40000; k++) pts.push((rnd() * 2 - 1) * half, (rnd() * 2 - 1) * half);
  for (const rd of w.net.roads) for (let i = 0; i < rd.pts.length; i += 7) { const p = rd.pts[i]; for (const o of [0, 3, 9, 20]) pts.push(p.x + o * (rnd() - 0.5), p.z + o * (rnd() - 0.5)); if (pts.length > 160000) break; }
  // the layout's active chunks (Node: every chunk asked for is meshed, lazily) and points in them
  const L = w.layout, chunks = [], lpts = [];
  if (L) { const ks = [...L.index.keys()].slice(0, 60); for (const k of ks) { const [i, j] = k.split(',').map(Number), ch = L.chunkAt(i, j); if (!ch?.phys) continue;
    const m = ch.m.fine, ix = ch.phys; chunks.push({ ix: i, iz: j, x0: ch.L.x0, z0: ch.L.z0, pos: m.pos, idx: m.idx, phys: m.phys, nc: ix.nc, start: ix.start, list: ix.list });
    for (let q = 0; q < 300; q++) lpts.push(ch.L.x0 + rnd() * L.size, ch.L.z0 + rnd() * L.size); } }
  const P = Float64Array.from(pts), LP = Float64Array.from(lpts);
  const page = Float64Array.from({ length: P.length / 2 }, (_, k) => w.sampleToday(P[k * 2], P[k * 2 + 1]));
  const pageL = Float64Array.from({ length: LP.length / 2 }, (_, k) => L.heightAt(LP[k * 2], LP[k * 2 + 1]));
  // (the compiled ground, in calls of 4096 points as its callers ask, against Ground's own code)
  { const A = new Ground(d), B = new Ground(d); for (const ch of chunks) { A.addChunk(ch); B.addChunk(ch); } const on = SHARE.on; SHARE.on = true; const M = build(), was = heapTop(M), K = GroundK.of(B), all = Float64Array.from([...pts, ...lpts]), bad = {}; let n = 0, tj = 0, tk = 0;
    for (const [name, mode, f] of [['sampleGrid', 0, (x, z) => A.sampleGrid(x, z)], ['sampleToday', TODAY, (x, z) => A.sampleToday(x, z)], ['meshH', MESH, (x, z) => A.meshH(x, z)], ['sampleCoarse', COARSE, (x, z) => A.sampleCoarse(x, z)]])
      for (let o = 0; o < all.length; o += 8192) { const Q = all.slice(o, o + 8192), t0 = performance.now(), H = K ? K.heights(Q, mode) : [], t1 = performance.now(), J = new Float64Array(Q.length / 2); for (let k = 0; k < J.length; k++) J[k] = f(Q[k * 2], Q[k * 2 + 1]); tk += t1 - t0; tj += performance.now() - t1; for (let k = 0; k < J.length; k++, n++) if (!Object.is(H[k], J[k]) && !(H[k] === J[k])) (bad[name] ||= []).push([Q[k * 2], Q[k * 2 + 1], J[k], H[k]]); }
    const b = Object.entries(bad); out.push({ name: `${c.id}: the compiled ground's heights are Ground's, bit for bit`, ok: !!K && !b.length, why: b.length ? b.map(([k, l]) => `${k}: ${l.length} differ, first ${l[0]}`).join('; ') : `${n} heights over ${chunks.length} chunks (${tj.toFixed(0)} ms in JavaScript, ${tk.toFixed(0)} compiled)` });
    // (let go of, and taken in again as the next flight's is: the same heights out of the same memory)
    const Q = all.slice(0, 8192), h0 = K.heights(Q, TODAY), shared = K.E === M; K.free(); const now = heapTop(M), K2 = GroundK.of(B), h1 = K2.heights(Q, TODAY); K2.free(); const end = heapTop(M); SHARE.on = on;
    out.push({ name: `${c.id}: a ground let go of gives back all its memory, and one taken in after it reads the same`, ok: shared && now === was && end === was && h0.every((v, k) => Object.is(v, h1[k])), why: `the heap's next free place: ${was} before, ${now} and ${end} after` }); }
  const wk = new Worker(WORKER, { eval: true, env: { ...process.env, GROUND_URL: new URL('../../src/ground.js', import.meta.url).href } }), ask = (m) => new Promise((res) => { wk.once('message', res); wk.postMessage(m); });
  try {
    await ask({ data: d, chunks });
    const a = await ask({ pts: P }), b = LP.length ? await ask({ pts: LP, layout: true }) : new Float64Array(0);
    // (past the core the page reads its streamed terrain tiles, which a worker hasn't got: NaN there, by design; inside it, every bit)
    const inCore = (k, Q) => Math.abs(Q[k * 2]) < half && Math.abs(Q[k * 2 + 1]) < half;
    const diff = (A, B, Q) => { let n = 0, first = -1, past = 0; for (let k = 0; k < A.length; k++) { if (Q && !inCore(k, Q)) { past++; if (B[k] === B[k]) { n++; if (first < 0) first = k; } continue; } if (!Object.is(A[k], B[k])) { n++; if (first < 0) first = k; } } diff.past = past; return [n, first]; };
    const [n1, f1] = diff(page, a, P), past = diff.past, [n2, f2] = diff(pageL, b, null);
    out.push({ name: `${c.id}: a worker's ground heights are the page's, bit for bit`, ok: !n1, why: n1 ? `${n1} of ${a.length} differ, first at (${P[f1 * 2].toFixed(1)}, ${P[f1 * 2 + 1].toFixed(1)}): page ${page[f1]}, worker ${a[f1]}` : `${a.length - past} points in the core (${pts.length / 2 - 40000} along the roads); ${past} past it NaN, as they should be` });
    if (L) out.push({ name: `${c.id}: a worker's layout surface heights are the page's`, ok: !n2 && chunks.length > 0, why: n2 ? `${n2} of ${b.length} differ, first page ${pageL[f2]}, worker ${b[f2]}` : `${b.length} points in ${chunks.length} chunks` });
  } finally { await wk.terminate(); }
  return out;
}
