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
import { Site, THEMES, V, stuntMaterials, waterSigns } from './stuntKit.js';
import { WATER_SITES } from './sites.js';
import { ParksK, WAYS_IN, nums, ints } from './parksK.js';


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
    this.theme = { ...base, signs: waterSigns(base) };
    const all = stuntMaterials(this.theme); this.mats = { paint: all.paint, sign: all.sign, lamp: all.lamp };
    all.earth.map.dispose(); all.earth.dispose(); all.pool.dispose(); // (no dirt or light pools on the water)
    this.site = site;
    this.park = new WaterPark(world, site, this.mats, cfg);
    this.K = new ParksK(world); this.K.site(this.park, (...a) => this.park.put(...a));
    this.sites = [this.park]; this.start = this.park.start;
    this.stats = { ...this.park.stats, buildMs: Math.round(performance.now() - t1), planMs: Math.round(t1 - t0) };
  }
  inside(x, z, m = 0) { return this.park.inside(x, z, m); }
  update(dt, world, cam) {
    const night = world.night || (world.W?.dark ?? 0) > 0.55;
    if (night !== this.night) { this.night = night; this.mats.lamp.emissiveIntensity = night ? 7 : 0.4; this.mats.sign.emissiveIntensity = night ? 0.9 : 0.25; }
    this.park.update(night, cam, dt);
  }
  // a boat, or anything afloat, dt on, through it (kern/parks.h): what's said of it, or null
  drive(ac, dt) { return this.K.drive(ac, dt, WAYS_IN.water); }
  dispose() { this.K.end(); this.park.dispose(); for (const m of Object.values(this.mats)) { m.map?.dispose(); m.dispose(); } }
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
    this.stats.buildMs = Math.round(performance.now() - t0);
  }
  // what drives a boat through it (kern/parks.h Water), its numbers in that struct's order
  put(E, P, O, B, nb, put) {
    const { ramps: r, zones: s, gates: g, hoops: h, falls: f } = this;
    E.pkWater(P, O, put(nums(C.x0, C.x1, C.z0, C.z1, r.map((q) => [q.x0, q.xb, q.z, q.w, +(q.name === 'mega')]), s.map((q) => [q.x0, q.x1, q.z, q.w, q.target, q.push]), g.map((q) => [q.x, q.zc, q.half]), h.map((q) => [q.x, q.z, q.yc, q.R]), f.map((q) => [q.x, q.z, q.w, q.h]))), put(ints(r.length, s.length, g.length, h.length, f.length)));
  }
  inside(x, z, m = 0) { const [lx, lz] = this.local(x, z); return lx > C.x0 - m && lx < C.x1 + m && lz > C.z0 - m && lz < C.z1 + m; }


}
