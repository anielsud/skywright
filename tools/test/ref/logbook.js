// The old record of a flight, as main.js had it before kern/logbook.h: its functions word for word, with what they took from the game's file handed in. (The black box: ref/blackbox.js; the pacer's counts:
// ref/pacer.js. For the suite logk.)
import { frameStats, PERF_WINDOW_MS } from '../../../src/startStats.js';
import { nextTier, V as AUTO_V } from '../../../src/autoQuality.js';

// H: { analytics, bbox, diag, pacer, perf, settings, renderer, rig, RENDERER, MSAA, FAR_ON, batteryInfo, document, performance, gfxCore, LS, net, qualityTier(), autoTier(), setAutoTier(t) }
export function oldLog(H) {
  const { analytics, bbox, diag, pacer, perf, settings, renderer, rig, RENDERER, MSAA, FAR_ON, batteryInfo, document, performance, gfxCore, LS, net, qualityTier } = H;
  let autoTier = H.autoTier, lastStart = null, lastPerf = null;
// a flight_perf window: frame times, and per frame the CPU (JS) time, the part of it spent drawing, draw calls and
// triangles (#388: where a device's frame goes). 'start': the first 10 s; 'steady': 10 s once STEADY_AT s in, past
// the start's one-off building (streaming as you fly stays in)
const STEADY_AT = 60;
const newPerfRec = (rec, window) => { diag.start(); pacer.start(); return { undrawn: 0, ms: [], js: [], gap: [], rd: [], st: [], share: [], calls: [], tris: [], alt: [], agl: [], spd: [], ck: 0, sum: 0, gaps: 0, late: { n: 0, at: 0, city: 0, cityN: 0, cityMax: 0, bare: 0, coarse: 0, flora: 0, floraN: 0, floraMax: 0, thinN: 0, floraQ: 0 }, rec, window }; };
const fstat = H.fstat;
function perfFrame(f, ms) {
  const P = f.perfRec; if (f.paused || document.hidden) return; // (paused or in the background: not the device's frame rate)
  if (ms > 1000) { P.gaps++; return; } // (back from a tab switch)
  const ac = f.ac; if (ac) { P.alt.push(ac.x.y); P.agl.push(ac.x.y - f.world.heightAt(ac.x.x, ac.x.z)); P.spd.push(ac.v.length()); P.x = ac.x.x; P.z = ac.x.z; } if (rig.mode === 'cockpit') P.ck++; // (where the window was flown: #463)
  if (ac && P.sum >= P.late.at) { P.late.at = P.sum + 250; lateSample(f.world, ac.x.x, ac.x.z, P.late); } // (4 times a second of window)
  diag.probe(); P.gap.push(Math.max(0, ms - fstat.js)); // (gap: this frame's interval less the JS of the frame it follows: the wait for anything else, paired frame by frame)
  P.ms.push(ms); P.sum += ms; P.js.push(fstat.js); P.rd.push(fstat.rd); P.st.push(fstat.st); P.share.push(fstat.share); P.calls.push(fstat.calls); P.tris.push(fstat.tris);
  if (P.sum >= PERF_WINDOW_MS) flightPerf(f, true);
}
// streaming's lateness about the aircraft (#475: what should be there by now and isn't), a sample: the city's low tiles
// with buildings within LATE_CITY m not built (city: samples with any, city_late_pct; cityN: their count, summed; within lowR, the
// tiles it wants), the layout's chunks within LATE_BARE m with nothing drawn (bare) or within LATE_FINE m not drawn fine
// and the tree cells within LATE_TREES m with no trees drawn (flora: samples with any, flora_late_pct; floraN their count),
// those inside the trees' dense ring not drawn dense yet (thinN, flora_thin_avg) and Flora's queue (floraQ) (flora.js lateNow)
const LATE_CITY = 300, LATE_BARE = 900, LATE_FINE = 450, LATE_TREES = 900;
function lateSample(w, x, z, L) {
  L.n++; const C = w.towns?.city, LY = w.layout;
  let late = false;
  if (C?.lateLow) { if (C.lateLow(x, z, LATE_CITY)) { L.city++; late = true; } const n = C.lateLow(x, z, C.lowR); L.cityN += n; L.cityMax = Math.max(L.cityMax, n); }
  if (LY?.lateNow) { if (LY.lateNow(x, z, LATE_BARE).bare) { L.bare++; late = true; } if (LY.lateNow(x, z, LATE_FINE).coarse) { L.coarse++; late = true; } }
  const FL = w.flora; if (FL?.lateNow) { const f = FL.lateNow(x, z, LATE_TREES); if (f.late) { L.flora++; late = true; } L.floraN += f.late; L.floraMax = Math.max(L.floraMax, f.late); L.thinN += f.thin; L.floraQ += f.q; }
  diag.poolSample(late); // (the pool idle while something's late: dispatch, not the workers' speed; diag.js idle_late_pct)
}
function flightPerf(f, complete) {
  const P = f.perfRec; if (!P) return; f.perfRec = null; const D = { ...diag.finish(), ...pacer.finish() };
  if (P.window === 'start') f.steadyAt = f.t + STEADY_AT; // (then the steady window, once: stepFlight)
  if (!P.ms.length) return;
  try {
    const med = (a) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; }, r1 = (v) => Math.round(v * 10) / 10;
    const R = P.rec, stats = { ...frameStats(P.ms), gaps: P.gaps, complete, perf_level: perf.level, res_scale: +perf.scale.toFixed(2), window: P.window,
      js_p50: r1(med(P.js)), render_p50: r1(med(P.rd)), stream_p50: r1(med(P.st)), stream_max: r1(Math.max(0, ...P.st)), share_p50: r1(med(P.share)), calls_p50: med(P.calls), tris_k_p50: Math.round(med(P.tris) / 1000), canvas_w: renderer.domElement.width, canvas_h: renderer.domElement.height, msaa: MSAA, far_city: FAR_ON.on,
      alt_m: P.alt.length ? Math.round(med(P.alt)) : null, agl_m: P.agl.length ? Math.round(med(P.agl)) : null, speed_kmh: P.spd.length ? Math.round(med(P.spd) * 3.6) : null, x: P.x != null ? Math.round(P.x) : null, z: P.z != null ? Math.round(P.z) : null, cockpit_share: r1(P.ck / P.ms.length), gap_p50: P.gap.length ? r1(med(P.gap)) : null,
      late_n: P.late.n, city_late_pct: P.late.n ? Math.round(100 * P.late.city / P.late.n) : null, city_backlog_avg: P.late.n ? r1(P.late.cityN / P.late.n) : null, city_backlog_max: P.late.cityMax, layout_bare_pct: P.late.n ? Math.round(100 * P.late.bare / P.late.n) : null, layout_coarse_pct: P.late.n ? Math.round(100 * P.late.coarse / P.late.n) : null, flora_late_pct: P.late.n ? Math.round(100 * P.late.flora / P.late.n) : null, flora_backlog_avg: P.late.n ? r1(P.late.floraN / P.late.n) : null, flora_backlog_max: P.late.floraMax, flora_thin_avg: P.late.n ? r1(P.late.thinN / P.late.n) : null, flora_q_avg: P.late.n ? r1(P.late.floraQ / P.late.n) : null, ...D, ...batteryInfo() }; // (medians over the window; x/z where it ended)
    stats.drawn_frames = P.ms.length; stats.undrawn_frames = P.undrawn; /* (G1: ms are drawn frames' intervals; undrawn: page frames the core skipped) */
    if (P.window === 'start') R.perf = stats; lastPerf = stats;
    analytics.capture('flight_perf', { renderer: RENDERER, location: R.location, kind: R.kind, world: R.world, quality_tier: R.quality_tier, gpu: R.gpu, cliff_detail: String(settings.cliffDetail), ...stats });
  } catch (err) { console.warn('flight_perf', err); }
}
// One flight_end per flight: outcome is how it ended (crash, mission result) or why it was left (hangar, restart, closed the app)
function trackFlightEnd(f, exit) {
  if (f) flightPerf(f, false); // (the first 10 s's frame times, if the flight ended before they were in)
  if (!f || f.tracked || !f.track) return; f.tracked = true;
  const s = f.ac.stats, secs = (performance.now() - f.t0) / 1000;
  analytics.capture('flight_end', {
    ...f.track, renderer: RENDERER, outcome: f.outcome || exit, exit, seconds: Math.round(secs), air_seconds: Math.round(s.airTime),
    max_speed_kmh: Math.round(s.maxSpeed * 3.6), max_alt_m: Math.round(s.maxAlt), max_mach: +(s.maxMach || 0).toFixed(2), max_g: +s.maxG.toFixed(1),
    distance_km: +(s.distance / 1000).toFixed(1), landings: s.landings, best_landing_ms: s.bestLanding == null ? null : +s.bestLanding.toFixed(2), parts_lost: s.partsLost,
    fps_avg: f.activeT > 1 ? Math.round(f.frames / f.activeT) : null, fps_low: Number.isFinite(f.fpsLow) ? Math.round(f.fpsLow) : null,
    quality_level: f.maxLevel, res_scale: +perf.scale.toFixed(2), players_max: f.playersMax,
    end_title: f.endTitle ? f.endTitle.replace(/[^\w !:.-]/g, '').trim().slice(0, 40) : null, // (outcome 'crashed' covers "Crashed!" and "Crash landing!")
    // physics health: numeric blow-ups reset, spin clamped (substeps), deep pushes out of a ramp/loop (tunnelling), deepest
    // penetration (m), bikes/cars set back on their wheels, gear/wheels collapsed; frames under 20 fps and the worst
    // frame
    diag: { ...f.ac.diag, maxPen: +f.ac.diag.maxPen.toFixed(2), slow_frames: f.slowFrames || 0, worst_frame_ms: Math.round(f.worstMs || 0) },
    deep_pen_at: f.penAt || null, // (frames with a deep push-out, by stunt feature: where the "glitch" jolts happen)
    loops_tried: f.loops?.tried || 0, loops_made: f.loops?.made || 0, parts_lost_events: f.partEvents || 0,
    ...diag.flightTake(), ...pacer.flightTake(), // (flight_pace, flight_fif_*, flight_ip_*, flight_gt_pct: Settings > Frame pacing, pacer.js)
    // (flight_hitch_n, flight_hitches: the flight's worst frames, with when (since take-off), the turn so far and why, #469)
  });
}
// A part came off (aircraft.js detach -> 'debris'): why (the hit, scrape, hard landing, over-G, wall... that broke it), where
// (the stunt park feature or the canyon jump phase, StuntSites.where), and the vehicle's state at that moment. A wreck
// (the core destroyed) sends one event, not one per part; at most 15 a flight.
function trackPartLost(f, e) {
  try { partLost(f, e); } catch (err) { console.warn('part_lost', err); } // (analytics never breaks a flight)
}
function partLost(f, e) {
  if (e.why === 'wreck') { if (f.wreckSent) return; f.wreckSent = true; }
  f.partEvents = (f.partEvents || 0) + 1; if (f.partEvents > 15) return;
  const ac = f.ac, c = e.cause || {}, w = f.world.stunts?.where?.(ac) || null, kmh = (v) => (v == null ? null : Math.round(v * 3.6));
  analytics.capture('part_lost', {
    ...f.track, why: e.why, cause: c.why || 'unknown', part_ids: (e.ids || []).slice(0, 8), part_names: e.names.slice(0, 8),
    impact_kmh: kmh(c.impact), limit_kmh: kmh(c.limit ?? c.thr), surf: c.surf ?? null, on_structure: c.stunt ?? null,
    site: w?.site ?? null, feature: w?.feature ?? null, loop_progress: w?.loop_progress ?? null, site_x: w?.x ?? null, site_z: w?.z ?? null,
    t: +(f.t || 0).toFixed(1), speed_kmh: kmh(ac.v.length()), g: +(ac.g || 0).toFixed(1), up_y: +(ac.up?.y ?? 1).toFixed(2), on_ground: !!ac.onGround,
    on_ramp: !!ac.stuntUp, parts_left: ac.alive().length, fps: Math.round(perf.fps), frame_ms: Math.round((f.dtReal || 0) * 1000), slowmo: (f.timeScale ?? 1) < 1,
  });
}
function stuntEvent(f, t) {
  if (t.event === 'loop_attempt') { const L = (f.loops ||= { tried: 0, made: 0 }); L.tried++; if (t.props.outcome === 'made') L.made++; if (L.tried > 30) return; }
  analytics.capture(t.event, { ...f.track, ...t.props, fps: Math.round(perf.fps) });
}
// how a flight on Auto runs (autoQuality.js nextTier), and the quality the next one gets for it, kept on this device
function autoNote(f, dt, steady) {
  const A = (f.auto ??= { tier: qualityTier(), active: 0, bad: 0, full: 0, gpus: [], steady, n: 0 }); A.active += dt;
  if (perf.struggling(steady)) A.bad += dt; if (perf.scale >= 1 && perf.level === 0) A.full += dt;
  if (A.n++ % 15 === 0 && gfxCore.stats?.gpuMs > 0 && A.gpus.length < 4000) A.gpus.push(gfxCore.stats.gpuMs);
}
function autoNext(f) {
  const A = f.auto; if (!A || settings.quality !== 'auto' || A.tier !== autoTier) return;
  const g = A.gpus.sort((a, b) => a - b), t = nextTier({ ...A, gpu: g.length > 20 ? g[g.length >> 1] : null });
  if (t === autoTier) return;
  LS.set('autoQuality', { v: AUTO_V, tier: t }); analytics.capture('auto_quality', { from: autoTier, to: t, active_s: Math.round(A.active), bad_s: Math.round(A.bad), gpu_ms: g.length ? +g[g.length >> 1].toFixed(1) : null });
  autoTier = t; perf.scale = 1; perf.level = 0;
}

  return {
    newPerfRec, perfFrame, flightPerf, trackFlightEnd, trackPartLost, stuntEvent, autoNote, autoNext,
    flight(f, where) { bbox.reset(); bbox.log('start', where); Object.assign(f, { t0: performance.now(), frames: 0, activeT: 0, fpsLow: Infinity, maxLevel: perf.level, playersMax: net.count }); },
    frame(f, dt) { const ms = dt * 1000;   { if (ms < 1000) { f.frames++; f.activeT += dt; } if (!f.paused && performance.now() - f.t0 > 8000 && ms < 1000) f.fpsLow = Math.min(f.fpsLow, perf.fps); f.maxLevel = Math.max(f.maxLevel, perf.level); if (net.count > f.playersMax) f.playersMax = net.count; } },
    step(f, ac, world, dtReal) {
  if (dtReal > 1 / 20) f.slowFrames = (f.slowFrames || 0) + 1; // (flight_end's slow_frames)
  f.worstMs = Math.max(f.worstMs || 0, dtReal * 1000); f.dtReal = dtReal;
  bbox.step({ t: f.t, x: ac.x.x, y: ac.x.y, z: ac.x.z, speed: ac.v.length(), agl: ac.x.y - world.heightAt(ac.x.x, ac.x.z), ground: !!ac.onGround, parts: ac.alive().length, dead: !!ac.dead, level: perf.level, ms: dtReal * 1000 });
    },
    pens(f, ac) { const k = f.world.stunts?.where?.(ac)?.feature || 'other', P = (f.penAt ||= {}); if (Object.keys(P).length < 12 || P[k]) P[k] = (P[k] || 0) + 1; },
    onFootOut(f) { analytics.capture('on_foot', { ...f.track, act: 'out', kind: f.kind }); },
    onFootIn(f, w) { analytics.capture('on_foot', { ...f.track, act: 'in', kind: f.kind, walked_m: Math.round(w.walked) }); },
    onFootRepair(f, back) { analytics.capture('on_foot', { ...f.track, act: 'repair', kind: f.kind, parts_back: back }); },
    rings(f, e) { analytics.capture('mission_done', { ...f.track, mission: 'rings', seconds: +e.time.toFixed(1) }); },
    landing(f, e) { analytics.capture('mission_done', { ...f.track, mission: 'landing', crashed: !!e.crashed, score: e.score, sink_ms: e.crashed ? null : +e.vs.toFixed(2), on_runway: !!e.onRwy }); },
    space(f) { analytics.capture('space', { ...f.track, speed_kmh: Math.round(f.ac.v.length() * 3.6) }); },
  };
}
