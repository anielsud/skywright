// Which materials can share one draw call, and the shared material and geometry fields that let them (#434).
//
// Two materials draw the same pixels when everything about them is equal and their shader hooks hold no state of their
// own. Equal but for their colour, they can be one material with the colour per vertex (three's vertexColors); equal but
// for a relief kind (bubbleCockpit.js: one program, the kind picked by a uniform), one material with the kind, roughness
// and metalness per vertex. A hook is known to be stateless when:
//   - it is three's shared prototype hook (shaders.js: the height-fog uniforms), or
//   - it is tagged parkSafe (skinCompile, the canopy's, the decals': no state but the material itself), or
//   - it wraps another material's (sonic.js heat copies, cabinLight.js cabin variants, registered in WRAPS) with state
//     shared by everything it is merged with (one plane's heat uniforms, the global cabin uniforms), and what it wraps is
//     stateless too.
// Anything else (a livery skin's hook holds its design's livery tables) is only ever shared by the very same material.
import * as THREE from 'three';

// bubbleCockpit.js relief(): each relief material's kind (its uRelK)
export const RELIEF_K = new WeakMap();
// a material whose hook wraps another's: material -> { inner, tag } (sonic.js heatMaterial, cabinLight.js cabinMaterial)
export const WRAPS = new WeakMap();
// liveries.js liveryMaterial: material -> { L: its design's compiled livery (shared by all its parts), base, mask: the
// part's layer bits }. Liveries of one design differ only in that mask, which can go per vertex (#474)
export const LIVERY = new WeakMap();
// sharedMaterial's results: material -> { src, mode }. Two of them made from equal materials draw alike (their
// per-vertex fields already in their geometries), so they can share a draw again: a cockpit's merged interior pieces
// (interiorDraws.js) batched with each other by acBatch.js (#474)
export const SHARED = new WeakMap();
// liveDisplays.js liveMaterial: a copy of a material whose only change is that vertex colours tint it (colour and glow)
// -> the material it copies. Its base's meshes, given white vertex colours, draw alike with it (acBatch.js, #474)
export const TINTED = new WeakMap();

const fnId = new WeakMap(); let fnN = 0;
const idOf = (f) => { if (!fnId.has(f)) fnId.set(f, ++fnN); return fnId.get(f); };
export const innermost = (m) => { while (WRAPS.has(m)) m = WRAPS.get(m).inner; return m; };
// How a material's hook chain can be shared: 'proto', 'safe:<tag>', 'relief', a wrapper's tag over its inner's key, or
// 'fn<id>' (only by the same hook function, i.e. in practice the same material).
export function hookKey(m) {
  const w = WRAPS.get(m); if (w) return w.tag + '>' + hookKey(w.inner);
  const lv = LIVERY.get(m); if (lv) return 'livery' + idOf(lv.L) + '>' + hookKey(lv.base);
  const sh = SHARED.get(m); if (sh) return 'pv-' + sh.mode + '>' + hookKey(sh.src);
  const h = m.onBeforeCompile;
  if (h === THREE.Material.prototype.onBeforeCompile) return 'proto'; // (read now: shaders.js replaces it after this module loads)
  if (RELIEF_K.has(m)) return 'relief';
  if (h?.parkSafe) return 'safe:' + h.parkSafe;
  return 'fn' + idOf(h) + ':' + (m.customProgramCacheKey?.() ?? '');
}
const val = (v) => (v == null || typeof v !== 'object' ? v : v.isTexture ? 'tex:' + v.uuid : v.isColor ? v.getHex() : v.toArray ? v.toArray() : JSON.stringify(v));
// everything about a material but its name and the fields in skip (those that move into the vertices): equal keys, equal pixels
export function matKey(m, skip) {
  const sh = SHARED.get(m); if (sh) skip = new Set([...skip, ...PER_VERTEX[sh.mode]]); // (what its vertices hold: not its own)
  const out = [m.type, hookKey(m), JSON.stringify(m.userData)];
  for (const k of Object.keys(m).sort()) {
    if (k === 'uuid' || k === 'id' || k === 'name' || k === 'version' || k === 'userData' || k === '_listeners' || skip.has(k) || typeof m[k] === 'function') continue;
    out.push(k + '=' + val(m[k]));
  }
  return out.join('|');
}
export const PER_VERTEX = { none: new Set(), color: new Set(['color']), pbr: new Set(['color', 'roughness', 'metalness']), relief: new Set(['color', 'roughness', 'metalness']), livery: new Set() };
// what can move into the vertices for this material: 'relief' (colour, roughness, metalness, kind), 'pbr' (colour,
// roughness, metalness), 'livery' (a livery's layer mask), 'color' or 'none'
export function modeOf(m) {
  if (SHARED.has(m)) return 'none'; // (its fields are per vertex already: equal keys share its material as it is)
  const segs = hookKey(m).split('>'), last = segs[segs.length - 1];
  const safe = (s) => s === 'proto' || s === 'heat' || s === 'cabin' || s === 'cabin-lamp' || s.startsWith('safe:');
  const liv = segs.findIndex((s) => s.startsWith('livery'));
  if (liv >= 0) return segs.every((s, i) => i === liv || safe(s)) ? 'livery' : 'none';
  if (!segs.slice(0, -1).every(safe)) return 'none';
  if (last === 'relief') return 'relief';
  if (!safe(last) || !m.color || m.vertexColors) return 'none';
  const real = (t) => t && !t.userData?.neutral; // (acBatch.js unifyMaps' neutral 1x1 textures: they read 1, as no map)
  return m.isMeshStandardMaterial && !real(m.roughnessMap) && !real(m.metalnessMap) ? 'pbr' : 'color'; // (pbr: roughness and metalness per vertex too, where no map reads them)
  return 'none';
}
// a small drawn image's texels (RGBA bytes, rows top-down), read back once a version; or null
const _texels = new WeakMap();
export function drawnTexels(t) {
  const im = t.image, k = _texels.get(im); if (k?.v === t.version) return k.d; if (typeof document === 'undefined') return null;
  try { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height).data; _texels.set(im, { v: t.version, d }); return d; } catch (e) { return null; }
}
export const attrSig = (g) => Object.keys(g.attributes).sort().map((k) => { const a = g.attributes[k]; return k + a.itemSize + a.array.constructor.name; }).join(',') + (g.index ? '|i' : '|-');

// One material for a group that differs only in its per-vertex fields: the first one's copy with those moved into the
// vertices (color: vertexColors; relief: its kind, roughness and metalness, read from attributes by its shader).
export function sharedMaterial(src, mode) {
  const m = src.clone(); m.name = (src.name || src.type) + ' (merged)';
  m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey; // (clone doesn't copy them)
  if (mode === 'livery') { // (the layer mask from a vertex attribute instead of the livery hook's uniform: patched after the whole chain ran)
    const hook = src.onBeforeCompile, key = src.customProgramCacheKey();
    m.onBeforeCompile = function (sh, r) {
      hook.call(this, sh, r);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float livMaskA; varying highp float vLivMask;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLivMask = livMaskA;');
      sh.fragmentShader = sh.fragmentShader.replace('uniform int livMask;', 'varying highp float vLivMask;\n#define livMask int(vLivMask + 0.5)\n');
    };
    m.customProgramCacheKey = () => key + '|livmask-pv';
    SHARED.set(m, { src, mode }); return m;
  }
  m.color.set(0xffffff); m.vertexColors = true;
  if (mode === 'relief' || mode === 'pbr') {
    const hook = src.onBeforeCompile, key = src.customProgramCacheKey(), relief = mode === 'relief';
    m.onBeforeCompile = function (sh, r) {
      hook.call(this, sh, r);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 pvRM; varying vec2 vPvRM;' + (relief ? ' attribute float relK; varying float vRelK;' : ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPvRM = pvRM;' + (relief ? ' vRelK = relK;' : ''));
      /* (not #define roughness: that renames three's material.roughness too, and the program fails to link. These
         materials have no roughness or metalness maps, so those two chunks are just the uniform read) */
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPvRM;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPvRM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPvRM.y;');
      if (relief) sh.fragmentShader = sh.fragmentShader.replace('uniform float uRelK;', 'varying float vRelK;\n#define uRelK vRelK');
    };
    m.customProgramCacheKey = () => key + '|' + mode + '-pv';
  }
  SHARED.set(m, { src, mode }); return m;
}
// a geometry's attributes as they are (shared, not copied), plus its material's per-vertex fields
export function withFields(g, mat, mode) {
  if (mode === 'none') return g;
  const out = new THREE.BufferGeometry(), n = g.attributes.position.count;
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a);
  if (g.index) out.setIndex(g.index);
  const fill = (size, vals) => { const a = new Float32Array(n * size); if (n) a.set(vals); for (let k = size; k < a.length; k *= 2) a.copyWithin(k, 0, k); return new THREE.BufferAttribute(a, size); };
  if (mode === 'livery') { out.setAttribute('livMaskA', fill(1, [LIVERY.get(innermost(mat)).mask])); return out; }
  out.setAttribute('color', fill(3, [mat.color.r, mat.color.g, mat.color.b])); // (linear, as three reads vertex colours)
  if (mode === 'relief' || mode === 'pbr') out.setAttribute('pvRM', fill(2, [mat.roughness, mat.metalness]));
  if (mode === 'relief') out.setAttribute('relK', fill(1, [RELIEF_K.get(innermost(mat))]));
  return out;
}
