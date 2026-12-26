// src/collide.js CollisionMesh.placed as it was in JavaScript (kern/sitesBuild.h sbStand now), for the references here and tools/test/sitesk.js
import { CollisionMesh } from '../../../../src/collide.js';
// a stored model's triangles (a: raw's 20 numbers each, in the model's own frame), standing at O, turned about y (c, s: its cosine and sine)
export function placed(a, O, c, s) {
  const m = new CollisionMesh(), r = (m.raw = Float64Array.from(a)); m.n = a.length / 20;
  for (let i = 0; i < r.length; i += 20) {
    for (let k = i; k < i + 9; k += 3) { const x = r[k], z = r[k + 2]; r[k] = O.x + (x * c + z * s); r[k + 1] += O.y; r[k + 2] = O.z + (-x * s + z * c); }
    for (let k = i + 11; k < i + 20; k += 3) { const x = r[k], z = r[k + 2]; r[k] = x * c + z * s; r[k + 2] = -x * s + z * c; }
  }
  return m;
}
