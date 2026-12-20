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
// Drift (G1's first tablet run, dmxv6fhl2): the tablet roughly halves its speed after about 90-120 s of sustained load,
// in both renderers (New's baseline 29.3 then 59.2 ms per drawn frame, Classic's 37.7 then 60.2), so a row is only
// comparable with rows taken in the same state. So:
//   - a BASELINE row (the pose as it is: New at its default frame policy, Classic as it is) between every two
//     experiment rows, and each experiment read only against the mean of the baselines either side of it (analyse():
//     the results screen; tools/analytics/gfx_diag.py the same); neighbours that disagree by more than DRIFT mark the
//     experiment as straddling a change of state;
//   - a WARM-UP at pose A that holds the load until the device is in its hot state, the state real play is in:
//     baselines alternating with the frame-policy rows (filament, always, pending3 in New; baselines only in Classic),
//     until a step up of STEP x over the lowest baseline was seen and the last STABLE_N baselines agree within TOL, or
//     the time limit (WARM_MAX_S; the second pass, the device already hot from the first, WARM_NEXT_S, and it needs no
//     step: STABLE_N agreeing baselines after WARM_MIN_S). The policy rows are thus taken cool and hot, labelled;
//   - every row's state (cool / hot / step) from the baselines' own trend (analyse), the step marked where it happened.
//   - then, hot: at pose A and at pose B, each family of layers hidden in turn (ground and layout, city, flora, traffic
//     and people, vehicle and crew, water and sky) and the half-pixel canvas, both renderers; New's A also all layer
//     updates frozen and the ground's draws first; then the route leg.
// Dropped from the first plan to keep the run near 8 minutes (each settled on the tablet already): the quarter canvas,
// freezing traffic / vehicle / flora alone (uploads cost no GPU time), sky first (+2%), the flush row, the policy rows at
// pose B and on the route (the warm-up's rows at A answer the policy question, cool and hot), the repeated end rows.
// Rows are 1 s settle + 3 s measured (were 1.5 + 5).
// Nothing here is in the game's normal frame path: the hooks are installed on the run's own objects and taken off at
// the end of each experiment; the canvas, the layers' visibility, the frame policy and draw orders are put back.
const SETTLE_MS = 1000, MEASURE_MS = 3000, ROUTE_S = 10, B_T = 0.3, FIRST_SETTLE_MS = 8000, POSE_SETTLE_MS = 2500;
const STEP = 1.3, TOL = 0.1, STABLE_N = 3, WARM_MAX_S = 100, WARM_NEXT_S = 45, WARM_MIN_S = 15, DRIFT = 0.15;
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
const POLICY_ROWS = [{ policy: 'filament' }, { policy: 'always' }, { policy: 'pending3' }];
/* (a pose's rows after the warm-up: [id, set] with a baseline before, between every two and after; set keys: policy
   ('filament' | 'always' | 'pending3'; none: the core's default, its own fences at depth 2), canvas (fraction of the
   pixels), hide (a GROUPS key), freeze (a FREEZE key), order ('groundFirst'), route (s of the route)) */
const EXPS = (pose, isNew) => [...Object.keys(GROUPS).map((g) => [`${pose} hide ${g}`, { hide: g }]), [`${pose} 1/2 px`, { canvas: 0.5 }],
  ...(isNew && pose === 'A' ? [['A freeze all', { freeze: 'all' }], ['A ground first', { order: 'groundFirst' }]] : [])];
function poseRows(pose, isNew) {
  const ex = EXPS(pose, isNew), out = [], b = () => [`${pose} base`, {}, true];
  for (let i = 0; i < ex.length; i += 2) { out.push(b()); out.push(...ex.slice(i, i + 2)); }
  out.push(b()); return out;
}
export const PLAN = (isNew) => [...poseRows('A', isNew), ...poseRows('B', isNew), ['route', { route: ROUTE_S }]];
export const STEPS = PLAN(true).length + PLAN(false).length; /* (after the warm-up's rows) */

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
// restriction), isNew, up, setText, alive, ids, prev (the run's earlier pass's warm-up result, if any) }
export async function experiments(x) {
  const { S, F, fly, isNew, up, setText, alive, ids } = x, g = isNew ? S.gfx.core.loop.gfx : null, L = isNew ? S.gfx.core.layers : null;
  const have = new Set(ids), plan = PLAN(isNew), out = { plan: [], runs: [], errors: [], warm: null };
  const P = new Probe(S, isNew, up); P.install();
  const t0 = performance.now(), secs = () => (performance.now() - t0) / 1000;
  const wait = async (ms) => { const t = performance.now(); while (performance.now() - t < ms) { alive(); if (S.F !== F) throw new Error('the flight ended during the diagnostics'); await frames(); } };
  const poseT = { A: A_T, B: B_T, route: 0 }; let at = null;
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
      if (set.order && isNew) undo.push(reorder(g, set.order));
      if (set.route) { fly.t0 = F.t; fly.mode = 'run'; }
      await wait(set.route ? 500 : SETTLE_MS);
      const t = secs(); P.start();
      if (set.route) { while (F.t - fly.t0 < set.route) { alive(); if (S.F !== F) throw new Error('the flight ended mid-route'); await frames(); } }
      else await wait(MEASURE_MS);
      const r = P.stop(); r.id = id; r.pose = pose; r.set = set; r.t = Math.round(t * 10) / 10; r.phase = phase; if (base) r.base = true; out.runs.push(r);
      return r;
    } catch (e) { if (P.on) P.stop(); if (String(e?.message) === 'stopped') throw e; out.errors.push(`${id}: ${String(e?.message || e).slice(0, 200)}`); if (S.F !== F) throw e; return null; }
    finally {
      for (const u of undo.reverse()) { try { u(); } catch (e) { out.errors.push(`${id} undo: ${String(e?.message || e).slice(0, 120)}`); } }
      if (set.route) { fly.mode = 'hold'; at = null; }
    }
  };
  try {
    if (isNew) g.framePolicy(); /* (the core's default, its own fences at depth 2: what the baselines measure) */
    // the warm-up: baselines at A, New's policy rows between them, until hot and steady (or the time limit)
    const prevHot = x.prev?.state === 'hot', limit = prevHot ? WARM_NEXT_S : WARM_MAX_S, bs = [];
    const W = (out.warm = { state: 'cool', step_at_s: null, limit_s: limit, carried: prevHot, rows: 0, s: null, baselines: bs });
    let stepAt = -1; /* (index in bs of the first baseline STEP x over the lowest before it) */
    for (let k = 0; ; k++) {
      const b = await row('A base', 'A', {}, true, 'warm'); const m = b?.ms_per_drawn;
      if (m) { bs.push(m); if (stepAt < 0 && bs.length >= 2 && m >= STEP * Math.min(...bs.slice(0, -1))) { stepAt = bs.length - 1; W.step_at_s = b.t; } }
      const tail = bs.slice(-STABLE_N), mean = tail.reduce((a, c) => a + c, 0) / (tail.length || 1), steady = tail.length === STABLE_N && tail.every((v) => Math.abs(v - mean) <= TOL * mean);
      const stepped = stepAt >= 0 && bs.length - stepAt >= STABLE_N; /* (STABLE_N baselines from the step on, all agreeing) */
      if (steady && (stepped || (prevHot && stepAt < 0 && secs() >= WARM_MIN_S))) { W.state = 'hot'; break; }
      if (secs() >= limit) { W.state = W.step_at_s != null ? 'hot' : prevHot ? 'hot' : 'cool'; W.timed_out = true; break; }
      if (isNew) { const [id, set] = [`A ${POLICY_ROWS[k % POLICY_ROWS.length].policy}`, POLICY_ROWS[k % POLICY_ROWS.length]]; await row(id, 'A', set, false, 'warm'); }
    }
    W.rows = out.runs.length; W.s = Math.round(secs());
    for (const [id, set, base] of plan) await row(id, id.startsWith('route') ? 'route' : id[0], set, !!base, 'main');
  } finally { P.uninstall(); fly.mode = 'hold'; fly.holdT = 0; if (isNew) { try { g.framePolicy(); } catch { /* core gone */ } } }
  out.ended = Date.now(); out.s = Math.round(secs());
  out.analysis = analyse(out.runs, x.prev);
  return out;
}

// ---------- reading the rows (the results screen; tools/analytics/gfx_diag.py does the same) ----------
// state per row from the baselines' own trend: a baseline STEP x or more over the cool baselines before it at its pose
// is 'hot' (a pose's first takes the state of the baseline before it; the pass's first is 'hot' when the earlier pass
// ended hot, carried, else 'cool'); an experiment takes its neighbouring baselines' state, 'step' when they differ;
// every change of state is marked (steps). Each experiment against the mean of the baselines either side at
// the same pose (one side only: that one, marked); sides that disagree by more than DRIFT: 'drift', no reading.
export function analyse(runs, prev) {
  const ms = (r) => r?.ms_per_drawn ?? null, bi = runs.map((r, i) => (r.base && ms(r) ? i : -1)).filter((i) => i >= 0);
  const carried = prev?.state === 'hot', bs = new Map(); let last = carried ? 'hot' : 'cool';
  /* (each baseline against the earlier ones at its pose: STEP x over their cool level is hot (only hot ones known: 1 /
     STEP under them is cool); a pose's first inherits the baseline before it) */
  for (const i of bi) {
    const same = bi.filter((j) => j < i && runs[j].pose === runs[i].pose), cool = same.filter((j) => bs.get(j) === 'cool').map((j) => ms(runs[j])), hot = same.filter((j) => bs.get(j) === 'hot').map((j) => ms(runs[j])), m = ms(runs[i]);
    bs.set(i, (last = !same.length ? last : cool.length ? (m >= STEP * Math.min(...cool) ? 'hot' : 'cool') : m <= Math.min(...hot) / STEP ? 'cool' : 'hot'));
  }
  const steps = bi.filter((k, n) => n && bs.get(k) !== bs.get(bi[n - 1])), step = steps.length ? steps[0] : -1, before = step >= 0 ? Math.max(-1, ...bi.filter((j) => j < step)) : -1;
  const state = (i) => { if (bs.has(i)) return bs.get(i); const a = bs.get([...bi].reverse().find((j) => j < i)), b = bs.get(bi.find((j) => j > i)); return a && b && a !== b ? 'step' : a || b || (carried ? 'hot' : 'cool'); };
  const rows = runs.map((r, i) => {
    const o = { i, id: r.id, pose: r.pose, base: !!r.base, ms: ms(r), state: state(i) };
    if (r.base || r.pose === 'route') return o;
    let a = null, b = null;
    for (let j = i - 1; j >= 0; j--) if (runs[j].base && runs[j].pose === r.pose && ms(runs[j])) { a = runs[j]; break; }
    for (let j = i + 1; j < runs.length; j++) if (runs[j].base && runs[j].pose === r.pose && ms(runs[j])) { b = runs[j]; break; }
    const sides = [a, b].filter(Boolean).map(ms); if (!sides.length || o.ms == null) return o;
    const ref = sides.reduce((x, y) => x + y, 0) / sides.length;
    o.ref = Math.round(ref * 10) / 10; o.delta = Math.round((o.ms - ref) * 10) / 10; o.ratio = Math.round((o.ms / ref) * 100) / 100;
    o.sides = sides.length; if (sides.length === 2 && Math.abs(sides[0] - sides[1]) > DRIFT * ref) o.flag = 'drift';
    else if (sides.length === 1) o.flag = 'one side';
    return o;
  });
  return { steps, step_row: step >= 0 ? step : null, step_after: before >= 0 ? runs[before]?.id : null, step_t: step >= 0 ? runs[step].t ?? null : null, carried, rows };
}

// the results screen's tables (gfxCompare.js finished): one per pass, one row per experiment, read against its
// neighbouring baselines (analyse), the state of each row and where the step was
const COLS = [['drawn fps', 'drawn_fps'], ['ms / drawn', 'ms_per_drawn'], ['page fps', 'fps'], ['drawn p90', 'ddt_p90'], ['JS p50', 'js_p50'], ['core p50', 'core_p50'],
  ['backlog fr', 'backlog_fr_p50'], ['skipped', 'skipped'], ['uploads/fr', 'up_per_frame'], ['canvas', 'canvas']];
export function resultsHtml(R, esc) {
  const cell = 'style="padding:2px 6px;text-align:right;border-bottom:1px solid #334;white-space:nowrap"';
  const f = (v) => (v == null ? '–' : Array.isArray(v) ? v.join('×') : String(v));
  return Object.entries(R.passes || {}).map(([tag, p]) => {
    const D = p.diag; if (!D) return `<h3>${esc(tag)}: ${esc(p.error || 'no experiments')}</h3>`;
    const A = D.analysis || analyse(D.runs || [], null), Wm = D.warm;
    const warm = Wm ? `<p style="font-size:12px;opacity:.85">warm-up ${f(Wm.s)} s, ${f(Wm.rows)} rows: ${esc(Wm.state)}${Wm.step_at_s != null ? `, step at ${Wm.step_at_s} s` : ', no step seen'}${Wm.carried ? ' (hot from the pass before)' : ''}${Wm.timed_out ? ` (time limit ${Wm.limit_s} s)` : ''}</p>` : '';
    return `<h3 style="margin:14px 0 4px">${tag === 'N' ? 'New' : 'Classic (restricted to New\'s layers)'}</h3>${warm}${D.errors?.length ? `<p style="color:#f9b;font-size:12px">${esc(D.errors.join('; '))}</p>` : ''}<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12px"><tr><th style="text-align:left">row</th><th ${cell}>t s</th><th ${cell}>state</th><th ${cell}>vs base</th>${COLS.map(([l]) => `<th ${cell}>${l}</th>`).join('')}</tr>` +
      (D.runs || []).map((r, i) => { const a = A.rows[i] || {}, vs = a.ref != null ? `${a.delta > 0 ? '+' : ''}${a.delta} ms (×${a.ratio})${a.flag ? ' ' + a.flag : ''}` : r.base ? 'base' : '–';
        return `${(A.steps || []).includes(i) ? `<tr><td colspan="${COLS.length + 4}" style="color:#fc6;padding:2px 6px">— state change: ${esc(a.state)} from here —</td></tr>` : ''}<tr style="${r.base ? 'opacity:.75' : ''}"><td style="padding:2px 6px;border-bottom:1px solid #334;white-space:nowrap">${esc(r.id)}</td><td ${cell}>${f(r.t)}</td><td ${cell}>${f(a.state)}</td><td ${cell}>${esc(vs)}</td>${COLS.map(([, k]) => `<td ${cell}>${f(r[k])}</td>`).join('')}</tr>`; }).join('') + '</table></div>';
  }).join('') + '<p style="opacity:.7;font-size:12px">On the Mac: python3 tools/analytics/gfx_diag.py --device &lt;this device&gt;</p>';
}
