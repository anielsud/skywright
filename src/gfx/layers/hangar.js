// The hangar in New mode (#642 H1): the building, its props and the view outside (hangarEnv.js), the vehicle on the floor
// and its stand, the builder's overlays, and the frame-wide values its materials read. Notes:
// src/gfx/layers/notes/hangar.md (the inventory: what each drawable thing is drawn with, and what is left).
//
//   build side   unchanged and shared: hangarEnv.js (the merged batches per material, the floor's canvases, the props'
//                InstancedMeshes, the lights and the hour), hangar.js (the design group and its acBatch.js batches, the
//                stand, the markers, the selection box, the placing ghost), picking (three's raycaster on those meshes)
//   Classic      unchanged
//   New          these layers, from main.js's Hangar (ctx.hangar), drawn on demand as Classic draws it (main.js hangarFrame):
//     hangar.globals      no drawables: the frame-wide slots for the vehicle's and the props' programs: the key spot over
//                         the build bay as their sun (Classic's real sun is shadowed indoors), the hemisphere, the fog,
//                         envLite standing for the hangar's own reflection map
//     env.root            the building: one drawable per merged batch (hangar_low: vertex-lit, one read), the floor
//                         (hangar_low_floor: the tile and a composite of the floor's paint and light made here on the CPU),
//                         the sky dome (hangar_sky_low), the hills (hangar_low_blend); the props (inst_std_low, one
//                         instanced drawable per prop mesh)
//     hangar.designGroup  the vehicle: the flight's vehicle layer (vehicle.js drawVehicle) on the hangar's batches; while
//                         the vehicle is unbatched (a quick rebuild, a held size step) every mesh by itself. A held Move /
//                         Turn / Size step only moves parts: their rows of the part table, one upload (no geometry)
//     hangar.stand        the launch stand, bike stand or boat trailer: vehicle_low, each mesh by itself
//     hangar.overlay      the balance markers and thrust arrow, the selection box, the placing ghost (hangar_flat_low)
//     hangar.crew         (people.js) the vehicle's crew
// Records: built once per hangar visit (the layers are made per scene), then per drawn frame only what moved or changed
// (the vehicle's part table, the overlays' transforms and colours, a parameter when the hour changes).
import * as THREE from 'three';
import { registerLayer, ORDER, BITS } from '../layers.js';
import { SAMPLER } from '../gfx.js';
import { kitFor } from './groundKit.js';
import { stdLayout, stdParams, whiteOf, indexOf, boxOf, Inst } from './traffic.js';
import { setup as vehSetup, drawVehicle } from './vehicle.js';
import { SLOT } from './frameGlobals.js';
import { core } from '../mode.js';
import { REFLECTED } from './hangarFx.js';
import { HW, HD, EAVE, RIDGE } from '../../hangarEnv.js';
/* #642 D1, the warm-up (src/gfx/LAYERS.md "Warm-up"): every output this module's layers can ever draw, as static data
   (gfx/build/warm_manifest.mjs reads it into assets/gfx/materials/warm.json; ctx.material refuses any other) */
export const OUTPUTS = {
  'env.root': ['hangar_low', 'hangar_low_floor', 'hangar_low_blend', 'hangar_sky_low', 'inst_std_low', 'inst_std_low_blend'],
  'hangar.designGroup': ['vehicle_low', 'vehicle_low_blend', { output: 'vehicle_low_a', warm: false }, 'vehicle_low_clip', { output: 'vehicle_lamp_low', warm: false }, 'vehicle_low_l0', 'vehicle_low_l8', 'vehicle_low_blend_l0', 'vehicle_low_clip_l0', 'vehicle_low_add_l0', 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'hangar.stand': ['vehicle_low', 'vehicle_low_blend', { output: 'vehicle_low_a', warm: false }, 'vehicle_low_clip', { output: 'vehicle_lamp_low', warm: false }, 'vehicle_low_l0', 'vehicle_low_l8', 'vehicle_low_blend_l0', 'vehicle_low_clip_l0', 'vehicle_low_add_l0', 'vehicle_lean_px', 'vehicle_lean_cc', 'vehicle_lean_skin', 'vehicle_lean_grime', 'vehicle_lean_e1', 'vehicle_lean_e2', 'vehicle_lean_e3', 'vehicle_lean_glass', 'vehicle_lean_rmap', 'vehicle_lean_decal', 'vehicle_lean_unlit', 'vehicle_lean_skin_r', 'vehicle_lean_skin_w', 'vehicle_lean_grime_w', 'vehicle_lean_e1_w', 'vehicle_lean_e2_w', 'vehicle_lean_e3_w'],
  'hangar.overlay': ['hangar_flat_low'],
};

export const GLOBALS = 'hangar.globals', ENV = 'env.root', VEHICLE = 'hangar.designGroup', STAND = 'hangar.stand', OVERLAY = 'hangar.overlay';
const DOOR = { x0: -20, x1: 28, h: 15 }; // (hangarEnv.js DOOR: the open part of the door wall, z = -HD)
const SKYLIGHTS = [[-34, -30], [-14, -10], [10, 14], [30, 34]]; // (hangarEnv.js buildShell sky1: the roof's glazed strips)
const roofY = (x) => EAVE + (RIDGE - EAVE) * (1 - Math.abs(x) / HW);
const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const enc = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

// ---------------- the look: what stands for what Classic's hangar has and the core does not ----------------
// (tuned by looking, Classic | New side by side: tools/gfx/hangar_shots.py)
export const HANGAR_LOOK = {
  fill: [0.30, 0.31, 0.32],   // the hangar's reflection map's mean radiance (diffuse fill on everything; a metal's colour)
  fillNight: 0.75,            // the fill at night, relative (the lamps are on)
  envK: 0.9,                  // the vehicle's envLite strength (its reflections: the hangar's walls, roof and floor)
  envHz: [0.55, 0.56, 0.58], envZen: [0.34, 0.36, 0.40], envGnd: [0.30, 0.29, 0.27], // envLite's horizon, zenith, ground
  keyAsSun: 1.0,              // the key spot as the vehicle's sun: its irradiance at the vehicle's centre x this
  relief: 0.55,               // the colour maps' baked relief (the normal map's slope towards up, as the hemisphere lights it)
  floorGain: 2.5,             // the floor composite stores light / this (8 bits: up to this much light)
  floorFill: 1.15,            // the floor's fill (diffuse and the polished concrete's reflection of the hangar), x fill
  floorTint: [0.95, 0.85, 0.72], // the colour of the floor's ambient (hemisphere and fill: Classic's reflection map of the hangar is warmer)
  floorKey: 0.55,             // the key's pool on the floor, x its irradiance
  keyRest: 4.5,               // the vehicle's light besides the key (hemisphere, fill), against the key's irradiance: its outer
                              // parts' colour x (key there + this) / (key at its centre + this), as Classic's spot falls off
  keyFall: 1,                 // 0: off (the key lights the whole vehicle as at its centre)
  floorSkySun: 0.8,           // the sun through the skylights' glazing on the floor, x (the trusses, purlins, mains and ducts
                              // shade it by themselves: roofShade)
  vehShadow: 0.85,            // the vehicle's own sun shadow on the floor (the share of the sun it takes away)
  keyShadow: 0.95,            // above Low (#642 Medium 2): the vehicle's shadow from the key spot on the floor (the share of the key's pool it takes away; Classic's Medium: the key's 512 shadow map)
};

// ---------------- hangar.globals: the frame-wide slots ----------------
function keyAt(key, p) { /* (the key spot's irradiance at p, on a surface facing it: candela, decay 2, its cone) */
  const L = key.position.clone().sub(p), d2 = Math.max(L.lengthSq(), 1e-4), dir = key.target.position.clone().sub(key.position).normalize();
  const cos = -L.clone().normalize().dot(dir), outer = Math.cos(key.angle), inner = Math.cos(key.angle * (1 - key.penumbra));
  const t = Math.min(1, Math.max(0, (cos - outer) / Math.max(1e-6, inner - outer))), spot = t * t * (3 - 2 * t);
  return (key.intensity * spot) / Math.max(d2, 0.01);
}
export function hangarGlobals(H) {
  const E = H.env, key = E.key, hemi = E.hemi, out = {}, put = (k, v) => { out[SLOT[k]] = v; };
  const day = E.sun.visible ? Math.min(1, E.sun.intensity / 3.6) : 0;
  const kd = key.position.clone().sub(key.target.position).normalize(), k = keyAt(key, H.sphere.center) * HANGAR_LOOK.keyAsSun;
  put('sunDir', [kd.x, kd.y, kd.z, core.renderer?.toneMappingExposure ?? 1]);
  put('sunColor', [key.color.r * k, key.color.g * k, key.color.b * k, 0]);
  put('ambient', [0, 0, 0, 0]);
  const hd = hemi.position.clone().normalize();
  put('hemiDir', [hd.x, hd.y, hd.z, 0]);
  put('hemiSky', [hemi.color.r * hemi.intensity, hemi.color.g * hemi.intensity, hemi.color.b * hemi.intensity, 0]);
  put('hemiGround', [hemi.groundColor.r * hemi.intensity, hemi.groundColor.g * hemi.intensity, hemi.groundColor.b * hemi.intensity, 0]);
  const fog = H.scene.fog;
  put('fogLin', fog ? [fog.color.r, fog.color.g, fog.color.b, fog.near] : [0, 0, 0, -1]);
  put('fogMode', [fog?.far ?? 1, 0, 0, 0]); /* (the lite fog off: the hangar's fog is three's linear one) */
  put('fogSun', [kd.x, kd.y, kd.z, 0]);
  for (const s of ['fogLA', 'fogLB', 'fogLC', 'fogLP', 'fogLZ', 'fogLExt', 'fogLGlow', 'fogLSF', 'fogLH']) put(s, [0, 0, 0, 0]);
  const L = HANGAR_LOOK, f = 1 - (1 - L.fillNight) * (1 - day);
  put('envLite', [L.envHz[0] * f, L.envHz[1] * f, L.envHz[2] * f, L.envK]);
  put('envZen', [L.envZen[0] * f, L.envZen[1] * f, L.envZen[2] * f, 0]); put('envGnd', [L.envGnd[0] * f, L.envGnd[1] * f, L.envGnd[2] * f, 0]);
  put('leanSky', [0, 0, 0, 0]); put('leanK', [0, 0, 0, 0]);
  return out;
}
registerLayer({
  id: GLOBALS, views: ['hangar'],
  async create(ctx) { if (!ctx.hangar) throw new Error('no hangar'); },
  update(ctx) {
    const vals = hangarGlobals(ctx.hangar), prev = (ctx.prev ||= {}), changed = {}; let n = 0;
    for (const k in vals) { const v = vals[k], p = prev[k]; if (!p || p.some((x, i) => x !== v[i])) { changed[k] = v; prev[k] = v; n++; } }
    if (n) ctx.gfx.globals(changed);
  },
});

// ---------------- env.root: the building ----------------
// a merged batch's arrays in hangar_low's layout: position, normal (custom0), uv, colour + the sun's reach (custom1)
export function envLayout(g, { uv1 = false, reach = null } = {}) { /* (reach: CUSTOM1.w for every vertex, else the hangar's outdoors test) */
  const A = g.attributes, n = A.position.count, P = A.position, N = A.normal, C = A.color;
  const c1 = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    c1[i * 4] = C ? C.getX(i) : 1; c1[i * 4 + 1] = C ? C.getY(i) : 1; c1[i * 4 + 2] = C ? C.getZ(i) : 1;
    c1[i * 4 + 3] = reach !== null ? reach : Math.abs(x) > HW + 0.4 || z < -HD - 0.2 || z > HD + 0.4 || y > roofY(x) + 0.3 ? 1 : 0; /* (outdoors: the sun reaches it; indoors Classic's sun is shadowed) */
  }
  const f = (a, k) => (a ? (a.array instanceof Float32Array && a.itemSize === k && !a.isInterleavedBufferAttribute ? a.array : Float32Array.from({ length: n * k }, (_, i) => a.getComponent((i / k) | 0, i % k))) : new Float32Array(n * k));
  const attributes = [
    { slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 },
    { slot: 'custom0', type: 'f32x3', buffer: 1, offset: 0, stride: 12 },
    { slot: 'uv0', type: 'f32x2', buffer: 2, offset: 0, stride: 8 },
    { slot: 'custom1', type: 'f32x4', buffer: 3, offset: 0, stride: 16 },
  ];
  const buffers = [f(P, 3), N ? f(N, 3) : new Float32Array(n * 3).fill(0), f(A.uv, 2), c1];
  if (uv1) { attributes.push({ slot: 'uv1', type: 'f32x2', buffer: 4, offset: 0, stride: 8 }); buffers.push(f(A.uv1, 2)); }
  return { vertexCount: n, attributes, buffers };
}

// the colour map with its normal map's relief baked in (hangar_low reads no normal map): lit from above as the hemisphere
// and the key light the walls, the texel darker or lighter by its normal's slope along v (the batches' v runs up the
// walls). Once per pair of maps (a module cache: every hangar visit after the first reuses it).
const RELIEF = new WeakMap();
function reliefOf(map, nrm) {
  if (!map?.image || !(map.image.width > 0)) return null;
  if (!nrm?.image || !(nrm.image.width > 0)) return map;
  let byN = RELIEF.get(map); if (!byN) RELIEF.set(map, (byN = new WeakMap()));
  let t = byN.get(nrm); if (t) return t;
  const w = map.image.width, h = map.image.height, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(map.image, 0, 0);
  const cd = g.getImageData(0, 0, w, h), n = document.createElement('canvas'); n.width = w; n.height = h;
  const ng = n.getContext('2d', { willReadFrequently: true }); ng.drawImage(nrm.image, 0, 0, w, h);
  const nd = ng.getImageData(0, 0, w, h).data, d = cd.data, k = HANGAR_LOOK.relief;
  /* (both images upright as decoded: hangarEnv.js loadBitmapTexture flips them on decode, flipY false; the normal map's
     green is +v, OpenGL's convention, which the batches' world uvs give as up on a wall) */
  for (let i = 0; i < d.length; i += 4) { const s = Math.max(0.2, 1 + k * ((nd[i + 1] / 255) * 2 - 1) + 0.25 * k * ((nd[i + 2] / 255) * 2 - 1.8)); d[i] = Math.min(255, d[i] * s); d[i + 1] = Math.min(255, d[i + 1] * s); d[i + 2] = Math.min(255, d[i + 2] * s); }
  g.putImageData(cd, 0, 0);
  t = new THREE.CanvasTexture(c); t.flipY = map.flipY; t.colorSpace = map.colorSpace; t.wrapS = map.wrapS; t.wrapT = map.wrapT; t.repeat.copy(map.repeat); t.anisotropy = map.anisotropy;
  byN.set(nrm, t); return t;
}

// the light the floor gets, on a grid over it (W x H texels over its uv1), irradiance / pi / floorGain as sRGB bytes:
// the ambient (hemisphere + fill) and the lamps' and door's light map under the ambient occlusion, the key's pool, the
// sun patches through the door opening and the skylights. Classic draws these per pixel (the key, the hemisphere, its
// reflection map), from canvases (the AO and light maps) and from its sun bake (the shadow map drawn into a texture)
const LW = 768, LH = 640;
function sunThrough(x, z, s) { /* (the sun's share at the floor's (x, z): 1 through the door opening, floorSkySun through a skylight) */
  if (s.y <= 0.02) return 0;
  if (s.z < -1e-3) { const t = (-HD - z) / s.z, y = t * s.y, xx = x + t * s.x; if (y < DOOR.h && xx > DOOR.x0 && xx < DOOR.x1) return 1; }
  for (const [a, b] of SKYLIGHTS) {
    /* (the roof slope over the strip: y = EAVE + (RIDGE - EAVE) (1 - |x| / HW), the side of the ridge the strip is on) */
    const sg = Math.sign(a + b), kk = (RIDGE - EAVE) / HW, t = (EAVE + (RIDGE - EAVE) - kk * sg * x) / (s.y + kk * sg * s.x), xx = x + t * s.x, zz = z + t * s.z;
    if (t > 0 && xx > a && xx < b && Math.abs(zz) < HD) return roofShade(x, z, s, t) ? 0 : HANGAR_LOOK.floorSkySun;
  }
  return 0;
}
// what of the roof's steel a sun ray from the floor's (x, z) passes through on its way up to the skylight it leaves by (t: its
// length there): the portal frames' trusses (hangarEnv.js buildShell: every 10 m, a top and a bottom chord and a vertical every
// 4 m), the purlins (every 3.2 m along the slope), the sprinkler mains and the heating ducts. Classic's sun shadow map has
// them; the bands they break the skylights' patches into are most of what the patches look like
const FRAMES_Z = Array.from({ length: Math.round((2 * HD) / 10) + 1 }, (_, k) => -HD + 10 * k), TRUSS_DX = (2 * HW) / 24, CHORD = EAVE - 0.4;
const PURLINS = []; for (let x = -HW + 2; x < HW - 1; x += 3.2) PURLINS.push(x);
function roofShade(x, z, s, tEnd) {
  const ky = s.x / s.y; /* (x along the ray per metre up) */
  /* trusses: the ray inside a frame's plane (|z - zf| < 0.14) between heights y0 and y1 */
  for (const zf of FRAMES_Z) {
    let t0, t1;
    if (Math.abs(s.z) < 1e-4) { if (Math.abs(z - zf) > 0.14) continue; t0 = 0; t1 = tEnd; }
    else { const ta = (zf - 0.14 - z) / s.z, tb = (zf + 0.14 - z) / s.z; t0 = Math.max(0, Math.min(ta, tb)); t1 = Math.min(tEnd, Math.max(ta, tb)); if (t1 <= t0) continue; }
    const y0 = t0 * s.y, y1 = t1 * s.y, xm = x + ((t0 + t1) / 2) * s.x, top = roofY(xm) - 0.3;
    if (y1 > CHORD - 0.12 && y0 < CHORD + 0.12) return true; /* (the bottom chord) */
    if (y1 > top - 0.15 && y0 < top + 0.15) return true; /* (the top chord) */
    if (y1 > CHORD && y0 < top) { const xa = x + t0 * s.x, xb = x + t1 * s.x, lo = Math.min(xa, xb) - 0.05, hi = Math.max(xa, xb) + 0.05; /* (the verticals) */
      if (Math.floor((hi + HW) / TRUSS_DX) > Math.floor((lo + HW) / TRUSS_DX)) return true; }
  }
  /* along the hall (z): purlins under the cladding, sprinkler mains, heating ducts: where the ray is at their height */
  for (const xp of PURLINS) { const y = roofY(xp) - 0.12; if (y < tEnd * s.y && Math.abs(x + y * ky - xp) < 0.04 + 0.1 * Math.abs(ky)) return true; }
  for (const xp of [-26, -6, 6, 26]) { const y = roofY(xp) - 0.9; if (y < tEnd * s.y && Math.abs(x + y * ky - xp) < 0.07 * Math.hypot(1, ky)) return true; }
  for (const xp of [-18, 18]) { const y = roofY(xp) - 2.2, zz = z + (y / s.y) * s.z; if (zz > -HD + 6 && zz < HD - 2 && Math.abs(x + y * ky - xp) < 0.45 * Math.hypot(1, ky)) return true; }
  return false;
}
// (in two parts: what depends on the hour only, worked out when it changes (the ambient + light map under the AO, A; the
// key's pool and the sun patches, B: linear irradiance x 1 / (pi floorGain)), then per AO change the bytes, by tables)
const ENC = new Uint8Array(4096); for (let i = 0; i < 4096; i++) ENC[i] = Math.round(255 * enc(i / 4095));
const LIN = new Float32Array(256); for (let i = 0; i < 256; i++) LIN[i] = lin(i / 255);
function floorHour(E, lm, F) {
  const L = HANGAR_LOOK, key = E.key, hemi = E.hemi, sun = E.sun, sd = sun.visible ? sun.position.clone().normalize() : null;
  const day = sun.visible ? Math.min(1, sun.intensity / 3.6) : 0, fk = 1 - (1 - L.fillNight) * (1 - day), lmk = E.floorMat.lightMapIntensity ?? 1;
  const ff = L.floorFill * fk, ft = L.floorTint, amb = [(hemi.color.r * hemi.intensity + L.fill[0] * ff) * ft[0], (hemi.color.g * hemi.intensity + L.fill[1] * ff) * ft[1], (hemi.color.b * hemi.intensity + L.fill[2] * ff) * ft[2]];
  const kp = key.position, kd = key.target.position.clone().sub(kp).normalize(), outer = Math.cos(key.angle), inner = Math.cos(key.angle * (1 - key.penumbra)), ki = key.intensity;
  const sc = sd ? [sun.color.r * sun.intensity * sd.y, sun.color.g * sun.intensity * sd.y, sun.color.b * sun.intensity * sd.y] : [0, 0, 0];
  const g = 1 / (Math.PI * L.floorGain), A = (F.A ||= new Float32Array(LW * LH * 3)), B = (F.B ||= new Float32Array(LW * LH * 3)), Bs = (F.Bs ||= new Float32Array(LW * LH * 3));
  for (let j = 0; j < LH; j++) {
    const z = ((j + 0.5) / LH) * 2 * HD - HD;
    for (let i = 0; i < LW; i++) {
      const x = ((i + 0.5) / LW) * 2 * HW - HW, o = (j * LW + i) * 4, q = (j * LW + i) * 3;
      A[q] = (amb[0] + LIN[lm[o]] * lmk) * g; A[q + 1] = (amb[1] + LIN[lm[o + 1]] * lmk) * g; A[q + 2] = (amb[2] + LIN[lm[o + 2]] * lmk) * g;
      const Lx = kp.x - x, Ly = kp.y, Lz = kp.z - z, d2 = Lx * Lx + Ly * Ly + Lz * Lz, id = 1 / Math.sqrt(d2);
      const cs = -(Lx * kd.x + Ly * kd.y + Lz * kd.z) * id, t = Math.min(1, Math.max(0, (cs - outer) / Math.max(1e-6, inner - outer)));
      const kE = (L.floorKey * ki * t * t * (3 - 2 * t) * Ly * id) / Math.max(d2, 0.01);
      let sv = 0; if (sd) { const s1 = sunThrough(x + 0.06, z + 0.05, sd), s2 = sunThrough(x - 0.06, z - 0.05, sd); sv = (sunThrough(x, z, sd) + s1 + s2) / 3; } /* (a softer edge, as the PCF's) */
      B[q] = kE * key.color.r * g; B[q + 1] = kE * key.color.g * g; B[q + 2] = kE * key.color.b * g; /* (the key's pool, B; the sun's patches, Bs: the vehicle's shadow takes from these) */
      Bs[q] = sv * sc[0] * g; Bs[q + 1] = sv * sc[1] * g; Bs[q + 2] = sv * sc[2] * g;
    }
  }
}
function floorLight(F, ao, out) {
  const A = F.A, B = F.B, Bs = F.Bs, vs = F.vs, vk = F.vk, n = LW * LH;
  for (let p = 0, o = 0, q = 0; p < n; p++, o += 4, q += 3) {
    const a = ao[o] * (1 / 255), sh = vs ? 1 - vs[p] : 1, kh = vk ? 1 - vk[p] : 1;
    out[o] = ENC[Math.min(4095, ((a * A[q] + kh * B[q] + sh * Bs[q]) * 4095) | 0)]; out[o + 1] = ENC[Math.min(4095, ((a * A[q + 1] + kh * B[q + 1] + sh * Bs[q + 1]) * 4095) | 0)]; out[o + 2] = ENC[Math.min(4095, ((a * A[q + 2] + kh * B[q + 2] + sh * Bs[q + 2]) * 4095) | 0)]; out[o + 3] = 255;
  }
}
// the vehicle's (and its stand's) sun shadow on the floor, on the composite's grid: its triangles projected along the sun onto
// y = 0 and filled (a stride over very big vehicles), blurred over 3 x 3 texels (the sun shadow map's PCF), x vehShadow.
// Classic's sun shadow map draws it; at Low the key casts none, so only the sun's patches lose light to it. Made again when
// the vehicle is built again or the hour changes (null: the sun is down, or no vehicle).
// Above Low (#642 Medium 2) the key spot casts too, as Classic's Medium key (a 512 shadow map, hangarEnv.js): the same
// fill with the triangles projected from the key's position (kp: a point light) onto the floor, into F.vk, blurred over
// 5 x 5 texels (a smaller, softer map than the sun's), x keyShadow; floorLight takes it from the key's pool (B). Stock
// Filament's shadow multiplier, what the flight's shadows use, receives only a directional light's map, so the key's
// shadow is this CPU fill, made when the vehicle or the hour changes (never a frame's work).
function vehicleShadow(H, s, F, kp = null) {
  const roots = [H.designGroup, H.stand].filter(Boolean); if (!roots.length || (kp ? !(kp.y > 1) : (!s || s.y <= 0.02))) return null;
  const m = kp ? (F.km ||= new Float32Array(LW * LH)) : (F.vm ||= new Float32Array(LW * LH)); m.fill(0);
  const sx = LW / (2 * HW), sz = LH / (2 * HD), X = [0, 0, 0], Y = [0, 0, 0], p = new THREE.Vector3(); let tris = 0, any = false;
  const meshes = []; for (const r of roots) { r.updateMatrixWorld(true); r.traverse((o) => { if (o.isMesh && !o.isBatchedMesh && !o.isInstancedMesh && o.geometry?.attributes.position && shown(o) && !o.material?.userData?.noShadow) { meshes.push(o); tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); }
  const stride = Math.max(1, Math.ceil(tris / 120000));
  for (const o of meshes) {
    const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count, mw = o.matrixWorld;
    for (let k = 0; k + 2 < n; k += 3 * stride) {
      for (let v = 0; v < 3; v++) {
        p.fromBufferAttribute(P, I ? I.getX(k + v) : k + v).applyMatrix4(mw);
        if (kp) { const t = kp.y / Math.max(0.05, kp.y - Math.max(0, p.y)); X[v] = (kp.x + (p.x - kp.x) * t + HW) * sx; Y[v] = (kp.z + (p.z - kp.z) * t + HD) * sz; } /* (from the key's position through the vertex to the floor) */
        else { const t = Math.max(0, p.y) / s.y; X[v] = (p.x - s.x * t + HW) * sx; Y[v] = (p.z - s.z * t + HD) * sz; }
      }
      const x0 = Math.max(0, Math.floor(Math.min(X[0], X[1], X[2]))), x1 = Math.min(LW - 1, Math.ceil(Math.max(X[0], X[1], X[2]))), y0 = Math.max(0, Math.floor(Math.min(Y[0], Y[1], Y[2]))), y1 = Math.min(LH - 1, Math.ceil(Math.max(Y[0], Y[1], Y[2])));
      if (x1 < x0 || y1 < y0) continue;
      const A2 = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (!(Math.abs(A2) > 1e-9)) continue;
      for (let y = y0; y <= y1; y++) { const py = y + 0.5; for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, e0 = ((X[1] - X[0]) * (py - Y[0]) - (Y[1] - Y[0]) * (px - X[0])) * A2, e1 = ((X[2] - X[1]) * (py - Y[1]) - (Y[2] - Y[1]) * (px - X[1])) * A2, e2 = ((X[0] - X[2]) * (py - Y[2]) - (Y[0] - Y[2]) * (px - X[2])) * A2;
        if (e0 >= 0 && e1 >= 0 && e2 >= 0) { m[y * LW + x] = 1; any = true; } } }
    }
  }
  if (!any) return null;
  const R = kp ? 2 : 1, out = kp ? (F.vk2 ||= new Float32Array(LW * LH)) : (F.vs2 ||= new Float32Array(LW * LH)), k = (kp ? HANGAR_LOOK.keyShadow : HANGAR_LOOK.vehShadow) / ((2 * R + 1) * (2 * R + 1));
  for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) {
    let sum = 0; for (let dy = -R; dy <= R; dy++) { const yy = Math.min(LH - 1, Math.max(0, y + dy)) * LW; for (let dx = -R; dx <= R; dx++) sum += m[yy + Math.min(LW - 1, Math.max(0, x + dx))]; }
    out[y * LW + x] = sum * k;
  }
  return out;
}
// the floor's composite: its paint (base colour + decal) x its light, at the decal's size (an sRGB canvas: the core
// decodes it); made again when the hour, a footprint (the vehicle's included), the light map or the tier changes
const vehIds = new WeakMap(); let vehN = 0;
const vehId = (o) => { if (!o) return 0; let k = vehIds.get(o); if (!k) vehIds.set(o, (k = ++vehN)); return k; };
function floorComposite(F, E, H) {
  const dec = E.floorU.tDecal.value?.image, ao = E.floorMat.aoMap?.image, lm = E.floorMat.lightMap?.image; if (!dec || !ao || !lm) return false;
  const hour = [E.hour, E.floorMat.lightMap.version, E.sun.visible, E.sun.intensity, JSON.stringify(HANGAR_LOOK), E.tier === 'low' ? 'low' : 'key'].join(), veh = H?.holding && F.veh ? F.veh : [vehId(H?.objs), vehId(H?.stand), H?.design?.parts.length].join(), key = [hour, E.floorMat.aoMap.version, E.floorU.tDecal.value.uuid, veh].join();
  if (F.key === key) return false;
  const t0 = performance.now();
  F.key = key;
  const grab = (img) => { const c = F.tmp ||= Object.assign(document.createElement('canvas'), { width: LW, height: LH }), g = c.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, LW, LH); g.drawImage(img, 0, 0, LW, LH); return g.getImageData(0, 0, LW, LH).data; };
  if (F.hour !== hour) { F.hour = hour; floorHour(E, grab(lm), F); F.veh = null; }
  if (F.veh !== veh) { F.veh = veh; const t1 = performance.now(); F.vs = H ? vehicleShadow(H, E.sun.visible ? E.sun.position.clone().normalize() : null, F) : null; F.vk = H && E.tier && E.tier !== 'low' ? vehicleShadow(H, null, F, E.key.position) : null; F.shadowMs = performance.now() - t1; } /* (#642 Medium 2: the key's shadow above Low) */
  const aoD = grab(ao), lc = F.lc ||= Object.assign(document.createElement('canvas'), { width: LW, height: LH }), lg = lc.getContext('2d'), id = (F.id ||= lg.createImageData(LW, LH));
  floorLight(F, aoD, id.data); lg.putImageData(id, 0, 0);
  const c = F.canvas ||= document.createElement('canvas'); if (c.width !== dec.width || c.height !== dec.height) { c.width = dec.width; c.height = dec.height; }
  const g = c.getContext('2d'), base = E.floorMat.color;
  g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgb(${Math.round(enc(base.r) * 255)},${Math.round(enc(base.g) * 255)},${Math.round(enc(base.b) * 255)})`; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(dec, 0, 0); /* (the decal over the concrete by its coverage, as patchFloor mixes it) */
  g.globalCompositeOperation = 'multiply'; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(lc, 0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over';
  if (!F.tex) { F.tex = new THREE.CanvasTexture(c); F.tex.flipY = false; F.tex.colorSpace = THREE.SRGBColorSpace; F.tex.anisotropy = 16; } else F.tex.needsUpdate = true;
  F.ms = performance.now() - t0; F.makes = (F.makes || 0) + 1;
  return true;
}
// the floor tile's mean (linear), divided out by the tint: the composite carries the floor's colour
function meanOf(t) {
  if (!t?.image || !(t.image.width > 0)) return null; if (t.userData.hgMean) return t.userData.hgMean;
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(t.image, 0, 0, 16, 16);
  const d = g.getImageData(0, 0, 16, 16).data, m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += lin(d[i + k] / 255) / 256;
  return (t.userData.hgMean = m);
}

// one merged batch, the floor, the sky or the hills: its material instance's values (sent when they change: kit.set)
function envParams(ctx, it) {
  const E = ctx.hangar.env, kit = ctx.kit, m = it.o.material, L = HANGAR_LOOK, key = E.key, hemi = E.hemi, sun = E.sun;
  const day = sun.visible ? Math.min(1, sun.intensity / 3.6) : 0, fk = 1 - (1 - L.fillNight) * (1 - day);
  if (it.kind === 'sky') {
    const U = E.skyU;
    kit.set(it.mi, [['kA', [U.zenith.value.r, U.zenith.value.g, U.zenith.value.b, 0]], ['kB', [U.horizon.value.r, U.horizon.value.g, U.horizon.value.b, 0]],
      ['sunC', [U.sunCol.value.r, U.sunCol.value.g, U.sunCol.value.b, U.night.value]], ['sunD', [U.sunDir.value.x, U.sunDir.value.y, U.sunDir.value.z, 0]]]);
    return;
  }
  const c = m.color || new THREE.Color(1, 1, 1), basic = !!m.isMeshBasicMaterial;
  let tint = [c.r, c.g, c.b, m.opacity ?? 1];
  if (it.kind === 'floor') { const mu = meanOf(m.map); tint = mu ? [1 / mu[0], 1 / mu[1], 1 / mu[2], 1] : [1, 1, 1, 1]; }
  const kd = key.target.position.clone().sub(key.position).normalize(), sd = sun.position.clone().normalize(), si = sun.visible ? sun.intensity : 0;
  let uvT = [1, 1, 0, 0]; const map = it.mapT; if (map) { if (map.matrixAutoUpdate) map.updateMatrix(); const e = map.matrix.elements; uvT = [e[0], e[4], e[6], e[7]]; }
  kit.set(it.mi, [['tint', tint], ['uvT', uvT], ['kA', [hemi.color.r * hemi.intensity, hemi.color.g * hemi.intensity, hemi.color.b * hemi.intensity, basic ? 1 : 0]],
    ['kB', [hemi.groundColor.r * hemi.intensity, hemi.groundColor.g * hemi.intensity, hemi.groundColor.b * hemi.intensity, basic ? 0 : m.metalness ?? 0]],
    ['env', [L.fill[0] * fk, L.fill[1] * fk, L.fill[2] * fk, L.floorGain]],
    ['keyP', [key.position.x, key.position.y, key.position.z, Math.cos(key.angle)]], ['keyD', [kd.x, kd.y, kd.z, m.fog === false ? 1 : 0]], ['keyC', [key.color.r * key.intensity, key.color.g * key.intensity, key.color.b * key.intensity, 0]],
    ['sunD', [sd.x, sd.y, sd.z, 0]], ['sunC', [sun.color.r * si, sun.color.g * si, sun.color.b * si, 0]]]);
}
// the texture a batch's instance reads: its colour map (relief baked in), the atlas, or white; bound when it changes
function envMaps(ctx, it) {
  const m = it.o.material, kit = ctx.kit, g = ctx.gfx;
  if (it.kind === 'sky') return;
  let t = m.map || null;
  if (t && it.kind === 'batch' && m.normalMap) t = reliefOf(t, m.normalMap);
  if (t !== it.mapT) { it.mapT = t; it.bound = false; }
  if (!it.bound) { if (t ? kit.bind(it.mi, 'map', t) : (g.setTexture(it.mi, 'map', ctx.white, SAMPLER.make()), true)) it.bound = !t || !!kit.texs.get(t); }
  if (it.kind === 'floor') {
    const F = ctx.floor; if (floorComposite(F, ctx.hangar.env, ctx.hangar)) F.bound = false;
    if (F.tex && !F.bound) F.bound = kit.bind(it.mi, 'lmap', F.tex);
    if (!F.tex) g.setTexture(it.mi, 'lmap', ctx.white, SAMPLER.make());
  } else if (!it.lmap) { g.setTexture(it.mi, 'lmap', ctx.white, SAMPLER.make()); it.lmap = true; }
}

const ENV_SKIP = new Set(['env_sunBake']);
function envItems(ctx) {
  const E = ctx.hangar.env, out = [], M = ctx.mats;
  E.root.updateMatrixWorld(true);
  for (const o of E.root.children) {
    if (ENV_SKIP.has(o.name) || o === E.shafts || o === E.dust || o === E.props || !o.isMesh) continue;
    const kind = o === E.floor ? 'floor' : o === E.sky ? 'sky' : o.material === E.hillsMat ? 'hills' : 'batch';
    const g = o.geometry, L = envLayout(g, { uv1: kind === 'floor' }), ix = indexOf(g);
    const mesh = ctx.mesh({ ...L, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(g) });
    const mat = kind === 'floor' ? M.floor : kind === 'sky' ? M.sky : kind === 'hills' ? M.blend : M.env, mi = ctx.instance(mat), m = o.material;
    const dbl = m.side === THREE.DoubleSide;
    ctx.gfx.setState(mi, { cull: dbl ? 'none' : m.side === THREE.BackSide ? 'front' : 'back', doubleSided: dbl, depthWrite: m.depthWrite !== false && kind !== 'hills' && kind !== 'sky', depthTest: true,
      polygonOffset: m.polygonOffset ? [m.polygonOffsetFactor, m.polygonOffsetUnits] : [0, 0] });
    const d = ctx.drawable({ mesh, mi, transform: o.matrixWorld.elements, culling: kind !== 'sky' && kind !== 'hills', ...(kind !== 'floor' ? { layers: BITS.world | REFLECTED } : {}) });
    if (kind === 'sky') ctx.gfx.drawOrder(d, ORDER.sky); /* (after everything opaque, depth tested: hangarEnv.js renderOrder 5) */
    if (kind === 'hills') ctx.gfx.drawOrder(d, ORDER.transparent, { blendOrder: 0, globalBlend: true }); /* (renderOrder -1: the first blended draw) */
    if (kind === 'sky') ctx.gfx.setTexture(mi, 'map', ctx.white, SAMPLER.make()), ctx.gfx.setTexture(mi, 'lmap', ctx.white, SAMPLER.make());
    out.push({ o, kind, mesh, mi, d, tris: ix.length / 3, vis: null, bound: kind === 'sky' });
  }
  return out;
}
// the props (hangarEnv.js instanceProps: one InstancedMesh per prop mesh): one instanced drawable each, inst_std_low
function propItems(ctx, P) {
  const out = []; P.updateMatrixWorld(true);
  for (const im of P.children) {
    if (!im.isInstancedMesh) continue;
    const g = im.geometry, L = stdLayout(g), ix = indexOf(g), m = im.material, blend = !!m.transparent;
    const mesh = ctx.mesh({ ...L, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', indices: ix, aabb: boxOf(g) });
    const mi = ctx.instance(blend ? ctx.mats.propBlend : ctx.mats.prop); stdParams(ctx.kit, mi, m, ctx.white);
    const I = new Inst(ctx, mesh, mi, { tris: ix.length / 3, ...(blend ? { order: ORDER.transparent, blendOrder: 2 } : {}), r: g.boundingSphere?.radius ?? 2 });
    const a = im.instanceMatrix.array; for (let i = 0; i < im.count; i++) I.add(a, i * 16); I.send();
    out.push({ o: im, I, tris: (ix.length / 3) * im.count });
  }
  return out;
}

registerLayer({
  id: ENV, views: ['hangar'], order: ORDER.world, bits: BITS.world,
  async create(ctx) {
    if (!ctx.hangar) throw new Error('no hangar');
    ctx.kit = kitFor(ctx).acquire(); ctx.white = whiteOf(ctx); ctx.floor = {};
    const [env, floor, blend, sky, prop, propBlend] = await Promise.all(['hangar_low', 'hangar_low_floor', 'hangar_low_blend', 'hangar_sky_low', 'inst_std_low', 'inst_std_low_blend'].map((n) => ctx.material(n)));
    ctx.mats = { env, floor, blend, sky, prop, propBlend };
    ctx.items = envItems(ctx); ctx.props = null; ctx.propSrc = null;
  },
  update(ctx) {
    const E = ctx.hangar.env, g = ctx.gfx, t0 = performance.now();
    if (E.props !== ctx.propSrc) { /* (the props arrive after the building, and again at a higher tier) */
      for (const p of ctx.props || []) { g.destroyInstances(p.I.ins); g.destroyDrawable(p.I.d); g.destroyInstance(p.I.mi); g.destroyMesh(p.I.mesh); for (const [l, id] of [[ctx.own.instances, p.I.ins], [ctx.own.drawable, p.I.d], [ctx.own.mi, p.I.mi], [ctx.own.mesh, p.I.mesh]]) { const k = l.indexOf(id); if (k >= 0) l.splice(k, 1); } }
      ctx.propSrc = E.props; ctx.props = E.props ? propItems(ctx, E.props) : null;
    }
    /* (the materials' values and maps change only with the hour, a texture set arriving, the tier, a footprint: looked at
       again only then; the visibility sent when it changes) */
    const H = ctx.hangar, fm = E.floorMat, sig = [E.hour, E.loading, E.tier, E.texSet, fm.aoMap?.version, fm.lightMap?.version, E.floorU.tDecal.value?.uuid, ctx.props?.length, ctx.on, H.holding ? 'held' : vehId(H.objs) + ',' + vehId(H.stand)].join(); /* (the vehicle: its sun shadow on the floor, not while a part is held) */
    const ds = [], vis = [], all = sig !== ctx.sig || ctx.items.some((it) => !it.bound); ctx.sig = sig;
    for (const it of ctx.items) { if (all) { envMaps(ctx, it); envParams(ctx, it); } const v = ctx.on && shown(it.o); if (v !== it.vis) { it.vis = v; ds.push(it.d); vis.push(v); } }
    for (const p of ctx.props || []) { if (all) stdParams(ctx.kit, p.I.mi, p.o.material, ctx.white); const v = ctx.on && shown(p.o); if (v !== p.vis) { p.vis = v; ds.push(p.I.d); vis.push(v); } }
    if (ds.length) g.visibility(ds, vis);
    ctx.ms = (ctx.ms || 0) + performance.now() - t0; ctx.frames = (ctx.frames || 0) + 1;
  },
  dispose(ctx) { ctx.kit?.release(); },
});

// ---------------- the vehicle and its stand ----------------
// the key spot's fall-off over the vehicle (#642 H1): the vehicle's programs take the key as a directional sun with its
// irradiance at the vehicle's centre (hangarGlobals); Classic's spot gives a big vehicle's outer parts much less (the Jumbo's
// engines a third). Baked into the vertex colour when the vehicle's records are made: no cost in its programs
function keyFalloff(H) {
  const L = HANGAR_LOOK; if (!(L.keyFall > 0)) return null;
  const key = H.env.key, kp = key.position, kd = key.target.position.clone().sub(kp).normalize(), outer = Math.cos(key.angle), inner = Math.cos(key.angle * (1 - key.penumbra)), R = L.keyRest;
  const at = (x, y, z) => { const lx = kp.x - x, ly = kp.y - y, lz = kp.z - z, d2 = Math.max(lx * lx + ly * ly + lz * lz, 0.01), id = 1 / Math.sqrt(d2);
    const t = Math.min(1, Math.max(0, (-(lx * kd.x + ly * kd.y + lz * kd.z) * id - outer) / Math.max(1e-6, inner - outer))); return (key.intensity * t * t * (3 - 2 * t)) / d2; };
  const c = H.sphere.center, k0 = at(c.x, c.y, c.z) * L.keyAsSun + R;
  return (x, y, z) => Math.min(1.5, (at(x, y, z) * L.keyAsSun + R) / k0);
}
registerLayer({
  id: VEHICLE, views: ['hangar'], order: ORDER.world, bits: BITS.world | REFLECTED,
  async create(ctx) { if (!ctx.hangar) throw new Error('no hangar'); await vehSetup(ctx, true, false); ctx.ac = { root: ctx.hangar.designGroup, batch: null }; },
  update(ctx, { camera }) {
    const t0 = performance.now(), V = ctx.veh, H = ctx.hangar;
    ctx.ac.root = H.designGroup; ctx.ac.batch = H.batch || null;
    const opt = (ctx.opt ||= { on: true, sig: null }); opt.sig = H.objs || null; /* (what the hangar built last: its meshes looked for again when it changes) */
    opt.light = keyFalloff(H); /* (read when the records are made: a rebuild) */
    drawVehicle(ctx, ctx.ac, camera, opt);
    V.ms += performance.now() - t0; V.frames++;
  },
});
registerLayer({
  id: STAND, views: ['hangar'], order: ORDER.world, bits: BITS.world | REFLECTED,
  async create(ctx) { if (!ctx.hangar) throw new Error('no hangar'); await vehSetup(ctx, true, false); ctx.ac = null; },
  update(ctx, { camera }) {
    const st = ctx.hangar.stand || null;
    if (ctx.ac?.root !== st) ctx.ac = st ? { root: st, batch: null } : null; /* (a new stand: a new vehicle to the vehicle layer's code, so the old one's records go) */
    if (ctx.ac) drawVehicle(ctx, ctx.ac, camera, (ctx.opt ||= { on: true, sig: null }));
    else if (ctx.veh.built) drawVehicle(ctx, { root: null, batch: null }, camera, { on: true });
  },
});

// ---------------- hangar.overlay: the balance markers, the thrust arrow, the selection box, the placing ghost ----------------
// one drawable per three mesh or line (hangar_flat_low: the material's colour and opacity), posed by its matrixWorld every
// drawn frame; the selection box's positions sent again when BoxHelper rewrites them. Markers and arrow draw over everything
// (depthTest off: the overlay channel, by their renderOrder), the box and the ghost depth tested among the blended draws.
function flatItem(ctx, o) {
  const g = o.geometry, P = g.attributes.position, n = P.count, lines = o.isLineSegments || o.isLine;
  const ix = lines && o.isLine && !o.isLineSegments ? Uint16Array.from({ length: Math.max(0, n - 1) * 2 }, (_, i) => (i >> 1) + (i & 1)) : indexOf(g);
  const pos = Float32Array.from({ length: n * 3 }, (_, i) => P.getComponent((i / 3) | 0, i % 3));
  const mesh = ctx.mesh({ vertexCount: n, indexCount: ix.length, indexType: ix instanceof Uint32Array ? 'u32' : 'u16', primitive: lines ? 'lines' : 'triangles', indices: ix,
    attributes: [{ slot: 'position', type: 'f32x3', buffer: 0, offset: 0, stride: 12 }], buffers: [pos], aabb: { center: [0, 0, 0], half: [1e4, 1e4, 1e4] } });
  const mi = ctx.instance(ctx.mat), m = o.material, top = m.depthTest === false;
  ctx.gfx.setState(mi, { cull: 'none', doubleSided: true, depthWrite: false, depthTest: !top });
  const d = ctx.drawable({ mesh, mi, transform: o.matrixWorld.elements, culling: false });
  ctx.gfx.drawOrder(d, top ? ORDER.overlay : ORDER.transparent, { blendOrder: top ? Math.min(30, o.renderOrder | 0) : 3, globalBlend: true });
  return { o, mesh, mi, d, ver: P.version, n, sent: null, vis: null };
}
const OV_GROUPS = (H) => [H.markers, H.selBox, H.ghost].filter(Boolean);
registerLayer({
  id: OVERLAY, views: ['hangar'], order: ORDER.transparent, bits: BITS.world,
  async create(ctx) { if (!ctx.hangar) throw new Error('no hangar'); ctx.mat = await ctx.material('hangar_flat_low'); ctx.items = new Map(); },
  update(ctx) {
    const H = ctx.hangar, g = ctx.gfx, want = new Set();
    for (const root of OV_GROUPS(H)) root.traverse((o) => { if ((o.isMesh || o.isLine) && o.geometry?.attributes.position?.count && o.geometry.index?.count !== 0 && !Array.isArray(o.material)) want.add(o); });
    for (const [o, it] of ctx.items) if (!want.has(o) || o.geometry.attributes.position.count !== it.n) {
      g.destroyDrawable(it.d); g.destroyInstance(it.mi); g.destroyMesh(it.mesh); ctx.items.delete(o);
      for (const [l, id] of [[ctx.own.drawable, it.d], [ctx.own.mi, it.mi], [ctx.own.mesh, it.mesh]]) { const k = l.indexOf(id); if (k >= 0) l.splice(k, 1); }
    }
    const ds = [], vis = [], M = [];
    for (const o of want) {
      let it = ctx.items.get(o); if (!it) ctx.items.set(o, (it = flatItem(ctx, o)));
      const P = o.geometry.attributes.position; if (P.version !== it.ver) { it.ver = P.version; g.meshData(it.mesh, 0, Float32Array.from({ length: it.n * 3 }, (_, i) => P.getComponent((i / 3) | 0, i % 3))); }
      const m = o.material, c = m.color || new THREE.Color(1, 1, 1), v = [c.r, c.g, c.b, m.transparent ? m.opacity ?? 1 : 1];
      if (!it.sent || it.sent.some((x, i) => x !== v[i])) { g.setParam(it.mi, 'tint', 'float4', v); it.sent = v; }
      ds.push(it.d); vis.push(ctx.on && shown(o) && m.visible !== false); M.push(o.matrixWorld.elements);
    }
    if (ds.length) {
      const m16 = new Float32Array(16 * ds.length); M.forEach((e, i) => m16.set(e, i * 16));
      g.xformList(ds, m16); g.visibility(ds, vis);
    }
  },
});

// what the hangar's layers hold and cost (tools: tools/gfx/hangar_shots.py, the hangar job)
export function hangarStats(layers) {
  const L = (id) => layers?.live?.get(id), env = L(ENV)?.ctx, veh = L(VEHICLE)?.ctx?.veh, b = veh?.built;
  return {
    env: env && { drawables: (env.items?.length || 0) + (env.props?.length || 0), tris: (env.items || []).reduce((s, it) => s + it.tris, 0) + (env.props || []).reduce((s, p) => s + p.tris, 0), floorMs: env.floor?.ms, floorMakes: env.floor?.makes, shadowMs: env.floor?.shadowMs, msPerFrame: env.frames ? env.ms / env.frames : 0 },
    vehicle: veh && { builds: veh.builds, uploads: veh.uploads, bytes: veh.bytes, frames: veh.frames, msPerFrame: veh.frames ? veh.ms / veh.frames : 0, batches: b?.items.length, solo: b?.solo.size, tris: b?.tris, parts: b?.rows },
    overlay: L(OVERLAY)?.ctx?.items?.size ?? 0,
    report: layers?.report(),
  };
}
