// Marinas: where boats start. Every real location with suitable water has one (loc.marina in realworld.js: how big the waves are), at a pinned spot
// (sites.js). The docks are stored models (tools/models/marina.mjs).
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
import { Place } from './place.js';
import { marinaBuild, placedMesh } from './sitesK.js'; // (what stands there and where its boats lie: kern/sitesBuild.h sbMarina)
import { makePresets, analyze } from './design.js';
import { STOCK_BOATS, stockKey } from './stockBoats.js';
import { mergeByMaterialGen, runGen, sliced } from './traffic.js';
import { sceneryGen } from './scenery.js';
import { marinaModel } from './placeModels.js';
import { marinaPatch, onPatch, pinnedMarina } from './sites.js';
import { freeOnUpload } from './gpuFree.js';

const MOORED_D = { low: 2500, medium: 4000, high: 6000, ultra: 8000 }; // (m: Marina.update)

// does a footprint (P: [[x, z]...]) stand on the marina's patch (pad m round it)? Its corners or its middle inside it
// (sites.js onPatch: the city worker asks it too, of the patch as plain data)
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
    const M = marinaModel(this.river ? 'landing' : 'harbour'), { x, z, wl, cs, sn } = this, up = (o) => ({ ...o, y0: o.y0 + wl, y1: o.y1 + wl });
    this.seed = (cfg.seed ?? 77) + Math.round(site.x) * 7 + Math.round(site.z) * 13; this.slips = M.slips; this.startAt = M.startAt; this.tie = M.tie; this.foot = marinaPatch(site, this.river).F;
    this.group = new Place('marina'); world.group.add(this.group);
    const built = marinaBuild(world, this, M); this.moored = []; this.moorings = built.moorings; this.boats = built.boats;
    this.solids = [...M.solids.map(up), built.house];
    { const dock = placedMesh(M.coll, { x, y: wl, z }, cs, sn), raw = new Float64Array(dock.raw.length + built.ramps.length); raw.set(dock.raw); raw.set(built.ramps, dock.raw.length); dock.raw = raw; dock.n = raw.length / 20; this.cm = dock.build(); } // (the docks' own triangles, then the ramps)
    { const L = (world.early ??= []), step = () => { if (prewarmMarina()) L.unshift(step); else sliced(this.buildBoatsGen(), L)(); }; L.push(step); } // (the moored boats, a boat a frame (prewarmMarina's steps), then placed, behind the loading screen: World.early (main.js runEarly), #469; was World.later, #371)
    const m = new THREE.Mesh(built.shell, world.windowMats[0]); m.castShadow = m.receiveShadow = true; this.group.add(m);
    {
      const L = M.lamps.p, P = []; for (let i = 0; i < L.length; i += 3) { const p = this.W(L[i], L[i + 2], wl + L[i + 1]); P.push(p.x, p.y, p.z); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(M.lamps.c, 3));
      this.group.add(new THREE.Points(g, world.lightsMat));
    }
    // nothing grows on the boathouse's patch or the pier roots
    world.flora?.keepOff([[this.x, this.z, this.cs, this.sn, ...this.foot]]);
  }
  // local (x along the shore, z out over the water) <-> world
  W(lx, lz, y = 0) { return new THREE.Vector3(this.x + lx * this.cs + lz * this.sn, y, this.z - lx * this.sn + lz * this.cs); }
  L(x, z) { const dx = x - this.x, dz = z - this.z; return [dx * this.cs - dz * this.sn, dx * this.sn + dz * this.cs]; }
  // the moored boats (full stock models, ~250k triangles together) only within MOORED_D of the camera: specks past it
  update(cam) { if (this.mooredMesh) this.mooredMesh.visible = Math.hypot(cam.x - this.x, cam.z - this.z) < (MOORED_D[this.world.qName] ?? 6000); }
  // what is solid at it, for kern/hits.h (as helipad.js gives a pad's)
  solidsAt() { return { at: [this.x, this.z, this.cs, -this.sn, 120, -1e9, 1e9], boxes: this.solids.map((s) => [s.lx - s.hx, s.lx + s.hx, s.lz - s.hz, s.lz + s.hz, s.y0, s.y1]) }; }

  // ---------- moored boats (the stock boats, merged into one mesh per material) ----------
  buildBoats() { runGen(this.buildBoatsGen()); }
  // (a generator: the merge of every boat moored, a slice a step: World.later, sliced)
  *buildBoatsGen() {
    const designs = stockBoats();
    if (!designs.length) return;
    const root = new THREE.Group();
    const big = designs.find((d) => d.name === 'Fireboat'), small = designs.filter((d) => d !== big);
    for (const b of this.boats) { // (which lies where: kern/sitesBuild.h sbMarina)
      const d = b.pick < 0 ? big : small[Math.floor(b.pick * small.length)]; if (!d) continue;
      const s = boatStatic(d), o = s.g.clone(); o.position.set(b.x, b.y - s.y, b.z); o.rotation.y = b.yaw; root.add(o);
      this.moored.push({ name: d.name, x: b.x, z: b.z, yaw: b.yaw });
    }
    if (!root.children.length) return;
    const merged = yield* mergeByMaterialGen(root); merged.name = 'moored';
    merged.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; freeOnUpload(m.geometry); } }); /* (this flight's own merge, never read again: its arrays let go once drawn, gpuFree.js) */
    this.group.add(merged); this.mooredMesh = merged;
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
  const { group: g } = yield* sceneryGen(d, { detail: 0 }), s = { g, y: boatInfo(d).waterline ?? 0 }; _boatStatics.set(d.name, s); return s;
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
