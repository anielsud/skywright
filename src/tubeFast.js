// three's TubeGeometry along a CatmullRomCurve3, in plain numbers (#642: a pipe of 20 steps made ~900 Vector3s and worked
// each stretch of its curve out again for every point on it). The same numbers to the bit: each step in three's order
// (Curve.getUtoTmapping, getTangent, computeFrenetFrames, TubeGeometry), a stretch's coefficients kept. Any other curve
// goes to three's own. tools/test/shapes.js holds them against three's.
import * as THREE from 'three';

const DIV = 200; // (three's Curve.arcLengthDivisions)
let PX = 0, PY = 0, PZ = 0; // the last point asked for
class Path {
  constructor(pts, closed) {
    this.p = pts; this.n = pts.length; this.cl = closed; this.K = []; const L = (this.L = new Float64Array(DIV + 1));
    this.at(0); let x = PX, y = PY, z = PZ, s = 0;
    for (let i = 1; i <= DIV; i++) { this.at(i / DIV); const dx = PX - x, dy = PY - y, dz = PZ - z; s += Math.sqrt(dx * dx + dy * dy + dz * dz); L[i] = s; x = PX; y = PY; z = PZ; }
  }
  // stretch l's twelve coefficients
  stretch(l) {
    const p = this.p, r = this.n, b = p[l % r], c = p[(l + 1) % r], k = new Float64Array(12);
    let a = this.cl || l > 0 ? p[(l - 1) % r] : { x: p[0].x - p[1].x + p[0].x, y: p[0].y - p[1].y + p[0].y, z: p[0].z - p[1].z + p[0].z };
    const own = !this.cl && l === 0, end = !this.cl && l + 2 >= r, d = end ? { x: p[r - 1].x - p[r - 2].x + p[r - 1].x, y: p[r - 1].y - p[r - 2].y + p[r - 1].y, z: p[r - 1].z - p[r - 2].z + p[r - 1].z } : p[(l + 2) % r];
    if (own && end) a = d; // (two points: three's one scratch vector is both ends' stand-in, and holds the last)
    const D = (u, v) => { const x = u.x - v.x, y = u.y - v.y, z = u.z - v.z; return x * x + y * y + z * z; };
    let e = Math.pow(D(a, b), 0.25), n = Math.pow(D(b, c), 0.25), i = Math.pow(D(c, d), 0.25);
    if (n < 1e-4) n = 1; if (e < 1e-4) e = n; if (i < 1e-4) i = n;
    ['x', 'y', 'z'].forEach((q, j) => {
      const x0 = a[q], x1 = b[q], x2 = c[q], x3 = d[q];
      let t1 = (x1 - x0) / e - (x2 - x0) / (e + n) + (x2 - x1) / n, t2 = (x2 - x1) / n - (x3 - x1) / (n + i) + (x3 - x2) / i; t1 *= n; t2 *= n;
      k[j * 4] = x1; k[j * 4 + 1] = t1; k[j * 4 + 2] = -3 * x1 + 3 * x2 - 2 * t1 - t2; k[j * 4 + 3] = 2 * x1 - 2 * x2 + t1 + t2;
    });
    return k;
  }
  at(t) {
    const s = (this.n - (this.cl ? 0 : 1)) * t; let l = Math.floor(s), c = s - l; if (this.cl) { if (!l) l = this.n; } else if (c === 0 && l === this.n - 1) { l = this.n - 2; c = 1; }
    const k = (this.K[l] ??= this.stretch(l)), c2 = c * c, c3 = c2 * c;
    PX = k[0] + k[1] * c + k[2] * c2 + k[3] * c3; PY = k[4] + k[5] * c + k[6] * c2 + k[7] * c3; PZ = k[8] + k[9] * c + k[10] * c2 + k[11] * c3;
  }
  // how far along the points u of the way along the length is
  u(u) {
    const L = this.L, s = u * L[DIV]; let lo = 0, hi = DIV;
    while (lo <= hi) { const i = Math.floor(lo + (hi - lo) / 2), d = L[i] - s; if (d < 0) lo = i + 1; else if (d > 0) hi = i - 1; else { hi = i; break; } }
    const a = L[hi]; return a === s ? hi / DIV : (hi + (s - a) / (L[hi + 1] - a)) / DIV;
  }
}
const plain = (c) => c.isCatmullRomCurve3 && c.curveType === 'centripetal' && c.arcLengthDivisions === DIV && c.points.length > 1;

// ends: closed with a fan at each end (partDetail.js pipe)
export function tubeOf(curve, T = 64, radius = 1, R = 8, closed = false, ends = false) {
  if (!plain(curve)) return ends ? null : new THREE.TubeGeometry(curve, T, radius, R, closed);
  const C = new Path(curve.points, curve.closed), W = R + 1, n = (T + 1) * W, N = n + (ends ? 2 : 0), P = new Float32Array(N * 3), Q = new Float32Array(N * 3), U = new Float32Array(N * 2);
  const co = new Float64Array(W), si = new Float64Array(W); for (let j = 0; j <= R; j++) { const v = (j / R) * Math.PI * 2; si[j] = Math.sin(v); co[j] = -Math.cos(v); }
  // the frames: each step's point, tangent and normal
  const F = new Float64Array((T + 1) * 9); let ax = 0, ay = 0, az = 0, nx = 0, ny = 0, nz = 0, k = 0;
  for (let i = 0, f = 0; i <= T; i++, f += 9) {
    const t = C.u(i / T); let t1 = t - 1e-4, t2 = t + 1e-4; if (t1 < 0) t1 = 0; if (t2 > 1) t2 = 1;
    C.at(t1); const qx = PX, qy = PY, qz = PZ; C.at(t2); let x = PX - qx, y = PY - qy, z = PZ - qz; k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); x *= k; y *= k; z *= k;
    if (!i) {
      const cx = Math.abs(x), cy = Math.abs(y), cz = Math.abs(z); let m = Number.MAX_VALUE, ex = 0, ey = 0, ez = 0;
      if (cx <= m) { m = cx; ex = 1; } if (cy <= m) { m = cy; ex = 0; ey = 1; } if (cz <= m) { ex = 0; ey = 0; ez = 1; }
      let vx = y * ez - z * ey, vy = z * ex - x * ez, vz = x * ey - y * ex; k = 1 / (Math.sqrt(vx * vx + vy * vy + vz * vz) || 1); vx *= k; vy *= k; vz *= k;
      nx = y * vz - z * vy; ny = z * vx - x * vz; nz = x * vy - y * vx;
    } else {
      const vx = ay * z - az * y, vy = az * x - ax * z, vz = ax * y - ay * x, l = Math.sqrt(vx * vx + vy * vy + vz * vz);
      if (l > Number.EPSILON) { k = 1 / l; turn(vx * k, vy * k, vz * k, Math.acos(Math.max(-1, Math.min(1, ax * x + ay * y + az * z)))); }
    }
    ax = x; ay = y; az = z; C.at(t); F[f] = PX; F[f + 1] = PY; F[f + 2] = PZ; F[f + 3] = x; F[f + 4] = y; F[f + 5] = z; F[f + 6] = nx; F[f + 7] = ny; F[f + 8] = nz;
  }
  // a normal turned about a unit axis (Matrix4.makeRotationAxis, applyMatrix4)
  function turn(vx, vy, vz, th) {
    const c = Math.cos(th), s = Math.sin(th), h = 1 - c, tx = h * vx, ty = h * vy, a = nx, b = ny, d = nz;
    nx = (tx * vx + c) * a + (tx * vy - s * vz) * b + (tx * vz + s * vy) * d + 0; ny = (tx * vy + s * vz) * a + (ty * vy + c) * b + (ty * vz - s * vx) * d + 0; nz = (tx * vz - s * vy) * a + (ty * vz + s * vx) * b + (h * vz * vz + c) * d + 0;
  }
  if (closed) { // (the twist left over at the seam, spread along the loop)
    const e = T * 9, x = F[6], y = F[7], z = F[8], X = F[e + 6], Y = F[e + 7], Z = F[e + 8]; let th = Math.acos(Math.max(-1, Math.min(1, x * X + y * Y + z * Z))); th /= T;
    if (F[3] * (y * Z - z * Y) + F[4] * (z * X - x * Z) + F[5] * (x * Y - y * X) > 0) th = -th;
    for (let i = 1, f = 9; i <= T; i++, f += 9) { nx = F[f + 6]; ny = F[f + 7]; nz = F[f + 8]; turn(F[f + 3], F[f + 4], F[f + 5], th * i); F[f + 6] = nx; F[f + 7] = ny; F[f + 8] = nz; }
  }
  for (let i = 0, o = 0; i <= T; i++) {
    const f = (closed && i === T ? 0 : i) * 9, px = F[f], py = F[f + 1], pz = F[f + 2], x = F[f + 3], y = F[f + 4], z = F[f + 5]; nx = F[f + 6]; ny = F[f + 7]; nz = F[f + 8];
    const bx = y * nz - z * ny, by = z * nx - x * nz, bz = x * ny - y * nx;
    for (let j = 0; j <= R; j++, o++) {
      let u = co[j] * nx + si[j] * bx, v = co[j] * ny + si[j] * by, w = co[j] * nz + si[j] * bz; k = 1 / (Math.sqrt(u * u + v * v + w * w) || 1); u *= k; v *= k; w *= k;
      Q[o * 3] = u; Q[o * 3 + 1] = v; Q[o * 3 + 2] = w; P[o * 3] = px + radius * u; P[o * 3 + 1] = py + radius * v; P[o * 3 + 2] = pz + radius * w; U[o * 2] = i / T; U[o * 2 + 1] = j / R;
    }
    if (ends && (i === 0 || i === T)) { const q = n + (i ? 1 : 0), s = i ? 1 : -1; P[q * 3] = px; P[q * 3 + 1] = py; P[q * 3 + 2] = pz; Q[q * 3] = x * s; Q[q * 3 + 1] = y * s; Q[q * 3 + 2] = z * s; U[q * 2] = i ? 1 : 0; U[q * 2 + 1] = 0.5; }
  }
  const I = N > 65535 ? new Uint32Array(T * R * 6 + (ends ? R * 6 : 0)) : new Uint16Array(T * R * 6 + (ends ? R * 6 : 0)); let q = 0;
  for (let t = 1; t <= T; t++) for (let e = 1; e <= R; e++) { const a = W * (t - 1) + e - 1, b = W * t + e - 1, c = b + 1, d = a + 1; I[q++] = a; I[q++] = b; I[q++] = d; I[q++] = b; I[q++] = c; I[q++] = d; }
  if (ends) for (let e = 0; e < 2; e++) for (let i = 1; i <= R; i++) { const a = (e ? T : 0) * W + i - 1, b = a + 1; I[q++] = e ? b : a; I[q++] = e ? a : b; I[q++] = n + e; }
  const g = new THREE.BufferGeometry();
  if (!ends) { g.type = 'TubeGeometry'; g.parameters = { path: curve, tubularSegments: T, radius, radialSegments: R, closed }; }
  g.setIndex(new THREE.BufferAttribute(I, 1)); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  return g;
}
