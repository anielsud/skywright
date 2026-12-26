// A stream pool worker (pool.js, #404 step 4): the layout's chunk meshing (layout/layoutWork.js), the city's jobs
// (cityWork.js), the roads' (roadWork.js), flora's cells (floraWork.js) and the new ground's squares (squareWork.js), each handler as its own worker ran it, on one thread. A message's k says
// whose it is; its g (the client's generation, pool.js Lanes) comes back on the reply, with k, so the page gives a
// reply to the client that sent the job (a flight's city, not the last flight's).
import { layoutJob } from './layout/layoutWork.js';
import { cityWorker } from './cityWork.js';
import { roadWorker } from './roadWork.js';
import { floraWorker } from './floraWork.js';
import { squareWorker } from './squareWork.js';
import { groundMsg } from './workerGround.js';
import { SHARE } from './buildK.js';

SHARE.on = true; // (one compiled module, one memory, for all of them)
const H = { city: cityWorker(), road: roadWorker(), flora: floraWorker(), square: squareWorker() };
let busy = 0; // (this worker's handlers' time so far, ms: each reply carries it, wb, for flight_perf's worker_busy_ms, #463)
// the same by job kind (k.type: 'layout', 'city.build', 'city.far', 'road.tile', 'flora.cells', 'ground', ...): each reply
// carries the running totals, wbk, for flight_perf's worker_ms_by (#475: which job the workers' time goes to)
// and their counts, wbn
const byKind = {}, byN = {};
let wn = 0; // (messages handled but the ground's, wn: the page's count of jobs in flight, pool.js poolInflight)
self.onmessage = (e) => { const t0 = performance.now(); if (e.data?.k !== 'ground') wn++; try { handle(e, t0); } finally { const dt = performance.now() - t0; busy += dt; const k = kindOf(e.data); byKind[k] = (byKind[k] || 0) + dt; byN[k] = (byN[k] || 0) + 1; } };
const kindOf = (m) => (m.k === 'ground' ? m.k : m.k + '.' + ((m.k === 'layout' ? m.level : m.type) || 'job'));
function handle(e, t0) {
  const m = e.data, k = m.k;
  let r;
  if (k === 'ground') { groundMsg(m); if (m.type === 'forget') for (const h of Object.values(H)) h(m); return; } /* (the worker's one ground, for every handler: workerGround.js; forget: its World gone, every handler lets go of that World's state too) */
  if (k === 'layout') { try { r = layoutJob(m); } catch (err) { r = [{ gen: m.gen, id: m.id, uid: m.uid, level: m.level, err: String(err?.stack || err) }, []]; } } // (a chunk that throws: that chunk stays today's, the worker goes on)
  else r = H[k](m);
  if (!r) return;
  const t1 = performance.now(), T0 = performance.timeOrigin;
  r[0].k = k; r[0].g = m.g; r[0].wb = busy + (t1 - t0); r[0].wbk = byKind; r[0].wbn = byN; r[0].wn = wn;
  if (m.tq != null) { r[0].tq = m.tq; r[0].kd = kindOf(m); r[0].ts = T0 + t0; r[0].te = T0 + t1; } // (the job's way through the pool, pool.js JOBS: the page's stamp back, the kind, the worker's start and end, absolute)
  self.postMessage(r[0], r[1]);
}
