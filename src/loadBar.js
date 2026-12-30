// The flight loading screen's progress bar (#408): one bar from Fly to the loading screen going away, that moves the
// whole time and only reaches the end as the screen goes.
//
// The start's phases are flight_ready's (startStats.js): load, world, setup, compile, frame, effects, settle. Each gets
// a share of the bar by how long it took last time on this device (stored per place, and per new or kept World), or,
// on a first start, by the tablet's New York start on 1.317 (32.9 s in all). Inside a phase the bar follows what it
// can count (files in, shader programs ready, the layout's chunks round the start in) and, where there is nothing to
// count or the count stalls, the time spent against the time expected: linear to 85% of the phase at the expected time,
// then creeping on towards 98%, so a slow phase still moves and never fills its share before it is done.
// A phase that blocks the page (the World build with the setup after it, the first frame with the effects' compile)
// can't update the bar while it runs: glide() starts a compositor transition across it instead, sized by the expected
// time, which keeps moving while the main thread is busy (it has to be painted once before the block starts: armed()).
// The app counts all of its start (kern/border/run.h load): there the bar follows the counts and nothing else (counted), and where
// they stand still for SLOW ms the line says so. stillest: the longest it stood still in this start, and in which phase (flight_ready bar_still_*).
// Never backwards; at most 99% until done().
const SLOW = 10000;
// the app on the same tablet, the first flight in New York after an install on 1.523.0: its phases, ms
export const APP_MS = { load: 3700, world: 3500, setup: 200, compile: 0, frame: 0, effects: 0, settle: 9300 };

export const PHASES = ['load', 'world', 'setup', 'compile', 'frame', 'effects', 'settle'];
// the tablet (Adreno, 1 worker thread, Low) starting New York on 1.317.0: flight_ready's phase times, ms
export const TABLET_MS = { load: 3600, world: 5500, setup: 2600, compile: 13000, frame: 5400, effects: 200, settle: 2600 };

// phase -> [start, end] as parts of the bar, by the expected ms (each phase at least 1% so a 0 ms one still shows)
export function plan(ms) {
  const w = PHASES.map((p) => Math.max(+ms[p] || 0, 0)), T = w.reduce((a, b) => a + b, 0) || 1, out = {};
  let at = 0;
  PHASES.forEach((p, i) => { const s = Math.max(w[i] / T, 0.01); out[p] = [at, at + s]; at += s; });
  for (const p of PHASES) out[p] = out[p].map((v) => v / at); // (the 1% floors renormalised)
  return out;
}
// how far through a phase to show (0..0.98): what it counted (0..1), or the time against the time expected
export function within(elapsed, expected, count = 0, counted = false) {
  if (counted) return 0.98 * Math.min(1, Math.max(0, count || 0));
  const t = elapsed / Math.max(expected, 1), byTime = t <= 1 ? 0.85 * t : 0.85 + 0.13 * (1 - Math.exp(-(t - 1)));
  return Math.min(0.98, Math.max(byTime, Math.min(1, count || 0) * 0.98));
}
// the expected phase times for a start: this device's last start of this place with a World like this one, else its last
// new-World start there with the World build taken out (a kept World isn't built again), else the tablet's
export function expected(store, location, world, first = TABLET_MS) {
  const own = store?.[`${location}|${world}`]; if (own && PHASES.every((p) => Number.isFinite(own[p]))) return own;
  const base = store?.[`${location}|new`]; const b = base && PHASES.every((p) => Number.isFinite(base[p])) ? base : first;
  return world === 'kept' ? { ...b, world: 50 } : b;
}

const GLIDE = 'cubic-bezier(.4, .7, .5, 1)'; // (near linear, then easing off: 78% of the way at half the time, 94% at 3/4)

export class LoadBar {
  // el: the bar's fill (scaled along x from the left), label: the line saying what's happening
  constructor(el, label, root = el?.parentElement) { this.el = el; this.label = label; this.root = root; this.shown = 0; this.timer = 0; this.on = false; }
  // a new start: ms per phase expected (expected())
  begin(ms, counted = false) {
    this.counted = counted; this.movedAt = performance.now(); this.slow = false; this.line = ''; this.stillest = { ms: 0, phase: '' };
    this.ms = ms; this.parts = plan(ms); this.shown = 0; this.on = true; this.cur = null; this.root?.classList.add('on');
    this.set(0, 0);
  }
  // a phase starts: its label, and what it can count (a function -> 0..1, or none); the bar then moves on a timer
  phase(name, text, count = null) {
    if (!this.on) return;
    this.cur = { name, t0: performance.now(), count }; if (text != null) this.text(text);
    this.tick(); clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 150);
  }
  text(s) { this.line = s; if (this.slow) s = `${s.replace(/…$/, '')} (this is taking longer than usual)`; if (this.label && this.label.textContent !== s) this.label.textContent = s; }
  tick() {
    const c = this.cur; if (!c || !this.on) return;
    const [a, b] = this.parts[c.name]; let n = 0; try { n = c.count ? c.count() : 0; } catch { n = 0; }
    this.set(a + (b - a) * within(performance.now() - c.t0, this.ms[c.name], n, this.counted), 160);
    if (!this.counted) return; const still = performance.now() - this.movedAt; if (still > this.stillest.ms) this.stillest = { ms: Math.round(still), phase: c.name };
    if (this.slow !== still > SLOW) { this.slow = !this.slow; this.text(this.line); }
  }
  // a block that holds the page: the phases from..to (inclusive) glide on the compositor across their share, ~80% of
  // it at the time they're expected to take, then slowing, 97% at twice that (call armed() and wait for it before
  // starting the block)
  glide(from, to, text) {
    if (!this.on) return;
    clearInterval(this.timer); this.cur = null; if (text != null) this.text(text);
    const i = PHASES.indexOf(from), j = PHASES.indexOf(to), a = this.parts[from][0], b = this.parts[to][1];
    let ms = 0; for (let k = i; k <= j; k++) ms += this.ms[PHASES[k]];
    this.set(a + (b - a) * 0.97, Math.max(ms, 100) * 2, GLIDE); // (from wherever the bar is: never back)
  }
  // resolves once what was set has been painted (so a glide set before a blocking step runs on its own meanwhile); or
  // after 100 ms whatever happens (a hidden tab draws no frames)
  armed() { return new Promise((res) => { let done = false; const go = () => { if (!done) { done = true; res(); } }; requestAnimationFrame(() => setTimeout(go, 0)); setTimeout(go, 100); }); }
  done() { clearInterval(this.timer); this.cur = null; if (!this.on) return; this.on = false; this.set(1, 0); this.root?.classList.remove('on'); }
  set(v, ms, ease = 'linear') {
    v = Math.min(this.on ? 0.99 : 1, v); if (v < this.shown) return; // (never back)
    if (v > this.shown) this.movedAt = performance.now(); this.shown = v; if (!this.el) return;
    this.el.style.transition = ms ? `transform ${Math.round(ms)}ms ${ease}` : 'none';
    this.el.style.transform = `scaleX(${v.toFixed(4)})`;
  }
}
