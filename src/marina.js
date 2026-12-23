// Marinas: where boats start. Every real location with suitable water has one (loc.marina in realworld.js: how big the waves are), at a pinned spot
// (PINNED below: found from the water and shoreline data by tools/models/marinaSite.mjs). The docks are stored models (tools/models/marina.mjs).
//
// On a sea or a lake: a stretch of shore with deep water in front of it (at least ~2.5 m under the docks,
// clear water 450 m out for a channel), low, gently sloping land behind it for the boathouse, and no buildings, bridges
// or airport in the way. It gets a main pier on pilings out from the shore with finger piers and boats moored in the
// slips, a T-head fuel dock with pumps and a kiosk, a boathouse with a slipway, lamp posts, red and green buoys marking
// the channel out, and mooring buoys with boats on them.
// On a river high above the world's water level (the Colorado): a flat, wide, deep enough reach with a low
// bank: a smaller landing, a dock along the bank with a boat ramp, a fuel pump, a boat shed, boats tied up alongside,
// buoys up and down the channel.
//
// Boats start afloat at the channel's mouth, facing open water (start). The docks, piers and ramps are solid for
// everything that drives or floats (collide.js: one CollisionMesh, like the stunt park's), so cars can drive out onto
// the piers. Drawn as one merged mesh on the world's building material (one draw call), the moored boats as one mesh
// per material (all of them merged), lamps on the world's night-lights points: no new shaders.
import { PARTS } from './parts.js';
import * as THREE from 'three';
import { Builder, C } from './buildings.js';
import { CollisionMesh } from './collide.js';
import { mulberry32 } from './noise.js';
import { makePresets, analyze } from './design.js';
import { STOCK_BOATS, stockKey } from './stockBoats.js';
import { mergeByMaterialGen, buildStaticGen, runGen, sliced } from './traffic.js';
import { marinaModel } from './placeModels.js';
import { marinaPatch, onPatch } from './waterSites.js';
import { freeOnUpload } from './gpuFree.js';

const MOORED_D = { low: 2500, medium: 4000, high: 6000, ultra: 8000 }; // (m: Marina.update)

// Each place's marina site (#381), the same on every tier. The towns leave its patch clear (onMarina: realBuildings.js, realCity.js). A place without one
// here has no marina: tools/models/marinaSite.mjs finds one.
const PINNED = {
  islands: { score: 83.11050323545848, x: 5730.050393577178, z: -3630.0200493005646, s: { x: 0.19509032201612866, y: 0, z: 0.9807852804032303 }, side: -1, len: 58, channel: 450, wl: 0, depth: 1.4108622317172979 },
  lauterbrunnen: { score: 48.93733274445665, x: -1554, z: 3820, s: { x: -1, y: 0, z: 0 }, side: -1, len: 58, channel: 450, wl: 561, depth: 2.0196500000001834 },
  nyc: { score: 101.97678209724906, x: -1489.4651226111291, z: 252.96240514177444, s: { x: -0.19509032201612833, y: 0, z: -0.9807852804032304 }, side: -1, len: 58, channel: 450, wl: 0, depth: 1.5494229342275985 },
  canyon: { score: 26.788475242354178, x: 394.00167189275396, z: -17275.195107662144, s: { x: -0.016261402506864645, y: 0, z: 0.9998677746524837 }, w: 35, wl: 753.4, down: -1.5707963267948966, side: -1 },
};
export const pinnedMarina = (id) => (PINNED[id] ? JSON.parse(JSON.stringify(PINNED[id])) : undefined);
// does a footprint (P: [[x, z]...]) stand on the marina's patch (pad m round it)? Its corners or its middle inside it
// (waterSites.js onPatch: the city worker asks it too, of the patch as plain data)
export function onMarina(world, P, pad = 3) { return onPatch(marinaPatch(world.marinaSite, !!world.loc.marina?.river), P, pad); }
export class Marina {
  // cfg: loc.marina ({ at: [x, z] (where to look), r (how far), river (on a real river), waves (swell, m), seed })
  static create(world, cfg) {
    try {
      const site = world.marinaSite ?? pinnedMarina(world.loc.id); // (set before the towns: realBuildings.js)
      return site ? new Marina(world, cfg, site) : null;
    } catch (e) { console.warn('marina', e); return null; }
  }
  constructor(world, cfg, site) {
    this.world = world; this.cfg = cfg; this.site = site; this.river = !!cfg.river;
    this.x = site.x; this.z = site.z; this.wl = site.wl;
    const s = site.s; this.yaw = Math.atan2(s.x, s.z); this.cs = Math.cos(this.yaw); this.sn = Math.sin(this.yaw); // local +z: out over the water
    this.rnd = mulberry32((cfg.seed ?? 77) + Math.round(site.x) * 7 + Math.round(site.z) * 13);
    const M = marinaModel(this.river ? 'landing' : 'harbour'), { x, z, wl, cs, sn } = this, up = (o) => ({ ...o, y0: o.y0 + wl, y1: o.y1 + wl });
    this.cm = new CollisionMesh(4); this.solids = M.solids.map(up); this.moored = []; this.slips = M.slips; this.startAt = M.startAt; this.tie = M.tie; this.foot = marinaPatch(site, this.river).F;
    this.group = new THREE.Group(); this.group.name = 'marina'; world.group.add(this.group);
    const A = (this.A = new Builder()); A.setFrame(x, wl, z, this.yaw); A.append(M.shape); this.buildLand(M);
    { const ramps = this.cm.raw, dock = CollisionMesh.placed(M.coll, { x, y: wl, z }, cs, sn); this.cm.raw = [...dock.raw, ...ramps]; this.cm.n += dock.n; this.cm.build(); }
    { const L = (world.early ??= []), step = () => { if (prewarmMarina()) L.unshift(step); else sliced(this.buildBoatsGen(), L)(); }; L.push(step); } // (the moored boats, a boat a frame (prewarmMarina's steps), then placed, behind the loading screen: World.early (main.js runEarly), #469; was World.later, #371)
    const m = new THREE.Mesh(this.A.toGeometry(), world.windowMats[0]); m.castShadow = m.receiveShadow = true; this.group.add(m); this.A = null;
    {
      const L = M.lamps.p, P = []; for (let i = 0; i < L.length; i += 3) { const p = this.W(L[i], L[i + 2], wl + L[i + 1]); P.push(p.x, p.y, p.z); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(M.lamps.c, 3));
      this.group.add(new THREE.Points(g, world.lightsMat));
    }
    // nothing grows on the boathouse's patch or the pier roots
    const F = world.flora, bare = F?.bare; if (F) F.setForestMask(F.mask, (x, z) => this.bare(x, z) || (bare ? bare(x, z) : false));
  }
  // local (x along the shore, z out over the water) <-> world
  W(lx, lz, y = 0) { return new THREE.Vector3(this.x + lx * this.cs + lz * this.sn, y, this.z - lx * this.sn + lz * this.cs); }
  L(x, z) { const dx = x - this.x, dz = z - this.z; return [dx * this.cs - dz * this.sn, dx * this.sn + dz * this.cs]; }
  ground(lx, lz) { const p = this.W(lx, lz); return this.world.heightAt(p.x, p.z); }
  water(lx, lz) { if (!this.river) return this.wl; const p = this.W(lx, lz); return this.world.real?.waterAt(p.x, p.z, 30) ?? this.wl; }
  bare(x, z) { const [lx, lz] = this.L(x, z); return lx > this.foot[0] && lx < this.foot[1] && lz > this.foot[2] && lz < this.foot[3]; }
  // the moored boats (full stock models, ~250k triangles together) only within MOORED_D of the camera: specks past it
  update(cam) { if (this.mooredMesh) this.mooredMesh.visible = Math.hypot(cam.x - this.x, cam.z - this.z) < (MOORED_D[this.world.qName] ?? 6000); }
  hit(p) {
    const dx = p.x - this.x, dz = p.z - this.z; if (dx * dx + dz * dz > 120 * 120) return null;
    const [lx, lz] = this.L(p.x, p.z);
    for (const s of this.solids) if (Math.abs(lx - s.lx) < s.hx && Math.abs(lz - s.lz) < s.hz && p.y > s.y0 && p.y < s.y1) { const w = this.W(s.lx, s.lz), t = [w.x, s.y0, w.z, s.y1 - s.y0, Math.max(s.hx, s.hz)]; t.solid = true; return t; }
    return null;
  }

  // ---------- what follows the ground ----------
  // a sloping ramp from (z0, y0) up to (z1, y1), x0..x1 wide (drawn and drivable)
  ramp(x0, x1, z0, y0, z1, y1, cell = C.CONCRETE, col = 0xb0aca4) {
    const A = this.A; A.setFrame(this.x, 0, this.z, this.yaw);
    A.plainQuad([x0, y0, z0], [x0, y1, z1], [x1, y1, z1], [x1, y0, z0], cell, col);
    const yl = Math.min(y0, y1) - 1.2; A.plainQuad([x0, yl, z0], [x0, yl, z1], [x0, y1, z1], [x0, y0, z0], cell, 0x8a8680); A.plainQuad([x1, yl, z1], [x1, yl, z0], [x1, y0, z0], [x1, y1, z1], cell, 0x8a8680); // the sides
    const a = this.W(x0, z0, y0), b = this.W(x1, z0, y0), c = this.W(x1, z1, y1), d = this.W(x0, z1, y1), n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (n.y < 0) { this.cm.tri(a, c, b, 0, 1.2); this.cm.tri(a, d, c, 0, 1.2); } else { this.cm.tri(a, b, c, 0, 1.2); this.cm.tri(a, c, d, 0, 1.2); }
  }
  // the ramps, the boathouse on the land beside the pier root (its floor over its highest corner's ground, clear of the water), the mooring buoys
  buildLand(M) {
    const A = this.A, { at: [hx, hz], w, d, shape, solid } = M.house, wl = this.wl; let base = Infinity;
    for (const i of [-1, 1]) for (const j of [-1, 1]) base = Math.min(base, this.ground(hx + i * w / 2, hz + j * d / 2)); base = Math.max(base, this.water(hx, hz) + 0.4);
    { const p = this.W(hx, hz); A.setFrame(p.x, base, p.z, this.yaw); A.append(shape); } this.solids.push({ ...solid, y0: solid.y0 + base, y1: solid.y1 + base });
    this.moorings = [];
    if (this.river) {
      this.ramp(-1.2, 1.2, -6, this.ground(0, -6) + 0.05, M.dock.z, wl + M.dock.y); // gangway from the bank
      this.ramp(36, 42, -14, this.ground(39, -14) + 0.05, 12, wl + M.rampFoot, C.CONCRETE, 0x9a968e); // boat ramp: concrete down the bank beside the dock
      return;
    }
    this.ramp(-1.6, 1.6, -14, Math.max(this.ground(0, -14) + 0.03, wl + 0.3), M.pier.z, wl + M.pier.y); // up onto the pier
    this.ramp(hx - 3, hx + 3, -5.5, base - 0.05, 9, wl - 1.4, C.CONCRETE, 0x9a968e); // the boathouse's slipway down into the water
    const R = this.rnd; for (const sx of [-1, 1]) { const lx = sx * (30 + R() * 8), lz = M.pier.len * (0.45 + R() * 0.25); if (this.ground(lx, lz) >= wl - 2.5) continue;
      const p = this.W(lx, lz); A.setFrame(p.x, wl, p.z, this.yaw); A.append(M.mooring); this.moorings.push({ lx, lz: lz - 4.5, yaw: R() * 0.6 - 0.3 }); }
  }

  // ---------- moored boats (the stock boats, merged into one mesh per material) ----------
  buildBoats() { runGen(this.buildBoatsGen()); }
  // (a generator: the merge of every boat moored, a slice a step: World.later, sliced)
  *buildBoatsGen() {
    const designs = stockBoats(), R = this.rnd, W = this.world;
    if (!designs.length) return;
    const root = new THREE.Group();
    const big = designs.find((d) => d.name === 'Fireboat'), small = designs.filter((d) => d !== big);
    const place = (d, lx, lz, yaw) => {
      const s = boatStatic(d), o = s.g.clone(), p = this.W(lx, lz); o.position.set(p.x, this.water(lx, lz) - s.y, p.z); o.rotation.y = this.yaw + yaw; root.add(o);
      this.moored.push({ name: d.name, x: p.x, z: p.z, yaw: this.yaw + yaw });
    };
    for (const s of this.slips || []) if (R() < 0.75) place(small[Math.floor(R() * small.length)], s.lx, s.lz, s.yaw + (R() - 0.5) * 0.08);
    for (const m of this.moorings || []) place(small[Math.floor(R() * small.length)], m.lx, m.lz, m.yaw);
    if (this.tie && big) place(big, this.tie.lx, this.tie.lz, this.tie.yaw);
    if (!root.children.length) return;
    const merged = yield* mergeByMaterialGen(root); merged.name = 'moored';
    merged.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; freeOnUpload(m.geometry); } }); /* (this flight's own merge, never read again: its arrays let go once drawn, gpuFree.js) */
    this.group.add(merged); this.mooredMesh = merged;
    void W;
  }

  // where a boat starts: { pos, heading } (heading as Aircraft.spawn takes it: 0 = -z)
  get start() {
    const s = this.startAt, p = this.W(s.lx, s.lz), a = this.yaw + s.yaw; // local +z (out) in world: (sin a, cos a)
    return { pos: p, heading: Math.atan2(-Math.sin(a), -Math.cos(a)) };
  }
}

// ---------- the stock boats, kept for the session ----------
// The stock designs never change, so which are boats (analyze: ~250 ms the first time) and each one's merged mesh are
// worked out once; every flight's marina clones them (shared geometry: World.dispose only disposes the merged copy).
let _boats = null, _boatScan = null, _boatJob = null;
const _boatStatics = new Map();
// (which presets are boats: a hull first, then analyze, one candidate a step: all at once was ~0.75 s at 4x throttle)
// (a stock design's analysis kept in stockBoats.js, tools/bake/stockboats.mjs: analyze was ~0.1-0.4 s a boat on a tablet)
const boatInfo = (d) => STOCK_BOATS[stockKey(d)] ?? analyze(d);
function* stockBoatsGen() { const out = []; for (const d of makePresets()) { if (d.parts.some((p) => PARTS[p.id]?.boatHull)) { if (boatInfo(d).boat) out.push(d); yield; } } return out; }
const stockBoats = () => (_boats ??= runGen(stockBoatsGen())); // (a hull first: analysing every preset was ~0.25 s, #371)
// (detail 0: moored scenery; a Speedboat's hull at detail 1 was ~0.25 s at 4x throttle, one frame)
function* boatStaticGen(d) {
  const b = yield* buildStaticGen(d, 0), lift = b.children[0].position.y - d.parts[0].pos[1]; yield;
  const wl = boatInfo(d).waterline ?? 0; yield; // (buildStatic stood it on its lowest point)
  const s = { g: yield* mergeByMaterialGen(b), y: wl + lift }; _boatStatics.set(d.name, s); return s;
}
function boatStatic(d) { return _boatStatics.get(d.name) ?? runGen(boatStaticGen(d)); }
// Hangar idle time (main.js), and after the start (World.later): the first flight's share of this, a step per call (a
// boat's build is several: buildStaticGen, mergeByMaterialGen) so no single step holds up a frame for long; returns
// false when there is nothing left to do.
export function prewarmMarina() {
  if (!_boats) { _boatScan ??= stockBoatsGen(); const r = _boatScan.next(); if (r.done) { _boats ??= r.value; _boatScan = null; } return true; }
  if (_boatJob) { if (_boatJob.next().done) _boatJob = null; return true; }
  const d = _boats.find((b) => !_boatStatics.has(b.name)); if (!d) return false;
  _boatJob = boatStaticGen(d); return true;
}
