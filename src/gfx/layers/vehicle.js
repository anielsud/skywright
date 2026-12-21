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
// Materials: a batch's three material is read once: its fields, its maps, and its shader hooks' uniforms (the hook chain
// run once on three's own physical shader text, harvest() below: the uniform objects are the live ones, shared with the
// game). Which patches it has decides the material's feature flags; a hook this layer doesn't know is reported once.
// Name: F.ac.root, the Classic owner.
import * as THREE from 'three';
import { registerLayer, registerFacts, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { MeshoptSimplifier as MS } from '../../../vendor/addons/meshopt_simplifier.module.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'F.ac.root': [{ output: 'vehicle_low', needs: ['veh:vehicle_low'] }, { output: 'vehicle_low_blend', needs: ['veh:vehicle_low_blend'] }, { output: 'vehicle_low_a', needs: ['veh:vehicle_low_a'] }, { output: 'vehicle_low_clip', needs: ['veh:vehicle_low_clip'] }, { output: 'vehicle_lamp_low', needs: ['veh:vehicle_lamp_low'] }, { output: 'vehicle_low_l0', needs: ['veh:vehicle_low_l0'] }, { output: 'vehicle_low_l8', needs: ['veh:vehicle_low_l8'] }, { output: 'vehicle_low_blend_l0', needs: ['veh:vehicle_low_blend_l0'] }, { output: 'vehicle_low_clip_l0', needs: ['veh:vehicle_low_clip_l0'] }, { output: 'vehicle_low_add_l0', needs: ['veh:vehicle_low_add_l0'] }],
};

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
  for (const b of B.batches) out.add(MAT_OUTPUT[pickMat(b.material, 'b', lm)]);
  ac.root.traverse((o) => {
    if (!o.isMesh && !o.isPoints && !o.isLine) return;
    for (const m of [].concat(o.material || [])) {
      if (!m) continue;
      for (const k of [pickMat(m, 'a'), pickMat(m, 'b', lm), m.clippingPlanes?.length ? pickMat(m, 'clip') : null]) if (k) out.add(MAT_OUTPUT[k]);
      if (m.transparent) out.add(m.blending === THREE.AdditiveBlending ? 'vehicle_low_add_l0' : 'vehicle_low_blend_l0');
    }
  });
  if (ac.hasRetract) { out.add('vehicle_low_clip_l0'); out.add('vehicle_low_clip'); }
  for (const k of Object.values(MAT_OUTPUT)) add('veh:' + k, out.has(k));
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
   pixel from the camera (the drawing buffer's height and fov), back with 10% hysteresis. on: false (the renderer diagnostics' 'A / B vehicle full detail'): always the full mesh. Not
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
const _q = new THREE.Quaternion(), _z = new THREE.Vector3(0, 0, 1), _n = new THREE.Vector3();
export function layout(g, ranges, opts) {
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
  const attributes = [
    { slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 },
    { slot: 'tangents', type: 'i16x4', normalized: true, buffer: 1, offset: 0, stride: 8 },
    { slot: 'uv0', type: 'f32x2', buffer: 2, offset: 0, stride: 8 },
    { slot: 'uv1', type: 'f32x2', buffer: 3, offset: 0, stride: 8 },
    ...[0, 1, 2, 3, 4].map((k) => ({ slot: 'custom' + k, type: 'f32x4', buffer: 4, offset: 16 * k, stride: 80 })),
  ];
  return { buffers: [pos, tan, uv0, uv1, cu], attributes, n };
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
  for (let k = 0; k < ranges.length; k++) {
    const r = ranges[k];
    if (!ix || r.ic < 48) { const m = ix ? r.ic : r.vc, L = new Uint32Array(m); /* (small or unindexed: as it is) */
      if (ix) { let lo = Infinity; for (let j = 0; j < r.ic; j++) lo = Math.min(lo, ix.getX(r.is + j)); const off = lo >= r.vs ? r.vs : 0; for (let j = 0; j < r.ic; j++) L[j] = ix.getX(r.is + j) - off + base; }
      else for (let j = 0; j < r.vc; j++) L[j] = base + j;
      out.push(L); total += m; base += r.vc; continue; }
    let lo = Infinity; for (let j = 0; j < r.ic; j++) lo = Math.min(lo, ix.getX(r.is + j)); const off = lo >= r.vs ? r.vs : 0;
    const L = new Uint32Array(r.ic); for (let j = 0; j < r.ic; j++) L[j] = ix.getX(r.is + j) - off;
    const pos = new Float32Array(r.vc * 3), at = new Float32Array(r.vc * 5);
    for (let v = 0; v < r.vc; v++) { const s0 = r.vs + v; pos[v * 3] = P.getX(s0); pos[v * 3 + 1] = P.getY(s0); pos[v * 3 + 2] = P.getZ(s0);
      if (N) { at[v * 5] = N.getX(s0); at[v * 5 + 1] = N.getY(s0); at[v * 5 + 2] = N.getZ(s0); } if (U) { at[v * 5 + 3] = U.getX(s0); at[v * 5 + 4] = U.getY(s0); } }
    let [S] = MS.simplifyWithAttributes(L, pos, 3, at, 5, [VEH_LOD.nw, VEH_LOD.nw, VEH_LOD.nw, VEH_LOD.uw, VEH_LOD.uw], null, 0, err / (scales[k] || 1), VEH_LOD.seams ? ['ErrorAbsolute', 'Permissive'] : ['ErrorAbsolute']);
    if (!S.length) S = L; /* (a part simplified away: kept whole, never a hole) */
    const O = new Uint32Array(S.length); for (let j = 0; j < S.length; j++) O[j] = S[j] + base;
    out.push(O); total += O.length; base += r.vc;
  }
  const I = n > 65535 ? new Uint32Array(total) : new Uint16Array(total); let o = 0; for (const L of out) { I.set(L, o); o += L.length; }
  return I;
}
// is the chase view's level wanted for a vehicle at root position p (VEH_LOD): err under px pixels from the camera
function lodWanted(camera, p, was) {
  if (!VEH_LOD.on || !camera?.isPerspectiveCamera) return false;
  const H = globalThis.document?.getElementById('c')?.height || 0; if (!H) return false;
  const pix = 2 * Math.tan((camera.fov * Math.PI) / 360) / (camera.zoom || 1) / H, d = camera.position.distanceTo(p);
  return VEH_LOD.err / Math.max(1e-3, d) < VEH_LOD.px * pix * (was ? 1.1 : 1 / 1.1);
}

// ---------------- the layer's state ----------------
function S0(ctx) { return ctx.veh; }

export async function setup(ctx) {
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
  } else { g.setTexture(mi, 'livData', V.zero, SAMPLER.make({ min: 'nearest', mag: 'nearest' })); g.setTexture(mi, 'livArt', V.white, SAMPLER.make()); g.setParam(mi, 'liv', 'float4', [0, 0, pre, 0]); }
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
  if (f.heat) {
    const fw = U.uHeatFwd.value, ax = U.uHeatAxis.value, no = U.uHeatNose.value;
    put(ctx, I, 'heatA', 'float4', [fw.x, fw.y, fw.z, U.uHeatLen.value]); put(ctx, I, 'heatB', 'float4', [ax.x, ax.y, ax.z, U.uHeatC.value]); put(ctx, I, 'heatC', 'float4', [no.x, no.y, no.z, U.uHeatAmb.value]);
  }
  if (f.cabin) { const d = U.uCabinSunDir.value; put(ctx, I, 'cabin', 'float4', [d.x, d.y, d.z, U.uCabinSunBake.value]); }
  if (f.nav) put(ctx, I, 'nav', 'float4', [U.navTime.value, U.navNight.value, 0, 0]);
}

// what three's draw-time hooks read from the renderer (navLights.js tick, planeMaterials.js tickFx)
function rendererStub() {
  const c = globalThis.document?.getElementById('c');
  return { getDrawingBufferSize: (v) => v.set(c?.width || 1, c?.height || 1), getPixelRatio: () => (c && c.clientWidth ? c.width / c.clientWidth : 1) };
}

// ---------------- build / drop one vehicle's batches ----------------
const NO_BATCH = { batches: [], entries: [] }; // (the hangar while its vehicle is unbatched: every mesh drawn by itself)
function build(ctx, ac, hangar = null) {
  const V = S0(ctx), g = ctx.gfx, B = ac.batch || NO_BATCH, mode = VEH.mode;
  const own = new Set(), out = { ac, B, mode, items: [], solo: new Map(), own, meshes: [], mis: [], drawables: [], rows: 0, verts: 0, tris: 0, light: hangar?.light || null };
  const rootM = out.light ? (ac.root.updateMatrixWorld(), ac.root.matrixWorld) : null, _bm = new THREE.Matrix4(), _wm = new THREE.Matrix4();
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
    const I = makeInstance(ctx, batch.material, own, mode, livMax);
    const mats = out.light ? ranges.map((r) => _wm.multiplyMatrices(rootM, _bm.fromArray(batch._matricesTexture.image.data, r.id * 16)).elements.slice()) : null;
    /* (a livery batch without livPos: the flight's draw-call merge (planeDetail.js mergeStatic -> partDetail.js norm, which
       keeps only its KEEP attributes) drops it from every liveried skin, so every layer read (0, 0, 0) and painted nothing in
       flight: the Kestrel's swoosh, tips and fin number, the Centipede's title, eye and checkers, the Dune Buggy's flames.
       Classic's flight loses them the same way (not changed here). livPos is the part's rest position in vehicle space
       (liveries.js applyLivery): here each part's vertices through its batch matrix, its pose relative to the root, as the
       batch is made, which is what applyLivery wrote before the merge dropped it) */
    const livM = I.f.livery && !batch.geometry.attributes.livPos ? ranges.map((r) => Array.from(batch._matricesTexture.image.data.subarray(r.id * 16, r.id * 16 + 16))) : null;
    const lay = layout(batch.geometry, ranges, { partK: I.partK, liv: I.f.livery, light: out.light, mats, livM }), full = indicesOf(batch.geometry, ranges, lay.n);
    /* (VEH_LOD: the chase view's index after the full one, the flight's 'b' batches only) */
    let ix = full, lodN = 0;
    if (!hangar && mode !== 'a') { const t0 = performance.now(), md = batch._matricesTexture.image.data, sc = ranges.map((r) => _bm.fromArray(md, r.id * 16).getMaxScaleOnAxis());
      const lod = lodIndicesOf(batch.geometry, ranges, lay.n, sc, VEH_LOD.err); out.lodMs = (out.lodMs || 0) + performance.now() - t0;
      if (lod.length < full.length * 0.9) { ix = new full.constructor(full.length + lod.length); ix.set(full); ix.set(lod, full.length); lodN = lod.length; } }
    const mesh = ctx.mesh({ vertexCount: lay.n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: lay.attributes, buffers: lay.buffers, indices: ix });
    const item = { batch, base: row, ranges, I, mesh, ds: [], order: I.blend ? ORDER.transparent : ORDER.world, at: new Map(), fullN: full.length, lodN, lod: false };
    { let off = 0; for (const r of ranges) { const n = batch.geometry.index ? r.ic : r.vc; item.at.set(r.id, { off, n }); off += n; } } /* (each part's index range in the batch's mesh: a break-up piece draws it again, debris below) */
    if (mode === 'a' && !I.blend) { // (one drawable per part: its own index range and pose)
      let off = 0; for (const r of ranges) { const n = batch.geometry.index ? r.ic : r.vc; item.ds.push(ctx.drawable({ mesh, mi: I.mi, culling: false, offset: off, count: n })); off += n; }
    } else item.ds.push(ctx.drawable({ mesh, mi: I.mi, culling: false, offset: 0, count: full.length }));
    for (const d of item.ds) if (I.blend) g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
    out.items.push(item); out.verts += lay.n; out.tris += full.length / 3; out.lodTris = (out.lodTris || 0) + (lodN || full.length) / 3;
    row += info.length;
  }
  out.rows = row; out.livMax = livMax; out.entryOf = new Map(B.entries.map((e) => [e.o, e])); out.itemOf = new Map(out.items.map((it) => [it.batch, it]));
  V.screens = new Map(); ac.root.traverse((o) => { const lp = o.userData.live; if (lp?.screenTex && lp.screens?.length) { V.screens.set(lp.screenTex, lp); watchScreens(lp); } });
  out.evictable = new Set(B.entries.map((e) => e.o)); /* (what the batches drew: one of these back on its own is an eviction) */
  // the part table: one for the vehicle (rows of PER_ROW records of REC texels)
  const h = Math.max(1, Math.ceil(row / PER_ROW)), w = Math.min(row, PER_ROW) * REC || REC;
  out.tw = w; out.th = h; out.table = new Float32Array(w * h * 4); out.last = new Float32Array(w * h * 4).fill(NaN);
  out.tableId = ctx.texture({ width: w, height: h, format: 'rgba32f' });
  for (const it of out.items) ctx.gfx.setTexture(it.I.mi, 'parts', out.tableId, SAMPLER.make({ min: 'nearest', mag: 'nearest' }));
  out.m16 = new Float32Array(16 * out.items.reduce((s, it) => s + it.ds.length, 0));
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

// release a build's objects (users first; the layer's ctx lists are kept in step)
function drop(ctx, b) {
  const g = ctx.gfx, o = ctx.own, rm = (list, id) => { const k = list.indexOf(id); if (k >= 0) list.splice(k, 1); };
  for (const it of b.items) for (const d of it.ds) { g.destroyDrawable(d); rm(o.drawable, d); }
  for (const s of b.solo.values()) { g.destroyDrawable(s.d); rm(o.drawable, s.d); if (s.piece) continue; g.destroyInstance(s.I.mi); rm(o.mi, s.I.mi); g.destroyMesh(s.mesh); rm(o.mesh, s.mesh); }
  if (b.debI) for (const I of b.debI.values()) { g.destroyInstance(I.mi); rm(o.mi, I.mi); }
  if (b.debT) { g.destroyTexture(b.debT); rm(o.texture, b.debT); }
  for (const it of b.items) { g.destroyInstance(it.I.mi); rm(o.mi, it.I.mi); g.destroyMesh(it.mesh); rm(o.mesh, it.mesh); }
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
  const g = ctx.gfx;
  if (!b.debT) { const T = new Float32Array(b.tw * b.th * 4); for (let r = 0; r < b.rows; r++) { const q = ((r % PER_ROW) * REC + Math.floor(r / PER_ROW) * b.tw) * 4; T[q] = T[q + 5] = T[q + 10] = T[q + 15] = 1; }
    b.debT = ctx.texture({ width: b.tw, height: b.th, format: 'rgba32f' }); g.textureData(b.debT, T, { width: b.tw, height: b.th }); }
  let I = (b.debI ||= new Map()).get(m);
  if (!I) { I = makeInstance(ctx, m, b.own, b.mode, b.livMax); g.setTexture(I.mi, 'parts', b.debT, SAMPLER.make({ min: 'nearest', mag: 'nearest' })); b.debI.set(m, I); }
  const d = ctx.drawable({ mesh: it.mesh, mi: I.mi, culling: false, offset: at.off, count: at.n, transform: o.matrixWorld.elements });
  if (I.blend) g.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
  return { o, I, mesh: null, d, geo: o.geometry, mat: o.material, vis: true, clip: null, n: 0, vers: null, piece: true };
}
// an evicted mesh (damaged, swapped, scorched: acBatch.js gave it back its layers) drawn by itself
// (livMax: the hangar's, where every mesh of an unbatched vehicle draws by itself: the vehicle's livery bucket with the
// part table's identity row, as its batches would; else option a's program, as before)
function solo(ctx, b, o, livMax) {
  const g = o.geometry, n = g.attributes.position.count;
  const clip = o.material.clippingPlanes?.length ? o.material.clippingPlanes[0] : null; /* (aircraft.js animateRetract: one plane, world space) */
  if (o.material.clippingPlanes?.length > 1) warnOnce('clip2', 'more than one clipping plane: only the first is drawn');
  const I = makeInstance(ctx, o.material, b.own, clip ? 'clip' : livMax !== undefined ? 'b' : 'a', livMax);
  o.updateMatrixWorld?.();
  const lay = layout(g, [{ part: 0, vs: 0, vc: n, is: 0, ic: g.index ? g.index.count : n }], { partK: I.partK, liv: I.f.livery, light: b.light, mats: [o.matrixWorld.elements] }), ix = indicesOf(g, [{ part: 0, vs: 0, vc: n, is: 0, ic: g.index ? g.index.count : n }], n);
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', attributes: lay.attributes, buffers: lay.buffers, indices: ix });
  const id1 = b.soloTable ??= (() => { const t = ctx.texture({ width: REC, height: 1, format: 'rgba32f' }); ctx.gfx.textureData(t, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), { width: REC, height: 1 }); return t; })();
  ctx.gfx.setTexture(I.mi, 'parts', id1, SAMPLER.make({ min: 'nearest', mag: 'nearest' }));
  const d = ctx.drawable({ mesh, mi: I.mi, culling: false, transform: o.matrixWorld.elements });
  if (I.blend) ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true });
  return { o, I, mesh, d, geo: g, mat: o.material, vis: true, clip, n, vers: attrVers(g), light: b.light };
}

// one vehicle's records for this frame: ac { root, batch } (the flight's F.ac, or the hangar's vehicle); hangar: the
// hangar's options ({ on, sig }): every mesh not in a batch is drawn by itself, looked for at once when sig (what the
// hangar built last) changes, and dropped when an edit takes it away (the flight's way would leave a stale one: there a
// vehicle is only ever made again whole)
export function drawVehicle(ctx, ac, camera, hangar = null) {
  const V = S0(ctx), g = ctx.gfx, F = ctx.flight;
  let b = V.built;
  if (b && (b.ac !== ac || b.B !== (ac?.batch || NO_BATCH) || b.nb !== ac?.batch?.batches.length || b.mode !== VEH.mode)) { drop(ctx, b); V.built = b = null; }
  if (!b && (ac?.batch || (hangar && ac?.root))) { b = V.built = build(ctx, ac, hangar); b.nb = ac.batch?.batches.length; b.sig = b; /* (a new build looks for its loose meshes at once) */ }
  if (!b) return;
  const root = ac.root, on = ctx.on && shown(root) && (!hangar || hangar.on !== false), camMask = camera?.layers?.mask ?? 1;
  // the part table from three's batch matrices (syncBatch's), zero for a hidden or evicted part
  const T = b.table; let changed = false;
  for (const it of b.items) {
    const md = it.batch._matricesTexture.image.data, info = it.batch._instanceInfo;
    for (const r of it.ranges) {
      const o = ((r.part % PER_ROW) * REC + Math.floor(r.part / PER_ROW) * b.tw) * 4, vis = info[r.id]?.visible && info[r.id]?.active;
      for (let k = 0; k < 16; k++) { const v = vis ? md[r.id * 16 + k] : 0; T[o + k] = v; if (!(b.last[o + k] === v)) changed = true; }
    }
  }
  if (changed) { g.textureData(b.tableId, T, { width: b.tw, height: b.th }); b.last.set(T); V.uploads++; V.bytes += T.byteLength; }
  // drawables: the root's pose (option a: root x part), visibility by the batch's own visibility and the camera's layers
  root.updateMatrixWorld(); const rm = root.matrixWorld, M = new THREE.Matrix4(), P = new THREE.Matrix4();
  const ds = [], vis = []; let k = 0;
  for (const it of b.items) {
    const bv = on && it.batch.visible && (it.batch.layers.mask & camMask) !== 0;
    it.ds.forEach((d, j) => {
      if (it.ds.length > 1) { const r = it.ranges[j]; P.fromArray(it.batch._matricesTexture.image.data, r.id * 16); M.multiplyMatrices(rm, P); b.m16.set(M.elements, k * 16); }
      else b.m16.set(rm.elements, k * 16);
      ds.push(d); vis.push(bv && (it.ds.length === 1 || !!it.batch._instanceInfo[it.ranges[j].id]?.visible)); k++;
    });
    frameParams(ctx, it.I); texWatch(ctx, it.I);
  }
  g.xformList(ds, b.m16.subarray(0, k * 16));
  g.visibility(ds, vis);
  /* (VEH_LOD: the chase view's index while its error is under a fraction of a pixel) */
  if (!hangar) { const want = lodWanted(camera, _rp.setFromMatrixPosition(rm), b.lod);
    if (want !== b.lod) { b.lod = want; for (const it of b.items) if (it.lodN && it.ds.length === 1) { it.lod = want; g.drawRange(it.ds[0], want ? it.fullN : 0, want ? it.lodN : it.fullN); } } }
  // evicted meshes: acBatch.js gave them back their layers; each draws itself (its own pose and visibility)
  const live = new Set(b.B.entries.map((e) => e.o));
  if ((V.frames & 7) === 0 || (hangar && b.sig !== hangar.sig)) { /* (the hangar: also at once when its meshes changed, hangar.sig: an edit made them again) */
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
    if (o.material !== s.mat || o.geometry !== s.geo) { dropAny(ctx, b, o, s); b.solo.set(o, (s.piece && piece(ctx, b, o)) || solo(ctx, b, o, hangar ? b.lm : undefined)); }
    const sv = b.solo.get(o), v = (b.debris?.has(o) ? ctx.on : on) && shown(o) && (o.layers.mask & camMask) !== 0; /* (a break-up piece: not the root's, which a wreck hides) */
    g.xformList([sv.d], F32(o.matrixWorld.elements)); if (v !== sv.vis) { sv.vis = v; g.visibility([sv.d], v); }
    frameParams(ctx, sv.I);
    if (sv.clip) { const P = sv.clip; put(ctx, sv.I, 'clipP', 'float4', [P.normal.x, P.normal.y, P.normal.z, P.constant]); }
    if (!sv.piece) { liveSolo(ctx, sv); texWatch(ctx, sv.I); }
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
  const own = ctx.own, k = own.drawable.indexOf(s.d); ctx.gfx.destroyDrawable(s.d); if (k >= 0) own.drawable.splice(k, 1); b.solo.delete(o);
}
function dropSolo(ctx, b, o, s) {
  const g = ctx.gfx, own = ctx.own, rm = (list, id) => { const k = list.indexOf(id); if (k >= 0) list.splice(k, 1); };
  g.destroyDrawable(s.d); rm(own.drawable, s.d); g.destroyInstance(s.I.mi); rm(own.mi, s.I.mi); g.destroyMesh(s.mesh); rm(own.mesh, s.mesh); b.solo.delete(o);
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
  async create(ctx) { if (!ctx.flight) throw new Error('no flight'); await setup(ctx); },
  update(ctx, { camera }) { const t0 = performance.now(), V = S0(ctx); drawVehicle(ctx, ctx.flight?.ac, camera); V.ms += performance.now() - t0; V.frames++; },
  dispose(ctx) { const V = S0(ctx); if (V?.built) { /* (everything it made went through ctx: destroyed for it, users first) */ V.built = null; } },
});

// what the layer holds and costs (tools, the measurements in notes/vehicle.md)
export const vehicleStats = (layers) => {
  const L = layers?.live?.get(ID), V = L?.ctx.veh, b = V?.built; if (!V) return null;
  return { mode: b?.mode, msPerFrame: V.frames ? V.ms / V.frames : 0, frames: V.frames, uploads: V.uploads, bytesPerFrame: V.frames ? V.bytes / V.frames : 0, builds: V.builds,
    batches: b?.items.length, drawables: b ? b.items.reduce((s, it) => s + it.ds.length, 0) + b.solo.size : 0, parts: b?.rows, verts: b?.verts, tris: b?.tris, solo: b?.solo.size,
    live: { ...V.live }, harvested: b?.items.map((it) => Object.entries(it.I.f).filter(([, v]) => v).map(([k]) => k).join('+') + (it.I.blend ? ' (blend)' : '')) };
};
