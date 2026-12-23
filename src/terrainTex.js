// Photo detail for the ground: CC0 aerial texture sets from Poly Haven (polyhaven.com, CC0, by Rob Tuytel et al.)
// in tex/. Used by both the baked core terrain and the streamed outer tiles. The macro colour (location palette,
// snowline, forests, fields) still comes from the baked albedo / vertex colours; the photos add structure and relief:
// each texture is divided by its own average colour so it modulates the macro colour rather than replacing it.
import * as THREE from 'three';

const SETS = {
  alpine: { ground: 'aerial_grass_rock', rock: 'aerial_rocks_02' },
  islands: { ground: 'aerial_grass_rock', rock: 'aerial_rocks_02' },
  canyon: { ground: 'dry_ground_rocks', rock: 'cliff_side' },
};
const SAND = 'aerial_beach_01';
const cache = new Map();
const loader = new THREE.TextureLoader();
function tex(name, srgb) {
  if (cache.has(name)) return cache.get(name);
  const t = loader.load(`tex/${name}.jpg`, typeof createImageBitmap !== 'function' ? undefined : (t) => { // (unpacked away from the page: as an image it was unpacked again, on the page, at its upload)
    const im = t.image, have = (b) => { t.image = b; t.needsUpdate = true; }; t.image = null; createImageBitmap(im, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).then(have, () => have(im)); });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  cache.set(name, t); return t;
}

// Uniforms for a location. waterLevel drives the beach (sand) band. The land-map uniforms (rivers, lakes) are filled
// in by World.landUniforms.
export function terrainDetailUniforms(locId, waterLevel, snowline = 99999, quality = 'medium') {
  const s = SETS[locId] || SETS.alpine;
  const U = {
    gD: { value: tex(s.ground + '_d', true) }, gN: { value: tex(s.ground + '_n') },
    rD: { value: tex(s.rock + '_d', true) }, rN: { value: tex(s.rock + '_n') },
    sD: { value: tex(SAND + '_d', true) }, sN: { value: tex(SAND + '_n') },
    tWater: { value: waterLevel }, tDetail: { value: 1 }, tSnow: { value: snowline },
    // stochastic (hex-tile) sampling of the ground photos kills visible repeats; 3x the texture reads, so laptop tiers only
    tHex: { value: quality === 'high' || quality === 'ultra' ? 1 : 0 },
    tLean: { value: quality === 'low' ? 1 : 0 }, // (Low: the lean ground material, shaders.js terrainMaterial: TERRAIN_LEAN, #480)
    tVarnish: { value: locId === 'canyon' ? 1 : 0 }, // desert varnish streaks down the canyon walls
    landTex: { value: null }, landOn: { value: 0 }, landDry: { value: 0 }, landOrig: { value: new THREE.Vector2() }, landSpan: { value: 1 },
    waterTint: { value: new THREE.Color(...(WATER[locId] || WATER.alpine)) },
  };
  Object.defineProperty(U, 'key', { value: locId, enumerable: false });
  return U;
}
// river / lake body colour (linear): glacial milky teal in the Alps, clear green on the islands, silty in the desert
const WATER = { alpine: [0.035, 0.085, 0.085], islands: [0.02, 0.07, 0.065], canyon: [0.06, 0.06, 0.04] };
export const TEXTURE_FILES = [...new Set(Object.values(SETS).flatMap((s) => [s.ground, s.rock]).concat(SAND))].flatMap((n) => [`tex/${n}_d.jpg`, `tex/${n}_n.jpg`]);

// GLSL: terrainDetail(world pos, macro world normal, macro colour, out colour multiplier, out normal).
// Ground and sand are projected from above (2 scales, to break up tiling); rock is triplanar with
// whiteout normal blending (Ben Golus), so cliffs aren't smeared.
