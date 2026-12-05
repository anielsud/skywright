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
import { poolBusy, poolBusyBy, POOL } from './pool.js';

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
      try { new PerformanceObserver((list) => { const W = this.win; if (W) for (const e of list.getEntries()) this.addLoaf(W, e); }).observe({ type: 'long-animation-frame' }); } catch { this.loaf = false; }
    }
  }
  // a flight_perf window opens / closes (finish: its numbers)
  start() { this.win = { t0: performance.now(), gpu: [], disjoint: 0, lost: 0, loaf: [], pre: 0, raf: 0, paint: 0, block: 0, forced: 0, types: new Map(), inv: new Map(), probe: [], wb0: poolBusy(), wbk0: poolBusyBy() }; }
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
    W.loaf.push(e.duration); W.pre += Math.max(0, rs - e.startTime); W.raf += Math.max(0, ss - rs); W.paint += Math.max(0, end - ss); W.block += e.blockingDuration || 0;
    for (const s of e.scripts || []) {
      W.types.set(s.invokerType, (W.types.get(s.invokerType) || 0) + s.duration); W.forced += s.forcedStyleAndLayoutDuration || 0;
      const k = String(s.invoker || s.invokerType).slice(0, 60); W.inv.set(k, (W.inv.get(k) || 0) + s.duration);
    }
  }
  finish() {
    const W = this.win; this.win = null; if (!W) return {};
    const span = performance.now() - W.t0, wb = poolBusy(), wbk = poolBusyBy(), by = new Map(), sum = { layout: 0, city: 0, road: 0, flora: 0 },
      top = (m, n, c) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k}:${Math.round(v)}${c ? '/' + c.get(k) : ''}`).join('|') || null;
    const jobs = new Map(); if (wbk) for (const k in wbk.ms) { const v = wbk.ms[k] - (W.wbk0?.ms[k] || 0); if (v < 0.5) continue; by.set(k, v); jobs.set(k, wbk.n[k] - (W.wbk0?.n[k] || 0)); const s = k.split('.')[0]; if (s in sum) sum[s] += v; }
    return {
      gpu_timer: !!this.ext, gpu_n: W.gpu.length, gpu_p50: r1(pct(W.gpu, 0.5)), gpu_p90: r1(pct(W.gpu, 0.9)), gpu_disjoint: W.disjoint,
      loaf_api: this.loaf, loaf_n: W.loaf.length, loaf_p50: r1(pct(W.loaf, 0.5)), loaf_pre_ms: Math.round(W.pre), loaf_raf_ms: Math.round(W.raf), loaf_paint_ms: Math.round(W.paint), loaf_block_ms: Math.round(W.block), loaf_forced_ms: Math.round(W.forced),
      scripts_by_type: top(W.types, 8), scripts_top: top(W.inv, 6),
      probe_n: W.probe.length, probe_us_p10: Math.round(pct(W.probe, 0.1) ?? 0) || null, probe_us_p50: Math.round(pct(W.probe, 0.5) ?? 0) || null, probe_us_p90: Math.round(pct(W.probe, 0.9) ?? 0) || null,
      threads: POOL, worker_busy_ms: wb != null && W.wb0 != null ? Math.round(wb - W.wb0) : null, worker_util: wb != null && W.wb0 != null && span > 0 ? r1((100 * (wb - W.wb0)) / (span * POOL)) : null, window_ms: Math.round(span),
      worker_ms_by: wbk ? top(by, 10, jobs) : null, worker_ms_layout: wbk ? Math.round(sum.layout) : null, worker_ms_city: wbk ? Math.round(sum.city) : null, worker_ms_road: wbk ? Math.round(sum.road) : null, worker_ms_flora: wbk ? Math.round(sum.flora) : null,
    };
  }
}
