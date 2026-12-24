// The stream pool (#404 step 4): one set of worker threads for all of streaming's work off the main thread. Each one
// (streamWorker.js) hosts the layout's chunk meshing (layout/layoutWork.js), the city's jobs (cityWork.js) and the
// roads' (roadWork.js). Before it there were three: the layout's own pool, a city worker and a road worker (6 threads
// on the tablet's 8 cores).
//  - Its size: the cores less two (the page and the GPU process), at most 4 (the layout pool's rule, kept: the owner's
//    choice, #404). On a touch device (primary pointer coarse) 1 (#469): a tablet's 8 cores are mostly slow ones, and
//    on Niam's 4 workers halved the frame rate (NYC 44 ms frames on 1 vs 67-134 on 4); 2 cost more main-thread time
//    applying replies than they saved. Settings > Background threads still picks 2 or 4.
//  - Made once a session and kept (main.js asks for it when a flight starts, while the place's data downloads: a module
//    worker made while the main thread is busy can't load its script till it's free, #371).
//  - The layout gives a worker its chunks a few at a time (layout/runtime.js pump: by load, below).
//  - The city and the roads hold a worker for a job of several rounds (Lanes: claim, release): one such job a worker at a
//    time, so the job's state there (the handler's) is its own till it's done. Never all of them: one is always left
//    free of such jobs for the layout's chunks (the ground under the aircraft). What a client has sent a worker before (a
//    city's records, the roads' junction boxes, the facade programs) is the client's per worker (lane.st).
import { InlineWorker } from './inlineWorker.js';
import { isShared } from './ground.js';

const COARSE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export const AUTO_POOL = COARSE ? 1 : Math.max(1, Math.min(4, ((typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4) - 2));
// Settings > Background threads (#463): 'auto' (AUTO_POOL) or 1-4, read once at load (the pool is the session's: a change
// applies after a restart, main.js)
export const poolSize = (t) => ([1, 2, 3, 4].includes(+t) ? +t : AUTO_POOL);
export const POOL = poolSize((() => { try { return JSON.parse(localStorage.getItem('skywright.settings') || '{}').threads; } catch { return undefined; } })());
// the stream pool's workers' busy time so far, ms (each reply carries its worker's running total, streamWorker.js); null
// before the pool is made
export const poolBusy = () => { if (!P) return null; let t = 0; for (const W of P.ws) t += W.busy || 0; return t; };
// the same by job kind (streamWorker.js wbk: each worker's running totals, the reply in hand's own not yet in them)
// and their counts (wbn): { ms: { kind: ms }, n: { kind: jobs } }
export const poolBusyBy = () => { if (!P) return null; const ms = {}, n = {}; for (const W of P.ws) if (W.busyK) for (const k in W.busyK) { ms[k] = (ms[k] || 0) + W.busyK[k]; n[k] = (n[k] || 0) + (W.busyN?.[k] || 0); } return { ms, n }; };
const HELD = 4; // (a held worker's load, to the layout: its chunks go to the others first)
// Each job's way through the pool, by job kind (#469: where streaming's time goes, for flight_perf's jobs, diag.js). Every
// message to a worker but the ground's is stamped (tq, the page's clock) and its reply carries the worker's own times
// (absolute, performance.timeOrigin + now, so comparable across the threads: streamWorker.js); the clients add what only
// they know (jobStat: queue, the wait before it was sent; hold, a reply's wait before it's applied; apply, its main-thread
// time). Fields a kind, each { n, ms, max }:
//   inbox: sent -> the worker started it (behind other jobs there); work: its handling there; back: the worker done -> the
//   page's handler ran (the main thread busy); hand: that handler's own time (pool.js onmessage, the client's sync part)
export const JOBS = {};
export function jobStat(kind, field, ms) { if (!(ms >= 0)) return; const K = (JOBS[kind] ||= {}), e = (K[field] ||= { n: 0, ms: 0, max: 0 }); e.n++; e.ms += ms; if (ms > e.max) e.max = ms; }
// the replies handled on the page so far: { n, ms } (diag.js: worker replies between two frames, the main thread's time in them)
export const REPLIES = { n: 0, ms: 0, bigMs: 0, bigK: null }; // (bigMs, bigK: the longest since diag.js last reset it, a frame's)
// the pool's jobs in flight (sent, not yet answered), all workers: 0 = every worker idle (about: a message the worker
// answers with nothing counts till the worker's next reply, wn)
export const poolInflight = () => { if (!P) return null; let n = 0; for (const W of P.ws) n += Math.max(0, W.sent - W.wn); return n; };
const T0 = typeof performance !== 'undefined' ? performance.timeOrigin : 0;

class Pool {
  constructor(n) {
    this.subs = new Map(); // (a client's generation -> its reply handler: Lanes)
    this.layout = null; // (the layout's reply handler, layout/runtime.js ensurePool; its error handler: layoutErr)
    this.layoutErr = null;
    this.ws = Array.from({ length: n }, (_, i) => this.make(i));
  }
  make(i) {
    const W = { i, w: new Worker(new URL('./streamWorker.js', import.meta.url), { type: 'module' }), lay: [], held: null, sent: 0, wn: 0 };
    const post = W.w.postMessage.bind(W.w); W.w.postMessage = (m, tr) => { if (m && m.k !== 'ground') { m.tq = performance.now(); W.sent++; } post(m, tr); }; // (stamped: JOBS)
    W.w.onmessage = (e) => {
      const d = e.data, ta = performance.now(); if (d.wb != null) { W.busy = d.wb; W.busyK = d.wbk; W.busyN = d.wbn; } if (d.wn != null) W.wn = d.wn;
      try { if (d.k === 'layout') { this.layDone(W, d); this.layout?.(d, W); } else this.subs.get(d.g)?.(d, W); }
      finally { const t = performance.now(), ms = t - ta; REPLIES.n++; REPLIES.ms += ms; if (ms > REPLIES.bigMs) { REPLIES.bigMs = ms; REPLIES.bigK = d.kd || d.k; } if (d.tq != null && d.kd) { jobStat(d.kd, 'inbox', d.ts - T0 - d.tq); jobStat(d.kd, 'work', d.te - d.ts); jobStat(d.kd, 'back', ta - (d.te - T0)); jobStat(d.kd, 'hand', ms); } }
    };
    // (a throw the handlers didn't catch, or the script not loaded: every client told, each gives up what it had there)
    W.w.onerror = (e) => { e.preventDefault?.(); console.warn('[stream pool] worker ' + i + ':', e.message || e); this.layoutErr?.(W, e); for (const f of [...this.subs.values()]) f({ dead: true, why: String(e.message || e) }, W); };
    return W;
  }
  // a layout chunk back: its entry off the worker's list, whichever layout sent it (an earlier flight's too: its reply
  // comes after that layout has gone, and no one else would take it off). d.mine: it was the current layout's.
  layDone(W, d) { const i = W.lay.findIndex((e) => e.gen === d.gen && e.k === d.id + ':' + d.level); if (i >= 0) W.lay.splice(i, 1); d.mine = i >= 0; }
  // the World's ground to worker W, once a worker a World (workerGround.js: every handler on it reads it), with the
  // baked layout's active chunks, then each chunk as it goes active or is dropped; false: none to share (not cross-origin
  // isolated), the client asks the page as before. Before: each client posted it to each lane, ~3 x 4 posts of ~50-120 ms
  // at 4x throttle at the start (its road surface's junctions cloned each time, ground.js roadsData)
  groundTo(W, world) {
    const g = world.ground; if (!g?.Hh || !isShared(g.Hh)) return false;
    if (W.groundOf === g) return true;
    W.groundOf = g; const LY = world.layout;
    const TL = world.tiles;
    W.w.postMessage(groundMessage(world));
    if (this.watched !== world) { this.watched = world;
      LY?.onChunk((c, on) => { if (this.watched !== world) return; for (const X of this.ws) if (X.groundOf === g) X.w.postMessage(on ? { k: 'ground', type: 'chunk', c: LY.physData(c) } : { k: 'ground', type: 'drop', ix: c.ix, iz: c.iz }); });
      TL?.onTile((t, on) => { if (this.watched !== world) return; for (const X of this.ws) if (X.groundOf === g) X.w.postMessage(on ? { k: 'ground', type: 'tile', t: tileData(t) } : { k: 'ground', type: 'untile', i: t.i, j: t.j }); }); }
    return true;
  }
  // a World gone (World.dispose): the pool, which is the session's, lets go of it and its ground, and each worker that
  // held that ground drops its copy (workerGround.js 'forget'). Before, the last World stayed reachable from here
  // (watched, groundOf) till the next flight's World took its place: back in the hangar the whole World (~0.5 GB of JS
  // heap and ~0.6 GB of arrays at New York, Low) stayed alive, and while the next flight's World was built both were.
  forget(world) {
    if (this.watched === world) this.watched = null;
    const g = world.ground; if (!g) return;
    for (const W of this.ws) if (W.groundOf === g) { W.groundOf = null; W.w.postMessage({ k: 'ground', type: 'forget' }); }
  }
  // a worker's load, to the layout: its chunks in flight, and a held one counted as busy
  load(W) { return W.lay.length + (W.held ? HELD : 0); }
}

// the ground message (workerGround.js): the World's ground (its arrays shared), the layout's active chunks, the outer
// tiles' heights (copied, ~10-70 kB each); also tools/test/jobs/floraworker.js's own worker's
const tileData = (t) => ({ i: t.i, j: t.j, x0: t.x0, z0: t.z0, st: t.st, segs: t.segs, n: t.n, H: t.H });
export function groundMessage(world) {
  const LY = world.layout, TL = world.tiles;
  return { k: 'ground', type: 'ground', data: world.ground.data(), chunks: LY ? [...LY.active.values()].map((c) => LY.physData(c)) : [], T: TL?.size || 0, tiles: TL ? [...TL.tiles.values()].map(tileData) : [], squares: world.squares?.message() || null };
}

let P; // (undefined: not made yet; null: no Worker here (Node))
// (World.dispose: the pool's hold on that World let go; nothing made if there's no pool yet)
export const poolForget = (world) => P?.forget(world);
// (tests: does the pool still hold a World, or a worker a World's ground? tools/test/restart.js worldHolds)
export const poolHolds = () => !!P && (P.watched != null || P.ws.some((W) => W.groundOf != null));
export function streamPool() {
  if (P === undefined) P = typeof Worker !== 'undefined' ? new Pool(POOL) : null;
  return P;
}

// A client's workers (the city's, the roads'): the pool's, a lane each, or (under the test stepper, and in Node) its
// handler's code in place, one lane (InlineWorker, #402: the tests drive the play path, the same way on any machine).
//  claim(tag, max): a free lane (no job of a client's on its worker) for a job, at most max lanes with this tag at once;
//    null: none free now (try again next frame).
//  release(lane): the job done or given up. A reply still on its way is the client's to ignore (its job ids).
//  A lane: postMessage(m, tr) (k and g added, pool.js streamWorker.js), st (what this client has sent that worker), tag.
// onReply(data, lane); data.dead: the worker failed (the client gives up its job there).
let GEN = 0;
export class Lanes {
  constructor(kind, inline, make, onReply) {
    this.kind = kind; this.g = ++GEN; this.inline = inline; this.dead = false;
    if (inline) {
      const iw = new InlineWorker(make()), L = this.lane(null, iw);
      iw.onmessage = (e) => onReply(e.data, L);
      this.lanes = [L];
    } else {
      const pool = streamPool(); if (!pool?.ws.length) throw new Error('no stream pool');
      this.pool = pool; this.lanes = pool.ws.map((W) => this.lane(W, null));
      const byW = new Map(this.lanes.map((L) => [L.W, L]));
      pool.subs.set(this.g, (d, W) => { const L = byW.get(W); if (L) onReply(d, L); });
    }
  }
  lane(W, iw) {
    const kind = this.kind, g = this.g;
    return { W, iw, st: {}, tag: null, postMessage: iw ? (m, tr) => iw.postMessage(m, tr) : (m, tr) => { m.k = kind; m.g = g; W.w.postMessage(m, tr); } };
  }
  busy(L) { return !!L.tag || !!(L.W && L.W.held); }
  claim(tag, max = Infinity) {
    if (this.dead || this.full()) return null;
    let n = 0; for (const L of this.lanes) if (L.tag === tag) n++;
    if (n >= max) return null;
    let best = null;
    for (const L of this.lanes) if (!this.busy(L) && (!best || (L.W ? L.W.lay.length : 0) < (best.W ? best.W.lay.length : 0))) best = L; // (the one with the fewest layout chunks queued)
    if (!best) return null;
    best.tag = tag; if (best.W) best.W.held = best;
    return best;
  }
  // every worker but one held (one always left for the layout's chunks: the ground under the aircraft, pool.js)
  full() { const ws = this.pool?.ws; if (!ws) return false; let n = 0; for (const W of ws) if (W.held) n++; return n >= Math.max(1, ws.length - 1); }
  // a given lane, if free (a far batch goes where its groups' packs are: realCity.js farSend)
  claimOn(L, tag) { if (this.dead || this.busy(L) || this.full()) return null; L.tag = tag; if (L.W) L.W.held = L; return L; }
  release(L) { if (!L) return; L.tag = null; if (L.W?.held === L) L.W.held = null; }
  tagged(tag) { return this.lanes.filter((L) => L.tag === tag); }
  // an in-place lane's replies now (the test stepper: at a fixed point of the client's update)
  drain() { for (const L of this.lanes) L.iw?.drain(); }
  // every lane given up, the client's replies no longer delivered (the pool's workers stay: the session's)
  stop() {
    this.dead = true;
    for (const L of this.lanes) { this.release(L); L.iw?.terminate(); }
    this.pool?.subs.delete(this.g);
  }
}
