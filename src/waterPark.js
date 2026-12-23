// Water parks: an aquatic stunt park for boats (and anything that floats) on open water at every real location with
// room for one (loc.waterPark): floating launch ramps you hit flat out and fly off, a MEGA JUMP over an island, a
// container barge or a log raft, a boost strip on the water, a hoop to jump through, a buoy slalom, a waterfall you
// drive through, grandstands, flags and a start arch on pontoons. Boats start at the arch ('At the water park').
//
// Where: pinned (sites.js, found by tools/sites/water.mjs): deep enough open water (no land, shallows, bridges, buildings on
// stilts, the airfield) with a margin all round, clear of the marina and its channel, near the location's hint.
// Built with the stunt builders' kit (stuntKit.js Site: a few merged meshes on shared materials, one CollisionMesh)
// so nothing new compiles mid-flight. The ramps are 'slick' (collide.js): a wet plastic deck a hull slides up.
//
// How boats fly: the hull points ride up the ramp (aircraft.js contacts; a submerged ramp foot counts, kern/flight.h
// envPoint). Out of the water a boat's motor has nothing to push on, so the boost strip carries it to its speed
// and on up the ramp to the lip, the same for a jet ski or a fireboat. In the air, Arcade and Pilot hold a boat level
// with its flight, nose a touch up, so it lands flat on its hull (a nose-heavy hull would dive off the lip); Sim
// leaves it alone. A boat stranded high and dry on a ramp or the island is pushed back into the water.
//
// Park frame (stuntKit Site): metres from the park's origin on the water, x along the course, z across it.
//   z = 0   (main lane): start arch, boost strip, MEGA JUMP ramp, the island / barge / raft, the splashdown buoys
//   z = +38 (kickers):   a small and a medium kicker, the hoop
//   z = -38 (slalom):    five buoy gates to weave through, the waterfall
import * as THREE from 'three';
import { clamp } from './noise.js';
import { Site, THEMES, V, Y, stuntMaterials } from './stuntKit.js';
import { WATER_SITES } from './sites.js';


// the course (park frame): where everything goes
const C = {
  x0: -175, x1: 120, z0: -72, z1: 72, // the footprint (what must be open, deep water), plus the margin below
  margin: 45, depth: 2.6,
  start: -122, arch: -106,
  main: { z: 0, boost: [-56, 0], target: 23, x: 0, H: 3.4, deg: 21, w: 6, sub: 1.2 }, // the MEGA JUMP
  kick: { z: 38, ramps: [[-62, 1.0, 14, 4], [4, 1.9, 18, 4.5]], boost: 22, target: 17, hoopDx: 17, hoopR: 6.5, hoopY: 4.2 },
  slalom: { z: -38, x0: -100, dx: 34, n: 5, off: 5, half: 4.5 },
  fall: { z: -38, x: 76, w: 7.5, h: 8 }, // the waterfall
  stands: [[16, 1, 30], [16, -1, 30]], // x, side, length (at z = side * 62)
};
export { C as COURSE };

// A location's water park (one: loc.waterPark), with its own materials (the same shader programs as the stunt park's).
export class WaterParks {
  static create(world, cfg) {
    try {
      const t0 = performance.now(), site = WATER_SITES[world.loc.id];
      if (!site) { console.warn(`[waterpark] no site pinned for the water park at ${world.loc.id} (sites.js)`); return null; }
      return new WaterParks(world, cfg, site, t0);
    } catch (e) { console.warn('[waterpark]', e); return null; }
  }
  constructor(world, cfg, site, t0) {
    const base = THEMES[cfg.theme || 'tropical'], t1 = performance.now();
    this.theme = { ...base, signs: { ...base.signs, name: 'WATER PARK', jump: 'MEGA JUMP', wall: 'SLALOM', words: { loop: 'HOOP', banked: 'BOOST', tabletop: 'KICKERS', whoops: 'SPLASH!' } } };
    const all = stuntMaterials(this.theme); this.mats = { paint: all.paint, sign: all.sign, lamp: all.lamp };
    all.earth.map.dispose(); all.earth.dispose(); all.pool.dispose(); // (no dirt or light pools on the water)
    this.site = site;
    this.park = new WaterPark(world, site, this.mats, cfg);
    this.sites = [this.park]; this.start = this.park.start;
    this.stats = { ...this.park.stats, buildMs: Math.round(performance.now() - t1), planMs: Math.round(t1 - t0) };
  }
  inside(x, z, m = 0) { return this.park.inside(x, z, m); }
  update(dt, world, cam) {
    const night = world.night || (world.W?.dark ?? 0) > 0.55;
    if (night !== this.night) { this.night = night; this.mats.lamp.emissiveIntensity = night ? 7 : 0.4; this.mats.sign.emissiveIntensity = night ? 0.9 : 0.25; }
    this.park.update(night, cam, dt);
  }
  drive(ac, dt) { return this.park.drive(ac, dt); }
  dispose() { this.park.dispose(); for (const m of Object.values(this.mats)) { m.map?.dispose(); m.dispose(); } }
}

export class WaterPark extends Site {
  constructor(world, site, mats, cfg) {
    const t0 = performance.now(), wl = world.groundAt(site.x, site.z).h;
    super(world, V(site.x, wl, site.z), site.yaw, `water.${cfg.theme || 'tropical'}`);
    this.course = C; Object.assign(this, this.model.course); // (its ramps, boost zones, gates, hoops, waterfalls: what drive() watches)
    this.buildMeshes(world, mats, 'waterPark');
    this.hideAt = 7000;
    const back = this.Wd(V(-1, 0, 0)), side = this.Wd(V(0, 0, 1)), pos = this.W(V(C.start, 0, C.main.z));
    this.start = { id: 'waterpark', pos, heading: this.heading(1), at: (slot = 0) => pos.clone().addScaledVector(back, 14 * Math.ceil(slot / 2)).addScaledVector(side, slot ? (slot % 2 ? -9 : 9) : 0) };
    this.st = new WeakMap();
    this.stats.buildMs = Math.round(performance.now() - t0);
  }
  inside(x, z, m = 0) { const [lx, lz] = this.local(x, z); return lx > C.x0 - m && lx < C.x1 + m && lz > C.z0 - m && lz < C.z1 + m; }

  // ---------- per frame ----------
  // A boat (or anything afloat) in the park: the boost strip and the ramps; a boat in the air held level (Arcade,
  // Pilot); a stranded one pushed back in; big air, splashdowns, the hoop, the slalom and the waterfall told.
  drive(ac, dt) {
    if (ac.dead || !this.inside(ac.x.x, ac.x.z, 40)) { this.st.delete(ac); return null; }
    if (!ac.isBoat && !(ac._floats ??= ac.parts.some((p) => p.gear?.float))) return null;
    let st = this.st.get(ac); if (!st) this.st.set(ac, (st = { air: 0, ramp: null, maxY: 0, boost: 0, gate: -1, hits: 0, stuck: 0, prev: this.Lp(ac.x), peak: false }));
    const msgs = [], lp = this.Lp(ac.x), vl = this.Ld(ac.v), fwd = V(0, 0, -1).applyQuaternion(ac.q), wet = ac.boat ? ac.boat.wet : ac.onGround ? 1 : 0;
    const onRamp = this.ramps.find((r) => lp.x > r.x0 - 1 && lp.x < r.xb + 1 && Math.abs(lp.z - r.z) < r.w + 1.5 && lp.y > -2);
    const grounded = ac.onGround, dry = wet < 0.01;
    // the boost: up to its speed (on the strip and on up the ramp), along the way you're pointing
    for (const Z of this.zones) {
      if (!grounded || lp.x < Z.x0 || lp.x > Z.x1 || Math.abs(lp.z - Z.z) > Z.w || this.Ld(fwd).x < 0.7) continue;
      const v = ac.v.dot(fwd); if (v < Z.target) { ac.v.addScaledVector(fwd, Math.min(Z.target - v, Z.push * dt)); if (st.boost <= 0) msgs.push({ center: 'BOOST!' }); st.boost = 1.5; }
    }
    st.boost -= dt;
    if (grounded && dry && onRamp) { st.ramp = onRamp; st.air = 0; st.maxY = lp.y; st.peak = false; }
    if (!grounded && dry) { // in the air
      st.air += dt; st.maxY = Math.max(st.maxY, lp.y);
      if (st.ramp) {
        if (ac.isBoat && ac.R.assist > 0) this.airHold(ac, dt);
        if (st.ramp.name === 'mega' && !st.peak && vl.y <= 0 && st.air > 0.3) { st.peak = true; msgs.push({ center: 'MEGA JUMP!', slowmo: 1.3 }); }
      }
    } else if (!dry) { // back in the water
      if (st.ramp && st.air > 0.5) {
        const up = ac.up.y;
        msgs.push({ toast: `BIG AIR! ${st.air.toFixed(1)} s · ${Math.max(0, st.maxY).toFixed(1)} m up`, good: true });
        if (st.air > 0.9) msgs.push({ center: up > 0.7 ? 'SPLASHDOWN!' : 'SPLAT!', splash: ac.x.clone().setY(this.O.y + 0.2), power: Math.min(14, 4 + st.air * 4) });
      }
      st.air = 0; st.ramp = null; st.peak = false;
    }
    // stranded high and dry on a ramp or the island (its motor can't reach the water): slid back in, the way it points
    const stranded = grounded && dry && ac.v.length() < 1.5 && lp.y > -0.5;
    st.stuck = stranded ? st.stuck + dt : 0;
    if (st.stuck > 1.5) { const f = V(fwd.x, 0, fwd.z).normalize(); ac.v.addScaledVector(f, 5).y += 1.5; st.stuck = 0; msgs.push({ toast: 'Pushed back into the water!' }); }
    // crossing things: the hoop, the slalom gates, the waterfall
    const p0 = st.prev, cross = (x) => (p0.x < x) !== (lp.x < x), at = (x, k) => (p0[k] + (lp[k] - p0[k]) * ((x - p0.x) / (lp.x - p0.x || 1e-6)));
    for (const H of this.hoops) if (cross(H.x) && Math.hypot(at(H.x, 'z') - H.z, at(H.x, 'y') - H.yc) < H.R - 0.3) msgs.push({ center: dry ? 'HOOP JUMP!' : 'THROUGH THE HOOP!' });
    for (const F of this.falls) if (cross(F.x) && Math.abs(at(F.x, 'z') - F.z) < F.w && at(F.x, 'y') < F.h) {
      msgs.push({ center: 'SPLASH!', splash: ac.x.clone(), power: 9 });
      for (let k = -1; k <= 1; k++) msgs.push({ splash: this.W(V(F.x, 0.3, at(F.x, 'z') + k * 2)), power: 6 });
    }
    this.gates.forEach((G, i) => {
      if (!(p0.x < G.x && lp.x >= G.x)) return; // (going down the lane)
      const ok = Math.abs(at(G.x, 'z') - G.zc) < G.half;
      if (i === 0) { st.gate = 1; st.hits = ok ? 1 : 0; return; } // (into the slalom: counting)
      if (st.gate !== i) return;
      st.gate = i + 1; if (ok) st.hits++;
      if (i === this.gates.length - 1) msgs.push(st.hits === this.gates.length ? { center: 'PERFECT SLALOM!', toast: `Slalom: all ${st.hits} gates!`, good: true } : { toast: `Slalom: ${st.hits} of ${this.gates.length} gates` });
    });
    st.prev = lp;
    return msgs.length ? msgs : null;
  }
  // In the air off a ramp (Arcade, Pilot): eased level with the flight path, the nose a touch up, wings level, its
  // spin damped, so it comes down flat on its hull (a nose-heavy hull would dive off the lip; one hit off-centre would
  // roll). How far and how high it flies is its speed's.
  airHold(ac, dt) {
    const vh = Math.hypot(ac.v.x, ac.v.z); if (vh < 4 || ac.up.y < 0) return;
    const pitch = clamp(Math.atan2(ac.v.y, vh) * 0.4, -0.3, 0.3) + 0.06, f = V((ac.v.x / vh) * Math.cos(pitch), Math.sin(pitch), (ac.v.z / vh) * Math.cos(pitch));
    const up = Y.clone().addScaledVector(f, -f.y).normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.clone().cross(up), up, f.clone().negate()));
    ac.q.slerp(q, Math.min(1, 3 * ac.R.assist * dt)).normalize(); ac.w.multiplyScalar(Math.max(0, 1 - 6 * dt));
  }
}
