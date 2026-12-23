// The occlusion depth buffer in JavaScript, as the old renderer had it: what gfx/core does is checked against it (gfx/test/order.html part 6)
export const BW = 128, BH = 64; // the depth buffer (pixels)
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]; // (corner k: bit 2 x, bit 1 y, bit 0 z)
export class OcclusionBuffer {
  constructor() {
    this.depth = new Float32Array(BW * BH);
    this.E = new Float32Array((BW + 1) * (BH + 1)); // an occluder's entry depth through each pixel corner (scratch)
    this.rx = new Float32Array(BW + 1); this.ry = new Float32Array(BH + 1); // each pixel corner's ray: (rx, ry, -1) in view space
    this.V = new Float64Array(16); this.P = new Float64Array(16); this.near = 0.1;
    this.v = new Float64Array(24); // (8 corners in view space: scratch)
    this.stats = { occluders: 0, corners: 0, pixels: 0, tested: 0, hidden: 0 };
  }
  begin(cam) {
    this.V.set(cam.matrixWorldInverse.elements); this.P.set(cam.projectionMatrix.elements); this.near = cam.near;
    const P = this.P; // (ndc x = P0 x - P8 for z = -1: three's perspective matrix, view offsets included)
    for (let i = 0; i <= BW; i++) this.rx[i] = (-1 + (2 * i) / BW + P[8]) / P[0];
    for (let j = 0; j <= BH; j++) this.ry[j] = (-1 + (2 * j) / BH + P[9]) / P[5];
    this.depth.fill(Infinity);
    const s = this.stats; s.occluders = s.corners = s.pixels = s.tested = s.hidden = 0;
  }
  // the screen rectangle (pixel corners, clamped) of the view-space points v[0..3n): null if none in front of the near
  // plane. With `clip` (a box's 8 corners, three.js Box3 corner order): its edges cut at the near plane count too.
  rect(n, clip) {
    const v = this.v, P = this.P, zn = -this.near;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, any = false;
    const add = (x, y, z) => { const w = -z, px = (((P[0] * x + P[8] * z) / w + 1) * BW) / 2, py = (((P[5] * y + P[9] * z) / w + 1) * BH) / 2; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; any = true; };
    for (let k = 0; k < n; k++) if (v[k * 3 + 2] < zn) add(v[k * 3], v[k * 3 + 1], v[k * 3 + 2]);
    if (clip) for (const [a, b] of EDGES) {
      const za = v[a * 3 + 2], zb = v[b * 3 + 2]; if ((za < zn) === (zb < zn)) continue;
      const t = (zn - za) / (zb - za); add(v[a * 3] + (v[b * 3] - v[a * 3]) * t, v[a * 3 + 1] + (v[b * 3 + 1] - v[a * 3 + 1]) * t, zn);
    }
    return any ? [x0, x1, y0, y1] : null;
  }
  // an oriented box: centre (x, y, z), horizontal axis (ux, uz), half sizes hl (along it), hw (across), hh (up).
  // Returns the pixels it wrote (0: off screen, or the camera inside it).
  box(x, y, z, ux, uz, hl, hw, hh) {
    const V = this.V, v = this.v;
    // centre and axes in view space
    const cx = V[0] * x + V[4] * y + V[8] * z + V[12], cy = V[1] * x + V[5] * y + V[9] * z + V[13], cz = V[2] * x + V[6] * y + V[10] * z + V[14];
    const ax = [V[0] * ux + V[8] * uz, V[1] * ux + V[9] * uz, V[2] * ux + V[10] * uz], bx = [-V[0] * uz + V[8] * ux, -V[1] * uz + V[9] * ux, -V[2] * uz + V[10] * ux], up = [V[4], V[5], V[6]];
    const A = [ax, bx, up], Hs = [hl, hw, hh], cc = A.map((a) => a[0] * cx + a[1] * cy + a[2] * cz);
    if (Math.abs(cc[0]) <= hl && Math.abs(cc[1]) <= hw && Math.abs(cc[2]) <= hh) return 0; // (the camera's inside it)
    let k = 0;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      v[k++] = cx + ax[0] * hl * sx + bx[0] * hw * sz + up[0] * hh * sy; v[k++] = cy + ax[1] * hl * sx + bx[1] * hw * sz + up[1] * hh * sy; v[k++] = cz + ax[2] * hl * sx + bx[2] * hw * sz + up[2] * hh * sy;
    }
    const r = this.rect(8, true); if (!r) return 0;
    const i0 = Math.max(0, Math.ceil(r[0])), i1 = Math.min(BW, Math.floor(r[1])), j0 = Math.max(0, Math.ceil(r[2])), j1 = Math.min(BH, Math.floor(r[3]));
    if (i1 <= i0 || j1 <= j0) return 0; // (no whole pixel)
    const E = this.E, rx = this.rx, ry = this.ry, near = this.near, W1 = BW + 1;
    const a0x = ax[0], a0y = ax[1], a0z = ax[2], a1x = bx[0], a1y = bx[1], a1z = bx[2], a2x = up[0], a2y = up[1], a2z = up[2];
    const c0 = cc[0], c1 = cc[1], c2 = cc[2];
    for (let j = j0; j <= j1; j++) {
      const ryj = ry[j];
      for (let i = i0; i <= i1; i++) {
        const dx = rx[i];
        let lo = -Infinity, hi = Infinity, d, p, q;
        // slab by slab: along axis a, the ray t (dx, ry, -1) is at t*d - c; inside where |t*d - c| <= h
        d = a0x * dx + a0y * ryj - a0z; if (d > 1e-9 || d < -1e-9) { p = (c0 - hl) / d; q = (c0 + hl) / d; if (p > q) { const s = p; p = q; q = s; } if (p > lo) lo = p; if (q < hi) hi = q; } else if (Math.abs(c0) > hl) hi = -Infinity;
        d = a1x * dx + a1y * ryj - a1z; if (d > 1e-9 || d < -1e-9) { p = (c1 - hw) / d; q = (c1 + hw) / d; if (p > q) { const s = p; p = q; q = s; } if (p > lo) lo = p; if (q < hi) hi = q; } else if (Math.abs(c1) > hw) hi = -Infinity;
        d = a2x * dx + a2y * ryj - a2z; if (d > 1e-9 || d < -1e-9) { p = (c2 - hh) / d; q = (c2 + hh) / d; if (p > q) { const s = p; p = q; q = s; } if (p > lo) lo = p; if (q < hi) hi = q; } else if (Math.abs(c2) > hh) hi = -Infinity;
        E[j * W1 + i] = lo <= hi && lo >= near ? lo : Infinity;
      }
    }
    const D = this.depth; let n = 0;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const e = j * W1 + i, m = Math.max(E[e], E[e + 1], E[e + W1], E[e + W1 + 1]);
      if (m < D[j * BW + i]) { D[j * BW + i] = m; n++; }
    }
    const s = this.stats; s.occluders++; s.corners += (i1 - i0 + 1) * (j1 - j0 + 1); s.pixels += n;
    return n;
  }
  // world-space boxes (flat: x0 y0 z0 x1 y1 z1, ...): every one behind the occluders at every pixel it covers?
  hidden(L) {
    this.stats.tested++;
    let on = false;
    for (let k = 0; k < L.length; k += 6) { const h = this.boxHidden(L, k); if (!h) return false; if (h === 1) on = true; }
    if (on) this.stats.hidden++;
    return on; // (all of it off screen: three's frustum test's business)
  }
  // 0: some of box o of b can be seen; 1: it's behind the occluders; 2: it's off screen
  boxHidden(b, o) {
    const V = this.V, v = this.v;
    let k = 0, dmin = Infinity;
    for (const x of [b[o], b[o + 3]]) for (const y of [b[o + 1], b[o + 4]]) for (const z of [b[o + 2], b[o + 5]]) {
      const vz = V[2] * x + V[6] * y + V[10] * z + V[14];
      if (vz > -this.near) return 0; // (reaches the near plane: never)
      v[k++] = V[0] * x + V[4] * y + V[8] * z + V[12]; v[k++] = V[1] * x + V[5] * y + V[9] * z + V[13]; v[k++] = vz;
      if (-vz < dmin) dmin = -vz;
    }
    const r = this.rect(8, false);
    const i0 = Math.max(0, Math.floor(r[0])), i1 = Math.min(BW, Math.ceil(r[1])), j0 = Math.max(0, Math.floor(r[2])), j1 = Math.min(BH, Math.ceil(r[3]));
    if (i1 <= i0 || j1 <= j0) return 2;
    const D = this.depth;
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (!(D[j * BW + i] < dmin)) return 0;
    return 1;
  }
}
