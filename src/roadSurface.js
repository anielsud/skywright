// How a road is marked (roadStyle) and the roads' photographs (CC0 ambientCG, tex/roads/, tools/roads/bake_textures.py) the ground's materials take (soilK.js).
// A road ribbon (the airport's landside road: kern/airport.h) carries uv = (metres across from its centre line, metres along it) and rinfo = (half width,
// style, seed). style packs what is painted on it (roadStyle): centre line kind + 8 * edge line + 32 * lanes each way.
// Markings follow each place's own rules, from the photos (see the PR for #228):
//   ch (Swiss Alps): light grey asphalt; 15 cm white lines; a dashed white centre line on main roads (6 m dash, 12 m
//     gap; 3 m / 6 m in towns), solid white edge lines on the main roads, nothing on village streets and lanes.
//   us (New York, Arizona): darker blacktop with tar-sealed cracks; 10-15 cm lines; a double yellow centre line on
//     two-way roads (with dashed passing stretches out in the country), white edge lines, dashed white lane lines
//     (3 m dash, 9 m gap: MUTCD's 10 ft / 30 ft); city avenues as one-way, several lanes.
//   fr (French Polynesia): white lines, a dashed centre line (3 m / 10 m), pale coral-sand asphalt.
import * as THREE from 'three';

export const REGION = { alpine: 'ch', lauterbrunnen: 'ch', nyc: 'us', canyon: 'us', islands: 'fr' };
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
export function tex(name, srgb) {
  if (cache.has(name)) return cache.get(name);
  const t = loader.load(`tex/roads/${name}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  cache.set(name, t); return t;
}
