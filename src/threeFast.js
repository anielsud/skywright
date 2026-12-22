// three's per-vertex geometry helpers over plain float arrays (#642: read through three's attribute getters, a vertex a
// call, they were ~1 s of a 25 s throttled load, over every builder in the game). The same numbers to the bit (each step in
// three's order, rounded to float where it stores: tools/test/threefast.js); anything else (interleaved, normalized,
// integer or morphed attributes, a NaN) goes to three's own.
import * as THREE from 'three';
import { skinBoxK } from './figureK.js';

const G = THREE.BufferGeometry.prototype, A = THREE.BufferAttribute.prototype;
const plain = (a) => a && a.array instanceof Float32Array && a.itemSize === 3 && !a.normalized && !a.isInterleavedBufferAttribute && !a.isGLBufferAttribute;
export const ORIG = { setGeometryAt: THREE.BatchedMesh.prototype.setGeometryAt, clone: G.clone, skinBox: THREE.SkinnedMesh.prototype.computeBoundingBox, normals: G.computeVertexNormals, box: G.computeBoundingBox, sphere: G.computeBoundingSphere, matrix: A.applyMatrix4, normalMatrix: A.applyNormalMatrix };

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
// a posed figure's box: each bone's matrix worked out once, not once a vertex a bone
THREE.SkinnedMesh.prototype.computeBoundingBox = function () {
  const A = this.geometry.attributes, P = A.position, si = A.skinIndex, sw = A.skinWeight;
  if (!plain(P) || this.geometry.morphAttributes.position || !si || si.normalized || si.isInterleavedBufferAttribute || !(sw?.array instanceof Float32Array) || sw.normalized) return ORIG.skinBox.call(this);
  const S = this.skeleton, nb = S.bones.length, M = new Float64Array(nb * 16), t = new THREE.Matrix4(), p = P.array, I = si.array, W = sw.array, b = this.bindMatrix.elements, v = this.bindMatrixInverse.elements;
  for (let k = 0; k < nb; k++) M.set(t.multiplyMatrices(S.bones[k].matrixWorld, S.boneInverses[k]).elements, k * 16);
  const K = skinBoxK(p, I, W, P.count, M, b, v); if (K) { (this.boundingBox ??= new THREE.Box3()).min.fromArray(K); this.boundingBox.max.fromArray(K, 3); return; }
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < P.count; i++) {
    const px = p[i * 3], py = p[i * 3 + 1], pz = p[i * 3 + 2]; let w = 1 / (b[3] * px + b[7] * py + b[11] * pz + b[15]);
    const x = (b[0] * px + b[4] * py + b[8] * pz + b[12]) * w, y = (b[1] * px + b[5] * py + b[9] * pz + b[13]) * w, z = (b[2] * px + b[6] * py + b[10] * pz + b[14]) * w; let X = 0, Y = 0, Z = 0;
    for (let k = i * 4; k < i * 4 + 4; k++) { const s = W[k]; if (s === 0) continue; const o = I[k] * 16; w = 1 / (M[o + 3] * x + M[o + 7] * y + M[o + 11] * z + M[o + 15]);
      X += (M[o] * x + M[o + 4] * y + M[o + 8] * z + M[o + 12]) * w * s; Y += (M[o + 1] * x + M[o + 5] * y + M[o + 9] * z + M[o + 13]) * w * s; Z += (M[o + 2] * x + M[o + 6] * y + M[o + 10] * z + M[o + 14]) * w * s; }
    w = 1 / (v[3] * X + v[7] * Y + v[11] * Z + v[15]); const qx = (v[0] * X + v[4] * Y + v[8] * Z + v[12]) * w, qy = (v[1] * X + v[5] * Y + v[9] * Z + v[13]) * w, qz = (v[2] * X + v[6] * Y + v[10] * Z + v[14]) * w;
    if (qx !== qx || qy !== qy || qz !== qz) return ORIG.skinBox.call(this);
    if (qx < x0) x0 = qx; if (qx > x1) x1 = qx; if (qy < y0) y0 = qy; if (qy > y1) y1 = qy; if (qz < z0) z0 = qz; if (qz > z1) z1 = qz;
  }
  (this.boundingBox ??= new THREE.Box3()).min.set(x0, y0, z0); this.boundingBox.max.set(x1, y1, z1);
};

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
// a geometry into its place in a batch, where it just fills it: its arrays whole, its corners in one loop
THREE.BatchedMesh.prototype.setGeometryAt = function (id, g) {
  const a = this._geometryInfo[id], D = this.geometry, di = D.index, si = g.index;
  if (!a || id >= this._geometryCount || !di !== !si || g.attributes.position.count !== a.reservedVertexCount || (si && si.count !== a.reservedIndexCount)) return ORIG.setGeometryAt.call(this, id, g);
  for (const k in D.attributes) { const d = D.attributes[k], s = g.attributes[k]; if (!s || s.isInterleavedBufferAttribute || s.array.constructor !== d.array.constructor || s.itemSize !== d.itemSize || s.normalized !== d.normalized || s.array.length !== a.reservedVertexCount * d.itemSize) return ORIG.setGeometryAt.call(this, id, g); }
  const v0 = a.vertexStart, n = a.vertexCount = a.reservedVertexCount;
  for (const k in D.attributes) { const d = D.attributes[k], z = d.itemSize; d.array.set(g.attributes[k].array, v0 * z); d.needsUpdate = true; d.addUpdateRange(v0 * z, n * z); }
  if (di) { const i0 = a.indexStart, m = a.indexCount = si.count, d = di.array, s = si.array; for (let i = 0; i < m; i++) d[i0 + i] = v0 + s[i]; di.needsUpdate = true; di.addUpdateRange(i0, a.reservedIndexCount); }
  a.start = di ? a.indexStart : v0; a.count = di ? a.indexCount : n;
  a.boundingBox = g.boundingBox ? g.boundingBox.clone() : null; a.boundingSphere = g.boundingSphere ? g.boundingSphere.clone() : null;
  this._visibilityChanged = true; return id;
};
