// Shared shader upgrades: height fog with sun in-scattering, terrain splatting, water, foliage sway.
import * as THREE from 'three';
import { PLANET } from './sky.js';
import { setLook } from './matLook.js';

// ---------- global height fog ----------
// One shared set of uniforms, attached by reference to every built-in material at compile time,
// so the world can update them once per frame.
export const FOG = {
  fogSunDir: { value: new THREE.Vector3(0, 1, 0) },
  fogSunColor: { value: new THREE.Color(1, 0.9, 0.7) },
  fogBase: { value: 0 },
  fogFalloff: { value: 1 / 900 },
  fogLin: { value: 0.00008 },
  uTime: { value: 0 },
  // aerial perspective: distant things fade towards the actual sky colour in their direction (sky-view LUT),
  // with blue light scattered in sooner than red
  skyLUT: { value: null },
  fogSkyMix: { value: 0 },
  fogExt: { value: new THREE.Vector3(1, 1, 1) },
  // distance (m) by which everything has faded fully into the haze: the edge of the far terrain
  fogEnd: { value: 1e9 },
  // flying high (space.js): 0 near the ground (none of this runs), 1 from ~16 km up. Things below the camera then take the
  // real air between them and us from the sky-view table, and the edge of the world fades into the planet (its ground map).
  fogSpace: { value: 0 }, fogGMap: PLANET.gmap,
  // Low (#480: the fog was ~a fifth of a tablet's pixel time, gpu_bench no_fog -23%): 1 = the height fog worked out per
  // vertex (its colour and amount, applyHeightFog's sums without the from-space part) and interpolated, for every
  // material that takes three's fog (installFog). From high up (fogSpace > 0) the pixels take the full fog again. A
  // uniform (the same branch for the whole draw), so a tier change needs no recompile. main.js sets it. 2: the per-vertex
  // sums as they were before #480 round 6 (gpuBench.js's fog_prev variant: what the cheaper ones save on the player's GPU)
  fogVtx: { value: 0 },
  // Low (#480 round 7, World with qName 'low'): the world's fog is a FogLite (a THREE.Fog with near -1), so every material
  // that takes three's fog compiles the linear-fog programs, and installFog's chunks make those the cheapest height fog
  // (fogLite below): per vertex, no sky-table read, two varyings, one multiply-add per pixel. The haze's colour around the
  // horizon is a curve fitted to the sky table (sky.js Atmosphere.fitRing), mixed with the fog colour per frame (kern/air.h).
  // fogLite 1 while such a world is up (0: materials without the shared uniforms take no fog rather than garbage).
  fogLite: { value: 0 },
  // (the haze's sums a frame, FogLite's fogLiteV's: kern/air.h)
  // Low (#480 round 7): no reflection environment (scene.environment null: its cube reads were ~7% of a tablet's frame);
  // the Standard/Physical materials take a sky-and-ground stand-in instead (installFog's lights_fragment_maps): the
  // horizon, zenith and ground colours the environment is drawn from (World.updateEnv), envLiteK its intensity (0: off).
  // (Here because every material's hook already attaches FOG.)
  envLiteK: { value: 0 }, envLiteHz: { value: new THREE.Color() }, envLiteZen: { value: new THREE.Color() }, envLiteGnd: { value: new THREE.Color() },
};

// The world's fog at Low: a linear THREE.Fog to three (its programs differ from FogExp2's) whose near of -1 tells the
// shaders it is the height fog's cheap form (installFog), not a plain linear fog (the hangar's). density is the haze
// as on a FogExp2 (navLights.js reads it).
export class FogLite extends THREE.Fog {
  constructor(color) { super(color, -1, 1); this.density = 0.00005; this.isFogLite = true; }
}
// the sky's colour just above the horizon by direction, as fitted from the sky table (sky.js Atmosphere.fitRing):
// a + b c + k c^2 + p max(c, 0)^8, c the cosine of the angle from the sun's azimuth; z the zenith's
export const FOG_RING = { a: new THREE.Color(0.55, 0.67, 0.82), b: new THREE.Color(0, 0, 0), k: new THREE.Color(0, 0, 0), p: new THREE.Color(0, 0, 0), z: new THREE.Color(0.2, 0.35, 0.7) };
// the haze over the ground as seen from high up, for FogLite (Atmosphere.readGround fills it from the sky table): its
// colour by azimuth as the ring's a + b c + k c^2 + p max(c, 0)^8, and tau the whole air column's optical depth (green)
export const LITE_SPACE = { a: new THREE.Color(0.75, 0.69, 0.7), b: new THREE.Color(-0.15, -0.14, -0.135), k: new THREE.Color(0.09, 0.085, 0.082), p: new THREE.Color(0, 0, 0), tau: 0.125, alt: 0 }; // (alt: the height, km, it was read from; 0: not yet)


// Low (#480): what the lean materials (buildings.js BLD_LEAN, terrainMaterial's TERRAIN_LEAN) share. uLeanSky: the sky's
// light (the hemisphere light's sky colour, set each frame by buildings.js updateBuildingLights), uLeanK: x the sky
// ambient that stands in for the reflection environment's light (Lambert, no IBL), y / z the buildings' glass / window
// sky, w the ground's sky ambient. Matched to the full materials by eye.
// Low's ground sheen (#566): the full ground material (Standard, roughness 0.93) reflects a little of the light it gets,
// a grey layer about 1.2% of the sun's light on it (its broad highlight) and ~0.8% of the sky's, whatever the colour under
// it; Lambert has none. On dark ground (forest, shaded slopes: most of Lauterbrunnen) that layer is as bright as the
// photo's red, so without it Low's valleys came out ~2x too saturated and teal where Medium's read natural. In the lean
// materials' lights_fragment_maps, after the sky light: the sun's part is the direct light the albedo got (its
// directDiffuse over the albedo: no light loop of its own), the sky's the indirect irradiance's brightness. ALU only.
export const LEAN_U = { uLeanSky: { value: new THREE.Color(0.5, 0.62, 0.8) }, uLeanK: { value: new THREE.Vector4(2, 0.12, 0.3, 3.5) } };

// ---------- terrain material ----------
// patch=true: the near-camera patch and the streamed outer tiles, which skip the ground-detail area (skipRect, set on
// the patch's own material only); patch='detail': the ground-detail mesh itself (World.updateDetail), lit by its own
// normals (the baked normal map is the grid's: it has no embankments); otherwise the coarse core mesh, which skips
// the patch area (its own skipRect). Core, patch and tiles share one program: the same code, a uniform apart (#501).
// the tunnels' tubes near the camera (World.update fills these): the ground doesn't draw inside them, so where the
// terrain mesh's coarse triangles dip into a tube near its portal the tube is seen, not grass (#228)
// tubeBox: every listed tube's box (x0, z0, x1, z1, its radius in), tubeY: the heights a point inside one can have
// (lowest - 0.6, highest + 5.9): a pixel outside skips the loop (#480: up to 24 tubes a pixel, every ground pixel)
export const TUBES = { tubeBox: { value: new THREE.Vector4(1e9, 1e9, -1e9, -1e9) }, tubeY: { value: new THREE.Vector2(1e9, -1e9) }, tubeN: { value: 0 }, tubeA: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) }, tubeB: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) } };
const NO_COVER = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType); NO_COVER.needsUpdate = true;
export function terrainMaterial(maps, patch = false) {
  const detail = patch === 'detail';
  // Low (#480: the ground was most of a tablet's GPU time per pixel after the buildings): Lambert (no PBR, no reflection
  // environment), one photo-detail read (terrainTex.js), no city paving pattern, the fog per vertex (FOG.fogVtx)
  const lean = !!maps.detailU?.tLean?.value;
  const mat = lean ? new THREE.MeshLambertMaterial() : new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0 });
  const real = !!maps.detailU?.satHi; // real-world location: satellite imagery replaces the baked ground colour
  const U = { albedoTex: { value: maps.albedo }, normTex: { value: maps.normal }, shadowTex: { value: maps.shadow },
    tOrig: { value: maps.orig }, tSpan: { value: maps.span }, sOrig: { value: maps.sOrig || maps.orig }, sSpan: { value: maps.sSpan || maps.span },
    shadowOn: { value: maps.shadowOn ?? 1 }, skipRect: { value: new THREE.Vector4(1e9, 1e9, -1e9, -1e9) }, ...maps.detailU,
    coverTex: { value: maps.city?.tex ?? NO_COVER }, coverR: { value: maps.city?.rect ?? new THREE.Vector3(0, 0, 0) } }; // (no city: coverR.z = 0 switches the paving off)
  mat.userData.U = U;
  // real-world: no beach detail and no baked hydrology (the imagery has both); keeps the terrain within 16 texture
  // units with Ultra's extra shadow maps. Elsewhere the baked rivers/lakes map is one more sampler (see world.js).
  // A city's paved open ground (CITY_GLSL) is a uniform, not a define: as a define, the streamed tiles (no city) were a
  // second program the loading screen never compiled (#242). Per-place switches stay uniforms for that reason (#273).
  mat.defines = { ...(real ? { TERRAIN_NO_SAND: '' } : { TERRAIN_LAND: '' }), ...(lean ? { TERRAIN_LEAN: '' } : {}) };
  // a place's rock relief (placeLook.js rock.relief: rockRel.y > 0) on its steep rock: ROCK_RELIEF the level (rockRelief)
  // (no city has rock relief: with it the city's paving (its cover map's sampler) is left out, so Ultra's terrain stays
  // within 16 texture units with the relief's)
  if (real && !maps.city && U.rockRel?.value.y > 0) { mat.userData.rockRelief = true; U.rockRelTex = { value: reliefTex() }; setRockRelief([mat], reliefLevel(lean)); }
  setLook(mat, () => (detail ? 'terrain3-detail-' : 'terrain3-') + // (core and patch: the same program, only skipRect's value differs, #501)
    (real ? 'real' : maps.detailU?.key || '') + (lean ? '-lean' : '') + (mat.defines.ROCK_RELIEF ? '-rr' + mat.defines.ROCK_RELIEF : ''), [FOG, TUBES, U, LEAN_U]);
  return mat;
}

// Rock relief (#565/#566: "bump mapping"): the walls' ledges, beds and cracks as a tilt of the normal, so they catch the
// sun. tex/rock/relief.png (tools/realworld/rockrelief.py): a tiling height field's slopes on the wall's plane, R along
// the wall (joints), G up it for the canyon's ledges, B for Lauterbrunnen's limestone beds (128 flat, 255 a slope of 2).
// Projected on steep rock by the wall's world axis (u along it, v the rock layers' altitude, as rockBands' ledges, so
// the canyon's painted ledges and their relief line up), tilting the normal by the slope: the same whichever way a wall
// faces. rockRel (placeLook.js rock.relief): x 1 / the tile's height (m), y the strength, z the distance (m) it's gone
// by, w the limestone's share (0 the canyon's ledges). Levels (ROCK_RELIEF, a define set at load: Settings > Rock relief,
// gpu_bench's no_relief): 1 one read, the wall's nearer world axis (Low); 2 two reads blended by the facing (Medium+).
export const ROCK_RELIEF = { level: 'auto' }; // (main.js: settings.rockRelief)
export const ROCK_RELIEF_LOW = 1; // (Auto's level at Low)
export const reliefLevel = (lean) => (ROCK_RELIEF.level === 'auto' || ROCK_RELIEF.level == null ? (lean ? ROCK_RELIEF_LOW : 2) : +ROCK_RELIEF.level);
let RELIEF_TEX = null;
function reliefTex() {
  if (RELIEF_TEX) return RELIEF_TEX;
  if (typeof document === 'undefined') { RELIEF_TEX = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); RELIEF_TEX.needsUpdate = true; return RELIEF_TEX; } // (Node: flat)
  const t = new THREE.TextureLoader().load('tex/rock/relief.png'); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 1;
  return (RELIEF_TEX = t);
}
// the relief's level on these materials (those with a rock table: userData.rockRelief; 0 off): their programs change
export function setRockRelief(mats, level) {
  for (const m of mats) { if (!m?.userData?.rockRelief) continue; const was = m.defines.ROCK_RELIEF || 0; if (level > 0) m.defines.ROCK_RELIEF = level; else delete m.defines.ROCK_RELIEF; if ((m.defines.ROCK_RELIEF || 0) !== was) m.needsUpdate = true; }
}

// the photo already has the light and shadow of the moment it was taken (satSun): take some of that out, so the
// game's own sun does the shading, and lift it to the game's ground brightness (also layout/runtime.js groundFade: the
// fine layout's streets turned to the ground's look towards its edge)
export const ROCK_N = 10; // (rock layers per place at most: placeLook.js)

// Real-world locations (src/realworld.js): two nested squares of satellite imagery, the detailed one fading into
// the coarse one at its edge. Mipmapped, so from high up it stays smooth. Past the coarse square (and across its last
// few km, satFarR.w) the ground's own baked albedo takes over: the streamed tiles bake it from the imagery streamed
// at runtime (geostream.js), brightened by the same gain, so that is taken back out. (No smeared edge row: #151.)

// A city's open ground (the lots, plazas, pedestrian streets and gaps between buildings: cover.png 0, at the pavements'
// level, roads.js cityGround) is paved near the camera: concrete slabs 3 m square, a shade off one to the next, darker
// joints, a little grime. Not where the photo is green (yards and street trees the land cover doesn't map as parks),
// and not far off, where the aerial photo (the streets, roofs and plazas as they really look) is the better picture.

// ---------- water ----------
// Two materials share one set of uniforms (o.U): the big plane (open water, and the core's fully-wet grid cells) and,
// with o.shore, the core's shore mesh (World.buildShoreWater), whose edge is the shoreline itself. o.lite (Low, #480):
// the reflection only the sky's horizon and zenith colours (no sky-table read, no clouds in it), FogLite's haze.
export function waterMaterial(o) {
  const U = o.U || {
    // ground heights for the shore, shallows and foam: the fine baked grid (World.heightTex), relative to the water level
    fineTex: { value: o.fine.tex }, fineGrid: { value: o.fine.grid },
    outerTex: { value: null }, outerOrigin: { value: new THREE.Vector2(0, 0) }, outerSize: { value: 1 }, nrm: { value: o.normal }, waterLevel: { value: o.level },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 1, 1) }, skyZen: { value: new THREE.Color(0.3, 0.5, 0.8) },
    skyHor: { value: new THREE.Color(0.7, 0.8, 0.9) }, amb: { value: 1 }, deepCol: { value: new THREE.Color(o.deep) }, shallowCol: { value: new THREE.Color(o.shallow) },
    sandCol: { value: new THREE.Color(o.sand) }, fogColor: { value: new THREE.Color(0, 0, 0) }, foamAmt: { value: o.foam ?? 1 }, rough: { value: 0.35 }, reef: { value: o.reef ?? 0 },
    // tile-grid cells known to be dry land all over (farfield.js): no water drawn there at all
    farMask: { value: null }, farMaskOrigin: { value: new THREE.Vector2() }, farMaskSize: { value: 0 }, farCell: { value: 1 },
  };
  if (!o.U) Object.assign(U, FOG);
  const mat = new THREE.ShaderMaterial({
    uniforms: U, defines: { ...(o.shore ? { WATER_SHORE: '' } : {}), ...(o.vdepth ? { WATER_VDEPTH: '' } : {}), ...(o.lite ? { WATER_LITE: '' } : {}), ...((o.reef ?? U.reef.value) > 0 ? { WATER_REEF: '' } : {}) }, // (vdepth: the ground's depth under each vertex given (aDepth), not read from the fine grid: the baked layout's water, layout/runtime.js)
    });
  mat.userData.U = U; mat.userData.lite = !!o.lite;
  return mat;
}

