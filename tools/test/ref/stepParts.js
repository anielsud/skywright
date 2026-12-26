// What of a flight's step was JavaScript before kern/step.h had it, piece by piece: the page's side of its parts as they were, each on top of what is left of it in src/. For tools/test/ref/step.js (the old step), ref/roundK.js,
// ref/run.js, and the suites that compare a part alone with the JavaScript before that. OLD(thing): one of the game's own, made to be as it was.
import * as THREE from 'three';
import { PlayK } from '../../../src/playK.js';
import { Displays } from '../../../src/displays.js';
import { BoatFX } from '../../../src/effects.js';
import { Traffic } from '../../../src/traffic.js';
import { ReadoutsK } from '../../../src/readoutsK.js';
import { Sounds, Hears } from '../../../src/soundK.js';
import { PeersK } from '../../../src/peersK.js';
import { ControlsK } from '../../../src/controlsK.js';
import { ACTS } from '../../../src/controls.js';
import { ASK, WorldK, noWorld } from '../../../src/worldK.js';
import { putIn } from '../../../src/kernMod.js';
import { blockAt, handIn, handOut, happenings, into, kidOf, lent, handsOf } from '../../../src/flightK.js';
import { SPACES, VOICES } from '../../../src/soundClips.js';

export const SURFS = ['runway', 'sand', 'rock', 'grass', 'slick', 'water', 'snow'], GEARS = ['wheel', 'skid', 'float']; const OVER = ['', 'pieces', 'crashed', 'landing', 'under'];
const SOUNDS = ['splash', 'impact', 'chirp', 'crack', 'glass', 'bird', 'explosion', 'rotate', 'move', 'step']; // (S_*)
const engSound = (e) => (e.type === 'rotor' ? 'rotor' : e.sound);
export const engineKinds = (ac) => [...new Set(ac.parts.filter((p) => p.alive && p.engine && engSound(p.engine)).map((p) => engSound(p.engine)))];
// a sound: which, how loud, where (none: anywhere), and a footstep's softness (kern/afoot.h)
export const soundOf = (a) => { const at = a[2] === a[2] ? new THREE.Vector3(a[2], a[3], a[4]) : null; if (SOUNDS[a[0]] === 'step') at.soft = a[5] !== 0; return [SOUNDS[a[0]], a[1], at]; };
const STALLWARN = 1, METRIC = 2, ALL = 148, SOUND_IN = 25, SLOW = 1, MID = 2, HIDDEN = 4, OUT = 18;

// a whole frame of the flight: f(E, its block, its counts, a number of its own) -> what happened
const frame = (ac, env, f) => { const was = ASK.env, K = into(env, true); handIn(ac, env); let n; try { n = f(K.E, ...blockAt(ac), kidOf(ac)); } finally { ASK.env = was; handOut(ac); } return happenings(K, n); };
// a frame of the flight in one call (roundK.js), its World's own wind and ground: the same -> what f does
export const whole = (ac, env, f) => { const was = ASK.env, K = WorldK.of(env.world); handIn(ac, env); ASK.env = env; try { return f(K.E, ...blockAt(ac), kidOf(ac)); } finally { ASK.env = was; handOut(ac); } };
export class OldPlay extends PlayK {
  // slow motion for s seconds, unless there was some less than `after` ago
  slow(s, after) { this.W.E.plSlow(this.p, s, after); }
  over(is) { this.W.E.plOver(this.p, is ? 1 : 0); }
  call(f) { const was = [ASK.play, ASK.street]; ASK.play = this; ASK.street = this.traffic; try { return f(); } finally { [ASK.play, ASK.street] = was; } }
  // what fly() needs, put in: the controls and the rest (c, o: as fly takes them)
  hands(dt, c, env, o) {
    const { ac, world } = this, E = this.W.E, P = (k) => k?.K.K().P || 0, a = P(world.stunts), b = P(world.waterParks); for (const e of ac.events) if (e.type === 'debris') this.piece(e.debris); /* (broken off since the last frame, not by it) */ E.plWith(this.p, a, b, this.traffic.S, ac.vessel.p);
    this.look().in.set([dt, +!!o.foot, c.pitch || 0, c.roll || 0, c.yaw || 0, c.throttle || 0, c.gas || 0, c.rev || 0, c.hand || 0, c.brake || 0, +!!ac.smokeOn, +!!o.high, +!!o.arm, +!!o.warns, env.groundHeightAtSpawn || 0, +!!o.led, +!!o.sound]); world.destruct?.here(); /* (what a blow does: ready for one, with the flight's effects) */
  }
  // dt on. c: the controls; o: { foot, high, arm, warns, led, sound } (play.h In) -> what happened
  fly(dt, c, env, o) {
    const { ac } = this; this.hands(dt, c, env, o);
    const L = this.call(() => frame(ac, env, (E, d, n, id) => E.plFly(this.p, d, n, id))); handsOf(ac); return L;
  }
  met() { return this.call(() => { const n = lent(this.ac, this.W, (d, c) => this.W.E.plMeet(this.p, d, c)); return happenings(this.W, n); }); }
  // cam: where it is, how fast it moves; inside: heard from the cockpit -> what happened; what there is to hear: this.sounds
  listen(dt, at, v, inside) {
    this.look().ear.set([at.x, at.y, at.z, v.x, v.y, v.z, +!!inside, dt]); const L = happenings(this.W, lent(this.ac, this.W, (d, c) => this.W.E.plListen(this.p, d, c))); this.heard(); return L;
  }
  // what there is to hear, as listen left it: this.sounds, and the rest
  heard() {
    const H = this.look().hear, n = (x) => (x === x ? x : null);
    this.sounds = { doppler: H[0], groundSpeed: H[1], slip: n(H[2]), wheelV: n(H[3]), scrape: H[4], buffet: H[5], onGround: H[6] !== 0, gear: GEARS[H[7]], rattle: H[8], fire: H[9] ? { amt: H[10], pos: new THREE.Vector3(H[11], H[12], H[13]) } : null, surface: SURFS[H[16]] }; this.high = H[14] !== 0; this.agl = H[17]; this.water = H[18]; this.ended = OVER[H[15]];
  }
}
export class OldDisplays extends Displays {
  static of(ac, world) { return ac.built?.hasLive ? new OldDisplays(ac, world) : null; }
  // before a frame seen from the cockpit, the vehicle at x, z. rate: how fast the screens are drawn (1: as they were made to); warns: it says when it stalls; metric; players: the others flying (net.js)
  before(x, z, { rate = 1, warns = true, metric = false, players = null } = {}) {
    this.shows(x, z, players); const { E, p } = this; new Float64Array(E.memory.buffer, E.dsAt(p, 0) >>> 0, 2).set([rate, (warns ? STALLWARN : 0) | (metric ? METRIC : 0)]); ASK.live = this.live;
  }
}
export class OldBoat extends BoatFX {
  // a fire monitor's jet (main.js, while the smoke button is on); p: its part
  cannon(p) {
    const C = p.d.cannon; if (!C) return; const j = (this.jets ||= new Map()).get(p) || this.jet(p); this.jets.set(p, j);
    this.do((d, n) => this.fx.E.wakeJet(this.fx.p, d, n, ...j));
  }
}
export class OldTraffic extends Traffic {
  stream(dt, fx, cam) { this.vehicles.K.t += dt; this.vehicles.after(cam, dt, this.did); this.world.flora.update(cam); this.world.towns.update(dt, this.world.t, fx, cam); }
}
export class OldReadouts extends ReadoutsK {
  get in() { return (this._in ||= new Float64Array(this.n)); }
  // f: the flight; o: { camera, metric (the numbers'), tagsMetric (the name tags'), land, others: net.markers(), players: net.players, look: GSight.look() }
  frame(f, { camera, metric, tagsMetric = metric, land, others, players, look }) {
    const { E, way, at: A, in: I } = this, { ac, world, mission } = f, due = E.roTick(way.p, this.p, performance.now()), c = ac.ctl;
    const put = (k, ...v) => I.set(v, A[k]), num = (k, v) => { I[A[k]] = v; }; I.fill(0);
    num('metric', +!!metric); num('tagsMetric', +!!tagsMetric); I.set(look, A.look); put('camAt', camera.position.x, camera.position.y, camera.position.z);
    put('camQ', camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w); I.set(camera.projectionMatrix.elements, A.proj);
    let n = 0; for (const p of players?.values() || []) { const r = p.remote?.ac; if (r && n < 5) I.set([p.id, +(r.root.visible && !r.dead), r.x.x, r.x.y, r.x.z, r.radius], A.tags + n++ * 6); } num('nTags', n);
    if (!(due & HIDDEN)) {
      num('isCar', +!!ac.isCar); num('isBoat', +!!ac.isBoat); num('isHeli', +!!ac.isHeli); put('v', ac.v.x, ac.v.y, ac.v.z); put('q', ac.q.x, ac.q.y, ac.q.z, ac.q.w); num('dead', +!!ac.dead);
      if (due & (SLOW | MID)) {
        num('throttle', c.throttle); num('reversing', +!!ac.reversing); num('rev', c.rev || 0); num('roll', c.roll); num('pitch', c.pitch); num('yaw', c.yaw);
        const t = mission?.target?.(); if (t) { num('hasTarget', 1); put('target', t.x, t.y, t.z); }
      }
      if (due & SLOW) this.slow(f, land, others, num, put);
    }
    new Float64Array(E.memory.buffer, E.roAt(this.p) >>> 0, this.n).set(I); E.roFrame(way.p, this.p, due);
    this.sheet(due, !!E.roPieces(way.p));
  }
  slow(f, land, others, num, put) {
    const { ac, world, mission } = f, c = ac.ctl, x = ac.x, A = this.at, I = this.in;
    put('at', x.x, x.y, x.z); num('speed', ac.isCar || ac.isBoat ? ac.v.length() : ac.airspeed || 0); // (cars, bikes, boats: a speedo, over the ground; airspeed would read the wind when stopped)
    num('ground', Math.max(world.heightAt(x.x, x.z), world.waterLevel)); num('north', world.loc.north || 0); num('airFx', ac.airFx ?? 1); num('mach', ac.mach || 0); num('skin', ac.skinC ?? 15);
    num('hasRetract', +!!ac.hasRetract); num('gearDown', +!!ac.gearDown); num('gearT', ac.gearT); num('land', +!!land); num('flaps', ac.flaps); num('brake', ac.brake || 0); num('svcBrake', ac.svcBrake || 0); num('hand', c.hand || 0);
    num('hasSmoke', +!!ac.hasSmoke); num('smokeOn', +!!ac.smokeOn); num('stalled', +!!ac.stalled); num('stallLamp', +(f.stallWarn !== false)); num('g', ac.g);
    let gear = 0, abOn = 0, burning = 0, burn = Infinity; for (const p of ac.parts) { if (!p.alive) continue; if (p.gear) gear = 1; const e = p.engine; if (!e) continue; if (e.abOn) abOn = 1; if (e.burning) { burning = 1; burn = Math.min(burn, e.burn); } }
    num('gearParts', gear); num('abOn', abOn); num('burning', burning); num('burnMin', burning ? burn : 0);
    if (mission) {
      const rings = mission.rings, landing = mission.rwyName !== undefined; num('mission', rings ? 1 : landing ? 2 : 0); num('mDone', +!!mission.done);
      if (rings) { num('mTime', mission.time); num('mIdx', mission.idx); num('nRings', rings.length); rings.forEach((r, i) => I.set([r.p.x, r.p.z, +!!r.passed], A.rings + i * 3)); }
      else if (landing) { num('mScore', mission.done ? mission.score : 0); num('mVs', mission.N[2]); I.set(Array.from(String(mission.rwyName).slice(0, 8), (ch) => ch.charCodeAt(0)), A.rwy); }
    }
    let n = 0; for (const o of others || []) if (n < 5) I.set([o.x, o.z, o.hdg, parseInt(o.color.slice(1), 16)], A.others + n++ * 4); num('nOthers', n);
    this.near(f); // (builds a little of the map each time: maptiles.js)
  }
}
export class OldHears extends Hears {
  // a frame, heard at lp; clips: which of the clips have loaded, a bit each -> its numbers: the voices, the beds, the single sounds (heard.h)
  update(lp, dt, players, cockpit, clips) {
    const w = this.world, S = this.S.in(w), { E } = S, T = this.traffic, V = T?.vehicles?.K, M = T?.movers; if (V && V.W !== S.K) V.moved(S.K); M?.here(); this.hear(players);
    const G = w.loc.id === 'nyc' && w.towns?.city?.grid, r = G ? E.hsLooks(S.p, dt, lp.x, lp.y, lp.z) : 0, Y = w.W;
    E.hsFrame(S.p, dt, lp.x, lp.y, lp.z, (cockpit ? 1 : 0) | (w.night ? 2 : 0) | (Y?.storm ? 4 : 0), Y?.wind || 0, w.rain?.visible ? Y.rain : 0, clips, r ? G.E.soAround(G.p, lp.x, lp.z, r) : -1, V?.S || 0, M?.p || 0);
    return S.view(ALL + 1 + 24 * 9);
  }
}
export class OldSounds extends Sounds {
  // once a frame of the flight's, after the camera: play: its PlayK (what there is to hear: kern/play.h); cam: the camera; s: { cockpit, airspeed, stall, rain, loc, night, day, g, at, gone, mission, fwd, players, dt }
  frame(play, cam, s) {
    if (!this.now()) return; const E = this.E, p = cam.position, q = cam.quaternion, I = new Float64Array(E.memory.buffer, E.sndIn(this.M) >>> 0, SOUND_IN);
    const x = q.x, Y = q.y, z = q.z, w = q.w, loc = SPACES.indexOf(s.loc);
    I.set([p.x, p.y, p.z, -2 * (x * z + w * Y), -2 * (Y * z - w * x), 2 * (x * x + Y * Y) - 1, 2 * (x * Y - w * z), 1 - 2 * (x * x + z * z), 2 * (Y * z + w * x), // (its way and up: the quaternion's -z and y)
      +!!s.cockpit, s.airspeed, +!!s.stall, s.rain, loc < 0 ? 0 : loc, +!!s.night, +!!s.day, s.g, s.at.x, s.at.y, s.at.z, +!!s.gone, +!!s.mission, s.fwd.x, s.fwd.y, s.fwd.z]);
    E.sndFrame(this.M, play.p);
    if (this.hears) { OldHears.prototype.update.call(this.hears, p, s.dt, s.players, s.cockpit, E.sndClips(this.M)); E.sndWorld(this.M, this.hears.S.p); }
  }
}
export class OldControls extends ControlsK {
  get acts() { return (this._acts ||= []); } get c() { return (this._c ||= { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0, gas: 0, rev: 0, hand: 0, walkX: 0, walkY: 0, run: false }); }
  // -> the controls to fly with, this frame (acts: the presses the pad made meanwhile)
  step(dt) { this.E.ctlStep(this.p, dt); return this.take(); }
  // as the last step left them
  take() {
    const c = this.c, at = this.E.ctlOut(this.p) >>> 0, O = new Float64Array(this.E.memory.buffer, at, 19);
    c.pitch = O[0]; c.roll = O[1]; c.yaw = O[2]; c.throttle = O[3]; c.brake = O[4]; c.gas = O[5]; c.rev = O[6]; c.hand = O[7]; c.walkX = O[8]; c.walkY = O[9]; c.run = !!O[10];
    this.acts.length = 0; for (let i = 0; i < O[12]; i++) this.acts.push(ACTS[O[13 + i]]); return c;
  }
}
export class OldPeers extends PeersK {
  // (its own part said to the others first, as before)
  update(dt, f, camera) {
    const E = this.K; if (!this.F || f !== this.F || !E) return;
    if (this.net.role) {
      this.link.frame(); this.take(); // (what has come since the last frame)
      if (this.shown.size < this.net.players.size) this.roster();
      if (E.prDue(this.S, dt) && !f.ac.dead) {
        const ac = f.ac, rocket = ac.parts.some((p) => p.alive && p.engine?.burning);
        this.nums(E.prMine(this.S), 16).set([ac.x.x, ac.x.y, ac.x.z, ac.q.x, ac.q.y, ac.q.z, ac.q.w, ac.v.x, ac.v.y, ac.v.z, ac.ctl.throttle, ac.ctl.pitch, ac.ctl.roll, ac.ctl.yaw, ac.flaps, (ac.gearDown ? 1 : 0) | (ac.smokeOn ? 2 : 0) | (rocket ? 4 : 0)]);
        this.ours((E, p) => E.prOwn(this.S, p, performance.now()));
      }
    }
    super.update(dt, f, camera);
  }
}
const WERE = [[PlayK, OldPlay], [Displays, OldDisplays], [BoatFX, OldBoat], [Traffic, OldTraffic], [ReadoutsK, OldReadouts], [Hears, OldHears], [Sounds, OldSounds], [ControlsK, OldControls], [PeersK, OldPeers]];
export const OLD = (o) => { const w = o && WERE.find(([C]) => Object.getPrototypeOf(o) === C.prototype); if (w) Object.setPrototypeOf(o, w[1].prototype); return o; };
