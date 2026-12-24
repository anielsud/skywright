// Low's landmark bridges (towers at the ends of the main span, main cables hanging between them and down to the anchorages,
// suspenders as lines, truss sides on the span: one simple shape a bridge from osm.json's 'bridges'), and what the Statue of
// Liberty's scan stands on (the pedestal's base, the foundation and Fort Wood's eleven-pointed star, at their real heights), for
// the stored model bridges.mjs writes. lm: what they stand in (bridges.mjs: w, boxes, obox).
import * as THREE from 'three';
import { C } from '../../src/buildings.js';
import { MeshW } from '../../src/realCity.js';

const STEEL = { 'Manhattan Bridge': 0x7f9cba, 'Williamsburg Bridge': 0xa89a90, 'George Washington Bridge Upper Level': 0xa8acb0, 'Robert F. Kennedy Bridge': 0xb8b0a0, 'Queensboro Bridge': 0xb0a898 };

// a tapered rod between two points (any direction), seg sides
function rod(M, a, b, r0, r1, seg, cell) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); if (L < 1e-3) return;
  d.divideScalar(L);
  const u = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(d).normalize() : new THREE.Vector3(1, 0, 0).cross(d).normalize(), v = d.clone().cross(u);
  const ring = (p, r, k) => { const t = (k / seg) * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r; return [p[0] + u.x * c + v.x * s, p[1] + u.y * c + v.y * s, p[2] + u.z * c + v.z * s]; };
  for (let k = 0; k < seg; k++) {
    if (r1 > 0.01) M.poly([ring(a, r0, k), ring(a, r0, k + 1), ring(b, r1, k + 1), ring(b, r1, k)], cell);
    else M.poly([ring(a, r0, k), ring(a, r0, k + 1), b], cell);
  }
}

// lp: the suspenders' ends, filled
export function lowBridge(lm, b, lp) {
  const M = new MeshW((b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2, 8192); shape(lm, M, b, lp); return M;
}
function shape(lm, M, b, hang) {
  const ux0 = b.b[0] - b.a[0], uz0 = b.b[1] - b.a[1], L = Math.hypot(ux0, uz0), ux = ux0 / L, uz = uz0 / L, nx = -uz, nz = ux;
  const W = b.width || 28, T = lm.w.waterLevel + b.tower, wl = lm.w.waterLevel, masonry = b.kind === 'masonry';
  const off = W / 2 + (masonry ? 3 : 2);
  const col = masonry ? 0xd0c0a4 : STEEL[b.name] ?? 0xa8acb0, cell = masonry ? C.CONCRETE : C.METAL; // (granite: the light atlas cell, tinted)
  M.seed = 40; M.yg = wl;
  const towers = [[b.a[0], b.a[1], b.ya], [b.b[0], b.b[1], b.yb]];
  for (const [x, z, yd] of towers) {
    const base = Math.min(lm.w.sampleGrid(x, z), wl) - 4;
    M.color(col);
    if (masonry) {
      // three piers, gothic arches for the two roadways, a solid top
      const archTop = yd + 28;
      for (const s of [-1, 0, 1]) M.box(x + nx * s * (W / 2 + 1), z + nz * s * (W / 2 + 1), ux, uz, 9, s ? 5 : 4, base, archTop, cell);
      M.box(x, z, ux, uz, 9, W / 2 + 6, archTop, T, cell);
      M.box(x, z, ux, uz, 10, W / 2 + 7, base, yd - 6, cell); // the caisson below the deck
      lm.boxes.push(lm.obox(x, z, ux, uz, 9, W / 2 + 6, base, T));
    } else {
      // two steel legs, portal struts
      for (const s of [-1, 1]) { M.box(x + nx * s * off, z + nz * s * off, ux, uz, 3.2, 2.4, base, T, cell); lm.boxes.push(lm.obox(x + nx * s * off, z + nz * s * off, ux, uz, 3.2, 2.4, base, T)); }
      for (const y of b.kind === 'cantilever' ? [yd - 3, T - 8] : [yd - 3, (yd + T) / 2, T - 6]) M.box(x, z, ux, uz, 1.6, off, y - 2, y + 2, cell);
      M.box(x, z, ux, uz, 5, off + 3, base, wl + 3, C.CONCRETE); // pier
    }
  }
  if (b.kind === 'cantilever') return;
  // main cables: a parabola between the tower tops, down to 4 m above the deck at mid-span; side spans to the anchorages
  const sag = (t) => 1 - (2 * t - 1) ** 2, yMid = b.deck + 4, top = T - 2;
  const cable = (p0, p1, f, n) => {
    const pts = [];
    for (let k = 0; k <= n; k++) { const t = k / n; pts.push([p0[0] + (p1[0] - p0[0]) * t, f(t), p0[1] + (p1[1] - p0[1]) * t]); }
    return pts;
  };
  const cabs = [];
  for (const s of [-1, 1]) {
    const o = [nx * s * off, nz * s * off];
    const A = [b.a[0] + o[0], b.a[1] + o[1]], B = [b.b[0] + o[0], b.b[1] + o[1]];
    cabs.push({ pts: cable(A, B, (t) => top - (top - yMid) * sag(t), 40), main: true });
    // side spans: from each tower top down to the chain end beyond it
    for (const [P, e] of [[A, b.ends?.[0]], [B, b.ends?.[1]]]) {
      if (!e) continue;
      // pair each tower with the nearer end
      const ends = b.ends.slice().sort((p, q) => Math.hypot(p[0] - P[0], p[1] - P[1]) - Math.hypot(q[0] - P[0], q[1] - P[1]));
      const E = [ends[0][0] + o[0], ends[0][1] + o[1]], ye = ends[0][2] + 3, d = Math.hypot(E[0] - P[0], E[1] - P[1]);
      if (d < 50 || d > 1200) continue;
      cabs.push({ pts: cable(P, E, (t) => top + (ye - top) * t - (top - ye) * 0.12 * Math.sin(t * Math.PI), Math.ceil(d / 30)) });
      if (e === b.ends[1]) break;
    }
  }
  M.color(masonry ? 0x9a9690 : col);
  for (const c of cabs) for (let k = 1; k < c.pts.length; k++) rod(M, c.pts[k - 1], c.pts[k], 0.5, 0.5, 4, C.METAL);
  // suspenders (lines) and truss sides along the main span
  const lp = [];
  for (const c of cabs) {
    if (!c.main) continue;
    for (let k = 1; k < c.pts.length - 1; k++) { const p = c.pts[k], t = k / (c.pts.length - 1); lp.push(p[0], p[1], p[2], p[0], b.ya + (b.yb - b.ya) * t + 0.5, p[2]); }
  }
  for (const v of lp) hang.push(v);
  if (!masonry) {
    M.color(col);
    for (const s of [-1, 1]) {
      const o = [nx * s * (W / 2 + 0.5), nz * s * (W / 2 + 0.5)];
      for (let k = 0; k < 20; k++) {
        const t0 = k / 20, t1 = (k + 1) / 20, y0 = b.ya + (b.yb - b.ya) * t0, y1 = b.ya + (b.yb - b.ya) * t1;
        const p0 = [b.a[0] + ux0 * t0 + o[0], b.a[1] + uz0 * t0 + o[1]], p1 = [b.a[0] + ux0 * t1 + o[0], b.a[1] + uz0 * t1 + o[1]];
        const q = [[p0[0], y0 - 7, p0[1]], [p1[0], y1 - 7, p1[1]], [p1[0], y1 + 1, p1[1]], [p0[0], y0 + 1, p0[1]]];
        M.poly(s > 0 ? q : q.slice().reverse(), C.RAIL_IRON, 4); M.poly(s > 0 ? q.slice().reverse() : q, C.RAIL_IRON, 4);
      }
    }
  }
}

// (x, z): the statue's middle, g: the ground there, (fx, fz): the way she faces, cut: where the scan's own pedestal starts, y0: her feet
export function pedestal(x, z, g, fx, fz, cut, y0) {
  const S = new MeshW(x, z, 4096); S.seed = 21; S.yg = g;
  S.color(0xc9bfae);
  const star = []; for (let k = 0; k < 22; k++) { const a = (k / 22) * Math.PI * 2 + Math.atan2(fz, fx), r = k % 2 ? 36 : 52; star.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); }
  for (let k = 0; k < 22; k++) { const p = star[k], q = star[(k + 1) % 22]; S.wall(q[0], q[1], p[0], p[1], g - 2, g + 8, g, C.CONCRETE, 3, 3); }
  S.color(0xa29d90); S.roof(star, [], g + 8, C.PAVERS);
  S.color(0xc4baa8); // the foundation's concrete
  S.box(x, z, fx, fz, 17, 17, g + 8, g + 10, C.CONCRETE); S.box(x, z, fx, fz, 15.6, 15.6, g + 10, g + 15.5, C.CONCRETE); S.box(x, z, fx, fz, 14.4, 14.4, g + 15.5, g + 19.8, C.CONCRETE);
  S.color(0xd2c4ae); // the pedestal's granite, up to the scan
  const h = cut.half + 0.35; S.box(x, z, fx, fz, h + 0.8, h + 0.8, g + 19.8, g + 21.2, C.CONCRETE); S.box(x, z, fx, fz, h, h, g + 21.2, y0 + cut.y + 0.4, C.CONCRETE);
  return S;
}
