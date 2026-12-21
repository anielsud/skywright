// Memory (the flight's steady footprint at Low): a static geometry's CPU arrays let go once three has them on the GPU.
// three keeps every attribute's array after uploading it; for a mesh nobody reads again (a road tile's ribbons, the
// moored boats, the rail beds) that is the same bytes twice: once in JS, once in the driver (on the tablet the same RAM).
// freeOnUpload(g): each attribute's and the index's array replaced by an empty one of its type as three uploads it (as
// realCity.js / farCity.js already do for the city). First its bounds, from the full arrays (frustum culling, the
// layout's cover test read them later; three works them out only when they are null). New mode: three never uploads
// these, so nothing is freed there (its layers send the arrays themselves).
// Not for: a geometry shared with a later flight (a session cache, cloned), written again (needsUpdate), raycast,
// merged or simplified after it is drawn, or skinned (bounds from its vertices every frame).
// A lost and restored WebGL context finds these empty: main.js restarts the game then (as New does).
import * as THREE from 'three';
import { FB } from './frameBudget.js';

export function freeOnUpload(g) {
  if (!g) return g;
  const free = function () { if (!g.boundingBox) g.computeBoundingBox(); if (!g.boundingSphere) g.computeBoundingSphere(); this.array = new this.array.constructor(0); g.userData.sent = true; };
  for (const a of Object.values(g.attributes)) if (!a.isInterleavedBufferAttribute) a.onUpload(free);
  if (g.index) g.index.onUpload(free);
  g.userData.freeOnUpload = true;
  return g;
}
// freeBatchWhenBounded(B, ids, later): the same for a BatchedMesh written once (the street traffic, the parked planes),
// once each of its geometries' bounds is worked out: BatchedMesh works one out from these arrays the first time it culls
// an instance of it, and keeps it. All at once that was ~40 ms on a Mac for New York's traffic (238k vertices), so a
// few at a time as World.later jobs (later: its list, each call within FB.later's ms as the other jobs), then the
// arrays let go: now if three has them, else as it uploads them.
export function freeBatchWhenBounded(B, ids, later) {
  const g = B?.geometry; if (!g) return;
  const A = [...Object.values(g.attributes), g.index].filter((a) => a && !a.isInterleavedBufferAttribute), sp = new THREE.Sphere(); let i = 0;
  for (const a of A) a.onUpload(function () { g.userData.sent = true; });
  g.userData.freeOnUpload = true;
  const job = () => {
    const t0 = performance.now(); while (i < ids.length) { B.getBoundingSphereAt(ids[i++], sp); if (performance.now() - t0 > FB.later) break; } /* (one at least a call) */
    if (i < ids.length) { later.push(job); return; }
    if (!g.boundingBox) g.computeBoundingBox(); if (!g.boundingSphere) g.computeBoundingSphere();
    const free = function () { this.array = new this.array.constructor(0); g.userData.sent = true; };
    for (const a of A) { if (g.userData.sent) a.array = new a.array.constructor(0); else a.onUpload(free); }
  };
  later.push(job);
}
// freeTexOnUpload(t): the same for a data texture's pixels (t.image { data, width, height }), once three has uploaded
// them (onUpdate). Only for a texture nobody writes again (needsUpdate): a city's land cover (World.coverTex). An image
// that is not a data array (an ImageBitmap) is left alone.
export function freeTexOnUpload(t) {
  if (!t || t.userData.freeOnUpload || !t.image?.data) return t;
  t.userData.freeOnUpload = true; const was = t.onUpdate;
  t.onUpdate = function (x) { was?.call(this, x); const im = t.image; if (im?.data?.length) t.image = { data: new im.data.constructor(0), width: im.width, height: im.height }; t.userData.sent = true; };
  return t;
}
// (the regression guard, tools/test/jobs/nyc.js: of the meshes under root, how many were set to free and were drawn,
// how many of those still hold a CPU array, and how many meshes were never set to free at all)
export function freeStats(root) {
  const r = { meshes: 0, set: 0, sent: 0, held: 0 };
  root?.traverse((o) => { if (!o.isMesh || o.isInstancedMesh || !o.geometry) return; const g = o.geometry; r.meshes++; if (!g.userData.freeOnUpload) return; r.set++;
    if (!g.userData.sent) return; r.sent++; if (Object.values(g.attributes).some((a) => a.array?.length) || g.index?.array.length) r.held++; });
  return r;
}
