// The game's side of the log (kern/logbook.h), for as long as the flight is run in JavaScript (main.js): what of a flight the game knows is handed to it here, and the records it makes go to the page as
// events (kern/border/log.h; page/flightLog.js sends them). Also the 🐞 report's question for the black box (page/flightPage.js).
//   ctx, what the flight has from elsewhere: perf (the Governor: fps, level, scale), diag (diag.js), pacer (pacer.js), settings, renderer (its name), msaa, farCity(), canvas(), cockpit(), battery(), hidden(), now()
import { link as theLink } from './link.js';

const enc = new TextEncoder(), TEXT = 1 << 17, NOTE = 160;
// flight_perf (#388: where a device's frame goes): 'start': the first 10 s of flight; 'steady': 10 s once STEADY_AT s in, past the start's one-off building (streaming as you fly stays in)
const STEADY_AT = 60;
// streaming's lateness about the aircraft (#475: what should be there by now and isn't), a sample: the city's low tiles
// with buildings within LATE_CITY m not built (city: samples with any, city_late_pct; cityN: their count, summed; within lowR, the
// tiles it wants), the layout's chunks within LATE_BARE m with nothing drawn (bare) or within LATE_FINE m not drawn fine
// and the tree cells within LATE_TREES m with no trees drawn (flora: samples with any, flora_late_pct; floraN their count),
// those inside the trees' dense ring not drawn dense yet (thinN, flora_thin_avg) and Flora's queue (floraQ) (flora.js lateNow)
const LATE_CITY = 300, LATE_BARE = 900, LATE_FINE = 450, LATE_TREES = 900;

export class LogK {
  constructor(ctx, link = theLink) { this.ctx = ctx; this.link = link; this.p = 0; }
  open() { this.E = this.link.way.E; this.p = this.E.lgOf(this.link.way.p) >>> 0; }
  // the numbers, and strings one after another -> each one's bytes
  put(...v) { const at = this.E.lgIn(this.p) >>> 0, I = new Float64Array(this.E.memory.buffer, at, v.length); for (let i = 0; i < v.length; i++) I[i] = v[i]; }
  text(...s) { const at = this.E.lgText(this.p) >>> 0, B = new Uint8Array(this.E.memory.buffer, at, TEXT); let n = 0; return s.map((x) => { const r = enc.encodeInto(x, B.subarray(n)), k = r.read === x.length ? r.written : 0; n += k; return k; }); }
  json(...o) { return this.text(...o.map((x) => JSON.stringify(x))); }
  tell(f, ...a) { this.E[f](this.p, this.link.way.p, ...a); if (!this.ctx.crossing?.()) this.link.frame(); } // (across to the page at once; in a crossing already: with it)

  // ---- the black box. A line of it: what was said or done (nothing before the game is there: a flight's start clears it)
  log(kind, detail = '') {
    if (!this.p) return;
    if (typeof detail === 'number') { this.put(detail); const [k] = this.text(kind); this.E.lgSay(this.p, k, -1); return; }
    const [k, d] = this.text(kind, String(detail).slice(0, NOTE)); this.E.lgSay(this.p, k, d);
  }
  // the black box's last two minutes -> { path, events }
  report() { const a = this.link.ask('log.report'); this.link.frame(); return a.then(([text]) => (text ? JSON.parse(text) : {})); }

  // ---- a flight. f: main.js's (f.track: its setup, part of every record of it)
  flight(f, where, level, players) { this.put(level, players); const [t, w] = this.text(JSON.stringify(f.track), where.slice(0, NOTE)); this.E.lgFlight(this.p, t, w); }
  // each step of it (main.js stepFlight)
  step(f, ac, dtReal) { this.put(f.t, ac.x.x, ac.x.y, ac.x.z, ac.v.length(), ac.x.y - f.world.heightAt(ac.x.x, ac.x.z), ac.onGround ? 1 : 0, ac.alive().length, ac.dead ? 1 : 0, this.ctx.perf.level, dtReal); this.E.lgStep(this.p); }
  // each drawn frame of it (main.js governPerf)
  frame(f, dt, players) { this.put(dt, this.ctx.perf.fps, f.paused ? 1 : 0, this.ctx.perf.level, players, (this.ctx.now() - f.t0) / 1000); this.E.lgFrame(this.p); }
  // One flight_end per flight: outcome is how it ended (crash, mission result) or why it was left (hangar, restart, closed the app)
  flightEnd(f, exit) {
    if (f) this.perfDone(f, false); // (the first 10 s's frame times, if the flight ended before they were in)
    if (!f || f.tracked || !f.track) return; f.tracked = true;
    const C = this.ctx, s = f.ac.stats, d = f.ac.diag;
    const head = { renderer: C.renderer, outcome: f.outcome || exit, exit, end_title: f.endTitle ? f.endTitle.replace(/[^\w !:.-]/g, '').trim().slice(0, 40) : null }; // (outcome 'crashed' covers "Crashed!" and "Crash landing!")
    const tail = { ...C.diag.flightTake(), ...C.pacer.flightTake() }; // (flight_pace, flight_fif_*, flight_ip_*, flight_gt_pct: Settings > Frame pacing, pacer.js; flight_hitch_n, flight_hitches: the flight's worst frames, with when (since take-off), the turn so far and why, #469)
    this.put(s.airTime, s.maxSpeed, s.maxAlt, s.maxMach || 0, s.maxG, s.distance, s.landings, s.bestLanding ?? NaN, s.partsLost, d.nanResets, d.spinClamps, d.deepPens, d.maxPen, d.recovers, d.gearCollapses, C.perf.scale, (C.now() - f.t0) / 1000);
    this.tell('lgEnd', ...this.json(head, tail));
  }
  // part_lost (aircraft.js detach -> 'debris'): why (the hit, scrape, hard landing, over-G, wall... that broke it), where (the stunt park feature or the canyon jump phase, StuntSites.where), and the
  // vehicle's state at that moment. A wreck (the core destroyed) says it once, not once a part; at most 15 a flight
  partLost(f, e) {
    if (!this.E.lgPart(this.p, e.why === 'wreck' ? 1 : 0)) return;
    const ac = f.ac, c = e.cause || {}, w = f.world.stunts?.where?.(ac) || null;
    const [h] = this.json({ why: e.why, cause: c.why || 'unknown', part_ids: (e.ids || []).slice(0, 8), part_names: e.names.slice(0, 8), surf: c.surf ?? null, on_structure: c.stunt ?? null, site: w?.site ?? null, feature: w?.feature ?? null, loop_progress: w?.loop_progress ?? null, site_x: w?.x ?? null, site_z: w?.z ?? null });
    this.put(c.impact ?? NaN, c.limit ?? c.thr ?? NaN, f.t || 0, ac.v.length(), ac.g || 0, ac.up?.y ?? 1, ac.onGround ? 1 : 0, ac.stuntUp ? 1 : 0, ac.alive().length, this.ctx.perf.fps, f.dtReal || 0, f.timeScale ?? 1);
    this.tell('lgPartLost', h);
  }
  pens(key) { const [n] = this.text(key); this.E.lgPens(this.p, n); } // (a deep push-out, by the stunt feature)
  loop(made) { return !!this.E.lgLoop(this.p, made ? 1 : 0); } // -> whether this attempt is still sent
  // on_foot: act 'out' | 'in' | 'repair' (walked: m; back: parts put back on)
  onFoot(act, kind, walked = -1, back = -1) { this.put(walked, back); this.tell('lgFoot', ...this.json({ act, kind })); }
  // mission_done: what missions.js told of it
  mission(e) { if (e.type === 'raceDone') this.put(0, e.time); else this.put(1, e.crashed ? 1 : 0, e.score, e.crashed ? NaN : e.vs, e.onRwy ? 1 : 0); this.tell('lgMission'); }
  space(speed) { this.put(speed); this.tell('lgSpace'); }

  // ---- Auto quality: a frame of a flight on it, and after it the quality the next one starts with, by how this one ran (kern/run.h Govern::next) -> the new one, or null
  autoNote(tier, dt, struggling, full, gpuMs, steady) { this.put(tier, dt, struggling ? 1 : 0, full ? 1 : 0, gpuMs || 0, steady ? 1 : 0); this.E.lgAuto(this.p); }
  autoNext(tiers, now, next) {
    if (!this.E.lgAutoHow(this.p)) return null;
    const at = this.E.lgIn(this.p) >>> 0, [tier, active, bad, full, gpu, steady] = new Float64Array(this.E.memory.buffer, at, 6);
    if (tiers[tier] !== now) return null;
    const to = next({ tier: now, active, bad, full, gpu: Number.isNaN(gpu) ? null : gpu, steady: !!steady });
    if (to === now) return null;
    this.tell('lgAutoSay', ...this.json({ from: now, to })); return to;
  }

  // ---- flight_perf's window (window: 'start' | 'steady'; rec: the start's record, startStats.js). The frames' times and the lateness are kept and summed up by the game
  perfStart(f, rec, window) { const C = this.ctx; C.diag.start(); C.pacer.start(); this.E.lgPerf(this.p, window === 'steady' ? 1 : 0); f.perfRec = { rec, window }; }
  // a drawn frame of the window's, of ms. fstat: what main.js timed of the frame before
  perfFrame(f, ms, fstat) {
    const C = this.ctx; if (f.paused || C.hidden()) return; // (paused or in the background: not the device's frame rate)
    const ac = ms > 1000 ? null : f.ac, y = ac ? ac.x.y : 0, agl = ac ? y - f.world.heightAt(ac.x.x, ac.x.z) : 0, speed = ac ? ac.v.length() : 0; // (over 1 s: back from a tab switch, only counted)
    if (ac && this.E.lgPerfDue(this.p)) this.late(f.world, ac.x.x, ac.x.z); // (4 times a second of window)
    if (ms <= 1000) C.diag.probe();
    this.put(ms, fstat.js, fstat.rd, fstat.st, fstat.share, fstat.calls, fstat.tris, ac ? 1 : 0, y, agl, speed, ac?.x.x || 0, ac?.x.z || 0, C.cockpit() ? 1 : 0);
    if (this.E.lgPerfFrame(this.p)) this.perfDone(f, true);
  }
  undrawn() { this.E.lgUndrawn(this.p); }
  late(w, x, z) {
    const C = w.towns?.city, LY = w.layout, FL = w.flora;
    const city = C?.lateLow ? { late: !!C.lateLow(x, z, LATE_CITY), n: C.lateLow(x, z, C.lowR) } : null;
    const bare = !!LY?.lateNow && !!LY.lateNow(x, z, LATE_BARE).bare, coarse = !!LY?.lateNow && !!LY.lateNow(x, z, LATE_FINE).coarse;
    const fl = FL?.lateNow ? FL.lateNow(x, z, LATE_TREES) : null;
    this.put(city ? 1 : 0, city?.late ? 1 : 0, city?.n || 0, LY?.lateNow ? 1 : 0, bare ? 1 : 0, coarse ? 1 : 0, fl ? 1 : 0, fl?.late || 0, fl?.thin || 0, fl?.q || 0); this.E.lgLate(this.p);
    this.ctx.diag.poolSample(!!(city?.late || bare || coarse || fl?.late)); // (the pool idle while something's late: dispatch, not the workers' speed; diag.js idle_late_pct)
  }
  perfDone(f, complete) {
    const P = f.perfRec, C = this.ctx; if (!P) return; f.perfRec = null; const D = { ...C.diag.finish(), ...C.pacer.finish() };
    if (P.window === 'start') f.steadyAt = f.t + STEADY_AT; // (then the steady window, once: main.js frame)
    try {
      const R = P.rec, c = C.canvas();
      this.put(complete ? 1 : 0, C.perf.level, C.perf.scale);
      this.tell('lgPerfEnd', ...this.json({ renderer: C.renderer, location: R.location, kind: R.kind, world: R.world, quality_tier: R.quality_tier, gpu: R.gpu, cliff_detail: String(C.settings.cliffDetail), canvas_w: c.width, canvas_h: c.height, msaa: C.msaa, far_city: C.farCity() }, { ...D, ...C.battery() }));
    } catch (err) { console.warn('flight_perf', err); }
  }
}
