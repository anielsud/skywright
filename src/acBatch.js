// A vehicle's pieces gathered into as few drawables as their materials allow: every plain mesh of it goes into a Bundle per
// material (bundle.js), its own pose kept as a matrix, so moving pieces (control surfaces, wheels, struts, the prop's
// blades) are in them too.
//
// The meshes themselves stay where they were and every bit of code that animates, hides, swaps or dents them works
// unchanged: they're only taken off all layers, and each frame craftK.js writes where they stand and which are seen into the
// renderer's table. A mesh that's changed underneath (its material swapped: scorched, gear-clip copies; its geometry
// replaced or its vertices dented; carried off as debris) is evicted: its layers come back and it's drawn by itself
// again, so correctness never depends on knowing every runtime change.
import * as THREE from 'three';
import { drawnTexels, matKey, modeOf, PER_VERTEX, sharedMaterial, fieldsOf, attrSig, WRAPS, RELIEF_K, LIVERY, SHARED, TINTED, innermost, hookKey } from './materialMerge.js';
import { cabinMaterial } from './cabinLight.js';
import { heatMaterial } from './sonic.js';
import { copyLook, lookKey } from './matLook.js';
import { Bundle } from './bundle.js';
import { dyed, same } from './gather.js';

// single: double-sided opaque materials drawn front-sided in two copies (singleSided below; off: a same-frame A/B)
export const BATCH = { single: true };
// ac.onePass (main.js: our plane in flight at Low): a double-sided transparent material (canopy glass) drawn in one pass, not three's
// two (inner faces, then outer): one draw and one program fewer a frame; where glass is seen through glass (the far side
// of the canopy behind its near side) the two may then blend in the other order, faint either way (#474)

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), FLIP = new THREE.Matrix4().makeScale(-1, 1, 1);
// A mirrored mesh (a symmetric part's left-hand copy: its matrix has a negative determinant) is drawn by three with its
// front faces flipped per object; a batch can't do that per instance, so it gets a mirrored copy of its shape (x
// negated, winding reversed) and its instance matrix is undone by the same mirror, which makes it positive again.
// cabinSun (cabinLight.js) holds a direction in the mesh's own frame: its x flips with the frame (gather.js).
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
const progKey = (m) => [m.type, lookKey(m), m.side, !!m.vertexColors, !!m.transparent, m.alphaTest > 0, !!m.flatShading, m.clearcoat > 0, m.sheen > 0, m.transmission > 0, m.iridescence > 0, !!m.normalMap, !!m.envMap, JSON.stringify(m.defines || {})].join('|');
// The batches draw copies with the group's maps (each with its original's hooks, and its place in materialMerge.js's
// tables, so it merges as the original would); the plane's own materials stay as they were, so a part knocked off and
// drawn by itself again draws with a program compiled at load.
function withHooks(m) {
  const c = m.clone(); copyLook(c, m); // (clone doesn't copy them)
  if (WRAPS.has(m)) WRAPS.set(c, WRAPS.get(m)); if (RELIEF_K.has(m)) RELIEF_K.set(c, RELIEF_K.get(m)); if (LIVERY.has(m)) LIVERY.set(c, LIVERY.get(m)); if (SHARED.has(m)) SHARED.set(c, SHARED.get(m));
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
// Fewer programs, more shared draws (#474): a cockpit's parts are cabin-lit (cabinLight.js), the rest of the plane
// isn't, which doubled the plane's programs (and its draws: a fuselage skin under the cockpit apart from the same skin
// behind it). The batches draw the rest with the cabin-lit program too, its cabin attributes neutral (cabinLight
// (1,0,1,0): sky light x1, no glow; cabinSun (1,0,0,0): sun x1), which changes nothing on screen. The cabin light goes
// under the plane's heat wrapper (sonic.js), where the cabin-lit parts have it.
const LIT = (m) => m && !Array.isArray(m) && m.isMeshStandardMaterial && !m.transparent && !(m.transmission > 0);
function cabinLitCopy(m, made) {
  const chain = []; let x = m;
  while (WRAPS.has(x)) { const w = WRAPS.get(x); if (w.tag !== 'heat' || !w.U) return null; chain.push(w); x = w.inner; } // (already cabin-lit, or another wrapper: leave it)
  if (!LIT(x) || x.userData?.cabinLit) return null;
  let v = cabinMaterial(x); if (!v || v === x) return null; // (shared per material, like the cockpit's own: cabinLight.js)
  for (let i = chain.length - 1; i >= 0; i--) { v = heatMaterial(v, chain[i].U); made.push(v); }
  return v;
}
// what a batch's geometry reads where its source has no such attribute: what the shader would read without it
// (only these: any other attribute a shader reads, e.g. the nav lights' own, keeps geometries with and without it apart)
const DEFAULTS = { cabinLight: [1, 0, 1, 0], cabinSun: [1, 0, 0, 0] };
// (force: the mesh's material got its cabin light here, so any cabin attributes its geometry has (a cockpit part's
// baked ones, where only some materials took them) are replaced too)
function filled(A, want, force = false) {
  const miss = [...want.keys()].filter((k) => DEFAULTS[k] && (!A[k] || force)); if (!miss.length) return A; const o = { ...A };
  for (const k of miss) o[k] = same(DEFAULTS[k], want.get(k) || A[k]); return o;
}
// Fewer programs (#474): a double-sided opaque material (thin shells: fairings, wheel spats' insides) is a program of its
// own. Drawn instead as its geometry twice, the second copy facing the other way (winding reversed, normals negated: what
// three's DoubleSide does per fragment), with a front-sided copy of the material, it shares the batch of its front-sided
// twin. Only where nothing else reads the face's side (no normal or bump map: their tangent frames).
const _single = new WeakMap();
const canSingle = (m) => m && m.side === THREE.DoubleSide && !m.transparent && !m.normalMap && !m.bumpMap && !m.clearcoatNormalMap && !m.forceSinglePass && m.isMeshStandardMaterial;
const _onePass = new WeakMap();
function onePass(m) { let c = _onePass.get(m); if (!c) { c = withHooks(m); c.forceSinglePass = true; _onePass.set(m, c); } return c; }
function singleSided(m) { let c = _single.get(m); if (!c) { c = withHooks(m); c.side = THREE.FrontSide; _single.set(m, c); } return c; }

// Fewer draws (#474): one per-vertex material for everything plain. Three kinds of opaque material end up as the same
// SHARED 'pbr' material (materialMerge.js: colour, roughness and metalness per vertex) and so share one draw:
//   - materials already SHARED;
//   - plain materials with no maps (mode 'pbr'), even one alone: its batch-mates are the others above;
//   - palette materials: maps of a few texels, read nearest, where every triangle reads one texel (planeMaterials.js's
//     blade: black with yellow tips; a kit's part colours in a 17-texel strip). Each vertex gets its texel's colour,
//     roughness and metalness, which is what the maps gave every pixel of its triangles.
// Unifying maps (unifiedMaps) skips them: they draw without maps. Raw relief materials likewise join the interior's merged
// relief ones ('relief' per vertex), and a material whose vertex-tinted copy is on the plane draws in that copy's draw
// (TINTED, below). Measured on the Tempest at Low: 25 -> 19 draws, 15 -> 14 programs; Jumbo in the hangar -1 draw +2
// programs (its plain parts no longer share the mapped parts' program).
const PV = { on: true, pal: true, plain: true, relief: true, join: true }; // (on: all of it; the rest one kind each: A/B)
export { PV as BATCH_PV };
const PAL_MAPS = ['map', 'roughnessMap', 'metalnessMap'], realMap = (t) => t && !t.userData?.neutral;
const plainPbr = (m) => m.isMeshStandardMaterial && !m.transparent && !(m.alphaTest > 0) && !m.vertexColors && modeOf(m) === 'pbr';
const plainNoMaps = (m) => plainPbr(m) && !MAPS.some((k) => m[k]) && !m.normalMap;
function texels(t) { // RGBA bytes of a small texture's image, rows top-down as drawn, or null
  if (!realMap(t)) return null; const im = t.image; if (!im || im.width * im.height > 64) return null;
  if (im.data) return im.data.length === im.width * im.height * 4 && (im.data instanceof Uint8Array || im.data instanceof Uint8ClampedArray) ? im.data : null;
  return drawnTexels(t);
}
// the material's palette maps, if it is a palette material (as above, but its geometries not checked yet)
function paletteOf(m) {
  if (!m.isMeshStandardMaterial || m.transparent || m.alphaTest > 0 || m.vertexColors || m.normalMap) return null;
  if (['emissiveMap', 'bumpMap', 'alphaMap', 'aoMap', 'lightMap', 'displacementMap'].some((k) => realMap(m[k]))) return null;
  const P = {}; let any = false;
  for (const k of PAL_MAPS) {
    const t = m[k]; if (!t) continue; if (!realMap(t)) return null;
    if (t.minFilter !== THREE.NearestFilter || t.magFilter !== THREE.NearestFilter || t.repeat.x !== 1 || t.repeat.y !== 1 || t.offset.x || t.offset.y || t.rotation || !t.matrixAutoUpdate) return null;
    if (t.channel !== m[PAL_MAPS.find((q) => m[q])].channel) return null;
    const d = texels(t); if (!d) return null; P[k] = { t, d, W: t.image.width, H: t.image.height }; any = true;
  }
  if (!any) return null;
  const strip = m.clone(); for (const k of PAL_MAPS) strip[k] = null; // (what it is without its maps: plain, its fields per vertex)
  copyLook(strip, m); 
  if (WRAPS.has(m)) WRAPS.set(strip, WRAPS.get(m));
  return modeOf(strip) === 'pbr' ? { P, strip } : null;
}
// a geometry's per-vertex colour (linear) and roughness/metalness from the palette, or null if a triangle spans texels
function paletteFields(g, m, pal) { const ch = m[PAL_MAPS.find((q) => m[q])].channel, uv = g.attributes[ch ? 'uv' + ch : 'uv']; return uv ? dyed(g.attributes, g.index, uv, m, pal.P) : null; }

const WHITE = same([1, 1, 1]), nth = new WeakMap(); let count = 0; const idOf = (o) => { let i = nth.get(o); if (!i) nth.set(o, (i = ++count)); return i; };
// Built lazily (first visual frame), after anything that swaps the plane's materials at setup (SonicFX's heat copies).
export function batchAircraft(ac) {
  const root = ac.root, skip = new Set();
  for (const p of ac.parts) {
    const u = p.obj.userData;
    for (const k of ['flame', 'flameCore', 'bulb']) if (u[k]) u[k].traverse((o) => skip.add(o)); // (animated per material)
    if (u.prop?.userData?.disc) skip.add(u.prop.userData.disc);
  }
  root.updateMatrixWorld(true); _inv.copy(root.matrixWorld).invert();
  const buckets = new Map(), take = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || skip.has(o)) return;
    const mat = o.material, g = o.geometry;
    if (!mat || Array.isArray(mat) || o.userData.isDisc || o.renderOrder !== 0 || mat.clippingPlanes?.length) return; // (the lights batch too: one shared material, animated in its shader, which reads the batch's matrix)
    if (!g?.attributes?.position || g.morphAttributes?.position || Object.values(g.attributes).some((a) => a.isInterleavedBufferAttribute)) return; // (geometry groups don't matter: with one material three.js draws the whole geometry anyway, as the batch does; a helicopter's rotor blades were ~26 draws, #434)
    if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return; // (per-object uniform hooks)
    const flip = _m.multiplyMatrices(_inv, o.matrixWorld).determinant() < 0;
    if (flip && g.attributes.tangent) return; // (its handedness would need flipping too: leave it be)
    const two = BATCH.single && canSingle(mat) && !g.attributes.tangent && g.attributes.normal && !g.attributes.normal.normalized; // (drawn as two front-sided copies: singleSided)
    take.push({ o, g, flip, two });
  });
  const made = [], C = new Map(), src = new Set(take.map((x) => x.o.material));
  if ([...src].some((m) => hookKey(m).includes('cabin>'))) // (only where the plane has plain cabin-lit parts to share with)
    for (const m of src) C.set(m, cabinLitCopy(m, made) || m);
  const cab = (m) => C.get(m) || m;
  // (per-vertex plain materials, palettes first: a palette whose meshes all pass; per call, not cached: unbatching disposes them)
  const pal = new Map(), pvM = new Map();
  if (PV.on) {
    for (const x of take) { const m = cab(x.o.material); if (!pal.has(m)) pal.set(m, PV.pal ? paletteOf(m) : null); const p = pal.get(m); if (!p) continue; const f = paletteFields(x.g, m, p); if (!f) pal.set(m, null); else (p.geo ||= new Map()).set(x.g, f); }
    for (const [m, p] of pal) if (!p) pal.delete(m); else made.push(p.strip);
  }
  // (a material whose vertex-tinted copy (TINTED: a cockpit's live displays over the panel atlas) is on the plane too, under
  // the same wrappers: drawn with that copy, white vertex colours, in its draw)
  const tw = new Map(), join = new Map();
  const chain = (m) => { const c = []; while (WRAPS.has(m)) { const w = WRAPS.get(m); c.push(w.tag, w.U); m = w.inner; } return c; };
  const props = (m) => matKey(m, new Set(['vertexColors'])).slice([m.type, hookKey(m), JSON.stringify(m.userData)].join('|').length); // (all but type, hooks, userData)
  if (PV.on && PV.join) {
    for (const m of new Set([...src].map(cab))) { const b = TINTED.get(innermost(m)); if (b) tw.set(b, [...(tw.get(b) || []), m]); }
    if (tw.size) for (const m of new Set([...src].map(cab))) {
      const i = innermost(m), cands = tw.get(i); if (!cands || TINTED.has(i)) continue; const c = chain(m);
      const L = cands.find((l) => { const lc = chain(l); return lc.length === c.length && lc.every((x, k) => x === c[k]) && innermost(l).type === i.type && props(innermost(l)) === props(i); });
      if (L) join.set(m, L);
    }
  }
  // (the per-vertex mode it joins: 'pbr', or 'relief' for raw relief materials, which share with the interior's merged ones)
  const pvOf = (m) => !PV.on ? null : pal.has(m) || PV.plain && plainNoMaps(m) ? 'pbr' : PV.relief && !m.transparent && !SHARED.has(m) && modeOf(m) === 'relief' ? 'relief' : null;
  const U = unifiedMaps(new Set([...src].map(cab).filter((m) => !pvOf(m) && !join.has(m)))); // (the material each batch draws with: unifiedMaps)
  const pre = new Map(), keys = new Map();
  for (const { o, g, flip, two } of take) {
    const base = cab(o.material), pl = pal.get(base);
    const L = join.get(base);
    let mat = pl ? pl.strip : L ? U.get(L) || L : U.get(base) || base;
    let A = pl ? { ...g.attributes, ...pl.geo.get(g) } : g.attributes;
    if (L) A = { ...A, color: WHITE };
    if (two) { mat = singleSided(mat); made.push(mat); } // (owned: disposed with the batch)
    const pv = pl ? 'pbr' : pvOf(mat);
    if (pv) { // (its fields into its vertices: SHARED, so it batches with every other plain one alike)
      const src0 = mat; let pm = pvM.get(src0); if (!pm) { pm = sharedMaterial(src0, pv); pvM.set(src0, pm); made.push(pm); } mat = pm;
      if (!pl) A = { ...A, ...fieldsOf(src0, pv) };
    }
    if (ac.onePass && mat.transparent && mat.side === THREE.DoubleSide && !mat.forceSinglePass) { mat = onePass(mat); made.push(mat); }
    // (materials that can share a draw, materialMerge.js: equal but for colour, roughness and metalness, a relief kind or
    // a livery's mask, under hooks with no state of their own, one material with those per vertex, as parkedBatch.js does, #474)
    let mk = keys.get(mat); if (!mk) { const mode = modeOf(mat); keys.set(mat, (mk = { mode, key: mode + '|' + matKey(mat, PER_VERTEX[mode]) + '|' })); }
    const mode = mk.mode, key = mk.key + '|' + o.layers.mask;
    let p = pre.get(key); if (!p) pre.set(key, (p = { mat, mode, list: [], want: new Map() }));
    const forced = cab(o.material) !== o.material; if (forced) for (const k of Object.keys(DEFAULTS)) if (!p.want.has(k)) p.want.set(k, null);
    p.list.push({ o, g, A, flip, two, mat, forced }); for (const [k, a] of Object.entries(A)) if (!p.want.get(k)) p.want.set(k, a);
  }
  // (a geometry short of the cabin attributes its batch-mates have gets them neutral, which leaves its look as it was)
  for (const [key, p] of pre) for (const x of p.list) {
    x.A = filled(x.A, p.want, x.forced);
    const k2 = key + '|' + attrSig(x.A), o = x.o;
    let b = buckets.get(k2); if (!b) buckets.set(k2, (b = { mat: p.mat, mode: p.mode, list: [], mask: o.layers.mask }));
    b.list.push(x);
  }
  const B = { root, batches: [], entries: [], draws: 0, meshes: 0, owned: [...new Set([...U.values()].filter((m) => !U.has(m)).concat(made))] };
  for (const b of buckets.values()) {
    // (one mesh batched too: not a draw saved, but its program the batched one, shared with the rest, not a program of its own, #474)
    const mats = new Set(b.list.map((x) => x.mat)), per = mats.size > 1 ? b.mode : 'none';
    // (one material: that one. Not b.mat, the first of the group before it was split by attributes: another material
    // there (a livery's other layer mask, another colour) drew this bucket's meshes with its own: a Dragonfly's fin lost
    // its stripe)
    const mat = per === 'none' ? b.list[0].mat : sharedMaterial(b.mat, per); if (mat !== b.mat && per !== 'none') B.owned.push(mat);
    // (each source geometry with its material's per-vertex fields, doubled or mirrored if its mesh is: a shape of the batch's)
    const shapes = [], ids = new Map(), of = b.list.map((x) => {
      const A = { ...x.A, ...fieldsOf(x.mat, per) }, k = `${x.two}${x.flip}${idOf(x.g)}|` + Object.keys(A).sort().map((n) => (A[n].c ? A[n].c.join() : idOf(A[n]))).join('|'); let i = ids.get(k);
      if (i === undefined) { ids.set(k, (i = shapes.length)); shapes.push({ A, ix: x.g.index, two: x.two, turn: x.flip, mirror: x.flip }); } return i;
    });
    const batch = new Bundle(mat, shapes, of, b.mask); let id = 0;
    for (const { o, flip } of b.list) {
      B.entries.push({ o, batch, id: id++, flip, mat: o.material, geo: o.geometry, ver: o.geometry.attributes.position.version, mask: o.layers.mask });
      o.layers.mask = 0; // (it isn't drawn by itself: the batch does)
    }
    B.batches.push(batch); B.draws++; B.meshes += b.list.length;
  }
  fill(B);
  return B;
}

// B's entry k: gone from under the root, or its material or shape changed underneath: it draws itself again (craftK.js asks)
export function evict(B, k) {
  const E = B.entries, e = E[k], o = e.o; if (o.material === e.mat && o.geometry === e.geo && o.geometry.attributes.position.version === e.ver) { let q = o; while (q && q !== B.root) q = q.parent; if (q) return false; }
  o.layers.mask = e.mask; E[k] = E[E.length - 1]; E.pop(); return true;
}
// the batches' own matrices, from where the meshes stand now (what a layer is made from; each frame's are craftK.js's)
export function fill(B) {
  const root = B.root; root.updateMatrixWorld(true); _inv.copy(root.matrixWorld).invert();
  for (const e of B.entries) { _m.multiplyMatrices(_inv, e.o.matrixWorld); if (e.flip) _m.multiply(FLIP); _m.toArray(e.batch.at, e.id * 16); }
}

export function unbatchAircraft(B) {
  if (!B) return;
  for (const e of B.entries) e.o.layers.mask = e.mask;
  for (const m of B.owned || []) m.dispose();
  B.entries.length = 0; B.batches.length = 0;
}
