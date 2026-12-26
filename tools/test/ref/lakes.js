// RealScenery.buildLakes's points and triangles (src/realBuildings.js) as they were before only kern/paint.cpp made them (tools/test/paintkern.js).
import * as THREE from 'three';

const inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a.y > z) !== (b.y > z) && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
/* whether (x, z) is more than r from every edge */
const clearOf = (P, x, z, r) => { for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[j], b = P[i], ax = a.x - x, az = a.y - z, bx = b.x - x, bz = b.y - z; if ((ax > r && bx > r) || (ax < -r && bx < -r) || (az > r && bz > r) || (az < -r && bz < -r)) continue; const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / (dx * dx + dz * dz || 1))), u = ax + dx * t, v = az + dz * t; if (u * u + v * v <= r * r) return false; } return true; };

// RealScenery.buildLakes's points and triangles (kern/paint.cpp made the same): { P: x, z, index, at: where each lake's points start }
export function lakesJS(rings, step, most) {
  const pts = [], index = [], at = [];
  for (const flat of rings) {
    const P = [], o = pts.length / 2; at.push(o); for (let k = 0; k < flat.length; k += 2) P.push(new THREE.Vector2(flat[k], flat[k + 1]));
    if (P.length > 2 && P[0].equals(P[P.length - 1])) P.pop();
    if (P.length < 3) continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.y); z1 = Math.max(z1, p.y); }
    const st = Math.max(step, Math.sqrt((x1 - x0) * (z1 - z0) / most)), S = [];
    for (let z = z0 + st / 2; z < z1; z += st) for (let x = x0 + st / 2; x < x1; x += st) if (inPoly(P, x, z) && clearOf(P, x, z, st * 0.35)) S.push([new THREE.Vector2(x, z)]);
    const all = P.concat(S.map((h) => h[0])); for (const p of all) pts.push(p.x, p.y);
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(P, S)) { const up = (all[b].y - all[a].y) * (all[c].x - all[a].x) - (all[b].x - all[a].x) * (all[c].y - all[a].y) > 0; index.push(o + a, o + (up ? b : c), o + (up ? c : b)); }
  }
  at.push(pts.length / 2); return { P: Float64Array.from(pts), index: Uint32Array.from(index), at: Int32Array.from(at) };
}

