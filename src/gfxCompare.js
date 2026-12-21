// Renderer comparison (#642 gate G1): does the render core's gain hold inside the real game? One tap in Settings >
// Developer runs it hands-off: the same scripted flight over Midtown, at Low, three times (Classic, New, Classic), each
// after its own restart (the renderer is read at load, gfx/mode.js), then a results screen and one analytics event,
// gfx_compare (tools/analytics/gfx_compare.py prints it on the Mac).
//
// Loaded only when the button is pressed or a run is in progress (main.js: a run's record in localStorage), so the
// game's normal frame path has none of this: every hook below is installed on the run's own objects (the flight's
// aircraft, the Diag's frameBegin / frameDone, the core's Layers.frame) for the run's page loads only.
//
// The run (state in localStorage 'skywright.gfxCompare', so it survives the restarts and an app that is closed):
//   begin     the battery checked (under 20% and not charging: refused), the player's settings, vehicle and flight
//             set-up saved, the first pass's renderer and Low written, restart.
//   a pass    (resume, at each start) the hangar loads a stock plane and a free flight starts at New York at noon.
//             The plane is put at the route's start before the first frame (the loading screen settles Midtown),
//             then held there 8 s once the loading screen has gone, and on until the city has finished loading (the
//             comparison: HOLD below, gfxDiag.js cityLoaded): the warm-up, reported apart (start-to-flying, stalls,
//             first shader uses, the hold; the per-pose preparation of the parity layers runs in it, both modes).
//             Then the route is flown twice: with the player's frame pacing (P) and, unless that is Off already,
//             with pacing Off (O), so the frame time is not hidden behind the 30 fps pacer. Then the next pass's
//             renderer, restart. After the last: the player's settings back, restart, results.
//   watchdog  a start that finds a pass marked as flying (the page died, the app was closed, the tablet slept), a
//             record left more than 3 minutes, or the wrong renderer, puts the player's settings back at once and
//             shows what was measured. The run never changes the player's renderer setting: it is restored as it was, unset as unset (Automatic).
//   stopped   (Stop, the Android back button, a watchdog, a failure) the settings back, then always a restart: the
//             results come up in the hangar, in the player's own settings and vehicle, never over the run's flight.
//   the pass's own flight (Guard, Watch): the run owns its pause state (a pause the page being hidden did not cause
//             is undone at once, a game dialog closed, the back button means Stop); a watchdog aborts with a diagnosis
//             if the game's clock stops for STALL_S s or a segment takes OVER times its length; a heartbeat every
//             BEAT_S s in the record (st.beat, sent with an aborted run's event: tools/analytics/gfx_compare.py).
//             (G1's first run on the tablet sat 4 minutes in a paused flight: the walker's parity prep as #663 wrote
//             it left the flight it prepared paused, as parity.py wanted. #668 made it a no-op without its pose; it
//             is not run here in any case, SKIP_PREP.)
//
// The diagnostic (G1, #642: src/gfxDiag.js, its own button): the same machinery with st.kind 'diag': two passes (New,
// then Classic), no parity preps, and in place of the route segments gfxDiag.js's short experiments at fixed poses;
// its own event (gfx_diag) and results table (tools/analytics/gfx_diag.py).
//
// The route (path below): a pure function of the flight's game time from the segment's start, so every pass flies
// the same positions whatever its frame rate. Its avenues are snapped to the place's road data: Sixth Avenue north
// from 42nd Street, climbing from 35 m to 150 m above the ground, a half turn over the south end of Central Park,
// and back down Seventh Avenue descending to 35 m (street-canyon height), 55 m/s, about 63 s. The aircraft's physics
// step still runs every frame (the game's logic), then the route's pose is written over it; damage is off for the
// run's flights (the canyon leg passes close to walls in no pass differently from another).
//
// Classic restricted to what New draws (pass C): the same knowledge tools/test/parity.py uses, read at run time, not
// copied: the render core's layer registry (gfx/layers/index.js: the ids, which are Classic owner names) and
// tools/test/parity_layers/*.py as JSON (tools/test/parity_specs.py, made by the deploy). Every scene and World owner
// with no New layer is hidden (visible = false: its game logic still runs), a layer that is part of an owner keeps
// only the children its `keep` accepts, a layer's `before` and Classic stand-in (`classic_side`) are applied at the
// flight's start, and its `prep` runs in the warm-up (both modes, as parity.py runs it after each pose's streaming).
// What a prep took off the camera's layers in Classic is learnt by name (digits ignored) and re-applied to what
// streams in later. All of it re-applied every 0.5 s from a timer, outside the frames (its cost is reported).
import * as THREE from 'three';
import { toLocal } from './realworld.js';
import { FB } from './frameBudget.js';
import { LIVE as SHADERS } from './shaderTiming.js';
import { VERSION, COMMIT } from './version.js';
import { cityLoaded } from './gfxDiag.js';

const KEY = 'skywright.gfxCompare', SETTINGS = 'skywright.settings', SAVED = ['skywright.settings', 'skywright.current', 'skywright.flight'];
const PLANS = { compare: [{ tag: 'C1', renderer: 'classic' }, { tag: 'N', renderer: 'new' }, { tag: 'C2', renderer: 'classic' }], diag: [{ tag: 'N', renderer: 'new' }, { tag: 'C', renderer: 'classic' }] };
const planOf = (st) => PLANS[st?.kind === 'diag' ? 'diag' : 'compare'];
const NAME = (st) => (st?.kind === 'diag' ? 'Renderer diagnostics' : 'Renderer comparison');
const STALE_MS = 3 * 60e3, PASS_MS = 7 * 60e3, WARM_S = 8, REHOLD_S = 4, MARK_S = 5, LONG_MS = 50, MIN_BATTERY = 0.2;
const CFG = { location: 'nyc', online: false, mode: 'free', start: 'air', time: 12, weather: 'clear', moon: 'real' };
/* (the watchdogs: STALL_S s with the game's clock still (not hidden); a segment over OVER x the route's length; the
   hangar and the loading screen given HANGAR_MS / LOAD_MS; each prep PREP_MS, about 8x its time on an M1 Pro) */
const STALL_S = 5, OVER = 1.5, HANGAR_MS = 120e3, LOAD_MS = 240e3, PREP_MS = 20e3, BEAT_S = 5, BEATS = 40, LOG_MAX = 80, PAUSES_MAX = 20;
/* (parity preps that change the player's state for a pose: not for a flight. walker: gets out of the vehicle (and,
   as #663 wrote it, left the flight paused), tools/test/parity_layers/people.py) */
const SKIP_PREP = { walker: 'gets the player out and pauses the flight (a parity pose)' };
export const DIAG_MINUTES = 8; /* (gfxDiag.js's run: about, at the tablet's start times; main.js GFX_DIAG_MIN labels its button with the same) */
export const MINUTES = 10; /* (about: three starts, each pass's hold until the city is loaded (up to HOLD.max s), and 2 x 63 s of flying each. Measured: 591 s, tools/test/gfxcompare.py --tablet on an M1 Pro at 4x CPU throttle, the city in at each hold's start; on the tablet, where it loads later, the hold adds what it waits, up to HOLD.max s a pass) */

const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};
const load = () => { try { return JSON.parse(ls.get(KEY) || 'null'); } catch { return null; } };
const save = (st) => { st.updated = Date.now(); ls.set(KEY, JSON.stringify(st)); };
const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
const pct = (a, p) => { if (!a.length) return null; const b = Float64Array.from(a).sort(); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const frames = (n = 1) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// ---------- the record ----------
export function active() { return !!ls.get(KEY); }
function restore(st) {
  for (const k of SAVED) ls.set(k, st.orig?.[k] ?? null);
  st.restored = true;
}
function writePass(st) {
  const P = planOf(st)[st.i]; let s = {}; try { s = JSON.parse(st.orig[SETTINGS] || '{}') || {}; } catch { s = {}; }
  s.renderer = P.renderer; s.quality = 'low'; s.v = Math.max(3, s.v || 0); /* (main.js moves a record without v onto Auto) */
  ls.set(SETTINGS, JSON.stringify(s));
}
const note = (st, line) => { st.log.push(String(line).slice(0, 400)); if (st.log.length > LOG_MAX) st.log.splice(1, st.log.length - LOG_MAX); };
// stop: the player's settings back now, then a restart (always: this load's settings, vehicle and flight are the run's;
// the results come up on the next start, in the hangar)
let live = null; /* (this load's pass: its Guard and Watch, stopped by an abort) */
function abort(st, why) {
  st.done = true; st.aborted = why; st.phase = 'done'; restore(st); save(st);
  if (live) live.dead = true;
  if (banner) banner.querySelector('#gfxcmp-t').textContent = `${NAME(st)} stopped: ${why}. Back to the hangar…`;
  setTimeout(() => location.reload(), 900);
}

// ---------- the screen ----------
const CSS = 'position:fixed;z-index:100000;font:14px/1.35 system-ui,sans-serif;color:#f2f4f7;';
let banner = null, shield = null;
function panel(html) {
  document.getElementById('gfxcmp-panel')?.remove();
  const d = document.createElement('div'); d.id = 'gfxcmp-panel';
  d.style.cssText = CSS + 'inset:0;background:rgba(8,12,20,0.94);overflow:auto;padding:16px;box-sizing:border-box;';
  d.innerHTML = `<div style="max-width:980px;margin:0 auto">${html}</div>`;
  document.body.appendChild(d); return d;
}
const btn = (id, t, primary) => `<button id="${id}" style="font:inherit;padding:10px 18px;margin:6px 8px 0 0;border-radius:8px;border:1px solid #567;background:${primary ? '#2d6cdf' : '#223'};color:#fff">${t}</button>`;
function showBanner(text, onStop) {
  if (!shield) { shield = document.createElement('div'); shield.style.cssText = CSS + 'inset:0;background:transparent;touch-action:none;'; document.body.appendChild(shield); } /* (touches kept off the game: the route flies itself) */
  if (!banner) {
    banner = document.createElement('div'); banner.style.cssText = CSS + 'left:50%;top:8px;transform:translateX(-50%);background:rgba(10,14,22,0.85);padding:6px 12px;border-radius:8px;display:flex;gap:10px;align-items:center;';
    banner.innerHTML = '<span id="gfxcmp-t"></span><button id="gfxcmp-stop" style="font:inherit;padding:4px 10px;border-radius:6px;border:1px solid #a55;background:#522;color:#fff">Stop</button>';
    document.body.appendChild(banner); banner.querySelector('#gfxcmp-stop').onclick = onStop;
  }
  banner.querySelector('#gfxcmp-t').textContent = text;
}

// ---------- start (Settings > Developer) ----------
// api: from main.js (state: 'hangar' / 'flight' / ...). opts.yes: no confirmation (automation, __sky.compare)
export async function begin(api, opts = {}) {
  const S = window.__sky, st0 = load();
  if (st0) return resume(api);
  const kind = opts.kind === 'diag' ? 'diag' : 'compare', name = NAME({ kind });
  if (api.state() !== 'hangar') { api.hint(`Start the ${name.toLowerCase()} from the hangar`); return 'not in the hangar'; }
  const specs = await fetchSpecs();
  if (!specs) { info('The comparison needs tools/test/parity_layers/specs.json (the deploy makes it; locally: python3 tools/test/parity_specs.py).'); return 'no specs'; }
  const bat = await battery();
  if (bat && bat.level < MIN_BATTERY && !bat.charging) { info(`The battery is at ${Math.round(bat.level * 100)}%. A nearly flat battery slows the tablet down and spoils the numbers: plug in the charger (or charge it above ${MIN_BATTERY * 100}%) and try again.`); return 'battery'; }
  const steps = kind === 'diag' ? (await import('./gfxDiag.js')).STEPS : 0;
  const go = opts.yes || await new Promise((res) => {
    const what = kind === 'diag' ? `<p>Holds a plane over Midtown New York at Low quality, first in New, then in Classic, and waits there for the city to finish loading, then runs ${steps} short experiments with the plain view measured between them (each a few seconds: other frame policies, a smaller canvas, parts of the world hidden or frozen, another draw order), plus a short flight. The game restarts before each renderer. It takes about ${DIAG_MINUTES} minutes; please don't touch the screen while it runs.</p>`
      : `<p>Flies the same one-minute route over Midtown New York at Low quality, three times: Classic, New, Classic, each after holding the plane at the start until the city has finished loading. The game restarts before each one. It takes about ${MINUTES} minutes; please don't touch the screen while it runs.</p>`;
    const d = panel(`<h2 style="margin:0 0 8px">${name}</h2>${what}<p>Your settings, vehicle and flight choices are put back at the end, even if it is stopped or the app is closed.</p><p style="opacity:.8">Battery: ${bat ? Math.round(bat.level * 100) + '%' + (bat.charging ? ', charging' : '') : 'unknown'}.</p>${btn('gfxcmp-go', 'Start', true)}${btn('gfxcmp-no', 'Cancel')}`);
    d.querySelector('#gfxcmp-go').onclick = () => { d.remove(); res(true); }; d.querySelector('#gfxcmp-no').onclick = () => { d.remove(); res(false); };
  });
  if (!go) return 'cancelled';
  const st = { v: 1, kind, id: (kind === 'diag' ? 'd' : 'g') + Date.now().toString(36), started: new Date().toISOString(), orig: Object.fromEntries(SAVED.map((k) => [k, ls.get(k)])), i: 0, phase: 'load', passes: {}, log: [],
    pace: api.paceMode(), battery0: bat ? { pct: Math.round(bat.level * 100), charging: bat.charging } : null, auto: !!opts.yes };
  writePass(st); save(st);
  api.hint(`Restarting for the ${name.toLowerCase()}…`); setTimeout(() => location.reload(), 600);
  return 'started';
}
function info(text) { const d = panel(`<p>${text}</p>${btn('gfxcmp-ok', 'OK', true)}`); d.querySelector('#gfxcmp-ok').onclick = () => d.remove(); }
async function battery() { try { const b = await navigator.getBattery?.(); return b ? { level: b.level, charging: b.charging } : null; } catch { return null; } }
async function fetchSpecs() {
  try { const r = await fetch(new URL('../tools/test/parity_layers/specs.json', import.meta.url).href, { cache: 'no-store' }); if (!r.ok) return null; return await r.json(); } catch { return null; }
}

// ---------- each start while a run is on (main.js boot) ----------
export async function resume(api) {
  const S = window.__sky, st = load(); if (!st) return null;
  if (st.done) return finished(api, st);
  const PLAN = planOf(st), P = PLAN[st.i];
  const fell = S.gfx?.fellBack; /* (#672: the render core died on the last start and the game fell back to Classic) */
  const why = fell && P?.renderer === 'new' ? `the render core died during pass ${P.tag}: ${String(fell.message || '').slice(0, 160)}${fell.layer ? ` (layer ${fell.layer})` : ''}`
    : st.phase === 'fly' ? `the game stopped during pass ${P?.tag} (closed, crashed or put to sleep)` : Date.now() - (st.updated || 0) > STALE_MS ? 'the run was left unfinished' : !P ? 'no pass to run' : S.gfx.renderer !== P.renderer ? `pass ${P.tag} wanted ${P.renderer}, the game started ${S.gfx.renderer}` : null;
  if (why) { if (P && !st.passes[P.tag]) st.passes[P.tag] = { renderer: P.renderer, error: why }; abort(st, why); return null; }
  st.phase = 'fly'; note(st, `${P.tag} start ${new Date().toISOString()}`); save(st);
  const ctx = (live = new Guard(api, P));
  const stop = (how = 'the Stop button') => { const s = load(); if (s && !s.done) { note(s, `${P.tag} stopped by hand (${how})`); if (ctx.watch) s.diag = ctx.watch.diagnose(`stopped from ${how}`); abort(s, `stopped from ${how}`); } };
  ctx.stop = stop; ctx.install();
  showBanner(`${NAME(st)}: pass ${st.i + 1} of ${PLAN.length} (${P.renderer === 'new' ? 'New' : 'Classic'}): starting`, () => stop());
  /* (in the background: the numbers are spoilt and the app may be killed. The settings go back at once; back in front,
     a restart: the results in the hangar) */
  const hide = () => { const s = load(); if (!s || s.id !== st.id) return;
    if (document.hidden) { if (!s.done && s.phase === 'fly') { note(s, `${P.tag} hidden`); if (ctx.watch) s.diag = ctx.watch.diagnose('the game went into the background'); restore(s); s.done = true; s.aborted = 'the game went into the background'; s.phase = 'done'; save(s); ctx.dead = true; } }
    else if (s.done && s.aborted) { document.removeEventListener('visibilitychange', hide); location.reload(); } };
  document.addEventListener('visibilitychange', hide);
  let res;
  try {
    res = await Promise.race([runPass(api, st, P, ctx), ctx.failed, sleep(PASS_MS).then(() => { throw new Error(`pass ${P.tag} took over ${PASS_MS / 60e3} minutes`); })]);
  } catch (e) {
    const s = load(); if (!s || s.done) return null; const msg = String(e?.message || e);
    s.passes[P.tag] = { renderer: P.renderer, error: msg }; note(s, `${P.tag} failed: ${e?.diag ? msg : e?.stack || e}`);
    s.diag = e?.diag || ctx.watch?.diagnose(msg) || { why: msg, errors: ctx.errs.slice() };
    console.error('renderer comparison:', e); abort(s, `pass ${P.tag} failed: ${msg}`); return null;
  }
  ctx.uninstall();
  document.removeEventListener('visibilitychange', hide);
  const s = load(); if (!s || s.done || s.id !== st.id) return null; /* (stopped meanwhile) */
  s.passes[P.tag] = res; note(s, `${P.tag} done`);
  if (s.i + 1 < PLAN.length) { s.i++; s.phase = 'load'; writePass(s); save(s); }
  else { s.phase = 'done'; s.done = true; s.finished = new Date().toISOString(); s.summary = s.kind === 'diag' ? null : summarise(s); restore(s); save(s); }
  showBanner(`${NAME(s)}: restarting…`, stop);
  setTimeout(() => location.reload(), 400);
  return res;
}

// ---------- one pass ----------
async function runPass(api, st, P, ctx) {
  const S = window.__sky, t00 = performance.now(), isNew = S.gfx.renderer === 'new', out = { renderer: S.gfx.renderer, tag: P.tag };
  const PLAN = planOf(st), diagRun = st.kind === 'diag', DG = diagRun ? await import('./gfxDiag.js') : null;
  const setText = (t) => { if (banner && !ctx.dead) banner.querySelector('#gfxcmp-t').textContent = `${NAME(st)}: pass ${st.i + 1} of ${PLAN.length} (${isNew ? 'New' : 'Classic'}): ${t}`; };
  const alive = () => { if (ctx.dead) throw new Error('stopped'); };
  while (!(S.hangar && S.presets?.length && !document.getElementById('splash') && api.state() === 'hangar')) { alive(); if (performance.now() - t00 > HANGAR_MS) throw new Error(`the hangar did not come up in ${HANGAR_MS / 1000} s`); await sleep(100); }
  const specs = await fetchSpecs(); if (!specs) throw new Error('no parity layer specs (tools/test/parity_specs.py)');
  // the New layers' ids: the registry (Classic loads it only here, to read the ids)
  let ids = [];
  if (isNew) { await S.gfx.core.ready; if (!S.gfx.core.loop) throw new Error('the render core did not start: ' + S.gfx.core.failed); S.gfx.core.loop.gfx.framePolicy(); /* (G1: the core's default policy, its own fences at depth 2) */ }
  { const L = await import('./gfx/layers.js'); await import('./gfx/layers/index.js'); ids = L.layerDefs().filter((d) => d.views.includes('flight')).map((d) => d.id); }
  out.layers = ids;
  if (DG && isNew) DG.trackOrders(S.gfx.core.loop.gfx); /* (the diagnostic's draw-order experiments: every drawable's order from now on, before the flight's layers are made) */
  const up = isNew ? new S.diag.constructor(S.gfx.core.gl).up : S.diag.up; /* (uploads: the Diag counts the game's context; in New the core's, counted the same way by a Diag made on it) */
  // a stock plane (the first preset that is a plane), the player's vehicle saved in st.orig
  const plane = S.presets.find((d) => { try { const a = S.analyze(d); return !a.car && !a.boat && !a.heli && !a.rocket && !a.bike; } catch { return false; } }) || S.presets[0];
  S.hangar.load(plane); out.vehicle = plane.name;
  ctx.closeDialogs(); /* (what's new, or any other: none over the run's flight) */
  setText('loading New York');
  const tGo = performance.now(); S.startFlight(CFG);
  let F = null; while (!(F = S.F)) { alive(); if (performance.now() - tGo > LOAD_MS) throw new Error(`no flight ${LOAD_MS / 1000} s after its start`); await frames(); }
  const route = makeRoute(F.world); out.route = route.info;
  const fly = { mode: 'hold', t0: 0, T: route.T, seg: null, pace: null, holdT: DG ? DG.A_T : 0 }; /* (the diagnostic: held at its first pose from the start) */
  const ac = F.ac, step0 = ac.step;
  const W = (ctx.watch = new Watch(S, api, ctx, st, P, F, ac, route, fly, setText, out));
  ac.damage = () => {}; /* (the run's flights only: this aircraft) */
  ac.step = function (dt, env) { W.steps++; step0.call(this, dt, env); pose(ac, route, fly.mode === 'run' ? Math.min(route.T, F.t - fly.t0) : fly.holdT || 0, fly.mode !== 'run'); }; /* (holdT: the diagnostic's poses) */
  W.wrapped = ac.step; W.start(tGo);
  pose(ac, route, fly.holdT, true);
  let M = null, R = null;
  try {
    R = isNew ? null : await restrictClassic(F, ids, specs);
    // wait for the loading screen to go
    while (S.F === F && F.warm) { alive(); await frames(); }
    if (S.F !== F) throw new Error('the flight ended while loading');
    const tReady = performance.now(); F.perfRec = null; F.steadyAt = null; /* (no flight_perf windows: the run's own windows use the Diag and the Pacer) */
    out.start = { start_to_flying_ms: Math.round(tReady - tGo), load_to_flying_ms: Math.round(tReady), boot_to_start_ms: Math.round(tGo - t00) };
    // the hooks: every drawn frame's numbers (main.js frame() calls these round its frame)
    M = new Meter(S, isNew, up); M.install(); W.meter = M;
    // warm-up: held at the route's start; the parity layers' per-pose preparation (both modes, as parity.py)
    W.phase = 'warm'; setText('warming up'); M.warm = new Warm(S, isNew);
    /* (the preps on a paused flight, as parity.py runs them: the city's settles only once nothing moves; the Watch
       leaves this pause alone, PREP_MS bounds each prep) */
    W.prepPause = true; F.paused = true;
    let prep; try { prep = diagRun ? { ms: 0, by: {}, long: [], skipped: ['all: the diagnostic'] } : await runPreps(specs, ids, (id, i, n) => { W.prep = id; setText(`warming up: preparing ${i} of ${n}`); }); } finally { W.prep = null; F.paused = false; W.prepPause = false; }
    alive();
    if (prep.long.length) note(st, `${P.tag} preps let go after ${PREP_MS / 1000} s: ${prep.long.join(', ')}`);
    setText('warming up'); const t0 = performance.now(); while (performance.now() - t0 < WARM_S * 1000) { alive(); await frames(); }
    out.warm = M.warm.take(); out.warm.prep_ms = prep.ms; out.warm.preps = prep.by; out.warm.prep_long = prep.long; out.warm.prep_skipped = prep.skipped; M.warm = null;
    if (R) { R.learn(); out.restrict = R.info; }
    /* (the comparison: held at the route's start until the city has finished loading, so every pass flies the loaded
       city: HOLD below) */
    if (!diagRun) { W.phase = 'city'; out.hold = await cityHold(S, F, alive, setText); note(st, `${P.tag} city hold: ${out.hold.state} after ${out.hold.s} s`); }
    const player = api.paceMode(), segs = diagRun ? [] : player === 'off' ? [['P', 'off']] : [['P', player], ['O', 'off']];
    out.seg = {};
    if (DG) { S.pacer.mode = 'off'; try { out.diag = await DG.experiments({ S, F, route, fly, W, ctx, R, isNew, up, setText, alive, ids }); } finally { S.pacer.mode = player; } }
    for (const [k, mode] of segs) {
      if (k !== 'P') { fly.mode = 'hold'; W.phase = 'hold'; setText('back to the start'); const t1 = performance.now(); while (performance.now() - t1 < REHOLD_S * 1000) { alive(); await frames(); } }
      S.pacer.mode = mode; fly.seg = k; fly.pace = mode; setText(`flying the route 0 of ${Math.round(route.T)} s (pacing ${mode})`);
      await frames(); alive(); fly.t0 = F.t; fly.mode = 'run'; W.segin();
      M.begin(k, mode, route, () => Math.min(route.T, F.t - fly.t0));
      while (S.F === F && F.t - fly.t0 < route.T) { alive(); await frames(); }
      if (S.F !== F) throw new Error('the flight ended mid-route');
      out.seg[k] = M.end(); fly.mode = 'hold'; W.segout();
    }
    S.pacer.mode = player;
  } finally { M?.uninstall(); R?.stop(); W.stop(); }
  if (R) out.restrict = R.info;
  out.pauses = W.pauses; out.dialogs = W.dialogs;
  out.device = device(S, isNew); out.battery = await battery(); out.ms = Math.round(performance.now() - t00); out.ended = Date.now();
  return out;
}

// ---------- the comparison's city hold (G1, #642) ----------
// The frame-time step ~45-75 s into a flight is the city finishing loading, not the device (src/gfx/STATUS.md, "Shaded
// fragments at the diagnostics' poses, and the step"): the tall groups beyond 2 km of the start are built after the
// flight starts and their area is drawn by the far city's flat boxes until then. Each pass is held at the route's start
// until gfxDiag.js cityLoaded says the city is in and stays so for HOLD.confirm s, or HOLD.max s (then it goes on,
// state 'loading', timed_out). The hold's own frames: ms per drawn frame in windows of HOLD.win s (New: frames the core
// drew, stats.rendered; Classic: every frame), each with the state it was in, so the step is seen in every pass. The
// route then records, per leg, whether the city was loaded through it and what was still queued (Seg below: the route
// moves away from the start, and the low tiles and skyline blocks stream with the camera).
const HOLD = { max: 150, confirm: 2, win: 3 };
async function cityHold(S, F, alive, setText) {
  const isNew = S.gfx.renderer === 'new', t0 = performance.now(), wins = [];
  const out = { state: 'loading', loaded_at_s: null, limit_s: HOLD.max, s: 0, at_start: cityLoaded(F), windows: wins };
  let since = null, w0 = t0, drawn = 0, chk = 0;
  for (;;) {
    alive(); if (S.F !== F) throw new Error('the flight ended in the city hold');
    await frames(); if (!isNew || S.gfx.core.stats?.rendered !== 0) drawn++;
    const now = performance.now(), el = (now - t0) / 1000;
    if (now - chk < 250) continue; /* (the city's state 4 times a second: cityLoaded walks the skyline's blocks) */
    chk = now; const c = cityLoaded(F);
    if (now - w0 >= HOLD.win * 1000) { wins.push([r1(el), drawn ? r1((now - w0) / drawn) : null, c.loaded ? 1 : 0, c.tall_q]); w0 = now; drawn = 0; }
    setText(`warming up: the city ${c.loaded ? 'loaded' : 'loading'} (${Math.round(el)} s, ${c.tall_q ?? '–'} tall groups to go)`);
    if (!c.loaded) since = null; else if (since == null) since = el; else if (el - since >= HOLD.confirm) { out.state = 'loaded'; break; }
    if (el >= HOLD.max) { out.timed_out = true; break; }
  }
  out.loaded_at_s = since == null ? null : r1(since); out.at_end = cityLoaded(F); out.s = Math.round((performance.now() - t0) / 1000);
  return out;
}

// the parity layers' prep (both modes), each awaited in turn, PREP_MS at most each (one that runs long is let go on
// in the background, and named), SKIP_PREP's not run: ms in all and each one's
async function runPreps(specs, ids, onPrep) {
  const t0 = performance.now(), by = {}, long = [], skipped = [], todo = ids.filter((id) => specs.layers?.[id]?.prep);
  for (const [i, id] of todo.entries()) {
    if (SKIP_PREP[id]) { skipped.push(id); continue; }
    onPrep?.(id, i + 1, todo.length);
    const t = performance.now(); let late = false, off = false;
    /* (its frames and timers its own: let go at the limit, none of it runs on into the route) */
    const raf = (f) => (off ? 0 : requestAnimationFrame((x) => { if (!off) f(x); })), later = (f, ms, ...a) => (off ? 0 : setTimeout(() => { if (!off) f(...a); }, ms));
    try { await Promise.race([(0, eval)(`(requestAnimationFrame, setTimeout) => ${specs.layers[id].prep.replace(/__S/g, 'window.__sky')}`)(raf, later), sleep(PREP_MS).then(() => { late = true; })]); } catch (e) { console.warn('renderer comparison: prep', id, e); }
    off = true; by[id] = Math.round(performance.now() - t); if (late) long.push(id);
    if (live?.dead) break;
  }
  return { ms: Math.round(performance.now() - t0), by, long, skipped };
}

// ---------- the pass's own flight ----------
// Guard (from this load's start to the pass's end): the back button and Escape are Stop, the game's pause keys (P, F8:
// a bug report) do nothing, dialogs are closed, the page's console errors kept (the last few, for a diagnosis);
// failed: a promise a watchdog rejects (resume races the pass with it)
class Guard {
  constructor(api, P) {
    this.api = api; this.P = P; this.dead = false; this.errs = []; this.watch = null; this.stop = () => {};
    this.failed = new Promise((_, rej) => { this.fail = (why, diag) => { if (this.dead) return; const e = new Error(why); e.diag = diag; rej(e); }; });
    this.failed.catch(() => {});
  }
  err(t) { this.errs.push(String(t).slice(0, 240)); if (this.errs.length > 6) this.errs.shift(); }
  install() {
    const me = this, ce = console.error;
    console.error = function (...a) { me.err(a.map((x) => (x?.message ? x.message : String(x))).join(' ')); return ce.apply(this, a); };
    const onErr = (e) => this.err('error: ' + (e.message || e.error?.message || e.type)), onRej = (e) => this.err('rejection: ' + (e.reason?.message || e.reason));
    addEventListener('error', onErr); addEventListener('unhandledrejection', onRej);
    const back0 = window.skywrightBack; window.skywrightBack = () => this.stop('the back button');
    const keys = (e) => { if (!window.__sky?.F) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.stop('the Escape key'); }
      else if (e.key === 'p' || e.key === 'P' || e.key === 'F8') { e.preventDefault(); e.stopImmediatePropagation(); } };
    addEventListener('keydown', keys, true);
    this.undo = () => { console.error = ce; removeEventListener('error', onErr); removeEventListener('unhandledrejection', onRej); window.skywrightBack = back0; removeEventListener('keydown', keys, true); };
  }
  uninstall() { this.undo?.(); this.undo = null; }
  modals() { return [...document.querySelectorAll('#modal-root .modal')].map((m) => (m.querySelector('h2,h3')?.textContent || m.textContent || '').trim().slice(0, 40)); }
  // the game's dialogs closed (the pause menu, Settings, Help, a bug report, what's new): their titles
  closeDialogs() {
    const r = document.getElementById('modal-root'); if (!r || !r.children.length) return null;
    const t = this.modals(); r.innerHTML = ''; r.style.display = 'none'; return t;
  }
}
// Watch (the pass's flight, from its start): counts the wrapped step's calls, the drawn frames and the rAFs; every
// 250 ms (a timer: nothing in the game's frames) undoes a pause the page being hidden did not cause, closes a dialog,
// moves the banner on, writes the heartbeat, and fails the pass when the game's clock has stopped for STALL_S s, a
// segment has taken OVER x the route's length, the loading screen LOAD_MS, or the flight or its aircraft was replaced
class Watch {
  constructor(S, api, ctx, st, P, F, ac, route, fly, setText, out) {
    Object.assign(this, { S, api, ctx, st, P, F, ac, route, fly, setText, out });
    this.steps = 0; this.frames = 0; this.raf = 0; this.pauses = 0; this.dialogs = []; this.phase = 'load'; this.prep = null; this.wrapped = null;
    this.sec = { steps: 0, frames: 0, raf: 0 }; this.secAt = null; this.s0 = this.f0 = this.r0 = 0;
  }
  start(tGo) {
    const D = this.S.diag, fd0 = D.frameDone, me = this; this.tGo = tGo;
    D.frameDone = function (fs) { me.frames++; return fd0.call(this, fs); }; this.undoD = () => { if (D.frameDone !== fd0) D.frameDone = fd0; };
    this.on = true; const tick = () => { if (!this.on) return; this.raf++; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    const now = performance.now(); this.secAt = this.beatAt = this.progAt = this.prevTick = this.stepAt = now; this.lastT = null; this.lastSteps = 0;
    this.timer = setInterval(() => { try { this.tick(); } catch (e) { console.warn('renderer comparison: watch', e); } }, 250);
  }
  stop() { this.on = false; clearInterval(this.timer); this.undoD?.(); }
  segin() { this.phase = 'route ' + this.fly.seg; this.segAt = performance.now(); }
  segout() { this.phase = 'hold'; this.segAt = null; }
  routeT() { const F = this.F, f = this.fly; return f.mode === 'run' ? Math.max(0, Math.min(this.route.T, (F.t || 0) - f.t0)) : null; }
  tick() {
    const S = this.S, F = this.F, ctx = this.ctx, now = performance.now();
    if (ctx.dead) { this.stop(); return; }
    if (now - this.secAt >= 1000) { this.sec = { steps: this.steps - this.s0, frames: this.frames - this.f0, raf: this.raf - this.r0, ms: Math.round(now - this.secAt) }; this.s0 = this.steps; this.f0 = this.frames; this.r0 = this.raf; this.secAt = now;
      const sg = this.meter?.seg; if (sg && this.fly.mode === 'run' && !F.warm) sg.citySample(cityLoaded(F), this.routeT()); } /* (the city's state on the route, once a second: per leg, Seg) */
    const blocked = now - this.prevTick > 1000; this.prevTick = now; /* (the main thread held (a prep's long loop): not a stall of the clock) */
    if (document.hidden) { this.progAt = now; return; } /* (hidden: resume's handler stops the run) */
    /* (New: the render core died (gfx/mode.js core.dead, #672: the game then restarts into Classic): a failed pass, its
       reason, never a restart taken for progress) */
    const dead = S.gfx?.core?.dead; if (dead) return ctx.fail(`the render core died: ${String(dead.message || dead).slice(0, 160)}${dead.tag ? ` (layer ${dead.tag})` : ''}`, this.diagnose('core dead'));
    if (S.F !== F || F.ac !== this.ac) return ctx.fail(S.F !== F ? 'the flight ended or was replaced' : "the flight's aircraft was replaced", this.diagnose('replaced'));
    if (this.prepPause) { this.progAt = this.stepAt = now; this.lastSteps = this.steps; ctx.closeDialogs(); }
    else if (!F.warm) {
      if (F.paused) { this.pauses++; const m = ctx.closeDialogs(); F.paused = false; F.reporting = false;
        note2(this.st, `${this.P.tag} ${this.where()}: the flight was paused${m?.length ? ` (${m.join(', ')} open)` : ''}: resumed`);
        if (this.pauses > PAUSES_MAX) return ctx.fail(`something kept pausing the flight (${this.pauses} times)`, this.diagnose('pauses')); }
      else { const m = ctx.closeDialogs(); if (m) { this.dialogs.push(...m); note2(this.st, `${this.P.tag} ${this.where()}: closed a dialog: ${m.join(', ')}`); } }
    }
    // progress: the game's clock (the route's time is the clock since the segment began)
    if (F.warm) { this.progAt = now; if (now - this.tGo > LOAD_MS) return ctx.fail(`the loading screen was still up after ${LOAD_MS / 1000} s`, this.diagnose('load')); }
    else if (F.t !== this.lastT || blocked) { this.lastT = F.t; this.progAt = now; }
    else if (now - this.progAt > STALL_S * 1000) return ctx.fail(`the flight stood still: its clock did not move for ${STALL_S} s (${this.where()})`, this.diagnose('stall'));
    /* (the route is the wrapped step's: it must be the one called, every frame the clock moves) */
    if (this.steps !== this.lastSteps || F.warm || blocked) { this.lastSteps = this.steps; this.stepAt = now; }
    else if (this.ac.step !== this.wrapped) return ctx.fail("the aircraft's step was replaced: the route no longer flies it", this.diagnose('step'));
    else if (now - this.stepAt > STALL_S * 1000) return ctx.fail(`the route's step was not called for ${STALL_S} s (${this.where()})`, this.diagnose('step'));
    if (this.segAt != null && now - this.segAt > OVER * this.route.T * 1000) return ctx.fail(`route ${this.fly.seg} took over ${OVER}x its ${Math.round(this.route.T)} s`, this.diagnose('slow'));
    const rt = this.routeT();
    if (rt != null) this.setText(`flying the route ${Math.floor(rt)} of ${Math.round(this.route.T)} s (pacing ${this.fly.pace})`);
    else if (F.warm) this.setText(`loading New York (${Math.round((now - this.tGo) / 1000)} s)`);
    if (now - this.beatAt >= BEAT_S * 1000) { this.beatAt = now; this.beat(); }
  }
  where() { const rt = this.routeT(); return rt != null ? `route ${this.fly.seg} at ${r1(rt)} s` : this.phase + (this.prep ? ` (prep ${this.prep})` : ''); }
  beat() {
    const F = this.F, a = F.ac, rt = this.routeT(), s = load(); if (!s || s.id !== this.st.id || s.done) return;
    const line = `${this.P.tag} ${this.phase}${this.prep ? ':' + this.prep : ''} ${Math.round((performance.now() - this.tGo) / 1000)}s r${rt == null ? '-' : r1(rt)}/${r1(this.route.T)} t${r1(F.t || 0)} x${Math.round(a.x.x)},${Math.round(a.x.y)},${Math.round(a.x.z)} v${Math.round(a.v.length())} p${F.paused ? 1 : 0}${F.warm ? ' w' : ''} ${this.sec.frames}fps ${this.sec.steps}st`;
    (s.beat ||= []).push(line); if (s.beat.length > BEATS) s.beat.splice(0, s.beat.length - BEATS); save(s);
  }
  // what the flight was doing: the pass's diagnosis (in the record, the event and the results screen)
  diagnose(why) {
    const S = this.S, F = this.F, sf = S.F, c = this.sec;
    const r = { why, at: this.where(), wall_s: r1((performance.now() - this.tGo) / 1000), state: this.api.state(), paused: !!F.paused, warm: !!F.warm, warm_pending: !!F.warm?.pending, hidden: document.hidden,
      on_foot: !!F.onFoot, kind: F.kind, vehicle: this.out.vehicle, same_flight: sf === F, same_aircraft: (sf || F).ac === this.ac, step_wrapped: this.ac.step === this.wrapped,
      steps_1s: c.steps, frames_1s: c.frames, raf_1s: c.raf, steps: this.steps, frames: this.frames, game_t: r2(F.t || 0), route_t: r2(this.routeT()), time_scale: r2(F.timeScale), slowmo: r2(F.slowmo),
      fly_mode: this.fly.mode, pacing: S.pacer?.mode, pauses: this.pauses, modals: this.ctx.modals(), loading: !!document.getElementById('loading')?.classList.contains('show'),
      pos: [Math.round(this.ac.x.x), Math.round(this.ac.x.y), Math.round(this.ac.x.z)], speed: r1(this.ac.v.length()), errors: this.ctx.errs.slice() };
    return r;
  }
}
const note2 = (st, line) => { const s = load(); if (!s || s.id !== st.id || s.done) return; note(s, line); save(s); };

// ---------- Classic restricted to New's layers (see the top) ----------
export async function restrictClassic(F, ids, specs) {
  const S = window.__sky, T3 = S.THREE, SP = specs.layers || {}, want = new Set(ids), keep = new Set(ids);
  const allParts = Object.entries(SP).filter(([id, v]) => v.owner && want.has(id)).map(([id, v]) => ({ id, owner: v.owner, keep: (0, eval)(v.keep) }));
  let parts = allParts;
  for (const p of parts) keep.add(p.owner);
  /* (the diagnostic: layers hidden for one experiment, hide(set), and back, hide(null): the owners this hid shown again,
     the children it took off the camera's layers given their masks back) */
  let gone = null; const hidO = new Set(), offM = new Map();
  const regroup = () => { want.clear(); keep.clear(); for (const id of ids) if (!gone?.has(id)) { want.add(id); keep.add(id); } parts = allParts.filter((p) => want.has(p.id)); for (const p of parts) keep.add(p.owner); };
  const info = { owners: [], hidden: [], parts: parts.map((p) => p.id), stand_ins: [], befores: [], learnt: 0, runs: 0, ms: 0, max_ms: 0 };
  for (const id of ids) {
    const v = SP[id]; if (!v) continue;
    if (v.before) { try { await (0, eval)(v.before.replace(/__S/g, 'window.__sky')); info.befores.push(id); } catch (e) { console.warn('renderer comparison: before', id, e); } }
    if (v.classic_side) { try { const o = (await import(new URL('../' + v.classic_side, import.meta.url).href)).classic(T3, F); if (o) { F.scene.add(o); info.stand_ins.push(id); } } catch (e) { console.warn('renderer comparison: stand-in', id, e); } }
  }
  /* (the road traffic's group, Classic's owner of traffic.cars and traffic.signals: unnamed in the game, named
     'traffic.vehicles' by their prep (tools/test/parity_layers/traffic.py), which the diagnostic does not run: without
     the name it was 'misc_Group', hidden, and the diagnostic's Classic drew no cars) */
  const vg = F.traffic?.vehicles?.group; if (vg && !vg.name) vg.name = 'traffic.vehicles';
  const { ownerLabels } = await import('./gpuBench.js');
  const stems = new Map(); /* owner key -> Set of name stems a prep took off the camera's layers */
  const stem = (n) => String(n || '').replace(/\d+/g, '#');
  /* (the owners' names: ownerLabels walks F's and the World's properties, ~20 ms on a Mac, so only when a top-level
     object appears that has no name yet) */
  const names = new WeakMap();
  const owners = () => {
    const top = [...F.scene.children.filter((o) => o !== F.world.group), ...F.world.group.children].filter((o) => !o.isLight && !o.isCamera);
    if (top.some((o) => !names.has(o))) { const lab = ownerLabels([[F.world, 'world.'], [F, 'F.']]); info.labels = (info.labels || 0) + 1; for (const o of top) names.set(o, (lab.get(o) || o.name || 'misc_' + o.type).replace(/\s+/g, '_').slice(0, 40)); }
    return top.map((o) => [o, names.get(o)]); };
  const off = (x) => x.traverse((y) => y.layers.set(30));
  const OBJS = Object.entries(SP).filter(([id, v]) => v.objects && ids.includes(id)).map(([id, v]) => [id, (0, eval)(v.objects)]);
  const topOf = (o) => { let p = o; while (p.parent && p.parent !== F.scene && p.parent !== F.world.group) p = p.parent; return p; };
  const apply = () => {
    if (S.F !== F) return; const t0 = performance.now(); const hidden = new Set(), seen = new Set();
    for (const [o, k] of owners()) {
      seen.add(k);
      if (!keep.has(k)) { if (o.visible) { o.visible = false; if (gone) hidO.add(o); } hidden.add(k); continue; }
      /* (several parts of one owner shown: a child kept if any of them keeps it, as parity.py) */
      const wp = want.has(k) ? [] : parts.filter((p) => p.owner === k);
      if (wp.length) for (const c of o.children) if (c.layers.mask !== 1 << 30 && !wp.some((p) => p.keep(c, F))) { if (gone) c.traverse((y) => { if (!offM.has(y)) offM.set(y, y.layers.mask); }); off(c); }
      const sm = stems.get(k); if (sm?.size) o.traverse((x) => { if (x !== o && x.layers.mask !== 1 << 30 && sm.has(stem(x.name))) off(x); });
    }
    /* (a layer drawn from objects of several owners (parity_layers 'objects', as parity.py: world.water also draws the
       shore, world.shoreWater, the layout's water and the lakes; world.layout.group the chunks in the layout's cliff
       group): wanted, its objects are drawn whatever their owner (an owner not shown otherwise is shown with only them);
       not wanted (a diagnostic's hidden family), taken off the camera's layers where their owner is shown. Before
       #642's budget count this was missing: New drew the shore's ~90k triangles and its pixels, Classic not) */
    const only = new Map();
    for (const [id, fn] of OBJS) {
      let list = []; try { list = (fn(F) || []).filter(Boolean); } catch (e) { console.warn('renderer comparison: objects', id, e); }
      for (const x of list) { const k = topOf(x);
        if (!want.has(id)) { if (k.visible) { if (gone) x.traverse((y) => { if (!offM.has(y)) offM.set(y, y.layers.mask); }); off(x); } continue; }
        if (!keep.has(names.get(k) ?? '')) { let s = only.get(k); if (!s) only.set(k, (s = new Set())); x.traverse((y) => s.add(y)); } }
    }
    for (const [k, s] of only) { k.visible = true; hidden.delete(names.get(k)); k.traverse((y) => { if (y !== k && !s.has(y) && y.layers.mask !== 1 << 30) y.layers.set(30); }); }
    const ms = performance.now() - t0; info.runs++; info.ms += ms; info.max_ms = Math.max(info.max_ms, ms);
    info.owners = [...seen]; info.hidden = [...hidden];
  };
  apply();
  const timer = setInterval(apply, 500);
  // what the warm-up's preps took off the camera's layers: learnt by name, so what streams in later goes the same way
  const before = new Set(); for (const [o, k] of owners()) if (keep.has(k)) o.traverse((x) => { if (x.layers.mask === 1 << 30) before.add(x); });
  return {
    info,
    hide(set) { gone = set?.size ? new Set(set) : null; if (!gone) { for (const o of hidO) o.visible = true; for (const [y, m] of offM) y.layers.mask = m; hidO.clear(); offM.clear(); } regroup(); apply(); },
    learn() { for (const [o, k] of owners()) { if (!keep.has(k)) continue; o.traverse((x) => { if (x !== o && x.layers.mask === 1 << 30 && !before.has(x) && x.name) { let s = stems.get(k); if (!s) stems.set(k, (s = new Set())); s.add(stem(x.name)); } }); }
      info.learnt = [...stems.values()].reduce((n, s) => n + s.size, 0); info.stems = Object.fromEntries([...stems].map(([k, s]) => [k, [...s].slice(0, 12)])); apply(); },
    stop() { clearInterval(timer); info.ms = Math.round(info.ms); info.max_ms = r1(info.max_ms); },
  };
}

// ---------- the route ----------
// Midtown, lat/lon (approximate, snapped to the road data): Sixth Avenue at 42nd and at Central Park South (59th),
// Seventh Avenue at 42nd
const LL = { a1: [40.7549, -73.9840], b1: [40.7654, -73.9764], a2: [40.7563, -73.9868] };
const V = 55, LOW = 35, HIGH = 150, INTO_PARK = 150, G = 9.81;
export function makeRoute(w) {
  const meta = w.real?.meta; if (!meta) throw new Error('no real-world data for the route');
  const P = (k) => toLocal(meta, LL[k][0], LL[k][1]);
  const a1 = P('a1'), b1 = P('b1'), a2 = P('a2'); let d = [b1[0] - a1[0], b1[1] - a1[1]]; { const l = Math.hypot(...d); d = [d[0] / l, d[1] / l]; }
  let roads = []; try { roads = w.real.roadList().roads.filter((r) => r.cls <= 1); } catch { roads = []; }
  const snap = (p) => { let best = null;
    for (const r of roads) for (let i = 0; i + 1 < r.pts.length; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1], ex = bx - ax, ez = bz - az, L = Math.hypot(ex, ez); if (L < 1) continue;
      const c = (ex * d[0] + ez * d[1]) / L; if (Math.abs(c) < Math.cos(0.2)) continue;
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * ex + (p[1] - az) * ez) / (L * L))), qx = ax + ex * t, qz = az + ez * t, dist = Math.hypot(p[0] - qx, p[1] - qz);
      if (dist < 90 && (!best || dist < best.dist)) best = { x: qx, z: qz, dist, e: c > 0 ? [ex / L, ez / L] : [-ex / L, -ez / L] };
    }
    return best; };
  const s1 = snap(a1), s2 = snap(a2);
  const e = s1 && s2 ? (() => { const x = s1.e[0] + s2.e[0], z = s1.e[1] + s2.e[1], l = Math.hypot(x, z); return [x / l, z / l]; })() : d;
  const n = [-e[1], e[0]], p1 = s1 ? [s1.x, s1.z] : a1, q2 = s2 ? [s2.x, s2.z] : a2;
  const s = (q2[0] - p1[0]) * n[0] + (q2[1] - p1[1]) * n[1], Rr = Math.abs(s) / 2;
  const U = (b1[0] - p1[0]) * e[0] + (b1[1] - p1[1]) * e[1] + INTO_PARK, Lturn = Math.PI * Rr, Ltot = 2 * U + Lturn, T = Ltot / V;
  const sg = Math.sign(s) || 1, h0 = w.heightAt(p1[0], p1[1]);
  // (u, v) along / across the avenues, the tangent (tu, tv), height above the ground, at distance l along the route
  const at = (l) => {
    if (l <= U) return { u: l, v: 0, tu: 1, tv: 0, h: LOW + (HIGH - LOW) * smooth(l / 600) };
    if (l <= U + Lturn) { const th = (l - U) / Rr; return { u: U + Rr * Math.sin(th), v: s / 2 - (s / 2) * Math.cos(th), tu: Math.cos(th), tv: sg * Math.sin(th), h: HIGH }; }
    const l2 = l - U - Lturn; return { u: U - l2, v: s, tu: -1, tv: 0, h: HIGH - (HIGH - LOW) * smooth(l2 / 500) };
  };
  const bank0 = Math.min(1.05, Math.atan((V * V) / (G * Math.max(40, Rr))));
  const where = (t) => {
    const l = Math.max(0, Math.min(Ltot, t * V)), A = at(l), x = p1[0] + A.u * e[0] + A.v * n[0], z = p1[1] + A.u * e[1] + A.v * n[1];
    const y = (w.heightAt(x, z) ?? h0) + A.h, dx = A.tu * e[0] + A.tv * n[0], dz = A.tu * e[1] + A.tv * n[1];
    const B = at(Math.min(Ltot, l + 5)), Bx = p1[0] + B.u * e[0] + B.v * n[0], Bz = p1[1] + B.u * e[1] + B.v * n[1], By = (w.heightAt(Bx, Bz) ?? h0) + B.h;
    const climb = Math.max(-0.5, Math.min(0.5, (By - y) / 5));
    const inTurn = smooth((l - U + 40) / 80) * smooth((U + Lturn + 40 - l) / 80);
    return { x, y, z, dx, dz, climb, bank: bank0 * inTurn };
  };
  // (the turn's way round: yaw rising = a left turn = the right wing up, a positive roll about the nose's -z)
  const yaw = (q) => Math.atan2(-q.dx, -q.dz), qa = where((U + Lturn / 4) / V), qb = where((U + Lturn / 2) / V);
  let dy = yaw(qb) - yaw(qa); dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI; const rollSign = dy > 0 ? 1 : -1;
  const info = { start: [Math.round(p1[0]), Math.round(p1[1])], dir: [r2(e[0]), r2(e[1])], spacing_m: Math.round(s), into_park_m: INTO_PARK, leg_m: Math.round(U), turn_r_m: Math.round(Rr), length_m: Math.round(Ltot), seconds: r1(T),
    snapped: [!!s1, !!s2], snap_m: [s1 ? r1(s1.dist) : null, s2 ? r1(s2.dist) : null], speed_ms: V, low_m: LOW, high_m: HIGH };
  /* (the legs, route s: up Sixth Avenue, the turn over the park, down Seventh) */
  const legs = [['up', 0, U / V], ['turn', U / V, (U + Lturn) / V], ['down', (U + Lturn) / V, T]];
  info.legs = legs.map(([k, a, b]) => [k, r1(a), r1(b)]);
  return { T, where, yaw, rollSign, info, legs };
}
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
export function pose(ac, route, t, still) {
  const q = route.where(t);
  _e.set(Math.atan(q.climb), route.yaw(q), q.bank * route.rollSign, 'YXZ');
  ac.x.set(q.x, q.y, q.z); ac.q.setFromEuler(_e);
  if (still) ac.v.set(0, 0, 0); else ac.v.set(q.dx * V, q.climb * V, q.dz * V);
  ac.w?.set?.(0, 0, 0); ac.onGround = false; ac.syncVisual?.();
}

// ---------- measuring ----------
// warm-up: the intervals over LONG_MS (stalls), and first shader uses (Classic: three's programs, shaderTiming.js;
// New: GL programs the core linked)
class Warm {
  constructor(S, isNew) { this.S = S; this.isNew = isNew; this.n = 0; this.stalls = 0; this.stallMs = 0; this.max = 0; this.sum = 0; this.sh0 = { n: SHADERS.n, ms: SHADERS.ms }; this.p0 = isNew ? S.gfx.core.stats?.programs ?? 0 : null; }
  add(dt) { this.n++; this.sum += dt; if (dt > this.max) this.max = dt; if (dt > LONG_MS) { this.stalls++; this.stallMs += dt; } }
  take() { const cs = this.S.gfx.core.stats; return { frames: this.n, seconds: r1(this.sum / 1000), stalls: this.stalls, stall_ms: Math.round(this.stallMs), max_ms: Math.round(this.max), shader_uses: this.isNew ? null : SHADERS.n - this.sh0.n, shader_ms: this.isNew ? null : Math.round(SHADERS.ms - this.sh0.ms), programs_linked: this.isNew ? (cs?.programs ?? 0) - this.p0 : null }; }
}
// the segments: per drawn frame, from the frame's own figures (main.js fstat via Diag.frameDone, frameBudget.js FB,
// the core's stats) and the Diag's and Pacer's windows (flight_perf's instruments)
class Meter {
  constructor(S, isNew, up) { this.S = S; this.isNew = isNew; this.up = up; this.seg = null; this.warm = null; this.prevNow = null; this.prev = null; this.lay = 0; this.n = 0; }
  install() {
    const S = this.S, D = S.diag, me = this, fb0 = D.frameBegin, fd0 = D.frameDone;
    this.undo = [];
    D.frameBegin = function (now) { me.onBegin(now); return fb0.call(this, now); }; this.undo.push(() => { D.frameBegin = fb0; });
    D.frameDone = function (fs) { const r = fd0.call(this, fs); me.onDone(fs); return r; }; this.undo.push(() => { D.frameDone = fd0; });
    if (this.isNew) { const L = S.gfx.core.layers, lf = L.frame; L.frame = function (...a) { const t = performance.now(); try { return lf.apply(this, a); } finally { me.lay = performance.now() - t; } }; this.undo.push(() => { L.frame = lf; }); }
  }
  uninstall() { for (const u of this.undo || []) u(); this.undo = []; }
  flying() { const F = this.S.F; return !!F && !F.warm && !F.paused && !document.hidden; }
  onBegin(now) {
    const dt = this.prevNow == null ? null : now - this.prevNow; this.prevNow = now; this.curNow = now;
    if (dt == null || dt > 1000 || !this.flying()) { this.prev = null; if (this.seg) this.seg.lastDrawn = null; return; }
    if (this.warm) this.warm.add(dt);
    const g = this.seg; if (g && this.prev) g.interval(dt, this.prev);
  }
  onDone(fs) {
    const g = this.seg; if (!g || !this.flying()) { this.prev = null; return; }
    const sb = FB.frame?.sub || {}, cs = this.isNew ? this.S.gfx.core.stats : null, upB = this.up.b, upN = this.up.n;
    const r = { js: fs.js, rd: fs.rd, step: (sb['f.step'] || 0) + (sb['f.world'] || 0) + (sb['f.traffic'] || 0), prep: sb['f.prep'] || 0, st: fs.st || 0, calls: fs.calls, tris: fs.tris,
      lay: this.isNew ? this.lay : null, cpu: cs?.cpuMs, app: cs?.applyMs, ren: cs?.renderMs, lat: cs?.gpuLatencyMs, pend: cs?.gpuPending, rendered: cs?.rendered,
      upKb: (upB - (this.upB ?? upB)) / 1024, upN: upN - (this.upN ?? upN), sh: SHADERS.n - (this.shN ?? SHADERS.n), prog: cs ? (cs.programs ?? 0) - (this.progN ?? cs.programs ?? 0) : 0,
      fb: FB.frame?.by, sub: sb, t: g.clock() };
    this.upB = upB; this.upN = upN; this.shN = SHADERS.n; this.progN = cs?.programs ?? 0;
    g.frame(r, this.S); this.prev = r;
    /* (drawn frames, G1: New's page frames the core skipped are no picture; a drawn frame's interval runs from the drawn
       frame before it. Classic draws every frame) */
    if (!this.isNew || cs?.rendered !== 0) { if (g.lastDrawn != null && this.curNow - g.lastDrawn < 1000) { g.ddt.push(this.curNow - g.lastDrawn); g.legDrawn(r.t, this.curNow - g.lastDrawn); } g.lastDrawn = this.curNow; }
    // (New: the after-culling counts one frame in 30, the core's own test: off again the next frame, it costs per drawable)
    if (this.isNew) { const gx = this.S.gfx.core.loop?.gfx; if (this.n % 30 === 0) gx?.statsConfig({ culled: true }); else if (this.n % 30 === 1) { if (cs && cs.visible >= 0) { g.vis.push(cs.visible); g.vtris.push(cs.visibleTriangles); } gx?.statsConfig({ culled: false }); } }
    this.n++;
  }
  begin(k, mode, route, clock) {
    const S = this.S; S.diag.start(); S.pacer.start();
    this.seg = new Seg(k, mode, route, clock, this.isNew, S, this.up); this.prev = null; this.upB = this.up.b; this.upN = this.up.n; this.shN = SHADERS.n;
  }
  end() { const g = this.seg; this.seg = null; const D = { ...this.S.diag.finish(), ...this.S.pacer.finish() }; return g.take(D); }
}
class Seg {
  constructor(k, mode, route, clock, isNew, S, up) {
    Object.assign(this, { k, mode, route, clock, isNew, S, up0: { n: up.n, b: up.b }, up, t0: performance.now() });
    this.dt = []; this.js = []; this.rd = []; this.step = []; this.prep = []; this.st = []; this.calls = []; this.tris = []; this.lay = []; this.cpu = []; this.app = []; this.ren = []; this.lat = []; this.pend = [];
    this.ddt = []; this.lastDrawn = null; this.vis = []; this.vtris = []; this.top = []; this.marks = []; this.next = 0; this.res = []; this.notRendered = 0; this.dev = 0; this.ground = []; this.city = [];
    this.skip0 = isNew ? S.gfx.core.stats?.skipped ?? 0 : null;
    this.legs = (route.legs || []).map(([k, a, b]) => ({ k, a, b, ddt: [], n: 0, loaded: 0, tall_q: 0, low_q: 0, sky_pend: 0, later: 0, first: null, last: null }));
  }
  leg(t) { const L = this.legs; for (let i = L.length - 1; i >= 0; i--) if (t >= L[i].a) return L[i]; return L[0] || null; }
  legDrawn(t, d) { this.leg(t)?.ddt.push(d); }
  /* (the city's state at route time t: gfxDiag.js cityLoaded, sampled once a second by the Watch's timer, outside the frames) */
  citySample(c, t) {
    const L = t == null ? null : this.leg(t); if (!L) return;
    L.n++; if (c.loaded) L.loaded++; L.tall_q = Math.max(L.tall_q, c.tall_q || 0); L.low_q = Math.max(L.low_q, c.low_q || 0); L.sky_pend = Math.max(L.sky_pend, c.sky_pend || 0); L.later = Math.max(L.later, c.later || 0);
    const s = { t: r1(t), loaded: c.loaded ? 1 : 0, tall_q: c.tall_q, low_q: c.low_q, sky_pend: c.sky_pend }; if (!L.first) L.first = s; L.last = s;
  }
  legsOut() {
    const o = {};
    for (const L of this.legs) { const sum = L.ddt.reduce((a, b) => a + b, 0);
      o[L.k] = { s: [r1(L.a), r1(L.b)], drawn: L.ddt.length, ms_per_drawn: L.ddt.length ? r1(sum / L.ddt.length) : null, ddt_p50: r1(pct(L.ddt, 0.5)), ddt_p90: r1(pct(L.ddt, 0.9)),
        samples: L.n, loaded_frac: L.n ? r2(L.loaded / L.n) : null, state: !L.n ? null : L.loaded === L.n ? 'loaded' : 'loading', tall_q_max: L.tall_q, low_q_max: L.low_q, sky_pend_max: L.sky_pend, later_max: L.later, first: L.first, last: L.last }; }
    return o;
  }
  frame(r, S) {
    this.js.push(r.js); this.rd.push(r.rd); this.step.push(r.step); this.prep.push(r.prep); this.st.push(r.st); this.calls.push(r.calls); this.tris.push(r.tris); this.res.push(S.perf.scale);
    if (this.isNew) { this.lay.push(r.lay); this.cpu.push(r.cpu); this.app.push(r.app); this.ren.push(r.ren); if (r.lat >= 0) this.lat.push(r.lat); this.pend.push(r.pend); if (r.rendered === 0) this.notRendered++;
      const cs = S.gfx.core.stats; if (cs?.layerDraws) { this.ground.push(cs.layerDraws[4]); this.city.push(cs.layerDraws[5]); } }
    // the route's marks: where the aircraft was at each MARK_S s of route time (taken back to the mark along its velocity)
    const ac = S.F.ac, t = r.t;
    { const q = this.route.where(t); this.dev = Math.max(this.dev, Math.hypot(ac.x.x - q.x, ac.x.y - q.y, ac.x.z - q.z)); }
    while (t >= this.next * MARK_S && this.next * MARK_S <= this.route.T + 1e-6) {
      const m = this.next * MARK_S, b = t - m, cam = S.rig.cam.position;
      this.marks.push({ t: m, at: [r2(ac.x.x - ac.v.x * b), r2(ac.x.y - ac.v.y * b), r2(ac.x.z - ac.v.z * b)], cam: [r1(cam.x), r1(cam.y), r1(cam.z)], frame_t: r2(t) }); this.next++;
    }
  }
  interval(dt, r) {
    this.dt.push(dt);
    const T = this.top; if (T.length < 8 || dt > T[T.length - 1].ms) {
      const sub = Object.entries(r.sub || {}).filter((e) => e[1] >= 1).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k}:${Math.round(v)}`).join('|') || null;
      const fb = Object.entries(r.fb || {}).filter((e) => e[1] >= 1).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k}:${Math.round(v)}`).join('|') || null;
      T.push({ t: r1(r.t), ms: r1(dt), js: r1(r.js), rd: r1(r.rd), step: r1(r.step), stream: r1(r.st), sub, fb, up_kb: Math.round(r.upKb), up_n: r.upN, sh: this.isNew ? undefined : r.sh, prog: this.isNew ? r.prog : undefined, core_ms: this.isNew ? r1(r.cpu) : undefined, lay: this.isNew ? r1(r.lay) : undefined });
      T.sort((a, b) => b.ms - a.ms); if (T.length > 8) T.length = 8;
    }
  }
  take(D) {
    const p = (a, q) => r1(pct(a, q)), secs = (performance.now() - this.t0) / 1000, Tv = D.vsync_ms || null;
    const over = (k) => (Tv ? this.dt.filter((d) => d > (k + 0.5) * Tv).length : null);
    const cs = this.S.gfx.core.stats, legs = this.legsOut(), ls = Object.values(legs), n = ls.reduce((a, l) => a + l.samples, 0);
    const flat = Object.fromEntries(Object.entries(legs).flatMap(([k, l]) => [[`leg_${k}_ms`, l.ms_per_drawn], [`leg_${k}_loaded`, l.loaded_frac]]));
    return {
      legs, ...flat, city_loaded: n ? r2(ls.reduce((a, l) => a + (l.loaded_frac || 0) * l.samples, 0) / n) : null, city_state: !n ? null : ls.every((l) => !l.samples || l.state === 'loaded') ? 'loaded' : 'loading',
      pace: this.mode, seconds: r1(secs), frames: this.dt.length, route_s: r1(this.route.T),
      dt_p50: p(this.dt, 0.5), dt_p90: p(this.dt, 0.9), dt_p99: p(this.dt, 0.99), dt_max: r1(this.dt.length ? Math.max(...this.dt) : null), fps: r1(this.dt.length / Math.max(1e-3, this.dt.reduce((a, b) => a + b, 0) / 1000)),
      drawn_fps: r1(this.ddt.length / Math.max(1e-3, this.ddt.reduce((a, b) => a + b, 0) / 1000)), drawn: this.ddt.length, ddt_p50: p(this.ddt, 0.5), ddt_p90: p(this.ddt, 0.9), ddt_max: r1(this.ddt.length ? Math.max(...this.ddt) : null),
      vsync_ms: Tv, over2: over(2), over3: over(3), over5: over(5), vs: [D.vs_1, D.vs_2, D.vs_3, D.vs_4, D.vs_5p],
      js_p50: p(this.js, 0.5), js_p90: p(this.js, 0.9), step_p50: p(this.step, 0.5), step_p90: p(this.step, 0.9), prep_p50: p(this.prep, 0.5), stream_p50: p(this.st, 0.5),
      render_p50: p(this.rd, 0.5), render_p90: p(this.rd, 0.9),
      layers_p50: this.isNew ? p(this.lay, 0.5) : null, layers_p90: this.isNew ? p(this.lay, 0.9) : null,
      core_p50: this.isNew ? p(this.cpu, 0.5) : null, core_apply_p50: this.isNew ? p(this.app, 0.5) : null, core_apply_p90: this.isNew ? p(this.app, 0.9) : null, core_render_p50: this.isNew ? p(this.ren, 0.5) : null, core_render_p90: this.isNew ? p(this.ren, 0.9) : null,
      idle_p50: D.idle_p50, idle_p90: D.idle_p90, tail_p50: D.tail_p50, pre_p50: D.pre_p50,
      gpu_lat_p50: this.isNew ? p(this.lat, 0.5) : D.gpu_lat_p50, gpu_lat_p90: this.isNew ? p(this.lat, 0.9) : null, gpu_lat_max: this.isNew ? r1(this.lat.length ? Math.max(...this.lat) : null) : D.gpu_lat_max, gpu_lat_n: this.isNew ? this.lat.length : D.gpu_lat_n,
      gpu_pending_max: this.isNew ? (this.pend.length ? Math.max(...this.pend) : null) : null, skipped: this.isNew ? (cs?.skipped ?? 0) - this.skip0 : null, not_rendered: this.isNew ? this.notRendered : null,
      gpu_p50: D.gpu_p50 ?? null, ip_p50: D.ip_p50 ?? null, fif: [D.fif_0, D.fif_1, D.fif_2, D.fif_3p], pace_skip_h: D.pace_skip_h, pace_skip_q: D.pace_skip_q,
      draws_p50: pct(this.calls, 0.5), tris_k_p50: Math.round((pct(this.tris, 0.5) || 0) / 1000), visible_p50: this.vis.length ? pct(this.vis, 0.5) : null, vis_tris_k_p50: this.vtris.length ? Math.round(pct(this.vtris, 0.5) / 1000) : null, ground_draws_p50: this.ground.length ? pct(this.ground, 0.5) : null, city_draws_p50: this.city.length ? pct(this.city, 0.5) : null,
      up_per_s: r1((this.up.n - this.up0.n) / secs), up_mb_per_s: r2((this.up.b - this.up0.b) / 1048576 / secs),
      worker_util: D.worker_util ?? null, worker_busy_ms: D.worker_busy_ms ?? null, worker_ms_by: D.worker_ms_by ?? null, threads: D.threads ?? null, gc_n: D.gc_n ?? null, hitch_n: D.hitch_n ?? null,
      res_min: r2(Math.min(...this.res)), res_max: r2(Math.max(...this.res)),
      longest: this.top, hitches: D.hitches || null, marks: this.marks, route_dev_m: r2(this.dev), diag_err: D.diag_err || null,
    };
  }
}
function device(S, isNew) {
  let gpu = null; try { const gl = isNew ? S.gfx.core.gl : S.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); gpu = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch { gpu = null; }
  const c = document.getElementById('c') || document.querySelector('canvas'), st = S.settings;
  return { gpu, canvas: c ? [c.width, c.height] : null, dpr: r2(devicePixelRatio), screen: [screen.width, screen.height], ua: navigator.userAgent.slice(0, 200), cores: navigator.hardwareConcurrency || null, memory_gb: navigator.deviceMemory || null,
    resolution: String(st.resolution), smooth_edges: st.smoothEdges !== false, pacing: String(st.pacing), threads: String(st.threads), far_city: st.farCity !== false, version: VERSION, commit: COMMIT, device_id: S.analytics?.id || null };
}

// ---------- the results ----------
// the rows of the table: [label, field, how to read N against the Classics]
const ROWS = [
  ['Drawn frames per second', 'drawn_fps'], ['Drawn-frame interval p50 (ms)', 'ddt_p50'], ['Drawn-frame interval p90', 'ddt_p90'], ['Drawn-frame interval max', 'ddt_max'],
  ['Page frames per second', 'fps'], ['Page-frame interval p50 (ms)', 'dt_p50'], ['Page-frame interval p90', 'dt_p90'], ['Page-frame interval p99', 'dt_p99'], ['Page-frame interval max', 'dt_max'],
  ['Intervals over 2 refreshes', 'over2'], ['Intervals over 3 refreshes', 'over3'], ['Intervals over 5 refreshes', 'over5'],
  ['Main-thread JS per frame p50', 'js_p50'], ['Main-thread JS per frame p90', 'js_p90'], ['  game step p50', 'step_p50'], ['  streaming p50', 'stream_p50'],
  ['  render call p50', 'render_p50'], ['  render call p90', 'render_p90'], ['  layer updates p50 (New)', 'layers_p50'], ['  core packet p50 (New)', 'core_apply_p50'], ['  Filament render p50 (New)', 'core_render_p50'],
  ['Idle per frame p50', 'idle_p50'], ['GPU backlog p50 (fence ms)', 'gpu_lat_p50'], ['GPU backlog max', 'gpu_lat_max'], ['Core skipped frames', 'skipped'],
  ['Draws p50', 'draws_p50'], ['Visible draws p50 (New)', 'visible_p50'], ['Triangles p50 (k; New: every shown drawable, before culling)', 'tris_k_p50'], ['Visible triangles p50 (k, New; Classic: the row above)', 'vis_tris_k_p50'], ['Uploads per second', 'up_per_s'], ['Upload MB per second', 'up_mb_per_s'],
  ['Worker busy (%)', 'worker_util'], ['Resolution scale (min)', 'res_min'], ['Frames', 'frames'],
  ['City loaded (share of the route)', 'city_loaded'], ['Leg up: ms per drawn frame', 'leg_up_ms'], ['  city loaded (share)', 'leg_up_loaded'], ['Leg turn: ms per drawn frame', 'leg_turn_ms'], ['  city loaded (share)', 'leg_turn_loaded'],
  ['Leg down: ms per drawn frame', 'leg_down_ms'], ['  city loaded (share)', 'leg_down_loaded'],
];
const WARM_ROWS = [['City hold: state (s)', (p) => (p.hold ? `${p.hold.state}${p.hold.timed_out ? ' (time limit)' : ''} (${p.hold.s})` : null)], ['Start to flying (s)', (p) => r1(p.start?.start_to_flying_ms / 1000)], ['Warm-up stalls (>50 ms)', (p) => p.warm?.stalls], ['Warm-up stall total (ms)', (p) => p.warm?.stall_ms], ['Warm-up longest (ms)', (p) => p.warm?.max_ms],
  ['Shader first uses / programs', (p) => p.warm?.shader_uses ?? p.warm?.programs_linked]];
function summarise(st) {
  const P = st.passes, segs = [...new Set(Object.values(P).flatMap((p) => Object.keys(p.seg || {})))], cmp = {};
  for (const k of segs) {
    cmp[k] = {};
    for (const [, f] of ROWS) { const a = P.C1?.seg?.[k]?.[f], n = P.N?.seg?.[k]?.[f], b = P.C2?.seg?.[k]?.[f]; const cm = [a, b].filter(Number.isFinite); const c = cm.length ? cm.reduce((x, y) => x + y, 0) / cm.length : null;
      cmp[k][f] = { C1: a ?? null, N: n ?? null, C2: b ?? null, ratio: Number.isFinite(n) && c ? r2(n / c) : null }; }
  }
  // the route the same in every pass: the largest distance between passes' positions at the same mark
  let pathDev = 0, marks = 0;
  for (const k of segs) { const ms = Object.values(P).map((p) => p.seg?.[k]?.marks).filter(Boolean); if (ms.length < 2) continue;
    for (let i = 0; i < ms[0].length; i++) for (const m of ms.slice(1)) { const a = ms[0][i]?.at, b = m[i]?.at; if (!a || !b) continue; marks++; pathDev = Math.max(pathDev, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); } }
  return { compare: cmp, path_dev_m: r2(pathDev), path_marks: marks };
}
// the event and the record a local run saves: everything but the warm-up's raw arrays (there are none) and the log
export function result(st) {
  const P = {}; for (const [k, p] of Object.entries(st.passes || {})) P[k] = p;
  return { v: 1, kind: st.kind || 'compare', id: st.id, started: st.started, finished: st.finished || null, aborted: st.aborted || null, restored: !!st.restored, order: planOf(st).map((p) => p.tag), pace_player: st.pace, battery_start: st.battery0, summary: st.kind === 'diag' ? null : st.summary || summarise(st), passes: P, log: st.log,
    diag: st.diag || null, beat: st.aborted ? st.beat || [] : null };
}
async function finished(api, st) {
  const S = window.__sky, R = result(st);
  if (!st.sent) {
    st.sent = S.analytics?.on ? 'sent' : 'not sent (analytics off here: a local or automated page, or Settings > Privacy)';
    if (S.analytics?.on) { try { S.analytics.capture(st.kind === 'diag' ? 'gfx_diag' : 'gfx_compare', R); S.analytics.flush(); } catch (e) { st.sent = 'failed: ' + e.message; } }
    save(st);
  }
  banner?.remove(); banner = null; shield?.remove(); shield = null;
  if (st.kind === 'diag') {
    let html; try { html = (await import('./gfxDiag.js')).resultsHtml(R, esc); } catch (e) { html = `<p>results: ${esc(e.message)}</p>`; }
    const d = panel(`<h2 style="margin:0 0 6px">${st.aborted ? 'Renderer diagnostics: STOPPED' : 'Renderer diagnostics: DONE'}</h2>
      ${st.aborted ? `<p style="color:#f9b">${esc(st.aborted)}. Your settings are back as they were${st.restored ? '' : ' (not yet: restart the game)'}.</p>` : '<p>Your settings and vehicle are back as they were.</p>'}
      <p style="opacity:.8;font-size:12px">results ${st.sent} · run ${st.id} · ${VERSION} ${COMMIT}</p>
      ${st.diag ? `<pre style="white-space:pre-wrap;font-size:12px;opacity:.9">${esc(Object.entries(st.diag).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n'))}</pre>` : ''}
      ${html}${btn('gfxcmp-close', 'Close', true)}`);
    d.querySelector('#gfxcmp-close').onclick = () => { d.remove(); ls.set(KEY, null); };
    return R;
  }
  const segs = Object.keys(R.summary.compare || {}), f = (v) => (v == null ? '–' : typeof v === 'number' ? String(v) : String(v));
  const passes = R.passes, cell = 'style="padding:3px 8px;text-align:right;border-bottom:1px solid #334"', head = 'style="padding:3px 8px;text-align:right;border-bottom:1px solid #667"';
  const table = (k) => `<h3 style="margin:14px 0 4px">${k === 'P' ? `With your frame pacing (${passes.C1?.seg?.P?.pace ?? st.pace})` : 'Frame pacing Off'}</h3><table style="border-collapse:collapse;width:100%;font-size:13px"><tr><th style="text-align:left">${''}</th><th ${head}>C1</th><th ${head}>N</th><th ${head}>C2</th><th ${head}>N / mean C</th></tr>` +
    ROWS.map(([l, fld]) => { const c = R.summary.compare[k][fld]; if (c.C1 == null && c.N == null && c.C2 == null) return ''; return `<tr><td style="padding:3px 8px;white-space:pre;border-bottom:1px solid #334">${l}</td><td ${cell}>${f(c.C1)}</td><td ${cell}>${f(c.N)}</td><td ${cell}>${f(c.C2)}</td><td ${cell}>${c.ratio == null ? '–' : '×' + c.ratio}</td></tr>`; }).join('') + '</table>';
  const warm = `<h3 style="margin:14px 0 4px">Start (left out of the tables above)</h3><table style="border-collapse:collapse;width:100%;font-size:13px">` + WARM_ROWS.map(([l, g]) => `<tr><td style="padding:3px 8px;border-bottom:1px solid #334">${l}</td>${['C1', 'N', 'C2'].map((t) => `<td ${cell}>${passes[t] ? f(g(passes[t])) : '–'}</td>`).join('')}<td ${cell}></td></tr>`).join('') + '</table>';
  const dev = passes.N?.device || passes.C1?.device || {};
  const d = panel(`<h2 style="margin:0 0 6px">${st.aborted ? 'Renderer comparison: STOPPED' : 'Renderer comparison: DONE'}</h2>
    ${st.aborted ? `<p style="color:#f9b">${st.aborted}. Your settings are back as they were${st.restored ? '' : ' (not yet: restart the game)'}.</p>` : '<p>Your settings and vehicle are back as they were.</p>'}
    <p style="opacity:.8;font-size:12px">${f(dev.gpu)} · canvas ${dev.canvas ? dev.canvas.join('×') : '–'} · refresh ${passes.C1?.seg?.P?.vsync_ms ? r1(1000 / passes.C1.seg.P.vsync_ms) + ' Hz' : '–'} · battery ${st.battery0 ? st.battery0.pct + '%' + (st.battery0.charging ? ' charging' : '') : '–'} → ${passes.C2?.battery ? Math.round(passes.C2.battery.level * 100) + '%' : '–'} · route ${passes.C1?.route?.seconds ?? '–'} s, same in every pass to ${R.summary.path_dev_m ?? '–'} m · results ${st.sent}</p>
    ${st.diag ? `<h3 style="margin:14px 0 4px">What the flight was doing</h3><pre style="white-space:pre-wrap;font-size:12px;opacity:.9">${esc(Object.entries(st.diag).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n'))}${st.beat?.length ? '\n\nlast heartbeats:\n' + esc(st.beat.slice(-6).join('\n')) : ''}</pre>` : ''}
    ${segs.map(table).join('')}${warm}
    <p style="opacity:.7;font-size:12px">Run ${st.id} · ${VERSION} ${COMMIT}</p>${btn('gfxcmp-close', 'Close', true)}`);
  d.querySelector('#gfxcmp-close').onclick = () => { d.remove(); ls.set(KEY, null); };
  return R;
}
