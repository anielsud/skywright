// Aircraft draw-call batching. A plane is many meshes: even after mergeStatic (one mesh per material per rigid piece) a
// small Kestrel was ~105 draw calls, nearly half a Low frame, and on a tablet the per-draw cost is what hurts. Here
// every plain mesh of the plane goes into a THREE.BatchedMesh per material (one draw call each), its own pose kept
// as a per-instance matrix, so moving pieces (control surfaces, wheels, struts, the prop's blades) batch too.
//
// The original meshes stay exactly where they were and every bit of code that animates, hides, swaps or dents them
// keeps working unchanged: they're only taken off all render layers, and each frame sync() copies their pose and
// visibility into the batch. A mesh that's changed underneath (its material swapped: scorched, gear-clip copies; its
// geometry replaced or its vertices dented; carried off as debris) is evicted: its layers come back and it draws
// itself again, so correctness never depends on knowing every runtime change.
//
// Shaders that use modelMatrix for a mesh's own frame (cabin sun, grime, heat glow) take the batching matrix into
// account (USE_BATCHING): see cabinLight.js, planeMaterials.js, sonic.js.
import * as THREE from 'three';
import { matKey, modeOf, PER_VERTEX, sharedMaterial, withFields, WRAPS, RELIEF_K } from './materialMerge.js';

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), FLIP = new THREE.Matrix4().makeScale(-1, 1, 1);
// A mirrored mesh (a symmetric part's left-hand copy: its matrix has a negative determinant) is drawn by three with its
// front faces flipped per object; a batch can't do that per instance, so it gets a mirrored copy of its geometry (x
// negated, winding reversed) and its instance matrix is undone by the same mirror, which makes it positive again.
// cabinSun (cabinLight.js) holds a direction in the mesh's own frame: its x flips with the frame.
function mirrored(g, cache) {
  let c = cache.get(g); if (c) return c;
  c = g.clone(); c.applyMatrix4(FLIP);
  const swap = (a, i, j) => { for (let q = 0; q < a.itemSize; q++) { const t = a.array[i * a.itemSize + q]; a.array[i * a.itemSize + q] = a.array[j * a.itemSize + q]; a.array[j * a.itemSize + q] = t; } };
  if (c.index) { const ix = c.index; for (let i = 0; i + 2 < ix.count; i += 3) swap(ix, i + 1, i + 2); }
  else for (const a of Object.values(c.attributes)) for (let i = 0; i + 2 < a.count; i += 3) swap(a, i + 1, i + 2);
  const cs = c.attributes.cabinSun; if (cs) for (let i = 0; i < cs.count; i++) cs.array[i * 4 + 1] = -cs.array[i * 4 + 1];
  cache.set(g, c); return c;
}
// Fewer shader programs (#474). A program switch is what a draw costs most (~60 µs at 4x CPU throttle, against ~7-20 µs
// for a draw that keeps its program), and a plane brought ~30 programs a frame. Materials alike but for which maps they
// have (one with a colour map, one with roughness and bump maps, one with none) are each a program of their own: here
// each such group gets the same set, the missing ones neutral 1x1 textures that change nothing (white: colour, roughness,
// metalness, emissive, alpha and AO multiplied by 1; a bump map with no slope), on the same uv channel as the others'.
const MAPS = ['map', 'roughnessMap', 'metalnessMap', 'bumpMap', 'emissiveMap', 'alphaMap', 'aoMap'];
let _white = null;
const neutral = (k, channel) => {
  _white ??= new Map();
  const key = k + '|' + channel; let t = _white.get(key); if (t) return t;
  t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.channel = channel; t.needsUpdate = true;
  if (k === 'map' || k === 'emissiveMap') t.colorSpace = THREE.SRGBColorSpace;
  t.name = 'neutral ' + k; t.userData.neutral = true; _white.set(key, t); return t;
};
const progKey = (m) => [m.type, m.customProgramCacheKey?.() ?? '', m.side, !!m.vertexColors, !!m.transparent, m.alphaTest > 0, !!m.flatShading, m.clearcoat > 0, m.sheen > 0, m.transmission > 0, m.iridescence > 0, !!m.normalMap, !!m.envMap, JSON.stringify(m.defines || {})].join('|');
// The batches draw copies with the group's maps (each with its original's hooks, and its place in materialMerge.js's
// tables, so it merges as the original would); the plane's own materials stay as they were, so a part knocked off and
// drawn by itself again draws with a program compiled at load.
function withHooks(m) {
  const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; // (clone doesn't copy them)
  if (WRAPS.has(m)) WRAPS.set(c, WRAPS.get(m)); if (RELIEF_K.has(m)) RELIEF_K.set(c, RELIEF_K.get(m));
  return c;
}
// mats: the plane's materials. Returns original -> the material its batch draws with (itself when it has the maps already)
export function unifiedMaps(mats) {
  const groups = new Map(), out = new Map();
  for (const m of mats) { out.set(m, m); if (!m.isMeshStandardMaterial || m.userData.noUnify) continue; const k = progKey(m); let g = groups.get(k); if (!g) groups.set(k, (g = [])); g.push(m); }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const want = new Map(); for (const m of g) for (const k of MAPS) if (m[k] && !want.has(k)) want.set(k, m[k].channel);
    if (MAPS.some((k) => want.has(k) && g.some((m) => m[k] && m[k].channel !== want.get(k)))) continue; // (maps on different uv channels: leave the group be)
    for (const m of g) { const miss = [...want].filter(([k]) => !m[k]); if (!miss.length) continue; const c = withHooks(m); for (const [k, ch] of miss) c[k] = neutral(k, ch); out.set(m, c); }
  }
  return out;
}
const attrSig = (g) => Object.keys(g.attributes).sort().map((k) => { const a = g.attributes[k]; return k + a.itemSize + a.array.constructor.name + (a.normalized ? 'n' : ''); }).join(',') + (g.index ? '|i' : '|-');

// Built lazily (first visual frame), after anything that swaps the plane's materials at setup (SonicFX's heat copies).
export function batchAircraft(ac) {
  const root = ac.root, skip = new Set();
  for (const p of ac.parts) {
    const u = p.obj.userData;
    for (const k of ['flame', 'flameCore', 'bulb']) if (u[k]) u[k].traverse((o) => skip.add(o)); // (animated per material)
    if (u.prop?.userData?.disc) skip.add(u.prop.userData.disc);
  }
  root.updateMatrixWorld(true); _inv.copy(root.matrixWorld).invert();
  const buckets = new Map(), mir = new Map(), take = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || skip.has(o)) return;
    const mat = o.material, g = o.geometry;
    if (!mat || Array.isArray(mat) || o.userData.isDisc || o.renderOrder !== 0 || mat.clippingPlanes?.length) return; // (the lights batch too: one shared material, animated in its shader, which reads the batch's matrix)
    if (!g?.attributes?.position || g.morphAttributes?.position || Object.values(g.attributes).some((a) => a.isInterleavedBufferAttribute)) return; // (geometry groups don't matter: with one material three.js draws the whole geometry anyway, as the batch does; a helicopter's rotor blades were ~26 draws, #434)
    if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return; // (per-object uniform hooks)
    const flip = _m.multiplyMatrices(_inv, o.matrixWorld).determinant() < 0;
    if (flip && g.attributes.tangent) return; // (its handedness would need flipping too: leave it be)
    take.push({ o, g, flip });
  });
  const U = unifiedMaps(new Set(take.map((x) => x.o.material))); // (the material each batch draws with: unifiedMaps)
  for (const { o, g, flip } of take) {
    const mat = U.get(o.material);
    // (materials that can share a draw, materialMerge.js: equal but for colour, roughness and metalness, or a relief kind,
    // under hooks with no state of their own, one material with those per vertex, as parkedBatch.js does, #474)
    const mode = modeOf(mat);
    const key = mode + '|' + matKey(mat, PER_VERTEX[mode]) + '|' + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0) + (o.userData.innerShadow ? 'i' : '') + '|' + o.layers.mask + '|' + attrSig(g); // (interior casters apart: Aircraft.setInsideView switches their batch's shadow)
    let b = buckets.get(key); if (!b) buckets.set(key, (b = { mat, mode, list: [], cast: o.castShadow, recv: o.receiveShadow, mask: o.layers.mask, inner: !!o.userData.innerShadow }));
    b.list.push({ o, g, flip, mat });
  }
  const B = { root, batches: [], entries: [], draws: 0, meshes: 0, owned: [...new Set(U.values())].filter((m) => !U.has(m)) };
  for (const b of buckets.values()) {
    // (one mesh batched too: not a draw saved, but its program the batched one, shared with the rest, not a program of its own, #474)
    const mats = new Set(b.list.map((x) => x.mat)), per = mats.size > 1 ? b.mode : 'none';
    const mat = per === 'none' ? b.mat : sharedMaterial(b.mat, per); if (mat !== b.mat) B.owned.push(mat);
    // (each source geometry with its material's per-vertex fields, mirrored if its mesh is: the geometry the batch gets)
    const geos = new Map(), fields = new Map(); let nv = 0, ni = 0;
    for (const x of b.list) {
      const k = x.g.uuid + '|' + (per === 'none' ? '' : x.mat.uuid) + (x.flip ? '|f' : ''); x.k = k; if (geos.has(k)) continue;
      const fk = x.g.uuid + '|' + (per === 'none' ? '' : x.mat.uuid); let fg = fields.get(fk); if (!fg) fields.set(fk, (fg = withFields(x.g, x.mat, per)));
      const g = x.flip ? mirrored(fg, mir) : fg; geos.set(k, g); nv += g.attributes.position.count; ni += g.index ? g.index.count : 0;
    }
    const batch = new THREE.BatchedMesh(b.list.length, nv, ni || undefined, mat);
    batch.castShadow = b.cast; batch.receiveShadow = b.recv; batch.layers.mask = b.mask; batch.frustumCulled = false;
    // (and not per instance either: a plane is on screen nearly whole, and three's per-instance culling re-tested every
    // part and re-uploaded the batch's draw list on every draw, the shadow maps' too: ~90 µs a batch at 4x, #474)
    batch.perObjectFrustumCulled = false;
    batch.sortObjects = !!mat.transparent; batch.userData.cosmetic = true; batch.userData.innerShadow = b.inner; batch.name = 'acBatch';
    const ids = new Map(); for (const [k, g] of geos) ids.set(k, batch.addGeometry(g));
    for (const { o, k, flip } of b.list) {
      const id = batch.addInstance(ids.get(k));
      B.entries.push({ o, batch, id, flip, mat: o.material, geo: o.geometry, ver: o.geometry.attributes.position.version, mask: o.layers.mask });
      o.layers.mask = 0; // (no camera or shadow map draws it: the batch does)
    }
    root.add(batch); B.batches.push(batch); B.draws++; B.meshes += b.list.length;
  }
  syncBatch(B);
  return B;
}

// Each visual frame, after the plane's own animation: poses and visibility into the batch, evictions.
// (#469: a part unchanged for STILL looks is looked at every 4th frame, staggered, till it changes again; most of a plane
// never moves on it. full: every part now, as after a part has broken off)
const STILL = 30;
export function syncBatch(B, full = false) {
  if (!B) return;
  const root = B.root; root.updateMatrixWorld(true); _inv.copy(root.matrixWorld).invert();
  const E = B.entries, fr = (B.frame = (B.frame || 0) + 1);
  for (let k = E.length - 1; k >= 0; k--) {
    const e = E[k], o = e.o;
    if (!full && e.still > STILL && (k + fr) & 3) continue;
    let vis = true, under = false;
    for (let q = o; q; q = q.parent) { if (q === root) { under = true; break; } if (!q.visible) vis = false; }
    if (!under || o.material !== e.mat || o.geometry !== e.geo || o.geometry.attributes.position.version !== e.ver) { // changed underneath: it draws itself again
      e.batch.setVisibleAt(e.id, false); o.layers.mask = e.mask; E[k] = E[E.length - 1]; E.pop(); continue;
    }
    // (only what changed: each write marks the batch's whole matrix texture for upload, and most of a plane never moves
    // on it, #469; a pose within 1e-6 of the last kept)
    let moved = vis !== e.vis; if (moved) { e.vis = vis; e.batch.setVisibleAt(e.id, vis); }
    if (vis) {
      _m.multiplyMatrices(_inv, o.matrixWorld); if (e.flip) _m.multiply(FLIP);
      const a = _m.elements, l = (e.last ??= new Float32Array(16).fill(NaN)); let same = true;
      for (let i = 0; i < 16; i++) if (!(Math.abs(a[i] - l[i]) <= 1e-6)) { same = false; break; }
      if (!same) { l.set(a); e.batch.setMatrixAt(e.id, _m); moved = true; }
    }
    e.still = moved ? 0 : (e.still || 0) + 1;
  }
}

export function unbatchAircraft(B) {
  if (!B) return;
  for (const e of B.entries) e.o.layers.mask = e.mask;
  for (const b of B.batches) { b.removeFromParent(); b.dispose(); }
  for (const m of B.owned || []) m.dispose();
  B.entries.length = 0; B.batches.length = 0;
}
