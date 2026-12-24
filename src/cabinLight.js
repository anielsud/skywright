// Cabin lighting: inside a cockpit, cab or wheelhouse light only gets in through the glass and the openings, so the
// deck sits in shade and what you see are the windows, the displays and the backlit legends. Every lit material
// otherwise takes the whole sky's ambient and reflections (the hemisphere light, the environment map) at full
// strength wherever it is, which is what made a closed flight deck read as evenly lit, like a sim.
//
// Once per build (shop.js light(), after the vehicle is put together; not while a builder slider is dragged), for each
// crewed part's interior (kern/build/cabins.h: its declared one, or the space its seats' obstacles keep the crew in, so a
// kid's own designs get it too):
//   - the vehicle's opaque geometry round the interior is voxelised finely (~3-5 cm), and further out coarsely (so a
//     ray that leaves down a fuselage is still stopped). Glass and other see-through materials are left out: light
//     passes them. Emissive surfaces (displays, backlit panels) keep their radiance in their voxels.
//   - the cabin's air is flooded out from the seats through the empty voxels, never through glass; the outside air is
//     flooded in from the region's faces. A surface facing the cabin's air is the cabin's (glare shield, posts,
//     overhead, lining), one facing the outside is not, whatever part it belongs to: exteriors never change.
//   - from each cabin surface point (deduplicated per few voxels and normal direction) a fixed set of rays over the
//     hemisphere round its normal is marched: the cosine-weighted share that gets out is its sky visibility (plus a
//     little bounce off the cabin's own surfaces), what they hit that glows is the light the displays throw on it, and
//     a linear fit of which directions are open stands in for sun shadows when there are no shadow maps
//   - the crew: a probe at each bone, all round; each vertex takes its bones' probes as seen along its normal
//   - it all goes on the mesh as vertex attributes (cabinLight: visibility and glow for the front face and the back,
//     cabinSun: the fit) and the mesh gets a variant of its material that multiplies the ambient and reflected sky
//     light (hemisphere light, environment map) by the visibility and adds the glow. Direct sun is left to the shadow
//     maps (glass casts none, so it falls through the windows onto the deck); with them off (Low, or shed under load)
//     the fit gates it. Emissive light is never touched: displays stay as bright as they were. Exposure stays the
//     world's (the renderer's is fixed): the view out is bright and the deck dark, like the photos.
// An open boat (no interior) gets the same for the space round its seats, at OPEN_K strength.
// Runtime cost: two attributes read in the vertex shader and a few multiplies per pixel on the cabin's meshes, no extra
// draw calls (one material variant per material, shared by every vehicle).
// The bake itself is compiled code (kern/cabin.cpp, asked by kern/build/cabinlit.h), all of a vehicle in one go. Here: what a
// display's picture gives off, and the materials.
import * as THREE from 'three';
import { WRAPS } from './materialMerge.js';
import { copyLook, lookKey, setLook } from './matLook.js';

// ---------- the shader side ----------
export const CABIN = {
  uCabinSunDir: { value: new THREE.Vector3(0, 1, 0) }, // towards the sun (or the moon by night), world space
  uCabinSunBake: { value: 0 }, // 1: no shadow maps, the baked sun visibility gates direct light
  uCabinDebug: { value: 0 }, // (tools: 1 shows the sky visibility, 2 the display glow, 3 the baked sun)
  uCabinNight: { value: 0 }, // 0 by day, 1 at night: how far the decks' own lamps are up
  uCabinLampCol: { value: new THREE.Color(1.0, 0.68, 0.38) }, // their light: warm incandescent
};
// called by the flight each frame (and by the hangar): the light's direction, whether shadow maps are on, how dark it is
export function cabinSun(dir, shadows, night = 0) { CABIN.uCabinSunDir.value.copy(dir); CABIN.uCabinSunBake.value = shadows ? 0 : 1; CABIN.uCabinNight.value = night; }

// (a double-sided skin's two faces are lit apart: its outside by the sky, its inside by what gets in)

export const LIT = (m) => m && !Array.isArray(m) && (m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial) && !m.transparent && !(m.transmission > 0);
const VARIANTS = new WeakMap(), LAMP_VARIANTS = new WeakMap();
// the cabin-lit variant of a material (one per material, shared by every vehicle; its own hook and key kept); lamp: the
// one that also takes a deck's night lamps (cabinLamp)
export function cabinMaterial(base, lamp = false) {
  if (base.userData?.cabinLit) return base;
  const V = lamp ? LAMP_VARIANTS : VARIANTS;
  let v = V.get(base); if (v) return v;
  try { v = base.clone(); } catch { return null; }
  setLook(v, (lamp ? 'cabin2|' : 'cabin1|') + lookKey(base), [CABIN], lamp ? { cabin: true, lamp: true } : { cabin: true }, base.look);
  WRAPS.set(v, { inner: base, tag: lamp ? 'cabin-lamp' : 'cabin' }); // (materialMerge.js: its hook adds only the global cabin uniforms)
  v.userData.cabinLit = true; // (a flag, not the base itself: userData is copied through JSON when a material is cloned)
  V.set(base, v);
  return v;
}

// ---------- emissive radiance of a material (and its emissive map, sampled where it is hit) ----------
const texData = new WeakMap();
// a texture's brightness at 256 px at most, and how it is laid on: { L, w, h, m (its matrix's six numbers), wrapS, wrapT (1 repeats, 2 mirrored, 0 held), flip }
export function texLight(t) {
  if (!t?.image) return null;
  if (texData.has(t)) return texData.get(t);
  let s = null;
  try {
    const img = t.image, w = Math.min(256, img.width || 0), h = Math.min(256, img.height || 0);
    if (w && h) {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
      const d = g.getImageData(0, 0, w, h).data, L = new Float32Array(w * h), lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      for (let i = 0; i < w * h; i++) L[i] = 0.2126 * lin(d[i * 4]) + 0.7152 * lin(d[i * 4 + 1]) + 0.0722 * lin(d[i * 4 + 2]);
      t.updateMatrix(); const m = t.matrix.elements, wrap = (x) => (x === THREE.RepeatWrapping ? 1 : x === THREE.MirroredRepeatWrapping ? 2 : 0);
      s = { L, w, h, m: [m[0], m[1], m[3], m[4], m[6], m[7]], wrapS: wrap(t.wrapS), wrapT: wrap(t.wrapT), flip: t.flipY };
    }
  } catch { s = null; }
  texData.set(t, s); return s;
}
// Put a bake's values on a mesh: a new geometry on the same attributes plus the bake's (crew geometry is shared between
// figures, part geometry may be too), and its material's cabin variant.
export function applyCabin(m, L, S, Lm, mat = cabinMaterial(m.material, !!Lm)) {
  if (!mat) return;
  const o = m.geometry, g = new THREE.BufferGeometry();
  for (const k in o.attributes) g.setAttribute(k, o.attributes[k]);
  g.setIndex(o.index); for (const gr of o.groups) g.addGroup(gr.start, gr.count, gr.materialIndex); g.morphAttributes = o.morphAttributes; g.morphTargetsRelative = o.morphTargetsRelative; g.drawRange = { ...o.drawRange };
  g.boundingBox = o.boundingBox?.clone() ?? null; g.boundingSphere = o.boundingSphere?.clone() ?? null; g.userData = o.userData;
  g.setAttribute('cabinLight', new THREE.BufferAttribute(L, 4, true));
  g.setAttribute('cabinSun', new THREE.BufferAttribute(S, 4, true));
  if (Lm) g.setAttribute('cabinLamp', new THREE.BufferAttribute(Lm, 2, true));
  m.geometry = g; m.material = mat; m.userData.cabinLit = true;
}

