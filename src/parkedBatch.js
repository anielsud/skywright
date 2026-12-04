// The airport's parked planes, drawn in as few draw calls as their materials allow (#434). They never move, so what
// splits them into draws is only their materials: each design is one mesh per material (traffic.js parkedStatic),
// and drawn as they come, six planes were ~140 draw calls at Low, a third of the frame.
//
// Here, from what each stand holds (a material, a geometry, a pose):
//  1. one material used by several stands or designs (a twin parked twice, the kit metal every design shares) is one
//     THREE.BatchedMesh: each geometry stored once, an instance per stand. (Not InstancedMesh: its shadow-pass shader is
//     a program nothing else compiles at load, so it stalled a frame in flight; acBatch.js already compiles batching's.)
//  2. materials that differ only in colour are one material with the colour per vertex (three's vertexColors), when
//     their shader hook is known to hold no state of its own (parkSafe below). Livery skins never: their hook holds the
//     design's livery tables.
//  3. the cockpit relief materials (bubbleCockpit.js: one program, the kind picked by a uniform) are one material with
//     the kind, roughness and metalness per vertex too.
// A material on one stand only stays a plain mesh of its own, as before. Nothing changes on screen.
import * as THREE from 'three';

// bubbleCockpit.js relief(): each relief material's kind (its uRelK), for the parked planes' per-vertex copy
export const RELIEF_K = new WeakMap();

const fnId = new WeakMap(); let fnN = 0;
const idOf = (f) => { if (!fnId.has(f)) fnId.set(f, ++fnN); return fnId.get(f); };
// How a material's shader hook can be shared: 'proto' or a parkSafe tag (no state beyond the material itself: it may be
// shared by equal materials), 'relief' (its kind moves into the vertices), or its own identity (never shared).
function hookKey(m) {
  const h = m.onBeforeCompile;
  if (h === THREE.Material.prototype.onBeforeCompile) return 'proto'; // (read now: shaders.js replaces it after this module may have loaded)
  if (RELIEF_K.has(m)) return 'relief';
  if (h?.parkSafe) return 'safe:' + h.parkSafe;
  return 'fn' + idOf(h) + ':' + (m.customProgramCacheKey?.() ?? '');
}
const val = (v) => (v == null || typeof v !== 'object' ? v : v.isTexture ? 'tex:' + v.uuid : v.isColor ? v.getHex() : v.toArray ? v.toArray() : JSON.stringify(v));
// Everything about a material but its name and the per-vertex fields (skip): equal keys draw the same.
function matKey(m, skip) {
  const out = [m.type, hookKey(m), JSON.stringify(m.userData)];
  for (const k of Object.keys(m).sort()) {
    if (k === 'uuid' || k === 'id' || k === 'name' || k === 'version' || k === 'userData' || k === '_listeners' || skip.has(k) || typeof m[k] === 'function') continue;
    out.push(k + '=' + val(m[k]));
  }
  return out.join('|');
}
const PER_VERTEX = { none: new Set(), color: new Set(['color']), relief: new Set(['color', 'roughness', 'metalness']) };
const modeOf = (m) => {
  const h = hookKey(m);
  if (h === 'relief') return 'relief';
  if ((h === 'proto' || h.startsWith('safe:')) && m.color && !m.vertexColors) return 'color';
  return 'none';
};
const attrSig = (g) => Object.keys(g.attributes).sort().map((k) => { const a = g.attributes[k]; return k + a.itemSize + a.array.constructor.name; }).join(',') + (g.index ? '|i' : '|-');

// One material for a group that differs only in its per-vertex fields: the first one's copy with those moved into the
// vertices (color: vertexColors; relief: its kind, roughness and metalness, read from attributes by its shader).
function sharedMaterial(src, mode) {
  const m = src.clone(); m.name = (src.name || src.type) + ' (parked)';
  m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey; // (clone doesn't copy them)
  m.color.set(0xffffff); m.vertexColors = true;
  if (mode === 'relief') {
    const hook = src.onBeforeCompile;
    m.onBeforeCompile = function (sh, r) {
      hook.call(this, sh, r);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float relK; attribute vec2 relRM; varying float vRelK; varying vec2 vRelRM;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRelK = relK; vRelRM = relRM;');
      /* (not #define roughness: that renames three's material.roughness too, and the program fails to link. The relief
         materials have no roughness or metalness maps, so those two chunks are just the uniform read) */
      sh.fragmentShader = sh.fragmentShader.replace('uniform float uRelK;', 'varying float vRelK; varying vec2 vRelRM;\n#define uRelK vRelK')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRelRM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRelRM.y;');
    };
    m.customProgramCacheKey = () => 'relief2-bub-parked';
  }
  return m;
}
// a geometry's attributes as they are, plus its material's per-vertex fields (the arrays shared, not copied: the
// batch copies what it draws)
function withFields(g, mat, mode) {
  if (mode === 'none') return g;
  const out = new THREE.BufferGeometry(), n = g.attributes.position.count;
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a);
  if (g.index) out.setIndex(g.index);
  const fill = (size, vals) => { const a = new Float32Array(n * size); for (let i = 0; i < n; i++) a.set(vals, i * size); return new THREE.BufferAttribute(a, size); };
  out.setAttribute('color', fill(3, [mat.color.r, mat.color.g, mat.color.b])); // (linear, as three reads vertex colours)
  if (mode === 'relief') { out.setAttribute('relK', fill(1, [RELIEF_K.get(mat)])); out.setAttribute('relRM', fill(2, [mat.roughness, mat.metalness])); }
  return out;
}

// placed: [{ o }] each stand's parked plane (a group of meshes, already posed on its stand). Returns { objects, dispose }.
export function batchParked(placed) {
  const buckets = new Map();
  for (const o of placed) {
    o.updateMatrixWorld(true);
    o.traverse((c) => {
      if (!c.isMesh || !c.visible) return;
      const mat = c.material, mode = modeOf(mat), g = c.geometry;
      const key = mode + '|' + matKey(mat, PER_VERTEX[mode]) + '|' + (c.castShadow ? 1 : 0) + (c.receiveShadow ? 1 : 0) + '|' + attrSig(g);
      let b = buckets.get(key); if (!b) buckets.set(key, (b = { mode, items: [] }));
      b.items.push({ mat, g, m: c.matrixWorld.clone(), cast: c.castShadow, recv: c.receiveShadow });
    });
  }
  const objects = [], owned = [];
  for (const { mode, items } of buckets.values()) {
    const { cast, recv } = items[0];
    if (items.length === 1) { // one stand, one material: a mesh of its own, as before
      const { mat, g, m } = items[0], mesh = new THREE.Mesh(g, mat);
      m.decompose(mesh.position, mesh.quaternion, mesh.scale); mesh.castShadow = cast; mesh.receiveShadow = recv; mesh.name = 'parked';
      objects.push(mesh); continue;
    }
    const mats = new Set(items.map((x) => x.mat)), mat = mats.size > 1 ? sharedMaterial(items[0].mat, mode) : items[0].mat;
    if (mat !== items[0].mat) owned.push(mat);
    const per = mats.size > 1 ? mode : 'none', geos = new Map(); // (source geometry and material -> the geometry the batch gets)
    let nv = 0, ni = 0;
    for (const x of items) {
      const k = x.g.uuid + '|' + x.mat.uuid; if (geos.has(k)) continue;
      const g = withFields(x.g, x.mat, per); geos.set(k, { g, id: -1 }); nv += g.attributes.position.count; ni += g.index ? g.index.count : 0;
    }
    const batch = new THREE.BatchedMesh(items.length, nv, ni || undefined, mat);
    batch.castShadow = cast; batch.receiveShadow = recv; batch.sortObjects = !!mat.transparent; batch.name = 'parked';
    /* (no per-instance culling: the shadow pass culls the instances to the shadow camera, which follows the player, and
       the main pass drew what that left, so at Medium+ a parked plane out of the player's shadow range vanished. The
       batch as a whole is still culled; per instance it saved nothing at six planes) */
    batch.perObjectFrustumCulled = false;
    for (const e of geos.values()) e.id = batch.addGeometry(e.g);
    for (const x of items) batch.setMatrixAt(batch.addInstance(geos.get(x.g.uuid + '|' + x.mat.uuid).id), x.m);
    objects.push(batch); owned.push(batch);
  }
  return { objects, dispose: () => owned.forEach((x) => x.dispose()) };
}
