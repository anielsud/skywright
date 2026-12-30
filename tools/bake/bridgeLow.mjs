// Low's landmark bridges (towers at the ends of the main span, main cables hanging between them and down to the anchorages,
// suspenders as lines, truss sides from anchorage to anchorage, piers under side spans that don't hang: one simple shape a bridge from osm.json's 'bridges'), and what the Statue of
// Liberty's scan stands on (the pedestal's base, the foundation and Fort Wood's eleven-pointed star, at their real heights), for
// the stored model bridges.mjs writes. lm: what they stand in (bridges.mjs: w, boxes, obox).
import * as THREE from 'three';
import { C } from '../../src/buildings.js';
import { SPEC } from './bridgeDetail.mjs';
import { MeshW } from './cityBake.js';

// a tapered rod between two points (any direction), seg sides
export function rod(M, a, b, r0, r1, seg, cell) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); if (L < 1e-3) return;
  d.divideScalar(L);
  const u = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(d).normalize() : new THREE.Vector3(1, 0, 0).cross(d).normalize(), v = d.clone().cross(u);
  const ring = (p, r, k) => { const t = (k / seg) * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r; return [p[0] + u.x * c + v.x * s, p[1] + u.y * c + v.y * s, p[2] + u.z * c + v.z * s]; };
  for (let k = 0; k < seg; k++) {
    if (r1 > 0.01) M.poly([ring(a, r0, k), ring(a, r0, k + 1), ring(b, r1, k + 1), ring(b, r1, k)], cell);
    else M.poly([ring(a, r0, k), ring(a, r0, k + 1), b], cell);
  }
}

// lp: the suspenders' ends, filled. Not the cantilever (the Queensboro): that is bridgeDetail.mjs's coarsest, bridges.mjs
export function lowBridge(lm, b, lp) {
  const M = new MeshW((b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2, 8192); shape(lm, M, b, lp); return M;
}
function shape(lm, M, b, hang) {
  const ux0 = b.b[0] - b.a[0], uz0 = b.b[1] - b.a[1], L = Math.hypot(ux0, uz0), ux = ux0 / L, uz = uz0 / L, nx = -uz, nz = ux;
  // the deck it stands round (bridgeDeck.mjs): its centre line across from the record's, half its width; none drawn: the record's
  const F = lm.fits?.[b.name] || null, half = F ? F.h : (b.width || 28) / 2, T = lm.w.waterLevel + b.tower, wl = lm.w.waterLevel, masonry = b.kind === 'masonry';
  // a point t of the way from a to b (0 to 1), n across from the deck's middle; the deck's height there
  const at = (t, n) => { const m = n + (F ? F.c0 + F.c1 * (t - 0.5) * L : 0); return [b.a[0] + ux0 * t + nx * m, b.a[1] + uz0 * t + nz * m]; };
  const deckY = (t) => { const y = F ? F.y((t - 0.5) * L) : NaN; return Number.isNaN(y) ? b.ya + (b.yb - b.ya) * Math.max(0, Math.min(1, t)) : y; };
  // (the towers where Medium's stand: SPEC's main span about the record's middle)
  const sp = SPEC[b.name], S2 = sp.span / 2, tOf = (s) => s / L + 0.5;
  const off = F ? F.wide + 2.7 : half + (masonry ? 3 : 2), wire = F ? half + 0.5 : off; /* (the legs' and the cables' distance out) */
  const col = masonry ? 0xd0c0a4 : sp.col, cell = masonry ? C.CONCRETE : C.PLAIN; // (granite: the light atlas cell, tinted; painted steel: Medium's colour and cell)
  M.seed = 40; M.yg = wl;
  for (const t of [tOf(-S2), tOf(S2)]) {
    const [x, z] = at(t, 0), yd = deckY(t);
    const base = Math.min(lm.w.sampleGrid(x, z), wl) - 4;
    M.color(col);
    if (masonry) {
      // three piers, gothic arches for the two roadways, a solid top
      const archTop = yd + 28, gap = F ? F.gap : [-4, 4], side = F ? off : half + 1;
      for (const [n, h] of [[-side, F ? 2.6 : 5], [(gap[0] + gap[1]) / 2, (gap[1] - gap[0]) / 2], [side, F ? 2.6 : 5]]) M.box(x + nx * n, z + nz * n, ux, uz, 9, h, base, archTop, cell);
      M.box(x, z, ux, uz, 9, half + 6, archTop, T, cell);
      M.box(x, z, ux, uz, 10, half + 7, base, yd - 6, cell); // the caisson below the deck
      lm.boxes.push(lm.obox(x, z, ux, uz, 9, half + 6, base, T));
    } else {
      // two steel legs, portal struts
      const [hs, hn] = sp.legs || [3.2, 2.4], tall = sp.tower === 'narrows';
      for (const s of [-1, 1]) { for (const [y0, y1] of tall ? [[base, T / 2], [T / 2, T]] : [[base, T]]) M.box(x + nx * s * off, z + nz * s * off, ux, uz, hs, hn, y0, y1, cell); lm.boxes.push(lm.obox(x + nx * s * off, z + nz * s * off, ux, uz, hs, hn, base, T)); }
      if (tall) M.box(x, z, ux, uz, hs - 0.7, off, T - 30, T - 1, cell); /* (the wall over its opening) */
      for (const y of tall ? [yd - 9 - (F ? F.low : 0)] : [yd - 3 - (F ? F.low : 0), (yd + T) / 2, T - 6]) M.box(x, z, ux, uz, 1.6, off, y - 2, y + 2, cell);
      M.box(x, z, ux, uz, 5, off + 3, base, wl + 3, C.CONCRETE); // pier
    }
  }
  // main cables: a parabola between the tower tops, down to 4 m above the deck at mid-span; the side spans' down to the deck's ends
  const sag = (t) => 1 - (2 * t - 1) ** 2, yMid = deckY(0.5) + 4, top = T - 2;
  const cable = (s0, s1, n, f, count) => Array.from({ length: count + 1 }, (_, k) => { const u = k / count, p = at(tOf(s0 + (s1 - s0) * u), n); return [p[0], f(u), p[1]]; });
  const cabs = [];
  for (const s of [-1, 1]) {
    cabs.push({ pts: cable(-S2, S2, s * wire, (u) => top - (top - yMid) * sag(u), 40), hung: true });
    for (const [st, sa] of [[-S2, -S2 - sp.side[0]], [S2, S2 + sp.side[1]]]) {
      const ye = deckY(tOf(sa)) + 1;
      cabs.push({ pts: cable(st, sa, s * wire, (u) => top + (ye - top) * u - (sp.straightSide ? 0 : (top - ye) * 0.1 * Math.sin(u * Math.PI)), Math.ceil(Math.abs(sa - st) / 25)), hung: sp.sideHang });
    }
  }
  M.color(sp.cabCol);
  for (const c of cabs) for (let k = 1; k < c.pts.length; k++) rod(M, c.pts[k - 1], c.pts[k], 0.5, 0.5, 4, C.PLAIN);
  // suspenders (lines)
  for (const c of cabs) {
    if (!c.hung) continue;
    for (let k = 1; k < c.pts.length - 1; k++) { const p = c.pts[k], y = deckY(tOf((p[0] - b.a[0]) * ux + (p[2] - b.a[1]) * uz - L / 2)) + 0.5; if (p[1] > y) hang.push(p[0], p[1], p[2], p[0], y, p[2]); }
  }
  // the anchorages the cables come down to, the truss sides from one to the other, and under side spans that hang from nothing, piers
  const sA = -S2 - sp.side[0], sB = S2 + sp.side[1], deep = F ? F.low : 0;
  M.color(masonry ? 0xd0c0a4 : 0xa49c90);
  for (const sa of [sA, sB]) {
    const t = tOf(sa + Math.sign(sa) * 11), [x, z] = at(t, 0), yd = deckY(tOf(sa)), g = Math.min(lm.w.sampleGrid(x, z), wl);
    if (yd - deep - lm.w.sampleGrid(x, z) < 4) continue;
    const wide = (F ? F.wide : half) + 4;
    M.box(x, z, ux, uz, 15, wide, g - 2, yd - deep - 1.2, C.CONCRETE); lm.boxes.push(lm.obox(x, z, ux, uz, 15, wide, g, yd - deep - 1.2));
  }
  if (!sp.sideHang) for (const s of piersAt(sp)) {
    const t = tOf(s), top = deckY(t) - deep - 6;
    if (top - lm.w.sampleGrid(...at(t, 0)) < 2) continue;
    for (const n of [-0.7 * half, 0.7 * half]) { const [x, z] = at(t, n), g = Math.min(lm.w.sampleGrid(x, z), wl) - 2; M.box(x, z, ux, uz, 1.5, 1.5, g, top, C.CONCRETE); lm.boxes.push(lm.obox(x, z, ux, uz, 1.5, 1.5, g, top)); }
    const [x, z] = at(t, 0); M.box(x, z, ux, uz, 1.8, half, top, top + 1.5, C.CONCRETE);
  }
  M.color(col);
  for (const s of [-1, 1]) {
    const n = s * (half + (F ? 0.15 : 0.5)), count = Math.ceil((sB - sA) / 30);
    for (let k = 0; k < count; k++) {
      const t0 = tOf(sA + ((sB - sA) * k) / count), t1 = tOf(sA + ((sB - sA) * (k + 1)) / count), y0 = deckY(t0), y1 = deckY(t1), p0 = at(t0, n), p1 = at(t1, n);
      const q = [[p0[0], y0 - (masonry ? 2 : 7), p0[1]], [p1[0], y1 - (masonry ? 2 : 7), p1[1]], [p1[0], y1 + (masonry ? 0.2 : 1), p1[1]], [p0[0], y0 + (masonry ? 0.2 : 1), p0[1]]];
      M.poly(s > 0 ? q : q.slice().reverse(), masonry ? C.METAL : C.RAIL_IRON, 4); M.poly(s > 0 ? q.slice().reverse() : q, masonry ? C.METAL : C.RAIL_IRON, 4);
    }
  }
}
// where the piers of a side span stand (s along the bridge, from the main span's middle): about every 45 m, for both builders
export function piersAt(sp) {
  const out = []; for (const [e, len] of [[-1, sp.side[0]], [1, sp.side[1]]]) { const n = Math.ceil(len / 45); for (let k = 1; k < n; k++) out.push(e * (sp.span / 2 + (len * k) / n)); }
  return out;
}

// The Roosevelt Island Tramway's towers (from photographs): dark red-brown steel lattice, four legs wide apart across the line at the
// foot, drawn in to a slim square shaft by half way up; on it a grey cross head with a saddle over each of the two cables (3 m either
// side: kern/scenery.h cable), which hang from there. spots: { x, z, g: the ground, h: the cables' height over it, ux, uz: along the line,
// feet: how far out they stand along the line and across it, and how far across from the middle, where a road leaves no room for the whole width }
export function tramTowers(lm, spots) {
  const M = new MeshW(spots[1].x, spots[1].z, 4096); M.seed = 40; M.yg = 0;
  for (const { x, z, g, h, ux, uz, feet = [4.5, 8, 0] } of spots) {
    const P = (s, n, y) => [x + ux * s - uz * n, y, z + uz * s + ux * n], top = g + h - 1;
    // the lattice: rings of four corners (half along, half across), legs from ring to ring, each face crossed
    const [fa, fb, off] = feet, rings = [[g - 2, fa, fb, off], [g + h * 0.25, Math.min(fa, 3.2), Math.min(fb, 5), off], [g + h * 0.5, 2, 2.4]]; const n = Math.ceil((top - rings[2][0]) / 8); for (let k = 1; k <= n; k++) rings.push([rings[2][0] + ((top - rings[2][0]) * k) / n, 2 - (0.5 * k) / n, 2.4 - (0.6 * k) / n]);
    const corner = ([y, a, b, o = 0], k) => P(k === 0 || k === 3 ? -a : a, (k < 2 ? -b : b) + o, y);
    M.color(0x4e302a);
    for (let i = 1; i < rings.length; i++) for (let k = 0; k < 4; k++) {
      const a = corner(rings[i - 1], k), b = corner(rings[i], k), c = corner(rings[i - 1], (k + 1) % 4), d = corner(rings[i], (k + 1) % 4);
      rod(M, a, b, 0.4, 0.4, 4, C.PLAIN); rod(M, a, d, 0.18, 0.18, 4, C.PLAIN); rod(M, c, b, 0.18, 0.18, 4, C.PLAIN); rod(M, b, d, 0.2, 0.2, 4, C.PLAIN);
    }
    // the head: the cross arm, a saddle along the line over each cable, its ends bent down
    M.color(0x9a9ea2);
    M.box(x, z, ux, uz, 1.4, 6, top - 1, top + 0.2, C.METAL);
    for (const s of [-3, 3]) { const Y = [[-7, -0.6], [-3.5, 0.6], [0, 1], [3.5, 0.6], [7, -0.6]]; for (let k = 1; k < Y.length; k++) rod(M, P(Y[k - 1][0], s, top + Y[k - 1][1]), P(Y[k][0], s, top + Y[k][1]), 0.45, 0.45, 4, C.METAL); }
    for (const s of [-5.5, 5.5]) { rod(M, P(0, s, top), P(0, s * 0.25, top - 4), 0.2, 0.2, 4, C.METAL); }
    lm.boxes.push(lm.obox(x - uz * off, z + ux * off, ux, uz, 2.4, Math.min(fb, 3), g, top), lm.obox(x, z, ux, uz, 7, 6, top - 1, top + 1.5));
  }
  return M;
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
