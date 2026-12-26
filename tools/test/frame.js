// A flight's frame by hand, for the suites that fly one (kern/round.h): frame(), one call: your vehicle and all else that moves, then its crew, the camera and all that goes by it. In the game kern/step.h has this done.
// (fly() and see(): its two halves.) What flies is told once, what only the page knows goes in with each, and what happened comes back.
import { clockOf } from '../../src/trafficK.js';
import { WorldK, noWorld } from '../../src/worldK.js';
import { NAV_U } from '../../src/navLights.js';
import { DisplaysPart as Displays } from './pieces.js';
import { seatsIn } from '../../src/peopleK.js';
import { happenings, handsOf, lent, blockAt, handIn, handOut, kidOf } from '../../src/flightK.js';
import { ASK } from '../../src/worldK.js';
// a frame of the flight in one call, its World's own wind and ground -> what f does
const whole = (ac, env, f) => { const was = ASK.env, K = WorldK.of(env.world); handIn(ac, env); ASK.env = env; try { return f(K.E, ...blockAt(ac), kidOf(ac)); } finally { ASK.env = was; handOut(ac); } };

const PLAY = 0, FX = 1, SONIC = 2, STREET = 3, MOVERS = 4, NAV_HELI = 5, NAV_PLANE = 6, WRECK = 7, PAD = 8, EYE = 9, SIGHT = 10, WEATHER = 11, NAV = 12, CALLER = 13, CREW = 14, LIVE = 15, AFOOT = 16, RACE = 17, APPROACH = 18; // (round.h Round)
const FLY = 15, IN = 29, OUT = 14; // (how many numbers fly() needs of In; all of In, the last of them kern/run.h's; Out)
// the seat looked out of (stations.js), for the camera to be where its sitter's eyes are (src/aboard.js from)
const from = (B, st) => {
  if (B.seat === st) return; B.seat = st; const who = st.live ? B.built.crew.findIndex((c) => c.who === st.rig) : -1, r = st.eyeRest;
  B.view(1, 25).set([who, +!!st.bike, ...st.eye.toArray(), ...(r ? r.toArray() : [0, 0, 0]), Math.min(0.05 * (st.s || 1), 0.4 * (st.clear ?? st.clear0 ?? 0.05)), ...(st.live ? st.live.elements : new Array(16).fill(0))]);
};
export class RoundK {
  // f: the flight (main.js F); rig: its cameras; gvis: what the g does to the eyes
  constructor(f, rig, gvis) { this.f = f; this.rig = rig; this.gvis = gvis; this.E = WorldK.of(f.world).E; this.p = this.E.rdNew() >>> 0; this.told = []; this.crew = f.ac.built?.aboard || null; if (this.crew) this.crew.flown = true; this.shown = Displays.of(f.ac, f.world); const N = noWorld().E; this.foot = N.rdAfoot() >>> 0; this.seats = seatsIn(N, f.ac, N.halloc) >>> 0; this.with(AFOOT, this.foot); /* (there: it outlives a World) */ this.at = [this.E.rdAt(this.p, 0) >>> 0, this.E.rdAt(this.p, 1) >>> 0]; }
  get run() { return this.f.run || 0; } // (the run of the game, which hears what came of it: kern/run.h; the tests' flights have none)
  with(k, p) { p ||= 0; if (this.told[k] !== p) { this.told[k] = p; this.E.rdWith(this.p, k, p); } }
  look() { const b = this.E.memory.buffer; if (b !== this.b) { this.b = b; this.in = new Float64Array(b, this.at[0], IN); this.walks = new Float64Array(b, this.E.rdFoot(this.foot, 0) >>> 0, 7); this.offers = new Float64Array(b, this.E.rdFoot(this.foot, 1) >>> 0, 3); this.out = new Float64Array(b, this.at[1], OUT); } return this; }
  // whoever is on foot (kern/afoot.h): what they're told, before the frame; and after it, where they are. c: the stick on foot; jump: one was asked for
  walk(c, foot) {
    const f = this.f, { ac, world, walker: w } = f, C = world.crowd?.on ? world.crowd : null, k = C?.K(), now = [w?.p || 0, C?.down.p || 0, k?.p || 0], was = this.goes ||= []; if (now.some((p, i) => p !== was[i])) { this.goes = now; this.E.rdGoes(this.foot, ...now, this.seats); }
    this.look().walks.set([c.walkX || 0, c.walkY || 0, this.rig.walkYawNow(), +!!c.run, +!!f.jump, 0, C ? C.t : 0]); f.jump = false; if (foot && w) { w.put(); this.f.traffic.vehicles.K.meet = { walker: w, env: f.env }; }
  }
  // dt on: c, o: the controls and the rest, as PlayK.hands takes them; cam: the camera's place, as the last frame left it; deck: the launch pad's height, if it started there -> what happened: [your vehicle's, then from meeting the traffic]
  fly(dt, c, o, cam, deck = NaN) {
    const { ac, env, play } = this.f; this.flies(dt, c, o, cam, deck); const n = play.call(() => whole(ac, env, (E, d, n, id) => this.run ? E.rnFly(this.p, d, n, id, this.run) : E.rdFly(this.p, d, n, id))); handsOf(ac); const L = happenings(this, n), met = this.look().out[0]; this.flown(o); return [L.slice(0, met), L.slice(met)];
  }
  flies(dt, c, o, cam, deck) {
    const f = this.f, { ac, world, effects: fx, traffic: tr, play, sonic, env } = f, W = world.W; play.hands(dt, c, env, o); tr.ready(); const nav = (n) => n && n.nav.S.in(world).p;
    this.with(PLAY, play.p); this.with(FX, fx.p); this.with(SONIC, sonic.live ? sonic.p : 0); this.with(STREET, tr.vehicles.K.S); this.with(MOVERS, tr.movers.p); this.with(NAV_HELI, nav(tr.heli)); this.with(NAV_PLANE, nav(tr.pattern)); this.with(WRECK, world.destruct?.p); this.with(PAD, world.pad?.S?.in(world).p); this.with(WEATHER, world.wx.p); this.walk(c, o.foot);
    const I = this.look().in; I.set([performance.now(), +!!env.surfRay, tr.vehicles.K.surf(), +!!(world.night || W.dark > 0.5), +ac.root.visible, (W.rain || 0) * 0.3 + (W.cover || 0) * 0.15, NAV_U.night.value, NAV_U.fogK.value, deck, +!!f.boatFx, clockOf(world), +!!(world.squares && !world.squares.ready()), cam.x, cam.y, cam.z]);
  }
  flown(o) { const { world, traffic: tr, sonic, walker } = this.f; tr.moved(this.look().out); tr.vehicles.K.meet = null; if (o.foot) walker?.look(); world.crowd?.down?.look(); sonic.shown(); world.pad?.swung(); }
  // the rest of the frame. moved: the game's time it took; dt: its real time; focus: what the camera looks at instead of the vehicle; foot: you are out of it; over: the flight's over already; shows: { rate, metric, players }, as Displays.before takes them -> what happened
  see(dt, moved, o = {}) {
    const f = this.f, wx = this.sees(dt, moved, o), n = f.play.call(() => lent(f.ac, wx, (d, c, id) => this.run ? this.E.rnSee(this.p, d, c, id, this.run) : this.E.rdSee(this.p, d, c, id))), L = happenings(this, n); this.saw(dt, o); return L;
  }
  // both in one: c, o, cam, deck: as fly takes them; s: as see does (but focus: the frame finds that itself) -> what happened: [your vehicle's, from meeting the traffic, the rest]
  frame(dt, c, o, cam, deck, s) {
    const f = this.f, { ac, env, play } = f, rig = this.rig, { mode } = rig; this.flies(dt, c, o, cam, deck); this.sees(dt, dt, s); const n = play.call(() => whole(ac, env, (E, d, n, id) => this.run ? E.rnFrame(this.p, d, n, id, this.run) : E.rdFrame(this.p, d, n, id))); handsOf(ac);
    const L = happenings(this, n), O = this.look().out, met = O[0], looked = O[13]; this.flown(o); if (mode === 'cockpit' && (ac.dead || ac.wrecked)) rig.mode = 'orbit'; /* (there's nobody left to see out of it) */ this.saw(dt, s); return [L.slice(0, met), L.slice(met, looked), L.slice(looked)];
  }
  sees(dt, moved, { focus = null, foot = false, over = false, rush = false, shows = {} } = {}) {
    const f = this.f, { ac, world, play, callouts, nav } = f, rig = this.rig, st = ac.dead || foot ? null : rig.curStation(ac), inside = rig.mode === 'cockpit' && !focus && !foot, B = this.crew, sits = inside && !!st && !!B, mode = rig.before(dt, ac, world, foot ? null : focus, moved, sits, foot), S = this.gvis.sight(world), u = st?.up; if (sits) from(B, st);
    this.with(EYE, rig.p); this.with(CREW, B?.p); this.with(SIGHT, S.p); this.with(NAV, nav?.ac ? nav.S.in(world).p : 0); this.with(CALLER, callouts?.S?.in(world).p); const M = f.mission, m = M?.S.in(world).p; this.with(RACE, M?.race ? m : 0); this.with(APPROACH, M && !M.race ? m : 0); const wx = world.wxBefore();
    const D = rig.mode === 'cockpit' && !ac.dead && !foot ? this.shown : null; this.with(LIVE, D?.p); D?.before(ac.x.x, ac.x.z, { ...shows, warns: f.stallWarn });
    const I = this.look().in; I[0] = performance.now(); I.set([mode, moved, dt, world.t + dt, +sits, u ? u.x : 0, u ? u.y : 1, u ? u.z : 0, +!!(st && (st.kind === 'jet' || st.kind === 'space')), +(inside && !!st), +!!rush, +!!over, +(rig.mode === 'cockpit' && !ac.dead && !foot)], FLY); return wx;
  }
  saw(dt, { focus = null, foot = false } = {}) {
    const f = this.f, { ac, world, play, nav } = f, rig = this.rig; rig.after(dt, ac, focus, foot); const inside = rig.mode === 'cockpit' && !focus && !foot && !ac.dead, D = rig.mode === 'cockpit' && !ac.dead && !foot ? this.shown : null;
    this.gvis.shown = inside && !!rig.curStation(ac); const O = this.look().out; nav?.told(O[11]); play.heard(); D?.after(); world.told = O[12];
  }
  // what can be done from here, as see() left it: near the vehicle; it can be mended; somewhere to get out
  get near() { return this.look().offers[0] !== 0; } get mends() { return this.look().offers[1] !== 0; } get spot() { return this.look().offers[2] !== 0; }
  // the picture's own numbers for a drawn frame, a paused one too (kern/picture.h) -> [the sun on the screen (u, v), its flare, its shafts, bloom, its threshold, warmth, saturation, near, far]
  picture(dt, full) {
    const f = this.f, { ac, world } = f, rig = this.rig, c = rig.cam, p = c.position, q = c.quaternion, m = c.projectionMatrix.elements; this.pc ||= this.E.pcNew() >>> 0; const E = WorldK.of(world).E, at = E.pcAt(this.pc, 0) >>> 0;
    new Float64Array(E.memory.buffer, at, 21).set([p.x, p.y, p.z, q.x, q.y, q.z, q.w, m[0], m[5], dt, f.t, +!!full, this.gvis.shown ? this.gvis.grey : 0, world.half, world.tiles?.far.viewDist() ?? 0, ac.x.x, ac.x.y, ac.x.z, ac.radius, +!(ac.dead || ac.wrecked), rig.mode === 'cockpit' && !ac.dead && rig.near ? rig.near : 0]);
    E.pcTake(this.pc, world.wx.p); return new Float64Array(E.memory.buffer, E.pcAt(this.pc, 1) >>> 0, 12);
  }
  end() { if (this.crew) this.crew.flown = false; this.shown?.end(); this.shown = null; if (this.foot) { const N = noWorld().E; N.hfree(this.seats); N.hfree(this.foot); this.foot = 0; } if (this.p) this.E.rdEnd(this.p); if (this.pc) this.E.pcEnd(this.pc); this.p = this.pc = 0; }
}
