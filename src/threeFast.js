// three's per-vertex geometry helpers over plain float arrays (#642: read through three's attribute getters, a vertex a
// call, they were ~1 s of a 25 s throttled load, over every builder in the game). The same numbers to the bit (each step in
// three's order, rounded to float where it stores: tools/test/threefast.js); anything else (interleaved, normalized,
// integer or morphed attributes, a NaN) goes to three's own.
import * as THREE from 'three';

const G = THREE.BufferGeometry.prototype, A = THREE.BufferAttribute.prototype;
const plain = (a) => a && a.array instanceof Float32Array && a.itemSize === 3 && !a.normalized && !a.isInterleavedBufferAttribute && !a.isGLBufferAttribute;
export const ORIG = { clone: G.clone, normals: G.computeVertexNormals, box: G.computeBoundingBox, sphere: G.computeBoundingSphere, matrix: A.applyMatrix4, normalMatrix: A.applyNormalMatrix };

G.computeVertexNormals = function () {
  const P = this.attributes.position, ix = this.index?.array; let N = this.attributes.normal;
  if (!plain(P) || (N && (!plain(N) || N.count < P.count)) || (this.index && this.index.isInterleavedBufferAttribute)) return ORIG.normals.call(this);
  if (N) N.array.fill(0); else this.setAttribute('normal', (N = new THREE.BufferAttribute(new Float32Array(P.count * 3), 3)));
  const p = P.array, o = N.array, n = ix ? ix.length : P.count;
  for (let t = 0; t < n; t += 3) {
    const a = (ix ? ix[t] : t) * 3, b = (ix ? ix[t + 1] : t + 1) * 3, c = (ix ? ix[t + 2] : t + 2) * 3;
    const bx = p[b], by = p[b + 1], bz = p[b + 2], cx = p[c] - bx, cy = p[c + 1] - by, cz = p[c + 2] - bz, ax = p[a] - bx, ay = p[a + 1] - by, az = p[a + 2] - bz;
    const x = cy * az - cz * ay, y = cz * ax - cx * az, z = cx * ay - cy * ax;
    if (!ix) { o[a] = o[b] = o[c] = x; o[a + 1] = o[b + 1] = o[c + 1] = y; o[a + 2] = o[b + 2] = o[c + 2] = z; continue; }
    /* (all three read before any is written: a corner used twice gains it once, as three's) */
    const a0 = o[a] + x, a1 = o[a + 1] + y, a2 = o[a + 2] + z, b0 = o[b] + x, b1 = o[b + 1] + y, b2 = o[b + 2] + z, c0 = o[c] + x, c1 = o[c + 1] + y, c2 = o[c + 2] + z;
    o[a] = a0; o[a + 1] = a1; o[a + 2] = a2; o[b] = b0; o[b + 1] = b1; o[b + 2] = b2; o[c] = c0; o[c + 1] = c1; o[c + 2] = c2;
  }
  for (let i = 0; i < o.length; i += 3) { const x = o[i], y = o[i + 1], z = o[i + 2], k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); o[i] = x * k; o[i + 1] = y * k; o[i + 2] = z * k; }
  N.needsUpdate = true;
};

const B = new Float64Array(6);
// the box of a float array's points into B; false: a NaN among them
function boxOf(p) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i + 2 < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; if (x !== x || y !== y || z !== z) return false; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  B[0] = x0; B[1] = y0; B[2] = z0; B[3] = x1; B[4] = y1; B[5] = z1; return true;
}
G.computeBoundingBox = function () {
  const P = this.attributes.position; if (!plain(P) || this.morphAttributes.position || !boxOf(P.array)) return ORIG.box.call(this);
  (this.boundingBox ??= new THREE.Box3()).min.set(B[0], B[1], B[2]); this.boundingBox.max.set(B[3], B[4], B[5]);
};
G.computeBoundingSphere = function () {
  const P = this.attributes.position; if (!plain(P) || !P.count || this.morphAttributes.position || !boxOf(P.array)) return ORIG.sphere.call(this);
  const p = P.array, x = (B[0] + B[3]) * 0.5, y = (B[1] + B[4]) * 0.5, z = (B[2] + B[5]) * 0.5; let r = 0;
  for (let i = 0; i + 2 < p.length; i += 3) { const dx = x - p[i], dy = y - p[i + 1], dz = z - p[i + 2], d = dx * dx + dy * dy + dz * dz; if (d > r) r = d; }
  const S = (this.boundingSphere ??= new THREE.Sphere()); S.center.set(x, y, z); S.radius = Math.sqrt(r);
};
A.applyMatrix4 = function (m) {
  if (!plain(this)) return ORIG.matrix.call(this, m);
  const p = this.array, [a, b, c, d, e, f, g, h, i, j, k, l, t, u, v, w] = m.elements;
  for (let q = 0; q + 2 < p.length; q += 3) { const x = p[q], y = p[q + 1], z = p[q + 2], s = 1 / (d * x + h * y + l * z + w); p[q] = (a * x + e * y + i * z + t) * s; p[q + 1] = (b * x + f * y + j * z + u) * s; p[q + 2] = (c * x + g * y + k * z + v) * s; }
  return this;
};
A.applyNormalMatrix = function (m) {
  if (!plain(this)) return ORIG.normalMatrix.call(this, m);
  const p = this.array, [a, b, c, d, e, f, g, h, i] = m.elements;
  for (let q = 0; q + 2 < p.length; q += 3) { const x = p[q], y = p[q + 1], z = p[q + 2], X = a * x + d * y + g * z, Y = b * x + e * y + h * z, Z = c * x + f * y + i * z, s = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1); p[q] = X * s; p[q + 1] = Y * s; p[q + 2] = Z * s; }
  return this;
};

// a shape's copy (a Box, a Tube..: three makes the default one first, a whole tube, then copies over it)
G.clone = function () { const g = new THREE.BufferGeometry().copy(this); if (this.type !== g.type) { g.type = this.type; if (this.parameters) g.parameters = { ...this.parameters }; } return g; };

// an attribute's numbers as floats, k a vertex, n vertices: getComponent's of each (a plain float one's own array, not a copy; none: zeros)
const UNIT = new Map([[Uint32Array, 4294967295], [Uint16Array, 65535], [Uint8Array, 255], [Uint8ClampedArray, 255], [Int32Array, 2147483647], [Int16Array, 32767], [Int8Array, 127]]);
export function floatsOf(a, k = a.itemSize, n = a.count) {
  if (!a) return new Float32Array(n * k);
  const il = a.isInterleavedBufferAttribute, p = il ? a.data.array : a.array, st = il ? a.data.stride : a.itemSize, o0 = il ? a.offset : 0; if (p instanceof Float32Array && !il && st === k && p.length >= n * k) return p.subarray(0, n * k);
  const f = new Float32Array(n * k), u = a.normalized ? UNIT.get(p.constructor) || 1 : 1, low = u > 1 && !(p instanceof Uint8Array || p instanceof Uint8ClampedArray || p instanceof Uint16Array || p instanceof Uint32Array); /* (signed: -1 at least) */
  if (u === 1) for (let i = 0, q = 0; i < n; i++) for (let c = 0, o = o0 + i * st; c < k; c++) f[q++] = p[o + c];
  else for (let i = 0, q = 0; i < n; i++) for (let c = 0, o = o0 + i * st; c < k; c++) { const v = p[o + c] / u; f[q++] = low && v < -1 ? -1 : v; }
  return f;
}

// float triples moved by a Matrix4, or turned by a Matrix3 and made unit length, into an array of their own
export const placed = (p, m) => new THREE.BufferAttribute(p.slice(), 3).applyMatrix4(m).array;
export const turned = (p, m) => new THREE.BufferAttribute(p.slice(), 3).applyNormalMatrix(m).array;
export const floats3 = (a) => { if (plain(a) && a.array.length === a.count * 3) return a.array; const o = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { o[i * 3] = a.getX(i); o[i * 3 + 1] = a.getY(i); o[i * 3 + 2] = a.getZ(i); } return o; };
