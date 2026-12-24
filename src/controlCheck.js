// The hangar's control check: the arrow keys or WASD, Q and E for the rudder and F for the flaps move a parked vehicle's surfaces and its people's hands as they
// would in flight; played through once when a vehicle is opened. Which way each surface goes, and how far: compiled code (kern/bench.h aim, check).
import { PARTS, partInfo } from './parts.js';
import { Surf, stub } from './flightK.js';
import { pose } from './aboard.js';

const KEYS = { ArrowDown: 1, s: 1, ArrowUp: 2, w: 2, ArrowRight: 4, d: 4, ArrowLeft: 8, a: 8, e: 16, q: 32, f: 0 }; // (a bit a way to go)
export class ControlPreview {
  constructor(bench) {
    this.bench = bench; this.keys = new Set(); this.surfs = []; this.moving = false;
    window.addEventListener('keydown', (e) => this.key(e, true)); window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => this.keys.clear());
  }
  key(e, down) {
    if (!this.enabled || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) || e.metaKey || e.ctrlKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (!(k in KEYS)) return;
    this.bench.key(down && k === 'f' && !this.keys.has('f')); if (down) this.keys.add(k); else this.keys.delete(k); this.moving = true;
  }
  // built: the bench's vehicle, made again (built.js), which from now on flies by this
  attach(design, built) {
    this.built = built; this.surfs = []; this.parts = [];
    design.parts.forEach((p, i) => { const d = PARTS[p.id]; if (!d) return; const surfaces = partInfo(p.id).surfaces.map((s) => new Surf({ role: s.role, delta: 0 })); this.surfs.push(...surfaces); this.parts.push({ i, surfaces, alive: true, p, d }); });
    this.ac = stub({ root: built.root, parts: this.parts, gearT: 1, ctl: { throttle: 1 }, onGround: false, v: null, flaps: 0, crewSteer: 0 }); built.fly(this.ac); this.bench.aim(true);
  }
  playCheck() { this.bench.play(); this.moving = true; }
  // returns true while anything is still moving (the hangar renders on demand)
  update(dt) {
    if (!this.parts?.length || !this.built.V) return false;
    dt = Math.min(0.1, Math.max(0, dt || 0)); let held = 0; for (const k of this.keys) held |= KEYS[k]; if (this.keys.has('f')) held |= 64; // (held down: still moving)
    const S = this.bench.step(dt, held), a = this.ac; let moving = S.moving; this.surfs.forEach((s, i) => { s.delta = S.deltas[i]; });
    Object.assign(a.ctl, { pitch: S.pitch, roll: S.roll, yaw: S.yaw }); a.flaps = S.flaps; a.crewSteer = -(S.roll + S.yaw) * 1.2; this.built.step(dt); if (pose(this.built, a, dt)) moving = true; // (the crew follows the stick / wheel)
    const was = this.moving; this.moving = moving;
    return moving || was;
  }
}
