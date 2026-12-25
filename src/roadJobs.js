// The roads' jobs on the page (roadWork.js runs them, in the stream pool's workers or in place): a lane claimed, a job sent, what a worker has no height
// for answered, the lane given back. The road tiles' (roadsK.js) are a block of bytes each way; the railways' (realBuildings.js) arrays.
import { STEP } from './stepClock.js';
import { isShared } from './ground.js';
import { Lanes } from './pool.js';
import { roadWorker } from './roadWork.js';
import { WorldK } from './worldK.js';
import { putIn, outOf } from './kernMod.js';

export const WAIT = {}; // (what run() yields while a worker has the job: on next frame)
// A place's jobs: in the stream pool's workers (pool.js Lanes), or in place under the test stepper and in Node (InlineWorker, #402)
export class RoadJobs {
  constructor(world, on = true) {
    this.w = world; this.on = on; this.id = 0; this.jobs = new Map(); this.L = undefined; this.gone = false;
    world.layout?.onChunk((c, on2) => { if (this.L) for (const L of this.L.lanes) if (L.st.g && L.iw) L.postMessage(on2 ? { type: 'chunk', c: world.layout.physData(c) } : { type: 'drop', ix: c.ix, iz: c.iz }); });
  }
  static inline() { return STEP.on || typeof Worker === 'undefined'; }
  // the workers' lanes, or in place; null: none (each job then here and now)
  lanes() {
    if (this.gone) return null; const inl = RoadJobs.inline(); if (this.L && this.L.inline !== inl) { this.L.stop(); this.L = undefined; this.jobs.clear(); } // (the mode changed: a thread's job given up, made again in place, or back)
    if (this.L !== undefined) return this.L; this.L = null; if (!this.on) return null;
    try {
      this.L = new Lanes('road', inl, roadWorker, (d, L) => { if (d.dead) { if ([...this.jobs.values()].some((j) => j.L === L)) { console.warn('[road worker]', d.why); this.stop(); } return; } const j = this.jobs.get(d.id); if (j) j.reply = d; });
      if (!inl) for (const L of this.L.lanes) this.ground(L); // (every lane the ground now, not with its first job: a lane never given one before a check, or a busy pool, would have none, #433)
    } catch (e) { console.warn('[road worker]', e); this.L = null; }
    return this.L;
  }
  // a lane's ground, once (#404: its arrays shared, nothing copied) with the layout's active chunks, then each as it goes active or
  // is dropped, in order with the jobs. Not when the page can't share memory: that worker asks for every height
  ground(L) {
    const G = this.w.ground, LY = this.w.layout; if (L.st.g || !G?.Hh || !isShared(G.Hh)) return; if (L.W) { L.st.g = this.L.pool.groundTo(L.W, this.w); return; } // (a thread: the worker's one ground, pool.js)
    L.st.g = true; L.postMessage({ type: 'ground', data: G.data(), chunks: LY ? [...LY.active.values()].map((c) => LY.physData(c)) : [] });
  }
  hasGround() { return !!this.L?.lanes.some((L) => L.st.g); }
  stop() { this.L?.stop(); this.L = null; this.jobs.clear(); }
  dispose() { this.stop(); this.gone = true; }
  // the page's own heights of a worker's points (x, z, what: kern/roads.h asks)
  heights(Q) { const { E } = WorldK.of(this.w), n = Q.length / 3; E.areset(); const q = putIn(E, Q, E.aalloc), o = E.aalloc(n * 8) >>> 0; E.roadHeights(q, n, o); return outOf(E, Float64Array, o, n); }
  // here, at once, the page's own heights
  now(type, A) { const H = (this.here ||= roadWorker()); let r = H({ type, id: 0, A })[0]; while (r.ask) r = H({ type: 'heights', id: 0, h: this.heights(r.ask) })[0]; if (r.err) throw new Error(r.err); return r; }
  // a generator: a job of a kind in a worker, at most one of the kind at once; yields WAIT while it has it. make(): what is sent, its arrays, or its one block (an
  // ArrayBuffer). next('page'): wanted now, made here; as when there's no worker. here(): how, for a block's (the page's own module has all it needs): what that gives is what run gives
  *run(type, make, here = null) {
    const at = () => (this.gone ? null : here ? here() : this.now(type, make())); if (here && RoadJobs.inline()) return at();
    let L; while (!(L = this.lanes()?.claim('road.' + type, 1))) { if (this.gone) return null; if (!this.L || (yield WAIT) === 'page' || (here && RoadJobs.inline())) return at(); }
    const A = make(), id = ++this.id, job = { id, L, reply: null }, one = A instanceof ArrayBuffer; this.jobs.set(id, job); this.ground(L); L.postMessage(one ? { type, id, B: A } : { type, id, A }, one ? [A] : A.filter((a) => a.byteLength && a.buffer instanceof ArrayBuffer).map((a) => a.buffer));
    const done = () => { this.jobs.delete(id); this.L?.release(L); };
    for (;;) {
      if (L.iw) this.L?.drain(); else if ((yield WAIT) === 'page' || this.jobs.get(id) !== job || (here && RoadJobs.inline())) { done(); return at(); }
      const r = job.reply; if (!r) continue; job.reply = null;
      if (r.err) { console.warn('[road worker]', r.err); done(); return at(); }
      if (!r.ask) { done(); return r; }
      const h = this.heights(r.ask); L.postMessage({ type: 'heights', id, h }, [h.buffer]);
    }
  }
}
