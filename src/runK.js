// The run of the game, the game's side (kern/run.h, which decides it all): here are the page's bits it can't reach yet, done when it says so (`does`), and the order of a frame. The page has one crossing a frame
// (main.js), and the whole of the game's frame happens in it, between what the page says and what goes back (`hook`), so what is shown is that very frame's.
//   G, the game as main.js has it: link, core (the render core), renderer, settings, LS, hangar, hperf, diag, pacer, logbook, sounds, net, rig, cam, post, gsight, readouts, ctl, ... (making.js has the rest)
//   run.F: the flight there is, or null. What of it is C++'s is read and set through it as before: paused, onFoot, blink, warm, shownEnd, debug, reporting
import * as THREE from 'three';
import { noWorld } from './worldK.js';
import { putIn } from './kernMod.js';
import { making } from './making.js';
import { Walker, exitSpot } from './walker.js';
import { gear, flaps } from './flightK.js';
import { mark } from './startStats.js';
import { setCrewView } from './aboard.js';
import { cabinSun } from './cabinLight.js';
import { FB, frameBegin, frameEnd, grant, spent, sub } from './frameBudget.js';

const NOTHING = 0, MAKE = 1, UNMAKE = 2, ACT = 3, SPOT = 4, OUT = 5, IN = 6, FIX = 7, QUALITY = 8, SIZE = 9, RATIO = 10, PAINTED = 11, TUNNEL_ON = 12, TUNNEL_OFF = 13, PENS = 14; // (kern/run.h Sortie: what there is to do)
const SKIP = 2, CAME = 4, LEFT = 8, FLIES = 16, DRAWN = 32, GEAR = 0, FLAPS = 1, CAMERA = 2, SMOKE = 3; // (tick's bits; controls.h Act)
const TELLS = ['', 'loading', 'phase', 'ready', 'failed', 'began', 'over', 'menu', 'unmenu', 'ended', 'shot', 'say', 'put', 'station', 'best', 'tier', 'record', 'tunnel']; // (border/run.h RUN_TELLS)
const PHASES = ['load', 'world', 'setup', 'compile', 'frame', 'effects', 'settle'], KINDS = ['plane', 'heli', 'rocket', 'car', 'bike', 'boat'], REAL = ['arcade', 'pilot', 'sim'];
export const TIERS = ['low', 'medium', 'high', 'ultra'];
const WAITS = [null, 'early', 'layout', 'under', 'roads', 'trees', 'rocks', 'textures', 'cars', 'paint', 'world']; // (what a loading screen waits for: page/flightPage.js SETTLING)
const BID = { start: 0, restart: 1, end: 2, act: 3, tunnel: 4, quality: 5, endKept: 6 }, ACTS = ['gear', 'flaps', 'camera', 'smoke', 'pause', 'hud', 'map', 'lights', 'debug', 'jump', 'exit', 'repair', 'report'];
const EARLY_MS = 300, EARLY_REST = 1500; // (a frame's slice of the World's early jobs while something else is waited for too; once only these and the paint are: nearly all that's left)
const enc = new TextEncoder();

export class RunK {
  constructor(G) {
    this.G = G; this.F = null; this.inside = false; this.due = null; this.fixedDt = null; this.drew = true; this.hangarDrew = false; this.shadowsOn = true; this.calls = []; this.fstat = { js: 0, rd: 0, st: 0, share: 0, calls: 0, tris: 0 }; // (the last drawn frame's)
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
    const { E, p, n } = this, on = (k) => ({ get: () => !!n[k], set: (v) => { n[k] = +!!v; }, enumerable: true, configurable: true }); { const L = enc.encode(`${F.ac.parts.map((q) => q.name).join('\0')}\0\0`).subarray(0, 16000), to = new Uint8Array(E.memory.buffer, E.rnText(p, 1) >>> 0, 16384); to.fill(0); to.set(L); } // (the parts' names, for what is said of them)
   
    E.rnMade(p, performance.now(), KINDS.indexOf(F.kind), Math.max(0, REAL.indexOf(F.cfg.realism)), +credit, +park); this.flightNo = E.rnFlight(p); F.run = p; F.wait = { rec: null };
    const warm = F.wait; Object.defineProperties(warm, { t: { get: () => n.warmT }, n: { get: () => n.warmN }, pending: { get: () => !!n.pending } }); // (what the loading screen of it waits for)
    Object.defineProperties(F, { onFoot: on('foot'), blink: on('black'), shownEnd: on('over'), debug: on('debug'), reporting: on('reporting'), jump: on('jump'), warm: { get: () => (n.warm ? warm : null), enumerable: true }, t0: { get: () => n.t0 },
      paused: { get: () => n.why !== 0, set: (v) => { n.why = v ? n.why | 4 : 0; }, enumerable: true }, endTitle: { get: () => this.words(2) }, outcome: { get: () => this.words(3) } });
  }
  words(k) { const b = new Uint8Array(this.E.memory.buffer, this.E.rnText(this.p, k) >>> 0); return new TextDecoder().decode(b.slice(0, b.indexOf(0))) || null; }
  shown() { this.n.pending = 0; this.n.warmT = performance.now(); } // (the first frame may be drawn)
  failed(why) { this.F = null; this.text(why, (at) => this.E.rnFailed(this.p, at)); this.cross(); }

  // ---- what C++ says is to be done, each before the next
  drain() { for (let d; (d = this.E.rnDo(this.p)) !== NOTHING;) this.does(d >> 8, d & 255); }
  does(what, a) {
    const { G, E, p, F } = this, { hangar, ctl, rig, core, logbook } = G;
    switch (what) {
      case MAKE: core.loading(true); /* (first draws now are behind the loading screen) */ this.make.make(JSON.parse(this.words(0))); break;
      case UNMAKE: this.unmake(!!a); break;
      case ACT: if (F) this.act(F, F.ac, a); break;
      case SPOT: this.spot = exitSpot(F.ac, F.env, F.world); E.rnSpot(p, performance.now(), +!!this.spot); break;
      case OUT: if (F) this.out(F); break;
      case IN: if (F) this.in(F); break;
      case FIX: F?.walker.fix(); break;
      case QUALITY: this.quality(); break;
      case SIZE: this.resize(); break;
      case RATIO: G.renderer.setPixelRatio(this.n.ratio); break;
      case PAINTED: { const f = this.painted; this.painted = null; f?.(); break; }
      case TUNNEL_ON: hangar.activate(false); G.tunnel(true); break;
      case TUNNEL_OFF: G.tunnel(false); hangar.activate(true); break;
      case PENS: if (F) logbook.pens(F.world.stunts?.where?.(F.ac)?.feature || 'other'); break; // (which feature it was pushed out of, for flight_end)
    }
  }
  act(F, ac, a) {
    const { E, p } = this, { rig } = this.G;
    if (a === GEAR) E.rnActed(p, a, gear(ac)); else if (a === FLAPS) E.rnActed(p, a, flaps(ac));
    else if (a === SMOKE) { if (ac.hasSmoke) ac.smokeOn = !ac.smokeOn; E.rnActed(p, a, !ac.hasSmoke ? 0 : ac.smokeOn ? 2 : 1); }
    else if (a === CAMERA) { const t = rig.next(ac), inside = rig.mode === 'cockpit'; this.tell('station', inside ? rig.stationName(ac) : ''); if (!inside) this.put(1, t); } // cockpit: one view per seat, named
  }
  // out of the vehicle, where there was room (spot), and back in: while the screen is black (building the walker's figure, the first time, doesn't show)
  out(F) {
    const { ac } = F, { rig, ctl } = this.G, spot = this.spot, pilot = ac.built?.crew[0] || null, R = pilot?.who; // (the walker is the first aboard: the pilot or driver)
    if (!F.walker) { F.walker = new Walker({ outfit: R?.kind || 'light', colors: R ? R.outfit : null, seed: R?.seed || 0 }); F.scene.add(F.walker.root); }
    const w = F.walker; w.vehicle = ac; w.place(F.env, spot.x, spot.z, spot.heading, spot.y + 1); w.root.visible = true; F.pilot = pilot; if (pilot) ac.built.aboard.hide(pilot, true);
    F.camWas = rig.mode === 'cockpit' ? 'chase' : rig.mode; rig.onFoot(); ctl.setVehicle('walk'); this.tell('station', ''); this.E.rnFoot(this.p, 1);
  }
  in(F) {
    const { ac, walker: w } = F, { rig, ctl } = this.G; w.root.visible = false; if (F.pilot) ac.built.aboard.hide(F.pilot, false); ctl.setVehicle(F.ctlKind[0]); rig.set(F.camWas || 'chase', ac); rig.fresh(); this.E.rnFoot(this.p, 0);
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
    if (this.n.warm || this.n.state === 1) { const w = this.G.core.warmInfo; this.E.rnPaint(this.p, this.share || 0, w?.queued ?? 0, w ? w.drawn + w.skipped + w.queued : 0); }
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
    post.tick(dt); post.look({ bloom: 0.3, threshold: 3.0, vignette: 0.35, warmth: 0.3 }); post.ambientOcclusion({ radiusK: 0.03, rMin: 0.12, rMax: 1.2, maxDist: 250, strength: 1.1 }); post.shafts(post.rays.uv, 0); // Ultra: contact shadows under the plane
    setCrewView(renderer.domElement.height, this.tier); const rd0 = performance.now(), { scene } = hangar; // (the crew's detail by size on screen: aboard.js)
    core.frame(hangar.camera, { scene, background: scene.background, fog: scene.fog, view: 'hangar', hangar, tier: this.tier, look: post }); fstat.rd = performance.now() - rd0; fstat.lo = !!this.n.low; diag.afterRender(); this.hangarDrew = true;
  }
  flightFrame(dt) {
    const { G, fstat, n } = this, { diag, core, post, cam, pacer, renderer } = G, tSt = performance.now(); this.subOut = 0; this.step(this.fixedDt ?? dt); const tPr = performance.now(); sub('f.step', tPr - tSt - this.subOut); /* (the step's own: World.update and traffic counted apart; fixedDt: tests only) */ const { F } = this; if (!F) return;
    // sun flare + per-time-of-day grade (kern/picture.h; fx: the occlusion, the shafts and the haze behind hot engines: the first things Auto quality sheds)
    const fx = this.perf.level < 1, w = F.world, [u, v, flare, shafts, bloom, threshold, warmth, saturation, near, far] = F.round.picture(dt, fx); post.haze = fx; this.sun.set(u, v);
    post.tick(dt); post.flare(this.sun, flare, w.sun.color, cam.aspect); post.shafts(this.sun, shafts, w.sun.color); // (Ultra's shafts: from the open sky round the sun, also when it's just behind a ridge or a cloud)
    post.ambientOcclusion({ on: fx, radiusK: 0.04, rMin: 0.25, rMax: 8, maxDist: 1200, strength: 1.5 }); // (a small floor so close-ups get crisp contact shadows, not metre-wide smudges)
    post.look({ bloom, threshold, warmth, saturation, contrast: 1.12, vignette: 0.3 }); // (photographic rather than candy)
    if (Math.abs(near - cam.near) > 0.02 || far !== cam.far) { cam.near = near; cam.far = far; cam.updateProjectionMatrix(); }
    setCrewView(renderer.domElement.height, this.tier); const warm = F.warm; if (warm) n.warmN++; const broke = warm && (F.world.squares?.broken || F.world.layout?.broken); if (broke) { this.text(broke.message, (at) => this.E.rnFailed(this.p, at)); return; } /* (a stored file of the ground that is missing or isn't this game's: back to the hangar, which is told its name) */ // (the crews' detail by size on screen: aboard.js)
    diag.poll(); const rd0 = performance.now(); sub('f.prep', rd0 - tPr); diag.gpuBegin(); core.frame(cam, { scene: F.scene, background: F.scene.background, fog: F.scene.fog, view: 'flight', flight: F, look: post }); /* (look: the grade's numbers: src/gfx/quality.js POST) */ diag.gpuEnd(); fstat.rd = performance.now() - rd0; diag.afterRender(); pacer.submit();
    if (n.shot) { n.shot = 0; this.tell('shot', JSON.stringify(this.where(F))); } // (🐞: the page takes its picture as this frame's crossing ends: a canvas can only be read straight after it's drawn)
    if (!warm && w.later?.length) { FB.later = grant('later', 6); w.later.shift()(); spent('later'); FB.later = 6; } // (what the World left till after the start: one job a frame)
    if (warm?.n === 1) { mark(warm.rec, 'frame'); n.warmT = performance.now(); mark(warm.rec, 'effects'); } else if (warm) this.settle(F, warm);
  }
  // the loading screen held until the ground photos have arrived (their upload, and the rock impostors' re-capture, would hitch), and the street cars' models (the place's loading has them first, so this is a safety net)
  settle(F, warm) {
    const { core } = this.G, { n } = this, w = F.world, LY = w.layout, lp = LY?.firstView() ?? 1, early = this.early(w, warm); if (!n.settling) { n.settling = 1; this.tell('phase', null, 6, 6, 0); } const sp = F.spawn.x, under = !F.reseat || LY.readyIn(sp.x - 2, sp.z - 2, sp.x + 2, sp.z + 2); /* (a start on the ground: the layout's chunk under it in, reseat) */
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

  // ---- a step of the flight, nothing drawn. All of it that's worked out is kern/round.h's; what came of it, kern/run.h's; here, what of the World and the vehicle is still JavaScript
  // (steer: something else flies it, and nothing breaks: the measuring tools' route and the tests': the two halves of it, with that in between)
  step(dtReal) {
    const f = this.F, { E, p, n, G } = this, { ctl, rig, cam, post, sounds, settings, net, logbook, gsight } = G; if (!E.rnStep(p, dtReal)) return; const c = ctl.take(); this.drain(); sounds.now(); /* (the mixer's clock: what this step sounds counts from now) */ const { ac, world, effects, traffic } = f, level = this.perf.level; f.dtReal = dtReal;
    const o = { foot: f.onFoot, high: world.towns.tall || world.destruct.tops, arm: world.pad?.armClear, warns: f.stallWarn, led: !!f.steer, sound: sounds.on() }, deck = f.cfgStart === 'pad' ? world.pad.deckY : NaN;
    const s = { foot: f.onFoot, over: f.shownEnd, rush: !f.onFoot && (rig.mode === 'chase' || rig.mode === 'cockpit'), shows: { rate: n.tier === 0 || level >= 2 ? 0.5 : level >= 1 ? 0.75 : 1, metric: settings.units === 'metric', players: net.players } }; // (rate: the cockpit's screens are drawn less often when frames are tight)
    const [L, M] = f.steer ? f.round.fly(dtReal, c, o, cam.position, deck) : f.round.frame(dtReal, c, o, cam.position, deck, s); f.steer?.();
    ac.happened(L); const [dt] = f.play.look().out; if (f.steer) { ac.seen(dt); f.play.lie(); } ac.after(); // (dt: the game's time, slowed by slow motion)
    for (const m of (world.stunts || world.waterParks)?.K.said([...L, ...M], ac) || []) { if (m.track) this.stunt(f, m.track); if (m.center) this.put(0, m.center, 1200); if (m.toast) this.put(m.good ? 2 : 1, m.toast); } // (boost pads, big air, loops, the water park's ramps)
    { const [,,,,,, shake, shock] = f.play.look().out; if (f.steer && shake > 0) rig.shake(shake); if (shock > 0) post.shock(shock); }
    for (const e of ac.events) if (e.type === 'debris') try { logbook.partLost(f, e); } catch (err) { console.warn('part_lost', err); } // (why, where, and the vehicle's state at that moment; analytics never breaks a flight)
    net.update(dtReal, f, cam); ac.events.length = 0; for (const e of f.events.splice(0)) this.about(f, e);
    if (ac.smokeOn && !ac.dead && f.boatFx) for (const q of ac.parts) if (q.alive && q.smoke && q.d.cannon) f.boatFx.cannon(q); // (a fireboat's monitors squirt water)
    { const t = performance.now(), u = FB.used; traffic.stream(dt, effects, cam.position); const d = performance.now() - t; this.subOut += d; sub('f.traffic', d - (FB.used - u)); } // (a long frame's phases, diag.js: own time, the streamers inside not counted)
    world.destruct.stepped(effects, f.events); if (f.steer) f.round.see(dtReal, dt, { ...s, rush: s.rush && ac.rocketK > 0.5 }); // falling buildings, debris, dust, fires
    f.mission?.told([], ac); ac.setCockpitView(!f.onFoot && rig.mode === 'cockpit' ? rig.curStation(ac) : null); // (which rings of a race are behind you: the map; a capsule seat switches its cabin on: stations.js)
    { const t = performance.now(), u = FB.used; world.update(dtReal, cam, rig.vel, f.events); const d = performance.now() - t; this.subOut += d; sub('f.world', d - (FB.used - u)); }
    cabinSun(world.lightDir, world.q.shadows && level < 3, world.deckNight ?? 0); // cockpits: the sun or moon through the glass (cabinLight.js: baked when there are no shadow maps)
    sounds.frame(f.play, cam, { cockpit: rig.mode === 'cockpit' && !ac.dead && !f.onFoot, dt: dtReal, airspeed: ac.dead ? 0 : (ac.airspeed || 0), stall: ac.stalled && !ac.dead && f.stallWarn, rain: world.rain.visible ? world.W.rain : 0, loc: world.loc.id, night: world.night, day: !world.night && world.W.rain === 0,
      g: ac.dead ? 0 : ac.g, at: ac.x, fwd: ac.forward, gone: ac.dead || ac.wrecked, mission: f.mission && !f.mission.done, players: net.players?.values() }); this.heard = true;
    cam.userData.ladder = rig.mode === 'chase' || rig.mode === 'cockpit'; G.readouts().frame(f, { camera: cam, metric: f.hudMetric, tagsMetric: settings.units === 'metric', land: f.landLamps, others: net.markers(), players: net.players, look: gsight.look() });
    if (n.debug) new Float32Array(E.memory.buffer, E.rnDebug(p) >>> 0, 10).set([ac.alpha * 57.3, ac.g, ac.airspeed || 0, ac.mass, ...ac.com.toArray(), ...ac.w.toArray()]);
  }
  // what the World told of since the last step: thunder; buildings (destruction.js): crumble / splinter / glass on each blow, the collapse and the rubble settling
  about(f, e) {
    const { sounds, rig, cam } = this.G; if (e.type === 'thunder') sounds.play('thunder', e.power, null, e.delay); const hit = e.type === 'building_hit', falls = e.type === 'collapse', near = hit || falls ? Math.max(0, 1 - e.pos.distanceTo(cam.position) / 900) : 0; // (shake the camera only close by)
    if (hit && f.t - (f.bldT ?? -1) > 0.2) { f.bldT = f.t; sounds.hit(e); rig.shake((0.4 + e.power) * near); }
    if (falls) { sounds.collapse(e); if (e.phase === 'start') { rig.shake(Math.min(2, 0.5 + e.size / 50) * near); if (e.size > 20 && near > 0.2) f.play.slow(1.6, 6); } }
  }
  // stunt-site analytics (loop_attempt), counted for flight_end
  stunt(f, t) { try { if (t.event === 'loop_attempt' && !this.G.logbook.loop(t.props.outcome === 'made')) return; this.record(t.event, { ...f.track, ...t.props, fps: Math.round(this.perf.fps) }); } catch (err) { console.warn('stunt analytics', err); } }
  // where exactly you are, for a 🐞 report
  where(F) {
    const { rig, cam, settings } = this.G, { ac } = F, d = new THREE.Vector3(), r2 = (v) => Math.round(v * 100) / 100, r4 = (v) => Math.round(v * 1e4) / 1e4; cam.getWorldDirection(d);
    return { ...F.track, vehicle: F.track?.plane, pos: ac.x.toArray().map(r2), quat: [ac.q.x, ac.q.y, ac.q.z, ac.q.w].map(r4), cam: cam.position.toArray().map(r2), look: d.toArray().map(r4), fov: cam.fov, cam_mode: rig.mode, quality: settings.quality, tier: this.tier, time_of_day: F.world?.time ?? F.cfg?.time, weather: F.cfg?.weather, flight_s: Math.round(F.t || 0) };
  }
}
