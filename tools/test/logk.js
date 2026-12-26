// Node suite: what the game keeps about a flight (kern/logbook.h, kern/border/log.h, src/logK.js, src/page/flightLog.js) against the JavaScript it was (ref/logbook.js, ref/blackbox.js, ref/pacer.js): the same
// scripted flights of a plane, a car, a boat and a rocket (flown for real) into both, with all that goes into a record: parts lost, on foot, missions, space, Auto quality, frame windows and their lateness, the
// frame pacing, a 🐞 report in mid-flight. Every event's whole payload, in order, straight and with the link three frames late.
import * as THREE from 'three';
import { makeLink } from '../../src/link.js';
import { LogK } from '../../src/logK.js';
import { flightLog } from '../../src/page/flightLog.js';
import { Pacer, PACE_MODES } from '../../src/pacer.js';
import { Pacer as PacerRef } from './ref/pacer.js';
import { Blackbox } from './ref/blackbox.js';
import { oldLog } from './ref/logbook.js';
import { TIERS, nextTier } from '../../src/autoQuality.js';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { mulberry32 } from '../../src/noise.js';

export const nodeSuite = { files: ['kern/logbook.h', 'kern/border/log.h', 'kern/border.h', 'kern/pacer.h', 'src/logK.js', 'src/page/flightLog.js', 'src/pacer.js', 'src/link.js', 'tools/test/ref/logbook.js', 'tools/test/ref/blackbox.js', 'tools/test/logk.js'], headless: true };
const KINDS = { plane: 'Kestrel', car: 'Dune Buggy', boat: 'Speedboat', rocket: 'Rocket' };
export const cases = () => Object.keys(KINDS).flatMap((kind) => [0, 3].map((late) => ({ id: `${kind}, ${late} frames late`, kind, late, world: 'islands', cost: 4 })));

const clean = (x) => JSON.parse(JSON.stringify(x)); // (as analytics sends it)
// the same in every field (the order of the fields doesn't matter): -> '' or the first difference
function differ(a, b, at = '') {
  if (a === b) return '';
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return `${at}: ${JSON.stringify(b)?.slice(0, 120)}, not ${JSON.stringify(a)?.slice(0, 120)}`;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = differ(a[k], b[k], `${at}.${k}`); if (d) return d; }
  return '';
}
const WORDS = ['Gear down', 'Nice landing! 1.3 m/s', 'Bird strike! Left "wing" damaged', 'Smoke on!', 'a\\b\tc\nd', 'é ß 中 — ★☆', 'x'.repeat(150) + 'é'.repeat(30), '3', ''];

// what a flight has from elsewhere, one set for each side
function side(clock, gl) {
  const seen = [], S = {
    events: seen, pool: [], dn: 0, gl, perf: { fps: 60, level: 0, scale: 1, slow: false, struggling() { return this.slow; } }, analytics: { capture: (n, p) => seen.push(clean([n, p])) },
    diag: { start() {}, probe() {}, finish: () => ({ gpu_p50: ++S.dn + 0.5, loaf_n: null, jobs: { 'layout.fine': { n_live: S.dn } } }), poolSample: (l) => S.pool.push(l), flightTake: () => ({ flight_hitch_n: 2, flight_hitches: 'w:"é"\n🐞', flight_long: [1, 2] }) },
    rig: { mode: 'chase' }, renderer: { domElement: { width: 1280, height: 752 } }, document: { hidden: false }, performance: { now: () => clock.t }, settings: { quality: 'auto', cliffDetail: 'auto' }, net: { count: 0 }, tier: 'medium',
    LS: { got: [], set(k, v) { this.got.push(clean([k, v])); } },
  };
  return S;
}
const fakeGL = () => ({ done: new Set(), k: 0, SYNC_STATUS: 1, SIGNALED: 2, SYNC_GPU_COMMANDS_COMPLETE: 3, fenceSync() { return { n: this.k++ }; }, getSyncParameter(s) { return this.done.has(s.n) ? 2 : 0; }, deleteSync() {} });

export async function runCase(c) {
  const out = [], ok = (name, v, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!v, why: v ? '' : String(why) });
  const { worldAt } = await import('./node/world.mjs'), { makePresets } = await import('../../src/design.js'), { world, env } = await worldAt(c.world), was = Math.random;
  world.reset(); Math.random = mulberry32(5);
  try {
    const R = mulberry32(c.kind.length * 31 + c.kind.charCodeAt(0)), pick = (a) => a[Math.floor(R() * a.length)], clock = { t: 1000 };
    const link = makeLink(), lates = globalThis.SKY_LINK_LATE; globalThis.SKY_LINK_LATE = c.late;
    const O = side(clock, fakeGL()), N = side(clock, fakeGL()), fstat = { js: 0, rd: 0, st: 0, share: 0, calls: 0, tris: 0 }, gfxCore = { stats: { gpuMs: 0 } };
    const po = new PacerRef(O.gl), pn = new Pacer(N.gl), box = new Blackbox();
    const battery = () => ({ battery_pct: 57, charging: false });
    const old = oldLog({ analytics: O.analytics, bbox: box, diag: O.diag, pacer: po, perf: O.perf, settings: O.settings, renderer: O.renderer, rig: O.rig, RENDERER: 'new', MSAA: 4, FAR_ON: { on: true }, batteryInfo: battery, document: O.document, performance: O.performance, gfxCore, LS: O.LS, net: O.net, qualityTier: () => O.tier, autoTier: 'medium', fstat });
    const lb = new LogK({ perf: N.perf, diag: N.diag, pacer: pn, settings: N.settings, renderer: 'new', msaa: 4, farCity: () => true, canvas: () => N.renderer.domElement, cockpit: () => N.rig.mode === 'cockpit', battery, hidden: () => N.document.hidden, now: () => clock.t }, link);
    let autoTier = 'medium', perfKept = 0;
    flightLog(link, N.analytics.capture, () => perfKept++);
    try { await link.open(); } finally { globalThis.SKY_LINK_LATE = lates; }
    lb.open();
    const flush = () => { for (let i = 0; i < 20; i++) link.frame(); };

    const design = structuredClone(makePresets().find((p) => p.name === KINDS[c.kind])), say = (kind, t) => { box.log(kind, t); lb.log(kind, t); };
    const spots = (() => { const r = world.runway; if (c.kind !== 'boat') return r; for (let d = 200; d < 6000; d += 100) for (let a = 0; a < 6.3; a += 0.3) { const x = r.x + d * Math.cos(a), z = d * Math.sin(a); if (env.groundAt(x, z).type === 'water') return { x, z }; } return r; })();
    const reports = [], counts = { debris: 0, windows: 0, loops: 0, missions: 0 };
    for (let flight = 0; flight < 3; flight++) {
      const ac = new Aircraft(structuredClone(design), REALISM.arcade), air = c.kind === 'plane';
      const spawn = () => ac.spawn(env, new THREE.Vector3(spots.x, 0, spots.z || 0), 0, air ? { air: true, alt: 900, speed: 90 } : {}); spawn(); ac.engineRunning = true;
      let late = 0;
      const w = { heightAt: (x, z) => world.heightAt(x, z), stunts: { where: () => (late % 7 < 3 ? null : { site: 'park', feature: `ramp ${late % 16}`, loop_progress: (late % 9) / 8, x: late % 11 - 5.5, z: 3 }) },
        towns: { city: { lowR: 2000, lateLow: (x, z, D) => Math.floor(Math.abs(Math.sin(x * 0.013 + z * 0.007 + late) * (D / 200))) } }, layout: { lateNow: (x, z, D) => ({ bare: (late + D) % 5 === 0 ? 1 : 0, coarse: (late + D) % 3 === 0 ? 2 : 0 }) }, flora: { lateNow: (x) => ({ late: late % 4, thin: (late * 3) % 5, q: Math.abs(x) % 9 }) } };
      if (flight === 1) delete w.towns.city, delete w.layout, delete w.flora;
      const track = { location: 'islands', realism: 'arcade', mode: 'free', start: 'runway', time_of_day: 11, weather: 'clear', online: false, plane: `${design.name} "é"`, kind: c.kind, engine: true, design_hash: 'a1b2', base: null };
      const mk = () => ({ ac, world: w, track: { ...track }, kind: c.kind, t: 0 }), fo = mk(), fn = mk(), both = (f) => f(fo);
      fo.world = fn.world = w; clock.t += 500;
      for (const [S] of [[O], [N]]) Object.assign(S.perf, { fps: 60, level: flight, scale: 1, slow: false }), (S.net.count = flight), (S.tier = autoTier);
      old.flight(fo, `islands · ${track.plane}`); fn.t0 = clock.t; lb.flight(fn, `islands · ${track.plane}`, N.perf.level, N.net.count);
      const rec = { location: 'islands', kind: c.kind, world: 'new', quality_tier: 'medium', gpu: 'adreno' }, ro = { ...rec }, rn = { ...rec };
      const frames = [2600, 160, 0][flight];
      if (flight !== 2) { fo.perfRec = old.newPerfRec(ro, 'start'); lb.perfStart(fn, rn, 'start'); po.mode = pn.mode = PACE_MODES[flight + 1]; po.flightBegin(); pn.flightBegin(); }
      for (let i = 0; i < frames; i++) {
        const dt = pick([1 / 60, 1 / 30, 1 / 30, 0.05, 0.1, 0.1]), ms = dt * 1000; clock.t += ms; fo.t = fn.t = fo.t + dt; late = i >> 3; fo.dtReal = fn.dtReal = dt;
        const perf = { fps: 10 + R() * 70, level: i % 700 > 600 ? 2 : flight, scale: i % 900 > 500 ? 0.83 : 1, slow: i % 500 > 250 }; Object.assign(O.perf, perf); Object.assign(N.perf, perf);
        if (R() < 0.002) O.net.count = N.net.count = Math.floor(R() * 6);
        ac.setControls({ throttle: c.kind === 'car' && i % 400 > 300 ? 0 : 0.9, pitch: air && i > 900 ? -0.6 : air ? 0.05 * Math.sin(i / 50) : 0, roll: air ? 0.1 * Math.sin(i / 90) : 0, yaw: c.kind === 'boat' || c.kind === 'car' ? 0.4 * Math.sin(i / 60) : 0 });
        if (i % 700 === 650 || (ac.dead && i % 300 === 0)) spawn();
        ac.happened?.([]); ac.step(1 / 30, env);
        if (i === 500 || i === 1800) { const p = pick(ac.parts.filter((q) => q.alive && !q.p.core)); if (p) ac.breakPart(p.i, 'impact'); }
        // (the step's black box first, as main.js has it, then what came of the step)
        old.step(fo, ac, w, dt); lb.step(fn, ac, dt);
        for (const e of ac.events) if (e.type === 'debris') { counts.debris++; old.trackPartLost(fo, e); lb.partLost(fn, e); }
        ac.events.length = 0;
        if (R() < 0.004 || (flight === 0 && i > 2000 && i < 2030)) { // (made-up ones too: every way a cause can be, a wreck twice, past the 15th)
          const why = pick(['impact', 'overg', 'wreck', 'scrape']), e = { type: 'debris', why, ids: R() < 0.2 ? undefined : Array.from({ length: 1 + Math.floor(R() * 12) }, (_, k) => `p${k}`), names: ['Wing "L"', 'é', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'], cause: pick([undefined, { why: 'hard landing', impact: R() * 40, limit: R() * 30, surf: 'grass', stunt: true }, { impact: R() * 90, thr: R() * 20 }, { why: 'wall', limit: null }]) };
          old.trackPartLost(fo, e); lb.partLost(fn, e); counts.debris++;
        }
        if (R() < 0.03) say(pick(['toast', 'center', 'action', 'console_warn', 'console_error', 'js_error', 'hit', 'foot']), pick(WORDS));
        if (flight === 0 && i > 1500 && i < 1760) say('toast', `spam ${i}`); // (more than the 200 it keeps)
        if (R() < 0.01) { old.pens(fo, ac); lb.pens(w.stunts.where()?.feature || 'other'); }
        if (R() < 0.02) { const made = R() < 0.4, a = O.events.length; old.stuntEvent(fo, { event: 'loop_attempt', props: { outcome: made ? 'made' : 'fell' } }); const sent = O.events.length > a; O.events.length = a; counts.loops++; if (lb.loop(made) !== sent) ok('loop attempts sent or not', false, i); }
        if (i === 300) { const walker = { walked: 12.6 + flight }; old.onFootOut(fo); lb.onFoot('out', fn.kind); old.onFootRepair(fo, 3); lb.onFoot('repair', fn.kind, -1, 3); old.onFootIn(fo, walker); lb.onFoot('in', fn.kind, walker.walked); }
        if (i === 100 || i === 1000 || i === 1200) { const e = [{ type: 'raceDone', time: 83.4501 + flight }, { type: 'landingDone', crashed: false, score: 812, vs: 1.245, onRwy: true }, { type: 'landingDone', crashed: true, score: 0, vs: 9.9, onRwy: 0 }][counts.missions++ % 3]; (e.type === 'raceDone' ? old.rings : old.landing)(fo, e); lb.mission(e); }
        if (i === 400) { old.space(fo); lb.space(ac.v.length()); }
        // Auto quality, then the frame's windows and pacing
        gfxCore.stats.gpuMs = R() < 0.2 ? 0 : 3 + R() * 9;
        const steady = i % 800 > 400; if (i > 100) { old.autoNote(fo, dt, steady); lb.autoNote(TIERS.indexOf(N.tier), dt, N.perf.struggling(steady), N.perf.scale >= 1 && N.perf.level === 0, gfxCore.stats.gpuMs, steady); }
        fo.paused = fn.paused = i % 450 > 440; old.frame(fo, Math.min(0.1, dt)); lb.frame(fn, Math.min(0.1, dt), N.net.count);
        const done = Math.floor(R() * 3); for (const gl of [O.gl, N.gl]) { for (let k = 0; k < gl.k - done; k++) gl.done.add(k); }
        for (const P of [po, pn]) { if (P.tick(clock.t, clock.t + 1, true)) { P.begin(clock.t, clock.t + 1, i % 97 === 5 ? 1500 : ms); if (i % 23 === 7) P.undrawn(); else P.submit(); } }
        Object.assign(fstat, { js: R() * 20, rd: R() * 12, st: R() < 0.1 ? 0 : R() * 8, share: R(), calls: Math.floor(R() * 900), tris: Math.floor(R() * 3e6) });
        O.document.hidden = N.document.hidden = i % 620 > 610; O.rig.mode = N.rig.mode = i % 300 > 200 ? 'cockpit' : 'chase';
        const drawn = R() < 0.05 ? null : i % 231 === 100 ? 1700 : ms * (0.7 + 0.6 * R()); /* (no two alike: every quantile its own) */
        if (fo.perfRec) { if (drawn != null) old.perfFrame(fo, drawn); else if (!fo.paused && !O.document.hidden) fo.perfRec.undrawn++; } else if (fo.steadyAt != null && fo.t >= fo.steadyAt) { fo.steadyAt = null; fo.perfRec = old.newPerfRec(ro, 'steady'); counts.windows++; }
        if (fn.perfRec) { if (drawn != null) lb.perfFrame(fn, drawn, fstat); else if (!fn.paused && !N.document.hidden) lb.undrawn(); } else if (fn.steadyAt != null && fn.t >= fn.steadyAt) { fn.steadyAt = null; lb.perfStart(fn, rn, 'steady'); }
        if (i === 450 || i === 2400 || (flight === 1 && i === 100)) { // (the game is paused while the report's answered)
          const a = clean(box.dump()); let b = null; lb.report().then((x) => (b = x)); for (let k = 0; k < 40 && !b; k++) { link.frame(); await null; } reports.push([`flight ${flight} frame ${i}`, a, b]);
        }
        if (i % 3 === 0) link.frame();
        both(() => {});
      }
      // the flight's end, by each way there is
      const title = ['Kaboom! It’s in pieces.', 'Course complete: 83.4 s', undefined][flight]; if (title) { fo.endTitle = fn.endTitle = title; fo.outcome = fn.outcome = flight ? 'race_done' : 'destroyed'; }
      const exit = ['hangar', 'restart', 'closed'][flight]; old.trackFlightEnd(fo, exit); lb.flightEnd(fn, exit); old.trackFlightEnd(fo, exit); lb.flightEnd(fn, exit);
      O.settings.quality = N.settings.quality = 'auto';
      if (exit !== 'restart') { old.autoNext(fo); const t = lb.autoNext(TIERS, autoTier, nextTier); if (t) { autoTier = t; N.perf.scale = 1; N.perf.level = 0; } }
      flush(); ac.end();
    }
    flush();
    const names = (S) => S.events.map((e) => e[0]), count = (n) => names(N).filter((x) => x === n).length;
    ok('the same events, in the same order', names(O).join() === names(N).join(), `${names(N).join()} / ${names(O).join()}`);
    let bad = ''; for (let i = 0; i < O.events.length && !bad; i++) bad = differ(O.events[i][1], N.events[i]?.[1], `event ${i} (${O.events[i][0]})`);
    ok('every field of every event', !bad, bad);
    bad = ''; for (const [at, a, b] of reports) bad ||= b ? differ(a, b, at) : `${at}: no answer`;
    ok('the 🐞 report: the black box as it was', !bad && reports.length === 3, bad || reports.length);
    ok('the streamers asked and told the same', O.pool.join() === N.pool.join(), `${O.pool.length} ${N.pool.length}`);
    const long = reports.find((r) => r[0] === 'flight 0 frame 2400')?.[1], need = { part_lost: 8, flight_end: 3, on_foot: 3, mission_done: 4, space: 1, flight_perf: 3, auto_quality: 1 }, few = Object.entries(need).filter(([n, k]) => count(n) < k);
    const perfs = N.events.filter((e) => e[0] === 'flight_perf').map((e) => e[1]), seen = perfs.some((p) => p.complete) && perfs.some((p) => !p.complete) && perfs.some((p) => p.gaps > 0) && perfs.some((p) => p.undrawn_frames > 0) && perfs.some((p) => p.cockpit_share > 0) && perfs.some((p) => p.late_n > 10);
    ok('and the script did all of it', seen && !few.length && counts.windows >= 1 && counts.loops > 30 && long?.events.length === 200 && long.path[0][0] > 5 && count('part_lost') <= 45 && counts.debris > count('part_lost') && perfKept === count('flight_perf'), JSON.stringify({ perfs: perfs.map((p) => [p.complete, p.gaps, p.undrawn_frames, p.cockpit_share, p.late_n]), few, counts, events: long?.events.length, from: long?.path[0]?.[0], auto: count('auto_quality'), parts: count('part_lost'), perfKept }));
    ok('no faults, nothing lost', !link.faults && !link.P.lost, `${link.faults} ${link.P.lost}`);
    if (process.env.SKY_LOGK_SEEN) console.log(c.id, JSON.stringify({ n: names(N).reduce((m, x) => ((m[x] = (m[x] || 0) + 1), m), {}), counts }));
  } finally { Math.random = was; }
  return out;
}
