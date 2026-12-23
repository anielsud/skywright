// The stunt parks' kit in the game, for every stunt park (stuntPark.js), the Grand Canyon's daredevil jump (evelJump.js) and
// the water parks (waterPark.js): a Site is a frame on the ground (origin O, turned yaw about y) where a park's model stands
// (placeModels.js: its few merged meshes, the triangles you can drive on, its boost pads; built by tools/models/parks/).
//
// Everything draws with five shared materials (earth, paint, signs, lamps, night light pools) and no
// lights of its own (the light set is fixed: see main.js applyQuality), so nothing compiles mid-flight.
import * as THREE from 'three';
import { CollisionMesh } from './collide.js';
import { mulberry32 } from './noise.js';
import { parkModel } from './placeModels.js';
import { glowTexture } from './materials.js';
import { freeOnUpload } from './gpuFree.js';
import { waveSum } from './waves.js';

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

// a ramp's height h(s) for s in [0, L]: up to H, its slope growing to `deg` at the lip
export const kicker = (H, deg) => { const a = (deg * Math.PI) / 180, R = H / (1 - Math.cos(a)), L = R * Math.sin(a); return { L, H, R, h: (s) => (s <= 0 ? 0 : s >= L ? H : R - Math.sqrt(R * R - s * s)) }; };

// The shared materials of a location's stunt sites (one set: the same shader programs everywhere).
export function stuntMaterials(theme) {
  const atlas = atlasTexture(theme);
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
let DIRT_MAP = null; // (its picture, drawn once: the stunt parks and the water parks each make a texture of it)
function dirtTexture() {
  const t = new THREE.CanvasTexture(DIRT_MAP ||= dirtCanvas()); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function dirtCanvas() { // tileable: integer-frequency waves with random phases, plus grit and pebbles
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d'), r = mulberry32(5);
  const waves = []; for (let k = 0; k < 24; k++) { const f = 1 + Math.floor(r() * (k < 8 ? 4 : 18)); waves.push([f * Math.cos(r() * 7), f * Math.sin(r() * 7), r() * 7, 1 / Math.sqrt(f)].map((v, i) => (i < 2 ? Math.round(v) : v))); }
  const img = g.createImageData(s, s);
  const sum = waveSum(s, waves.map(([a, b, p, w]) => [a, b, w, p - Math.PI / 2])); /* (sin as a cosine) */
  for (let i = 0; i < s * s; i++) {
    const n = sum[i];
    const v = 196 + n * 9 + (r() - 0.5) * 34;
    img.data[i * 4] = v; img.data[i * 4 + 1] = v * 0.96; img.data[i * 4 + 2] = v * 0.91; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  for (let k = 0; k < 220; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '90,66,46' : '246,236,220'},${0.12 + r() * 0.18})`; g.beginPath(); g.arc(r() * s, r() * s, 0.5 + r() * 1.4, 0, 7); g.fill(); }
  return c;
}
// the sign atlas: [u0, v0, u1, v1] per entry (v up)
export const ATLAS = {
  name: [0, 0.75, 1, 1], start: [0, 0.625, 0.5, 0.75], loop: [0.5, 0.625, 1, 0.75], jump: [0, 0.5, 1, 0.625],
  wall: [0, 0.375, 0.5, 0.5], banked: [0.5, 0.375, 1, 0.5], tabletop: [0, 0.25, 0.5, 0.375], whoops: [0.5, 0.25, 1, 0.375],
  chev: [0, 0, 0.25, 0.25], check: [0.25, 0, 0.5, 0.25],
  daredevil: [0.5, 0.125, 1, 0.25], stars: [0.5, 0, 0.625, 0.125], rocket: [0.625, 0, 0.75, 0.125], tv: [0.75, 0, 0.875, 0.125], stripes: [0.875, 0, 1, 0.125],
};
// each theme's lettering: [background, letters, edge] per board
const STYLE = {
  classic: { font: '"Arial Black", Impact, sans-serif', name: ['#d81e24', '#ffd21e'], start: ['#111111', '#ffffff', '#ffd21e'], loop: ['#1f6fd8', '#ffd21e'], jump: ['#b4553a', '#ffffff', '#ffd21e'], wall: ['#2a86f0', '#ffffff'], banked: ['#22b04a', '#ffffff'], tabletop: ['#ff7a1a', '#ffffff'], whoops: ['#8a4ad8', '#ffd21e'] },
  graffiti: { font: 'Impact, "Arial Black", sans-serif', name: ['#2b2b30', '#ff2d95'], start: ['#2b2b30', '#c6ff1a'], loop: ['#3a2b55', '#18e0e0'], jump: ['#2b2b30', '#ffb000'], wall: ['#2b3a3a', '#ff2d95'], banked: ['#2b2b30', '#c6ff1a'], tabletop: ['#2b2b30', '#18e0e0'], whoops: ['#3a2b55', '#ffd21e'], graffiti: true },
  alpine: { font: 'Georgia, "Times New Roman", serif', name: ['#7a4e2a', '#ffffff', '#d52b1e'], start: ['#d52b1e', '#ffffff'], loop: ['#d52b1e', '#ffffff'], jump: ['#7a4e2a', '#ffffff', '#d52b1e'], wall: ['#5e6c34', '#ffffff'], banked: ['#5e6c34', '#ffffff'], tabletop: ['#7a4e2a', '#ffffff'], whoops: ['#7a4e2a', '#ffd21e'], wood: true },
  tropical: { font: '"Arial Black", Impact, sans-serif', name: ['#6a4424', '#ffd23a', '#22c7b8'], start: ['#22c7b8', '#ffffff'], loop: ['#12a5c8', '#ffd23a'], jump: ['#3a3533', '#ff6f61', '#ffd23a'], wall: ['#ff6f61', '#ffffff'], banked: ['#3fbf5a', '#ffffff'], tabletop: ['#ff9f1c', '#ffffff'], whoops: ['#22c7b8', '#ffffff'], wood: true },
};
function atlasTexture(theme) {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const st = STYLE[theme.signs.style] || STYLE.classic, words = { name: theme.signs.name, start: 'START', loop: 'LOOP', jump: theme.signs.jump, wall: theme.signs.wall, banked: 'BANKED TURN', tabletop: 'TABLETOP', whoops: 'WHOOPS!', ...theme.signs.words }; // (signs.words: a park's own boards, e.g. the water park's)
  const rnd = mulberry32(17);
  const box = (r, bg, fg, text, size, edge = '#ffffff') => {
    const x = r[0] * S, y = (1 - r[3]) * S, w = (r[2] - r[0]) * S, h = (r[3] - r[1]) * S;
    g.fillStyle = bg; g.fillRect(x, y, w, h);
    if (st.wood) for (let k = 0; k < h; k += 14) { g.fillStyle = `rgba(0,0,0,${0.06 + rnd() * 0.08})`; g.fillRect(x, y + k, w, 2); } // planks
    if (st.graffiti) for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(255,255,255,${0.03 + rnd() * 0.05})`; g.fillRect(x + rnd() * w, y + rnd() * h, 6 + rnd() * 40, 3 + rnd() * 10); } // a scuffed wall
    if (!st.graffiti) { g.strokeStyle = edge; g.lineWidth = 10; g.strokeRect(x + 8, y + 8, w - 16, h - 16); }
    g.font = `900 ${size}px ${st.font}`; size = Math.min(size, (size * (w - 60)) / g.measureText(text).width); // (fit the board)
    g.font = `900 ${size}px ${st.font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const tx = x + w / 2, ty = y + h / 2 + size * 0.04;
    if (st.graffiti) { // spray paint: a fat dark outline, a bright drop shadow, a two-tone fill and drips
      g.save(); g.translate(tx, ty); g.rotate(-0.04); g.transform(1, 0, -0.12, 1, 0, 0);
      g.lineJoin = 'round'; g.lineWidth = size * 0.3; g.strokeStyle = '#111'; g.strokeText(text, 4, 4);
      g.lineWidth = size * 0.16; g.strokeStyle = '#ffffff'; g.strokeText(text, 0, 0);
      const gr = g.createLinearGradient(0, -size / 2, 0, size / 2); gr.addColorStop(0, fg); gr.addColorStop(1, '#ffd21e');
      g.fillStyle = gr; g.fillText(text, 0, 0); g.restore();
      g.fillStyle = fg; for (let k = 0; k < 7; k++) { const dx = x + 40 + rnd() * (w - 80), dl = 10 + rnd() * h * 0.25; g.fillRect(dx, ty + size * 0.3, 4, dl); g.beginPath(); g.arc(dx + 2, ty + size * 0.3 + dl, 4, 0, 7); g.fill(); }
      return;
    }
    g.lineWidth = size * 0.12; g.strokeStyle = '#111'; g.fillStyle = fg; g.strokeText(text, tx, ty); g.fillText(text, tx, ty);
  };
  const sizes = { name: 170, start: 92, loop: 100, jump: 96, wall: 74, banked: 62, tabletop: 76, whoops: 80 };
  for (const k of Object.keys(sizes)) box(ATLAS[k], st[k][0], st[k][1], words[k], sizes[k], st[k][2]);
  const R = (k) => { const r = ATLAS[k]; return [r[0] * S, (1 - r[3]) * S, (r[2] - r[0]) * S, (r[3] - r[1]) * S]; };
  // chevrons (boost pads) and a chequered start line
  { const [x, y, w, h] = R('chev'); g.fillStyle = '#1a1a1a'; g.fillRect(x, y, w, h); g.fillStyle = '#ffb000';
    for (let k = 0; k < 2; k++) { const y0 = y + h * (0.9 - k * 0.5); g.beginPath(); g.moveTo(x + w * 0.1, y0); g.lineTo(x + w * 0.5, y0 - h * 0.32); g.lineTo(x + w * 0.9, y0); g.lineTo(x + w * 0.9, y0 - h * 0.12); g.lineTo(x + w * 0.5, y0 - h * 0.44); g.lineTo(x + w * 0.1, y0 - h * 0.12); g.closePath(); g.fill(); } }
  { const [x, y] = R('check'), n = 8, q = (S * 0.25) / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(x + i * q, y + j * q, q, q); } }
  // the daredevil jump (evelJump.js): its sign, stars on blue, a red-white-blue rocket chevron, the TV camera board, stripes
  { const [x, y, w, h] = R('daredevil'); g.fillStyle = '#0a2a6c'; g.fillRect(x, y, w, h);
    for (let k = 0; k < 7; k++) { g.fillStyle = k % 2 ? '#ffffff' : '#c8102e'; g.fillRect(x, y + h * 0.78 + k * (h * 0.22 / 7), w, h * 0.22 / 7 + 1); }
    g.fillStyle = '#ffffff'; for (let k = 0; k < 9; k++) star(g, x + 26 + k * (w - 52) / 8, y + 22, 10);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#111';
    for (const [t, yy, sz, cc] of [['DAREDEVIL', 0.33, 74, '#ffd21e'], ['CANYON JUMP', 0.6, 58, '#ffffff']]) { g.font = `900 ${sz}px "Arial Black", Impact, sans-serif`; g.strokeText(t, x + w / 2, y + h * yy); g.fillStyle = cc; g.fillText(t, x + w / 2, y + h * yy); } }
  { const [x, y, w, h] = R('stars'); g.fillStyle = '#0a2a6c'; g.fillRect(x, y, w, h); g.fillStyle = '#ffffff'; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) star(g, x + w * (0.18 + i * 0.32), y + h * (0.18 + j * 0.32), 13); }
  { const [x, y, w, h] = R('rocket'); g.fillStyle = '#0a2a6c'; g.fillRect(x, y, w, h);
    for (let k = 0; k < 2; k++) { const y0 = y + h * (0.92 - k * 0.48); g.fillStyle = k ? '#ffffff' : '#c8102e'; g.beginPath(); g.moveTo(x + w * 0.08, y0); g.lineTo(x + w * 0.5, y0 - h * 0.34); g.lineTo(x + w * 0.92, y0); g.lineTo(x + w * 0.92, y0 - h * 0.14); g.lineTo(x + w * 0.5, y0 - h * 0.48); g.lineTo(x + w * 0.08, y0 - h * 0.14); g.closePath(); g.fill(); } }
  { const [x, y, w, h] = R('tv'); g.fillStyle = '#111'; g.fillRect(x, y, w, h); g.fillStyle = '#c8102e'; g.beginPath(); g.arc(x + w * 0.2, y + h * 0.5, h * 0.14, 0, 7); g.fill();
    g.font = '900 52px "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.fillText('LIVE', x + w * 0.6, y + h * 0.52); }
  { const [x, y, w, h] = R('stripes'); for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? '#ffffff' : '#c8102e'; g.fillRect(x + k * w / 8, y, w / 8 + 1, h); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function star(g, x, y, r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.42 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill(); }
