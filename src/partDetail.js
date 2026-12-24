// Visual-only detail for individual parts: twisted propeller blades, cowling louvres and exhaust stacks, jet intake
// lips / compressor faces / nozzle petals, cockpit fittings. (Landing gear: gearK.js.)
// Only built when a part is built with { detail } (flight, hangar, traffic). partInfo() builds parts without it, so
// nothing here can change hull points, mass centres or any other physics input.
// Small pieces are tagged near (userData.near): their batch (kern/build/drawn.h) hides them beyond a few dozen metres.
import * as THREE from 'three';
import { mergeGeometries } from './shapes.js';
import { M } from './materials.js';
import { PM } from './planeMaterials.js';
import { tubeOf } from './tubeFast.js';
import { clip, thicken, loft, fixNormals } from './shapes.js';
export { fixNormals };
import { named } from './named.js';
import { picture, swatches } from './pictures.js';
import { FINISH, finish } from './materialMerge.js';
import { same } from './gather.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const KEEP = ['position', 'normal', 'uv', 'uv1', 'cabinLight', 'cabinSun', 'cabinLamp']; // (cabin: the cabin light's baked values, cabinLight.js, kept when lit meshes are joined)

// Same attribute set + an index on every geometry so a Bag can merge them.
export function norm(g) {
  for (const k of Object.keys(g.attributes)) if (!KEEP.includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  fixNormals(g);
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.uv1) g.setAttribute('uv1', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.index) { const idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i; g.setIndex(new THREE.BufferAttribute(idx, 1)); }
  g.clearGroups(); g.morphAttributes = {};
  return g;
}
// Collects small geometries per material and emits one merged mesh per material (few draw calls even unmerged).
export class Bag {
  constructor() { this.b = new Map(); }
  add(geo, mat, m) { const g = norm(geo); if (m) g.applyMatrix4(m); if (!this.b.has(mat)) this.b.set(mat, []); this.b.get(mat).push(g); return this; }
  merged() { const out = []; for (const [mat, gs] of this.b) out.push([mat, gs.length > 1 ? mergeGeometries(gs) : gs[0]]); this.b.clear(); return out; }
  to(parent, near = false) {
    for (const [mat, gs] of this.b) {
      const mesh = new THREE.Mesh(gs.length > 1 ? mergeGeometries(gs) : gs[0], mat);
      if (near) { mesh.userData.near = true; mesh.castShadow = false; }
      parent.add(mesh);
    }
    this.b.clear(); return parent;
  }
}

// ---------- one material for all small metal / rubber / black fittings ----------
// A 16-texel palette: colour in the map, roughness (G) and metalness (B) in a second texture sampled at the same uv.
// Meshes using one of the stock fitting materials are re-coloured through uv into the kit material when a plane is
// merged, so a whole rigid piece's fittings cost one draw call. (Textured ones, like tyres, keep their own material.)
export const FITTINGS = [['steel', 0x8b9097, 1, 0.25], ['darkMetal', 0x2b2d31, 0.7, 0.45], ['aluminum', 0xc9ccd1, 0.9, 0.32], ['chrome', 0xffffff, 1, 0.08],
  ['rubber', 0x1a1a1a, 0, 0.9], ['black', 0x111215, 0.3, 0.6], ['prop', 0x222326, 0.4, 0.5], ['propTip', 0xf2c300, 0.2, 0.5], ['pilot', 0xeaeaea, 0.1, 0.5],
  ['visor', 0x332200, 0.9, 0.1], ['PMexhaust', 0x0d0c0b, 0, 1], ['PMseat', 0x24262a, 0, 0.85], ['brushed', 0xb9bdc3, 0.9, 0.38], ['polished', 0xd8dbe0, 1, 0.12], ['hot', 0x5a4a3e, 0.85, 0.42], ['titanium', 0x7d828a, 0.9, 0.45], ['anodised', 0x9c8c4e, 0.75, 0.35]];
let kitMat = null, kitSlots = null;
export function kitMaterial() {
  if (kitMat) return kitMat;
  const col = swatches(FITTINGS.map(([, c]) => [c >> 16, (c >> 8) & 255, c & 255]), true), rm = swatches(FITTINGS.map((k) => [0, Math.round(k[3] * 255), Math.round(k[2] * 255)]));
  kitMat = new THREE.MeshStandardMaterial({ map: col, roughnessMap: rm, metalnessMap: rm, roughness: 1, metalness: 1 });
  return kitMat;
}
export function kitSlot(mat) {
  if (!kitSlots) {
    kitSlots = new Map();
    FITTINGS.forEach(([k], i) => { const m = k.startsWith('PM') ? PM[k[2].toLowerCase() + k.slice(3)]() : M[k] ? M[k]() : PM.metal(k); kitSlots.set(m, i); });
  }
  return kitSlots.has(mat) ? kitSlots.get(mat) : -1;
}
export const kitSpot = (i) => same([(i + 0.5) / FITTINGS.length, 0.5]);

// a box or round rod from a to b
export function bar(a, b, w, h = w, round = false, segs = 8) {
  const d = b.clone().sub(a), L = Math.max(1e-4, d.length());
  const g = round ? new THREE.CylinderGeometry(w / 2, h / 2, L, segs, 1, false) : new THREE.BoxGeometry(w, L, h);
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1)));
  return g;
}
export const tube = (pts, r, segs = 6, steps = 0) => tubeOf(new THREE.CatmullRomCurve3(pts), steps || pts.length * 5, r, segs);
// a tube with its ends closed (pipes, cage tubes, bows: their open ends showed as holes)
export function pipe(pts, r, segs = 6, steps = 0) { return tubeOf(new THREE.CatmullRomCurve3(pts), steps || pts.length * 5, r, segs, false, true); }

// Closed loops (all the same length) joined into a skin; optional caps. Winding is checked so normals face outwards.
export function ringLoft(rings, capStart = false, capEnd = false) { return loft(rings, capStart, capEnd); }

// ---------- clipping an indexed geometry by a per-vertex value (< 0 is cut away) ----------
export function clipGeometry(geo, val) { return clip(geo, val); }

// Give an open surface a wall thickness t: an inner copy offset along the (welded) normals, facing in, and a rim joining
// the two along every hole. Ducts, nozzles, cowls and tyres then have real inside surfaces with proper normals.
export function shell(geo, t, innerMat = null) { return thicken(geo, t, !!innerMat); }

// ---------- cockpits ----------
// Glass shapes shared with the assembly pass (kern/build/joins.h), which seats the canopy into the body skin.
export const FIGHTER_GLASS = [[-1.6, 0.02], [-0.8, 0.42], [0.3, 0.5], [1.4, 0.3], [2.0, 0.04]];
export const _fgc = new THREE.SplineCurve(FIGHTER_GLASS.map(([z, r]) => new THREE.Vector2(z, r))).getPoints(48);
export const fighterGlassLine = () => _fgc.map((p) => [p.x, p.y]);
// seat: a reclined, padded shell (back + pan) as a lofted section; headrest as a pillow
export function seatGeo(width, backH, panL, tilt) {
  // back: section is a shallow U (wings at the sides), swept up the back line
  const back = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6, y = backH * t, zb = Math.sin(tilt) * y, ring = [];
    for (const [x, dz] of [[-0.5, -0.07], [-0.42, 0.0], [0, 0.02], [0.42, 0.0], [0.5, -0.07], [0.46, 0.035], [0, 0.06], [-0.46, 0.035]]) ring.push(V(x * width * (1 - 0.12 * t), y * Math.cos(tilt), zb + dz));
    back.push(ring);
  }
  const g = ringLoft(back, true, true);
  const pan = new THREE.CapsuleGeometry(width * 0.42, width * 0.2, 4, 10); pan.rotateZ(Math.PI / 2); pan.scale(1, 0.3, 1.5 * panL / width); pan.translate(0, 0.02, -panL * 0.45);
  return mergeGeometries([norm(g), norm(pan)]);
}
// The open cockpit's well on a body that isn't reshaped round it (kern/build/tub.h): the opening inside the coaming
// (half-width a, half-length b), the footwell's half-width and length ahead of the opening, and the floor's height.
export const OPEN_WELL = { a: 0.37, b: 0.53, fw: 0.24, foot: 0.45, floor: -0.58 };

// Exhaust routes from a car engine's collectors, in engine space (x mirrored per side): the first one the assembly finds
// clear of body and glass is used.
export const EXHAUST_ROUTES = [
  { name: 'side pipes', pts: [[0.42, 0.08, 0.3], [0.42, 0.09, 0.5], [0.43, 0.12, 0.85]] },
  { name: 'zoomies', pts: [[0.42, 0.08, 0.3], [0.52, 0.13, 0.33], [0.66, 0.26, 0.36], [0.82, 0.46, 0.44]] },
  { name: 'dump under', pts: [[0.42, 0.08, 0.3], [0.42, -0.06, 0.48], [0.4, -0.2, 0.8], [0.4, -0.22, 1.5]] },
  { name: 'stacks', pts: [[0.42, 0.08, 0.3], [0.5, 0.18, 0.36], [0.52, 0.6, 0.4], [0.52, 1.05, 0.42]] },
  { name: 'stubs', pts: [[0.42, 0.08, 0.3], [0.5, 0.1, 0.36], [0.56, 0.1, 0.4]] }, // last resort: short open headers
];
export function exhaustPipes(route, ex) {
  const g = new THREE.Group(), b = new Bag(), chrome = M.chrome(), r = ex.r; g.userData.route = route.name;
  for (const sx of [1, -1]) {
    const pts = route.pts.map(([x, y, z]) => V(sx * x, y, z)), end = pts.at(-1), dir = end.clone().sub(pts.at(-2)).normalize();
    b.add(pipe(pts, r, 12, pts.length * 8), chrome);
    // the tip: a flared open ring with a sooty inside, and the pipe's dark bore just inside it
    const tip = new THREE.CylinderGeometry(r * 1.15, r * 1.02, r * 1.4, 16, 1, true), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir);
    tip.applyMatrix4(new THREE.Matrix4().compose(end.clone().addScaledVector(dir, r * 0.5), q, V(1, 1, 1))); b.add(shell(tip, r * 0.12), chrome);
    const bore = new THREE.CircleGeometry(r * 0.95, 14); bore.applyMatrix4(new THREE.Matrix4().compose(end.clone().addScaledVector(dir, 0.004), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), dir), V(1, 1, 1))); b.add(bore, PM.exhaust());
  }
  b.to(g); return g;
}
// ---------- the airliner's flight deck (Boeing 737NG / MAX style, from photos of real ones) ----------
// Everything painted or printed in the deck (panel greys, the displays, the mode control panel, the CDUs, the overhead's
// switch panels, radios, circuit breakers, carpet, sheepskin) comes from one atlas: one material (colour + glowing
// screens in its emissive map + roughness), so the whole deck is one draw call plus the kit fittings.
// The colour sheet is 2048 x 1024: the left half holds the printed faces (displays, panels, CDUs, radios: everything that
// glows), the right half the materials laid over the furniture (powder-coated plates with their seams, Dzus fasteners,
// baked shading in the corners and worn edges; the bezels, anti-glare fabric, carpet, fleece, leather, visor fabric).
// The emissive map only covers the left half (its texture transform stretches it there; clamped black beyond).
// The roughness map also carries, in red and blue, how strongly and how coarsely the shader's grain breaks up each
// surface (fdPatch): fine powder-coat grain on the panels, weave on fabric, pile on the carpet, tufts on the fleece.
export const FDW = 1024, FW = 2048;
// small solid swatches along the bottom row of the left half: [colour, roughness, grain strength, grain coarseness]
export const FDS = { panel: ['#4f5963', 0.7, 0.45, 0], trim: ['#7f878e', 0.8, 0.4, 0], glare: ['#111214', 0.95, 0.9, 0.25], carpet: ['#3d4752', 1, 1, 0.6], fleece: ['#ddd2bd', 1, 1, 1], bezel: ['#24282d', 0.45, 0.3, 0],
  grey: ['#5e6871', 0.7, 0.45, 0], door: ['#6b737a', 0.6, 0.4, 0], white: ['#e6e6e1', 0.5, 0.3, 0], knob: ['#17181b', 0.45, 0.25, 0], kick: ['#30353a', 0.9, 0.5, 0], shell: ['#3b4047', 0.55, 0.3, 0], yellow: ['#d8b22a', 0.6, 0.3, 0], red: ['#a8231d', 0.6, 0.3, 0], cream: ['#ece6d6', 0.4, 0.2, 0], ovh: ['#57616b', 0.7, 0.45, 0], post: ['#5b646c', 0.75, 0.4, 0], lip: ['#08090a', 0.6, 0.2, 0] };
export const FDK = Object.keys(FDS), fdSw = (k) => [(FDK.indexOf(k) * 32 + 16) / FW, 1 - 992 / FDW];
// the overhead's modules and its toggle switches (u across from the left, v from its aft edge to the front), shared by the
// printed panel and the 3D toggles
let _ovl = null;
export function overheadLayout() {
  if (_ovl) return _ovl;
  let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const mods = [], sw = [], cols = [0, 0.27, 0.5, 0.73, 1];
  for (let c = 0; c < 4; c++) {
    let v = 0.02;
    while (v < 0.96) {
      const h = Math.min(0.98 - v, 0.11 + rnd() * 0.1), u0 = cols[c] + 0.01, u1 = cols[c + 1] - 0.01, kind = rnd();
      const m = { u0, u1, v0: v, v1: v + h, kind: kind < 0.6 ? 'sw' : kind < 0.8 ? 'ann' : 'gauge' }; mods.push(m);
      if (m.kind === 'sw') { const n = 2 + Math.floor(rnd() * 4), rows = h > 0.15 ? 2 : 1; for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) sw.push([u0 + (u1 - u0) * ((i + 0.5) / n), v + h * (rows === 2 ? (r ? 0.3 : 0.7) : 0.45), rnd() < 0.15]); }
      v += h + 0.01;
    }
  }
  return (_ovl = { mods, sw });
}
export const MCP_WIN = [[0.015, 0.075, '042'], [0.165, 0.255, '250'], [0.375, 0.445, '084'], [0.545, 0.665, '10000'], [0.755, 0.855, '-1200'], [0.925, 0.985, '042']];
// (the deck's surface grain: a value noise over the position, so no surface reads as a flat colour)
export const fdMat = named('detail.fdMat', () => { const emi = picture('deck-glow', { srgb: true, anisotropy: 4 }); emi.repeat.set(2, 1); /* (it covers the left half only) */ return finish(new THREE.MeshStandardMaterial({ map: picture('deck-colour', { srgb: true, anisotropy: 4 }), emissiveMap: emi, emissive: 0xffffff, emissiveIntensity: 0.95, roughnessMap: picture('deck-rough', { anisotropy: 4 }), roughness: 1, metalness: 0 }), FINISH.DECK); });
// glass over the displays: a black, glossy layer added on top (only its reflection shows)
export const fdGlassMat = named('detail.fdGlassMat', () => new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.06, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 1.8 }));
// the lining inside the skin (seen from inside: back faces), a mid grey (the photos' deck reads dark round its bright windows), with the same grain
export const fdLinerMat = named('detail.fdLinerMat', () => finish(new THREE.MeshStandardMaterial({ color: 0x6d757c, roughness: 0.86, side: THREE.BackSide }), FINISH.LINER));

// ---------- small fittings: greenhouse nose, electric fan motor, landing and position lights, pylon ----------


