// Ground contact against built structures (stunt ramps, loops, banked turns...), on top of the terrain height query.
//
// A CollisionMesh is a triangle soup in a dense 3D grid (built once): wheel rays and hull points only test the
// triangles in the few cells they touch. Triangles are one-sided: the normal points out of the solid, to the side you
// drive on, so a wheel ray hits a loop's deck from inside it, upside down, and never the back of anything.
// Every triangle has a depth: how far behind its face a point still counts as inside (a thin loop deck: its thickness;
// a ramp: about a metre), so hull points are pushed out of the nearest face.
//
// groundUnder() and groundAtPoint() are what the flight model calls: the terrain (env.groundAt) as before, and a
// structure's surface where one is nearer. Without structures nearby (env.surfRay/surfPoint return null) they return
// exactly what env.groundAt did, so physics away from structures is unchanged.
import * as THREE from 'three';

export const SURFACES = ['runway', 'sand', 'rock', 'grass', 'slick']; // surface types a triangle can have (ids index this; 'slick': a wet ramp a hull slides up (waterPark.js))

export class CollisionMesh {
  constructor(cell = 4) { this.cell = cell; this.raw = []; this.n = 0; }
  // add a triangle (corners copied); type: index into SURFACES; depth: metres behind the face that are still inside;
  // na/nb/nc (optional): smooth vertex normals, so wheels roll round a curved deck instead of bumping over its facets
  tri(a, b, c, type = 0, depth = 1, na = null, nb = null, nc = null) {
    const e1x = b.x - a.x, e1y = b.y - a.y, e1z = b.z - a.z, e2x = c.x - a.x, e2y = c.y - a.y, e2z = c.z - a.z;
    let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; // degenerate
    nx /= l; ny /= l; nz /= l;
    this.raw.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, type, depth);
    for (const v of [na, nb, nc]) if (v && v.x * nx + v.y * ny + v.z * nz > 0.2) this.raw.push(v.x, v.y, v.z); else this.raw.push(nx, ny, nz);
    this.n++;
  }
  build() { this.raw = Float64Array.from(this.raw); return this; } // (done: its grid is made where it is asked about, kern/world.h shapeOf)
}

const _o = new THREE.Vector3();
const LIFT = 0.4; // wheel rays start this far above the strut top, so a fully compressed wheel still finds the deck it sits on
// What a wheel strut from `top` along `down` (unit, world) stands on within `reach`: env.groundAt's result plus
// d (distance along the strut to the surface). A structure's surface wins where it is nearer than the terrain.
export function groundUnder(env, top, down, reach) {
  const g = env.groundAt(top.x, top.z, top.y);
  const cosd = Math.max(0.35, -down.dot(g.n));
  g.d = (top.y - g.h) / cosd;
  if (env.surfRay) {
    const lim = Math.min(g.d, reach) + LIFT;
    if (lim > 0) {
      const s = env.surfRay(_o.copy(top).addScaledVector(down, -LIFT), down, lim);
      // (a face nearly side-on to the strut, the riser of a step or a ramp's side, is no ground to stand on: a wheel ray
      // clipping it read as a landing at the full closing speed and snapped the gear (a bike at a 24 cm step onto the
      // canyon jump's run-up, at 33 m/s). The body's hull points meet such faces as a hit instead.)
      if (s && -down.dot(s.n) > 0.35) { g.d = s.t - LIFT; g.n = s.n.clone(); g.type = s.type; g.stunt = true; }
    }
  }
  return g;
}
// The ground for a hull point p: env.groundAt's result, or, where p is inside a structure, a stand-in whose h puts the
// penetration (h - p.y) right and whose n is the face's normal (g.stunt = true; push p out along n, not up).
// Under water a structure still counts: the foot of a floating ramp (waterPark.js) or a slipway is solid below the surface.
export function groundAtPoint(env, p) {
  const g = env.groundAt(p.x, p.z, p.y);
  if ((p.y <= g.h && g.type !== 'water') || !env.surfPoint) return g;
  const s = env.surfPoint(p);
  return s ? { h: p.y + s.pen, n: s.n.clone(), type: s.type, stunt: true } : g;
}
