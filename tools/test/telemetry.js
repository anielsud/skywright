// Telemetry rules (Node suite): which pages may send analytics (analytics.js sendable, #503: test pages, the deploy's
// start-up bake and agents' scripted runs stay out of the players' numbers), and how a long frame is classed for
// flight_end's flight_long / flight_hitch_cls (diag.js longClass, #469: what held the frame). Plain logic, counts only.
import { sendable, Analytics } from '../../src/analytics.js';
import { androidBrowser } from '../../src/page/appOffer.js';
import { longClass } from '../../src/diag.js';
import { Pacer, PACE_N, FRAME_MAX, stepParts } from '../../src/pacer.js';

export const nodeSuite = { files: ['src/analytics.js', 'src/diag.js', 'src/frameBudget.js', 'src/pacer.js', 'tools/test/telemetry.js'] };

export function cases() { return [{ id: 'analytics sendable' }, { id: 'long frame classes' }, { id: 'frame pacing' }, { id: 'who is offered the app' }]; }

export async function runCase(c) {
  const out = [], check = (name, ok, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: ok ? '' : why });
  if (c.id === 'who is offered the app') { // (page/appOffer.js androidBrowser: the Android app needs Android 13. The number: the version Chrome gives when asked, 0 for none)
    const chrome = 'Mozilla/5.0 (Linux; Android 10; K) Chrome/140';
    for (const [what, ua, asked, want] of [['Chrome on Android 16', chrome, 16, true], ['on 13', chrome, 13, true], ['on 12', chrome, 12, false], ['not saying', chrome, 0, true], ['Chrome asking for desktop sites', 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140', 0, true],
      ['Firefox on 14', 'Mozilla/5.0 (Android 14; Tablet; rv:140.0) Firefox/140.0', 0, true], ['Firefox on 11', 'Mozilla/5.0 (Android 11; Tablet; rv:140.0) Firefox/140.0', 0, false], ['the app itself', 'Mozilla/5.0 (Linux; Android 16; wv) SkywrightApp/android', 16, false], ['a Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, false]])
      check(`${what}: ${want ? 'offered' : 'not offered'}`, androidBrowser({ userAgent: ua, maxTouchPoints: 5 }, () => true, asked) === want);
    return out;
  }
  if (c.id === 'analytics sendable') {
    const site = 'anielsud.github.io';
    check('the live site sends', sendable('9a67a7d', site, false));
    check('a local checkout does not', !sendable('dev', site, false));
    for (const h of ['127.0.0.1', '127.0.1.5', 'localhost', 'LOCALHOST', 'game.localhost', '[::1]', '::1', '0.0.0.0', ''])
      check(`stamped build on ${h || '(no host)'} does not`, !sendable('9a67a7d', h, false));
    check('an automated browser does not', !sendable('9a67a7d', site, true));
    check('the app shell sends (its fallback page on localhost)', sendable('9a67a7d', 'localhost', false, true));
    check('the app shell driven by automation does not', !sendable('9a67a7d', 'localhost', true, true));
    // a player's app and a test build of it, both of a stamped page at the site's own address, sending to a receiver of this suite's own
    for (const [shell, n] of [['android', 1], ['test', 0]]) for (const search of ['', '?analytics=1']) {
      const got = [], was = Object.getOwnPropertyDescriptors(globalThis), put = (o) => { for (const k in o) Object.defineProperty(globalThis, k, { value: o[k], configurable: true, writable: true }); }, keys = ['location', 'navigator', 'localStorage', 'document', 'addEventListener', 'fetch', 'setInterval', 'screen', 'matchMedia'];
      put({ location: { hostname: site, search, origin: `https://${site}`, pathname: '/skywright/' }, navigator: { userAgent: `Mozilla/5.0 (Linux; Android 14) SkywrightApp/${shell}`, sendBeacon: (u) => got.push(u) }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, document: { addEventListener() {} }, addEventListener() {}, setInterval() {}, screen: {}, matchMedia: () => ({}), fetch: (u) => { got.push(u); return new Promise(() => {}); } });
      try { const a = new Analytics({ version: '1', commit: '9a67a7d' }); a.open(); a.capture('flight_start', {}); a.flush(); a.capture('flight_end', {}); a.flush(true); check(`the app (${shell}${search}) ${n ? 'sends' : 'sends nothing'}`, n ? got.length === 3 : !got.length && !a.on); } finally { for (const k of keys) if (was[k]) Object.defineProperty(globalThis, k, was[k]); else delete globalThis[k]; }
    }
  } else if (c.id === 'frame pacing') {
    // Settings > Frame pacing (pacer.js) on a simulated GPU-bound device: 90 Hz rAFs, 12 ms of JS a frame, the GPU
    // 25-60 ms a frame (FIFO), the browser letting at most 3 frames queue (as Chrome throttles rAF). Counts only.
    const off = simPace('off'), sm = simPace('smooth'), st = simPace('steady');
    check('off: the GPU queue builds (frames started with 2+ unfinished)', off.f.fif_2 + off.f.fif_3p > 0, JSON.stringify(off.f));
    for (const [n, R] of [['smooth', sm], ['steady', st]]) {
      check(`${n}: never started with more than ${PACE_N} unfinished`, R.f.fif_2 === 0 && R.f.fif_3p === 0 && R.maxQ <= PACE_N, JSON.stringify(R.f));
      check(`${n}: rAFs let go for the queue`, R.f.pace_skip_q > 0, JSON.stringify(R.f));
      check(`${n}: input-to-GPU-done quicker than off`, R.f.ip_p50 < off.f.ip_p50, `${R.f.ip_p50} vs ${off.f.ip_p50}`);
    }
    for (const [n, R] of [['off', off], ['smooth', sm], ['steady', st]]) check(`${n}: no time lost to let-go rAFs (drawn intervals sum to the span)`, Math.abs(R.sumRaw - R.span) < 1e-6, `${R.sumRaw} vs ${R.span}`);
    // the game keeps real time down to 10 fps, in steps of at most 1/20 s (#508)
    const pace = (ms) => { const P = new Pacer(null); P.start(); for (let k = 0; k < 10; k++) P.begin(k * ms, k * ms, ms); return P.finish().gt_pct; };
    check('real time kept at 10 fps, not at 5', pace(100) === 100 && pace(200) === 50, `${pace(100)}, ${pace(200)}`);
    check('a long frame stepped in parts of at most 1/20 s', [[1 / 60, 1], [0.05, 1], [0.051, 2], [FRAME_MAX, 2]].every(([dt, n]) => stepParts(dt) === n && dt / n <= 0.05 + 1e-6), [1 / 60, 0.05, 0.051, FRAME_MAX].map(stepParts).join());
    check('steady: every interval at least 3 vsyncs (30 a second at 90 Hz)', st.minGap >= 3 * VS - 1e-6, String(st.minGap));
  } else {
    const L = (o) => ({ js: 10, rd: 8, top: null, sb: {}, ...o });
    const cl = [
      ['main thread idle: wait', longClass(67, 2, L({})), 'wait'],
      ['a streamer', longClass(290, 2, L({ js: 270, top: ['layout', 155] })), 'layout'],
      ['inside the drawing', longClass(120, 2, L({ js: 100, rd: 90 })), 'render'],
      ['World.update less streamers', longClass(200, 2, L({ js: 190, top: ['city', 20], used: 20, sb: { 'f.step': 10, 'f.world': 140 } })), 'js.world'],
      ['the step', longClass(200, 2, L({ js: 190, sb: { 'f.step': 140, 'f.world': 10 } })), 'js.step'],
      ['js, no phase stands out', longClass(200, 2, L({ js: 190, sb: { 'f.step': 20, 'f.world': 10, 'f.prep': 20, 'f.traffic': 20 } })), 'js'],
      ['before our frame', longClass(200, 150, L({})), 'pre'],
      ['a worker reply handled before it', longClass(233, 176, L({ js: 136, top: ['city', 34], sb: { 'f.traffic': 27 } }), 171), 'rep'],
      ['the biggest wins, not the first', longClass(300, 2, L({ js: 280, rd: 100, top: ['layout', 120], sb: { 'f.world': 140 } })), 'js.world'],
    ];
    for (const [n, got, want] of cl) check(n, got === want, `got ${got}, want ${want}`);
  }
  return out;
}

// (frame pacing's simulation: deterministic, no clock; the fake context's fences signal when the simulated GPU is done)
const VS = 1000 / 90;
function simPace(mode) {
  let now = 0; const gl = { SYNC_GPU_COMMANDS_COMPLETE: 1, SYNC_STATUS: 2, SIGNALED: 3, UNSIGNALED: 4, gpuFree: 0, pend: [],
    fenceSync() { return { done: this.pend.at(-1) ?? 0 }; }, getSyncParameter(s) { return now >= s.done ? this.SIGNALED : this.UNSIGNALED; }, deleteSync() {} };
  const P = new Pacer(gl); P.mode = mode; P.start();
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  let busyTo = 0, last = null, first = null, sumRaw = 0, maxQ = 0, minGap = Infinity; const swaps = [];
  for (let k = 1; k < 2000; k++) {
    now = k * VS;
    while (swaps.length && swaps[0] <= now) swaps.shift(); // (the browser's queue: frames not yet finished on the GPU)
    if (now < busyTo || swaps.length >= 3) continue; // (no rAF: the main thread busy, or the browser holding it back)
    if (!P.tick(now, now, true)) continue;
    maxQ = Math.max(maxQ, P.q.length);
    const raw = last == null ? null : now - last; if (raw != null) { sumRaw += raw; minGap = Math.min(minGap, raw); } if (first == null) first = now; last = now;
    P.begin(now, now, raw);
    const J = 12, G = 25 + rnd() * 35, submit = now + J, start = Math.max(submit, gl.gpuFree); gl.gpuFree = start + G; gl.pend.push(gl.gpuFree); swaps.push(gl.gpuFree);
    busyTo = submit; P.submit();
  }
  return { f: P.finish(), sumRaw, span: last - first, maxQ, minGap };
}
