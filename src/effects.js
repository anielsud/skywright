// Particle effects: smoke, fire, sparks, dust, spray, feathers. What each is made of, and the two rings of particles, are in
// compiled code (kern/fx.h): a particle's motion has fixed laws (drag towards the wind, gravity, growth, fade), so only its start
// is written, and the vertex stage works out the rest from the clock (gfx/materials/fx_low.mat). Drawn by C++ too: kern/effects.h.
import * as THREE from 'three';
import { noWorld, WorldK } from './worldK.js';
import { seen } from './flightK.js';

const TRAIL = 0, ENGINE = 1, FLAME = 2, BURN = 3, SPARKS = 4, DUST = 5, SPRAY = 6, SPLASH = 7, TIRE = 8, FEATHERS = 9, LEAVES = 10, EXPLODE = 11, KIND = { sand: 1, snow: 2, rock: 3 }; // (kern/fx.h FX_*)
class Pool {
  constructor(fx, k) { this.fx = fx; this.k = k; }
  add(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, drag = 0.5, grav = 0) { if (this.fx.p) this.fx.E.fxAdd(this.fx.p, this.k, x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, drag, grav); }
  // its ring's place, how many of it are in use, where the next goes; t the clock, end: when the last dies (tools)
  look() { const { E, p, o } = this.fx, q = (E.fxAt(p, this.k), o()); return { at: q[0], used: q[1], head: q[2], t: q[3], end: q[4], spawns: q[5] }; }
}

export class Effects {
  // world: whose module they live in (its destruction makes dust and fires in them)
  constructor({ flash = true, world = null } = {}) {
    const E = (this.E = (this.K = world ? WorldK.of(world) : noWorld()).E), O = E.answer() >>> 0; this.p = E.fxNew(3000, 1500) >>> 0; this.o = () => new Float64Array(E.memory.buffer, O, 8);
    this.smoke = new Pool(this, 0); this.fire = new Pool(this, 1);
    this.flash = flash; // (whether an explosion's light shows on the ground round it, gfx/layers/flash.js: not at Low, #480)
  }
  update(dt, wind) { this.E.fxStep(this.p, dt, wind.x, wind.z); }
  do(what, p, v, a = 0, k = 0) { if (this.p) this.E.fxDo(this.p, what, p.x, p.y, p.z, v?.x || 0, v?.y || 0, v?.z || 0, a, k); }
  puff(p, v, opt = {}) {
    const c = opt.color || [0.85, 0.85, 0.85];
    this.smoke.add(p.x, p.y, p.z, v.x, v.y, v.z, opt.life || 3, opt.s0 || 1, opt.s1 || 6, c[0], c[1], c[2], opt.a ?? 0.6, opt.drag ?? 0.6, opt.grav ?? -0.3);
  }
  trail(p, color, size = 1) { this.do(TRAIL, p, { x: color.r, y: color.g, z: color.b }, size); } // (airshow smoke)
  engineSmoke(p, v, dark = 0.2) { this.do(ENGINE, p, v, dark); }
  flame(p, v, size = 1) { this.do(FLAME, p, v, size); }
  burn(p, intensity = 1) { this.do(BURN, p, null, intensity); }
  sparks(p, v, n = 10) { this.do(SPARKS, p, v, n); }
  dust(p, v, type, n = 3) { this.do(DUST, p, v, n, KIND[type] || 0); }
  spray(p, speed) { this.do(SPRAY, p, null, speed); }
  splash(p, power) { this.do(SPLASH, p, null, power); }
  tireSmoke(p) { this.do(TIRE, p); }
  feathers(p) { this.do(FEATHERS, p); }
  leaves(p) { this.do(LEAVES, p); }
  explosion(p, power = 1) { this.do(EXPLODE, p, null, power); }
  dispose() { if (this.p) this.E.fxEnd(this.p); this.p = 0; }
}

// A boat's wake and spray, a rocket's rushing air (kern/trails.h): part of the flight's effects (fx), which draw them and drop them
export class BoatFX {
  constructor(ac, fx) { this.ac = ac; this.fx = fx; this.jets = new Map(); this.do((d, n) => fx.E.wakeNew(fx.p, d, n)); }
  do(f) { if (this.fx.p) seen(this.ac, this.fx.K, f); }
  update(dt) { this.do((d, n) => this.fx.E.wakeStep(this.fx.p, d, n, dt)); }
  // a fire monitor's jet (main.js, while the smoke button is on); p: its part
  cannon(p) {
    const C = p.d.cannon; if (!C) return; let j = this.jets.get(p); if (!j) this.jets.set(p, (j = [...new THREE.Vector3(...C.tip).applyMatrix4(p.m), ...new THREE.Vector3(...C.dir).transformDirection(p.m)]));
    this.do((d, n) => this.fx.E.wakeJet(this.fx.p, d, n, ...j));
  }
}
export class Streaks {
  constructor(fx) { this.fx = fx; if (fx.p) fx.E.rushNew(fx.p); }
  update(dt, cam, ac, on) { const { E, p } = this.fx, v = ac.v; if (p) E.rushStep(p, dt, cam.x, cam.y, cam.z, v.x, v.y, v.z, ac.airFx ?? 1, on && !ac.dead ? 1 : 0); }
}
