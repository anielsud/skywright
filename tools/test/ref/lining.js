// The baked layout's walls and railways as JavaScript made them (src/layout/runtime.js before kern/lining.h): three.js meshes in the layout's Place, a chunk's own and its block's joined.
// Beside what C++ makes now: tools/test/structk.js 'lining'. Changed for that: every block is joined as soon as it is asked (settle); its chunks in the order they came; a joined mesh's corners in two bytes where they fit.
import * as THREE from 'three';
const BLOCK = 4, NEAR_RAILS = ['sleeper', 'steel'];
const mesh = (L, extra = {}) => {
  let nv = 0, ni = 0; for (const p of L) { nv += p.pos.length / 3; ni += p.idx.length; } const g = new THREE.BufferGeometry(), P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), I = new (nv > 65535 ? Uint32Array : Uint16Array)(ni), A = {}; let o = 0, q = 0;
  for (const [a, [X, size]] of Object.entries(L[0].attrs || {})) A[a] = [new X.constructor(nv * size), size];
  for (const p of L) { P.set(p.pos, o * 3); N.set(p.nrm, o * 3); for (const [a, [X, size]] of Object.entries(p.attrs || {})) A[a][0].set(X, o * size); for (const i of p.idx) I[q++] = i + o; o += p.pos.length / 3; }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); for (const [a, [X, size]] of Object.entries(A)) g.setAttribute(a, new THREE.BufferAttribute(X, size)); g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
};
export class WasLining {
  constructor(group, mats) { this.group = group; this.mats = mats; this.chunks = new Map(); this.meshes = []; }
  at(c) { const k = `${c.ix},${c.iz}`; if (!this.chunks.has(k)) this.chunks.set(k, { ix: c.ix, iz: c.iz, bk: `${Math.floor(c.ix / BLOCK)},${Math.floor(c.iz / BLOCK)}` }); return this.chunks.get(k); }
  walls(c, W) { this.at(c).wall = { pos: W.pos, nrm: W.nrm, idx: W.idx, attrs: { uv: [W.uv, 2] } }; }
  level(c, level) { this.at(c).shown = level; }
  drop(c) { this.chunks.delete(`${c.ix},${c.iz}`); }
  rails(c, rb, ground) {
    const A = {}; for (const k of Object.keys(rb.pos)) A[k] = [rb.pos[k], rb.nrm[k], rb.idx[k]];
    const pr = [], pn = [], R = rb.piers, quad = (a, b, cc, d) => { for (const [p, q, r] of [[a, b, cc], [a, cc, d]]) { const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1; for (const v of [p, q, r]) { pr.push(v[0], v[1], v[2]); pn.push(nx / l, ny / l, nz / l); } } };
    for (let q = 0; q < R.length; q += 6) { const x = R[q], z = R[q + 1], top = R[q + 2], gy = ground(x, z); if (top - gy < 3) continue; const ux = R[q + 3], uz = R[q + 4], hx = 0.8, hz = R[q + 5], cx = (a, o) => [x + ux * a - uz * o, z + uz * a + ux * o];
      for (const [a0, o0, a1, o1] of [[-hx, -hz, hx, -hz], [hx, -hz, hx, hz], [hx, hz, -hx, hz], [-hx, hz, -hx, -hz]]) { const p = cx(a0, o0), qq = cx(a1, o1); quad([p[0], gy - 1, p[1]], [qq[0], gy - 1, qq[1]], [qq[0], top, qq[1]], [p[0], top, p[1]]); } }
    if (pr.length) { const [P0, N0, I0] = A.deck || [new Float32Array(0), new Float32Array(0), new Uint32Array(0)], P = new Float32Array(P0.length + pr.length), N = new Float32Array(P.length); P.set(P0); P.set(pr, P0.length); N.set(N0); N.set(pn, N0.length);
      const nv0 = P0.length / 3, I = new Uint32Array(I0.length + pr.length / 3); I.set(I0); for (let i = 0; i < pr.length / 3; i++) I[I0.length + i] = nv0 + i; A.deck = [P, N, I]; }
    this.at(c).railArr = A;
  }
  near(c) {
    const L = []; for (const k of NEAR_RAILS) { const a = c.railArr[k]; if (!a || !a[0].length) continue; const nv = a[0].length / 3, m = this.mats[k], col = new Float32Array(nv * 3), mr = new Float32Array(nv * 2); for (let v = 0; v < nv; v++) { col[v * 3] = m.color.r; col[v * 3 + 1] = m.color.g; col[v * 3 + 2] = m.color.b; mr[v * 2] = m.metalness; mr[v * 2 + 1] = m.roughness; } L.push({ pos: a[0], nrm: a[1], idx: a[2], attrs: { color: [col, 3], aMR: [mr, 2] } }); } return L;
  }
  // everything as it ends up once each block has been joined
  settle() {
    const want = new Map(), put = (name, L) => { if (L.length) want.set(name, L); }, B = new Map(); for (const c of this.chunks.values()) { const b = B.get(c.bk) || B.set(c.bk, []).get(c.bk); b.push(c); if (c.railArr && c.shown === 'fine') put(`layout rails ${c.ix},${c.iz} near`, this.near(c)); }
    for (const [k, cs] of B) { const far = cs.filter((c) => c.wall && c.shown === 'coarse'), one = far.length > 1 ? far : []; put(`layout block ${k} walls`, one.map((c) => c.wall)); for (const c of cs) if (c.wall && !one.includes(c)) put(`layout walls ${c.ix},${c.iz}`, [c.wall]);
      for (const q of ['ballast', 'deck', 'tube']) put(`layout rails ${k} ${q}`, cs.filter((c) => c.railArr?.[q]?.[0].length).map((c) => { const a = c.railArr[q]; return { pos: a[0], nrm: a[1], idx: a[2] }; })); }
    for (const o of this.meshes) this.group.remove(o); this.meshes = []; for (const [name, L] of want) { const o = new THREE.Mesh(mesh(L), this.mats.deck); o.name = name; this.group.add(o); this.meshes.push(o); }
  }
}
