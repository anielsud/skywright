// The airport's parked planes, drawn in as few draw calls as their materials allow (#434). They never move, so what
// splits them into draws is only their materials: each design is one mesh per material (traffic.js parkedStatic),
// and drawn as they come, six planes were ~140 draw calls at Low, a third of the frame.
//
// Here, from what each stand holds (a material, a geometry, a pose):
//  1. one material used by several stands or designs (a twin parked twice, the kit metal every design shares) is one
//     THREE.BatchedMesh: each geometry stored once, an instance per stand. (Not InstancedMesh: its shadow-pass shader is
//     a program nothing else compiles at load, so it stalled a frame in flight; acBatch.js already compiles batching's.)
//  2. materials that can share a draw (materialMerge.js: equal but for colour, roughness and metalness, or a relief
//     kind, under hooks with no state of their own) are one material with those per vertex. Livery skins never: their
//     hook holds the design's livery tables.
// A material on one stand only stays a plain mesh of its own, as before. Nothing changes on screen.
import * as THREE from 'three';
import { matKey, modeOf, PER_VERTEX, attrSig, sharedMaterial, withFields } from './materialMerge.js';
import { freeOnUpload } from './gpuFree.js';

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
    /* (written once: each geometry's bounds (BatchedMesh keeps them once worked out), then its arrays let go once uploaded, gpuFree.js) */
    { const sp = new THREE.Sphere(); for (const e of geos.values()) batch.getBoundingSphereAt(e.id, sp); freeOnUpload(batch.geometry); }
    objects.push(batch); owned.push(batch);
  }
  return { objects, dispose: () => owned.forEach((x) => x.dispose()) };
}
