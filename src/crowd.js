// Street life (#564): people on New York's pavements, crossings, plazas, park paths and bridge promenades, and the
// street furniture they use (benches, hydrants, litter bins), Medium and up. Nothing at Low.
//
// Where: the baked layout's own streets (layout/format.js runs: half width, pavement width, kind, bridge decks) and
// plazas, read from each active fine chunk (Layout.onChunk) as it arrives: a pavement's middle line on each side of a
// street, a footway's centre line (Central Park's paths, the Mall, the Brooklyn Bridge promenade), each kept only where
// the layout says it's paved for walking (Layout.kindAt) and clear of the junctions (no one walks in the road).
// How many: people per metre of pavement from a few hand-placed hot spots (Times Square, Midtown, the Financial
// District...) over a residential base, times the level's density.
//
// Drawing: one instanced mesh near (a 436-triangle figure: head, torso, thighs, shins, shoes, arms) and one far (a
// 60-triangle figure, legs swinging), the same material: 2 draws, 1 program at every level. Every person is a straight
// stretch of pavement walked back and forth (or a spot stood or sat on) worked out in the vertex shader from the time:
// no per-frame JavaScript per person. Which people go in which mesh is re-gathered from 50 m cells only when the camera
// has moved (a copy of typed arrays). The furniture: one instanced mesh per kind (3 draws, 1 program), gathered the same way.
//
// Level knob (#584: its cost measured per level in gpu_bench as the owners world.crowd.group / world.crowd.furn):
// LEVELS[0..3]; the tier picks one (TIER). Program-neutral: every level draws with the same program.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/addons/BufferGeometryUtils.js';
import { mulberry32 } from './noise.js';
import { FOG } from './shaders.js';
import { KIND } from './layout/format.js';
import { toLocal } from './realworld.js';
import { STEP } from './stepClock.js';
import { sub } from './frameBudget.js';

// reach: m (3D) people are drawn to; near: m (to a 50 m cell) the detailed figure is drawn to; dens: x the people per
// metre; walk: people walk (else they stand about); cross: people wait at the crossings; sit: people on the benches;
// furn: street furniture (0 none, 1 hydrants + bins + park benches, 2 + benches on wide pavements); furnR: m it's drawn to
export const LEVELS = [
  null,
  { reach: 160, near: 45, dens: 0.35, walk: false, cross: false, sit: false, furn: 0, furnR: 0 },
  { reach: 320, near: 60, dens: 0.65, walk: true, cross: true, sit: false, furn: 1, furnR: 220 },
  { reach: 460, near: 85, dens: 1, walk: true, cross: true, sit: true, furn: 2, furnR: 320 },
];
export const TIER = { low: 0, medium: 1, high: 2, ultra: 3 };
const CELL = 50, F = 16; // (m: the gathering cells; floats per person)
const GEN_MS = 1.5; // (ms a frame for working out an arrived chunk's people)

// hot spots: [lat, lon, radius m, people per m of pavement at the middle] over BASE; the ped ones count on footways only
const BASE = 0.03, PARK = 0.03;
const HOT = [
  [40.7580, -73.9855, 320, 0.26], // Times Square
  [40.7540, -73.9800, 1300, 0.07], // Midtown
  [40.7497, -73.9877, 350, 0.1], // Herald Square / 34th St
  [40.7587, -73.9787, 300, 0.08], // Rockefeller Center
  [40.7527, -73.9772, 250, 0.08], // Grand Central
  [40.7075, -74.0110, 750, 0.06], // the Financial District
  [40.7359, -73.9906, 400, 0.06], // Union Square
  [40.7233, -74.0020, 600, 0.045], // SoHo
  [40.7290, -73.9970, 450, 0.04], // Greenwich Village / Washington Square
  [40.7150, -73.9970, 400, 0.05], // Chinatown
  [40.7800, -73.9760, 1300, 0.02], // the Upper West Side (Columbus Avenue)
];
const PED_HOT = [
  [40.7718, -73.9722, 300, 0.3], // the Mall, Central Park
  [40.7740, -73.9708, 150, 0.12], // Bethesda Terrace
  [40.7061, -73.9969, 750, 0.14], // the Brooklyn Bridge's promenade
  [40.7308, -73.9973, 160, 0.1], // Washington Square Park
  [40.7480, -74.0048, 1400, 0.06], // the High Line
];
const PLAZA = 0.004; // people per m² of plaza, x the hot spot's share (Times Square's)

// sRGB colours (packed 0xRRGGBB): what people wear
const SHIRTS = [0x1d2a44, 0x111214, 0xe9e7e2, 0x7d8188, 0xa3262a, 0x2f5c9a, 0xc9b79a, 0x3c5a3a, 0x5a2f4f, 0xd9b23a, 0x6f4a35, 0x9fb4c9, 0x2a2c30, 0xd4d0c4, 0xb4552d, 0x41657e];
const PANTS = [0x23314d, 0x1a1b1e, 0x3b3e45, 0x8a7a5c, 0x2e3a5a, 0x4b3a2c, 0x5d6268, 0x13151a, 0x3a5070];
const SKIN = [0xf1c8a8, 0xe0ac86, 0xc68a62, 0xa36a45, 0x7d4c2e, 0x5a3520];
const HAIR = [0x16110e, 0x2c1d14, 0x4a3020, 0x8c6a3e, 0xb89a68, 0x9a9a9a, 0x1b1b1b];

// ---------- the figures (model frame: height 1, feet on y = 0, facing +z) ----------
// anthropometry as fractions of stature (Drillis & Contini): shoulder 0.818, hip joint 0.53, knee 0.285, ankle 0.039,
// elbow 0.63, wrist 0.485, chin 0.87, shoulder width 0.259, hip width 0.191, foot 0.152
// per vertex: aPart (side ±1, kind 0 body / 1 thigh / 2 shin and shoe / 3 arm, pivot y (hip or shoulder), knee y), aMat
// (0 skin, 1 shirt, 2 trousers, 3 shoes, 4 hair)
function partGeo(g, side, kind, pivot, knee, matOf) {
  g.deleteAttribute('uv');
  const n = g.attributes.position.count, P = new Float32Array(n * 4), M = new Float32Array(n), p = g.attributes.position;
  for (let i = 0; i < n; i++) { P.set([side, kind, pivot, knee], i * 4); M[i] = typeof matOf === 'function' ? matOf(p.getX(i), p.getY(i), p.getZ(i)) : matOf; }
  g.setAttribute('aPart', new THREE.BufferAttribute(P, 4)); g.setAttribute('aMat', new THREE.BufferAttribute(M, 1));
  return g;
}
// a tube through rings [y, rx, rz] (x about cx, z about cz), N sides, open ends; smooth normals
function tube(rings, N, cx = 0, cz = 0) {
  const pos = [], idx = [];
  for (const [y, rx, rz] of rings) for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2; pos.push(cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz); }
  for (let r = 0; r + 1 < rings.length; r++) for (let k = 0; k < N; k++) { const a = r * N + k, b = r * N + ((k + 1) % N), c = a + N, d = b + N; if (rings[r][0] > rings[r + 1][0]) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); return g;
}
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
export function figure(near) {
  const parts = [], HIP = 0.53, KNEE = 0.285, SH = 0.805;
  if (near) {
    const head = new THREE.SphereGeometry(1, 8, 6).scale(0.05, 0.068, 0.058).translate(0, 0.932, 0.004);
    parts.push(partGeo(head, 0, 0, 0, 0, (x, y, z) => (y > 0.945 || (z < -0.02 && y > 0.9) ? 4 : 0)));
    parts.push(partGeo(tube([[0.875, 0.026, 0.028], [0.83, 0.03, 0.032]], 6), 0, 0, 0, 0, 0)); // the neck
    // the torso, waist down in trousers; a cap at the shoulders
    const torso = tube([[0.47, 0.1, 0.062], [0.53, 0.104, 0.064], [0.6, 0.088, 0.058], [0.7, 0.1, 0.066], [0.78, 0.124, 0.064], [0.825, 0.1, 0.05], [0.838, 0.035, 0.03]], 8);
    parts.push(partGeo(torso, 0, 0, 0, 0, (x, y) => (y < 0.565 ? 2 : 1)));
    for (const s of [-1, 1]) {
      const cx = s * 0.052;
      const thigh = tube([[0.56, 0.062, 0.066], [0.45, 0.055, 0.058], [0.36, 0.045, 0.048], [KNEE, 0.038, 0.04]], 6, cx, 0);
      parts.push(partGeo(thigh, s, 1, HIP, KNEE, 2));
      const shin = tube([[KNEE, 0.038, 0.04], [0.2, 0.037, 0.042], [0.1, 0.028, 0.03], [0.045, 0.025, 0.027]], 6, cx, 0);
      parts.push(partGeo(shin, s, 2, HIP, KNEE, 2));
      parts.push(partGeo(box(0.056, 0.045, 0.152, cx, 0.0225, 0.04), s, 2, HIP, KNEE, 3)); // the shoe
      const ax = s * 0.138, arm = tube([[0.815, 0.036, 0.038], [0.72, 0.032, 0.034], [0.63, 0.026, 0.028], [0.49, 0.022, 0.024], [0.41, 0.02, 0.026]], 5, ax, 0);
      parts.push(partGeo(arm, s, 3, SH, 0, (x, y) => (y > 0.665 ? 1 : 0)));
    }
  } else {
    parts.push(partGeo(box(0.1, 0.13, 0.11, 0, 0.935, 0), 0, 0, 0, 0, (x, y) => (y > 0.96 ? 4 : 0)));
    parts.push(partGeo(box(0.25, 0.27, 0.12, 0, 0.7, 0), 0, 0, 0, 0, 1));
    parts.push(partGeo(box(0.2, 0.08, 0.11, 0, 0.53, 0), 0, 0, 0, 0, 2));
    for (const s of [-1, 1]) parts.push(partGeo(box(0.075, 0.53, 0.08, s * 0.052, 0.265, 0), s, 1, HIP, KNEE, (x, y) => (y < 0.05 ? 3 : 2)));
  }
  for (const g of parts) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'aPart', 'aMat'].includes(k)) g.deleteAttribute(k);
  return mergeGeometries(parts);
}

// ---------- street furniture (vertex colours, real sizes: m) ----------
const coloured = (g, hex) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
// a park bench facing +z (the person sitting at its middle): New York's Central Park "settee", slats on cast-iron ends, seat 0.45 m
function bench() {
  const W = 1.8, wood = 0x6b4a2e, iron = 0x26282b, G = [];
  for (let k = 0; k < 3; k++) G.push(coloured(box(W, 0.035, 0.1, 0, 0.44, -0.12 + k * 0.12), wood));
  for (let k = 0; k < 2; k++) G.push(coloured(box(W, 0.09, 0.03, 0, 0.6 + k * 0.14, -0.27 - k * 0.03).rotateX(0), wood));
  for (const x of [-W / 2 + 0.08, W / 2 - 0.08]) { G.push(coloured(box(0.05, 0.44, 0.06, x, 0.22, 0.12), iron), coloured(box(0.05, 0.85, 0.06, x, 0.42, -0.25), iron), coloured(box(0.05, 0.04, 0.42, x, 0.42, -0.05), iron)); }
  return mergeGeometries(G);
}
// a fire hydrant (NYC's: red-silver body, two side nozzles), 0.8 m
function hydrant() {
  const red = 0xa82a22, G = [coloured(new THREE.CylinderGeometry(0.13, 0.15, 0.08, 8).translate(0, 0.04, 0), red), coloured(new THREE.CylinderGeometry(0.1, 0.11, 0.55, 8).translate(0, 0.35, 0), red), coloured(new THREE.CylinderGeometry(0.06, 0.11, 0.14, 8).translate(0, 0.69, 0), 0xb8b8b4)];
  G.push(coloured(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 6).rotateZ(Math.PI / 2).translate(0, 0.48, 0), red));
  return mergeGeometries(G);
}
// a litter basket (NYC's green mesh can), 0.85 m
function bin() {
  return mergeGeometries([coloured(new THREE.CylinderGeometry(0.29, 0.25, 0.8, 10, 1, true).translate(0, 0.4, 0), 0x2f5a3a), coloured(new THREE.CylinderGeometry(0.29, 0.29, 0.05, 10).translate(0, 0.82, 0), 0x223f2a)]);
}

const pack = (hex) => hex; // (sRGB 0xRRGGBB, exact in a float)
const GLSL_HEAD = `
attribute vec4 iA; attribute vec4 iB; attribute vec4 iC; attribute vec4 iD; attribute vec4 aPart; attribute float aMat;
uniform float uCrT; uniform vec3 uCrCam; uniform float uCrReach;
varying vec3 vCrC;
vec3 crRGB(float f) { vec3 c = vec3(floor(f / 65536.0), mod(floor(f / 256.0), 256.0), mod(f, 256.0)) / 255.0; return c * c; }
`;
// iA: start x, y, z, length; iB: direction x, z, rise over the length, speed (m/s; 0: stands); iC: where along (m) at
// t = 0, sitting (0/1), height (m), facing when still; iD: shirt, trousers, skin, hair (0xRRGGBB)
const GLSL_BODY = `
  float crLen = max(iA.w, 0.001), crSp = iB.w, crWalk = step(0.001, crSp);
  float crU = mod(uCrT * crSp + iC.x, 2.0 * crLen), crS = crLen - abs(crU - crLen), crBack = step(crLen, crU) * crWalk;
  vec3 crBase = vec3(iA.x + iB.x * crS, iA.y + iB.z * crS / crLen, iA.z + iB.y * crS);
  float crYaw = mix(iC.w, atan(iB.x, iB.y) + crBack * 3.14159265, crWalk);
  float crPh = (uCrT * crSp + iC.x) * 4.4 / max(iC.z, 0.5) * 1.7, crSw = sin(crPh) * crWalk, crSit = iC.y;
  float crK = aPart.y, crLeg = step(0.5, crK) * step(crK, 2.5), crShin = step(1.5, crK) * step(crK, 2.5), crArm = step(2.5, crK);
  float crHip = crLeg * (aPart.x * crSw * 0.42 - crSit * 1.5) + crArm * (-aPart.x * crSw * 0.36 - crSit * 0.35);
  float crKnee = crShin * (max(0.0, aPart.x * cos(crPh)) * 0.75 * crWalk + crSit * 1.5);
  vec3 crP = position, crN = normal; float c, s; vec2 q;
  c = cos(crKnee); s = sin(crKnee); q = crP.yz - vec2(aPart.w, 0.0); crP.yz = vec2(c * q.x - s * q.y, s * q.x + c * q.y) + vec2(aPart.w, 0.0); crN.yz = vec2(c * crN.y - s * crN.z, s * crN.y + c * crN.z);
  c = cos(crHip); s = sin(crHip); q = crP.yz - vec2(aPart.z, 0.0); crP.yz = vec2(c * q.x - s * q.y, s * q.x + c * q.y) + vec2(aPart.z, 0.0); crN.yz = vec2(c * crN.y - s * crN.z, s * crN.y + c * crN.z);
  crP.y -= crSit * (0.53 - 0.47 / iC.z); crP.z += crSit * 0.06;
  float crFade = 1.0 - smoothstep(uCrReach * 0.85, uCrReach, distance(crBase, uCrCam));
  crP *= iC.z * crFade;
  c = cos(crYaw); s = sin(crYaw);
  crP.xz = vec2(c * crP.x + s * crP.z, -s * crP.x + c * crP.z); crN.xz = vec2(c * crN.x + s * crN.z, -s * crN.x + c * crN.z);
  crP += crBase;
  vec3 crM = vec3(step(0.5, aMat), step(1.5, aMat), step(2.5, aMat));
  vCrC = mix(mix(mix(crRGB(iD.z), crRGB(iD.x), crM.x), crRGB(iD.y), crM.y), vec3(0.03), crM.z);
  vCrC = mix(vCrC, crRGB(iD.w), step(3.5, aMat));
  vec3 objectNormal = crN;
#ifdef USE_TANGENT
  vec3 objectTangent = vec3( tangent.xyz );
#endif
`;

function crowdMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, FOG, U);
    s.vertexShader = GLSL_HEAD + s.vertexShader.replace('#include <beginnormal_vertex>', GLSL_BODY).replace('#include <begin_vertex>', 'vec3 transformed = crP;');
    s.fragmentShader = 'varying vec3 vCrC;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= vCrC;');
  };
  m.customProgramCacheKey = () => 'crowd';
  m.name = 'crowd';
  return m;
}

// the instanced mesh for a figure, its people from an interleaved array (capacity grows)
function crowdMesh(geo, mat, cap) {
  const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.attributes[k]);
  const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = false;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1); g.boundingBox = new THREE.Box3();
  setCap(m, cap); g.instanceCount = 0; return m;
}
function setCap(m, cap) {
  const g = m.geometry, ib = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * F), F); ib.setUsage(THREE.DynamicDrawUsage);
  ['iA', 'iB', 'iC', 'iD'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)));
  m.userData.ib = ib; m.userData.cap = cap;
}

export class Crowd {
  constructor(world) {
    this.w = world; const lv = TIER[world.qName] ?? 0;
    this.level = lv; this.L = LEVELS[lv];
    this.on = !!this.L && world.loc?.id === 'nyc' && !!world.layout && !!world.real?.meta && typeof document !== 'undefined';
    this.stats = { chunks: 0, people: 0, furn: 0, near: 0, far: 0, furnDrawn: 0, genMax: 0, gatherMax: 0, gathers: 0 };
    if (!this.on) return;
    const meta = world.real.meta, ll = (a) => { const [x, z] = toLocal(meta, a[0], a[1]); return [x, z, a[2], a[3]]; };
    this.hot = HOT.map(ll); this.pedHot = PED_HOT.map(ll); this.ts = this.hot[0];
    this.U = { uCrT: { value: 0 }, uCrCam: { value: new THREE.Vector3() }, uCrReach: { value: this.L.reach } };
    this.mat = crowdMaterial(this.U);
    this.group = new THREE.Group(); this.group.name = 'crowd'; this.group.matrixAutoUpdate = false;
    this.near = crowdMesh(figure(true), this.mat, 512); this.far = crowdMesh(figure(false), this.mat, 2048);
    this.near.name = 'crowd.near'; this.far.name = 'crowd.far';
    this.group.add(this.near, this.far); world.group.add(this.group);
    this.furnKinds = [];
    if (this.L.furn) {
      this.furn = new THREE.Group(); this.furn.name = 'streetFurniture'; this.furn.matrixAutoUpdate = false;
      const fm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 }); fm.name = 'streetFurniture';
      for (const geo of [bench(), hydrant(), bin()]) { const m = new THREE.InstancedMesh(geo, fm, 256); m.count = 0; m.matrixAutoUpdate = false; m.frustumCulled = false; m.receiveShadow = true; m.castShadow = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.furn.add(m); this.furnKinds.push(m); }
      world.group.add(this.furn);
    }
    this.chunks = new Map(); // k -> { c, cells: Map(cellKey -> { x, z, y, p: Float32Array, f: [Float32Array x 3] }) | null }
    this.queue = []; this.gen = null; this.at = null; this.dirty = true; this.lastT = -1;
    world.layout.onChunk((c, on) => { if (on) { this.chunks.set(c.k, { c, cells: null }); } else { this.chunks.delete(c.k); this.dirty = true; } });
    for (const c of world.layout.active?.values?.() || []) this.chunks.set(c.k, { c, cells: null });
  }
  // people per metre of pavement at (x, z) (ped: on a footway)
  densAt(x, z, ped) {
    let d = ped ? PARK : BASE;
    for (const [hx, hz, r, v] of ped ? this.pedHot : this.hot) { const t = 1 - Math.hypot(x - hx, z - hz) / r; if (t > 0) d += v * t * t * (3 - 2 * t); }
    if (ped) { const [hx, hz, r, v] = this.ts; const t = 1 - Math.hypot(x - hx, z - hz) / r; if (t > 0) d += v * t; } // (Times Square's plazas are footways too)
    return d * this.L.dens;
  }
  // one chunk's people and furniture, by cell (a generator: yields between streets)
  *chunkGen(e) {
    const t0 = performance.now(); let worked = 0;
    const c = e.c, Lc = c.L, LY = this.w.layout, Lv = this.L, R = mulberry32((c.ix * 73856093) ^ (c.iz * 19349663) ^ 0x5eed);
    const x0 = Lc.x0, z0 = Lc.z0, x1 = x0 + Lc.size, z1 = z0 + Lc.size, cells = new Map();
    const cellOf = (x, z, y) => { const k = Math.floor(x / CELL) * 65536 + Math.floor(z / CELL); let q = cells.get(k); if (!q) cells.set(k, (q = { x: (Math.floor(x / CELL) + 0.5) * CELL, z: (Math.floor(z / CELL) + 0.5) * CELL, y, n: 0, p: [], f: [[], [], []] })); return q; };
    const J = Lc.net.junctions, jg = new Map(); for (const j of J) { const k = Math.floor(j.x / 50) * 65536 + Math.floor(j.z / 50); (jg.get(k) || jg.set(k, []).get(k)).push(j); }
    const nearJ = (x, z, pad) => { const i = Math.floor(x / 50), k = Math.floor(z / 50); for (let a = i - 1; a <= i + 1; a++) for (let b = k - 1; b <= k + 1; b++) for (const j of jg.get(a * 65536 + b) || []) if (Math.hypot(x - j.x, z - j.z) < j.r + pad) return true; return false; };
    const WALK = new Set([KIND.pave, KIND.pavers]), PED = new Set([KIND.pave, KIND.pavers, KIND.verge, KIND.gravel, KIND.alley, KIND.kerb, KIND.tarmac]);
    // the carriageways (not decks or tubes): a footway or plaza point on one is in the road (a crossing): no one stands there
    const rg = new Map(); Lc.net.runs.forEach((r) => { if (r.off || !['highway', 'main', 'street', 'service'].includes(r.kind)) return; const P = r.pts; for (let i = 0; i + 3 < P.length; i += 2) { const k = Math.floor((P[i] + P[i + 2]) / 100) * 65536 + Math.floor((P[i + 1] + P[i + 3]) / 100); (rg.get(k) || rg.set(k, []).get(k)).push(P[i], P[i + 1], P[i + 2], P[i + 3], r.hw); } });
    const okAt = (x, z, ped) => { const k = LY.kindAt(x, z); return ped ? PED.has(k) && !inRoad(x, z) : WALK.has(k); };
    const inRoad = (x, z) => { const i = Math.floor(x / 50), k = Math.floor(z / 50); for (let a = i - 2; a <= i + 2; a++) for (let b = k - 2; b <= k + 2; b++) { const L = rg.get(a * 65536 + b); if (L) for (let q = 0; q < L.length; q += 5) { const ax = L[q], az = L[q + 1], ex = L[q + 2] - ax, ez = L[q + 3] - az, l = ex * ex + ez * ez, t = l ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l)) : 0; if (Math.hypot(ax + ex * t - x, az + ez * t - z) < L[q + 4] + 0.4) return true; } } return false; };
    const pick = (A) => A[Math.floor(R() * A.length)];
    const person = (ax, ay, az, len, dx, dz, rise, speed, at, sit, yaw) => {
      const q = cellOf(ax + dx * len * 0.5, az + dz * len * 0.5, ay);
      const h = R() < 0.06 ? 1.1 + R() * 0.3 : 1.55 + R() * 0.32; // (a few children)
      q.p.push(ax, ay, az, len, dx, dz, rise, speed, at, sit, h, yaw, pack(pick(SHIRTS)), pack(pick(PANTS)), pack(pick(SKIN)), pack(pick(HAIR))); q.n++;
    };
    const furn = (kind, x, y, z, yaw) => { const q = cellOf(x, z, y); q.f[kind].push(x, y, z, yaw); };
    // a stretch of walkable line: stations [x, y, z, ok, why] -> straight pieces (turn < 20°, ≤ 90 m, heights linear within 0.12 m)
    const pieces = (S, cb) => {
      let i = 0;
      while (i < S.length) {
        if (!S[i].ok) { i++; continue; }
        let j = i; while (j + 1 < S.length && S[j + 1].ok) {
          const a = S[i], b = S[j + 1], L = Math.hypot(b.x - a.x, b.z - a.z); if (L > 90) break;
          const d0x = S[i + 1].x - a.x, d0z = S[i + 1].z - a.z, l0 = Math.hypot(d0x, d0z) || 1, cos = ((b.x - a.x) * d0x + (b.z - a.z) * d0z) / (l0 * (L || 1)); if (j > i && cos < 0.94) break;
          let lin = true; for (let k = i + 1; k <= j; k++) { const t = Math.hypot(S[k].x - a.x, S[k].z - a.z) / (L || 1); if (Math.abs(a.y + (b.y - a.y) * t - S[k].y) > 0.12) { lin = false; break; } } if (!lin) break;
          j++;
        }
        if (j > i) cb(S[i], S[j], S[i - 1]?.why === 'j', S[j + 1]?.why === 'j');
        i = j === i ? i + 1 : j;
      }
    };
    for (const r of Lc.net.runs) {
      if (r.off === 'tube' || r.off === 'rails' || r.kind === 'rail' || r.kind === 'highway') continue;
      const ped = r.kind === 'ped' || r.kind === 'track', deck = r.off === 'deck'; // (New York's park paths are its 'track' ways)
      if (!ped && !(r.pave > 0.8)) continue;
      const P = r.pts, H = r.h, n = P.length / 2;
      if (n < 2) continue;
      for (const side of ped ? [0] : [-1, 1]) {
        const off = ped ? 0 : r.hw + r.pave * 0.5, S = [];
        for (let i = 0; i < n; i++) {
          const ia = Math.max(0, i - 1), ib = Math.min(n - 1, i + 1), dx = P[ib * 2] - P[ia * 2], dz = P[ib * 2 + 1] - P[ia * 2 + 1], l = Math.hypot(dx, dz) || 1;
          const x = P[i * 2] - (dz / l) * off * side, z = P[i * 2 + 1] + (dx / l) * off * side;
          let ok = true, why = null, y = deck ? H[i] + 0.05 : NaN;
          if (nearJ(x, z, ped ? 0.5 : 1.5)) { ok = false; why = 'j'; }
          else if (!deck) { const k = LY.kindAt(x, z); if (!(ped ? PED : WALK).has(k) || (ped && inRoad(x, z))) ok = false; else y = LY.heightAt(x, z); if (!(y === y)) ok = false; }
          if (ok && i && !deck) { const q = S[i - 1], L = Math.hypot(x - q.x, z - q.z); for (let t = 2; t < L; t += 2) if (!okAt(q.x + (x - q.x) * t / L, q.z + (z - q.z) * t / L, ped)) { ok = false; why = 'j'; break; } } // (every 2 m between: not across a street's carriageway)
          S.push({ x, y, z, ok, why }); if (++worked > 24) { worked = 0; yield; } // (a slice's worth: ~12 surface lookups a station)
        }
        pieces(S, (a, b, ja, jb) => {
          const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2; if (mx < x0 || mx >= x1 || mz < z0 || mz >= z1) return; // (each piece in the chunk holding its middle)
          const len = Math.hypot(b.x - a.x, b.z - a.z); if (len < 3) return;
          const ux = (b.x - a.x) / len, uz = (b.z - a.z) / len, nx = -uz * (side || 1), nz = ux * (side || 1); // (n: away from the street's middle)
          const width = ped ? Math.max(0.6, r.hw * 1.6) : r.pave * 0.55, rise = b.y - a.y;
          const want = len * this.densAt(mx, mz, ped), cnt = Math.floor(want + R());
          for (let k = 0; k < cnt; k++) {
            const o = (R() - 0.5) * width, ax = a.x + nx * o, az = a.z + nz * o;
            const walk = Lv.walk && R() < 0.85, sp = walk ? 1.05 + R() * 0.55 : 0;
            person(ax, a.y, az, len, ux, uz, rise, sp, R() * (walk ? 2 * len : len), 0, Math.atan2(ux, uz) + (R() < 0.5 ? Math.PI : 0) + (R() - 0.5) * 1.4);
          }
          // waiting at the crossings: at a piece's end by a junction, facing the road across
          if (Lv.cross && !ped) for (const [end, abuts, sg] of [[a, ja, -1], [b, jb, 1]]) {
            if (!abuts) continue; const m = Math.floor(this.densAt(end.x, end.z, false) * 14 + R());
            for (let k = 0; k < Math.min(m, 6); k++) { const along = 0.6 + R() * 1.6, o = (R() - 0.6) * width; person(end.x - ux * sg * along + nx * o, end.y, end.z - uz * sg * along + nz * o, 0.01, ux, uz, 0, 0, 0, 0, Math.atan2(ux * sg, uz * sg) + (R() - 0.5) * 0.5); }
          }
          // furniture: a hydrant now and then by the kerb, a bin at the corner; benches along the wider park paths (sat on, Ultra)
          if (Lv.furn && !ped && !deck) {
            const kx = -nx * (r.pave * 0.5 - 0.45), kz = -nz * (r.pave * 0.5 - 0.45);
            if (R() < len / 110) { const t = R(); furn(1, a.x + (b.x - a.x) * t + kx, a.y + rise * t, a.z + (b.z - a.z) * t + kz, R() * 6.28); }
            for (const [end, abuts, sg] of [[a, ja, -1], [b, jb, 1]]) if (abuts && R() < 0.5) furn(2, end.x - ux * sg * 1.2 + kx * 0.8, end.y, end.z - uz * sg * 1.2 + kz * 0.8, 0);
            if (Lv.furn >= 2 && r.pave >= 4.5) for (let t = 0.2; t < len - 4; t += 25 + R() * 20) if (R() < 0.4) { const f = t / len; furn(0, a.x + ux * t - nx * (r.pave * 0.5 - 0.9), a.y + rise * f, a.z + uz * t - nz * (r.pave * 0.5 - 0.9), Math.atan2(nx, nz)); }
          }
          if (Lv.furn && ped && !deck && r.hw >= 1.4) for (const s of [-1, 1]) for (let t = 2 + R() * 4; t < len - 1; t += 5 + R() * 6) {
            if (R() < (r.hw >= 2.5 ? 0.3 : 0.75)) continue; const f = t / len, o = r.hw + 0.45, x = a.x + ux * t + (-uz) * o * s, z = a.z + uz * t + ux * o * s, y = a.y + rise * f, yaw = Math.atan2(uz * s, -ux * s);
            furn(0, x, y, z, yaw);
            if (Lv.sit && R() < Math.min(0.7, 0.25 + this.densAt(x, z, true) * 3)) person(x + Math.sin(yaw) * 0.02, y, z + Math.cos(yaw) * 0.02, 0.01, ux, uz, 0, 0, 0, 1, yaw);
          }
        });
        yield;
      }
    }
    // plazas (Times Square's, Herald Square's...): people milling about, short straight walks
    for (const A of Lc.areas) {
      if (A.surf !== 1 || A.ring.length < 3) continue;
      const ring = A.ring.map(([x, z]) => [x / 100, z / 100]); let area = 0, bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity, cx = 0, cz = 0;
      for (let i = 0; i < ring.length; i++) { const [xa, za] = ring[i], [xb, zb] = ring[(i + 1) % ring.length]; area += xa * zb - xb * za; bx0 = Math.min(bx0, xa); bx1 = Math.max(bx1, xa); bz0 = Math.min(bz0, za); bz1 = Math.max(bz1, za); cx += xa; cz += za; }
      area = Math.abs(area) / 2; cx /= ring.length; cz /= ring.length; if (cx < x0 || cx >= x1 || cz < z0 || cz >= z1) continue;
      const inside = (x, z) => { let s = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) s = !s; } return s; };
      const want = area * (PLAZA + this.densAt(cx, cz, true) * 0.06) * this.L.dens, cnt = Math.min(4000, Math.floor(want + R()));
      for (let k = 0, tries = 0; k < cnt && tries < cnt * 6; tries++) {
        const x = bx0 + R() * (bx1 - bx0), z = bz0 + R() * (bz1 - bz0); if (!inside(x, z) || !PED.has(LY.kindAt(x, z)) || inRoad(x, z)) continue;
        const y = LY.heightAt(x, z); if (!(y === y)) continue;
        const a = R() * 6.28, ux = Math.sin(a), uz = Math.cos(a), walk = Lv.walk && R() < 0.6; let len = walk ? 5 + R() * 20 : 0.01;
        if (walk) { const clear = (L) => { if (!inside(x + ux * L, z + uz * L)) return false; for (let t = 2; t <= L; t += 2) if (!okAt(x + ux * t, z + uz * t, true)) return false; return true; }; while (len > 4 && !clear(len)) len *= 0.6; if (len <= 4) len = 0.01; }
        const y1 = len > 1 ? LY.heightAt(x + ux * len, z + uz * len) : y;
        person(x, y, z, len, ux, uz, y1 === y1 ? y1 - y : 0, len > 1 ? 1 + R() * 0.5 : 0, R() * 2 * len, 0, R() * 6.28); k++;
        if (k % 40 === 0) yield;
      }
    }
    const out = new Map(); let np = 0, nf = 0;
    let nc = 0; for (const [k, q] of cells) { out.set(k, { x: q.x, z: q.z, y: q.y, p: Float32Array.from(q.p), f: q.f.map((a) => (a.length ? furnMatrices(a) : null)) }); np += q.p.length / F; nf += q.f.reduce((s, a) => s + a.length / 4, 0); if (++nc % 16 === 0) yield; }
    e.cells = out; this.stats.people += np; this.stats.furn += nf; this.stats.chunks++; this.dirty = true;
    e.ms = performance.now() - t0;
  }
  update(cam) {
    if (!this.on) return;
    const t0 = performance.now(), cp = cam.position, Lv = this.L;
    this.U.uCrT.value = this.w.t % 4096; this.U.uCrCam.value.copy(cp);
    // how high over the street: past the reach nothing is drawn or worked out
    const gy = this.w.layout.heightAt(cp.x, cp.z), up = gy === gy ? cp.y - gy : 0;
    const want = (e) => { const c = e.c, dx = Math.max(Math.abs(cp.x - (c.L.x0 + c.L.size / 2)) - c.L.size / 2, 0), dz = Math.max(Math.abs(cp.z - (c.L.z0 + c.L.size / 2)) - c.L.size / 2, 0); return Math.hypot(dx, dz, up) < Lv.reach + 60; };
    if (!this.gen) for (const e of this.chunks.values()) if (!e.cells && want(e)) { this.gen = this.chunkGen(e); this.genE = e; break; }
    if (this.gen) { const tg = performance.now(); let r; do r = this.gen.next(); while (!r.done && (STEP.on || performance.now() - tg < GEN_MS)); this.stats.genMax = Math.max(this.stats.genMax, performance.now() - tg); if (r.done) { this.gen = null; if (!this.chunks.has(this.genE.c.k)) this.dirty = true; } }
    const moved = !this.at || this.at.distanceTo(cp) > 8;
    if ((moved || this.dirty) && (STEP.on || this.w.t - this.lastT > 0.2 || this.dirty)) this.gather(cp);
    this.stats.ms = performance.now() - t0; sub('crowd', this.stats.ms); // (a long frame's share: diag.js)
  }
  // the people (and furniture) within reach into the meshes: near cells' into the detailed one, the rest the far one
  gather(cp) {
    const t0 = performance.now(), Lv = this.L, R2 = CELL * 0.71; let nn = 0, nf = 0;
    const lists = { near: [], far: [] }, fl = [[], [], []];
    for (const e of this.chunks.values()) if (e.cells) for (const q of e.cells.values()) {
      const d = Math.max(0, Math.hypot(q.x - cp.x, q.y - cp.y, q.z - cp.z) - R2);
      if (d > Lv.reach) continue;
      if (q.p.length) { if (d < Lv.near) { lists.near.push(q.p); nn += q.p.length / F; } else { lists.far.push(q.p); nf += q.p.length / F; } }
      if (d < Lv.furnR) for (let k = 0; k < 3; k++) if (q.f[k]) fl[k].push(q.f[k]);
    }
    for (const [m, L, n] of [[this.near, lists.near, nn], [this.far, lists.far, nf]]) {
      if (n > m.userData.cap) setCap(m, Math.ceil(n * 1.3));
      const ib = m.userData.ib, A = ib.array; let o = 0; for (const p of L) { A.set(p, o); o += p.length; }
      ib.clearUpdateRanges(); ib.addUpdateRange(0, o); ib.needsUpdate = true; m.geometry.instanceCount = n;
      m.geometry.boundingSphere.set(cp, Lv.reach + 10); m.visible = n > 0;
    }
    this.furnKinds.forEach((m, k) => {
      const n = fl[k].reduce((s, a) => s + a.length / 16, 0);
      if (n > m.instanceMatrix.count) { const g = m.geometry, mat = m.material, cap = Math.ceil(n * 1.3), nm = new THREE.InstancedMesh(g, mat, cap); nm.matrixAutoUpdate = false; nm.frustumCulled = false; nm.receiveShadow = true; nm.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.furn.remove(m); this.furn.add(nm); m.dispose?.(); this.furnKinds[k] = m = nm; }
      const A = m.instanceMatrix.array; let o = 0; for (const a of fl[k]) { A.set(a, o); o += a.length; }
      m.count = n; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, o); m.instanceMatrix.needsUpdate = true; m.visible = n > 0;
    });
    this.at = (this.at || new THREE.Vector3()).copy(cp); this.lastT = this.w.t; this.dirty = false;
    const S = this.stats; S.near = nn; S.far = nf; S.furnDrawn = this.furnKinds.reduce((s, m) => s + m.count, 0); S.gathers++; S.gatherMax = Math.max(S.gatherMax, performance.now() - t0);
  }
}
// furniture [x, y, z, yaw ...] -> instance matrices
function furnMatrices(a) {
  const out = new Float32Array((a.length / 4) * 16), m = new THREE.Matrix4();
  for (let i = 0, o = 0; i < a.length; i += 4, o += 16) { m.makeRotationY(a[i + 3]); m.setPosition(a[i], a[i + 1], a[i + 2]); m.toArray(out, o); }
  return out;
}
