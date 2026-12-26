// Rooftop helipads (New York): a raised steel deck on a skyscraper's flat roof, with the H in its circle, green edge
// lights, a safety net around it, flood lights, a windsock and a little stair house with a stair down to the roof.
// Helicopters start on the first one (loc.city.helipads[0].start: 55 Water Street, by the harbour); the others are
// places to land on.
//
// The roofs are pinned (sites.js HELIPAD_ROOFS; the suite partmodels holds them to the tallest flat roof the city's
// builder finds at each point, h.roof), so every flight has the pads, whenever their buildings are made. Those buildings
// have no damage key: destruction.js never knocks them down (and leaves them standing when a neighbour falls).
//
// Collision: the deck is triangles in a CollisionMesh (collide.js), one per pad: skids and hull points stand on it
// through env.surfRay / env.surfPoint (World.surfRay), and World.maxGround knows its top. The stair house and the
// windsock mast are solid obstacles (kern/hits.h), like the launch pad's tower.
//
// Drawn by kern/sited.h, in New York's one layer of them (src/gfx/layers/sites.js): every pad's deck, paint, net, lamps and night light joined, the windsocks turned by the wind.
import * as THREE from 'three';
import { helipadModels } from './placeModels.js';
import { HELIPAD_ROOFS } from './sites.js';
import { placedMesh, padRoofs } from './sitesK.js'; // (where each stands and its collision: kern/sitesBuild.h)

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const NET = 1.6; // safety net width beyond the deck edge
// one pad: a stored model (tools/models/helipad.mjs) on its roof (u along the roof's long axis, w across it, y up), its collision mesh and solids
// at: where it stands on the roof (kern/sitesBuild.h sbRoofs): towards the view (the end nearer the look point), leaving room for the stair house behind
class Pad {
  constructor(cfg, M, at) {
    const R = HELIPAD_ROOFS[cfg.name];
    this.name = cfg.name; this.start = !!cfg.start;
    this.ux = R.ux; this.uz = R.uz; // the roof's long axis
    this.D = M.D; // the deck's half size
    this.cx = at.cx; this.cz = at.cz; this.back = at.back; /* the stair house side (local u) */ this.heading = at.heading; // (where a helicopter starts: on the H, facing the view)
    this.roofY = R.y; this.y = R.y + M.y;
    this.hl = R.hl; this.hw = R.hw; this.off = at.off; this.cfg = cfg; this.M = M;
    this.cm = placedMesh(M.coll, V(this.cx, R.y, this.cz), this.ux, -this.uz); // (u along (ux, uz): turned about y)
    this.solids = M.solids.map((s) => ({ ...s, y0: s.y0 + R.y, y1: s.y1 + R.y }));
    this.sockAt = this.W(M.sockAt[0], R.y + M.sockAt[1], M.sockAt[2]);
  }
  W(u, y, w) { return V(this.cx + this.ux * u - this.uz * w, y, this.cz + this.uz * u + this.ux * w); }
  local(x, z) { const dx = x - this.cx, dz = z - this.cz; return [dx * this.ux + dz * this.uz, -dx * this.uz + dz * this.ux]; }
  // what is solid on it, for kern/hits.h: where it is looked at (middle, axis, how far round, how low and high) and its boxes in its own frame
  solidsAt() { return { at: [this.cx, this.cz, this.ux, this.uz, this.hl + this.hw + 20, this.roofY - 2, this.roofY + 12], boxes: this.solids.map((s) => [s.u0, s.u1, s.w0, s.w1, s.y0, s.y1]) }; }
  // how far (x, z) is from the middle of the H, on the deck's level
  onDeck(x, z, m = 0) { const [u, w] = this.local(x, z); return Math.abs(u) < this.D + m && Math.abs(w) < this.D + m; }
}

export class Helipads {
  // cfgs: realCity.js CityScenery.helipads
  constructor(world, cfgs) {
    this.w = world;
    const M = helipadModels(), L = cfgs.filter((c) => HELIPAD_ROOFS[c.name] && M.pads[c.name]);
    const at = padRoofs(L.map((c) => ({ roof: HELIPAD_ROOFS[c.name], look: c.look, D: M.pads[c.name].D })), NET);
    this.pads = L.map((c, k) => new Pad(c, M.pads[c.name], at[k]));
    this.start = this.pads.find((p) => p.start) || null;
    this.cms = this.pads.map((p) => p.cm);
    this.sock = M.sock; this.stats = { pads: this.pads.length, collTris: this.cms.reduce((a, c) => a + c.n, 0) };
  }
}
