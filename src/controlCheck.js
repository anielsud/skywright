// The hangar's control check: the arrow keys or WASD, Q and E for the rudder and F for the flaps move a parked vehicle's surfaces and its people's hands as they
// would in flight; played through once when a vehicle is opened.
import * as THREE from 'three';
import { PARTS, partInfo } from './parts.js';
import { partMatrix, partScale, scaleSurface } from './design.js';
import { clamp, lerp } from './noise.js';
import { Surf, stub } from './flightK.js';
import { pose } from './aboard.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export class ControlPreview {
  constructor() {
    this.ctl = { pitch: 0, roll: 0, yaw: 0 }; this.flaps = 0; this.keys = new Set(); this.surfs = []; this.demo = 0; this.moving = false;
    window.addEventListener('keydown', (e) => this.key(e, true)); window.addEventListener('keyup', (e) => this.key(e, false));
    window.addEventListener('blur', () => this.keys.clear());
  }
  key(e, down) {
    if (!this.enabled || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) || e.metaKey || e.ctrlKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'q', 'e', 'f'].includes(k)) return;
    if (down && k === 'f' && !this.keys.has('f')) this.flaps = (this.flaps + 1) % 4;
    if (down) this.keys.add(k); else this.keys.delete(k);
    this.demo = 0; this.moving = true;
  }
  // built: the hangar's vehicle, made again (built.js), which from now on flies by this; com: from analyze()
  attach(design, built, com) {
    this.built = built; this.surfs = []; this.parts = [];
    design.parts.forEach((p, i) => { const d = PARTS[p.id]; if (!d) return; const surfaces = partInfo(p.id).surfaces.map((s) => new Surf({ role: s.role, flaps: !!d.wing?.flaps, want: { pitch: 0, roll: 0, yaw: 0 }, delta: 0 })); this.surfs.push(...surfaces); this.parts.push({ i, surfaces, alive: true, p, d }); });
    this.ac = stub({ root: built.root, parts: this.parts, gearT: 1, ctl: { throttle: 1 }, onGround: false, v: null, flaps: 0, crewSteer: 0 }); built.fly(this.ac); this.aim(design, com);
  }
  // which way each surface goes for each control, from where its part is now
  aim(design, com) {
    const m = new THREE.Matrix4(), maxs = { pitch: 1e-6, roll: 1e-6, yaw: 1e-6 };
    for (const { i, surfaces } of this.parts) {
      const p = design.parts[i]; partMatrix(p, m);
      partInfo(p.id).surfaces.forEach((s0, si) => {
        const s = scaleSurface(s0, partScale(p)), n = V(...s.n).transformDirection(m), t = V(...s.pos).applyMatrix4(m).sub(com).cross(n), tn = t.length(), sv = surfaces[si]; sv.want = { pitch: 0, roll: 0, yaw: 0 };
        if (!(tn < 0.05 || s.role === 'fixed' || s.role === 'flap')) { t.divideScalar(tn); sv.want = { pitch: t.x, yaw: -t.y, roll: -t.z }; for (const k in maxs) maxs[k] = Math.max(maxs[k], Math.abs(sv.want[k])); }
      });
    }
    for (const s of this.surfs) for (const k in maxs) { s.want[k] /= maxs[k]; if (Math.abs(s.want[k]) < 0.12) s.want[k] = 0; }
  }
  playCheck() { this.demo = 0.001; this.moving = true; }
  // returns true while anything is still moving (the hangar renders on demand)
  update(dt) {
    if (!this.parts?.length || !this.built.V) return false;
    dt = Math.min(0.1, Math.max(0, dt || 0));
    const c = this.ctl, K = this.keys;
    let tgt = { pitch: (K.has('ArrowDown') || K.has('s') ? 1 : 0) - (K.has('ArrowUp') || K.has('w') ? 1 : 0), roll: (K.has('ArrowRight') || K.has('d') ? 1 : 0) - (K.has('ArrowLeft') || K.has('a') ? 1 : 0), yaw: (K.has('e') ? 1 : 0) - (K.has('q') ? 1 : 0) };
    let flaps = this.flaps;
    if (this.demo > 0) { // stick right, left, back, forward, rudder right, left, flaps down and up again
      this.demo += dt; const T = [[0, 0, 0, 0], [0, 1, 0, 0], [0, -1, 0, 0], [1, 0, 0, 0], [-1, 0, 0, 0], [0, 0, 1, 0], [0, 0, -1, 0], [0, 0, 0, 3], [0, 0, 0, 0]], i = Math.floor(this.demo / 0.7);
      if (!(i >= 0 && i < T.length)) this.demo = 0; else { const [pi, ro, ya, fl] = T[i]; tgt = { pitch: pi, roll: ro, yaw: ya }; flaps = fl; }
    }
    const k = Math.min(1, dt * 6); let moving = this.demo > 0 || K.size > 0;
    for (const a of ['pitch', 'roll', 'yaw']) { c[a] = lerp(c[a], tgt[a], k); if (Math.abs(c[a] - tgt[a]) > 0.002) moving = true; }
    const flapDefl = [0, 0.18, 0.35, 0.6][flaps];
    for (const s of this.surfs) {
      const want = clamp(c.pitch * s.want.pitch + c.roll * s.want.roll + c.yaw * s.want.yaw, -1, 1) * 0.38 + (s.role === 'flap' && s.flaps ? flapDefl : 0);
      s.delta = lerp(s.delta, want, k);
      if (Math.abs(s.delta - want) > 0.002) moving = true;
    }
    const a = this.ac; Object.assign(a.ctl, c); a.flaps = flaps; a.crewSteer = -(c.roll + c.yaw) * 1.2; this.built.step(dt); if (pose(this.built, a, dt)) moving = true; // (the crew follows the stick / wheel)
    const was = this.moving; this.moving = moving;
    return moving || was;
  }
}
