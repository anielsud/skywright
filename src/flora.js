// Vegetation, rocks and ground cover.
//  - Trees are built from alpha-tested cards textured with a photographic foliage atlas (assets/flora/foliage_*.webp,
//    assembled offline by tools/flora/build_atlas.py from CC0 Poly Haven leaf / twig / grass scans): spruce sprays,
//    leaf clusters, palm fronds, bark. Several variants and age classes per species, colour-varied per instance.
//  - Foliage shading: crown ambient occlusion baked into vertex colours (dark inside / underneath), light transmitted
//    through backlit leaves, trunk sway plus branch-tip flutter in the wind.
//  - Placement is streamed in 275 m cells around the camera from a deterministic candidate sequence:
//    cells near the camera evaluate all candidates (dense forest), far cells only the first few (a sparse
//    subset of the same trees), so nothing pops when a cell goes dense. Works on the endless outer tiles too.
//    Forest structure: clumps and clearings, smaller trees and shrubs at the edges, species zoned by altitude,
//    riparian trees along water, hedgerows around fields, lone field trees, palms along beaches, fallen logs.
//  - The cells and what is drawn of them are kept in compiled code (kern/grove.h through groveK.js), the plants in them made there too
//    (kern/woods.h through woodsK.js; the stream workers make most). This file has the plants' models, says how far each quality's trees go, and
//    hands out the cells to make. Drawn by gfx/layers/flora.js: the models near the camera, then octahedral impostors (every variant pictured
//    from up to 64 directions over the hemisphere, colour and normals, blended between the nearest views and lit like the models).
//  - Ground cover: photo grass tufts, flowers, ferns under the trees / desert scrub in a ring around the camera.
// All generation is time-sliced (a few ms per frame) so streaming never hitches, even on a tablet.
//
// API for other systems (e.g. real-world land use):
//   flora.setForestMask(fn, bare?)  fn(x, z) -> 0..1 forest density (null: back to the built-in noise / world.forestAt);
//                            bare(x, z) -> true where nothing at all grows (a city's pavements)
//   flora.addTrees(list)     [{ x, z, kind?: 'conifer'|'broadleaf'|'palm'|'shrub'|..., scale? }] extra trees
//   flora.clearTrees()       remove everything added with addTrees
import * as THREE from 'three';
import { Place } from './place.js';
import { STEP, slice } from './stepClock.js';
import { grant, spent } from './frameBudget.js';
import { mulberry32, smoothstep } from './noise.js';
import { CELL, OPEN_C, WoodsK, woodsOf, sift, siftTufts } from './woodsK.js';
import { GroveK, LawnK, MOST } from './groveK.js';
import { WorldK } from './worldK.js';
import { AT, REG, UV, biome } from './floraBiome.js';
import { KEEP_PARTS } from './airportGround.js';
import { Lanes } from './pool.js';
import { floraWorker } from './floraWork.js';
import { isShared, shareable, canShare } from './ground.js';
import { FarCanopy, loadCanopy } from './farCanopy.js';
import { loadStreetTrees, cellTrees } from './streetTrees.js';

const V3 = THREE.Vector3;
const CANOPY_R = 2700; // (m) Low: the far canopy (farCanopy.js) takes over from the trees here, just past the dense ring (2.5 km): past it a cell has only 40 of 450 trees and the forest read as bare ground (#513)
// (was 1.5 km with the dense ring at 1.3 km: from 400-700 m up, the usual cruise, nearly all the ground in view is past
// 1.5 km, so the trees seemed to arrive only once the plane was nearly over them while the buildings stood to the
// horizon; streaming wasn't late, the ring was short. At 2.5 km, over Central Park from 650 m: 18.7k -> 41.4k trees, 14.2k
// -> 25.7k impostors drawn; flying at Mac 4x with a tablet-speed worker the 2.5 km ring is dense ~12 s after arriving)
// (m) a city's street trees (streetTrees.js) reach this far whatever the tier: past the trees' own reach (Low: CANOPY_R) cells
// with only them (genCellData cell.only), to cover the detailed ground's edge (layout fine 0.9 km, loaded 2.5 km) and
// the far canopy (it has the parks and woods, not the streets)
const STREET_R = 2500;
// the share of a cell's street trees in its far (sparse) layer, as its own trees have T.base of T.cand: all of them in a
// dense cell (nearer than T.dense), a third farther (a random third: the bake shuffles each cell's)
const STREET_FAR = 1 / 3;
const LEAN_SP = new Set(['pine']); // (species with a lean far-ring form from Medium up: SPECIES[sp](r, { lean }))

// cand: candidates per dense cell, base: per far cell, dense / far: radii (m), lo: model -> impostor distance,
// models: most full models at once (lo shrinks to it: kern/grove.h reach),
// near: the detailed (and, with shadows, shadow-casting) model's radius (Low: 0, every model drawn plain in one draw a
// variant, no shadows to cast; Medium+ the near trees have twigs and layered crowns, SPECIES q), budget: ms per frame, oct: impostor views per axis, cs: px per view
const TIER = {
  low: { cand: OPEN_C, base: 40, dense: 2500, far: 12000, lo: 150, near: 0, budget: 2, oct: 4, cs: 64, atlas: 1024 },
  medium: { cand: 1000, base: 60, dense: 2000, far: 13000, lo: 170, near: 50, budget: 3, oct: 6, cs: 48, atlas: 1024 },
  high: { cand: 2000, base: 150, dense: 3200, far: 16000, lo: 500, models: 5000, near: 160, budget: 5, oct: 8, cs: 80, atlas: 2048 },
  ultra: { cand: 2800, base: 240, dense: 4200, far: 19000, lo: 700, models: 9000, near: 220, budget: 7, oct: 8, cs: 112, atlas: 2048 },
};
const GRASS = { low: null, medium: { R: 45, per: 1 / 1.2, cap: 9000, agl: 120 }, high: { R: 110, per: 1 / 0.55, cap: 110000, agl: 200 }, ultra: { R: 150, per: 1 / 0.4, cap: 240000, agl: 260 } };

// ---------------------------------------------------------------- photographic foliage atlas
const ATLASES = {};
function foliageAtlas(size) {
  if (ATLASES[size]) return ATLASES[size];
  const tex = new THREE.Texture();
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 8;
  const A = (ATLASES[size] = { tex, ready: false });
  if (typeof Image === 'undefined') return A;
  const img = new Image(); img.decoding = 'async';
  /* (unpacked away from the page, its leaves' clear edges as they are: handed over as an image it was unpacked again, on the page, at its upload) */
  const have = (im) => { tex.image = im; tex.needsUpdate = true; A.ready = true; };
  img.onload = () => { if (typeof createImageBitmap !== 'function') have(img); else createImageBitmap(img, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).then(have, () => have(img)); };
  img.onerror = () => { tex.image = fallbackAtlas(); tex.needsUpdate = true; A.ready = true; };
  img.src = new URL(`../assets/flora/foliage_${size}.webp`, import.meta.url).href;
  return A;
}
// started by main.js while the hangar is being built, so the picture is decoded long before the first flight starts
// (not at import: it would share the connection with the game's code and hold up the start)
export const preloadFoliage = () => foliageAtlas(typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 1024 : 2048);
// if the atlas can't be loaded (offline before it was ever cached): blotchy silhouettes, so trees still read as trees
function fallbackAtlas() {
  const S = 512, k = S / AT, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d'), r = mulberry32(7);
  for (const [name, [x, y, w, h]] of Object.entries(REG)) {
    const bark = name.includes('bark'), col = name === 'white' ? '#fff' : name === 'birchbark' ? '#ddd8cc' : bark ? '#5a4a3c' : '#4d6b2e';
    g.fillStyle = col;
    if (bark || name === 'white') { g.fillRect(x * k, y * k, w * k, h * k); continue; }
    for (let i = 0; i < 60; i++) { g.beginPath(); g.arc((x + w * (0.15 + r() * 0.7)) * k, (y + h * (0.2 + r() * 0.6)) * k, Math.min(w, h) * k * (0.04 + r() * 0.06), 0, 7); g.fill(); }
  }
  return cv;
}

// ---------------------------------------------------------------- geometry building
class GB {
  constructor() { this.p = []; this.n = []; this.t = []; this.c = []; this.w = []; this.i = []; }
  v(p, n, u, v, c, w = 0) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.t.push(u, v); this.c.push(c.r, c.g, c.b); this.w.push(w); return this.p.length / 3 - 1; }
  // a three.js geometry, vertex coloured; uv: a REG name to map its own uvs into (bark), or the solid white texel
  geo(g, colFn, uv = null, vRep = 1, wind = 0) {
    const base = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, c = new THREE.Color();
    for (let k = 0; k < P.count; k++) {
      this.p.push(P.getX(k), P.getY(k), P.getZ(k)); this.n.push(N.getX(k), N.getY(k), N.getZ(k));
      if (uv && T) { const R = UV[uv]; this.t.push(R[0] + (R[2] - R[0]) * T.getX(k), R[1] + (R[3] - R[1]) * ((T.getY(k) * vRep) % 1.0001)); } else this.t.push(UV.whiteP[0], UV.whiteP[1]);
      colFn(c, P.getX(k), P.getY(k), P.getZ(k)); this.c.push(c.r, c.g, c.b); this.w.push(wind);
    }
    if (g.index) for (const k of g.index.array) this.i.push(base + k); else for (let k = 0; k < P.count; k++) this.i.push(base + k);
  }
  // a strip card along a spine: u runs along the spine, v across (left -> right)
  card(pts, side, widths, uv, colFn, nrmFn, windFn) {
    const c = new THREE.Color(), q = new V3(); let prev = null;
    pts.forEach((p, k) => {
      const t = k / (pts.length - 1), u = uv[0] + (uv[2] - uv[0]) * t, w = widths[k] / 2, wd = windFn ? windFn(t) : t;
      const L = q.copy(p).addScaledVector(side, -w), a = this.v(L, nrmFn(L), u, uv[1], colFn(c, L, t), wd);
      const R = q.copy(p).addScaledVector(side, w), b = this.v(R, nrmFn(R), u, uv[3], colFn(c, R, t), wd);
      if (prev) this.i.push(prev[0], a, prev[1], prev[1], a, b);
      prev = [a, b];
    });
  }
  // a free quad centred at p with axes ax/ay (half extents included)
  quad(p, ax, ay, uv, col, nrmFn, wind = 0.5) { // -ay edge maps to the bottom of the atlas region
    const q = new V3();
    const k = [[-1, -1, uv[0], uv[3]], [1, -1, uv[2], uv[3]], [1, 1, uv[2], uv[1]], [-1, 1, uv[0], uv[1]]]
      .map(([sx, sy, u, v]) => { q.copy(p).addScaledVector(ax, sx).addScaledVector(ay, sy); return this.v(q, nrmFn(q), u, v, col, wind * (0.6 + 0.4 * (sy + 1) / 2)); });
    this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('wind', new THREE.Float32BufferAttribute(this.w, 1));
    g.setIndex(this.i); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
  }
}
function limb(a, b, r0, r1, seg = 5) {
  const len = a.distanceTo(b), g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), new V3().subVectors(b, a).normalize())); g.translate(a.x, a.y, a.z); return g;
}
const randUnit = (r, v = new V3()) => { const z = r() * 2 - 1, a = r() * Math.PI * 2, s = Math.sqrt(1 - z * z); return v.set(s * Math.cos(a), z, s * Math.sin(a)); };
const perp = (n) => { const a = Math.abs(n.y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0); return new V3().crossVectors(n, a).normalize(); };
const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b);
const barkCol = (col) => (c, x, y) => c.copy(col).multiplyScalar(0.55 + 0.45 * Math.min(1, y / 3)); // darker at the root (soil, moss)
// a cluster of leaf cards facing every way (broadleaf crowns, junipers, shrubs). ao(p) -> 0..1 how exposed the spot is
function cluster(b, r, c0, s, n, uv, tint, ao, nrm, wind = 0.7, floor = -Infinity) {
  const col = new THREE.Color(), p = new V3(), nn = new V3();
  for (let q = 0; q < n; q++) {
    p.copy(c0).addScaledVector(randUnit(r), s * 0.45);
    randUnit(r, nn); nn.y = Math.abs(nn.y) * 0.7 + 0.25; nn.normalize();
    const ax = perp(nn), ay = new V3().crossVectors(nn, ax), sz = s * (0.6 + r() * 0.25), rot = r() * Math.PI;
    const ax2 = ax.clone().multiplyScalar(Math.cos(rot)).addScaledVector(ay, Math.sin(rot)).multiplyScalar(sz), ay2 = new V3().crossVectors(nn, ax2);
    p.y = Math.max(p.y, floor + Math.abs(ax2.y) + Math.abs(ay2.y)); // (a card's lowest corner no lower than floor: a street tree's clearance)
    col.copy(tint).multiplyScalar(0.18 + 0.95 * ao(p) * (0.9 + r() * 0.2));
    b.quad(p, ax2, ay2, uv, col, nrm, wind);
  }
}

// Age classes (biome groups' ages): height, crown width, trunk thickness, number of limbs, crown base; s: a sapling
const AGE = { s: { h: 0.32, w: 0.7, k: 0.45, n: 0.45, cb: 0.5 }, y: { h: 0.55, w: 0.78, k: 0.6, n: 0.7, cb: 0.8 }, m: { h: 1, w: 1, k: 1, n: 1, cb: 1 }, o: { h: 1.15, w: 1.1, k: 1.6, n: 1.25, cb: 0.9 } };
// crown outlines: half-width (share of the widest) at crown height t (0 the crown's base, 1 the top)
const ENV = {
  round: (t) => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * 0.9 + 0.1,
  egg: (t) => Math.sin(Math.PI * Math.min(1, Math.pow(t, 0.75))) * 0.92 + 0.08, // widest low down, a pointed top (pear)
  pyramid: (t) => Math.min(1, 0.65 + 1.4 * t) * Math.min(1, (1.04 - t) / 0.75), // widest a quarter of the way up (pin oak, linden)
  vase: (t) => Math.min(1, Math.sqrt(t) * Math.sqrt(Math.max(0, 1 - t ** 3)) / 0.72) * 0.9 + 0.1, // narrow at the fork, spreading (locust)
  umbrella: (t) => (t < 0.5 ? 0.62 + 0.76 * t : Math.sqrt(Math.max(0, 1 - ((t - 0.5) / 0.5) ** 2))) * 0.95 + 0.05, // flat-topped and wide (rain tree)
  cone: (t) => Math.max(0.04, 1 - t),
  rcone: (t) => Math.min(1, (1.02 - t) * 1.5) * Math.min(1, 0.55 + 2 * t), // a rounded cone (mature pine)
};
const plBark = (c, x, y, z) => { // London plane: flaking bark, cream and olive patches over grey-brown
  const m = Math.sin(x * 9.1 + y * 2.3) * Math.sin(z * 8.3 - y * 3.1) + 0.4 * Math.sin(y * 5.7 + x * 3);
  c.setRGB(0.62, 0.58, 0.48).lerp(lin(0.86, 0.84, 0.66), smoothstep(0.1, 0.5, m)).multiplyScalar(0.6 + 0.4 * Math.min(1, y / 3));
};
// Deciduous crowns per species, from reference photos (habit shots: crown width / height, crown base, branching):
// h + hv: mature height (m, to the crown's top: fitH; NYC street trees mostly 8-20 m, park giants 20-30 m), cb: crown base (share of the height), wr: crown half-width / height, env: outline,
// leader: a trunk through the crown (else a fork low in it), nl: main limbs, up: how far each limb climbs (crown
// share), droop: lower limbs bend down, nc: leaf clusters (Low), cs: cluster size, nq: cards a cluster
const FORMS = {
  plane: { h: 16, hv: 6, cb: 0.3, wr: 0.36, env: 'round', nl: 5, endLo: 0.4, endHi: 0.9, nc: 16, cs: 1.05, nq: 6, tint: [0.46, 0.52, 0.34], bark: plBark, tk: 1.2 },
  oak: { h: 15, hv: 6, cb: 0.12, wr: 0.3, env: 'pyramid', leader: true, nl: 9, up: 0.12, droop: 0.14, nc: 18, cs: 0.85, nq: 6, tint: [0.4, 0.47, 0.29] },
  maple: { h: 12, hv: 4, cb: 0.25, wr: 0.37, env: 'round', nl: 6, endLo: 0.35, endHi: 0.85, nc: 16, cs: 1.05, nq: 6, tint: [0.34, 0.42, 0.25] },
  linden: { h: 12, hv: 5, cb: 0.15, wr: 0.3, env: 'pyramid', leader: true, nl: 8, up: 0.2, nc: 18, cs: 0.9, nq: 6, tint: [0.42, 0.5, 0.3] },
  locust: { h: 12, hv: 5, cb: 0.32, wr: 0.4, env: 'vase', nl: 5, endLo: 0.55, endHi: 0.95, bow: 0.05, nc: 22, cs: 0.55, nq: 4, tint: [0.58, 0.64, 0.34], twig: 2 },
  pear: { h: 9, hv: 3, cb: 0.2, wr: 0.34, env: 'egg', nl: 7, endLo: 0.55, endHi: 1.0, steep: true, nc: 16, cs: 0.85, nq: 6, tint: [0.44, 0.55, 0.32] },
  beech: { h: 20, hv: 8, cb: 0.2, wr: 0.36, env: 'round', leader: true, nl: 8, up: 0.22, nc: 20, cs: 1.0, nq: 6, tint: [0.4, 0.48, 0.27], barkC: [0.82, 0.82, 0.8] },
  raintree: { h: 12, hv: 5, cb: 0.35, wr: 0.62, env: 'umbrella', nl: 6, endLo: 0.35, endHi: 0.75, bow: 0.06, nc: 22, cs: 0.95, nq: 6, tint: [0.42, 0.55, 0.36], uv: 'tropic' },
  almond: { h: 11, hv: 5, cb: 0.25, wr: 0.45, env: 'pyramid', leader: true, tiers: 4, nl: 16, nc: 20, cs: 0.8, nq: 5, tint: [0.44, 0.56, 0.34], uv: 'tropic' },
};
const seedOf = (r) => (r() * 4294967296) >>> 0;
// A tree's H is its height (m) to the top of its crown. The broadleaf builders hang their leaf clusters on the limbs'
// ends and the crown's shell, so the cards stood out past H by 10-37% (an old plane 28 m for an H of 23, an old beech
// 45 m for 33; NYC parks had 30-40 m trees beside 8-storey buildings, #600): the plain model's top is fitted to H, and
// the detailed and lean forms (the same tree) scaled with it, so every tier's tree is as tall. Conifers and palms were
// within 3% already; shrubs, rocks and logs keep their sizes.
const FIT_SP = new Set(['decid', 'broadleaf', 'pine', 'spruce', 'juniper', 'palm', 'pandanus', 'saguaro', 'dead']);
function fitH(sp, m0, ...ms) {
  if (!FIT_SP.has(sp) || m0.rock || !(m0.H > 0)) return 1;
  m0.geo.computeBoundingBox(); const top = m0.geo.boundingBox.max.y; if (!(top > m0.H * 1.03)) return 1;
  const f = m0.H / top;
  for (const m of new Set([m0, ...ms])) { m.geo.scale(f, f, f); m.R *= f; }
  return f;
}

const SPECIES = {
  // A deciduous tree of one of FORMS, at one of AGE, with detail q (0 Low .. 3 Ultra). The skeleton and the first leaf
  // clusters come from r and rd at every q, so a detailed model (Flora's near trees) is the same tree as the plain
  // one (farther, and the impostor's source) with more on it: twigs, an outer leaf layer and an inner one (rx)
  decid(r, o = {}, q = 0) {
    const F = FORMS[o.form || 'maple'], A = AGE[o.sapling ? 's' : o.age || 'm'], rd = mulberry32(seedOf(r)), rx = mulberry32(seedOf(r));
    // o.clear: a street tree's clearance (share of H): crown base and every leaf at least that high, as the city prunes
    // them (NYC: 14 ft over the roadway, 8 over the pavement; the forms' own crown bases, and leaf clusters hanging a few m
    // under them, had foliage on the road and oaks' even under it: cars drove through the crowns)
    const b = new GB(), H = (F.h + r() * F.hv) * A.h, clr = (o.clear || 0) * H, y0 = Math.max(H * F.cb * A.cb, clr), ch = H - y0, fl = clr || -Infinity, Rw = H * F.wr * A.w * (0.9 + r() * 0.2), env = ENV[F.env];
    const bark = F.bark || barkCol(lin(...(F.barkC || [0.55, 0.48, 0.42]))), trunkR = (H * 0.028 + 0.1) * A.k * (F.tk || 1), seg = q >= 2 ? 9 : 7;
    const at = (t, a, f) => { const w = env(Math.min(1, Math.max(0, t))) * Rw * f; return new V3(Math.cos(a) * w, y0 + t * ch, Math.sin(a) * w); };
    const lean = new V3((r() - 0.5) * H * 0.05, 0, (r() - 0.5) * H * 0.05), base = new V3();
    const topY = F.leader ? H * 0.88 : y0 + ch * 0.1, top = lean.clone().setY(topY);
    b.geo(limb(base, top, trunkR, F.leader ? trunkR * 0.2 : trunkR * 0.72, seg), bark, 'bark', F.leader ? 3 : 2);
    const nl = Math.max(2, Math.round(F.nl * A.n)), ends = [], limbs = [];
    for (let i = 0; i < nl; i++) {
      const a = (i / nl) * Math.PI * 2 * (F.tiers ? F.tiers : 1) + r() * 0.9;
      let ts, te;
      if (F.tiers) { const k = Math.floor(i * F.tiers / nl); ts = (k + 0.35) / F.tiers * 0.9; te = ts + 0.03; } // whorls of level limbs (Terminalia)
      else if (F.leader) { ts = 0.02 + (i / nl) * 0.72 + r() * 0.06; te = Math.min(0.97, ts + (F.up ?? 0.18) + (r() - 0.5) * 0.08 - (F.droop || 0) * (1 - smoothstep(0.1, 0.45, ts)) * 1.6); if (clr) te = Math.max(te, 0.04); }
      else { ts = 0.1; te = F.endLo + r() * (F.endHi - F.endLo); }
      const start = F.leader || F.tiers ? base.clone().lerp(top, (y0 + ts * ch) / topY) : top.clone();
      const end = at(te, a, (F.steep ? 0.55 : 0.75) + r() * 0.2), mid = start.clone().lerp(end, 0.5);
      mid.y += start.distanceTo(end) * (F.bow ?? 0.12) * (F.steep ? 0.4 : 1);
      if (F.tiers) mid.y = Math.max(start.y, end.y) + 0.1;
      const r0 = trunkR * (F.leader || F.tiers ? 0.42 : 0.62) * (1 - ts * 0.5);
      b.geo(limb(start, mid, r0, r0 * 0.68, 5), bark, 'bark', 1, 0.15); b.geo(limb(mid, end, r0 * 0.68, r0 * 0.25, 4), bark, 'bark', 1, 0.35);
      ends.push(end); limbs.push([mid, end, a, te, r0]);
    }
    if (F.leader) ends.push(lean.clone().setY(H * 0.93));
    // foliage: an ellipsoid's normals (the crown lit as one mass) and its ambient occlusion (dark inside and under)
    const cen = new V3(lean.x, y0 + ch * 0.5, lean.z), hy = ch * 0.5, tmp = new V3(), tint = lin(...F.tint), uv = UV[F.uv || 'broad'];
    const nrm = (p) => tmp.set((p.x - cen.x) / Rw, (p.y - cen.y) / hy + 0.45, (p.z - cen.z) / Rw).normalize();
    const ao = (p) => { const d = Math.hypot((p.x - cen.x) / Rw, (p.y - cen.y) / hy); return Math.min(1, 0.25 + 0.55 * Math.min(1, d) + 0.45 * Math.max(0, (p.y - cen.y) / hy + 0.3)); };
    const s0 = (Rw * 0.5 + ch * 0.12) * F.cs, nc = Math.max(4, Math.round(F.nc * Math.sqrt(A.n)));
    const shell = (R, f0, f1) => { const t = F.tiers ? (Math.floor(R() * F.tiers) + 0.4) / F.tiers * 0.92 : 0.06 + R() * 0.9; return at(t, R() * Math.PI * 2, f0 + R() * (f1 - f0)); };
    for (let k = 0; k < nc; k++) cluster(b, rd, k % 2 === 0 ? ends[(k >> 1) % ends.length] : shell(rd, 0.5, 0.92), s0 * (0.9 + rd() * 0.3), F.nq, uv, tint, ao, nrm, 0.7, fl);
    if (q > 0) {
      for (const [mid, end, a, te, r0] of limbs) for (let k = 0; k < (F.twig || 1) + (q >= 2 ? 1 : 0); k++) { // twigs off each limb, out to the crown's edge
        const p = mid.clone().lerp(end, 0.3 + rx() * 0.6), e = at(te + (rx() - 0.5) * 0.35, a + (rx() - 0.5) * 1.3, 0.85 + rx() * 0.15);
        b.geo(limb(p, p.clone().lerp(e, 0.6), r0 * 0.2, 0.015, 3), bark, 'bark', 1, 0.6);
      }
      for (let k = 0, n = Math.round(nc * 0.45 * q); k < n; k++) cluster(b, rx, shell(rx, 0.84, 1.02), s0 * 0.7, Math.max(3, F.nq - 2), uv, tint, ao, nrm, 0.7, fl); // the outer leaf layer
      for (let k = 0, n = Math.round(nc * 0.22 * q); k < n; k++) cluster(b, rx, shell(rx, 0.25, 0.6), s0 * 0.8, 3, uv, tint, ao, nrm, 0.7, fl); // and the inner one
    }
    return { geo: b.build(), H, R: Rw, sway: F.tiers ? 0.2 : 0.28, small: !!o.sapling };
  },
  // Ponderosa (Grand Canyon rims): a straight orange-plated bole, clear of branches for half its height when grown,
  // an open crown of level branches ending in clumps of long needles, a rounded top (flat when old). o.pinyon: the
  // small round pinyon pine, crowned to the ground, often on two or three stems. o.lean (the far ring from Medium up,
  // 190-380 m, where the near model is the detailed one): no branch limbs and two needle clumps a branch, not three
  pine(r, o = {}, q = 0) {
    const A = AGE[o.age || 'm'], pin = !!o.pinyon, rd = mulberry32(seedOf(r)), rx = mulberry32(seedOf(r)), b = new GB(), lb = o.lean ? new GB() : null;
    const H = (pin ? 4.5 + r() * 3 : 21 + r() * 12) * A.h, cb = pin ? 0.08 : ({ y: 0.18, m: 0.42, o: 0.55 }[o.age || 'm']) + r() * 0.08;
    const Rw = H * (pin ? 0.46 : o.age === 'y' ? 0.25 : 0.23) * A.w, y0 = H * cb, ch = H * 0.98 - y0;
    const env = pin ? ENV.round : o.age === 'y' ? ENV.cone : o.age === 'o' ? ENV.umbrella : ENV.rcone;
    const bark = barkCol(pin ? lin(0.52, 0.45, 0.4) : lin(0.82, 0.52, 0.36)), tint = lin(...(pin ? [0.4, 0.48, 0.34] : [0.5, 0.58, 0.36]));
    const stems = pin ? 1 + Math.floor(r() * 3) : 1, tops = [];
    for (let k = 0; k < stems; k++) {
      const a = r() * 6.28, top = new V3(stems > 1 ? Math.cos(a) * Rw * 0.3 : (r() - 0.5) * 0.6, pin ? H * 0.7 : H * 0.97, stems > 1 ? Math.sin(a) * Rw * 0.3 : (r() - 0.5) * 0.6);
      b.geo(limb(new V3(), top, (H * (pin ? 0.035 : 0.021) + 0.1) * A.k / Math.sqrt(stems), 0.05, q >= 2 ? 8 : 6), bark, 'bark', 3); tops.push(top);
    }
    const cen = new V3(0, y0 + ch * 0.5, 0), hy = ch * 0.5, tmp = new V3();
    const nrm = (p) => tmp.set(p.x / Rw, (p.y - cen.y) / hy + 0.5, p.z / Rw).normalize();
    const ao = (p) => Math.min(1, 0.3 + 0.5 * Math.min(1, Math.hypot(p.x / Rw, (p.y - cen.y) / hy)) + 0.35 * Math.max(0, (p.y - cen.y) / hy + 0.3));
    const nW = Math.max(3, Math.round((pin ? 6 : 8) * Math.sqrt(A.n))), ts = [];
    for (let w = 0; w < nW; w++) {
      const t = (w + 0.5) / nW, y = y0 + t * ch, nb = pin ? 5 : 3 + (r() < 0.5 ? 1 : 0);
      for (let k = 0; k < nb; k++) {
        const a = (k / nb) * 6.283 + w * 2.4 + r() * 0.7, L = Math.max(0.6, env(t) * Rw * (0.85 + r() * 0.3)), dir = new V3(Math.cos(a), 0, Math.sin(a));
        const st = tops[k % stems].clone().multiplyScalar(Math.min(1, y / tops[0].y)), end = st.clone().addScaledVector(dir, L); end.y = y + L * ((t - 0.45) * 0.45 + (r() - 0.5) * 0.15);
        if (!o.lean) b.geo(limb(st, end, 0.04 + 0.06 * (1 - t) * H / 25, 0.02, 3), bark, 'bark', 1, 0.3);
        const s = (pin ? 0.9 : 1.1) * A.w * (0.85 + rd() * 0.3);
        cluster(b, rd, end, s, pin ? 4 : 4, UV.pine, tint, ao, nrm, 0.5); // the needle clumps: at the tip, and along the branch
        cluster(b, rd, st.clone().lerp(end, 0.7).add(new V3(0, s * 0.3, 0)), s * 0.8, 3, UV.pine, tint, ao, nrm, 0.4);
        cluster(o.lean ? lb : b, rd, st.clone().lerp(end, 0.42), s * 0.7, 2, UV.pine, tint, ao, nrm, 0.4); // (o.lean: drawn into nothing, the same random draws)
        ts.push([st, end, s]);
      }
    }
    cluster(b, rd, tops[0].clone().setY(H * 0.97), (pin ? 1.0 : 1.4) * A.w, 4, UV.pine, tint, ao, nrm, 0.5); // the top
    if (q > 0) for (const [st, end, s] of ts) for (let k = 0; k < Math.min(q, 2); k++) cluster(b, rx, st.clone().lerp(end, 0.35 + rx() * 0.65).add(new V3((rx() - 0.5) * s, (rx() - 0.3) * s * 0.6, (rx() - 0.5) * s)), s * 0.6, 3, UV.pine, tint, ao, nrm, 0.5);
    return { geo: b.build(), H, R: Rw, sway: pin ? 0.12 : 0.18 };
  },
  // Pandanus (screw pine, Polynesian shores): a leaning trunk on stilt roots, forking into a few branches, each ending
  // in a spiral rosette of long strap leaves hanging at their tips
  pandanus(r, o = {}, q = 0) {
    const b = new GB(), H = 4.5 + r() * 3, rx = mulberry32(seedOf(r)), bark = barkCol(lin(0.62, 0.56, 0.46)), lean = new V3((r() - 0.5) * 1.6, 0, (r() - 0.5) * 1.6);
    const top = lean.clone().setY(H * 0.55);
    b.geo(limb(new V3(0, 0.8, 0), top, 0.17, 0.12, 7), bark, 'bark', 2);
    for (let k = 0; k < 5; k++) { const a = k * 1.26 + r() * 0.5; b.geo(limb(new V3(0, 0.9 + r() * 0.6, 0).addScaledVector(lean, 0.12), new V3(Math.cos(a) * (0.7 + r() * 0.5), -0.1, Math.sin(a) * (0.7 + r() * 0.5)), 0.05, 0.035, 4), bark, 'bark', 1); } // stilt roots
    const nB = 3 + Math.floor(r() * 3), tint = lin(0.5, 0.6, 0.36), col = new THREE.Color(), up = new V3(0, 1, 0);
    for (let i = 0; i < nB; i++) {
      const a = (i / nB) * 6.283 + r(), e = top.clone().add(new V3(Math.cos(a) * (0.6 + r() * 0.8), H * (0.14 + r() * 0.12), Math.sin(a) * (0.6 + r() * 0.8)));
      b.geo(limb(top, e, 0.1, 0.07, 5), bark, 'bark', 1, 0.3);
      const nL = 12 + (q >= 2 ? 6 : q ? 3 : 0);
      for (let k = 0; k < nL; k++) { // the rosette
        const R = k < 12 ? r : rx, az = k * 2.4 + R(), el = -0.2 + R() * 1.1, len = 1.9 + R() * 0.9, dir = new V3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
        const pts = [0, 0.5, 1].map((t) => e.clone().addScaledVector(dir, len * t).addScaledVector(up, -len * 0.55 * t * t));
        const side = new V3(-dir.z, 0, dir.x).normalize();
        b.card(pts, side, [0.2, 0.3, 0.08], UV.frond, (c, p, t) => c.copy(tint).multiplyScalar(0.55 + 0.45 * t), () => up, (t) => t * 0.8);
      }
    }
    return { geo: b.build(), H: H * 0.95, R: 3, sway: 0.3 };
  },
  // Norway spruce / fir: whorls of drooping branch sprays around a dark inner cone. o.young: dense small cone,
  // o.krumm: wind-stunted treeline shrub, o.larch: open crown of light-green pine sprays
  spruce(r, o = {}, q = 0) {
    const A = AGE[o.age || 'm'], rx = mulberry32(seedOf(r));
    const b = new GB(), H = ((o.h || 19) + r() * (o.hv ?? 11)) * A.h, Rm = H * (o.w || 0.2) * (0.85 + r() * 0.3) * A.w, base = H * (o.base ?? (0.04 + r() * 0.12)) * A.cb;
    const tint = lin(...(o.tint || [0.4, 0.46, 0.42])), cy = H * 0.4, tmp = new V3(), uvS = o.larch ? UV.pine : UV.spray;
    const nrm = (p) => tmp.set(p.x, (p.y - cy) * 0.3 + Rm * 0.5, p.z).normalize();
    b.geo(limb(new V3(), new V3(0, H * 0.97, 0), H * 0.017 + 0.12, 0.05, 7), barkCol(lin(0.62, 0.52, 0.46)), 'bark', 3);
    if (!o.larch) b.geo(new THREE.ConeGeometry(Rm * 0.55, H * 0.86 - base, 8, 1, true).translate(0, base + (H * 0.86 - base) / 2 + 0.5, 0), (c) => c.setRGB(0.05, 0.075, 0.045));
    const nW = (o.larch ? 10 : 13) + Math.floor(r() * 4);
    for (let w = 0; w < nW; w++) {
      const t = w / (nW - 1), y = base + 0.8 + (H * 0.95 - base - 0.8) * Math.pow(t, 0.95);
      // (a silver fir: level branches, its top flattened when old, the 'stork's nest')
      const L = Rm * Math.pow(1 - t, o.krumm ? 0.5 : 0.95) * (0.8 + r() * 0.4) * (o.fir && o.age === 'o' ? 1 - 0.55 * smoothstep(0.8, 1, t) : 1) + 0.7 * (o.fir && o.age === 'o' ? 1 + 1.5 * smoothstep(0.8, 1, t) : 1), nb = t > 0.85 ? 3 : (o.larch ? 5 : 7) + (r() < 0.5 ? 1 : 0);
      const droop = o.fir ? 0.03 + 0.12 * (1 - t) : (o.larch ? 0.05 : 0.12) + 0.35 * (1 - t);
      for (let k = 0; k < nb; k++) {
        const a = (k / nb) * Math.PI * 2 + w * 2.4 + r() * 0.6, dir = new V3(Math.cos(a), 0, Math.sin(a)), Lk = L * (0.8 + r() * 0.35);
        const p0 = dir.clone().multiplyScalar(0.15).setY(y), p1 = dir.clone().multiplyScalar(Lk * 0.5).setY(y + Lk * (0.05 - droop * 0.25)), p2 = dir.clone().multiplyScalar(Lk).setY(y - Lk * droop + Lk * 0.04);
        // alternate flat and steeply rolled (hanging) sprays, so the crown reads as solid from the side as well as from above
        const roll = (k % 2 ? (r() < 0.5 ? -1 : 1) * (0.9 + r() * 0.4) : (r() - 0.5) * 0.8), side = new V3(-dir.z, 0, dir.x).multiplyScalar(Math.cos(roll)).add(new V3(0, Math.sin(roll), 0));
        const wd = Lk * (o.larch ? 0.75 : 0.95);
        // crown AO: lower whorls and the inner part of each spray are shaded by the rest of the tree
        const ao = 0.4 + 0.6 * Math.pow(t, 0.7), tf = 0.85 + r() * 0.3;
        b.card([p0, p1, p2], side, [wd * 0.7, wd, wd * 0.8], uvS, (c, p, s) => c.copy(tint).multiplyScalar(tf * (0.32 + 0.68 * ao * (0.45 + 0.55 * s))), nrm, (s) => s * (0.4 + 0.6 * (1 - t)));
        // (detail: side sprays off each branch, the crown filled in between the whorls)
        for (let j = 0; j < (q >= 2 ? 2 : q); j++) {
          const u = 0.45 + rx() * 0.4, pa = p0.clone().lerp(p2, u), ang = a + (j ? 0.9 : -0.9), d2 = new V3(Math.cos(ang), 0, Math.sin(ang)), l2 = Lk * 0.38;
          const pb = pa.clone().addScaledVector(d2, l2).setY(pa.y - l2 * droop * 0.8), s2 = new V3(-d2.z, 0, d2.x);
          b.card([pa, pb], s2, [wd * 0.45, wd * 0.35], uvS, (c, p, s) => c.copy(tint).multiplyScalar(tf * (0.3 + 0.6 * ao * (0.5 + 0.5 * s))), nrm, (s) => (0.5 + 0.5 * s) * (0.4 + 0.6 * (1 - t)));
        }
      }
    }
    for (let k = 0; k < 2; k++) { // leader
      const a = k * Math.PI / 2, side = new V3(Math.cos(a), 0, Math.sin(a));
      b.card([new V3(0, H * 0.84, 0), new V3(0, H * 1.03, 0)], side, [H * 0.07, H * 0.05], uvS, (c) => c.copy(tint).multiplyScalar(1.05), nrm, () => 0.5);
    }
    return { geo: b.build(), H, R: Rm, sway: o.krumm ? 0.1 : 0.22, small: !!o.krumm };
  },
  // deciduous tree: trunk + limbs carrying leaf clusters; o.birch: slender white trunk, small light leaves
  broadleaf(r, o = {}) {
    const b = new GB(), H = (o.h || 12) + r() * (o.hv ?? 6), top = new V3((r() - 0.5), H * (o.birch ? 0.45 : 0.42), (r() - 0.5));
    const birch = !!o.birch, bark = birch ? barkCol(lin(1, 1, 1)) : barkCol(lin(0.55, 0.48, 0.42)), bUV = birch ? 'birchbark' : 'bark';
    b.geo(limb(new V3(), top, H * 0.035 + 0.15, H * 0.02, 7), bark, bUV, 2);
    const nb = 5 + Math.floor(r() * 3), ends = [];
    for (let i = 0; i < nb; i++) {
      const a = (i / nb) * Math.PI * 2 + r(), el = 0.45 + r() * 0.65, L = H * (0.27 + r() * 0.17) * (o.spread || 1);
      const start = top.clone().setY(top.y * (0.8 + r() * 0.2)), end = top.clone().add(new V3(Math.cos(a) * Math.cos(el) * L, Math.sin(el) * L, Math.sin(a) * Math.cos(el) * L));
      b.geo(limb(start, end, H * 0.02, H * 0.008, 5), bark, bUV, 1, 0.2); ends.push(end);
      // secondary branches spread the foliage through the whole crown volume
      const mid = start.clone().lerp(end, 0.55 + r() * 0.2), a2 = a + (r() - 0.5) * 1.6, L2 = L * 0.5;
      const e2 = mid.clone().add(new V3(Math.cos(a2) * L2, (0.1 + r() * 0.4) * L2, Math.sin(a2) * L2));
      b.geo(limb(mid, e2, H * 0.009, H * 0.004, 4), bark, bUV, 1, 0.4); ends.push(e2);
    }
    ends.push(top.clone().setY(H * 0.86), top.clone().add(new V3((r() - 0.5) * H * 0.3, H * 0.2, (r() - 0.5) * H * 0.3)));
    const cen = new V3(0, H * 0.66, 0), Rc = H * 0.36 * (o.spread || 1), tint = lin(...(o.tint || [0.48, 0.52, 0.36])), tmp = new V3();
    const nrm = (p) => tmp.subVectors(p, cen).setY((p.y - cen.y) + Rc * 0.45).normalize();
    const ao = (p) => Math.min(1, 0.25 + 0.55 * Math.min(1, tmp.subVectors(p, cen).length() / Rc) + 0.45 * Math.max(0, (p.y - cen.y) / Rc + 0.3));
    const uv = o.uv || (birch ? UV.birch : UV.broad);
    for (const c0 of ends) { const s = H * (0.22 + r() * 0.08) * (birch ? 0.8 : 1); cluster(b, r, c0, s * 1.5, birch ? 5 : 6, uv, tint, ao, nrm); }
    return { geo: b.build(), H, R: Rc, sway: birch ? 0.35 : 0.28 };
  },
  juniper(r, o = {}, q = 0) { // small gnarled desert conifer: short twisted stems, blue-green spray clumps
    const rx = mulberry32(seedOf(r)), b = new GB(), H = (o.h || 3) + r() * 4, tint = lin(...(o.tint || [0.62, 0.66, 0.6])), cen = new V3(0, H * 0.55, 0), Rc = H * 0.45, tmp = new V3();
    const nrm = (p) => tmp.subVectors(p, cen).setY(p.y - cen.y + Rc * 0.5).normalize();
    const ao = (p) => Math.min(1, 0.3 + 0.6 * Math.min(1, tmp.subVectors(p, cen).length() / Rc) + 0.3 * Math.max(0, (p.y - cen.y) / Rc));
    for (let k = 0; k < 2; k++) b.geo(limb(new V3(), new V3((r() - 0.5) * H * 0.4, H * 0.5, (r() - 0.5) * H * 0.4), 0.18, 0.08, 5), barkCol(lin(0.6, 0.5, 0.42)), 'bark', 1);
    const n = 6 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) { const c0 = randUnit(r).multiply(new V3(Rc * 0.7, Rc * 0.55, Rc * 0.7)).add(cen); cluster(b, r, c0, H * 0.38, 4, UV.juniper, tint, ao, nrm, 0.4); }
    for (let k = 0; k < q * 3; k++) { const c0 = randUnit(rx).multiply(new V3(Rc * 0.85, Rc * 0.65, Rc * 0.85)).add(cen); cluster(b, rx, c0, H * 0.26, 3, UV.juniper, tint, ao, nrm, 0.4); }
    return { geo: b.build(), H, R: Rc, sway: 0.12 };
  },
  palm(r, o = {}, q = 0) {
    // ringed trunk (leaf scars every ~35 cm, a flared base, slightly curved), 18 drooping fronds with a darker rachis,
    // frond boots and a coconut cluster where they meet
    const b = new GB(), H = 8 + r() * 9, bend = (r() - 0.5) * 4, segs = Math.round(H / 0.36);
    let prev = new V3();
    const trunkCol = (c, x, y) => c.setRGB(0.92, 0.85, 0.74).multiplyScalar(0.72 + 0.22 * Math.sin(y * 5.3) ** 2 + 0.12 * Math.min(1, y / 2));
    for (let k = 1; k <= segs; k++) {
      const t = k / segs, p = new V3(bend * t * t, H * t, bend * 0.3 * t * t), rad = 0.3 - 0.09 * t + 0.18 * Math.max(0, 1 - t * 9) ** 2;
      b.geo(limb(prev, p, rad + 0.025, rad - 0.01, 10), trunkCol, 'bark', 1, t * 0.3); prev = p; // each segment wider at its foot: a ring
    }
    const crown = prev, tint = lin(0.66, 0.74, 0.46), col = new THREE.Color(), up = new V3(0, 1, 0);
    for (let k = 0; k < 6; k++) { const a = k * 1.05; b.geo(new THREE.SphereGeometry(0.17, 7, 5).scale(0.8, 1.7, 0.8).translate(crown.x + Math.cos(a) * 0.2, crown.y - 0.35 - k * 0.05, crown.z + Math.sin(a) * 0.2), (c) => c.setRGB(0.24, 0.2, 0.12)); } // frond boots (dark, tucked under the crown)
    const nF = 18 + (q >= 2 ? 6 : 0), r0 = r, rx = mulberry32(seedOf(r));
    for (let f = 0; f < nF; f++) {
      r = f < 18 ? r0 : rx; // (detail: more fronds, the first 18 as at Low)
      const old = f >= 15, a = (f / nF) * Math.PI * 2 * 1.618 + r() * 0.3, len = (old ? 3.8 : 4.8) + r() * 2.2, dk = old ? 1.3 + r() * 0.5 : 0.4 + r() * 0.5, rise = old ? 0 : 0.35 + r() * 0.35;
      const dir = new V3(Math.cos(a), 0, Math.sin(a)), side = new V3(-dir.z, 0, dir.x), uv = UV.frond, n = 10, twist = (r() - 0.5) * 0.5;
      let row = null;
      for (let k = 0; k <= n; k++) {
        const t = k / n, c = crown.clone().addScaledVector(dir, len * t).addScaledVector(up, len * (rise * t - dk * t * t)), w = 1.45 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)) + 0.1;
        const sd = side.clone().applyAxisAngle(dir, twist * t), nr = dir.clone().multiplyScalar(0.4).add(up).normalize(), u = uv[0] + (uv[2] - uv[0]) * t;
        col.copy(tint).multiplyScalar((old ? 0.45 : 0.6) + 0.42 * t); if (old) col.lerp(lin(0.52, 0.42, 0.24), 0.55); // the lowest fronds are dying back
        const fold = 0.22 * w; // the leaflets hang down a little either side of the rachis (a shallow V)
        const L = c.clone().addScaledVector(sd, -w).addScaledVector(up, -fold), M = c.clone().addScaledVector(up, 0.05), R = c.clone().addScaledVector(sd, w).addScaledVector(up, -fold);
        const ids = [b.v(L, nr, u, uv[1], col, t), b.v(M, nr, u, (uv[1] + uv[3]) / 2, col.clone().multiplyScalar(0.8), t * 0.8), b.v(R, nr, u, uv[3], col, t)];
        if (row) b.i.push(row[0], ids[0], row[1], row[1], ids[0], ids[1], row[1], ids[1], row[2], row[2], ids[1], ids[2]);
        row = ids;
      }
    }
    r = r0;
    for (let k = 0; k < 6; k++) b.geo(new THREE.SphereGeometry(0.17, 8, 6).translate(crown.x + (r() - 0.5) * 0.55, crown.y - 0.42 - r() * 0.2, crown.z + (r() - 0.5) * 0.55), (c) => c.setRGB(0.3 + r() * 0.15, 0.24, 0.08)); // coconuts
    return { geo: b.build(), H: H + 1.5, R: 4.8, sway: 0.5 };
  },
  saguaro(r) {
    const b = new GB(), H = 6 + r() * 6, col = (c, x, y, z) => c.setRGB(0.085, 0.11, 0.07).multiplyScalar(0.85 + 0.3 * Math.cos(Math.atan2(z, x) * 12));
    b.geo(new THREE.CapsuleGeometry(0.42, H - 0.8, 2, 10).translate(0, H / 2, 0), col);
    const arms = 1 + Math.floor(r() * 3);
    for (let k = 0; k < arms; k++) {
      const a = r() * Math.PI * 2, y0 = H * (0.35 + r() * 0.3), out = 1.1 + r() * 0.5, up = 1.5 + r() * 2;
      b.geo(new THREE.CapsuleGeometry(0.3, out, 2, 6).rotateZ(Math.PI / 2).translate(out / 2, 0, 0).rotateY(a).translate(0, y0, 0), col);
      b.geo(new THREE.CapsuleGeometry(0.3, up, 2, 6).translate(Math.cos(a) * out, y0 + up / 2, -Math.sin(a) * out), col);
    }
    return { geo: b.build(), H, R: 1.2, sway: 0 };
  },
  // a bush. o.scrub: crossed twiggy cards (desert); o.sage: sagebrush, grey-silver on many thin stems; o.hedge: a
  // clipped hedge 2.5-5 m long along x (kern/woods.h turns it along the forest's edge); o.bloom: some clusters in flower
  shrub(r, o = {}, q = 0) {
    const rx = mulberry32(seedOf(r)), b = new GB(), s = (o.s || 1.2) + r() * (o.s || 1.2) * 0.8, tint = lin(...(o.tint || [0.7, 0.72, 0.5])), cen = new V3(0, s * 0.4, 0), tmp = new V3();
    const nrm = (p) => tmp.subVectors(p, cen).setY(p.y - cen.y + s * 0.6).normalize(), col = new THREE.Color(), uv = o.uv || UV.broad;
    const ao = (p) => Math.min(1, 0.3 + 0.5 * Math.min(1, tmp.subVectors(p, cen).length() / s) + 0.4 * Math.max(0, (p.y - cen.y) / s));
    if (o.scrub) { // crossed vertical cards with the twiggy scrub texture
      for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI + r() * 0.3, ax = new V3(Math.cos(a) * s, 0, Math.sin(a) * s); b.quad(new V3(0, s * 0.6, 0), ax, new V3(0, s * 0.6, 0), UV.scrub, col.copy(tint), nrm, 0.4); }
      return { geo: b.build(), H: s * 1.2, R: s, sway: 0.15, small: true };
    }
    if (o.hedge) {
      const L = 2.5 + r() * 2.5, h = s * (1.2 + r() * 0.5), w = s * 0.55, hn = (p) => tmp.set(0, 0.6, Math.sign(p.z) || 1).normalize();
      const hao = (p) => Math.min(1, 0.35 + 0.65 * Math.min(1, p.y / h) * (0.6 + 0.4 * Math.min(1, Math.abs(p.z) / w)));
      for (let x = -L / 2 + 0.45; x < L / 2; x += 0.9) for (const z of [-w * 0.45, w * 0.45]) cluster(b, r, new V3(x, h * 0.55, z), h * 0.75, 3 + q, uv, tint, hao, hn, 0.3);
      return { geo: b.build(), H: h, R: L / 2, sway: 0.08, small: true };
    }
    if (o.sage) for (let k = 0; k < 4; k++) { const a = k * 1.57 + r(), e = new V3(Math.cos(a) * s * 0.45, s * (0.55 + r() * 0.2), Math.sin(a) * s * 0.45); b.geo(limb(new V3(), e, 0.035, 0.015, 3), barkCol(lin(0.6, 0.55, 0.48)), 'bark', 1, 0.3); }
    const n = o.sage ? 6 : 4;
    for (let k = 0; k < n; k++) cluster(b, r, new V3((r() - 0.5) * s, s * (0.35 + r() * 0.2), (r() - 0.5) * s), s * (o.sage ? 0.8 : 1.1), 4, uv, tint, ao, nrm);
    for (let k = 0; k < q * 2; k++) cluster(b, rx, new V3((rx() - 0.5) * s * 1.2, s * (0.3 + rx() * 0.35), (rx() - 0.5) * s * 1.2), s * 0.7, 3, uv, tint, ao, nrm); // (detail: a fuller outline)
    if (o.bloom) { const bt = tint.clone().multiply(lin(...o.bloom)); for (let k = 0; k < 3 + q; k++) cluster(b, rx, randUnit(rx).multiplyScalar(s * 0.5).add(cen).setY(s * (0.55 + rx() * 0.3)), s * 0.55, 2, uv, bt.clone().multiplyScalar(1.6), () => 1, nrm); } // flowers on the outside
    return { geo: b.build(), H: s * 1.2, R: s * (o.sage ? 0.8 : 1), sway: 0.15, small: true };
  },
  dead(r) {
    const b = new GB(), H = 6 + r() * 7, top = new V3(0, H * 0.6, 0), bark = barkCol(lin(0.75, 0.7, 0.66));
    b.geo(limb(new V3(), top, 0.25, 0.12, 6), bark, 'bark', 1);
    for (let k = 0; k < 6; k++) { const a = r() * 6.28, e = top.clone().add(new V3(Math.cos(a) * 2.5, 1 + r() * 3, Math.sin(a) * 2.5)); b.geo(limb(top.clone().setY(top.y * (0.5 + r() * 0.5)), e, 0.1, 0.03, 4), bark, 'bark', 1); }
    return { geo: b.build(), H, R: 2.5, sway: 0 };
  },
  log(r) { // fallen trunk with a few snapped branch stubs, half sunk into the forest floor
    const b = new GB(), L = 6 + r() * 8, R0 = 0.22 + r() * 0.2, bark = (c, x) => c.setRGB(0.55, 0.5, 0.42).multiplyScalar(0.7 + 0.3 * Math.sin(x * 1.3));
    b.geo(limb(new V3(-L / 2, R0 * 0.6, 0), new V3(L / 2, R0 * 0.5, 0), R0, R0 * 0.6, 7), bark, 'bark', 2);
    for (let k = 0; k < 4; k++) { const x = (r() - 0.5) * L * 0.8, a = r() * 6.28; b.geo(limb(new V3(x, R0, 0), new V3(x + 0.3, R0 + Math.cos(a) * 1.2, Math.sin(a) * 1.2), 0.06, 0.03, 4), bark, 'bark', 1); }
    return { geo: b.build(), H: R0 * 2, R: L / 2, sway: 0, small: true, noHit: true };
  },
  rock(r, o = {}) {
    const g = new THREE.IcosahedronGeometry(1, 2), P = g.attributes.position, d = new V3();
    const ph = [r() * 6, r() * 6, r() * 6, r() * 6], sx = 1.1 + r() * 0.5, sy = 0.55 + r() * 0.35;
    for (let i = 0; i < P.count; i++) { // smooth function of direction so shared corners stay welded
      d.set(P.getX(i), P.getY(i), P.getZ(i)).normalize();
      const k = 1 + 0.22 * Math.sin(d.x * 3.1 + ph[0]) * Math.cos(d.z * 2.7 + ph[1]) + 0.14 * Math.sin(d.y * 5.3 + d.x * 4 + ph[2]) + 0.08 * Math.sin(d.z * 9 + ph[3]);
      P.setXYZ(i, d.x * k * sx, Math.max(-0.3, d.y * k * sy), d.z * k);
    }
    g.translate(0, 0.15, 0); g.computeVertexNormals(); // non-indexed: faceted
    const uv = new Float32Array(P.count * 2), col = new Float32Array(P.count * 3), N = g.attributes.normal, tint = lin(...(o.tint || [1, 1, 1])), c = new THREE.Color();
    const moss = o.moss ? lin(...o.moss) : null;
    for (let i = 0; i < P.count; i += 3) { // box mapping per face
      const nx = Math.abs(N.getX(i)), ny = Math.abs(N.getY(i)), nz = Math.abs(N.getZ(i));
      for (let j = i; j < i + 3; j++) {
        const x = P.getX(j), y = P.getY(j), z = P.getZ(j);
        const [u, v] = ny > nx && ny > nz ? [x, z] : nx > nz ? [z, y] : [x, y];
        uv[j * 2] = u * 0.18 + ph[0]; uv[j * 2 + 1] = v * 0.18 + ph[1];
        c.copy(tint).multiplyScalar(0.75 + 0.3 * N.getY(i)); // dark crevices underneath
        if (moss) c.lerp(moss, smoothstep(0.35, 0.8, N.getY(i)) * (0.55 + 0.4 * Math.sin(x * 3 + ph[2]) * Math.sin(z * 2.6 + ph[3])));
        col[j * 3] = c.r; col[j * 3 + 1] = c.g; col[j * 3 + 2] = c.b;
      }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('wind', new THREE.BufferAttribute(new Float32Array(P.count), 1)); g.computeBoundingBox(); g.computeBoundingSphere();
    return { geo: g, H: 0.9 * sy + 0.15, R: sx, rock: true, sway: 0 };
  },
};

// ---------------------------------------------------------------- biomes

// ---------------------------------------------------------------- the trees round the camera
let lastFlora = null;
// (tests: a Flora still held by this module, tools/test/restart.js worldHolds)
export const floraHeld = () => lastFlora != null;
// flora's cells in the stream pool (fw): cells a job, jobs at once; ?floraworker=0: all on the page
const FW_BATCH = 16, FW_JOBS = 2, GW_BATCH = 32, FW_ON = !(typeof location !== 'undefined' && /[?&]floraworker=0\b/.test(location.search || ''));

// Flora's fixed trees per cell (addTrees'), with a city's street trees (streetTrees.js) decoded into it the first time
// a cell asks
class Extra extends Map {
  constructor() { super(); this.far = new Map(); } // (far: how many of a cell's street trees are in the far layer too)
  get(k) { let a = super.get(k); if (a === undefined && this.S) { a = cellTrees(this.S, k, this.vars) || null; super.set(k, a); if (a) this.far.set(k, Math.ceil(a.length / 4 * STREET_FAR)); } return a || undefined; }
  clear() { super.clear(); this.far.clear(); }
}
export class Flora {
  constructor(world) {
    if (lastFlora) lastFlora.dispose(); lastFlora = this; // one flight at a time: what the last one held is let go
    const t0 = performance.now();
    this.w = world; this.group = new Place('flora'); world.group.add(this.group); // (the group: shown or not, for all of it)
    const W = world, loc = W.loc, r = mulberry32(loc.seed * 3 + 11);
    this.T = TIER[W.qName] || TIER.medium; this.perfLevel = 0;
    // the far forest canopy (farCanopy.js, #513): past CANOPY_R (Low) or the tier's own reach, from the place's bake; in
    // the page only (the Node worlds keep the trees' reach as it was)
    this.canopy = null;
    if (typeof process === 'undefined' && W.real && loc.id) {
      loadCanopy(loc.id).then((d) => { if (d && lastFlora === this) this.canopy = new FarCanopy(W, d, W.qName === 'low' ? CANOPY_R : this.T.far); });
    }
    this.atlas = foliageAtlas(this.T.atlas); this.rockTex = W.detailU.rD.value;
    this.mask = null; this.extra = new Extra(); this.exFar = this.extra.far; this.extraN = 0;
    // species variants
    this.keep = KEEP_PARTS; this.woods = null; // (kern/woods.h: the airport's rectangles; what makes the cells here: grown)
    // real places borrow a biome (realworld.js); a city has its own (its street trees' species)
    this.q = Math.max(0, ['low', 'medium', 'high', 'ultra'].indexOf(W.qName)); this.bid = loc.city ? 'city' : loc.flora ? loc.flora.biome : loc.id;
    this.groups = biome({ ...loc, id: this.bid, snowline: loc.flora ? loc.flora.snowline : loc.snowline, q: this.q }); this.vars = [];
    for (const gr of this.groups) {
      gr.vars = [];
      for (let v = 0; v < gr.variants; v++) {
        // each variant twice from one seed: plain (q 0: the far models, and Low's) and, from Medium up, detailed (the
        // near models): the same tree, more on it
        const seed = seedOf(r), opts = gr.ages ? { ...gr.opts, age: gr.ages[v % gr.ages.length] } : gr.opts || {};
        const m0 = SPECIES[gr.sp](mulberry32(seed), opts, 0), m = this.q && !m0.rock ? SPECIES[gr.sp](mulberry32(seed), opts, this.q) : m0, idx = this.vars.length;
        const V = { idx, sp: gr.sp, age: opts.age || 'm', model: m, rock: !!m.rock, hit: !m.rock && !m.noHit, cast: !m.rock && !m.small, small: !!m.small || !!m.rock };
        // (the far ring's model from Medium up: a ponderosa's lean form, LEAN_SP, as the near detailed one covers the close range)
        const mf = this.q && LEAN_SP.has(gr.sp) ? SPECIES[gr.sp](mulberry32(seed), { ...opts, lean: true }, 0) : m0;
        fitH(gr.sp, m0, m, mf); V.near = m.geo; V.far = mf.geo; if (mf !== m0) m0.geo.dispose();
        const bs = m.geo.boundingSphere; V.bR = bs.radius * 1.02; V.bC = bs.center.clone();
        gr.vars.push(V); this.vars.push(V);
      }
    }
    this.kinds = {}; for (const gr of this.groups) if (gr.kind) this.kinds[gr.kind] = gr;
    // a city's street trees (page only, as the far canopy: the Node worlds keep their trees as they were); once in, every
    // cell made again with them
    this.street = null;
    // (the street species' variants by age: streetTrees.js picks one by the trunk's girth)
    const sv = { y: [], m: [], o: [] }; for (const gr of this.groups) if (gr.street) for (const V of gr.vars) sv[V.age === 'o' ? 'o' : V.age === 'y' ? 'y' : 'm'].push(V);
    if (typeof process === 'undefined' && W.real && loc.id && this.kinds.broadleaf) loadStreetTrees(loc.id).then((S) => {
      if (!S || lastFlora !== this) return;
      this.street = S; this.extra.vars = sv.m.length ? sv : this.kinds.broadleaf.vars; this.extra.S = S; this.extra.clear();
      this.grove.street(S.at.keys()); this.grove.redo(-Infinity, -Infinity, Infinity, Infinity); this.wantAt = null;
    });
    // the impostor atlas's size: every variant from oct x oct directions, cells of impCell px, impGX x impGY variants
    // (gfx/layers/flora.js pictures them, and sets captured and rockCaptured)
    const NV = this.vars.length, N = (this.oct = this.T.oct), maxT = Math.min(W.renderer.capabilities.maxTextureSize, 8192);
    let cs = this.T.cs, gx = Math.ceil(Math.sqrt(NV)), gy = Math.ceil(NV / gx);
    while (Math.max(gx, gy) * N * cs > maxT && cs > 32) cs /= 2;
    this.impGX = gx; this.impGY = gy; this.impCell = cs; this.impW = gx * N * cs; this.impH = gy * N * cs; this.captured = this.rockCaptured = false;
    this.grove = new GroveK(this.vars.map((V) => ({ R: V.model.R, H: V.model.H, bR: V.bR, bY: V.bC.y, hit: V.hit, small: V.small })), { reach: Math.max(this.T.far, STREET_R), lo: this.T.lo, near: this.T.near, models: this.T.models, tile: W.size / 4 }); // (tile: tiles.js TerrainTiles, made after this)
    this.band = Math.min(40, this.T.lo * 0.15); // (m: the models' change to the impostors is spread over)
    this.wantAt = null; this.cellMs = 1; this.tileSet = new Set(); this.tilesDirty = true; this.felled = new Map();
    this.cover = new GroundCover(this);
    // a baked layout chunk's surface arrived (#294): its cells' trees generated again on it (on its heights,
    // off its paving), the old ones drawn until then
    W.layout?.onActive((b) => { if (lastFlora === this) this.grove.redo(b.x0, b.z0, b.x1, b.z1); });
    this.buildMs = performance.now() - t0;
  }
  // how far the models reach now (m)
  get reach() { return this.grove.cut; }
  // still at it: cells to make, or something to draw again
  get busy() { return this.grove.left() > 0 || this.grove.busy || this.tilesDirty; }
  // (the tests and the diagnostics: a copy of every cell, by 'i,j')
  get cells() { return new Map([...this.grove.cells()].map((c) => [c.key, c])); }

  // ------------------------------------------------ forest map
  // 0..1 how much forest grows at x,z: an injected mask (real land use), the terrain's own forest map, or noise
  forestAt(x, z) {
    if (this.mask) { const v = this.mask(x, z); if (v != null) return v; }
    return this.w.forestAt(x, z);
  }
  // (sharp: a city's mask is traced tree by tree from the photo, parktrees.py: each tree reads it where it stands, not
  // from the cell's 23 m grid, so a line of trees along a path stays on the path's edge and a lawn stays open)
  setForestMask(fn, bare = null) { this.mask = fn || null; this.bare = bare; this.sharp = !!(fn && this.w.loc.city); this.woods = null; this.reset(); } // bare(x, z): nothing grows there (a city's pavements)
  // extra trees from outside (e.g. OpenStreamMap): [{ x, z, kind?, scale? }]
  addTrees(list) {
    for (const t of list) {
      const gr = this.kinds[t.kind] || this.kinds.broadleaf || this.kinds.conifer || this.groups[0], key = this.key(Math.floor(t.x / CELL), Math.floor(t.z / CELL));
      let a = this.extra.get(key); if (!a) this.extra.set(key, (a = []));
      a.push(t.x, t.z, t.scale || 0.8 + ((t.x * 7.13 + t.z * 3.7) % 1 + 1) % 1 * 0.4, gr.vars[Math.abs(Math.floor(t.x * 13 + t.z * 7)) % gr.vars.length].idx); this.extraN++;
      const x = Math.floor(t.x / CELL) * CELL, z = Math.floor(t.z / CELL) * CELL; this.grove.redo(x + 1, z + 1, x + CELL - 1, z + CELL - 1);
    }
    this.wantAt = null;
  }
  clearTrees() { this.extra.clear(); this.extraN = 0; this.reset(); }
  reset() { this.grove.clear(); this.felled.clear(); this.wantAt = null; }

  // ------------------------------------------------ placement
  key(i, j) { return i + ',' + j; }
  // what makes cells here (woodsK.js, over the page's ground), told of the place again once its trees' mask or grass is
  grown() { return (this.woods ||= new WoodsK(woodsOf(this))); }
  // nothing grows at (x, z), as only the page can say: a plaza, a stunt site, a marina's foot (bare), or a mapped river within m; null: no such place here
  barred(m) { const real = this.w.real, rivers = !!real?.riverHash?.size, bare = this.bare; return bare || rivers ? (x, z) => !!(bare && bare(x, z)) || (rivers && real.waterAt(x, z, m) != null) : null; }
  // c: what the grove asked for (groveK.js cellAt), made here
  genCell(c) { this.take(c.k, 0, this.grown().cell(WorldK.of(this.w), c, c.dense, this.extra.get(c.key), this.exFar.get(c.key), this.tileOf(c)), c.dense, c.only); }
  // a cell's trees as they were made, less those that can't stand there
  take(k, job, o, dense, only) { return this.grove.put(k, job, sift(o, this.barred(16), this.T, dense), dense, only); }
  // ---- cells in the stream pool (floraWork.js: the page's own code, kern/woods.h). At a real place, cross-
  // origin isolated, in play (under the test stepper every cell on the page, as before); a cell well inside the core
  // (the worker's ground: past it, NaN). FW_BATCH cells a job, FW_JOBS jobs at once. ?floraworker=0: all on the page.
  fw() {
    const W = this.w;
    if (this.fwL !== undefined) return this.fwL;
    this.fwL = null;
    if (!FW_ON || typeof Worker === 'undefined' || !W.real || !W.roadHash || !isShared(W.ground?.Hh) || !canShare()) return null;
    try {
      this.fwL = new Lanes('flora', false, floraWorker, (d, L) => this.fwReply(d, L)); this.fwId = 0; this.fwBusy = new Map(); this.fwDone = [];
      // (World.roadHash's arrays and the mapped forests' raster into shared memory, once: posted to each lane, nothing copied)
      const sh = (a) => { if (isShared(a)) return a; const b = shareable(a.constructor, a.length); b.set(a); return b; };
      W.roadHash.start = sh(W.roadHash.start); W.roadHash.d = sh(W.roadHash.d);
      if (this.mask && W.real.cover) W.real.cover.d = sh(W.real.cover.d);
    } catch (e) { console.warn('[flora worker]', e); this.fwL = null; }
    return this.fwL;
  }
  // the lanes given up (what's in them made on the page again)
  fwStop() { this.cover?.lawn?.backAll(); this.fwL?.stop(); this.fwL = null; if (this.grove.p) this.grove.backAll(); this.fwBusy?.clear(); if (this.fwDone) this.fwDone.length = 0; }
  // a lane's first job: what the cells read (init), then the ground and the layout's active chunks
  fwPrep(L) {
    if (L.st.init) return; L.st.init = true;
    L.postMessage(this.fwInit()); L.st.g = this.fwL.pool.groundTo(L.W, this.w); // (the ground: the worker's one, posted once a worker, pool.js)
  }
  // (and tools/test/jobs/floraworker.js's own worker)
  fwInit() { return { type: 'init', m: woodsOf(this) }; }
  // a cell the worker can make: in the core (its fine and coarse grids are the worker's), or past it on a built outer
  // tile (pool.js sends those too); one reaching onto a tile not built yet comes back (fwNo) and is made here
  fwFits(c) { return this.tileOf(c) !== undefined; }
  // cells to a free lane (false: none free)
  fwSend(cs) {
    const L = this.fwL.claim('flora', FW_JOBS); if (!L) return false;
    this.fwPrep(L);
    const id = ++this.fwId; for (const c of cs) this.grove.sent(c.k, id);
    this.fwBusy.set(id, { L });
    L.postMessage({ type: 'cells', id, cells: cs.map((c) => ({ k: c.k, ci: c.ci, cj: c.cj, d: c.d, dense: c.dense, only: c.only, extra: this.extra.get(c.key) || null, exFar: this.exFar.get(c.key) ?? null })) });
    return true;
  }
  fwReply(d, L) {
    if (d.dead) { console.warn('[flora worker]', d.why); this.fwStop(); return; }
    const b = this.fwBusy.get(d.id); if (!b) return; this.fwBusy.delete(d.id); this.fwL?.release(b.L);
    if (d.err) { console.warn('[flora worker]', d.err); this.fwStop(); return; }
    if (d.tufts) { this.cover.fwBack(d); return; } // (grass cells: GroundCover)
    for (const o of d.outs) { o.job = d.id; this.fwDone.push(o); }
  }
  // a cell back from the worker (what only the page can say applied here: barred); one it couldn't make: the page's next
  fwInstall(o) { if (o.page) this.grove.back(o.k, o.job, true); else this.take(o.k, o.job, o, o.dense, o.only); }
  tileOf(cell) { // the outer terrain tile a cell sits on (null inside the core map)
    const T = this.w.tiles; if (!T) return null;
    const ti = Math.floor(cell.ci * CELL / T.size), tj = Math.floor(cell.cj * CELL / T.size);
    if (T.inCore(ti, tj)) return null;
    return T.tiles.get(T.key(ti, tj)) || undefined; // undefined: tile not streamed in yet
  }
  // called by TerrainTiles whenever it may have built or dropped tiles: those that changed go to the grove, which moves the
  // trees on them with the ground (or makes the cells that waited for it)
  tilesChanged(tiles) {
    if (!tiles) { this.tilesDirty = true; return; }
    const was = this.tileSet, now = (this.tileSet = new Set(tiles.values())); this.tilesDirty = false;
    for (const t of was) if (!now.has(t)) this.grove.tile(t, false);
    for (const t of now) if (!was.has(t)) this.grove.tile(t, true);
  }
  // decide which cells should exist, dense or sparse, around the camera
  plan(cam) {
    const T = this.T, k = this.perfLevel >= 2 ? 0.6 : 1, Rf = Math.min(T.far * k, this.canopy?.on ? this.canopy.startR + CELL / 2 : Infinity); // (no cells past the far canopy's start)
    this.grove.plan(cam.x, cam.z, T.dense * k, Rf, this.street ? Math.max(Rf, STREET_R * k) : Rf); // (past Rf: cells with street trees, only those)
  }
  update(cam, budgetMs) {
    const G = this.grove;
    if (this.canopy) { this.canopy.update(cam, STEP.on ? Infinity : 1); if (this.canopyOn !== this.canopy.on) { this.canopyOn = this.canopy.on; this.wantAt = null; } } // (the switch: the trees' reach again)
    if (this.tilesDirty) { this.tilesDirty = false; if (this.w.tiles) { this.tilesChanged(this.w.tiles.tiles); this.wantAt = null; } }
    if (!this.wantAt || this.wantAt.distanceToSquared(cam) > 150 * 150) { this.wantAt = cam.clone(); this.plan(cam); }
    // time-sliced generation
    const t0 = performance.now(), budget = budgetMs ?? (!this.started ? 40 : G.left() ? grant('flora', this.T.budget) : this.T.budget); this.started = true; // (the frame's share of streaming, frameBudget.js; the first frame's 40 ms: behind the loading screen)
    // a cell is only started if it should fit in what's left of the budget (one is always allowed): overrunning the
    // budget by a whole cell is what made a streaming frame miss the display's refresh. Under the test stepper
    // (stepClock.js): 2 cells per ms of budget instead, whatever the machine (Low 4 a step, 80 on the first)
    if (STEP.on) { if (this.fwL) this.fwStop(); this.fwL = undefined; } // (and every cell on the page: what's in a worker given up; fw() looks again once the stepper's off)
    const FWL = !STEP.on ? this.fw() : null; let done = 0, batch = [];
    while (this.fwDone?.length && performance.now() - t0 < budget) this.fwInstall(this.fwDone.shift()); // (cells back from the workers, within the share)
    while (STEP.on ? done < budget * 2 : performance.now() - t0 + (done ? this.cellMs : 0) < budget) {
      const c = G.next(); if (c === null) break; if (!c) continue;
      if (FWL && !c.no) { batch.push(c); if (batch.length >= FW_BATCH) { if (!this.fwSend(batch)) break; batch = []; } continue; } // (to the workers; none free: the rest wait)
      const t1 = performance.now(); this.genCell(c); done++;
      this.cellMs += (performance.now() - t1 - this.cellMs) * 0.2; // typical cost of one cell (EMA)
    }
    if (batch.length && (batch.length >= FW_BATCH || !this.fwSend(batch))) for (const c of batch.reverse()) G.back(c.k);
    spent('flora');
    this.cover.update(cam);
  }
  // flight_perf's lateness (main.js lateSample): of the cells within D m of (x, z), those with no trees drawn yet (late),
  // and those nearer than the dense radius not drawn dense yet (thin); the cells still to make
  lateNow(x, z, D) { const s = this.grove.stats(x, z, D, this.T.dense * (this.perfLevel >= 2 ? 0.6 : 1)); return { late: s.late, thin: s.thin, q: this.grove.left() }; }
  setPerf(level) { this.perfLevel = level; this.wantAt = null; this.cover.setPerf(level); }
  // what the layer asks each frame: how far the models may reach
  get lo() { return this.T.lo * (this.perfLevel >= 2 ? 0.7 : 1); }
  // stats for the test kit / debugging
  stats() {
    const s = this.grove.stats();
    return { buildMs: Math.round(this.buildMs), captureMs: Math.round(this.captureMs || 0), variants: this.vars.length, cells: s.cells, trees: s.trees, models: this.grove.nModels, impostors: s.impostors, impChunks: s.chunks, grass: this.cover.n, impAtlas: `${this.impW}x${this.impH}`, oct: this.oct };
  }
  // the tree a point is in: [x, y, z, height, reach], the same one each time (whoever hit it flattens it: its height 0)
  hit(p) {
    const at = Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL) + ':', o = [0, 0, 0, 0, 0];
    for (let k = 0; (k = this.grove.hit(p.x, p.y, p.z, k, o)) >= 0; k++) { const t = this.felled.get(at + k); if (!t) { this.felled.set(at + k, o); return o; } if (p.y < t[1] + t[3]) return t; }
    return null;
  }
  // Tree trunks within r of (x, z), for someone on foot (walker.js): [x, y, z, trunk radius, height] each, into out. Unlike
  // hit() it marks nothing (hit() files every tree it touches as hit) and its radius is the trunk's, not the crown's.
  // A tree flattened by a crash (its height cut, see hit) is no longer in the way.
  trunks(x, z, r, out = []) {
    out.length = 0; const T = this.grove.trunks(x, z, r);
    for (let k = 0; k < T.length; k += 8) { const t = this.felled.size ? this.felled.get(`${T[k + 5]},${T[k + 6]}:${T[k + 7]}`) : null; if (!t || t[3] >= 1) out.push([T[k], T[k + 1], T[k + 2], T[k + 3], t ? t[3] : T[k + 4]]); }
    return out;
  }
  // its World gone (World.dispose): freed now, not when the next flight's Flora is made (lastFlora held it, and through it
  // the whole World, in the hangar)
  gone() { if (lastFlora !== this) return; lastFlora = null; this.dispose(); }
  dispose() { this.canopy?.dispose(); this.cover?.dispose(); this.grove?.free(); for (const V of this.vars || []) { V.near.dispose(); V.far.dispose(); } }
}

// ---------------------------------------------------------------- ground cover
// Photo grass tufts (tinted with the ground's own colour) in clumps, meadow flowers, ferns under the trees,
// desert scrub, in 16 m cells around the camera.
const PAGE = [128, 32, 32], AHEAD = 48; // (records a page of the renderer's buffers: tufts, flowers, ferns: kern/grove.h Lawn; new cells a step under the stepper)
class GroundCover {
  constructor(flora) {
    this.f = flora; const W = flora.w; this.P = GRASS[W.qName] || null; this.level = 0; this.on = false; this.n = 0;
    this.drawn = false; this.sends = []; // (drawn: a layer sends it on (gfx/layers/flora.js), else nothing's made; sends: what it has to, { kind, page, rec, from, n })
    if (!this.P) return;
    this.R = this.P.R; this.desert = !!W.loc.desert; this.subs = PAGE.map((n, k) => Math.min(Math.floor(MOST / n), W.qName === 'medium' ? 255 : 1023)); this.lawn = new LawnK(PAGE, this.subs);
    // crossed cards, normals straight up so they light like the ground; split: each card shows a different slice of the strip
    const tuft = (uv, w, h, n = 3, split = 1) => {
      const b = new GB(), up = new V3(0, 1, 0), c = new THREE.Color(1, 1, 1);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI + k * 0.4, ax = new V3(Math.cos(a) * w / 2, 0, Math.sin(a) * w / 2), sl = k % split, du = (uv[2] - uv[0]) / split;
        b.quad(new V3(Math.cos(a + 1.6) * w * 0.15 * (k - 1), h / 2, Math.sin(a + 1.6) * w * 0.15 * (k - 1)), ax, new V3(0, h / 2, 0), [uv[0] + du * sl, uv[1], uv[0] + du * (sl + 1), uv[3]], c, () => up);
      }
      const g = b.build(); g.deleteAttribute('color'); return g;
    };
    this.geos = [tuft(UV.grass, 0.75, 0.6, 4, 4), this.desert ? tuft(UV.scrub, 1.6, 0.8) : tuft(UV.flower, 1.1, 0.55), tuft(UV.fern, 1.4, 1.1, 2)];
  }
  setPerf(level) { this.level = level; }
  // a new layer to draw it: all of it made again
  fresh() { this.drawn = true; this.sends.length = 0; this.lawn?.clear(); }
  // ---- cells in the stream pool (floraWork.js 'tufts'), on flora's lanes (Flora.fw):
  // a cell inside the core (its ground the worker's), GW_BATCH a job, one job at once; the page's own tests on return
  grassInit() { const st = this.straw || (this.straw = this.desert ? lin(0.42, 0.33, 0.17) : lin(0.32, 0.36, 0.14)); return { per: this.P.per, desert: this.desert, straw: [st.r, st.g, st.b], snowline: this.f.w.loc.snowline }; }
  gwFits(ci, cj) { const G = this.f.w.ground, lo = -G.half + 20, hi = -G.half + G.hR * G.hStep - 20; return ci * 16 > lo && cj * 16 > lo && (ci + 1) * 16 < hi && (cj + 1) * 16 < hi; }
  gwSend(list) {
    const F = this.f, L = F.fwL.claim('grass', 1); if (!L) return;
    F.fwPrep(L); const id = ++F.fwId; F.fwBusy.set(id, { L });
    L.postMessage({ type: 'tufts', id, cells: list.map(({ k, ci, cj }) => { this.lawn.sent(k, id); return { k, ci, cj, ...this.genIn(ci, cj) }; }) });
  }
  fwBack(d) { for (const o of d.outs) if (o.page) this.lawn.back(o.k, d.id, true); else this.take(o.k, d.id, o); } // (past the core: on the page)
  // a cell's tufts as they were made, less those that can't grow there
  take(k, job, o) { const r = siftTufts(o, this.barred(o.ci, o.cj)), L = this.lawn.put(k, job, r); if (L) for (let q = 0; q < L.length; q += 4) this.sends.push({ kind: L[q], page: L[q + 1], rec: r['gef'[L[q]]], from: L[q + 2], n: L[q + 3] }); }
  // where nothing grows, as only the page can say (Flora.barred), and near the airport on what's paved
  barred(ci, cj) { const W = this.f.w, no = this.f.barred(10), apt = Math.abs(ci * 16 - 140) < 800 && Math.abs(cj * 16) < 1500; return apt ? (x, z) => !!(no && no(x, z)) || W.groundAt(x, z).type === 'runway' : no; }
  gen(k, ci, cj) { const o = this.genIn(ci, cj); this.take(k, 0, Object.assign(this.f.grown().tufts(WorldK.of(this.f.w), ci, cj, o.cc, o.F), { ci, cj })); }
  // what only the page has: the ground's colour at the corners (World.baseColor: the imagery, the streamed tiles', the airport's infield), the forest at the middle
  genIn(ci, cj) {
    const W = this.f.w, CS = 16, x0 = ci * CS, z0 = cj * CS, cc = [], c = new THREE.Color();
    for (let k = 0; k < 4; k++) { const x = x0 + (k & 1) * CS, z = z0 + (k >> 1) * CS, h = W.sampleGrid(x, z), s = 1 - 6 / Math.hypot(W.sampleGrid(x + 6, z) - h, 6, W.sampleGrid(x, z + 6) - h); W.baseColor(x, z, h, s, c); cc.push(c.r, c.g, c.b); }
    return { cc, F: this.f.forestAt(x0 + CS / 2, z0 + CS / 2) };
  }
  update(cam) {
    if (!this.P || !this.drawn) return;
    const W = this.f.w; this.on = this.level < 2 && cam.y - Math.max(W.sampleGrid(cam.x, cam.z), W.waterLevel) < this.P.agl; if (!this.on) return;
    this.R = this.P.R * (this.level >= 1 ? 0.7 : 1);
    const L = this.lawn, more = slice(2.5, AHEAD), ask = [], FL = !STEP.on ? this.f.fwL : null; if (STEP.on) L.backAll(); // (under the test stepper every cell here: what's in a worker forgotten)
    for (const k of L.look(cam.x, cam.z, this.R)) {
      const c = L.cell(k); if (FL && !c.no && this.gwFits(c.ci, c.cj)) { if (ask.length < GW_BATCH) ask.push(c); continue; } // (to the workers: drawn once back)
      if (!more()) break; this.gen(k, c.ci, c.cj);
    }
    if (ask.length) this.gwSend(ask);
  }
  dispose() { this.sends.length = 0; this.drawn = false; this.lawn?.free(); for (const g of this.geos || []) g.dispose(); }
}
