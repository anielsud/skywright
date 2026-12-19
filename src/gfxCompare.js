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
//             then held there 8 s once the loading screen has gone: the warm-up, reported apart (start-to-flying,
//             stalls, first shader uses; the per-pose preparation of the parity layers runs in it, both modes).
//             Then the route is flown twice: with the player's frame pacing (P) and, unless that is Off already,
//             with pacing Off (O), so the frame time is not hidden behind the 30 fps pacer. Then the next pass's
//             renderer, restart. After the last: the player's settings back, restart, results.
//   watchdog  a start that finds a pass marked as flying (the page died, the app was closed, the tablet slept), a
//             record left more than 3 minutes, or the wrong renderer, puts the player's settings back at once and
//             shows what was measured. The run never leaves the game in New mode unless the player had chosen it.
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

const KEY = 'skywright.gfxCompare', SETTINGS = 'skywright.settings', SAVED = ['skywright.settings', 'skywright.current', 'skywright.flight'];
const PLAN = [{ tag: 'C1', renderer: 'classic' }, { tag: 'N', renderer: 'new' }, { tag: 'C2', renderer: 'classic' }];
const STALE_MS = 3 * 60e3, PASS_MS = 7 * 60e3, WARM_S = 8, REHOLD_S = 4, MARK_S = 5, LONG_MS = 50, MIN_BATTERY = 0.2;
const CFG = { location: 'nyc', online: false, mode: 'free', start: 'air', time: 12, weather: 'clear', moon: 'real' };
export const MINUTES = 8; // (about: three starts and 2 x 63 s of flying each, at the tablet's start times)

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
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// ---------- the record ----------
export function active() { return !!ls.get(KEY); }
function restore(st) {
  for (const k of SAVED) ls.set(k, st.orig?.[k] ?? null);
  st.restored = true;
}
function writePass(st) {
  const P = PLAN[st.i]; let s = {}; try { s = JSON.parse(st.orig[SETTINGS] || '{}') || {}; } catch { s = {}; }
  s.renderer = P.renderer; s.quality = 'low'; s.v = Math.max(3, s.v || 0); /* (main.js moves a record without v onto Auto) */
  ls.set(SETTINGS, JSON.stringify(s));
}
const origRenderer = (st) => { try { return JSON.parse(st.orig[SETTINGS] || '{}')?.renderer === 'new' ? 'new' : 'classic'; } catch { return 'classic'; } };
// stop: the player's settings back now; restart only if this load runs another renderer than theirs
function abort(st, why, S) {
  st.done = true; st.aborted = why; st.phase = 'done'; restore(st); save(st);
  if (S.gfx.renderer !== origRenderer(st)) { setTimeout(() => location.reload(), 300); return true; }
  return false;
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
  if (api.state() !== 'hangar') { api.hint('Start the renderer comparison from the hangar'); return 'not in the hangar'; }
  const specs = await fetchSpecs();
  if (!specs) { info('The comparison needs tools/test/parity_layers/specs.json (the deploy makes it; locally: python3 tools/test/parity_specs.py).'); return 'no specs'; }
  const bat = await battery();
  if (bat && bat.level < MIN_BATTERY && !bat.charging) { info(`The battery is at ${Math.round(bat.level * 100)}%. A nearly flat battery slows the tablet down and spoils the numbers: plug in the charger (or charge it above ${MIN_BATTERY * 100}%) and try again.`); return 'battery'; }
  const go = opts.yes || await new Promise((res) => {
    const d = panel(`<h2 style="margin:0 0 8px">Renderer comparison</h2><p>Flies the same one-minute route over Midtown New York at Low quality, three times: Classic, New, Classic. The game restarts before each one. It takes about ${MINUTES} minutes; please don't touch the screen while it runs.</p><p>Your settings, vehicle and flight choices are put back at the end, even if it is stopped or the app is closed.</p><p style="opacity:.8">Battery: ${bat ? Math.round(bat.level * 100) + '%' + (bat.charging ? ', charging' : '') : 'unknown'}.</p>${btn('gfxcmp-go', 'Start', true)}${btn('gfxcmp-no', 'Cancel')}`);
    d.querySelector('#gfxcmp-go').onclick = () => { d.remove(); res(true); }; d.querySelector('#gfxcmp-no').onclick = () => { d.remove(); res(false); };
  });
  if (!go) return 'cancelled';
  const st = { v: 1, id: 'g' + Date.now().toString(36), started: new Date().toISOString(), orig: Object.fromEntries(SAVED.map((k) => [k, ls.get(k)])), i: 0, phase: 'load', passes: {}, log: [],
    pace: api.paceMode(), battery0: bat ? { pct: Math.round(bat.level * 100), charging: bat.charging } : null, auto: !!opts.yes };
  writePass(st); save(st);
  api.hint('Restarting for the renderer comparison…'); setTimeout(() => location.reload(), 600);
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
  const P = PLAN[st.i];
  const why = st.phase === 'fly' ? `the game stopped during pass ${P?.tag} (closed, crashed or put to sleep)` : Date.now() - (st.updated || 0) > STALE_MS ? 'the run was left unfinished' : !P ? 'no pass to run' : S.gfx.renderer !== P.renderer ? `pass ${P.tag} wanted ${P.renderer}, the game started ${S.gfx.renderer}` : null;
  if (why) { if (!abort(st, why, S)) return finished(api, st); return null; }
  st.phase = 'fly'; st.log.push(`${P.tag} start ${new Date().toISOString()}`); save(st);
  const stop = () => { const s = load(); if (s && !s.done) { s.log.push(`${P.tag} stopped by hand`); if (!abort(s, 'stopped from the Stop button', S)) finished(api, s); } };
  showBanner(`Renderer comparison: pass ${st.i + 1} of ${PLAN.length} (${P.renderer === 'new' ? 'New' : 'Classic'}): starting`, stop);
  /* (in the background: the numbers are spoilt and the app may be killed. The settings go back at once; back in front,
     a restart if this load runs another renderer than the player's, else the results) */
  const hide = () => { const s = load(); if (!s || s.id !== st.id) return;
    if (document.hidden) { if (!s.done && s.phase === 'fly') { s.log.push(`${P.tag} hidden`); restore(s); s.done = true; s.aborted = 'the game went into the background'; s.phase = 'done'; save(s); } }
    else if (s.done && s.aborted) { document.removeEventListener('visibilitychange', hide); if (S.gfx.renderer !== origRenderer(s)) location.reload(); else finished(api, s); } };
  document.addEventListener('visibilitychange', hide);
  let res;
  try {
    res = await Promise.race([runPass(api, st, P), sleep(PASS_MS).then(() => { throw new Error(`pass ${P.tag} took over ${PASS_MS / 60e3} minutes`); })]);
  } catch (e) {
    const s = load(); if (!s || s.done) return null; s.passes[P.tag] = { renderer: P.renderer, error: String(e?.message || e) }; s.log.push(`${P.tag} failed: ${e?.stack || e}`.slice(0, 400));
    console.error('renderer comparison:', e); if (!abort(s, `pass ${P.tag} failed: ${String(e?.message || e)}`, S)) finished(api, s); return null;
  }
  document.removeEventListener('visibilitychange', hide);
  const s = load(); if (!s || s.done || s.id !== st.id) return null; /* (stopped meanwhile) */
  s.passes[P.tag] = res; s.log.push(`${P.tag} done`);
  if (s.i + 1 < PLAN.length) { s.i++; s.phase = 'load'; writePass(s); save(s); }
  else { s.phase = 'done'; s.done = true; s.finished = new Date().toISOString(); s.summary = summarise(s); restore(s); save(s); }
  showBanner('Renderer comparison: restarting…', stop);
  setTimeout(() => location.reload(), 400);
  return res;
}

// ---------- one pass ----------
async function runPass(api, st, P) {
  const S = window.__sky, t00 = performance.now(), isNew = S.gfx.renderer === 'new', out = { renderer: S.gfx.renderer, tag: P.tag };
  const setText = (t) => banner && (banner.querySelector('#gfxcmp-t').textContent = `Renderer comparison: pass ${st.i + 1} of ${PLAN.length} (${isNew ? 'New' : 'Classic'}): ${t}`);
  while (!(S.hangar && S.presets?.length && !document.getElementById('splash') && api.state() === 'hangar')) await sleep(100);
  const specs = await fetchSpecs(); if (!specs) throw new Error('no parity layer specs (tools/test/parity_specs.py)');
  // the New layers' ids: the registry (Classic loads it only here, to read the ids)
  let ids = [];
  if (isNew) { await S.gfx.core.ready; if (!S.gfx.core.loop) throw new Error('the render core did not start: ' + S.gfx.core.failed); }
  { const L = await import('./gfx/layers.js'); await import('./gfx/layers/index.js'); ids = L.layerDefs().filter((d) => d.views.includes('flight')).map((d) => d.id); }
  out.layers = ids;
  const up = isNew ? new S.diag.constructor(S.gfx.core.gl).up : S.diag.up; /* (uploads: the Diag counts the game's context; in New the core's, counted the same way by a Diag made on it) */
  // a stock plane (the first preset that is a plane), the player's vehicle saved in st.orig
  const plane = S.presets.find((d) => { try { const a = S.analyze(d); return !a.car && !a.boat && !a.heli && !a.rocket && !a.bike; } catch { return false; } }) || S.presets[0];
  S.hangar.load(plane); out.vehicle = plane.name;
  setText('loading New York');
  const tGo = performance.now(); S.startFlight(CFG);
  let F = null; while (!(F = S.F)) await frames();
  const route = makeRoute(F.world); out.route = route.info;
  const fly = { mode: 'hold', t0: 0, T: route.T };
  const ac = F.ac, step0 = ac.step;
  ac.damage = () => {}; /* (the run's flights only: this aircraft) */
  ac.step = function (dt, env) { step0.call(this, dt, env); pose(ac, route, fly.mode === 'run' ? Math.min(route.T, F.t - fly.t0) : 0, fly.mode !== 'run'); };
  pose(ac, route, 0, true);
  const R = isNew ? null : await restrictClassic(F, ids, specs);
  // wait for the loading screen to go
  while (S.F === F && F.warm) await frames();
  if (S.F !== F) throw new Error('the flight ended while loading');
  const tReady = performance.now(); F.perfRec = null; F.steadyAt = null; /* (no flight_perf windows: the run's own windows use the Diag and the Pacer) */
  out.start = { start_to_flying_ms: Math.round(tReady - tGo), load_to_flying_ms: Math.round(tReady), boot_to_start_ms: Math.round(tGo - t00) };
  // the hooks: every drawn frame's numbers (main.js frame() calls these round its frame)
  const M = new Meter(S, isNew, up); M.install();
  try {
    // warm-up: held at the route's start; the parity layers' per-pose preparation (both modes, as parity.py)
    setText('warming up'); M.warm = new Warm(S, isNew);
    const prep = runPreps(specs, ids); const t0 = performance.now();
    const prepMs = await prep; while (performance.now() - t0 < WARM_S * 1000) await frames();
    out.warm = M.warm.take(); out.warm.prep_ms = prepMs; M.warm = null;
    if (R) { R.learn(); out.restrict = R.info; }
    const player = api.paceMode(), segs = player === 'off' ? [['P', 'off']] : [['P', player], ['O', 'off']];
    out.seg = {};
    for (const [k, mode] of segs) {
      if (k !== 'P') { fly.mode = 'hold'; setText('back to the start'); const t1 = performance.now(); while (performance.now() - t1 < REHOLD_S * 1000) await frames(); }
      S.pacer.mode = mode; setText(`flying the route (pacing ${mode})`);
      await frames(); fly.t0 = F.t; fly.mode = 'run';
      M.begin(k, mode, route, () => Math.min(route.T, F.t - fly.t0));
      while (S.F === F && F.t - fly.t0 < route.T) await frames();
      if (S.F !== F) throw new Error('the flight ended mid-route');
      out.seg[k] = M.end(); fly.mode = 'hold';
    }
    S.pacer.mode = player;
  } finally { M.uninstall(); R?.stop(); }
  if (R) out.restrict = R.info;
  out.device = device(S, isNew); out.battery = await battery(); out.ms = Math.round(performance.now() - t00);
  return out;
}

// the parity layers' prep (both modes), each awaited in turn, 20 s at most each: ms in all
async function runPreps(specs, ids) {
  const t0 = performance.now();
  for (const id of ids) {
    const p = specs.layers?.[id]?.prep; if (!p) continue;
    try { await Promise.race([(0, eval)(p.replace(/__S/g, 'window.__sky')), sleep(20000)]); } catch (e) { console.warn('renderer comparison: prep', id, e); }
  }
  return Math.round(performance.now() - t0);
}

// ---------- Classic restricted to New's layers (see the top) ----------
async function restrictClassic(F, ids, specs) {
  const S = window.__sky, T3 = S.THREE, SP = specs.layers || {}, want = new Set(ids), keep = new Set(ids);
  const parts = Object.entries(SP).filter(([id, v]) => v.owner && want.has(id)).map(([id, v]) => ({ id, owner: v.owner, keep: (0, eval)(v.keep) }));
  for (const p of parts) keep.add(p.owner);
  const info = { owners: [], hidden: [], parts: parts.map((p) => p.id), stand_ins: [], befores: [], learnt: 0, runs: 0, ms: 0, max_ms: 0 };
  for (const id of ids) {
    const v = SP[id]; if (!v) continue;
    if (v.before) { try { await (0, eval)(v.before.replace(/__S/g, 'window.__sky')); info.befores.push(id); } catch (e) { console.warn('renderer comparison: before', id, e); } }
    if (v.classic_side) { try { const o = (await import(new URL('../' + v.classic_side, import.meta.url).href)).classic(T3, F); if (o) { F.scene.add(o); info.stand_ins.push(id); } } catch (e) { console.warn('renderer comparison: stand-in', id, e); } }
  }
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
  const apply = () => {
    if (S.F !== F) return; const t0 = performance.now(); const hidden = new Set(), seen = new Set();
    for (const [o, k] of owners()) {
      seen.add(k);
      if (!keep.has(k)) { if (o.visible) o.visible = false; hidden.add(k); continue; }
      /* (several parts of one owner shown: a child kept if any of them keeps it, as parity.py) */
      const wp = want.has(k) ? [] : parts.filter((p) => p.owner === k);
      if (wp.length) for (const c of o.children) if (c.layers.mask !== 1 << 30 && !wp.some((p) => p.keep(c, F))) off(c);
      const sm = stems.get(k); if (sm?.size) o.traverse((x) => { if (x !== o && x.layers.mask !== 1 << 30 && sm.has(stem(x.name))) off(x); });
    }
    const ms = performance.now() - t0; info.runs++; info.ms += ms; info.max_ms = Math.max(info.max_ms, ms);
    info.owners = [...seen]; info.hidden = [...hidden];
  };
  apply();
  const timer = setInterval(apply, 500);
  // what the warm-up's preps took off the camera's layers: learnt by name, so what streams in later goes the same way
  const before = new Set(); for (const [o, k] of owners()) if (keep.has(k)) o.traverse((x) => { if (x.layers.mask === 1 << 30) before.add(x); });
  return {
    info,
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
function makeRoute(w) {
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
  return { T, where, yaw, rollSign, info };
}
const _e = new THREE.Euler(0, 0, 0, 'YXZ');
function pose(ac, route, t, still) {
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
    const dt = this.prevNow == null ? null : now - this.prevNow; this.prevNow = now;
    if (dt == null || dt > 1000 || !this.flying()) { this.prev = null; return; }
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
    // (New: the after-culling counts one frame in 30, the core's own test: off again the next frame, it costs per drawable)
    if (this.isNew) { const gx = this.S.gfx.core.loop?.gfx; if (this.n % 30 === 0) gx?.statsConfig({ culled: true }); else if (this.n % 30 === 1) { if (cs && cs.visible >= 0) g.vis.push(cs.visible); gx?.statsConfig({ culled: false }); } }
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
    this.vis = []; this.top = []; this.marks = []; this.next = 0; this.res = []; this.notRendered = 0; this.dev = 0; this.ground = []; this.city = [];
    this.skip0 = isNew ? S.gfx.core.stats?.skipped ?? 0 : null;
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
    const cs = this.S.gfx.core.stats;
    return {
      pace: this.mode, seconds: r1(secs), frames: this.dt.length, route_s: r1(this.route.T),
      dt_p50: p(this.dt, 0.5), dt_p90: p(this.dt, 0.9), dt_p99: p(this.dt, 0.99), dt_max: r1(this.dt.length ? Math.max(...this.dt) : null), fps: r1(this.dt.length / Math.max(1e-3, this.dt.reduce((a, b) => a + b, 0) / 1000)),
      vsync_ms: Tv, over2: over(2), over3: over(3), over5: over(5), vs: [D.vs_1, D.vs_2, D.vs_3, D.vs_4, D.vs_5p],
      js_p50: p(this.js, 0.5), js_p90: p(this.js, 0.9), step_p50: p(this.step, 0.5), step_p90: p(this.step, 0.9), prep_p50: p(this.prep, 0.5), stream_p50: p(this.st, 0.5),
      render_p50: p(this.rd, 0.5), render_p90: p(this.rd, 0.9),
      layers_p50: this.isNew ? p(this.lay, 0.5) : null, layers_p90: this.isNew ? p(this.lay, 0.9) : null,
      core_p50: this.isNew ? p(this.cpu, 0.5) : null, core_apply_p50: this.isNew ? p(this.app, 0.5) : null, core_apply_p90: this.isNew ? p(this.app, 0.9) : null, core_render_p50: this.isNew ? p(this.ren, 0.5) : null, core_render_p90: this.isNew ? p(this.ren, 0.9) : null,
      idle_p50: D.idle_p50, idle_p90: D.idle_p90, tail_p50: D.tail_p50, pre_p50: D.pre_p50,
      gpu_lat_p50: this.isNew ? p(this.lat, 0.5) : D.gpu_lat_p50, gpu_lat_p90: this.isNew ? p(this.lat, 0.9) : null, gpu_lat_max: this.isNew ? r1(this.lat.length ? Math.max(...this.lat) : null) : D.gpu_lat_max, gpu_lat_n: this.isNew ? this.lat.length : D.gpu_lat_n,
      gpu_pending_max: this.isNew ? (this.pend.length ? Math.max(...this.pend) : null) : null, skipped: this.isNew ? (cs?.skipped ?? 0) - this.skip0 : null, not_rendered: this.isNew ? this.notRendered : null,
      gpu_p50: D.gpu_p50 ?? null, ip_p50: D.ip_p50 ?? null, fif: [D.fif_0, D.fif_1, D.fif_2, D.fif_3p], pace_skip_h: D.pace_skip_h, pace_skip_q: D.pace_skip_q,
      draws_p50: pct(this.calls, 0.5), tris_k_p50: Math.round((pct(this.tris, 0.5) || 0) / 1000), visible_p50: this.vis.length ? pct(this.vis, 0.5) : null, ground_draws_p50: this.ground.length ? pct(this.ground, 0.5) : null, city_draws_p50: this.city.length ? pct(this.city, 0.5) : null,
      up_per_s: r1((this.up.n - this.up0.n) / secs), up_mb_per_s: r2((this.up.b - this.up0.b) / 1048576 / secs),
      worker_util: D.worker_util ?? null, worker_busy_ms: D.worker_busy_ms ?? null, threads: D.threads ?? null, gc_n: D.gc_n ?? null, hitch_n: D.hitch_n ?? null,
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
  ['Frame interval p50 (ms)', 'dt_p50'], ['Frame interval p90', 'dt_p90'], ['Frame interval p99', 'dt_p99'], ['Frame interval max', 'dt_max'],
  ['Intervals over 2 refreshes', 'over2'], ['Intervals over 3 refreshes', 'over3'], ['Intervals over 5 refreshes', 'over5'],
  ['Main-thread JS per frame p50', 'js_p50'], ['Main-thread JS per frame p90', 'js_p90'], ['  game step p50', 'step_p50'], ['  streaming p50', 'stream_p50'],
  ['  render call p50', 'render_p50'], ['  render call p90', 'render_p90'], ['  layer updates p50 (New)', 'layers_p50'], ['  core packet p50 (New)', 'core_apply_p50'], ['  Filament render p50 (New)', 'core_render_p50'],
  ['Idle per frame p50', 'idle_p50'], ['GPU backlog p50 (fence ms)', 'gpu_lat_p50'], ['GPU backlog max', 'gpu_lat_max'], ['Core skipped frames', 'skipped'],
  ['Draws p50', 'draws_p50'], ['Visible draws p50 (New)', 'visible_p50'], ['Triangles p50 (k)', 'tris_k_p50'], ['Uploads per second', 'up_per_s'], ['Upload MB per second', 'up_mb_per_s'],
  ['Worker busy (%)', 'worker_util'], ['Resolution scale (min)', 'res_min'], ['Frames', 'frames'],
];
const WARM_ROWS = [['Start to flying (s)', (p) => r1(p.start?.start_to_flying_ms / 1000)], ['Warm-up stalls (>50 ms)', (p) => p.warm?.stalls], ['Warm-up stall total (ms)', (p) => p.warm?.stall_ms], ['Warm-up longest (ms)', (p) => p.warm?.max_ms],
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
  return { v: 1, id: st.id, started: st.started, finished: st.finished || null, aborted: st.aborted || null, restored: !!st.restored, order: PLAN.map((p) => p.tag), pace_player: st.pace, battery_start: st.battery0, summary: st.summary || summarise(st), passes: P, log: st.log };
}
function finished(api, st) {
  const S = window.__sky, R = result(st);
  if (!st.sent) {
    st.sent = S.analytics?.on ? 'sent' : 'not sent (analytics off here: a local or automated page, or Settings > Privacy)';
    if (S.analytics?.on) { try { S.analytics.capture('gfx_compare', R); S.analytics.flush(); } catch (e) { st.sent = 'failed: ' + e.message; } }
    save(st);
  }
  banner?.remove(); banner = null; shield?.remove(); shield = null;
  const segs = Object.keys(R.summary.compare || {}), f = (v) => (v == null ? '–' : typeof v === 'number' ? String(v) : String(v));
  const passes = R.passes, cell = 'style="padding:3px 8px;text-align:right;border-bottom:1px solid #334"', head = 'style="padding:3px 8px;text-align:right;border-bottom:1px solid #667"';
  const table = (k) => `<h3 style="margin:14px 0 4px">${k === 'P' ? `With your frame pacing (${passes.C1?.seg?.P?.pace ?? st.pace})` : 'Frame pacing Off'}</h3><table style="border-collapse:collapse;width:100%;font-size:13px"><tr><th style="text-align:left">${''}</th><th ${head}>C1</th><th ${head}>N</th><th ${head}>C2</th><th ${head}>N / mean C</th></tr>` +
    ROWS.map(([l, fld]) => { const c = R.summary.compare[k][fld]; if (c.C1 == null && c.N == null && c.C2 == null) return ''; return `<tr><td style="padding:3px 8px;white-space:pre;border-bottom:1px solid #334">${l}</td><td ${cell}>${f(c.C1)}</td><td ${cell}>${f(c.N)}</td><td ${cell}>${f(c.C2)}</td><td ${cell}>${c.ratio == null ? '–' : '×' + c.ratio}</td></tr>`; }).join('') + '</table>';
  const warm = `<h3 style="margin:14px 0 4px">Start (left out of the tables above)</h3><table style="border-collapse:collapse;width:100%;font-size:13px">` + WARM_ROWS.map(([l, g]) => `<tr><td style="padding:3px 8px;border-bottom:1px solid #334">${l}</td>${['C1', 'N', 'C2'].map((t) => `<td ${cell}>${passes[t] ? f(g(passes[t])) : '–'}</td>`).join('')}<td ${cell}></td></tr>`).join('') + '</table>';
  const dev = passes.N?.device || passes.C1?.device || {};
  const d = panel(`<h2 style="margin:0 0 6px">${st.aborted ? 'Renderer comparison: STOPPED' : 'Renderer comparison: DONE'}</h2>
    ${st.aborted ? `<p style="color:#f9b">${st.aborted}. Your settings are back as they were${st.restored ? '' : ' (not yet: restart the game)'}.</p>` : '<p>Your settings and vehicle are back as they were.</p>'}
    <p style="opacity:.8;font-size:12px">${f(dev.gpu)} · canvas ${dev.canvas ? dev.canvas.join('×') : '–'} · refresh ${passes.C1?.seg?.P?.vsync_ms ? r1(1000 / passes.C1.seg.P.vsync_ms) + ' Hz' : '–'} · battery ${st.battery0 ? st.battery0.pct + '%' + (st.battery0.charging ? ' charging' : '') : '–'} → ${passes.C2?.battery ? Math.round(passes.C2.battery.level * 100) + '%' : '–'} · route ${passes.C1?.route?.seconds ?? '–'} s, same in every pass to ${R.summary.path_dev_m ?? '–'} m · results ${st.sent}</p>
    ${segs.map(table).join('')}${warm}
    <p style="opacity:.7;font-size:12px">Run ${st.id} · ${VERSION} ${COMMIT}</p>${btn('gfxcmp-close', 'Close', true)}`);
  d.querySelector('#gfxcmp-close').onclick = () => { d.remove(); ls.set(KEY, null); };
  return R;
}
