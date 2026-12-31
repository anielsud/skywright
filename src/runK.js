// The run of the game, the game's side (kern/run.h, which decides it all): here are the page's bits it can't reach yet, done when it says so (`does`), and the order of a frame. The page has one crossing a frame
// (main.js), and the whole of the game's frame happens in it, between what the page says and what goes back (`hook`), so what is shown is that very frame's.
//   G, the game as main.js has it: link, core (the render core), renderer, settings, LS, hangar, hperf, diag, pacer, logbook, sounds, net, rig, cam, post, gsight, readouts, ctl, ... (making.js has the rest)
//   run.F: the flight there is, or null. What of it is C++'s is read and set through it as before: paused, onFoot, blink, warm, shownEnd, debug, reporting
import * as THREE from 'three';
import { noWorld } from './worldK.js';
import { putIn } from './kernMod.js';
import { making } from './making.js';
import { mark } from './startStats.js';
import { setCrewView } from './aboard.js';
import { FB, frameBegin, frameEnd, grant, spent, sub } from './frameBudget.js';

const NOTHING = 0, MAKE = 1, UNMAKE = 2, QUALITY = 8, SIZE = 9, RATIO = 10, PAINTED = 11, TUNNEL_ON = 12, TUNNEL_OFF = 13, TAKE = 18, SWAP = 19; // (kern/run.h Sortie: what there is to do)
const SKIP = 2, CAME = 4, LEFT = 8, FLIES = 16, DRAWN = 32; // (tick's bits)
const TELLS = ['', 'loading', 'phase', 'ready', 'failed', 'began', 'over', 'menu', 'unmenu', 'ended', 'shot', 'say', 'put', 'station', 'best', 'tier', 'record', 'tunnel', 'feat', 'ride', 'lap']; // (border/run.h RUN_TELLS)
const PHASES = ['load', 'world', 'setup', 'compile', 'frame', 'effects', 'settle'], KINDS = ['plane', 'heli', 'rocket', 'car', 'bike', 'boat'], REAL = ['arcade', 'pilot', 'sim'];
export const TIERS = ['low', 'medium', 'high', 'ultra'];
const WAITS = [null, 'early', 'layout', 'under', 'roads', 'trees', 'rocks', 'textures', 'cars', 'paint', 'world']; // (what a loading screen waits for: page/flightPage.js SETTLING)
const BID = { start: 0, restart: 1, end: 2, act: 3, tunnel: 4, quality: 5, endKept: 6 }, ACTS = ['gear', 'flaps', 'camera', 'smoke', 'pause', 'hud', 'map', 'lights', 'debug', 'jump', 'exit', 'repair', 'report'];
const EARLY_MS = 300, EARLY_REST = 1500; // (a frame's slice of the World's early jobs while something else is waited for too; once only these and the paint are: nearly all that's left)
const enc = new TextEncoder();

export class RunK {
  constructor(G) {
    this.G = G; this.F = null; this.inside = false; this.due = null; this.fixedDt = null; this.drew = true; this.subOut = 0; this.hangarDrew = false; this.shadowsOn = true; this.calls = []; this.fstat = { js: 0, rd: 0, st: 0, share: 0, calls: 0, tris: 0 }; // (the last drawn frame's)
    const R = this; this.make = making(G, this); this.sun = new THREE.Vector2(); this.size = new THREE.Vector2();
    // the governor's numbers, for what reads or resets them (the log, the tools)
    this.perf = Object.defineProperties({}, Object.fromEntries(['scale', 'level', 'ema', 'fps'].map((k, i) => [k, { enumerable: true, get: () => (R.p ? new Float64Array(R.E.memory.buffer, R.E.rnGovern(R.p) >>> 0, 4)[i] : [1, 0, 16.7, 60][i]), set(v) { if (R.p) new Float64Array(R.E.memory.buffer, R.E.rnGovern(R.p) >>> 0, 4)[i] = v; } }])));
  }
  // the border is open. first: the quality Auto starts at
  open(way) {
    const { sounds, pacer } = this.G, E = (this.E = noWorld().E); this.way = way; this.p = E.rnNew(way.p, sounds.M || 0, pacer.P) >>> 0; const n = (this.n = {}), b = new Uint8Array(E.memory.buffer, E.rnNames() >>> 0), names = String.fromCharCode(...b.subarray(0, b.indexOf(0))).trim().split(' ');
    names.forEach((k, i) => Object.defineProperty(n, k, { enumerable: true, get: () => new Float64Array(E.memory.buffer, this.p, i + 1)[i], set: (v) => { new Float64Array(E.memory.buffer, this.p, i + 1)[i] = v; } })); way.shelf.frame = () => this.hook();
  }
  get tier() { return this.p ? TIERS[this.n.tier] : this.G.firstTier(); } get state() { return this.p ? ['hangar', 'loading', 'flight', 'tunnel'][this.n.state] : 'hangar'; } get no() { return this.flightNo; } // (the flight's number, as the border has it)

  // ---- told to the page
  text(s, f) { const { E } = this, at = putIn(E, enc.encode(`${s}\0`), E.halloc) >>> 0; try { return f(at); } finally { E.hfree(at); } }
  tell(what, text, a = 0, b = 0, c = 0) { const k = TELLS.indexOf(what); if (text == null) this.E.rnTell(this.p, k, a, b, c, 0); else this.text(text, (at) => this.E.rnTell(this.p, k, a, b, c, at)); }
  say(what, a = 0, b = 0) { this.tell('say', what, a, b); }
  put(how, text, ms = 0) { this.tell('put', text, how, ms); } // (how: 0 in the middle, 1 a toast, 2 a good one, 3 a bad one, 4 a hint)
  record(name, props) { this.tell('record', `${name}\n${JSON.stringify(props)}`); }
  began(o) { this.tell('began', JSON.stringify({ ...o, no: this.flightNo })); }
  loaded(k) { this.share = k; }
  // the loading bar glides from one phase to another -> once that is painted
  phase(from, to) { this.tell('phase', null, PHASES.indexOf(from), PHASES.indexOf(to), 1); return new Promise((res) => { this.painted = res; this.cross(); }); }
  cross() { if (!this.inside) this.G.link.frame(); }

  // ---- a flight's there (making.js): what of it is C++'s
  made(F, { credit, park }) {
    const { E, p, n } = this, on = (k) => ({ get: () => !!n[k], set: (v) => { n[k] = +!!v; }, enumerable: true, configurable: true }); this.names(F.ac);
    E.rnMade(p, performance.now(), KINDS.indexOf(F.kind), Math.max(0, REAL.indexOf(F.cfg.realism)), +credit, +park); this.flightNo = E.rnFlight(p); F.run = p; F.wait = { rec: null };
    const warm = F.wait; Object.defineProperties(warm, { t: { get: () => n.warmT }, n: { get: () => n.warmN }, pending: { get: () => !!n.pending } }); // (what the loading screen of it waits for)
    Object.defineProperties(F, { onFoot: on('foot'), blink: on('black'), shownEnd: on('over'), debug: on('debug'), reporting: on('reporting'), jump: on('jump'), warm: { get: () => (n.warm ? warm : null), enumerable: true }, t0: { get: () => n.t0 },
      paused: { get: () => n.why !== 0, set: (v) => { n.why = v ? n.why | 4 : 0; }, enumerable: true }, endTitle: { get: () => this.words(2) }, outcome: { get: () => this.words(3) } }); F.round.begin(this);
  }
  // the parts' names, for what is said of them
  names(ac) { const { E, p } = this, L = enc.encode(`${ac.parts.map((q) => q.name).join('\0')}\0\0`).subarray(0, 16000), to = new Uint8Array(E.memory.buffer, E.rnText(p, 1) >>> 0, 16384); to.fill(0); to.set(L); }
  // another vehicle is the one you are in now, or couldn't be (ok); code: its design (kern/run.h ride), '': the one you came with
  rides(ok, code, then) { const { E, p, F } = this; if (ok) this.names(F.ac); this.text(code, (at) => E.rnRide(p, performance.now(), +ok, KINDS.indexOf(F.kind), at, then)); }
  words(k) { const b = new Uint8Array(this.E.memory.buffer, this.E.rnText(this.p, k) >>> 0); return new TextDecoder().decode(b.slice(0, b.indexOf(0))) || null; }
  shown() { this.n.pending = 0; this.n.warmT = performance.now(); } // (the first frame may be drawn)
  failed(why) { this.F = null; this.text(why, (at) => this.E.rnFailed(this.p, at)); this.cross(); }

  // ---- what C++ says is to be done, each before the next
  drain() { for (let d; (d = this.F?.round?.g ? this.F.round.next() : this.E.rnDo(this.p)) !== NOTHING;) this.does(d >> 8, d & 255); } // (the flight's own it sees to itself: kern/step.h does)
  does(what, a) {
    const { G } = this, { hangar, core } = G;
    switch (what) {
      case MAKE: core.loading(true); /* (first draws now are behind the loading screen) */ this.make.make(JSON.parse(this.words(0))); break;
      case UNMAKE: this.unmake(!!a); break;
      case QUALITY: this.quality(); break;
      case SIZE: this.resize(); break;
      case RATIO: G.renderer.setPixelRatio(this.n.ratio); break;
      case PAINTED: { const f = this.painted; this.painted = null; f?.(); break; }
      case TUNNEL_ON: hangar.activate(false); G.tunnel(true); break;
      case TUNNEL_OFF: G.tunnel(false); hangar.activate(true); break;
      case TAKE: this.make.take(); break;
      case SWAP: this.make.swap(a); break;
    }
  }
  unmake(restarting) {
    const { G, F } = this, { logbook, net, gsight, readouts, hangar } = G; if (!F) return; logbook.flightEnd(F, restarting ? 'restart' : 'hangar'); if (!restarting) this.E.rnBetter(this.p); net.detach(); if (!restarting) net.leave(); // (Auto: the next flight's quality)
    gsight.clear(); readouts()?.leave(); this.make.unmake(restarting); hangar.activate(true);
  }

  // ---- the picture's size and what is in it (kern/run.h Govern: n.ratio, n.scale_, n.level_)
  quality() {
    const { renderer, core, settings, hangar } = this.G, { F } = this, level = this.perf.level; renderer.setPixelRatio(this.n.ratio);
    if (core.layers) { const on = settings.quality !== 'auto' || level < 3; if (on !== this.shadowsOn) { this.shadowsOn = on; core.layers.setShadows(on); } } // (the sun's shadow map goes last: the dearest thing High has)
    if (F) { F.world.detailU.tDetail.value = level < 3 ? 1 : 0; /* photo ground detail goes last, with shadows */ F.world.setPerfLevel?.(level); /* thinner clouds when struggling */ F.world.flora.setPerf?.(level); } // grass ring, then tree LOD range shrink under load
    hangar.setQuality(this.tier); this.resize();
  }
  resize() {
    const { renderer, hangar, cam, view } = this.G, [w, h] = view(); if (this.p && this.n.ratio) renderer.setPixelRatio(this.n.ratio); renderer.setSize(w, h, false); hangar.resize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix();
  }

  // ---- by a tool's or a test's hand: at once, as the page's command would
  bid(what, a = 0, text = '') { this.text(text, (at) => this.E.rnBid(this.p, BID[what], what === 'act' ? ACTS.indexOf(a) : a, at)); this.G.tellHow?.(); if (!this.inside) { this.drain(); this.cross(); } }

  // ---- the crossing's middle: what was asked for is done, then the page's frame, if this is one
  hook() {
    const { due } = this; this.due = null; this.inside = true; try { this.drain(); if (this.stepBy) { const dt = this.stepBy; this.stepBy = 0; this.step(dt); } if (due != null) this.frame(due); this.drain(); } catch (e) { globalThis.reportError ? reportError(e) : console.error(e); } finally { this.inside = false; } /* (one that fails doesn't stop the crossing) */
    if (this.n.warm || this.n.state === 1) { const w = this.G.core.warmInfo; this.E.rnPaint(this.p, this.share || 0, w?.queued ?? 0, w ? w.drawn + w.skipped + w.queued : 0, 0); }
  }
  frame(now) {
    const { E, p, n, G, fstat } = this, { core, diag, hperf, pacer, logbook, sounds, net } = G; n.gpuMs = core.stats?.gpuMs ?? 0; n.players = net.count; n.drew = +this.drew;
    const o = E.rnTick(p, now, performance.now()); if (o & SKIP) return; diag.frameBegin(now); /* (the frame timeline: diag.js, #469) */ this.drain(); const F0 = this.F, drawn = o & DRAWN ? n.drawnMs : null;
    if (o & CAME) hperf.arm(); if (o & LEFT) hperf.stop(false); if (n.state === 0) hperf.frame(n.raw, this.hangarDrew && this.drew, fstat); this.hangarDrew = false; /* (a frame the core skipped drew nothing) */
    if (F0 && n.state === 2) { if (F0.perfRec) { if (drawn != null) logbook.perfFrame(F0, drawn, fstat); else if (!F0.paused && !document.hidden) logbook.undrawn(); } else if (F0.steadyAt != null && F0.t >= F0.steadyAt) { F0.steadyAt = null; logbook.perfStart(F0, this.make.last.start, 'steady'); } }
    const js0 = performance.now(), hid = F0?.warm; frameBegin(); /* (the frame's one streaming budget, #406: frameBudget.js) */ this.heard = false;
    try { if (n.state === 0) this.hangarFrame(n.dt); else if (n.state === 3) G.tunnelFrame(n.dt); else if (F0 && o & FLIES) this.flightFrame(n.dt); if (!this.heard) sounds.now(); /* (what the mixer put off goes on) */ }
    finally {
      fstat.js = performance.now() - js0; if (hid?.n > 0 && hid.rec) this.make.hiddenFrame(hid, js0, fstat, core.warmQueued); fstat.calls = core.stats?.draws ?? 0; fstat.tris = core.stats?.triangles ?? 0; frameEnd(fstat.js); fstat.st = FB.frame.used; fstat.share = FB.frame.share; diag.frameDone(fstat); this.drew = !core.stats || core.stats.rendered !== 0; if (!this.drew) pacer.undrawn();
    }
  }
  hangarFrame(dt) {
    const { G, fstat } = this, { hangar, core, post, renderer, diag } = G, want = hangar.update(dt); if (!this.E.rnHangar(this.p, +!!want, +!!(core.picturesBusy() || core.warming))) return; this.drain(); // (a picture waiting is drawn in the hangar's frame, #642 H1)
    post.look({ bloom: 0.3, threshold: 3.0, vignette: 0.35, warmth: 0.3 }); post.ambientOcclusion({ radiusK: 0.03, rMin: 0.12, rMax: 1.2, maxDist: 250, strength: 1.1 }); post.shafts(post.rays.uv, 0); // Ultra: contact shadows under the plane
    setCrewView(renderer.domElement.height, this.tier); const rd0 = performance.now(), { scene } = hangar; // (the crew's detail by size on screen: aboard.js)
    core.frame(hangar.camera, { scene, background: scene.background, fog: scene.fog, view: 'hangar', hangar, tier: this.tier, look: post }); fstat.rd = performance.now() - rd0; fstat.lo = !!this.n.low; diag.afterRender(); this.hangarDrew = true;
  }
  flightFrame(dt) {
    const { G, fstat, n } = this, { diag, core, post, cam, pacer, renderer } = G, tSt = performance.now(); this.subOut = 0; this.step(this.fixedDt ?? dt); const tPr = performance.now(); sub('f.step', tPr - tSt - this.subOut); /* (the step's own: World.update and traffic counted apart; fixedDt: tests only) */ const { F } = this; if (!F) return;
    // sun flare + per-time-of-day grade (kern/picture.h; fx: the occlusion, the shafts and the haze behind hot engines: the first things Auto quality sheds)
    const fx = this.perf.level < 1, w = F.world, [u, v, flare, shafts, bloom, threshold, warmth, saturation, near, far, contrast, vignette, shock, time] = F.round.picture(dt, fx); post.haze = fx; this.sun.set(u, v);
    post.flare(this.sun, flare, w.sun.color, cam.aspect); post.shafts(this.sun, shafts, w.sun.color); // (Ultra's shafts: from the open sky round the sun, also when it's just behind a ridge or a cloud)
    post.ambientOcclusion({ on: fx, radiusK: 0.04, rMin: 0.25, rMax: 8, maxDist: 1200, strength: 1.5 }); // (a small floor so close-ups get crisp contact shadows, not metre-wide smudges)
    post.look({ bloom, threshold, warmth, saturation, contrast, vignette, shock, time });
    if (near !== cam.near || far !== cam.far) { cam.near = near; cam.far = far; cam.updateProjectionMatrix(); }
    setCrewView(renderer.domElement.height, this.tier); const warm = F.warm; if (warm) n.warmN++; const broke = warm && F.world.squares?.broken; if (broke) { this.text(broke.message, (at) => this.E.rnFailed(this.p, at)); return; } /* (a stored file of the ground that is missing or isn't this game's: back to the hangar, which is told its name) */ // (the crews' detail by size on screen: aboard.js)
    diag.poll(); const rd0 = performance.now(); sub('f.prep', rd0 - tPr); diag.gpuBegin(); core.frame(cam, { scene: F.scene, background: F.scene.background, fog: F.scene.fog, view: 'flight', flight: F, look: post }); /* (look: the grade's numbers: src/gfx/quality.js POST) */ diag.gpuEnd(); fstat.rd = performance.now() - rd0; diag.afterRender(); pacer.submit();
    if (n.shot) { n.shot = 0; this.tell('shot', JSON.stringify(this.where(F))); } // (🐞: the page takes its picture as this frame's crossing ends: a canvas can only be read straight after it's drawn)
    if (!warm && w.later?.length) { FB.later = grant('later', 6); w.later.shift()(); spent('later'); FB.later = 6; } // (what the World left till after the start: one job a frame)
    if (warm?.n === 1) { mark(warm.rec, 'frame'); n.warmT = performance.now(); mark(warm.rec, 'effects'); } else if (warm) this.settle(F, warm);
  }
  // the loading screen held until the ground photos have arrived (their upload, and the rock impostors' re-capture, would hitch), and the street cars' models (the place's loading has them first, so this is a safety net)
  settle(F, warm) {
    const { core } = this.G, { n } = this, w = F.world, lp = w.firstView?.() ?? 1, early = this.early(w, warm); if (!n.settling) { n.settling = 1; this.tell('phase', null, 6, 6, 0); } const sp = F.spawn.x, under = !F.reseat || w.seatIn(sp.x, sp.z); /* (a start on the ground: what is under it in, as it will stay: reseat) */
    this.share = lp * 0.8; const wait = (w.waitingOn ? w.waitingOn() : w.loaded?.() === false ? 'world' : null) || (!F.traffic.vehicles.ready ? 'cars' : !under ? 'under' : early ? 'early' : core.warming ? 'paint' : null);
    if (wait && warm.rec) { (warm.rec.wait ||= {})[wait] = performance.now(); warm.rec.waitNow = wait; warm.rec.lp = lp; }
    const k = WAITS.indexOf(wait), frames = warm.n, done = this.E.rnSettle(this.p, performance.now(), k < 0 ? WAITS.length - 1 : k, lp, +under, +!!early, +!!core.warming); if (!done) return;
    core.loading(false); if (w.early?.length) w.later.unshift(...w.early.splice(0)); /* (gave up: the rest after the start) */
    if (F.reseat?.()) { F.ac.syncVisual?.(); F.spawn = { x: F.ac.x.clone(), q: F.ac.q.clone() }; F.spawnPose = { x: F.ac.x.toArray(), q: F.ac.q.toArray(), v: F.ac.v.toArray() }; } this.make.flightReady(F, frames, done === 1);
  }
  // World.early (#469): what the World builds once it's up but wants behind the loading screen: the airport's parked planes, the marina's moored boats (their upload was a ~270 ms frame as they came into view).
  // Run in the settle, a slice a frame (not a short one: the screen is up and each of its frames draws the whole scene); true while that isn't done or its last meshes not yet handed to the core: two frames more
  early(world, warm) {
    const slice = !world.waitingOn || world.waitingOn() ? EARLY_MS : EARLY_REST, L = world.early; if (!L?.length) return warm.n < (warm.earlyTo ?? 0);
    const t0 = performance.now(), was = FB.later; FB.later = slice; try { while (L.length && performance.now() - t0 < slice) L.shift()(); } finally { FB.later = was; warm.earlyMs = performance.now() - t0; } if (!L.length) warm.earlyTo = warm.n + 2; return true;
  }

  // a step with nothing drawn, over the border as a frame's is (tests)
  advance(dt) { this.stepBy = dt; this.G.link.frame(); this.G.stepped?.(); }

  // ---- a step of the flight, nothing drawn: all of it is kern/step.h's; what of the World is still JavaScript is asked for in the middle of it (roundK.js)
  // (F.steer: something else flies it, and nothing breaks: the measuring tools' route and the tests')
  step(dt) { const { F, E, p } = this; if (!F?.round?.g || F.paused) { E.rnStep(p, dt); return; } this.heard = true; F.round.go(dt); }
  // where exactly you are, for a 🐞 report
  where(F) {
    const { rig, cam, settings } = this.G, { ac } = F, d = new THREE.Vector3(), r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4; cam.getWorldDirection(d);
    return { ...F.track, vehicle: F.track?.plane, pos: ac.x.toArray().map(r2), quat: [ac.q.x, ac.q.y, ac.q.z, ac.q.w].map(r4), cam: cam.position.toArray().map(r2), look: d.toArray().map(r4), fov: cam.fov, cam_mode: rig.mode, quality: settings.quality, tier: this.tier, time_of_day: F.world?.time ?? F.cfg?.time, weather: F.cfg?.weather, flight_s: Math.round(F.t || 0) };
  }
}
