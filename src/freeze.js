// Static parts of a World, their matrices made once (World: the terrain core, the road tiles, the shore water, the
// city's buildings and landmarks; the baked layout's chunks). three.js otherwise visits every object every frame for its
// world matrix: even with matrixAutoUpdate and matrixWorldAutoUpdate off it still walks all of their children (r170
// Object3D.updateMatrixWorld), ~4.5k objects at New York, ~1.5 ms of a 4x-throttled frame, #469.
//  - freeze(root): every object under root has its matrix and world matrix made now; root's updateMatrixWorld then does
//    nothing unless forced (a parent that moved: none of the World's do), so the frame's walk stops at it.
//  - onAdd: what's added later, to root or anything under it, made as it's added. Nothing under a frozen root may be
//    moved after it's added (a change made with updateMatrix() isn't seen).
export function freeze(root, onAdd = false) {
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  root.updateMatrixWorld(true);
  const walk = root.updateMatrixWorld; root.updateMatrixWorld = function (force) { if (force) walk.call(this, force); };
  if (onAdd) hookAdd(root);
}
function hookAdd(g) {
  if (g.add.frozen) return;
  const add = g.add, f = function (...objs) { const r = add.apply(this, objs); for (const o of objs) { o.traverse((x) => { x.updateMatrix(); x.matrixAutoUpdate = false; hookAdd(x); }); o.updateMatrixWorld(true); } return r; };
  f.frozen = true; g.add = f;
  for (const c of g.children) hookAdd(c);
}
