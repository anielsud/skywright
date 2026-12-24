// What a seat says is round it, as shapes: what the posture keeps the body clear of (handed to kern/crew.h by crewK.js) and,
// for those the crew sits inside, the space of the cockpit (interior.js).
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- cockpit obstacles ----------
// A seat may declare what's round it (seat.obstacles, in part coordinates like the seat itself), and the posture solve
// keeps the body clear of it (kern/crew.h):
//   { plane: [nx, ny, nz], at: [x, y, z] }   the body stays on the side the normal points to (a floor, a wall)
//   { box: [cx, cy, cz], size: [sx, sy, sz], rot?: [rx, ry, rz] }   a solid box (a panel, a console; rot: Euler XYZ)
//   { capsule: [[ax, ay, az], [bx, by, bz]], r }   a solid rod (a column, a frame tube)
//   { inside: [[z, w, h, yc, n?, wb?], ...], ex?, ey?, below?, wBelow?, top? }   a space the body stays inside (a
//      canopy, a cab, a bubble), centred on x = 0: its cross-section at z (rows in z order, interpolated; no constraint
//      outside their range) is |x / w|^ex + |(y - yc) / h|^ey <= 1 (an ellipse by default; a row's n sets both
//      exponents; w = 0 closes it there). Below yc it goes on down as vertical walls (below: 'walls', the default, wb
//      apart or wBelow x as wide) or mirrors ('mirror': an ellipsoid); above `top` it is open (a well's walls stop at
//      the coaming).
//   { well: [ring, ring, ...] }   a well the body stays inside (a cockpit tub): rings of [x, y, z] points round its wall,
//      the top ring first, each with as many points (point k of each ring on one line down the wall). Inside it, at a
//      height, its section is the polygon through each line's point there (a line's top point above it: the wall goes
//      on straight up, as the canopy's skirt does); above every ring's top and below its bottom it is open.
// Each may also name the body parts it concerns (parts: any of head, torso, arms, hands, legs, feet; all by default), a
// margin (the clearance wanted, rig metres; 2 cm for the head, 1 cm otherwise) and a name (for clearance reports).
// A seat that declares obstacles also gets its own controls' levers as obstacles for the legs (stick, throttle, yoke
// column), from where the controls put them.
export function prepObstacle(d) {
  const o = { name: d.name || '', parts: d.parts || null, margin: d.margin };
  if (d.plane) { o.k = 'plane'; o.n = V(...d.plane).normalize(); o.d = o.n.dot(V(...d.at)); }
  else if (d.box) { o.k = 'box'; o.c = V(...d.box); o.h = V(...d.size).multiplyScalar(0.5); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(d.rot || [0, 0, 0]))); o.ax = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)].map((a) => a.applyQuaternion(q)); }
  else if (d.capsule) { o.k = 'cap'; o.a = V(...d.capsule[0]); o.b = V(...d.capsule[1]); o.r = d.r || 0; }
  else if (d.well) { o.k = 'well'; o.rings = d.well; o.y0 = Math.min(...d.well.at(-1).map((p) => p[1])); o.y1 = Math.max(...d.well[0].map((p) => p[1])); o.xz = new Float64Array(d.well[0].length * 2);
    const R0 = d.well[0], n = R0.length; o.cx = R0.reduce((a, p) => a + p[0], 0) / n; o.cz = R0.reduce((a, p) => a + p[2], 0) / n; o.ang = R0.map((p) => Math.atan2(p[0] - o.cx, p[2] - o.cz)); o.bx = Float64Array.from(o.ang, Math.sin); o.bz = Float64Array.from(o.ang, Math.cos); }
  else if (d.inside) { o.k = 'tube'; o.rows = d.inside; o.ex = d.ex ?? 2; o.ey = d.ey ?? 2; o.below = d.below || 'walls'; o.wBelow = d.wBelow ?? 1; o.top = d.top ?? Infinity; }
  return o;
}
