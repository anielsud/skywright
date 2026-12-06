// Where a device's frame goes (#463), for flight_perf's windows (main.js): what the frame times alone can't tell apart.
//  - gpu: the GPU's own time for the frame's drawing (EXT_disjoint_timer_query_webgl2 round post.render; results read
//    frames later, never waited for). Absent where the browser doesn't offer the extension.
//  - loaf: the main thread's long animation frames (over 50 ms; Chrome 123+): all its work in that frame, ours and not.
//    Split as the browser reports it: before rendering (tasks: worker replies, timers, input), the animation-frame
//    callbacks (our frame()), style/layout/paint; the scripts by invoker (which handler took the time).
//  - probe: a fixed piece of JS timed every 10th frame: how fast a core the page is getting (a little core, or a big
//    one shared with the workers and the GPU process, takes longer for the same work).
//  - workers: the stream pool's busy time (pool.js poolBusy: each worker adds up its handlers' time), and by job kind
//    (poolBusyBy, #475): worker_ms_by 'kind:ms/jobs|...' the biggest first (layout by level), and the four streamers' sums as their own fields.
// #469 (what the tablet's frames are made of, measured instead of guessed; the questions on #469):
//  - Frame timeline (frameBegin / afterRender / frameDone round main.js frame()): per rAF interval
//      dt   the interval (rAF timestamp to rAF timestamp: what flight_perf's ms is),
//      pre  the rAF timestamp -> our callback starting (the main thread busy with other tasks first, or the browser late),
//      tail our last frame's JS done -> this callback starting (the main thread free for anything else, or waiting for the
//           browser to begin a frame: the compositor / GPU process holding it back),
//      idle tail less the worker replies handled in it (rep_ms): the tail no task of ours explains.
//    pre_p50/p90, tail_p50/p90, idle_p50/p90 (ms). tl: 48 consecutive intervals from the 61st on,
//    'dt/pre/js/rd/tail' ms each, space-separated (js, rd: the frame before the interval's end, whose JS it holds).
//  - vsync: the display's interval, estimated (vsync_ms: the candidate refresh rate the dts fit best, no faster than the
//    quickest interval seen this session); vs_1..vs_4, vs_5p: how many intervals took 1, 2, 3, 4, 5+ vsyncs.
//  - gpu_lat: the GPU's backlog, measured without waiting for it: every 16th frame a fence after its drawing
//    (gl.fenceSync), looked at as each later frame begins (never waited on): gpu_lat_* ms from the drawing's end to the
//    first frame start that sees it done (so in steps of a frame), gpu_lat_fr_p50 in frames. ~one frame: the GPU keeps
//    up; several: frames queue behind it (the main thread then waits on the browser: 'wait' below). It replaced a 1-pixel
//    readPixels probe (sync_pre / sync_post up to 1.356) that stalled its own frame up to ~150 ms on the tablet: half the
//    steady window's hitches were the probe's (#469 tail).
//  - Main-thread work counted as it happens (always on, cheap): texture and buffer uploads (the context's tex*Image* /
//    buffer*Data calls: their number, ms inside them, bytes as RGBA-equivalent texels or the buffer's length),
//    shader first-use waits (shaderTiming.js LIVE), worker replies handled (pool.js REPLIES), GCs suspected (a marker
//    object a frame, let go; a FinalizationRegistry callback = a GC, minor or major, collected one: no duration known;
//    performance.memory is useless here: Chrome only updates it every few minutes).
//    Window sums: up_n, up_mb, up_ms; rep_n, rep_ms; gc_n (intervals with a GC seen), gc_marks (markers collected).
//  - LoAF before-render split: loaf_pre_scr_ms (scripts that ran before the frame's rendering, ours: worker replies,
//    timers), loaf_pre_other_ms (the rest of loaf_pre_ms: no script: idle waiting for the frame, GC, the browser).
//  - hitches: the 8 slowest intervals over 100 ms (hitch_n: how many in all, hitch_200: over 200), each
//      { t: s into the window, ms, pre, js, rd, tail, idle, fb: the frame budget's streamers 'tag:ms|...' (frameBudget.js;
//        'later' = a World.later job), up_kb, up_ms, up_n, sh_n, sh_ms (shader first uses), rep_n, rep_ms,
//        gc (GC markers collected in it), lf: the long animation frame over it { d, pre, scr, raf, paint, top } }
//  - jobs (pool.js JOBS): per job kind { n, q, in, w, bk, hd, ho, ap }: mean ms of queue (asked -> sent, the page's
//    queue; layout only), inbox (sent -> the worker started it), work, back (worker done -> the page's handler),
//    hand(ler), hold (reply -> applied; layout only), apply; and *_max of the worst; pool_idle_pct / idle_late_pct
//    (main.js lateSample: of the 4-a-second samples, the pool with no job in flight; and that while something was late).
//    layout.fine/coarse also: w_pts, w_pre, w_con, w_post, w_draw (the worker's stages, mean ms: layout/layoutWork.js),
//    and fine n_baked (meshed from the bake's points) / n_no_pm, n_off, n_lost, n_used, n_mg (worked out in full, and
//    why: layout/runtime.js liveWhy). A field n_* is a count, not a mean.
// Whole flight (flightBegin when the loading screen lifts / flightTake for flight_end, #469): the flight's 8 slowest
//    intervals over 100 ms, windows or not (the take-off and the first turn come between flight_perf's two windows):
//    flight_hitch_n (how many in all), flight_hitches [{ t: s since take-off (negative: before it; null: never left the
//    ground), ms, js, turn: degrees turned since take-off (+ left), alt (m above the ground), at [x, z], sh (shader first uses in
//    it) and sh_ms, prog: their families '|'-joined (shaderTiming.js), fb (streamers), up_kb, rep_ms, gc, cls (longClass below), rd, pre,
//    sub: the frame's finer stages over 2 ms ('lay.arrive', 'lay.merge', 'f.world', ...: frameBudget.js sub) }], by time. And every interval over LONG
//    (50 ms: 5+ vsyncs at 90 Hz) classed (longClass): flight_long_n, flight_long 'class:n/ms|...' (by ms, the biggest first),
//    flight_hitch_cls 'class:n|...' (those over 100 ms), flight_long_gc (how many of the long ones saw GC_MANY GC markers
//    collected: a big collection's pause in them); a kept hitch's rep_k: the longest worker reply in it 'kind:ms'.
// Load (loadBegin / loadEnd round a start's load_ms, startStats.js): its requests by group, the main thread's long frames.
import { poolBusy, poolBusyBy, poolInflight, POOL, JOBS, REPLIES } from './pool.js';
import { LIVE as SHADERS } from './shaderTiming.js';
import { FB } from './frameBudget.js';

let SINK = 0; // (keeps the probe's loop from being optimised away)
const PROBE_N = 50000;
const pct = (a, p) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

export class Diag {
  constructor(gl) {
    this.gl = gl; this.win = null; this.n = 0; this.q = []; this.free = []; this.cur = null;
    try { this.ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2') || null; } catch { this.ext = null; }
    this.loaf = typeof PerformanceObserver !== 'undefined' && !!PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame');
    if (this.loaf) {
      try { new PerformanceObserver((list) => { const W = this.win, L = this.ld; if (W || L) for (const e of list.getEntries()) { if (W) this.addLoaf(W, e); if (L) { L.busy += e.duration; L.block += e.blockingDuration || 0; L.lf++; } } }).observe({ type: 'long-animation-frame' }); } catch { this.loaf = false; }
    }
    // the requests made while a start loads (loadBegin / loadEnd): a PerformanceObserver, so the 250-entry buffer never fills
    try { if (PerformanceObserver.supportedEntryTypes?.includes('resource')) new PerformanceObserver((list) => { const L = this.ld; if (L) for (const e of list.getEntries()) addRes(L, e); }).observe({ type: 'resource' }); } catch { /* none */ }
    this.up = { n: 0, ms: 0, b: 0 }; if (gl) wrapUploads(gl, this.up);
    this.px = new Uint8Array(4);
    // GCs, suspected: each frame a marker object is let go; FinalizationRegistry calls back once a GC has collected it
    // (minor or major: which isn't known, nor how long it took). gcs: callbacks so far
    this.gcs = 0; try { this.reg = new FinalizationRegistry(() => { this.gcs++; }); } catch { this.reg = null; }
    this.fc = 0; this.prevNow = null; this.prevEnd = null; this.minDt = Infinity; this.last = null; this.fence = null;
  }
  // a start's load opens (startFlight) / is in (its data loaded): the requests by group and the long frames meanwhile
  loadBegin() { this.ld = { t0: performance.now(), g: {}, busy: 0, block: 0, lf: 0 }; }
  loadEnd() {
    const L = this.ld; this.ld = null; if (!L) return {};
    const groups = {}; for (const [k, v] of Object.entries(L.g)) groups[k] = { n: v.n, kb: Math.round(v.b / 1024), ms: Math.round(v.ms), max: Math.round(v.max), end: Math.round(v.end - L.t0), cache: v.cache, sw: v.sw, bad: v.bad || undefined };
    return { load_req: groups, load_busy_ms: Math.round(L.busy), load_block_ms: Math.round(L.block), load_loaf_n: L.lf };
  }
  // each rAF callback, before anything else (now: its timestamp). The interval since the last one closed: its record.
  frameBegin(now) { try { this.begin(now); } catch (e) { this.err ??= String(e?.message || e).slice(0, 120); } } // (telemetry never breaks a frame: diag_err)
  begin(now) {
    const t = performance.now(), W = this.win;
    if (this.prevNow != null) { const d = now - this.prevNow; if (d > 4 && d < this.minDt) this.minDt = d; }
    if (W && this.prevNow != null && this.last && W.snap) {
      const dt = now - this.prevNow, pre = Math.max(0, t - now), tail = this.prevEnd != null ? Math.max(0, t - this.prevEnd) : 0, S = W.snap, L = this.last;
      const up = this.up, rep = REPLIES, sh = SHADERS;
      const repMs = rep.ms - S.rep, gc = this.gcs - S.gc, idle = Math.max(0, tail - repMs);
      if (dt < 1000) { // (back from a tab switch: not a frame)
        W.dt.push(dt); W.fpre.push(pre); W.tail.push(tail); W.idle.push(idle); if (gc) W.gcN++;
        if (W.tl.length < 48 && W.dt.length > 60) W.tl.push(`${Math.round(dt)}/${Math.round(pre)}/${Math.round(L.js)}/${Math.round(L.rd)}/${Math.round(tail)}`);
        if (dt > 100) {
          W.hitchN++; if (dt > 200) W.hitch200++;
          const H = { t: r1((t - W.t0) / 1000), ms: Math.round(dt), pre: Math.round(pre), js: Math.round(L.js), rd: Math.round(L.rd), tail: Math.round(tail), idle: Math.round(idle), fb: L.fb, sub: L.sub || undefined,
            up_kb: Math.round((up.b - S.ub) / 1024), up_ms: r1(up.ms - S.um), up_n: up.n - S.un, sh_n: sh.n - S.sn, sh_ms: Math.round(sh.ms - S.sm), rep_n: rep.n - S.rn, rep_ms: r1(repMs), gc, a: this.prevCb, b: t };
          if (W.hitches.length < 8) W.hitches.push(H); else { let m = 0; for (let i = 1; i < 8; i++) if (W.hitches[i].ms < W.hitches[m].ms) m = i; if (W.hitches[m].ms < H.ms) W.hitches[m] = H; }
        }
      }
    }
    const FL = this.fl; if (FL && this.prevNow != null && this.last) { const dt = now - this.prevNow; if (dt > LONG && dt < 1000) this.flHitch(FL, dt, Math.max(0, t - now)); } if (FL) FL.snap = { sn: SHADERS.n, sm: SHADERS.ms, ub: this.up.b, rep: REPLIES.ms, gc: this.gcs }; REPLIES.bigMs = 0;
    if (this.reg) this.reg.register({}, 0);
    if (W) { W.snap = { gc: this.gcs, ub: this.up.b, um: this.up.ms, un: this.up.n, sn: SHADERS.n, sm: SHADERS.ms, rn: REPLIES.n, rep: REPLIES.ms };
      // (the GPU latency probe: a fence put in after the drawing (afterRender), seen done as a later frame begins)
      const Fc = this.fence; if (Fc && this.gl) { const gl = this.gl; let done = false; try { done = gl.getSyncParameter(Fc.s, gl.SYNC_STATUS) === gl.SIGNALED; } catch { done = true; Fc.bad = true; }
        if (done || t - Fc.t > 3000) { if (!Fc.bad && done) { W.lat.push(t - Fc.t); W.latFr.push(this.fc - Fc.fc); } try { gl.deleteSync(Fc.s); } catch { /* lost */ } this.fence = null; } }
      this.fc++;
    }
    this.prevNow = now; this.prevCb = t;
  }
  // the flight's hitches (see the top): ctx() -> { t: s since take-off or null, turn, alt } where the flight is now
  flightBegin(ctx) { this.fl = { ctx, n: 0, top: [], snap: null, long: new Map(), hcls: new Map(), longN: 0, gcN: 0 }; }
  // an interval over LONG ms in flight: its class counted (all of them, flight_long / flight_hitch_cls), and over 100 ms
  // among the 8 slowest kept
  flHitch(FL, dt, pre) {
    try {
      const c = FL.ctx() || {}; if (c.paused) return; /* (paused: a menu, or Settings > Measure graphics speed rendering its variants between frames, #469: not the flight's) */ const S = FL.snap; if (!S) return; const L = this.last, sn = SHADERS.n - S.sn, shMs = SHADERS.ms - S.sm;
      const repMs = REPLIES.ms - S.rep, gcN = this.gcs - S.gc, k = longClass(dt, pre, L, shMs, repMs), e = FL.long.get(k) || [0, 0]; e[0]++; e[1] += dt; FL.long.set(k, e); FL.longN++; if (gcN >= GC_MANY) FL.gcN++;
      if (dt <= 100) return;
      FL.n++; FL.hcls.set(k, (FL.hcls.get(k) || 0) + 1);
      const H = { t: c.t == null ? null : r1(c.t), ms: Math.round(dt), js: Math.round(L.js), rd: Math.round(L.rd), pre: Math.round(pre), cls: k, turn: c.turn == null ? null : Math.round(c.turn), alt: c.alt == null ? null : Math.round(c.alt), at: c.x == null ? undefined : [Math.round(c.x), Math.round(c.z)], sh: sn, sh_ms: Math.round(shMs),
        prog: sn ? SHADERS.fam.slice(-Math.min(sn, 3)).join('|') : undefined, fb: L.fb || undefined, sub: L.sub || undefined, up_kb: Math.round((this.up.b - S.ub) / 1024), rep_ms: Math.round(repMs), rep_k: REPLIES.bigMs > 5 ? REPLIES.bigK + ':' + Math.round(REPLIES.bigMs) : undefined, gc: gcN };
      const T = FL.top; if (T.length < 8) T.push(H); else { let m = 0; for (let i = 1; i < 8; i++) if (T[i].ms < T[m].ms) m = i; if (T[m].ms < H.ms) T[m] = H; }
    } catch (e) { this.err ??= String(e?.message || e).slice(0, 120); }
  }
  flightTake() {
    const FL = this.fl; this.fl = null; if (!FL) return {};
    const long = [...FL.long].sort((a, b) => b[1][1] - a[1][1]).map(([k, [n, ms]]) => `${k}:${n}/${Math.round(ms)}`).join('|') || null, hcls = [...FL.hcls].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}:${n}`).join('|') || null;
    return { flight_hitch_n: FL.n, flight_hitches: FL.top.length ? FL.top.sort((a, b) => (a.t ?? -1e9) - (b.t ?? -1e9)) : null, flight_long_n: FL.longN, flight_long: long, flight_hitch_cls: hcls, flight_long_gc: FL.gcN };
  }
  // straight after the frame's drawing (main.js: after post.render)
  afterRender() { const gl = this.gl; if (!this.win || this.fence || !gl?.fenceSync || this.fc % 16) return; try { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (f) this.fence = { s: f, t: performance.now(), fc: this.fc }; } catch { /* none */ } }
  // our frame's JS done (fs: main.js fstat: js, rd)
  frameDone(fs) {
    this.prevEnd = performance.now(); if (!this.win && !this.fl) { this.last = null; return; }
    try { this.done(fs); } catch (e) { this.err ??= String(e?.message || e).slice(0, 120); }
  }
  done(fs) {
    const by = FB.frame?.by, sb = FB.frame?.sub; let fb = null, top = null, sub = null; if (by) { const a = Object.entries(by).filter((e) => e[1] >= 1).sort((x, y) => y[1] - x[1]).slice(0, 4); if (a.length) { fb = a.map(([k, v]) => k + ':' + Math.round(v)).join('|'); top = a[0]; } }
    if (sb && fs.js > LONG / 2) { const a = Object.entries(sb).filter((e) => e[1] >= 2).sort((x, y) => y[1] - x[1]).slice(0, 5); if (a.length) sub = a.map(([k, v]) => k + ':' + Math.round(v)).join('|'); } // (only a slow frame's: the string's not made every frame)
    this.last = { js: fs.js, rd: fs.rd, fb, top, sub, sb };
  }
  // a flight_perf window opens / closes (finish: its numbers)
  start() {
    this.win = { t0: performance.now(), gpu: [], disjoint: 0, lost: 0, loaf: [], pre: 0, preScr: 0, raf: 0, paint: 0, block: 0, forced: 0, types: new Map(), inv: new Map(), probe: [], wb0: poolBusy(), wbk0: poolBusyBy(),
      dt: [], fpre: [], tail: [], idle: [], tl: [], hitches: [], hitchN: 0, hitch200: 0, lfBig: [], lat: [], latFr: [], gcN: 0, snap: null,
      up0: { ...this.up }, rep0: { ...REPLIES }, jobs0: snapJobs(), idleS: 0, idleLate: 0, samples: 0, gc0: this.gcs };
    this.last = null;
  }
  // main.js lateSample (4 times a second): whether the pool had no job in flight, and whether anything was late then
  poolSample(late) { const W = this.win; if (!W) return; const n = poolInflight(); if (n == null) return; W.samples++; if (n === 0) { W.idleS++; if (late) W.idleLate++; } }
  // round the frame's drawing (one query at a time; skipped while the window is shut)
  gpuBegin() { if (!this.ext || !this.win || this.cur || this.q.length > 6) return; const gl = this.gl; const q = this.free.pop() || gl.createQuery(); gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q); this.cur = q; }
  gpuEnd() { if (!this.cur) return; this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.q.push(this.cur); this.cur = null; }
  // each frame: whatever results are in (never waits for one)
  poll() {
    if (!this.ext || !this.q.length) return; const gl = this.gl;
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.q.length && gl.getQueryParameter(this.q[0], gl.QUERY_RESULT_AVAILABLE)) {
      const q = this.q.shift(), ns = gl.getQueryParameter(q, gl.QUERY_RESULT); this.free.push(q);
      if (!this.win) continue; if (disjoint) this.win.disjoint++; else this.win.gpu.push(ns / 1e6);
    }
  }
  // every 10th frame: the same work, timed (µs)
  probe() {
    if (!this.win || ++this.n % 10) return;
    const t0 = performance.now(); let x = (0x9e3779b9 + this.n) | 0;
    for (let i = 0; i < PROBE_N; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; }
    SINK ^= x; this.win.probe.push((performance.now() - t0) * 1000);
  }
  addLoaf(W, e) {
    const end = e.startTime + e.duration, rs = e.renderStart || end, ss = e.styleAndLayoutStart || end;
    const pre = Math.max(0, rs - e.startTime); let preScr = 0, top = null;
    W.loaf.push(e.duration); W.pre += pre; W.raf += Math.max(0, ss - rs); W.paint += Math.max(0, end - ss); W.block += e.blockingDuration || 0;
    for (const s of e.scripts || []) {
      if (s.startTime < rs) preScr += Math.min(s.duration, Math.max(0, rs - s.startTime)); if (!top || s.duration > top.duration) top = s;
      W.types.set(s.invokerType, (W.types.get(s.invokerType) || 0) + s.duration); W.forced += s.forcedStyleAndLayoutDuration || 0;
      const k = String(s.invoker || s.invokerType).slice(0, 60); W.inv.set(k, (W.inv.get(k) || 0) + s.duration);
    }
    W.preScr += preScr;
    if (e.duration > 100 && W.lfBig.length < 64) W.lfBig.push({ s: e.startTime, e: end, v: { d: Math.round(e.duration), pre: Math.round(pre), scr: Math.round(preScr), raf: Math.round(Math.max(0, ss - rs)), paint: Math.round(Math.max(0, end - ss)), top: top ? `${String(top.invoker || top.invokerType).slice(0, 40)}:${Math.round(top.duration)}` : null } });
  }
  safeTimeline(W) { try { return this.timeline(W); } catch (e) { this.err ??= String(e?.message || e).slice(0, 120); return {}; } }
  // the #469 fields of a window (see the top)
  timeline(W) {
    const p = (a, q) => r1(pct(a, q)), out = {};
    Object.assign(out, { pre_p50: p(W.fpre, 0.5), pre_p90: p(W.fpre, 0.9), tail_p50: p(W.tail, 0.5), tail_p90: p(W.tail, 0.9), idle_p50: p(W.idle, 0.5), idle_p90: p(W.idle, 0.9), tl: W.tl.join(' ') || null });
    const T = vsyncOf(W.dt, this.minDt); out.vsync_ms = T ? r1(T) : null;
    if (T) { const h = [0, 0, 0, 0, 0]; for (const d of W.dt) h[Math.min(4, Math.max(1, Math.round(d / T)) - 1)]++; [out.vs_1, out.vs_2, out.vs_3, out.vs_4, out.vs_5p] = h; }
    Object.assign(out, { gpu_lat_p50: p(W.lat, 0.5), gpu_lat_max: W.lat.length ? r1(Math.max(...W.lat)) : null, gpu_lat_n: W.lat.length, gpu_lat_fr_p50: pct(W.latFr, 0.5) });
    const up = this.up; Object.assign(out, { up_n: up.n - W.up0.n, up_mb: r1((up.b - W.up0.b) / 1048576), up_ms: Math.round(up.ms - W.up0.ms), rep_n: REPLIES.n - W.rep0.n, rep_ms: Math.round(REPLIES.ms - W.rep0.ms),
      gc_n: this.reg ? W.gcN : null, gc_marks: this.reg ? this.gcs - W.gc0 : null });
    // (each hitch's long animation frame: the one overlapping its interval most)
    for (const H of W.hitches) { let best = null, bo = 0; for (const L of W.lfBig) { const o = Math.min(L.e, H.b) - Math.max(L.s, H.a); if (o > bo) { bo = o; best = L; } } H.lf = best ? best.v : null; delete H.a; delete H.b; }
    out.hitch_n = W.hitchN; out.hitch_200 = W.hitch200; out.hitches = W.hitches.length ? W.hitches.sort((a, b) => a.t - b.t) : null;
    out.jobs = jobsSince(W.jobs0); out.pool_idle_pct = W.samples ? Math.round((100 * W.idleS) / W.samples) : null; out.idle_late_pct = W.samples ? Math.round((100 * W.idleLate) / W.samples) : null;
    return out;
  }
  finish() {
    const W = this.win; this.win = null; if (!W) return {};
    const span = performance.now() - W.t0, wb = poolBusy(), wbk = poolBusyBy(), by = new Map(), sum = { layout: 0, city: 0, road: 0, flora: 0 },
      top = (m, n, c) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k}:${Math.round(v)}${c ? '/' + c.get(k) : ''}`).join('|') || null;
    const jobs = new Map(); if (wbk) for (const k in wbk.ms) { const v = wbk.ms[k] - (W.wbk0?.ms[k] || 0); if (v < 0.5) continue; by.set(k, v); jobs.set(k, wbk.n[k] - (W.wbk0?.n[k] || 0)); const s = k.split('.')[0]; if (s in sum) sum[s] += v; }
    return {
      gpu_timer: !!this.ext, gpu_n: W.gpu.length, gpu_p50: r1(pct(W.gpu, 0.5)), gpu_p90: r1(pct(W.gpu, 0.9)), gpu_disjoint: W.disjoint,
      loaf_pre_scr_ms: Math.round(W.preScr), loaf_pre_other_ms: Math.round(Math.max(0, W.pre - W.preScr)),
      loaf_api: this.loaf, loaf_n: W.loaf.length, loaf_p50: r1(pct(W.loaf, 0.5)), loaf_pre_ms: Math.round(W.pre), loaf_raf_ms: Math.round(W.raf), loaf_paint_ms: Math.round(W.paint), loaf_block_ms: Math.round(W.block), loaf_forced_ms: Math.round(W.forced),
      scripts_by_type: top(W.types, 8), scripts_top: top(W.inv, 6),
      probe_n: W.probe.length, probe_us_p10: Math.round(pct(W.probe, 0.1) ?? 0) || null, probe_us_p50: Math.round(pct(W.probe, 0.5) ?? 0) || null, probe_us_p90: Math.round(pct(W.probe, 0.9) ?? 0) || null,
      threads: POOL, worker_busy_ms: wb != null && W.wb0 != null ? Math.round(wb - W.wb0) : null, worker_util: wb != null && W.wb0 != null && span > 0 ? r1((100 * (wb - W.wb0)) / (span * POOL)) : null, window_ms: Math.round(span),
      ...this.safeTimeline(W), diag_err: this.err || null,
      worker_ms_by: wbk ? top(by, 10, jobs) : null, worker_ms_layout: wbk ? Math.round(sum.layout) : null, worker_ms_city: wbk ? Math.round(sum.city) : null, worker_ms_road: wbk ? Math.round(sum.road) : null, worker_ms_flora: wbk ? Math.round(sum.flora) : null,
    };
  }
}

// A long interval's class (flight_long, flight_hitch_cls, a hitch's cls; #469 tail): what held the frame, the biggest of
// these if it took 30% of it: 'shader' (first uses compiling, inside the drawing), a streamer's tag (frameBudget.js:
// 'layout', 'city', 'roads', 'flora', 'tiles', 'later', 'far'), 'render' (the rest of the drawing: three's submission,
// uploads, a GL call waiting), 'js.<phase>' (our frame's other JavaScript by phase, main.js sub, each less the streamers
// in it: 'js.world' World.update, 'js.traffic' traffic.update, 'js.step' the rest of the flight's step, 'js.prep' between
// the step and the drawing), 'rep' (worker replies handled between frames: pool.js; rep_k names the longest's job kind).
// None that big: 'js' (our frame's JavaScript, none of it standing out), 'pre' (the main thread busy before our frame
// began: timers, promises), else 'wait' (the main thread idle: the browser not starting the frame, the compositor or the
// GPU behind). A GC's pause lands in whichever was running: flight_long_gc counts the long frames with many GC markers.
export const LONG = 50, GC_MANY = 8; // (GC markers collected in one interval: a big collection, not a young one)
export function longClass(dt, pre, L, shMs, repMs = 0) {
  const q = dt * 0.3, s = L.sb || {}, rd = L.rd || 0;
  const c = [['shader', shMs], ['render', rd - Math.min(rd, shMs)], ['rep', repMs], ['js.world', s['f.world'] || 0], ['js.step', s['f.step'] || 0], ['js.traffic', s['f.traffic'] || 0], ['js.prep', s['f.prep'] || 0]];
  if (L.top) c.push(L.top);
  let k = null, m = q; for (const [n, v] of c) if (v >= m) { m = v; k = n; }
  if (k) return k;
  if (L.js >= q) return 'js';
  if (pre >= q) return 'pre';
  return 'wait';
}
// The display's interval: the refresh rate whose multiples the intervals fit best (mean distance from a whole number of
// vsyncs), of those no faster than the quickest interval seen this session (a device that never drew faster than 22 ms
// can't tell 180 Hz from 90)
const HZ = [240, 165, 144, 120, 100, 90, 75, 72, 60, 50, 48, 30];
function vsyncOf(dts, minDt) {
  if (dts.length < 20) return null; let best = null, bc = Infinity;
  for (const hz of HZ) { const T = 1000 / hz; if (T < minDt * 0.9) continue; let c = 0; for (const d of dts) { const k = Math.max(1, Math.round(d / T)); c += Math.abs(d / T - k); } c /= dts.length; if (c < bc - 0.02) { bc = c; best = T; } }
  return best;
}
// texture and buffer uploads, counted: the WebGL context's calls that move data to the GPU (three makes every one through
// the context: textures.js, attributes.js). Bytes: a buffer's length; a texture's texels x 4 (RGBA-equivalent: the format
// isn't looked at), a compressed one's data length
function wrapUploads(gl, U) {
  const px = (s) => (s ? (s.videoWidth || s.naturalWidth || s.displayWidth || s.width || 0) * (s.videoHeight || s.naturalHeight || s.displayHeight || s.height || 0) * 4 : 0);
  const len = (d, off = 0, n = 0) => (typeof d === 'number' ? d : d ? (n ? n * (d.BYTES_PER_ELEMENT || 1) : (d.byteLength || 0) - off * (d.BYTES_PER_ELEMENT || 1)) : 0);
  const size = {
    bufferData: (a) => len(a[1], a[3] || 0, a[4] || 0),
    bufferSubData: (a) => len(a[2], a[3] || 0, a[4] || 0),
    texImage2D: (a) => (a.length >= 9 ? a[3] * a[4] * 4 : px(a[5])),
    texSubImage2D: (a) => (a.length >= 9 ? a[4] * a[5] * 4 : px(a[6])),
    texImage3D: (a) => a[3] * a[4] * a[5] * 4,
    texSubImage3D: (a) => a[5] * a[6] * a[7] * 4,
    compressedTexImage2D: (a) => len(a[6]),
    compressedTexSubImage2D: (a) => len(a[7]),
  };
  for (const [f, sz] of Object.entries(size)) {
    const g = gl[f]; if (typeof g !== 'function') continue;
    gl[f] = function (...a) { const t0 = performance.now(); try { return g.apply(this, a); } finally { U.ms += performance.now() - t0; U.n++; try { U.b += sz(a) || 0; } catch { /* odd arguments: not counted */ } } };
  }
}
// a request made while a start loads, into its group: where it's from (the place's data, its layout chunks, textures, ...)
const GROUPS = [[/\/assets\/real\/[^/]+\/layout\//, 'layout'], [/\/assets\/real\//, 'real'], [/\/assets\/(cars|planes|boats|models|people)\/|\.glb(\?|$)/, 'models'], [/\/(tex|assets\/tex)\/|\.(png|jpe?g|webp|ktx2)(\?|$)/, 'tex'], [/\.(js|mjs|css|html)(\?|$)/, 'code'], [/\/assets\//, 'assets']];
function addRes(L, e) {
  if (e.startTime < L.t0) return; let g = 'other'; const u = e.name || '';
  if (!u.startsWith(location.origin)) g = 'ext'; else for (const [re, k] of GROUPS) if (re.test(u)) { g = k; break; }
  const G = (L.g[g] ||= { n: 0, b: 0, ms: 0, max: 0, end: 0, cache: 0, sw: 0, bad: 0 });
  G.n++; G.b += e.encodedBodySize || e.transferSize || 0; G.ms += e.duration; if (e.duration > G.max) G.max = e.duration; if (e.responseEnd > G.end) G.end = e.responseEnd;
  if (e.workerStart > 0) G.sw++; // (through the service worker)
  if (e.transferSize === 0 && e.encodedBodySize > 0) G.cache++; // (no bytes over the network: a cache's)
  if (e.responseStatus && (e.responseStatus < 200 || e.responseStatus >= 300)) G.bad++; // (Chrome 109+: a refusal that reached the page)
}
// pool.js JOBS, as a window's difference: per kind { n (jobs worked), q, in, w, bk, hd, ho, ap: mean ms } + the worst
// inbox/hold (in_max, ho_max: the run's, not the window's)
const F = { queue: 'q', inbox: 'in', work: 'w', back: 'bk', hand: 'hd', hold: 'ho', apply: 'ap' };
function snapJobs() { const o = {}; for (const k in JOBS) { o[k] = {}; for (const f in JOBS[k]) o[k][f] = { n: JOBS[k][f].n, ms: JOBS[k][f].ms }; } return o; }
function jobsSince(s0) {
  const out = {}; let any = false;
  for (const k in JOBS) {
    const o = {}; let has = false;
    for (const f in JOBS[k]) { const e = JOBS[k][f], b = s0[k]?.[f] || { n: 0, ms: 0 }, n = e.n - b.n; if (!n) continue; has = true; o[F[f] || f] = f.startsWith('n_') ? n : r1((e.ms - b.ms) / n); if (f === 'work') o.n = n; }
    if (!has) continue; if (JOBS[k].inbox) o.in_max = Math.round(JOBS[k].inbox.max); if (JOBS[k].hold) o.ho_max = Math.round(JOBS[k].hold.max);
    out[k] = o; any = true;
  }
  return any ? out : null;
}
