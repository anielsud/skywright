// The daredevil canyon jump at the Grand Canyon: a huge launch ramp on the rim of a real side canyon, aimed across the
// gap at a matching landing ramp on the far rim. Where: pinned (sites.js: the narrowest crossing
// near its hint that is a real gap, with level rim ground both sides, clear of roads and buildings).
//
// The run: a stars-and-stripes run-up with a rocket strip down its middle (a steady push on top of your own speed: from
// the start line it gives you the speed the jump needs; flat out from the stunt park, through the fork, more: a bigger
// jump; ride beside it and you go without, too slow for the gap), the launch ramp (16 m high, 25 degrees at the lip),
// the flight (about 6 s, slow motion over the top), the landing ramp (its top follows the flight path, so you touch down
// along it, then curves down to the run-out) and a brake parachute that stops you on the run-out. Kid-friendly: the
// run-up keeps you on its deck and pointed down it (your line is yours), the ramp holds you in its middle, and in the
// air a helper nudges you onto the planned flight (a faster one: a bigger flight, kept short of the run-out's end and
// caught softly); it can't make up for a car that missed the boost: then a rescue parachute lowers you into the canyon. Dressing: a sign gantry, flags, grandstands, a TV
// camera tower on each rim, floodlights.
//
// Frame (stuntKit.js Site): x along the jump from the launch rim's edge (x = 0), z across it, y up from the launch
// rim's level. The far rim's edge is at x = gap.
import * as THREE from 'three';
import { Site, V, kicker } from './stuntKit.js';
import { JUMP_GAPS } from './sites.js';
import { nums } from './parksK.js';

const G = 9.81;
export const HK = 16, THETA = (25 * Math.PI) / 180, LIP = -8, RL = 260; // launch ramp height, lip angle, lip x; landing curve radius
export const STRIP = 170, SPAWN = 30; // the rocket strip's length, and the start's distance before it
export const SW = 2.8, OVER = 1.25; // the rocket strip's half-width (down the middle: ride beside it to go without), and how much faster
// than the plan it can send you (on top of your own speed: a long run-up's speed is kept)

// Where the jump goes, its flight and the ground it levels.
export function planEvel(w) {
  const g = JUMP_GAPS[w.loc.id]; if (!g) return null;
  const P = evelFlight(g), pad = (x0, x1, h) => ({ x: g.x + g.dx * (x0 + x1) / 2, z: g.z + g.dz * (x0 + x1) / 2, c: Math.cos(g.yaw), s: Math.sin(g.yaw), hx: (x1 - x0) / 2, hz: 60, blend: 50, h, fill: 12 }); // (wide and long: flat under the decks at every terrain resolution)
  return { ...P, pads: [pad(P.runStart - 10, -2, g.hA), pad(g.gap + 6, g.gap + 290, g.hB)] };
}
// The ramps and the flight over a gap ({ gap: its width, hA, hB: how high its rims are }), in the jump's own frame.
export function evelFlight(g) {
  const yB = g.hB - g.hA + 0.05, xT = g.gap + 20; // the run-out deck's level (launch frame), and the touchdown point
  const k = kicker(HK, (THETA * 180) / Math.PI), ramp0 = LIP - k.L;
  const fly = (v) => { // the flight from the lip at v: height and slope at x
    const c2 = Math.cos(THETA) ** 2;
    return { y: (x) => HK + (x - LIP) * Math.tan(THETA) - (G * (x - LIP) ** 2) / (2 * v * v * c2), slope: (x) => Math.tan(THETA) - (G * (x - LIP)) / (v * v * c2) };
  };
  // the launch speed that brings you down on the landing ramp's curve exactly where its slope is the flight path's
  let lo = 20, hi = 150;
  for (let i = 0; i < 60; i++) { const v = (lo + hi) / 2, f = fly(v), phi = Math.atan(-f.slope(xT)); if (f.y(xT) - (yB + RL * (1 - Math.cos(phi))) > 0) hi = v; else lo = v; }
  const v = (lo + hi) / 2, f = fly(v), phi = Math.atan(-f.slope(xT)), yT = f.y(xT);
  const v0 = Math.sqrt(v * v + 2 * G * HK) + 2; // the strip's speed: up the ramp you lose some (and a little to drag)
  const add = (1.15 * v0 * v0) / (2 * STRIP); // the strip's push: from a standstill at its start to past the planned speed at its end (a slow bike too)
  const runStart = ramp0 - STRIP - SPAWN - 15; // (findGap checked 300 m behind the rim and 230 m beyond the far one: clear and level)
  return {
    ...g, yB, xT, yT, v, v0, add, phi, k, ramp0, runStart, runEnd: g.gap + 222, top: f.y(LIP + (v * v * Math.sin(2 * THETA)) / (2 * G)) ,
    fly: f, jump: xT - LIP,
  };
}

// The landing ramp: its top follows the flight path (just under it) to the touchdown point, then curves down to the run-out at x = end
export function landing(P) {
  const xcx = P.xT + RL * Math.sin(P.phi), ycc = P.yB + RL;
  return { end: xcx, y: (x) => (x <= P.xT ? P.fly.y(x) - 0.35 - 0.012 * (P.xT - x) ** 2 : ycc - Math.sqrt(Math.max(0, RL * RL - (x - xcx) ** 2))) }; // (the catch dips under the path towards its front: a low flight still lands on it)
}

export class EvelJump extends Site {
  constructor(world, P, mats) {
    const t0 = performance.now();
    super(world, V(P.x, P.hA, P.z), P.yaw, 'evel');
    this.P = P;
    ({ y: this.landY, end: this.landEnd } = landing(P));
    this.buildMeshes(world, mats, 'evelJump');
    { // the parachute: a red, white and blue canopy on lines from the hitch at the origin, opening along +z
      const m = (this.chute = new THREE.Mesh(this.model.meshes('chute').chute, mats.paint)); m.name = 'evelJump-chute'; m.castShadow = true; m.receiveShadow = true; m.visible = false; m.frustumCulled = false;
      world.group.addMoving(m);
    }
    const back = this.Wd(V(-1, 0, 0)), side = this.Wd(V(0, 0, 1)), pos = this.W(V(P.ramp0 - STRIP - SPAWN, 0, 0));
    this.start = { id: 'evel', pos, heading: this.heading(1), lane: 4, at: (slot) => pos.clone().addScaledVector(back, 10 * slot).addScaledVector(side, slot % 2 ? -4 : slot ? 4 : 0), msg: 'DAREDEVIL CANYON JUMP! Full gas, hit the rocket strip!' };
    this.stats.buildMs = Math.round(performance.now() - t0);
    Object.assign(this.stats, { gap: Math.round(P.gap), jump: Math.round(P.jump), dip: Math.round(P.dip), speed: Math.round(P.v0) });
  }
  inside(x, z) { const [u, v] = this.local(x, z), P = this.P; return u > P.runStart - 10 && u < P.runEnd + 10 && Math.abs(v) < 40; }
  bare(x, z) { const [u, v] = this.local(x, z), P = this.P; return (u > P.runStart - 12 && u < 2 && Math.abs(v) < 40) || (u > P.gap - 2 && u < P.runEnd + 12 && Math.abs(v) < 40); }


  // what drives a car over it (kern/parks.h Leap), its numbers in that struct's order
  put(E, P, O, B, nb, put) { const q = this.P; E.pkLeap(P, O, B, nb, put(nums(q.runStart, q.runEnd, q.ramp0, q.gap, q.yB, q.xT, q.v, HK, THETA, LIP, RL, landing(q).end))); }

  // ---- per frame ----
  // how the jump's going: 'idle', 'run', 'air', 'landed', 'done', 'rescue'
  get phase() { return this.parks.phase; }
  set phase(s) { this.parks.phase = s; }
  update(night, cam, dt) { super.update(night, cam, dt); if (this.chute) this.parks.chute(this.chute); }
  // for analytics (StuntSites.where): which part of the jump a vehicle is at
  where(ac) { if (!this.inside(ac.x.x, ac.x.z)) return null; const lp = this.Lp(ac.x); return { site: 'evel', feature: `evel_${this.phase}`, x: Math.round(lp.x), z: Math.round(lp.z) }; }
  dispose() { super.dispose(); this.chute?.geometry.dispose(); this.chute?.parent?.remove(this.chute); }
}
