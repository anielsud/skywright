// Renderer diagnostics (#642 G1, the tablet's GPU question): Settings > Developer > "Renderer diagnostics". One pass in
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
// under the interval, idle > 0).
//
// The step (G1's tablet runs): ~45-60 s into each pass the frame time roughly doubles in both renderers. It is the scene
// finishing loading, not the device: the tall building groups beyond 2 km of the start are built after the flight
// starts (realCity.js tallLater, one at a time on the city worker), and until each is in, its area is drawn by the far
// city's flat-colour boxes (farCity.js); once in, the facade shader covers those pixels (tools/gfx/fragcount.py at pose
// A: ~0.7 of the screen goes from far-city boxes to building_low; a fixed-load bench on the tablet stayed flat for 7
// min). So:
//   - a WARM-UP at pose A: baselines until the city is loaded (cityLoaded: no tall group queued, building or arriving,
//     no skyline block pending, World.later empty: the real signal, not a timing guess), then one more, or the time
//     limit (WARM_MAX_S, the run goes on, its rows marked 'loading'). The rows before it give the step itself;
//   - every row says whether the scene was loaded when it was taken (loaded, tall_q), and its state is that: 'loading'
//     or 'loaded' (analyse), the change marked where it happened;
//   - a BASELINE row (the pose as it is: New at its default frame policy, Classic as it is) between every two
//     experiment rows, and each experiment read only against the mean of the baselines either side of it in the same
//     state (analyse(): the results screen; tools/analytics/gfx_diag.py the same); neighbours that disagree by more
//     than DRIFT: no reading;
//   - then, loaded (#642 vertex cost: what limits the frame now): at pose A and at pose B, the ground and layout, the city,
//     the vehicle and crew hidden in turn, the half-pixel canvas and the 1/16-pixel one (a quarter of the width and the
//     height: what is left is vertex work and CPU), both renderers; B also the carriageway alone hidden (B hide roads:
//     New, src/gfx/layers/layout.js ROADS, both its programs; Classic, the layout's tarmac meshes); New: B with the
//     carriageway on the alleys' plain program (B roads plain, and at 1/16 px: its record-reading vertex stage against
//     '1/16 px'), A and B with the vehicle on today's programs (vehicle today's programs: vehicleLean.js LEAN off), A and B with a road
//     far cells' walls cut into pieces again (far walls cut: cityBuild.js FAR_WALLS.draw off, #642 lod-far's far walls) and with
//     the 6 m split everywhere (ground split everywhere: layout.js LEVELS.d Infinity, #642 lod-far's ground ring; these two
//     replace #642 cull2's 'lamps whole' and 'ground whole', settled, their switches kept); then the route
//     leg. Every row has main-thread JS, the core's frame and idle per frame (p50): CPU- against GPU-bound per row.
//     Gone (settled on the tablet): the old ground, today's programs, no split and pose C, hiding water and sky, traffic,
//     flora; before them 'A freeze all', 'A ground first' and 'B centre order' (their switches, FREEZE, reorder, the
//     split's and the programs', stay for a later row).
// Dropped to keep the run near 8 minutes (each settled on the tablet already): freezing traffic / vehicle / flora alone
// (uploads cost no GPU time), sky first (+2%), the flush row, the frame-policy rows (filament, always, pending3: New's
// default policy matches always, dmxvay41e), the repeated end rows. Rows are 1 s settle + 3 s measured.
// Nothing here is in the game's normal frame path: the hooks are installed on the run's own objects and taken off at
// the end of each experiment; the canvas, the layers' visibility, the frame policy and draw orders are put back.
const SETTLE_MS = 1000, MEASURE_MS = 3000, ROUTE_S = 10, B_T = 0.3, C_T = 2, FIRST_SETTLE_MS = 8000, POSE_SETTLE_MS = 2500;
const WARM_MAX_S = 120, DRIFT = 0.15;
// the scene loaded (see the top): the city's tall groups all in, its skyline blocks made, World.later's jobs done. Also
// low_q (reported, not part of loaded): the low tiles queued or arriving, which stream with the camera. Shared with
// gfxCompare.js's city hold and its per-leg route state
export function cityLoaded(F) {
  const W = F?.world, c = W?.towns?.city; if (!W) return { loaded: false, tall_q: null };
  const q = (c?.tallQ?.length || 0) + (c?.tallJob ? 1 : 0) + (c?.tallArr?.length || 0), pend = c?.skyInfo?.()?.pend || 0, later = W.later?.length || 0;
  const low = (c?.queue?.length || 0) + (c?.lowArr?.length || 0);
  return { loaded: q === 0 && !pend && !later, tall_q: q, sky_pend: pend, later, low_q: low };
}
export const A_T = 20; /* (pose A, s along the route: gfxCompare.js holds the plane there from the flight's start, so the loading screen and the warm-up settle it) */
const GROUPS = {
  ground: ['world.terrain', 'world.patch', 'world.detail', 'world.tiles.group', 'farfield', 'world.layout.group', 'airport.ground', 'dev.grid'],
  city: ['world.towns.city', 'world.towns.city.far', 'world.towns.city.sky', 'world.towns.city.furn', 'farCity', 'world.airportLOD'],
  flora: ['world.flora.group', 'canopy'],
  traffic: ['traffic.cars', 'traffic.signals', 'traffic.balloons', 'traffic.pattern', 'traffic.heli', 'traffic.birds', 'traffic.boats', 'world.crowd.group', 'world.crowd.fallers', 'walker'],
  vehicle: ['F.ac.root', 'F.ac.crew'],
  water_sky: ['world.water', 'world.sky', 'world.clouds.mesh', 'world.deck', 'world.rain', 'world.snow', 'world.streams.group', 'world.falls.group'],
};
const FREEZE = { all: null };
/* (a pose's rows after the warm-up: [id, set] with a baseline before, between every two and after; set keys: policy
   ('filament' | 'always' | 'pending3'; none: the core's default, its own fences at depth 2), canvas (fraction of the
   pixels), hide (a GROUPS key), freeze (a FREEZE key), order ('groundFirst'; 'centre': the buildings in Filament's own
   order), route (s of the route), split (false: the near split off, buildings.js NEAR_SPLIT), ground ('old': New's ground
   layers on the programs before #642 ground adopt, groundKit.js GROUND.old: what the lean ground programs save)) */
/* (#642 vertex cost: what limits the frame now that half the pixels save a third of it. Settled and gone: 'old ground',
   'today's programs', 'no split' (and pose C with them), 'hide water_sky', 'hide traffic', 'hide flora'. New:
   '1/16 px' (a quarter of the width and height: the pixels nearly gone, the geometry and the draws whole: what is left is
   vertex work and CPU), 'vehicle full detail' (the player's vehicle without its chase-view level, vehicle.js VEH_LOD:
   what the level saves; replaced by 'vehicle today's programs' in #642 vehicle lean adopt: the player's vehicle on
   vehicle_low_* instead of the lean family, vehicleLean.js LEAN.on off: what the lean family saves; the switch to
   VEH_LOD stays for a later row), 'roads plain' (the carriageway's triangles through the alleys' program, road_low_vl: no
   record reads in its vertex stage, no markings), '1/16 px roads plain' (the same with the pixels nearly gone: the
   marked road's vertex stage alone, against '1/16 px')). #642 cull2: 'lamps whole' (every post of a 2.5 km road tile
   drawn while it is in reach, as before the core's instance blocks: what culling them by 125 m block and POLE_D saves) and
   'ground whole' (the layout's chunks each one draw again, as before its cull pieces: what culling them by square saves) */
const HIDE = ['ground', 'city', 'vehicle'];
const EXPS = (pose, isNew) => [...HIDE.map((g) => [`${pose} hide ${g}`, { hide: g }]), [`${pose} 1/2 px`, { canvas: 0.5 }], [`${pose} 1/16 px`, { canvas: 1 / 16 }],
  ...(pose === 'B' ? [['B hide roads', { roads: false }], ...(isNew ? [['B roads plain', { plain: true }], ['B 1/16 px roads plain', { canvas: 1 / 16, plain: true }]] : [])] : []),
  ...(isNew ? [[`${pose} vehicle today's programs`, { vehLean: false }], [`${pose} far walls cut`, { farWalls: false }], [`${pose} ground split everywhere`, { split6: false }]] : [])];
function poseRows(pose, isNew) {
  const ex = EXPS(pose, isNew), out = [], b = () => [`${pose} base`, {}, true];
  for (let i = 0; i < ex.length; i += 2) { out.push(b()); out.push(...ex.slice(i, i + 2)); }
  out.push(b()); return out;
}
export const PLAN = (isNew) => [...poseRows('A', isNew), ...poseRows('B', isNew), ['route', { route: ROUTE_S }]];
export const STEPS = PLAN(true).length + PLAN(false).length; /* (after the warm-up's rows) */

const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
const S0 = (S) => S.gfx.core.loop?.gfx || {}; /* (the core's gfx object, New) */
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
  constructor(S, isNew, up) { this.S = S; this.isNew = isNew; this.up = up; this.on = false; }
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
    this.a = { dt: [], ddt: [], js: [], lay: [], core: [], ren: [], bl: [], lat: [], draws: [], tris: [], vtris: [] }; this.prevNow = null; this.lastDrawn = null;
    this.up0 = { n: this.up.n, b: this.up.b }; this.sk0 = cs?.skipped ?? 0; this.de0 = cs?.declined ?? 0; this.t0 = performance.now(); this.on = true;
    if (cs) this.S.gfx.core.loop?.gfx?.statsConfig({ culled: true }); /* (New's after-culling counts, visibleTriangles: Classic's renderer.info counts after culling; ~0.1 us a drawable) */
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
    A.js.push(fs.js); A.draws.push(fs.calls); A.tris.push(fs.tris);
    if (cs) { A.lay.push(this.lay || 0); A.core.push(cs.cpuMs); A.ren.push(cs.renderMs); A.bl.push(cs.frame - cs.gpuDoneFrame); if (cs.gpuLatencyMs >= 0) A.lat.push(cs.gpuLatencyMs); if (cs.visibleTriangles >= 0) A.vtris.push(cs.visibleTriangles); }
    if (!cs || cs.rendered !== 0) { if (this.lastDrawn != null && this.cur - this.lastDrawn < 1000) A.ddt.push(this.cur - this.lastDrawn); this.lastDrawn = this.cur; }
  }
  stop() {
    this.on = false; if (this.isNew) S0(this.S).statsConfig?.({ culled: false }); const A = this.a, S = this.S, cs = this.isNew ? S.gfx.core.stats : null, D = S.diag.finish() || {}, secs = (performance.now() - this.t0) / 1000;
    const p = (a, q) => r1(pct(a, q)), rate = (a) => r1(a.length / Math.max(1e-3, a.reduce((x, y) => x + y, 0) / 1000)), n = A.js.length || 1, c = document.getElementById('c') || document.querySelector('canvas');
    const dfps = rate(A.ddt);
    return { s: r1(secs), frames: A.js.length, drawn: A.ddt.length, fps: rate(A.dt), drawn_fps: dfps, ms_per_drawn: dfps ? r1(1000 / dfps) : null,
      dt_p50: p(A.dt, 0.5), dt_p90: p(A.dt, 0.9), ddt_p50: p(A.ddt, 0.5), ddt_p90: p(A.ddt, 0.9), ddt_max: r1(A.ddt.length ? Math.max(...A.ddt) : null),
      js_p50: p(A.js, 0.5), js_p90: p(A.js, 0.9), layers_p50: cs ? p(A.lay, 0.5) : null, core_p50: cs ? p(A.core, 0.5) : null, core_render_p50: cs ? p(A.ren, 0.5) : null, idle_p50: D.idle_p50 ?? null,
      backlog_fr_p50: cs ? p(A.bl, 0.5) : null, backlog_fr_max: cs && A.bl.length ? Math.max(...A.bl) : null, gpu_lat_p50: cs ? p(A.lat, 0.5) : D.gpu_lat_p50 ?? null, gpu_lat_max: cs ? r1(A.lat.length ? Math.max(...A.lat) : null) : D.gpu_lat_max ?? null,
      skipped: cs ? cs.skipped - this.sk0 : null, declined: cs ? (cs.declined ?? 0) - this.de0 : null,
      up_per_frame: r1((this.up.n - this.up0.n) / n), up_kb_per_frame: r1((this.up.b - this.up0.b) / 1024 / n), draws_p50: pct(A.draws, 0.5), tris_k_p50: Math.round((pct(A.tris, 0.5) || 0) / 1000), vis_tris_k_p50: A.vtris.length ? Math.round(pct(A.vtris, 0.5) / 1000) : null,
      canvas: c ? [c.width, c.height] : null, res: r1(S.perf?.scale) };
  }
}

// a pass's experiments (gfxCompare.js runPass, after the warm-up): x { S, F, route, fly, W, ctx, R (Classic's
// restriction), isNew, up, setText, alive, ids, prev (the run's earlier pass's warm-up result, if any) }
export async function experiments(x) {
  const { S, F, fly, isNew, up, setText, alive, ids } = x, g = isNew ? S.gfx.core.loop.gfx : null, L = isNew ? S.gfx.core.layers : null;
  const have = new Set(ids), plan = PLAN(isNew), out = { plan: [], runs: [], errors: [], warm: null };
  const P = new Probe(S, isNew, up); P.install();
  const t0 = performance.now(), secs = () => (performance.now() - t0) / 1000;
  const wait = async (ms) => { const t = performance.now(); while (performance.now() - t < ms) { alive(); if (S.F !== F) throw new Error('the flight ended during the diagnostics'); await frames(); } };
  const poseT = { A: A_T, B: B_T, C: C_T, route: 0 }; let at = null;
  const row = async (id, pose, set, base, phase) => {
    out.plan.push(id); alive(); setText(`${phase === 'warm' ? 'warming up' : `row ${out.runs.length + 1}`}: ${id}`); if (x.W) x.W.phase = `diag ${id}`; /* (the heartbeat says which) */
    if (pose !== at) { fly.mode = 'hold'; fly.holdT = poseT[pose]; await wait(at == null ? FIRST_SETTLE_MS : POSE_SETTLE_MS); at = pose; } /* (a new pose: streaming settles there first) */
    const undo = [];
    try {
      if (isNew) { const pol = set.policy, k = { pending2: 2, pending3: 3 }[pol]; if (pol) { g.framePolicy(k ? 'pending' : pol, k || 2); undo.push(() => g.framePolicy()); } }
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
      if (set.roads === false) { /* (the carriageway alone: New, layout.js ROADS; Classic, the layout's tarmac meshes, a fine chunk's and a block's) */
        if (isNew) { const Ly = await import('./gfx/layers/layout.js'); Ly.ROADS.on = false; undo.push(() => { Ly.ROADS.on = true; }); }
        else { const off = [], scan = () => [F.world.layout?.group, F.world.layout?.cliffGroup].forEach((g) => g?.traverse((o) => { if (o.isMesh && o.visible && (o.userData.lay === 'tarmac' || / tarmac$/.test(o.name || ''))) { o.visible = false; off.push(o); } }));
          scan(); const tm = setInterval(scan, 250); undo.push(() => { clearInterval(tm); for (const o of off) o.visible = true; }); }
      }
      if (set.ground === 'old' && isNew) { const G = await import('./gfx/layers/groundKit.js'); G.GROUND.old = true; undo.push(() => { G.GROUND.old = false; }); }
      if (set.split === false && isNew) { const B = await import('./gfx/layers/buildings.js'); B.NEAR_SPLIT.on = false; undo.push(() => { B.NEAR_SPLIT.on = true; }); }
      if (set.old && isNew) { const B = await import('./gfx/layers/buildings.js'); B.FACADE.old = true; undo.push(() => { B.FACADE.old = false; }); } /* (the wall cut's pieces with the programs before facade_lean: the same triangles through building_low_pl* / building_low*, buildings.js FACADE.old) */
      if (set.plain && isNew) { const Ly = await import('./gfx/layers/layout.js'); Ly.ROADS.plain = true; undo.push(() => { Ly.ROADS.plain = false; }); }
      if (set.vehLean === false && isNew) { const Vl = await import('./gfx/layers/vehicleLean.js'); Vl.LEAN.on = false; undo.push(() => { Vl.LEAN.on = true; }); }
      if (set.lamps === false && isNew) { const Rs = await import('./gfx/layers/roadStructures.js'); Rs.LAMPS.on = false; undo.push(() => { Rs.LAMPS.on = true; }); }
      if (set.pieces === false && isNew) { const Ly = await import('./gfx/layers/layout.js'); Ly.PIECES.on = false; undo.push(() => { Ly.PIECES.on = true; }); }
      if (set.farWalls === false && isNew) { const Cb = await import('./cityBuild.js'); Cb.FAR_WALLS.draw = false; undo.push(() => { Cb.FAR_WALLS.draw = true; }); } /* (#642 lod-far: the far cells' near lists) */
      if (set.split6 === false && isNew) { const Ly = await import('./gfx/layers/layout.js'), d0 = Ly.LEVELS.d; Ly.LEVELS.d = Infinity; undo.push(() => { Ly.LEVELS.d = d0; }); } /* (#642 lod-far: the near level everywhere) */
      if (set.vehLod === false && isNew) { const Vh = await import('./gfx/layers/vehicle.js'); Vh.VEH_LOD.on = false; undo.push(() => { Vh.VEH_LOD.on = true; }); }
      if (set.order === 'centre' && isNew) { const B = await import('./gfx/layers/buildings.js'); B.NEAR_FIRST.on = false; undo.push(() => { B.NEAR_FIRST.on = true; }); }
      else if (set.order && isNew) undo.push(reorder(g, set.order));
      if (set.route) { fly.t0 = F.t; fly.mode = 'run'; }
      await wait(set.route ? 500 : SETTLE_MS);
      const t = secs(), ld = cityLoaded(F); P.start();
      if (set.route) { while (F.t - fly.t0 < set.route) { alive(); if (S.F !== F) throw new Error('the flight ended mid-route'); await frames(); } }
      else await wait(MEASURE_MS);
      const r = P.stop(), ld2 = cityLoaded(F); r.id = id; r.pose = pose; r.set = set; r.t = Math.round(t * 10) / 10; r.phase = phase; if (base) r.base = true;
      r.loaded = ld.loaded && ld2.loaded; r.tall_q = ld.tall_q; /* (loaded only when it was so from the row's start to its end) */
      out.runs.push(r);
      return r;
    } catch (e) { if (P.on) P.stop(); if (String(e?.message) === 'stopped') throw e; out.errors.push(`${id}: ${String(e?.message || e).slice(0, 200)}`); if (S.F !== F) throw e; return null; }
    finally {
      for (const u of undo.reverse()) { try { u(); } catch (e) { out.errors.push(`${id} undo: ${String(e?.message || e).slice(0, 120)}`); } }
      if (set.route) { fly.mode = 'hold'; at = null; }
    }
  };
  try {
    if (isNew) g.framePolicy(); /* (the core's default, its own fences at depth 2: what the baselines measure) */
    // the warm-up: baselines at A until the city is loaded (cityLoaded), then one more (or the time limit)
    const bs = [], W = (out.warm = { state: 'loading', loaded_at_s: null, limit_s: WARM_MAX_S, rows: 0, s: null, baselines: bs });
    for (;;) {
      const b = await row('A base', 'A', {}, true, 'warm'); if (b?.ms_per_drawn) bs.push([b.ms_per_drawn, b.loaded ? 1 : 0, b.tall_q]);
      if (b?.loaded) { if (W.loaded_at_s != null) { W.state = 'loaded'; break; } W.loaded_at_s = b.t; }
      if (secs() >= WARM_MAX_S) { W.state = cityLoaded(F).loaded ? 'loaded' : 'loading'; W.timed_out = true; break; }
    }
    W.rows = out.runs.length; W.s = Math.round(secs());
    for (const [id, set, base] of plan) await row(id, id.startsWith('route') ? 'route' : id[0], set, !!base, 'main');
  } finally { P.uninstall(); fly.mode = 'hold'; fly.holdT = 0; if (isNew) { try { g.framePolicy(); } catch { /* core gone */ } } }
  out.ended = Date.now(); out.s = Math.round(secs());
  out.analysis = analyse(out.runs);
  return out;
}

// ---------- reading the rows (the results screen; tools/analytics/gfx_diag.py does the same) ----------
// state per row: whether the scene was loaded through it (r.loaded, cityLoaded), 'loaded' or 'loading'; every change
// of state marked (steps: the first loaded row is the step's). Each experiment against the mean of the baselines
// either side at the same pose in the same state (one side only: that one, marked); sides that disagree by more than
// DRIFT: 'drift', no reading.
export function analyse(runs) {
  const ms = (r) => r?.ms_per_drawn ?? null, st = (r) => (r.loaded ? 'loaded' : 'loading');
  const steps = runs.map((r, i) => i).filter((i) => i && st(runs[i]) !== st(runs[i - 1])), step = steps.length ? steps[0] : -1;
  const rows = runs.map((r, i) => {
    const o = { i, id: r.id, pose: r.pose, base: !!r.base, ms: ms(r), state: st(r), tall_q: r.tall_q ?? null };
    if (r.base || r.pose === 'route') return o;
    let a = null, b = null;
    const like = (q) => q.base && q.pose === r.pose && ms(q) && st(q) === o.state;
    for (let j = i - 1; j >= 0; j--) if (like(runs[j])) { a = runs[j]; break; }
    for (let j = i + 1; j < runs.length; j++) if (like(runs[j])) { b = runs[j]; break; }
    const sides = [a, b].filter(Boolean).map(ms); if (!sides.length || o.ms == null) return o;
    const ref = sides.reduce((x, y) => x + y, 0) / sides.length;
    o.ref = Math.round(ref * 10) / 10; o.delta = Math.round((o.ms - ref) * 10) / 10; o.ratio = Math.round((o.ms / ref) * 100) / 100;
    o.sides = sides.length; if (sides.length === 2 && Math.abs(sides[0] - sides[1]) > DRIFT * ref) o.flag = 'drift';
    else if (sides.length === 1) o.flag = 'one side';
    return o;
  });
  return { steps, step_row: step >= 0 ? step : null, step_after: step > 0 ? runs[step - 1]?.id : null, step_t: step >= 0 ? runs[step].t ?? null : null, rows };
}

// the results screen's tables (gfxCompare.js finished): one per pass, one row per experiment, read against its
// neighbouring baselines (analyse), the state of each row and where the step was
const COLS = [['drawn fps', 'drawn_fps'], ['ms / drawn', 'ms_per_drawn'], ['page fps', 'fps'], ['drawn p90', 'ddt_p90'], ['JS p50', 'js_p50'], ['core p50', 'core_p50'], ['idle p50', 'idle_p50'],
  ['backlog fr', 'backlog_fr_p50'], ['skipped', 'skipped'], ['uploads/fr', 'up_per_frame'], ['canvas', 'canvas']];
export function resultsHtml(R, esc) {
  const cell = 'style="padding:2px 6px;text-align:right;border-bottom:1px solid #334;white-space:nowrap"';
  const f = (v) => (v == null ? '–' : Array.isArray(v) ? v.join('×') : String(v));
  return Object.entries(R.passes || {}).map(([tag, p]) => {
    const D = p.diag; if (!D) return `<h3>${esc(tag)}: ${esc(p.error || 'no experiments')}</h3>`;
    const A = D.analysis || analyse(D.runs || [], null), Wm = D.warm;
    const warm = Wm ? `<p style="font-size:12px;opacity:.85">warm-up ${f(Wm.s)} s, ${f(Wm.rows)} rows: ${esc(Wm.state)}${Wm.loaded_at_s != null ? `, the city loaded at ${Wm.loaded_at_s} s` : ', the city still loading'}${Wm.timed_out ? ` (time limit ${Wm.limit_s} s)` : ''}</p>` : '';
    return `<h3 style="margin:14px 0 4px">${tag === 'N' ? 'New' : 'Classic (restricted to New\'s layers)'}</h3>${warm}${D.errors?.length ? `<p style="color:#f9b;font-size:12px">${esc(D.errors.join('; '))}</p>` : ''}<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12px"><tr><th style="text-align:left">row</th><th ${cell}>t s</th><th ${cell}>state</th><th ${cell}>vs base</th>${COLS.map(([l]) => `<th ${cell}>${l}</th>`).join('')}</tr>` +
      (D.runs || []).map((r, i) => { const a = A.rows[i] || {}, vs = a.ref != null ? `${a.delta > 0 ? '+' : ''}${a.delta} ms (×${a.ratio})${a.flag ? ' ' + a.flag : ''}` : r.base ? 'base' : '–';
        return `${(A.steps || []).includes(i) ? `<tr><td colspan="${COLS.length + 4}" style="color:#fc6;padding:2px 6px">— state change: ${esc(a.state)} from here —</td></tr>` : ''}<tr style="${r.base ? 'opacity:.75' : ''}"><td style="padding:2px 6px;border-bottom:1px solid #334;white-space:nowrap">${esc(r.id)}</td><td ${cell}>${f(r.t)}</td><td ${cell}>${f(a.state)}</td><td ${cell}>${esc(vs)}</td>${COLS.map(([, k]) => `<td ${cell}>${f(r[k])}</td>`).join('')}</tr>`; }).join('') + '</table></div>';
  }).join('') + '<p style="opacity:.7;font-size:12px">On the Mac: python3 tools/analytics/gfx_diag.py --device &lt;this device&gt;</p>';
}
