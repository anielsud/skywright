// The stunt parks' kit in the game, for every stunt park (stuntPark.js), the Grand Canyon's daredevil jump (evelJump.js) and
// the water parks (waterPark.js): a Site is a frame on the ground (origin O, turned yaw about y) where a park's model stands
// (placeModels.js: its few merged meshes, the triangles you can drive on, its boost pads; built by tools/models/parks/).
//
// It is drawn by kern/sited.h (src/gfx/layers/sites.js): earth, paint, signs, lamps, night light pools, and no lights of its own.
import * as THREE from 'three';
import { placedMesh } from './sitesK.js';
import { parkModel } from './placeModels.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const Y = V(0, 1, 0);
export const PAINT = 0, DIRT = 1, ROCK = 2; // collide.js SURFACES ids: 'runway' (smooth: painted steel/concrete), 'sand' (dust), 'rock'
export const col = (h) => new THREE.Color(h);

// ---- themes: a park's look, what the game itself paints: the pad's ground, the signs (the rest: tools/models/parks/kit.mjs) ----
export const THEMES = {
  canyon: {
    pad: [0xc49a6a, 0x8f6440, 0xe8e2d4], // ground, worn track, chalk lines
    signs: { style: 'classic', name: 'STUNT PARK', jump: 'CANYON JUMP', wall: 'WALL RIDE' },
  },
  urban: { // New York
    pad: [0x8c8a86, 0x55575a, 0xf2f2ea], // concrete, asphalt, white lines
    signs: { style: 'graffiti', name: 'STUNT PARK', jump: 'CONTAINER JUMP', wall: 'HALF PIPE' },
  },
  alpine: { // the Jungfrau
    pad: [0x7d8a4a, 0x6f5a3c, 0xf4f1e6], // meadow, dirt track, chalk
    signs: { style: 'alpine', name: 'STUNT PARK', jump: 'ALPINE JUMP', wall: 'WALL RIDE' },
  },
  tropical: { // Bora Bora
    pad: [0xe8d8aa, 0xc8b07c, 0xffffff], // pale sand, wet sand, white
    signs: { style: 'tropical', name: 'STUNT PARK', jump: 'LAVA JUMP', wall: 'WALL RIDE' },
  },
};

// a water park's signs, in its theme's style; and every board there is a picture of (assets/pictures/stunt-<name>.webp, tools/bake/pictures/stunts.js)
export const waterSigns = (base) => ({ ...base.signs, name: 'WATER PARK', jump: 'MEGA JUMP', wall: 'SLALOM', words: { loop: 'HOOP', banked: 'BOOST', tabletop: 'KICKERS', whoops: 'SPLASH!' }, board: `water-${base.signs.style}` });
export const THEME_SIGNS = Object.fromEntries([...Object.values(THEMES).map((t) => t.signs), ...['alpine', 'tropical', 'urban'].map((k) => waterSigns(THEMES[k]))].map((s) => [s.board || s.style, s]));

// a ramp's height h(s) for s in [0, L]: up to H, its slope growing to `deg` at the lip
export const kicker = (H, deg) => { const a = (deg * Math.PI) / 180, R = H / (1 - Math.cos(a)), L = R * Math.sin(a); return { L, H, R, h: (s) => (s <= 0 ? 0 : s >= L ? H : R - Math.sqrt(R * R - s * s)) }; };

// A frame on the ground and the park's model standing in it. Park frame: x along the site's length, z across it (z = right when you
// face +x), y up from O.y. World = O + (x cos yaw + z sin yaw, y, -x sin yaw + z cos yaw) (THREE's rotation.y = yaw).
export class Site {
  constructor(world, O, yaw, id, ground = null) {
    this.w = world; this.O = O; this.yaw = yaw; this.cs = Math.cos(yaw); this.sn = Math.sin(yaw); this.hideAt = 9000; this.ground = ground; /* (drawn within hideAt m of it; ground: a lot made for it, sitesK.js stuntPad) */
    const M = (this.model = parkModel(id));
    this.cm = placedMesh(M.coll(), O, this.cs, this.sn);
    this.stats = { collTris: this.cm.n };
    this.boosts = M.boosts.map((b) => ({ ...b, a: this.W(V(...b.a)), t: this.Wd(V(...b.t)), r: this.Wd(V(...b.r)) }));
  }
  // park frame <-> world
  W(p) { const c = this.cs, s = this.sn; return V(this.O.x + (p.x * c + p.z * s), this.O.y + p.y, this.O.z + (-p.x * s + p.z * c)); }
  Wd(d) { const c = this.cs, s = this.sn; return V(d.x * c + d.z * s, d.y, -d.x * s + d.z * c); }
  Lp(p) { const dx = p.x - this.O.x, dz = p.z - this.O.z, c = this.cs, s = this.sn; return V(dx * c - dz * s, p.y - this.O.y, dx * s + dz * c); }
  Ld(d) { const c = this.cs, s = this.sn; return V(d.x * c - d.z * s, d.y, d.x * s + d.z * c); }
  rect(u0, u1, v0, v1) { return [this.O.x, this.O.z, this.cs, this.sn, u0, u1, v0, v1]; } // (a rectangle of the site's own frame)
  local(x, z) { const dx = x - this.O.x, dz = z - this.O.z; return [dx * this.cs - dz * this.sn, dx * this.sn + dz * this.cs]; }
  // a heading (the flight model's: 0 = -z, -pi/2 = +x) of the park frame's +x (dir 1) or -x (dir -1)
  heading(dir = 1) { return this.yaw + (dir > 0 ? -Math.PI / 2 : Math.PI / 2); }
}

// the sign atlas: [u0, v0, u1, v1] per entry (v up)
export const ATLAS = {
  name: [0, 0.75, 1, 1], start: [0, 0.625, 0.5, 0.75], loop: [0.5, 0.625, 1, 0.75], jump: [0, 0.5, 1, 0.625],
  wall: [0, 0.375, 0.5, 0.5], banked: [0.5, 0.375, 1, 0.5], tabletop: [0, 0.25, 0.5, 0.375], whoops: [0.5, 0.25, 1, 0.375],
  chev: [0, 0, 0.25, 0.25], check: [0.25, 0, 0.5, 0.25],
  daredevil: [0.5, 0.125, 1, 0.25], stars: [0.5, 0, 0.625, 0.125], rocket: [0.625, 0, 0.75, 0.125], tv: [0.75, 0, 0.875, 0.125], stripes: [0.875, 0, 1, 0.125],
};
