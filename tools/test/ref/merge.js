// What planeDetail.js mergeStatic should make, worked out from three's own objects (the JavaScript it was): for each rigid piece of the vehicle a mesh for
// each paint on it, its shapes placed in the piece's frame. Changes nothing: -> [{ on, of, near, light, mat, shapes (as ref/gather.js has them) }] and what's gone
import * as THREE from 'three';
import { KEEP, kitMaterial, kitSlot, kitSpot } from '../../../src/partDetail.js';
import { same } from '../../../src/gather.js';
const ZERO = same([0, 0]), _n = new THREE.Matrix3(), PARTS_BOGIE = (u) => u.wheels.children.length > 1 && !u.wheelsFixed;
export function mergeRef(objs, root) {
  const D = root.userData.detail, made = [], gone = [];
  for (const obj of objs) {
    if (!obj) continue;
    const u = obj.userData, rigid = new Set([obj]), skip = new Set();
    for (const c of u.controls || obj.children[0]?.userData?.controls || []) rigid.add(c.obj);
    for (const s of [...(u.slats || []), ...(u.spoilers || [])]) rigid.add(s.obj);
    for (const k of ['fan', 'strut', 'wheelsFixed', 'spike']) if (u[k]) rigid.add(u[k]);
    for (const r of u.rigid || []) rigid.add(r); // a part's own moving pieces (bike forks, swingarms, shocks)
    if (u.wheels) { if (PARTS_BOGIE(u)) rigid.add(u.wheels); else for (const c of u.wheels.children) rigid.add(c); }
    for (const k of ['flame', 'flameCore', 'bulb', 'prop']) if (u[k]) skip.add(u[k]);
    for (const dd of D?.doors || []) if (dd.gobj === obj) { skip.add(dd.well); for (const d of dd.doors) rigid.add(d.piv); }
    obj.updateMatrixWorld(true);
    for (const r of rigid) {
      const inv = r.matrixWorld.clone().invert(), m = new THREE.Matrix4(), buckets = new Map(), victims = [];
      const walk = (o) => {
        if (skip.has(o) || (o !== r && rigid.has(o)) || o.userData.isDisc || o.userData.live || o.isSkinnedMesh) return; // crew: skinned, posed every frame; live instruments (liveDisplays.js): rewritten every frame
        if (o.isMesh && o.visible && !o.isInstancedMesh) {
          const slot = kitSlot(o.material), mat = slot >= 0 ? kitMaterial() : o.material;
          const ga = o.geometry.attributes, key = mat.uuid + (o.userData.near ? 'n' : '') + (o.userData.planeLight ? 'l' : '') + (ga.cabinLight ? 'c' : '') + (ga.cabinLamp ? 'L' : ''); // (cabin-lit meshes only merge with each other: the same attributes)
          if (!buckets.has(key)) buckets.set(key, { mat, shapes: [], of: o, near: !!o.userData.near, light: !!o.userData.planeLight });
          m.multiplyMatrices(inv, o.matrixWorld);
          let g = o.geometry; if (!ga.normal) { g = g.clone(); g.computeVertexNormals(); }
          const A = { uv: ZERO, uv1: ZERO }; for (const k of KEEP) if (g.attributes[k]) A[k] = g.attributes[k]; if (slot >= 0) A.uv = kitSpot(slot);
          buckets.get(key).shapes.push({ A, ix: g.index, m: m.elements.slice(), nm: _n.getNormalMatrix(m).elements.slice(), turn: m.determinant() < 0 }); victims.push(o);
        }
        for (const c of o.children.slice()) walk(c);
      };
      walk(r);
      if (!victims.length || (victims.length < 2 && kitSlot(victims[0].material) < 0)) continue;
      gone.push(...victims); for (const q of buckets.values()) made.push({ on: r, ...q });
    }
  }
  return { made: made.filter((q) => q.shapes.some((s) => (s.ix ? s.ix.count : s.A.position.count) > 0)), gone }; // (nothing in it: gone, and nothing made)
}
