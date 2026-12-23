// Road surface materials (#228): photo asphalt (CC0 ambientCG, tex/roads/, tools/roads/bake_textures.py) tinted per
// region, with the markings drawn in metres by the shader (crisp up close, averaging out to the right grey with
// distance instead of shimmering), worn paint, darker polished wheel tracks, crack sealing on worn blacktop, patch
// repairs and a ragged tarmac edge; and the gravel shoulders either side fading into the ground.
//
// Every road ribbon carries uv = (metres across from its centre line, metres along it) and rinfo = (half width,
// style, seed). style packs what is painted on it (roadStyle): centre line kind + 8 * edge line + 32 * lanes each way.
// Markings follow each place's own rules, from the photos (see the PR for #228):
//   ch (Swiss Alps): light grey asphalt; 15 cm white lines; a dashed white centre line on main roads (6 m dash, 12 m
//     gap; 3 m / 6 m in towns), solid white edge lines on the main roads, nothing on village streets and lanes.
//   us (New York, Arizona): darker blacktop with tar-sealed cracks; 10-15 cm lines; a double yellow centre line on
//     two-way roads (with dashed passing stretches out in the country), white edge lines, dashed white lane lines
//     (3 m dash, 9 m gap: MUTCD's 10 ft / 30 ft); city avenues as one-way, several lanes.
//   fr (French Polynesia): white lines, a dashed centre line (3 m / 10 m), pale coral-sand asphalt.
import * as THREE from 'three';
import { FOG } from './shaders.js';
import { setLook } from './matLook.js';

export const REGION = { alpine: 'ch', lauterbrunnen: 'ch', nyc: 'us', canyon: 'us', islands: 'fr' };
const LOOK = {
  // asphalt tint (linear), how worn (cracks, faded paint), line width, dash/gap (country, town), shoulder gravel tint
  ch: { tint: [0.235, 0.228, 0.215], wear: 0.25, lw: 0.15, dash: [6, 12, 3, 6], yellow: false, gravel: [0.42, 0.41, 0.39] },
  us: { tint: [0.13, 0.125, 0.118], wear: 0.7, lw: 0.13, dash: [3, 9, 3, 9], yellow: true, gravel: [0.48, 0.40, 0.31] },
  fr: { tint: [0.2, 0.192, 0.18], wear: 0.45, lw: 0.12, dash: [3, 10, 3, 10], yellow: false, gravel: [0.55, 0.52, 0.45] },
};
// a place's region's look (the baked layout's materials, layout/runtime.js, follow today's roads')
export const regionLook = (id) => LOOK[REGION[id]] || LOOK.ch;
// centre line kinds
const C_NONE = 0, C_DASH = 1, C_DOUBLE = 2, C_LANES = 3; // C_LANES: one-way, dashed white lane lines only
// edge: 0 none, 1 white both sides, 2 / 3: one carriageway of a divided road, its median on the +x / -x side (US:
// yellow there, white outside; elsewhere white both sides)
export function roadStyle(region, rd, city) {
  const w = rd.width, narrow = w < 6.2 || rd.lane;
  // lanes each way: OSM's lanes where mapped, else from the width
  const perDir = (two) => (rd.lanes ? Math.max(1, Math.round(rd.lanes / (two ? 2 : 1))) : two ? (w >= 13 ? 2 : 1) : w >= 10 ? 3 : w >= 6.5 ? 2 : 1);
  // one-way (OSM's oneway: a divided road's carriageway, most of Manhattan's streets): lane lines only; the left edge
  // (US: yellow, MUTCD) is -x when traffic runs along the road's points (+x is the driver's right), +x when against
  const ow = rd.oneway || (rd.median ? (rd.median > 0 ? -1 : 1) : 0);
  if (ow) { const lanes = Math.min(3, perDir(false)); return (lanes > 1 ? C_LANES : C_NONE) + 8 * (ow > 0 ? 3 : 2) + 32 * lanes; }
  let center = C_NONE, edge = 0;
  const lanes = Math.min(3, perDir(true));
  if (region === 'us') { if (!narrow) { center = C_DOUBLE; edge = city ? (rd.kind === 'highway' ? 1 : 0) : 1; } }
  else if (!narrow && rd.kind !== 'street') { center = C_DASH; edge = region === 'ch' && w >= 7 ? 1 : 0; }
  else if (!narrow && region !== 'ch') center = C_DASH;
  return center + 8 * edge + 32 * lanes;
}

const loader = new THREE.TextureLoader(), cache = new Map();
function tex(name, srgb) {
  if (cache.has(name)) return cache.get(name);
  const t = loader.load(`tex/roads/${name}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  cache.set(name, t); return t;
}
export const ROAD_TEXTURE_FILES = ['tex/roads/asphalt_d.jpg', 'tex/roads/asphalt_n.jpg', 'tex/roads/gravel_d.jpg', 'tex/roads/sidewalk_d.jpg'];

// Low (lean, #480): the road surfaces without their noise (fbm: flat), the tarmac without its normal map
const leanDefs = (mat, lean) => { if (lean) mat.defines = { ...(mat.defines || {}), ROAD_LEAN: '' }; };

// The tarmac. region: 'ch' | 'us' | 'fr'.
// Street lamps at night (world.js applyLighting: rLamp 0 by day, 1 with every lamp on): their pools of light on the
// tarmac and the pavements, staggered either side of the road about every 28 m (New York's lamp posts, from the night
// photos); far away the pools average into a lit line, so from the air a city's streets draw its grid. All of a
// city's streets; elsewhere the village streets only, dimmer.
export const ROAD_U = { rLamp: { value: 0 } };
export function tarmacMaterial(region, { city = false, layout = false, lean = false } = {}) {
  const L = LOOK[region] || LOOK.ch;
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  const U = { rD: { value: tex('asphalt_d', true) }, rN: { value: tex('asphalt_n') }, rTint: { value: new THREE.Color(...L.tint) }, rWear: { value: L.wear },
    rLW: { value: L.lw }, rDash: { value: new THREE.Vector4(...L.dash) }, rYellow: { value: L.yellow ? 1 : 0 }, rRegion: { value: { ch: 0, us: 1, fr: 2 }[region] ?? 0 },
    rLit: { value: city ? 1 : region === 'ch' ? 0.35 : 0.12 }, rCity: { value: city ? 1 : 0 }, rLay: { value: layout ? 1 : 0 }, rLamp: ROAD_U.rLamp }; // (rLay: a baked layout's bridges and tunnels: the layout's own tarmac, runtime.js roadMat, so the road doesn't change at their ends, #358)
  mat.userData.U = U;
  setLook(mat, 'tarmac4-' + region + (lean ? '-lean' : ''), [FOG, U]);
  leanDefs(mat, lean);
  return mat;
}

// The gravel shoulders (the verges either side of the tarmac): a band of gravel and dust whose outer part breaks up
// into the ground beside it (dithered, so no sorting of transparent strips).
export function shoulderMaterial(region, { lean = false } = {}) {
  const L = LOOK[region] || LOOK.ch;
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const U = { gD: { value: tex('gravel_d', true) }, gTint: { value: new THREE.Color(...L.gravel) } };
  mat.userData.U = U;
  setLook(mat, 'shoulder2-' + region + (lean ? '-lean' : ''), [FOG, U]);
  leanDefs(mat, lean);
  return mat;
}

// A city's pavements (#228): a granite kerb 15 cm up from the gutter, then concrete slabs (1.5 m, with their joints) to
// the building line. uv = (metres across from the road's centre line, metres along); rinfo as the tarmac's (half width);
// rjunc as the tarmac's: the pavement stops at a junction's clearance, where the crossing is, on the side(s) its mouth is on.
export function sidewalkMaterial({ lean = false } = {}) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
  const U = { sD: { value: tex('sidewalk_d', true) }, rLamp: ROAD_U.rLamp };
  mat.userData.U = U;
  setLook(mat, 'sidewalk3' + (lean ? '-lean' : ''), [FOG, U]);
  leanDefs(mat, lean);
  return mat;
}

// The ways off the street network (roads.js rd.minor) and the plazas, one material for both of their looks (one draw a
// road tile): paving (pedestrian streets, squares and paved footpaths: pavers with sanded joints, no markings, flush
// with the ground) or gravel (farm tracks: compacted gravel with two wheel ruts and a grassy crown, ragged edges).
// (Alleys and other asphalt ones are drawn with the tarmac, with nothing painted.) uv = (metres across, metres along)
// on a ribbon, world (x, z) on a plaza; rinfo as the tarmac's: half width (a plaza: 1e4, no edge band), the look (1
// paving, 2 gravel: roadnet.js SURF), seed; rjunc as the tarmac's (where it meets a street). The pavers follow each place's look: New York's
// grey concrete pavers (60 x 30 cm, running bond), granite setts in the Swiss villages (16 x 12 cm), pale pavers in
// Bora Bora.
const PAVING = {
  ch: { tint: [0.45, 0.42, 0.38], size: [0.16, 0.12], vary: 0.28, joint: 0.5 },
  us: { tint: [0.50, 0.49, 0.47], size: [0.6, 0.3], vary: 0.12, joint: 0.35 },
  fr: { tint: [0.58, 0.55, 0.50], size: [0.4, 0.2], vary: 0.14, joint: 0.35 },
};
export function pathMaterial(region, { lean = false } = {}) {
  const L = LOOK[region] || LOOK.ch, P = PAVING[region] || PAVING.ch;
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); // (under a street's tarmac, -4, where the two overlap: the street's mouth)
  const U = { pD: { value: tex('sidewalk_d', true) }, gD: { value: tex('gravel_d', true) }, pTint: { value: new THREE.Color(...P.tint) }, gTint: { value: new THREE.Color(...L.gravel) },
    pSize: { value: new THREE.Vector2(...P.size) }, pVary: { value: P.vary }, pJoint: { value: P.joint }, rLamp: ROAD_U.rLamp };
  mat.userData.U = U;
  setLook(mat, 'path3-' + region + (lean ? '-lean' : ''), [FOG, U]);
  leanDefs(mat, lean);
  return mat;
}
