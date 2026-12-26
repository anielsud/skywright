// A crewed part's inside, as the parts declare it (part.userData.interior, or what their seats say is round them: parts.js): a depth (> 0 inside), for meshcheck.js to ask which of two
// overlapping things is hidden. The game's own cutting of what shows inside is kern/build/inside.h.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), MARGIN = 0.006, WELL_SLACK = 0.007, CONTAIN = (o) => o && (o.inside || o.well || o.plane);
function prepObstacle(d) {
  const o = { name: d.name || '', parts: d.parts || null, margin: d.margin };
  if (d.plane) { o.k = 'plane'; o.n = V(...d.plane).normalize(); o.d = o.n.dot(V(...d.at)); }
  else if (d.box) { o.k = 'box'; o.c = V(...d.box); o.h = V(...d.size).multiplyScalar(0.5); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(d.rot || [0, 0, 0]))); o.ax = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)].map((a) => a.applyQuaternion(q)); }
  else if (d.well) o.k = 'well';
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
const _ov = V();
const SLICES = [0, -0.5, 0.5, -1, 1], SLICES3 = [0, -1, 1];
function obstacleClear(o, c, r, coarse = false) {
  if (o.k === 'plane') return o.n.dot(c) - o.d - r;
  if (o.k === 'box') {
    _ov.copy(c).sub(o.c); let out = 0, inn = -Infinity;
    for (let i = 0; i < 3; i++) { const q = Math.abs(_ov.dot(o.ax[i])) - o.h.getComponent(i); if (q > 0) out += q * q; inn = Math.max(inn, q); }
    return (out > 0 ? Math.sqrt(out) : inn) - r;
  }
  let best = Infinity;
  for (const f of coarse ? SLICES3 : SLICES) { const sec = tubeSection(o, c.z + f * r); if (sec) best = Math.min(best, sectionClear(o, sec, c.x, c.y) - r * Math.sqrt(1 - f * f)); }
  return best;
}
// one shape as a signed depth function (> 0 inside), part coordinates
function shapeDepth(d, bottom) {
  const o = prepObstacle(d), rec = (kind, a, f) => { f.rec = [kind, a.length, ...a]; return f; }; /* (rec: the shape for kern/cut.cpp) */
  if (o.k === 'plane') return rec(0, [...o.n.toArray(), o.d], (p) => obstacleClear(o, p, 0));
  if (o.k === 'box') return rec(1, [...o.c.toArray(), ...o.h.toArray(), ...o.ax.flatMap((a) => a.toArray())], (p) => -obstacleClear(o, p, 0));
  // (a tub: open above, a canopy closes it)
  if (o.k === 'well') { const R = d.well, A = R.flat(), at = (k) => A.map((q) => q[k]); return rec(3, [Math.min(...at(0)), Math.max(...at(0)), Math.min(...at(2)), Math.max(...at(2)), Math.min(...R.at(-1).map((p) => p[1])), R.length, R[0].length, ...R.flatMap((g) => g.slice(0, R[0].length).flatMap((p) => [p[0], p[1], p[2]]))], wellDepth(R)); }
  if (o.k === 'tube') {
    const z0 = o.rows[0][0], z1 = o.rows.at(-1)[0], top = d.top ?? Infinity, floor = d.floor ?? (o.below === 'walls' ? bottom : -Infinity);
    return rec(2, [z0, z1, top, floor, o.ex, o.ey, o.below === 'walls' ? 0 : 1, o.wBelow, o.top, o.rows.length, ...o.rows.flatMap((q) => [q[0], q[1], q[2], q[3] ?? 0, q[4] ?? NaN, q[5] ?? NaN])], (p) => { const c = obstacleClear(o, p, 0, true); return Math.min(c === Infinity ? 1e3 : c, p.z - z0, z1 - p.z, top - p.y, p.y - floor); });
  }
  return null;
}

// A well's depth, exactly: its section at the point's height is the polygon through each wall line's point there (a
// line's top point above it: the wall goes on straight up), the depth the signed distance to that polygon's edges
export function wellDepth(rings) {
  const n = rings[0].length, y0 = Math.min(...rings.at(-1).map((p) => p[1])), xs = new Float64Array(n), zs = new Float64Array(n), all = rings.flat();
  const x0 = Math.min(...all.map((q) => q[0])), x1 = Math.max(...all.map((q) => q[0])), z0 = Math.min(...all.map((q) => q[2])), z1 = Math.max(...all.map((q) => q[2]));
  return (p) => {
    const ox = Math.max(x0 - p.x, p.x - x1, 0), oz = Math.max(z0 - p.z, p.z - z1, 0);
    if (ox > 0.02 || oz > 0.02 || p.y < y0 - 0.02) return -Math.max(Math.hypot(ox, oz), y0 - p.y) + WELL_SLACK; // (well clear of it: the distance to its bounds, never more than the real one)
    for (let k = 0; k < n; k++) {
      let x = rings[0][k][0], z = rings[0][k][2];
      if (p.y < rings[0][k][1]) for (let j = 1; j < rings.length; j++) { const a = rings[j - 1][k], b = rings[j][k]; if (p.y >= b[1] || j === rings.length - 1) { const t = Math.min(1, Math.max(0, (a[1] - p.y) / (a[1] - b[1] || 1))); x = a[0] + (b[0] - a[0]) * t; z = a[2] + (b[2] - a[2]) * t; break; } }
      xs[k] = x; zs[k] = z;
    }
    let d2 = Infinity, inside = false;
    for (let k = 0, j = n - 1; k < n; j = k++) {
      const ax = xs[j], az = zs[j], ex = xs[k] - ax, ez = zs[k] - az;
      if ((zs[k] > p.z) !== (az > p.z) && p.x < ax + (ex * (p.z - az)) / (ez || 1e-12)) inside = !inside;
      const t = Math.min(1, Math.max(0, ((p.x - ax) * ex + (p.z - az) * ez) / (ex * ex + ez * ez || 1))), dx = p.x - ax - ex * t, dz = p.z - az - ez * t;
      d2 = Math.min(d2, dx * dx + dz * dz);
    }
    return Math.min((inside ? 1 : -1) * Math.sqrt(d2), p.y - y0) + WELL_SLACK;
  };
}

// the part's interior as { f(p) -> depth (> 0 inside, part coordinates), box (part-space bounds) }, or null
export function interiorOf(obj) {
  const box = new THREE.Box3(), inv = obj.matrixWorld.clone().invert(), m = new THREE.Matrix4();
  obj.traverse((c) => { if (c.isMesh && !c.isSkinnedMesh && c.geometry?.attributes.position) { c.geometry.computeBoundingBox(); box.union(c.geometry.boundingBox.clone().applyMatrix4(m.multiplyMatrices(inv, c.matrixWorld))); } });
  if (box.isEmpty()) return null;
  const regions = [];
  const decl = obj.userData.interior;
  if (decl?.length) for (const r of decl) regions.push((r.all || [r]).map((d) => shapeDepth(d, box.min.y)).filter(Boolean));
  else for (const st of obj.userData.seats || []) {
    const list = (st.obstacles || []).filter(CONTAIN).map((o) => (o.name === 'tub' && o.well && obj.userData.tubWell ? { ...o, well: obj.userData.tubWell } : o)); // (the tub as built, every point)
    if (!list.some((o) => o.inside || o.well)) continue;
    const floor = list.some((o) => o.well) ? null : st.fit?.floor; // (a tub closes it below itself, however deep)
    regions.push(list.map((d) => shapeDepth(d.inside && d.below !== 'mirror' && d.floor == null && floor != null ? { ...d, floor } : d, box.min.y)).filter(Boolean));
  }
  const live = regions.filter((r) => r.length); if (!live.length) return null;
  const bx = box, f = (p) => {
    let best = -Infinity;
    for (const r of live) { let v = Infinity; for (const g of r) { v = Math.min(v, g(p)); if (v < best) break; } if (v > best) best = v; }
    return Math.min(best, p.x - bx.min.x, bx.max.x - p.x, p.y - bx.min.y, bx.max.y - p.y, p.z - bx.min.z, bx.max.z - p.z) - MARGIN;
  };
  return { f, box, regions: live };
}

