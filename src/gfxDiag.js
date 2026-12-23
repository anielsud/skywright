// Renderer diagnostics (#642 G1): Settings > Developer > "Renderer diagnostics". What the renderer costs on this device,
// at every quality, and what each of Ultra's features costs, so that Medium and High can be made of the features worth
// their price. One pass a quality (PASSES), Low first and Ultra last (a device that cannot run Ultra keeps the rest).
// The run's machinery (restarts, watchdogs, settings restored, the banner and Stop, the results screen, one analytics
// event: gfx_diag) is gfxCompare.js's; this module is loaded only by such a run (and its results screen).
//
// A pass holds the plane at two fixed poses (A: 150 m over Sixth Avenue; B: 35 m, street level). It WARMS UP at A until the
// city is loaded (cityLoaded: the real signal, not a timing guess) or WARM_MAX_S. Then:
//   - Low, High: the view as it is, and at half the pixels: what the quality costs, and how much of it is pixels
//     (Low also: LAYERS, the big layers hidden one at a time, as Medium).
//     What only a restart changes (how many trees, how fine the walls' relief, the ground's grid, texture sizes) shows as
//     the difference between the qualities less the features priced below;
//   - Medium, Ultra: PRICES_M, PRICES, each toggling ONE feature.
// A tablet flies Low and Medium only (passesFor).
// A BASELINE row (the view as it is) stands between every two experiments, and each experiment is read only against the
// mean of the baselines either side of it in the same state (analyse(): the results screen; tools/analytics/gfx_diag.py
// the same); neighbours that disagree by more than DRIFT: no reading. Rows are 1 s settle + 3 s measured.
// Every pass draws the same number of pixels (Settings > Resolution at 100%: gfxCompare.js writePass).
//
// Two measures: gpu_p50, the core's GPU timer (the Macs have one; the frame rate there stops at the screen's), and
// ms_per_drawn, 1000 / drawn frames a second: the GPU's time a frame where the GPU is the limit (the tablet: no timer).
// A run is read by the timer when its rows have it. A GPU that is not busy slows its own clock, so a price from the
// timer is a guide on a machine that holds its frame rate, not a sum to add up.
// Nothing here is in the game's normal frame path: every switch is put back at the end of its row.
const SETTLE_MS = 1000, MEASURE_MS = 3000, B_T = 0.3, FIRST_SETTLE_MS = 8000, POSE_SETTLE_MS = 2500;
const WARM_MAX_S = 120, DRIFT = 0.15;
// the scene loaded (see the top): the city's tall groups all in, World.later's jobs done. Also
// low_q (reported, not part of loaded): the low tiles queued or arriving, which stream with the camera. Shared with
// gfxCompare.js's city hold and its per-leg route state
export function cityLoaded(F) {
  const W = F?.world, c = W?.towns?.city; if (!W) return { loaded: false, tall_q: null };
  const q = (c?.tallQ?.length || 0) + (c?.tallJob ? 1 : 0) + (c?.tallArr?.length || 0), later = W.later?.length || 0;
  const low = (c?.queue?.length || 0) + (c?.lowArr?.length || 0);
  return { loaded: q === 0 && !later, tall_q: q, later, low_q: low };
}
export const A_T = 20; /* (pose A, s along the route: gfxCompare.js holds the plane there from the flight's start, so the loading screen and the warm-up settle it) */
/* one pass a quality; the run's order (gfxCompare.js) */
export const PASSES = ['low', 'medium', 'high', 'ultra'].map((q) => ({ tag: q[0].toUpperCase(), quality: q }));
const TREES = ['world.flora.group', 'canopy', 'world.flora.cover'], ROOFTOPS = ['world.towns.city.furn'];
/* [name, set]; set keys: canvas (fraction of the pixels), hide (layers), shadows (false, or another quality's settings), post
   (false: bloom, the grade, the vignette and FXAA), screen (Layers.setScreen), rays (the sun's shafts put on: at noon the
   sun is behind these views, so they are priced by adding them), ground (Layers.setGround), look (Layers.setLook), relief */
const HALF = ['1/2 px', { canvas: 0.5 }];
/* (Low and Medium, the tablet's: the big layers one at a time, and hardly any pixels: what is left there is geometry and the
   page. What a layer hides is drawn instead, so its row is the least it costs; and drawn frames stop at the screen's rate: a
   row at ~16.7 ms says "at least this much") */
const LAYERS = [['no near city', { hide: ['world.towns.city', ...ROOFTOPS] }], ['no far city', { hide: ['world.towns.city.far', 'farCity', 'farfield'] }],
  ['no ground', { hide: ['world.layout.group', 'world.terrain', 'world.tiles.group', 'world.patch'] }], ['no bridges or raised roads', { hide: ['world.roadGroup.structures', 'world.layout.structures', 'world.towns.bridges', 'world.towns.landmarks'] }],
  ['no water or sky', { hide: ['world.water', 'world.sky', 'world.clouds.mesh'] }], ['1/16 px', { canvas: 1 / 16 }]];
const PRICES = [['no shadows', { shadows: false }], ["High's shadows", { shadows: 'high' }], ["Medium's shadows", { shadows: 'medium' }],
  ['no bloom, grade, FXAA', { post: false }], ['with sun shafts', { rays: true }],
  ['no paving', { ground: { pave: 0 } }], ['no sky light on walls', { look: { env: 0, glass: 0 } }], ['no wall relief', { relief: false }],
  ['no rooftop tanks and units', { hide: ROOFTOPS }], ['no trees or grass', { hide: TREES }], HALF];
/* (Medium's own: it has no shadow map and no post-processing to turn off) */
const PRICES_M = [['no wall relief', { relief: false }], ['no rooftop tanks and units', { hide: ROOFTOPS }], ['no trees or grass', { hide: TREES }], ['no cars', { hide: ['traffic.cars', 'traffic.signals'] }],
  ['no people or signs', { hide: ['world.crowd.group', 'world.towns.signs'] }], HALF, ...LAYERS]; /* (paving and the walls' sky light: ~0 on the tablet, 1.443.0) */
const EXPS = { low: [HALF, ['no trees or grass', { hide: TREES }], ...LAYERS], medium: PRICES_M, high: [HALF], ultra: PRICES };
/* (a pose's rows after the warm-up: [id, set, base]: a baseline before, between every two and after) */
function poseRows(pose, ex) {
  const out = [], b = () => [`${pose} base`, {}, true];
  for (let i = 0; i < ex.length; i += 2) { out.push(b()); out.push(...ex.slice(i, i + 2).map(([k, set]) => [`${pose} ${k}`, set])); }
  out.push(b()); return out;
}
export const PLAN = (quality) => ['A', 'B'].flatMap((p) => poseRows(p, EXPS[quality]));
/* the passes a device flies: a tablet Low and Medium only (High and Ultra run at 6-9 frames a second there, dmxy5bpg2) */
export const passesFor = (touch) => (touch ? PASSES.slice(0, 2) : PASSES);
export const stepsOf = (P) => P.reduce((n, p) => n + PLAN(p.quality).length, 0); /* (after the warm-ups' rows) */

const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
const S0 = (S) => S.gfx.core.loop?.gfx || {}; /* (the core's gfx object, New) */
const pct = (a, p) => { if (!a.length) return null; const b = Float64Array.from(a).sort(); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
const frames = (n = 1) => new Promise((r) => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });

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
    this.a = { dt: [], ddt: [], js: [], lay: [], core: [], ren: [], bl: [], lat: [], draws: [], tris: [], vtris: [], gpu: [] }; this.prevNow = null; this.lastDrawn = null;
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
    if (cs) { A.lay.push(this.lay || 0); A.core.push(cs.cpuMs); A.ren.push(cs.renderMs); A.bl.push(cs.frame - cs.gpuDoneFrame); if (cs.gpuLatencyMs >= 0) A.lat.push(cs.gpuLatencyMs); if (cs.gpuMs > 0) A.gpu.push(cs.gpuMs); if (cs.visibleTriangles >= 0) A.vtris.push(cs.visibleTriangles); }
    if (!cs || cs.rendered !== 0) { if (this.lastDrawn != null && this.cur - this.lastDrawn < 1000) A.ddt.push(this.cur - this.lastDrawn); this.lastDrawn = this.cur; }
  }
  stop() {
    this.on = false; if (this.isNew) S0(this.S).statsConfig?.({ culled: false }); const A = this.a, S = this.S, cs = this.isNew ? S.gfx.core.stats : null, D = S.diag.finish() || {}, secs = (performance.now() - this.t0) / 1000;
    const p = (a, q) => r1(pct(a, q)), rate = (a) => r1(a.length / Math.max(1e-3, a.reduce((x, y) => x + y, 0) / 1000)), n = A.js.length || 1, c = document.getElementById('c') || document.querySelector('canvas');
    const dfps = rate(A.ddt);
    return { s: r1(secs), frames: A.js.length, drawn: A.ddt.length, fps: rate(A.dt), drawn_fps: dfps, ms_per_drawn: dfps ? r1(1000 / dfps) : null, gpu_p50: r2(pct(A.gpu, 0.5)), gpu_p90: r2(pct(A.gpu, 0.9)),
      dt_p50: p(A.dt, 0.5), dt_p90: p(A.dt, 0.9), ddt_p50: p(A.ddt, 0.5), ddt_p90: p(A.ddt, 0.9), ddt_max: r1(A.ddt.length ? Math.max(...A.ddt) : null),
      js_p50: p(A.js, 0.5), js_p90: p(A.js, 0.9), layers_p50: cs ? p(A.lay, 0.5) : null, core_p50: cs ? p(A.core, 0.5) : null, core_render_p50: cs ? p(A.ren, 0.5) : null, idle_p50: D.idle_p50 ?? null,
      backlog_fr_p50: cs ? p(A.bl, 0.5) : null, backlog_fr_max: cs && A.bl.length ? Math.max(...A.bl) : null, gpu_lat_p50: cs ? p(A.lat, 0.5) : D.gpu_lat_p50 ?? null, gpu_lat_max: cs ? r1(A.lat.length ? Math.max(...A.lat) : null) : D.gpu_lat_max ?? null,
      skipped: cs ? cs.skipped - this.sk0 : null, declined: cs ? (cs.declined ?? 0) - this.de0 : null,
      up_per_frame: r1((this.up.n - this.up0.n) / n), up_kb_per_frame: r1((this.up.b - this.up0.b) / 1024 / n), draws_p50: pct(A.draws, 0.5), tris_k_p50: Math.round((pct(A.tris, 0.5) || 0) / 1000), vis_tris_k_p50: A.vtris.length ? Math.round(pct(A.vtris, 0.5) / 1000) : null,
      canvas: c ? [c.width, c.height] : null, res: r2(S.perf?.scale) };
  }
}

// a pass's experiments (gfxCompare.js runPass): x { S, F, fly, W, isNew, up, setText, alive, ids, quality }
export async function experiments(x) {
  const { S, F, fly, isNew, up, setText, alive, ids } = x, g = isNew ? S.gfx.core.loop.gfx : null, L = isNew ? S.gfx.core.layers : null;
  const have = new Set(ids), plan = PLAN(x.quality), out = { plan: [], runs: [], errors: [], warm: null };
  const P = new Probe(S, isNew, up); P.install();
  const t0 = performance.now(), secs = () => (performance.now() - t0) / 1000;
  const wait = async (ms) => { const t = performance.now(); while (performance.now() - t < ms) { alive(); if (S.F !== F) throw new Error('the flight ended during the diagnostics'); await frames(); } };
  const poseT = { A: A_T, B: B_T }; let at = null;
  const row = async (id, pose, set, base, phase) => {
    out.plan.push(id); alive(); setText(`${phase === 'warm' ? 'warming up' : `row ${out.runs.length + 1}`}: ${id}`); if (x.W) x.W.phase = `diag ${id}`; /* (the heartbeat says which) */
    if (pose !== at) { fly.mode = 'hold'; fly.holdT = poseT[pose]; await wait(at == null ? FIRST_SETTLE_MS : POSE_SETTLE_MS); at = pose; } /* (a new pose: streaming settles there first) */
    const undo = [];
    try {
      if (set.canvas) undo.push(canvasAt(S, set.canvas));
      if (set.hide) { const was = set.hide.filter((k) => have.has(k)).map((k) => [k, L.isShown(k)]); for (const [k] of was) L.show(k, false); undo.push(() => { for (const [k, on] of was) L.show(k, on); }); }
      if (set.shadows != null) {
        const { SHADOWS } = await import('./gfx/quality.js'); if (!L.sh || !L.shOn) throw new Error('no shadows to change');
        g.shadows(!!set.shadows, set.shadows ? SHADOWS[set.shadows] : L.sh); undo.push(() => g.shadows(true, L.sh)); /* (the core's switch itself: the layers' state stays as the quality set it) */
      }
      if (set.post === false) { L.setPost(false); undo.push(() => L.setPost(true)); }
      if (set.screen) { const was = L.setScreen({}); L.setScreen(set.screen); undo.push(() => L.setScreen(was)); }
      if (set.rays) { const P = S.post, own = Object.hasOwn(P, 'shafts'), f = P.shafts; P.shafts = function () { this.rays.uv.set(0.5, 0.75); this.rays.k = 0.6; }; undo.push(() => { if (own) P.shafts = f; else delete P.shafts; }); }
      if (set.ground) { const was = L.setGround({}); L.setGround(set.ground); undo.push(() => L.setGround(was)); }
      if (set.look) { const { LOOK } = await import('./gfx/quality.js'), was = { env: LOOK.env, glass: LOOK.glass }; L.setLook(set.look); undo.push(() => L.setLook(was)); }
      if (set.relief === false) { const B = await import('./gfx/layers/buildings.js'); B.RELIEF.on = false; undo.push(() => { B.RELIEF.on = true; }); }
      await wait(SETTLE_MS);
      const t = secs(), ld = cityLoaded(F); P.start();
      await wait(MEASURE_MS);
      const r = P.stop(), ld2 = cityLoaded(F); r.id = id; r.pose = pose; r.set = set; r.t = Math.round(t * 10) / 10; r.phase = phase; if (base) r.base = true;
      r.loaded = ld.loaded && ld2.loaded; r.tall_q = ld.tall_q; /* (loaded only when it was so from the row's start to its end) */
      out.runs.push(r);
      return r;
    } catch (e) { if (P.on) P.stop(); if (String(e?.message) === 'stopped') throw e; out.errors.push(`${id}: ${String(e?.message || e).slice(0, 200)}`); if (S.F !== F) throw e; return null; }
    finally {
      for (const u of undo.reverse()) { try { u(); } catch (e) { out.errors.push(`${id} undo: ${String(e?.message || e).slice(0, 120)}`); } }
    }
  };
  try {
    if (isNew) g.framePolicy(); /* (the core's default, its own fences at depth 2: what the baselines measure) */
    // the warm-up: baselines at A until the city is loaded (cityLoaded), then one more (or the time limit)
    const bs = [], W = (out.warm = { state: 'loading', loaded_at_s: null, limit_s: WARM_MAX_S, rows: 0, s: null, baselines: bs });
    for (;;) {
      const b = await row('A base', 'A', {}, true, 'warm'); if (b?.ms_per_drawn) bs.push([b.gpu_p50 ?? b.ms_per_drawn, b.loaded ? 1 : 0, b.tall_q]);
      if (b?.loaded) { if (W.loaded_at_s != null) { W.state = 'loaded'; break; } W.loaded_at_s = b.t; }
      if (secs() >= WARM_MAX_S) { W.state = cityLoaded(F).loaded ? 'loaded' : 'loading'; W.timed_out = true; break; }
    }
    W.rows = out.runs.length; W.s = Math.round(secs());
    for (const [id, set, base] of plan) await row(id, id[0], set, !!base, 'main');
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
  const timer = runs.length > 0 && runs.every((r) => r.gpu_p50 != null), ms = (r) => (timer ? r?.gpu_p50 : r?.ms_per_drawn) ?? null, st = (r) => (r.loaded ? 'loaded' : 'loading');
  const steps = runs.map((r, i) => i).filter((i) => i && st(runs[i]) !== st(runs[i - 1])), step = steps.length ? steps[0] : -1;
  const rows = runs.map((r, i) => {
    const o = { i, id: r.id, pose: r.pose, base: !!r.base, ms: ms(r), state: st(r), tall_q: r.tall_q ?? null };
    if (r.base) return o;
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
  return { by: timer ? 'gpu' : 'drawn', steps, step_row: step >= 0 ? step : null, step_after: step > 0 ? runs[step - 1]?.id : null, step_t: step >= 0 ? runs[step].t ?? null : null, rows };
}

// the results screen's tables (gfxCompare.js finished): one per pass, one row per experiment, read against its
// neighbouring baselines (analyse), the state of each row and where the step was
const COLS = [['GPU ms', 'gpu_p50'], ['drawn fps', 'drawn_fps'], ['ms / drawn', 'ms_per_drawn'], ['page fps', 'fps'], ['drawn p90', 'ddt_p90'], ['JS p50', 'js_p50'], ['core p50', 'core_p50'], ['idle p50', 'idle_p50'],
  ['backlog fr', 'backlog_fr_p50'], ['skipped', 'skipped'], ['uploads/fr', 'up_per_frame'], ['canvas', 'canvas']];
export function resultsHtml(R, esc) {
  const cell = 'style="padding:2px 6px;text-align:right;border-bottom:1px solid #334;white-space:nowrap"';
  const f = (v) => (v == null ? '–' : Array.isArray(v) ? v.join('×') : String(v));
  return Object.entries(R.passes || {}).map(([tag, p]) => {
    const D = p.diag; if (!D) return `<h3>${esc(tag)}: ${esc(p.error || 'no experiments')}</h3>`;
    const A = D.analysis || analyse(D.runs || [], null), Wm = D.warm;
    const warm = Wm ? `<p style="font-size:12px;opacity:.85">warm-up ${f(Wm.s)} s, ${f(Wm.rows)} rows: ${esc(Wm.state)}${Wm.loaded_at_s != null ? `, the city loaded at ${Wm.loaded_at_s} s` : ', the city still loading'}${Wm.timed_out ? ` (time limit ${Wm.limit_s} s)` : ''}</p>` : '';
    return `<h3 style="margin:14px 0 4px">${esc(PASSES.find((q) => q.tag === tag)?.quality || tag)}, read by ${A.by === 'gpu' ? 'the GPU timer' : 'drawn frames'}</h3>${warm}${D.errors?.length ? `<p style="color:#f9b;font-size:12px">${esc(D.errors.join('; '))}</p>` : ''}<div style="overflow-x:auto"><table style="border-collapse:collapse;font-size:12px"><tr><th style="text-align:left">row</th><th ${cell}>t s</th><th ${cell}>state</th><th ${cell}>vs base</th>${COLS.map(([l]) => `<th ${cell}>${l}</th>`).join('')}</tr>` +
      (D.runs || []).map((r, i) => { const a = A.rows[i] || {}, vs = a.ref != null ? `${a.delta > 0 ? '+' : ''}${a.delta} ms (×${a.ratio})${a.flag ? ' ' + a.flag : ''}` : r.base ? 'base' : '–';
        return `${(A.steps || []).includes(i) ? `<tr><td colspan="${COLS.length + 4}" style="color:#fc6;padding:2px 6px">— state change: ${esc(a.state)} from here —</td></tr>` : ''}<tr style="${r.base ? 'opacity:.75' : ''}"><td style="padding:2px 6px;border-bottom:1px solid #334;white-space:nowrap">${esc(r.id)}</td><td ${cell}>${f(r.t)}</td><td ${cell}>${f(a.state)}</td><td ${cell}>${esc(vs)}</td>${COLS.map(([, k]) => `<td ${cell}>${f(r[k])}</td>`).join('')}</tr>`; }).join('') + '</table></div>';
  }).join('') + '<p style="opacity:.7;font-size:12px">On the Mac: python3 tools/analytics/gfx_diag.py --device &lt;this device&gt;</p>';
}
