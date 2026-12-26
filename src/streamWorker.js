// A stream pool worker (pool.js): a thread that does jobs of any kind, one after another, by the door (kern/jobs.cpp; jobsK.js Runner). It knows nothing of what they are for.
//   in   { n: the job's number (kern/queue.h; 0: answered only if it goes wrong), kd: what it is, for the stats, tq: when it was sent; kind, b, ext: the job; js: a chunk of the layout to be made in JavaScript instead }
//   out  { n, r: how it ended and its answer (Runner.run), its bytes back with it where it is to be sent again (kern/jobKinds.h ASKS, CANT); kd, tq, ts, te: the job's way through the pool (pool.js JOBS); wb, wbk, wbn, wn: this worker's time so far, by kind, and its jobs }
import { Runner, GROUND, NET } from './jobsK.js';

const run = new Runner(), byKind = {}, byN = {}, T0 = performance.timeOrigin; let busy = 0, wn = 0;
self.onmessage = async (e) => {
  const m = e.data, t0 = performance.now(), { n, kd, kind } = m; let r; if (n) wn++;
  if (m.js) r = await bare(m.js); else r = (kind === NET ? new Runner() : run).run(kind, m.b, m.ext); // (the network's numbers are 16 MB at New York, once: a module of its own, let go of after)
  const t1 = performance.now(), dt = t1 - t0; r.ms = dt; busy += dt; byKind[kd] = (byKind[kd] || 0) + dt; byN[kd] = (byN[kd] || 0) + 1; if (!n && !r.end) return;
  const tr = new Set(r.bufs.filter((b) => b instanceof ArrayBuffer)); if (m.js) for (const a of [r.js?.B, r.js?.m?.walls?.buffer]) if (a instanceof ArrayBuffer) tr.add(a);
  self.postMessage({ n, r, kd: kind === GROUND ? 'ground' : kd, tq: m.tq, ts: T0 + t0, te: T0 + t1, wb: busy, wbk: byKind, wbn: byN, wn }, [...tr]);
};
async function bare(job) { try { const { layoutBare } = await import('./layout/layoutWork.js'); return { end: 0, bufs: [], why: '', js: layoutBare(job) }; } catch (e) { return { end: 3, bufs: [], why: String(e?.stack || e) }; } }
