// The hangar's control check: the arrow keys or WASD, Q and E for the rudder and F for the flaps move a parked vehicle's surfaces and its people's hands as they
// would in flight; played through once when a vehicle is opened. Which way each surface goes, how far, and when it's still: compiled code (kern/bench.h aim, check; kern/hangar.h step).
import { PARTS, partInfo } from './parts.js';
import { strips } from './flightK.js';
import { pose } from './aboard.js';

const KEYS = { ArrowDown: 1, s: 1, ArrowUp: 2, w: 2, ArrowRight: 4, d: 4, ArrowLeft: 8, a: 8, e: 16, q: 32, f: 64 }, SURF = 5, DELTA = 4; // (a bit a way to go; kern/bench.h Surf, all doubles)
export class ControlPreview {
  // K(): the hangar's compiled side (hangarK.js)
  constructor(K) {
    this.K = K; this.surfs = []; this.enabled = false;
    window.addEventListener('keydown', (e) => this.key(e, true)); window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => { if (this.enabled) this.K().loose(); });
  }
  key(e, down) {
    if (!this.enabled || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) || e.metaKey || e.ctrlKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (k in KEYS) this.K().key(KEYS[k], down);
  }
  // built: the bench's vehicle, made again (built.js), which from now on flies by this
  attach(design, built, bench) {
    this.built = built; this.parts = design.parts.map((p, i) => ({ i, p, d: PARTS[p.id], alive: true })).filter((p) => p.d); this.ac = { root: built.root, parts: this.parts, gearT: 1, ctl: { throttle: 1 }, onGround: false, v: null, flaps: 0, crewSteer: 0 };
    const own = this.parts.map((p) => partInfo(p.p.id).surfaces); this.surfs = strips(this.ac, own.flat()); let k = 0; this.parts.forEach((p, i) => { p.surfaces = this.surfs.slice(k, (k += own[i].length)); }); built.fly(this.ac); bench.aim(true);
  }
  get flies() { return !!(this.parts?.length && this.built.V); }
  // where the check has it now, shown -> whether its people still move
  show(dt) {
    const K = this.K(), a = this.ac, at = K.one('turns') / 8, D = new Float64Array(K.b), roll = K.one('roll'), yaw = K.one('yaw'); dt = Math.min(0.1, Math.max(0, dt || 0)); this.surfs.forEach((s, i) => { s.delta = D[at + i * SURF + DELTA]; });
    Object.assign(a.ctl, { pitch: K.one('pitch'), roll, yaw }); a.flaps = K.one('flaps'); a.crewSteer = -(roll + yaw) * 1.2; this.built.step(dt); return pose(this.built, a, dt); // (the crew follows the stick / wheel)
  }
}
