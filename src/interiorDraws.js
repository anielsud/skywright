// The player's plane's cockpit interior in fewer draw calls (#434). Run once, on the plane's first visual frame (after
// the cabin light bake and SonicFX's heat copies), before acBatch.js batches what is left.
//
//  1. What is inside a crewed part's interior (interior.js interiorOf: every vertex inside the volume the crew sits in)
//     casts its shadow only while the camera is in the cockpit (Aircraft.setInsideView): from outside, a shadow cast inside
//     the cockpit is behind the glass and the skin. Its meshes are tagged userData.inside, the casters userData.innerShadow
//     (acBatch keeps those in batches of their own, so a batch's shadow can be switched as a whole). The nav lights' lenses
//     (a glowing bulb a few pixels across) cast none at all.
//  2. A crewed part's meshes on one rigid piece (same parent, same local pose: nothing to move) whose materials can share
//     a draw (materialMerge.js: equal but for colour, roughness and metalness, or for a relief kind) are merged into one
//     mesh: the interior's, the outside's (shell, frame, coaming) and the close-range detail's (planeDetail.js DetailLOD
//     shows it near the camera) each among their own, so the interior's shadows and the detail's visibility still switch
//     as before. They never move against each other, so the merge is static: no per-frame cost.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/addons/BufferGeometryUtils.js';
import { interiorOf } from './interior.js';
import { matKey, modeOf, PER_VERTEX, attrSig, sharedMaterial, withFields } from './materialMerge.js';

const TOL = 0.005; // m (part frame): a vertex this far outside the interior still counts (linings lie on its boundary)
/* A seat cushion or a console's lip pokes a little past the interior volume (seat leather: 14 of 959 vertices, 1.3 cm out).
   Interior: at most OUT_SHARE of its vertices outside, none further than REACH. (The canopy frame, 22% inside, and the
   cockpit's outer shell, 26%, are not.) */
const OUT_SHARE = 0.1, REACH = 0.08;
const _m = new THREE.Matrix4(), _v = new THREE.Vector3();

// can this mesh be merged with others at all? (plain, opaque, one material, no per-object hooks; shown, unless it is
// close-range detail, which DetailLOD may have hidden for now)
const plain = (o) => o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.isBatchedMesh && (o.visible || o.userData.near) && !o.userData.live && !o.userData.isDisc && !o.userData.planeLight
  && !Array.isArray(o.material) && !o.material.transparent && o.renderOrder === 0 && !o.material.clippingPlanes?.length
  && o.onBeforeRender === THREE.Object3D.prototype.onBeforeRender && o.geometry?.attributes?.position && o.geometry.groups.length <= 1
  && !o.geometry.morphAttributes?.position && !Object.values(o.geometry.attributes).some((a) => a.isInterleavedBufferAttribute);

export function prepInterior(ac) {
  const stats = { inside: 0, casters: 0, merged: 0, into: 0 };
  ac.root.updateMatrixWorld(true); // (before interiorOf: its bounds come from the meshes' world matrices, stale on the first visual frame)
  for (const p of ac.parts) {
    const obj = p.obj; if (!obj) continue;
    if (obj.userData.bulb) obj.userData.bulb.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    if (!obj.userData.seats?.length && !obj.userData.interior?.length) continue;
    let I = null; try { I = interiorOf(obj); } catch (e) { console.warn('interiorDraws', e); }
    if (!I) continue;
    const inv = obj.matrixWorld.clone().invert();
    const inside = [];
    obj.traverse((c) => {
      if (!c.isMesh || c.isSkinnedMesh || c.userData.near || !c.geometry?.attributes?.position) return;
      const P = c.geometry.attributes.position; _m.multiplyMatrices(inv, c.matrixWorld);
      let out = 0; const most = P.count * OUT_SHARE;
      for (let i = 0; i < P.count; i++) { const f = I.f(_v.fromBufferAttribute(P, i).applyMatrix4(_m)); if (f < -REACH || (f < -TOL && ++out > most)) return; } // (not interior)
      c.userData.inside = true; inside.push(c); stats.inside++;
    });
    const all = []; obj.traverse((c) => { if (c.isMesh) all.push(c); });
    stats.merged += merge(all, stats, ac.root.userData.detail?.lod);
    obj.traverse((c) => { if (c.isMesh && c.userData.inside && c.castShadow) { c.userData.innerShadow = true; c.castShadow = false; stats.casters++; } }); // (off until setInsideView says the camera is in the cockpit)
  }
  return stats;
}

function merge(meshes, stats, lod) {
  const groups = new Map();
  for (const o of meshes) {
    if (!plain(o)) continue;
    const mode = modeOf(o.material);
    const key = o.parent.uuid + '|' + o.matrix.elements.map((x) => x.toFixed(6)).join(',') + '|' + o.layers.mask + '|' + (o.userData.inside ? 'in' : 'out') + (o.userData.near ? '|near' : '') + '|' + mode + '|' + matKey(o.material, PER_VERTEX[mode])
      + '|' + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0) + '|' + attrSig(o.geometry);
    let g = groups.get(key); if (!g) groups.set(key, (g = { mode, list: [] }));
    g.list.push(o);
  }
  let n = 0;
  for (const { mode, list } of groups.values()) {
    if (list.length < 2) continue;
    const mats = new Set(list.map((o) => o.material)), first = list[0];
    const mat = mats.size > 1 ? sharedMaterial(first.material, mode) : first.material, per = mats.size > 1 ? mode : 'none';
    let geo; try { geo = mergeGeometries(list.map((o) => withFields(o.geometry, o.material, per))); } catch (e) { geo = null; }
    if (!geo) continue;
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(first.position); m.quaternion.copy(first.quaternion); m.scale.copy(first.scale);
    m.castShadow = first.castShadow; m.receiveShadow = first.receiveShadow; m.layers.mask = first.layers.mask;
    m.userData = { ...first.userData, mergedFrom: list.length }; m.name = 'interior (merged)';
    m.visible = first.visible; first.parent.add(m); for (const o of list) o.parent.remove(o);
    if (first.userData.near && lod) { lod.items = lod.items.filter((x) => !list.includes(x)); lod.items.push(m); } // (DetailLOD shows and hides it now)
    n += list.length; stats.into++;
  }
  return n;
}
