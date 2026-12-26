// The stream pool (#404 step 4): the worker threads that do all of streaming's work off the main thread, and the page's end of the one queue it is asked for through
// (kern/queue.h: who gets a worker, in what order answers are taken in). Each worker does jobs of any kind (streamWorker.js, kern/jobs.cpp); what a job's bytes are: jobsK.js.
//  - Its size: the cores less two (the page and the GPU process), at most 4 (the layout pool's rule, kept: the owner's
//    choice, #404). On a touch device (primary pointer coarse) 1 (#469): a tablet's 8 cores are mostly slow ones, and
//    on Niam's 4 workers halved the frame rate (NYC 44 ms frames on 1 vs 67-134 on 4); 2 cost more main-thread time
//    applying replies than they saved. Settings > Background threads still picks 2 or 4.
//  - Made once a session and kept (main.js asks for it when a flight starts, while the place's data downloads: a module
//    worker made while the main thread is busy can't load its script till it's free, #371).
//  - The city, the roads and flora hold a worker for a job; the layout's chunks and the new ground's squares go to the least loaded. What a client has sent a worker
//    before (a city's records, the facade programs) is the client's per worker (lane.st).
import { isShared } from './ground.js';
import { noWorld } from './worldK.js';
import { TALK, inPlace, groundIn, chunkIn, chunkOut, tileIn, tileOut, squareIn, squareOut, forget, GROUND, CHUNK, ASKS, CANT } from './jobsK.js';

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
  constructor(n) { this.clients = new Set(); this.sent = new Map(); this.ws = Array.from({ length: n }, (_, i) => this.make(i)); } // (sent: a job's number -> whose it is, what reading its answer needs)
  // the queue, in the session's module: begun with the first job (not with the pool, which is made before the render core has lent its memory: lentK.js)
  get E() { return noWorld().E; }
  get q() { return (this.at ||= this.E.jqNew(this.ws.length)); }
  make(i) {
    const W = { i, w: new Worker(new URL('./streamWorker.js', import.meta.url), { type: 'module' }), sent: 0, wn: 0 };
    W.w.onmessage = (e) => {
      const d = e.data, ta = performance.now(); W.busy = d.wb; W.busyK = d.wbk; W.busyN = d.wbn; W.wn = d.wn;
      try { this.back(d, W); }
      finally { const t = performance.now(), ms = t - ta; REPLIES.n++; REPLIES.ms += ms; if (ms > REPLIES.bigMs) { REPLIES.bigMs = ms; REPLIES.bigK = d.kd; } if (d.n) { jobStat(d.kd, 'inbox', d.ts - T0 - d.tq); jobStat(d.kd, 'work', d.te - d.ts); jobStat(d.kd, 'back', ta - (d.te - T0)); jobStat(d.kd, 'hand', ms); } }
    };
    // (its script not loaded, or it was ended: every client told, each gives up what it had there)
    W.w.onerror = (e) => { e.preventDefault?.(); const why = String(e.message || e); console.warn('[stream pool] worker ' + i + ':', why); const lost = new Map(); if (this.at) { this.E.jqLost(this.q, i); for (let n; (n = this.E.jqFailed(this.q));) { const s = this.sent.get(n); if (s) lost.set(s.C, (lost.get(s.C) || 0) + 1); this.sent.delete(n); } }
      for (const C of [...this.clients]) C.told({ dead: true, why, lost: lost.get(C) || 0 }, i); };
    return W;
  }
  // a job to worker W under its number (0: nothing is waited for)
  post(W, n, o, kd) { if (n) W.sent++; W.w.postMessage({ n, kd, tq: performance.now(), kind: o.kind, b: o.b, ext: o.ext, js: o.js }, o.tr || []); }
  // an answer: to be taken in, unless nobody wants it any more; then all of its client's that are there, lowest number first
  back(d, W) {
    const { n, r } = d; if (!n) { console.warn(`[stream pool] ${d.kd}:`, r.why); return; } const s = this.sent.get(n); if (s && s.o.kind === CHUNK && r.end === CANT) { this.post(W, n, { js: s.o.m }, d.kd); return; } // (a chunk the compiled code leaves: the same worker, in JavaScript)
    if (!this.E.jqBack(this.q, n, r.end)) { this.sent.delete(n); return; } if (!s) return; if (r.end === ASKS) { s.C.told(s.C.lanes[W.i].talk.in(s.o, r), W.i); return; }
    s.r = r; for (let k; (k = this.E.jqNext(this.q, s.C.g));) { const a = this.sent.get(k); this.sent.delete(k); if (a) { const L = a.C.lanes[a.W.i]; a.C.told(L.talk.in(a.o, a.r), a.W.i); } }
  }
  // the World's ground to worker W, once a worker a World (kern/jobGround.h: every job there stands on it), with the baked layout's active chunks and the outer tiles, then
  // each as it comes or goes; false: none to share (not cross-origin isolated), the client answers for the heights
  groundTo(W, world) {
    const g = world.ground; if (!g?.Hh || !isShared(g.Hh)) return false; if (W.groundOf === g) return true;
    W.groundOf = g; for (const o of groundJobs(world)) this.tell(W, o);
    if (this.watched !== world) { this.watched = world; const all = (o) => { if (this.watched === world) this.ground(g, o); };
      world.layout?.onChunk((c, on) => all(on ? chunkIn(world.layout.physData(c)) : chunkOut(c.ix, c.iz))); world.tiles?.onTile((t, on) => all(on ? tileIn(t) : tileOut(t.i, t.j))); }
    return true;
  }
  tell(W, o) { this.post(W, 0, { kind: GROUND, ...o }, 'ground'); }
  // a change of ground g, to every worker that stands on it
  ground(g, o) { for (const W of this.ws) if (W.groundOf === g) this.tell(W, o); }
  squareIn(g, b) { this.ground(g, squareIn(b)); }
  squareOut(g, a, c, far) { this.ground(g, squareOut(a, c, far)); }
  // a World gone (World.dispose): the pool, which is the session's, lets go of it and its ground, and each worker that held that ground drops all that was that World's. (Before, the
  // last World stayed reachable from here till the next flight's took its place: ~0.5 GB of JS heap and ~0.6 GB of arrays at New York, Low)
  forget(world) { if (this.watched === world) this.watched = null; const g = world.ground; if (!g) return; for (const W of this.ws) if (W.groundOf === g) { W.groundOf = null; this.tell(W, forget()); } }
}

// a World's ground as jobs, in order: its arrays (shared), the outer tiles built, the layout's active chunks, the new ground's squares
export function groundJobs(world) { const LY = world.layout, TL = world.tiles; return groundIn(world.ground, LY ? [...LY.active.values()].map((c) => LY.physData(c)) : [], TL?.size || 0, TL ? [...TL.tiles.values()] : [], world.squares?.message() || null); }

let P; // (null: no Worker here (Node))
// (World.dispose: the pool's hold on that World let go; nothing made if there's no pool yet)
export const poolForget = (world) => P?.forget(world);
// (tests: does the pool still hold a World, or a worker a World's ground? tools/test/restart.js worldHolds)
export const poolHolds = () => !!P && (P.watched != null || P.ws.some((W) => W.groundOf != null));
export function streamPool() { return (P = typeof Worker === 'undefined' ? null : P || new Pool(POOL)); }

// A client of the pool: one streamer of a World (a generation of the queue's), a lane a worker; or (under the test stepper, and in Node) the same jobs done here, one lane: the tests drive
// the play path, the same way on any machine (#402).
//  claim(tag, max): a worker to itself for a job, at most max with this tag at once; null: none now, ask again next frame. claimOn(lane, tag): that one or none
//  send(m): a small job, to the least loaded. waits: it counts as waiting there (a chunk of the layout's)
//  release(lane): the job done or given up. A reply still on its way is dropped
//  A lane: postMessage(m) (a message of its talker's, jobsK.js TALK), st (what this client has sent that worker), tag.
// onReply(data, lane): its reply; data.dead: the worker failed (the client gives up its job there; lost: how many it had there).
// URGENCY: today all ask at the same: who asks first is served first (kern/queue.h).
const TAGS = new Map(), tagNo = (t) => TAGS.get(t) ?? (TAGS.set(t, TAGS.size + 1), TAGS.size); export const URGENCY = {};
export class Lanes {
  constructor(kind, inline, onReply) {
    this.kind = kind; this.inline = inline; this.dead = false; this.onReply = onReply;
    if (inline) { const talk = inPlace(kind), L = { st: {}, tag: null, iw: { inbox: [], run: talk.run }, postMessage: (m) => { const r = talk(m); if (r) L.iw.inbox.push(r[0]); } }; this.lanes = [L]; return; }
    const pool = (this.pool = streamPool()); if (!pool?.ws.length) throw new Error('no stream pool');
    this.lanes = pool.ws.map((W) => { const L = { W, st: {}, tag: null, job: 0, talk: TALK[kind](), postMessage: (m) => this.post(L, L.job, m) }; return L; }); pool.clients.add(this);
  }
  get g() { return (this.gen ||= this.pool.E.jqBegin(this.pool.q)); }
  post(L, n, m) { const o = L.talk.out(m); if (!o) return; if (o.quiet) n = 0; if (n) this.pool.sent.set(n, { C: this, W: L.W, o }); this.pool.post(L.W, n, o, this.kind + '.' + (m.level || m.type)); }
  told(d, i) { if (!this.dead) this.onReply(d, this.lanes[i]); }
  ask(tag, most, on, holds, waits) { const { E, q } = this.pool; return E.jqAsk(q, this.g, tagNo(tag), holds, Math.min(most, 1e6), waits, on, URGENCY[tag] ?? 0, performance.now()); }
  hold(tag, max, on) { const n = this.ask(tag, max, on, 1, 0); if (!n) return null; const L = this.lanes[this.pool.E.jqWorker(this.pool.q, n)]; L.tag = tag; L.job = n; return L; }
  claim(tag, max = Infinity) { if (this.dead) return null; if (!this.inline) return this.hold(tag, max, -1); const L = this.lanes[0]; if (L.tag || max < 1) return null; L.tag = tag; return L; }
  claimOn(L, tag) { if (this.dead || L.tag) return null; if (!this.inline) return this.hold(tag, Infinity, L.W.i); L.tag = tag; return L; }
  send(m, waits = 0) { if (this.dead) return; if (this.inline) { this.lanes[0].postMessage(m); return; } const n = this.ask(this.kind, Infinity, -1, 0, waits); this.post(this.lanes[this.pool.E.jqWorker(this.pool.q, n)], n, m); }
  release(L) { if (!L) return; L.tag = null; if (L.job) { this.pool.E.jqDone(this.pool.q, L.job); this.pool.sent.delete(L.job); L.job = 0; } }
  tagged(tag) { return this.lanes.filter((L) => L.tag === tag); }
  // an in-place lane's replies now (the test stepper: at a fixed point of the client's update)
  drain() { if (this.inline) for (const L = this.lanes[0]; L.iw.inbox.length;) this.told(L.iw.inbox.shift(), 0); }
  // every lane given up, the client's replies no longer delivered (the pool's workers stay: the session's)
  stop() { this.dead = true; for (const L of this.lanes) { L.tag = null; L.job = 0; if (L.iw) L.iw.inbox.length = 0; } if (!this.pool) return; this.pool.clients.delete(this); if (this.gen) this.pool.E.jqEnd(this.pool.q, this.gen); for (const [n, s] of this.pool.sent) if (s.C === this) this.pool.sent.delete(n); }
}
