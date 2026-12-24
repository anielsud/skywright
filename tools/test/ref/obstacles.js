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
// a tube's cross-section at z: [w, h, yc, n, wb] (null outside its rows; one shared array, read it at once)
const _sec = [0, 0, 0, null, null];
function tubeSection(o, z) {
  const R = o.rows, n = R.length; if (z < R[0][0] || z > R[n - 1][0]) return null;
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (R[m][0] < z) lo = m; else hi = m; } // (rows in z order)
  const a = R[lo], b = R[hi], t = (z - a[0]) / (b[0] - a[0] || 1), f = (k) => (a[k] ?? 0) + ((b[k] ?? 0) - (a[k] ?? 0)) * t;
  _sec[0] = f(1); _sec[1] = f(2); _sec[2] = f(3); _sec[3] = a[4] != null ? f(4) : null; _sec[4] = a[5] != null ? f(5) : null; return _sec;
}
// how far a point (x, y) is inside a section (negative: outside), to first order (exact for a circle, and near the edge)
function sectionClear(o, sec, x, y) {
  if (y > o.top) return Infinity;
  let [w, h, yc, n, wb] = sec, yy = y - yc; const ex = n ?? o.ex, ey = n ?? o.ey;
  if (yy < 0) { if (o.below === 'walls') { yy = 0; w = wb ?? w * o.wBelow; } else yy = -yy; }
  if (w < 1e-4 || h < 1e-4) return -Math.hypot(x, yy); // (closed here)
  const ax = Math.abs(x) / w, ay = yy / h, lim = Math.min(w, h);
  if (ex === 2 && ey === 2) { const G = Math.hypot(ax, ay); return G < 1e-6 ? lim : Math.min(lim, (1 - G) / Math.max(Math.hypot(ax / w, ay / h) / G, 1e-6)); } // (an ellipse)
  const F = ax ** ex + ay ** ey, m = (ex + ey) / 2;
  if (F < 1e-12) return lim;
  const k = F ** (1 / m - 1) / m, gx = (k * ex * ax ** (ex - 1)) / w, gy = (k * ey * ay ** (ey - 1)) / h;
  return Math.min(lim, (1 - F ** (1 / m)) / Math.max(Math.hypot(gx, gy), 1e-6));
}
// A sphere (centre c, radius r, part space) against an obstacle: the gap between them (negative: how deep it is in).
// A sphere inside a tube: its slices at z - r .. z + r, each a disc inside that z's section.
const _ov = V();
const SLICES = [0, -0.5, 0.5, -1, 1], SLICES3 = [0, -1, 1];
export function obstacleClear(o, c, r, coarse = false) {
  if (o.k === 'plane') return o.n.dot(c) - o.d - r;
  if (o.k === 'box') {
    _ov.copy(c).sub(o.c); let out = 0, inn = -Infinity;
    for (let i = 0; i < 3; i++) { const q = Math.abs(_ov.dot(o.ax[i])) - o.h.getComponent(i); if (q > 0) out += q * q; inn = Math.max(inn, q); }
    return (out > 0 ? Math.sqrt(out) : inn) - r;
  }
  if (o.k === 'cap') {
    const abx = o.b.x - o.a.x, aby = o.b.y - o.a.y, abz = o.b.z - o.a.z, L2 = abx * abx + aby * aby + abz * abz || 1;
    const t = clamp(((c.x - o.a.x) * abx + (c.y - o.a.y) * aby + (c.z - o.a.z) * abz) / L2, 0, 1);
    return Math.hypot(c.x - o.a.x - abx * t, c.y - o.a.y - aby * t, c.z - o.a.z - abz * t) - o.r - r;
  }
  if (o.k === 'well') return wellClear(o, c, r);
  let best = Infinity;
  for (const f of coarse ? SLICES3 : SLICES) { const sec = tubeSection(o, c.z + f * r); if (sec) best = Math.min(best, sectionClear(o, sec, c.x, c.y) - r * Math.sqrt(1 - f * f)); }
  return best;
}
// A sphere in a well: its centre's height's section (each wall line's point there), the distance to the polygon's edges
// (negative outside it) less the radius
const _wellKs = new Int32Array(9);
function wellClear(o, c, r) {
  if (c.y > o.y1 || c.y < o.y0) return Infinity;
  const R = o.rings, n = R[0].length, xz = o.xz, col = (k) => { // wall line k's point at the centre's height
    let x = R[0][k][0], z = R[0][k][2];
    if (c.y < R[0][k][1]) for (let j = 1; j < R.length; j++) { const a = R[j - 1][k], b = R[j][k]; if (c.y >= b[1] || j === R.length - 1) { const t = clamp((a[1] - c.y) / (a[1] - b[1] || 1), 0, 1); x = a[0] + (b[0] - a[0]) * t; z = a[2] + (b[2] - a[2]) * t; break; } }
    xz[k * 2] = x; xz[k * 2 + 1] = z;
  };
  // only the wall near the point's bearing from the well's middle (the section is near enough star-shaped round it): the
  // nearest edge is among them, and whether the point is inside is which side of the edge it crosses
  // (the nearest bearing: the wall line whose direction from the middle has the largest dot product with the point's)
  const qx = c.x - o.cx, qz = c.z - o.cz; let k0 = 0, best = -Infinity;
  for (let k = 0; k < n; k++) { const d = o.bx[k] * qx + o.bz[k] * qz; if (d > best) { best = d; k0 = k; } }
  const W = Math.min(4, n >> 1), ks = _wellKs; let nk = 0; for (let i = -W; i <= W; i++) { const k = (k0 + i + n) % n; ks[nk++] = k; col(k); }
  let d2 = Infinity, inside = true;
  for (let i = 1; i < nk; i++) {
    const ja = ks[i - 1], jb = ks[i], ax = xz[ja * 2], az = xz[ja * 2 + 1], ex = xz[jb * 2] - ax, ez = xz[jb * 2 + 1] - az;
    const t = clamp(((c.x - ax) * ex + (c.z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1), dx = c.x - ax - ex * t, dz = c.z - az - ez * t, dd = dx * dx + dz * dz;
    if (dd < d2) { d2 = dd; inside = (ex * (c.z - az) - ez * (c.x - ax)) * (ex * (o.cz - az) - ez * (o.cx - ax)) >= 0; } // (on the middle's side of it)
  }
  return (inside ? 1 : -1) * Math.sqrt(d2) - r;
}
