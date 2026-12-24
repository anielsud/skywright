// Cabin lighting: inside a cockpit, cab or wheelhouse light only gets in through the glass and the openings, so the
// deck sits in shade and what you see are the windows, the displays and the backlit legends. Every lit material
// otherwise takes the whole sky's ambient and reflections (the hemisphere light, the environment map) at full
// strength wherever it is, which is what made a closed flight deck read as evenly lit, like a sim.
//
// Once per build (bakeCabinLight, after the vehicle is assembled and merged; not while a builder slider is dragged), for
// each crewed part's interior (interior.js: its declared userData.interior, or the space its seats' obstacles keep the
// crew in, so a kid's own designs get it too):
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
// The bake itself is compiled code (kern/cabin.cpp, through cabinK.js), all of a vehicle's meshes in one go. Here: which meshes
// and which light they give, the saved bakes, the materials. Without WebAssembly a cabin is lit as evenly as the outside.
import * as THREE from 'three';
import { WRAPS } from './materialMerge.js';
import { bakeK } from './cabinK.js';
import { LIGHT } from './version.js';
import { sigK } from './vehicleK.js';
import { copyLook, lookKey, setLook } from './matLook.js';

// ---------- the saved bakes ----------
// A bake depends only on the vehicle's built meshes (shapes, placement, materials, the crew's pose) and on this code,
// so each device keeps the finished per-vertex values of the vehicles it has built (IndexedDB, the newest MAX_SAVED),
// keyed by a fingerprint of those meshes (sigOf) and LIGHT (a hash of the bake's code, stamped by the deploy).
// Building the same vehicle again, in the hangar or for a flight, on this visit or a later one, applies them instead of
// baking. Locally (LIGHT 'dev') they're only kept for the visit.
const MAX_SAVED = 12, SAVED = new Map(), DB = 'skywright-cabin', STORE = 'bakes';
const db = LIGHT === 'dev' || typeof indexedDB === 'undefined' ? null : new Promise((res) => {
  try { const rq = indexedDB.open(DB, 1); rq.onupgradeneeded = () => rq.result.createObjectStore(STORE); rq.onsuccess = () => res(rq.result); rq.onerror = rq.onblocked = () => res(null); } catch { res(null); }
});
// resolves once the saved bakes are in memory (main.js waits for it before building; never longer than 2 s)
export const cabinBakesReady = !db ? Promise.resolve() : Promise.race([new Promise((r) => setTimeout(r, 2000)), db.then((d) => d && new Promise((res) => {
  try { const tx = d.transaction(STORE, 'readonly'), st = tx.objectStore(STORE), rk = st.getAllKeys(), rv = st.getAll();
    tx.oncomplete = () => { rk.result.forEach((k, i) => { if (k.startsWith(LIGHT + ':')) SAVED.set(k, rv.result[i]); }); res(); }; tx.onerror = tx.onabort = () => res();
  } catch { res(); } }))]);
function keepBake(key, rec) {
  SAVED.set(key, rec);
  if (SAVED.size > MAX_SAVED * 2) SAVED.delete(SAVED.keys().next().value); // (memory: the oldest)
  db?.then((d) => { if (!d) return; try {
    const tx = d.transaction(STORE, 'readwrite'), st = tx.objectStore(STORE); st.put(rec, key);
    const rk = st.getAllKeys(); rk.onsuccess = () => { const old = rk.result.filter((k) => !k.startsWith(LIGHT + ':')); for (const k of old) st.delete(k); // (an older version's)
      const mine = [...SAVED].filter(([k]) => rk.result.includes(k) || k === key).sort((a, b) => b[1].t - a[1].t); for (const [k] of mine.slice(MAX_SAVED)) { st.delete(k); SAVED.delete(k); } };
  } catch { /* storage full or unavailable */ } });
}
// The fingerprint of everything a bake reads: each shown mesh's vertex and index counts, a sample of its positions,
// normals and indices, its placement under the root, its material's say in the bake (opaque, lit, side, glow), the
// crew's bones where they are, and the crewed parts' declared interiors, seats and lamps.
export function sigOf(allMeshes, owners, crewOf, rootInv) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  const add = (v) => { const x = Math.round(v * 1e4) | 0; h1 = Math.imul(h1 ^ x, 16777619); h2 = Math.imul(h2 ^ x, 2246822519) ^ (h2 >>> 13); };
  const str = (s) => { for (let i = 0; i < s.length; i++) add(s.charCodeAt(i)); };
  const arr = (b, step) => { if (!b) { add(-1); return; } add(b.array.length); const K = sigK(b, step, h1, h2); if (K) { h1 = K[0]; h2 = K[1]; return; } const a = b.array; for (let i = 0; i < a.length; i += step) add(a[i]); };
  for (const m of allMeshes) {
    const g = m.geometry, mat = m.material, em = emission(mat, false);
    arr(g.attributes.position, 5); arr(g.attributes.normal, 11); arr(g.index, 7);
    for (const e of _m.multiplyMatrices(rootInv, m.matrixWorld).elements) add(e);
    add(OPAQUE(mat, m) ? 1 : 0); add(LIT(mat) ? 1 : 0); add(mat.side ?? 0); add(m.userData.near ? 1 : 0); add(m.isSkinnedMesh ? 1 : 0); add(crewOf.has(m) ? 1 : 0);
    if (em) { add(em.k); const im = (mat.emissiveMap || mat.map)?.image; if (im) { add(im.width || 0); add(im.height || 0); } }
    if (m.isSkinnedMesh) for (const b of m.skeleton.bones) { b.getWorldPosition(_v).applyMatrix4(rootInv); add(_v.x); add(_v.y); add(_v.z); }
  }
  for (const o of owners) { try { str(JSON.stringify([o.userData.interior || null, o.userData.seats || null, o.userData.cabinLamps || null, !!o.userData.cabinDeep])); } catch { add(-2); } }
  return `${LIGHT}:${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}:${allMeshes.length}`;
}

// A deck's own lamps at night (a part's userData.cabinLamps, part space: the dome light, the panel and pedestal floods, the
// map lights): baked like the rest (irradiance at each cabin surface and crew vertex, shadowed through the voxels), and
// switched on with the night (uCabinNight) in a warm colour; plus a share of their mean, the light they bounce round the
// deck. With them the panels' integral lighting comes up: the dim legends in the emissive maps glow BACKLIT times more.
const LAMP_MAX = 4; // (baked: the render core doesn't draw them yet, nor the legends' glow; three did at x8 and x4)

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

// a material cloned from a cabin-lit one (scorched in a crash) keeps the cabin light, and its compiled shader
export function keepCabinPatch(from, to) { if (from.userData?.cabinLit) { copyLook(to, from); } }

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
// sample = false: only how bright (sigOf's fingerprint needs no more; reading a texture back is the costly part, seconds
// on a software GPU, and a fresh build's display textures are new every time, so the fingerprint of a bake that is
// already saved never reads one)
function emission(m, sample = true) {
  if (!m || Array.isArray(m)) return null;
  const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  if (m.isMeshBasicMaterial) { const k = lum(m.color); return k > 0.05 ? { k, map: m.map && sample ? texLight(m.map) : null } : null; } // (unlit: it is its own light)
  if (!m.emissive) return null;
  const k = lum(m.emissive) * (m.emissiveIntensity ?? 1); if (k < 0.01) return null;
  return { k, map: m.emissiveMap && sample ? texLight(m.emissiveMap) : null };
}


// ---------- the bake ----------
const _v = new THREE.Vector3(), _m = new THREE.Matrix4();
const shown = (o, root) => { for (let x = o; x && x !== root; x = x.parent) if (!x.visible && !x.userData.near && !x.userData.crewRig) return false; return true; };
const OPAQUE = (m, mesh) => !Array.isArray(m) && !m.transparent && !(m.transmission > 0) && m.visible !== false && m.colorWrite !== false && !mesh.userData.isDisc && m.blending !== THREE.AdditiveBlending;
const CLEAR = (m, mesh) => !OPAQUE(m, mesh) && m.visible !== false && m.blending !== THREE.AdditiveBlending; // (what light passes)

// What a bake reads of a vehicle: its meshes, whose crew each is, its crewed parts. null: none
export function cabinOf(objs, root) {
  root.updateMatrixWorld(true);
  const owners = objs.filter((o) => o && (o.userData.interior?.length || o.userData.seats?.length)); if (!owners.length) return null;
  const rootInv = root.matrixWorld.clone().invert(), allMeshes = [], crewOf = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.isDisc || !o.geometry?.attributes.position || !shown(o, root)) return; // (a prop disc: no say in the bake, and only shown in flight, so the hangar's bake and the flight's match)
    allMeshes.push(o); for (let x = o; x && x !== root; x = x.parent) if (x.userData.crewRig) { crewOf.set(o, x); break; }
  });
  return { rootInv, owners, allMeshes, crewOf };
}
// its bake: { meshes: [{ i, L, S, Lm }], stats }
export function cabinValues({ rootInv, owners, allMeshes, crewOf }) {
  const ownerOf = (o) => { for (let x = o; x; x = x.parent) { const k = owners.indexOf(x); if (k >= 0) return k; } return -1; };
  // (occluders: the vehicle's opaque meshes, not its crew: they are lit as a whole)
  return bakeK(allMeshes.map((m) => { const t = m.material, crew = crewOf.has(m); return { mesh: m, solid: !crew && OPAQUE(t, m), clear: !crew && CLEAR(t, m), lit: !!LIT(t), crew, who: crew ? ownerOf(crewOf.get(m)) : -1, light: () => emission(t) }; }), owners, rootInv, LAMP_MAX);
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

// Bake every crewed part of a vehicle. objs: its part objects (as assemble() takes them), root: their common parent.
// Returns timing and counts (null when off).
export function bakeCabinLight(objs, root) {
  if (globalThis.__noCabinLight) return null;
  const t0 = performance.now(), V = cabinOf(objs, root), none = { interiors: 0, verts: 0, samples: 0, probes: 0 }; if (!V) return none;
  const { allMeshes } = V, key = sigOf(allMeshes, V.owners, V.crewOf, V.rootInv), hit = SAVED.get(key);
  if (hit) { // (built before: its saved values)
    for (const s of hit.meshes) { const m = allMeshes[s.i]; if (m && m.geometry.attributes.position.count * 4 === s.L.length) applyCabin(m, s.L, s.S, s.Lm); }
    hit.t = Date.now(); if (db) keepBake(key, hit);
    return { ...hit.stats, saved: true, ms: Math.round(performance.now() - t0) };
  }
  const B = cabinValues(V); if (!B) return none; const { stats } = B, meshes = [];
  for (const s of B.meshes) { const m = allMeshes[s.i], mat = cabinMaterial(m.material, !!s.Lm); if (!mat) continue; applyCabin(m, s.L, s.S, s.Lm, mat); meshes.push(s); stats.verts += s.L.length / 4; }
  stats.ms = Math.round(performance.now() - t0);
  keepBake(key, { t: Date.now(), meshes, stats: { ...stats } });
  return stats;
}
