// A flight's frame, the page's side of kern/round.h: fly() moves your vehicle and all else that moves; see() its crew, the camera and all that goes by it.
// Each is one call. What flies is told once (what it is made of: `parts`), what only the page knows goes in with each, and what happened comes back.
import { WorldK } from './worldK.js';
import { NAV_U } from './navLights.js';
import { Displays } from './displays.js';
import { happenings, handsOf, lent, whole } from './flightK.js';

const PLAY = 0, FX = 1, SONIC = 2, STREET = 3, MOVERS = 4, NAV_HELI = 5, NAV_PLANE = 6, WRECK = 7, PAD = 8, EYE = 9, SIGHT = 10, WEATHER = 11, NAV = 12, CALLER = 13, CREW = 14, LIVE = 15; // (round.h Round)
const FLY = 10, IN = 30, OUT = 13; // (how many numbers fly() needs of In; all of In; Out)
export class RoundK {
  // f: the flight (main.js F); rig: its cameras; gvis: what the g does to the eyes
  constructor(f, rig, gvis) { this.f = f; this.rig = rig; this.gvis = gvis; this.E = WorldK.of(f.world).E; this.p = this.E.rdNew() >>> 0; this.told = []; this.crew = f.ac.built?.aboard || null; if (this.crew) this.crew.flown = true; this.shown = Displays.of(f.ac, f.world); this.at = [this.E.rdAt(this.p, 0) >>> 0, this.E.rdAt(this.p, 1) >>> 0]; }
  with(k, p) { p ||= 0; if (this.told[k] !== p) { this.told[k] = p; this.E.rdWith(this.p, k, p); } }
  look() { const b = this.E.memory.buffer; if (b !== this.b) { this.b = b; this.in = new Float64Array(b, this.at[0], IN); this.out = new Float64Array(b, this.at[1], OUT); } return this; }
  // dt on: c, o: the controls and the rest, as PlayK.hands takes them; cam: the camera's place, as the last frame left it; deck: the launch pad's height, if it started there -> what happened: [your vehicle's, then from meeting the traffic]
  fly(dt, c, o, cam, deck = NaN) {
    const f = this.f, { ac, world, effects: fx, traffic: tr, play, sonic, env } = f, W = world.W; play.hands(dt, c, env, o); tr.ready(); const nav = (n) => n && n.nav.S.in(world).p;
    this.with(PLAY, play.p); this.with(FX, fx.p); this.with(SONIC, sonic.live ? sonic.p : 0); this.with(STREET, tr.vehicles.K.S); this.with(MOVERS, tr.movers.p); this.with(NAV_HELI, nav(tr.heli)); this.with(NAV_PLANE, nav(tr.pattern)); this.with(WRECK, world.destruct?.p); this.with(PAD, world.pad?.S?.in(world).p); this.with(WEATHER, world.wx.p);
    const I = this.look().in; I.set([performance.now(), +!!env.surfRay, tr.vehicles.K.surf(), +!!(world.night || W.dark > 0.5), +ac.root.visible, (W.rain || 0) * 0.3 + (W.cover || 0) * 0.15, NAV_U.night.value, NAV_U.fogK.value, deck, +!!f.boatFx]); this.eye(cam, null);
    const n = play.call(() => whole(ac, env, (E, d, n, id) => E.rdFly(this.p, d, n, id))); handsOf(ac); const L = happenings(this, n), O = this.look().out, met = O[0];
    tr.moved(O); sonic.shown(); world.pad?.swung(); return [L.slice(0, met), L.slice(met)];
  }
  eye(at, v) { const I = this.look().in, k = FLY + 4; I[k] = at.x; I[k + 1] = at.y; I[k + 2] = at.z; if (v) { I[k + 3] = v.x; I[k + 4] = v.y; I[k + 5] = v.z; } }
  // the rest of the frame. moved: the game's time it took; dt: its real time; focus: what the camera looks at instead of the vehicle; foot: you are out of it (the camera put there already: CameraRig.updateWalk); over: the flight's over already; shows: { rate, metric, players }, as Displays.before takes them -> what happened
  see(dt, moved, { focus = null, foot = false, over = false, rush = false, shows = {} } = {}) {
    const f = this.f, { ac, world, play, callouts, nav } = f, rig = this.rig, st = ac.dead || foot ? null : rig.curStation(ac), inside = rig.mode === 'cockpit' && !focus && !foot, B = this.crew, sits = inside && !!st && !!B, mode = foot ? -1 : rig.before(dt, ac, world, focus, moved, sits), S = this.gvis.sight(world), u = st?.up; if (sits) B.from(st);
    this.with(EYE, rig.p); this.with(CREW, B?.p); this.with(SIGHT, S.p); this.with(NAV, nav?.ac ? nav.S.in(world).p : 0); this.with(CALLER, callouts?.S?.in(world).p); const wx = world.wxBefore();
    const D = rig.mode === 'cockpit' && !ac.dead && !foot ? this.shown : null; this.with(LIVE, D?.p); D?.before(ac.x.x, ac.x.z, { ...shows, warns: f.stallWarn });
    const I = this.look().in, cam = rig.cam.position, v = rig.vel; I.set([mode, moved, dt, world.t + dt, cam.x, cam.y, cam.z, v.x, v.y, v.z, +sits, u ? u.x : 0, u ? u.y : 1, u ? u.z : 0, +!!(st && (st.kind === 'jet' || st.kind === 'space')), +(inside && !!st), +!!rush, +!!over, +(rig.mode === 'cockpit' && !ac.dead && !foot), callouts?.can ?? 0], FLY);
    const n = play.call(() => lent(ac, wx, (d, c) => this.E.rdSee(this.p, d, c))), L = happenings(this, n); if (!foot) rig.after(dt, ac, focus);
    this.gvis.draw(inside && !!st && !ac.dead); const O = this.look().out; nav?.told(O[11]); play.heard(); callouts?.said(); D?.after(); world.told = O[12]; return L;
  }
  // the picture's own numbers for a drawn frame, a paused one too (kern/picture.h) -> [the sun on the screen (u, v), its flare, its shafts, bloom, its threshold, warmth, saturation, near, far]
  picture(dt, full) {
    const f = this.f, { ac, world } = f, rig = this.rig, c = rig.cam, p = c.position, q = c.quaternion, m = c.projectionMatrix.elements; this.pc ||= this.E.pcNew() >>> 0; const E = WorldK.of(world).E, at = E.pcAt(this.pc, 0) >>> 0;
    new Float64Array(E.memory.buffer, at, 21).set([p.x, p.y, p.z, q.x, q.y, q.z, q.w, m[0], m[5], dt, f.t, +!!full, this.gvis.shown ? this.gvis.grey : 0, world.half, world.tiles?.far.viewDist() ?? 0, ac.x.x, ac.x.y, ac.x.z, ac.radius, +!(ac.dead || ac.wrecked), rig.mode === 'cockpit' && !ac.dead && rig.near ? rig.near : 0]);
    E.pcTake(this.pc, world.wx.p); return new Float64Array(E.memory.buffer, E.pcAt(this.pc, 1) >>> 0, 10);
  }
  end() { if (this.crew) this.crew.flown = false; this.shown?.end(); this.shown = null; if (this.p) this.E.rdEnd(this.p); if (this.pc) this.E.pcEnd(this.pc); this.p = this.pc = 0; }
}
