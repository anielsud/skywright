// What src/gather.js should have made of its shapes, said the plain way: every corner of every triangle, its attributes read one at a time.
import * as THREE from 'three';
// -> for each shape, its corners in order: { attribute name: numbers }
export function gatherRef(L) {
  const v = new THREE.Vector3(), M = new THREE.Matrix4(), N = new THREE.Matrix3();
  return L.map((q) => { const { A } = q, n = q.ix ? q.ix.count : A.position.count, at = [], out = {}, copies = q.two ? 2 : 1; if (q.m) { M.fromArray(q.m); N.fromArray(q.nm); }
    const box = new THREE.Box3(); for (let i = 0; i < A.position.count; i++) box.expandByPoint(v.fromBufferAttribute(A.position, i)); const mid = box.getCenter(new THREE.Vector3());
    for (let k = 0; k < n; k += 3) at.push(k, k + (q.turn ? 2 : 1), k + (q.turn ? 1 : 2));
    for (const name in A) { const a = A[name], z = a.itemSize, o = (out[name] = []);
      for (let t = 0; t < copies; t++) for (let k = 0; k < n; k++) { const s = at[t && k % 3 ? k - (k % 3) + 3 - (k % 3) : k], i = q.ix ? q.ix.getX(s) : s; let r = a.c ? [...a.c] : Array.from({ length: z }, (_, c) => a.getComponent(i, c));
        if (name === 'normal' && q.m && !(Math.hypot(...r) > Math.sqrt(1e-11))) { v.fromBufferAttribute(A.position, i).sub(mid); if (v.lengthSq() < 1e-12) v.set(0, 1, 0); r = v.toArray(); }
        if (q.m && name === 'position') r = v.fromArray(r).applyMatrix4(M).toArray(); if (q.m && name === 'normal') r = v.fromArray(r).applyNormalMatrix(N).toArray();
        if (q.mirror) { if (name === 'position' || name === 'normal') r[0] = -r[0]; if (name === 'cabinSun') r[1] = -r[1]; } if (t && name === 'normal') r = r.map((x) => -x); o.push(...r); } }
    return out; });
}
// what differs between that and what was made (a word on each), nothing if all's right
export function gatherDiff(L, G) {
  const bad = [], ref = gatherRef(L), I = G.geometry.index, B = G.geometry.attributes; let top = 0; for (let k = 0; k < I.count; k++) top = Math.max(top, I.getX(k)); if (top >= B.position.count) bad.push('a corner past the last vertex');
  ref.forEach((R, s) => { const { is, ic, vs, vc } = G.shapes[s]; for (const name in R) { const b = B[name], z = b.itemSize; if (R[name].length !== ic * z) { bad.push(`${name}: ${R[name].length / z} corners, not ${ic}`); continue; }
    const e = b.normalized ? 1 / 100 : 1e-6 * Math.max(1, ...R[name].slice(0, 300).map(Math.abs)); let n = 0; for (let k = 0; k < ic; k++) { const i = I.getX(is + k); if (i < vs || i >= vs + vc) n++; for (let c = 0; c < z; c++) if (!(Math.abs(b.getComponent(i, c) - R[name][k * z + c]) <= e)) n++; } if (n) bad.push(`${name}: ${n} differ`); } });
  return bad;
}
