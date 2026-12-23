// Water parks: an aquatic stunt park for boats (and anything that floats) on open water at every real location with
// room for one (loc.waterPark): floating launch ramps you hit flat out and fly off, a MEGA JUMP over an island, a
// container barge or a log raft, a boost strip on the water, a hoop to jump through, a buoy slalom, a waterfall you
// drive through, grandstands, flags and a start arch on pontoons. Boats start at the arch ('At the water park').
//
// Where: found from the real data (findWaterSite): deep enough open water (no land, shallows, bridges, buildings on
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
import { mulberry32, clamp } from './noise.js';
import { Site, THEMES, V, Y, stuntMaterials } from './stuntKit.js';
import { toLocal } from './realworld.js';
import { naturalGround, groundGrid, groundNode } from './layout/rules.js';
import { waterSite } from './waterSites.js';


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

// ---------- finding a site ----------
const centre = (w, near) => (near?.lat != null ? toLocal(w.real.meta, near.lat, near.lon) : near || [0, 0]);
const AIRPORT = { x0: -500, x1: 800, z: 1900 };
// cfg: loc.waterPark. Returns { x, z, yaw, depth, ... } or null.
export function findWaterSite(w, cfg) {
  const t0 = performance.now(), R = w.real, rnd = mulberry32(cfg.seed ?? 211), M = w.marina, P = new THREE.Vector3();
  const [cx, cz] = centre(w, cfg.near), rad = cfg.r ?? 2500, lim = w.size / 2 - 300, need = cfg.depth ?? C.depth;
  const why = { edge: 0, airport: 0, land: 0, shallow: 0, bridge: 0, built: 0, marina: 0 };
  const no = (k) => { why[k]++; return -1; };
  // the water at (x, z) and the floor under it, or null on land. With the baked layout (#294) its chunks are the ground
  // the park will sit on, but most aren't meshed yet while the World is built: there, their natural ground away from the
  // roads (the hi grid's points, shore-snapped: layout/rules.js naturalGround) and the water over it as World.groundAt
  // has it; paving (a street, a quay, a city's lot: World.groundAt's 'runway') is land in the layout too
  const nat = w.layout ? naturalGround(w) : null, S = w.layout?.size;
  // (and there water only where the hi grid's four points round it are all under it: the layout draws the grid's cells as
  // triangles, not bilinear, so a cell with land and water corners has its shore elsewhere than natural ground's, up to
  // metres up the bank; a park's corner on such a cell stood on grass, Lauterbrunnen -3,-4 after the shore fix, #358)
  const grid = w.layout ? groundGrid(w) : null, memo = new Map(), node = (i, j) => { const k = i * 1048576 + j; let v = memo.get(k); if (v === undefined) memo.set(k, (v = groundNode(w, grid, i, j))); return v; };
  const allWet = (x, z) => { const i = Math.floor((x - grid.x0) / grid.sp), j = Math.floor((z - grid.z0) / grid.sp), wl = w.waterLevel; return node(i, j) < wl && node(i + 1, j) < wl && node(i, j + 1) < wl && node(i + 1, j + 1) < wl; };
  const water = (x, z) => {
    const g = w.groundAt(x, z), k = Math.floor(x / S) + ',' + Math.floor(z / S);
    if (nat && g.type !== 'runway' && w.layout.index.has(k) && !(w.layout.on && w.layout.active.has(k))) { if (!allWet(x, z)) return null; const f = nat(x, z), wt = w.waterOver(x, z, f); return wt ? { h: wt.h, floor: f } : null; }
    return g.type === 'water' ? { h: g.h, floor: w.heightAt(x, z) } : null;
  };
  // the water depth at (x, z) if it is open water a boat may use, else -1
  const depth = (x, z) => {
    if (Math.abs(x) > lim || Math.abs(z) > lim || (R && R.inHi(x, z) < 200)) return no('edge');
    if (x > AIRPORT.x0 && x < AIRPORT.x1 && Math.abs(z) < AIRPORT.z) return no('airport');
    const g = water(x, z); if (!g) return no('land');
    const d = g.h - g.floor; if (d < 1) return no('shallow');
    if (w.roadSurf?.q(x, z, true)) return no('bridge');
    if (w.towns?.hit?.(P.set(x, g.h + 2, z)) || w.towns?.hit?.(P.set(x, g.h + 6, z))) return no('built'); // (overwater bungalows, piers)
    if (M) { const [lx, lz] = M.L(x, z); if (Math.hypot(x - M.x, z - M.z) < 380 || (lz > -40 && lz < (M.site.channel ?? 300) + 120 && Math.abs(lx) < 90)) return no('marina'); }
    return d;
  };
  const hx = (C.x1 - C.x0) / 2, hz = (C.z1 - C.z0) / 2, mx = (C.x1 + C.x0) / 2; // (the footprint's half size and its middle along x)
  let tested = 0;
  const evaluate = (x, z, yaw, step) => {
    tested++;
    const c = Math.cos(yaw), s = Math.sin(yaw), Pt = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    let lo = Infinity, sum = 0, n = 0;
    for (let u = C.x0 - C.margin; u <= C.x1 + C.margin + 1e-6; u += step) for (let v = C.z0 - C.margin; v <= C.z1 + C.margin + 1e-6; v += step) {
      const [px, pz] = Pt(u, v), d = depth(px, pz), inner = u >= C.x0 && u <= C.x1 && v >= C.z0 && v <= C.z1;
      if (d < 0 || (inner && d < need)) return null;
      if (inner) { lo = Math.min(lo, d); sum += Math.min(d, 20); n++; }
    }
    const [ox, oz] = Pt(mx, 0);
    const mean = sum / n; // (cfg.shallow: a lagoon's turquoise shallows look best: as near this depth as there is room)
    return { x, z, yaw, depth: lo, mean, score: (Math.hypot(ox - cx, oz - cz) / rad) * (cfg.distW ?? 3) + (cfg.shallow ? Math.abs(mean - cfg.shallow) * 0.5 : Math.max(0, 5 - mean) * 0.3) };
  };
  // 1. a map of usable water round the centre and how far each cell is from the nearest unusable one (chamfer)
  const g = Math.max(24, rad / 100), N = Math.ceil((2 * rad) / g) + 1, x0 = cx - rad, z0 = cz - rad, D = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = x0 + i * g, z = z0 + j * g; D[j * N + i] = Math.hypot(x - cx, z - cz) <= rad && depth(x, z) >= need ? 1e9 : 0; }
  const dd = g * Math.SQRT2;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; let d = D[k]; if (!d) continue; if (i) d = Math.min(d, D[k - 1] + g); if (j) d = Math.min(d, D[k - N] + g); if (i && j) d = Math.min(d, D[k - N - 1] + dd); if (j && i < N - 1) d = Math.min(d, D[k - N + 1] + dd); D[k] = d; }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { const k = j * N + i; let d = D[k]; if (!d) continue; if (i < N - 1) d = Math.min(d, D[k + 1] + g); if (j < N - 1) d = Math.min(d, D[k + N] + g); if (i < N - 1 && j < N - 1) d = Math.min(d, D[k + N + 1] + dd); if (j < N - 1 && i) d = Math.min(d, D[k + N - 1] + dd); D[k] = d; }
  // 2. the roomy spots (the park's half width and its margin), nearest the hint first; each tried at every heading
  const spots = [], room = (hz + C.margin) * 0.9;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (D[j * N + i] >= room) { const x = x0 + i * g + (rnd() - 0.5) * g * 0.5, z = z0 + j * g + (rnd() - 0.5) * g * 0.5; spots.push([Math.hypot(x - cx, z - cz) - Math.min(D[j * N + i], hx) * 0.5, x, z]); }
  spots.sort((a, b) => a[0] - b[0]);
  // spread out (one in every 80 m), coarse at every heading; the best few checked finely, then refined round the best
  const picked = []; for (const sp of spots) { if (picked.length >= (cfg.tries || 40)) break; if (!picked.some((q) => Math.hypot(q[1] - sp[1], q[2] - sp[2]) < 80)) picked.push(sp); }
  const yaws = cfg.yaw != null ? [cfg.yaw] : Array.from({ length: 12 }, (_, k) => (k * Math.PI) / 12), coarse = []; // (half a turn: the footprint is a rectangle round its middle)
  for (const [, x, z] of picked) for (const yaw of yaws) {
    const c = Math.cos(yaw), s = Math.sin(yaw), q = evaluate(x - mx * c, z + mx * s, yaw, 40); // (the spot is the footprint's middle: the origin is mx behind it)
    if (q) coarse.push(q);
  }
  coarse.sort((a, b) => a.score - b.score);
  let best = null;
  for (const q of coarse.slice(0, 8)) { const f = evaluate(q.x, q.z, q.yaw, 15); if (f && (!best || f.score < best.score)) best = f; }
  if (best) for (let k = 0; k < 30; k++) {
    const x = best.x + (rnd() - 0.5) * 100, z = best.z + (rnd() - 0.5) * 100, yaw = cfg.yaw ?? best.yaw + (rnd() - 0.5) * 0.3;
    const f = evaluate(x, z, yaw, 15); if (f && f.score < best.score) best = f;
  }
  // the course runs either way along the rectangle: towards the hint's side of the water (the start nearer the shore you see from)
  if (best && cfg.yaw == null) { const c = Math.cos(best.yaw), s = Math.sin(best.yaw), [ax, az] = [best.x + C.x0 * c, best.z - C.x0 * s], [bx, bz] = [best.x + C.x1 * c, best.z - C.x1 * s]; if (Math.hypot(bx - cx, bz - cz) < Math.hypot(ax - cx, az - cz)) { const m2x = best.x + mx * c, m2z = best.z - mx * s; best.yaw += Math.PI; best.x = m2x - mx * Math.cos(best.yaw); best.z = m2z + mx * Math.sin(best.yaw); } }
  if (!best) console.warn('[waterpark] site search: candidates failed on', JSON.stringify(why));
  else Object.assign(best, { why, tested, spots: spots.length, ms: Math.round(performance.now() - t0), x: Math.round(best.x * 10) / 10, z: Math.round(best.z * 10) / 10 });
  return best;
}

// A location's water park (one: loc.waterPark), with its own materials (the same shader programs as the stunt park's).
export class WaterParks {
  static create(world, cfg) {
    try {
      const t0 = performance.now(), site = cfg.x != null ? { x: cfg.x, z: cfg.z, yaw: cfg.yaw || 0, fixed: true, ms: 0 } : waterSite('park', world, () => findWaterSite(world, cfg)); // (baked by the deploy, kept for the visit: waterSites.js)
      if (!site) { console.warn(`[waterpark] no open water for a water park at ${world.loc.id}`); return null; }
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
