// The player's vehicle in New mode (#642 P6): its exterior and cockpit shell, drawn from the batches src/acBatch.js
// already makes, with gfx/materials/vehicle_low.mat. Notes: src/gfx/layers/notes/vehicle.md.
//
//   build side   unchanged and shared: the part tree (aircraft.js, parts.js, partDetail.js, ...), three's geometry
//                classes, and acBatch.js, which gathers the plain meshes into one BatchedMesh per shared material and
//                keeps each part's pose (root-relative matrix) and visibility in that batch every frame (syncBatch)
//   Classic      unchanged: those BatchedMeshes
//   New          this layer, at the acBatch.js choke point. Per batch: ONE mesh (the batch's vertices, each part's copy
//                tagged with its row in a part table), ONE material instance, ONE drawable whose transform is the
//                vehicle root's. The part table (RGBA32F, 4 texels a part: the batch's own instance matrices, zero for a
//                hidden part) is one texture for the whole vehicle, rewritten when a pose changed. So a 100-part vehicle
//                is about 10 draws and one small texture upload a frame (the measurement: notes/vehicle.md).
// How each kind of change reaches the core:
//   pose every frame      syncBatch writes three's batch matrices; update() copies them into the part table and sends
//                         one TEXTURE_DATA when any changed, plus the root's transform (XFORM_LIST)
//   a part damaged        syncBatch evicts it (hidden in its batch: a zero row here) and the mesh draws itself again:
//                         update() finds the evicted meshes (their layers back on) and gives each a drawable of its own
//                         (its geometry, its material through the same harvest), posed by its matrixWorld every frame
//   a part swapped        the same path (a new material or geometry is an eviction in acBatch.js)
//   a livery repainted    applyLivery makes new materials, so the vehicle is rebuilt and batched again: a new batch set
//   a vehicle rebuilt     F.ac or ac.batch is a new object: every core object of the old one is destroyed, then made again
// The lean family (#642 vehicle lean adopt: leanKind, leanBuild, the paint bake vehicleLean.js): a batch it can draw has a
// second mesh, its paint baked per vertex, a drawable per program range; notes/vehicle.md "The lean family in the game"
// Materials: a batch's three material is read once: its fields, its maps, and its shader hooks' uniforms (the hook chain
// run once on three's own physical shader text, harvest() below: the uniform objects are the live ones, shared with the
// game). Which patches it has decides the material's feature flags; a hook this layer doesn't know is reported once.
// Name: F.ac.root, the Classic owner.
import { rendererStub } from '../canvasSize.js';
import { drawnTexels } from '../../materialMerge.js';
import * as THREE from 'three';
import { registerLayer, registerFacts, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { simplifyMesh, simplifyParts } from '../../simplified.js';
import { MeshoptSimplifier as MS } from '../../../vendor/addons/meshopt_simplifier.module.js';
import { LEAN, bakeSteps as leanBakeSteps, layersOf, LEAN_ATTRS } from './vehicleLean.js';
import { leanBakeK, layoutK } from '../../vehicleK.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'F.ac.root': [{ output: 'vehicle_low', needs: ['veh:vehicle_low'] }, { output: 'vehicle_low_blend', needs: ['veh:vehicle_low_blend'] }, { output: 'vehicle_low_a', needs: ['veh:vehicle_low_a'] }, { output: 'vehicle_low_clip', needs: ['veh:vehicle_low_clip'] }, { output: 'vehicle_lamp_low', needs: ['veh:vehicle_lamp_low'] }, { output: 'vehicle_low_l0', needs: ['veh:vehicle_low_l0'] }, { output: 'vehicle_low_l8', needs: ['veh:vehicle_low_l8'] }, { output: 'vehicle_low_blend_l0', needs: ['veh:vehicle_low_blend_l0'] }, { output: 'vehicle_low_clip_l0', needs: ['veh:vehicle_low_clip_l0'] }, { output: 'vehicle_low_add_l0', needs: ['veh:vehicle_low_add_l0'] },
  /* (#642 vehicle lean adopt: the lean family, LEAN_OUT below) */
  { output: 'vehicle_lean_px', needs: ['veh:vehicle_lean_px'] }, { output: 'vehicle_lean_cc', needs: ['veh:vehicle_lean_cc'] }, { output: 'vehicle_lean_skin', needs: ['veh:vehicle_lean_skin'] }, { output: 'vehicle_lean_grime', needs: ['veh:vehicle_lean_grime'] },
  { output: 'vehicle_lean_e1', needs: ['veh:vehicle_lean_e1'] }, { output: 'vehicle_lean_e2', needs: ['veh:vehicle_lean_e2'] }, { output: 'vehicle_lean_e3', needs: ['veh:vehicle_lean_e3'] }, { output: 'vehicle_lean_glass', needs: ['veh:vehicle_lean_glass'] },
  /* (#642 vehicles rest: brushed metal, decals, the heat glow's own pass) */
  { output: 'vehicle_lean_rmap', needs: ['veh:vehicle_lean_rmap'] }, { output: 'vehicle_lean_decal', needs: ['veh:vehicle_lean_decal'] }, { output: 'vehicle_lean_heat', needs: ['veh:vehicle_lean_heat'] }, { output: 'vehicle_lean_unlit', needs: ['veh:vehicle_lean_unlit'] },
  { output: 'vehicle_lean_skin_r', needs: ['veh:vehicle_lean_skin_r'] }, { output: 'vehicle_lean_skin_w', needs: ['veh:vehicle_lean_skin_w'] }, { output: 'vehicle_lean_grime_w', needs: ['veh:vehicle_lean_grime_w'] }, { output: 'vehicle_lean_e1_w', needs: ['veh:vehicle_lean_e1_w'] }, { output: 'vehicle_lean_e2_w', needs: ['veh:vehicle_lean_e2_w'] }, { output: 'vehicle_lean_e3_w', needs: ['veh:vehicle_lean_e3_w'] }],
};
/* the lean outputs, for the layers that draw a vehicle by the hangar's way (hangar.js, tunnel.js, pictures.js: warmed at their boot) */
export const LEAN_OUTPUTS = ['vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit',
  'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'];
/* (the other layers' vehicles, #642 vehicles rest: parked and traffic aircraft, boats; never past Mach 1: no heat pass) */
export const LEAN_OTHER = LEAN_OUTPUTS;

/* #642 D1: the flight's vehicle facts for the warm-up (layers.js warmFacts): veh:<output> for every output this vehicle can
   be drawn with, read from its own materials by makeInstance's choice (pickMat): its batches (mode b, the vehicle's
   livery bucket), every mesh under its root drawn by itself (mode a, or clip; hidden ones too: flames, discs, debris), the
   copies a flight makes (a scorched or retracted part is a clone that keeps no livery hook: blended and clipped _l0, and
   vehicle_low_a for any dented or broken part). No batch yet: no facts (every output warmed). Also its kind: air (wings,
   a rotor, jets or rockets: it can climb to space and dive past Mach 0.86), hud, streaks, boatfx, beams, spot */
registerFacts((G, add) => {
  const F = G.flight, ac = F?.ac; if (!ac?.root) return;
  const parts = ac.parts || [], eng = (k) => parts.some((p) => p.d?.engine?.type === k);
  add('air', ac.isHeli || ac.isRocket || eng('jet') || eng('rocket') || parts.some((p) => p.d?.cat === 'wing') || !(ac.isCar || ac.isBoat || ac.isBike));
  let hud = false; ac.root.traverse((o) => { if (o.isMesh && o.material?.isShaderMaterial && o.material.uniforms?.uLad) hud = true; }); add('hud', hud);
  add('streaks', F.streaks); add('boatfx', F.boatFx); add('beams', F.nav?.beams?.length > 0); add('spot', F.nav?.spot);
  const B = ac.batch; if (!B?.batches) return;
  const out = new Set(['vehicle_low_a', 'vehicle_lamp_low']), lm = liveryMax(B.batches.map((b) => b.material));
  for (const b of B.batches) { out.add(MAT_OUTPUT[pickMat(b.material, 'b', lm)]); for (const k of leanOutputsOf(b.material)) out.add(k); }
  ac.root.traverse((o) => {
    if (!o.isMesh && !o.isPoints && !o.isLine) return;
    for (const m of [].concat(o.material || [])) {
      if (!m) continue;
      for (const k of [pickMat(m, 'a'), pickMat(m, 'b', lm), m.clippingPlanes?.length ? pickMat(m, 'clip') : null]) if (k) out.add(MAT_OUTPUT[k]);
      if (leanKind(m) === 'lean_unlit') out.add(LEAN_OUT.lean_unlit); /* (a disc drawn by itself, #642 vehicles rest) */
      if (m.transparent) out.add(m.blending === THREE.AdditiveBlending ? 'vehicle_low_add_l0' : 'vehicle_low_blend_l0');
    }
  });
  if (ac.hasRetract) { out.add('vehicle_low_clip_l0'); out.add('vehicle_low_clip'); }
  for (const k of [...Object.values(MAT_OUTPUT), ...LEAN_OUTPUTS, LEAN_OUT.lean_heat]) add('veh:' + k, out.has(k));
});

export const ID = 'F.ac.root';
export const VEH = { mode: 'b' }; // 'b': part table, one draw per batch; 'a': one drawable per part (the measurement)
/* (#642 vertex cost: the chase view's level. From the chase camera (~20 m) a Kestrel's 60.5k triangles were 26k of its 32k
   on screen under a pixel's area (tools/gfx/vertcount.py, pose A, 1920 x 934): each such triangle shades whole 2 x 2 pixel
   quads of a 3,000-7,700-instruction fragment program. Each batch's mesh carries a second index after its own, every part's
   triangles simplified to within err m (meshoptimizer, across attribute seams (seams) with the normal and uv weighed in
   (nw, uw), the vertices kept: dents, the cabin bake and the livery's positions are the same vertices): the Kestrel 60.5k
   -> 33.8k triangles, 60 ms at build on the Mac. Chosen by pictures (New against New, poses A and B, zoomed): err 0.01 m
   with nw 0.01 (9.6k) smudged the tail stripe and lost the wing's panel lines, 0.01 with 0.03 (19k) moved the stripe's
   edge; 0.006 with 0.05 showed nothing past the strobes' noise. The drawable draws it while err stays under px of a
   pixel from the camera (the drawing buffer's height and fov), back with 10% hysteresis. on: false (the renderer diagnostics' 'A / B vehicle full detail', a row until #642 vehicle lean adopt put 'vehicle today's programs' in its place): always the full mesh. Not
   in the hangar, nor option a, nor an evicted or broken-off part (drawn by itself) */
export const VEH_LOD = { on: true, err: 0.006, px: 0.5, nw: 0.05, uw: 0.05, seams: true };
const REC = 4, PER_ROW = 256;
const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const FLIPV = [1, 0, 0, 0, -1, 0, 0, 1, 1]; // (u, 1 - v), column-major mat3
const _f32 = new Float32Array(16), F32 = (e) => { _f32.set(e); return _f32; }, _rp = new THREE.Vector3();
const inCrew = (o, root) => { for (; o && o !== root; o = o.parent) if (o.name === 'crew') return true; return false; };
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const KNOWN = new Set(['fogColor', 'fogNear', 'fogFar', 'fogLite', 'fogSunDir', 'fogSunColor', 'fogBase', 'fogFalloff', 'fogLin', 'fogLA', 'fogLB', 'fogLC', 'fogLP',
  'fogLZ', 'fogLExt', 'fogLGlow', 'fogLSunH', 'fogLE0', 'fogLF', 'fogLH', 'envLiteK', 'envLiteHz', 'envLiteZen', 'envLiteGnd', 'fogSpace', 'skyLUT', 'fogExt', 'fogSkyMix',
  'uHeatFwd', 'uHeatAxis', 'uHeatNose', 'uHeatLen', 'uHeatC', 'uHeatAmb', 'uCabinSunDir', 'uCabinSunBake', 'uCabinDebug', 'uCabinNight', 'uCabinLampCol',
  'uGrime', 'livData', 'livArt', 'livN', 'livMask', 'uRelK', 'navTime', 'navNight']);
const warned = new Set();
const warnOnce = (k, msg) => { if (!warned.has(k)) { warned.add(k); console.warn('vehicle layer: ' + msg); } };

// the material's hook chain run on three's physical (standard) or basic shader text: its uniforms and patched source.
// Kept per material while its hook and version are the same (#642 H1: the hangar's pictures and the tunnel draw every mesh
// by itself, and a vehicle shares a few materials over hundreds of meshes: ~1 ms of shader text per call)
const HARVESTED = new WeakMap();
function harvest(m) {
  const k = HARVESTED.get(m); if (k && k.hook === m.onBeforeCompile && k.version === m.version) return k.out;
  const out = harvestNow(m); HARVESTED.set(m, { hook: m.onBeforeCompile, version: m.version, out }); return out;
}
function harvestNow(m) {
  const lib = m.isMeshStandardMaterial ? THREE.ShaderLib.physical : m.isMeshBasicMaterial ? THREE.ShaderLib.basic : null;
  const sh = { uniforms: {}, vertexShader: lib?.vertexShader || '', fragmentShader: lib?.fragmentShader || '', defines: { ...(m.defines || {}) } };
  try { m.onBeforeCompile.call(m, sh, null); } catch (e) { warnOnce('hook' + m.uuid, `hook of ${m.name || m.type} failed: ${e.message}`); }
  const U = sh.uniforms, src = sh.vertexShader + sh.fragmentShader;
  /* (boatParts.js relief: one kind per material, no uniform; told apart by its bump's code: vehicle_low.mat kinds 4-6) */
  const boatK = /rBump/.test(src) && !/vRelK|uRelK/.test(src) ? (/vRelP\.xz \* 55\.0/.test(src) ? 4 : /rN\(vRelP \* 320\.0\)/.test(src) ? 5 : /rN\(vRelP \* 700\.0\)/.test(src) ? 6 : -1) : -1;
  if (/rBump/.test(src) && !/vRelK|uRelK/.test(src) && boatK < 0) warnOnce('relief' + m.uuid, `an unported relief (${m.name || m.customProgramCacheKey?.() || m.type}): drawn without it`);
  const f = { heat: !!U.uHeatC, cabin: /vCabinSun/.test(src), lamp: /#define CABIN_LAMP/.test(src), grime: !!U.uGrime, skinUv: /uv1M/.test(src), livery: !!U.livData,
    relief: (/vRelK|uRelK/.test(src) && /rBump/.test(src)) || boatK >= 0, boatK, nav: !!U.navTime, pv: /vPvRM/.test(src) };
  const unknown = Object.keys(U).filter((k) => !KNOWN.has(k));
  if (unknown.length) warnOnce('u' + unknown.join(), `unported uniforms ${unknown.join(', ')} (${m.name || m.type}): drawn without them`);
  if (f.lamp) warnOnce('lamp', 'the cabin night lamps (CABIN_LAMP) are not ported: drawn without them');
  return { U, f, src };
}

const MAPS = { map: 'mapT', aoMap: 'aoT', bumpMap: 'bumpT', roughnessMap: 'roughT', emissiveMap: 'emisT', alphaMap: 'alphaT', metalnessMap: 'metalT' };
const wrap = (w) => (w === THREE.RepeatWrapping ? 'repeat' : w === THREE.MirroredRepeatWrapping ? 'mirror' : 'clamp');
const MINF = { [THREE.NearestFilter]: 'nearest', [THREE.LinearFilter]: 'linear', [THREE.NearestMipmapNearestFilter]: 'nearestMipNearest', [THREE.LinearMipmapNearestFilter]: 'linearMipNearest',
  [THREE.NearestMipmapLinearFilter]: 'nearestMipLinear', [THREE.LinearMipmapLinearFilter]: 'linearMipLinear' };
const isData = (t) => t.isDataTexture || !!t.image?.data;
const mipped = (t) => t.generateMipmaps && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter;
function samplerOf(t) {
  return SAMPLER.make({ min: mipped(t) || isData(t) ? MINF[t.minFilter] || 'linear' : t.minFilter === THREE.NearestFilter ? 'nearest' : 'linear', mag: t.magFilter === THREE.NearestFilter ? 'nearest' : 'linear',
    wrapS: wrap(t.wrapS), wrapT: wrap(t.wrapT), anisotropy: Math.min(2, t.anisotropy || 1) });
}
// a three texture's transform as the material reads it (mat3, column-major), v flipped where three flips the image
function texMatrix(t) {
  if (t.matrixAutoUpdate) t.updateMatrix();
  const m = new THREE.Matrix3().fromArray(t.matrix.elements);
  if (t.flipY && !isData(t)) m.premultiply(new THREE.Matrix3().fromArray(FLIPV));
  return Array.from(m.elements);
}

// a three geometry range -> the material's vertex layout (attributes: vehicle_low.mat's header). parts: per vertex
// part row (or a constant). opts.light (the hangar's, #642 H1): a scale on the vertex colour from the vertex's world
// position (opts.mats[k]: range k's world-from-geometry matrix, 16 floats). Returns { buffers, attributes, n }
/* (the hangar's light on every vertex: opts.light at its place in the world; null without one) */
function lightOf(g, ranges, opts) {
  if (!opts.light) return null; const P = g.attributes.position, L = new Float64Array(ranges.reduce((s, r) => s + r.vc, 0)); let o = 0;
  ranges.forEach((r, k) => { const m = opts.mats[k]; for (let i = r.vs; i < r.vs + r.vc; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); L[o++] = opts.light(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]); } });
  return L;
}
const _q = new THREE.Quaternion(), _z = new THREE.Vector3(0, 0, 1), _n = new THREE.Vector3();
const LAY_ATTRS = [
  { slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 },
  { slot: 'tangents', type: 'i16x4', normalized: true, buffer: 1, offset: 0, stride: 8 },
  { slot: 'uv0', type: 'f32x2', buffer: 2, offset: 0, stride: 8 },
  { slot: 'uv1', type: 'f32x2', buffer: 3, offset: 0, stride: 8 },
  ...[0, 1, 2, 3, 4].map((k) => ({ slot: 'custom' + k, type: 'f32x4', buffer: 4, offset: 16 * k, stride: 80 })),
];
export function layout(g, ranges, opts) {
  const K = layoutK(g, ranges, { partK: opts.partK, liv: opts.liv, livM: opts.livM, light: lightOf(g, ranges, opts) }); if (K) return { ...K, attributes: LAY_ATTRS }; /* (compiled: vehicleK.js; below, its JavaScript) */
  const A = g.attributes, n = ranges.reduce((s, r) => s + r.vc, 0);
  const pos = new Float32Array(n * 3), tan = new Int16Array(n * 4), uv0 = new Float32Array(n * 2), uv1 = new Float32Array(n * 2), cu = new Float32Array(n * 20);
  const get = (a, i, k, d) => (a ? (k < a.itemSize ? a.getComponent(i, k) : d) : d);
  let o = 0, ri = 0;
  for (const r of ranges) {
    const lm = opts.light ? opts.mats[ri] : null, vm = opts.liv && !A.livPos && opts.livM ? opts.livM[ri] : null; ri++;
    for (let j = 0; j < r.vc; j++, o++) {
      const i = r.vs + j;
      pos[o * 3] = A.position.getX(i); pos[o * 3 + 1] = A.position.getY(i); pos[o * 3 + 2] = A.position.getZ(i);
      if (A.normal) _n.fromBufferAttribute(A.normal, i).normalize(); else _n.set(0, 0, 1);
      if (_n.z < -0.99999) _q.set(1, 0, 0, 0); else _q.setFromUnitVectors(_z, _n); // (the shortest arc from +Z: CONVENTIONS.md)
      if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
      tan[o * 4] = Math.round(_q.x * 32767); tan[o * 4 + 1] = Math.round(_q.y * 32767); tan[o * 4 + 2] = Math.round(_q.z * 32767); tan[o * 4 + 3] = Math.round(_q.w * 32767);
      if (A.uv) { uv0[o * 2] = A.uv.getX(i); uv0[o * 2 + 1] = A.uv.getY(i); }
      const u1 = A.uv1 || A.uv; if (u1) { uv1[o * 2] = u1.getX(i); uv1[o * 2 + 1] = u1.getY(i); }
      const c = o * 20;
      cu[c] = get(A.color, i, 0, 1); cu[c + 1] = get(A.color, i, 1, 1); cu[c + 2] = get(A.color, i, 2, 1); cu[c + 3] = r.part;
      if (lm) { const x = pos[o * 3], y = pos[o * 3 + 1], z = pos[o * 3 + 2], k = opts.light(lm[0] * x + lm[4] * y + lm[8] * z + lm[12], lm[1] * x + lm[5] * y + lm[9] * z + lm[13], lm[2] * x + lm[6] * y + lm[10] * z + lm[14]); cu[c] *= k; cu[c + 1] *= k; cu[c + 2] *= k; }
      cu[c + 4] = A.pvRM ? A.pvRM.getX(i) : -1; cu[c + 5] = A.pvRM ? A.pvRM.getY(i) : 0;
      cu[c + 6] = A.livMaskA ? A.livMaskA.getX(i) : A.relK ? A.relK.getX(i) : opts.partK; cu[c + 7] = 0;
      cu[c + 8] = get(A.cabinLight, i, 0, 1); cu[c + 9] = get(A.cabinLight, i, 1, 0); cu[c + 10] = get(A.cabinLight, i, 2, 1); cu[c + 11] = get(A.cabinLight, i, 3, 0);
      cu[c + 12] = get(A.cabinSun, i, 0, 1); cu[c + 13] = get(A.cabinSun, i, 1, 0); cu[c + 14] = get(A.cabinSun, i, 2, 0); cu[c + 15] = get(A.cabinSun, i, 3, 0);
      /* (a livery's frame is its livPos; a geometry without one: its position through opts.livM, the range's batch matrix
         (build below), else GL's default (0, 0, 0), as Classic reads; the relief's frame is the position) */
      const F = opts.liv ? A.livPos : A.position; if (F) { cu[c + 16] = F.getX(i); cu[c + 17] = F.getY(i); cu[c + 18] = F.getZ(i); }
      else if (vm) { const x = pos[o * 3], y = pos[o * 3 + 1], z = pos[o * 3 + 2]; cu[c + 16] = vm[0] * x + vm[4] * y + vm[8] * z + vm[12]; cu[c + 17] = vm[1] * x + vm[5] * y + vm[9] * z + vm[13]; cu[c + 18] = vm[2] * x + vm[6] * y + vm[10] * z + vm[14]; }
      cu[c + 19] = 0;
    }
  }
  return { buffers: [pos, tan, uv0, uv1, cu], attributes: LAY_ATTRS, n };
}
export function indicesOf(g, ranges, n) {
  const ix = g.index, total = ranges.reduce((s, r) => s + (ix ? r.ic : r.vc), 0), I = n > 65535 ? new Uint32Array(total) : new Uint16Array(total);
  let o = 0, base = 0;
  for (const r of ranges) {
    if (ix) { let lo = Infinity; for (let k = 0; k < r.ic; k++) lo = Math.min(lo, ix.getX(r.is + k)); const off = lo >= r.vs ? r.vs : 0; for (let k = 0; k < r.ic; k++) I[o++] = ix.getX(r.is + k) - off + base; }
    else for (let k = 0; k < r.vc; k++) I[o++] = base + k;
    base += r.vc;
  }
  return I;
}

// the chase view's index for a batch (VEH_LOD): each part's triangles simplified to within err m in the vehicle's frame
// (err over the part's scale in its own), numbered as indicesOf numbers them (each range's vertices after the last's)
export function lodIndicesOf(g, ranges, n, scales, err) {
  const ix = g.index, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, out = []; let base = 0, total = 0;
  const raw = [[P, 3], [N, 3], [U, 2]].every(([a, w]) => !a || (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute && a.itemSize === w)); /* (plain floats: read from the arrays) */
  const wt = [VEH_LOD.nw, VEH_LOD.nw, VEH_LOD.nw, VEH_LOD.uw, VEH_LOD.uw], flags = VEH_LOD.seams ? ['ErrorAbsolute', 'Permissive'] : ['ErrorAbsolute'];
  const K = raw && ix && ranges.some((r) => r.ic >= 48) ? simplifyParts(P.array, [{ a: N?.array, n: 3 }, { a: U?.array, n: 2 }], wt, flags) : null, KI = K?.list(ix.array);
  for (let k = 0; k < ranges.length; k++) {
    const r = ranges[k];
    if (!ix || r.ic < 48) { const m = ix ? r.ic : r.vc, L = new Uint32Array(m); /* (small or unindexed: as it is) */
      if (ix) { let lo = Infinity; for (let j = 0; j < r.ic; j++) lo = Math.min(lo, ix.getX(r.is + j)); const off = lo >= r.vs ? r.vs : 0; for (let j = 0; j < r.ic; j++) L[j] = ix.getX(r.is + j) - off + base; }
      else for (let j = 0; j < r.vc; j++) L[j] = base + j;
      out.push(L); total += m; base += r.vc; continue; }
    { const S = K?.part(KI, r.is, r.ic, r.vs, r.vc, err / (scales[k] || 1)); if (S?.length) { const O = new Uint32Array(S.length); for (let j = 0; j < S.length; j++) O[j] = S[j] + base; out.push(O); total += O.length; base += r.vc; continue; } } /* (compiled: simplifyK.js; below, its JavaScript) */
    let lo = Infinity; for (let j = 0; j < r.ic; j++) lo = Math.min(lo, ix.getX(r.is + j)); const off = lo >= r.vs ? r.vs : 0;
    const L = new Uint32Array(r.ic); for (let j = 0; j < r.ic; j++) L[j] = ix.getX(r.is + j) - off;
    const pos = new Float32Array(r.vc * 3), at = new Float32Array(r.vc * 5);
    if (raw) { pos.set(P.array.subarray(r.vs * 3, (r.vs + r.vc) * 3)); const n = N?.array, u = U?.array; for (let v = 0, s3 = r.vs * 3, s2 = r.vs * 2, q = 0; v < r.vc; v++, s3 += 3, s2 += 2, q += 5) { if (n) { at[q] = n[s3]; at[q + 1] = n[s3 + 1]; at[q + 2] = n[s3 + 2]; } if (u) { at[q + 3] = u[s2]; at[q + 4] = u[s2 + 1]; } } }
    else for (let v = 0; v < r.vc; v++) { const s0 = r.vs + v; pos[v * 3] = P.getX(s0); pos[v * 3 + 1] = P.getY(s0); pos[v * 3 + 2] = P.getZ(s0);
      if (N) { at[v * 5] = N.getX(s0); at[v * 5 + 1] = N.getY(s0); at[v * 5 + 2] = N.getZ(s0); } if (U) { at[v * 5 + 3] = U.getX(s0); at[v * 5 + 4] = U.getY(s0); } }
    let S = simplifyMesh(L, pos, at, 5, wt, err / (scales[k] || 1), flags);
    if (!S.length) S = L; /* (a part simplified away: kept whole, never a hole) */
    const O = new Uint32Array(S.length); for (let j = 0; j < S.length; j++) O[j] = S[j] + base;
    out.push(O); total += O.length; base += r.vc;
  }
  const I = n > 65535 ? new Uint32Array(total) : new Uint16Array(total); let o = 0; for (const L of out) { I.set(L, o); o += L.length; }
  I.counts = out.map((L) => L.length / 3); /* (each range's triangles: the lean bake's runs) */
  return I;
}
// is the chase view's level wanted for a vehicle at root position p (VEH_LOD): err under px pixels from the camera
function lodWanted(camera, p, was) {
  if (!VEH_LOD.on || !camera?.isPerspectiveCamera) return false;
  const H = globalThis.document?.getElementById('c')?.height || 0; if (!H) return false;
  const pix = 2 * Math.tan((camera.fov * Math.PI) / 360) / (camera.zoom || 1) / H, d = camera.position.distanceTo(p);
  return VEH_LOD.err / Math.max(1e-3, d) < VEH_LOD.px * pix * (was ? 1.1 : 1 / 1.1);
}

/* (#642 vehicles rest) the same test for another layer's vehicle: a level err m off, at p (or dist m away) */
export function lodOk(camera, p, err, was, dist) {
  if (!camera?.isPerspectiveCamera) return false;
  const H = globalThis.document?.getElementById('c')?.height || 0; if (!H) return false;
  const pix = 2 * Math.tan((camera.fov * Math.PI) / 360) / (camera.zoom || 1) / H, d = dist ?? camera.position.distanceTo(p);
  return err / Math.max(1e-3, d) < VEH_LOD.px * pix * (was ? 1.1 : 1 / 1.1);
}

// ---------------- the layer's state ----------------
function S0(ctx) { return ctx.veh; }

export async function setup(ctx, lean = false, heat = true) {
  const g = ctx.gfx;
  const V = (ctx.veh = { mats: {}, tex: new Map(), built: null, ms: 0, frames: 0, uploads: 0, bytes: 0, builds: 0, live: { ms: 0, updates: 0, meshUploads: 0, bytes: 0, texMs: 0, texUpdates: 0, texUploads: 0, texBytes: 0 } });
  await MS.ready;
  V.mats.opaque = await ctx.material('vehicle_low');
  V.mats.blend = await ctx.material('vehicle_low_blend');
  V.mats.a = await ctx.material('vehicle_low_a');
  V.mats.clip = await ctx.material('vehicle_low_clip');
  V.mats.lamp = await ctx.material('vehicle_lamp_low');
  /* (the livery buckets, #642: a vehicle's opaque program holds only as many written-out livery layers as its livery uses. Each
     layer is ~590 SPIR-V instructions and 7 texture reads of program whether taken or not (vehicle_low.mat VEH_LIVN):
     per vehicle (makeInstance's livMax; blended and clipped parts per part): no livery -> the _l0 outputs (2,970 instructions, 8 reads, against 17,095 and 176), 1-8 layers (every stock livery)
     -> vehicle_low_l8 (7,703, 64), more -> vehicle_low (24 layers, liveries.js MAXL)) */
  V.mats.l0 = await ctx.material('vehicle_low_l0'); V.mats.l8 = await ctx.material('vehicle_low_l8');
  V.mats.blendL0 = await ctx.material('vehicle_low_blend_l0'); V.mats.clipL0 = await ctx.material('vehicle_low_clip_l0');
  V.mats.addL0 = await ctx.material('vehicle_low_add_l0'); /* (#642 P9: three's AdditiveBlending, the engines' flames and shock diamonds) */
  /* (#642 vehicle lean adopt: the lean family, for the player's vehicle in flight and the hangar's way of drawing one: the
     hangar, the tunnel, the pictures; #642 vehicles rest: the parked and traffic aircraft and the boats, airportArea.js and
     airWater.js, through leanOther) */
  if (lean) for (const [k, o] of Object.entries(LEAN_OUT)) if (heat || k !== 'lean_heat') V.mats[k] = await ctx.material(o); /* (heat: the player's; the other layers' vehicles never pass Mach 1) */
  // neutral textures: white (a map that changes nothing), and a 1x1 float table
  V.white = ctx.texture({ width: 1, height: 1, format: 'rgba8' }); g.textureData(V.white, new Uint8Array([255, 255, 255, 255]), { width: 1, height: 1 });
  V.zero = ctx.texture({ width: 1, height: 1, format: 'rgba32f' }); g.textureData(V.zero, new Float32Array(4), { width: 1, height: 1 });
}

// a three texture in the core (once per texture; ref-counted by the build that uses it)
function coreTexture(ctx, t, own) {
  const V = S0(ctx), g = ctx.gfx; let e = V.tex.get(t);
  if (e && e.version === t.version) { own.add(t); return e.id; }
  const im = t.image; if (!im || !(im.width > 0)) return t.isDataTexture ? V.zero : V.white;
  const srgb = t.colorSpace === THREE.SRGBColorSpace, data = im.data;
  const levels = mipped(t) ? Math.floor(Math.log2(Math.max(im.width, im.height))) + 1 : 1;
  let id;
  if (data) {
    const float = data instanceof Float32Array, fmt = float ? 'rgba32f' : srgb ? 'srgba8' : 'rgba8';
    if (t.format !== THREE.RGBAFormat || !(float || data instanceof Uint8Array || data instanceof Uint8ClampedArray)) { warnOnce('fmt' + t.format, `texture format ${t.format} not ported`); return V.white; }
    id = ctx.texture({ width: im.width, height: im.height, format: fmt, levels: float ? 1 : levels });
    g.textureData(id, float ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength), { width: im.width, height: im.height });
  } else {
    id = ctx.texture({ width: im.width, height: im.height, format: srgb ? 'srgba8' : 'rgba8', levels, webUpload: true });
    g.flush(); /* (the texture made in the core before its GL name is asked for: else the upload found no texture and was lost, the
                  liveries' decal art with it: the Kestrel's name and number, #642 H1) */
    g.uploadImage(id, im);
  }
  if (levels > 1) g.generateMipmaps(id);
  if (e) { /* (a changed texture: the old copy is released with the build that held it) */ }
  V.tex.set(t, (e = { id, version: t.version }));
  own.add(t); return id;
}

const liveryN = (U) => U.livN?.value ?? 24;
// the vehicle's livery bucket: the most layers any of its batches' liveries has (0: no livery)
export function liveryMax(materials) { let n = 0; for (const m of materials) { const { U, f } = harvest(m); if (f.livery && !m.transparent) n = Math.max(n, liveryN(U)); } return n; }
// the material instance for a three material (a batch's, or an evicted mesh's)
// livMax: the most livery layers of any batch of the vehicle (liveryMax): a liveried opaque batch draws with the bucket for
// that (setup); left out (the parked aircraft, the boats), the 24-layer program as before. An opaque batch with NO livery
// draws with vehicle_low_l0 whatever the vehicle's bucket (#642 vehicle lean: the same pixels, its program without the
// livery's 3,569 instructions and 56 reads that it never took). (It was one program per vehicle while Filament's
// tie-break by material decided the Dragonfly's coplanar body and lining: the lining's polygon offset decides it now.)
// which of setup's materials a three material is drawn with (V.mats' key), by mode and livMax as makeInstance
export function pickMat(m, mode, livMax) {
  const { U, f } = harvest(m), blend = !!m.transparent || f.nav, livN = f.livery ? liveryN(U) : 0;
  const opaque = !livN && mode !== 'a' ? 'l0' : livMax === undefined ? 'opaque' : !livMax ? 'l0' : livMax <= 8 ? 'l8' : 'opaque';
  const add = blend && m.blending === THREE.AdditiveBlending && !livN;
  return add ? 'addL0' : blend ? (livN ? 'blend' : 'blendL0') : mode === 'clip' ? (livN ? 'clip' : 'clipL0') : mode === 'a' ? 'a' : livN > (livMax ?? 24) ? 'opaque' : opaque;
}
export const MAT_OUTPUT = { opaque: 'vehicle_low', blend: 'vehicle_low_blend', a: 'vehicle_low_a', clip: 'vehicle_low_clip', lamp: 'vehicle_lamp_low', l0: 'vehicle_low_l0', l8: 'vehicle_low_l8',
  blendL0: 'vehicle_low_blend_l0', clipL0: 'vehicle_low_clip_l0', addL0: 'vehicle_low_add_l0' };
export function makeInstance(ctx, m, own, mode, livMax) {
  const V = S0(ctx), g = ctx.gfx, { U, f, src } = harvest(m);
  const blend = !!m.transparent || f.nav;
  const livN = f.livery ? liveryN(U) : 0;
  const mi = ctx.instance(V.mats[pickMat(m, mode, livMax)]);
  const canv = [];
  const tex = (name, t) => { if (t) { g.setTexture(mi, name, coreTexture(ctx, t, own), samplerOf(t)); g.setParam(mi, MAPS[name], 'mat3', texMatrix(t)); if (t.isCanvasTexture || t.image?.getContext) canv.push({ t, ver: t.version }); } else { g.setTexture(mi, name, V.white, SAMPLER.make()); g.setParam(mi, MAPS[name], 'mat3', IDENT); } };
  const real = (t) => (t && !t.userData?.neutral ? t : null);
  for (const k of Object.keys(MAPS)) tex(k, m[k] || null);
  const chOf = (t) => (t && t.channel === 1 ? 1 : 0);
  g.setParam(mi, 'fA', 'float4', [+!!m.map, +!!m.aoMap, +!!m.bumpMap, +!!m.roughnessMap]);
  g.setParam(mi, 'fB', 'float4', [+!!m.emissiveMap, +!!m.alphaMap, +!!m.metalnessMap, f.livery ? 1 : 0]);
  g.setParam(mi, 'ch', 'float4', [chOf(m.map), chOf(m.aoMap), chOf(m.bumpMap), chOf(m.roughnessMap)]);
  g.setParam(mi, 'ch2', 'float4', [chOf(m.emissiveMap), chOf(m.alphaMap), chOf(m.metalnessMap), /totalEmissiveRadiance \*= vColor\.rgb/.test(src) ? 1 : 0]); /* (w: liveDisplays.js tint) */
  const c = m.color || new THREE.Color(1, 1, 1);
  g.setParam(mi, 'diffuse', 'float4', [c.r, c.g, c.b, m.opacity ?? 1]);
  const e = m.emissive ? m.emissive.clone().multiplyScalar(m.emissiveIntensity ?? 1) : new THREE.Color(0, 0, 0);
  g.setParam(mi, 'emissive', 'float3', [e.r, e.g, e.b]);
  g.setParam(mi, 'pbr', 'float4', [m.roughness ?? 1, m.metalness ?? 0, m.aoMapIntensity ?? 1, m.bumpScale ?? 1]);
  const phys = !!m.isMeshPhysicalMaterial, sc = phys && m.specularColor ? m.specularColor : new THREE.Color(1, 1, 1);
  g.setParam(mi, 'spec', 'float4', [sc.r, sc.g, sc.b, phys ? m.ior ?? 1.5 : 1.5]);
  g.setParam(mi, 'coat', 'float4', [phys ? m.clearcoat || 0 : 0, phys ? m.clearcoatRoughness || 0 : 0, phys ? m.specularIntensity ?? 1 : 1, 0]);
  const sh = phys ? m.sheen || 0 : 0, shc = m.sheenColor; /* (three: sheenColor x sheen; the roughness clamped 0.07..1) */
  g.setParam(mi, 'sheen', 'float4', sh > 0 && shc ? [shc.r * sh, shc.g * sh, shc.b * sh, Math.min(1, Math.max(0.07, m.sheenRoughness ?? 1))] : [0, 0, 0, 1]);
  g.setParam(mi, 'clipP', 'float4', [0, 0, 0, 1e6]);
  const canopy = /float ga = mix\(diffuseColor\.a, 0\.9, fres\)/.test(src), decal = /vMapUv\.x = 1\.0 - vMapUv\.x/.test(src);
  g.setParam(mi, 'fD', 'float4', [f.nav ? 1 : 0, f.skinUv ? 1 : 0, phys && m.clearcoat > 0 ? 1 : 0, canopy ? 1 : decal ? 2 : 0]);
  const pre = m.blending === THREE.CustomBlending && m.blendSrc === THREE.OneFactor ? 1 : 0;
  if (f.livery) {
    g.setTexture(mi, 'livData', coreTexture(ctx, U.livData.value, own), SAMPLER.make({ min: 'nearest', mag: 'nearest' }));
    const art = U.livArt?.value;
    if (art) g.setTexture(mi, 'livArt', coreTexture(ctx, art, own), samplerOf(art)); else g.setTexture(mi, 'livArt', V.white, SAMPLER.make());
    g.setParam(mi, 'liv', 'float4', [U.livN?.value ?? 0, art && art.flipY && !isData(art) ? 1 : 0, pre, 0]);
  } else { g.setTexture(mi, 'livData', V.zero, SAMPLER.make({ min: 'nearest', mag: 'nearest' })); g.setTexture(mi, 'livArt', V.white, SAMPLER.make()); g.setParam(mi, 'liv', 'float4', [0, 0, pre, m.isMeshBasicMaterial ? 1 : 0]); } /* (w: a basic material, unlit: vehicle_low.mat VEH_ADD, #642 High looks) */
  g.setTexture(mi, 'parts', V.table?.id || V.zero, SAMPLER.make({ min: 'nearest', mag: 'nearest' }));
  const side = m.side, dbl = side === THREE.DoubleSide;
  /* (a BackSide part is a cabin's lining, vehicleParts.js heliIn / cabIn2 / capsuleIn: where interior.js cut the skin open the
     skin holds its triangles again turned in, coincident with the lining, so either can win the depth tie. Classic's
     winner follows its materials' ids, which change with what was loaded before: the Dragonfly's body showed grey in
     one session and red in another. Here the lining is pushed back a little and always loses: the livery shows) */
  const lining = side === THREE.BackSide && !m.transparent;
  g.setState(mi, { cull: dbl ? 'none' : side === THREE.BackSide ? 'front' : 'back', doubleSided: dbl, depthWrite: m.depthWrite !== false, depthTest: m.depthTest !== false, ...(lining ? { polygonOffset: [1, 4] } : {}) });
  return { mi, m, U, f, blend, partK: U.livMask?.value ?? U.uRelK?.value ?? (f.boatK >= 0 ? f.boatK : 0), sent: new Map(), canv: canv.length ? canv : null };
}

// per frame: the patches' live uniforms, each sent only when its value changed (the frame-wide fog, sun, sky light,
// exposure and envLite are the core's global slots: layers/frameGlobals.js, vehicle_low.mat SG_GLOBALS 1)
function put(ctx, I, name, type, v) {
  const p = I.sent.get(name); if (p && p.length === v.length && p.every((x, i) => x === v[i])) return;
  I.sent.set(name, v); ctx.gfx.setParam(I.mi, name, type, v);
}
export function frameParams(ctx, I) {
  const U = I.U, f = I.f, m = I.m, c = m.color;
  if (c) put(ctx, I, 'diffuse', 'float4', [c.r, c.g, c.b, m.opacity ?? 1]); /* (animated: a rotor disc's opacity) */
  put(ctx, I, 'fC', 'float4', [f.grime ? U.uGrime.value : 0, f.cabin ? 1 : 0, f.relief ? 1 : 0, f.heat ? 1 : 0]);
  if (f.heat && (U.uHeatC.value > 150 || !I.cool)) { I.cool = U.uHeatC.value <= 150; /* (cool: nothing glows at or below it, vehicle_low.mat: its numbers sent once, not every frame) */
    const fw = U.uHeatFwd.value, ax = U.uHeatAxis.value, no = U.uHeatNose.value;
    put(ctx, I, 'heatA', 'float4', [fw.x, fw.y, fw.z, U.uHeatLen.value]); put(ctx, I, 'heatB', 'float4', [ax.x, ax.y, ax.z, U.uHeatC.value]); put(ctx, I, 'heatC', 'float4', [no.x, no.y, no.z, U.uHeatAmb.value]);
  }
  if (f.cabin) { const d = U.uCabinSunDir.value; put(ctx, I, 'cabin', 'float4', [d.x, d.y, d.z, U.uCabinSunBake.value]); }
  if (f.nav) put(ctx, I, 'nav', 'float4', [U.navTime.value, U.navNight.value, 0, 0]);
}


// ---------------- the lean family (#642 vehicle lean adopt) ----------------
/* What a three material draws with on the lean family (gfx/materials/vehicle_lean.mat), or null (today's programs): the
   rare features stay on today's (relief, cabin light, sheen, nav lights, maps other than the skin's panel map, a
   specular colour or IOR of its own, an unlit material, a live panel's tint); the heat glow is today's too, switched to
   per frame (drawVehicle: past Mach 1). glass: a canopy with no map; grime / skin: a panelled skin (its one panel map
   as ao, roughness and bump); cc / px: a plain part with / without clearcoat. A livery (skins only) adds the edge programs */
export const LEAN_OUT = { lean_px: 'vehicle_lean_px', lean_cc: 'vehicle_lean_cc', lean_skin: 'vehicle_lean_skin', lean_grime: 'vehicle_lean_grime',
  lean_e1: 'vehicle_lean_e1', lean_e2: 'vehicle_lean_e2', lean_e3: 'vehicle_lean_e3', lean_glass: 'vehicle_lean_glass', lean_rmap: 'vehicle_lean_rmap', lean_decal: 'vehicle_lean_decal', lean_heat: 'vehicle_lean_heat', lean_unlit: 'vehicle_lean_unlit',
  lean_skin_r: 'vehicle_lean_skin_r', lean_skin_w: 'vehicle_lean_skin_w', lean_grime_w: 'vehicle_lean_grime_w', lean_e1_w: 'vehicle_lean_e1_w', lean_e2_w: 'vehicle_lean_e2_w', lean_e3_w: 'vehicle_lean_e3_w' };
const white3 = (c) => !c || (c.r === 1 && c.g === 1 && c.b === 1);
const real0 = (t) => (t && !t.userData?.neutral ? t : null);
/* (#642 vehicles rest: a sheen whose colour is black adds nothing in three (sheenColor x sheen: the bikes' satin car
   paint, planeMaterials.js carPaint), so it is no sheen here; a map's one read: the skin's panel map, a tyre's roughness
   and bump map (no skin hook: skinK 0), brushed metal's roughness map alone (lean_rmap), a decal's map or alpha map) */
const black3 = (c) => !c || (c.r === 0 && c.g === 0 && c.b === 0);
/* (#642 vehicles rest: a palette material, acBatch.js's kind that the player's batches already take apart but the parked
   planes keep (traffic.js parkedStatic): its map, roughness and metalness maps a few texels read nearest; baked here per
   vertex, each vertex its texel's colour, roughness (G) and metalness (B), as acBatch.js paletteFields) */
const PAL = new WeakMap();
function paletteOf(m) {
  if (PAL.has(m)) return PAL.get(m);
  let P = null;
  const ks = ['map', 'roughnessMap', 'metalnessMap'].filter((k) => real0(m[k]));
  if (ks.length && !m.transparent && !real0(m.alphaMap) && !real0(m.aoMap) && !real0(m.bumpMap) && !real0(m.emissiveMap)) {
    P = {};
    for (const k of ks) {
      const t = m[k], im = t.image;
      if (t.minFilter !== THREE.NearestFilter || t.magFilter !== THREE.NearestFilter || t.repeat.x !== 1 || t.repeat.y !== 1 || t.offset.x || t.offset.y || t.rotation || t.channel !== m[ks[0]].channel || !im || im.width * im.height > 64) { P = null; break; }
      let d = im.data && (im.data instanceof Uint8Array || im.data instanceof Uint8ClampedArray) && im.data.length === im.width * im.height * 4 ? im.data : null;
      if (!d && !im.data) d = drawnTexels(t);
      if (!d) { P = null; break; }
      P[k] = { t, d, W: im.width, H: im.height };
    }
  }
  PAL.set(m, P); return P;
}
/* what a palette multiplies each vertex's colour (3) and roughness and metalness (2) by: its texel there, as three samples it
   (v up, flipY rows from the top) */
function palFactors(pal, A, ranges) {
  const n = ranges.reduce((s, r) => s + r.vc, 0), C = new Float64Array(n * 3).fill(1), R = new Float64Array(n * 2).fill(1), q = pal[Object.keys(pal)[0]].t.channel === 1 ? A.uv1 || A.uv : A.uv;
  const U = new Float64Array(n * 2); if (q) { const w = q.itemSize, F = q.array instanceof Float32Array && !q.isInterleavedBufferAttribute && !q.normalized ? q.array : null; let o = 0; for (const r of ranges) for (let i = r.vs; i < r.vs + r.vc; i++) { U[o++] = F ? F[i * w] : q.getX(i); U[o++] = F ? F[i * w + 1] : q.getY(i); } }
  /* (each texel's numbers worked out once: 64 at most) */
  const lay = (p, out, nc, f) => { const { W, H, d } = p, T = new Float64Array(W * H * nc), flip = p.t.flipY; for (let k = 0; k < W * H; k++) f(T, k * nc, d, k * 4);
    for (let i = 0; i < n; i++) { const x = Math.min(W - 1, Math.max(0, Math.floor(U[i * 2] * W))), y = Math.min(H - 1, Math.max(0, Math.floor(U[i * 2 + 1] * H))), k = ((flip ? H - 1 - y : y) * W + x) * nc; out(i, T, k); } };
  if (pal.map) { const lin = pal.map.t.colorSpace === THREE.SRGBColorSpace; lay(pal.map, (i, T, k) => { C[i * 3] = T[k]; C[i * 3 + 1] = T[k + 1]; C[i * 3 + 2] = T[k + 2]; }, 3, (T, o, d, k) => { for (let c = 0; c < 3; c++) T[o + c] = lin ? sLin(d[k + c]) : d[k + c] / 255; }); }
  if (pal.roughnessMap) lay(pal.roughnessMap, (i, T, k) => { R[i * 2] = T[k]; }, 1, (T, o, d, k) => { T[o] = d[k + 1] / 255; });
  if (pal.metalnessMap) lay(pal.metalnessMap, (i, T, k) => { R[i * 2 + 1] = T[k]; }, 1, (T, o, d, k) => { T[o] = d[k + 2] / 255; });
  return { C, R };
}
const sLin = (b) => { const x = b / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
export const leanMap = (m, kind) => (kind === 'lean_skin_r' ? real0(m.bumpMap) : null) || real0(m.aoMap) || real0(m.roughnessMap) || real0(m.bumpMap) || real0(m.map) || real0(m.alphaMap) || null;
export function leanKind(m) {
  if (!LEAN.on || !m) return null;
  /* (#642 vehicles rest: an unlit blended part with no map: the prop and rotor discs, parts.js M.propDisc) */
  if (m.isMeshBasicMaterial) { const { f, src } = harvest(m); return m.transparent && !real0(m.map) && !real0(m.alphaMap) && m.blending === THREE.NormalBlending && !f.nav && !f.livery && !/totalEmissiveRadiance|vSide|navTime/.test(src) && !m.vertexColors ? 'lean_unlit' : null; }
  if (!m.isMeshStandardMaterial) return null;
  const { U, f, src } = harvest(m);
  if (f.relief || f.nav || f.boatK >= 0) return null; /* (the cabin light: per triangle, leanSource's cab; the cabin's night lamps (CABIN_LAMP) are not drawn by today's program either) */
  if (real0(m.emissiveMap) || (real0(m.metalnessMap) && !paletteOf(m)) || m.normalMap || m.lightMap || m.envMap || m.displacementMap) return null;
  if (m.isMeshPhysicalMaterial && (((m.sheen || 0) > 0 && !black3(m.sheenColor)) || (m.specularIntensity ?? 1) !== 1 || (m.ior ?? 1.5) !== 1.5 || !white3(m.specularColor) || (m.transmission || 0) > 0 || (m.iridescence || 0) > 0 || (m.anisotropy || 0) > 0)) return null;
  if (/totalEmissiveRadiance \*= vColor\.rgb/.test(src) || m.blending === THREE.AdditiveBlending || m.alphaTest > 0) return null;
  if (paletteOf(m)) return f.livery || f.grime ? null : m.isMeshPhysicalMaterial && m.clearcoat > 0 ? 'lean_cc' : 'lean_px'; /* (its maps baked per vertex) */
  const map = real0(m.map), alpha = real0(m.alphaMap);
  const ao = real0(m.aoMap), rmap = real0(m.roughnessMap), bump = real0(m.bumpMap); /* (acBatch.js's neutral 1x1 maps change nothing) */
  const win = !!map && !alpha && !m.transparent && f.grime && !!ao; /* (a skin's own map: the windows, the _w outputs) */
  if ((map || alpha) && !win) return m.transparent && !(map && alpha) && !ao && !rmap && !bump && !f.livery && !f.grime && !(m.isMeshPhysicalMaterial && m.clearcoat > 0) && m.blending === THREE.NormalBlending ? 'lean_decal' : null;
  const t = ao || rmap || bump, maps = !!t;
  if (m.transparent) return /float ga = mix\(diffuseColor\.a, 0\.9, fres\)/.test(src) && !maps && !f.livery ? 'lean_glass' : null;
  if (maps) {
    if (bump && rmap && rmap !== bump && !ao && !f.grime && !f.livery) return 'lean_skin_r'; /* (two maps: the bump's and the roughness's) */
    if ((ao && ao !== t) || (rmap && rmap !== t) || (bump && bump !== t)) return null;
    if (f.grime) return ao && rmap ? (U.uGrime.value > 0 ? 'lean_grime' : 'lean_skin') + (win ? '_w' : '') : null;
    if (f.livery || ao) return null;
    return bump ? 'lean_skin' : 'lean_rmap';
  }
  if (f.livery || f.grime) return null;
  return m.isMeshPhysicalMaterial && m.clearcoat > 0 ? 'lean_cc' : 'lean_px';
}
export function leanOutputsOf(m, heat = true) {
  const k = leanKind(m); if (!k) return [];
  const f = harvest(m).f, w = k.endsWith('_w') ? '_w' : '';
  return [LEAN_OUT[k], ...(f.livery ? [1, 2, 3].map((e) => LEAN_OUT['lean_e' + e + w]) : []), ...(heat && f.heat ? [LEAN_OUT.lean_heat] : [])];
}
/* the bake's source vertices for a geometry's ranges (numbered as layout numbers them: each range's after the last's).
   opts: mats (the hangar's light: range k's world-from-geometry matrix), light, livM (a livery batch without livPos:
   range k's batch matrix), skinM (range k's world-from-geometry matrix: the skin's uv1 scaled by the part's size) */
function leanSource(m, g, ranges, opts) {
  const A = g.attributes, { U, f } = harvest(m), n = ranges.reduce((s, r) => s + r.vc, 0);
  const src = { n, P: new Array(n * 3), N: new Array(n * 3), T: new Array(n * 2), L: new Array(n * 3).fill(0), C: new Array(n * 3), R: new Array(n * 2), part: new Array(n), mask: new Array(n) };
  const pal0 = paletteOf(m), pal = pal0 && palFactors(pal0, A, ranges), t = pal ? null : leanMap(m, opts.kind), aoT = t ? texMatrix(t) : IDENT, ch1 = t?.channel === 1, u1 = A.uv1 || A.uv, mask0 = U.livMask?.value ?? 0;
  const r0 = m.roughness ?? 1, m0 = m.metalness ?? 0;
  const wm = opts.win ? real0(m.map) : opts.kind === 'lean_skin_r' ? real0(m.roughnessMap) : null, wT = wm ? texMatrix(wm) : null, T2 = wm ? (src.T2 = new Array(n * 2)) : null; /* (the windows' uv: the map's channel and transform, unscaled) */
  /* (the cabin light, cabinLight.js: a corner whose light (1, 0, 1, 0) or sun (1, 0, 0, 0, while the sun bake is on) is not
     the default is inside the cabin; its triangles stay on today's program) */
  const cab = f.cabin && (A.cabinLight || A.cabinSun) ? (src.cab = new Array(n).fill(0)) : null, sun = !!U.uCabinSunBake?.value;
  let o = 0, ri = 0;
  for (const r of ranges) {
    const lm = opts.light ? opts.mats[ri] : null, vm = f.livery && !A.livPos && opts.livM ? opts.livM[ri] : null, sm = opts.skinM?.[ri];
    const su = f.skinUv && sm ? Math.hypot(sm[8], sm[9], sm[10]) : 1, sv = f.skinUv && sm ? Math.hypot(sm[0], sm[1], sm[2]) : 1; ri++;
    for (let j = 0; j < r.vc; j++, o++) {
      const i = r.vs + j, x = A.position.getX(i), y = A.position.getY(i), z = A.position.getZ(i);
      src.P[o * 3] = x; src.P[o * 3 + 1] = y; src.P[o * 3 + 2] = z;
      if (A.normal) _n.fromBufferAttribute(A.normal, i).normalize(); else _n.set(0, 0, 1);
      src.N[o * 3] = _n.x; src.N[o * 3 + 1] = _n.y; src.N[o * 3 + 2] = _n.z;
      let u = 0, v = 0; if (ch1) { if (u1) { u = u1.getX(i) * su; v = u1.getY(i) * sv; } } else if (A.uv) { u = A.uv.getX(i); v = A.uv.getY(i); }
      src.T[o * 2] = aoT[0] * u + aoT[3] * v + aoT[6]; src.T[o * 2 + 1] = aoT[1] * u + aoT[4] * v + aoT[7];
      if (T2) { let a = 0, b = 0; const q = wm.channel === 1 ? u1 : A.uv; if (q) { a = q.getX(i); b = q.getY(i); } T2[o * 2] = wT[0] * a + wT[3] * b + wT[6]; T2[o * 2 + 1] = wT[1] * a + wT[4] * b + wT[7]; }
      let k = 1; if (lm) k = opts.light(lm[0] * x + lm[4] * y + lm[8] * z + lm[12], lm[1] * x + lm[5] * y + lm[9] * z + lm[13], lm[2] * x + lm[6] * y + lm[10] * z + lm[14]);
      const C = A.color; src.C[o * 3] = (C ? C.getX(i) : 1) * k; src.C[o * 3 + 1] = (C && C.itemSize > 1 ? C.getY(i) : 1) * k; src.C[o * 3 + 2] = (C && C.itemSize > 2 ? C.getZ(i) : 1) * k;
      const pv = A.pvRM && A.pvRM.getX(i) >= 0; src.R[o * 2] = pv ? A.pvRM.getX(i) : r0; src.R[o * 2 + 1] = pv ? A.pvRM.getY(i) : m0;
      if (pal) { for (let c = 0; c < 3; c++) src.C[o * 3 + c] *= pal.C[o * 3 + c]; src.R[o * 2] *= pal.R[o * 2]; src.R[o * 2 + 1] *= pal.R[o * 2 + 1]; }
      src.part[o] = r.part; src.mask[o] = A.livMaskA ? Math.round(A.livMaskA.getX(i)) : mask0;
      if (cab) { const cl = A.cabinLight, cs = A.cabinSun; cab[o] = (cl && (cl.getX(i) !== 1 || cl.getY(i) !== 0 || cl.getZ(i) !== 1 || cl.getW(i) !== 0)) || (sun && cs && (cs.getX(i) !== 1 || cs.getY(i) !== 0 || cs.getZ(i) !== 0 || cs.getW(i) !== 0)) ? 1 : 0; }
      if (f.livery) { if (A.livPos) { src.L[o * 3] = A.livPos.getX(i); src.L[o * 3 + 1] = A.livPos.getY(i); src.L[o * 3 + 2] = A.livPos.getZ(i); }
        else if (vm) { src.L[o * 3] = vm[0] * x + vm[4] * y + vm[8] * z + vm[12]; src.L[o * 3 + 1] = vm[1] * x + vm[5] * y + vm[9] * z + vm[13]; src.L[o * 3 + 2] = vm[2] * x + vm[6] * y + vm[10] * z + vm[14]; } }
    }
  }
  return src;
}
/* a lean material instance (kind: LEAN_OUT's key) for a three material: its skin's panel map, its livery's tables, the
   emissive colour and the clearcoat roughness / bump / AO; the state as makeInstance's */
function leanInstance(ctx, m, own, kind) {
  const V = S0(ctx), g = ctx.gfx, { U, f } = harvest(m), mi = ctx.instance(V.mats[kind]), canv = [];
  const near = SAMPLER.make({ min: 'nearest', mag: 'nearest' });
  g.setTexture(mi, 'parts', V.zero, near);
  const wm = kind.endsWith('_w') ? real0(m.map) : kind === 'lean_skin_r' ? real0(m.roughnessMap) : null; /* (the _w outputs: the skin's window map in 'paint'; _skin_r its roughness map) */
  if (wm) { g.setTexture(mi, 'paint', coreTexture(ctx, wm, own), samplerOf(wm)); if (wm.isCanvasTexture || wm.image?.getContext) canv.push({ t: wm, ver: wm.version }); } else g.setTexture(mi, 'paint', V.white, SAMPLER.make());
  const t = paletteOf(m) ? null : leanMap(m, kind === 'lean_heat' ? leanKind(m) : kind); if (t) { g.setTexture(mi, 'skin', coreTexture(ctx, t, own), samplerOf(t)); if (t.isCanvasTexture || t.image?.getContext) canv.push({ t, ver: t.version }); } else g.setTexture(mi, 'skin', V.white, SAMPLER.make());
  g.setParam(mi, 'skinK', 'float4', [f.grime ? 0.4 : 0, f.grime ? 0.55 : 0, real0(m.map) ? 1 : 0, real0(m.alphaMap) ? 1 : 0]); /* (planeMaterials.js skinCompile's tint and bare patches; a decal's map or alpha map) */
  if (f.livery) {
    g.setTexture(mi, 'livData', coreTexture(ctx, U.livData.value, own), near);
    const art = U.livArt?.value;
    if (art) { g.setTexture(mi, 'livArt', coreTexture(ctx, art, own), samplerOf(art)); if (art.isCanvasTexture || art.image?.getContext) canv.push({ t: art, ver: art.version }); } else g.setTexture(mi, 'livArt', V.white, SAMPLER.make());
    g.setParam(mi, 'liv', 'float4', [U.livN?.value ?? 0, art && art.flipY && !isData(art) ? 1 : 0, 0, 0]);
  } else { g.setTexture(mi, 'livData', V.zero, near); g.setTexture(mi, 'livArt', V.white, SAMPLER.make()); g.setParam(mi, 'liv', 'float4', [0, 0, 0, 0]); }
  const e = m.emissive ? m.emissive.clone().multiplyScalar(m.emissiveIntensity ?? 1) : new THREE.Color(0, 0, 0);
  g.setParam(mi, 'emissive', 'float3', [e.r, e.g, e.b]);
  const phys = !!m.isMeshPhysicalMaterial;
  g.setParam(mi, 'coat', 'float4', [phys ? m.clearcoatRoughness || 0 : 0, real0(m.bumpMap) ? m.bumpScale ?? 1 : 0, real0(m.aoMap) ? m.aoMapIntensity ?? 1 : 0, kind === 'lean_unlit' ? m.opacity ?? 1 : 0]); /* (w: an unlit part's opacity, leanFrame) */
  const side = m.side, dbl = side === THREE.DoubleSide, lining = side === THREE.BackSide && !m.transparent;
  /* (the heat pass over the same triangles: drawn after them, pulled a little forward, never writing depth) */
  const po = kind === 'lean_heat' ? { polygonOffset: [-1, -4] } : lining ? { polygonOffset: [1, 4] } : m.polygonOffset && kind === 'lean_decal' ? { polygonOffset: [m.polygonOffsetFactor, m.polygonOffsetUnits] } : {};
  g.setState(mi, { cull: dbl ? 'none' : side === THREE.BackSide ? 'front' : 'back', doubleSided: dbl, depthWrite: kind !== 'lean_heat' && m.depthWrite !== false, depthTest: m.depthTest !== false, ...po });
  return { mi, m, U, f, kind, canv: canv.length ? canv : null, sent: new Map() };
}
/* a lean drawing's live values: an unlit part's opacity (the disc fading in), sent when it changed */
function leanFrame(ctx, L, m) { if (L.kind === 'lean_unlit') for (const x of L.Is) put(ctx, x, 'coat', 'float4', [0, 0, 0, m.opacity ?? 1]); }
/* the heat pass's values (frameParams' heat rows), sent when they changed */
function heatParams(ctx, I) {
  const U = I.U, fw = U.uHeatFwd.value, ax = U.uHeatAxis.value, no = U.uHeatNose.value;
  put(ctx, I, 'heatA', 'float4', [fw.x, fw.y, fw.z, U.uHeatLen.value]); put(ctx, I, 'heatB', 'float4', [ax.x, ax.y, ax.z, U.uHeatC.value]); put(ctx, I, 'heatC', 'float4', [no.x, no.y, no.z, U.uHeatAmb.value]);
}
/* what the bake took from a material (drawVehicle: a change of any of them is a rebuild) */
const snapOf = (m, kind) => [m.color?.r, m.color?.g, m.color?.b, kind === 'lean_unlit' ? 0 : m.opacity, /* (an unlit part's opacity is a parameter, not baked) */ m.roughness, m.metalness, m.clearcoat, m.clearcoatRoughness, m.emissive?.r, m.emissive?.g, m.emissive?.b, m.emissiveIntensity, harvest(m).U.uGrime?.value];
/* (the same, looked at every frame: nothing made) */
const asBaked = (s, m, kind) => { const c = m.color, e = m.emissive; return s[0] === c?.r && s[1] === c?.g && s[2] === c?.b && s[3] === (kind === 'lean_unlit' ? 0 : m.opacity) && s[4] === m.roughness && s[5] === m.metalness && s[6] === m.clearcoat && s[7] === m.clearcoatRoughness
  && s[8] === e?.r && s[9] === e?.g && s[10] === e?.b && s[11] === m.emissiveIntensity && s[12] === harvest(m).U.uGrime?.value; };
/* the paint bake of one batch: in compiled code at once (vehicleK.js), else its JavaScript in steps (leanSource, vehicleLean.js
   bakeSteps: the same vertices and triangles, tools/test/vehiclek.js) */
export function* leanBakeOf(m, g, ranges, full, lod, opts) {
  const { U, f } = harvest(m), kind = opts.kind, win = kind.endsWith('_w'), c = m.color || new THREE.Color(1, 1, 1), glass = kind === 'lean_glass' || kind === 'lean_decal' || kind === 'lean_unlit';
  const mat = { diffuse: [c.r, c.g, c.b], cc: m.isMeshPhysicalMaterial ? m.clearcoat || 0 : 0, w: glass ? m.opacity ?? 1 : U.uGrime?.value ?? 0, many: opts.many, sub: opts.sub }, nLay = f.livery ? U.livN?.value ?? 0 : 0;
  const A = g.attributes, pal = paletteOf(m), t = pal ? null : leanMap(m, kind), wm = win ? real0(m.map) : kind === 'lean_skin_r' ? real0(m.roughnessMap) : null, P = pal ? palFactors(pal, A, ranges) : null;
  const su = f.skinUv && opts.skinM ? Float64Array.from(ranges.flatMap((r, k) => { const s = opts.skinM[k]; return s ? [Math.hypot(s[8], s[9], s[10]), Math.hypot(s[0], s[1], s[2])] : [1, 1]; })) : null;
  const K = leanBakeK({ g, ranges, full, lod, rt: opts.rt, ...mat, sub: opts.sub ?? LEAN.sub, many: opts.many ?? LEAN.many, subMin: LEAN.subMin, rough: m.roughness ?? 1, metal: m.metalness ?? 0, T: t ? texMatrix(t) : IDENT, ch1: t?.channel === 1, T2: wm ? texMatrix(wm) : null, winCh1: wm?.channel === 1,
    su, livery: f.livery, livM: f.livery && !A.livPos ? opts.livM : null, light: lightOf(g, ranges, opts), cm: P?.C, rm: P?.R, lay: f.livery ? U.livData.value.image.data : null, nLay, mask0: U.livMask?.value ?? 0, cab: f.cabin && !!(A.cabinLight || A.cabinSun), sun: !!U.uCabinSunBake?.value });
  if (K) return { ...K, attributes: LEAN_ATTRS(!!wm) };
  return yield* leanBakeSteps(leanSource(m, g, ranges, { ...opts, win }), mat, f.livery ? { layers: layersOf(U.livData.value.image.data, nLay) } : null, full, lod, opts.rt);
}
/* one batch's (or one mesh's) lean drawing: the paint baked (vehicleLean.js), ONE mesh, a drawable per program range
   (plain, _e1, _e2, _e3; each draws its full or its chase-view range), and the fallback triangles in today's numbering
   (source indices: drawn from today's mesh with today's instance by the caller). full / lod: today's index lists
   (indicesOf / lodIndicesOf) */
export const leanStats = { builds: 0, ms: 0, last: null };
function leanBuild(ctx, own, m, kind, g, ranges, full, lod, opts) { const s = leanBuildSteps(ctx, own, m, kind, g, ranges, full, lod, opts); let r; while (!(r = s.next()).done); return r.value; }
/* (in steps: the hangar's leanStep runs it a few ms a frame; t: the bake's own time, not the frames between its steps) */
function* leanBuildSteps(ctx, own, m, kind, g, ranges, full, lod, opts) {
  let t0 = performance.now(), took = 0; const { U, f } = harvest(m), V = S0(ctx);
  const glass = kind === 'lean_glass' || kind === 'lean_decal' || kind === 'lean_unlit', steps = leanBakeOf(m, g, ranges, full, lod, { ...opts, kind });
  let r; while (!(r = steps.next()).done) { took += performance.now() - t0; yield; t0 = performance.now(); }
  const B = r.value;
  const lists = [...B.full.slice(0, 4), ...(B.lod ? B.lod.slice(0, 4) : [])], total = lists.reduce((s, l) => s + l.length, 0);
  const I = B.n > 65535 ? new Uint32Array(Math.max(3, total)) : new Uint16Array(Math.max(3, total)); let off = 0; const at = [];
  for (const l of lists) { at.push([off, l.length]); I.set(l, off); off += l.length; }
  /* (runs, with opts.rt: per list (the full slots 0-3, then the chase view's) each range's triangle count; the fallback's
     (slot 4) too: a break-up piece's ranges, a parked plane's cull pieces) */
  const out = { kind, mesh: null, ds: [], Is: [], at, fallFull: B.full[4], fallLod: B.lod ? B.lod[4] : null, runs: opts.rt ? { full: B.full.runs, lod: B.lod?.runs || null } : null, stats: B.stats, snap: snapOf(m, kind), heat: f.heat ? U.uHeatC : null, heatD: null, n: B.n, bytes: B.buffers.reduce((s, b) => s + b.byteLength, 0) + I.byteLength };
  if (total) {
    out.mesh = ctx.mesh({ vertexCount: B.n, indexCount: I.length, indexType: I instanceof Uint32Array ? 'u32' : 'u16', attributes: B.attributes, buffers: B.buffers, indices: I, ...(opts.aabb ? { aabb: opts.aabb } : {}) });
    for (let k = 0; k < 4; k++) {
      const fa = at[k], la = B.lod ? at[4 + k] : null; if (!fa[1] && !(la && la[1])) continue;
      const key = k === 0 ? kind : 'lean_e' + k + (kind.endsWith('_w') ? '_w' : '');
      let Ik = out.Is.find((x) => x.kind === key); if (!Ik) { Ik = leanInstance(ctx, m, own, key); out.Is.push(Ik); }
      const d = ctx.drawable({ mesh: out.mesh, mi: Ik.mi, culling: false, ...(opts.dr || {}), offset: fa[0], count: fa[1] || 3 });
      if (glass) ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
      out.ds.push({ d, I: Ik, full: fa, lod: la, n: fa[1], k });
    }
    /* (#642 vehicles rest: the heat glow's pass over every lean triangle of a batch with the heat patch, the player's in
       flight only (opts.heat): its full or its chase-view lists, shown past Mach 1) */
    const nF = at.slice(0, 4).reduce((s, a) => s + a[1], 0), nL = B.lod ? at.slice(4).reduce((s, a) => s + a[1], 0) : 0;
    if (opts.heat && f.heat && nF && !glass) {
      const Ih = leanInstance(ctx, m, own, 'lean_heat'); out.Is.push(Ih); heatParams(ctx, Ih);
      const d = ctx.drawable({ mesh: out.mesh, mi: Ih.mi, culling: false, offset: 0, count: nF });
      ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
      out.heatD = { d, I: Ih, full: [0, nF], lod: nL ? [at[4][0], nL] : null, n: nF };
    }
  }
  const ms = took + performance.now() - t0; leanStats.builds++; leanStats.ms += ms; V.leanMs = (V.leanMs || 0) + ms;
  leanStats.last = { ...B.stats, ms };
  return out;
}
/* #642 vehicles rest: another layer's vehicle mesh on the lean family (airportArea.js: the parked planes, the windsock's
   pole; airWater.js: the boats, the pattern plane, the helicopter, the balloons). Ranges of geometry g drawn with three
   material m, posed by the layer's part table (set on every instance in Is) or by a transform (opts.dr). The paint is
   baked once (they are never repainted); opts.lodErr: a second level, each range simplified to within lodErr m (scales:
   each range's scale), drawn by levelPieces (the core's distance levels by piece) or setLod (the layer's choice per
   frame). Returns null (today's programs) or { L, kind, ps: [{ d, I, full, lod, n }] (the lean slots' drawables, then the
   fallback's), Is, fall: { I, mesh } | null, bytes }; the fallback triangles (more than 3 layers, a non-grey vertex colour
   under an edge, the cabin light) from a mesh of only them, today's program (mode: makeInstance's) */
export function leanOther(ctx, own, m, g, ranges, opts = {}) {
  const V = S0(ctx); if (!V.mats.lean_px) return null;
  const kind = leanKind(m); if (!kind) return null;
  const nV = ranges.reduce((s, r) => s + r.vc, 0), full = indicesOf(g, ranges, nV);
  let lod = null; if (opts.lodErr) { const l = lodIndicesOf(g, ranges, nV, opts.scales || ranges.map(() => 1), opts.lodErr); if (l.length < full.length * 0.9) lod = l; }
  const rt = { full: ranges.map((r) => (g.index ? r.ic : r.vc) / 3), lod: lod?.counts || null };
  const L = leanBuild(ctx, own, m, kind, g, ranges, full, lod, { rt, dr: opts.dr, aabb: opts.aabb, skinM: opts.skinM, livM: opts.livM, many: 0, sub: 0 }); /* (no subdivision: seen from metres off at the least, a parked plane's merged skins grew ten-fold under it; their many-layer triangles stay fallback) */
  const ps = L.ds.slice(), Is = L.Is.slice(); let fall = null, bytes = L.bytes;
  if (L.fallFull.length) {
    const I = makeInstance(ctx, m, own, opts.mode || 'b'), lists0 = [L.fallFull, ...(L.fallLod?.length ? [L.fallLod] : [])];
    const { lay, lists } = compactTo(layout(g, ranges, { partK: I.partK, liv: I.f.livery }), lists0), nF = lists[0].length, nL = lists[1]?.length || 0;
    const ix = new (lay.n > 65535 ? Uint32Array : Uint16Array)(nF + nL); ix.set(lists[0], 0); if (nL) ix.set(lists[1], nF);
    const mesh = ctx.mesh({ vertexCount: lay.n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: lay.attributes, buffers: lay.buffers, indices: ix, ...(opts.aabb ? { aabb: opts.aabb } : {}) });
    const d = ctx.drawable({ mesh, mi: I.mi, culling: false, ...(opts.dr || {}), offset: 0, count: nF });
    if (I.blend) ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    fall = { I, mesh }; ps.push({ d, I, full: [0, nF], lod: nL ? [nF, nL] : null, n: nF, k: 4 }); Is.push(I);
    bytes += lay.buffers.reduce((s, b) => s + b.byteLength, 0) + ix.byteLength;
  }
  return { L, kind, ps, Is, fall, bytes, lod: !!lod, tris: full.length / 3, lodTris: (lod ? lod.length : full.length) / 3 };
}
/* a leanOther record's levels by piece: each range a piece (boxes[k]: its world box), the full lists drawn within near m
   of it and the chase-view ones beyond (SG_PARTS_WITHIN / BEYOND: a second drawable per slot); without a second level,
   cull pieces only. The new drawables join R.ps (lod: true) */
export function levelPieces(ctx, R, boxes, near) {
  const g = ctx.gfx, L = R.L, runs = L.runs;
  const partsOf = (base, counts) => { const out = []; let o = base; counts.forEach((c, k) => { if (c) out.push({ offset: o, count: c * 3, box: boxes[k] }); o += c * 3; }); return out; };
  for (const p of R.ps.slice()) {
    const fallP = p.k === 4, full = partsOf(p.full[0], fallP ? runs.full[4] : runs.full[p.k]);
    if (!R.lod || !p.lod) { if (full.length) g.drawParts(p.d, full, 0, { cull: true }); continue; }
    if (full.length) g.drawParts(p.d, full, near, { cull: true, level: 'within' });
    if (!p.full[1]) p.n = 0;
    if (!p.lod[1]) continue; /* (no chase-view triangles in this slot: none drawn beyond near; a drawable of 0 indices would draw the whole mesh) */
    const lod = partsOf(p.lod[0], fallP ? runs.lod[4] : runs.lod[p.k]), mesh = fallP ? R.fall.mesh : L.mesh;
    const d = ctx.drawable({ mesh, mi: p.I.mi, culling: false, offset: p.lod[0], count: p.lod[1] });
    if (p.I.blend || p.I.kind === 'lean_glass' || p.I.kind === 'lean_decal' || p.I.kind === 'lean_unlit') g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    if (lod.length) g.drawParts(d, lod, near, { cull: true, level: 'beyond' });
    R.ps.push({ d, I: p.I, full: p.lod, lod: null, n: p.lod[1], k: p.k, level: true });
  }
}
/* a leanOther record's level chosen by its layer (a moving vehicle: the boats, the traffic): the chase-view lists or the full */
export function setLod(ctx, R, want) {
  if (!R.lod || R.want === want) return; R.want = want;
  for (const p of R.ps) { const r = want && p.lod ? p.lod : p.full; p.n = r[1]; if (r[1]) ctx.gfx.drawRange(p.d, r[0], r[1]); }
}
/* the drawables of a leanOther record and whether each may show (a slot with no triangles never does) */
export const leanShown = (R, v) => R.ps.map((p) => v && p.n > 0);

/* the hangar's deferred bakes (build's leanQ): about 6 ms of bake a frame, in steps of 2048 triangles (bakeSteps); a
   batch's fallback triangles get a mesh of their own in today's layout (its mesh is made without them) */
function leanStep(ctx, b) {
  const t0 = performance.now(), g = ctx.gfx, near = SAMPLER.make({ min: 'nearest', mag: 'nearest' });
  for (let first = true; b.leanQ.length && (first || performance.now() - t0 < 6); first = false) {
    const q = b.leanQ[0], it = q.item, geo = it.batch.geometry;
    q.steps ||= leanBuildSteps(ctx, b.own, q.m, q.kind, geo, q.ranges, q.full, q.lod, q.opts);
    const r = q.steps.next(); if (!r.done) continue;
    b.leanQ.shift(); const L = r.value;
    for (const x of L.Is) g.setTexture(x.mi, 'parts', b.tableId, near);
    if (L.fallFull.length) {
      const lay = layout(geo, q.ranges, { partK: it.I.partK, liv: it.I.f.livery, light: b.light, mats: q.opts.mats, livM: q.opts.livM }), ix = new (lay.n > 65535 ? Uint32Array : Uint16Array)(L.fallFull);
      it.fallMesh = ctx.mesh({ vertexCount: lay.n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: lay.attributes, buffers: lay.buffers, indices: ix });
      it.fallD = { d: ctx.drawable({ mesh: it.fallMesh, mi: it.I.mi, culling: false, offset: 0, count: ix.length }), full: [0, ix.length], lod: null, n: ix.length };
      if (it.I.blend) g.drawOrder(it.fallD.d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    }
    it.lean = L;
    const S = (b.lean ||= { batches: 0, verts: 0, tris: 0, srcTris: 0, edgeArea: 0, plainArea: 0, fallbackTris: 0, bytes: 0, ms: 0 }); S.batches++; S.verts += L.n; S.tris += L.stats.tris; S.srcTris += L.stats.srcTris; S.edgeArea += L.stats.edgeArea; S.plainArea += L.stats.plainArea; S.fallbackTris += L.stats.fallbackTris; S.trimTris = (S.trimTris || 0) + L.stats.trimTris; S.bytes += L.bytes;
  }
  b.lean && (b.lean.ms += performance.now() - t0);
  b.m16 = new Float32Array(16 * b.items.reduce((s, it) => s + it.ds.length + (it.lean ? it.lean.ds.length : 0) + (it.fallD ? 1 : 0), 0));
}
/* every drawable a solo record draws with (today's, the lean ranges, the fallback) */
const soloDs = (sv) => [sv.d, ...(sv.lean ? sv.lean.ds.map((p) => p.d) : []), sv.fallD?.d, ...(sv.pds || [])].filter((d) => d != null);

/* a layout cut down to the vertices some index lists use (the fallback triangles' mesh: #642 vehicles rest), the lists
   numbered again */
export function compactTo(lay, lists) {
  const n = lay.n, map = new Int32Array(n).fill(-1); let m = 0;
  for (const l of lists) for (let k = 0; k < l.length; k++) if (map[l[k]] < 0) map[l[k]] = m++;
  const buffers = lay.buffers.map((b) => { const w = b.length / n, o = new b.constructor(m * w); for (let i = 0; i < n; i++) { const j = map[i]; if (j >= 0) for (let c = 0; c < w; c++) o[j * w + c] = b[i * w + c]; } return o; });
  return { lay: { ...lay, buffers, n: m }, lists: lists.map((l) => Uint32Array.from(l, (v) => map[v])) };
}

// ---------------- build / drop one vehicle's batches ----------------
const NO_BATCH = { batches: [], entries: [] }; // (the hangar while its vehicle is unbatched: every mesh drawn by itself)
function build(ctx, ac, hangar = null) {
  const V = S0(ctx), g = ctx.gfx, B = ac.batch || NO_BATCH, mode = VEH.mode;
  const own = new Set(), out = { ac, B, mode, items: [], solo: new Map(), own, meshes: [], mis: [], drawables: [], rows: 0, verts: 0, tris: 0, light: hangar?.light || null };
  const rootW = (ac.root.updateMatrixWorld(), ac.root.matrixWorld), rootM = out.light ? rootW : null, _bm = new THREE.Matrix4(), _wm = new THREE.Matrix4();
  out.lean0 = LEAN.on; out.hangar = !!hangar; const tl = performance.now();
  let row = 0;
  const livMax = mode === 'a' ? undefined : liveryMax(B.batches.map((b) => b.material));
  /* (instances made in three's opaque order, its material id (painterSortStable): Filament draws a program's instances in
     the order they were made, and of two coincident surfaces the one drawn last wins in both renderers. The cabin
     linings' tie is settled for good in makeInstance (a polygon offset); this keeps any other tie the way three breaks it) */
  for (const batch of [...B.batches].sort((a, b) => a.material.id - b.material.id)) {
    const info = batch._instanceInfo, ginfo = batch._geometryInfo, ranges = [];
    for (let id = 0; id < info.length; id++) {
      const ii = info[id]; if (!ii?.active) continue; const gi = ginfo[ii.geometryIndex];
      ranges.push({ id, part: row + id, vs: gi.vertexStart, vc: gi.vertexCount, is: gi.indexStart, ic: gi.indexCount });
    }
    if (!ranges.length) continue;
    /* (#642 vehicle lean adopt: a batch the lean family can draw gets its paint baked (leanBuild) and draws with it; today's
       mesh and instance are made too in flight (the heat glow past Mach 1, the break-up pieces, the switch back: LEAN.on)
       and wherever fallback triangles need them; in the hangar's way only then) */
    const m = batch.material, mf = harvest(m).f, kind = mode !== 'a' && V.mats.lean_px ? leanKind(m) : null;
    const mats = out.light ? ranges.map((r) => _wm.multiplyMatrices(rootM, _bm.fromArray(batch._matricesTexture.image.data, r.id * 16)).elements.slice()) : null;
    /* (a livery batch without livPos: the flight's draw-call merge (planeDetail.js mergeStatic -> partDetail.js norm, which
       keeps only its KEEP attributes) drops it from every liveried skin, so every layer read (0, 0, 0) and painted nothing in
       flight: the Kestrel's swoosh, tips and fin number, the Centipede's title, eye and checkers, the Dune Buggy's flames.
       Classic's flight loses them the same way (not changed here). livPos is the part's rest position in vehicle space
       (liveries.js applyLivery): here each part's vertices through its batch matrix, its pose relative to the root, as the
       batch is made, which is what applyLivery wrote before the merge dropped it) */
    const livM = mf.livery && !batch.geometry.attributes.livPos ? ranges.map((r) => Array.from(batch._matricesTexture.image.data.subarray(r.id * 16, r.id * 16 + 16))) : null;
    const nV = ranges.reduce((s, r) => s + r.vc, 0), full = indicesOf(batch.geometry, ranges, nV);
    /* (VEH_LOD: the chase view's index after the full one, the flight's 'b' batches only) */
    let lod = null;
    if (!hangar && mode !== 'a') { const t0 = performance.now(), md = batch._matricesTexture.image.data, sc = ranges.map((r) => _bm.fromArray(md, r.id * 16).getMaxScaleOnAxis());
      const l = lodIndicesOf(batch.geometry, ranges, nV, sc, VEH_LOD.err); out.lodMs = (out.lodMs || 0) + performance.now() - t0;
      if (l.length < full.length * 0.9) lod = l; }
    const skinM = kind ? ranges.map((r) => _wm.multiplyMatrices(rootW, _bm.fromArray(batch._matricesTexture.image.data, r.id * 16)).elements.slice()) : null;
    /* (the hangar: the bake waits for the frames after this build (leanStep), so an edit shows at once on today's programs
       and the lean drawing takes over a batch a frame: a paint at 4x CPU throttle showed after 1.46 s with the bake in
       the build, 0.64 s without it, #703's bar 0.9 s) */
    const rt = { full: ranges.map((r) => (batch.geometry.index ? r.ic : r.vc) / 3), lod: lod?.counts || null };
    out.wholeOldBytes = (out.wholeOldBytes || 0) + nV * 116 + (full.length + (lod ? lod.length : 0)) * (nV > 65535 ? 4 : 2); /* (today's whole mesh, what #712 kept in flight: memory, vehicleStats) */
    const defer = !!hangar && !!kind, args = { m, kind, ranges, full, lod, opts: { light: out.light, mats, livM, skinM } };
    const L = kind && !defer ? leanBuild(ctx, own, m, kind, batch.geometry, ranges, full, lod, { ...args.opts, rt, heat: !hangar }) : null;
    /* (#642 vehicles rest: with the lean drawing, today's mesh only for its fallback triangles, and only their vertices:
       the heat glow is the lean family's own pass and a break-up piece draws the lean ranges (piece); before, the flight
       kept today's whole mesh too, +1.4-6.3 MB a vehicle. LEAN.on off rebuilds on today's programs) */
    const fall = !!L && (L.fallFull.length > 0 || L.fallLod?.length > 0), needOld = !L || fall || defer;
    let I = null, mesh = null, nOld = 0;
    const lodN = lod ? lod.length : 0;
    if (needOld) {
      I = makeInstance(ctx, m, own, mode, livMax);
      let lay = layout(batch.geometry, ranges, { partK: I.partK, liv: I.f.livery, light: out.light, mats, livM }), lists = L ? [L.fallFull, ...(L.fallLod ? [L.fallLod] : [])] : [full, ...(lod ? [lod] : [])];
      if (L) ({ lay, lists } = compactTo(lay, lists));
      const ix = new (lay.n > 65535 ? Uint32Array : Uint16Array)(lists.reduce((s, l) => s + l.length, 0)); { let o = 0; for (const l of lists) { ix.set(l, o); o += l.length; } }
      mesh = ctx.mesh({ vertexCount: lay.n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: lay.attributes, buffers: lay.buffers, indices: ix }); nOld = lay.n;
      out.oldBytes = (out.oldBytes || 0) + lay.buffers.reduce((s, b) => s + b.byteLength, 0) + ix.byteLength;
    }
    const item = { batch, base: row, ranges, I, mesh, ds: [], order: m.transparent ? ORDER.transparent : ORDER.world, at: new Map(), fullN: full.length, lodN, lod: false, lean: L, fallD: null };
    { let off = 0; for (const r of ranges) { const n = batch.geometry.index ? r.ic : r.vc; item.at.set(r.id, { off, n }); off += n; } } /* (each part's index range in the batch's mesh: a break-up piece draws it again, debris below) */
    if (L?.runs) item.runIx = new Map(ranges.map((r, j) => [r.id, j])); /* (a part's range: its runs in the lean lists, piece) */
    if (needOld && (!L || defer)) {
      if (mode === 'a' && !I.blend) { /* (one drawable per part: its own index range and pose) */
        let off = 0; for (const r of ranges) { const n = batch.geometry.index ? r.ic : r.vc; item.ds.push(ctx.drawable({ mesh, mi: I.mi, culling: false, offset: off, count: n })); off += n; }
      } else item.ds.push(ctx.drawable({ mesh, mi: I.mi, culling: false, offset: 0, count: full.length }));
      for (const d of item.ds) if (I.blend) g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    }
    if (fall) { /* (the fallback triangles: today's program, today's mesh of only them) */
      const ff = [0, L.fallFull.length], fl = L.fallLod ? [ff[1], L.fallLod.length] : null;
      item.fallD = { d: ctx.drawable({ mesh, mi: I.mi, culling: false, offset: ff[0], count: ff[1] || 3 }), full: ff, lod: fl, n: ff[1] };
      if (I.blend) g.drawOrder(item.fallD.d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    }
    if (defer) (out.leanQ ||= []).push({ item, ...args });
    out.items.push(item); out.verts += nOld + (L?.n || 0); out.tris += full.length / 3; out.lodTris = (out.lodTris || 0) + (lodN || full.length) / 3;
    if (L) { const S = (out.lean ||= { batches: 0, verts: 0, tris: 0, srcTris: 0, edgeArea: 0, plainArea: 0, fallbackTris: 0, bytes: 0, ms: 0 }); S.batches++; S.verts += L.n; S.tris += L.stats.tris; S.srcTris += L.stats.srcTris; S.edgeArea += L.stats.edgeArea; S.plainArea += L.stats.plainArea; S.fallbackTris += L.stats.fallbackTris; S.trimTris = (S.trimTris || 0) + L.stats.trimTris; S.bytes += L.bytes; }
    row += info.length;
  }
  out.rows = row; out.livMax = livMax; out.entryOf = new Map(B.entries.map((e) => [e.o, e])); out.itemOf = new Map(out.items.map((it) => [it.batch, it]));
  V.screens = new Map(); ac.root.traverse((o) => { const lp = o.userData.live; if (lp?.screenTex && lp.screens?.length) { V.screens.set(lp.screenTex, lp); watchScreens(lp); } });
  out.evictable = new Set(B.entries.map((e) => e.o)); /* (what the batches drew: one of these back on its own is an eviction) */
  // the part table: one for the vehicle (rows of PER_ROW records of REC texels)
  const h = Math.max(1, Math.ceil(row / PER_ROW)), w = Math.min(row, PER_ROW) * REC || REC;
  out.tw = w; out.th = h; out.table = new Float32Array(w * h * 4); out.fresh = true;
  out.tableId = ctx.texture({ width: w, height: h, format: 'rgba32f' });
  for (const it of out.items) for (const x of [it.I, ...(it.lean ? it.lean.Is : [])]) if (x) ctx.gfx.setTexture(x.mi, 'parts', out.tableId, SAMPLER.make({ min: 'nearest', mag: 'nearest' }));
  out.m16 = new Float32Array(16 * out.items.reduce((s, it) => s + it.ds.length + (it.lean ? it.lean.ds.length + (it.lean.heatD ? 1 : 0) : 0) + (it.fallD ? 1 : 0), 0));
  if (out.lean) out.lean.ms = performance.now() - tl;
  // the lamps (navLights.js NavLights.points: one point sprite per lamp, in the root's frame)
  const pts = ctx.flight?.nav?.root === ac.root ? ctx.flight.nav.points : null;
  if (pts && pts.geometry.attributes.position.count) { /* (a vehicle with no lamps has an empty Points: no mesh) */
    const A = pts.geometry.attributes, n = A.position.count, lam = new Float32Array(n * 8), col = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { for (let k = 0; k < 4; k++) lam[i * 8 + k] = A.lamp.getComponent(i, k); for (let k = 0; k < 3; k++) { lam[i * 8 + 4 + k] = A.dir.getComponent(i, k); col[i * 4 + k] = A.color.getComponent(i, k); } col[i * 4 + 3] = A.on.getX(i); }
    const mesh = ctx.mesh({ vertexCount: n, indexCount: n, primitive: 'points', attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }, { slot: 'custom0', type: 'f32x4', buffer: 1, offset: 0, stride: 16 },
      { slot: 'custom1', type: 'f32x4', buffer: 2, offset: 0, stride: 32 }, { slot: 'custom2', type: 'f32x4', buffer: 2, offset: 16, stride: 32 }],
      buffers: [new Float32Array(A.position.array), col, lam], indices: Uint16Array.from({ length: n }, (_, i) => i) });
    const mi = ctx.instance(V.mats.lamp);
    const d = ctx.drawable({ mesh, mi, culling: false });
    g.drawOrder(d, ORDER.transparent, { blendOrder: pts.renderOrder * 2, globalBlend: true }); /* (renderOrder 5: after the clouds' 2 x 2 + 1) */
    out.lamps = { pts, mesh, mi, d, col, ver: A.on.version, sent: new Map() };
  }
  V.builds++;
  return out;
}

// an instance, a mesh and a lean drawing's instances and mesh (their drawables gone first)
function dropOwn(ctx, I, mesh, L) {
  const g = ctx.gfx, o = ctx.own, rm = (list, id) => { const k = list.indexOf(id); if (k >= 0) list.splice(k, 1); };
  if (I) { g.destroyInstance(I.mi); rm(o.mi, I.mi); }
  if (mesh != null) { g.destroyMesh(mesh); rm(o.mesh, mesh); }
  if (L) { for (const x of L.Is) { g.destroyInstance(x.mi); rm(o.mi, x.mi); } if (L.mesh != null) { g.destroyMesh(L.mesh); rm(o.mesh, L.mesh); } }
}
// release a build's objects (users first; the layer's ctx lists are kept in step)
function drop(ctx, b) {
  const g = ctx.gfx, o = ctx.own, rm = (list, id) => { const k = list.indexOf(id); if (k >= 0) list.splice(k, 1); };
  for (const it of b.items) for (const d of [...it.ds, ...(it.lean ? it.lean.ds.map((p) => p.d) : []), ...(it.lean?.heatD ? [it.lean.heatD.d] : []), ...(it.fallD ? [it.fallD.d] : [])]) { g.destroyDrawable(d); rm(o.drawable, d); }
  for (const s of b.solo.values()) { for (const d of soloDs(s)) { g.destroyDrawable(d); rm(o.drawable, d); } if (s.piece) continue; dropOwn(ctx, s.I, s.mesh, s.lean); }
  if (b.debI) for (const I of b.debI.values()) { g.destroyInstance(I.mi); rm(o.mi, I.mi); }
  if (b.debL) for (const I of b.debL.values()) { g.destroyInstance(I.mi); rm(o.mi, I.mi); }
  if (b.debT) { g.destroyTexture(b.debT); rm(o.texture, b.debT); }
  for (const it of b.items) { dropOwn(ctx, it.I, it.mesh, it.lean); if (it.fallMesh != null) dropOwn(ctx, null, it.fallMesh, null); }
  if (b.lamps) { g.destroyDrawable(b.lamps.d); rm(o.drawable, b.lamps.d); g.destroyInstance(b.lamps.mi); rm(o.mi, b.lamps.mi); g.destroyMesh(b.lamps.mesh); rm(o.mesh, b.lamps.mesh); }
  if (b.soloTable) { g.destroyTexture(b.soloTable); rm(o.texture, b.soloTable); }
  g.destroyTexture(b.tableId); rm(o.texture, b.tableId);
  const V = S0(ctx), still = new Set(); /* (textures no other live build holds) */
  for (const t of b.own) if (!still.has(t)) { const e = V.tex.get(t); if (e) { g.destroyTexture(e.id); rm(o.texture, e.id); V.tex.delete(t); } }
}

const attrVers = (g) => Object.values(g.attributes).map((a) => a.version).join() + '|' + (g.index?.version ?? '');
// a live cockpit panel (liveDisplays.js): its needles, cards and lamps rewrite the mesh's positions every frame it is
// seen (acBatch.js evicted it on the first rewrite: it draws by itself here), and its screens redraw rows of their canvas
// a few times a second. The positions go again when their version moved (one MESH_DATA of buffer 0: the item writer
// rewrites positions only; any other attribute moving re-sends the whole layout); a screen's rows through
// gfx.uploadImage, the rectangle each redrawn screen covers (recorded by watching the panel's drawScreen: liveDisplays.js
// is not edited), then the mip levels made again once
const _scr = globalThis.document?.createElement('canvas'), _scrG = _scr?.getContext('2d');
function watchScreens(lp) {
  if (!lp || lp.__vehRects) return; lp.__vehRects = [];
  const draw = lp.drawScreen; lp.drawScreen = function (s, S) { lp.__vehRects.push([0, s.y, s.px[0], s.px[1]]); return draw.call(this, s, S); };
}
function liveSolo(ctx, sv) {
  const V = S0(ctx), g = sv.geo, A = g.attributes;
  const vers = attrVers(g); if (vers === sv.vers || A.position.count !== sv.n) return;
  const t0 = performance.now(), pv = A.position.version, only = sv.posVer !== undefined && vers.replace(/^\d+/, '') === sv.vers.replace(/^\d+/, '') && Object.keys(A)[0] === 'position';
  if (only && A.position.array instanceof Float32Array && A.position.itemSize === 3 && !A.position.isInterleavedBufferAttribute) {
    ctx.gfx.meshData(sv.mesh, 0, A.position.array); V.live.bytes += A.position.array.byteLength;
  } else {
    const lay = layout(g, [{ part: 0, vs: 0, vc: sv.n, is: 0, ic: g.index ? g.index.count : sv.n }], { partK: sv.I.partK, liv: sv.I.f.livery, light: sv.light || null, mats: [sv.o.matrixWorld.elements] });
    lay.buffers.forEach((buf, i) => { ctx.gfx.meshData(sv.mesh, i, buf); V.live.bytes += buf.byteLength; });
  }
  sv.vers = vers; sv.posVer = pv; V.live.meshUploads++; V.live.ms += performance.now() - t0; V.live.updates++;
}
// a canvas texture an instance samples (a live panel's screens, batched or by itself): its redrawn rows again when its
// version moved (the screens' panel: V.screens, found when the vehicle was built)
function texWatch(ctx, I) {
  if (!I.canv) return;
  const V = S0(ctx);
  for (const c of I.canv) {
    const t = c.t; if (t.version === c.ver) continue;
    const e = V.tex.get(t), id = e?.id; c.ver = t.version; if (id == null) continue;
    const t0 = performance.now(), lp = V.screens?.get(t), W = t.image.width, H = t.image.height;
    const rects = lp?.__vehRects?.length ? lp.__vehRects.splice(0) : [[0, 0, W, H]];
    for (const [x, y, w, h] of rects) {
      if (x === 0 && y === 0 && w === W && h === H) ctx.gfx.uploadImage(id, t.image);
      else { if (_scr.width !== w || _scr.height !== h) { _scr.width = w; _scr.height = h; } else _scrG.clearRect(0, 0, w, h); /* (a scratch canvas of just the rectangle, as liveDisplays.js uploadRegion: a canvas source with unpack-skip came out wrong in some browsers) */
        _scrG.drawImage(t.image, x, y, w, h, 0, 0, w, h); ctx.gfx.uploadImage(id, _scr, { x, y, width: w, height: h }); }
      V.live.texBytes += w * h * 4; V.live.texUploads++;
    }
    if (mipped(t)) ctx.gfx.generateMipmaps(id);
    e.version = t.version; V.live.texMs += performance.now() - t0; V.live.texUpdates++;
  }
}
// a break-up piece that is still its batch entry's geometry (the same vertices; its material may be a scorched clone): drawn
// from the batch's own mesh, its index range, with a material instance of its material whose part table is all identity rows
// (the debris table), posed
// by its matrixWorld: no vertex is laid out again at the moment of a crash (laying out a fighter's 160k vertices of pieces
// took 64 ms on an M1 Pro: a hitch). A dented or repainted piece has no such range: solo() below, a few a frame
function piece(ctx, b, o) {
  const e = b.entryOf.get(o), it = e && b.itemOf.get(e.batch), at = it?.at.get(e.id);
  if (!at || e.geo !== o.geometry || e.ver !== o.geometry.attributes.position.version) return null;
  const m = o.material; if (!m || Array.isArray(m) || m.transparent !== e.mat.transparent) return null; /* (a scorched clone, aircraft.damage: its own instance over the same vertices) */
  if (it.lean) return leanPiece(ctx, b, o, it, e, m);
  if (!it.mesh) return null;
  const g = ctx.gfx;
  if (!b.debT) { const T = new Float32Array(b.tw * b.th * 4); for (let r = 0; r < b.rows; r++) { const q = ((r % PER_ROW) * REC + Math.floor(r / PER_ROW) * b.tw) * 4; T[q] = T[q + 5] = T[q + 10] = T[q + 15] = 1; }
    b.debT = ctx.texture({ width: b.tw, height: b.th, format: 'rgba32f' }); g.textureData(b.debT, T, { width: b.tw, height: b.th }); }
  let I = (b.debI ||= new Map()).get(m);
  if (!I) { I = makeInstance(ctx, m, b.own, b.mode, b.livMax); g.setTexture(I.mi, 'parts', b.debT, SAMPLER.make({ min: 'nearest', mag: 'nearest' })); b.debI.set(m, I); }
  const d = ctx.drawable({ mesh: it.mesh, mi: I.mi, culling: false, offset: at.off, count: at.n, transform: o.matrixWorld.elements });
  if (I.blend) g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
  return { o, I, mesh: null, d, geo: o.geometry, mat: o.material, vis: true, clip: null, n: 0, vers: null, piece: true };
}
function debTable(ctx, b) {
  if (!b.debT) { const T = new Float32Array(b.tw * b.th * 4); for (let r = 0; r < b.rows; r++) { const q = ((r % PER_ROW) * REC + Math.floor(r / PER_ROW) * b.tw) * 4; T[q] = T[q + 5] = T[q + 10] = T[q + 15] = 1; }
    b.debT = ctx.texture({ width: b.tw, height: b.th, format: 'rgba32f' }); ctx.gfx.textureData(b.debT, T, { width: b.tw, height: b.th }); }
  return b.debT;
}
/* (#642 vehicles rest) a break-up piece of a lean batch: its part's runs in the lean lists (the full ones), each with the
   lean instance of its slot over the debris table, and its fallback triangles from today's mesh of them; a scorched clone
   (its own colours, not the bake's) is laid out by itself (solo) */
function leanPiece(ctx, b, o, it, e, m) {
  const L = it.lean, j = it.runIx?.get(e.id); if (j === undefined || !L.runs || m !== it.batch.material) return null;
  const g = ctx.gfx, near = SAMPLER.make({ min: 'nearest', mag: 'nearest' }), T = debTable(ctx, b), pds = [], R = L.runs.full;
  const off = (k) => { let s = 0; for (let q = 0; q < j; q++) s += R[k][q]; return s * 3; };
  for (let k = 0; k < 4; k++) {
    const n = R[k][j] * 3; if (!n || !L.mesh) continue;
    const key = k === 0 ? L.kind : 'lean_e' + k + (L.kind.endsWith('_w') ? '_w' : ''), dk = m.uuid + key;
    let I = (b.debL ||= new Map()).get(dk); if (!I) { I = leanInstance(ctx, m, b.own, key); g.setTexture(I.mi, 'parts', T, near); b.debL.set(dk, I); }
    const d = ctx.drawable({ mesh: L.mesh, mi: I.mi, culling: false, offset: L.at[k][0] + off(k), count: n, transform: o.matrixWorld.elements });
    if (m.transparent) g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    pds.push(d);
  }
  const nf = R[4][j] * 3;
  if (nf && it.mesh) {
    let I = (b.debI ||= new Map()).get(m); if (!I) { I = makeInstance(ctx, m, b.own, b.mode, b.livMax); g.setTexture(I.mi, 'parts', T, near); b.debI.set(m, I); }
    const d = ctx.drawable({ mesh: it.mesh, mi: I.mi, culling: false, offset: off(4), count: nf, transform: o.matrixWorld.elements });
    if (I.blend) g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    pds.push(d);
  }
  if (!pds.length) return null;
  return { o, I: null, mesh: null, d: null, pds, geo: o.geometry, mat: o.material, vis: true, clip: null, n: 0, vers: null, piece: true };
}
// an evicted mesh (damaged, swapped, scorched: acBatch.js gave it back its layers) drawn by itself
// (livMax: the hangar's, where every mesh of an unbatched vehicle draws by itself: the vehicle's livery bucket with the
// part table's identity row, as its batches would; else option a's program, as before)
function solo(ctx, b, o, livMax) {
  const g = o.geometry, n = g.attributes.position.count, V = S0(ctx);
  const clip = o.material.clippingPlanes?.length ? o.material.clippingPlanes[0] : null; /* (aircraft.js animateRetract: one plane, world space) */
  if (o.material.clippingPlanes?.length > 1) warnOnce('clip2', 'more than one clipping plane: only the first is drawn');
  o.updateMatrixWorld?.();
  const R = [{ part: 0, vs: 0, vc: n, is: 0, ic: g.index ? g.index.count : n }], ix = indicesOf(g, R, n);
  const id1 = b.soloTable ??= (() => { const t = ctx.texture({ width: REC, height: 1, format: 'rgba32f' }); ctx.gfx.textureData(t, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), { width: REC, height: 1 }); return t; })();
  const near = SAMPLER.make({ min: 'nearest', mag: 'nearest' });
  /* (#642 vehicle lean adopt: the hangar's way (the hangar, the tunnel, the pictures) draws a mesh the lean family can draw
     with it, its paint baked; today's program only for its fallback triangles. Not in flight: an evicted, swapped or
     broken-off part keeps today's) */
  const k0 = !clip && V.mats.lean_px ? leanKind(o.material) : null, kind = k0 && ((b.hangar && livMax !== undefined) || k0 === 'lean_unlit') ? k0 : null; /* (#642 vehicles rest: an unlit disc in flight too) */
  const L = kind ? leanBuild(ctx, b.own, o.material, kind, g, R, ix, null, { light: b.light, mats: [o.matrixWorld.elements], skinM: [o.matrixWorld.elements] }) : null;
  if (L) for (const x of L.Is) ctx.gfx.setTexture(x.mi, 'parts', id1, near);
  const fall = L && L.fallFull.length > 0, X = L ? o.matrixWorld.elements : null;
  for (const p of L ? L.ds : []) ctx.gfx.xformList([p.d], F32(X));
  if (L && !fall) return { o, I: null, mesh: null, d: null, lean: L, geo: g, mat: o.material, vis: true, clip: null, n, vers: attrVers(g), light: b.light };
  const I = makeInstance(ctx, o.material, b.own, clip ? 'clip' : livMax !== undefined ? 'b' : 'a', livMax);
  const lay = layout(g, R, { partK: I.partK, liv: I.f.livery, light: b.light, mats: [o.matrixWorld.elements] });
  const ixo = fall ? new (n > 65535 ? Uint32Array : Uint16Array)(L.fallFull) : ix;
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ixo.length, indexType: ixo instanceof Uint32Array ? 'u32' : 'u16', attributes: lay.attributes, buffers: lay.buffers, indices: ixo });
  ctx.gfx.setTexture(I.mi, 'parts', id1, near);
  const d = ctx.drawable({ mesh, mi: I.mi, culling: false, transform: o.matrixWorld.elements });
  if (I.blend) ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
  return { o, I, mesh, d, lean: L, geo: g, mat: o.material, vis: true, clip, n, vers: attrVers(g), light: b.light };
}

// one vehicle's records for this frame: ac { root, batch } (the flight's F.ac, or the hangar's vehicle); hangar: the
// hangar's options ({ on, sig }): every mesh not in a batch is drawn by itself, looked for at once when sig (what the
// hangar built last) changes, and dropped when an edit takes it away (the flight's way would leave a stale one: there a
// vehicle is only ever made again whole)
// a part's row of the table; returns whether it changed
export function partRow(b, it, id) {
  const part = it.base + id, o = ((part % PER_ROW) * REC + Math.floor(part / PER_ROW) * b.tw) * 4, q = it.batch._instanceInfo[id], on = q?.visible && q?.active, M = it.batch._matricesTexture.image.data, T = b.table; let ch = false;
  for (let k = 0; k < 16; k++) { const v = on ? M[id * 16 + k] : 0; if (T[o + k] !== v) { T[o + k] = v; ch = true; } } return ch;
}
export function drawVehicle(ctx, ac, camera, hangar = null) {
  const V = S0(ctx), g = ctx.gfx, F = ctx.flight;
  let b = V.built;
  if (b && (b.ac !== ac || b.B !== (ac?.batch || NO_BATCH) || b.nb !== ac?.batch?.batches.length || b.mode !== VEH.mode || b.lean0 !== LEAN.on || b.stale)) { drop(ctx, b); V.built = b = null; }
  if (!b && (ac?.batch || (hangar && ac?.root))) { ac.craft?.settle(); b = V.built = build(ctx, ac, hangar); b.nb = ac.batch?.batches.length; b.sig = b; /* (a new build looks for its loose meshes at once) */ }
  if (!b) return;
  const root = ac.root, on = ctx.on && shown(root) && (!hangar || hangar.on !== false), camMask = camera?.layers?.mask ?? 1;
  if (b.leanQ?.length) leanStep(ctx, b);
  // the part table from three's batch matrices (syncBatch's), zero for a hidden or evicted part: the parts it moved since the last frame
  const T = b.table, mv = b.B.moved || [], n0 = mv.length;
  const C = ac.craft; /* (a vehicle in flight: its table is written in compiled code, craftK.js) */
  if (C) { if (b.fresh) { b.fresh = false; C.slots((e) => { const it = b.itemOf.get(e.batch); return it ? it.base + e.id : -1; }, PER_ROW, b.tw, T.length); } const sent = !C.changed; b.table = C.table(); if (!sent) { g.textureData(b.tableId, b.table, { width: b.tw, height: b.th }); V.uploads++; V.bytes += T.byteLength; } }
  else if (b.fresh) { b.fresh = false; for (const it of b.items) for (const r of it.ranges) partRow(b, it, r.id); g.textureData(b.tableId, T, { width: b.tw, height: b.th }); V.uploads++; V.bytes += T.byteLength; }
  else if (n0) { let any = false; for (const e of mv) { const it = b.itemOf.get(e.batch); if (it && partRow(b, it, e.id)) any = true; } if (any) { g.textureData(b.tableId, T, { width: b.tw, height: b.th }); V.uploads++; V.bytes += T.byteLength; } }
  for (const e of mv) e.told = false; mv.length = 0;
  // drawables: the root's pose (option a: root x part), visibility by the batch's own visibility and the camera's layers
  /* (everything under the root stands where syncBatch put it, unless the root moved since) */
  root.updateWorldMatrix(true, false); if (C) C.walk(); else if (hangar || !b.B.at || !root.matrixWorld.elements.every((v, i) => v === b.B.at[i])) root.updateMatrixWorld(true); const rm = root.matrixWorld, M = new THREE.Matrix4(), P = new THREE.Matrix4();
  const ds = b.dl ||= [], vis = b.vl ||= []; ds.length = vis.length = 0; let k = 0;
  const RM = F32(rm.elements), look = !!hangar || (V.frames & 7) === 0; /* (RM: once, as the record has it: a copy from a plain array for each drawable was half of this function) */
  for (const it of b.items) {
    const bv = on && it.batch.visible && (it.batch.layers.mask & camMask) !== 0;
    /* (#642 vehicle lean adopt: the lean drawing, or today's; #642 vehicles rest: past Mach 1 the heat glow's own pass over it) */
    const L = it.lean, leanOn = !!L, hot = !!L?.heatD && L.heat.value > 150;
    if (L && look && !asBaked(L.snap, it.batch.material, L.kind)) b.stale = true; /* (a colour or finish the bake took changed: made again next frame) */
    it.ds.forEach((d, j) => {
      const own = it.ds.length > 1, r = it.ranges[j], row = it.base + r?.id, q = ((row % PER_ROW) * REC + Math.floor(row / PER_ROW) * b.tw) * 4; /* (a part drawn by itself: from its row) */
      if (own) { P.fromArray(b.table, q); M.multiplyMatrices(rm, P); b.m16.set(M.elements, k * 16); }
      else b.m16.set(RM, k * 16);
      ds.push(d); vis.push(bv && !leanOn && (!own || b.table[q + 15] !== 0)); k++;
    });
    if (L) for (const p of L.ds) { b.m16.set(RM, k * 16); ds.push(p.d); vis.push(bv && leanOn && p.n > 0); k++; }
    if (L?.heatD) { b.m16.set(RM, k * 16); ds.push(L.heatD.d); vis.push(bv && hot && L.heatD.n > 0); k++; if (hot) heatParams(ctx, L.heatD.I); }
    if (it.fallD) { b.m16.set(RM, k * 16); ds.push(it.fallD.d); vis.push(bv && leanOn && it.fallD.n > 0); k++; }
    if (it.I) { frameParams(ctx, it.I); texWatch(ctx, it.I); }
    if (L) { for (const x of L.Is) texWatch(ctx, x); leanFrame(ctx, L, it.batch.material); }
  }
  g.xformList(ds, b.m16.subarray(0, k * 16));
  if (!b.seen || b.seen.length !== vis.length || b.seen.some((v, i) => v !== vis[i])) { g.visibility(ds, vis); b.seen = vis.slice(); }
  /* (VEH_LOD: the chase view's index while its error is under a fraction of a pixel) */
  if (!hangar) { const want = lodWanted(camera, _rp.setFromMatrixPosition(rm), b.lod);
    if (want !== b.lod) { b.lod = want; for (const it of b.items) if (it.lodN && it.ds.length <= 1) { it.lod = want; if (it.ds.length) g.drawRange(it.ds[0], want ? it.fullN : 0, want ? it.lodN : it.fullN);
      for (const p of [...(it.lean ? it.lean.ds : []), ...(it.lean?.heatD ? [it.lean.heatD] : []), ...(it.fallD ? [it.fallD] : [])]) { const r = want && p.lod ? p.lod : p.full; p.n = r[1]; if (r[1]) g.drawRange(p.d, r[0], r[1]); } } } }
  // evicted meshes: acBatch.js gave them back their layers; each draws itself (its own pose and visibility)
  if ((V.frames & 7) === 0 || (hangar && b.sig !== hangar.sig)) { const live = new Set(b.B.entries.map((e) => e.o)); /* (the hangar: also at once when its meshes changed, hangar.sig: an edit made them again) */
    const lm = hangar ? hangarLivMax(b, root, live, hangar.sig) : undefined; if (hangar) b.sig = hangar.sig;
    root.traverse((o) => {
      /* (an evicted mesh, or one acBatch.js never takes: clipped gear struts, the rotor and prop discs; not the crew, a
         separate port, nor three ShaderMaterials: the landing-light beams, night only) */
      if (!o.isMesh || o.isBatchedMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || live.has(o) || b.solo.has(o) || o.layers.mask === 0) return;
      if (!(o.material.isMeshStandardMaterial || o.material.isMeshBasicMaterial) || !o.geometry?.attributes?.position?.count || o.geometry.index?.count === 0 || inCrew(o, root)) return; /* (an empty index: the core refuses an empty mesh) */
      b.solo.set(o, solo(ctx, b, o, lm));
    });
  }
  // the break-up pieces (aircraft.js Debris: the parts a crash took out of the root, each group in the scene, F.debris):
  // their meshes drawn by themselves, as an evicted mesh is (#642 P9); a group gone (a restart, a repair) takes its own
  if (!hangar && (V.frames & 7) === 0 && (F?.debris?.length || b.debris?.size)) {
    const groups = new Set((F?.debris || []).map((d) => d.group)), seen = new Set(); let budget = 2; /* (pieces laid out again, dented ones: at most 2 a check) */
    for (const gr of groups) gr.traverse((o) => {
      if (!o.isMesh || o.isBatchedMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.layers.mask === 0) return;
      if (!(o.material.isMeshStandardMaterial || o.material.isMeshBasicMaterial) || !o.geometry?.attributes?.position?.count || o.geometry.index?.count === 0 || inCrew(o, gr)) return;
      seen.add(o); if (b.solo.has(o)) return;
      let sv = piece(ctx, b, o); if (!sv && budget > 0) { budget--; sv = solo(ctx, b, o); }
      if (sv) { b.solo.set(o, sv); (b.debris ||= new Set()).add(o); }
    });
    if (b.debris) for (const o of b.debris) if (!seen.has(o)) { const sv = b.solo.get(o); if (sv) dropAny(ctx, b, o, sv); b.debris.delete(o); }
  }
  for (const [o, s] of b.solo) {
    if (hangar && !under(o, root)) { dropSolo(ctx, b, o, s); continue; } /* (the hangar: a mesh an edit took away) */
    if (o.material !== s.mat || o.geometry !== s.geo || (s.lean && (attrVers(s.geo) !== s.vers || !asBaked(s.lean.snap, o.material, s.lean.kind)))) { dropAny(ctx, b, o, s); b.solo.set(o, (s.piece && piece(ctx, b, o)) || solo(ctx, b, o, hangar ? b.lm : undefined)); } /* (a lean record: its geometry or a colour it baked changed) */
    const sv = b.solo.get(o), v = (b.debris?.has(o) ? ctx.on : on) && shown(o) && (o.layers.mask & camMask) !== 0; /* (a break-up piece: not the root's, which a wreck hides) */
    for (const d of soloDs(sv)) g.xformList([d], F32(o.matrixWorld.elements));
    if (v !== sv.vis) { sv.vis = v; const dl = soloDs(sv); g.visibility(dl, dl.map((d) => v && !(sv.lean && sv.lean.ds.some((p) => p.d === d && !p.n)))); }
    if (sv.I) frameParams(ctx, sv.I);
    if (sv.lean) leanFrame(ctx, sv.lean, o.material);
    if (sv.clip) { const P = sv.clip; put(ctx, sv.I, 'clipP', 'float4', [P.normal.x, P.normal.y, P.normal.z, P.constant]); }
    if (!sv.piece) { if (sv.I && !sv.lean) liveSolo(ctx, sv); if (sv.I) texWatch(ctx, sv.I); if (sv.lean) for (const x of sv.lean.Is) texWatch(ctx, x); }
  }
  // what three ran at draw time (onBeforeRender hooks: the lights' clock and night factor), and the lamps
  const rs = rendererStub(), sc = ctx.scene;
  for (const it of b.items) { const m = it.batch.material; if (m.onBeforeRender !== THREE.Material.prototype.onBeforeRender) m.onBeforeRender(rs, sc, camera, it.batch.geometry, it.batch, null); }
  if (b.lamps) {
    const Lp = b.lamps, pts = Lp.pts, A = pts.geometry.attributes;
    if (pts.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) pts.onBeforeRender(rs, sc, camera, pts.geometry, pts.material, null);
    if (A.on.version !== Lp.ver) { for (let i = 0; i < A.on.count; i++) Lp.col[i * 4 + 3] = A.on.getX(i); g.meshData(Lp.mesh, 1, Lp.col); Lp.ver = A.on.version; }
    const U = pts.material.uniforms;
    put(ctx, Lp, 'lampU', 'float4', [U.time.value, U.night.value, U.vpH.value, U.pr.value]); put(ctx, Lp, 'lampF', 'float4', [U.fogK.value, 0, 0, 0]);
    g.xformList([Lp.d], F32(pts.matrixWorld.elements)); g.visibility([Lp.d], on && shown(pts) && (pts.layers.mask & camMask) !== 0);
  }
}
const under = (o, root) => { for (; o; o = o.parent) if (o === root) return true; return false; };
// a solo mesh or a break-up piece (a piece owns only its drawable: its instance is shared, its mesh the batch's)
function dropAny(ctx, b, o, s) {
  if (!s.piece) return dropSolo(ctx, b, o, s);
  const own = ctx.own; for (const d of soloDs(s)) { const k = own.drawable.indexOf(d); ctx.gfx.destroyDrawable(d); if (k >= 0) own.drawable.splice(k, 1); } b.solo.delete(o);
}
function dropSolo(ctx, b, o, s) {
  const g = ctx.gfx, own = ctx.own, rm = (list, id) => { const k = list.indexOf(id); if (k >= 0) list.splice(k, 1); };
  for (const d of soloDs(s)) { g.destroyDrawable(d); rm(own.drawable, d); } dropOwn(ctx, s.I, s.mesh, s.lean); b.solo.delete(o);
}
// the hangar's livery bucket for meshes drawn by themselves: its batches' (one program per vehicle: liveryMax), else the
// most layers of any loose mesh's livery
function hangarLivMax(b, root, live, sig) {
  if (b.lm !== undefined && b.lmSig === sig) return b.lm; b.lmSig = sig; /* (harvest runs each material's hook chain: once per set of meshes) */
  if (b.items.length) return (b.lm = liveryMax(b.items.map((it) => it.batch.material)));
  const ms = []; root.traverse((o) => { if (o.isMesh && !o.isBatchedMesh && !live.has(o) && !Array.isArray(o.material) && o.material?.isMeshStandardMaterial) ms.push(o.material); });
  return (b.lm = liveryMax([...new Set(ms)]));
}

registerLayer({
  id: ID, views: ['flight'], order: ORDER.world, bits: BITS.world,
  async create(ctx) { if (!ctx.flight) throw new Error('no flight'); await setup(ctx, true); },
  update(ctx, { camera }) { const t0 = performance.now(), V = S0(ctx); drawVehicle(ctx, ctx.flight?.ac, camera); V.ms += performance.now() - t0; V.frames++; },
  dispose(ctx) { const V = S0(ctx); if (V?.built) { /* (everything it made went through ctx: destroyed for it, users first) */ V.built = null; } },
});

/* the lean records among a build's meshes drawn by themselves (the hangar's way): their counts */
function leanSoloStats(b) {
  const S = { meshes: 0, lean: 0, verts: 0, tris: 0, srcTris: 0, edgeArea: 0, plainArea: 0, fallbackTris: 0, bytes: 0, kinds: {} };
  for (const s of b.solo.values()) { S.meshes++; const L = s.lean; if (!L) continue; S.lean++; S.verts += L.n; S.tris += L.stats.tris; S.srcTris += L.stats.srcTris; S.edgeArea += L.stats.edgeArea; S.plainArea += L.stats.plainArea; S.fallbackTris += L.stats.fallbackTris; S.trimTris = (S.trimTris || 0) + L.stats.trimTris; S.bytes += L.bytes;
    for (const p of L.ds) S.kinds[p.I.kind] = (S.kinds[p.I.kind] || 0) + 1; }
  S.edgeShare = S.edgeArea / Math.max(1e-9, S.edgeArea + S.plainArea); return S;
}
// what the layer holds and costs (tools, the measurements in notes/vehicle.md)
export const vehicleStats = (layers) => {
  const L = layers?.live?.get(ID), V = L?.ctx.veh, b = V?.built; if (!V) return null;
  return { mode: b?.mode, msPerFrame: V.frames ? V.ms / V.frames : 0, frames: V.frames, uploads: V.uploads, bytesPerFrame: V.frames ? V.bytes / V.frames : 0, builds: V.builds,
    batches: b?.items.length, drawables: b ? b.items.reduce((s, it) => s + it.ds.length + (it.lean ? it.lean.ds.length : 0) + (it.fallD ? 1 : 0), 0) + [...b.solo.values()].reduce((s, sv) => s + soloDs(sv).length, 0) : 0, parts: b?.rows, verts: b?.verts, tris: b?.tris, solo: b?.solo.size,
    oldBytes: b?.oldBytes || 0, wholeOldBytes: b?.wholeOldBytes || 0,
    lean: b?.lean ? { ...b.lean, on: b.lean0, edgeShare: b.lean.edgeArea / Math.max(1e-9, b.lean.edgeArea + b.lean.plainArea) } : null, leanSolo: b ? leanSoloStats(b) : null, leanMs: V.leanMs || 0, leanBake: { ...leanStats },
    live: { ...V.live }, programs: b?.items.map((it) => (it.lean ? it.lean.ds.map((p) => p.I.kind + ':' + p.n / 3).join(',') + (it.fallD ? ',fallback:' + it.fallD.n / 3 : '') : MAT_OUTPUT[pickMat(it.batch.material, b.mode, b.livMax)])), harvested: b?.items.map((it) => Object.entries(harvest(it.batch.material).f).filter(([, v]) => v).map(([k]) => k).join('+') + (it.batch.material.transparent ? ' (blend)' : '')) };
};
