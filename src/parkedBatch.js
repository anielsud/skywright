// The airport's parked planes, drawn in as few draw calls as their materials allow (#434). They never move, so what
// splits them into draws is only their materials: each design is one mesh per material (traffic.js parkedStatic),
// and drawn as they come, six planes were ~140 draw calls at Low, a third of the frame.
//
// Here, from what each stand holds (a material, a geometry, a pose), a Bundle per material (bundle.js), each shape once, a piece
// a stand, in the world's coordinates. Materials that can share a draw (materialMerge.js: equal but for colour, roughness and
// metalness, or a relief kind, under hooks with no state of their own) are one with those per vertex; livery skins never:
// their hook holds the design's livery tables.
import { matKey, modeOf, PER_VERTEX, attrSig, sharedMaterial, fieldsOf } from './materialMerge.js';
import { Bundle } from './bundle.js';

// placed: [{ o }] each stand's parked plane (a group of meshes, already posed on its stand). Returns { objects, dispose }.
export function batchParked(placed) {
  const buckets = new Map();
  for (const o of placed) {
    o.updateMatrixWorld(true);
    o.traverse((c) => {
      if (!c.isMesh || !c.visible) return;
      const mat = c.material, mode = modeOf(mat), g = c.geometry, key = mode + '|' + matKey(mat, PER_VERTEX[mode]) + '|' + attrSig(g.attributes);
      let b = buckets.get(key); if (!b) buckets.set(key, (b = { mode, items: [] }));
      b.items.push({ mat, g, m: c.matrixWorld });
    });
  }
  const objects = [], owned = [];
  for (const { mode, items } of buckets.values()) {
    const mats = new Set(items.map((x) => x.mat)), per = mats.size > 1 ? mode : 'none', mat = mats.size > 1 ? sharedMaterial(items[0].mat, mode) : items[0].mat; if (mat !== items[0].mat) owned.push(mat);
    const ids = new Map(), geos = [], of = items.map((x) => { const k = x.g.uuid + '|' + x.mat.uuid; let i = ids.get(k); if (i === undefined) { ids.set(k, (i = geos.length)); geos.push({ A: { ...x.g.attributes, ...fieldsOf(x.mat, per) }, ix: x.g.index }); } return i; });
    const B = new Bundle(mat, geos, of); items.forEach((x, i) => x.m.toArray(B.at, i * 16)); if (B.own) B.geometry.userData.freeOnUpload = true; /* (its arrays let go once the renderer has them: gpuFree.js coreSent) */ objects.push(B);
  }
  return { objects, dispose: () => owned.forEach((x) => x.dispose()) };
}
