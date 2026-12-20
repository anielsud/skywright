// Renderer diagnostics (#642 G1, the tablet's GPU question): Settings > Developer > "Renderer diagnostics". The renderer
// comparison (src/gfxCompare.js) found New drawing about 10.6 pictures a second on the tablet against Classic's 18.5,
// with the core skipping two page frames in three (Filament's frame skipper). This run splits that cost: one pass in
// New, one in Classic (restricted to New's layers), each a list of short experiments at two fixed poses plus a short
// route leg, each toggling ONE thing, measured over a few seconds after a settle. The run's machinery (restarts,
// watchdogs, settings restored, the banner and Stop, the results screen, one analytics event: gfx_diag) is
// gfxCompare.js's with st.kind 'diag'; this module is loaded only by such a run (and its results screen).
//
// Each experiment reports page frames per second and frames actually DRAWN per second (New: the core's
// stats.rendered; Classic: every frame), drawn-frame intervals p50/p90/max, the GPU backlog (New: frames between the
// last submitted and the last the core's fences saw done, and that fence's latency; Classic: diag.js's fence), main-
// thread JS, the layers' updates and the core's frame (New), uploads per frame (count, KB as diag.js counts them), draws
// and triangles. ms per drawn frame (1000 / drawn fps) is the GPU's time per frame when the GPU is the limit (JS well
// under the interval, idle > 0): the attribution experiments run with the frame policy 'always' (every page frame drawn,
// so the browser's own back-pressure paces the page to the GPU) so their deltas read as GPU ms.
//
// The experiments (what each decides: src/gfx/STATUS.md "G1"):
//   policy    filament (Filament's skipper, the default) / always (draw every frame) / pending2, pending3 (draw while
//             fewer than 2 or 3 of the core's own frame fences are unsignalled: Filament's rule on the core's fences, and
//             latency 3; on the Mac's frame.html under GPU load Filament declined 39 of 40 frames that the core's fences
//             showed the GPU had room for: 39 drawn per second against 57) / flush (filament, gl.flush after each frame: do
//             fences resolve sooner?). Equal drawn fps in all: the skipper is right and drawn fps is the GPU's rate.
//   canvas    the drawing buffer at 1/2 and 1/4 of its pixels: ms per drawn frame falling in proportion means
//             fragment-bound; barely moving means vertex-, upload- or per-draw-bound.
//   hide      one family of layers hidden (ground and layout, city, flora, traffic and people, vehicle and crew, water,
//             sky and clouds): its share of the frame, in both renderers.
//   freeze    (New) layers' per-frame updates not run (everything still drawn as last sent): all, traffic, vehicle,
//             flora: what the per-frame uploads (instance tables, part tables, uniform buffers) cost the GPU and the CPU.
//   order     (New) the ground's opaque draws moved first (Classic draws the ground after the opaque world: drawing it
//             late cut fragments by about 25%), the sky first instead of last: what the draw order is worth.
//   pose B    street level (35 m over Sixth Avenue): base, always, half canvas.
//   route     the first 10 s of the comparison's route, filament and always.
// Nothing here is in the game's normal frame path: the hooks are installed on the run's own objects and taken off at
// the end of each experiment; the canvas, the layers' visibility, the frame policy and draw orders are put back.
const SETTLE_MS = 1500, MEASURE_MS = 5000, ROUTE_S = 10, B_T = 0.3, FIRST_SETTLE_MS = 8000;
export const A_T = 20; /* (pose A, s along the route: gfxCompare.js holds the plane there from the flight's start, so the loading screen and the warm-up settle it) */
const GROUPS = {
  ground: ['world.terrain', 'world.patch', 'world.detail', 'world.tiles.group', 'farfield', 'world.layout.group', 'airport.ground', 'dev.grid'],
  city: ['world.towns.city', 'world.towns.city.far', 'world.towns.city.sky', 'world.towns.city.furn', 'farCity', 'world.airportLOD'],
  flora: ['world.flora.group', 'canopy'],
  traffic: ['traffic.cars', 'traffic.signals', 'traffic.balloons', 'traffic.pattern', 'traffic.heli', 'traffic.birds', 'traffic.boats', 'world.crowd.group', 'world.crowd.fallers', 'walker'],
  vehicle: ['F.ac.root', 'F.ac.crew'],
  water_sky: ['world.water', 'world.sky', 'world.clouds.mesh', 'world.deck', 'world.rain', 'world.snow', 'world.streams.group', 'world.falls.group'],
};
const FREEZE = { all: null, traffic: GROUPS.traffic, vehicle: GROUPS.vehicle, flora: GROUPS.flora };
/* (the plan: [id, pose, set-up]; set-up keys: policy ('filament' | 'always' | 'pending3'), flush, canvas (fraction of
   the pixels), hide (a GROUPS key), freeze (a FREEZE key), order ('groundFirst' | 'skyFirst'), route (s of the route)) */
const NEW_PLAN = [
  ['A filament', 'A', { policy: 'filament' }], ['A always', 'A', { policy: 'always' }], ['A pending2', 'A', { policy: 'pending2' }], ['A pending3', 'A', { policy: 'pending3' }], ['A flush', 'A', { policy: 'filament', flush: true }],
  ['A always 1/2 px', 'A', { policy: 'always', canvas: 0.5 }], ['A always 1/4 px', 'A', { policy: 'always', canvas: 0.25 }],
  ...Object.keys(GROUPS).map((g) => [`A always hide ${g}`, 'A', { policy: 'always', hide: g }]),
  ...Object.keys(FREEZE).map((g) => [`A always freeze ${g}`, 'A', { policy: 'always', freeze: g }]),
  ['A always ground first', 'A', { policy: 'always', order: 'groundFirst' }], ['A always sky first', 'A', { policy: 'always', order: 'skyFirst' }],
  ['A always again', 'A', { policy: 'always' }], ['A filament again', 'A', { policy: 'filament' }],
  ['B filament', 'B', { policy: 'filament' }], ['B always', 'B', { policy: 'always' }], ['B always 1/2 px', 'B', { policy: 'always', canvas: 0.5 }],
  ['route filament', 'route', { policy: 'filament', route: ROUTE_S }], ['route always', 'route', { policy: 'always', route: ROUTE_S }],
];
const CLASSIC_PLAN = [
  ['A', 'A', {}], ['A 1/2 px', 'A', { canvas: 0.5 }], ['A 1/4 px', 'A', { canvas: 0.25 }],
  ...Object.keys(GROUPS).map((g) => [`A hide ${g}`, 'A', { hide: g }]),
  ['A again', 'A', {}], ['B', 'B', {}], ['B 1/2 px', 'B', { canvas: 0.5 }], ['route', 'route', { route: ROUTE_S }],
];
export const STEPS = NEW_PLAN.length + CLASSIC_PLAN.length;

const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
const pct = (a, p) => { if (!a.length) return null; const b = Float64Array.from(a).sort(); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const frames = (n = 1) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });

// every drawable's draw order, from the pass's start (the core's gfx object: createDrawable / drawOrder / destroyDrawable
// wrapped on it, this page load only, a diagnostic run's New pass)
let ORDERS = null;
export function trackOrders(g) {
  if (ORDERS) return; ORDERS = new Map();
  const cd = g.createDrawable, dd = g.destroyDrawable, dor = g.drawOrder;
  g.createDrawable = function (d) { const id = cd.call(this, d); ORDERS.set(id, { order: d?.order ?? 0, blendOrder: 0, globalBlend: false }); return id; };
  g.drawOrder = function (id, order, o = {}) { ORDERS.set(id, { order, blendOrder: o.blendOrder ?? 0, globalBlend: !!o.globalBlend }); return dor.call(this, id, order, o); };
  g.destroyDrawable = function (id) { ORDERS.delete(id); return dd.call(this, id); };
  g.__orig = { drawOrder: dor };
}
function reorder(g, kind) {
  if (!ORDERS) return () => {};
  const dor = g.__orig.drawOrder, moved = [];
  for (const [id, o] of ORDERS) {
    const ground = o.order >= 24 && o.order < 32, sky = o.order === 47;
    if (kind === 'groundFirst' && ground) { dor.call(g, id, o.order - 24, o); moved.push([id, o]); }
    else if (kind === 'skyFirst' && sky) { dor.call(g, id, 0, o); moved.push([id, o]); }
  }
  return () => { for (const [id, o] of moved) if (ORDERS.has(id)) dor.call(g, id, o.order, o); };
}

// the drawing buffer at a fraction of its pixels (the game's own resize path: renderer.setPixelRatio, then onResize)
function canvasAt(S, frac) {
  const R = S.renderer, pr0 = R.getPixelRatio();
  R.setPixelRatio(pr0 * Math.sqrt(frac)); dispatchEvent(new Event('resize'));
  return () => { R.setPixelRatio(pr0); dispatchEvent(new Event('resize')); };
}

// one experiment's measuring: the frame hooks gfxCompare's Meter uses (Diag.frameBegin / frameDone, the core's
// Layers.frame), its own arrays
class Probe {
  constructor(S, isNew, up) { this.S = S; this.isNew = isNew; this.up = up; this.on = false; this.flush = false; }
  install() {
    const S = this.S, D = S.diag, me = this, fb0 = D.frameBegin, fd0 = D.frameDone; this.undo = [];
    D.frameBegin = function (now) { me.begin(now); return fb0.call(this, now); }; this.undo.push(() => { D.frameBegin = fb0; });
    D.frameDone = function (fs) { const r = fd0.call(this, fs); me.done(fs); return r; }; this.undo.push(() => { D.frameDone = fd0; });
    if (this.isNew) { const L = S.gfx.core.layers, lf = L.frame; L.frame = function (...a) { const t = performance.now(); try { return lf.apply(this, a); } finally { me.lay = performance.now() - t; } }; this.undo.push(() => { L.frame = lf; }); }
  }
  uninstall() { for (const u of this.undo || []) u(); this.undo = []; }
  flying() { const F = this.S.F; return !!F && !F.warm && !F.paused && !document.hidden; }
  start() {
    const cs = this.isNew ? this.S.gfx.core.stats : null;
    this.a = { dt: [], ddt: [], js: [], lay: [], core: [], ren: [], bl: [], lat: [], draws: [], tris: [] }; this.prevNow = null; this.lastDrawn = null;
    this.up0 = { n: this.up.n, b: this.up.b }; this.sk0 = cs?.skipped ?? 0; this.de0 = cs?.declined ?? 0; this.t0 = performance.now(); this.on = true;
    this.S.diag.start(); /* (Classic's GPU backlog: diag.js's fence every 16th frame; its idle per frame, both) */
  }
  begin(now) {
    this.cur = now;
    const pf = this.S.perf; if (pf) pf.lastChange = performance.now(); /* (the resolution governor held for the whole run: the canvas changes only when an experiment changes it) */
    if (!this.on) return;
    if (this.prevNow != null && this.flying()) { const d = now - this.prevNow; if (d < 1000) this.a.dt.push(d); }
    this.prevNow = now;
  }
  done(fs) {
    if (!this.on || !this.flying()) { this.lastDrawn = null; return; }
    const A = this.a, cs = this.isNew ? this.S.gfx.core.stats : null;
    if (this.flush && this.isNew) { try { this.S.gfx.core.gl.flush(); } catch { /* lost */ } }
    A.js.push(fs.js); A.draws.push(fs.calls); A.tris.push(fs.tris);
    if (cs) { A.lay.push(this.lay || 0); A.core.push(cs.cpuMs); A.ren.push(cs.renderMs); A.bl.push(cs.frame - cs.gpuDoneFrame); if (cs.gpuLatencyMs >= 0) A.lat.push(cs.gpuLatencyMs); }
    if (!cs || cs.rendered !== 0) { if (this.lastDrawn != null && this.cur - this.lastDrawn < 1000) A.ddt.push(this.cur - this.lastDrawn); this.lastDrawn = this.cur; }
  }
  stop() {
    this.on = false; const A = this.a, S = this.S, cs = this.isNew ? S.gfx.core.stats : null, D = S.diag.finish() || {}, secs = (performance.now() - this.t0) / 1000;
    const p = (a, q) => r1(pct(a, q)), rate = (a) => r1(a.length / Math.max(1e-3, a.reduce((x, y) => x + y, 0) / 1000)), n = A.js.length || 1, c = document.getElementById('c') || document.querySelector('canvas');
    const dfps = rate(A.ddt);
    return { s: r1(secs), frames: A.js.length, drawn: A.ddt.length, fps: rate(A.dt), drawn_fps: dfps, ms_per_drawn: dfps ? r1(1000 / dfps) : null,
      dt_p50: p(A.dt, 0.5), dt_p90: p(A.dt, 0.9), ddt_p50: p(A.ddt, 0.5), ddt_p90: p(A.ddt, 0.9), ddt_max: r1(A.ddt.length ? Math.max(...A.ddt) : null),
      js_p50: p(A.js, 0.5), js_p90: p(A.js, 0.9), layers_p50: cs ? p(A.lay, 0.5) : null, core_p50: cs ? p(A.core, 0.5) : null, core_render_p50: cs ? p(A.ren, 0.5) : null, idle_p50: D.idle_p50 ?? null,
      backlog_fr_p50: cs ? p(A.bl, 0.5) : null, backlog_fr_max: cs && A.bl.length ? Math.max(...A.bl) : null, gpu_lat_p50: cs ? p(A.lat, 0.5) : D.gpu_lat_p50 ?? null, gpu_lat_max: cs ? r1(A.lat.length ? Math.max(...A.lat) : null) : D.gpu_lat_max ?? null,
      skipped: cs ? cs.skipped - this.sk0 : null, declined: cs ? (cs.declined ?? 0) - this.de0 : null,
      up_per_frame: r1((this.up.n - this.up0.n) / n), up_kb_per_frame: r1((this.up.b - this.up0.b) / 1024 / n), draws_p50: pct(A.draws, 0.5), tris_k_p50: Math.round((pct(A.tris, 0.5) || 0) / 1000),
      canvas: c ? [c.width, c.height] : null, res: r1(S.perf?.scale) };
  }
}

// a pass's experiments (gfxCompare.js runPass, after the warm-up): x { S, F, route, fly, W, ctx, R (Classic's
// restriction), isNew, up, setText, alive, ids }
export async function experiments(x) {
  const { S, F, route, fly, isNew, up, setText, alive, ids } = x, plan = isNew ? NEW_PLAN : CLASSIC_PLAN, g = isNew ? S.gfx.core.loop.gfx : null, L = isNew ? S.gfx.core.layers : null;
  const have = new Set(ids), out = { plan: plan.map((p) => p[0]), runs: [], errors: [] };
  const P = new Probe(S, isNew, up); P.install();
  const wait = async (ms) => { const t = performance.now(); while (performance.now() - t < ms) { alive(); if (S.F !== F) throw new Error('the flight ended during the diagnostics'); await frames(); } };
  const poseT = { A: A_T, B: B_T, route: 0 }; let at = null;
  try {
    for (const [i, [id, pose, set]] of plan.entries()) {
      alive(); setText(`experiment ${i + 1} of ${plan.length}: ${id}`); if (x.W) x.W.phase = `diag ${id}`; /* (the heartbeat says which) */
      if (pose !== at) { fly.mode = 'hold'; fly.holdT = poseT[pose]; await wait(at == null ? FIRST_SETTLE_MS : 2500); at = pose; } /* (a new pose: streaming settles there first) */
      const undo = [];
      try {
        if (isNew) { const pol = set.policy || 'filament', k = { pending2: 2, pending3: 3 }[pol]; g.framePolicy(k ? 'pending' : pol, k || 2); undo.push(() => g.framePolicy('filament')); }
        P.flush = !!set.flush; undo.push(() => { P.flush = false; });
        if (set.canvas) undo.push(canvasAt(S, set.canvas));
        if (set.hide) {
          const gone = GROUPS[set.hide].filter((k) => have.has(k));
          if (isNew) { const was = gone.map((k) => [k, L.isShown(k)]); for (const k of gone) L.show(k, false); undo.push(() => { for (const [k, on] of was) L.show(k, on); }); }
          else if (x.R) { x.R.hide(new Set(gone)); undo.push(() => x.R.hide(null)); }
        }
        if (set.freeze && isNew) {
          const want = FREEZE[set.freeze], held = [];
          for (const [k, Lv] of L.live) if (Lv.ready && (!want || want.includes(k))) { Lv.ready = false; held.push(Lv); }
          undo.push(() => { for (const Lv of held) if (!Lv.failed) Lv.ready = true; });
        }
        if (set.order && isNew) undo.push(reorder(g, set.order));
        if (set.route) { fly.t0 = F.t; fly.mode = 'run'; }
        await wait(set.route ? 500 : SETTLE_MS);
        P.start();
        if (set.route) { while (F.t - fly.t0 < set.route) { alive(); if (S.F !== F) throw new Error('the flight ended mid-route'); await frames(); } }
        else await wait(MEASURE_MS);
        const r = P.stop(); r.id = id; r.pose = pose; r.set = set; out.runs.push(r);
      } catch (e) { if (P.on) P.stop(); if (String(e?.message) === 'stopped') throw e; out.errors.push(`${id}: ${String(e?.message || e).slice(0, 200)}`); if (S.F !== F) throw e; }
      finally {
        for (const u of undo.reverse()) { try { u(); } catch (e) { out.errors.push(`${id} undo: ${String(e?.message || e).slice(0, 120)}`); } }
        if (set.route) { fly.mode = 'hold'; at = null; }
      }
    }
  } finally { P.uninstall(); fly.mode = 'hold'; fly.holdT = 0; if (isNew) { try { g.framePolicy('filament'); } catch { /* core gone */ } } }
  return out;
}

// the results screen's tables (gfxCompare.js finished): one per pass, one row per experiment
const COLS = [['drawn fps', 'drawn_fps'], ['ms / drawn', 'ms_per_drawn'], ['page fps', 'fps'], ['drawn p50', 'ddt_p50'], ['drawn p90', 'ddt_p90'], ['JS p50', 'js_p50'], ['core p50', 'core_p50'],
  ['backlog fr', 'backlog_fr_p50'], ['fence ms', 'gpu_lat_p50'], ['skipped', 'skipped'], ['uploads/fr', 'up_per_frame'], ['canvas', 'canvas']];
export function resultsHtml(R, esc) {
  const cell = 'style="padding:2px 6px;text-align:right;border-bottom:1px solid #334;white-space:nowrap"';
  const f = (v) => (v == null ? '–' : Array.isArray(v) ? v.join('×') : String(v));
  return Object.entries(R.passes || {}).map(([tag, p]) => {
    const D = p.diag; if (!D) return `<h3>${esc(tag)}: ${esc(p.error || 'no experiments')}</h3>`;
    return `<h3 style="margin:14px 0 4px">${tag === 'N' ? 'New' : 'Classic (restricted to New\'s layers)'}</h3>${D.errors?.length ? `<p style="color:#f9b;font-size:12px">${esc(D.errors.join('; '))}</p>` : ''}<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12px"><tr><th style="text-align:left">experiment</th>${COLS.map(([l]) => `<th ${cell}>${l}</th>`).join('')}</tr>` +
      D.runs.map((r) => `<tr><td style="padding:2px 6px;border-bottom:1px solid #334;white-space:nowrap">${esc(r.id)}</td>${COLS.map(([, k]) => `<td ${cell}>${f(r[k])}</td>`).join('')}</tr>`).join('') + '</table></div>';
  }).join('') + '<p style="opacity:.7;font-size:12px">On the Mac: python3 tools/analytics/gfx_diag.py --device &lt;this device&gt;</p>';
}
