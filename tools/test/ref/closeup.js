// The ground round the camera as World worked it out in JavaScript (#228), before kern/closeup.h: what that is held against. As it was, but for one
// fault put right in both: the patch, hidden when the camera left the core, stayed hidden till the camera was a sixth of a patch back in.
import * as THREE from 'three';
import { SLAB } from '../../../src/roadgrade.js';
import { smoothstep } from '../../../src/noise.js';

// the under-road filter at vertex k of a grid n wide: h0 its vertices' heights, on whether a road covers them. Under a road: the lowest of it and its
// neighbours also under one; beside one: no higher than the lowest of those plus `lift`; else its own.
export function detailLow(h0, on, k, n, lift) {
  let m = Infinity;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = k + b * n + a; if (on[q] && h0[q] < m) m = h0[q]; }
  return m === Infinity ? h0[k] : on[k] ? Math.min(h0[k], m) : Math.min(h0[k], m + lift);
}
const mat = () => ({ userData: { U: { skipRect: { value: new THREE.Vector4(1e9, 1e9, -1e9, -1e9) } } } });
const METHODS = {
  buildPatch() {
    const P = this.qName === 'ultra' ? 256 : this.qBase === 'high' ? 192 : this.qName === 'low' ? 80 : 128;
    this.patchP = P;
    const n = P + 1, pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), idx = [];
    for (let k = 0; k < n * n; k++) nor[k * 3 + 1] = 1;
    for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) { const a = j * n + i, b = (j + 1) * n + i, c = b + 1, d = a + 1; idx.push(a, b, d, b, c, d); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx);
    const mesh = new THREE.Mesh(g, this.patchMat); mesh.receiveShadow = true; mesh.visible = false;
    this.patch = mesh; this.group.add(mesh); this.patchAt = null;
  },
  // ---- near-camera ground detail (#228): the baked grid's cells (21-57 m) can't hold an 8 m road's embankments and
  // cuttings, the shape of a junction, a kerb's worth of slope; physics stands on them (sampleGrid: the road surface
  // and its side slopes) but the patch draws the grid. Close to the camera this mesh draws sampleGrid itself on a
  // DS-metre grid, so the ground seen is the ground driven on. Its outer cells blend to the patch's own heights (the
  // seam closes; a skirt hangs from the edge for the cracks between), and the patch discards its pixels inside.
  // Shown while the camera is low enough for it to matter.
  // the detail mesh's size (cells) and spacing (metres). Beside a road the ground is level for DS * 1.45 m before a
  // cutting rises (RoadSurface bench): a detail triangle that reaches into the road's footprint has no vertex up the cutting
  buildDetail() {
    const [D, DS] = this.detailGrid();
    this.detailD = D; this.detailS = DS;
    const n = D + 1, nv = n * n + 4 * D * 2, pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = [];
    for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) { const a = j * n + i, b = (j + 1) * n + i, c = b + 1, d = a + 1; idx.push(a, b, d, b, c, d); }
    // skirt: the border vertices again, a metre down, in order round the square
    const ring = []; for (let i = 0; i < D; i++) ring.push(i); for (let j = 0; j < D; j++) ring.push(j * n + D); for (let i = D; i > 0; i--) ring.push(D * n + i); for (let j = D; j > 0; j--) ring.push(j * n);
    this.detailRing = ring;
    for (let r = 0; r < ring.length; r++) { const a = ring[r], b = ring[(r + 1) % ring.length], a2 = n * n + r, b2 = n * n + ((r + 1) % ring.length); idx.push(a, a2, b, b, a2, b2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx);
    const mesh = new THREE.Mesh(g, this.detailMat); mesh.receiveShadow = true; mesh.visible = false; mesh.frustumCulled = false;
    this.detail = mesh; this.group.add(mesh); this.detailAt = null; this.dvBase = 0; this.dvOn = 0; // (detailVert's)
  },
  // a close-up ground vertex at (x, z) before the under-road filter (detailLow): returns the ground physics stands on
  // there (sampleGrid's: the baked grid, a city's open ground, a road's surface) and leaves in dvBase what the patch
  // draws there (the baked grid alone: the mesh's edge blends to it) and in dvOn whether a road mesh covers it (1:
  // within `cover` metres of a road's footprint, detailCover). It depends only on (x, z), and the mesh's vertices lie
  // on a world-wide lattice (multiples of detailS), so its inner part can be had without building it (roadcheck.js
  // junctionCheck). Called per vertex: no allocation.
  detailVert(x, z, cover) {
    const half = this.half, st = this.hStep, base = this.triAt(this.Hh, this.hR + 1, (x + half) / st, (z + half) / st), b2 = this.cityAt(x, z, base), S = this.roadSurf;
    this.dvBase = base;
    if (S && S.q(x, z)) { this.dvOn = S.e < cover ? 1 : 0; return S.over(b2); }
    this.dvOn = 0; return b2;
  },
  // (cover: metres past the footprint the road meshes cover, a city street's pavements: their slabs, roadgrade.js SLAB, which come down to the ground where it falls away, #228)
  detailCover() { return this.loc.city ? SLAB + 1.5 : 1; },
  // how far a close-up ground vertex beside a road may rise over the lowest road vertex next to it (detailLow): a 15% grade over a cell; a
  // city's 5% (beside a pavement the open ground is at the slabs' level, and a triangle rising 15% over a cell leant in over the slab's outer
  // edge, #228)
  detailLift(DS) { return DS * (this.loc.city ? 0.05 : 0.15); },
  updateDetail(cp) {
    if (!this.detail) return;
    const D = this.detailD, DS = this.detailS, ext = D * DS, half = this.half, hide = () => { if (this.detail.visible) { this.detail.visible = false; this.patchMat.userData.U.skipRect.value.set(1e9, 1e9, -1e9, -1e9); } };
    const lim = half - ext / 2 - 10, inCore = Math.abs(cp.x) < lim && Math.abs(cp.z) < lim;
    if (!inCore || !this.patch?.visible || cp.y - this.sampleGrid(cp.x, cp.z) > ext * 0.75) return hide();
    let i0 = Math.round(cp.x / DS) - D / 2, j0 = Math.round(cp.z / DS) - D / 2;
    if (this.detail.visible && this.detailAt && Math.abs(i0 - this.detailAt[0]) < D / 6 && Math.abs(j0 - this.detailAt[1]) < D / 6) return;
    // inside the patch (it moves in bigger steps): wait for it to catch up
    const pr = this.terrainMat.userData.U.skipRect.value, x0 = i0 * DS, z0 = j0 * DS;
    if (x0 < pr.x || z0 < pr.y || x0 + ext > pr.z || z0 + ext > pr.w) return hide();
    this.detailAt = [i0, j0];
    const n = D + 1, P = this.detail.geometry.attributes.position.array, N = this.detail.geometry.attributes.normal.array;
    const B = 4; // B: blend cells at the edge
    const hs = new Float32Array(n * n), on = this.detailOn ??= new Uint8Array(n * n), cover = this.detailCover();
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const e = Math.min(i, j, D - i, D - j), k = j * n + i;
      const g = this.detailVert(x0 + i * DS, z0 + j * DS, cover), base = this.dvBase; on[k] = this.dvOn; // (sampleGrid; base: what the patch draws here; on: under a road)
      hs[k] = e >= B ? g : e === 0 ? base : base + (g - base) * smoothstep(0, B, e);
    }
    // under the roads (hidden by their ribbons, which lie on this ground at their own vertices, 8 m apart): each vertex
    // at the lowest of its neighbours also under a road, so a triangle bridging a narrow dip in the ground (where two
    // roads' footprints overlap at different heights, RoadSurface.blend) can't rise through the ribbon between them
    // Beside them, no higher than the lowest road next to it (plus a 15% grade over a cell): where a road runs just below
    // another's embankment (a switchback: the next leg's fill slope coming down onto it) the ground steps up between
    // them by metres, and a triangle across that step leant in over the lower road's edge.
    const hs0 = hs.slice(), lift = this.detailLift(DS);
    for (let j = B; j <= D - B; j++) for (let i = B; i <= D - B; i++) { const k = j * n + i; hs[k] = detailLow(hs0, on, k, n, lift); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, o = k * 3;
      P[o] = x0 + i * DS; P[o + 1] = hs[k]; P[o + 2] = z0 + j * DS;
      const hx = hs[j * n + Math.min(D, i + 1)] - hs[j * n + Math.max(0, i - 1)], hz = hs[Math.min(D, j + 1) * n + i] - hs[Math.max(0, j - 1) * n + i];
      const dx = DS * (Math.min(D, i + 1) - Math.max(0, i - 1)), dz = DS * (Math.min(D, j + 1) - Math.max(0, j - 1));
      const nx = -hx / dx, nz = -hz / dz, l = Math.hypot(nx, 1, nz); N[o] = nx / l; N[o + 1] = 1 / l; N[o + 2] = nz / l;
    }
    const ring = this.detailRing;
    for (let r = 0; r < ring.length; r++) { const a = ring[r] * 3, o = (n * n + r) * 3; P[o] = P[a]; P[o + 1] = P[a + 1] - 1; P[o + 2] = P[a + 2]; N[o] = N[a]; N[o + 1] = N[a + 1]; N[o + 2] = N[a + 2]; }
    const g = this.detail.geometry; g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
    this.detail.visible = true;
    this.patchMat.userData.U.skipRect.value.set(x0 + B * DS * 0.5, z0 + B * DS * 0.5, x0 + ext - B * DS * 0.5, z0 + ext - B * DS * 0.5);
  },
  updatePatch(cp) {
    if (!this.patch) return;
    const st = this.hStep, R = this.hR, P = this.patchP, half = this.half;
    // snap to the bake grid, keep inside the core
    let i0 = Math.round((cp.x + half) / st) - P / 2, j0 = Math.round((cp.z + half) / st) - P / 2;
    i0 = Math.max(0, Math.min(R - P, i0)); j0 = Math.max(0, Math.min(R - P, j0));
    const far = Math.abs(cp.x) > half + P * st * 0.3 || Math.abs(cp.z) > half + P * st * 0.3;
    if (far) { if (this.patch.visible) { this.patch.visible = false; this.terrainMat.userData.U.skipRect.value.set(1e9, 1e9, -1e9, -1e9); } return; }
    if (this.patch.visible && this.patchAt && Math.abs(i0 - this.patchAt[0]) < P / 6 && Math.abs(j0 - this.patchAt[1]) < P / 6) return;
    this.patchAt = [i0, j0];
    const n = P + 1, pos = this.patch.geometry.attributes.position.array, H = this.Hh, W = R + 1;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const gi = i0 + i, gj = j0 + j, x = -half + gi * st, z = -half + gj * st, k = (j * n + i) * 3;
      const edge = i === 0 || j === 0 || i === P || j === P;
      pos[k] = x; pos[k + 2] = z; pos[k + 1] = edge ? this.sampleCoarse(x, z) : H[gj * W + gi];
    }
    const g = this.patch.geometry; g.attributes.position.needsUpdate = true; g.computeBoundingSphere();
    this.patch.visible = true;
    this.terrainMat.userData.U.skipRect.value.set(-half + i0 * st, -half + j0 * st, -half + (i0 + P) * st, -half + (j0 + P) * st);
  },
};
// a World's: everything else is asked of it
export function closeUpOf(w) { const o = Object.create(w, Object.getOwnPropertyDescriptors(METHODS)); Object.assign(o, { group: { add() {}, remove() {} }, terrainMat: mat(), patchMat: mat(), detailMat: mat() }); o.buildPatch(); o.buildDetail(); return o; }
