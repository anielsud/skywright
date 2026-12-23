// Rooftop helipads (New York): a raised steel deck on a skyscraper's flat roof, with the H in its circle, green edge
// lights, a safety net around it, flood lights, a windsock and a little stair house with a stair down to the roof.
// Helicopters start on the first one (loc.city.helipads[0].start: 55 Water Street, by the harbour); the others are
// places to land on.
//
// The roofs come from the building data (realCity.js finds the tallest flat roof at each configured point while the
// skyline is built: h.roof = { y, box, P }), so the deck sits exactly on the roof the city draws. Those buildings
// have no damage key: destruction.js never knocks them down (and leaves them standing when a neighbour falls).
//
// Collision: the deck is triangles in a CollisionMesh (collide.js), one per pad: skids and hull points stand on it
// through env.surfRay / env.surfPoint (World.surfRay), and World.maxGround knows its top. The stair house and the
// windsock mast are solid obstacles through hit() (World.treeHit), like the launch pad's tower.
//
// Cheap to draw: every pad shares five merged meshes (deck, paint, net, lamps, the night light pool) on shared
// materials. Lights are the world's night lights: glow points on World.lightsMat (floods, obstruction lights), lamp
// faces that glow in their own colour after dark, and a pool of flood light on the deck (no light objects: the
// scene's fixed light set stays as it is).
import * as THREE from 'three';
import { CollisionMesh } from './collide.js';
import { glowTexture } from './materials.js';
import { helipadModels } from './placeModels.js';
import { FOG } from './shaders.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const NET = 1.6; // safety net width beyond the deck edge
// the deck's paint: dark non-slip surface, white edge line, the yellow touchdown circle, the white H, the weight box
function deckTexture() {
  const s = 1024, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'), m = s / 24; // (drawn for a 24 m deck: the marks scale with smaller decks)
  g.fillStyle = '#44484c'; g.fillRect(0, 0, s, s);
  for (let k = 0; k < 9000; k++) { const v = 56 + Math.random() * 30; g.fillStyle = `rgba(${v},${v + 3},${v + 6},0.5)`; g.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 3, 2 + Math.random() * 3); }
  g.strokeStyle = '#f2f2ee'; g.lineWidth = 0.35 * m; g.strokeRect(0.5 * m, 0.5 * m, s - m, s - m); // the landing area's edge
  g.strokeStyle = '#f5c518'; g.lineWidth = 1.0 * m; g.beginPath(); g.arc(s / 2, s / 2, 6.6 * m, 0, Math.PI * 2); g.stroke(); // touchdown/positioning circle
  g.fillStyle = '#f7f7f2'; const hw = 1.9 * m, hh = 2.6 * m, b = 0.75 * m; // the H (its legs along the approach)
  g.fillRect(s / 2 - hw, s / 2 - hh, b, 2 * hh); g.fillRect(s / 2 + hw - b, s / 2 - hh, b, 2 * hh); g.fillRect(s / 2 - hw, s / 2 - b / 2, 2 * hw, b);
  g.strokeStyle = '#f7f7f2'; g.lineWidth = 0.25 * m; g.strokeRect(s / 2 - 1.6 * m, s - 3.4 * m, 3.2 * m, 1.9 * m); // max weight box (tonnes)
  g.fillStyle = '#f7f7f2'; g.font = `bold ${1.4 * m}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('6.0', s / 2, s - 2.42 * m);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
// the safety net: a coarse rope mesh (cut out by alphaTest)
function netTexture() {
  const s = 64, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'); g.clearRect(0, 0, s, s); g.strokeStyle = '#fff'; g.lineWidth = 5;
  g.beginPath(); for (let k = 0; k <= 2; k++) { g.moveTo(k * 32, 0); g.lineTo(k * 32, s); g.moveTo(0, k * 32); g.lineTo(s, k * 32); } g.stroke();
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// one pad: a stored model (tools/models/helipad.mjs) on its roof (u along the roof's long axis, w across it, y up), its collision mesh and solids
class Pad {
  constructor(cfg, M) {
    const R = cfg.roof, b = R.box;
    this.name = cfg.name; this.start = !!cfg.start;
    this.ux = b.ux; this.uz = b.uz; // the roof's long axis
    const D = (this.D = M.D); // the deck's half size
    // along the roof: towards the view (the end nearer the look point), leaving room for the stair house behind
    const s = cfg.look ? Math.sign((cfg.look.x - b.cx) * b.ux + (cfg.look.z - b.cz) * b.uz) || 1 : 0;
    const off = s * Math.max(0, b.hl - D - NET - 2);
    this.cx = b.cx + b.ux * off; this.cz = b.cz + b.uz * off;
    this.back = s >= 0 ? -1 : 1; // the stair house side (local u)
    this.roofY = R.y; this.y = R.y + M.y;
    this.hl = b.hl; this.hw = b.hw; this.off = off; this.cfg = cfg; this.M = M;
    // where a helicopter starts: on the H, facing the view
    const look = cfg.look || { x: this.cx + b.ux, z: this.cz + b.uz };
    this.heading = Math.atan2(-(look.x - this.cx), -(look.z - this.cz));
    this.cm = CollisionMesh.placed(M.coll, V(this.cx, R.y, this.cz), this.ux, -this.uz); // (u along (ux, uz): turned about y)
    this.solids = M.solids.map((s) => ({ ...s, y0: s.y0 + R.y, y1: s.y1 + R.y }));
    this.sockAt = this.W(M.sockAt[0], R.y + M.sockAt[1], M.sockAt[2]);
  }
  W(u, y, w) { return V(this.cx + this.ux * u - this.uz * w, y, this.cz + this.uz * u + this.ux * w); }
  local(x, z) { const dx = x - this.cx, dz = z - this.cz; return [dx * this.ux + dz * this.uz, -dx * this.uz + dz * this.ux]; }
  hit(p) {
    const dx = p.x - this.cx, dz = p.z - this.cz; if (dx * dx + dz * dz > (this.hl + this.hw + 20) ** 2 || p.y < this.roofY - 2 || p.y > this.roofY + 12) return null;
    const [u, w] = this.local(p.x, p.z);
    for (const s of this.solids) if (u > s.u0 && u < s.u1 && w > s.w0 && w < s.w1 && p.y > s.y0 && p.y < s.y1) {
      const c = this.W((s.u0 + s.u1) / 2, 0, (s.w0 + s.w1) / 2), t = [c.x, s.y0, c.z, s.y1 - s.y0, Math.hypot(s.u1 - s.u0, s.w1 - s.w0) / 2]; t.solid = true; return t;
    }
    return null;
  }
  // how far (x, z) is from the middle of the H, on the deck's level
  onDeck(x, z, m = 0) { const [u, w] = this.local(x, z); return Math.abs(u) < this.D + m && Math.abs(w) < this.D + m; }
}

const shape = (pos, nor, col, uv) => { const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['uv', uv, 2]]) g.setAttribute(k, new THREE.BufferAttribute(a, n)); g.computeBoundingSphere(); return g; };
export class Helipads {
  // cfgs: realCity.js CityScenery.helipads (each with .roof when its building was found)
  constructor(world, cfgs) {
    this.w = world;
    const M = helipadModels();
    this.pads = cfgs.filter((c) => c.roof?.box && M.pads[c.name]).map((c) => new Pad(c, M.pads[c.name]));
    this.start = this.pads.find((p) => p.start) || null;
    this.cms = this.pads.map((p) => p.cm);
    this.buildMeshes(M.sock);
  }
  // every pad's own points or directions (get(its model): x, y, z ...), where the pads stand
  placed(get, turnOnly = false) {
    const L = this.pads.map((p) => [p, get(p.M)]), out = new Float32Array(L.reduce((n, [, a]) => n + a.length, 0)); let o = 0;
    for (const [{ cx, cz, roofY, ux, uz }, a] of L) for (let i = 0; i < a.length; i += 3, o += 3) { const u = a[i], w = a[i + 2]; out[o] = ux * u - uz * w + (turnOnly ? 0 : cx); out[o + 1] = a[i + 1] + (turnOnly ? 0 : roofY); out[o + 2] = uz * u + ux * w + (turnOnly ? 0 : cz); }
    return out;
  }
  // the pads' own numbers one after another
  joined(get) { const L = this.pads.map((p) => get(p.M)), out = new Float32Array(L.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of L) { out.set(a, o); o += a.length; } return out; }
  buildMeshes(sock) {
    const grp = (this.group = new THREE.Group()); grp.name = 'helipads';
    this.mats = {
      deck: new THREE.MeshStandardMaterial({ map: deckTexture(), roughness: 0.85, metalness: 0.05 }),
      paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.3 }),
      net: new THREE.MeshStandardMaterial({ map: netTexture(), color: 0x2a2c2e, alphaTest: 0.5, roughness: 0.9 }),
      lamp: new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.3 }), // (glows in its own colour: below)
      pool: new THREE.MeshBasicMaterial({ map: glowTexture(), color: new THREE.Color(1.0, 0.94, 0.8), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }),
    };
    this.mats.lamp.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, FOG); sh.fragmentShader = sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor;'); };
    this.meshes = {};
    for (const k of ['deck', 'paint', 'net', 'lamp', 'pool']) {
      const m = new THREE.Mesh(shape(this.placed((M) => M.shapes[k].pos), this.placed((M) => M.shapes[k].nor, true), this.joined((M) => M.shapes[k].col), this.joined((M) => M.shapes[k].uv)), this.mats[k]); m.name = 'helipad-' + k;
      m.castShadow = k === 'deck' || k === 'paint'; m.receiveShadow = k !== 'pool';
      if (k === 'pool') m.renderOrder = 2;
      grp.add(m); this.meshes[k] = m;
    }
    // the lamps: glow points on the world's night-light material (shown after dark)
    const points = (which, mat) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.placed((M) => M[which].p), 3)); g.setAttribute('color', new THREE.BufferAttribute(this.joined((M) => M[which].c), 3)); grp.add(new THREE.Points(g, mat)); };
    points('lamps', this.w.lightsMat); this.mats.small = this.w.lightsMat.clone(); this.mats.small.size = this.w.lightsMat.size / 3; points('small', this.mats.small); // (switched with the world's)
    // windsocks: one small mesh each, turned by the wind
    const sg = shape(sock.pos, sock.nor, sock.col, sock.uv), sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
    this.socks = this.pads.map((p) => { const m = new THREE.Mesh(sg, sm); m.position.copy(p.sockAt); m.castShadow = true; grp.add(m); return m; });
    this.mats.sock = sm;
    this.stats = { pads: this.pads.length, tris: Object.values(this.meshes).reduce((a, m) => a + m.geometry.attributes.position.count / 3, 0), collTris: this.cms.reduce((a, c) => a + c.n, 0) };
    this.w.group.add(grp);
  }
  // ---- collision (World.maxGround / surfRay / surfPoint / treeHit) ----
  hit(p) { for (const pad of this.pads) { const t = pad.hit(p); if (t) return t; } return null; }
  // ---- per frame: lights after dark, the socks in the wind ----
  update(dt, world) {
    const night = world.night || (world.W?.dark ?? 0) > 0.55;
    if (this.mats.small) this.mats.small.opacity = world.lightsMat.opacity;
    if (night !== this.night) { this.night = night; this.mats.lamp.emissiveIntensity = night ? 12 : 0.2; this.mats.pool.opacity = night ? 0.5 : 0; }
    const w = world.windBase, sp = Math.hypot(w.x, w.z), droop = 1.35 - Math.min(1, sp / 8) * 1.2; // limp in calm air, straight out in a breeze
    const yaw = sp > 0.05 ? Math.atan2(w.x, w.z) : 0; // (the sock points downwind)
    this.sway = (this.sway || 0) + dt;
    for (const s of this.socks) s.rotation.set(droop + Math.sin(this.sway * 3.1) * 0.05, yaw + Math.sin(this.sway * 2.3) * 0.08 * Math.min(1, sp / 3), 0, 'YXZ');
  }
  dispose() { for (const [k, m] of Object.entries(this.mats)) { if (k !== 'pool' && k !== 'small') m.map?.dispose(); m.dispose(); } } // (the glow texture is shared)
}

