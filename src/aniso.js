// Anisotropic filtering cap (#480). Ground, roads and facades are seen at a slant from the air, where 8x anisotropic
// filtering takes up to 8 trilinear lookups per texture read; on a tablet's GPU the ground is texture-bound (5 reads a
// pixel). At Low the renderer's limit is LOW_ANISO: three clamps every texture's anisotropy to getMaxAnisotropy() when it
// uploads it, and textures already on the GPU are set again here (sceneTextures). Far ground a little blurrier at a slant.
export const LOW_ANISO = 2;
let hw = null; // (the GPU's own limit)
const limit = { max: null };
export function anisoMax() { return limit.max; }
// cap: the limit (0: the GPU's own); scene: a scene (or a list of them) whose textures are set again now (else only those
// uploaded from now on)
export function setAnisoCap(renderer, cap, scene = null) {
  const c = renderer.capabilities; if (hw === null) hw = c.getMaxAnisotropy();
  const max = cap ? Math.min(cap, hw) : hw; if (limit.max === max) return; limit.max = max;
  c.getMaxAnisotropy = () => limit.max;
  for (const sc of [].concat(scene)) if (sc) applyAniso(renderer, sceneTextures(sc), max);
}
export const hwAniso = () => hw;
// every texture the scene's materials hold (their maps and uniforms)
export function sceneTextures(scene) {
  const T = new Set(), mats = new Set();
  scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) mats.add(m); });
  const take = (v) => { if (v?.isTexture) T.add(v); };
  for (const m of mats) { for (const k of Object.keys(m)) take(m[k]); for (const U of [m.uniforms, m.userData?.U]) if (U) for (const u of Object.values(U)) take(u?.value); }
  return T;
}
// set the GPU's filtering of these (uploaded) textures to min(own anisotropy, max), without uploading them again
export function applyAniso(renderer, texs, max) {
  const gl = renderer.getContext(), ext = renderer.extensions.get('EXT_texture_filter_anisotropic'); if (!ext) return;
  for (const t of texs) {
    const p = renderer.properties.get(t); if (!p.__webglTexture || !(t.anisotropy > 1) || t.isCubeTexture || t.isData3DTexture || t.isDataArrayTexture) continue;
    renderer.state.bindTexture(gl.TEXTURE_2D, p.__webglTexture); gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(t.anisotropy, max));
  }
  renderer.state.unbindTexture?.();
}
