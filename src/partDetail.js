// Visual-only detail for individual parts: twisted propeller blades, cowling louvres and exhaust stacks, jet intake
// lips / compressor faces / nozzle petals, oleo landing gear with torque links and brake lines, cockpit fittings.
// Only built when a part is built with { detail } (flight, hangar, traffic). partInfo() builds parts without it, so
// nothing here can change hull points, mass centres or any other physics input.
// Small pieces are tagged near (userData.near): planeDetail's LOD hides them beyond a few dozen metres.
import * as THREE from 'three';
import { mergeGeometries } from './shapes.js';
import { M } from './materials.js';
import { PM } from './planeMaterials.js';
import { FOG } from './shaders.js';
import { tubeOf } from './tubeFast.js';
import { keeper, copyOf, bytesOf, built } from './kept.js';
import { clip, thicken, loft, fixNormals } from './shapes.js';
export { fixNormals };
import { named } from './named.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const KEEP = ['position', 'normal', 'uv', 'uv1', 'cabinLight', 'cabinSun', 'cabinLamp']; // (cabin: the cabin light's baked values, cabinLight.js, kept when mergeStatic joins lit meshes)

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
const KIT = [['steel', 0x8b9097, 1, 0.25], ['darkMetal', 0x2b2d31, 0.7, 0.45], ['aluminum', 0xc9ccd1, 0.9, 0.32], ['chrome', 0xffffff, 1, 0.08],
  ['rubber', 0x1a1a1a, 0, 0.9], ['black', 0x111215, 0.3, 0.6], ['prop', 0x222326, 0.4, 0.5], ['propTip', 0xf2c300, 0.2, 0.5], ['pilot', 0xeaeaea, 0.1, 0.5],
  ['visor', 0x332200, 0.9, 0.1], ['PMexhaust', 0x0d0c0b, 0, 1], ['PMseat', 0x24262a, 0, 0.85], ['brushed', 0xb9bdc3, 0.9, 0.38], ['polished', 0xd8dbe0, 1, 0.12], ['hot', 0x5a4a3e, 0.85, 0.42], ['titanium', 0x7d828a, 0.9, 0.45], ['anodised', 0x9c8c4e, 0.75, 0.35]];
let kitMat = null, kitSlots = null;
export function kitMaterial() {
  if (kitMat) return kitMat;
  const mk = (f) => { const c = document.createElement('canvas'); c.width = KIT.length; c.height = 1; const g = c.getContext('2d'); KIT.forEach((k, i) => { g.fillStyle = f(k); g.fillRect(i, 0, 1, 1); }); const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; };
  const col = mk((k) => '#' + k[1].toString(16).padStart(6, '0')); col.colorSpace = THREE.SRGBColorSpace;
  const rm = mk((k) => `rgb(0,${Math.round(k[3] * 255)},${Math.round(k[2] * 255)})`);
  kitMat = new THREE.MeshStandardMaterial({ map: col, roughnessMap: rm, metalnessMap: rm, roughness: 1, metalness: 1 });
  return kitMat;
}
export function kitSlot(mat) {
  if (!kitSlots) {
    kitSlots = new Map();
    KIT.forEach(([k], i) => { const m = k.startsWith('PM') ? PM[k[2].toLowerCase() + k.slice(3)]() : M[k] ? M[k]() : PM.metal(k); kitSlots.set(m, i); });
  }
  return kitSlots.has(mat) ? kitSlots.get(mat) : -1;
}
// geometry (already normalised) re-coloured for kit slot i
export function kitUV(g, i) { const a = g.attributes.uv, u = (i + 0.5) / KIT.length; for (let k = 0; k < a.count; k++) a.setXY(k, u, 0.5); return g; }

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

// ---------- closing open surfaces ----------
// a numeric key for a position welded to 0.25 mm (parts are built within +-16 m of their origin; a string key beyond)
export const posKey = (x, y, z) => { const a = Math.round(x * 4e3) + 65536, b = Math.round(y * 4e3) + 65536, c = Math.round(z * 4e3) + 65536; return a >= 0 && a < 131072 && b >= 0 && b < 131072 && c >= 0 && c < 131072 ? a + b * 131072 + c * 17179869184 : `${a},${b},${c}`; };
// Give an open surface a wall thickness t: an inner copy offset along the (welded) normals, facing in, and a rim joining
// the two along every hole. Ducts, nozzles, cowls and tyres then have real inside surfaces with proper normals.
export function shell(geo, t, innerMat = null) { return thicken(geo, t, !!innerMat); }
// split a shelled geometry's inner face off as its own geometry (for a different inside material)
export function shellParts(geo, t) {
  const g = shell(geo, t, true), idx = g.index.array, [o, i] = g.groups;
  const a = g.clone(), b = g.clone(); a.setIndex(Array.from(idx.slice(o.start, o.start + o.count))); b.setIndex(Array.from(idx.slice(i.start, i.start + i.count)));
  a.clearGroups(); b.clearGroups(); return [a, b];
}

// ---------- landing gear ----------

// Wheel: tyre with sidewall bead, two-piece rim with hub boss, bolts and (braked wheels) a brake disc.
const wheelDetailed = (r, w, brake) => built(WHEELS, `${r},${w},${!!brake}`, () => makeWheel(r, w, brake));
function makeWheel(r, w, brake) {
  const g = new THREE.Group(), b = new Bag(), nb = new Bag();
  const tire = new THREE.TorusGeometry(r * 0.72, r * 0.3, 14, 32); tire.rotateY(Math.PI / 2); tire.scale(w / (r * 0.6), 1, 1);
  b.add(tire, PM.tyre());
  for (const sx of [-1, 1]) {
    const bead = new THREE.TorusGeometry(r * 0.47, r * 0.035, 6, 28); bead.rotateY(Math.PI / 2); bead.translate(sx * w * 0.36, 0, 0); b.add(bead, M.aluminum());
    const rim = new THREE.CylinderGeometry(r * 0.46, r * 0.4, w * 0.12, 24); rim.rotateZ(sx * Math.PI / 2); rim.translate(sx * w * 0.33, 0, 0); b.add(rim, M.aluminum());
    const boss = new THREE.CylinderGeometry(r * 0.16, r * 0.2, w * 0.1, 14); boss.rotateZ(sx * Math.PI / 2); boss.translate(sx * w * 0.42, 0, 0); b.add(boss, M.aluminum());
    const cap = new THREE.CylinderGeometry(r * 0.07, r * 0.07, w * 0.06, 10); cap.rotateZ(Math.PI / 2); cap.translate(sx * w * 0.48, 0, 0); b.add(cap, M.steel());
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, bolt = new THREE.CylinderGeometry(r * 0.025, r * 0.025, w * 0.05, 6); bolt.rotateZ(Math.PI / 2); bolt.translate(sx * w * 0.42, Math.cos(a) * r * 0.27, Math.sin(a) * r * 0.27); nb.add(bolt, M.steel()); }
  }
  const core = new THREE.CylinderGeometry(r * 0.42, r * 0.42, w * 0.55, 20); core.rotateZ(Math.PI / 2); b.add(core, M.darkMetal());
  if (brake) { const disc = new THREE.CylinderGeometry(r * 0.36, r * 0.36, 0.02, 24); disc.rotateZ(Math.PI / 2); disc.translate(-w * 0.2, 0, 0); nb.add(disc, M.steel()); }
  b.to(g); nb.to(g, true);
  return g;
}

// Wheel spat (fixed gear): a teardrop shell round the upper two thirds of the wheel with a flat floor and a slot the
// tyre pokes through, a dark liner, a lip round the slot and a collar where each spring leg enters the shell.
// Frame: origin at the axle, forward -Z; the legs come down beside the tyre.
function wheelSpat(bag, { r, ww, paint, legs }) {
  const R0 = r * 1.02, y0 = r * 0.1, Hs = r * 1.05, W = ww / 2 + 0.045 + r * 0.09, cut = -r * 0.72;
  // side profile: blunt nose just ahead of the tyre, long tapering tail
  const fz = new THREE.SplineCurve([[-1.5, 0], [-1.35, 0.55], [-1.05, 0.88], [-0.6, 0.99], [0, 1], [0.7, 0.96], [1.3, 0.82], [1.9, 0.55], [2.4, 0.25], [2.75, 0]].map(([z, f]) => new THREE.Vector2(z * r, f))).getPoints(30);
  // section: ellipse on top, fuller (superellipse) below so the floor is wide enough for the tyre slot
  const sec = (f, ph) => { const c = Math.cos(ph), sn = Math.sin(ph), e = c < 0 ? 2 / 3 : 1; return V(W * f * Math.sign(sn) * Math.abs(sn) ** e, y0 + Hs * f * Math.sign(c) * Math.abs(c) ** e, 0); };
  const N = fz.length - 1, MS = 20, rings = [], outline = [];
  for (let k = 0; k <= N; k++) {
    const z = fz[k].x, f = Math.max(0.03, fz[k].y), q = f > 1e-4 ? (y0 - cut) / (Hs * f) : 2, al = q >= 1 ? Math.PI : Math.acos(-(q ** 1.5)), ring = [];
    for (let i = 0; i <= MS; i++) ring.push(sec(f, -al + (2 * al * i) / MS).setZ(z));
    rings.push(ring); outline.push([al >= Math.PI ? 0 : sec(f, al).x, z]);
  }
  const grid = (rs, flip) => { // rows = stations, cols = arc points (open strip)
    const pos = [], idx = [], C = rs[0].length;
    for (const r of rs) for (const p of r) pos.push(p.x, p.y, p.z);
    for (let k = 0; k < rs.length - 1; k++) for (let i = 0; i < C - 1; i++) { const a = k * C + i, b = a + 1, c = a + C + 1, d = a + C; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  // winding: the arc runs -x (left) over the top to +x with stations nose->tail: check one normal points up
  const shell = grid(rings, false), nY = shell.attributes.normal.getY(Math.floor(N / 2) * (MS + 1) + MS / 2);
  bag.add(nY > 0 ? shell : grid(rings, true), paint);
  const liner = rings.map((r) => r.map((p) => V(p.x * 0.975, y0 + (p.y - y0) * 0.975, p.z * 0.99)));
  bag.add(grid(liner, false), M.intake());
  // floor with the tyre slot (a shape in the x/z plane at y = cut)
  const sh = new THREE.Shape();
  outline.forEach(([x, z], i) => (i ? sh.lineTo(x, z) : sh.moveTo(x, z)));
  for (let k = N; k >= 0; k--) sh.lineTo(-outline[k][0], outline[k][1]);
  const ws = ww / 2 + 0.015, ls = Math.sqrt(Math.max(0.01, R0 * R0 - cut * cut)) + 0.03, rr = Math.min(ws, ls) * 0.9, hole = new THREE.Path(), slot = [];
  for (let i = 0; i <= 24; i++) { // rounded rectangle, counter-clockwise
    const q = Math.floor(i / 6.0001), t = (i - q * 6) / 6 * Math.PI / 2 + q * Math.PI / 2, cx = (q === 0 || q === 3 ? 1 : -1) * (ws - rr), cz = (q < 2 ? 1 : -1) * (ls - rr);
    slot.push([cx + Math.cos(t) * rr, cz + Math.sin(t) * rr]);
  }
  slot.forEach(([x, z], i) => (i ? hole.lineTo(x, z) : hole.moveTo(x, z))); sh.holes.push(hole);
  const floor = new THREE.ShapeGeometry(sh, 4); floor.rotateX(Math.PI / 2); floor.translate(0, cut, 0); // shape y -> world z, normal now faces -y
  bag.add(floor, paint);
  const fl = floor.clone(); fl.translate(0, 0.004, 0); bag.add(fl, M.intake());
  bag.add(tube(slot.map(([x, z]) => V(x, cut - 0.002, z)).concat([V(slot[0][0], cut - 0.002, slot[0][1])]), 0.009, 5, 48), M.rubber());
  // collars where the spring legs pass into the top of the shell (legs: [{ a, dir }] in this frame)
  for (const { a, dir } of legs) {
    const sAt = Math.abs(a.x) < W ? y0 + Hs * Math.sqrt(1 - (a.x / W) ** 2) * 0.97 : y0, t = (sAt - a.y) / (dir.y || 1);
    const hit = a.clone().addScaledVector(dir, t);
    bag.add(fairedBar(hit.clone().addScaledVector(dir, -0.03), hit.clone().addScaledVector(dir, 0.07), 0.07, 0.17), paint);
  }
}

// Streamlined strut from a to b: a teardrop section (round nose, tapering tail) w thick and c long, its long axis
// along fwd (projected square to the strut), so the thin side faces the airflow. Capped both ends.
const _sec = (() => { const n = 14, out = []; for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2, c = Math.cos(t); out.push([0.5 * Math.sin(t) * (c < 0 ? 1 + c * 0.45 : 1), c > 0 ? 0.42 * c : 0.58 * c]); } return out; })();
export function fairedBar(a, b, w, c, fwd = V(0, 0, -1), stations = [[0, 1], [1, 1]]) {
  const d = b.clone().sub(a), y = d.clone(); if (y.lengthSq() < 1e-10) y.set(0, 1e-5, 0); y.normalize();
  const z = fwd.clone().addScaledVector(y, -fwd.dot(y)); if (z.lengthSq() < 1e-6) z.set(0, 0, -1).addScaledVector(y, y.z); if (z.lengthSq() < 1e-6) z.set(1, 0, 0); z.normalize();
  const x = y.clone().cross(z).normalize();
  const ring = (p, k) => _sec.map(([sx, sz]) => p.clone().addScaledVector(x, sx * w * k).addScaledVector(z, sz * c * k));
  return ringLoft(stations.map(([t, k]) => ring(a.clone().addScaledVector(d, t), k)), true, true);
}
// Where a strut meets the skin: the strut flares out into a fairing that runs on into the skin (top: the skin point,
// dir: up the strut, n: the skin's outward normal), so the joint reads as one piece wherever the skin curves away.
export function strutFlare(top, dir, n, w, c, fwd) {
  const L = w * 2.5 + 0.05, e = 0.03 + c * 0.7 * (1 - Math.abs(n.dot(dir)));
  return fairedBar(top.clone().addScaledVector(dir, -L), top.clone().addScaledVector(dir, e), w, c, fwd, [[0, 1], [0.45, 1.08], [0.75, 1.35], [L / (L + e), 1.75], [1, 2]]);
}

// ---------- landing gear ----------
// A gear leg is built round its wheel frame: origin at the axle, +y up, -z forward, x along the axle. In the part
// (strut) frame that frame sits at y = -len, turned by route.q: the assembly pass (gearRoute.js) turns it so the wheel
// stands upright and rolls straight ahead whatever angle the part was placed at, and routes the legs from the wheel up
// to the skin they really meet (route.legs), plus braces to structure (route.braces). Without a route (part pictures)
// the legs run to the part origin as before.
const oleoK = 1.7; // chord / thickness of a faired oleo cylinder
function gearDims({ len, r, w, bogie, tail }) {
  const ww = w || r * 0.6, ro = 0.04 + r * 0.085, cl = len - r * 1.25 - 0.08;
  const kind = bogie ? 'bogie' : tail ? 'tail' : r * 1.1 + 0.04 > len * 0.8 ? 'car' : 'oleo';
  return { ww, ro, cl, kind, gland: kind === 'bogie' ? len * 0.4 : kind === 'car' ? len * 0.5 : kind === 'tail' ? r * 1.25 + 0.06 : len - cl * 0.62 };
}
// tail wheel: the swivel axis runs down ahead of the axle (the wheel castors behind it)
const tailCaster = (r) => -r * 0.5;
// Where the legs start, in the wheel frame. side: the side of the wheel a spring leg runs down (+1 / -1), or 0 for a
// yoke either side of the wheel (a gear on the centreline). Oleo legs start at the gland nut on the wheel's axis.
export function gearAnchors(o, side = -1) {
  if (o.fairing) { const x = gearDims(o).ww * 0.5 + 0.05, y = o.r * 0.05; return side ? [V(side * x, y, 0)] : [V(-x, y, 0), V(x, y, 0)]; }
  return [V(0, gearDims(o).gland, o.tail ? tailCaster(o.r) : 0)];
}
function defaultRoute(o) {
  const { ro, cl, kind } = gearDims(o), T = V(0, -o.len, 0);
  const legs = gearAnchors(o, -1).map((a) => ({ a: a.clone().add(T), top: V(0, 0, 0) })), braces = [];
  if (kind === 'oleo' && !o.steer && !o.fairing && o.len > 1.2) braces.push({ a: V(0, -cl * 0.45, 0), b: V(0, 0, o.len * 0.38) });
  if (kind === 'bogie') braces.push({ a: V(0, -o.len * 0.32, 0), b: V(0, 0, o.len * 0.42) }, { a: V(0, -o.len * 0.25, 0), b: V(ro * 6, 0, 0) });
  return { q: new THREE.Quaternion(), side: -1, legs, braces, fwd: V(0, 0, -1) };
}

// Full gear leg. Same contract as parts.js gearLeg (origin = strut top, userData.strut / .wheels / .steer, wheels at
// y = -len), plus userData.wheelsFixed: fork, axle, piston and spat that follow the wheel up and down without spinning
// (planeDetail.updateDetail keeps them on the wheel; aircraft.js only spins the children of .wheels), and
// userData.reroute(route) for the assembly pass.
export function gearLegDetailed(o) {
  const g = new THREE.Group(), strut = new THREE.Group(), wheels = new THREE.Group(), fixed = new THREE.Group(), leg = new THREE.Group();
  wheels.position.y = -o.len; fixed.position.y = -o.len;
  strut.add(leg); if (!o.bogie) strut.add(fixed); strut.add(wheels); g.add(strut);
  g.userData.strut = strut; g.userData.wheels = wheels; g.userData.steer = !!o.steer; if (!o.bogie) g.userData.wheelsFixed = fixed;
  g.userData.gearLeg = { opts: o, anchors: (side) => gearAnchors(o, side), dims: gearDims(o) };
  g.userData.reroute = (route) => buildGearLeg(o, route, leg, fixed, wheels);
  buildGearLeg(o, null, leg, fixed, wheels);
  return g;
}
function clearGroup(grp) { for (const c of grp.children.slice()) { grp.remove(c); c.traverse((m) => m.geometry?.dispose()); } }
// (a leg is asked for again and again: both sides' alike, the hangar's and the flight's; what was made is kept, and copies handed out)
const LEGS = keeper(6e6), WHEELS = keeper(2e6);
function buildGearLeg(o, route, ...into) {
  for (const grp of into) clearGroup(grp);
  const key = JSON.stringify([o, route]), was = LEGS.get(key); if (was) { was.forEach((L, i) => L.forEach((c) => into[i].add(copyOf(c)))); return; }
  makeGearLeg(o, route, ...into); LEGS.set(key, into.map((g) => g.children.map((c) => copyOf(c))), into.reduce((s, g) => s + bytesOf(g), 0));
}
function makeGearLeg(o, route, leg, fixed, wheels) {
  const R = route || defaultRoute(o), { len, r, steer, color = 0xdddddd } = o, { ww, ro, cl, kind, gland } = gearDims(o);
  const paint = PM.skin(color), steel = M.steel(), chrome = M.chrome(), dark = M.darkMetal(), rub = M.rubber();
  // wheel frame <-> part frame
  const T = new THREE.Matrix4().compose(V(0, -len, 0), R.q, V(1, 1, 1)), Rq = new THREE.Matrix4().makeRotationFromQuaternion(R.q), Ti = T.clone().invert();
  const toL = (p) => p.clone().applyMatrix4(Ti), fwd = R.fwd;
  const lB = new Bag(), lN = new Bag(); // leg pieces in the wheel frame (strut)
  const sB = new Bag(), sN = new Bag(); // routed pieces, already in the part frame (strut)
  const fB = new Bag(), fN = new Bag(); // fork / spat / axle: wheel frame, ride with the wheel
  const fU = new Bag(), fUN = new Bag(); // piston and lower torque link: also raked with the leg about the fork crown
  const legs = R.legs.map((l) => ({ ...l, aL: toL(l.a), topL: toL(l.top), kneeL: l.knee ? toL(l.knee) : null }));
  // the legs: from the anchor (via a knee where the straight path was blocked) to the top, streamlined, plus boots
  // (a tail wheel's leg is a leaf spring: a flat strap, wide across and thin fore and aft)
  const legW = o.fairing ? 0.036 : kind === 'bogie' ? ro * 3 : kind === 'tail' ? r * 0.45 : ro * 2, legC = o.fairing ? 0.12 : kind === 'tail' ? r * 0.13 : legW * oleoK;
  for (const l of legs) {
    const pts = [l.a, ...(l.knee ? [l.knee] : []), l.top];
    for (let i = 0; i < pts.length - 1; i++) sB.add(fairedBar(pts[i], pts[i + 1].clone().addScaledVector(pts[i + 1].clone().sub(pts[i]).normalize(), i < pts.length - 2 ? legW * 0.3 : 0), legW, legC, fwd), paint);
    if (l.knee) sB.add(new THREE.SphereGeometry(legW * 0.62, 12, 8).translate(l.knee.x, l.knee.y, l.knee.z), paint);
    if (l.n && R.boot) sB.add(strutFlare(l.top, l.top.clone().sub(pts.at(-2)).normalize(), l.n, legW, legC, fwd), paint);
    else { const up = l.top.clone().sub(pts.at(-2)).normalize(); sB.add(fairedBar(l.top.clone().addScaledVector(up, -0.05), l.top.clone().addScaledVector(up, 0.02), legW * 1.25, legC * 1.15, fwd), PM.metal('anodised')); } // collar
  }
  const lg0 = legs[0], segBot = lg0.a, segTop = lg0.knee || lg0.top; // first leg segment
  const aft = (a, b) => { const d = b.clone().sub(a).normalize(); return fwd.clone().negate().addScaledVector(d, fwd.dot(d)).normalize(); };
  // braces: streamlined, from the leg to structure
  for (const br of R.braces || []) sB.add(fairedBar(br.a, br.b, ro * (kind === 'bogie' ? 1.1 : 0.9), ro * (kind === 'bogie' ? 1.1 : 0.9) * oleoK, fwd), paint);
  if (o.fairing) {
    // spring-steel legs into a streamlined spat; a step on a single leg, brake line down its back
    if (legs.length === 1) {
      const p = segBot.clone().lerp(segTop, 0.5), upP = V(0, 1, 0).applyQuaternion(R.q), out = V(R.side > 0 ? 1 : -1, 0, 0).applyQuaternion(R.q);
      const step = new THREE.BoxGeometry(0.16, 0.012, 0.12); step.translate(0.08, 0, 0); step.applyMatrix4(new THREE.Matrix4().makeBasis(out, upP, out.clone().cross(upP).normalize()).setPosition(p));
      sN.add(step, M.aluminum()); sN.add(bar(p, p.clone().addScaledVector(out, 0.08), 0.02, 0.02, true, 5), steel);
      const af = aft(segBot, segTop); sN.add(tube([0.95, 0.5, 0.08].map((t) => segBot.clone().lerp(lg0.top, t).addScaledVector(af, 0.03)), 0.007, 4), rub);
    }
    wheelSpat(fB, { r, ww, paint, legs: legs.map((l) => ({ a: l.aL, dir: (l.kneeL || l.topL).clone().sub(l.aL).normalize() })) });
    const axle = new THREE.CylinderGeometry(0.025, 0.025, ww + 0.12, 8); axle.rotateZ(Math.PI / 2); fB.add(axle, steel);
  } else if (kind === 'bogie') {
    // heavy bogie: faired oleo, gland, torque links; the beam and four wheels hang below and ride with the oleo
    lB.add(fairedBar(V(0, gland - 0.04, 0), V(0, gland + 0.04, 0), legW * 1.1, legC * 1.1), steel); // gland
    lN.add(bar(V(0, len * 0.42, -ro * 2.5), V(0, len * 0.3, -ro * 4), 0.07, 0.04), steel);
    const af = aft(segBot, segTop); sN.add(tube([0.9, 0.5, 0.1].map((t) => segBot.clone().lerp(segTop, t).addScaledVector(af, ro * 3.05)), 0.018, 5), rub);
    const piston = new THREE.CylinderGeometry(ro * 1.05, ro * 1.05, len * 0.5, 14); piston.translate(0, len * 0.25 + 0.05, 0); fU.add(piston, chrome);
    fUN.add(bar(V(0, len * 0.3, -ro * 4), V(0, len * 0.12, -ro * 1.2), 0.07, 0.04), steel);
    const beam = new THREE.CylinderGeometry(0.06 + r * 0.06, 0.06 + r * 0.06, r * 3.4, 12); beam.rotateX(Math.PI / 2); fB.add(beam, steel);
    for (const dz of [-1, 1]) { const ax = new THREE.CylinderGeometry(0.05 + r * 0.04, 0.05 + r * 0.04, ww * 2.1, 10); ax.rotateZ(Math.PI / 2); ax.translate(0, 0, dz * r * 1.2); fB.add(ax, steel); }
    for (const dz of [-1, 1]) for (const dx of [-1, 1]) { const wh = wheelDetailed(r, ww, true); wh.position.set(dx * ww * 0.75, 0, dz * r * 1.2).applyQuaternion(R.q); wh.quaternion.copy(R.q); wheels.add(wh); }
  } else if (kind === 'car') {
    // car / monster wheel: short upright, an arm out to the hub, a coil-over shock
    const cyl = new THREE.CylinderGeometry(ro, ro, len * 0.5, 12); cyl.translate(0, len * 0.75, 0); lB.add(cyl, paint);
    const coil = []; for (let k = 0; k <= 40; k++) { const a = k * 0.9; coil.push(V(Math.cos(a) * ro * 1.6, len - k / 40 * len * 0.45 - 0.02, Math.sin(a) * ro * 1.6)); }
    lN.add(tube(coil, 0.012, 4, 80), M.propTip());
    const piston = new THREE.CylinderGeometry(ro * 0.7, ro * 0.7, len * 0.6, 10); piston.translate(0, len * 0.3, 0); fB.add(piston, chrome);
    fB.add(bar(V(0, 0, 0), V(-(ww * 0.5 + 0.02), 0, 0), 0.07, 0.07, true, 8), steel);
  } else if (kind === 'tail') {
    // tail wheel: the leaf-spring leg ends in a swivel head; below it a castering fork (crown ahead of the axle, slim legs
    // either side of the tyre) carries a small solid tyre on its hub, with a steering horn across the crown. Fork, horn and
    // wheel turn with the steering (wheelsFixed follows the wheel).
    const hp = lg0.aL, hr = r * 0.2, crown = hp.y - 0.05, zc = hp.z, fx = ww * 0.5 + r * 0.1;
    const head = new THREE.CylinderGeometry(hr, hr * 1.15, 0.07, 14); head.translate(hp.x, hp.y - 0.02, hp.z); lB.add(head, steel);
    const cap = new THREE.CylinderGeometry(hr * 0.6, hr * 0.6, 0.02, 10); cap.translate(hp.x, hp.y + 0.025, hp.z); lN.add(cap, chrome);
    const cr = new THREE.BoxGeometry(2 * fx + r * 0.16, r * 0.14, r * 0.36); cr.translate(0, crown, zc); fB.add(cr, steel);
    for (const sx of [-1, 1]) fB.add(bar(V(sx * fx, crown, zc), V(sx * fx, 0, 0), r * 0.1, r * 0.22), steel);
    const axle = new THREE.CylinderGeometry(r * 0.12, r * 0.12, 2 * fx + r * 0.2, 8); axle.rotateZ(Math.PI / 2); fB.add(axle, steel);
    const horn = bar(V(-r * 0.75, crown + r * 0.1, zc), V(r * 0.75, crown + r * 0.1, zc), r * 0.1, r * 0.08); fN.add(horn, steel);
  } else {
    // oleo: faired cylinder (the routed leg) + gland nut; chrome piston, fork crown, fork legs and axle ride with the wheel
    lB.add(fairedBar(V(0, gland - 0.018, 0), V(0, gland + 0.018, 0), legW * 1.12, legC * 1.12), steel); // gland nut
    const crown = r * 1.1 + 0.04; // fork crown height above the axle
    const pl = len - crown - cl * 0.35; // piston length (its top hides inside the cylinder)
    const piston = new THREE.CylinderGeometry(ro * 0.72, ro * 0.72, pl, 12); piston.translate(0, crown + pl / 2, 0); fU.add(piston, chrome);
    const cr = new THREE.BoxGeometry(ww + 0.12, 0.07, 0.1); cr.translate(0, crown, 0); fB.add(cr, steel);
    for (const sx of [-1, 1]) fB.add(bar(V(sx * (ww * 0.5 + 0.04), crown, 0), V(sx * (ww * 0.5 + 0.04), 0, 0), 0.03, 0.08), steel);
    const axle = new THREE.CylinderGeometry(0.025, 0.025, ww + 0.14, 8); axle.rotateZ(Math.PI / 2); fB.add(axle, steel);
    // torque links (scissor) on the front of the oleo, with lugs on the cylinder and the fork crown and an apex pin
    const yL = len - cl * 0.52, zT = -ro * 1.5 - 0.02, apex = V(0, gland - 0.04 - (gland - crown) * 0.35, zT - Math.max(0.06, len * 0.08));
    lN.add(bar(V(0, yL, zT), apex, 0.03, 0.022), steel);
    fUN.add(bar(apex, V(0, crown + 0.02, zT), 0.03, 0.022), steel);
    lN.add(bar(V(0, yL, -ro * 0.5), V(0, yL, zT - 0.012), 0.05, 0.035), steel);
    fUN.add(bar(V(0, crown + 0.02, -0.03), V(0, crown + 0.02, zT - 0.012), 0.05, 0.035), steel);
    lN.add(bar(V(-0.02, apex.y, apex.z), V(0.02, apex.y, apex.z), 0.03, 0.03, true, 6), steel); // apex pin
    if (!steer) { // brake line down the back of the leg
      const af = aft(segBot, segTop); sN.add(tube([0.95, 0.5, 0.05].map((t) => segBot.clone().lerp(segTop, t).addScaledVector(af, ro * 2 + 0.01)), 0.009, 5), rub);
      fN.add(tube([V(0, crown + 0.2, ro * 1.2), V(-ww * 0.3, crown * 0.6, ro * 1.4), V(-(ww * 0.5 + 0.04), r * 0.2, 0.06)], 0.009, 5), rub);
    } else {
      const c = segBot.clone().lerp(segTop, 0.75), du = segTop.clone().sub(segBot).normalize(); // steering collar and actuator on the cylinder
      sB.add(fairedBar(c.clone().addScaledVector(du, -0.04), c.clone().addScaledVector(du, 0.04), legW * 1.3, legC * 1.25, fwd), steel);
      sN.add(bar(c, c.clone().add(V(ro * 2.6, 0.1, ro * 0.6).applyQuaternion(R.q)), 0.035, 0.035, true, 6), chrome);
    }
    if (steer && r < 0.3 && len > 0.6) { const mg = new THREE.TorusGeometry(r * 1.05, 0.02, 4, 16, Math.PI * 0.6); mg.rotateY(Math.PI / 2); mg.rotateX(-Math.PI * 0.2); fN.add(mg, dark); } // mudguard
  }
  if (kind !== 'bogie') { // one wheel: stood upright by its own rotation (aircraft.js spins it about x), ZYX so the spin comes first
    const wh = wheelDetailed(r, ww, !steer), e = new THREE.Euler().setFromQuaternion(R.q, 'ZYX');
    wh.rotation.set(0, e.y, e.z, 'ZYX'); wheels.add(wh);
  }
  // an oleo whose leg was raked (to clear a control surface) leans its gland, links and piston with it, about the crown
  const Cl = V(0, kind === 'bogie' ? 0 : r * 1.1 + 0.04, 0), u = kind === 'oleo' || kind === 'bogie' ? lg0.aL.clone().sub(Cl).normalize() : V(0, 1, 0);
  const Mu = new THREE.Matrix4().makeTranslation(Cl.x, Cl.y, Cl.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), u))).multiply(new THREE.Matrix4().makeTranslation(-Cl.x, -Cl.y, -Cl.z));
  const put = (bag, grp, near, m) => { const n0 = grp.children.length; bag.to(grp, near); for (const c of grp.children.slice(n0)) c.geometry.applyMatrix4(m); };
  const TU = T.clone().multiply(Mu), RU = Rq.clone().multiply(Mu);
  put(lB, leg, false, TU); put(lN, leg, true, TU); sB.to(leg); sN.to(leg, true);
  const fg = kind === 'bogie' ? wheels : fixed; put(fB, fg, false, Rq); put(fN, fg, true, Rq); put(fU, fg, false, RU); put(fUN, fg, true, RU);
}

// Float / skid struts. stations: z of the struts along the float (part frame), y: the float's top. Without the
// assembly pass they are posts up to the part origin; gearRoute.js calls userData.restrut(segs, boots, fwd) with
// struts routed up to the skin (N-struts, spreader bars), all in the part frame.
export function strutLegs(g, spec) {
  const grp = new THREE.Group(); g.add(grp);
  const build = (segs, boots = [], fwd = V(0, 0, -1)) => {
    clearGroup(grp);
    const b = new Bag(), fit = spec.kind === 'float' ? M.steel() : spec.paint;
    for (const s of segs) {
      const w = spec.w * (s.k || 1), c = spec.c * (s.k || 1);
      b.add(fairedBar(s.a, s.b, w, c, fwd), spec.kind === 'float' ? M.steel() : spec.paint);
      if (s.foot) { const d = s.b.clone().sub(s.a).normalize(); b.add(fairedBar(s.a.clone().addScaledVector(d, -0.02), s.a.clone().addScaledVector(d, 0.06), w * 1.5, c * 1.3, fwd), fit); } // clamp on the float / skid
    }
    for (const t of boots) b.add(strutFlare(t.p, t.dir, t.n, spec.w, spec.c, fwd), spec.kind === 'float' ? M.steel() : spec.paint);
    b.to(grp);
  };
  g.userData.strutLegs = spec;
  g.userData.restrut = build;
  build(spec.stations.map((z) => ({ a: V(0, spec.y, z), b: V(0, 0, z), foot: true })));
  return g;
}

// ---------- cockpits ----------
// Glass shapes shared with the assembly pass (skinBlend.js), which seats the canopy into the body skin.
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
// The open cockpit's well on a body that isn't reshaped round it (planeDetail.openWell): the opening inside the coaming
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
// Detail build of the airliner nose: the same skin of revolution, with the flight-deck windows cut into it facing
// forward (the plain part's windscreen patch faced sideways), framed panes, a dark flight deck behind them with the
// glare shield and panel, and two crew seats (crew.js seats the captain and first officer with their yokes).
export const AIRLINER_NOSE =[[-4.6, 0], [-4.4, 0.7], [-3.4, 1.4], [-1.8, 1.82], [0, 1.9]];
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
const FDS = { panel: ['#4f5963', 0.7, 0.45, 0], trim: ['#7f878e', 0.8, 0.4, 0], glare: ['#111214', 0.95, 0.9, 0.25], carpet: ['#3d4752', 1, 1, 0.6], fleece: ['#ddd2bd', 1, 1, 1], bezel: ['#24282d', 0.45, 0.3, 0],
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
function fdAtlasTextures() {
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
  const [ca, a] = mk(FW, FDW), [ce, e] = mk(FDW, FDW), [cr, r] = mk(FW, FDW);
  a.fillStyle = FDS.panel[0]; a.fillRect(0, 0, FW, FDW); e.fillStyle = '#000'; e.fillRect(0, 0, FDW, FDW);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // roughness (green) with the grain's strength (red) and coarseness (blue)
  const rmF = (x, y, w, h, rough, gs = 0.45, sc = 0) => { r.fillStyle = `rgb(${Math.round(gs * 255)},${Math.round(rough * 255)},${Math.round(sc * 255)})`; r.fillRect(x, y, w, h); };
  rmF(0, 0, FW, FDW, 0.7);
  const T = (c, s, x, y, px, col, al = 'center', w = 'bold') => { c.font = `${w} ${px}px monospace`; c.textAlign = al; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(s, x, y); };
  const screen = (x, y, w, h) => { a.fillStyle = '#050607'; a.fillRect(x, y, w, h); rmF(x, y, w, h, 0.15, 0, 0); };
  const ring = (c, x, y, rad, col, lw = 2) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.arc(x, y, rad, 0, Math.PI * 2); c.stroke(); };
  const disc = (c, x, y, rad, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, rad, 0, Math.PI * 2); c.fill(); };
  // baked shading: an inner shadow round a rectangle (panels meeting, recesses), a soft dark ring round a knob or switch
  const ao = (x, y, w, h, d = 10, k = 0.35, sides = 'tblr') => {
    for (const [s, gx0, gy0, gx1, gy1, rx, ry, rw, rh] of [['t', x, y, x, y + d, x, y, w, d], ['b', x, y + h, x, y + h - d, x, y + h - d, w, d], ['l', x, y, x + d, y, x, y, d, h], ['r', x + w, y, x + w - d, y, x + w - d, y, d, h]]) {
      if (!sides.includes(s)) continue; const g = a.createLinearGradient(gx0, gy0, gx1, gy1); g.addColorStop(0, `rgba(0,0,0,${k})`); g.addColorStop(1, 'rgba(0,0,0,0)'); a.fillStyle = g; a.fillRect(rx, ry, rw, rh); } };
  const halo = (x, y, rad, k = 0.4) => { const g = a.createRadialGradient(x, y, rad * 0.7, x, y, rad * 1.9); g.addColorStop(0, `rgba(0,0,0,${k})`); g.addColorStop(1, 'rgba(0,0,0,0)'); a.fillStyle = g; a.beginPath(); a.arc(x, y, rad * 1.9, 0, Math.PI * 2); a.fill(); };
  // a Dzus fastener: a slotted quarter-turn stud in a little ring
  const dzus = (x, y, rad = 3.5) => { disc(a, x + 0.6, y + 0.8, rad + 1.2, 'rgba(0,0,0,0.35)'); disc(a, x, y, rad, '#a3aab0'); disc(a, x - rad * 0.25, y - rad * 0.25, rad * 0.45, 'rgba(255,255,255,0.25)'); a.strokeStyle = '#30353a'; a.lineWidth = Math.max(1, rad * 0.35); a.beginPath(); a.moveTo(x - rad * 0.75, y + rad * 0.3); a.lineTo(x + rad * 0.75, y - rad * 0.3); a.stroke(); };
  // backlit legend: cream lettering that glows faintly (a real panel's light plate)
  const legend = (s, x, y, px, al = 'center') => { T(a, s, x, y, px, '#efeadb', al); T(e, s, x, y, px, '#5a5444', al); };
  const glow = (x, y, w, h, col, k = 1) => { e.save(); e.shadowColor = col; e.shadowBlur = 7; e.globalAlpha = k; e.fillStyle = col; e.fillRect(x, y, w, h); e.restore(); };
  // a module face: a slightly different grey each, its seam, the light plate's edge, shading in its corners, fasteners
  const module = (x, y, w, h, base = FDS.panel[0], fast = true) => {
    a.fillStyle = base; a.fillRect(x, y, w, h); const k = (rnd() - 0.5) * 0.08; a.fillStyle = k > 0 ? `rgba(255,255,255,${k})` : `rgba(10,20,30,${-k})`; a.fillRect(x, y, w, h);
    ao(x, y, w, h, Math.min(10, w / 6, h / 6), 0.3); a.strokeStyle = 'rgba(255,255,255,0.13)'; a.lineWidth = 1; a.strokeRect(x + 3.5, y + 3.5, w - 7, h - 7);
    a.strokeStyle = '#1a1e22'; a.lineWidth = 2; a.strokeRect(x + 1, y + 1, w - 2, h - 2);
    if (fast && w > 40 && h > 30) for (const [fx, fy] of [[x + 7, y + 7], [x + w - 7, y + 7], [x + 7, y + h - 7], [x + w - 7, y + h - 7]]) dzus(fx, fy, 2.6); };
  // primary flight display: attitude (sky over ground, pitch ladder, the yellow aircraft symbol), speed and altitude tapes,
  // the mode annunciations along the top, the heading arc along the bottom
  const pfd = (x0, y0) => {
    screen(x0, y0, 320, 256); const c = e; c.save(); c.translate(x0, y0);
    c.save(); c.beginPath(); c.roundRect(80, 36, 160, 136, 16); c.clip();
    c.fillStyle = '#2470d6'; c.fillRect(70, 20, 180, 86); c.fillStyle = '#8b5428'; c.fillRect(70, 106, 180, 80);
    c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(70, 106); c.lineTo(250, 106); c.stroke(); c.lineWidth = 1.5;
    for (let k = -4; k <= 4; k++) if (k) { const y = 106 - k * 13, w = k % 2 ? 12 : 26; c.beginPath(); c.moveTo(160 - w, y); c.lineTo(160 + w, y); c.stroke(); if (!(k % 2)) { T(c, String(Math.abs(k) * 5), 160 - w - 10, y, 9, '#fff'); T(c, String(Math.abs(k) * 5), 160 + w + 10, y, 9, '#fff'); } }
    c.restore();
    c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.arc(160, 106, 62, Math.PI * 1.2, Math.PI * 1.8); c.stroke();
    for (const d of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) { const t = (d - 90) * Math.PI / 180, l = d % 30 ? 5 : 9; c.beginPath(); c.moveTo(160 + Math.cos(t) * 62, 106 + Math.sin(t) * 62); c.lineTo(160 + Math.cos(t) * (62 + l), 106 + Math.sin(t) * (62 + l)); c.stroke(); }
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(160, 44); c.lineTo(154, 34); c.lineTo(166, 34); c.fill();
    c.fillStyle = '#111'; c.strokeStyle = '#ffd21a'; c.lineWidth = 2.5; for (const [x, w] of [[112, 30], [178, 30]]) { c.fillRect(x, 103, w, 6); c.strokeRect(x, 103, w, 6); } c.fillRect(157, 103, 6, 6); c.strokeRect(157, 103, 6, 6);
    c.strokeStyle = '#ff40ff'; c.lineWidth = 2; c.beginPath(); c.moveTo(160, 66); c.lineTo(160, 146); c.moveTo(118, 112); c.lineTo(202, 112); c.stroke(); // (flight director bars)
    for (const [x, lab, val, step] of [[14, 'spd', 250, 10], [256, 'alt', 10000, 100]]) {
      c.fillStyle = '#4a4f58'; c.fillRect(x, 36, 50, 136); c.strokeStyle = '#fff'; c.lineWidth = 1.5;
      for (let k = -3; k <= 3; k++) { const y = 104 - k * 20; c.beginPath(); c.moveTo(lab === 'spd' ? x + 50 : x, y); c.lineTo(lab === 'spd' ? x + 42 : x + 8, y); c.stroke(); if (k) T(c, String(val + k * step * 2), x + 25, y, 10, '#fff'); }
      c.fillStyle = '#000'; c.fillRect(x - 2, 94, 54, 22); c.strokeStyle = '#fff'; c.strokeRect(x - 2, 94, 54, 22); T(c, String(val), x + 25, 105, 13, '#fff');
    }
    c.strokeStyle = '#ff40ff'; c.lineWidth = 2; c.strokeRect(258, 26, 46, 9); T(c, '10000', 281, 30, 9, '#ff40ff'); T(c, '250', 39, 30, 9, '#ff40ff');
    c.strokeStyle = '#777'; c.lineWidth = 1; for (const [i, s] of ['MCP SPD', 'LNAV', 'VNAV PTH'].entries()) { c.strokeRect(78 + i * 56, 4, 54, 18); T(c, s, 105 + i * 56, 13, 9, '#3fe03f'); }
    T(c, 'CMD', 160, 50, 10, '#3fe03f');
    c.save(); c.beginPath(); c.rect(70, 182, 180, 74); c.clip(); c.fillStyle = '#4a4f58'; c.beginPath(); c.arc(160, 296, 100, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#fff'; c.lineWidth = 1.5; for (let d = -40; d <= 40; d += 5) { const t = (d - 90) * Math.PI / 180, l = (84 + d) % 10 ? 5 : 10; c.beginPath(); c.moveTo(160 + Math.cos(t) * 100, 296 + Math.sin(t) * 100); c.lineTo(160 + Math.cos(t) * (100 - l), 296 + Math.sin(t) * (100 - l)); c.stroke(); if (!((84 + d + 6) % 30)) T(c, String((84 + d + 6) / 10), 160 + Math.cos(t + 0.1) * 82, 296 + Math.sin(t + 0.1) * 82, 10, '#fff'); }
    c.restore(); c.fillStyle = '#000'; c.fillRect(146, 184, 28, 14); c.strokeStyle = '#fff'; c.strokeRect(146, 184, 28, 14); T(c, '084', 160, 191, 10, '#fff');
    c.restore();
  };
  // navigation display: compass arc, range ring, the magenta route through waypoints ahead of the aircraft triangle
  const nd = (x0, y0, w, h) => {
    screen(x0, y0, w, h); const c = e; c.save(); c.translate(x0, y0); c.scale(w / 320, h / 256);
    const cx = 160, cy = 236, R = 196; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy, R, Math.PI * 1.25, Math.PI * 1.75); c.stroke();
    for (let hd = 40; hd <= 130; hd += 5) { const t = (hd - 84 - 90) * Math.PI / 180, l = hd % 10 ? 7 : 13; if (Math.abs(hd - 84) > 46) continue; c.beginPath(); c.moveTo(cx + Math.cos(t) * R, cy + Math.sin(t) * R); c.lineTo(cx + Math.cos(t) * (R - l), cy + Math.sin(t) * (R - l)); c.stroke(); if (!(hd % 30)) T(c, String(hd / 10), cx + Math.cos(t) * (R - 24), cy + Math.sin(t) * (R - 24), 14, '#fff'); }
    c.setLineDash([5, 6]); c.lineWidth = 1.2; c.beginPath(); c.arc(cx, cy, R / 2, Math.PI * 1.15, Math.PI * 1.85); c.stroke(); c.setLineDash([]);
    c.strokeStyle = '#ff48ff'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(cx, cy); c.lineTo(176, 150); c.lineTo(214, 72); c.lineTo(250, 8); c.stroke();
    for (const [x, y, n, col] of [[176, 150, 'RIVET', '#ff48ff'], [214, 72, 'TOPAZ', '#fff'], [92, 118, 'KESTR', '#4fd8e8']]) { c.fillStyle = col; c.beginPath(); for (let i = 0; i < 8; i++) { const t = i * Math.PI / 4, rr = i % 2 ? 2.5 : 7; c.lineTo(x + Math.cos(t) * rr, y + Math.sin(t) * rr); } c.fill(); T(c, n, x + 26, y, 11, col); }
    ring(c, 60, 186, 6, '#4fd8e8', 2); T(c, 'KSKY', 60, 200, 10, '#4fd8e8');
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(cx, cy - 16); c.lineTo(cx - 9, cy + 6); c.lineTo(cx + 9, cy + 6); c.closePath(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
    T(c, 'GS 245  TAS 262', 6, 12, 12, '#fff', 'left'); T(c, '270°/ 15', 6, 28, 12, '#fff', 'left');
    c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.strokeRect(130, 4, 60, 18); T(c, 'TRK 084', 160, 13, 12, '#fff'); T(c, 'MAG', 210, 13, 11, '#3fe03f');
    T(c, 'TOPAZ', 314, 12, 12, '#ff48ff', 'right'); T(c, '1423.4z', 314, 28, 12, '#fff', 'right'); T(c, '32 NM', 314, 44, 12, '#fff', 'right'); T(c, '20', cx + 6, cy - R / 2 - 6, 11, '#fff', 'left');
    c.restore();
  };
  // engine display (737 MAX upper centre / FO inboard): N1 and EGT dials for both engines, with the ND sharing the screen
  const eng = (x0, y0) => {
    screen(x0, y0, 320, 256); const c = e; c.save(); c.translate(x0, y0);
    const dial = (x, y, rad, frac, val) => { c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath(); c.arc(x, y, rad, Math.PI, Math.PI * 2.15); c.stroke(); c.strokeStyle = '#f2453b'; c.beginPath(); c.arc(x, y, rad, Math.PI * 2.1, Math.PI * 2.15); c.stroke();
      const t = Math.PI + frac * Math.PI * 1.15; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(t) * rad, y + Math.sin(t) * rad); c.stroke(); c.fillStyle = '#9a9a9a'; c.beginPath(); c.moveTo(x, y); c.arc(x, y, rad - 2, Math.PI, t); c.fill();
      c.fillStyle = '#000'; c.fillRect(x - 4, y - 18, 42, 16); c.strokeStyle = '#fff'; c.lineWidth = 1; c.strokeRect(x - 4, y - 18, 42, 16); T(c, val, x + 17, y - 10, 11, '#fff'); };
    T(c, 'TAT +12c', 8, 10, 10, '#fff', 'left'); T(c, 'CRZ', 150, 10, 10, '#3fe03f', 'right');
    dial(40, 72, 30, 0.74, '85.2'); dial(118, 72, 30, 0.74, '85.3'); T(c, 'N1', 79, 92, 11, '#4fd8e8');
    dial(40, 150, 26, 0.6, '625'); dial(118, 150, 26, 0.6, '631'); T(c, 'EGT', 79, 168, 11, '#4fd8e8');
    for (const [i, s] of ['FF/FU  2.42  2.44', 'OIL P   44    45', 'OIL T   88    86', 'FUEL  4.1  4.6  4.1'].entries()) T(c, s, 8, 190 + i * 15, 10, i === 3 ? '#fff' : '#cfcfcf', 'left');
    c.restore(); nd(x0 + 160, y0 + 64, 160, 128); e.fillStyle = '#000'; e.fillRect(x0 + 158, y0, 2, 256);
  };
  pfd(0, 0); nd(320, 0, 320, 256); eng(640, 0);
  { screen(960, 0, 64, 64); const c = e; c.save(); c.beginPath(); c.rect(974, 8, 36, 48); c.clip(); c.fillStyle = '#2470d6'; c.fillRect(974, 8, 36, 26); c.fillStyle = '#8b5428'; c.fillRect(974, 34, 36, 22); c.restore(); c.fillStyle = '#ffd21a'; c.fillRect(984, 32, 16, 3); T(c, '250', 966, 32, 7, '#fff', 'left'); T(c, '100', 1022, 32, 7, '#fff', 'right'); }
  { // landing gear panel round the gear lever: three green "down" lights, the lever's UP / OFF / DN placard
    module(960, 64, 64, 192, '#5a6570', false); legend('LANDING GEAR', 992, 78, 7); for (const [i, s] of ['UP', 'OFF', 'DN'].entries()) legend(s, 1012, 150 + i * 26, 8);
    for (const [x, y] of [[992, 98], [978, 114], [1006, 114]]) { a.fillStyle = '#0c0d0e'; a.fillRect(x - 7, y - 5, 14, 10); ao(x - 7, y - 5, 14, 10, 3, 0.5); glow(x - 5, y - 3, 10, 6, '#35d14a'); }
    halo(992, 222, 9); legend('AUTO BRAKE', 992, 238, 7); ring(a, 992, 222, 8, '#111', 5); dzus(966, 70, 2.4); dzus(1018, 70, 2.4); dzus(966, 250, 2.4); dzus(1018, 250, 2.4);
  }
  { // mode control panel: grey modules, recessed black windows with the selected course / speed / heading / altitude /
    // vertical speed, mode buttons with their lit bars, backlit legends; shadow under the glare shield's lip along its top
    const x0 = 0, y0 = 256, W = 768; module(x0, y0, W, 64, '#68737d', false);
    for (const u of [0.13, 0.33, 0.5, 0.71, 0.9]) { a.fillStyle = '#1a1e22'; a.fillRect(x0 + u * W, y0 + 2, 2, 60); }
    for (const [u0, u1, s] of MCP_WIN) { const x = x0 + u0 * W, w = (u1 - u0) * W; a.fillStyle = '#050505'; a.fillRect(x, y0 + 12, w, 20); ao(x, y0 + 12, w, 20, 5, 0.7); a.strokeStyle = 'rgba(255,255,255,0.18)'; a.lineWidth = 1; a.strokeRect(x - 1.5, y0 + 10.5, w + 3, 23);
      T(e, s, x + w / 2, y0 + 22, 17, '#f3eedc'); rmF(x, y0 + 12, w, 20, 0.15, 0, 0); halo(x + w / 2, y0 + 47, 9, 0.35); }
    for (const [i, s] of ['COURSE', 'IAS/MACH', 'HEADING', 'ALTITUDE', 'VERT SPEED', 'COURSE'].entries()) legend(s, x0 + (MCP_WIN[i][0] + MCP_WIN[i][1]) / 2 * W, y0 + 6, 7);
    for (let k = 0; k < 22; k++) { const u = 0.09 + k * 0.038; if (MCP_WIN.some(([u0, u1]) => u > u0 - 0.03 && u < u1 + 0.01)) continue; const x = x0 + u * W; a.fillStyle = 'rgba(0,0,0,0.4)'; a.fillRect(x - 10, y0 + 40, 22, 14); a.fillStyle = '#c9ccce'; a.fillRect(x - 11, y0 + 38, 22, 14); a.fillStyle = 'rgba(255,255,255,0.35)'; a.fillRect(x - 11, y0 + 38, 22, 2);
      a.fillStyle = '#1d1f21'; a.fillRect(x - 9, y0 + 41, 18, 3); if (k % 3 === 0) glow(x - 9, y0 + 41, 18, 3, '#3fe03f'); T(a, ['N1', 'SPD', 'LVL', 'VNAV', 'LNAV', 'VOR', 'APP', 'HDG', 'ALT', 'V/S', 'CMD', 'CWS'][k % 12], x, y0 + 49, 5, '#222'); }
    legend('A/T ARM', x0 + 0.115 * W, y0 + 58, 6); legend('CMD A', x0 + 0.89 * W, y0 + 58, 6);
    ao(x0, y0, W, 64, 16, 0.45, 't'); // (under the glare shield's lip)
  }
  { // EFIS control panels (minimums, baro, map mode and range knobs) and a clock face
    module(768, 256, 128, 64, '#626d77', false); for (const x of [796, 868]) { halo(x, 290, 14, 0.45); ring(a, x, 290, 14, '#1c1d1f', 6); } for (let k = 0; k < 6; k++) { a.fillStyle = '#c9ccce'; a.fillRect(818 + (k % 3) * 9, 270 + Math.floor(k / 3) * 22, 7, 12); }
    legend('MINS', 796, 266, 7); legend('BARO', 868, 266, 7); ao(768, 256, 128, 64, 14, 0.45, 't');
    module(896, 256, 128, 64, '#626d77', false); disc(a, 960, 288, 28, '#0b0b0c'); ring(a, 960, 288, 28, '#bbb', 2); for (let k = 0; k < 12; k++) { const t = k * Math.PI / 6; a.strokeStyle = '#eee'; a.lineWidth = 2; a.beginPath(); a.moveTo(960 + Math.cos(t) * 20, 288 + Math.sin(t) * 20); a.lineTo(960 + Math.cos(t) * 26, 288 + Math.sin(t) * 26); a.stroke(); }
    T(e, '14:23', 960, 296, 11, '#ffb02e');
  }
  { // control display unit (FMS): its screen sunk in the bezel, the keypad's raised keys with shadows, line-select keys
    const x0 = 0, y0 = 320; module(x0, y0, 160, 256, '#363b41', true); a.fillStyle = '#0a0b0c'; a.fillRect(x0 + 13, y0 + 5, 134, 108); screen(x0 + 16, y0 + 8, 128, 102); ao(x0 + 16, y0 + 8, 128, 102, 6, 0.6);
    const key = (x, y, w, h, s, col = '#c4c7cb') => { a.fillStyle = 'rgba(0,0,0,0.55)'; a.fillRect(x + 1, y + 1.5, w, h); a.fillStyle = col; a.fillRect(x, y, w, h); a.fillStyle = 'rgba(255,255,255,0.35)'; a.fillRect(x, y, w, 1.5); a.fillStyle = 'rgba(0,0,0,0.18)'; a.fillRect(x, y + h - 2, w, 2); if (s) T(a, s, x + w / 2, y + h / 2 + 0.5, 6, '#111'); };
    for (let k = 0; k < 6; k++) for (const x of [x0 + 3, x0 + 147]) key(x, y0 + 20 + k * 15, 10, 9, '');
    const lines = [['ACT RTE 1 LEGS', '#fff', 1], ['084°     12NM', '#fff', 0], ['RIVET  250/FL100', '#ff48ff', 0], ['091°     31NM', '#fff', 0], ['TOPAZ  250/FL120', '#3fe03f', 0], ['', '', 0], ['KESTR  280/FL240', '#3fe03f', 0], ['', '', 0], ['-----------------', '#fff', 0], ['<RTE 2   RTE DATA>', '#fff', 0]];
    lines.forEach(([s, col, big], i) => s && T(e, s, x0 + 80, y0 + 16 + i * 9.5, big ? 9 : 8, col));
    for (let k = 0; k < 10; k++) key(x0 + 8 + (k % 5) * 29, y0 + 118 + Math.floor(k / 5) * 14, 25, 11, ['INIT', 'RTE', 'CLB', 'CRZ', 'DES', 'MENU', 'LEGS', 'HOLD', 'PROG', 'EXEC'][k], k === 9 ? '#dfe3e6' : '#c4c7cb');
    for (let k = 0; k < 30; k++) key(x0 + 64 + (k % 5) * 18, y0 + 150 + Math.floor(k / 5) * 17, 15, 14, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ /<>'[k]);
    for (let k = 0; k < 12; k++) key(x0 + 8 + (k % 3) * 18, y0 + 168 + Math.floor(k / 3) * 19, 15, 15, '123456789.0-'[k]);
    glow(x0 + 125, y0 + 120, 20, 2, '#3fe03f'); legend('EXEC', x0 + 135, y0 + 140, 5); legend('DSPY  FAIL  MSG  OFST', x0 + 34, y0 + 152, 4);
  }
  { // radio boxes on the aft pedestal: each its own module (red-digit frequency windows sunk in it, knobs, transfer switch)
    const x0 = 160, y0 = 320; a.fillStyle = '#2a2f34'; a.fillRect(x0, y0, 192, 256);
    const freq = [['118.30', '121.50'], ['110.30', '113.90'], ['124.85', '119.10'], ['ADF 362', '7000']];
    for (let k = 0; k < 4; k++) { const y = y0 + 4 + k * 63; module(x0 + 3, y, 186, 59, ['#5b6670', '#626c76', '#58636d', '#606a73'][k], true);
      for (const [j, xx] of [x0 + 14, x0 + 100].entries()) { a.fillStyle = '#040404'; a.fillRect(xx, y + 9, 76, 20); ao(xx, y + 9, 76, 20, 5, 0.7); T(e, freq[k][j], xx + 38, y + 19, 15, '#ff4a2a'); rmF(xx, y + 9, 76, 20, 0.15, 0, 0); legend(j ? 'STBY' : 'ACTIVE', xx + 38, y + 4.5, 5); }
      for (const xx of [x0 + 40, x0 + 152]) { halo(xx, y + 44, 9, 0.45); ring(a, xx, y + 44, 9, '#161718', 6); } a.fillStyle = '#e1e1dc'; a.fillRect(x0 + 84, y + 38, 24, 12); T(a, 'TFR', x0 + 96, y + 44, 6, '#111'); legend(['VHF 1', 'NAV 1', 'VHF 2', 'ADF / ATC'][k], x0 + 96, y + 55, 5); }
  }
  { // circuit breakers: rows of black buttons with white collars and their labels, on two modules
    const x0 = 352, y0 = 320; module(x0, y0, 160, 128, '#5b6670', true); module(x0, y0 + 128, 160, 128, '#606a74', true);
    for (let rr = 0; rr < 22; rr++) { a.fillStyle = '#d8d8d8'; a.fillRect(x0 + 10, y0 + 4 + rr * 11.4, 140, 1); for (let k = 0; k < 15; k++) { if ((rr * 7 + k * 3) % 11 === 0) continue; const x = x0 + 13 + k * 9.5, y = y0 + 10 + rr * 11.4; disc(a, x + 0.7, y + 0.9, 3.6, 'rgba(0,0,0,0.4)'); disc(a, x, y, 3.4, '#e6e6e2'); disc(a, x, y, 2.3, '#0d0d0e'); } }
  }
  { // panel strips below the displays: knobs (with shadows), amber caution lights that glow, backlit legends, fasteners
    for (const [y0, flip] of [[320, false], [384, true]]) { module(512, y0, 512, 64, flip ? '#5a6570' : '#5f6a74', true); for (const u of [170, 342]) { a.fillStyle = '#1a1e22'; a.fillRect(512 + u, y0 + 2, 2, 60); }
      for (let k = 0; k < 8; k++) { const x = 512 + (flip ? 480 - k * 62 : 32 + k * 62); if (k % 3 === 1) { a.fillStyle = '#0a0a0a'; a.fillRect(x - 20, y0 + 16, 40, 18); ao(x - 20, y0 + 16, 40, 18, 4, 0.6); glow(x - 17, y0 + 19, 34, 12, k === 4 ? '#f0a020' : '#5a3a12', k === 4 ? 1 : 0.8); legend('CAUTION', x, y0 + 46, 6); } else { halo(x, y0 + 28, 10, 0.45); ring(a, x, y0 + 28, 10, '#141414', 7); legend(['MAIN DU', 'LOWER DU', 'BRT', 'FUEL FLOW', 'N1 SET', 'SPD REF'][k % 6], x, y0 + 50, 6); } } }
  }
  { // outboard panels: clock, the display brightness knobs, the nose wheel steering switch
    const x0 = 512, y0 = 448; module(x0, y0, 256, 128, '#5c6771', true); halo(x0 + 60, y0 + 56, 34, 0.3); disc(a, x0 + 60, y0 + 56, 34, '#0b0b0c'); ring(a, x0 + 60, y0 + 56, 34, '#aaa', 2);
    T(e, '14:23', x0 + 60, y0 + 50, 13, '#ffb02e'); T(e, '02:41', x0 + 60, y0 + 70, 10, '#ffb02e');
    for (let k = 0; k < 3; k++) { halo(x0 + 140 + k * 38, y0 + 40, 9, 0.45); ring(a, x0 + 140 + k * 38, y0 + 40, 9, '#141414', 6); legend(['INBD', 'OUTBD', 'UPPER'][k], x0 + 140 + k * 38, y0 + 60, 7); }
    a.fillStyle = '#0a0a0a'; a.fillRect(x0 + 130, y0 + 84, 100, 22); glow(x0 + 133, y0 + 87, 94, 16, '#6a320c', 0.8); legend('NOSE WHEEL STEERING', x0 + 180, y0 + 116, 7);
  }
  { // overhead panel: modules each its own grey, outlined light plates, backlit legends, switch bosses, annunciators that glow
    const x0 = 0, y0 = 576, W = 512, H = 384, L = overheadLayout(); a.fillStyle = '#1c2024'; a.fillRect(x0, y0, W, H);
    const px = (u, v) => [x0 + u * W, y0 + (1 - v) * H];
    let s = 5; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (const m of L.mods) {
      const [xa, ya] = px(m.u0, m.v1), [xb, yb] = px(m.u1, m.v0); module(xa, ya, xb - xa, yb - ya, ['#58636d', '#5e6872', '#545f69', '#5b656f'][Math.floor(rnd() * 4)], true);
      a.strokeStyle = 'rgba(232,230,220,0.55)'; a.lineWidth = 1; a.strokeRect(xa + 10, ya + 13, xb - xa - 20, yb - ya - 18);
      legend(['FUEL', 'ELEC', 'HYD', 'BLEED', 'PRESS', 'ANTI-ICE', 'LIGHTS', 'APU', 'ENG START', 'WIPER'][Math.floor(rnd() * 10)], (xa + xb) / 2, ya + 8, 7);
      if (m.kind === 'ann') { const n = 2 + Math.floor(rnd() * 3); for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const x = xa + 12 + i * ((xb - xa - 24) / n), y = ya + 18 + j * ((yb - ya - 26) / 2), w = (xb - xa - 24) / n - 5, h = Math.min(12, (yb - ya - 26) / 2 - 4); a.fillStyle = '#121416'; a.fillRect(x, y, w, h); ao(x, y, w, h, 3, 0.6); const lit = rnd(); if (lit < 0.3) glow(x + 1, y + 1, w - 2, h - 2, lit < 0.12 ? '#3a78ff' : '#d08a1c', 0.6); else { a.fillStyle = 'rgba(200,190,150,0.12)'; a.fillRect(x + 1, y + 1, w - 2, h - 2); } } }
      if (m.kind === 'gauge') { const n = (xb - xa) > 100 ? 2 : 1; for (let i = 0; i < n; i++) { const x = xa + (xb - xa) * ((i + 0.5) / n), y = (ya + yb) / 2 + 4, rad = Math.min(18, (yb - ya) / 2 - 9); halo(x, y, rad, 0.35); disc(a, x, y, rad, '#0b0b0c'); ring(a, x, y, rad, '#bbb', 1.5); e.strokeStyle = '#8a8270'; e.lineWidth = 2; e.beginPath(); e.moveTo(x, y); e.lineTo(x + rad * 0.7, y - rad * 0.5); e.stroke(); } }
    }
    for (const [u, v] of L.sw) { const [x, y] = px(u, v); halo(x, y, 5, 0.45); disc(a, x, y, 5, '#2b2f33'); disc(a, x, y, 2.5, '#9aa0a5'); a.fillStyle = '#eceff1'; a.fillRect(x - 6, y + 8, 12, 1.5); e.fillStyle = '#4a4538'; e.fillRect(x - 6, y + 8, 12, 1.5); legend(['ON', 'OFF', 'AUTO'][Math.floor(rnd() * 3)], x, y - 9, 4); }
  }
  { // the flight-deck door: grey panel, kick plate scuffed at the foot, a placard, the peephole, the keypad beside the handle
    const x0 = 512, y0 = 576; a.fillStyle = FDS.door[0]; a.fillRect(x0, y0, 256, 384); ao(x0, y0, 256, 384, 20, 0.35); a.strokeStyle = '#6d757b'; a.lineWidth = 3; a.strokeRect(x0 + 12, y0 + 12, 232, 360);
    a.strokeStyle = 'rgba(255,255,255,0.15)'; a.lineWidth = 1; a.strokeRect(x0 + 15, y0 + 15, 226, 354);
    disc(a, x0 + 128, y0 + 120, 7, '#5c646b'); disc(a, x0 + 128, y0 + 120, 4.5, '#101010'); a.fillStyle = '#d9d9d4'; a.fillRect(x0 + 88, y0 + 160, 80, 30); T(a, 'FLIGHT DECK', x0 + 128, y0 + 175, 9, '#222');
    a.fillStyle = '#5c646b'; a.fillRect(x0 + 30, y0 + 322, 196, 50); for (let k = 0; k < 40; k++) { a.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},0.12)`; a.fillRect(x0 + 32 + rnd() * 190, y0 + 324 + rnd() * 44, 4 + rnd() * 18, 1); }
    a.fillStyle = '#30353a'; a.fillRect(x0 + 200, y0 + 196, 30, 44); for (let k = 0; k < 12; k++) { a.fillStyle = '#9aa0a5'; a.fillRect(x0 + 203 + (k % 3) * 9, y0 + 200 + Math.floor(k / 3) * 10, 6, 7); }
  }
  { // side console top: its plate with fasteners and worn edge, the audio control panel (backlit), a map light switch
    const x0 = 768, y0 = 576; module(x0, y0, 256, 384, '#57616a', true); a.fillStyle = 'rgba(220,225,230,0.16)'; a.fillRect(x0 + 2, y0 + 2, 12, 380); // (worn along the inner edge, where elbows rest)
    module(x0 + 40, y0 + 200, 176, 120, '#56616b', true); for (let k = 0; k < 10; k++) { const x = x0 + 52 + (k % 5) * 32, y = y0 + 214 + Math.floor(k / 5) * 34; a.fillStyle = 'rgba(0,0,0,0.45)'; a.fillRect(x + 1, y + 2, 22, 14); a.fillStyle = '#c9ccce'; a.fillRect(x, y, 22, 14); a.fillStyle = '#1d1f21'; a.fillRect(x + 2, y + 2, 18, 3); if (!(k % 4)) glow(x + 2, y + 2, 18, 3, '#3fe03f'); }
    legend('AUDIO CONTROL', x0 + 128, y0 + 300, 9); for (let k = 0; k < 4; k++) { halo(x0 + 70 + k * 40, y0 + 280, 6); ring(a, x0 + 70 + k * 40, y0 + 280, 6, '#151515', 4); }
    module(x0 + 60, y0 + 40, 136, 110, '#5a6570', true); legend('OXYGEN', x0 + 128, y0 + 56, 8); a.fillStyle = '#0c0d0e'; a.fillRect(x0 + 80, y0 + 70, 96, 60); ao(x0 + 80, y0 + 70, 96, 60, 8, 0.6);
  }
  // the right half: materials laid over the furniture
  const mottle = (x0, y0, W, H, n = 70, k = 0.045) => { for (let i = 0; i < n; i++) { const x = x0 + rnd() * W, y = y0 + rnd() * H, rr = 8 + rnd() * 46, l = rnd() < 0.5 ? '255,255,255' : '0,0,0', g = a.createRadialGradient(x, y, 0, x, y, rr); g.addColorStop(0, `rgba(${l},${k})`); g.addColorStop(1, `rgba(${l},0)`); a.save(); a.beginPath(); a.rect(x0, y0, W, H); a.clip(); a.fillStyle = g; a.fillRect(x - rr, y - rr, 2 * rr, 2 * rr); a.restore(); } };
  // a powder-coated panel plate: its own grey, mottled, the seam round it, a lighter light-plate edge, shading in the
  // corners, a Dzus fastener at each corner; worn (lighter, scuffed) along one edge where hands go
  const plate = (x0, y0, base, { top = 0, wear = 0, fast = true, rough = 0.72, gs = 0.45 } = {}) => {
    const W = 256, H = 256; a.fillStyle = base; a.fillRect(x0, y0, W, H); mottle(x0, y0, W, H);
    if (wear) { const g = a.createLinearGradient(0, y0, 0, y0 + 40); g.addColorStop(0, `rgba(215,222,228,${0.28 * wear})`); g.addColorStop(1, 'rgba(215,222,228,0)'); a.fillStyle = g; a.fillRect(x0, y0, W, 40);
      for (let k = 0; k < 25 * wear; k++) { a.fillStyle = `rgba(${rnd() < 0.6 ? '230,235,240' : '20,22,25'},${0.04 + rnd() * 0.06})`; a.fillRect(x0 + rnd() * W, y0 + rnd() * H * 0.3, 2 + rnd() * 10, 1); } }
    ao(x0, y0, W, H, 22, 0.42); if (top) ao(x0, y0, W, H, 90, top, 't');
    a.strokeStyle = 'rgba(255,255,255,0.12)'; a.lineWidth = 1.5; a.strokeRect(x0 + 6.5, y0 + 6.5, W - 13, H - 13); a.strokeStyle = '#15181b'; a.lineWidth = 3; a.strokeRect(x0 + 1.5, y0 + 1.5, W - 3, H - 3);
    if (fast) for (const [fx, fy] of [[x0 + 16, y0 + 16], [x0 + W - 16, y0 + 16], [x0 + 16, y0 + H - 16], [x0 + W - 16, y0 + H - 16]]) dzus(fx, fy, 5);
    rmF(x0, y0, W, H, rough, gs, 0); };
  plate(1024, 0, '#58636d'); plate(1280, 0, '#626c75'); plate(1536, 0, '#454d55'); plate(1792, 0, '#56616b', { top: 0.7 });
  plate(1280, 512, '#4e5862', { wear: 1 });
  { // display bezel: dark satin frame, the glass's black recess with shading into it, screws and the soft keys along its foot
    const x0 = 1024, y0 = 256; a.fillStyle = '#22262b'; a.fillRect(x0, y0, 256, 256); mottle(x0, y0, 256, 256, 40, 0.05); ao(x0, y0, 256, 256, 14, 0.5);
    const hx = 256 * 0.065, hy = 256 * 0.085; a.fillStyle = '#060708'; a.fillRect(x0 + hx, y0 + hy, 256 - 2 * hx, 256 - 2 * hy); a.strokeStyle = 'rgba(255,255,255,0.14)'; a.lineWidth = 1.5; a.strokeRect(x0 + hx - 2, y0 + hy - 2, 256 - 2 * hx + 4, 256 - 2 * hy + 4);
    for (const [fx, fy] of [[x0 + 8, y0 + 8], [x0 + 248, y0 + 8], [x0 + 8, y0 + 248], [x0 + 248, y0 + 248]]) { disc(a, fx, fy, 3, '#6b7177'); a.strokeStyle = '#111'; a.lineWidth = 1; a.beginPath(); a.moveTo(fx - 2, fy); a.lineTo(fx + 2, fy); a.stroke(); }
    for (let k = 0; k < 6; k++) { a.fillStyle = '#3d4247'; a.fillRect(x0 + 40 + k * 31, y0 + 246, 18, 6); } rmF(x0, y0, 256, 256, 0.42, 0.3, 0);
  }
  { // anti-glare fabric: near-black weave, a stitched seam along its edge
    const x0 = 1280, y0 = 256; a.fillStyle = '#111214'; a.fillRect(x0, y0, 256, 256);
    mottle(x0, y0, 256, 256, 50, 0.06); a.strokeStyle = 'rgba(90,92,95,0.8)'; a.setLineDash([4, 3]); a.lineWidth = 1.2; a.strokeRect(x0 + 10, y0 + 10, 236, 236); a.setLineDash([]); ao(x0, y0, 256, 256, 10, 0.4); rmF(x0, y0, 256, 256, 0.97, 0.9, 0.25);
  }
  { // carpet: blue-grey pile, flecked, darker into the corners
    const x0 = 1536, y0 = 256; a.fillStyle = '#3a4450'; a.fillRect(x0, y0, 256, 256); for (let k = 0; k < 6000; k++) { const v = rnd(); a.fillStyle = v < 0.45 ? '#323b46' : v < 0.9 ? '#44505c' : '#58636e'; a.fillRect(x0 + rnd() * 256, y0 + rnd() * 256, 1.5, 1.5); }
    mottle(x0, y0, 256, 256, 60, 0.06); ao(x0, y0, 256, 256, 40, 0.5); rmF(x0, y0, 256, 256, 1, 1, 0.6);
  }
  { // sheepskin: cream fleece in tufts, shaded between them
    const x0 = 1792, y0 = 256; a.fillStyle = '#dcd1bb'; a.fillRect(x0, y0, 256, 256); a.save(); a.beginPath(); a.rect(x0, y0, 256, 256); a.clip();
    for (let k = 0; k < 3500; k++) { const x = x0 + rnd() * 256, y = y0 + rnd() * 256, rr = 1.5 + rnd() * 3, dk = rnd() < 0.45, g = a.createRadialGradient(x - rr * 0.3, y - rr * 0.3, 0, x, y, rr); g.addColorStop(0, dk ? 'rgba(190,178,156,0.3)' : 'rgba(248,243,232,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)'); a.fillStyle = g; a.fillRect(x - rr, y - rr, 2 * rr, 2 * rr); }
    a.restore(); ao(x0, y0, 256, 256, 26, 0.3); rmF(x0, y0, 256, 256, 1, 0.42, 1);
  }
  { // leather: dark, mottled, a sheen worn into it, stitched along its edges
    const x0 = 1024, y0 = 512; a.fillStyle = '#26231f'; a.fillRect(x0, y0, 256, 256); mottle(x0, y0, 256, 256, 90, 0.07); const g = a.createLinearGradient(0, y0, 0, y0 + 256); g.addColorStop(0, 'rgba(255,240,220,0.1)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.25)'); a.fillStyle = g; a.fillRect(x0, y0, 256, 256);
    a.strokeStyle = 'rgba(120,108,92,0.8)'; a.setLineDash([5, 4]); a.lineWidth = 1.5; a.strokeRect(x0 + 12, y0 + 12, 232, 232); a.setLineDash([]); ao(x0, y0, 256, 256, 14, 0.45); rmF(x0, y0, 256, 256, 0.5, 0.7, 0.35);
  }
  { // sun visor fabric: dark green-grey weave in a darker binding
    const x0 = 1536, y0 = 512; a.fillStyle = '#383d36'; a.fillRect(x0, y0, 256, 256); for (let k = 0; k < 256; k += 3) { a.fillStyle = 'rgba(255,255,255,0.03)'; a.fillRect(x0, y0 + k, 256, 1); a.fillStyle = 'rgba(0,0,0,0.05)'; a.fillRect(x0 + k, y0, 1, 256); }
    mottle(x0, y0, 256, 256, 40, 0.06); a.strokeStyle = '#1e211d'; a.lineWidth = 14; a.strokeRect(x0 + 7, y0 + 7, 242, 242); rmF(x0, y0, 256, 256, 0.95, 0.9, 0.3);
  }
  { // window posts and reveals: mid grey trim, shaded along its long edges where it turns
    const x0 = 1792, y0 = 512; a.fillStyle = '#4a5158'; a.fillRect(x0, y0, 256, 256); mottle(x0, y0, 256, 256, 50, 0.05); ao(x0, y0, 256, 256, 26, 0.25, 'tb'); rmF(x0, y0, 256, 256, 0.9, 0.45, 0.05);
  }
  { // back bulkhead: grey lining panels with their seams and fasteners, shaded at the edges
    const x0 = 1024, y0 = 768; a.fillStyle = '#737b82'; a.fillRect(x0, y0, 256, 256); mottle(x0, y0, 256, 256, 60, 0.05);
    for (const u of [64, 192]) { a.fillStyle = 'rgba(20,24,28,0.6)'; a.fillRect(x0 + u, y0, 2, 256); for (let k = 0; k < 6; k++) dzus(x0 + u - 6, y0 + 20 + k * 44, 2.6); } a.fillStyle = 'rgba(20,24,28,0.6)'; a.fillRect(x0, y0 + 100, 256, 2);
    ao(x0, y0, 256, 256, 30, 0.35); rmF(x0, y0, 256, 256, 0.8, 0.4, 0);
  }
  { // moulded plastic shell (seat backs, boxes): dark grey, lighter where its edges round over
    const x0 = 1280, y0 = 768; a.fillStyle = '#383d44'; a.fillRect(x0, y0, 256, 256); mottle(x0, y0, 256, 256, 40, 0.05); a.strokeStyle = 'rgba(255,255,255,0.12)'; a.lineWidth = 6; a.strokeRect(x0 + 4, y0 + 4, 248, 248); ao(x0, y0, 256, 256, 18, 0.3); rmF(x0, y0, 256, 256, 0.5, 0.3, 0);
  }
  { const x0 = 1536, y0 = 768; a.fillStyle = '#727a81'; a.fillRect(x0, y0, 256, 256); mottle(x0, y0, 256, 256); rmF(x0, y0, 256, 256, 0.85, 0.35, 0.05); }
  // swatches
  FDK.forEach((k, i) => { a.fillStyle = FDS[k][0]; a.fillRect(i * 32, 960, 32, 64); rmF(i * 32, 960, 32, 64, FDS[k][1], FDS[k][2], FDS[k][3]); });
  // a fine grain over the whole sheet (a texel's worth of powder coat, felt where the shader's grain is too small to see)
  { const img = a.getImageData(0, 0, FW, FDW), d = img.data; let s2 = 9; for (let i = 0; i < d.length; i += 4) { s2 = (s2 * 1103515245 + 12345) & 0x7fffffff; const n = ((s2 >> 16) & 15) - 7.5; d[i] += n; d[i + 1] += n; d[i + 2] += n; } a.putImageData(img, 0, 0); }
  e.fillStyle = '#000'; e.fillRect(FDW - 2, 0, 2, FDW); // (clamped beyond its half: black)
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const small = document.createElement('canvas'); small.width = 512; small.height = 256; small.getContext('2d').drawImage(cr, 0, 0, 512, 256); // (roughness and grain change from region to region: a quarter size will do)
  const emi = tex(ce, true); emi.repeat.set(2, 1); // (the emissive map covers the left half only)
  return { map: tex(ca, true), emi, rm: tex(small, false) };
}
// The deck's surface grain, in the shader (crew.js's crewPatch does the same for the crew): a value-noise height field at
// the surface's own scale bumps the normal and breaks up colour and roughness, so no surface reads as a flat colour. How
// strong and how coarse comes from the roughness map's red and blue (or `fixed` [strength, coarseness]); a slower noise
// mottles everything a little, as light does across real panels.
const FD_GLSL = /* glsl */`varying vec3 vFdP;
  float fdH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float fdN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(fdH(i), fdH(i + vec3(1,0,0)), f.x), mix(fdH(i + vec3(0,1,0)), fdH(i + vec3(1,1,0)), f.x), f.y), mix(mix(fdH(i + vec3(0,0,1)), fdH(i + vec3(1,0,1)), f.x), mix(fdH(i + vec3(0,1,1)), fdH(i + vec3(1,1,1)), f.x), f.y), f.z); }
  vec3 fdBump(vec3 n, vec3 vp, float h, float k) { vec3 dpx = dFdx(vp), dpy = dFdy(vp); float dhx = dFdx(h), dhy = dFdy(h);
    vec3 r1 = cross(dpy, n), r2 = cross(n, dpx); float det = dot(dpx, r1); vec3 g = sign(det) * (dhx * r1 + dhy * r2); return normalize(abs(det) * n - k * g); }`;
function fdPatch(m, fixed, extra = '') {
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, FOG); // (the shared height fog's uniforms, shaders.js: without them a material is drawn unhazed)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFdP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFdP = position;');
    const cls = fixed ? `vec4 fdC = vec4(${fixed[0].toFixed(3)}, 0.0, ${fixed[1].toFixed(3)}, 0.0);` : 'vec4 fdC = texture2D(roughnessMap, vRoughnessMapUv);';
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FD_GLSL)
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${cls} float fdGs = fdC.r, fdSc = fdC.b, fdF = mix(900.0, 75.0, fdSc);
        float fdFw = clamp(length(fwidth(vFdP)) * fdF * 0.7, 0.0, 1.0);
        float fdN1 = fdN(vFdP * fdF), fdN2 = fdN(vFdP * fdF * 2.3 + 3.7), fdLo = fdN(vFdP * 2.2), fdMid = fdN(vFdP * 14.0 + 1.3);
        float fdHt = mix((fdN1 - 0.5) + (fdN2 - 0.5) * 0.5, 0.0, fdFw);
        diffuseColor.rgb *= 1.0 + (fdLo - 0.5) * 0.14 + (fdMid - 0.5) * 0.08 + fdHt * 0.22 * fdGs; ${extra}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor * (1.0 + (fdMid - 0.5) * 0.45 + fdHt * 0.35 * fdGs), 0.04, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = fdBump(normal, -vViewPosition, fdHt, fdGs * mix(0.00035, 0.0016, fdSc));');
  };
  m.customProgramCacheKey = () => 'fd-' + (fixed ? fixed.join('-') : 'atlas');
  return m;
}
export const fdMat = named('detail.fdMat', () => { const t = fdAtlasTextures(); return fdPatch(new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.emi, emissive: 0xffffff, emissiveIntensity: 0.95, roughnessMap: t.rm, roughness: 1, metalness: 0 })); });
// glass over the displays: a black, glossy layer added on top (only its reflection shows)
export const fdGlassMat = named('detail.fdGlassMat', () => new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 0.06, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 1.8 }));
// the lining inside the skin (seen from inside: back faces), a mid grey (the photos' deck reads dark round its bright windows), with the same grain
export const fdLinerMat = named('detail.fdLinerMat', () => fdPatch(new THREE.MeshStandardMaterial({ color: 0x6d757c, roughness: 0.86, side: THREE.BackSide }), [0.4, 0.08], 'diffuseColor.rgb *= 0.55 + 0.45 * clamp((vFdP.y + 0.1) / 1.1, 0.0, 1.0) * clamp((vFdP.z + 3.6) / 1.2, 0.35, 1.0);')); // (shade baked by height and depth: darker low down and far forward, under the panel)

// ---------- small fittings: greenhouse nose, electric fan motor, landing and position lights, pylon ----------

// the colour a position light shows at this lateral position (vehicle frame): the rule aircraft.js uses for the bulb
export const navColour = (x) => (x < -0.5 ? 0xff2020 : x > 0.5 ? 0x20ff40 : 0xffffff);

