// New York's landmark bridges at Medium and up (bridgeLow.mjs has Low's: towers, rod cables, 1-px hangers), for the stored model
// bridges.mjs writes. Each bridge is traced from reference photos and its real dimensions (main span, side spans, tower height,
// cables, stiffening truss), placed on the bake's bridge record (osm.json 'bridges': the main span's ends and the deck's
// height) and on the decks the game has there (Landmarks.deckAt).
//
// What each tier adds (a bridge's own mesh, the building program; its detail by distance in one draw: MeshW's relief
// levels 1..3, a draw range per bridge, realLandmarks.js):
//  - Medium: the towers' real shapes (the Brooklyn Bridge's Gothic arches, the steel legs, the GWB's arched portal,
//    the Queensboro's pier towers), anchorages, deck edge girders, main cables with thickness; Queensboro's truss
//    outline (chords and posts)
//  - High: suspenders as cables, stiffening trusses (chords, posts, diagonals), the towers' bracing, railings,
//    the Queensboro's cantilever diagonals
//  - Ultra: the Brooklyn Bridge's diagonal stays, cable bands, floor beams and lateral bracing, the trusses' lacing,
//    lamp posts, and at night the necklace lights along the main cables, lamps and red lights on the tower tops
// Cables (main, suspenders, stays) are one mesh per bridge in their own small program (struct_low_cable): each rod
// widens with distance to stay at least a pixel and fades by how much of that pixel it covers, so thin cables never
// break up into crawling dots.
import * as THREE from 'three';
import { C } from '../../src/buildings.js';
import { MeshW } from './cityBake.js';
import { piersAt } from './bridgeLow.mjs';

// Traced from photos (Wikimedia Commons) and the bridges' published dimensions. s along the bridge, n across.
//  span: main span (m); side: side spans to the anchorages; top: tower top above the water; cab: cable planes (n, m
//  from the centre); cr: cable radius; sag: cable's low point above the deck; hang: suspender spacing; sideHang:
//  suspenders in the side spans; truss: stiffening truss [top above deck, bottom below deck, panel, planes n]; tower:
//  the style; col: steel (sRGB); inner: where a second pair of cable and truss planes runs, clear of the roadways, when the
//  model stands round a measured deck (the Brooklyn Bridge's: just outside its raised walkway, which is 4.6 m to one side of the middle and 1.1 to the other)
export const SPEC = {
  'Brooklyn Bridge': { type: 'suspension', tower: 'gothic', span: 486, side: [283, 283], top: 84, cab: [-12, -2.6, 2.6, 12], inner: [-5, 1.5], cr: 0.24, sag: 3, hang: 4.6, sideHang: true,
    truss: { up: 1.4, down: 4.6, panel: 4.6, n: [-12, -2.6, 2.6, 12] }, stays: 14, col: 0x8a7a64, stone: 0xcbbca2, cabCol: 0x7a7060, lamps: 'centre', lampD: 25 },
  'Manhattan Bridge': { type: 'suspension', tower: 'manhattan', span: 448, side: [221, 221], top: 102, cab: [-16.5, -12.5, 12.5, 16.5], inner: [-7.4, 6.6], cr: 0.27, sag: 4, hang: 6.1, sideHang: true,
    truss: { up: 2.2, down: 5.6, panel: 6.1, n: [-17, -6, 6, 17] }, col: 0x6f8fae, cabCol: 0xd8dad4, lamps: 'edges', lampD: 30 },
  'Williamsburg Bridge': { type: 'suspension', tower: 'lattice', span: 488, side: [182, 182], top: 102, cab: [-14, -11, 11, 14], inner: [-3.5, 3.5], cr: 0.25, sag: 9, hang: 6.1, sideHang: false, straightSide: true,
    truss: { up: 9, down: 3.5, panel: 6.1, n: [-12.5, 12.5] }, col: 0x80848a, cabCol: 0x9a9ca0, lamps: 'edges', lampD: 36 },
  'George Washington Bridge Upper Level': { type: 'suspension', tower: 'gwb', span: 1067, side: [185, 198], top: 184, cab: [-17.5, -14.5, 14.5, 17.5], cr: 0.46, sag: 3, hang: 18.3, sideHang: true,
    truss: { up: 0.6, down: 8.8, panel: 9.15, n: [-16, 16] }, col: 0xb4b8ba, cabCol: 0xc8ccce, lamps: 'edges', lampD: 45, necklace: true },
  'Robert F. Kennedy Bridge': { type: 'suspension', tower: 'plate', span: 421, side: [213, 213], top: 96, cab: [-14, 14], cr: 0.35, sag: 3, hang: 9.1, sideHang: true,
    truss: { up: 1.0, down: 6.4, panel: 9.1, n: [-14, 14] }, col: 0xa9b0a8, cabCol: 0xb0b4b0, lamps: 'edges', lampD: 40, necklace: true },
  'Bronx–Whitestone Bridge': { type: 'suspension', tower: 'plate', span: 701, side: [224, 224], top: 115, cab: [-12, 12], cr: 0.4, sag: 3, hang: 9.1, sideHang: true,
    truss: null, girder: 3.4, col: 0x8f9aa0, cabCol: 0xa8b0b4, lamps: 'edges', lampD: 40, necklace: true },
  'Throgs Neck Bridge': { type: 'suspension', tower: 'plate', span: 549, side: [169, 169], top: 110, cab: [-14, 14], cr: 0.35, sag: 3, hang: 9.1, sideHang: true,
    truss: { up: 1.0, down: 6.7, panel: 9.1, n: [-14, 14] }, col: 0x9aa4a8, cabCol: 0xb0b4b4, lamps: 'edges', lampD: 40, necklace: true },
  // (HAER's photographs NY-303 and the outline of its towers on OpenStreetMap: 39 m across, 15 m along, 211 m high; two decks)
  'Verrazzano-Narrows Bridge': { type: 'suspension', tower: 'narrows', span: 1296, side: [385, 385], top: 211, cab: [-16, 16], cr: 0.55, sag: 5, hang: 15.2, sideHang: true, legs: [7.4, 2.6],
    truss: { up: 0.8, down: 8, panel: 10, n: [-15.5, 15.5] }, col: 0xb2bac0, cabCol: 0xbcc2c6, lamps: 'edges', lampD: 45, necklace: true },
  // a steel arch through the deck: the crown of its upper chord 99 m over the water, 11 m of truss there and twice that at the feet
  'Bayonne Bridge': { type: 'arch', span: 504, side: [30, 30], top: 99, foot: 7, deep: [11, 21], panel: 14, n: [-12, 12], hang: 14, col: 0x9aa3a6, stone: 0xa89f92, cabCol: 0xb0b6b8, lamps: 'edges', lampD: 40 },
  // cantilever: anchor arm, Manhattan channel, over Roosevelt Island, Queens channel, anchor arm (m)
  'Queensboro Bridge': { type: 'cantilever', spans: [143, 360, 192, 300, 140], peak: 50, mid: 12, down: 7.5, panel: 12, n: [-14.5, 14.5], col: 0xa89a80, stone: 0x9a8e7e, lamps: 'edges', lampD: 30 },
};

const lin = (h) => h; // (raw, as bridgeLow.mjs's: the photo colours read right on the atlas cells)
const STL = C.PLAIN; // painted steel (STL is dark in diffuse light: bare metal)
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

// one bridge at a tier (1 Medium, 2 High, 3 Ultra). lm: what it stands in (bridges.mjs: deckAt, boxes, obox, w), b: osm.json's
// record; lp, lc: the night lights' positions and colours, filled. null: a bridge nobody has traced
export function traced(lm, b, tier, lp, lc) { const sp = SPEC[b.name]; return sp ? new BridgeBuild(lm, b, sp, tier, lp, lc).finish() : null; }
// half its main span and half its whole model (m), for bridgeDeck.mjs
export const reaches = () => Object.fromEntries(Object.entries(SPEC).map(([k, p]) => [k, p.type === 'cantilever' ? [(p.spans[1] + p.spans[2] + p.spans[3]) / 2, p.spans.reduce((a, x) => a + x, 0) / 2] : [p.span / 2, p.span / 2 + Math.max(...p.side)]]));
// SPEC's cable and truss planes moved to a measured deck's edges: the outer ones just outside them, any inner ones clear of the roadways
function fitted(sp, F) {
  if (sp.type === 'cantilever') return { ...sp, n: [-(F.h + 0.65), F.h + 0.65] };
  if (sp.type === 'arch') return { ...sp, n: [-(F.wide + 1.4), F.wide + 1.4] };
  const inner = sp.inner, planes = (e, two) => (two && inner ? [-e, ...inner, e] : [-e, e]);
  return { ...sp, cab: planes(F.h + 0.5, sp.cab.length > 2), truss: sp.truss && { ...sp.truss, n: planes(F.h + 0.35, sp.truss.n.length > 2) } };
}

// the cables' vertices: rods of `seg` sides between points, radius per vertex
class CableW {
  constructor() { this.P = []; this.N = []; this.Cl = []; this.R = []; this.I = []; this.col = [1, 1, 1]; }
  color(hex) { const c = new THREE.Color().setHex(hex); this.col = [c.r, c.g, c.b]; }
  // a polyline of points (arrays [x, y, z]) as one smooth rod
  rod(pts, r, seg) {
    const o = this.P.length / 3, n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[Math.min(n - 1, i + 1)], pp = pts[Math.max(0, i - 1)];
      const d = v3(q[0] - pp[0], q[1] - pp[1], q[2] - pp[2]).normalize();
      const u = Math.abs(d.y) < 0.95 ? v3(0, 1, 0).cross(d).normalize() : v3(1, 0, 0).cross(d).normalize(), vv = d.clone().cross(u);
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * Math.PI * 2, cx = Math.cos(a), sx = Math.sin(a), nx = u.x * cx + vv.x * sx, ny = u.y * cx + vv.y * sx, nz = u.z * cx + vv.z * sx;
        this.P.push(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r); this.N.push(nx, ny, nz); this.Cl.push(...this.col); this.R.push(r);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) {
      const a = o + i * seg + k, b = o + i * seg + ((k + 1) % seg), c = a + seg, d = b + seg;
      this.I.push(a, b, d, a, d, c);
    }
  }
}

// ---------------- one bridge ----------------
class BridgeBuild {
  constructor(lm, b, sp, tier, lp, lc) {
    this.lm = lm; this.w = lm.w; this.b = b; this.sp = sp; this.tier = tier; this.lp = lp; this.lc = lc;
    const L = Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]); this.ux = (b.b[0] - b.a[0]) / L; this.uz = (b.b[1] - b.a[1]) / L; this.nx = -this.uz; this.nz = this.ux;
    this.wl = this.w.waterLevel;
    // the main span's centre: the bake's (the middle of the water under it); the deck's centre line across from the
    // decks the game draws (twin carriageways, a promenade: their middle)
    this.cx = (b.a[0] + b.b[0]) / 2; this.cz = (b.a[1] + b.b[1]) / 2;
    const F = (this.F = lm.fits?.[b.name] || null);
    if (F) { this.sp = sp = fitted(sp, F); this.cx += this.nx * F.c0; this.cz += this.nz * F.c0; const l = Math.hypot(this.ux + this.nx * F.c1, this.uz + this.nz * F.c1); this.ux = (this.ux + this.nx * F.c1) / l; this.uz = (this.uz + this.nz * F.c1) / l; this.nx = -this.uz; this.nz = this.ux; }
    else this.centreOnDeck();
    this.M = new MeshW(this.cx, this.cz, 16384); this.M.seed = 40; this.M.yg = this.wl;
    this.Cw = new CableW();
    if (sp.type === 'cantilever') this.cantilever(); else if (sp.type === 'arch') this.arch(); else this.suspension();
  }
  // local (s along, n across, y up) -> world [x, y, z]
  P(s, n, y) { return [this.cx + this.ux * s + this.nx * n, y, this.cz + this.uz * s + this.nz * n]; }
  centreOnDeck() {
    const off = [];
    for (const s of [-120, -60, 0, 60, 120]) {
      let lo = null, hi = null, top = -1e9; const ys = [];
      for (let n = -40; n <= 40; n += 1) { const p = this.P(s, n, 0), y = this.lm.deckAt(p[0], p[2]); ys.push(y); if (y !== null) top = Math.max(top, y); }
      ys.forEach((y, i) => { if (y !== null && y > top - 3) { const n = i - 40; if (lo === null) lo = n; hi = n; } });
      if (lo !== null) off.push((lo + hi) / 2);
    }
    if (off.length) { off.sort((a, b) => a - b); const o = off[off.length >> 1]; this.cx += this.nx * o; this.cz += this.nz * o; }
  }
  // the deck's height at s: the drawn deck under the centre line, else straight between the record's heights
  deckFn(s0, s1) {
    const step = 5, n = Math.ceil((s1 - s0) / step) + 1, Y = new Float32Array(n), ok = new Uint8Array(n);
    const half = Math.hypot(this.b.b[0] - this.b.a[0], this.b.b[1] - this.b.a[1]) / 2;
    for (let i = 0; i < n; i++) {
      const s = s0 + i * step; let best = this.F ? this.F.y(s) : NaN;
      if (Number.isNaN(best)) { best = null; for (const dn of [0, -6, 6]) { const p = this.P(s, dn, 0), y = this.lm.deckAt(p[0], p[2]); if (y !== null && (best === null || y > best)) best = y; } }
      if (best !== null) { Y[i] = best; ok[i] = 1; }
    }
    const lin = (s) => { const t = Math.max(0, Math.min(1, (s + half) / (2 * half))); return this.b.ya + (this.b.yb - this.b.ya) * t; };
    // fill the gaps: between known samples linearly, past the ends from the record
    let last = -1;
    for (let i = 0; i < n; i++) if (ok[i]) { if (last < 0) for (let j = 0; j < i; j++) Y[j] = Math.min(Y[i], lin(s0 + j * step)); else for (let j = last + 1; j < i; j++) Y[j] = Y[last] + ((Y[i] - Y[last]) * (j - last)) / (i - last); last = i; }
    if (last < 0) for (let i = 0; i < n; i++) Y[i] = lin(s0 + i * step); else for (let j = last + 1; j < n; j++) Y[j] = Math.min(Y[last], lin(s0 + j * step));
    // smooth (a deck is straight or gently curved)
    const S = Float32Array.from(Y); for (let i = 2; i < n - 2; i++) S[i] = (Y[i - 2] + Y[i - 1] + Y[i] + Y[i + 1] + Y[i + 2]) / 5;
    return (s) => { const f = Math.max(0, Math.min(n - 1.001, (s - s0) / step)), i = Math.floor(f); return S[i] + (S[i + 1] - S[i]) * (f - i); };
  }
  ground(s, n) { const p = this.P(s, n, 0); return Math.min(this.w.sampleGrid(p[0], p[2]), this.wl); }
  groundTrue(s, n) { const p = this.P(s, n, 0); return this.w.sampleGrid(p[0], p[2]); }
  // tier gate + level: content of tier t at relief level k (0: always drawn)
  at(t, k) { if (this.tier < t) return false; this.M.rel(k); return true; }

  // ---- primitives (local frame) ----
  // a quad facing away from ctr (local points)
  quad(A, Bq, Cq, Dq, cell, ctr, s = 3) {
    const P = [A, Bq, Cq, Dq].map((p) => this.P(...p)), c = this.P(...ctr);
    const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]];
    const nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const m = [(P[0][0] + P[2][0]) / 2 - c[0], (P[0][1] + P[2][1]) / 2 - c[1], (P[0][2] + P[2][2]) / 2 - c[2]];
    this.M.poly(nn[0] * m[0] + nn[1] * m[1] + nn[2] * m[2] >= 0 ? P : P.reverse(), cell, s);
  }
  // an axis-aligned (local) box: s0..s1, n0..n1, y0..y1; faces: which to draw (default all but the bottom)
  box(s0, s1, n0, n1, y0, y1, cell, { bottom = false, top = true, s = 3 } = {}) {
    const c = [(s0 + s1) / 2, (n0 + n1) / 2, (y0 + y1) / 2];
    this.quad([s0, n0, y0], [s1, n0, y0], [s1, n0, y1], [s0, n0, y1], cell, c, s); this.quad([s0, n1, y0], [s1, n1, y0], [s1, n1, y1], [s0, n1, y1], cell, c, s);
    this.quad([s0, n0, y0], [s0, n1, y0], [s0, n1, y1], [s0, n0, y1], cell, c, s); this.quad([s1, n0, y0], [s1, n1, y0], [s1, n1, y1], [s1, n0, y1], cell, c, s);
    if (top) this.quad([s0, n0, y1], [s1, n0, y1], [s1, n1, y1], [s0, n1, y1], cell, c, s);
    if (bottom) this.quad([s0, n0, y0], [s1, n0, y0], [s1, n1, y0], [s0, n1, y0], cell, c, s);
  }
  // a tapered upright box: half sizes (hs0, hn0) at y0 to (hs1, hn1) at y1 about (sc, nc)
  taper(sc, nc, hs0, hn0, hs1, hn1, y0, y1, cell, top = true) {
    const c = [sc, nc, (y0 + y1) / 2], A = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) { const [a0, b0] = A[k], [a1, b1] = A[(k + 1) % 4]; this.quad([sc + a0 * hs0, nc + b0 * hn0, y0], [sc + a1 * hs0, nc + b1 * hn0, y0], [sc + a1 * hs1, nc + b1 * hn1, y1], [sc + a0 * hs1, nc + b0 * hn1, y1], cell, c); }
    if (top) this.quad([sc - hs1, nc - hn1, y1], [sc + hs1, nc - hn1, y1], [sc + hs1, nc + hn1, y1], [sc - hs1, nc + hn1, y1], cell, c);
  }
  // a beam between two local points, w across (horizontal-ish side), h the other way; 4 sides
  beam(a, b, w, h, cell) {
    const A = this.P(...a), B = this.P(...b), d = v3(B[0] - A[0], B[1] - A[1], B[2] - A[2]), L = d.length(); if (L < 0.05) return; d.divideScalar(L);
    const e1 = Math.abs(d.y) < 0.97 ? v3(0, 1, 0).cross(d).normalize() : v3(this.ux, 0, this.uz).cross(d).normalize(), e2 = d.clone().cross(e1).normalize();
    const cr = (p, i, j) => [p[0] + e1.x * i * w / 2 + e2.x * j * h / 2, p[1] + e1.y * i * w / 2 + e2.y * j * h / 2, p[2] + e1.z * i * w / 2 + e2.z * j * h / 2];
    const R = [[1, 1], [-1, 1], [-1, -1], [1, -1]], M = this.M;
    for (let k = 0; k < 4; k++) { const [i0, j0] = R[k], [i1, j1] = R[(k + 1) % 4]; M.poly([cr(A, i0, j0), cr(A, i1, j1), cr(B, i1, j1), cr(B, i0, j0)].reverse(), cell, 3); }
  }
  light(s, n, y, hex) { const p = this.P(s, n, y), c = new THREE.Color().setHex(hex); this.lp.push(...p); this.lc.push(c.r, c.g, c.b); }
  collide(sc, nc, hs, hn, y0, y1) { const p = this.P(sc, nc, 0); this.lm.boxes.push(this.lm.obox(p[0], p[2], this.ux, this.uz, hs, hn, y0, y1)); }

  // ---------------- suspension bridges ----------------
  suspension() {
    const sp = this.sp, M = this.M, S2 = sp.span / 2, sA = -S2 - sp.side[0], sB = S2 + sp.side[1], T = this.wl + sp.top, steel = lin(sp.col), tier = this.tier;
    const deck = (this.deck = this.deckFn(sA - 60, sB + 60)); this.s0 = sA; this.s1 = sB;
    const F = this.F, hw = F ? F.h : Math.max(...sp.cab.map(Math.abs)), low = F ? F.low : 0, wide = F ? F.wide : hw;
    // towers
    for (const st of [-S2, S2]) this.tower(st, deck(st), T);
    // anchorages: where the cables come down (masonry blocks under the deck)
    M.rel(0); M.color(lin(sp.stone || 0xa49c90));
    for (const sa of [sA, sB]) {
      const g = this.groundTrue(sa, 0), yd = deck(sa), dir = Math.sign(sa);
      if (yd - low - g < 4) continue;
      const len = sp.tower === 'gothic' ? 40 : 30;
      this.box(sa - (dir < 0 ? len : 0) - 4 * dir, sa + (dir > 0 ? len : 0) - 4 * dir, -wide - 4, wide + 4, Math.min(g, this.wl) - 2, yd - low - 1.2, sp.tower === 'gothic' ? C.LIME : C.CONCRETE);
      this.collide(sa + dir * (len / 2 - 4), 0, len / 2, wide + 4, Math.min(g, this.wl), yd - low - 1.2);
    }
    // a side span that hangs from nothing stands on piers (the model carries its deck itself: the roads put no pillars under it)
    if (!sp.sideHang) for (const s of piersAt(sp)) {
      const top = deck(s) - low - (sp.truss?.down ?? 1.6);
      if (top - this.groundTrue(s, 0) < 2) continue;
      for (const n of [-0.7 * hw, 0.7 * hw]) { const g = this.ground(s, n) - 2; this.box(s - 1.5, s + 1.5, n - 1.5, n + 1.5, g, top, C.CONCRETE); this.collide(s, n, 1.5, 1.5, g, top); }
      this.box(s - 1.8, s + 1.8, -hw, hw, top - 1.5, top, C.CONCRETE, { bottom: true });
    }
    // the deck's edge girders (Medium up): a fascia along each edge, the stiffening truss's bottom chord
    M.color(steel);
    const tr = sp.truss, dS = 6, edge = hw + (F ? 0.15 : 0.6);
    for (let s = sA; s < sB - 0.1; s += dS) {
      const s1 = Math.min(sB, s + dS), y0 = deck(s), y1 = deck(s1);
      for (const e of [-1, 1]) {
        const n = e * edge;
        this.quad([s, n, y0 - (sp.girder || 1.6)], [s1, n, y1 - (sp.girder || 1.6)], [s1, n, y1 + 0.2], [s, n, y0 + 0.2], STL, [s, 0, y0]);
        this.quad([s, n, y0 - (sp.girder || 1.6)], [s1, n, y1 - (sp.girder || 1.6)], [s1, n - e * 1.2, y1 - (sp.girder || 1.6)], [s, n - e * 1.2, y0 - (sp.girder || 1.6)], STL, [s, 0, y0 + 5]); // (its bottom flange)
      }
    }
    if (tr) {
      // the stiffening trusses: bottom chords (Medium), top chords, posts and diagonals (High, level 1), floor beams and
      // lateral bracing under the deck (Ultra, level 2)
      for (const n of tr.n) {
        for (let s = sA; s < sB - 0.1; s += tr.panel) {
          const s1 = Math.min(sB, s + tr.panel), y0 = deck(s), y1 = deck(s1), b0 = y0 - tr.down, b1 = y1 - tr.down, t0 = y0 + tr.up, t1 = y1 + tr.up;
          if (Math.abs(s - -S2) < tr.panel / 2 || Math.abs(s - S2) < tr.panel / 2) continue; // (the tower)
          M.color(steel);
          if (this.at(1, 0)) this.beam([s, n, b0], [s1, n, b1], 0.7, 0.9, STL);
          if (this.at(2, 1)) { this.beam([s, n, t0], [s1, n, t1], 0.7, 0.8, STL); this.beam([s, n, b0], [s, n, t0], 0.45, 0.6, STL); const k = Math.round((s - sA) / tr.panel) % 2; this.beam([s, n, k ? b0 : t0], [s1, n, k ? t1 : b1], 0.4, 0.5, STL); }
          if (this.at(3, 2)) { const sm = (s + s1) / 2, ym = (y0 + y1) / 2; this.beam([sm, n, ym - tr.down], [sm, n, ym + tr.up], 0.25, 0.3, STL); }
        }
      }
      if (this.at(3, 2)) { // floor beams and X bracing between the outer trusses, under the deck
        const n0 = Math.min(...tr.n), n1 = Math.max(...tr.n);
        for (let s = sA; s < sB - 0.1; s += tr.panel * 2) { const s1 = Math.min(sB, s + tr.panel * 2), y0 = deck(s) - tr.down + 0.4, y1 = deck(s1) - tr.down + 0.4; this.beam([s, n0, y0], [s, n1, y0], 0.4, 0.8, STL); this.beam([s, n0, y0], [s1, n1, y1], 0.25, 0.3, STL); this.beam([s, n1, y0], [s1, n0, y1], 0.25, 0.3, STL); }
      }
    }
    // railings (High, level 2): an iron railing on both edges, both faces
    if (this.at(2, 2)) {
      M.color(lin(0x5a5c5e));
      for (let s = sA; s < sB - 0.1; s += 12) { const s1 = Math.min(sB, s + 12), y0 = deck(s), y1 = deck(s1); for (const e of [-1, 1]) { const n = e * (edge - 0.4); this.quad([s, n, y0], [s1, n, y1], [s1, n, y1 + 1.2], [s, n, y0 + 1.2], C.RAIL_IRON, [s, 0, y0], 1.2); this.quad([s, n, y0], [s1, n, y1], [s1, n, y1 + 1.2], [s, n, y0 + 1.2], C.RAIL_IRON, [s, e * 99, y0], 1.2); } }
    }
    this.cables(deck, sA, sB, S2, T);
    // lamp posts (Ultra, level 3) and their lights
    if (this.at(3, 3)) {
      M.color(lin(0x3c3e40));
      const ns = sp.lamps === 'centre' ? [0] : [-(edge - 0.8), edge - 0.8];
      for (let s = sA + 10; s < sB - 10; s += sp.lampD) for (const n of ns) { const y = deck(s) + (sp.lamps === 'centre' ? 5 : 0); this.beam([s, n, y], [s, n, y + 7], 0.22, 0.22, STL); this.box(s - 0.3, s + 0.3, n - 0.3, n + 0.3, y + 7, y + 7.8, STL, { bottom: true }); this.light(s, n, y + 7.3, 0xffd8a0); }
    }
  }

  // main cables, side spans, suspenders, stays, bands, necklace lights
  cables(deck, sA, sB, S2, T) {
    const sp = this.sp, Cw = this.Cw, M = this.M, top = T - 2.5, nSeg = 48;
    Cw.color(sp.cabCol);
    const yMid = deck(0) + sp.sag;
    const mainY = (s) => { const t = (s + S2) / (2 * S2); return top - (top - yMid) * (1 - (2 * t - 1) ** 2); };
    // side spans: from the saddle to the anchorage (a little sag, none for straight backstays)
    const sideY = (s, st, sa) => { const t = (s - st) / (sa - st), ya = deck(sa) + 1; return top + (ya - top) * t - (sp.straightSide ? 0 : (top - ya) * 0.1 * Math.sin(t * Math.PI)); };
    for (const n of sp.cab) {
      const pts = []; for (let k = 0; k <= nSeg; k++) { const s = -S2 + (2 * S2 * k) / nSeg; pts.push(this.P(s, n, mainY(s))); }
      Cw.rod(pts, sp.cr, 8);
      for (const [st, sa] of [[-S2, sA], [S2, sB]]) { const ps = [], m = Math.max(2, Math.ceil(Math.abs(sa - st) / 15)); for (let k = 0; k <= m; k++) { const s = st + ((sa - st) * k) / m; ps.push(this.P(s, n, sideY(s, st, sa))); } Cw.rod(ps, sp.cr, 8); }
    }
    if (this.tier >= 1) { // suspenders (Medium up: in the cables' program they never alias, and Low has its lines)
      const hang = (s, y, n) => { const yd = deck(s) + (sp.truss?.up ?? 0.5); if (y - yd > 0.8) Cw.rod([this.P(s, n, y), this.P(s, n, yd)], 0.05, 3); };
      for (const n of sp.cab) {
        for (let s = -S2 + sp.hang; s < S2 - sp.hang / 2; s += sp.hang) hang(s, mainY(s), n);
        if (sp.sideHang) for (const [st, sa] of [[-S2, sA], [S2, sB]]) { const dir = Math.sign(sa - st); for (let s = st + dir * sp.hang; dir * (sa - s) > sp.hang; s += dir * sp.hang) hang(s, sideY(s, st, sa), n); }
      }
    }
    if (this.tier >= 3 && sp.stays) { // the Brooklyn Bridge's diagonal stays: from the tower tops out over the deck, both ways
      for (const n of sp.cab) for (const st of [-S2, S2]) for (const dir of [-1, 1]) for (let k = 1; k <= sp.stays; k++) {
        const s = st + dir * (k * 9.2), y0 = top - 1 - k * 0.6; Cw.rod([this.P(st + dir * 3, n, y0), this.P(s, n, deck(s) + 1.2)], 0.05, 3);
      }
    }
    if (this.at(3, 3)) { // cable bands at the suspenders (small collars)
      M.color(lin(0x404244));
      for (const n of sp.cab) for (let s = -S2 + sp.hang; s < S2 - sp.hang / 2; s += sp.hang) { const y = mainY(s), y1 = mainY(s + 0.5); this.beam([s - 0.4, n, y - (y1 - y) * 0.8], [s + 0.4, n, y + (y1 - y) * 0.8], sp.cr * 2 + 0.2, sp.cr * 2 + 0.2, STL); }
    }
    if (this.tier >= 3) { // necklace lights along the main cables (night), red lights on the tower tops
      if (sp.necklace || sp.tower === 'gothic' || sp.tower === 'manhattan') for (const n of [Math.min(...sp.cab), Math.max(...sp.cab)]) for (let s = -S2 + 12; s < S2 - 6; s += 16) this.light(s, n, mainY(s) + sp.cr + 0.2, 0xfff2d8);
      for (const st of [-S2, S2]) for (const n of [Math.min(...sp.cab), Math.max(...sp.cab)]) this.light(st, n, T + 1, 0xff2010);
    }
  }

  // ---------------- towers ----------------
  tower(st, yd, T) {
    const sp = this.sp, M = this.M, F = this.F, base = Math.min(this.groundTrue(st, 0), this.wl) - 4, hw = F ? F.h : Math.max(...sp.cab.map(Math.abs)), low = F ? F.low : 0, steel = lin(sp.col);
    // the legs' middles stand so far out that the deck passes between them (leg: half a leg's width across)
    const out = (leg) => (F ? F.wide + leg + 0.3 : hw + 1.5);
    M.rel(0);
    if (sp.tower === 'gothic') {
      // Brooklyn: granite, 16 m along the bridge, 41 m across; two pointed arches for the roadways (10.4 m wide, their
      // apex 32 m over the deck), a cornice at the top; the caisson's footing below the deck, wider
      M.color(lin(sp.stone));
      // (the openings: round the measured roadways, each [from, to] across)
      const D = 8.2, Wh = F ? F.wide + 5 : 20.5, ways = F ? [[-hw - 0.1, F.gap[0]], [F.gap[1], hw + 0.1]] : [[-14.1, -3.7], [3.7, 14.1]], spring = yd + 23, apex = yd + 32;
      const piers = [[-Wh, ways[0][0]], [ways[0][1], ways[1][0]], [ways[1][1], Wh]];
      this.taper(st, 0, D + 1.5, Wh + 1.5, D + 0.6, Wh + 0.6, base, yd - 2, C.LIME);
      for (const [n0, n1] of piers) this.box(st - D, st + D, n0, n1, yd - 2, T - 3.5, C.LIME, { top: false });
      // the spandrels over the arches: front and back faces in strips over the pointed arch, and its soffit
      const K = 10;
      for (const [w0, w1] of ways) {
        const c = (w0 + w1) / 2, aw = (w1 - w0) / 2, arc = []; for (let k = 0; k <= K; k++) { const t = k / K, side = t < 0.5 ? -1 : 1, u = t < 0.5 ? t * 2 : (1 - t) * 2; // (a pointed arch: two arcs of radius 2aw * 0.8)
          const R = aw * 1.6, cxo = side < 0 ? c - aw + R : c + aw - R, a = u * Math.acos((R - aw) / R);
          const n = side < 0 ? cxo - R * Math.cos(a) : cxo + R * Math.cos(a), y = spring + R * Math.sin(a) * ((apex - spring) / (R * Math.sin(Math.acos((R - aw) / R)))); arc.push([n, y]); }
        for (let k = 0; k < K; k++) {
          const [n0, y0] = arc[k], [n1, y1] = arc[k + 1];
          for (const sf of [-D, D]) this.quad([st + sf, n0, y0], [st + sf, n1, y1], [st + sf, n1, T - 3.5], [st + sf, n0, T - 3.5], C.LIME, [st, n0 * 0.5 + n1 * 0.5, (y0 + T) / 2]);
          this.quad([st - D, n0, y0], [st + D, n0, y0], [st + D, n1, y1], [st - D, n1, y1], C.LIME, [st, (n0 + n1) / 2, y0 + 20]);
        }
      }
      // cornice and the top
      this.box(st - D - 0.8, st + D + 0.8, -Wh - 0.8, Wh + 0.8, T - 3.5, T - 2.2, C.LIME, { bottom: true });
      this.box(st - D, st + D, -Wh, Wh, T - 2.2, T, C.LIME);
      if (this.at(2, 1)) { // (High) the cable saddles' housings on top, a string course at the springing
        M.rel(1); for (const n of this.sp.cab) this.box(st - 3, st + 3, n - 1.4, n + 1.4, T, T + 1.6, C.LIME);
        for (const [n0, n1] of piers) this.box(st - D - 0.4, st + D + 0.4, n0 - 0.4, n1 + 0.4, spring - 0.6, spring, C.LIME, { bottom: true });
      }
      M.rel(0);
      this.collide(st, 0, D, Wh, base, T);
      return;
    }
    if (sp.tower === 'gwb') {
      // GWB: two lattice legs (15 m along, 11 m across) outside the deck; above the deck the space between them is
      // braced all the way up but for the arched portal the roadway passes through; a crown truss on top
      M.color(steel);
      const hs = 7.5, lw = 5.5, nL = F ? out(lw + 0.6) : hw + 1 + lw, spring = yd + 18, R = nL - lw, apex = spring + R;
      for (const e of [-1, 1]) { this.taper(st, e * nL, hs + 1, lw + 0.6, hs, lw, base + 4, T, STL); this.collide(st, e * nL, hs + 1, lw + 0.6, base, T); }
      M.color(lin(0xa8a49c)); this.box(st - hs - 3, st + hs + 3, -nL - lw - 3, nL + lw + 3, base, this.wl + 4, C.CONCRETE); M.color(steel);
      // the infill over the portal: front and back panels (strips over the round arch), the arch's soffit
      const K = 12, inner = nL - lw;
      for (let k = 0; k < K; k++) {
        const a0 = Math.PI * (k / K), a1 = Math.PI * ((k + 1) / K), n0 = -Math.cos(a0) * R, n1 = -Math.cos(a1) * R, y0 = spring + Math.sin(a0) * R, y1 = spring + Math.sin(a1) * R;
        for (const sf of [-hs + 1.2, hs - 1.2]) this.quad([st + sf, n0, y0], [st + sf, n1, y1], [st + sf, n1, T - 8], [st + sf, n0, T - 8], STL, [st, (n0 + n1) / 2, y0 + 10]);
        this.quad([st - hs + 1.2, n0, y0], [st + hs - 1.2, n0, y0], [st + hs - 1.2, n1, y1], [st - hs + 1.2, n1, y1], STL, [st, (n0 + n1) / 2, y0 + 20]);
      }
      this.box(st - hs, st + hs, -inner, inner, T - 8, T, STL); // the crown
      this.box(st - hs, st + hs, -inner, inner, yd - low - 9, yd - low - 5, STL, { bottom: true }); // the strut under the deck
      if (this.at(2, 1)) { // (High) the lattice: members proud of every face, X panels 11 m high (from the photos)
        M.color(lin(0xc4c8ca));
        const pan = 11;
        for (let y = base + 6; y < T - pan; y += pan) for (const e of [-1, 1]) {
          for (const sf of [-hs - 0.3, hs + 0.3]) { this.beam([st + sf, e * nL - lw, y], [st + sf, e * nL + lw, y + pan], 0.6, 0.5, STL); this.beam([st + sf, e * nL + lw, y], [st + sf, e * nL - lw, y + pan], 0.6, 0.5, STL); this.beam([st + sf, e * nL - lw, y], [st + sf, e * nL + lw, y], 0.6, 0.7, STL); }
          for (const sn of [-1, 1]) { const n = e * nL + sn * (lw + 0.3); this.beam([st - hs, n, y], [st + hs, n, y + pan], 0.5, 0.6, STL); this.beam([st + hs, n, y], [st - hs, n, y + pan], 0.5, 0.6, STL); }
        }
        for (let y = apex + 2; y < T - 10; y += pan) for (const sf of [-hs + 0.9, hs - 0.9]) for (let n = -inner; n < inner - 1; n += pan) { this.beam([st + sf, n, y], [st + sf, n + pan, y + pan], 0.6, 0.5, STL); this.beam([st + sf, n + pan, y], [st + sf, n, y + pan], 0.6, 0.5, STL); }
      }
      M.rel(0);
      return;
    }
    // steel towers: two legs per side of the deck
    M.color(steel);
    const nL = out(sp.tower === 'manhattan' ? 3 : sp.tower === 'lattice' ? 2.5 : 2.6);
    if (sp.tower === 'manhattan') {
      // Manhattan: each leg a slender pair of columns tapering up, a curved portal between the legs at the top, the
      // finials; masonry pier below the deck
      M.color(lin(0xb09070)); this.box(st - 9, st + 9, -nL - 6, nL + 6, base, this.wl + 6, C.CONCRETE); M.color(steel);
      for (const e of [-1, 1]) {
        for (const d of [-1, 1]) this.taper(st + d * 3.2, e * nL, 1.8, 2.6, 1.2, 1.8, this.wl + 6, T, STL);
        this.box(st - 4.6, st + 4.6, e * nL - 2, e * nL + 2, T - 0.5, T + 1.5, STL);
        this.collide(st, e * nL, 5, 3, base, T);
        if (this.at(2, 1)) { // finials and the lattice between the pair
          M.rel(1); this.taper(st, e * nL, 1.2, 1.2, 0.1, 0.1, T + 1.5, T + 6, STL); M.color(lin(0x5e7c9a));
          for (let y = yd + 4; y < T - 8; y += 8) { this.beam([st - 2.4, e * nL, y], [st + 2.4, e * nL, y + 8], 0.35, 0.35, STL); this.beam([st + 2.4, e * nL, y], [st - 2.4, e * nL, y + 8], 0.35, 0.35, STL); }
          M.color(steel); M.rel(0);
        }
      }
      // the arched portal at the top and a strut under the deck
      const K = 10;
      for (let k = 0; k < K; k++) { const t0 = k / K, t1 = (k + 1) / K, n0 = -nL + 2 * nL * t0, n1 = -nL + 2 * nL * t1, y0 = T - 22 + 10 * Math.sin(Math.PI * t0), y1 = T - 22 + 10 * Math.sin(Math.PI * t1); this.beam([st, n0, y0], [st, n1, y1], 3, 2.2, STL); }
      this.box(st - 2, st + 2, -nL, nL, T - 4, T, STL);
      this.box(st - 2.5, st + 2.5, -nL, nL, yd - low - 9, yd - low - 6, STL, { bottom: true });
      return;
    }
    if (sp.tower === 'lattice') {
      // Williamsburg: each leg two lattice columns 9 m apart along the bridge, braced between them; portal struts
      M.color(lin(0x8c8278)); for (const e of [-1, 1]) this.box(st - 9, st + 9, e * nL - 5, e * nL + 5, base, this.wl + 5, C.CONCRETE); M.color(steel);
      for (const e of [-1, 1]) {
        for (const d of [-1, 1]) this.taper(st + d * 4.5, e * nL, 1.6, 2.2, 1.3, 1.6, this.wl + 5, T, STL);
        this.box(st - 6, st + 6, e * nL - 2, e * nL + 2, T, T + 2, STL);
        this.collide(st, e * nL, 6, 2.5, base, T);
      }
      for (const y of [T - 3, T - 24, yd - low - 5]) this.box(st - 1.2, st + 1.2, -nL, nL, y - 1.5, y + 1.5, STL, { bottom: true });
      if (this.at(1, 0)) { // X bracing between each leg's columns (the open lattice the photos show), Medium up
        for (const e of [-1, 1]) for (let y = this.wl + 6; y < T - 6; y += 12) { this.beam([st - 4.5, e * nL, y], [st + 4.5, e * nL, y + 12], 0.6, 0.6, STL); this.beam([st + 4.5, e * nL, y], [st - 4.5, e * nL, y + 12], 0.6, 0.6, STL); this.beam([st - 4.5, e * nL, y], [st + 4.5, e * nL, y], 0.6, 0.6, STL); }
      }
      if (this.at(2, 1)) for (const [y0, y1] of [[T - 24, T - 3], [yd + 3, T - 24]]) { this.beam([st, -nL, y0], [st, nL, y1], 0.6, 0.6, STL); this.beam([st, nL, y0], [st, -nL, y1], 0.6, 0.6, STL); }
      M.rel(0);
      return;
    }
    if (sp.tower === 'narrows') {
      // the Verrazzano: two plain plate legs, deep along the bridge; over the road one tall opening with a round top, the wall over it as deep as the legs; a strut under the lower deck
      const [hs, lw] = sp.legs, n0 = out(lw), inner = n0 - lw * 0.8, spring = T - 23 - inner, K = 14, d = hs - 0.7;
      M.color(lin(0xa49c90)); this.box(st - 20, st + 20, -n0 - 12, n0 + 12, base, this.wl + 3, C.CONCRETE); this.box(st - hs - 3, st + hs + 3, -n0 - 6, n0 + 6, this.wl + 3, this.wl + 8, C.CONCRETE); M.color(steel);
      for (const e of [-1, 1]) { const mid = (this.wl + 8 + T) / 2; this.taper(st, e * n0, hs, lw, hs - 0.25, lw * 0.9, this.wl + 8, mid, STL, false); this.taper(st, e * n0, hs - 0.25, lw * 0.9, hs - 0.5, lw * 0.8, mid, T, STL); this.collide(st, e * n0, hs, lw, base, T); }
      for (let k = 0; k < K; k++) {
        const a0 = Math.PI * (k / K), a1 = Math.PI * ((k + 1) / K), m0 = -Math.cos(a0) * inner, m1 = -Math.cos(a1) * inner, y0 = spring + Math.sin(a0) * inner, y1 = spring + Math.sin(a1) * inner;
        for (const sf of [-d, d]) this.quad([st + sf, m0, y0], [st + sf, m1, y1], [st + sf, m1, T - 1], [st + sf, m0, T - 1], STL, [st, (m0 + m1) / 2, y0 + 10]);
        this.quad([st - d, m0, y0], [st + d, m0, y0], [st + d, m1, y1], [st - d, m1, y1], STL, [st, (m0 + m1) / 2, y0 + 20]);
      }
      this.quad([st - d, -inner, T - 1], [st + d, -inner, T - 1], [st + d, inner, T - 1], [st - d, inner, T - 1], STL, [st, 0, T - 20]); this.collide(st, 0, d, inner, T - 23, T - 1);
      this.box(st - d, st + d, -inner, inner, yd - low - 15, yd - low - 7, STL, { bottom: true });
      if (this.at(2, 1)) for (const e of [-1, 1]) { M.color(lin(0x9aa2a8)); for (const m of [-0.33, 0.33]) for (const [y0, y1] of [[this.wl + 8, T / 2], [T / 2, T - 2]]) this.box(st + m * hs * 2 - 0.2, st + m * hs * 2 + 0.2, e * n0 - lw - 0.12, e * n0 + lw + 0.12, y0, y1, STL); M.color(steel); this.box(st - 3, st + 3, e * n0 - 1.6, e * n0 + 1.6, T, T + 2.2, STL); } // (the plates' seams, the saddles' housings)
      M.rel(0);
      return;
    }
    // plate towers (RFK, Whitestone, Throgs Neck): two box legs tapering up, struts at the top and under the deck
    M.color(lin(0xa49c90)); this.box(st - 8, st + 8, -nL - 5, nL + 5, base, this.wl + 4, C.CONCRETE); M.color(steel);
    for (const e of [-1, 1]) { this.taper(st, e * nL, 3.6, 2.6, 2.4, 2.0, this.wl + 4, T, STL); this.collide(st, e * nL, 3.6, 2.6, base, T); }
    this.box(st - 2.2, st + 2.2, -nL, nL, T - 6, T, STL, { bottom: true });
    this.box(st - 2.2, st + 2.2, -nL, nL, yd - low - 6, yd - low - 3, STL, { bottom: true });
    if (this.at(2, 1)) this.box(st - 1.8, st + 1.8, -nL, nL, (yd + T) / 2 - 2, (yd + T) / 2 + 2, STL, { bottom: true });
    M.rel(0);
  }

  // ---------------- the Bayonne Bridge: an arch ----------------
  // Two trussed ribs, one each side of the deck; the deck hangs from them in the middle and stands on them near the shores
  arch() {
    const sp = this.sp, M = this.M, Cw = this.Cw, S = sp.span / 2, sA = -S - sp.side[0], sB = S + sp.side[1], steel = lin(sp.col), F = this.F, edge = (F ? F.h : 11) + 0.15, low = F ? F.low : 0;
    const deck = (this.deck = this.deckFn(sA - 40, sB + 40)); this.s0 = sA; this.s1 = sB;
    const depth = (s) => sp.deep[0] + (sp.deep[1] - sp.deep[0]) * (s / S) ** 2, crown = this.wl + sp.top - sp.deep[0], lo = (s) => crown - (crown - this.wl - sp.foot) * (s / S) ** 2, hi = (s) => lo(s) + depth(s);
    // the abutments the ribs spring from
    M.rel(0); M.color(lin(sp.stone));
    for (const e of [-1, 1]) for (const n of sp.n) { const g = this.ground(e * S, n) - 3, top = this.wl + sp.foot + 4; this.taper(e * (S + 5), n, 13, 6, 9, 4, g, top, C.CONCRETE); this.collide(e * (S + 5), n, 12, 5.5, g, top); }
    M.color(steel); Cw.color(sp.cabCol);
    const N = Math.round(sp.span / sp.panel / 2) * 2, at = (k) => -S + (sp.span * k) / N, [n0, n1] = sp.n;
    for (const n of sp.n) for (let k = 0; k < N; k++) {
      const a = at(k), b = at(k + 1), left = (a + b) / 2 < 0;
      this.beam([a, n, lo(a)], [b, n, lo(b)], 1.3, 1.7, STL); this.beam([a, n, hi(a)], [b, n, hi(b)], 1.3, 1.5, STL);
      this.beam([a, n, lo(a)], [a, n, hi(a)], 0.7, 0.8, STL); this.beam(left ? [a, n, hi(a)] : [a, n, lo(a)], left ? [b, n, lo(b)] : [b, n, hi(b)], 0.6, 0.7, STL); if (k === N - 1) this.beam([b, n, lo(b)], [b, n, hi(b)], 0.7, 0.8, STL);
      this.collide((a + b) / 2, n, (b - a) / 2, 0.8, Math.min(lo(a), lo(b)), Math.max(hi(a), hi(b)));
      const y = deck(a) - low - 1.6; // what holds the deck there: a hanger from the rib over it, or a post on the rib under it
      if (lo(a) > deck(a) + 1) Cw.rod([this.P(a, n, lo(a)), this.P(a, n, y)], 0.09, 4); else if (hi(a) < y - 1) this.beam([a, n, hi(a)], [a, n, y], 0.9, 0.9, STL);
    }
    // the floor beams under the deck, the braces between the ribs clear of the traffic, the deck's edge girders
    for (let k = 0; k <= N; k++) {
      const a = at(k), y = deck(a), beam = (h) => this.beam([a, n0, h], [a, n1, h], 0.7, 1, STL), free = (h) => h > y + 7 || h < y - low - 3;
      M.rel(0); this.beam([a, n0, y - low - 1.8], [a, n1, y - low - 1.8], 0.8, 1.6, STL); if (free(hi(a))) beam(hi(a)); if (free(lo(a))) beam(lo(a));
      if (k < N && this.at(2, 1)) { const b = at(k + 1), q = deck(b); for (const f of [hi, lo]) if ((f(a) > y + 7 && f(b) > q + 7) || (f(a) < y - low - 3 && f(b) < q - low - 3)) { this.beam([a, n0, f(a)], [b, n1, f(b)], 0.45, 0.45, STL); this.beam([a, n1, f(a)], [b, n0, f(b)], 0.45, 0.45, STL); } }
    }
    M.rel(0);
    for (let s = sA; s < sB - 0.1; s += 6) { const s1 = Math.min(sB, s + 6), y0 = deck(s), y1 = deck(s1); for (const e of [-1, 1]) this.quad([s, e * edge, y0 - 2], [s1, e * edge, y1 - 2], [s1, e * edge, y1 + 0.2], [s, e * edge, y0 + 0.2], STL, [s, 0, y0]); }
    if (this.at(3, 3)) { M.color(lin(0x3c3e40)); for (let s = sA + 10; s < sB - 10; s += sp.lampD) for (const n of [-(edge - 0.8), edge - 0.8]) { const y = deck(s); this.beam([s, n, y], [s, n, y + 7], 0.22, 0.22, STL); this.light(s, n, y + 7.3, 0xffd8a0); } }
    if (this.tier >= 3) for (const n of sp.n) this.light(0, n, hi(0) + 1, 0xff2010);
    M.rel(0);
  }

  // ---------------- the Queensboro Bridge: a cantilever ----------------
  // Five spans over four piers (two on the shores, two on Roosevelt Island); over each pier a tower rises to a peak
  // with finials, the top chords fall from it to the middle of each span; the deck below, the lower level inside
  cantilever() {
    const sp = this.sp, M = this.M, steel = lin(sp.col), [a0, m1, isl, m2, a1] = sp.spans;
    // Roosevelt Island along the bridge: the dry run in the middle of the crossing
    const ends = this.b.ends.map((e) => (e[0] - this.cx) * this.ux + (e[1] - this.cz) * this.uz), s0 = Math.min(...ends), s1 = Math.max(...ends);
    let best = null, run = null;
    for (let s = s0 + 300; s < s1 - 300; s += 5) { const dry = this.groundTrue(s, 0) > this.wl + 0.5; if (dry && !run) run = [s, s]; if (dry && run) run[1] = s; if (!dry && run) { if (!best || run[1] - run[0] > best[1] - best[0]) best = run; run = null; } }
    const ic = best ? (best[0] + best[1]) / 2 : 0;
    // which way is Manhattan: the longer channel span (360 m) on the side of the longer water run
    const wet = (from, dir) => { let s = from, n = 0; while (n < 900 && this.groundTrue(s, 0) <= this.wl + 0.5) { s += dir * 5; n += 5; } while (n < 900 && this.groundTrue(s, 0) > this.wl + 0.5) { s += dir * 5; n += 5; } return n; };
    const dirM = wet(ic - isl / 2, -1) >= wet(ic + isl / 2, 1) ? -1 : 1;
    const piers = [ic + dirM * (isl / 2 + m1), ic + dirM * (isl / 2), ic - dirM * (isl / 2), ic - dirM * (isl / 2 + m2)];
    const anch = [piers[0] + dirM * a0, piers[3] - dirM * a1];
    this.piers = piers;
    const all = [anch[0], ...piers, anch[1]].sort((p, q) => p - q), sA = all[0], sB = all[5];
    const deck = (this.deck = this.deckFn(sA - 40, sB + 40)); this.s0 = sA; this.s1 = sB;
    const ys = piers.map((s) => deck(s)), peakY = (s) => deck(s) + sp.peak;
    // the top chord's height at s: peaks at the piers, low in the middle of each span, low at the anchorages
    const topY = (s) => {
      for (let k = 0; k < 5; k++) {
        const p = all[k], q = all[k + 1]; if (s < p - 1e-6 || s > q + 1e-6) continue;
        const t = (s - p) / (q - p), hp = k === 0 ? sp.mid : sp.peak, hq = k === 4 ? sp.mid : sp.peak, low = sp.mid;
        const lowAt = k === 0 ? 0 : k === 4 ? 1 : 0.5; // (the anchor arms fall all the way to the anchorage)
        const h = t <= lowAt ? low + (hp - low) * (1 - t / lowAt || 0) ** 1.7 : low + (hq - low) * ((t - lowAt) / (1 - lowAt || 1)) ** 1.7;
        return deck(s) + (lowAt === 0 && t === 0 ? hp : h);
      }
      return deck(s) + sp.mid;
    };
    void ys; void peakY;
    // masonry piers (with arched openings: a box each side and a cap) up to the lower deck; anchor piers too
    M.rel(0); M.color(lin(sp.stone));
    for (const s of all) {
      const g = Math.min(this.groundTrue(s, 0), this.wl) - 3, top = deck(s) - sp.down - 0.5, W = this.F ? this.F.h + 6.5 : 21, L = 11;
      for (const e of [-1, 1]) this.box(s - L, s + L, e * 6, e * W, g, top, C.STONE);
      this.box(s - L, s + L, -W, W, top - 9, top, C.STONE, { bottom: true });
      this.collide(s, 0, L, W, g, top);
      for (const e of [-1, 1]) this.taper(s, e * (W - 2), 2.4, 2.4, 1.6, 1.6, top, top + 14, C.STONE); // (the turrets)
    }
    M.color(steel);
    const P = sp.panel, nT = sp.n;
    for (const n of nT) {
      for (let s = sA; s < sB - 0.1; s += P) {
        const s1 = Math.min(sB, s + P), b0 = deck(s) - sp.down, b1 = deck(s1) - sp.down, t0 = topY(s), t1 = topY(s1);
        if (this.at(1, 0)) { this.beam([s, n, b0], [s1, n, b1], 1.0, 1.2, STL); this.beam([s, n, t0], [s1, n, t1], 1.0, 1.1, STL); this.beam([s, n, b0], [s, n, t0], 0.7, 0.7, STL); this.beam([s, n, deck(s) + 0.3], [s1, n, deck(s1) + 0.3], 0.6, 1.4, STL); }
        if (this.at(2, 1)) { const up = Math.abs(t1 - t0) > 0.01 && t1 > t0; this.beam([s, n, up ? t0 : b0], [s1, n, up ? b1 : t1], 0.6, 0.6, STL); this.beam([s, n, up ? b0 : t0], [s1, n, up ? t1 : b1], 0.45, 0.45, STL); }
        if (this.at(3, 2)) { const sm = (s + s1) / 2, tm = topY(sm), bm = (b0 + b1) / 2; this.beam([sm, n, bm], [sm, n, tm], 0.3, 0.3, STL); this.beam([s, n, (b0 + t0) / 2], [s1, n, (b1 + t1) / 2], 0.3, 0.3, STL); }
      }
    }
    // over each pier the tower: the posts higher, a portal across, finials
    for (const s of piers) {
      const y0 = deck(s), y1 = y0 + sp.peak;
      M.rel(0);
      for (const n of nT) { this.taper(s, n, 1.4, 0.7, 1.0, 0.6, y0 - sp.down, y1 + 4, STL); this.collide(s, n, 1.6, 0.7, y0 - sp.down, y1 + 4); } /* (slim across: the deck passes between) */
      this.box(s - 1, s + 1, nT[0], nT[1], y1 - 2, y1 + 1, STL, { bottom: true });
      this.box(s - 0.8, s + 0.8, nT[0], nT[1], y0 + 18, y0 + 19.5, STL, { bottom: true });
      if (this.at(1, 0)) for (const n of nT) this.taper(s, n, 0.9, 0.9, 0.05, 0.05, y1 + 4, y1 + 12, STL); // (the finials)
      if (this.at(2, 1)) { this.beam([s, nT[0], y0 + 19.5], [s, nT[1], y1 - 2], 0.5, 0.5, STL); this.beam([s, nT[1], y0 + 19.5], [s, nT[0], y1 - 2], 0.5, 0.5, STL); }
      if (this.tier >= 3) for (const n of nT) this.light(s, n, y1 + 12.4, 0xff2010);
    }
    // lateral bracing between the two trusses along the top chord (Ultra)
    if (this.at(3, 2)) for (let s = sA; s < sB - 0.1; s += P * 2) { const s1 = Math.min(sB, s + P * 2); this.beam([s, nT[0], topY(s)], [s1, nT[1], topY(s1)], 0.3, 0.3, STL); this.beam([s, nT[1], topY(s)], [s1, nT[0], topY(s1)], 0.3, 0.3, STL); }
    // railings and lamps
    if (this.at(2, 2)) { M.color(lin(0x5a5c5e)); for (let s = sA; s < sB - 0.1; s += 12) { const s1 = Math.min(sB, s + 12), y0 = deck(s), y1 = deck(s1); for (const e of [-1, 1]) { const n = e * (Math.abs(nT[0]) - (this.F ? 0.6 : 1.2)); this.quad([s, n, y0], [s1, n, y1], [s1, n, y1 + 1.2], [s, n, y0 + 1.2], C.RAIL_IRON, [s, 0, y0], 1.2); this.quad([s, n, y0], [s1, n, y1], [s1, n, y1 + 1.2], [s, n, y0 + 1.2], C.RAIL_IRON, [s, e * 99, y0], 1.2); } } }
    if (this.at(3, 3)) { M.color(lin(0x3c3e40)); for (let s = sA + 8; s < sB - 8; s += sp.lampD) for (const e of [-1, 1]) { const n = e * (Math.abs(nT[0]) - (this.F ? 1.2 : 2)), y = deck(s); this.beam([s, n, y], [s, n, y + 7], 0.22, 0.22, STL); this.box(s - 0.3, s + 0.3, n - 0.3, n + 0.3, y + 7, y + 7.8, STL, { bottom: true }); this.light(s, n, y + 7.3, 0xffc890); } }
    if (this.tier >= 3) for (let s = sA + 6; s < sB; s += 14) for (const n of nT) this.light(s, n, topY(s) + 1, 0xfff2d8); // (the lights along the top chords)
    this.M.rel(0);
  }

  finish() { return { M: this.M, Cw: this.Cw, p0: this.P(this.s0, 0, this.deck(this.s0)), p1: this.P(this.s1, 0, this.deck(this.s1)), halfW: this.F ? 30 : 0 }; } /* (halfW 0: no deck it was fitted to, so the roads keep their own pillars there) */
}
