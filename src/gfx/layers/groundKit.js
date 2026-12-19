// Shared by the ground layers' draw sides (#642 P1: terrain.js, tiles.js, ...): what they hand the core besides vertex
// arrays. One kit per flight (kitFor), shared by the layers of that flight.
//   textures   the build side's maps (the bakes' RGBA arrays, the satellite imagery's bitmaps, the city's cover map) are
//              three Texture objects that game code fills and marks (needsUpdate): their data, never three's GPU copy.
//              tex(t) gives the core texture for one, uploaded once and again whenever its version moves (the terrain
//              shadow re-traced, the imagery repainted), with three's sampler settings (sampler(t))
//   tables     gTables (tubeA / tubeB from shaders.js TUBES, rockBand from the World's detail uniforms) and layBits (the
//              layout's window of drawn chunks, Layout.U), the data textures the terrain and street materials read:
//              written when their contents change, shared by every material instance
//   params     set(mi, list): the material parameters from the game's uniform values, sent only when they change
//              (per-frame records are absolute state; an unchanged value is not sent again)
// The uniform values are read from the same objects Classic's programs take theirs from (a material's userData.U,
// shaders.js TUBES, Layout.U), so both modes see the same values each frame. gfx/test/materials/bind.js is the same
// mapping for S1's test page.
import * as THREE from 'three';
import { SAMPLER } from '../gfx.js';
import { TUBES } from '../../shaders.js';
import { LOW_ANISO } from '../../aniso.js';

const KITS = new WeakMap();
export function kitFor(ctx) {
  const key = ctx.flight || ctx.scene; let k = KITS.get(key);
  if (!k || k.gfx !== ctx.gfx || k.dead) { k = new Kit(ctx.gfx, ctx.flight?.world); KITS.set(key, k); }
  return k;
}

const MIN = { [THREE.NearestFilter]: 'nearest', [THREE.LinearFilter]: 'linear', [THREE.NearestMipmapNearestFilter]: 'nearestMipNearest', [THREE.LinearMipmapNearestFilter]: 'linearMipNearest',
  [THREE.NearestMipmapLinearFilter]: 'nearestMipLinear', [THREE.LinearMipmapLinearFilter]: 'linearMipLinear' };
const WRAP = { [THREE.ClampToEdgeWrapping]: 'clamp', [THREE.RepeatWrapping]: 'repeat', [THREE.MirroredRepeatWrapping]: 'mirror' };
const mipped = (t) => t.generateMipmaps !== false && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter;
// three's sampler of a texture as the core's sampler bits
export const samplerOf = (t, cap = 16) => SAMPLER.make({ min: mipped(t) ? MIN[t.minFilter] : (MIN[t.minFilter] === 'nearest' ? 'nearest' : 'linear'), mag: t.magFilter === THREE.NearestFilter ? 'nearest' : 'linear',
  wrapS: WRAP[t.wrapS] || 'clamp', wrapT: WRAP[t.wrapT] || 'clamp', anisotropy: Math.min(cap, t.anisotropy || 1) });
// a value of a three uniform as the floats of a parameter of n floats
export function vals(v, n) {
  if (typeof v === 'number' || typeof v === 'boolean') return n === 1 ? [+v] : [+v, 0, 0, 0].slice(0, n);
  if (v?.isColor) return [v.r, v.g, v.b, 0].slice(0, n);
  if (v?.isVector2) return [v.x, v.y, 0, 0].slice(0, n);
  if (v?.isVector3) return [v.x, v.y, v.z, 0].slice(0, n);
  if (v?.isVector4) return [v.x, v.y, v.z, v.w].slice(0, n);
  if (Array.isArray(v) || ArrayBuffer.isView(v)) return Array.from(v).slice(0, n);
  return new Array(n).fill(0);
}
const TYPE = { 1: 'float', 2: 'float2', 3: 'float3', 4: 'float4' };

class Kit {
  constructor(gfx, world) {
    /* (the anisotropy cap: Low's aniso.js LOW_ANISO, as main.js caps three's (setAnisoCap); else the GPU's) */
    this.aniso = Math.min(world?.qName === 'low' ? LOW_ANISO : 16, gfx.caps?.maxAnisotropy || 16);
    this.gfx = gfx; this.w = world; this.texs = new Map(); /* three texture -> { id, version, w, h } */ this.users = 0; this.dead = false;
    this.sent = new Map(); /* mi -> Map(param -> key of the values last sent) */
    this.uploads = { n: 0, bytes: 0 }; /* (mesh and texture uploads, for the flight's figures: tools read and reset it) */
    this.gT = null; this.gTd = new Float32Array(24 * 3 * 4); this.gTkey = '';
    this.lB = null; this.lBd = new Float32Array(8 * 4); this.lBkey = '';
  }
  acquire() { this.users++; return this; }
  // the last layer of the flight gone: its textures destroyed after the layers' material instances (users first,
  // INTERFACE.md section 3; Layers.release destroys an instance after the layer's dispose, so the destroys wait a task)
  release() {
    if (--this.users > 0) return; this.dead = true;
    const ids = [...this.texs.values()].map((r) => r.id).concat([this.gT, this.lB].filter(Boolean));
    this.texs.clear(); this.sent.clear();
    Promise.resolve().then(() => { for (const id of ids) try { this.gfx.destroyTexture(id); } catch { /* (the core already gone) */ } });
  }
  note(bytes) { this.uploads.n++; this.uploads.bytes += bytes; }

  // ---- textures ----
  // the core texture of a three texture, uploaded now if it is new or its version moved (null: no image yet)
  tex(t) {
    if (!t) return null; let r = this.texs.get(t); const img = t.image;
    if (!img || (img.data === undefined && !(img.width > 0))) return r?.id ?? null; /* (an image still loading) */
    const w = img.width, h = img.height;
    if (r && r.version === t.version) return r.id;
    const g = this.gfx, data = img.data, levels = mipped(t) ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1;
    let fmt = 'rgba8';
    if (data !== undefined) {
      if (t.format === THREE.RedFormat && t.type === THREE.UnsignedByteType) fmt = 'r8';
      else if (t.format === THREE.RedFormat && t.type === THREE.HalfFloatType) fmt = 'r16f';
      else if (t.format === THREE.RGBAFormat && t.type === THREE.UnsignedByteType) fmt = t.colorSpace === THREE.SRGBColorSpace ? 'srgba8' : 'rgba8';
      else throw new Error(`groundKit: texture format ${t.format}/${t.type} not mapped`);
    } else fmt = t.colorSpace === THREE.SRGBColorSpace ? 'srgba8' : 'rgba8';
    if (!r || r.w !== w || r.h !== h || r.fmt !== fmt) {
      if (r) { const old = r.id; Promise.resolve().then(() => g.destroyTexture(old)); } /* (a size change: a new texture; the old one once nothing binds it) */
      r = { id: g.createTexture({ width: w, height: h, format: fmt, levels, webUpload: data === undefined }), w, h, fmt, version: -1, levels };
      this.texs.set(t, r);
    }
    if (data !== undefined) { g.textureData(r.id, t.flipY && h > 1 ? flipRows(data, w, h, fmt) : data, { width: w, height: h }); this.note(data.byteLength); }
    else {
      g.flush(); /* (the texture exists in the core before its GL name is asked for: the upload goes straight into it) */
      g.uploadImage(r.id, t.flipY ? flipped(img) : img); this.note(w * h * 4);
    }
    if (r.levels > 1) g.generateMipmaps(r.id);
    r.version = t.version; return r.id;
  }
  // bind a three texture to a sampler of a material instance (again only if the core texture changed)
  bind(mi, name, t) {
    if (t?.coreId) { /* (a core texture a draw side made itself from the build side's arrays: World.dataTex's sampler) */
      const m = this.sentOf(mi), key = 't' + t.coreId; if (m.get(name) === key) return true;
      this.gfx.setTexture(mi, name, t.coreId, SAMPLER.make({ min: 'linearMipLinear', mag: 'linear', anisotropy: Math.min(8, this.aniso) })); m.set(name, key); return true;
    }
    const id = this.tex(t); if (!id) return false;
    const key = 't' + id, m = this.sentOf(mi); if (m.get(name) === key) return true;
    this.gfx.setTexture(mi, name, id, samplerOf(t, this.aniso)); m.set(name, key); return true;
  }
  sentOf(mi) { let m = this.sent.get(mi); if (!m) this.sent.set(mi, (m = new Map())); return m; }
  forget(mi) { this.sent.delete(mi); }

  // ---- parameters ----
  // list: [[name, floats]] (1-4 floats: float .. float4); sent where they differ from what this instance has
  set(mi, list) {
    const m = this.sentOf(mi), g = this.gfx;
    for (const [name, v] of list) { const key = v.join(','); if (m.get(name) === key) continue; g.setParam(mi, name, TYPE[v.length], v); m.set(name, key); }
  }

  // ---- data tables ----
  // gTables (24 x 3 RGBA32F): row 0 tubeA[0..23], row 1 tubeB[0..23], row 2 rockBand[0..9] (terrain_low.mat)
  gTables(U) {
    const d = this.gTd, put = (row, arr) => { for (let i = 0; i < 24; i++) { const v = arr?.[i]; d.set(v ? [v.x, v.y, v.z, v.w] : [0, 0, 0, 0], (row * 24 + i) * 4); } };
    put(0, TUBES.tubeA.value); put(1, TUBES.tubeB.value); put(2, U?.rockBand?.value);
    const key = d.join(',');
    if (!this.gT) this.gT = this.gfx.createTexture({ width: 24, height: 3, format: 'rgba32f' });
    if (key !== this.gTkey) { this.gfx.textureData(this.gT, d, { width: 24, height: 3 }); this.gTkey = key; }
    return this.gT;
  }
  // layBits (8 x 1 RGBA32F): the layout window's 16 words as 16-bit halves (layout_cut.glsl); no layout: all clear
  layBits() {
    const B = this.w?.layout?.U?.layBits?.value, d = this.lBd;
    for (let w = 0; w < 16; w++) { const x = B ? B[w] >>> 0 : 0; d[2 * w] = x & 0xffff; d[2 * w + 1] = x >>> 16; }
    const key = d.join(',');
    if (!this.lB) this.lB = this.gfx.createTexture({ width: 8, height: 1, format: 'rgba32f' });
    if (key !== this.lBkey) { this.gfx.textureData(this.lB, d, { width: 8, height: 1 }); this.lBkey = key; }
    return this.lB;
  }
  // the tables bound to an instance that reads them
  bindTables(mi, U) {
    const m = this.sentOf(mi), g = this.gfx, near = SAMPLER.make({ min: 'nearest', mag: 'nearest' });
    const gt = this.gTables(U), lb = this.layBits();
    if (m.get('gTables') !== 't' + gt) { g.setTexture(mi, 'gTables', gt, near); m.set('gTables', 't' + gt); }
    if (m.get('layBits') !== 't' + lb) { g.setTexture(mi, 'layBits', lb, near); m.set('layBits', 't' + lb); }
  }
  layWin() { const v = this.w?.layout?.U?.layWin?.value; return v ? [v.x, v.y, v.z, v.w] : [0, 0, 1, 0]; }
}

// rows reversed (three's flipY for a data texture)
function flipRows(data, w, h, fmt) {
  const bpp = { r8: 1, r16f: 2, rgba8: 4, srgba8: 4 }[fmt] / (data.BYTES_PER_ELEMENT || 1), row = w * bpp, out = new data.constructor(data.length);
  for (let y = 0; y < h; y++) out.set(data.subarray((h - 1 - y) * row, (h - y) * row), y * row);
  return out;
}
function flipped(img) { const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d'); x.translate(0, img.height); x.scale(1, -1); x.drawImage(img, 0, 0); return c; }

// ---- the terrain material family (gfx/materials/terrain_low.mat) ----
const GROUND = [['satSun', 3], ['satCliff', 4], ['satWB', 4], ['satHiR', 4], ['rockK', 4], ['rockSun', 4], ['rockRim', 4], ['rockCliff', 4], ['rockOpt', 4], ['rockShd', 4], ['rockLit', 4], ['rockVeg', 4], ['rockFace', 4]];
const v = (U, k, n) => vals(U[k]?.value, n);
// the ground_real parameters (params/ground_real.params) from a material's uniforms
export const groundParams = (U) => [...GROUND.map(([k, n]) => [k, v(U, k, n)]), ['sat', [U.satGain?.value ?? 1, U.satDeshade?.value ?? 0, U.satDetail?.value ?? 0, 0]]];
// every parameter and sampler of terrain_low for a three terrain material (shaders.js terrainMaterial: its userData.U;
// its emissive), the shared TUBES and the layout window. Samplers: ok false if an image is not in yet (draw nothing).
export function terrainParams(kit, mi, mat) {
  const U = mat.userData.U;
  kit.set(mi, [
    ['emissive', vals(mat.emissive || new THREE.Color(0, 0, 0), 3)],
    ['tTile', [...vals(U.tOrig.value, 2), U.tSpan.value, U.shadowOn.value]],
    ['sTile', [...vals(U.sOrig.value, 2), U.sSpan.value, TUBES.tubeN.value]],
    ['skipRect', vals(U.skipRect.value, 4)], ['tubeBox', vals(TUBES.tubeBox.value, 4)], ['tubeY', vals(TUBES.tubeY.value, 2)],
    ['satFarR', v(U, 'satFarR', 4)], ['coverR', vals(U.coverR.value, 3)], ['layWin', kit.layWin()],
    ...groundParams(U),
  ]);
  kit.bindTables(mi, U);
  let ok = true;
  for (const [s, k] of [['albedoTex', 'albedoTex'], ['normTex', 'normTex'], ['shadowTex', 'shadowTex'], ['satFar', 'satFar'], ['coverTex', 'coverTex'], ['satHi', 'satHi']]) ok = kit.bind(mi, s, U[k]?.value) && ok;
  return ok;
}
