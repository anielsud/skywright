// The daredevil canyon jump at the Grand Canyon: a huge launch ramp on the rim of a real side canyon, aimed across the
// gap at a matching landing ramp on the far rim. Found from the terrain (stuntSite.js findGap: the narrowest crossing
// near the hint that is a real gap, with level rim ground both sides, clear of roads and buildings).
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
import { clamp } from './noise.js';
import { Site, V, Y, kicker } from './stuntKit.js';
import { findGap } from './stuntSite.js';

const G = 9.81;
export const HK = 16, THETA = (25 * Math.PI) / 180, LIP = -8, RL = 260; // launch ramp height, lip angle, lip x; landing curve radius
export const STRIP = 170, SPAWN = 30; // the rocket strip's length, and the start's distance before it
export const SW = 2.8, OVER = 1.25; // the rocket strip's half-width (down the middle: ride beside it to go without), and how much faster
// than the plan it can send you (on top of your own speed: a long run-up's speed is kept)

// Where the jump goes, its flight and the ground it levels.
export function planEvel(w, cfg) {
  const g = findGap(w, { run: 300, out: 230, ...cfg }); if (!g) return null;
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
      world.group.add(m);
    }
    const back = this.Wd(V(-1, 0, 0)), side = this.Wd(V(0, 0, 1)), pos = this.W(V(P.ramp0 - STRIP - SPAWN, 0, 0));
    this.start = { id: 'evel', pos, heading: this.heading(1), lane: 4, at: (slot) => pos.clone().addScaledVector(back, 10 * slot).addScaledVector(side, slot % 2 ? -4 : slot ? 4 : 0), msg: 'DAREDEVIL CANYON JUMP! Full gas, hit the rocket strip!' };
    this.st = { phase: 'idle', chute: null, open: 0 };
    this.stats.buildMs = Math.round(performance.now() - t0);
    Object.assign(this.stats, { gap: Math.round(P.gap), jump: Math.round(P.jump), dip: Math.round(P.dip), speed: Math.round(P.v0) });
  }
  inside(x, z) { const [u, v] = this.local(x, z), P = this.P; return u > P.runStart - 10 && u < P.runEnd + 10 && Math.abs(v) < 40; }
  bare(x, z) { const [u, v] = this.local(x, z), P = this.P; return (u > P.runStart - 12 && u < 2 && Math.abs(v) < 40) || (u > P.gap - 2 && u < P.runEnd + 12 && Math.abs(v) < 40); }


  // ---- per frame ----
  // for analytics (StuntSites.where): which part of the jump a vehicle is at
  where(ac) { if (!this.inside(ac.x.x, ac.x.z)) return null; const lp = this.Lp(ac.x); return { site: 'evel', feature: `evel_${this.st.phase}`, x: Math.round(lp.x), z: Math.round(lp.z) }; }
  reset() { const st = this.st; if (st.phase !== 'idle') { st.phase = 'idle'; st.chute = null; } }
  // A car at the jump: the rocket strip, the lane, the flight, the landing, the parachutes. Messages for the HUD.
  drive(ac, dt) {
    const P = this.P, lp = ac.isCar && !ac.dead ? this.Lp(ac.x) : null;
    if (!lp || lp.x < P.runStart - 60 || lp.x > P.runEnd + 60 || Math.abs(lp.z) > 400) { this.reset(); this.chuteUpdate(ac, dt); return null; }
    const st = this.st, msgs = [], fwd = V(0, 0, -1).applyQuaternion(ac.q), fl = this.Ld(fwd), vl = this.Ld(ac.v);
    const onRun = lp.x < LIP + 1 && lp.x > P.runStart - 5 && Math.abs(lp.z) < 12, onOut = lp.x > P.gap && lp.x < P.runEnd + 5 && Math.abs(lp.z) < 14;
    if (ac.onGround) {
      this.boostPads(ac, dt, fwd, msgs);
      if (st.phase === 'air') { // down: on the landing ramp, or somewhere else
        if (onOut && lp.y > P.yB - 3) {
          st.phase = 'landed'; st.chute = 'brake'; st.open = 0;
          msgs.push({ center: 'YOU MADE IT!' }, { toast: `DAREDEVIL! ${Math.round(lp.x - st.x0)} m over the canyon`, good: true });
        } else st.phase = 'done';
      } else if (st.phase === 'rescue') { st.phase = 'done'; st.chuteT = 1.5; }
      if (onRun && st.phase !== 'landed') st.phase = 'run';
      if ((st.phase === 'run' && onRun) || (st.phase === 'landed' && onOut)) this.lane(ac, dt, fl, lp);
      if (st.phase === 'landed') { // the brake parachute: pulls you down to a crawl on the run-out
        const s = ac.v.length();
        const room = Math.max(8, P.runEnd - 25 - lp.x), dec = Math.max(22, (s * s) / (2 * room)); // (harder when a big jump came down far along it)
        if (s > 5) ac.v.multiplyScalar(Math.max(5, s - dec * dt) / s); // (more than any engine can push against)
        else if (st.chute === 'brake') { st.chute = null; st.phase = 'done'; msgs.push({ toast: 'Stopped by the parachute. What a jump!', good: true }); }
      }
    } else {
      if (st.phase === 'run' && lp.x > LIP - 6 && vl.x > 5) { st.phase = 'air'; st.x0 = lp.x; st.vy = vl.y; st.peak = false; st.k = vl.length() / P.v; st.vt = this.flightSpeed(st.k); } // (k: the launch speed against the plan's; vt: the flight it's guided along)
      if (st.phase === 'air') {
        if (!st.peak && st.vy > 0 && vl.y <= 0) { st.peak = true; msgs.push({ slowmo: 1.8, center: 'DAREDEVIL!' }); } // over the top: slow motion
        st.vy = vl.y;
        if (lp.y < Math.min(0, P.yB) - 30) { st.phase = 'rescue'; st.chute = 'rescue'; st.open = 0; msgs.push({ center: 'PARACHUTE!' }); }
        else this.airGuide(ac, dt, lp, vl);
      }
      if (st.phase === 'rescue') this.rescue(ac, dt);
    }
    this.chuteUpdate(ac, dt);
    return msgs.length ? msgs : null;
  }
  // the rails of the run-up, the ramp and the run-out: pointed along the lane and eased back to its middle
  // (on the run-up you pick your line, on the rocket strip or beside it: only kept on the deck and, unless you're steering,
  // pointed down it; on the ramp and the run-out, held straight and eased in to the middle)
  lane(ac, dt, fl, lp) {
    if (fl.x < 0.5 || ac.v.length() < 6) return;
    const P = this.P, ramp = lp.x > P.ramp0 - 8 || lp.x > P.gap, funnel = !ramp && lp.x > P.ramp0 - 60, steer = Math.abs(ac.ctl?.roll || 0), free = !ramp && !funnel && steer > 0.15;
    const err = Math.asin(clamp(fl.clone().cross(V(1, 0, 0)).y, -1, 1)), turn = new THREE.Quaternion().setFromAxisAngle(Y, err * Math.min(1, (free ? 0 : ramp || funnel ? 4 : 2.5) * dt));
    ac.q.premultiply(turn).normalize(); ac.v.applyQuaternion(turn);
    // kept on the deck; over the last 60 m funnelled in to the ramp (no sliding wide into its side at full speed)
    const keep = ramp ? (lp.x > P.gap ? 0 : 3.5) : 7 - 2.5 * clamp((lp.x - P.ramp0 + 60) / 50, 0, 1), over = Math.sign(lp.z) * Math.max(0, Math.abs(lp.z) - keep);
    const side = this.Wd(V(0, 0, 1)), k = ramp || funnel ? 6 : 2;
    ac.x.addScaledVector(side, -over * Math.min(1, k * dt));
    if (over !== 0) { const vs = ac.v.dot(side); if (vs * over > 0) ac.v.addScaledVector(side, -vs * Math.min(1, k * dt)); } // (and no drifting further out)
  }
  // In the air: nudge the flight back onto the planned path (its height, climb and speed at this point of the jump),
  // which comes down along the landing ramp, and keep the car level and pointed along its flight path, wheels down.
  // Limited (7 m/s^2, 4.5 in Simulator): a car that missed the rocket strip still falls short.
  // Faster than the plan (a long run-up): a free, bigger flight, only kept off the far end of the run-out and caught
  // softly as it comes down. Much slower (you rode beside the rocket strip): no help, into the canyon.
  // the flight from the lip at speed v: its height at x (in the jump's frame)
  flyY(v, x) { const c = Math.cos(THETA); return HK + (x - LIP) * Math.tan(THETA) - (G * (x - LIP) ** 2) / (2 * v * v * c * c); }
  flySlope(v, x) { const c = Math.cos(THETA); return Math.tan(THETA) - (G * (x - LIP)) / (v * v * c * c); }
  // the flight a launch is guided along: the plan's (down along the landing ramp) near the planned speed, a bigger one
  // when faster, but coming down no further than 130 m from the run-out's end (room for the parachute) and still on the
  // landing ramp's curve, 25 m short of its foot (it flies on ~10 m past the guided flight: landing past the curve, flat
  // onto the deck nose down, a monster truck rears up; how far along the curve ends depends on how far up the far rim is)
  flightSpeed(k) {
    const P = this.P; if (k < 1.09) return P.v;
    const xMax = Math.min(P.runEnd - 130, this.landEnd - 25), c = Math.cos(THETA), lands = (v) => { const a = (G / (2 * v * v * c * c)), b = Math.tan(THETA), d = HK - P.yB; return LIP + (b + Math.sqrt(b * b + 4 * a * d)) / (2 * a); };
    let lo = P.v, hi = k * P.v; if (lands(hi) <= xMax) return hi;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (lands(m) > xMax) hi = m; else lo = m; }
    return lo;
  }
  airGuide(ac, dt, lp, vl) {
    const P = this.P, st = this.st, k0 = st.k ?? 1, vt = st.vt ?? P.v, lim = (ac.R.assist > 0 ? 7 : 4.5) * dt;
    const ys = (x) => (x < this.landEnd ? this.landY(x) : P.yB), far = lp.x > P.gap + 3, h = far ? lp.y - ys(lp.x) : Infinity;
    if (k0 > 0.8 && (vt === P.v ? lp.x < P.xT - 2 : h > 22)) {
      const vx = vt * Math.cos(THETA), vy = this.flySlope(vt, lp.x) * vx + 1.5 * (this.flyY(vt, lp.x) + 0.9 - lp.y);
      const dvx = vx - vl.x, dvy = vy - vl.y, dvz = -0.8 * lp.z - vl.z, m = Math.hypot(dvx, dvy, dvz), k = m > lim ? lim / m : 1;
      ac.v.add(this.Wd(V(dvx * k, dvy * k, dvz * k)));
    }
    // a bigger flight's soft catch: the last 25 m down onto the landing ramp or the run-out, no faster than it can take
    if (vt > P.v && far && vl.y < 0 && h < 25) {
      const sl = (ys(lp.x + 1) - ys(lp.x - 1)) / 2, ok = sl * vl.x - (3 + 0.8 * Math.max(0, h));
      if (vl.y < ok) ac.v.y += (ok - vl.y) * Math.min(1, 5 * dt);
    }
    const f = ac.v.clone().normalize(), up = Y.clone().addScaledVector(f, -f.y).normalize(), right = f.clone().cross(up);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, f.clone().negate()));
    ac.q.slerp(q, Math.min(1, 3 * dt)).normalize(); ac.w.multiplyScalar(Math.max(0, 1 - 6 * dt));
  }
  // the rescue parachute: down gently (7 m/s), level. (Its pull holds the fall against gravity too: easing towards 7 m/s
  // alone settled where gravity's pull matched it, at 10 m/s)
  rescue(ac, dt) {
    if (ac.v.y < -7) ac.v.y = Math.min(-7, ac.v.y + (-7 - ac.v.y) * Math.min(1, 3 * dt) + G * dt);
    ac.v.x *= Math.max(0, 1 - 0.7 * dt); ac.v.z *= Math.max(0, 1 - 0.7 * dt);
    const fw = V(0, 0, -1).applyQuaternion(ac.q); fw.y = 0; if (fw.lengthSq() < 1e-4) fw.set(0, 0, -1); fw.normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(fw.clone().cross(Y), Y, fw.clone().negate()));
    ac.q.slerp(q, Math.min(1, 2 * dt)).normalize(); ac.w.multiplyScalar(Math.max(0, 1 - 4 * dt));
  }
  chuteUpdate(ac, dt) {
    const st = this.st, m = this.chute;
    if (st.chuteT > 0) { st.chuteT -= dt; if (st.chuteT <= 0) st.chute = null; }
    if (!st.chute || ac.dead) { m.visible = false; st.open = 0; return; }
    st.open = Math.min(1, st.open + dt * 2.5);
    const v = ac.v.lengthSq() > 1 ? ac.v.clone().normalize() : V(0, 0, -1).applyQuaternion(ac.q);
    if (st.chute === 'brake') { m.position.copy(ac.x).addScaledVector(v, -1.6); m.lookAt(m.position.clone().addScaledVector(v, -10).add(V(0, 1.2, 0))); m.scale.setScalar(0.25 + 0.75 * st.open); }
    else { m.position.copy(ac.x).add(V(0, 0.6, 0)); m.lookAt(m.position.clone().add(V(0, 10, 0))); m.scale.setScalar((0.25 + 0.75 * st.open) * 2); }
    m.visible = true;
  }
  dispose() { super.dispose(); this.chute?.geometry.dispose(); this.chute?.parent?.remove(this.chute); }
}
