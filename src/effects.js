// Particle effects: smoke, fire, sparks, dust, spray, feathers. What each is made of, and the two rings of particles, are in
// compiled code (kern/fx.h): a particle's motion has fixed laws (drag towards the wind, gravity, growth, fade), so only its start
// is written, and the vertex stage works out the rest from the clock (src/gfx/layers/fx.js, gfx/materials/fx_low.mat).
import * as THREE from 'three';
import { noWorld, WorldK } from './worldK.js';
import { puffTexture, glowTexture } from './materials.js';

export const FX_TEXELS = 5; // (numbers a start / 4: kern/fx.h FXN)
const TRAIL = 0, ENGINE = 1, FLAME = 2, BURN = 3, SPARKS = 4, DUST = 5, SPRAY = 6, SPLASH = 7, TIRE = 8, FEATHERS = 9, LEAVES = 10, EXPLODE = 11, KIND = { sand: 1, snow: 2, rock: 3 }; // (kern/fx.h FX_*)
class Pool {
  constructor(fx, k, cap, tex) { this.fx = fx; this.k = k; this.cap = cap; this.tex = tex; this.additive = k === 1; this.lit = new THREE.Color(1, 1, 1); this.shade = new THREE.Color(0.5, 0.5, 0.5); }
  add(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, drag = 0.5, grav = 0) { if (this.fx.p) this.fx.E.fxAdd(this.fx.p, this.k, x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, drag, grav); }
  // R: every start; used: how many; from, to: those since they were last taken (sent: they are now); t the clock, end: when the last dies
  look(sent) { const { E, p, o } = this.fx, q = (E.fxAt(p, this.k, sent ? 1 : 0), o()); return { at: q[0], used: q[1], from: q[2], to: q[3], t: q[4], end: q[5], spawns: q[6] }; }
  starts(at) { return new Float32Array(this.fx.E.memory.buffer, at, this.cap * FX_TEXELS * 4); }
}

export class Effects {
  // world: whose module they live in (its destruction makes dust and fires in them)
  constructor(scene, { flash = true, world = null } = {}) {
    const E = (this.E = world ? WorldK.of(world).E : noWorld().E), O = E.answer() >>> 0; this.scene = scene; this.p = E.fxNew(3000, 1500) >>> 0; this.o = () => new Float64Array(E.memory.buffer, O, 8);
    this.smoke = new Pool(this, 0, 3000, puffTexture()); this.fire = new Pool(this, 1, 1500, glowTexture()); this.booms = 0;
    // One flash light for explosions, reused: the number of lights in the scene is part of every lit shader, so a new
    // light would recompile them all on impact. It's in the scene only while it glows (main.js compiles the shaders
    // with it present too, before the flight starts).
    // Always in the scene (at intensity 0 when idle): adding/removing a light changes the light count, and three.js
    // then recompiles every lit shader mid-crash (#99). Only its intensity ever changes.
    // Low (flash false, #480): no flash light at all. Idle at intensity 0, it was still a point light every lit pixel of
    // every frame worked out; explosions there light up nothing around them.
    this.boom = new THREE.PointLight(0xffa040, 0, 300, 1.5); this.boom.userData = { t: 0, d: 1.2, i: 0, on: false, flash }; if (flash) scene.add(this.boom);
  }
  setLighting(world) { const u = world.clouds.uniforms; this.smoke.lit.copy(u.litColor.value); this.smoke.shade.copy(u.shadeColor.value); }
  update(dt, wind) {
    this.E.fxStep(this.p, dt, wind.x, wind.z); this.flash();
    const l = this.boom, u = l.userData;
    if (u.on) { u.t += dt; l.intensity = u.i * Math.max(0, 1 - u.t / u.d); if (u.t > u.d) { u.on = false; l.intensity = 0; } }
  }
  // the light of the last explosion, whoever set it off (a second one re-fires it)
  flash() {
    const b = new Float64Array(this.E.memory.buffer, this.E.fxBoom(this.p) >>> 0, 5); if (b[4] === this.booms) return; this.booms = b[4];
    const l = this.boom, u = l.userData, live = u.on ? Math.max(0, 1 - u.t / u.d) : 0; l.position.set(b[0], b[1] + 3, b[2]); u.i = Math.max(2000 * b[3], u.i * live); u.t = 0; l.intensity = 0; u.on = true;
  }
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
  explosion(p, power = 1) { this.do(EXPLODE, p, null, power); this.flash(); }
  dispose() { this.scene.remove(this.boom); if (this.p) this.E.fxEnd(this.p); this.p = 0; }
}
