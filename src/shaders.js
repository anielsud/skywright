// Shared shader upgrades: height fog with sun in-scattering, terrain splatting, water, foliage sway.
import * as THREE from 'three';
import { TERRAIN_DETAIL_GLSL } from './terrainTex.js';
import { SKY_LOOKUP_GLSL, PLANET } from './sky.js';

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
  // horizon is a curve fitted to the sky table (sky.js Atmosphere.fitRing), mixed with the fog colour per frame (setLiteFog).
  // fogLite 1 while such a world is up (0: materials without the shared uniforms take no fog rather than garbage).
  fogLite: { value: 0 },
  fogLA: { value: new THREE.Vector3() }, fogLB: { value: new THREE.Vector3() }, fogLC: { value: new THREE.Vector3() }, fogLP: { value: new THREE.Vector3() }, fogLZ: { value: new THREE.Vector3() },
  fogLExt: { value: new THREE.Vector3(1, 1, 1) }, fogLGlow: { value: new THREE.Vector3() }, fogLSunH: { value: new THREE.Vector2(1, 0) }, fogLE0: { value: 1 }, fogLF: { value: new THREE.Vector2(0, 0.818) },
  // (FogLite) the height term's falloff (x, 1/m), base (y, m), haze per metre (z) and the least mean density it counts (w):
  // the haze's near the ground, the whole air column's from high up (setLiteFog)
  fogLH: { value: new THREE.Vector4(1 / 900, 0, 0.00008, 0.3) },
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
// Per frame at Low (World.update): fogTarget's sums that don't depend on the point, done once here: the ring and zenith
// mixed with the fog colour by the sky mix, the 3-colour extinction, the sun glow's weight, the camera's height term.
export function setLiteFog(fogColor, camY) {
  const sm = FOG.fogSkyMix.value * (fogColor.r + fogColor.g + fogColor.b > 1e-4 ? 1 : 0), u = 1 - sm, R = FOG_RING;
  FOG.fogLA.value.set(fogColor.r * u + R.a.r * sm, fogColor.g * u + R.a.g * sm, fogColor.b * u + R.a.b * sm);
  FOG.fogLB.value.set(R.b.r * sm, R.b.g * sm, R.b.b * sm); FOG.fogLC.value.set(R.k.r * sm, R.k.g * sm, R.k.b * sm); FOG.fogLP.value.set(R.p.r * sm, R.p.g * sm, R.p.b * sm);
  FOG.fogLZ.value.set(fogColor.r * u + R.z.r * sm, fogColor.g * u + R.z.g * sm, fogColor.b * u + R.z.b * sm);
  const e = FOG.fogExt.value; FOG.fogLExt.value.set(1 + (e.x - 1) * sm, 1 + (e.y - 1) * sm, 1 + (e.z - 1) * sm).multiplyScalar(Math.LOG2E);
  const fend = Math.max(FOG.fogEnd.value, 1); FOG.fogLF.value.set(1 / (fend * 0.55), 0.45 / 0.55);
  const g = FOG.fogSunColor.value; FOG.fogLGlow.value.set(g.r, g.g, g.b).multiplyScalar(1 - sm * 0.6);
  const sd = FOG.fogSunDir.value, hl = Math.hypot(sd.x, sd.z); FOG.fogLSunH.value.set(hl > 1e-4 ? sd.x / hl : 1, hl > 1e-4 ? sd.z / hl : 0);
  // From high up (#531 round 2: space.js fogSpace, 6 to 16 km) the same programs give the air column between the ground
  // and us, as applyHeightFog's from-space part does with the sky table: the air thins 8 km per e-fold, so with that as
  // the falloff, sea level as the base and no least density, fogLiteV's od is the column's optical depth between the
  // point and the camera (plane-parallel: tau (m(p) - m(cam)) / -vd.y), its colour the haze over the ground seen from up
  // here (LITE_SPACE, fitted to the table: Atmosphere.readGround), no sun glow, no fade-out at the far terrain (the planet
  // in the sky dome carries on beyond it). Only uniforms: no other programs from space (1.340's FogExp2 swap compiled ~100).
  // Until the table has been read from up there (Q.alt, km; Atmosphere.readGround reads it at load) the near haze's settings stay.
  const Q = LITE_SPACE, k = Q.alt >= 4 ? FOG.fogSpace.value : 0, j = 1 - k, lh = FOG.fogLH.value;
  lh.set(FOG.fogFalloff.value * j + k / 8000, FOG.fogBase.value * j, FOG.fogLin.value * j + Q.tau / 8000 * k, 0.3 * j);
  if (k > 0) {
    const m = (v, c) => v.set(v.x * j + c.r * k, v.y * j + c.g * k, v.z * j + c.b * k);
    m(FOG.fogLA.value, Q.a); m(FOG.fogLB.value, Q.b); m(FOG.fogLC.value, Q.k); m(FOG.fogLP.value, Q.p);
    FOG.fogLExt.value.lerp(SPACE_EXT, k); FOG.fogLGlow.value.multiplyScalar(j); FOG.fogLF.value.set(FOG.fogLF.value.x * j, FOG.fogLF.value.y * j + k);
  }
  FOG.fogLE0.value = Math.exp(-lh.x * Math.max(camY - lh.y, -200));
}
// the haze over the ground as seen from high up, for FogLite (Atmosphere.readGround fills it from the sky table): its
// colour by azimuth as the ring's a + b c + k c^2 + p max(c, 0)^8, and tau the whole air column's optical depth (green)
export const LITE_SPACE = { a: new THREE.Color(0.75, 0.69, 0.7), b: new THREE.Color(-0.15, -0.14, -0.135), k: new THREE.Color(0.09, 0.085, 0.082), p: new THREE.Color(0, 0, 0), tau: 0.125, alt: 0 }; // (alt: the height, km, it was read from; 0: not yet)
const SPACE_EXT = new THREE.Vector3(0.4279, 1, 2.4414).multiplyScalar(Math.LOG2E); // (applyHeightFog's from-space extinction by colour)

// (the distances and optical depths are highp whatever the fragment shaders' precision: precision.js; in fp16 the haze
// over far water and land went wrong past a few km)
// Low's vertex shaders take only FOG_LITE_GLSL (#480 round 8: the tablet's 1.337 gpu_bench, no_fog -14% of the frame while
// fog_vs0 (the same programs, the fog's sums skipped) ~0: the cost was the programs' shape, and ~94% of every fogged vertex
// shader was the from-space branch (applyHeightFog twice, 6 sky-table reads, 30 exp/pow) that never runs below 6 km but
// still sizes the program; from high up the same programs take the air column's haze through their uniforms: setLiteFog)
export const FOG_LITE_GLSL = /* glsl */`
  uniform vec3 fogSunDir; uniform vec3 fogSunColor; uniform float fogBase; uniform float fogFalloff; uniform float fogLin;
  // (Low, FogLite: the cheapest form, per vertex) how much of a point's light gets through the haze (T) and the haze's own
  // light (I): its colour is T * colour + I. heightFogV's sums with the camera's height term from the CPU (fogLE0), the sky's
  // colour from the fitted horizon curve and zenith (setLiteFog) instead of the table. black: fade to black (additive things).
  uniform vec3 fogLA; uniform vec3 fogLB; uniform vec3 fogLC; uniform vec3 fogLP; uniform vec3 fogLZ; uniform vec3 fogLExt; uniform vec3 fogLGlow; uniform vec2 fogLSunH; uniform float fogLE0; uniform vec2 fogLF; uniform vec4 fogLH;
  // the colour fully hazed-out things take on looking along vd (fogTarget's, from the fitted curve); glow: the sun's share
  vec3 fogLiteColor(vec3 vd, float glow) {
    float c = dot(vd.xz, fogLSunH) * inversesqrt(max(dot(vd.xz, vd.xz), 1e-6)), p = max(c, 0.0), p2 = p * p, p4 = p2 * p2;
    return mix(fogLA + c * (fogLB + c * fogLC) + p4 * p4 * fogLP, fogLZ, sqrt(clamp(vd.y - 0.03, 0.0, 1.0))) + fogLGlow * glow;
  }
  void fogLiteV(highp vec3 wp, bool black, out vec3 T, out vec3 I) {
    highp vec3 rd = wp - cameraPosition;
    highp float d2 = max(dot(rd, rd), 1e-6), ir = inversesqrt(d2), dist = d2 * ir;
    highp float k = max(fogLH.x, 1e-7), dh = rd.y;
    highp float integ = abs(dh) > 1.0 ? (fogLE0 - exp(-k * max(wp.y - fogLH.y, -200.0))) / (k * dh) : fogLE0;
    highp float od = fogLH.z * dist * clamp(integ, fogLH.w, 4.0);
    highp float fe = clamp(dist * fogLF.x - fogLF.y, 0.0, 1.0); // (fogEnd's ramp, its sums on the CPU: setLiteFog)
    od += fe * fe * 8.0;
    vec3 vd = rd * ir;
    float s = max(dot(vd, fogSunDir), 0.0), s2 = s * s, s4 = s2 * s2, s8 = s4 * s4, s16 = s8 * s8, s48 = s16 * s16 * s16;
    vec3 fc = black ? fogSunColor * (s8 * 0.55 + s48 * 0.6) : fogLiteColor(vd, s8 * 0.55 + s48 * 0.6);
    T = exp2(-od * (black ? vec3(1.442695) : fogLExt)); // (fogLExt carries log2(e): setLiteFog)
    I = fc * (1.0 - T);
  }
`;
export const FOG_GLSL = /* glsl */`
  ${FOG_LITE_GLSL}
  uniform sampler2D skyLUT; uniform float fogSkyMix; uniform vec3 fogExt; uniform float fogEnd; uniform float fogSpace; uniform vec3 fogGMap;
  ${SKY_LOOKUP_GLSL}
  // the colour fully hazed-out things take on, looking along vd (also what the sky dome shows below the horizon)
  vec3 fogTarget(vec3 vd, vec3 fogCol, out vec3 ext) {
    float s = max(dot(vd, fogSunDir), 0.0);
    // a black fog colour means "fade to black" (additive particles): no sky tint then
    float sm = fogSkyMix * step(1e-4, fogCol.r + fogCol.g + fogCol.b);
    vec3 base = fogCol;
    ext = vec3(1.0);
    if (sm > 0.001) {
      // looking down, the haze between us and the ground is the colour of the horizon in that direction
      vec2 hd = vd.xz / max(length(vd.xz), 1e-4);
      float el = max(vd.y, 0.03);
      float hc = sqrt(1.0 - el * el);
      vec3 sky = skyLook(skyLUT, vec3(hd.x * hc, el, hd.y * hc));
      sky = sky / (1.0 + max(max(sky.r, sky.g), sky.b) * 0.25); // keep the low sun's glow out of bloom range
      base = mix(fogCol, sky, sm);
      ext = mix(vec3(1.0), fogExt, sm);
    }
    return base + fogSunColor * (pow(s, 8.0) * 0.55 + pow(s, 48.0) * 0.6) * (1.0 - sm * 0.6);
  }
  // (FOG.fogVtx 1: the colour hazed-out things take on and how much, per vertex; applyHeightFog's sums without from space,
  // made cheap (#480 round 6: on a tiled GPU every vertex is shaded again for each screen bin it touches, and these were
  // most of a Low vertex's work, gpu_bench no_fog -10 ms at 1/16 viewport): the sky's azimuth by a polynomial atan (within
  // 0.004 rad: a fifth of a table texel), its elevation straight from vd.y (fogTarget's horizontal unit vector and its
  // length cancel in the atan), the sun's glow by squaring instead of pow, the same 3-channel extinction)
  void heightFogV(highp vec3 wp, vec3 fogCol, out vec3 fc, out vec3 amt) {
    highp vec3 rd = wp - cameraPosition;
    highp float d2 = max(dot(rd, rd), 1e-6), ir = inversesqrt(d2), dist = d2 * ir;
    highp float h0 = cameraPosition.y - fogBase, h1 = wp.y - fogBase;
    highp float k = fogFalloff, dh = h1 - h0;
    highp float e0 = exp(-k * max(h0, -200.0));
    highp float integ = abs(dh) > 1.0 ? (e0 - exp(-k * max(h1, -200.0))) / (k * dh) : e0;
    highp float od = fogLin * dist * clamp(integ, 0.3, 4.0);
    highp float fend = max(fogEnd, 1.0), fe = clamp((dist - fend * 0.45) / (fend * 0.55), 0.0, 1.0);
    od += fe * fe * 8.0;
    vec3 vd = rd * ir;
    float s = max(dot(vd, fogSunDir), 0.0);
    float sm = fogSkyMix * step(1e-4, fogCol.r + fogCol.g + fogCol.b);
    vec3 base = fogCol, ext = vec3(1.0);
    if (sm > 0.001) {
      float ax = abs(vd.x), az = abs(vd.z), t = min(ax, az) / max(max(ax, az), 1e-6);
      float a = t * (0.7853982 + 0.273 * (1.0 - t));
      a = az > ax ? 1.5707963 - a : a; a = vd.x < 0.0 ? 3.1415927 - a : a; a = vd.z < 0.0 ? -a : a;
      float el = max(vd.y, 0.03);
      vec3 sky = texture2D(skyLUT, vec2(a * 0.1591549 + 0.5, min((0.5 + 0.5 * sqrt(min(el, 1.0))) * SKY_V, SKY_VMAX))).rgb;
      sky = sky / (1.0 + max(max(sky.r, sky.g), sky.b) * 0.25);
      base = mix(fogCol, sky, sm);
      ext = mix(vec3(1.0), fogExt, sm);
    }
    float s2 = s * s, s4 = s2 * s2, s8 = s4 * s4, s16 = s8 * s8, s48 = s16 * s16 * s16;
    fc = base + fogSunColor * (s8 * 0.55 + s48 * 0.6) * (1.0 - sm * 0.6);
    amt = 1.0 - exp(-od * ext);
  }
  // (FOG.fogVtx 2, gpuBench.js fog_prev: as before #480 round 6) the colour hazed-out things take on and how much, per vertex; applyHeightFog's sums, without from space)
  void heightFogV1(highp vec3 wp, vec3 fogCol, out vec3 fc, out vec3 amt) {
    highp vec3 rd = wp - cameraPosition;
    highp float dist = length(rd);
    highp float h0 = cameraPosition.y - fogBase, h1 = wp.y - fogBase;
    highp float k = fogFalloff, dh = h1 - h0;
    highp float e0 = exp(-k * max(h0, -200.0));
    highp float integ = abs(dh) > 1.0 ? (e0 - exp(-k * max(h1, -200.0))) / (k * dh) : e0;
    highp float od = fogLin * dist * clamp(integ, 0.3, 4.0);
    highp float fend = max(fogEnd, 1.0), fe = clamp((dist - fend * 0.45) / (fend * 0.55), 0.0, 1.0);
    od += fe * fe * 8.0;
    vec3 ext;
    fc = fogTarget(rd / max(dist, 1e-3), fogCol, ext);
    amt = 1.0 - exp(-od * ext);
  }
  vec3 applyHeightFog(vec3 col, highp vec3 wp, vec3 fogCol) {
    highp vec3 rd = wp - cameraPosition;
    highp float dist = length(rd);
    highp float h0 = cameraPosition.y - fogBase, h1 = wp.y - fogBase;
    highp float k = fogFalloff, dh = h1 - h0;
    highp float e0 = exp(-k * max(h0, -200.0));
    highp float integ = abs(dh) > 1.0 ? (e0 - exp(-k * max(h1, -200.0))) / (k * dh) : e0;
    // a little haze at any height, so from high up the far land still fades with distance (aerial perspective) ...
    highp float od = fogLin * dist * clamp(integ, 0.3, 4.0);
    // ... and is gone completely by the edge of the far terrain, which then meets the sky below the horizon seamlessly
    highp float fend = max(fogEnd, 1.0), fe = clamp((dist - fend * 0.45) / (fend * 0.55), 0.0, 1.0);
    od += fe * fe * 8.0;
    highp vec3 vd = rd / max(dist, 1e-3);
    vec3 ext;
    vec3 fc = fogTarget(vd, fogCol, ext);
    vec3 amt = 1.0 - exp(-od * ext);
    vec3 res = mix(col, fc, amt);
    if (fogSpace > 0.0 && vd.y < 0.0) {
      // from high up, looking down: the table gives the light scattered into the whole air column down to sea level and
      // how much gets through it; this point sees the share of that column between it and us (air thins ~8 km per e-fold)
      vec4 L = skyLookFull(skyLUT, vd);
      highp float m0 = exp(-max(cameraPosition.y, 0.0) / 8000.0), mp = exp(-max(wp.y, 0.0) / 8000.0);
      float fr = clamp((mp - m0) / max(1.0 - m0, 1e-4), 0.0, 1.0);
      vec3 T = pow(vec3(max(L.a, 1e-3)), vec3(0.4279, 1.0, 2.4414)), Tf = pow(T, vec3(fr));
      vec3 phys = col * Tf + L.rgb * (1.0 - Tf) / max(1.0 - T, vec3(1e-3));
      highp float feh = clamp((length(wp.xz - cameraPosition.xz) - fend * 0.7) / (fend * 0.3), 0.0, 1.0); // (by ground distance up here)
      phys = mix(phys, L.rgb + T * groundMap(skyLUT, wp.xz, fogGMap), feh * feh); // the world's far edge melts into the planet
      res = mix(res, phys, fogSpace * smoothstep(0.0, 0.03, L.a));
    }
    return res;
  }`;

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
export const LEAN_SHEEN_GLSL = 'totalEmissiveRadiance += 0.012 * reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(1e-3)) + 0.008 * RECIPROCAL_PI * vec3(dot(irradiance, vec3(0.2126, 0.7152, 0.0722)));';
export const LEAN_U = { uLeanSky: { value: new THREE.Color(0.5, 0.62, 0.8) }, uLeanK: { value: new THREE.Vector4(2, 0.12, 0.3, 3.5) } };
let patched = false;
export function installFog() {
  if (patched) return; patched = true;
  const C = THREE.ShaderChunk;
  // (#480 round 7b: the non-EXP2 programs (FogLite, and the hangar's linear THREE.Fog) hand the fragments only T and I, and
  // at mediump: vFogDepth and vFogWorldPos were 4 more interpolated floats per pixel, the per-pixel linear-fog branch kept
  // vFogDepth alive in every Low program. FOG_WP (flora's terrain shadow) asks for the world position as well.)
  C.fog_pars_vertex = `#ifdef USE_FOG\n#ifdef FOG_EXP2\n varying float vFogDepth;\n varying vec3 vFogWorldPos;\n uniform vec3 fogColor; uniform float fogVtx; varying vec3 vLFogC; varying vec3 vLFogA;\n${FOG_GLSL}\n#else\n#ifdef FOG_WP\n varying vec3 vFogWorldPos;\n#endif\n uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; uniform float fogLite; varying mediump vec3 vLFogT; varying mediump vec3 vLFogI;\n#ifdef FOG_SHAPE_PREV\n${FOG_GLSL}\n#else\n${FOG_LITE_GLSL}\n#endif\n#endif\n#endif`;
  C.fog_vertex = `#ifdef USE_FOG
    vec4 fogWP = vec4( transformed, 1.0 );
    #ifdef USE_INSTANCING
      fogWP = instanceMatrix * fogWP;
    #endif
    #ifdef USE_BATCHING
      fogWP = batchingMatrix * fogWP;
    #endif
    #ifdef FOG_EXP2
      vFogDepth = - mvPosition.z;
      vFogWorldPos = ( modelMatrix * fogWP ).xyz;
      vLFogC = vec3( 0.0 ); vLFogA = vec3( 0.0 );
      if ( fogVtx > 1.5 ) heightFogV1( vFogWorldPos, fogColor, vLFogC, vLFogA ); else if ( fogVtx > 0.5 ) heightFogV( vFogWorldPos, fogColor, vLFogC, vLFogA );
    #else
      highp vec3 fogP = ( modelMatrix * fogWP ).xyz;
      #ifdef FOG_WP
        vFogWorldPos = fogP;
      #endif
      vec3 fogT = vec3( 1.0 ), fogI = vec3( 0.0 );
      if ( fogNear < 0.0 ) {
        if ( fogLite > 0.5 ) {
          // (from high up fogLiteV gives the air column's haze, its uniforms set so by setLiteFog. FOG_SHAPE_PREV: gpuBench.js's
          // fog_shape_prev, the from-space branch kept as before #480 round 8, the result affine in the colour)
          #ifdef FOG_SHAPE_PREV
          if ( fogSpace > 0.0 ) { fogI = applyHeightFog( vec3( 0.0 ), fogP, fogColor ); fogT = applyHeightFog( vec3( 1.0 ), fogP, fogColor ) - fogI; } else
          #endif
          fogLiteV( fogP, false, fogT, fogI );
        }
      } else {
        // a plain linear fog (the hangar's), per vertex as well
        fogT = vec3( 1.0 - smoothstep( fogNear, fogFar, - mvPosition.z ) ); fogI = fogColor * ( 1.0 - fogT );
      }
      vLFogT = fogT; vLFogI = fogI;
    #endif
  #endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor;
    #ifdef FOG_EXP2
      varying float vFogDepth; varying vec3 vFogWorldPos;
      uniform float fogDensity; uniform float fogVtx; varying vec3 vLFogC; varying vec3 vLFogA;
      ${FOG_GLSL}
    #else
      #ifdef FOG_WP
        varying vec3 vFogWorldPos;
      #endif
      varying mediump vec3 vLFogT; varying mediump vec3 vLFogI;
    #endif
  #endif`;
  C.fog_fragment = `#ifdef USE_FOG
    #ifdef FOG_EXP2
      if ( fogVtx > 0.5 && fogSpace <= 0.0 ) gl_FragColor.rgb = mix( gl_FragColor.rgb, vLFogC, vLFogA );
      else gl_FragColor.rgb = applyHeightFog( gl_FragColor.rgb, vFogWorldPos, fogColor );
    #else
      gl_FragColor.rgb = gl_FragColor.rgb * vLFogT + vLFogI; // (FogLite's height fog, or a plain linear fog: per vertex)
    #endif
  #endif`;
  // Low's stand-in for the reflection environment (FOG.envLiteK): without scene.environment the Standard/Physical
  // materials would lose all their sky light and metal would go black. Diffuse: ground to sky by the normal's height;
  // reflections: the sky (horizon to zenith) above the horizon, the ground below, blurred towards the diffuse by roughness.
  C.lights_physical_pars_fragment += `
    #ifndef USE_ENVMAP
    uniform float envLiteK; uniform vec3 envLiteHz; uniform vec3 envLiteZen; uniform vec3 envLiteGnd;
    #endif`;
  C.lights_fragment_maps += `
    #if !defined( USE_ENVMAP ) && defined( RE_IndirectSpecular ) && defined( STANDARD )
    if ( envLiteK > 0.0 ) {
      vec3 eSky = ( envLiteHz + envLiteZen ) * 0.5, eN = inverseTransformDirection( geometryNormal, viewMatrix );
      iblIrradiance += ( PI * envLiteK ) * mix( envLiteGnd, eSky, clamp( eN.y * 0.5 + 0.5, 0.0, 1.0 ) );
      vec3 eR = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
      vec3 eC = mix( envLiteGnd, mix( envLiteHz, envLiteZen, sqrt( clamp( eR.y, 0.0, 1.0 ) ) ), smoothstep( -0.04, 0.04, eR.y ) );
      eC = mix( eC, mix( envLiteGnd, eSky, clamp( eR.y * 0.5 + 0.5, 0.0, 1.0 ) ), material.roughness );
      radiance += envLiteK * eC;
      #ifdef USE_CLEARCOAT
      clearcoatRadiance += envLiteK * eC;
      #endif
    }
    #endif`;
  // attach shared uniforms by reference to every material that doesn't define its own hook
  THREE.Material.prototype.onBeforeCompile = function (shader) { Object.assign(shader.uniforms, FOG); };
  // Shadow depth (#287): three hands a caster's map to the shadow pass's depth material even when nothing alpha-tests it,
  // and the map's presence is part of the program key, though the depth pass then never reads it. So one depth shader
  // compiled as two programs, and which one a caster got depended on the order things were drawn in: a rooftop deck in
  // New York first drawn in a different order than at the warm-up compiled the other one mid-flight. A depth material's
  // map now reads as none unless it alpha-tests (what the depth pass draws is the same).
  for (const C of [THREE.MeshDepthMaterial, THREE.MeshDistanceMaterial]) {
    Object.defineProperty(C.prototype, 'map', { configurable: true, get() { return this.alphaTest > 0 ? this._map : null; }, set(v) { this._map = v; } });
  }
}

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
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, FOG, TUBES, U, LEAN_U);
    const rr = +(mat.defines.ROCK_RELIEF || 0); // (read at compile time: setRockRelief changes it, and the program key with it)
    if (lean) { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nirradiance += uLeanK.w * uLeanSky; // (the sky light the reflection environment gave the full material)\n' + LEAN_SHEEN_GLSL).replace('#include <common>', '#include <common>\nuniform vec3 uLeanSky; uniform vec4 uLeanK;'); }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTW; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTW = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vTW; varying vec3 vWN; uniform sampler2D albedoTex; uniform sampler2D normTex; uniform sampler2D shadowTex;
      uniform vec2 tOrig; uniform float tSpan; uniform vec2 sOrig; uniform float sSpan; uniform float shadowOn; uniform vec4 skipRect; uniform int tubeN; uniform vec4 tubeA[24]; uniform vec4 tubeB[24]; uniform vec4 tubeBox; uniform vec2 tubeY;
      #ifdef TERRAIN_LAND
      uniform sampler2D landTex; uniform float landOn; uniform float landDry; uniform vec2 landOrig; uniform float landSpan; uniform vec3 waterTint; uniform float uTime;
      #endif
      ${TERRAIN_DETAIL_GLSL}
      ${real ? REAL_SAT_GLSL : ''}
      ${real && !rr ? CITY_GLSL : ''}
      ${rr ? ROCK_RELIEF_GLSL : ''}
      ${(!real && maps.detailU?.glsl) || 'vec3 fieldShade(vec2 p, float farm, vec3 base, float dist, out float isField) { isField = 0.0; return base; }'}`)
      .replace('#include <map_fragment>', `
        if (vTW.x > tubeBox.x && vTW.x < tubeBox.z && vTW.z > tubeBox.y && vTW.z < tubeBox.w && vTW.y > tubeY.x && vTW.y < tubeY.y) for (int i = 0; i < 24; i++) { if (i >= tubeN) break; vec3 a = tubeA[i].xyz, b = tubeB[i].xyz; vec2 ab = b.xz - a.xz; float tt = clamp(dot(vTW.xz - a.xz, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0); float fy = mix(a.y, b.y, tt);
          if (length(vTW.xz - a.xz - ab * tt) < tubeA[i].w && vTW.y > fy - 0.6 && vTW.y < fy + 5.9) discard; } // (inside a tunnel's tube)
        ${detail ? '' : 'if (vTW.x > skipRect.x && vTW.x < skipRect.z && vTW.z > skipRect.y && vTW.z < skipRect.w) discard;'}
        vec2 tuv = (vTW.xz - tOrig) / tSpan; // texel centres sit exactly on the bake grid points
        vec4 alb = texture2D(albedoTex, tuv);
        vec4 nrmS = texture2D(normTex, tuv);
        vec3 wn = ${detail ? 'normalize(vWN)' : 'normalize(nrmS.xyz * 2.0 - 1.0)'};
        ${real ? 'alb.rgb = realGround(satColor(vTW.xz, alb.rgb), wn, vTW); alb.a = mix(1.0, alb.a, 0.5); nrmS.a = 0.0;' : ''}
        float pv = 0.0; // (a city's paved open ground)
        ${real && !rr ? `if (coverR.z > 0.0) { // (a uniform, so the same branch for every pixel: the derivatives cityPave takes stay defined)
          pv = cityPaved(vTW.xz, alb.rgb, length(vTW - cameraPosition));
          alb.rgb = mix(alb.rgb, cityPave(vTW.xz, length(vTW - cameraPosition)), pv);
        }` : ''}
        float terrainShadow = shadowOn > 0.0 ? mix(1.0, texture2D(shadowTex, (vTW.xz - sOrig) / sSpan).r, shadowOn) : 1.0; // (0: no hill shades anything, World.shadowLit: no read)
        float dist = length(vTW - cameraPosition);
        // farm parcels (farmland mask in the normal map's alpha), crisp up close
        float isField; alb.rgb = fieldShade(vTW.xz, nrmS.a, alb.rgb, dist, isField);
        ${real && lean ? 'vec3 mul = vec3(1.0), dn = snrm(wn); // (Low, #480: the aerial photo alone, no photo grain over it: two reads less a pixel)' : `vec3 mul, dn; terrainDetail(vTW, wn, dist, mul, dn);
        ${real ? 'mul = mix(vec3(1.0), mul, satDetail); // (a city: the aerial photo, not grass and rock photo detail)' : ''}`}
        // snow keeps the relief but not the photo colour
        float snowy = smoothstep(0.55, 0.72, min(alb.r, min(alb.g, alb.b)));
        mul = mix(mul, vec3(0.92 + 0.08 * dot(mul, vec3(0.333))), snowy);
        mul = mix(mul, vec3(1.0) + (mul - 1.0) * 0.6, isField); // fields: their own colour, softer photo texture
        mul = mix(mul, vec3(1.0), pv); wn = pv > 0.0 ? normalize(mix(dn, mix(wn, vec3(0.0, 1.0, 0.0), 0.8), pv)) : dn; // (paving: its own pattern, no photo grass; lit near flat, no facets of the ground mesh on the smooth concrete)
        ${rr ? 'wn = rockRelief(wn, vTW, dist); // (the rock ledges and cracks: shaders.js ROCK_RELIEF_GLSL)' : ''}
        // rivers, streams and lakes from the baked hydrology: a still or flowing water surface with wet banks
        float tRough = -1.0, river = 0.0;
        #ifdef TERRAIN_LAND
        if (landOn > 0.5) {
          vec4 land = texture2D(landTex, (vTW.xz - landOrig) / landSpan);
          float aa = fwidth(land.r) * 0.75 + 0.02;
          float steep = smoothstep(0.22, 0.45, 1.0 - normalize(nrmS.xyz * 2.0 - 1.0).y); // mountain streams: white water, not mirrors
          river = smoothstep(0.5 - aa, 0.5 + aa, land.r) * (1.0 - landDry) * (1.0 - steep);
          float bank = smoothstep(0.06, 0.45, land.r) * (1.0 - river) * (1.0 - landDry);
          float wetG = smoothstep(0.62, 0.85, land.a) * (1.0 - landDry) * (1.0 - snowy);
          alb.rgb *= 1.0 - bank * 0.35 - wetG * 0.12;
          if (bank + wetG > 0.0) tRough = mix(0.93, 0.45, max(bank, wetG * 0.6));
          if (river > 0.0) {
            // ripples drifting downstream-ish, fading to a mirror with distance
            vec2 rp = vTW.xz / 9.0;
            vec2 rn = (texture2D(gN, rp + vec2(uTime * 0.05, uTime * 0.031)).xy + texture2D(gN, rp * 1.7 - vec2(uTime * 0.04, -uTime * 0.06)).xy - 1.0) * 0.12 * (1.0 - smoothstep(60.0, 900.0, dist));
            wn = normalize(mix(wn, normalize(vec3(rn.x, 1.0, rn.y)), river));
            mul = mix(mul, vec3(1.0), river);
            alb.rgb = mix(alb.rgb, waterTint, river);
            alb.a = mix(alb.a, 1.0, river);
            tRough = mix(tRough < 0.0 ? 0.93 : tRough, 0.06, river);
          }
        }
        #endif
        if (pv > 0.0) tRough = mix(tRough < 0.0 ? 0.93 : tRough, 0.85, pv);
        // snow glitter: tiny facets catching the sun up close
        if (snowy > 0.5 && dist < 220.0) { vec2 gc = floor(vTW.xz * 2.5); float gl = fract(sin(dot(gc, vec2(12.9898, 78.233))) * 43758.5453); if (gl > 0.985) tRough = 0.08; }
        diffuseColor.rgb = alb.rgb * mul * (0.6 + 0.4 * alb.a) * 1.12;
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        if (tRough >= 0.0) roughnessFactor = tRough;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = snrm((viewMatrix * vec4(wn, 0.0)).xyz);`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
        'getDirectionalLightInfo( directionalLight, directLight );',
        'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= terrainShadow;'));
  };
  mat.customProgramCacheKey = () => (detail ? 'terrain3-detail-' : 'terrain3-') + // (core and patch: the same code, only skipRect's value differs: one program, #501)
    (real ? 'real' : maps.detailU?.key || '') + (lean ? '-lean' : '') + (mat.defines.ROCK_RELIEF ? '-rr' + mat.defines.ROCK_RELIEF : '');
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
const ROCK_RELIEF_GLSL = /* glsl */`
  uniform sampler2D rockRelTex; uniform vec4 rockRel;
  vec2 relSlope(vec3 t) { return (vec2(t.r, mix(t.g, t.b, rockRel.w)) - 0.502) * 4.016; } // (texel -> slope, m/m)
  vec3 rockRelief(vec3 n, vec3 p, float dist) {
    float st = 1.0 - n.y, y = p.y - dot(p.xz, rockK.xy) - rockK.z + 1.5 * sin(p.x * 0.031 + p.z * 0.023); // (y: rockBands' yy)
    float k = rockRel.y * smoothstep(rockOpt.y, rockOpt.z, st) * smoothstep(0.15, 0.4, st) * (1.0 - smoothstep(0.4 * rockRel.z, rockRel.z, dist));
  #if ROCK_RELIEF > 1
    vec2 w = n.xz * n.xz; w *= w; w /= w.x + w.y + 1e-4; // (the facing: x-facing walls read along z, z-facing along x)
    vec2 gx = relSlope(texture2D(rockRelTex, vec2(p.z, y) * rockRel.x).rgb), gz = relSlope(texture2D(rockRelTex, vec2(p.x, y) * rockRel.x).rgb);
    vec3 d = vec3(w.y * gz.x, w.x * gx.y + w.y * gz.y, w.x * gx.x);
  #else
    float ax = step(abs(n.z), abs(n.x)); // (1: the wall faces along x, so it runs along z)
    vec2 g = relSlope(texture2D(rockRelTex, vec2(mix(p.x, p.z, ax), y) * rockRel.x).rgb);
    vec3 d = vec3(g.x * (1.0 - ax), g.y, g.x * ax);
  #endif
    d.y *= mix(clamp((y - rockBand[1].w) / 30.0 + 0.5, 0.0, 1.0), 1.0, rockRel.w); // (the canyon's lowest layer, the schist, not bedded: its joints alone, as rockBands)
    return normalize(n - k * d); // (a slope up the wall tilts the normal down: an undercut in shade, a bench's lip in the sun)
  }`;

// the photo already has the light and shadow of the moment it was taken (satSun): take some of that out, so the
// game's own sun does the shading, and lift it to the game's ground brightness (also layout/runtime.js groundFade: the
// fine layout's streets turned to the ground's look towards its edge)
export const ROCK_N = 10; // (rock layers per place at most: placeLook.js)
export const REAL_GROUND_GLSL = /* glsl */`
  uniform vec3 satSun; uniform float satGain; uniform float satDeshade; uniform vec4 satCliff; uniform vec4 satWB;
  // A place's rock layers by altitude (placeLook.js rock, World.rockUniforms) on its walls and slopes, where the photo
  // seen from above sees no wall: rockBand[i] the colour (linear, like the photo's) from altitude w up, the lowest first;
  // rockK.xy how much the layers rise per metre across the map, z their offset, w how much of the band (0: none). The
  // colour takes a third of the photo's light and dark (its shading and texture, within -25%..+35%), and thin beds a few metres apart.
  // Below the top layer the benches take some of their layer's colour too (the Tonto Platform grey-green, the Supai
  // red). rockSun: the sun (world, xyz) and the daylight (w): a wall turned from the sun is darker and redder, one in
  // sun warm (at Low the sky light is as strong as the sun's, so a wall in shade came out as bright as one in sun: #565).
  // rockRim: the flat ground above the top layer's base (the rims' grass and needles) as its brightness times rgb, w
  // of the way. (p.y 0: layout/runtime.js groundFade's call, no position: the layers are off there.)
  // rockCliff: the close-range rock on steep faces (placeLook.js cliff): x the metres from one ledge to the next, y the
  // ledges' strength (a dark undercut, a pale lip, a bench), z the vertical cracks', w the beds' tone; each fades out as a
  // pixel grows past its scale (fw), so far walls keep the band colours alone, with no shimmer. Arithmetic only.
  // rockOpt (placeLook.js rock.steep / rock.bench): x how much of its layer's colour the ground below the top layer takes
  // however flat (the Grand Canyon's benches 0.4; Lauterbrunnen's meadows 0), y..z the steepness (1 - n.y) over which a
  // face turns to rock (the canyon from 0.03: its slopes are all rock; Lauterbrunnen's steep meadows stay green)
  // rockShd / rockLit (placeLook.js rock.face; #566 v2): rgb a wall's colour turned from the sun / in it (the canyon's
  // darker and redder / warm); rockShd.w 1: each fade by the pixel's footprint from its distance and the smooth normal,
  // 0: by fwidth(y), which is constant over each triangle of the 20 m ground, so a fade part way switched triangle by
  // triangle: Lauterbrunnen's walls showed the mesh as a fine brick grid; rockLit.w how dark the water streaks down the
  // faces; rockVeg: rgb the colour (linear) of the grass and shrubs on the ledges, w how much; rockFace.x the
  // limestone's beds' tone, y the rust between the streaks. All 0 (the canyon): the same as before. (A ragged forest
  // edge, the streaks' noise added to the steepness, combed the walls' feet into teeth: the edge is a wider ramp,
  // placeLook.js rock.steep, and the streaks fade out into it.)
  uniform vec4 rockBand[${ROCK_N}]; uniform vec4 rockK; uniform vec4 rockSun; uniform vec4 rockRim; uniform vec4 rockCliff; uniform vec4 rockOpt;
  uniform vec4 rockShd; uniform vec4 rockLit; uniform vec4 rockVeg; uniform vec4 rockFace;
  // value noise (the four corners' hashes in one vec4)
  float rkN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(dot(i, vec2(127.1, 311.7)) + vec4(0.0, 127.1, 311.7, 438.8)) * 43758.5453);
    return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
  vec3 rockBands(vec3 c, vec3 n, vec3 p) {
    vec3 vd = cameraPosition - p; float dist = length(vd);
    float y = p.y - dot(p.xz, rockK.xy) - rockK.z, fw = mix(fwidth(y), dist * 0.0016 / max(abs(dot(n, vd)) / max(dist, 1.0), 0.25), rockShd.w); // (outside the branch: derivatives)
    if (rockK.w <= 0.0 || p.y < 1.0) return c;
    float st = 1.0 - n.y, lc = dot(c, vec3(0.2126, 0.7152, 0.0722)), top = smoothstep(-30.0, 30.0, y - rockBand[${ROCK_N - 1}].w);
    c = mix(c, lc * rockRim.rgb, rockRim.w * top * (1.0 - smoothstep(0.05, 0.2, st)));
    // (v3, #597) streaks down the faces: domain-warped value noise of the horizontal position. A function of (x, z) alone
    // is constant straight down a sheer face, so the streaks run down the fall line and bend with the real walls (the
    // 2.4 m cliff mesh's own facets stay out of them: no normal in it). A low sine warp wanders them; a second noise,
    // slid with the height, sets where each starts and ends and how wide: widths, lengths and spacing all vary, with no
    // period (v2's sines tiled the walls in dark bricks); the rock relief (rockRelief) gives the fine grain
    vec2 q = p.xz + 16.0 * sin(p.zx * vec2(0.0131, 0.0097) + y * vec2(0.0061, -0.0047) + vec2(0.0, 1.9)); float fs = 1.0 - smoothstep(2.0, 8.0, fw);
    float n1 = rkN(q * 0.043), m = rkN((p.xz + y * vec2(0.55, -0.4)) * 0.0085 + 7.3);
    float streak = smoothstep(0.86 - 0.36 * m, 0.98 - 0.36 * m, n1), rust = smoothstep(0.55, 0.85, m) * smoothstep(0.55, 0.3, n1) * (1.0 - streak);
    float a = rockK.w * max(smoothstep(rockOpt.y, rockOpt.z, st), rockOpt.x * (1.0 - top));
    vec3 b = rockBand[0].rgb;
    for (int i = 1; i < ${ROCK_N}; i++) b = mix(b, rockBand[i].rgb, clamp((y - rockBand[i].w) * 0.125 + 0.5, 0.0, 1.0));
    // (thin beds ~11 m apart, gone before they shimmer; rockFace.z (#597): how irregular, wandering with the streaks'
    // noise and only in patches (0: the canyon's, even: across a whole wall the even lines read as ruled)
    b *= 1.0 + 0.06 * sin(y * 0.55 + rockFace.z * 5.0 * n1) * (1.0 - rockFace.z * smoothstep(0.75, 0.35, m)) * (1.0 - smoothstep(1.5, 4.0, fw));
    float lb = dot(b, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, b * clamp(mix(1.0, lc / max(lb, 1e-3), 0.3), 0.75, 1.35), a); // (clamped: a dark layer under a bright photo stays dark)
    float wall = smoothstep(0.2, 0.55, st) * rockSun.w, sl = smoothstep(-0.1, 0.5, dot(n, rockSun.xyz));
    // close up (#565 v3, traced from photos of the walls below the South Rim): a ledge every rockCliff.x m, the beds
    // wandering a little; each cycle from its base: a dark undercut, a cliff face cut by vertical cracks, a pale lip, a
    // bench; the cycles alternately grey and cream. Steep faces only (the 20 m ground has no ledges of its own).
    float yy = y + 1.5 * sin(p.x * 0.031 + p.z * 0.023), cy = yy / rockCliff.x, f = fract(cy), h = fract(floor(cy) * 0.618034); // (h: each cycle's own)
    float lt = 0.35 + 0.5 * h, bench = clamp((f - lt) * 10.0, 0.0, 1.0), u = clamp((0.12 - f) * 10.0, 0.0, 1.0), lip = clamp((f - lt) * 12.5 + 1.0, 0.0, 1.0) - bench;
    float t = mix(p.x, p.z, step(abs(n.z), abs(n.x))), sk = clamp(sin(t * (0.35 + 0.3 * h) + h * 6.0 + yy * 0.05) * 1.4 - 0.4, 0.0, 1.0); // (t: along the wall, the world axis nearer to it (not turned with the normal: rings on a rounded face); sk: cracks and dark streaks down the cliffs, each bed's own)
    float cliff = clamp(st * 3.5 - 0.4, 0.0, 1.0), kL = cliff * clamp(1.52 - 4.35 * fw / rockCliff.x, 0.0, 1.0), kJ = cliff * clamp(1.5 - fw, 0.0, 1.0); // (fading out as the pixel grows past their scale)
    float bw = clamp((y - rockBand[1].w) / 30.0 + 0.5, 0.0, 1.0), bed = kL * bw; // (the lowest layer (the Grand Canyon's schist) not bedded: the streaks alone, stronger)
    float tone = rockCliff.y * bed * (0.3 + 0.7 * h) * (0.25 * lip - 0.47 * u + 0.23 * bench - 0.18) // (the taller cliffs' ledges bolder)
      - rockCliff.z * kJ * sk * (0.4 - 0.22 * bw - 0.18 * bench) + rockCliff.w * bed * (0.1 * h - 0.05 + 0.05 * sin(yy * 2.9));
    c *= (1.0 + tone) * (1.0 + rockCliff.w * bed * (vec3(-0.07, -0.04, 0.03) + h * vec3(0.09, 0.03, -0.08) - bench * vec3(0.12, 0.13, 0.27))); // (the cliffs' faces greyer, the benches' scrub olive; beds grey and cream by turns)
    // the limestone's beds (~57 and ~17 m, wandering with the streaks' warp and faint where the length noise is low), the
    // streaks dark (some rusty), and (v3) grass and shrubs on the benches: where the face eases back from sheer into the
    // ramp to the photo's ground (rk part way), which on the cliff mesh is its real ledges, in patches (n1); not periodic
    // (all on the rock alone, rk: not the meadows; the streaks fade out towards the forest's edge, not combed into it)
    float rk = a / rockK.w, rk2 = rk * rk * cliff, yb = yy + 9.0 * (n1 - 0.5);
    c *= (1.0 + rockFace.x * rk2 * (0.4 + 0.6 * m) * (0.6 * sin(yb * 0.11) + 0.4 * fs * sin(yb * 0.37 + h * 3.0))) * (1.0 - rockLit.w * rk2 * streak) * (1.0 + rockFace.y * rk2 * rust * vec3(0.06, -0.03, -0.12));
    c = mix(c, rockVeg.rgb * (0.75 + 0.5 * m), rockVeg.w * cliff * rk * (1.0 - rk) * 3.0 * smoothstep(0.35, 0.6, n1 * 0.6 + m * 0.4));
    return c * mix(vec3(1.0), mix(rockShd.rgb, rockLit.rgb, sl), wall);
  }
  vec3 realGround(vec3 c, vec3 n, vec3 p) {
    float lit = max(dot(n, satSun), 0.0) * 0.75 + 0.25, ref = max(satSun.y, 0.2) * 0.75 + 0.25;
    float k = mix(1.0, clamp(ref / lit, 0.65, 2.0), satDeshade);
    // shade in the photo is lit by the blue sky: lifting it must not turn hillsides blue
    float sh = smoothstep(1.0, 1.6, k);
    // Sentinel-2 greens read cool next to the game's warm sunlight: warm the darker (vegetated) ground a little
    float veg = 1.0 - smoothstep(0.08, 0.3, dot(c, vec3(0.3, 0.59, 0.11)));
    c *= vec3(1.0 + 0.05 * veg, 1.0 + 0.02 * veg, 1.0 - 0.2 * veg);
    // cliffs: seen from above the satellite hardly sees a wall, and smears the meadow above / forest below down it
    float cliff = smoothstep(0.42, 0.7, 1.0 - n.y) * (1.0 - smoothstep(0.35, 0.6, dot(c, vec3(0.3, 0.59, 0.11))));
    c = mix(c, satCliff.rgb * (0.8 + 0.4 * fract(sin(dot(floor(n.xz * 9.0), vec2(12.9, 78.2))) * 43758.5)), cliff * satCliff.a); // (the place's rock colour)
    c = rockBands(c, n, p); // (or its rock layers: then satCliff.a is 0)
    c *= vec3(1.0 + 0.06 * sh, 1.0 + 0.03 * sh, 1.0 - 0.3 * sh);
    c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, satWB.w); // (the place's grade: placeLook.js)
    return min(c * k * satGain * satWB.rgb, vec3(0.92)); // (satWB: the photo's white balance against the game's own light, World.groundWB)
  }`;

// Real-world locations (src/realworld.js): two nested squares of satellite imagery, the detailed one fading into
// the coarse one at its edge. Mipmapped, so from high up it stays smooth. Past the coarse square (and across its last
// few km, satFarR.w) the ground's own baked albedo takes over: the streamed tiles bake it from the imagery streamed
// at runtime (geostream.js), brightened by the same gain, so that is taken back out. (No smeared edge row: #151.)
const REAL_SAT_GLSL = REAL_GROUND_GLSL + /* glsl */`
  uniform sampler2D satHi; uniform sampler2D satFar; uniform vec4 satHiR; uniform vec4 satFarR; uniform float satDetail;
  vec3 satColor(vec2 p, vec3 baked) {
    vec2 u = (p - satHiR.xy) * satHiR.z, v0 = (p - satFarR.xy) * satFarR.z, v = clamp(v0, 0.0, 1.0);
    float e = min(min(u.x, 1.0 - u.x), min(u.y, 1.0 - u.y)), ef = min(min(v0.x, 1.0 - v0.x), min(v0.y, 1.0 - v0.y));
    vec3 hi = texture2D(satHi, clamp(u, 0.0, 1.0)).rgb;
    #ifdef TERRAIN_LEAN
    // (Low, #480: the coarse photo only where it shows, outside the detailed one's square and across its edge; its mip
    // level from derivatives taken here, outside the branch)
    vec2 vdx = dFdx(v), vdy = dFdy(v);
    if (e >= 0.01) return hi;
    vec3 far = textureGrad(satFar, v, vdx, vdy).rgb;
    #else
    vec3 far = texture2D(satFar, v).rgb; // both sampled always: mip derivatives stay valid
    #endif
    far = mix(baked / satGain, far, smoothstep(0.0, satFarR.w, ef));
    return mix(far, hi, smoothstep(0.0, 0.01, e));
  }
`;

// A city's open ground (the lots, plazas, pedestrian streets and gaps between buildings: cover.png 0, at the pavements'
// level, roads.js cityGround) is paved near the camera: concrete slabs 3 m square, a shade off one to the next, darker
// joints, a little grime. Not where the photo is green (yards and street trees the land cover doesn't map as parks),
// and not far off, where the aerial photo (the streets, roofs and plazas as they really look) is the better picture.
const CITY_GLSL = /* glsl */`
  uniform sampler2D coverTex; uniform vec3 coverR;
  float cityPaved(vec2 p, vec3 photo, float dist) {
    vec2 u = (p - coverR.xy) * coverR.z;
    float bare = 1.0 - smoothstep(0.0012, 0.0028, texture2D(coverTex, u).r); // (0: paved; parks 22 or 28 / 255, woods more, a park's clearings 1 / 255)
    if (u.x <= 0.0 || u.y <= 0.0 || u.x >= 1.0 || u.y >= 1.0) return 0.0;
    float gc = photo.g / max(photo.r + photo.g + photo.b, 0.03), veg = smoothstep(0.36, 0.39, gc);
    return bare * (1.0 - veg) * (1.0 - smoothstep(500.0, 900.0, dist));
  }
  vec3 cityPave(vec2 p, float dist) {
    #ifdef TERRAIN_LEAN
    return vec3(0.175, 0.172, 0.165) * (0.92 + 0.16 * tvh(floor(p / 3.0))); // (Low: the slabs' shades, no joints or grime)
    #endif
    vec2 sl = p / 3.0, f = abs(fract(sl) - 0.5), fw = fwidth(sl) * 1.5 + 0.015;
    float joint = max(smoothstep(0.5 - fw.x, 0.5, f.x), smoothstep(0.5 - fw.y, 0.5, f.y)) * (1.0 - smoothstep(60.0, 220.0, dist));
    return vec3(0.175, 0.172, 0.165) * (0.92 + 0.16 * tvh(floor(sl))) * (1.0 - 0.3 * joint) * (0.86 + 0.14 * tvn(p * 0.37)) * (0.9 + 0.1 * tvn(p * 0.045));
  }`;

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
    vertexShader: /* glsl */`
      varying vec3 vW;
      #ifdef WATER_VDEPTH
      attribute float aDepth; varying float vDepth;
      #endif
      // Where it IS water, it wins the depth test against ground less than lift metres above the water. Beyond the
      // detail patch the ground is the coarse ~50 m mesh, whose nearly-level shore triangles stick out over (or sink
      // under) the fine-grid shore by up to a metre or so: seen at a glancing angle they poked through the shallows
      // as flat sheets and flickered against it. The depth drawn is that of the point on this view ray lift metres
      // above the water: a vertical tolerance, so it works at any angle (a depth offset along the ray, or
      // polygonOffset, is worth nothing at a glancing angle). It grows with distance, as the ground's error does, and
      // stays a small fraction of the camera's height, so from just above the water nothing in front is covered.
      // (#480 water: per vertex, the vertex moved along its own view ray, so where it lands on screen is unchanged and only
      // its depth is lifted; the fragment shader no longer writes gl_FragDepth, which turned off early depth testing for
      // every water pixel, and on tiled GPUs the low-resolution depth test (LRZ) for the rest of the frame. lift is linear in
      // the distance between its clamps, so over the plane's grid (World.waterGrid: cells a fraction of their distance)
      // the interpolated depth stays within a hair of the per-pixel one.)
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        vec3 toCam = cameraPosition - w.xyz; float dist = length(toCam);
        float lift = min(clamp(dist * 0.00025, 0.02, 1.2), max(toCam.y, 0.0) * 0.1);
        gl_Position = projectionMatrix * viewMatrix * vec4(w.xyz + toCam * (lift / max(toCam.y, 0.01)), 1.0);
        #ifdef WATER_VDEPTH
        vDepth = aDepth;
        #endif
      }`,
    fragmentShader: /* glsl */`
      precision highp float; // (whatever the tier: its waves and foam are worked out from world positions and time, which banded in fp16: precision.js)
      uniform sampler2D fineTex; uniform vec4 fineGrid; uniform mat4 projectionMatrix;
      uniform sampler2D outerTex; uniform vec2 outerOrigin; uniform float outerSize; uniform sampler2D nrm; uniform float waterLevel;
      uniform vec3 sunDir; uniform vec3 sunCol; uniform vec3 skyZen; uniform vec3 skyHor; uniform float amb;
      uniform vec3 deepCol; uniform vec3 shallowCol; uniform vec3 sandCol; uniform vec3 fogColor; uniform float foamAmt; uniform float rough; uniform float uTime; uniform float reef;
      float wh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wh(i), wh(i + vec2(1.0, 0.0)), f.x), mix(wh(i + vec2(0.0, 1.0)), wh(i + 1.0), f.x), f.y); }
      uniform sampler2D farMask; uniform vec2 farMaskOrigin; uniform float farMaskSize; uniform float farCell;
      varying vec3 vW;
      #ifdef WATER_VDEPTH
      varying float vDepth;
      #endif
      ${o.lite ? FOG_LITE_GLSL : FOG_GLSL}
      vec3 nmap(vec2 p) { return texture2D(nrm, p).xzy * 2.0 - 1.0; }
      // Ground height relative to the water on the core's fine grid, interpolated over the triangles the ground is
      // drawn with (PlaneGeometry's split (a,b,d) + (b,c,d), as World.triAt). wet: is the whole grid cell under water?
      // grid: world x,z of vertex (0,0), 1/spacing, cells.
      float fineH(vec2 p, out bool wet) {
        vec2 f = clamp((p - fineGrid.xy) * fineGrid.z, vec2(0.0), vec2(fineGrid.w - 0.001));
        ivec2 i = ivec2(floor(f)); vec2 u = f - vec2(i);
        float a = texelFetch(fineTex, i, 0).r, b = texelFetch(fineTex, i + ivec2(0, 1), 0).r, c = texelFetch(fineTex, i + ivec2(1, 1), 0).r, d = texelFetch(fineTex, i + ivec2(1, 0), 0).r;
        wet = max(max(a, b), max(c, d)) < 0.0;
        return u.x + u.y <= 1.0 ? a + (d - a) * u.x + (b - a) * u.y : c + (b - c) * (1.0 - u.x) + (d - c) * (1.0 - u.y);
      }
      void main() {
        float th = -80.0; // ground under this point, relative to the water level
        bool wet = true;
        vec2 cf = (vW.xz - fineGrid.xy) * fineGrid.z;
        bool core = cf.x >= 0.0 && cf.y >= 0.0 && cf.x <= fineGrid.w && cf.y <= fineGrid.w;
        #ifdef WATER_VDEPTH
        th = -vDepth;
        #else
        if (core) th = fineH(vW.xz, wet);
        #endif
        #ifdef WATER_SHORE
        th = min(th, 0.0); // the mesh is the water: right at its edge the ground meets it
        #else
        // In the core the plane only draws grid cells that are under water all over; the shore mesh draws the rest
        // (and overlaps a ring of wet cells, so there is never a gap between them). Outside, the streamed tiles' heights.
        if (core) { if (!wet) discard; }
        else if (outerSize > 1.0) { vec2 ouv = (vW.xz - outerOrigin) / outerSize; if (ouv.x >= 0.0 && ouv.y >= 0.0 && ouv.x <= 1.0 && ouv.y <= 1.0) th = texture2D(outerTex, ouv).r; }
        if (th > 0.02) discard;
        #endif
        // beyond the depth maps: tile-grid cells known to be dry land all over (farfield.js)
        #ifndef WATER_SHORE
        if (farMaskSize > 0.0) {
          vec2 muv = (floor(vW.xz / farCell) - farMaskOrigin + 0.5) / farMaskSize;
          if (muv.x > 0.0 && muv.y > 0.0 && muv.x < 1.0 && muv.y < 1.0) { float m = floor(texture2D(farMask, muv).r * 3.0 + 0.5); if (mod(m, 2.0) > 0.5) discard; }
        }
        #endif
        float depth = max(0.0, -th);
        float dist = length(cameraPosition - vW);
        vec2 p = vW.xz;
        vec3 n = nmap(p / 61.0 + vec2(uTime * 0.011, uTime * 0.007)) + nmap(p / 23.0 - vec2(uTime * 0.016, -uTime * 0.009)) * 0.7 + nmap(p / 260.0 + uTime * 0.002) * 0.8;
        n *= mix(1.0, 0.3, exp(-dist / 120.0)); // the long swells barely tilt the surface right under you
        // wind ripples at boat scale (4 m, 1.7 m, 0.7 m), fading out with distance before they could shimmer
        float f1 = exp(-dist / 160.0), f2 = exp(-dist / 60.0), f3 = exp(-dist / 25.0);
        if (dist < 640.0) n += (nmap(p / 4.1 + vec2(uTime * 0.05, uTime * 0.031)) * 0.55 * f1 + nmap(p / 1.7 - vec2(uTime * 0.072, -uTime * 0.043)) * 0.38 * f2 + nmap(p / 0.73 + vec2(uTime * 0.11, uTime * 0.093)) * 0.25 * f3); // (beyond, under 1% of the tilt: 3 texture reads skipped)
        n = normalize(vec3(n.x, 2.6 + dist * 0.0035 - 0.5 * f1, n.z));
        vec3 v = normalize(cameraPosition - vW);
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 r = reflect(-v, n);
        vec3 sky = mix(mix(skyHor, skyZen, 0.45), skyZen, pow(clamp(r.y, 0.0, 1.0), 0.45)) * 0.85;
        #ifndef WATER_LITE
        if (fogSkyMix > 0.001) { vec3 rs = normalize(vec3(r.x, max(r.y, 0.02), r.z)); vec3 ls = skyLook(skyLUT, rs); sky = mix(sky, ls / (1.0 + max(max(ls.r, ls.g), ls.b) * 0.45), 0.6); } // the real sky (atmosphere LUT) in the reflection
        { vec2 cq = r.xz / max(r.y, 0.06) * 2.2 + uTime * 0.003; // fair-weather clouds in the reflection
          float cl = smoothstep(0.55, 0.85, vnoise(cq) * 0.6 + vnoise(cq * 2.7) * 0.3 + vnoise(cq * 7.0) * 0.1) * smoothstep(0.02, 0.25, r.y);
          sky = mix(sky, sky * 1.35 + vec3(0.04), cl * 0.35); }
        #endif
        float sd = max(dot(r, sunDir), 0.0);
        vec3 spec = sunCol * (pow(sd, 900.0) * 30.0 + pow(sd, 90.0) * 0.6) * (1.0 - rough * 0.5);
        // body colour: shallow -> deep, seabed showing through in the shallows
        float dk = 1.0 - exp(-depth * 0.09);
        vec3 body = mix(shallowCol, deepCol, dk);
        // seabed showing through: sand with ripples, and on the islands coral heads and patch reefs in the shallows
        vec3 seabed = sandCol * 0.9;
        float coral = 0.0;
        if (reef > 0.0 && depth > 0.2 && depth < 16.0 && dist < 25000.0) {
          float rn = vnoise(p / 46.0) * 0.55 + vnoise(p / 13.0) * 0.3 + vnoise(p / 3.7) * 0.15;
          coral = smoothstep(0.5, 0.6, rn) * smoothstep(16.0, 5.0, depth) * smoothstep(0.2, 1.0, depth) * min(1.0, reef * 4.0); // (#567: x4, Bora Bora's 0.15 read as no coral at all; the lagoon's photos are mottled with coral heads)
          seabed = mix(seabed * (0.92 + 0.16 * vnoise(p / 2.1)), vec3(0.19, 0.16, 0.11) + vec3(0.05, 0.08, 0.02) * vnoise(p / 5.0), coral * 0.8);
        }
        // light reaching the seabed and coming back is absorbed per colour (red fastest, then green, blue least): white
        // sand under a few metres of clear water turns turquoise by itself, deeper it fades into the in-scattered colour
        { float path = depth * (1.0 + 1.0 / max(v.y, 0.25)); vec3 T = exp(-vec3(0.38, 0.072, 0.05) * path * (1.0 + coral * 0.3));
          body = seabed * T + mix(shallowCol * 0.55, body, dk) * (1.0 - T); }
        float lit = clamp(dot(vec3(0.0, 1.0, 0.0), sunDir) * 0.8 + 0.2, 0.0, 1.0);
        body *= (amb * 0.55 + lit * length(sunCol) * 0.45);
        vec3 col = mix(body, sky, fres) + spec;
        // shoreline foam: animated bands rolling towards the beach
        float shore = 1.0 - smoothstep(0.0, 1.4, depth);
        float foam = 0.0;
        if (shore > 0.0) { float bands = smoothstep(0.55, 0.95, sin(depth * 4.0 - uTime * 1.6 + texture2D(nrm, p / 37.0).r * 4.0) * 0.5 + 0.5); foam = shore * (0.35 + 0.65 * bands) * foamAmt; }
        #ifdef WATER_REEF
        // (Bora Bora #567) surf on the barrier reef: the ocean's swell breaks where the bottom rises steeply to the reef
        // crest, a white band ~30 m wide along it, the lagoon side calm. The bottom's slope from the screen-space
        // derivatives of the depth (no extra reads): steep (> ~0.1, the reef's outer wall) and shallow (< ~12 m) is surf;
        // the lagoon's gentle shores and the beaches keep the foam above. x: metres out from the crest (depth / slope),
        // the white water rolling out from it to ~60 m, broken up along the reef by drifting noise. Islands only (a define).
        float slope = length(vec2(dFdx(depth), dFdy(depth))) / max(length(vec2(length(dFdx(p)), length(dFdy(p)))), 0.05);
        { float x = depth / max(slope, 0.05);
          float surf = smoothstep(0.07, 0.2, slope) * (1.0 - smoothstep(6.0, 16.0, depth)) * (1.0 - smoothstep(20.0, 65.0, x));
          float brk = vnoise(p / 23.0 + vec2(uTime * 0.05, -uTime * 0.03)) * 0.6 + vnoise(p / 7.0 - uTime * 0.11) * 0.4;
          float roll = smoothstep(0.4, 0.9, sin(x * 0.35 - uTime * 1.3 + brk * 5.0) * 0.5 + 0.5);
          foam = max(foam, surf * mix(0.6, 1.0, roll) * smoothstep(0.15, 0.45, brk + 0.3 * (1.0 - x / 65.0)) * 1.2); }
        #endif
        float lightAmt = amb * 0.45 + lit * min(1.0, length(sunCol)) * 0.7;
        col = mix(col, vec3(0.9, 0.93, 0.95) * lightAmt, clamp(foam, 0.0, 1.0) * 0.85);
        #ifdef WATER_LITE
        { vec3 fT, fI; fogLiteV(vW, false, fT, fI); col = col * fT + fI; } // (Low: the haze every other Low material takes, FogLite's, here per pixel)
        #else
        col = applyHeightFog(col, vW, fogColor);
        #endif
        gl_FragColor = vec4(col, 1.0);
        // (its depth: lifted per vertex, see the vertex shader)
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  mat.userData.U = U; mat.userData.lite = !!o.lite;
  return mat;
}

