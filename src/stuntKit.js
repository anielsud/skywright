// The stunt parks' kit in the game, for every stunt park (stuntPark.js), the Grand Canyon's daredevil jump (evelJump.js) and
// the water parks (waterPark.js): a Site is a frame on the ground (origin O, turned yaw about y) where a park's model stands
// (placeModels.js: its few merged meshes, the triangles you can drive on, its boost pads; built by tools/models/parks/).
//
// Everything draws with five shared materials (earth, paint, signs, lamps, night light pools) and no
// lights of its own (the light set is fixed: see main.js applyQuality), so nothing compiles mid-flight.
import * as THREE from 'three';
import { CollisionMesh } from './collide.js';
import { parkModel } from './placeModels.js';
import { glowTexture } from './materials.js';
import { picture } from './pictures.js';
import { freeOnUpload } from './gpuFree.js';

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

// The shared materials of a location's stunt sites (one set: the same shader programs everywhere).
export function stuntMaterials(theme) {
  const atlas = tiled(`stunt-${theme.signs.board || theme.signs.style}`);
  return {
    earth: new THREE.MeshStandardMaterial({ map: dirtTexture(), vertexColors: true, roughness: 0.97, metalness: 0 }),
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }),
    sign: new THREE.MeshStandardMaterial({ map: atlas, emissiveMap: atlas, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff8e8, emissive: 0xfff2d0, emissiveIntensity: 0.4, roughness: 0.3 }),
    pool: new THREE.MeshBasicMaterial({ map: glowTexture(), color: new THREE.Color(1.0, 0.92, 0.75), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }),
  };
}

// two indexed shapes with the same attributes, as one
function joined(a, b) {
  const g = new THREE.BufferGeometry(), n = a.attributes.position.count, m = n + b.attributes.position.count, I = new (m > 65535 ? Uint32Array : Uint16Array)(a.index.count + b.index.count);
  for (const k of Object.keys(b.attributes)) { const A = a.attributes[k], B = b.attributes[k], v = new Float32Array(m * B.itemSize); v.set(A.array); v.set(B.array, A.array.length); g.setAttribute(k, new THREE.BufferAttribute(v, B.itemSize)); }
  I.set(a.index.array); for (let i = 0, k = a.index.count; i < b.index.count; i++) I[k + i] = b.index.array[i] + n;
  g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}

// A frame on the ground and the park's model standing in it. Park frame: x along the site's length, z across it (z = right when you
// face +x), y up from O.y. World = O + (x cos yaw + z sin yaw, y, -x sin yaw + z cos yaw) (THREE's rotation.y = yaw).
export class Site {
  constructor(world, O, yaw, id) {
    this.w = world; this.O = O; this.yaw = yaw; this.cs = Math.cos(yaw); this.sn = Math.sin(yaw); this.hideAt = 9000;
    const M = (this.model = parkModel(id));
    this.cm = CollisionMesh.placed(M.coll(), O, this.cs, this.sn);
    this.boosts = M.boosts.map((b) => ({ ...b, a: this.W(V(...b.a)), t: this.Wd(V(...b.t)), r: this.Wd(V(...b.r)) }));
  }
  // park frame <-> world
  W(p) { const c = this.cs, s = this.sn; return V(this.O.x + (p.x * c + p.z * s), this.O.y + p.y, this.O.z + (-p.x * s + p.z * c)); }
  Wd(d) { const c = this.cs, s = this.sn; return V(d.x * c + d.z * s, d.y, -d.x * s + d.z * c); }
  Lp(p) { const dx = p.x - this.O.x, dz = p.z - this.O.z, c = this.cs, s = this.sn; return V(dx * c - dz * s, p.y - this.O.y, dx * s + dz * c); }
  Ld(d) { const c = this.cs, s = this.sn; return V(d.x * c - d.z * s, d.y, d.x * s + d.z * c); }
  local(x, z) { const dx = x - this.O.x, dz = z - this.O.z; return [dx * this.cs - dz * this.sn, dx * this.sn + dz * this.cs]; }
  // a heading (the flight model's: 0 = -z, -pi/2 = +x) of the park frame's +x (dir 1) or -x (dir -1)
  heading(dir = 1) { return this.yaw + (dir > 0 ? -Math.PI / 2 : Math.PI / 2); }

  // ---- boost pads ----
  // the boost pads under a car on the ground: push or hold it back (messages for the HUD into msgs)
  boostPads(ac, dt, fwd, msgs) {
    for (const b of this.boosts) {
      const d = ac.x.clone().sub(b.a), s = d.dot(b.t), l = d.dot(b.r);
      if (s < 0 || s > b.L || Math.abs(l) > b.w || Math.abs(d.y) > 3) continue;
      const v = ac.v.dot(fwd);
      if (fwd.dot(b.t) < 0.7) continue;
      if (b.add) { if (v < b.target) { ac.v.addScaledVector(fwd, Math.min(b.target - v, b.add * dt)); if (!b.glow || b.glow < 0.2) msgs.push({ center: b.msg }); b.glow = 1; } continue; } // (a steady push on top of your own speed, up to a ceiling: the faster you come in, the faster you go out)
      if (v < b.target && !b.rumble) { ac.v.addScaledVector(fwd, Math.min(b.target - v, b.push * dt)); if (!b.glow || b.glow < 0.2) msgs.push({ center: b.msg }); b.glow = 1; }
      else if (b.cap && v > b.target + (b.exact ? 0 : 1)) ac.v.addScaledVector(fwd, -Math.min(v - b.target - (b.exact ? 0 : 1), (b.exact ? 30 : 12) * dt)); // too fast for what's next: it holds you back
    }
  }

  // ---- meshes ----
  // the model's meshes, one for each material; ground: a shape of the game's own that goes in with the earth (the pad: stuntPark.js)
  buildMeshes(world, mats, name, ground = null) {
    const G = this.model.meshes(), grp = (this.group = new THREE.Group()); grp.position.copy(this.O); grp.rotation.y = this.yaw; grp.name = name;
    if (ground) G.earth = G.earth ? joined(ground, G.earth) : ground;
    this.mats = mats; this.meshes = {}; this.stats = { tris: 0, collTris: this.cm.n, draws: 0 };
    for (const k of ['earth', 'paint', 'sign', 'lamp', 'pool']) {
      if (!G[k]) continue; this.stats.tris += G[k].index.count / 3; this.stats.draws++;
      const m = new THREE.Mesh(freeOnUpload(G[k]), mats[k]); m.name = name + '-' + k; /* (its arrays let go once drawn: the collision is this.cm's own, gpuFree.js) */
      m.receiveShadow = k !== 'pool'; m.castShadow = k === 'earth' || k === 'paint';
      grp.add(m); this.meshes[k] = m;
    }
    if (this.meshes.pool) { this.meshes.pool.visible = false; this.meshes.pool.renderOrder = 2; }
    world.group.add(grp);
  }
  update(night, cam, dt) {
    if (this.meshes.pool) this.meshes.pool.visible = night;
    if (cam) this.group.visible = Math.hypot(cam.x - this.O.x, cam.z - this.O.z) < this.hideAt;
    for (const b of this.boosts) b.glow = (b.glow || 0) * Math.exp(-dt * 3);
  }
  dispose() { for (const m of Object.values(this.meshes || {})) m.geometry.dispose(); }
}

// ---- textures ----
const dirtTexture = () => tiled('stunt-dirt'), tiled = (name) => { const t = picture(name, { srgb: true, anisotropy: 8 }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
// the sign atlas: [u0, v0, u1, v1] per entry (v up)
export const ATLAS = {
  name: [0, 0.75, 1, 1], start: [0, 0.625, 0.5, 0.75], loop: [0.5, 0.625, 1, 0.75], jump: [0, 0.5, 1, 0.625],
  wall: [0, 0.375, 0.5, 0.5], banked: [0.5, 0.375, 1, 0.5], tabletop: [0, 0.25, 0.5, 0.375], whoops: [0.5, 0.25, 1, 0.375],
  chev: [0, 0, 0.25, 0.25], check: [0.25, 0, 0.5, 0.25],
  daredevil: [0.5, 0.125, 1, 0.25], stars: [0.5, 0, 0.625, 0.125], rocket: [0.625, 0, 0.75, 0.125], tv: [0.75, 0, 0.875, 0.125], stripes: [0.875, 0, 1, 0.125],
};
