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
//  - LOD: near (shadow casting) / mid (full model) / far: octahedral impostors -- every variant photographed from
//    up to 64 directions over the hemisphere (albedo + normals), blended between the three nearest views and lit
//    like the models, so distant forests look right from the side and from straight above. ONE draw call for all
//    of them. Models and impostors cross-fade with a dither.
//  - Ground cover: photo grass tufts, flowers, ferns under the trees / desert scrub in a ring around the camera.
// All generation is time-sliced (a few ms per frame) so streaming never hitches, even on a tablet.
//
// API for other systems (e.g. real-world land use):
//   flora.setForestMask(fn, bare?)  fn(x, z) -> 0..1 forest density (null: back to the built-in noise / world.forestAt);
//                            bare(x, z) -> true where nothing at all grows (a city's pavements)
//   flora.addTrees(list)     [{ x, z, kind?: 'conifer'|'broadleaf'|'palm'|'shrub'|..., scale? }] extra trees
//   flora.clearTrees()       remove everything added with addTrees
import * as THREE from 'three';
import { STEP, slice } from './stepClock.js';
import { grant, spent } from './frameBudget.js';
import { mulberry32, smoothstep } from './noise.js';
import { FOG } from './shaders.js';
import { CELL, STRIDE, hash2, genCellData, grassCell, OPEN_C } from './floraGen.js';
import { AT, REG, UV, biome } from './floraBiome.js';
import { KEEP_PARTS } from './airportGround.js';
import { Lanes } from './pool.js';
import { floraWorker } from './floraWork.js';
import { isShared, shareable, canShare } from './ground.js';
import { FarCanopy, loadCanopy } from './farCanopy.js';
import { loadStreetTrees, cellTrees } from './streetTrees.js';

const V3 = THREE.Vector3;
const IMP_CH = 6; // impostor chunks: 6 x 6 cells (1650 m), each its own draw with a bounding sphere (frustum culled)
// Past IMP_FAR a 3 x 3 block of chunks (~5 km) is drawn as one big chunk instead: with trees out to 12+ km the small
// chunks far away were ~60 draw calls for little culling gain (far chunks are small on screen and mostly in view).
const IMP_BIG = 3, IMP_FAR = 3000; /* (3 km, was 6: 13-14 fewer draws a frame on every tier, #434; flying at Low with 4x CPU throttle, flora's worst update and its total were within run-to-run noise of 6 km's. 4 km saved none: no block's middle fell between) */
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
// ...and a dense cell draws its other two thirds only nearer than this (m): out there they're a few pixels each and
// (tablet pixels, #480) cost as much as near ones; a cell keeps them (its last nRest trees) and its impostor chunk is
// rebuilt with or without them as it crosses (no cell made again)
const STREET_NEAR = 700;
const SMALL_FAR = 2500; // shrubs, logs and stones vanish into the ground texture beyond this
// Low (IMP_LEAN, #543): an impostor is a tight polygon round the tree as its one captured view shows it, not the whole
// square; and past SOLID_D it is drawn solid (no alpha test, the crown's outline only): a fragment shader with no
// discard keeps early depth rejection (Adreno's LRZ) for the many small far trees. The polygon is a star of IMP_K
// spokes round the view's centre (a fan of IMP_K triangles, IMP_K + 1 vertices), each spoke as long as the tree reaches
// in its direction (impostorSupport): a spruce is a spire, an oak a lumpy dome with a flat underside, not a disc (the
// convex 8-gon before it gave every tree the same round outline, its corners filled in the crown's colour). 8 spokes:
// 9 vertices a tree, one more than the 8-gon; 12 looked the same from 300-600 m (#543)
const IMP_K = 8, SOLID_D = 400;
// (#566) past MID_D Low's solid form is a 4-spoke diamond (5 vertices, 4 triangles; spokes 0, 2, 4, 6 of the star,
// lengthened by MID_K so a tree covers about as much as its 8-spoke star): a tree there is a few pixels tall. And the
// two near forms (alpha-tested to SOLID_D, the 8-spoke star to MID_D) draw from their own instance buffer of just the
// trees within MID_D + NEAR_PAD of the camera (refilled as it moves NEAR_MOVE m), not every chunk's every tree with
// all but a few collapsed in the vertex shader: at Lauterbrunnen's cruise that was 1.61M of the frame's 1.9M triangles
const MID_D = 700, MID_K = 1.2, NEAR_PAD = 150, NEAR_MOVE = 75, NEAR_RINGS = 48;
// the trees' meshes (models and impostors, all alpha-tested but Low's solid far form) draw after the rest of the opaque
// world (renderOrder 0), before the sky (world.js, 1e4): the buildings and the ground in front of them reject their
// fragments by depth first (#543; a shader with discard can't write early depth itself)
const FLORA_ORDER = 100;
const LEAN_SP = new Set(['pine']); // (species with a lean far-ring form from Medium up: SPECIES[sp](r, { lean }))

// cand: candidates per dense cell, base: per far cell, dense / far: radii (m), lo: model -> impostor distance,
// models: most full models at once (lo shrinks to it: modelReach),
// near: the detailed (and, with shadows, shadow-casting) model's radius (Low: 0, every model drawn plain in one draw a
// variant, no shadows to cast; Medium+ the near trees have twigs and layered crowns, SPECIES q), budget: ms per frame, imp: impostor buffer, oct: impostor views per axis, cs: px per view
const TIER = {
  low: { cand: OPEN_C, base: 40, dense: 2500, far: 12000, lo: 150, near: 0, budget: 2, imp: 60000, oct: 4, cs: 64, atlas: 1024, solid: SOLID_D },
  medium: { cand: 1000, base: 60, dense: 2000, far: 13000, lo: 170, near: 50, budget: 3, imp: 120000, oct: 6, cs: 48, atlas: 1024 },
  high: { cand: 2000, base: 150, dense: 3200, far: 16000, lo: 500, models: 5000, near: 160, budget: 5, imp: 350000, oct: 8, cs: 80, atlas: 2048 },
  ultra: { cand: 2800, base: 240, dense: 4200, far: 19000, lo: 700, models: 9000, near: 220, budget: 7, imp: 600000, oct: 8, cs: 112, atlas: 2048 },
};
// which of 16 wedges round the camera a tree is in (dx, dz from it)
export const wedgeOf = (dx, dz) => Math.min(15, Math.floor((Math.atan2(dz, dx) / Math.PI + 1) * 8));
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
  // clipped hedge 2.5-5 m long along x (floraGen.js turns it along the forest's edge); o.bloom: some clusters in flower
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

// ---------------------------------------------------------------- shaders
const DITHER_GLSL = 'float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }';
// light through thin leaves: strongest looking towards the sun, shadowed like the direct light
const TRANSLUCENCY_GLSL = `
  #if NUM_DIR_LIGHTS > 0
  { vec3 Ld = directionalLights[0].direction;
    float back = pow(clamp(dot(geometryViewDir, -Ld), 0.0, 1.0), 3.0);
    float wrap = clamp(dot(-geometryNormal, Ld), 0.0, 1.0);
    vec3 trans = diffuseColor.rgb * vec3(0.9, 1.0, 0.45) * directLight.color * (back * 1.2 + wrap * 0.3) * uTransl;
    reflectedLight.directDiffuse += trans; }
  #endif`;
// wind: whole-tree sway grows with height, branch tips flutter faster
const WIND_GLSL = `
  #ifdef USE_INSTANCING
    vec3 ip = instanceMatrix[3].xyz;
    float sway = sin(uTime * 1.1 + ip.x * 0.05 + ip.z * 0.07) + 0.5 * sin(uTime * 2.3 + ip.z * 0.13);
    float hh = max(0.0, transformed.y - 1.0);
    transformed.xz += vec2(1.0, 0.6) * sway * uSway * hh * hh * 0.004;
    float ph = dot(position, vec3(1.7, 2.3, 1.3)) + ip.x * 0.3;
    transformed += vec3(sin(uTime * 6.3 + ph), sin(uTime * 7.9 + ph * 1.3) * 0.6, cos(uTime * 5.7 + ph)) * wind * 0.06 * uSway * 4.0;
  #endif`;

// The terrain's baked sun shadow (mountains shading the valleys at low sun) also falls on everything that grows there.
let TSH = null; // shared uniforms, set by the Flora constructor from the terrain material
const TSHADOW_UNI = 'uniform sampler2D tTShadow; uniform vec2 uSOrig; uniform float uSSpan; uniform float uShadowOn;';
function terrainShadowed(sh) {
  if (!TSH) return;
  Object.assign(sh.uniforms, TSH);
  sh.vertexShader = '#define FOG_WP\n' + sh.vertexShader; // (the fog chunks hand on the world position: shaders.js installFog)
  sh.fragmentShader = '#define FOG_WP\n' + sh.fragmentShader.replace('#include <common>', '#include <common>\n' + TSHADOW_UNI)
    .replace('#include <lights_fragment_begin>', `float floraTS = 1.0;
      #ifdef USE_FOG
        { vec2 st = (vFogWorldPos.xz - uSOrig) / uSSpan; if (st.x > 0.0 && st.y > 0.0 && st.x < 1.0 && st.y < 1.0) floraTS = mix(1.0, texture2D(tTShadow, st).r, uShadowOn); }
      #endif
      ` + THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= floraTS;'));
}

// shared tweaks for every vegetation material: alpha that survives mipmapping (no thinning with distance),
// lighting that ignores card back-faces, translucency, wind, and the dithered hand-over to the impostors
function vegPatch(mat, { cut = null, band = null, sway = 0, leaf = true } = {}) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, FOG, { uSway: { value: sway }, uTransl: { value: leaf ? 1 : 0 } });
    if (cut) Object.assign(sh.uniforms, { uLoCut: cut, uBand: band });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        uniform float uTime; uniform float uSway; attribute float wind; ${cut ? 'uniform float uLoCut; uniform float uBand; varying float vFadeT;' : ''}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND_GLSL); // (uSway 0: it adds exactly 0)
    if (cut) {
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#ifdef USE_INSTANCING
          float iDist = distance((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz, cameraPosition);
          vFadeT = smoothstep(uLoCut - uBand, uLoCut, iDist);
          if (iDist > uLoCut) transformed = vec3(0.0);
        #endif
        #include <project_vertex>`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vFadeT; ${DITHER_GLSL}`)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (ign(gl_FragCoord.xy) < vFadeT) discard;');
    }
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTransl;')
      .replace('#include <alphatest_fragment>', `#ifdef USE_MAP
        { vec2 mt = vMapUv * vec2(textureSize(map, 0)); vec2 dx = dFdx(mt), dy = dFdy(mt);
          diffuseColor.a *= 1.0 + max(0.0, 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-8))) * 0.28; }
      #endif
      #include <alphatest_fragment>`)
      .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + TRANSLUCENCY_GLSL);
    terrainShadowed(sh);
};
  // the GLSL depends only on cut (sway, the leaf/rock key and leaf are uniforms or material parameters): every sway
  // amount and species shares one program per cut/uncut and material set-up, not one each
  mat.customProgramCacheKey = () => 'veg3' + (cut ? 'c' : '');
  return mat;
}

// hemi-octahedral view directions: the square [-1,1]^2 covers the upper hemisphere, its border is the horizon
const OCT_GLSL = `
  vec2 hemiOctEnc(vec3 d) { d.y = max(d.y, 0.0); d /= (abs(d.x) + abs(d.y) + abs(d.z)); return vec2(d.x + d.z, d.x - d.z); }
  vec3 hemiOctDec(vec2 e) { vec2 p = vec2(e.x + e.y, e.x - e.y) * 0.5; return normalize(vec3(p.x, 1.0 - abs(p.x) - abs(p.y), p.y)); }
  void frameBasis(vec3 d, out vec3 fx, out vec3 fy) { vec3 up = abs(d.y) > 0.999 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0); fx = normalize(cross(up, d)); fy = cross(d, fx); }`;
// Low's impostor vertex (#543): the one captured view nearest the actual view (as the fragment shader used to pick),
// and the quad shrunk to a star round the tree in that view: vertex k < IMP_K is the tip of spoke k (angle k 2pi/IMP_K,
// its length from tSup: impostorSupport), vertex IMP_K the centre. s: the vertex in the billboard's frame (units of R,
// in [-1, 1]); L maps it into the captured view's frame (the atlas cell, [-1, 1])
const LEAN_VERT_GLSL = (N) => `
        vec4 vr = uVar[int(iData.x + 0.5)];
        float sc = abs(iPos.w), R = vr.z * sc;
        vec3 C = iPos.xyz + vec3(0.0, vr.w * sc, 0.0);
        vec3 toCam = cameraPosition - C; float cDist = length(toCam); vec3 vw = toCam / max(cDist, 1e-3);
        #ifdef IMP_SOLID
        bool impOut = cDist < uSolid.x || cDist >= uSolid.y; // (nearer: the alpha-tested form or the 8-spoke one draws it; farther: the 4-spoke one, MID_D)
        #else
        bool impOut = cDist >= uSolid.y; // (farther: the solid form draws it)
        #endif
        impOut = impOut || cDist < uLoCut - uBand || (iPos.w < 0.0 && cDist > ${SMALL_FAR.toFixed(1)}); // (or the full model here / too small to see)
        vec3 bx = vec3(0.0), by = vec3(0.0); vec2 impS = vec2(0.0); vL0 = vec2(0.0); vB0 = vec2(0.0); vYaw = vec2(1.0, 0.0);
        if (!impOut) { // (a chunk's trees out of this form's range are collapsed to a point: none of the rest for them)
        float cy = cos(iData.y), sy = sin(iData.y); vYaw = vec2(cy, sy);
        vec3 vo = vec3(cy * vw.x - sy * vw.z, vw.y, sy * vw.x + cy * vw.z);
        vec2 g = (hemiOctEnc(vo) * 0.5 + 0.5) * ${(N - 1).toFixed(1)};
        vec2 f0 = min(floor(g), vec2(${(N - 2).toFixed(1)})), fr = g - f0, fa;
        if (fr.x + fr.y < 1.0) { float w0 = 1.0 - fr.x - fr.y; fa = w0 >= max(fr.x, fr.y) ? f0 : fr.x >= fr.y ? f0 + vec2(1.0, 0.0) : f0 + vec2(0.0, 1.0); }
        else { float w0 = fr.x + fr.y - 1.0, w1 = 1.0 - fr.y, w2 = 1.0 - fr.x; fa = w0 >= max(w1, w2) ? f0 + vec2(1.0) : w1 >= w2 ? f0 + vec2(1.0, 0.0) : f0 + vec2(0.0, 1.0); }
        frameBasis(vw, bx, by);
        vec3 fx, fy; frameBasis(hemiOctDec(fa / ${(N - 1).toFixed(1)} * 2.0 - 1.0), fx, fy);
        vec3 bxo = vec3(cy * bx.x - sy * bx.z, bx.y, sy * bx.x + cy * bx.z), byo = vec3(cy * by.x - sy * by.z, by.y, sy * by.x + cy * by.z);
        mat2 impL = mat2(dot(bxo, fx), dot(bxo, fy), dot(byo, fx), dot(byo, fy));
        int impK = int(position.x + 0.5), impRow = (int(iData.x + 0.5) * ${N} + int(fa.x + 0.5)) * ${N} + int(fa.y + 0.5);
        vec4 sp = texelFetch(tSup, ivec2(min(impK, ${IMP_K - 1}), impRow), 0);
        #ifdef IMP_SOLID
        // (the crown's outline, widening to the whole tree's far away: the alpha-tested form's trees grow there too, their
        // alpha raised in the small mips, and a dot of a tree a few pixels wide read smaller than before without it)
        float h = mix(sp.g, sp.b, smoothstep(800.0, 2500.0, cDist)) * 1.5 * position.y; // (position.y: the 4-spoke form's lengthening, MID_K)
        #else
        float h = sp.r * 1.5;
        #endif
        float a0 = float(impK) * ${(2 * Math.PI / IMP_K).toFixed(6)};
        vec2 pc = impK < ${IMP_K} ? h * vec2(cos(a0), sin(a0)) : vec2(0.0); // (vertex IMP_K: the star's centre)
        impS = clamp(inverse(impL) * pc, -1.0, 1.0);
        vL0 = (impL * impS) * 0.5 + 0.5; vB0 = vr.xy * ${N.toFixed(1)} + fa;
        }
        float tq = fract(iData.y * 7.31), tw = fract(iData.y * 3.17) - 0.5;
        vTint = (0.82 + 0.36 * tq) * vec3(1.0 + tw * 0.22, 1.0, 1.0 - tw * 0.22);
        vFadeT = smoothstep(uLoCut - uBand, uLoCut, cDist);`;
// The star of every captured view (#543): for each variant, view and spoke k (angle k 2pi/IMP_K in the atlas cell,
// [-1, 1]), how far the tree reaches that way. R: the alpha-tested form's spoke, everything the alpha test can keep
// (level 1, any coverage, plus a margin for the blur of the smaller mips) within a spoke's angle either side, and
// lengthened by 1 / cos(pi / IMP_K), so the chord between two spokes never cuts into the tree; G: the solid form's,
// the crown alone (level 2, half covered: thin trunks and twigs gone) in the spoke's own sector (half way to each
// neighbour); B: as G, the whole tree (level 1, any coverage: the solid form far away). A texel counts in a sector its
// square reaches into, and reaches as far as its far corner. Stored / 1.5, rounded up.
function impostorSupport(R, F) {
  const N = F.oct, cs = F.impCell, rt = F.impSup, hw = Math.PI / IMP_K;
  const m = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { tA: { value: F.impRT.textures[0] } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
    fragmentShader: `precision highp float; uniform sampler2D tA; layout(location = 0) out vec4 o;
      // the farthest reach of the texels above thr within angle w of direction a (w1: a second, wider angle, result .y)
      vec2 reach(ivec2 c0, int lv, int n, float thr, float a, float w, float w1, float e) {
        vec2 h = vec2(0.0); float ht = 1.0 / float(n);
        for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) {
          if (texelFetch(tA, (c0 >> lv) + ivec2(x, y), lv).a <= thr) continue;
          vec2 c = (vec2(x, y) + 0.5) * 2.0 * ht - 1.0; float r = length(c), tr = ht * 1.4143;
          float d = abs(mod(atan(c.y, c.x) - a + ${(3 * Math.PI).toFixed(6)}, ${(2 * Math.PI).toFixed(6)}) - ${Math.PI.toFixed(6)}), s = r > tr ? asin(tr / r) : 4.0;
          if (d <= w + s) h.x = max(h.x, r + tr * e);
          if (d <= w1 + s) h.y = max(h.y, r + tr * e);
        }
        return h;
      }
      void main() {
        int k = int(gl_FragCoord.x), row = int(gl_FragCoord.y), v = row / ${N * N}, f = row - v * ${N * N}, fi = f / ${N}, fj = f - fi * ${N};
        ivec2 c0 = ivec2(((v % ${F.impGX}) * ${N} + fi) * ${cs}, ((v / ${F.impGX}) * ${N} + fj) * ${cs});
        float a = float(k) * ${(2 * hw).toFixed(6)};
        vec2 h1 = reach(c0, 1, ${cs >> 1}, 0.02, a, ${hw.toFixed(6)}, ${(2 * hw).toFixed(6)}, 1.0);
        float hR = (h1.y + 0.06) / ${Math.cos(hw).toFixed(6)}, hG = reach(c0, 2, ${cs >> 2}, 0.5, a, ${hw.toFixed(6)}, 0.0, 0.0).x;
        o = vec4(min(ceil(vec3(hR, hG, h1.x) / 1.5 * 255.0) + 1.0, 255.0) / 255.0, 1.0);
      }`,
  });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m), sc = new THREE.Scene(); q.frustumCulled = false; sc.add(q);
  const prev = R.getRenderTarget(); R.setRenderTarget(rt); R.render(sc, new THREE.Camera()); R.setRenderTarget(prev);
  q.geometry.dispose(); m.dispose();
}
function hemiOctDec(ex, ey, v = new V3()) { const px = (ex + ey) / 2, pz = (ex - ey) / 2; return v.set(px, 1 - Math.abs(px) - Math.abs(pz), pz).normalize(); }
function frameBasis(d) { const up = Math.abs(d.y) > 0.999 ? new V3(0, 0, -1) : new V3(0, 1, 0), fx = new V3().crossVectors(up, d).normalize(); return [fx, new V3().crossVectors(d, fx)]; }

// One camera-facing quad per far tree, every variant in one draw call. It picks the three captured views nearest
// to the actual view direction (in the tree's own frame, so yaw is honoured), blends them, and lights the result
// with the captured normals.
// (Low, lean: solid = the far form, no alpha test: see IMP_K / SOLID_D)
function impostorMaterial(F, solid = false, range = null) {
  const lean = F.w.qName === 'low';
  const mat = new THREE.MeshStandardMaterial({ map: F.impRT.textures[0], alphaTest: solid ? 0 : 0.5, roughness: 0.85, side: THREE.DoubleSide });
  const N = F.oct, nv = F.vars.length;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, FOG, { uVar: F.uVar, uLoCut: F.loCut, uBand: F.band, tImpN: { value: F.impRT.textures[1] }, uDims: { value: new THREE.Vector2(F.impGX * N, F.impGY * N) }, uTransl: { value: 0.7 } });
    if (lean) Object.assign(sh.uniforms, { tSup: { value: F.impSup.texture }, uSolid: { value: range } }); // (each form's own range: one program for the two solid forms)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 iPos; attribute vec2 iData; uniform vec4 uVar[${nv}]; uniform float uLoCut; uniform float uBand; uniform vec2 uDims;
        #ifdef IMP_LEAN
        uniform sampler2D tSup; uniform vec2 uSolid;
        varying vec2 vL0; varying vec2 vB0;
        #else
        varying vec2 vL0; varying vec2 vL1; varying vec2 vL2; varying vec4 vB01; varying vec2 vB2; varying vec3 vWt;
        #endif
        varying vec2 vYaw; varying vec3 vTint; varying float vFadeT;
        ${OCT_GLSL}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        #ifdef IMP_LEAN
        ${LEAN_VERT_GLSL(N)}
        #else
        vec4 vr = uVar[int(iData.x + 0.5)];
        float sc = abs(iPos.w), R = vr.z * sc; // negative scale: a small variant (shrub, log, stone)
        vec3 C = iPos.xyz + vec3(0.0, vr.w * sc, 0.0);
        vec3 toCam = cameraPosition - C; float cDist = length(toCam); vec3 vw = toCam / max(cDist, 1e-3);
        float cy = cos(iData.y), sy = sin(iData.y); vYaw = vec2(cy, sy);
        vec3 vo = vec3(cy * vw.x - sy * vw.z, vw.y, sy * vw.x + cy * vw.z); // view direction in the tree's frame
        vec2 g = (hemiOctEnc(vo) * 0.5 + 0.5) * ${(N - 1).toFixed(1)};
        vec2 f0 = min(floor(g), vec2(${(N - 2).toFixed(1)})), fr = g - f0;
        vec2 fa, fb, fc; vec3 wt;
        if (fr.x + fr.y < 1.0) { fa = f0; fb = f0 + vec2(1.0, 0.0); fc = f0 + vec2(0.0, 1.0); wt = vec3(1.0 - fr.x - fr.y, fr.x, fr.y); }
        else { fa = f0 + vec2(1.0); fb = f0 + vec2(1.0, 0.0); fc = f0 + vec2(0.0, 1.0); wt = vec3(fr.x + fr.y - 1.0, 1.0 - fr.y, 1.0 - fr.x); }
        vWt = wt;
        vec3 bx, by; frameBasis(vw, bx, by);
        vec3 offW = (bx * position.x + by * position.y) * 2.0; // in units of R
        vec3 offO = vec3(cy * offW.x - sy * offW.z, offW.y, sy * offW.x + cy * offW.z);
        vec2 blk = vr.xy * ${N.toFixed(1)};
        vec3 fx, fy, fd;
        fd = hemiOctDec(fa / ${(N - 1).toFixed(1)} * 2.0 - 1.0); frameBasis(fd, fx, fy); vL0 = vec2(dot(offO, fx), dot(offO, fy)) * 0.5 + 0.5;
        fd = hemiOctDec(fb / ${(N - 1).toFixed(1)} * 2.0 - 1.0); frameBasis(fd, fx, fy); vL1 = vec2(dot(offO, fx), dot(offO, fy)) * 0.5 + 0.5;
        fd = hemiOctDec(fc / ${(N - 1).toFixed(1)} * 2.0 - 1.0); frameBasis(fd, fx, fy); vL2 = vec2(dot(offO, fx), dot(offO, fy)) * 0.5 + 0.5;
        vB01 = vec4(blk + fa, blk + fb); vB2 = blk + fc;
        float tq = fract(iData.y * 7.31), tw = fract(iData.y * 3.17) - 0.5;
        vTint = (0.82 + 0.36 * tq) * vec3(1.0 + tw * 0.22, 1.0, 1.0 - tw * 0.22);
        vFadeT = smoothstep(uLoCut - uBand, uLoCut, cDist);
        #endif`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vw;')
      .replace('#include <begin_vertex>', `
        #ifdef IMP_LEAN
        vec3 transformed = impOut ? C : C + (bx * impS.x + by * impS.y) * R;
        #else
        vec3 transformed = C + (bx * position.x + by * position.y) * 2.0 * R;
        if (cDist < uLoCut - uBand || (iPos.w < 0.0 && cDist > ${SMALL_FAR.toFixed(1)})) transformed = C; // full model here / too small to see
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D tImpN; uniform vec2 uDims; uniform float uTransl;
        #ifdef IMP_LEAN
        varying vec2 vL0; varying vec2 vB0;
        #else
        varying vec2 vL0; varying vec2 vL1; varying vec2 vL2; varying vec4 vB01; varying vec2 vB2; varying vec3 vWt;
        #endif
        varying vec2 vYaw; varying vec3 vTint; varying float vFadeT;
        ${DITHER_GLSL}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        #ifdef IMP_LEAN
        // (Low, #480: the nearest captured view alone, not three blended: two reads a pixel instead of six; the vertex
        // shader picked it, #543)
        #ifndef IMP_SOLID
        if (ign(gl_FragCoord.xy) >= vFadeT) discard;
        #endif
        vec2 u0 = (vB0 + clamp(vL0, 0.004, 0.996)) / uDims;
        vec4 impA = texture2D(map, u0);
        #else
        if (ign(gl_FragCoord.xy) >= vFadeT) discard;
        vec2 u0 = (vB01.xy + clamp(vL0, 0.004, 0.996)) / uDims, u1 = (vB01.zw + clamp(vL1, 0.004, 0.996)) / uDims, u2 = (vB2 + clamp(vL2, 0.004, 0.996)) / uDims;
        vec4 a0 = texture2D(map, u0), a1 = texture2D(map, u1), a2 = texture2D(map, u2);
        vec4 impA = a0 * vWt.x + a1 * vWt.y + a2 * vWt.z;
        #endif`)
      .replace('#include <map_fragment>', `
        #ifdef IMP_SOLID
        // (no alpha test: a blurred texel holds the atlas's clear colour (0x2a3a22, linear below) as much as it's empty;
        // take it out, so a part-covered texel has its leaves' colour (divided by no less than 0.15: noise), and an empty
        // one, a gap between the star's spokes and the crown, the leaves' mean colour in shade (0.7 of it), not a flat
        // dark rim round every tree; 0.9 matched the alpha-tested form's mean colour over the same trees (Brooklyn at 300 m))
        { vec3 CLR = vec3(0.0232, 0.0423, 0.0160);
          vec3 leaf = max(impA.rgb - (1.0 - impA.a) * CLR, 0.0) / max(impA.a, 0.15);
          impA.rgb = mix(vec3(0.0175, 0.0252, 0.0050), leaf, smoothstep(0.02, 0.25, impA.a)) * 0.9; }
        #endif
        diffuseColor *= vec4(impA.rgb * vTint * 0.8, impA.a); // no shadow map out here: stand-in for the crown's self-shadowing
        { vec2 mt = u0 * vec2(textureSize(map, 0)); vec2 dx = dFdx(mt), dy = dFdy(mt);
          diffuseColor.a *= 1.0 + max(0.0, 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-8))) * 0.28; }
        #ifdef IMP_SOLID
        diffuseColor.a = 1.0;
        #endif`)
      .replace('#include <normal_fragment_begin>', `// (the normals are read after the alpha test: most of a distant forest's fragments are discarded)
        #ifdef IMP_SOLID
        // (no alpha test: inside the outline, between the leaves, the normal is the covered texels' (the atlas is
        // cleared to ~0, so a blurred texel divided by its coverage), and straight up where nothing is)
        vec4 impNa = texture2D(tImpN, u0);
        vec3 impN = mix(vec3(0.0, 1.0, 0.0), impNa.xyz / max(impNa.a, 0.02) * 2.0 - 1.0, smoothstep(0.02, 0.1, impNa.a));
        #elif defined(IMP_LEAN)
        vec3 impN = texture2D(tImpN, u0).xyz * 2.0 - 1.0;
        #else
        vec3 impN = (texture2D(tImpN, u0).xyz * vWt.x + texture2D(tImpN, u1).xyz * vWt.y + texture2D(tImpN, u2).xyz * vWt.z) * 2.0 - 1.0;
        #endif
        vec3 impNO = normalize(impN);
        vec3 impNW = vec3(vYaw.x * impNO.x + vYaw.y * impNO.z, impNO.y, -vYaw.y * impNO.x + vYaw.x * impNO.z);
        vec3 normal = normalize((viewMatrix * vec4(impNW, 0.0)).xyz); vec3 nonPerturbedNormal = normal;`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + TRANSLUCENCY_GLSL);
    terrainShadowed(sh);
};
  if (lean) mat.defines = { ...(mat.defines || {}), IMP_LEAN: '', ...(solid ? { IMP_SOLID: '' } : {}) };
  mat.customProgramCacheKey = () => 'octimp' + nv + 'x' + N + (lean ? 'l2' + (solid ? 's' : '') : '');
  return mat;
}

// flag an instanced mesh's first n instances for upload (not its whole capacity: the buffers keep growth room)
function upload(m, n) {
  for (const a of [m.instanceMatrix, m.instanceColor]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
}
// New mode (#642 P4: the render core draws the vegetation, src/gfx/layers/flora.js): the same build side writes its
// instances into these plain stand-ins (typed arrays, a version bumped as three's needsUpdate would flag an upload)
// instead of three InstancedMeshes, geometries and materials; the core's layer reads them
const coreAttr = (array, itemSize) => ({ array, itemSize, count: array.length / itemSize, version: 0, set needsUpdate(v) { if (v) this.version++; }, clearUpdateRanges() {}, addUpdateRange() {}, setUsage() { return this; } });
const coreMesh = (geometry, extra = {}) => ({ isCoreStandIn: true, geometry, visible: false, renderOrder: FLORA_ORDER, castShadow: false, receiveShadow: false, layers: { mask: 1 }, dispose() {}, ...extra });
const coreGroup = () => ({ isCoreStandIn: true, visible: false, add() {}, remove() {} });
let lastFlora = null;
// (tests: a Flora still held by this module, tools/test/restart.js worldHolds)
export const floraHeld = () => lastFlora != null;
// the current Flora's near trees cast their plain models' shadows (Flora.shadowSwap): once per renderer
function hookShadows(R) {
  const sm = R?.shadowMap; if (!sm || sm.floraSwap) return;
  const draw = sm.render; sm.floraSwap = true;
  sm.render = function (...a) { const F = lastFlora; F?.shadowSwap(true); try { return draw.apply(this, a); } finally { F?.shadowSwap(false); } };
}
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
    if (lastFlora) lastFlora.dispose(); lastFlora = this; // one flight at a time: free the previous impostor atlas
    const t0 = performance.now();
    this.w = world; this.group = new THREE.Group(); world.group.add(this.group);
    const W = world, loc = W.loc, r = mulberry32(loc.seed * 3 + 11);
    this.core = !!W.renderer?.isNullRenderer; // (New mode: the render core draws the trees, src/gfx/layers/flora.js; no three draw objects here)
    this.T = TIER[W.qName] || TIER.medium; this.perfLevel = 0;
    // the far forest canopy (farCanopy.js, #513): past CANOPY_R (Low) or the tier's own reach, from the place's bake; in
    // the page only (the Node worlds keep the trees' reach as it was)
    this.canopy = null;
    if (typeof process === 'undefined' && W.real && loc.id) {
      loadCanopy(loc.id).then((d) => { if (d && lastFlora === this) this.canopy = new FarCanopy(W, d, W.qName === 'low' ? CANOPY_R : this.T.far); });
    }
    this.loCut = { value: this.T.lo }; this.band = { value: Math.min(40, this.T.lo * 0.15) };
    this.atlas = foliageAtlas(this.T.atlas);
    const atlas = this.atlas.tex, rockD = W.detailU.rD.value, rockN = W.detailU.rN.value;
    this.rockTex = rockD; this.mask = null; this.extra = new Extra(); this.exFar = this.extra.far; this.extraN = 0;
    const TU = W.terrainMat?.userData.U;
    TSH = TU ? { tTShadow: TU.shadowTex, uSOrig: TU.sOrig, uSSpan: TU.sSpan, uShadowOn: TU.shadowOn } : null;
    // materials
    const mats = {};
    const leafMat = (sway, cut) => this.core ? null : mats['l' + sway + cut] || (mats['l' + sway + cut] = vegPatch(new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.78 }), { cut: cut ? this.loCut : null, band: this.band, sway }));
    const rockMat = (cut) => this.core ? null : mats['r' + cut] || (mats['r' + cut] = vegPatch(new THREE.MeshStandardMaterial({ map: rockD, normalMap: rockN, vertexColors: true, roughness: 0.95 }), { cut: cut ? this.loCut : null, band: this.band, leaf: false }));
    this.mats = mats;
    // species variants
    this.keep = KEEP_PARTS; this.cid = null; // (floraGen.js: the airport's rectangles; no candidate ids on the page)
    // real places borrow a biome (realworld.js); a city has its own (its street trees' species)
    this.q = Math.max(0, ['low', 'medium', 'high', 'ultra'].indexOf(W.qName)); this.bid = loc.city ? 'city' : loc.flora ? loc.flora.biome : loc.id;
    this.groups = biome({ ...loc, id: this.bid, snowline: loc.flora ? loc.flora.snowline : loc.snowline, q: this.q }, W.waterLevel); this.vars = [];
    for (const gr of this.groups) {
      gr.vars = [];
      for (let v = 0; v < gr.variants; v++) {
        // each variant twice from one seed: plain (q 0: the far models, and Low's) and, from Medium up, detailed (the
        // near models, and the impostors' source): the same tree, more on it
        const seed = seedOf(r), opts = gr.ages ? { ...gr.opts, age: gr.ages[v % gr.ages.length] } : gr.opts || {};
        const m0 = SPECIES[gr.sp](mulberry32(seed), opts, 0), m = this.q && !m0.rock ? SPECIES[gr.sp](mulberry32(seed), opts, this.q) : m0, idx = this.vars.length;
        const V = { idx, sp: gr.sp, age: opts.age || 'm', model: m, rock: !!m.rock, hit: !m.rock && !m.noHit, cast: !m.rock && !m.small, small: !!m.small || !!m.rock, nNear: 0, nHi: 0 };
        // (the far ring's model from Medium up: a ponderosa's lean form, LEAN_SP, as the near detailed one covers the close range)
        const mf = this.q && LEAN_SP.has(gr.sp) ? SPECIES[gr.sp](mulberry32(seed), { ...opts, lean: true }, 0) : m0;
        fitH(gr.sp, m0, m, mf);
        V.near = this.mkInst(m.geo, m.rock ? rockMat(false) : leafMat(m.sway, false), 64); V.near.castShadow = V.cast && W.q.shadows; V.near.receiveShadow = true;
        // the near trees' shadows are cast by the plain model (V.geoSh, swapped in for the shadow maps only: shadowSwap),
        // not the detailed one (#574: Ultra's cascades drew 0.9-1.1M tree triangles)
        if (V.near.castShadow && mf.geo !== m.geo) V.geoSh = mf.geo;
        V.hi = this.mkInst(mf.geo, m.rock ? rockMat(true) : leafMat(m.sway, true), 256); V.hi.receiveShadow = W.qName === 'high' || W.qName === 'ultra'; V.geo0 = mf.geo;
        if (mf !== m0) m0.geo.dispose();
        gr.vars.push(V); this.vars.push(V);
      }
    }
    this.kinds = {}; for (const gr of this.groups) if (gr.kind) this.kinds[gr.kind] = gr;
    if (this.vars.some((V) => V.geoSh)) hookShadows(W.renderer);
    // a city's street trees (page only, as the far canopy: the Node worlds keep their trees as they were); once in, every
    // cell made again with them
    this.street = null;
    // (the street species' variants by age: streetTrees.js picks one by the trunk's girth)
    const sv = { y: [], m: [], o: [] }; for (const gr of this.groups) if (gr.street) for (const V of gr.vars) sv[V.age === 'o' ? 'o' : V.age === 'y' ? 'y' : 'm'].push(V);
    if (typeof process === 'undefined' && W.real && loc.id && this.kinds.broadleaf) loadStreetTrees(loc.id).then((S) => {
      if (!S || lastFlora !== this) return;
      this.street = S; this.extra.vars = sv.m.length ? sv : this.kinds.broadleaf.vars; this.extra.S = S; this.extra.clear();
      for (const c of this.cells.values()) c.regen = true; this.wantAt = null;
    });
    // octahedral impostor atlas: every variant from oct x oct directions, albedo + normals (MRT)
    const NV = this.vars.length, N = (this.oct = this.T.oct);
    const maxT = Math.min(W.renderer.capabilities.maxTextureSize, 8192);
    let cs = this.T.cs, gx = Math.ceil(Math.sqrt(NV)), gy = Math.ceil(NV / gx);
    while (Math.max(gx, gy) * N * cs > maxT && cs > 32) cs /= 2;
    this.impGX = gx; this.impGY = gy; this.impCell = cs;
    if (this.core) { /* (New mode: the same chunks, near buffer and flags, as stand-ins the core's layer draws: no target, material or mesh; it makes the atlas, its own capture, and sets captured) */
      this.impW = gx * N * cs; this.impH = gy * N * cs; this.impRT = null;
      this.uVar = { value: this.vars.map((V, i) => { const bs = V.model.geo.boundingSphere; V.bR = bs.radius * 1.02; V.bC = bs.center.clone(); return new THREE.Vector4(i % gx, Math.floor(i / gx), V.bR, bs.center.y); }) };
      this.captured = false;
      this.impSup = { core: true }; this.impMat = this.impSolidMat = this.impFarMat = null; this.imp = coreGroup(); /* (#642 Medium: the lean impostor forms (the near stars, the chunks' 4-spoke far form) at every tier: the core's are those; Classic's Medium+ quads are not ported) */
      this.impCh = new Map(); this.impBig = new Map(); this.impDirtyCh = new Set(); this.impN = 0; this.impTmp = { pos: new Float32Array(0), data: new Float32Array(0) };
      if (this.impSup) { const B = (this.nearImp = { B: this.impBuf(4096), at: null, dirty: true, n: 0 }).B; this.nearImp.meshes = [coreMesh(B.g), coreMesh(B.g)]; }
      for (const V of this.vars) V.ext = Math.abs(V.bC.y) + V.bR * 1.42;
    } else { /* (Classic: as before) */
      // (no depth buffer: capture() renders with depth into a temporary target and copies the result here)
      this.impRT = new THREE.WebGLRenderTarget(gx * N * cs, gy * N * cs, { count: 2, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
      this.impRT.textures[0].colorSpace = THREE.SRGBColorSpace;
      this.uVar = { value: this.vars.map((V, i) => { const bs = V.model.geo.boundingSphere; V.bR = bs.radius * 1.02; V.bC = bs.center.clone(); return new THREE.Vector4(i % gx, Math.floor(i / gx), V.bR, bs.center.y); }) };
      this.captured = false;
      // Low: each view's star (impostorSupport, filled by capture) and the solid far form (#543)
      this.impSup = W.qName === 'low' ? new THREE.WebGLRenderTarget(IMP_K, NV * N * N, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) : null;
      const S = this.T.solid || 1e9;
      this.impMat = impostorMaterial(this, false, new THREE.Vector2(0, S));
      this.impSolidMat = this.impSup ? impostorMaterial(this, true, new THREE.Vector2(S, MID_D)) : null; // (Low: the near solid form, 8 spokes)
      this.impFarMat = this.impSup ? impostorMaterial(this, true, new THREE.Vector2(MID_D, 1e9)) : null; // (Low: the chunks' far form, 4 spokes)
      // impostors live in spatial chunks: off-screen chunks are culled, and a chunk is rebuilt (and re-uploaded) only when
      // one of its cells changes, not the whole forest every time
      this.imp = new THREE.Group(); this.imp.visible = false; this.group.add(this.imp);
      this.impCh = new Map(); this.impBig = new Map(); this.impDirtyCh = new Set(); this.impN = 0; this.impTmp = { pos: new Float32Array(0), data: new Float32Array(0) };
      // Low: the near forms' own instances (updateNearImp), both drawn from one buffer
      if (this.impSup) { const B = (this.nearImp = { B: this.impBuf(4096), at: null, dirty: true, n: 0 }).B; for (const m of (this.nearImp.meshes = [new THREE.Mesh(B.g, this.impMat), new THREE.Mesh(B.g, this.impSolidMat)])) { m.frustumCulled = false; m.visible = false; m.renderOrder = FLORA_ORDER; this.imp.add(m); } }
      for (const V of this.vars) V.ext = Math.abs(V.bC.y) + V.bR * 1.42; // reach of a quad from the tree's foot, per unit scale
      if (this.atlas.ready) this.capture();
    }
    // streamed cells
    this.cells = new Map(); this.queue = []; this.wantAt = null; this.nearAt = null; this.impDirty = true; this.nearDirty = true; this.impGen = 0; this.impShown = 0; this.frame = 0; this.lastImp = -99; this.cellMs = 1;
    this.felled = new Map();
    this.cover = new GroundCover(this);
    // a baked layout chunk's surface arrived (#294): its cells' trees generated again on it (on its heights,
    // off its paving), the old ones drawn until then
    W.layout?.onActive((b) => { for (const c of this.cells.values()) { const x0 = c.ci * CELL, z0 = c.cj * CELL; if (c.data && x0 < b.x1 && x0 + CELL > b.x0 && z0 < b.z1 && z0 + CELL > b.z0) { c.regen = true; this.tilesDirty = true; } } });
    this.buildMs = performance.now() - t0;
  }
  mkInst(geo, mat, cap) {
    if (this.core) return coreMesh(geo, { material: null, count: 0, instanceMatrix: coreAttr(new Float32Array(cap * 16), 16), instanceColor: coreAttr(new Float32Array(cap * 3).fill(1), 3) });
    const m = new THREE.InstancedMesh(geo, mat, cap); m.frustumCulled = false; m.count = 0; m.visible = false; m.renderOrder = FLORA_ORDER;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.group.add(m); return m;
  }
  grow(V, which, need) {
    const old = V[which], cap = Math.max(need, old.instanceMatrix.count * 2), m = this.mkInst(old.geometry, old.material, cap);
    m.castShadow = old.castShadow; m.receiveShadow = old.receiveShadow; m.layers.mask = old.layers.mask;
    this.group.remove(old); old.dispose(); V[which] = m;
  }
  // an impostor chunk's instance buffers
  impBuf(cap) {
    if (this.core) { // (New mode: the instance arrays only; the core's layer has the star and diamond meshes)
      const pos = new Float32Array(cap * 4), data = new Float32Array(cap * 2), at = { iPos: coreAttr(pos, 4), iData: coreAttr(data, 2) }, bs = new THREE.Sphere();
      const g = { attributes: at, instanceCount: 0, boundingSphere: bs, dispose() {} }, g4 = this.impSup ? { attributes: at, instanceCount: 0, boundingSphere: bs, dispose() {} } : null;
      return { g, g4, pos, data, cap };
    }
    const g = new THREE.InstancedBufferGeometry();
    if (this.impSup) { // (Low: the star, a fan of IMP_K triangles round vertex IMP_K, its vertices numbered in position.x; the shader places them)
      const nv = IMP_K + 1, pos = new Float32Array(nv * 3), idx = []; for (let k = 0; k < nv; k++) { pos[k * 3] = k; pos[k * 3 + 1] = 1; } for (let k = 0; k < IMP_K; k++) idx.push(IMP_K, k, (k + 1) % IMP_K);
      g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nv * 2), 2)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    } else { const q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); g.setAttribute('normal', q.attributes.normal); }
    const pos = new Float32Array(cap * 4), data = new Float32Array(cap * 2);
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(pos, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iData', new THREE.InstancedBufferAttribute(data, 2).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0; g.boundingSphere = new THREE.Sphere();
    let g4 = null;
    if (this.impSup) { // (the 4-spoke far form: its own vertices (x the spoke, y MID_K) and fan, the same instance buffers)
      g4 = new THREE.InstancedBufferGeometry(); const p4 = new Float32Array((IMP_K + 1) * 3); for (let k = 0; k <= IMP_K; k++) { p4[k * 3] = k; p4[k * 3 + 1] = MID_K; }
      const i4 = []; for (let k = 0; k < IMP_K; k += 2) i4.push(IMP_K, k, (k + 2) % IMP_K);
      g4.setIndex(i4); for (const [k, a] of Object.entries(g.attributes)) g4.setAttribute(k, a); g4.setAttribute('position', new THREE.BufferAttribute(p4, 3));
      g4.instanceCount = 0; g4.boundingSphere = g.boundingSphere;
    }
    return { g, g4, pos, data, cap };
  }
  // (Low) the geometry a chunk's mesh draws: the 4-spoke far form
  impGeo(B) { return B.g4 || B.g; }
  // Low: the trees within MID_D (+ NEAR_PAD) of the camera into the near forms' buffer, from the cells (by the chunks'
  // rule: c.n less the far-only street trees); again when the camera has moved NEAR_MOVE m or a cell near it changed
  updateNearImp(cam) {
    const N = this.nearImp; if (!N || !this.captured) return;
    if (N.at && N.at.distanceToSquared(cam) < NEAR_MOVE * NEAR_MOVE && (!N.dirty || this.frame - N.f < 10)) return; // (a cell's change: at most every 10 frames while the cells stream in)
    N.dirty = false; N.at = cam.clone(); N.f = this.frame;
    const R = MID_D + NEAR_PAD, R2 = R * R, vars = this.vars, i0 = Math.floor((cam.x - R) / CELL), i1 = Math.floor((cam.x + R) / CELL), j0 = Math.floor((cam.z - R) / CELL), j1 = Math.floor((cam.z + R) / CELL);
    // (Bora Bora #567) written front to back: a counting sort into NEAR_RINGS distance rings, so the nearer crowns are
    // drawn (and write depth) first and the ones behind them fail the depth test unshaded. Dense forest seen from
    // low down stacks ~3 alpha-tested crowns a pixel; O(n), two passes over the trees in reach
    let B = N.B, n = 0; const cnt = (N.cnt ||= new Uint32Array(NEAR_RINGS + 1)); cnt.fill(0);
    const rk = NEAR_RINGS / R;
    for (let pass = 0; pass < 2; pass++) {
      if (pass) { for (let r = 0, a = 0; r <= NEAR_RINGS; r++) { const c = cnt[r]; cnt[r] = a; a += c; } if (n > B.cap) { const B2 = this.impBuf(Math.ceil(n * 1.3)); B.g.dispose(); B = N.B = B2; for (const me of N.meshes) me.geometry = B.g; } }
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const c = this.cells.get(this.key(i, j)); if (!c || !c.data) continue;
        const d = c.data, m = c.dense ? c.n - (c.sn ? 0 : c.nRest || 0) : c.nBase;
        for (let k = 0; k < m; k++) {
          const o = k * STRIDE, x = d[o], y = d[o + 1], z = d[o + 2], q = (x - cam.x) ** 2 + (y - cam.y) ** 2 + (z - cam.z) ** 2; if (q > R2) continue;
          const r = Math.min(NEAR_RINGS - 1, Math.floor(Math.sqrt(q) * rk)); // (rings ~18 m wide)
          if (!pass) { cnt[r]++; n++; continue; }
          const w = cnt[r]++, V = vars[d[o + 4]]; B.pos[w * 4] = x; B.pos[w * 4 + 1] = y; B.pos[w * 4 + 2] = z; B.pos[w * 4 + 3] = V.small ? -d[o + 3] : d[o + 3]; B.data[w * 2] = d[o + 4]; B.data[w * 2 + 1] = d[o + 5];
        }
      }
    }
    const g = B.g; g.instanceCount = n; N.n = n;
    for (const a of [g.attributes.iPos, g.attributes.iData]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(n, 1) * a.itemSize); a.needsUpdate = true; }
    for (const me of N.meshes) me.visible = n > 0;
  }
  // Photograph every variant from oct x oct directions over the upper hemisphere into the impostor atlas:
  // attachment 0 = albedo (unlit, with the baked crown AO), attachment 1 = normals in the tree's own frame.
  capture() {
    const t0 = performance.now();
    const R = this.w.renderer, cs = this.impCell, N = this.oct, gx = this.impGX;
    const rt = new THREE.WebGLRenderTarget(this.impRT.width, this.impRT.height, { count: 2, generateMipmaps: false, depthBuffer: true });
    rt.textures[0].colorSpace = THREE.SRGBColorSpace;
    const rockReady = !!(this.rockTex.image && (this.rockTex.image.complete !== false) && this.rockTex.image.width);
    const mrt = (map, color) => {
      const m = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexColors: true,
        uniforms: { map: { value: map }, uCol: { value: new THREE.Color(color) }, uHasMap: { value: map ? 1 : 0 } },
        vertexShader: `out vec2 vUv; out vec3 vCol; out vec3 vN; void main() { vUv = uv; vCol = color; vN = normal; vec4 p = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
          #endif
          gl_Position = projectionMatrix * viewMatrix * p; }`,
        fragmentShader: `precision highp float; uniform sampler2D map; uniform vec3 uCol; uniform float uHasMap; in vec2 vUv; in vec3 vCol; in vec3 vN;
          layout(location = 0) out vec4 oAlb; layout(location = 1) out vec4 oNrm;
          void main() { vec4 t = vec4(1.0);
            if (uHasMap > 0.5) { t = texture(map, vUv); vec2 mt = vUv * vec2(textureSize(map, 0)), dx = dFdx(mt), dy = dFdy(mt);
              t.a *= 1.0 + max(0.0, 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-8))) * 0.28; } // keep thin leaves at this small size
            if (t.a < 0.5) discard;
            // linear in and out: the sampler decodes the sRGB map, the sRGB render target encodes on write
            oAlb = vec4(t.rgb * vCol * uCol, 1.0); oNrm = vec4(normalize(vN) * 0.5 + 0.5, 1.0); }`,
      });
      m.map = map; // makes three set the sampler's colour space
      return m;
    };
    const leaf = mrt(this.atlas.tex, 0xffffff), rock = mrt(rockReady ? this.rockTex : null, rockReady ? 0xffffff : 0x8a8580);
    // ONE render: every view of every variant is an instance, rotated into the view's frame and moved to its tile
    // (orthographic, so turning the tree is the same as moving the camera). Tiles are 2 units = cs px apart.
    const gy = this.impGY, scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(0, gx * N * 2, gy * N * 2, 0, 0.01, 10);
    const d = new V3(), m4 = new THREE.Matrix4(), rot = new THREE.Matrix4(), sc = new THREE.Matrix4(), tr = new THREE.Matrix4(), meshes = [];
    this.vars.forEach((V, i) => {
      const bx = (i % gx) * N, by = Math.floor(i / gx) * N, Rb = V.bR;
      const im = new THREE.InstancedMesh(V.model.geo, V.rock ? rock : leaf, N * N); im.frustumCulled = false;
      for (let fi = 0; fi < N; fi++) for (let fj = 0; fj < N; fj++) {
        hemiOctDec(fi / (N - 1) * 2 - 1, fj / (N - 1) * 2 - 1, d);
        const [fx, fy] = frameBasis(d);
        rot.makeBasis(fx, fy, d).transpose(); // world -> (right, up, towards the viewer)
        m4.makeTranslation((bx + fi) * 2 + 1, (by + fj) * 2 + 1, -5).multiply(sc.makeScale(1 / Rb, 1 / Rb, 1 / Rb)).multiply(rot).multiply(tr.makeTranslation(-V.bC.x, -V.bC.y, -V.bC.z));
        im.setMatrixAt(fi * N + fj, m4);
      }
      scene.add(im); meshes.push(im);
    });
    const prevRT = R.getRenderTarget(), prevAuto = R.autoClear, prevCC = R.getClearColor(new THREE.Color()), prevCA = R.getClearAlpha();
    R.autoClear = false;
    R.setRenderTarget(rt); R.setClearColor(0x2a3a22, 0); R.clear(true, true, false);
    R.render(scene, cam);
    // copy into the depth-less atlas (saves a full-size depth buffer for the rest of the flight); three builds its mipmaps
    const copy = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { tA: { value: rt.textures[0] }, tN: { value: rt.textures[1] } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
      fragmentShader: `precision highp float; uniform sampler2D tA; uniform sampler2D tN; layout(location = 0) out vec4 oA; layout(location = 1) out vec4 oN;
        void main() { ivec2 p = ivec2(gl_FragCoord.xy); oA = texelFetch(tA, p, 0); oN = texelFetch(tN, p, 0); }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), copy), cs2 = new THREE.Scene(); quad.frustumCulled = false; cs2.add(quad);
    R.setRenderTarget(this.impRT); R.render(cs2, cam);
    quad.geometry.dispose(); copy.dispose(); rt.dispose();
    R.setRenderTarget(prevRT); R.autoClear = prevAuto; R.setClearColor(prevCC, prevCA);
    meshes.forEach((m) => m.dispose());
    leaf.dispose(); rock.dispose();
    if (this.impSup) impostorSupport(R, this);
    this.rockCaptured = rockReady; this.captured = true; this.imp.visible = true;
    this.captureMs = performance.now() - t0;
  }

  // ------------------------------------------------ forest map
  // 0..1 how much forest grows at x,z: an injected mask (real land use), the terrain's own forest map, or noise
  forestAt(x, z) {
    if (this.mask) { const v = this.mask(x, z); if (v != null) return v; }
    return this.w.forestAt(x, z);
  }
  // (sharp: a city's mask is traced tree by tree from the photo, parktrees.py: each tree reads it where it stands, not
  // from the cell's 23 m grid, so a line of trees along a path stays on the path's edge and a lawn stays open)
  setForestMask(fn, bare = null) { this.mask = fn || null; this.bare = bare; this.sharp = !!(fn && this.w.loc.city); this.reset(); } // bare(x, z): nothing grows there (a city's pavements)
  // extra trees from outside (e.g. OpenStreamMap): [{ x, z, kind?, scale? }]
  addTrees(list) {
    for (const t of list) {
      const gr = this.kinds[t.kind] || this.kinds.broadleaf || this.kinds.conifer || this.groups[0], key = this.key(Math.floor(t.x / CELL), Math.floor(t.z / CELL));
      let a = this.extra.get(key); if (!a) this.extra.set(key, (a = []));
      a.push(t.x, t.z, t.scale || 0.8 + ((t.x * 7.13 + t.z * 3.7) % 1 + 1) % 1 * 0.4, gr.vars[Math.abs(Math.floor(t.x * 13 + t.z * 7)) % gr.vars.length].idx); this.extraN++;
      const c = this.cells.get(key); if (c) { c.data = null; this.cellChanged(c); }
    }
    this.wantAt = null;
  }
  clearTrees() { this.extra.clear(); this.extraN = 0; this.reset(); }
  reset() { for (const c of this.cells.values()) this.cellChanged(c); this.cells.clear(); this.felled.clear(); this.wantAt = null; this.nearDirty = true; }
  // a cell's trees changed (generated, densified, thinned, dropped): its impostor chunk needs a rebuild
  cellChanged(c) {
    c.ig = this.impGen + 1; // (shown once the impostor job after this change is done: lateNow)
    const ki = Math.floor(c.ci / IMP_CH), kj = Math.floor(c.cj / IMP_CH), bk = Math.floor(ki / IMP_BIG) + ',' + Math.floor(kj / IMP_BIG);
    this.impDirtyCh.add(this.impBig.get(bk) ? 'B' + bk : ki + ',' + kj); this.impDirty = true;
    const N = this.nearImp; if (N && N.at && Math.hypot((c.ci + 0.5) * CELL - N.at.x, (c.cj + 0.5) * CELL - N.at.z) < MID_D + NEAR_PAD + CELL) N.dirty = true;
  }
  // which 3x3 blocks are drawn as one big chunk (far from the camera), with hysteresis; a switch rebuilds the block in
  // its new form, and the old form is removed only once the new one is in (no gap; at most a frame or two drawn twice)
  impBlocks(cam) {
    const S = IMP_BIG * IMP_CH * CELL, seen = new Set();
    for (const c of this.cells.values()) seen.add(Math.floor(c.ci / IMP_CH / IMP_BIG) + ',' + Math.floor(c.cj / IMP_CH / IMP_BIG));
    for (const bk of this.impBig.keys()) if (!seen.has(bk)) this.impBig.delete(bk);
    for (const bk of seen) {
      const [bi, bj] = bk.split(',').map(Number), d = Math.hypot((bi + 0.5) * S - cam.x, (bj + 0.5) * S - cam.z), cur = !!this.impBig.get(bk);
      const want = d > IMP_FAR + (cur ? -600 : 600); if (want === cur) continue;
      this.impBig.set(bk, want); this.impDirty = true;
      if (want) this.impDirtyCh.add('B' + bk); // its small chunks go when it's built
      else { for (let a = 0; a < IMP_BIG; a++) for (let b = 0; b < IMP_BIG; b++) this.impDirtyCh.add((bi * IMP_BIG + a) + ',' + (bj * IMP_BIG + b)); this.impDirtyCh.add('X' + bk); }
    }
  }

  // ------------------------------------------------ placement
  key(i, j) { return i + ',' + j; }
  // a cell's trees (floraGen.js genCellData: the World and this as what it reads)
  genCell(cell, dense) {
    const r = genCellData(this.w, this, cell, dense);
    cell.data = r.data; cell.n = r.n; cell.nBase = r.nBase; cell.nRest = r.nRest; cell.dense = dense; cell.had = !!cell.only; cell.y0 = r.y0; cell.y1 = r.y1;
    cell.tile = this.tileOf(cell); cell.reseat = false; cell.regen = false;
  }
  // ---- cells in the stream pool (#404 step 5: floraWork.js, its trees byte for byte the page's). At a real place, cross-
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
  fwStop() { this.cover?.fwReq?.clear(); this.fwL?.stop(); this.fwL = null; for (const c of this.cells.values()) if (c.fw) { c.fw = null; this.queue.unshift(c); } this.fwBusy?.clear(); if (this.fwDone) this.fwDone.length = 0; }
  // a lane's first job: what the cells read (init), then the ground and the layout's active chunks
  fwPrep(L) {
    if (L.st.init) return; L.st.init = true;
    L.postMessage(this.fwInit()[0]); L.st.g = this.fwL.pool.groundTo(L.W, this.w); // (the ground: the worker's one, posted once a worker, pool.js)
  }
  // (and tools/test/jobs/floraworker.js's own worker)
  fwInit() {
    const W = this.w, fl = W.loc.flora, C = this.mask ? W.real.cover : null, LY = W.layout;
    return [{ type: 'init', seed: W.loc.seed, wl: W.waterLevel, biome: { id: this.bid, snowline: fl ? fl.snowline : W.loc.snowline, q: this.q }, vars: this.groups.map((g) => g.vars.map((v) => v.idx)), T: { base: this.T.base, cand: this.T.cand },
      grass: this.cover?.P ? this.cover.grassInit() : null,
      fl: fl ? { h: fl.h.toString(), wl: fl.wl } : null, keep: this.keep, towns: W.net.towns.map((t) => ({ c: { x: t.c.x, z: t.c.z }, size: t.size })), roads: W.roadHash, cover: C ? { x0: C.x0, z0: C.z0, size: C.size, n: C.n, d: C.d } : null, sharp: !!(C && this.sharp) },
    { type: 'ground', data: W.ground.data(), chunks: LY ? [...LY.active.values()].map((c) => LY.physData(c)) : [] }];
  }
  // a cell the worker can make: in the core (its fine and coarse grids are the worker's), or past it on a built outer
  // tile (pool.js sends those too); one reaching onto a tile not built yet comes back (fwNo) and is made here
  fwFits(c) { return this.tileOf(c) !== undefined; }
  // cells to a free lane (false: none free)
  fwSend(cs) {
    const L = this.fwL.claim('flora', FW_JOBS); if (!L) return false;
    this.fwPrep(L);
    const id = ++this.fwId; for (const c of cs) c.fw = id;
    this.fwBusy.set(id, { L, cs });
    L.postMessage({ type: 'cells', id, cells: cs.map((c) => ({ ci: c.ci, cj: c.cj, key: c.key, d: c.d, dense: c.wantDense, only: !!c.only, extra: this.extra.get(c.key) || null, exFar: this.exFar.get(c.key) ?? null })) });
    return true;
  }
  fwReply(d, L) {
    if (d.dead) { console.warn('[flora worker]', d.why); this.fwStop(); return; }
    const b = this.fwBusy.get(d.id); if (!b) return; this.fwBusy.delete(d.id); this.fwL?.release(b.L);
    if (d.err) { console.warn('[flora worker]', d.err); this.fwStop(); return; }
    if (d.tufts) { this.cover.fwBack(d); return; } // (grass cells: GroundCover)
    for (const o of d.outs) { o.id = d.id; this.fwDone.push(o); }
  }
  // a cell back from the worker made the cell's trees (Flora's bare mask and the real rivers applied here: floraWork.js);
  // false: not wanted as it came any more (dropped or made again: nothing; past the core, or wanted at the other
  // density now: queued again, for the page or the next job)
  fwInstall(o) {
    const c = this.cells.get(o.key);
    if (!c || c.fw !== o.id) return false;
    c.fw = null;
    if (o.page || c.wantDense !== o.dense || !!c.only !== o.only) { if (o.page) c.fwNo = true; this.queue.unshift(c); return false; }
    const r = this.fwFilter(o);
    c.data = r.data; c.n = r.n; c.nBase = r.nBase; c.nRest = r.nRest; c.dense = o.dense; c.had = o.only; c.y0 = r.y0; c.y1 = r.y1;
    c.tile = this.tileOf(c); c.reseat = false; c.regen = false;
    this.cellChanged(c); if (c.d < this.T.lo + 600) this.nearDirty = true;
    return true;
  }
  // a worker's cell with Flora's bare mask and the real rivers applied: { data, n, nBase, y0, y1 } as genCellData's
  fwFilter(o) {
    const T = this.T, real = this.w.real, rivers = !!(real && real.riverHash?.size), bare = this.bare, D = o.data, cid = o.cid, n = o.n;
    let data = D, cnt = n, nBase = o.nBase, y0 = o.y0, y1 = o.y1;
    let nr = 0; const filt = !!(bare || rivers);
    if (filt) {
      const keep = new Uint8Array(n); let last = -2, ok = true, k = 0, kb = 0, kf = 0; y0 = Infinity; y1 = -Infinity;
      for (let q = 0; q < n; q++) {
        const id = cid[q];
        if (id < 0) ok = true; // (-1 a fixed tree, -2 a near-only fixed tree: genCellData)
        else if (id !== last) { const x = D[q * STRIDE], z = D[q * STRIDE + 2]; ok = !(bare && bare(x, z)) && !(rivers && real.waterAt(x, z, 16) != null); }
        last = id; if (!ok) continue;
        keep[q] = 1; k++; if (id === -2) nr++; if (id === -1) kf++; if (id === -1 || (id >= 0 && id < T.base)) kb++;
        const y = o.ys[q]; if (y < y0) y0 = y; if (y > y1) y1 = y; // (the height as genCellData had it, before Float32: the same y0 / y1)
      }
      if (k < n) { data = new Float32Array(k * STRIDE); let w = 0; for (let q = 0; q < n; q++) if (keep[q]) { data.set(D.subarray(q * STRIDE, q * STRIDE + STRIDE), w * STRIDE); w++; } }
      cnt = k; nBase = Math.max(o.dense ? kb : k, kf); // (genCellData's: the instances before candidate T.base (all of a sparse cell's), at least the fixed ones)
    }
    return { data, n: cnt, nBase, nRest: filt ? nr : o.nRest || 0, y0, y1 };
  }
  // The outer tile under a cell was rebuilt at another detail (or re-streamed): instead of generating the cell again,
  // move each tree by how much the ground moved under it, old tile -> new tile (the old tile's heights stay readable
  // after its mesh is gone). Generating whole cells again here made the far forest fall behind at speed, ~400 cells at a
  // time whenever a tile changed level. (All of a cell's trees sit on one tile: 20 cells span a tile exactly.)
  reseat(cell) {
    const T = this.w.tiles, old = cell.tile, nw = this.tileOf(cell), d = cell.data, n = cell.n;
    cell.reseat = false; if (!nw || !old || !d) { cell.data = null; return; }
    let y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < n * STRIDE; k += STRIDE) {
      const x = d[k], z = d[k + 2]; d[k + 1] += T.sample(x, z, nw) - T.sample(x, z, old);
      if (d[k + 1] < y0) y0 = d[k + 1]; if (d[k + 1] > y1) y1 = d[k + 1];
    }
    cell.y0 = y0; cell.y1 = y1; cell.tile = nw;
  }
  tileOf(cell) { // the outer terrain tile a cell sits on (null inside the core map)
    const T = this.w.tiles; if (!T) return null;
    const ti = Math.floor(cell.ci * CELL / T.size), tj = Math.floor(cell.cj * CELL / T.size);
    if (T.inCore(ti, tj)) return null;
    return T.tiles.get(T.key(ti, tj)) || undefined; // undefined: tile not streamed in yet
  }
  // called by TerrainTiles whenever it may have built or dropped tiles: re-plan only if the set really changed
  tilesChanged(tiles) {
    if (!tiles) { this.tilesDirty = true; return; }
    const ids = this.tileIds || (this.tileIds = new WeakMap());
    let sig = 0, n = 0;
    for (const t of tiles.values()) { let id = ids.get(t); if (!id) ids.set(t, (id = ++this.tileSerial || (this.tileSerial = 1))); sig = (sig * 31 + id) | 0; n++; }
    if (sig !== this.tileSig || n !== this.tileN) {
      this.tileSig = sig; this.tileN = n;
      // (#469: the tiles built or dropped since: only the cells on them looked at again (tileRects, update), not a whole
      // plan of every cell round the camera)
      const now = new Set(tiles.values()), was = this.tileSet; this.tileSet = now;
      if (!was) { this.tilesDirty = true; return; }
      for (const t of now) if (!was.has(t)) (this.tileTouched ||= []).push(t);
      for (const t of was) if (!now.has(t)) (this.tileTouched ||= []).push(t);
    }
  }

  // the cells on tiles just built or dropped (TerrainTiles' tiles: i, j, by its size): re-seated where the ground under
  // them changed, queued where they were waiting for it (as plan() would)
  replanTiles(L) {
    const TS = this.w.tiles.size, q = new Set(this.queue);
    for (const t of L) for (let i = Math.floor(t.i * TS / CELL); i < Math.ceil((t.i + 1) * TS / CELL); i++) for (let j = Math.floor(t.j * TS / CELL); j < Math.ceil((t.j + 1) * TS / CELL); j++) {
      const c = this.cells.get(this.key(i, j)); if (!c) continue;
      if (c.data && c.tile && c.tile !== this.tileOf(c)) c.reseat = true;
      if ((!c.data || c.reseat || c.regen) && !q.has(c)) { c.wantDense = c.d < this.T.dense * (this.perfLevel >= 2 ? 0.6 : 1); q.add(c); }
    }
    this.queue = [...q].sort((a, b) => a.d - b.d);
  }
  // decide which cells should exist, dense or sparse, around the camera
  plan(cam) {
    const T = this.T, k = this.perfLevel >= 2 ? 0.6 : 1, Rd = T.dense * k, Rf = Math.min(T.far * k, this.canopy?.on ? this.canopy.startR + CELL / 2 : Infinity); // (no cells past the far canopy's start)
    const S = this.street, Rs = S ? Math.max(Rf, STREET_R * k) : Rf; // (past Rf: cells with street trees, only those)
    const i0 = Math.floor((cam.x - Rs) / CELL), i1 = Math.floor((cam.x + Rs) / CELL), j0 = Math.floor((cam.z - Rs) / CELL), j1 = Math.floor((cam.z + Rs) / CELL);
    const want = [];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const d = Math.hypot((i + 0.5) * CELL - cam.x, (j + 0.5) * CELL - cam.z); if (d > Rs) continue;
      const key = this.key(i, j), only = d > Rf; if (only && !S.at.has(key)) continue;
      const dense = d < Rd; let c = this.cells.get(key);
      if (!c) { c = { ci: i, cj: j, key, data: null, n: 0, nBase: 0, dense: false, tile: null }; this.cells.set(key, c); }
      c.mark = this.frame; c.d = d; c.only = only;
      const sn = d < STREET_NEAR; if (c.sn !== sn) { c.sn = sn; if (c.data && c.nRest) this.cellChanged(c); } // (its near-only street trees in or out of its impostor chunk)
      if (c.data && c.had !== only) c.regen = true; // (crossed Rf: made again with or without its own trees)
      if (c.data && c.tile && c.tile !== this.tileOf(c)) c.reseat = true; // the ground under it was re-meshed: re-seat its trees
      if (c.data && !dense && c.dense) { c.dense = false; c.n = c.nBase; c.nRest = 0; c.data = c.data.slice(0, c.nBase * STRIDE); this.cellChanged(c); }
      if (!c.data || (dense && !c.dense) || c.reseat || c.regen) { c.wantDense = dense; want.push(c); }
    }
    for (const [key, c] of this.cells) if (c.mark !== this.frame && c.d > Rs * 1.05) { this.cells.delete(key); this.cellChanged(c); }
    this.impBlocks(cam);
    // sparse far layer first everywhere close, then densify nearest-first
    this.queue = want.sort((a, b) => a.d - b.d);
  }
  update(cam, budgetMs) {
    this.frame++;
    if (!this.captured && this.atlas.ready && !this.core) this.capture(); /* (New mode: the core's layer captures, and sets captured) */
    if (this.canopy) { this.canopy.update(cam, STEP.on ? Infinity : 1); if (this.canopyOn !== this.canopy.on) { this.canopyOn = this.canopy.on; this.wantAt = null; } } // (the switch: the trees' reach again)
    if (!this.wantAt || this.wantAt.distanceToSquared(cam) > 150 * 150 || this.tilesDirty) { this.tilesDirty = false; this.tileTouched = null; this.wantAt = cam.clone(); this.plan(cam); }
    else if (this.tileTouched) { const L = this.tileTouched; this.tileTouched = null; this.replanTiles(L); }
    if (this.captured && !this.rockCaptured && this.rockTex.image && this.rockTex.image.width && !this.core) this.capture();
    // time-sliced generation
    const t0 = performance.now(), budget = budgetMs ?? (!this.started ? 40 : this.queue.length || this.impJob || this.impDirty ? grant('flora', this.T.budget) : this.T.budget); this.started = true; // (the frame's share of streaming, frameBudget.js; the first frame's 40 ms: behind the loading screen)
    // a cell is only started if it should fit in what's left of the budget (one is always allowed): overrunning the
    // budget by a whole cell is what made a streaming frame miss the display's refresh. Under the test stepper
    // (stepClock.js): 2 cells per ms of budget instead, whatever the machine (Low 4 a step, 80 on the first)
    let done = 0;
    if (STEP.on && this.fwL) this.fwStop(); // (under the test stepper every cell on the page: what's in a worker given up)
    if (STEP.on) this.fwL = undefined; // (fw() looks again once the stepper's off)
    const FWL = !STEP.on ? this.fw() : null, batch = [];
    while (this.fwDone?.length && performance.now() - t0 < budget) this.fwInstall(this.fwDone.shift()); // (cells back from the workers, within the share)
    while (this.queue.length && (STEP.on ? done < budget * 2 : performance.now() - t0 + (done ? this.cellMs : 0) < budget)) {
      const c = this.queue.shift();
      if (!this.cells.has(c.key) || c.fw) continue; // (c.fw: in a worker now)
      if (this.tileOf(c) === undefined) continue; // outer tile not built yet: try again when it is
      const t1 = performance.now();
      if (c.reseat && c.data && !(c.wantDense && !c.dense)) { this.reseat(c); this.cellChanged(c); if (c.d < this.T.lo + 600) this.nearDirty = true; continue; } // (cheap: not counted in cellMs)
      if (FWL && !c.fwNo && !(c.reseat && c.data) && this.fwFits(c)) { batch.push(c); if (batch.length >= FW_BATCH) { const b = batch.splice(0); if (!this.fwSend(b)) { this.queue.unshift(...b); break; } } continue; } // (to the workers; none free: the rest wait)
      this.genCell(c, c.wantDense); done++;
      this.cellMs += (performance.now() - t1 - this.cellMs) * 0.2; // typical cost of one cell (EMA)
      this.cellChanged(c); if (c.d < this.T.lo + 600) this.nearDirty = true;
    }
    if (batch.length && !this.fwSend(batch)) this.queue.unshift(...batch);
    this.updateNear(cam); this.updateNearImp(cam);
    if (!this.impJob && this.impDirty && this.frame - this.lastImp > 12) this.impJob = this.updateImpostors();
    if (this.impJob) {
      const t1 = performance.now(), b2 = Math.max(1.2, budget - (t1 - t0)); this.impUp = 0;
      const more = slice(b2, 8); // (stepper: 8 slices of ~8000 impostors a step)
      while (more()) { const r = this.impJob.next(); if (r.done) { this.impJob = null; this.impTouched = true; break; } /* (placeImpostors below sets the new chunks' counts: a job begun and done in one frame left them at 0 until the camera moved 20 m) */ if (r.value === 'frame') break; }
    }
    spent('flora');
    // (the impostor chunks' near/far form: by distance at 2.5 km with 150 m to spare, so again once the camera's moved
    // 20 m, or the chunks were rebuilt (their counts set afresh), #469)
    const pa = this.placeAt; if (this.impJob || this.impTouched || !pa || (cam.x - pa.x) ** 2 + (cam.y - pa.y) ** 2 + (cam.z - pa.z) ** 2 > 400) { this.impTouched = !!this.impJob; this.placeAt = { x: cam.x, y: cam.y, z: cam.z }; this.placeImpostors(cam); }
    this.cover.update(cam);
  }
  // (High, Ultra) how far the full models reach: T.lo, less where the trees within it are more than T.models (a forest has ten
  // times a city's), from the cells' counts; eased, so the change to the stand-ins never moves past many trees at once
  modelReach(cam) {
    const top = this.T.lo * ((this.perfLevel || 0) >= 2 ? 0.7 : 1), R = top + CELL, near = [];
    for (let i = Math.floor((cam.x - R) / CELL); i <= Math.floor((cam.x + R) / CELL); i++) for (let j = Math.floor((cam.z - R) / CELL); j <= Math.floor((cam.z + R) / CELL); j++) {
      const c = this.cells.get(this.key(i, j)); if (c?.data) near.push([Math.hypot((i + 0.5) * CELL - cam.x, (j + 0.5) * CELL - cam.z), c.dense ? c.n : c.nBase]);
    }
    near.sort((a, b) => a[0] - b[0]);
    let n = 0, want = top; for (const [d, k] of near) { n += k; if (n > this.T.models) { want = Math.min(top, Math.max(this.T.near * 1.5, d)); break; } }
    const v = this.loCut.value; this.loCut.value = this.nearAt0 ? v + Math.max(-60, Math.min(60, want - v)) : want; this.nearAt0 = true;
  }
  // full models for trees within the LOD distance (+ margin; the shader hides the ones past it exactly)
  updateNear(cam) {
    const step = this.T.models ? 45 : 20; if (!this.nearDirty && this.nearAt && this.nearAt.distanceToSquared(cam) < step * step) return;
    this.nearDirty = false; this.nearAt = cam.clone();
    if (this.T.models) this.modelReach(cam);
    const lo = this.loCut.value + step + 15, lo2 = lo * lo, nr = Math.min(this.T.near, this.loCut.value * 0.7), nr2 = nr * nr;
    for (const V of this.vars) V.nNear = V.nHi = 0;
    const i0 = Math.floor((cam.x - lo) / CELL), i1 = Math.floor((cam.x + lo) / CELL), j0 = Math.floor((cam.z - lo) / CELL), j1 = Math.floor((cam.z + lo) / CELL);
    const vars = this.vars, L = [], wedges = !!this.T.models;
    // (#567) front to back, so the nearer crowns write depth first and the ones behind fail the depth test unshaded
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = this.cells.get(this.key(i, j)); if (!c || !c.data) continue;
      const d = c.data, n = c.dense ? c.n : c.nBase;
      for (let k = 0; k < n; k++) { const o = k * STRIDE, dd = (d[o] - cam.x) ** 2 + (d[o + 1] - cam.y) ** 2 + (d[o + 2] - cam.z) ** 2; if (dd <= lo2) L.push({ d, o, dd, w: wedges ? wedgeOf(d[o] - cam.x, d[o + 2] - cam.z) : 0 }); }
    }
    L.sort((a, b) => a.w - b.w || a.dd - b.dd); // (T.models: by wedge round the camera first, so the core can leave out the ones not in view, layers/flora.js vegBlocks)
    for (let pass = 0; pass < 2; pass++) {
      let overflow = false;
      {
        for (const { d, o, dd } of L) {
          const x = d[o], y = d[o + 1], z = d[o + 2];
          const V = vars[d[o + 4]], near = dd < nr2, which = near ? 'near' : 'hi', idx = near ? V.nNear++ : V.nHi++, m = V[which];
          if (idx >= m.instanceMatrix.count) { overflow = true; continue; }
          const s = d[o + 3], cy = Math.cos(d[o + 5]) * s, sy = Math.sin(d[o + 5]) * s, e = m.instanceMatrix.array, b = idx * 16;
          e[b] = cy; e[b + 1] = 0; e[b + 2] = -sy; e[b + 3] = 0; e[b + 4] = 0; e[b + 5] = s; e[b + 6] = 0; e[b + 7] = 0;
          e[b + 8] = sy; e[b + 9] = 0; e[b + 10] = cy; e[b + 11] = 0; e[b + 12] = x; e[b + 13] = y; e[b + 14] = z; e[b + 15] = 1;
          // per-tree colour: brightness and a slight warm / cool shift (same formula as the impostors)
          const yw = d[o + 5], tq = (((yw * 7.31) % 1) + 1) % 1, tw = (((yw * 3.17) % 1) + 1) % 1 - 0.5, tn = 0.82 + 0.36 * tq, ca = m.instanceColor.array;
          ca[idx * 3] = tn * (1 + tw * 0.22); ca[idx * 3 + 1] = tn; ca[idx * 3 + 2] = tn * (1 - tw * 0.22);
        }
      }
      if (!overflow) break;
      for (const V of vars) { if (V.nNear > V.near.instanceMatrix.count) this.grow(V, 'near', V.nNear * 1.5 | 0); if (V.nHi > V.hi.instanceMatrix.count) this.grow(V, 'hi', V.nHi * 1.5 | 0); V.nNear = V.nHi = 0; }
    }
    for (const V of vars) for (const [m, n] of [[V.near, V.nNear], [V.hi, V.nHi]]) { m.count = n; m.visible = n > 0; if (n) upload(m, n); }
  }
  // the near trees' plain models in for the shadow maps (on: true) and their detailed ones back after. Three builds the
  // frame's draw list (with each mesh's geometry) before it draws the shadow maps, and the shadow maps take each mesh's
  // geometry when they draw it, so the swap round renderer.shadowMap.render changes the shadows only (hookShadows)
  shadowSwap(on) { for (const V of this.vars) if (V.geoSh) V.near.geometry = on ? V.geoSh : V.model.geo; }
  // Chunks entirely beyond SMALL_FAR skip their small things (stored last): no re-upload, just a shorter draw
  placeImpostors(cam) {
    for (const [key, ch] of this.impCh) {
      const sp = ch.B.g.boundingSphere, d = Math.hypot(sp.center.x - cam.x, sp.center.y - cam.y, sp.center.z - cam.z) - sp.radius;
      const far = d > SMALL_FAR + (ch.far ? 0 : 150); // (hysteresis; a far chunk is always wholly past SMALL_FAR)
      if (far !== ch.far) { ch.far = far; ch.B.g.instanceCount = far ? ch.nBig : ch.n; if (ch.B.g4) ch.B.g4.instanceCount = ch.B.g.instanceCount; }
      const on = ch.B.g.instanceCount > 0; // (Low: a chunk draws its trees past MID_D only (the near ones: updateNearImp); 50 m to spare as the camera moves 20 m between these)
      ch.mesh.visible = on && (this.impSup ? d + 2 * sp.radius > MID_D - 50 : true);
    }
  }
  // Every tree as one impostor quad (the shader collapses the ones inside the full-model range, and small ones far
  // away), grouped in spatial chunks. Only chunks whose cells changed are rebuilt; each is swapped in whole (its
  // count and upload flagged once it's filled). A generator: a slice at a time, and at most ~3 MB of uploads a frame.
  *updateImpostors() {
    this.impDirty = false; this.lastImp = this.frame; const gen = ++this.impGen;
    const vars = this.vars, keys = [...this.impDirtyCh]; this.impDirtyCh.clear();
    let budget = 0;
    const drop = (k) => { const ch = this.impCh.get(k); if (ch) { this.imp.remove(ch.mesh); ch.B.g.dispose(); ch.B.g4?.dispose(); this.impN -= ch.n; this.impCh.delete(k); } };
    for (const key of keys) {
      // 'B'+block: a far block as one chunk; 'X'+block: drop a block's big chunk (its small chunks were just rebuilt); else a small chunk
      if (key[0] === 'X') { if (!this.impBig.get(key.slice(1))) drop('B' + key.slice(1)); continue; }
      const big = key[0] === 'B', [ki, kj] = (big ? key.slice(1) : key).split(',').map(Number), list = [], span = big ? IMP_BIG * IMP_CH : IMP_CH;
      if (big !== !!this.impBig.get(big ? key.slice(1) : Math.floor(ki / IMP_BIG) + ',' + Math.floor(kj / IMP_BIG))) continue; // stale: the block switched form since
      let cnt = 0;
      for (let i = ki * span; i < (ki + 1) * span; i++) for (let j = kj * span; j < (kj + 1) * span; j++) {
        const c = this.cells.get(this.key(i, j)); if (!c || !c.data) continue;
        list.push(c); cnt += c.dense ? c.n - (c.sn ? 0 : c.nRest || 0) : c.nBase;
      }
      let ch = this.impCh.get(key);
      if (!cnt) { drop(key); if (big) for (let a = 0; a < IMP_BIG; a++) for (let b = 0; b < IMP_BIG; b++) drop((ki * IMP_BIG + a) + ',' + (kj * IMP_BIG + b)); continue; }
      if (!ch) {
        const B = this.impBuf(Math.ceil(cnt * 1.3)), mesh = this.core ? coreMesh(this.impGeo(B)) : new THREE.Mesh(this.impGeo(B), this.impFarMat || this.impMat); mesh.visible = false; /* (placeImpostors shows it once it has a count, #474) */
        mesh.renderOrder = FLORA_ORDER; this.imp.add(mesh); this.impCh.set(key, (ch = { B, mesh, n: 0 }));
      }
      // filled into scratch arrays over several slices, then copied into the chunk's buffers in one go: the chunk keeps
      // drawing (and, if it was off screen, uploading) its old content consistently until then
      const T = this.impTmp; if (T.pos.length < cnt * 4) { T.pos = new Float32Array(cnt * 4 * 1.3 | 0); T.data = new Float32Array(cnt * 2 * 1.3 | 0); }
      const P = T.pos, D = T.data;
      // trees first, then the small things: a chunk that is all far away just draws fewer (see placeImpostors)
      let n = 0, nBig = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, ext = 0;
      for (let pass = 0; pass < 2; pass++) {
        for (const c of list) {
          const d = c.data, m = c.dense ? c.n - (c.sn ? 0 : c.nRest || 0) : c.nBase;
          for (let k = 0; k < m; k++) {
            const o = k * STRIDE, V = vars[d[o + 4]]; if (V.small !== (pass === 1)) continue;
            const x = d[o], y = d[o + 1], z = d[o + 2], sc = d[o + 3];
            P[n * 4] = x; P[n * 4 + 1] = y; P[n * 4 + 2] = z; P[n * 4 + 3] = pass ? -sc : sc; D[n * 2] = d[o + 4]; D[n * 2 + 1] = d[o + 5]; n++;
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
            const e = V.ext * sc; if (e > ext) ext = e;
          }
          if ((budget += m + 8) > 8000) { budget = 0; yield; }
        }
        if (!pass) nBig = n;
      }
      const B = n > ch.B.cap ? this.impBuf(Math.ceil(n * 1.3)) : ch.B, g = B.g;
      B.pos.set(P.subarray(0, n * 4)); B.data.set(D.subarray(0, n * 2));
      g.boundingSphere.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      g.boundingSphere.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + ext;
      for (const a of [g.attributes.iPos, g.attributes.iData]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
      if (B !== ch.B) { ch.B.g.dispose(); ch.B.g4?.dispose(); ch.B = B; ch.mesh.geometry = this.impGeo(B); }
      this.impN += n - ch.n; ch.n = n; ch.nBig = nBig; ch.far = null; // placeImpostors sets the count
      if (big) for (let a = 0; a < IMP_BIG; a++) for (let b = 0; b < IMP_BIG; b++) drop((ki * IMP_BIG + a) + ',' + (kj * IMP_BIG + b)); // the block's small chunks, now drawn by this one
      if ((this.impUp += n * 24) > 3e6) yield 'frame'; // spread big re-uploads over frames
    }
    this.impShown = gen;
  }
  // flight_perf's lateness (main.js lateSample): of the cells within D m of (x, z), those with no trees drawn yet (no data,
  // or not in their impostor chunk yet: late), and those nearer than the dense radius not drawn dense yet (thin)
  lateNow(x, z, D) {
    const Rd = this.T.dense * (this.perfLevel >= 2 ? 0.6 : 1), R = Math.max(D, Rd);
    let late = 0, thin = 0;
    for (const c of this.cells.values()) {
      const d = Math.hypot((c.ci + 0.5) * CELL - x, (c.cj + 0.5) * CELL - z); if (d > R) continue;
      const shown = !!c.data && c.ig <= this.impShown;
      if (d <= D && !shown) late++;
      if (d < Rd && !(shown && c.dense)) thin++;
    }
    return { late, thin, q: this.queue.length };
  }
  setPerf(level) {
    this.perfLevel = level;
    this.loCut.value = this.T.lo * (level >= 2 ? 0.7 : 1);
    this.wantAt = null; this.nearDirty = true; this.impDirty = true;
    this.cover.setPerf(level);
  }
  // stats for the test kit / debugging
  stats() {
    let cells = 0, trees = 0; for (const c of this.cells.values()) if (c.data) { cells++; trees += c.dense ? c.n : c.nBase; }
    let models = 0; for (const V of this.vars) models += V.nNear + V.nHi;
    return { buildMs: Math.round(this.buildMs), captureMs: Math.round(this.captureMs || 0), variants: this.vars.length, cells, trees, models, impostors: this.impN, impChunks: this.impCh.size, grass: this.cover.grass?.count || 0, impAtlas: this.impRT ? `${this.impRT.width}x${this.impRT.height}` : `${this.impW}x${this.impH}`, oct: this.oct };
  }
  hit(p) {
    const c = this.cells.get(this.key(Math.floor(p.x / CELL), Math.floor(p.z / CELL))); if (!c || !c.data) return null;
    const d = c.data, n = c.dense ? c.n : c.nBase;
    for (let k = 0; k < n; k++) {
      const o = k * STRIDE, V = this.vars[d[o + 4]]; if (!V.hit) continue;
      const dx = p.x - d[o], dz = p.z - d[o + 2], s = d[o + 3], rr = Math.max(1.2, V.model.R * s * 0.5);
      if (dx * dx + dz * dz > rr * rr) continue;
      const id = c.key + ':' + k; let t = this.felled.get(id);
      if (!t) t = [d[o], d[o + 1], d[o + 2], V.model.H * s, rr];
      if (p.y < t[1] + t[3] && p.y > t[1]) { this.felled.set(id, t); return t; } // caller flattens t[3] once hit
    }
    return null;
  }
  // Tree trunks within r of (x, z), for someone on foot (walker.js): [x, y, z, trunk radius, height] each, into out. Unlike
  // hit() it marks nothing (hit() files every tree it touches as hit) and its radius is the trunk's, not the crown's.
  // A tree flattened by a crash (its height cut, see hit) is no longer in the way.
  trunks(x, z, r, out = []) {
    out.length = 0;
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      const c = this.cells.get(this.key(i, j)); if (!c || !c.data) continue;
      const d = c.data, n = c.dense ? c.n : c.nBase;
      for (let k = 0; k < n; k++) {
        const o = k * STRIDE, V = this.vars[d[o + 4]]; if (!V.hit) continue;
        const dx = d[o] - x, dz = d[o + 2] - z, s = d[o + 3], tr = Math.min(0.5, Math.max(0.12, V.model.R * s * 0.07));
        if (dx * dx + dz * dz > (r + tr) ** 2) continue;
        const t = this.felled.get(c.key + ':' + k), H = t ? t[3] : V.model.H * s; if (H < 1) continue;
        out.push([d[o], d[o + 1], d[o + 2], tr, H]);
      }
    }
    return out;
  }
  // its World gone (World.dispose): freed now, not when the next flight's Flora is made (lastFlora held it, and through it
  // the whole World, in the hangar)
  gone() { if (lastFlora !== this) return; lastFlora = null; this.dispose(); }
  dispose() {
    this.canopy?.dispose(); this.impRT?.dispose(); this.impSup?.dispose?.(); this.impSolidMat?.dispose(); this.impFarMat?.dispose(); this.nearImp?.B.g.dispose(); for (const ch of this.impCh?.values() || []) { ch.B.g.dispose(); ch.B.g4?.dispose(); } this.impWarm?.geometry.dispose(); this.impMat?.dispose(); this.cover?.dispose();
    for (const m of Object.values(this.mats || {})) m?.dispose();
    for (const V of this.vars || []) { V.model.geo.dispose(); V.geo0?.dispose(); }
  }
}

// ---------------------------------------------------------------- ground cover
// Photo grass tufts (tinted with the ground's own colour) in clumps, meadow flowers, ferns under the trees,
// desert scrub, in 16 m cells around the camera.
class GroundCover {
  constructor(flora) {
    this.f = flora; const W = flora.w; this.P = GRASS[W.qName] || null; this.level = 0;
    this.cells = new Map(); this.at = null;
    if (!this.P) return;
    this.R = { value: this.P.R };
    const mat = new THREE.MeshStandardMaterial({ map: flora.atlas.tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, FOG, { uGR: this.R, uTransl: { value: 0.8 } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uGR;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 gp = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
          transformed *= smoothstep(uGR, uGR * 0.72, distance(gp, cameraPosition));
          float gs = sin(uTime * 1.9 + gp.x * 0.35 + gp.z * 0.21) + 0.4 * sin(uTime * 3.7 + gp.z * 0.5);
          transformed.xz += vec2(gs, gs * 0.6) * 0.12 * transformed.y;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTransl;')
        .replace('#include <alphatest_fragment>', `{ vec2 mt = vMapUv * vec2(textureSize(map, 0)); vec2 dx = dFdx(mt), dy = dFdy(mt);
            diffuseColor.a *= 1.0 + max(0.0, 0.5 * log2(max(max(dot(dx, dx), dot(dy, dy)), 1e-8))) * 0.12; }
          #include <alphatest_fragment>`)
        .replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + TRANSLUCENCY_GLSL);
      terrainShadowed(sh);
};
    mat.customProgramCacheKey = () => 'groundcover2';
    this.mat = mat;
    // crossed cards, normals straight up so they light like the ground; split: each card shows a different slice of the strip
    const tuft = (uv, w, h, n = 3, split = 1) => {
      const b = new GB(), up = new V3(0, 1, 0), c = new THREE.Color(1, 1, 1);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI + k * 0.4, ax = new V3(Math.cos(a) * w / 2, 0, Math.sin(a) * w / 2), sl = k % split, du = (uv[2] - uv[0]) / split;
        b.quad(new V3(Math.cos(a + 1.6) * w * 0.15 * (k - 1), h / 2, Math.sin(a + 1.6) * w * 0.15 * (k - 1)), ax, new V3(0, h / 2, 0), [uv[0] + du * sl, uv[1], uv[0] + du * (sl + 1), uv[3]], c, () => up);
      }
      const g = b.build(); g.deleteAttribute('color'); return g;
    };
    const desert = !!W.loc.desert;
    this.desert = desert;
    this.grass = new THREE.InstancedMesh(tuft(UV.grass, 0.75, 0.6, 4, 4), mat, this.P.cap);
    this.extra = new THREE.InstancedMesh(desert ? tuft(UV.scrub, 1.6, 0.8) : tuft(UV.flower, 1.1, 0.55), mat, Math.ceil(this.P.cap / 4));
    this.fern = new THREE.InstancedMesh(tuft(UV.fern, 1.4, 1.1, 2), mat, Math.ceil(this.P.cap / 5));
    for (const m of [this.grass, this.extra, this.fern]) {
      m.frustumCulled = false; m.count = 0; m.receiveShadow = W.qName === 'high' || W.qName === 'ultra'; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
      flora.group.add(m);
    }
  }
  setPerf(level) { this.level = level; this.at = null; }
  // ---- cells in the stream pool (#404 step 5: floraWork.js 'tufts', the same grassCell), on flora's lanes (Flora.fw):
  // a cell inside the core (its ground the worker's), GW_BATCH a job, one job at once; the page's own tests on return
  grassInit() { const st = this.straw || (this.straw = this.desert ? lin(0.42, 0.33, 0.17) : lin(0.32, 0.36, 0.14)); return { per: this.P.per, desert: this.desert, straw: [st.r, st.g, st.b], snowline: this.f.w.loc.snowline }; }
  gwFits(ci, cj) { const G = this.f.w.ground, lo = -G.half + 20, hi = -G.half + G.hR * G.hStep - 20; return ci * 16 > lo && cj * 16 > lo && (ci + 1) * 16 < hi && (cj + 1) * 16 < hi; }
  gwSend(list) {
    const F = this.f, L = F.fwL.claim('grass', 1); if (!L) return false;
    F.fwPrep(L);
    const id = ++F.fwId; F.fwBusy.set(id, { L, cs: [] });
    for (const [ci, cj] of list) this.fwReq.set(ci + ',' + cj, id);
    L.postMessage({ type: 'tufts', id, cells: list.map(([ci, cj]) => { const o = this.genIn(ci, cj, false); return { key: ci + ',' + cj, ci, cj, cc: o.cc, F: o.F }; }) });
    return true;
  }
  fwBack(d) {
    for (const o of d.outs) {
      if (this.fwReq.get(o.key) !== d.id) continue; this.fwReq.delete(o.key);
      if (o.page) { (this.gwNo ||= new Set()).add(o.key); continue; } // (past the core: on the page)
      this.cells.set(o.key, this.fwFilter(o)); this.pending = true; // (drawn from the next update)
    }
  }
  // a worker's cell with the page's own tests applied (genIn's water, bare, runway): what gen makes
  fwFilter(o) {
    const t = this.genHooks(), apt = Math.abs(o.ci * 16 - 140) < 800 && Math.abs(o.cj * 16) < 1500, out = {};
    for (const [a, b] of [['g', 'gc'], ['e', 'ec'], ['f', 'fc']]) {
      const M = o[a], C = o[b], X = o.xz[a], n = M.length / 16, keep = [];
      for (let q = 0; q < n; q++) { const x = X[q * 2], z = X[q * 2 + 1]; if ((t.water && t.water(x, z)) || (t.bare && t.bare(x, z)) || (apt && t.runway(x, z))) continue; keep.push(q); }
      if (keep.length === n) { out[a] = M; out[b] = C; continue; }
      const M2 = new Float32Array(keep.length * 16), C2 = new Float32Array(keep.length * 3);
      keep.forEach((q, w) => { M2.set(M.subarray(q * 16, q * 16 + 16), w * 16); C2.set(C.subarray(q * 3, q * 3 + 3), w * 3); });
      out[a] = M2; out[b] = C2;
    }
    return out;
  }
  // one 16 m cell: instance matrices + colours for its tufts
  gen(ci, cj) { return grassCell(this.f.w, ci, cj, this.genIn(ci, cj)); } // (floraGen.js: the stream pool's too)
  // what grassCell reads that only the page has: the corners' ground colours (World.baseColor: the imagery, the
  // streamed tiles', the airport's infield), the forest at the middle; and the page's own tests (w: false: left out,
  // for a worker's cell, applied when it comes back: fwFilter)
  genIn(ci, cj, w = true) {
    const W = this.f.w, CS = 16, x0 = ci * CS, z0 = cj * CS;
    const cc = [0, 1].flatMap((b) => [0, 1].map((a) => { const x = x0 + a * CS, z = z0 + b * CS, h = W.sampleGrid(x, z), s = 1 - 6 / Math.hypot(W.sampleGrid(x + 6, z) - h, 6, W.sampleGrid(x, z + 6) - h); return W.baseColor(x, z, h, s, new THREE.Color()); }));
    const st = this.straw || (this.straw = this.desert ? lin(0.42, 0.33, 0.17) : lin(0.32, 0.36, 0.14));
    return { cc: cc.flatMap((c) => [c.r, c.g, c.b]), F: this.f.forestAt(x0 + CS / 2, z0 + CS / 2), per: this.P.per, desert: this.desert, straw: [st.r, st.g, st.b], snowline: W.loc.snowline,
      ...(w ? this.genHooks() : { water: null, bare: null, runway: null }) };
  }
  // the page's own tests (grassCell's water, bare, runway)
  genHooks() { const W = this.f.w; return { water: W.real ? (x, z) => W.real.waterAt(x, z, 10) != null : null, bare: this.f.bare, runway: (x, z) => W.groundAt(x, z).type === 'runway' }; }
  update(cam) {
    if (!this.P) return;
    const W = this.f.w, agl = cam.y - Math.max(W.sampleGrid(cam.x, cam.z), W.waterLevel);
    const on = this.level < 2 && agl < this.P.agl;
    this.grass.visible = this.extra.visible = this.fern.visible = on; if (!on) return;
    const R = this.P.R * (this.level >= 1 ? 0.7 : 1); this.R.value = R;
    const CS = 16, ci = Math.floor(cam.x / CS), cj = Math.floor(cam.z / CS), key = ci + ',' + cj + ':' + R;
    if (this.at === key && !this.pending) return;
    this.at = key; this.pending = false;
    const rc = Math.ceil(R / CS), more = slice(2.5, 48), list = [], FL = !STEP.on ? this.f.fwL : null, ask = []; // (stepper: 48 new cells a step)
    if (!this.fwReq) this.fwReq = new Map(); if (STEP.on && this.fwReq.size) this.fwReq.clear(); // (under the test stepper every cell here: what's in a worker forgotten)
    for (let i = ci - rc; i <= ci + rc; i++) for (let j = cj - rc; j <= cj + rc; j++) {
      const dx = Math.max(0, Math.abs((i + 0.5) * CS - cam.x) - CS / 2), dz = Math.max(0, Math.abs((j + 0.5) * CS - cam.z) - CS / 2);
      if (dx * dx + dz * dz > R * R) continue;
      const k = i + ',' + j; let c = this.cells.get(k);
      if (!c && FL && !this.gwNo?.has(k) && this.gwFits(i, j)) { if (!this.fwReq.has(k) && ask.length < GW_BATCH && more()) ask.push([i, j]); this.pending = true; continue; } // (to the workers: drawn once back)
      if (!c) { if (!more()) { this.pending = true; continue; } c = this.gen(i, j); this.cells.set(k, c); }
      c.used = this.at; list.push(c);
    }
    if (ask.length && !this.gwSend(ask)) this.pending = true;
    if (this.cells.size > list.length * 3) for (const [k, c] of this.cells) if (c.used !== this.at) this.cells.delete(k);
    for (const [m, a, b] of [[this.grass, 'g', 'gc'], [this.extra, 'e', 'ec'], [this.fern, 'f', 'fc']]) {
      const cap = m.instanceMatrix.count; let n = 0;
      for (const c of list) { const cnt = Math.min(c[a].length / 16, cap - n); if (cnt <= 0) break; m.instanceMatrix.array.set(c[a].subarray(0, cnt * 16), n * 16); m.instanceColor.array.set(c[b].subarray(0, cnt * 3), n * 3); n += cnt; }
      m.count = n; if (n) upload(m, n);
    }
  }
  dispose() { this.cells.clear(); this.mat?.dispose(); for (const m of [this.grass, this.extra, this.fern]) m?.geometry.dispose(); }
}
