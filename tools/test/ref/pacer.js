// Settings > Frame pacing (#469 cruise GPU waits): how a flight frame is started when the GPU is the limit.
// On the tablet (Adreno 619 at Resolution Full) the GPU takes longer for a frame than the main thread does, and
// free-running the frames stacked up to ~100 ms of drawing behind it: the main thread then idled ~55 ms waiting for
// the browser, and frames came at 1, 2 or 5+ vsyncs in turn (uneven), each one showing input ~3 frames old.
//   'off'     free-running (as before): a frame every rAF the browser gives us.
//   'smooth'  a frame isn't started while more than N (1) of our earlier frames are still unfinished on the GPU (a
//             fence after each frame's drawing, looked at without waiting: getSyncParameter): the GPU keeps one frame
//             queued behind the one it's drawing, so it never idles, but no deeper. The rAF is simply let go; the next
//             one asks again.
//   'steady'  smooth, and frames held to a steady 30 a second (an interval of whole vsyncs: 3 at 90 Hz, 2 at 60):
//             even frames when the device can't keep up the free rate.
// A let-go rAF does nothing at all (no step, no drawing, no telemetry): the time since the last frame carries over to
// the next one, so the game's clock and physics get every millisecond (main.js frame: `last` is only moved by a drawn
// frame; the per-frame cap, FRAME_MAX, is as for any frame that long).
// Telemetry, the same in every mode (fences are always put in during a flight, so the A/B compares like with like):
//   fif_0 / fif_1 / fif_2 / fif_3p: frames started with 0, 1, 2, 3+ earlier frames unfinished on the GPU;
//   ip_p50 / ip_p95 / ip_n: input-to-GPU-done proxy, ms from a frame's start (when its input is read) to the first rAF
//     that sees its fence signalled (in steps of a vsync; the display adds about one more);
//   pace_skip_q / pace_skip_h: rAFs let go for the GPU queue / for the steady interval; gt_pct: the game's clock
//   against real time over the drawn frames (100: none lost to FRAME_MAX, #508).
// The most time one frame moves the game on (s): the controls, the camera and the physics alike, so the game keeps real
// time down to 10 fps (#508: the physics had 1/20 s, so under 20 fps the vehicle fell behind the rest, unevenly).
export const FRAME_MAX = 0.1;
// What is checked once a step (ramps and loops, people, trees, cars shoved, pieces falling) moves on at most PART_MAX
// at a time: a longer frame takes them in this many equal parts
const PART_MAX = 1 / 20;
export const stepParts = (dt) => Math.max(1, Math.ceil(dt / PART_MAX - 1e-6));
export const PACE_MODES = ['off', 'smooth', 'steady'];
export const PACE_N = 1; // (unfinished frames allowed when starting one)
const STEADY_FPS = 30, MAX_Q = 8, GIVE_UP = 500; // (waited this long (ms) in a row: start the frame anyway; a lost context never wedges the game)
const pct = (a, p) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };

export class Pacer {
  constructor(gl) {
    this.gl = gl; this.mode = 'off'; this.q = []; this.lastDraw = null; this.prevTick = null; this.minDt = Infinity; this.t0 = 0;
    this.win = null; this.fl = null; this.extra = []; // (extra: more records, a test's)
  }
  // a fence's state, never waiting (false while unsignalled; a broken one counts as done)
  signalled(s) { const gl = this.gl; try { return gl.getSyncParameter(s, gl.SYNC_STATUS) === gl.SIGNALED; } catch { return true; } }
  // each rAF in a flight: whether to start a frame now (now: the rAF timestamp, t: performance.now())
  tick(now, t, active) {
    if (this.prevTick != null) { const d = now - this.prevTick; if (d > 4 && d < this.minDt) this.minDt = d; } this.prevTick = now;
    this.poll(t);
    if (!active || this.mode === 'off') return true;
    const n = this.q.length;
    if (n > PACE_N) { this.waitT0 ??= t; if (t - this.waitT0 < GIVE_UP) { this.count('skipQ'); return false; } }
    this.waitT0 = null;
    if (this.mode === 'steady' && this.lastDraw != null) {
      const vs = Number.isFinite(this.minDt) ? this.minDt : 1000 / 60, k = Math.max(1, Math.round(1000 / STEADY_FPS / vs));
      if (now - this.lastDraw < k * vs - vs / 2) { this.count('skipH'); return false; }
    }
    return true;
  }
  // the fences done since the last look: their latency recorded, deleted
  poll(t) {
    const Q = this.q; let i = 0;
    while (i < Q.length) {
      const f = Q[i];
      if (this.signalled(f.s)) { this.lat(t - f.t0); try { this.gl.deleteSync(f.s); } catch { /* lost */ } Q.splice(i, 1); } else i++;
    }
  }
  // a frame starts (drawn): how many earlier ones are still on the GPU
  begin(now, t, raw) {
    const n = this.q.length; this.prevDraw = this.lastDraw; this.lastDraw = now; this.t0 = t; this.armed = true;
    for (const W of [this.win, this.fl, ...this.extra]) if (W) { W.fif[Math.min(3, n)]++; if (raw != null && raw < 1000) { W.real += raw; W.game += Math.min(raw, FRAME_MAX * 1000); } }
  }
  // straight after the frame's drawing: its fence (only a frame begin() opened: a flight's, not paused)
  submit() {
    const gl = this.gl; if (!this.armed || !gl?.fenceSync) return; this.armed = false;
    try { const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (s) this.q.push({ s, t0: this.t0 }); } catch { /* none */ }
    while (this.q.length > MAX_Q) { const f = this.q.shift(); try { this.gl.deleteSync(f.s); } catch { /* lost */ } }
  }
  // New mode (#642 G1): the frame begin() opened was not drawn (the core skipped it): the steady hold runs from the
  // last frame that was
  undrawn() { this.lastDraw = this.prevDraw ?? null; }
  // a flight ended or the context went: nothing outstanding
  reset() { for (const f of this.q) { try { this.gl.deleteSync(f.s); } catch { /* lost */ } } this.q.length = 0; this.lastDraw = null; this.armed = false; this.waitT0 = null; }
  count(k) { for (const W of [this.win, this.fl, ...this.extra]) if (W) W[k]++; }
  lat(ms) { for (const W of [this.win, this.fl, ...this.extra]) if (W && W.lat.length < 4000) W.lat.push(ms); }
  static rec(mode) { return { mode, fif: [0, 0, 0, 0], lat: [], skipQ: 0, skipH: 0, real: 0, game: 0 }; }
  // flight_perf's window / flight_end's whole flight: open, and its fields
  start() { this.win = Pacer.rec(this.mode); }
  finish() { const W = this.win; this.win = null; return W ? Pacer.fields(W, this.mode, '') : {}; }
  flightBegin() { this.fl = Pacer.rec(this.mode); }
  flightTake() { const W = this.fl; this.fl = null; return W ? Pacer.fields(W, this.mode, 'flight_') : {}; }
  static fields(W, mode, p) {
    const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
    return { [p + 'pace']: W.mode === mode ? mode : 'mixed', [p + 'fif_0']: W.fif[0], [p + 'fif_1']: W.fif[1], [p + 'fif_2']: W.fif[2], [p + 'fif_3p']: W.fif[3],
      [p + 'ip_p50']: r1(pct(W.lat, 0.5)), [p + 'ip_p95']: r1(pct(W.lat, 0.95)), [p + 'ip_n']: W.lat.length,
      [p + 'pace_skip_q']: W.skipQ, [p + 'pace_skip_h']: W.skipH, [p + 'gt_pct']: W.real > 0 ? r1((100 * W.game) / W.real) : null };
  }
}
