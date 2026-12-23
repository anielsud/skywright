// What the render core's occlusion (gfx/core) is given of a city: the boxes that hide (one inscribed in a building, wholly
// inside its walls, so nothing that could be seen is hidden) and the bounds that are tested (a mesh's, in columns).

import { inscribed } from './kern.js';

// The largest box (in b's frame: b = obb(P)) found inside footprint P minus holes, its sides `shrink` m inside the
// walls at least: a near-rectangle its own box cut back; else the footprint's inside sampled on a grid of up to 32 x 32 cells, the largest rectangle of cells
// inside, cut back by shrink and a cell (a cell's centre inside doesn't make the whole cell inside), then checked
// exactly (corners inside, no wall crossing it). null if nothing worth having (under 3 m across) or the check fails.
export const inscribedBox = (P, holes, b, shrink = 2) => inscribed(P, holes, b, shrink, inscribedBoxJS); // (kern/mesh.cpp inscribed; its twin:)
export function inscribedBoxJS(P, holes, b, shrink) {
  const { cx, cz, ux, uz, hl, hw } = b;
  if (hw - shrink < 1.5) return null;
  const rings = [P, ...holes].map((R) => R.map((p) => [(p[0] - cx) * ux + (p[1] - cz) * uz, -(p[0] - cx) * uz + (p[1] - cz) * ux]));
  // (most are near-rectangles: their own box cut back, if that passes the check)
  if (!holes.length && rectInside(rings, -hl + shrink, hl - shrink, -hw + shrink, hw - shrink)) return { cx, cz, ux, uz, hl: hl - shrink, hw: hw - shrink };
  const cell = Math.max(0.5, (2 * hl) / 32, (2 * hw) / 32), nu = Math.max(1, Math.ceil((2 * hl) / cell)), nv = Math.max(1, Math.ceil((2 * hw) / cell));
  const hgt = new Int32Array(nu), xs = [];
  let best = 0, bi0 = 0, bi1 = 0, bj0 = 0, bj1 = 0;
  const st = new Int32Array(nu + 1);
  for (let j = 0; j < nv; j++) {
    const v = -hw + (j + 0.5) * cell; xs.length = 0;
    for (const R of rings) for (let k = 0, n = R.length; k < n; k++) { const a = R[k], c = R[(k + 1) % n]; if ((a[1] > v) !== (c[1] > v)) xs.push(a[0] + ((v - a[1]) * (c[0] - a[0])) / (c[1] - a[1])); }
    xs.sort((p, q) => p - q);
    let s = 0;
    for (let i = 0; i < nu; i++) {
      const u = -hl + (i + 0.5) * cell;
      while (s < xs.length && xs[s] <= u) s++;
      hgt[i] = s & 1 ? hgt[i] + 1 : 0; // (inside: an odd number of crossings to its left)
    }
    // the largest rectangle under this row's histogram (a stack of rising heights)
    let sp = 0;
    for (let i = 0; i <= nu; i++) {
      const h = i < nu ? hgt[i] : 0;
      while (sp && hgt[st[sp - 1]] >= h) {
        const top = hgt[st[--sp]], left = sp ? st[sp - 1] + 1 : 0, w = i - left;
        const ar = Math.max(0, top * cell - 2 * (shrink + cell)) * Math.max(0, w * cell - 2 * (shrink + cell)); // (scored as it will be cut back)
        if (ar > best) { best = ar; bi0 = left; bi1 = i; bj1 = j + 1; bj0 = j + 1 - top; }
      }
      st[sp++] = i;
    }
  }
  if (!best) return null;
  const m = shrink + cell, u0 = -hl + bi0 * cell + m, u1 = -hl + bi1 * cell - m, v0 = -hw + bj0 * cell + m, v1 = -hw + bj1 * cell - m;
  if (u1 - u0 < 3 || v1 - v0 < 3) return null;
  if (!rectInside(rings, u0, u1, v0, v1)) return null;
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  return { cx: cx + um * ux - vm * uz, cz: cz + um * uz + vm * ux, ux, uz, hl: (u1 - u0) / 2, hw: (v1 - v0) / 2 };
}
// rectangle [u0, u1] x [v0, v1] inside rings[0] and outside the others: its corners inside, no edge of any ring touching it
function rectInside(rings, u0, u1, v0, v1) {
  const inR = (R, x, z) => { let c = false; for (let i = 0, j = R.length - 1; i < R.length; j = i++) { const a = R[i], b = R[j]; if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  for (const [x, z] of [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]) { if (!inR(rings[0], x, z)) return false; for (let h = 1; h < rings.length; h++) if (inR(rings[h], x, z)) return false; }
  for (const R of rings) for (let k = 0, n = R.length; k < n; k++) {
    const a = R[k], c = R[(k + 1) % n], dx = c[0] - a[0], dz = c[1] - a[1];
    let t0 = 0, t1 = 1, ok = true; // (Liang-Barsky: the part of the edge within the closed rectangle)
    for (const [p, q] of [[-dx, a[0] - u0], [dx, u1 - a[0]], [-dz, a[1] - v0], [dz, v1 - a[1]]]) {
      if (p === 0) { if (q < 0) { ok = false; break; } continue; }
      const r = q / p; if (p < 0) { if (r > t1) { ok = false; break; } if (r > t0) t0 = r; } else { if (r < t0) { ok = false; break; } if (r < t1) t1 = r; }
    }
    if (ok && t0 <= t1) return false;
  }
  return true;
}

// A mesh's bounds, tighter than one box round it all (a cell's one tower makes its box a tower over the whole cell):
// its triangles sorted into n x n columns of its box by their first corner, each column the box round its triangles
// (each triangle wholly in its column's box). From its positions and indices while they're still here (before upload):
// local boxes, flat [x0 y0 z0 x1 y1 z1, ...], the empty columns left out. Kept on the mesh (userData.occL).
export function binBounds(m, pos, idx, count, n) { m.userData.occL = binsOf(pos, idx, count, n); }
export function binsOf(pos, idx, count, n) { // (kern/mesh.cpp binBounds' twin)
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let k = 0; k < count; k++) { const v = idx[k] * 3, x = pos[v], z = pos[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const B = new Float64Array(n * n * 6); for (let b = 0; b < n * n; b++) B.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], b * 6);
  const sx = n / Math.max(1e-9, x1 - x0), sz = n / Math.max(1e-9, z1 - z0);
  for (let k = 0; k + 2 < count; k += 3) {
    const v0 = idx[k] * 3, b = (Math.min(n - 1, Math.floor((pos[v0] - x0) * sx)) * n + Math.min(n - 1, Math.floor((pos[v0 + 2] - z0) * sz))) * 6;
    for (let c = 0; c < 3; c++) {
      const v = idx[k + c] * 3;
      for (let a = 0; a < 3; a++) { const q = pos[v + a]; if (q < B[b + a]) B[b + a] = q; if (q > B[b + 3 + a]) B[b + 3 + a] = q; }
    }
  }
  const out = []; for (let b = 0; b < n * n; b++) if (B[b * 6] <= B[b * 6 + 3]) out.push(...B.subarray(b * 6, b * 6 + 6));
  return out;
}
// ...in the world: [x0 y0 z0 x1 y1 z1] boxes, flat (computed once and kept: static meshes). Without binBounds' boxes,
// the geometry's box.
export function worldBounds(m) {
  if (m.userData.occB) return m.userData.occB;
  m.updateWorldMatrix(true, false);
  let L = m.userData.occL;
  if (!L) { const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox; L = [bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z]; }
  const e = m.matrixWorld.elements, out = new Float64Array(L.length);
  for (let k = 0; k < L.length; k += 6) { // (eight corners through the matrix: its box)
    let a0 = Infinity, a1 = Infinity, a2 = Infinity, b0 = -Infinity, b1 = -Infinity, b2 = -Infinity;
    for (const x of [L[k], L[k + 3]]) for (const y of [L[k + 1], L[k + 4]]) for (const z of [L[k + 2], L[k + 5]]) {
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      if (X < a0) a0 = X; if (X > b0) b0 = X; if (Y < a1) a1 = Y; if (Y > b1) b1 = Y; if (Z < a2) a2 = Z; if (Z > b2) b2 = Z;
    }
    out.set([a0, a1, a2, b0, b1, b2], k);
  }
  m.userData.occL = null;
  return (m.userData.occB = out);
}
