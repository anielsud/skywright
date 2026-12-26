// The ground, the launch pad's and the built structures' answers as the page's JavaScript gave them, before they moved to C++
// (kern/world.h): what tools/test/worldk.js holds the C++ to. refWorld(w): a World's questions, answered this way.
import { plazaIndex } from './roads.js';
import * as THREE from 'three';
import { RWY, RUNWAYS } from '../../../src/world.js';
import { physAt } from '../../../src/layout/mesh.js';
import { KIND } from '../../../src/layout/format.js';
import { CollisionMesh } from './collide.js';
const HALF = 17, RAMP = 11, RAMP_W = 8, UP = new THREE.Vector3(0, 1, 0); // (launchpad.js)
const LAYOUT = {
  // World.groundAt's answer inside an active chunk (null outside): height, normal, surface type
  ground(x, z) {
    const o = (this.out ||= [0, 0, 0, 0]), c = this.at(x, z); if (!c) return null;
    const h = physAt(c.L, c.m.fine, c.phys, x, z, o); if (!(h === h)) return null;
    const k = c.m.fine.tk[o[0]], w = this.w, n = new THREE.Vector3(o[1], o[2], o[3]), lot = k <= KIND.bank && w.cityD && w.cityPaved(x, z) > 0.5 && w.real.bare(x, z); // (a city's paved lots, as World.groundAt says)
    const air = k <= KIND.bank && w.airfieldPaved?.(x, z); // (the airfield's runways, taxiways and apron: their meshes over this ground, World.groundAt's 'runway', at least runway height)
    if (air) return { h: Math.max(h, w.loc.rwyH), n: new THREE.Vector3(0, 1, 0), type: 'runway' };
    const type = k === KIND.verge || k === KIND.gravel || k === KIND.ballast ? 'sand' : k >= KIND.tarmac || lot ? 'runway' : n.y < 0.8 ? 'rock' : w.loc.desert && !(w.real && w.real.forest(x, z) > 0.45) ? 'sand' : 'grass'; // (a desert's ground: sand, but pine needles under the rims' forests, as World.groundAt)
    return { h, n: type === 'runway' ? new THREE.Vector3(0, 1, 0) : n, type };
  },
};
const PAD = {
  // World.groundAt on the pad (null elsewhere). y: the height of the point asking (see the top of this file).
  ground(x, z, y = Infinity) {
    const dx = x - this.x, dz = z - this.z; if (!this.slab || dx * dx + dz * dz > (HALF + RAMP + 2) ** 2 * 2) return null;
    const [lx, lz] = this.toLocal(x, z), I = this.info;
    const r = Math.hypot(lx, lz); if (r > I.rIn && r < I.rOut && y > this.deckY - 0.5) return { h: this.deckY, n: UP.clone(), type: 'runway' };
    if (Math.abs(lx) <= HALF && Math.abs(lz) <= HALF) {
      if (Math.abs(lx) < this.w && lz > -this.w) return { h: this.floorY, n: UP.clone(), type: 'runway' }; // the flame trench
      return { h: this.top, n: UP.clone(), type: 'runway' };
    }
    if (Math.abs(lx) < RAMP_W / 2 && lz < -HALF && lz > -HALF - RAMP) {
      const t = (-HALF - lz) / RAMP, h = this.top + (this.lo - 0.3 - this.top) * t, n = new THREE.Vector3(0, RAMP, this.lo - 0.3 - this.top).normalize();
      return h > this.world.heightAt(x, z) ? { h, n: n.applyAxisAngle(UP, this.yaw), type: 'runway' } : null;
    }
    return null;
  },
  // the highest the pad reaches at (x, z) (World.maxGround), or -Infinity
  maxAt(x, z) {
    const dx = x - this.x, dz = z - this.z; if (!this.slab || dx * dx + dz * dz > (HALF + RAMP + 2) ** 2 * 2) return -Infinity;
    return this.deckY;
  },
};
const WORLD = {
  maxGround(x, z) {
    const S = this.roadSurf, deck = S && S.q(x, z, true) ? S.y : -Infinity; // bridge decks count
    return Math.max(this.sampleGrid(x, z), this.waterLevel, deck, this.pad ? this.pad.maxAt(x, z) : -Infinity, this.stunts ? this.stunts.topAt(x, z) : -Infinity, this.helipads ? this.helipads.topAt(x, z) : -Infinity, this.marina ? this.marina.topAt(x, z) : -Infinity, this.waterParks ? this.waterParks.topAt(x, z) : -Infinity) + (this.inAirportBox(x, z) ? 25 : 0); // (the launch pad, the stunt park's ramps and loop, rooftop helipads)
  },
  groundAt(x, z, y) {
    const e = 1.5, S = this.roadSurf, pad = this.pad?.ground(x, z, y); // the launch pad's slab, trench and stand deck
    if (pad) return pad;
    if (S && S.q(x, z, true, y ?? Infinity)) return { h: S.y, n: new THREE.Vector3(-S.gx, 1, -S.gz).normalize(), type: 'runway' }; // (a bridge's deck, a tunnel's floor: before the layout, which is the ground under them)
    if (this.layout?.on) { const L = this.layout.ground(x, z); if (L) { if (L.type !== 'runway') { const wt = this.waterOver(x, z, L.h, true); if (wt) return wt; } return L; } } // (the baked layout's ground; water over it: a river under a bridge)
    const h = this.sampleGrid(x, z);
    if (S && S.q(x, z) && S.e <= 0) return { h, n: new THREE.Vector3(-S.gx, 1, -S.gz).normalize(), type: S.surf === 2 ? 'sand' : 'runway' }; // on a road (a gravel track: loose, dusty)
    const wt = this.waterOver(x, z, h); if (wt) return wt;
    if (this.bake && !this.bake.dry && this.landAt(x, z, this.gL || (this.gL = [0, 0, 0, 0]))[0] > 0.6) return { h, n: new THREE.Vector3(0, 1, 0), type: 'water' }; // rivers, lakes
    const hx = this.sampleGrid(x + e, z), hz = this.sampleGrid(x, z + e);
    const n = new THREE.Vector3(h - hx, e, h - hz).normalize();
    if (this.cityD && this.cityPaved(x, z) > 0.5 && this.real.bare(x, z)) return { h, n, type: 'runway' }; // a city's paved ground (cityAt)
    const pz = this.plazaAt?.(x, z); if (pz && h >= this.waterLevel) return { h, n, type: pz.surf === 2 ? 'sand' : 'runway' }; // a plaza
    let type = 'grass';
    if (Math.abs(z) < RWY.len / 2 + 30 && RUNWAYS.some((r) => Math.abs(x - r.x) < RWY.width / 2 + 2)) type = 'runway';
    else if (this.isPaved(x, z)) type = 'runway';
    else if (n.y < 0.8) type = 'rock';
    else if (this.loc.desert) type = this.real && this.real.forest(x, z) > 0.45 ? 'grass' : 'sand'; // (pine needles under the real rims' forests)
    else if (h > this.loc.snowline + 100) type = 'snow';
    return { h: type === 'runway' ? Math.max(h, this.loc.rwyH) : h, n: type === 'runway' ? new THREE.Vector3(0, 1, 0) : n, type };
  },
  // the water over ground h at (x, z), if any: the sea or a lake's level, a real river above it
  // (dug: the layout's ground, which may be cut below the water level from dry ground: the lake only where the natural ground is under it, as the layout draws it, #358)
  waterOver(x, z, h, dug = false) {
    if (h < this.waterLevel && !(dug && this.shoreSnap(this.rawHeight(x, z)) >= this.waterLevel)) return { h: this.waterLevel, n: new THREE.Vector3(0, 1, 0), type: 'water' };
    const rw = this.real?.waterAt(x, z); if (rw != null && h < rw + 0.3) return { h: rw, n: new THREE.Vector3(0, 1, 0), type: 'water' }; // real rivers above the water level
    return null;
  },
  airfieldPaved(x, z) { return (Math.abs(z) < RWY.len / 2 + 30 && RUNWAYS.some((r) => Math.abs(x - r.x) < RWY.width / 2 + 2)) || this.isPaved(x, z); },
  isPaved(x, z) {
    if (x > 60 && x < 100 && Math.abs(z) < RWY.len / 2) return true; // taxiway
    if (x > 20 && x < 100 && (Math.abs(z - RWY.len / 2 + 20) < 15 || Math.abs(z + RWY.len / 2 - 20) < 15 || Math.abs(z) < 15)) return true;
    if (x > 100 && x < 330 && Math.abs(z) < 200) return true; // apron
    if (x > -180 && x < -20 && (Math.abs(z - RWY.len / 2 + 20) < 11 || Math.abs(z + RWY.len / 2 - 20) < 11 || Math.abs(z) < 11)) return true; // links between the runways
    return false;
  },
  surfRay(o, d, len) { let best = null; for (const cm of this.surfs) { const r = cm.ray(o, d, best ? best.t : len); if (r) best = r; } return best; },
  surfPoint(p) { for (const cm of this.surfs) { const r = cm.point(p); if (r) return r; } return null; },
};
export function refWorld(w) {
  const r = Object.assign(Object.create(w), WORLD), over = (o, F) => (o ? Object.assign(Object.create(o), F) : o); r.layout = over(w.layout, LAYOUT); r.pad = over(w.pad, PAD);
  r.surfs = w.surfs.map((s) => { const m = new CollisionMesh(s.cell); m.raw = Array.from(s.raw); m.n = s.n; return m.build(); });
  if (w.net.areas?.length) r.plazaAt = plazaIndex(w.net.areas);
  const all = { topAt: (x, z) => r.surfs.reduce((t, m) => Math.max(t, m.topAt(x, z)), -Infinity) }; r.stunts = all; r.helipads = r.marina = r.waterParks = null; // (every structure once)
  return r;
}
