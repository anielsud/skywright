// A flight's step, the page's side of kern/step.h: one call (`go`), from the controls to the readouts. What only the page knows is put in where it lies before it (`hand`: no call for it, but for a pointer that is another now);
// in the middle of it C++ asks once for what is still the page's (`asked`): the World's streaming and the others' vehicles, with all the step has moved so far handed out to what the page draws from.
import { WorldK, noWorld, ASK } from './worldK.js';
import { Displays } from './displays.js';
import { seatsIn } from './peopleK.js';
import { handIn, handOut, blockAt, kidOf } from './flightK.js';
import { berthsOf } from './cameras.js';
import { clockOf } from './trafficK.js';
import { putIn } from './kernMod.js';
import { SPACES } from './soundClips.js';
import { cabinSun } from './cabinLight.js';
import { Walker } from './walker.js';
import { FB, sub } from './frameBudget.js';

const PLAY = 0, FX = 1, SONIC = 2, STREET = 3, MOVERS = 4, NAV_HELI = 5, NAV_PLANE = 6, WRECK = 7, PAD = 8, EYE = 9, SIGHT = 10, WEATHER = 11, NAV = 12, CALLER = 13, CREW = 14, LIVE = 15, AFOOT = 16, RACE = 17, APPROACH = 18; // (round.h Whole)
const RIG = 0, SEATS = 1, READ = 2, HEARD = 3, TOWN = 4, LAMPS = 5, SCREENS_ = 6, IDS = 0, SEAT_NAMES = 1, TRACK = 2, RUNWAY = 3; // (step.h Going: with, text)
const STREAM = 1, WORLD = 2, LEAD = 4, OUTS = 5, BACK = 6, SCREENS = 7; // (step.h SP_*)
const IN = 14, OUT = 14, SLOW = 1, HIDDEN = 4, VEHICLES = ['plane', 'car', 'rocket', 'walk']; // (round.h In, what of it is the page's; Out; readouts.h RoState; controls.h Vehicle)
const enc = new TextEncoder(), listed = (L) => `${L.join('\0')}\0`;
let NUMS = null;

export class RoundK {
  // f: the flight (making.js F); rig: its cameras; gvis: what the g does to the eyes
  constructor(f, rig, gvis) {
    this.f = f; this.ac = f.ac; this.rig = rig; this.gvis = gvis; this.E = WorldK.of(f.world).E; this.p = this.E.rdNew() >>> 0; this.told = []; this.has = []; this.crew = f.ac.built?.aboard || null; if (this.crew) this.crew.flown = true; this.shown = Displays.of(f.ac, f.world);
    const N = noWorld().E; this.foot = N.rdAfoot() >>> 0; this.seats = seatsIn(N, f.ac, N.halloc) >>> 0; this.with(AFOOT, this.foot); /* (there: it outlives a World) */ this.at = [this.E.rdAt(this.p, 0) >>> 0, this.E.rdAt(this.p, 1) >>> 0]; this.g = 0;
  }
  // the flight is C++'s to step from now on (run: runK.js)
  begin(run) {
    const { f } = this, { ac } = f, N = noWorld().E, B = berthsOf(ac); this.run = run; N.areset(); this.g = N.spNew(run.p, this.p, ...blockAt(ac), kidOf(ac), putIn(N, Float64Array.from(ac.parts, (p) => p.i), N.aalloc), ac.parts.length) >>> 0;
    this.sees(RIG, this.rig.q); this.sees(SEATS, B); /* (at once: getting into a car taken from the street is seen to before its first step, and sets the camera) */
    if (!NUMS) { const b = new Uint8Array(N.memory.buffer, N.spNames() >>> 0); NUMS = Object.fromEntries(String.fromCharCode(...b.subarray(0, b.indexOf(0))).trim().split(' ').map((k, i) => [k, i])); }
    this.text(IDS, listed(ac.parts.map((p) => p.p.id))); if (B) this.text(SEAT_NAMES, listed(ac.stations.map((s) => s.name))); if (f.mission?.rwyName !== undefined) this.text(RUNWAY, String(f.mission.rwyName).slice(0, 8));
    const jets = f.boatFx ? ac.parts.flatMap((p, k) => (p.smoke && p.d.cannon ? [k, ...f.boatFx.jet(p)] : [])) : []; if (jets.length) { N.areset(); N.spCannons(this.g, putIn(N, Float64Array.from(jets), N.aalloc), jets.length / 7); }
    const G = this.G, on = (k) => ({ enumerable: true, configurable: true, get: () => this.G[NUMS[k]] !== 0, set: (v) => { this.G[NUMS[k]] = +!!v; } }), had = ac.smokeOn; Object.defineProperties(ac, { smokeOn: on('smoke'), boomed: on('boomed') }); /* (its smoke, on or off; it has been through Mach 1) */
    ac.smokeOn = had; const w = f.world; G[NUMS.smokes] = +!!ac.hasSmoke; G[NUMS.spawn] = f.env.groundHeightAtSpawn || 0; G[NUMS.rwyH] = w.loc.rwyH; G[NUMS.north] = w.loc.north || 0; G[NUMS.place] = Math.max(0, SPACES.indexOf(w.loc.id)); G[NUMS.ctl] = VEHICLES.indexOf(f.ctlKind[0]); G[NUMS.looks] = this.shown?.looks || 0; this.rig.wish(ac);
  }
  // left standing while you are in another (rnLeave: its engines off); and the one whose step is the flight's again, the other one of yours (ac, or none) standing about
  leaves() { const { ac } = this; handIn(ac); try { noWorld().E.rnLeave(this.run.p); } finally { handOut(ac); } if (this.crew) this.crew.flown = false; }
  boards(other) { const { ac } = this, N = noWorld().E; N.spOn(this.g); this.with(EYE, this.rig.eye(this.f.world)); if (this.crew) this.crew.flown = true; if (other) { handIn(other); N.rdLeft(this.foot, ...blockAt(other), kidOf(other)); } else N.rdLeft(this.foot, 0, 0, 0); if (this.f.walker) this.f.walker.vehicle = ac; this.rig.wish(ac); }
  get G() { const b = noWorld().E.memory.buffer; if (b !== this.gb) { this.gb = b; this._g = new Float64Array(b, this.g, Object.keys(NUMS).length); } return this._g; }
  get(k) { return this.G[NUMS[k]]; }
  text(k, s) { const N = noWorld().E, u = enc.encode(s); N.areset(); N.spText(this.g, k, putIn(N, u, N.aalloc), u.length); }
  with(k, p) { p ||= 0; if (this.told[k] !== p) { this.told[k] = p; this.E.rdWith(this.p, k, p); } }
  sees(k, p) { p ||= 0; if (this.has[k] !== p) { this.has[k] = p; noWorld().E.spWith(this.g, k, p); } }
  look() { const b = this.E.memory.buffer; if (b !== this.b) { this.b = b; this.in = new Float64Array(b, this.at[0], IN); this.out = new Float64Array(b, this.at[1], OUT); } return this; }

  // ---- before the step: what only the page knows
  hand() {
    const { f, run, rig, shown } = this, { ac, world, effects: fx, traffic: tr, play, sonic, env, nav, callouts, mission: M, walker } = f, { G: g } = run, cam = rig.cam, nv = (n) => n && n.nav.S.in(world).p, P = (k) => k?.K.K().P || 0;
    WorldK.of(world); for (const e of ac.events) if (e.type === 'debris') play.piece(e.debris); /* (broken off by hand since the last step) */ play.with(P(world.stunts), P(world.waterParks)); world.destruct?.here(); /* (what a blow does: ready for one) */ tr.ready();
    this.with(PLAY, play.p); this.with(FX, fx.p); this.with(SONIC, sonic.live ? sonic.p : 0); this.with(STREET, tr.vehicles.K.S); this.with(MOVERS, tr.movers.p); this.with(NAV_HELI, nv(tr.heli)); this.with(NAV_PLANE, nv(tr.pattern)); this.with(WRECK, world.destruct?.p); this.with(PAD, world.pad?.p); this.with(WEATHER, world.wx.p);
    this.with(EYE, rig.eye(world)); this.with(CREW, this.crew?.p); this.with(SIGHT, this.gvis.sight(world).p); this.with(NAV, nav?.ac ? nav.S.in(world).p : 0); this.with(CALLER, callouts?.S?.in(world).p); const m = M?.S.in(world).p; this.with(RACE, M?.race ? m : 0); this.with(APPROACH, M && !M.race ? m : 0); this.with(LIVE, shown?.p); if (shown) ASK.live = shown.live;
    this.sees(RIG, rig.q); this.sees(SEATS, berthsOf(ac)); this.sees(READ, g.readouts().p); this.sees(HEARD, g.sounds.hears?.S.in(world).p); this.sees(TOWN, world.loc.id === 'nyc' && world.towns?.city?.grid?.p); this.sees(LAMPS, tr.vehicles.signals.p); this.goes();
    if (this.track !== f.track) { this.track = f.track; this.text(TRACK, JSON.stringify(f.track)); }
    if (f.onFoot && walker) { walker.put(); tr.vehicles.K.meet = { walker, env }; } world.wxBefore(); const G = this.G, p = cam.position;
    this.look().in.set([performance.now(), +!!env.surfRay, 0, +ac.root.visible, 0, 0, 0, /* (by the weather: kern/step.h air) */ f.cfgStart === 'pad' ? world.pad.deckY : NaN, +!!f.boatFx, clockOf(world), +!!(world.squares && !world.squares.ready()), p.x, p.y, p.z]);
    G[NUMS.high] = +!!world.towns.tall; G[NUMS.arm] = +!!world.pad?.armClear; G[NUMS.crowdT] = world.crowd?.on ? world.crowd.t : 0; G[NUMS.aspect] = cam.aspect; G[NUMS.fov] = cam.fov; G[NUMS.t] = world.t; G[NUMS.led] = +!!f.steer; handIn(ac, env);
  }
  // whoever is on foot (kern/afoot.h), those of the crowd knocked over, the crowd
  goes() {
    const { world, walker: w } = this.f, C = world.crowd?.on ? world.crowd : null, k = C?.K(), now = [w?.p || 0, C?.down.p || 0, k?.p || 0], was = this.gone ||= []; if (now[0] === was[0] && now[1] === was[1] && now[2] === was[2]) return; this.gone = now; this.E.rdGoes(this.foot, ...now, this.seats);
  }
  // the vehicle and the module's own questions made ready for f, which has the C++ step it or see to a switch of it
  call(f) { const { f: F } = this, was = [ASK.env, ASK.play, ASK.step]; ASK.env = F.env; ASK.play = F.play; ASK.step = (what) => this.asked(what); try { return f(this.E); } finally { [ASK.env, ASK.play, ASK.step] = was; } }
  // a step, real s of it
  go(real) { this.real = this.f.dtReal = real; this.hand(); try { this.call((E) => E.spStep(this.g, real)); } finally { handOut(this.f.ac); } this.rig.chose(this.f.ac); this.gvis.shown = this.get('sees') !== 0; this.map(); }

  // ---- in the middle of it
  asked(what) {
    const { f } = this; if (what === LEAD) { handOut(f.ac); f.steer(); handIn(f.ac, f.env); return; } if (what === OUTS) return this.outs(); if (what === BACK) return this.back(); if (what === SCREENS) return this.shown.shows(f.ac.x.x, f.ac.x.z, this.run.G.net.players);
    handOut(f.ac); try { if (what & STREAM) this.stream(); if (what & WORLD) this.world(); } finally { handIn(f.ac); }
  }
  // all it has moved, handed out; the others' vehicles; what streams by the traffic
  stream() {
    const { f, real, run } = this, { ac, world, effects, traffic: tr, env } = f, { rig, logbook, net } = run.G, cam = rig.cam, dt = f.play.look().out[0]; if (!f.steer) rig.take(f.onFoot); tr.moved(this.look().out); tr.vehicles.K.meet = null; if (f.onFoot) f.walker?.look(); world.crowd?.down?.look(); world.pad?.swung(); ac.after(); f.left?.rests(dt, env);
    for (const e of ac.events) if (e.type === 'debris') try { logbook.partLost(f, e); } catch (err) { console.warn('part_lost', err); } /* (by hand; the rest is told by the step itself) */ ac.events.length = 0; net.update(real, f, cam);
    this.timed('f.traffic', () => tr.stream(dt, effects, cam.position)); // (a long frame's phases, diag.js: own time, the streamers inside not counted)
  }
  timed(name, f) { const t = performance.now(), u = FB.used; f(); const d = performance.now() - t; this.run.subOut += d; sub(name, d - (FB.used - u)); }
  // the World round the camera, what it is now, and who else is about
  world() {
    const { f, real, run, rig, shown } = this, { ac, world, mission } = f, { sounds, net } = run.G, cam = rig.cam, O = this.look().out, k = this.get('seat'); if (f.steer) rig.take(f.onFoot); f.nav?.told(O[11]); world.told = O[12]; if (shown && k >= 0 && !ac.dead) shown.after();
    mission?.told([], ac); ac.setCockpitView(k >= 0 ? ac.stations[k] : null); // (a race's rings as they are to be drawn; a capsule seat switches its cabin on: stations.js)
    this.timed('f.world', () => world.update(real, cam, rig.vel)); cabinSun(world.lightDir, world.q.shadows && run.perf.level < 3, world.deckNight ?? 0); // cockpits: the sun or moon through the glass (cabinLight.js: baked when there are no shadow maps)
    const L = net.players; if (L && (L.size || sounds.hears?.others.size)) sounds.hears?.hear(L.values()); run.G.readouts().others(cam, L, L?.size ? net.markers() : null);
  }
  // a little of the minimap built each time its readouts are written, and its sheet lent or sent
  map() { const due = this.get('due'), R = this.run.G.readouts(); if (due & HIDDEN) return; if (due & SLOW) R.near(this.f); R.sheet(due, this.get('pieces') !== 0); }
  // out of the vehicle: a figure for its pilot or driver, the first aboard, made the first time (the screen is black: it doesn't show); and back in
  outs() {
    const { f } = this, { ac } = f, pilot = ac.built?.crew[0] || null, R = pilot?.who; if (!f.walker) { f.walker = new Walker({ outfit: R?.kind || 'light', colors: R ? R.outfit : null, seed: R?.seed || 0 }); f.scene.add(f.walker.root); }
    f.walker.vehicle = ac; f.walker.root.visible = true; f.pilot = pilot; if (pilot) ac.built.aboard.hide(pilot, true); this.run.G.ctl.vehicle = 'walk'; this.goes(); this.placed = true;
  }
  back() { const { f } = this; f.walker.root.visible = false; if (f.pilot) f.ac.built.aboard.hide(f.pilot, false); this.run.G.ctl.vehicle = f.ctlKind[0]; }
  // what C++ has for the page to do outside a step (rnDo): what of it needs the vehicle where it is
  next() { const { ac } = this.f; let d; handIn(ac); try { d = this.call((E) => E.rnDo(this.run.p)); } finally { handOut(ac); } if (this.placed || this.f.onFoot) { this.placed = false; this.f.walker?.look(); } /* (put somewhere: out of a vehicle, into a train or out of it) */ return d; }

  // the picture's own numbers for a drawn frame, a paused one too (kern/picture.h, step.h) -> [the sun on the screen (u, v), its flare, its shafts, bloom, its threshold, warmth, saturation, near, far, contrast, vignette, a crash's shock, the hot air's clock]
  picture(dt, full) {
    const { world } = this.f, c = this.rig.cam, p = c.position, q = c.quaternion, m = c.projectionMatrix.elements; this.pc ||= this.E.pcNew() >>> 0; const E = WorldK.of(world).E, d = new Float64Array(E.memory.buffer, E.pcAt(this.pc, 0) >>> 0, 21);
    d.set([p.x, p.y, p.z, q.x, q.y, q.z, q.w, m[0], m[5]]); d[13] = world.half; d[14] = world.tiles?.far.viewDist() ?? 0; /* (what only the page has: its camera, the ground's reach) */ this.with(WEATHER, world.wx.p); return new Float64Array(E.memory.buffer, E.spPicture(this.g, this.pc, dt, +!!full) >>> 0, 14);
  }
  end() {
    if (this.crew) this.crew.flown = false; this.shown?.end(); this.shown = null; const N = noWorld().E, { ac } = this; if (this.g) { for (const k of ['smokeOn', 'boomed']) Object.defineProperty(ac, k, { value: ac[k], writable: true, enumerable: true, configurable: true }); N.spEnd(this.g); this.g = 0; }
    if (this.foot) { N.hfree(this.seats); N.hfree(this.foot); this.foot = 0; } if (this.p) this.E.rdEnd(this.p); if (this.pc) this.E.pcEnd(this.pc); this.p = this.pc = 0;
  }
}
