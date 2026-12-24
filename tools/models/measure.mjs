// What the game's physics knows of a part (src/parts.js partInfo), measured from it as it's baked: its box, points round it, where its volume's middle is
import * as THREE from 'three';
export function measured(obj) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  // hull points: support points of all vertices along 26 directions
  const dirs = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) dirs.push(new THREE.Vector3(x, y, z).normalize());
  const best = dirs.map(() => ({ d: -Infinity, v: new THREE.Vector3() })), nd = dirs.length, D = new Float64Array(nd * 3), top = new Float64Array(nd).fill(-Infinity), seen = []; dirs.forEach((d, k) => d.toArray(D, k * 3));
  obj.traverse((m) => {
    if (!m.isMesh || m.userData.isDisc || m.userData.cosmetic || m.material?.blending === THREE.AdditiveBlending) return;
    const pos = m.geometry.attributes.position, n = pos.count, e = m.matrixWorld.elements, W = new Float64Array(n * 3), plain = !pos.isInterleavedBufferAttribute && !pos.normalized && pos.itemSize === 3, A = pos.array;
    for (let i = 0; i < n; i++) {
      const x = plain ? A[i * 3] : pos.getX(i), y = plain ? A[i * 3 + 1] : pos.getY(i), z = plain ? A[i * 3 + 2] : pos.getZ(i), w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
      const X = (W[i * 3] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w), Y = (W[i * 3 + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w), Z = (W[i * 3 + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w);
      for (let k = 0; k < nd; k++) { const d = X * D[k * 3] + Y * D[k * 3 + 1] + Z * D[k * 3 + 2]; if (d > top[k]) { top[k] = d; best[k].v.set(X, Y, Z); } }
    }
    if (!m.material?.transparent) seen.push([m.geometry, W]); // (in part space already: the volume below)
  });
  const hull = [];
  for (const b of best) if (!hull.some((h) => h.distanceTo(b.v) < 0.05)) hull.push(b.v.clone());
  const center = box.getCenter(new THREE.Vector3());
  // volume centroid (signed tetrahedra) for a better mass centre; fall back to bbox centre
  let vol = 0; const cen = new THREE.Vector3();
  for (const [g, W] of seen) {
    const idx = g.index, n = idx ? idx.count : W.length / 3;
    for (let i = 0; i < n; i += 3) {
      const i0 = (idx ? idx.getX(i) : i) * 3, i1 = (idx ? idx.getX(i + 1) : i + 1) * 3, i2 = (idx ? idx.getX(i + 2) : i + 2) * 3;
      const ax = W[i0], ay = W[i0 + 1], az = W[i0 + 2], bx = W[i1], by = W[i1 + 1], bz = W[i1 + 2], cx = W[i2], cy = W[i2 + 1], cz = W[i2 + 2];
      const v = (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
      vol += v; cen.x += v * (ax + bx + cx) / 4; cen.y += v * (ay + by + cy) / 4; cen.z += v * (az + bz + cz) / 4;
    }
  }
  let centroid = center.clone();
  if (Math.abs(vol) > 1e-4) { const cc = cen.divideScalar(vol); if (box.clone().expandByScalar(0.01).containsPoint(cc)) centroid = cc; }
  return { box: [box.min.toArray(), box.max.toArray()], centroid: centroid.toArray(), hull: hull.map((h) => h.toArray()), surfaces: obj.userData.surfaces || [] };
}
// a round body its crew ride inside (src/capsule.js), if it's one: its profile and its first seat (its model at full detail)
export function capsuleOf({ userData: u }) { return u.capsuleSeat && u.body?.prof && (u.body.sx ?? 1) === 1 && (u.body.sy ?? 1) === 1 ? { capsule: { prof: u.body.prof, seat: u.capsuleSeat } } : null; }
// half the width across a wheel's axle ends, where a stand takes it (src/bikeParts.js)
export const axleOf = ({ userData: u }) => (u.axleHalf ? { axleHalf: u.axleHalf } : null);
// a boat's hull as columns of solid hull, for floating it by its real shape (src/boat.js): straight down through its hull meshes at each place of a grid (an even number across: none right on a V hull's keel line).
// [x, z, bottom, top, the grid's step in x and z, how its bottom faces (nothing: solid above a gap)]
const NX = 8, NZ = 15;
export function columnsOf(obj) {
  obj.updateMatrixWorld(true); const meshes = [], box = new THREE.Box3(), out = []; obj.traverse((m) => { if (m.isMesh && m.userData.hull) { const c = m.clone(); c.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); c.matrixWorld.copy(m.matrixWorld); meshes.push(c); box.expandByObject(m); } }); if (!meshes.length) return null;
  const rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), size = box.getSize(new THREE.Vector3()), dx = size.x / NX, dz = size.z / NZ;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = box.min.x + (i + 0.5) * dx, z = box.min.z + (j + 0.5) * dz, ys = []; rc.set(new THREE.Vector3(x, box.max.y + 1, z), down); rc.far = size.y + 2; const hits = rc.intersectObjects(meshes, false).sort((a, b) => b.point.y - a.point.y); let low = null;
    for (const h of hits) { if (!ys.length || ys.at(-1) - h.point.y > 2e-3) ys.push(h.point.y); low = h; } if (ys.length < 2) continue;
    const iv = []; if (ys.length % 2) iv.push([ys.at(-1), ys[0]]); else for (let k = 0; k < ys.length; k += 2) iv.push([ys[k + 1], ys[k]]); const n = low.face.normal.clone().transformDirection(low.object.matrixWorld); if (n.y > 0) n.negate();
    iv.sort((a, b) => a[0] - b[0]).forEach(([y0, y1], k) => { if (y1 - y0 > 0.01) out.push([x, z, y0, y1, dx, dz, ...(k ? [] : n.toArray())]); });
  }
  return { columns: out };
}
