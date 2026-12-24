// The villages' JavaScript, as it was before kern/village.h: what tools/test/villagek.js holds the compiled one to. RefVillage: src/realBuildings.js
// RealScenery's building half; Builder: src/buildings.js's with New mode's wall cut (cutWall); piecesOf, conv: src/gfx/layers/towns.js's.
import * as THREE from 'three';
import { C, TIER, tierCells, facade, linHex, facadeSpec, facadeWords, NCELL, LY0, LYS, leanVar } from '../../../src/facades.js';
import { toLocal } from '../../../src/realworld.js';
import { mulberry32, smoothstep } from '../../../src/noise.js';
import { roadIndex, setBack, fitBox, footBoxes, irregular, lazyParts, FOOT, MAJOR, streetWalls, WORK, workSince, Refiner, fillBare } from '../../../src/setback.js';
import { inAirport, KEEP_BUILDING } from '../../../src/airportGround.js';
import { onMarina } from '../../../src/marina.js';
import { quats } from '../../../src/gfx/quats.js';
import { toHalfFloat } from '../../../src/math3.js';

const _c = new THREE.Color(), SILL_TOP = 10.5, WIN = {}, CHUNK = { low: 1000 }, FACADE_CUT = { on: true }, TOWN_FAR = { on: true };
export class Builder {
  constructor() { this.cap = 0; this.ni = 0; this.idx = new Uint32Array(1024); this.n = 0; this._grow(256); this.setFrame(0, 0, 0, 0); this.seed = 0; this.det = null; this.fine = 1; this.lyOff = 0; } // (lyOff: atl.z's datum above the frame's base)
  // typed, growable vertex storage (a big town is ~1M vertices: plain JS arrays would cost hundreds of MB)
  _grow(need) {
    if (need <= this.cap) return;
    const cap = Math.max(need, this.cap * 2), cp = (A, T, k) => { const b = new T(cap * k); if (A) b.set(A.subarray(0, this.n * k)); return b; };
    this.pos = cp(this.pos, Float32Array, 3); this.nor = cp(this.nor, Int8Array, 3); this.uv = cp(this.uv, Float32Array, 2); this.col = cp(this.col, Uint8Array, 3); this.atl = cp(this.atl, Uint8Array, 4); this.cap = cap;
  }
  setFrame(x, y, z, yaw) { this.fx = x; this.fy = y; this.fz = z; this.cs = Math.cos(yaw); this.sn = Math.sin(yaw); return this; }
  get yaw() { return Math.atan2(this.sn, this.cs); }
  _v(p, nx, ny, nz, u, v, cell, cr, cg, cb) {
    const { cs, sn } = this, i = this.vn++;
    this.pos[i * 3] = this.fx + p[0] * cs + p[2] * sn; this.pos[i * 3 + 1] = this.fy + p[1]; this.pos[i * 3 + 2] = this.fz - p[0] * sn + p[2] * cs;
    this.nor[i * 3] = Math.round((nx * cs + nz * sn) * 127); this.nor[i * 3 + 1] = Math.round(ny * 127); this.nor[i * 3 + 2] = Math.round((-nx * sn + nz * cs) * 127);
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v; this.col[i * 3] = cr; this.col[i * 3 + 1] = cg; this.col[i * 3 + 2] = cb;
    this.atl[i * 4] = cell; this.atl[i * 4 + 1] = this.seed; this.atl[i * 4 + 2] = Math.max(0, Math.min(255, Math.round((p[1] - this.lyOff + LY0) * LYS))); // (height above the frame's base: LY0 below it to 60 m above, 1/4 m steps)
  }
  // quad p0..p3 counter-clockwise seen from the front (p0 bottom-left), uv given per corner
  quad(p0, p1, p2, p3, uvs, cell, col) { this._poly(p2 === p3 ? [p0, p1, p2] : [p0, p1, p2, p3], uvs, cell, col); }
  tri(p0, p1, p2, uvs, cell, col) { this._poly([p0, p1, p2], uvs, cell, col); }
  _poly(P, uvs, cell, col) {
    const p0 = P[0], p1 = P[1], p3 = P[P.length - 1];
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = p3[0] - p0[0], by = p3[1] - p0[1], bz = p3[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    _c.set(col); const cr = Math.round(Math.min(1, _c.r) * 255), cg = Math.round(Math.min(1, _c.g) * 255), cb = Math.round(Math.min(1, _c.b) * 255);
    const o = this.n; this._grow(o + 4); this.vn = o;
    if (this.ni + 6 > this.idx.length) { const b = new Uint32Array(this.idx.length * 2); b.set(this.idx); this.idx = b; }
    for (let i = 0; i < P.length; i++) this._v(P[i], nx, ny, nz, uvs[i * 2], uvs[i * 2 + 1], cell, cr, cg, cb);
    const I = this.idx, k = this.ni;
    if (P.length === 3) { I[k] = o; I[k + 1] = o + 1; I[k + 2] = o + 2; this.ni += 3; this.n += 3; } else { I[k] = o; I[k + 1] = o + 1; I[k + 2] = o + 2; I[k + 3] = o; I[k + 4] = o + 2; I[k + 5] = o + 3; this.ni += 6; this.n += 4; }
  }
  // a flat polygon of many triangles sharing its vertices (one normal: the plane's; triangles
  // counter-clockwise seen from the front): pts [[x, y, z]], uv [[u, v]], tris [[a, b, c]] indices into pts
  fan(pts, uv, tris, cell, col) {
    if (!tris.length) return;
    let nx = 0, ny = 0, nz = 0; // (the triangles' area-weighted normal: a sliver's alone could be zero, NaN in the shader)
    for (const [i0, i1, i2] of tris) {
      const p0 = pts[i0], p1 = pts[i1], p2 = pts[i2], ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
      nx += ay * bz - az * by; ny += az * bx - ax * bz; nz += ax * by - ay * bx;
    }
    const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l;
    _c.set(col); const cr = Math.round(Math.min(1, _c.r) * 255), cg = Math.round(Math.min(1, _c.g) * 255), cb = Math.round(Math.min(1, _c.b) * 255);
    const o = this.n; this._grow(o + pts.length); this.vn = o;
    while (this.ni + tris.length * 3 > this.idx.length) { const b = new Uint32Array(this.idx.length * 2); b.set(this.idx); this.idx = b; }
    for (let i = 0; i < pts.length; i++) this._v(pts[i], nx, ny, nz, uv[i][0], uv[i][1], cell, cr, cg, cb);
    for (const [a, b, c] of tris) { this.idx[this.ni++] = o + a; this.idx[this.ni++] = o + b; this.idx[this.ni++] = o + c; }
    this.n += pts.length;
  }
  // both faces of a thin panel (railings, fences, signs)
  panel(p0, p1, p2, p3, cell, col, s = 3, uvs = null) {
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) / s, H = Math.hypot(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]) / s, u = uvs || [0, 0, L, 0, L, H, 0, H];
    this.quad(p0, p1, p2, p3, u, cell, col); this.quad(p1, p0, p3, p2, [u[2], u[3], u[0], u[1], u[6], u[7], u[4], u[5]], cell, col);
  }
  // vertical wall from (ax,az) to (bx,bz) seen from outside; u = whole bays, v = floors. Window cells get sills (detail:
  // the det builder at fine > 2, on house-sized walls only, up to SILL_TOP. Not used yet: in a Swiss valley at High
  // they were +70% of the buildings' vertices, for a 14 cm ledge)
  // (yf: the floor datum, v = 0 there; u0: the first bay's number, a facade program's door goes in bay 0)
  wall(ax, az, bx, bz, y0, y1, cell, col, bay = 3, fl = 3, u0 = 0, yf = 0) {
    if (facadeSpec(cell)?.gH > 0 && y1 > 56 && y0 < 54) { this.wall(ax, az, bx, bz, y0, 55, cell, col, bay, fl, u0, yf); this.wall(ax, az, bx, bz, 55, y1, cell, col, bay, fl, u0, yf); return; } // (atl.z stops 60 m up: LY0)
    const L = Math.hypot(bx - ax, bz - az), nb = Math.max(1, Math.round(L / bay)), v0 = (y0 - yf) / fl, v1 = (y1 - yf) / fl;
    if (this.leanCut && cell >= NCELL && this.cutWall(ax, az, bx, bz, y0, y1, cell, col, nb, fl, u0, yf)) return; /* (New mode's towns: plain pieces, cutWall) */
    this.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], [u0, v0, u0 + nb, v0, u0 + nb, v1, u0, v1], cell, col);
    const wr = WIN[cell], D = this.det;
    if (D && wr && wr.sill && wr.kind <= 1 && this.fine > 2 && L > 1 && y1 <= SILL_TOP) {
      const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux, bw = L / nb, sx = D.sillCol ?? 0xd8d4cc;
      D.setFrame(this.fx, this.fy, this.fz, this.yaw); D.seed = this.seed;
      for (let f = Math.ceil(v0 - wr.r[1] - 1e-3); (f + wr.r[3]) * fl + yf <= y1 + 0.05; f++) {
        const ys = (f + wr.r[1]) * fl + yf; if (ys < y0 - 0.05 || ys < 0.3) continue;
        for (let j = 0; j < nb; j++) {
          const s0 = (j + wr.r[0]) * bw - 0.1, s1 = (j + wr.r[2]) * bw + 0.1, cx = ax + ux * (s0 + s1) / 2, cz = az + uz * (s0 + s1) / 2;
          // one sloped quad from the wall out over the facade (seen from the street and from above alike)
          const h0 = (s1 - s0) / 2, ex = cx + nx * 0.14, ez = cz + nz * 0.14, y0s = ys - 0.07, y1s = ys + 0.03;
          D.plainQuad([ex - ux * h0, y0s, ez - uz * h0], [ex + ux * h0, y0s, ez + uz * h0], [cx + ux * h0, y1s, cz + uz * h0], [cx - ux * h0, y1s, cz - uz * h0], C.CONCRETE, sx);
        }
      }
    }
  }
  /* New mode's wall cut for the towns (#642 towns; the city's writers: cityBuild.js MeshW.cutWall). On (leanCut, set by
     realBuildings.js chunk() in New mode only), a wall written with a facade program (cell >= NCELL) is written as plain
     pieces instead, each with the atlas code its pixels draw in Classic's composed path (building_low.mat), so New's
     facade_lean draws every town wall with no composed path: a grid over the wall in (u, y), its rows at the program's
     lines (the floor datum, the ground floor's top and the shade's foot under a band, the band's top, a doorUp door's
     first floor) and its columns at the bays where a door or a shop is, each cell what Classic picks at its middle:
       door     a doorUp door (bay 0, v < 1: the first floor, over any plinth), v as the wall's
       ground   ly < gH: bay 0's door, door2 every n-th bay, else the ground code; v = max(ly, 0) / gH (a plinth's: / 3); the
                shop colours by three-bay group (the lean program's palette, Classic's hash in single precision: the GPU's
                sin may still differ, another pick for some groups), else the ground colour or the building's; under a band its shade as the corners' colour
       band     gH <= ly < gH + band: the band code, its colour or the building's
       upper    the upper code
     Cells in a row with the same code, v and colour are one quad. Returns false when the code is not a program here */
  cutWall(ax, az, bx, bz, y0, y1, cell, col, nb, fl, u0, yf) {
    const W = facadeWords(cell); if (!W) return false;
    const i0 = this.ni, n0 = this.n;
    const up = W[0], gr = W[1], door = W[2] < 255 ? W[2] : -1, door2 = W[3] < 255 && W[6] > 0 ? W[3] : -1, gH = W[4] / 20, bH = W[5] / 80, every = W[6], f = W[7];
    const gs = f & 1 ? 1 / 3 : gH > 0 ? 1 / gH : 1, shop = (f & 2) !== 0, gCol = f & 4 ? [W[12], W[13], W[14]] : null, bCol = f & 8 ? [W[8], W[9], W[10]] : null, doorUp = (f & 32) !== 0 && door >= 0;
    _c.set(col); const base = [Math.round(Math.min(1, _c.r) * 255), Math.round(Math.min(1, _c.g) * 255), Math.round(Math.min(1, _c.b) * 255)];
    const lo = this.lyOff, ly = (y) => Math.max(-LY0, Math.min(255 / LYS - LY0, y - lo)), vOf = (y) => (y - yf) / fl;
    const rows = [y0, y1];
    /* (no row at the floor datum: the ground's v goes linearly from the wall's foot. A plinth (metric: its 3 m tiles, #642 facade
       detail) has v linear in ly, negative below the datum: its stone runs on at its own scale, not stretched; another ground code
       holds Classic's max(ly, 0) at the foot, a little stretched there. A row at the datum would cost +10% of the towns' vertices) */
    if (gH > 0) { rows.push(lo + gH); if (bH > 0) rows.push(lo + gH - 0.35, lo + gH + bH); }
    if (doorUp) rows.push(yf + fl);
    const R = [...new Set(rows.filter((y) => y >= y0 && y <= y1).map((y) => Math.round(y * 1000) / 1000))].sort((a, b) => a - b).filter((y, i, A) => i === 0 || y - A[i - 1] > 0.01);
    const ua = u0, ub = u0 + nb, cols = [ua, ub];
    if (door >= 0 && gH + (doorUp ? 1 : 0) > 0) cols.push(0, 1);
    if (shop || door2 >= 0) for (let u = Math.ceil(ua); u <= ub; u++) cols.push(u);
    const U = [...new Set(cols.filter((u) => u >= ua && u <= ub))].sort((a, b) => a - b);
    const fr = Math.fround, bh1 = (x, y) => { const s = fr(fr(Math.sin(fr(fr(x * fr(12.9898)) + fr(y * fr(78.233))))) * fr(43758.5453)); return s - Math.floor(s); }; /* (in single precision, as the GPU's) */
    const shopH = fr(fr((this.seed & 255) * fr(0.37)) + cell);
    const pal = (h) => (h < 0.2 ? [0.03, 0.03, 0.03] : h < 0.34 ? [0.03, 0.09, 0.05] : h < 0.46 ? [0.2, 0.02, 0.025] : h < 0.58 ? [0.02, 0.04, 0.12] : h < 0.7 ? [0.75, 0.68, 0.52] : h < 0.82 ? [0.12, 0.13, 0.14] : h < 0.91 ? [0.02, 0.14, 0.13] : [0.45, 0.04, 0.03]).map((x) => Math.round(x * 255));
    const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    /* what a cell (rows ya..yb, bays from u) draws: [code, v of a height, colour, shade of a height] */
    const gvF = f & 1 ? (y) => ly(y) * gs : (y) => Math.max(ly(y), 0) * gs, shF = bH > 0 ? (y) => 1 - 0.4 * sm(gH - 0.35, gH, ly(y)) : null, PAL = new Map();
    /* (#642 facade detail: the detail layers, facades.js LEAN_VAR, read through the piece byte (1 + the layer, + 128 not floodlit; atl.w
       0: all of the piece): a shop group's awning (Classic's pick: its hash of the group and the seed under 0.45), the band's mouldings
       (v 0..1 over the band)) */
    const awnL = shop ? leanVar('awn', gr) : -1, bandL = bH > 0 ? leanVar('band', W[11]) : -1, sd = this.seed & 255;
    const bvF = (y) => Math.min(0.995, Math.max(0, (ly(y) - gH) / bH));
    const pick = (ym, um) => {
      const l = ly(ym), b0 = Math.floor(um);
      if (doorUp && b0 === 0 && vOf(ym) < 1) return [door, vOf, base, null, 255];
      if (gH > 0 && l < gH) {
        const c = door >= 0 && b0 === 0 ? door : door2 >= 0 && ((b0 % every) + every) % every === 0 ? door2 : gr, gp = Math.floor((b0 + 1) / 3);
        const tint = shop ? PAL.get(gp) || PAL.set(gp, pal(bh1(shopH, gp))).get(gp) : gCol || base;
        return [c, gvF, tint, shF, c === gr && awnL >= 0 && bh1(fr(gp + 0.5), fr(fr(sd * fr(1.37)) + 11)) < 0.45 ? 129 + awnL : 255];
      }
      if (bH > 0 && l < gH + bH) return bandL >= 0 ? [W[11], bvF, bCol || base, null, 129 + bandL] : [W[11], vOf, bCol || base, null, 255];
      return [up, vOf, base, null, 255];
    };
    const at = (u) => { const t = (u - u0) / nb; return [ax + (bx - ax) * t, az + (bz - az) * t]; };
    for (let r = 0; r + 1 < R.length; r++) {
      const ya = R[r], yb = R[r + 1], ym = (ya + yb) / 2;
      for (let k = 0; k + 1 < U.length;) {
        const P = pick(ym, (U[k] + U[k + 1]) / 2); let e = k + 1;
        while (e + 1 < U.length) { const Q = pick(ym, (U[e] + U[e + 1]) / 2); if (Q[0] !== P[0] || Q[1] !== P[1] || Q[2] !== P[2] || Q[3] !== P[3] || Q[4] !== P[4]) break; e++; }
        const [sx, sz] = at(U[k]), [ex, ez] = at(U[e]), va = P[1](ya), vb = P[1](yb);
        this.quad([sx, ya, sz], [ex, ya, ez], [ex, yb, ez], [sx, yb, sz], [U[k], va, U[e], va, U[e], vb, U[k], vb], P[0], 0);
        const o = this.n - 4, Cl = this.col;
        for (let j = 0; j < 4; j++) { const s = P[3] ? P[3](j < 2 ? ya : yb) : 1; for (let q = 0; q < 3; q++) Cl[(o + j) * 3 + q] = Math.round(P[2][q] * s); }
        if (P[4] !== 255) { const R = (this.shR ||= []), l = R[R.length - 1]; if (l && l[0] + l[1] === o && l[2] === P[4]) l[1] += 4; else R.push([o, 4, P[4]]); } /* (the piece byte's runs: [first vertex, count, byte]) */
        k = e;
      }
    }
    /* (#642 vehicles rest, the towns' far level: lvFar on (realBuildings.js chunk, New mode), a wall cut into more than one
       piece is also written whole, its quad before the cut with the upper code and the building's colour from the foot to
       the top, as the city's far walls (cityBuild.js FAR_WALLS). Its pieces' triangles are the near level's, the quad the
       far level's (userData.lv: index ranges); src/gfx/layers/towns.js draws each by the core's distance levels) */
    if (this.lvFar && this.n - n0 > 4) {
      (this.lvN ||= []).push(i0, this.ni - i0);
      const fi = this.ni, va = vOf(y0), vb = vOf(y1);
      this.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], [ua, va, ub, va, ub, vb, ua, vb], up, 0);
      const o = this.n - 4, Cl = this.col; for (let j = 0; j < 4; j++) for (let q = 0; q < 3; q++) Cl[(o + j) * 3 + q] = base[q];
      (this.lvF ||= []).push(fi, this.ni - fi);
    }
    return true;
  }
  // oriented box: centre (cx,cz), along-axis (ux,uz) half length hu, half depth hn, from y0 to y1. sides: which of the
  // four sides to write (0 faces +n, 1 +u, 2 -n, 3 -u; n = (-uz, ux)), default all
  obox(cx, cz, ux, uz, hu, hn, y0, y1, cell, col, { top = true, s = 3, sides = null } = {}) {
    const nx = -uz, nz = ux, c = (a, b) => [cx + ux * a + nx * b, 0, cz + uz * a + nz * b];
    const P = [c(-hu, hn), c(hu, hn), c(hu, -hn), c(-hu, -hn)];
    for (let k = 0; k < 4; k++) { if (sides && !sides.includes(k)) continue; const p = P[k], q = P[(k + 1) % 4]; this.plainQuad([p[0], y0, p[2]], [q[0], y0, q[2]], [q[0], y1, q[2]], [p[0], y1, p[2]], cell, col, s); }
    if (top) this.plainQuad([P[0][0], y1, P[0][2]], [P[1][0], y1, P[1][2]], [P[2][0], y1, P[2][2]], [P[3][0], y1, P[3][2]], cell, col, s); // (counter-clockwise from above: faces up)
  }
  // plain surface with metre-scaled uv (no windows), any orientation
  plainQuad(p0, p1, p2, p3, cell, col, s = 3) {
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) / s, H = Math.hypot(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]) / s;
    this.quad(p0, p1, p2, p3, [0, 0, L, 0, L, H, 0, H], cell, col);
  }
  // axis-aligned box (local), sides + top (+bottom)
  box(cx, y0, cz, w, h, d, cell, col, { top = true, bottom = false, topCell = cell, topCol = col, s = 3 } = {}) {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h;
    this.plainQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], cell, col, s);
    this.plainQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], cell, col, s);
    this.plainQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], cell, col, s);
    this.plainQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], cell, col, s);
    if (top) this.plainQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], topCell, topCol, s);
    if (bottom) this.plainQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], cell, col, s);
  }
  // upright cylinder / cone frustum (local), optional flat cap
  cyl(cx, cz, y0, y1, r0, r1, seg, cell, col, { cap = false, capCol = col, capCell = cell, s = 3 } = {}) {
    const circ = 2 * Math.PI * Math.max(r0, r1), us = Math.max(1, Math.round(circ / s));
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      const p = (a, r, y) => [cx + Math.sin(a) * r, y, cz + Math.cos(a) * r];
      const u0 = (k / seg) * us, u1 = ((k + 1) / seg) * us, v1 = (y1 - y0) / s;
      this.quad(p(a0, r0, y0), p(a1, r0, y0), p(a1, r1, y1), p(a0, r1, y1), [u0, 0, u1, 0, u1, v1, u0, v1], cell, col);
      if (cap && r1 > 0.01) this.tri(p(a0, r1, y1), p(a1, r1, y1), [cx, y1, cz], [0, 0, 1, 0, 0.5, 0.5], capCell, capCol);
    }
  }
  dome(cx, cz, y0, r, seg, rings, cell, col) {
    for (let j = 0; j < rings; j++) {
      const b0 = (j / rings) * Math.PI / 2, b1 = ((j + 1) / rings) * Math.PI / 2;
      this.cyl(cx, cz, y0 + Math.sin(b0) * r, y0 + Math.sin(b1) * r, Math.cos(b0) * r, Math.cos(b1) * r, seg, cell, col);
    }
  }
  // gable roof over a w x d footprint, ridge along z. Gable ends filled with wallCell. The roof has thickness (fascia
  // and barge boards), a soffit underneath, a ridge cap; gutters + downpipes go to the detail builder.
  gable(w, d, y, rise, over, cell, col, wallCell, wallCol, { under = null, ends = true, overZ = over, overN = over, trim = C.TRIM, trimCol = 0xf0eee8, gutter = true, th = 0.22 } = {}) {
    // (overN: the eave overhang on the -x side, when it differs: a veranda under the roof carried on down)
    const hw = w / 2, ex = hw + over, exN = hw + overN, ez = d / 2 + overZ, ye = y - over * rise / hw, yeN = y - overN * rise / hw, yr = y + rise, sl = Math.hypot(ex, yr - ye) / 3, slN = Math.hypot(exN, yr - yeN) / 3, L = (2 * ez) / 3;
    this.quad([ex, ye, ez], [ex, ye, -ez], [0, yr, -ez], [0, yr, ez], [0, 0, L, 0, L, sl, 0, sl], cell, col);
    this.quad([-exN, yeN, -ez], [-exN, yeN, ez], [0, yr, ez], [0, yr, -ez], [0, 0, L, 0, L, slN, 0, slN], cell, col);
    if (ends) {
      const z = d / 2, v = rise / 3, u = w / 3;
      this.tri([-hw, y, z], [hw, y, z], [0, yr, z], [0, y / 3, u, y / 3, u / 2, y / 3 + v], wallCell, wallCol);
      this.tri([hw, y, -z], [-hw, y, -z], [0, yr, -z], [0, y / 3, u, y / 3, u / 2, y / 3 + v], wallCell, wallCol);
    }
    if (over > 0.05 || overZ > 0.05) {
      const t = th, yb = ye - t, ybN = yeN - t, yrb = yr - t;
      // soffit (underside), slightly below the roof plane = visible thickness
      const sc = under ?? trim, scol = under != null ? 0xffffff : trimCol;
      this.quad([0, yrb, ez], [0, yrb, -ez], [ex, yb, -ez], [ex, yb, ez], [0, 0, L, 0, L, sl, 0, sl], sc, scol);
      this.quad([0, yrb, -ez], [0, yrb, ez], [-exN, ybN, ez], [-exN, ybN, -ez], [0, 0, L, 0, L, slN, 0, slN], sc, scol);
      // fascia along the eaves
      this.plainQuad([ex, yb, ez], [ex, yb, -ez], [ex, ye, -ez], [ex, ye, ez], trim, trimCol);
      this.plainQuad([-exN, ybN, -ez], [-exN, ybN, ez], [-exN, yeN, ez], [-exN, yeN, -ez], trim, trimCol);
      // barge boards along the rakes
      for (const z of [ez, -ez]) {
        const f = z > 0 ? 1 : -1;
        if (f > 0) { this.plainQuad([0, yrb, z], [ex, yb, z], [ex, ye, z], [0, yr, z], trim, trimCol); this.plainQuad([-exN, ybN, z], [0, yrb, z], [0, yr, z], [-exN, yeN, z], trim, trimCol); }
        else { this.plainQuad([ex, yb, z], [0, yrb, z], [0, yr, z], [ex, ye, z], trim, trimCol); this.plainQuad([0, yrb, z], [-exN, ybN, z], [-exN, yeN, z], [0, yr, z], trim, trimCol); }
      }
    }
    // ridge cap
    const rcw = 0.22, rcy = rcw * rise / ex;
    this.quad([rcw, yr - rcy + 0.02, ez], [rcw, yr - rcy + 0.02, -ez], [0, yr + 0.12, -ez], [0, yr + 0.12, ez], [0, 0, L, 0, L, 0.1, 0, 0.1], cell, _c.set(col).multiplyScalar(0.8).getHex());
    this.quad([-rcw, yr - rcy + 0.02, -ez], [-rcw, yr - rcy + 0.02, ez], [0, yr + 0.12, ez], [0, yr + 0.12, -ez], [0, 0, L, 0, L, 0.1, 0, 0.1], cell, _c.set(col).multiplyScalar(0.8).getHex());
    if (gutter && this.det && this.fine > 0 && over > 0.15) { if (overN === over) this._gutters([[ex, -ez, ex, ez], [-exN, ez, -exN, -ez]], ye - 0.12, y); else { this._gutters([[ex, -ez, ex, ez]], ye - 0.12, y); this._gutters([[-exN, ez, -exN, -ez]], yeN - 0.12, y); } }
  }
  // gutters along local edges [[x0,z0,x1,z1]...] at height gy, downpipes at the ends down to the ground
  _gutters(edges, gy, wallTop) {
    const D = this.det; D.setFrame(this.fx, this.fy, this.fz, this.yaw); D.seed = this.seed;
    for (const [x0, z0, x1, z1] of edges) {
      const L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L, nx = -uz, nz = ux;
      // (n points in under the roof: only the faces seen from outside are written: the gutter's outer face and the
      // downpipe's, 8 vertices an eave)
      D.obox((x0 + x1) / 2 + nx * 0.06, (z0 + z1) / 2 + nz * 0.06, ux, uz, L / 2, 0.08, gy - 0.07, gy + 0.07, C.METAL, 0x8a8a84, { top: false, sides: [2] });
      if (this.fine > 1) { const px = x1 - ux * 0.4 + nx * 0.02, pz = z1 - uz * 0.4 + nz * 0.02; D.obox(px - nx * 0.25, pz - nz * 0.25, ux, uz, 0.05, 0.05, -0.3, gy, C.METAL, 0x7a7a74, { top: false, sides: [2] }); }
    }
  }
  // hip roof (or pyramid when square), with fascia, soffit, hip caps and gutters on all four sides
  hip(w, d, y, rise, over, cell, col, { trim = C.TRIM, trimCol = 0xf0eee8, gutter = true, th = 0.2 } = {}) {
    const ex = w / 2 + over, ez = d / 2 + over, ye = y - over * rise / (w / 2), yr = y + rise, rz = Math.max(0, ez - ex), slx = Math.hypot(ex, yr - ye) / 3, slz = Math.hypot(ez - rz, yr - ye) / 3;
    this.quad([ex, ye, ez], [ex, ye, -ez], [0, yr, -rz], [0, yr, rz], [0, 0, 2 * ez / 3, 0, (ez + rz) / 3, slx, (ez - rz) / 3, slx], cell, col);
    this.quad([-ex, ye, -ez], [-ex, ye, ez], [0, yr, rz], [0, yr, -rz], [0, 0, 2 * ez / 3, 0, (ez + rz) / 3, slx, (ez - rz) / 3, slx], cell, col);
    this.tri([-ex, ye, ez], [ex, ye, ez], [0, yr, rz], [0, 0, 2 * ex / 3, 0, ex / 3, slz], cell, col);
    this.tri([ex, ye, -ez], [-ex, ye, -ez], [0, yr, -rz], [0, 0, 2 * ex / 3, 0, ex / 3, slz], cell, col);
    if (over > 0.05) {
      const yb = ye - th;
      const c = [[ex, ez], [ex, -ez], [-ex, -ez], [-ex, ez]];
      for (let k = 0; k < 4; k++) { const p = c[k], q = c[(k + 1) % 4]; this.plainQuad([p[0], yb, p[1]], [q[0], yb, q[1]], [q[0], ye, q[1]], [p[0], ye, p[1]], trim, trimCol); }
      const ix = w / 2, iz = d / 2; // soffit ring: from the fascia in to the wall line
      const ci = [[ix, iz], [ix, -iz], [-ix, -iz], [-ix, iz]];
      for (let k = 0; k < 4; k++) { const p = c[k], q = c[(k + 1) % 4], pi = ci[k], qi = ci[(k + 1) % 4]; this.plainQuad([q[0], yb, q[1]], [p[0], yb, p[1]], [pi[0], y - 0.05, pi[1]], [qi[0], y - 0.05, qi[1]], trim, trimCol); }
      if (gutter && this.det && this.fine > 0 && over > 0.2) this._gutters([[ex, -ez, ex, ez], [-ex, ez, -ex, -ez], [ex, ez, -ex, ez], [-ex, -ez, ex, -ez]], ye - 0.12, y);
    }
  }
  // lean-to (shed) roof: high edge at -z, low edge at +z
  shedRoof(w, d, y, rise, over, cell, col, wallCell, wallCol) {
    const ex = w / 2 + over, ez = d / 2 + over, yl = y - over * rise / d, yh = y + rise + over * rise / d, sl = Math.hypot(2 * ez, yh - yl) / 3;
    this.quad([-ex, yl, ez], [ex, yl, ez], [ex, yh, -ez], [-ex, yh, -ez], [0, 0, 2 * ex / 3, 0, 2 * ex / 3, sl, 0, sl], cell, col);
    this.quad([ex, yl - 0.18, ez], [-ex, yl - 0.18, ez], [-ex, yh - 0.18, -ez], [ex, yh - 0.18, -ez], [0, 0, 1, 0, 1, 1, 0, 1], C.TRIM, 0xe8e6e0);
    this.plainQuad([-ex, yl - 0.18, ez], [ex, yl - 0.18, ez], [ex, yl, ez], [-ex, yl, ez], C.TRIM, 0xe8e6e0);
    const hd = d / 2, hw = w / 2;
    this.tri([hw, y, hd], [hw, y, -hd], [hw, y + rise, -hd], [0, 0, d / 3, 0, d / 3, rise / 3], wallCell, wallCol);
    this.tri([-hw, y, -hd], [-hw, y, hd], [-hw, y + rise, -hd], [0, 0, d / 3, 0, 0, rise / 3], wallCell, wallCol);
    this.plainQuad([hw, y, -hd], [-hw, y, -hd], [-hw, y + rise, -hd], [hw, y + rise, -hd], wallCell, wallCol);
  }
  // flat roof with a parapet (walls must already reach y + ph) and a coping
  flat(w, d, y, ph, cell, col, wallCell, wallCol) {
    const hw = w / 2, hd = d / 2, i = 0.3;
    this.plainQuad([-hw + i, y, hd - i], [hw - i, y, hd - i], [hw - i, y, -hd + i], [-hw + i, y, -hd + i], cell, col);
    if (ph > 0.05) {
      const a = [[-hw + i, hd - i], [hw - i, hd - i], [hw - i, -hd + i], [-hw + i, -hd + i]];
      for (let k = 0; k < 4; k++) { const p = a[k], q = a[(k + 1) % 4]; this.plainQuad([q[0], y, q[1]], [p[0], y, p[1]], [p[0], y + ph, p[1]], [q[0], y + ph, q[1]], wallCell, wallCol); }
      const o = [[-hw - 0.06, hd + 0.06], [hw + 0.06, hd + 0.06], [hw + 0.06, -hd - 0.06], [-hw - 0.06, -hd - 0.06]], cc = 0xe0ddd6, yc = y + ph + 0.08;
      for (let k = 0; k < 4; k++) { const p = o[k], q = o[(k + 1) % 4], pi = a[k], qi = a[(k + 1) % 4]; this.plainQuad([p[0], yc, p[1]], [q[0], yc, q[1]], [qi[0], yc, qi[1]], [pi[0], yc, pi[1]], C.CONCRETE, cc); this.plainQuad([p[0], y + ph, p[1]], [q[0], y + ph, q[1]], [q[0], yc, q[1]], [p[0], yc, p[1]], C.CONCRETE, cc); }
    }
  }
  // walls around a w x d footprint from y0 to y1; front (+z) can have its own cell and a door in the middle bay
  walls(w, d, y0, y1, cell, col, { front = cell, side = cell, back = side, door = null, fl = 3, doorAt = 0.5 } = {}) {
    const hw = w / 2, hd = d / 2;
    if (door != null) {
      const nb = Math.max(1, Math.round(w / 3)), bw = w / nb, k = Math.min(nb - 1, Math.floor(nb * doorAt)), xa = -hw + k * bw, xb = xa + bw, y2 = Math.min(y1, Math.max(y0 + fl, fl));
      if (k > 0) this.wall(-hw, hd, xa, hd, y0, y2, front, col, bw, fl);
      this.wall(xa, hd, xb, hd, y0, y2, door, col, bw, fl);
      if (k < nb - 1) this.wall(xb, hd, hw, hd, y0, y2, front, col, bw, fl);
      if (y1 > y2 + 0.01) this.wall(-hw, hd, hw, hd, y2, y1, front, col, 3, fl);
    } else this.wall(-hw, hd, hw, hd, y0, y1, front, col, 3, fl);
    this.wall(hw, hd, hw, -hd, y0, y1, side, col, 3, fl);
    this.wall(hw, -hd, -hw, -hd, y0, y1, back, col, 3, fl);
    this.wall(-hw, -hd, -hw, hd, y0, y1, side, col, 3, fl);
  }
  // a visible plinth / foundation band around the footprint
  plinth(w, d, h, cell = C.CONCRETE, col = 0xb8b4ac) { this.box(0, -0.6, 0, w + 0.12, h + 0.6, d + 0.12, cell, col, { top: false }); }
  toGeometry() {
    const g = new THREE.BufferGeometry();
    const n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor.slice(0, n * 3), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, n * 3), 3, true));
    g.setAttribute('atl', new THREE.BufferAttribute(this.atl.slice(0, n * 4), 4, false));
    if (this.lvN) { g.userData.lv = { near: Uint32Array.from(this.lvN), far: Uint32Array.from(this.lvF) }; this.lvN = this.lvF = null; } /* (#642 vehicles rest: the far level's index ranges, cutWall) */
    if (this.shR) { g.userData.shR = this.shR; this.shR = null; } /* (New mode's towns: the piece byte's runs, Builder.cutWall; src/gfx/layers/towns.js puts them in CUSTOM0 w) */
    const I = this.idx.subarray(0, this.ni);
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? I.slice() : Uint16Array.from(I), 1));
    this.pos = this.nor = this.uv = this.col = this.atl = null; this.idx = new Uint32Array(0); this.cap = 0; // free the staging buffers
    g.computeBoundingBox(); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere()); // (the sphere round the box: one pass over the vertices, not two, #371)
    this.geo = g; // (destruction.js finds a building's vertices through the builder that wrote them)
    return g;
  }
  get empty() { return this.n === 0; }
}

// kind codes from the bake: 0 house, 1 apartments, 2 farm / barn / shed, 3 church, 4 industrial / commercial, 5 hotel, 6 public
const WALLS = { plaster: [0xf2ece0, 0xe8dcc4, 0xefe2c8, 0xdcd0b8, 0xe6dccc, 0xd8d4c8, 0xf0e8d8], wood: [0xffffff, 0xf0e0c8, 0xd8b898, 0xc8a080] }; // tints over the photo atlas (buildings.js)
const ROOFS = { tile: [0x7a5444, 0x6e4a3c, 0x845a48, 0x664436, 0x8a6250], grey: [0x6a6c70, 0x5a5c62, 0x7a7266, 0x666058], shingle: [0x6e6254, 0x5e544a, 0x7a6c5c, 0x645c54, 0x84786a] }; // (shingles weathered dark: grey-brown)
// loc.osmStyle 'tropical' (Bora Bora): painted plaster and timber houses under corrugated metal, pandanus thatch on the
// resorts, and overwater bungalows (kind 7, or any building standing in the lagoon) on stilts with their piers
const TROPIC = {
  walls: [0xf6f2e8, 0xf2ead6, 0xe6efe2, 0xf4dcc8, 0xd8eaee, 0xf6e6b8, 0xffffff, 0xe8d8c0], wood: [0xfff0dc, 0xf4e0c4, 0xffffff, 0xe8d0b0], // (over the light timber cell: pale to honey)
  metal: [0xa8442e, 0x8e3a2a, 0x3f6e52, 0x3d5f86, 0xc8c8c4, 0xb8b4aa, 0x5a7a8a, 0x7a2e2a], thatch: [0xc8b494, 0xb8a282, 0xd8c49e, 0xa8947a, 0xe6cc96], // (pandanus weathers grey-brown: from the air the resorts' roofs are taupe, a fresh one golden)
};
const DECK = 1.7; // m above the water: bungalow floors and pier decks
// loc.osmStyle 'rustic' (the Grand Canyon): log and stucco tints, low metal roofs in park green and brown
const RUSTIC = {
  log: [0xd8b898, 0xc8a07c, 0xe8c8a8, 0xb88c68, 0xf0d8bc], stucco: [0xd8b896, 0xc8a07a, 0xe0c8a8, 0xbc9474, 0xd4ae8c],
  metal: [0x3f5e48, 0x4a6a4a, 0x56704e, 0x35503e, 0x6a4e3a, 0x5a4232], shingle: [0x6a5444, 0x5a463a, 0x7a6250],
};
// A box roof (gable, hip) spans the footprint's oriented rectangle: only on footprints filling RECT of it, with no point
// of the rectangle's outline more than GAP (m) outside them (a big building's missing corner can be 9% of its rectangle
// and still metres across)
const RECT = 0.9, GAP = 0.6;
// a wall cell's gable ends (the wall above the eaves, no windows)
const END = { [C.WOOD_WIN]: C.WOOD, [C.LOG_WIN]: C.LOG, [C.TIMBER_WIN]: C.CLAP, [C.CLAP_WIN]: C.CLAP, [C.ADOBE_WIN]: C.ADOBE, [C.ADOBE_WIN2]: C.ADOBE, [C.MOTEL_DOOR]: C.ADOBE, [C.STONE_WIN]: C.STONE, [C.CONCRETE]: C.CONCRETE, [C.METAL]: C.METAL, [C.CHURCH_WIN]: C.PLAIN, [C.BOARDS]: C.BOARDS, [C.WOOD]: C.WOOD };

export class RefVillage {
  constructor(w) { this.w = w; this.grid = new Map(); this.chunks = new Map(); this.count = 0; this.chunkM = CHUNK[w.qBase] ?? 2000; }
  // ---------------- buildings ----------------
  buildBuildings(list) {
    const w0 = { ...WORK }, t0 = performance.now(), roads = roadIndex(this.w); this.setbacks = { cut: 0, dropped: 0, through: 0, flat: 0, ms: performance.now() - t0 }; // (ms: the index and the cuts)
    this.footStats = { n: 0, irr: 0, boxes: 0, max: 0, ms: 0, lazy: 0, load: 0 }; // (the collision boxes: ms in footBoxes, whenever; lazy: the slowest worked out after load; load: at load)
    this.refiner = new Refiner(); // (a huge footprint's boxes, a piece at a time after load: setback.js tiledBoxes)
    const W = this.w, seed0 = W.loc.seed * 5 + 3, lowQ = W.qName === 'low', wl = W.waterLevel;
    // each place's own building rules (loc.osmStyle): 'tropical' Bora Bora, 'rustic' the Grand Canyon, else the Alps
    const trop = W.loc.osmStyle === 'tropical', rustic = W.loc.osmStyle === 'rustic', alpine = !trop && !rustic;
    this.lodgeZones = (W.loc.lodges || []).map(([lat, lon, rr]) => [...toLocal(W.real.meta, lat, lon), rr]);
    this.stats = { n: 0, roof: [0, 0, 0, 0, 0, 0], tiered: 0, balcony: 0, porch: 0, walk: 0, steeple: 0 }; // (what was built: tools/test/bldcheck.js)
    const one = (b, src) => {
      const [kind, hTag, lv, rsTag, rhTag, minH, flat] = b;
      if (flat.length < 6) return;
      let P = []; for (let k = 0; k < flat.length; k += 2) P.push([flat[k], flat[k + 1]]);
      const ring = () => { let cx = 0, cz = 0, area = 0; for (let k = 0; k < P.length; k++) { const a = P[k], c = P[(k + 1) % P.length]; cx += a[0]; cz += a[1]; area += a[0] * c[1] - c[0] * a[1]; } return [cx / P.length, cz / P.length, area * 0.5]; };
      let [cx, cz, area] = ring();
      // each building's own random sequence, from where it stands (before any setback): its style is the same whichever
      // others are left out (Low skips the small ones, setbacks drop some) and whatever order they come in
      const r = buildingRng(seed0, cx, cz);
      if (Math.abs(area) < (lowQ ? 60 : W.qName === 'medium' ? 25 : 0)) return; // lighter on tablets: no garden sheds
      if (inAirport(cx, cz, KEEP_BUILDING)) return; // the game's own airport (its fence and its lights' rows, airportGround.js)
      if (onMarina(W, P)) return; // nor on the marina's patch (marina.js)
      // oriented bounding box: the edge direction giving the smallest rectangle; long axis u, half sizes hl >= hw, centre
      const obb = () => {
        let best = null;
        for (let k = 0; k < P.length; k++) {
          const a = P[k], c = P[(k + 1) % P.length], ex = c[0] - a[0], ez = c[1] - a[1], L = Math.hypot(ex, ez); if (L < 0.5) continue;
          const ux = ex / L, uz = ez / L;
          let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
          for (const p of P) { const u = p[0] * ux + p[1] * uz, v = -p[0] * uz + p[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
          const ar = (u1 - u0) * (v1 - v0);
          if (!best || ar < best.ar) best = { ar, ux, uz, u0, u1, v0, v1 };
        }
        if (!best) return null;
        let { ux, uz } = best, hl = (best.u1 - best.u0) / 2, hw = (best.v1 - best.v0) / 2;
        const um = (best.u0 + best.u1) / 2, vm = (best.v0 + best.v1) / 2;
        if (hw > hl) { [hl, hw] = [hw, hl]; [ux, uz] = [-uz, ux]; }
        return { ox: um * best.ux - vm * best.uz, oz: um * best.uz + vm * best.ux, ux, uz, hl, hw, ar: best.ar };
      };
      const P0 = P, A0 = Math.abs(area), O0 = obb();
      if (!O0) return;
      const rect = A0 / Math.max(1, O0.ar);
      // ground under it: walls start just below the lowest corner
      let g0 = Infinity, g1 = -Infinity;
      for (const p of P0) { const h = W.sampleGrid(p[0], p[1]); g0 = Math.min(g0, h); g1 = Math.max(g1, h); }
      const wet = trop && (kind === 7 || g0 < wl + 0.2); // on stilts over the lagoon
      if (wet ? A0 > 900 || g0 < wl - 15 : g0 < wl - 2) return;
      const base = wet ? wl + DECK : g0 - 0.6;
      // (its looks, roof and height from the footprint as mapped: the setback below cuts the walls, not the style)
      let { ox, oz, ux, uz, hl, hw } = O0; const A = A0;
      // ---- roof shape: 0 flat, 1 gable, 2 hip, 5 a gable cut to the footprint (fitGable). Box roofs (gable, hip) span the
      // footprint's oriented rectangle, so they go only on near-rectangular footprints (on any other shape they'd overhang
      // its empty corners); hipped roofs only where tagged or chosen for a near-rectangle
      let boxy = rect >= RECT;
      for (let a = -1; boxy && a <= 1; a += 0.5) for (const b of a === -1 || a === 1 ? [-1, -0.5, 0, 0.5, 1] : [-1, 1]) { // (the rectangle's outline, 16 points)
        if (outsideRing(P, ox + ux * a * hl - uz * b * hw, oz + uz * a * hl + ux * b * hw) > GAP) { boxy = false; break; }
      }
      const big = A > 450, small = A < 35;
      let roof = rsTag === 4 ? 1 : rsTag === 3 ? 2 : rsTag;
      if (roof < 0) roof = (kind === 4 || kind === 6) && A > 350 ? 0 : trop && kind === 1 && big ? 0 : 1;
      if (alpine && roof === 0 && kind !== 4) roof = 1; // the Alps: flat roofs only on industrial buildings
      // (no giant gables on the huge halls: but the canyon's big lodges keep their low roofs)
      if (!alpine && roof !== 0 && hw > 16 && kind !== 3 && !(rustic && (kind === 1 || kind === 5))) roof = 0;
      const pick = r(); // (drawn whatever the shape: the rest of the building's sequence doesn't depend on it)
      if (roof === 1 && rsTag < 0 && boxy && (alpine ? (kind === 1 || kind === 5 || kind === 6 ? pick < 0.4 : kind === 0 && A > 140 && pick < 0.15) : trop && (wet || kind === 5) && A < 500)) roof = 2;
      if ((roof === 1 || roof === 2) && !boxy) roof = 5;
      const steep = trop && (wet || kind === 5); // thatched resort roofs
      let pitch = kind === 3 ? 1.1 : steep ? 0.95 : kind === 2 ? 0.5 : rustic ? 0.33 : trop ? 0.38 : 0.58;
      // ---- walls: tagged height, from levels, or by kind and size (Bora Bora's houses and the canyon's cabins one storey)
      let rise, walls, eave;
      const heights = () => { // (from the box's width: again if a setback cut it)
        rise = roof === 0 ? 0 : rhTag > 0 ? rhTag : Math.min(hw * pitch * (hw > 16 ? 0.6 : 1), trop ? 5.5 : 9);
        if (hTag > 0) walls = Math.max(2.5, hTag - minH - rise);
        else if (lv > 0) walls = lv * 2.9 + 0.5;
        else if (trop) walls = wet ? 2.9 : small ? 2.5 : kind === 0 || kind === 7 ? 3.6 : kind === 1 ? 8.8 : kind === 3 ? 7.5 : kind === 5 ? (A > 600 ? 7.2 : 3.6) : 5.5;
        else if (rustic) walls = small ? 2.6 : kind === 0 ? (A > 220 ? 6.2 : 3.4) : kind === 1 || kind === 5 ? (A > 1500 ? 9.2 : 6.2) : kind === 2 ? 4 : kind === 3 ? 7 : 6;
        else walls = small ? 2.6 : kind === 0 ? (A > 160 ? 8.6 : 5.9) : kind === 1 ? 11.5 : kind === 2 ? 4.8 : kind === 3 ? 10 : kind === 4 ? 7.5 : kind === 5 ? 12.5 : 9.5;
        if (hTag > 0 && hTag - minH < walls + rise) rise = Math.max(0, hTag - minH - walls);
        eave = wet ? walls : (g0 + g1) / 2 + minH + walls - base;
      };
      heights();
      // ---- style, per place
      const hAbs = (g0 + g1) / 2;
      let chalet = false, motel = false, wallCell, wallCol, roofCell, roofC;
      if (trop) {
        // Bora Bora: painted plaster or light timber under corrugated metal in island colours, pandanus thatch on the
        // resorts; plain windows (no European shutters), no flower boxes
        const thatch = (wet || kind === 5 || (kind === 0 && r() < 0.12)) && A < 600;
        const timber = wet || (thatch && r() < 0.6) || r() < 0.15;
        wallCell = kind === 3 ? C.CHURCH_WIN : timber ? C.TIMBER_WIN : kind === 4 ? C.CONCRETE : small ? C.PLAIN : [C.WIN, C.WIN, C.CLAP_WIN][(r() * 3) | 0];
        wallCol = kind === 3 ? 0xf6f4ee : timber ? TROPIC.wood[(r() * TROPIC.wood.length) | 0] : TROPIC.walls[(r() * TROPIC.walls.length) | 0];
        roofCell = thatch ? C.THATCH : C.SEAM; roofC = thatch ? TROPIC.thatch[(r() * TROPIC.thatch.length) | 0] : TROPIC.metal[(r() * TROPIC.metal.length) | 0];
      } else if (rustic) {
        // the Grand Canyon: log cabins and stuccoed houses under low green or brown metal roofs; the park's lodges stone
        // below and logs above; the motels two storeys of rooms off an outdoor walkway
        const park = this.lodgeZones.some(([x, z, rr]) => Math.hypot(cx - x, cz - z) < rr), u = r(), tint = (pal) => pal[(r() * pal.length) | 0];
        if (kind === 1 || kind === 5) {
          if (park && u < 0.8) { wallCell = eave > 4.5 ? TIER.LODGE : C.LOG_WIN; wallCol = tint(RUSTIC.log); }
          else { const log = u > 0.8; wallCell = log ? C.LOG_WIN : C.ADOBE_WIN; wallCol = tint(log ? RUSTIC.log : RUSTIC.stucco); motel = eave > 4.5 && hl > 6; }
        } else if (kind === 3) { wallCell = C.CHURCH_WIN; wallCol = 0xece4d6; }
        else if (kind === 4) { wallCell = A > 600 ? C.METAL : C.CONCRETE; wallCol = A > 600 ? 0xb8aa98 : 0xd8ccb8; }
        else if (kind === 6) { wallCell = C.ADOBE_WIN2; wallCol = tint(RUSTIC.stucco); }
        else if (kind === 2) { wallCell = C.BOARDS; wallCol = 0xb89878; }
        else { const log = u < (park ? 0.7 : 0.4); wallCell = log ? (small ? C.LOG : C.LOG_WIN) : small ? C.ADOBE : C.ADOBE_WIN; wallCol = tint(log ? RUSTIC.log : RUSTIC.stucco); }
        const metal = kind === 4 || r() < 0.75;
        roofCell = metal ? C.SEAM : C.SHINGLE; roofC = kind === 4 ? 0x8a8c8a : tint(metal ? RUSTIC.metal : RUSTIC.shingle);
      } else {
        // the Alps: chalets (dark timber over a whitewashed masonry ground floor) up in the villages, plaster in the
        // valley towns, plain white churches
        chalet = (kind === 0 || kind === 5 || kind === 2) && r() < (kind === 2 ? 0.75 : smoothstep(500, 1000, hAbs) * 0.4 + 0.3); // (#566: over half on Lauterbrunnen's floor, as its photos; the white plaster blocks were most of it)
        if (kind === 2) { wallCell = chalet ? C.WOOD : C.BOARDS; wallCol = chalet ? WALLS.wood[(r() * 4) | 0] : 0xd8c8b0; }
        else if (chalet) { wallCell = eave > 4.8 ? TIER.CHALET : C.WOOD_WIN; wallCol = WALLS.wood[(r() * 4) | 0]; }
        else if (kind === 1) { wallCell = r() < 0.5 ? C.APT : C.BALCONY; wallCol = WALLS.plaster[(r() * WALLS.plaster.length) | 0]; }
        else if (kind === 3) { wallCell = C.CHURCH_WIN; wallCol = 0xf4f2ec; }
        else if (kind === 4) { wallCell = A > 600 ? C.METAL : C.CONCRETE; wallCol = A > 600 ? 0xc8ccd0 : 0xe0ddd6; }
        else if (kind === 5) { wallCell = C.BALCONY; wallCol = WALLS.plaster[(r() * WALLS.plaster.length) | 0]; }
        else if (kind === 6) { wallCell = C.WIN; wallCol = WALLS.plaster[(r() * WALLS.plaster.length) | 0]; }
        else { wallCell = small ? C.PLAIN : [C.WIN_GREEN, C.WIN, C.WIN_BLUE][(r() * 3) | 0]; wallCol = WALLS.plaster[(r() * WALLS.plaster.length) | 0]; }
        // roofs: the usual Swiss mix (red-brown tiles in the valley towns, dark shingles or grey slate on chalets);
        // the satellite can't help, its 10 m pixels blur roofs into gardens (and the bake clears them from the photo)
        const u = r(), style = kind === 4 ? 'grey' : chalet ? (u < 0.55 ? 'shingle' : u < 0.85 ? 'grey' : 'tile') : (u < 0.45 ? 'tile' : 'grey'); // (#566: grey and brown roofs over the bright meadows, as the valley's photos; fewer red tiles)
        const pal = ROOFS[style]; roofC = pal[(r() * pal.length) | 0];
        // (the clay photo tile is bright: half the tiled roofs get the weathered dark tile)
        roofCell = style === 'tile' ? (r() < 0.5 ? C.TILES : C.DARKTILE) : style === 'shingle' ? C.SHINGLE : kind === 4 ? C.SEAM : C.SLATE;
      }
      // ---- a chalet's roof (traced from the Grindelwald, Wengen and Lauterbrunnen photos): low, about 23 degrees, over wide
      // eaves, and wider still at the gable, which faces the valley: the ridge runs down the slope (on the level: the
      // gable to the street). Weathered dark shingles; on the barns and the old huts up high, laid shingles weighted with
      // stones on poles. (Its own draws: the rest of the building's sequence, and every other building, keep their looks)
      let overZ = null, across = false;
      const orient = () => { // (the ridge along u: swapped onto n when the gable should face that way)
        if (!(alpine && chalet && (roof === 1 || roof === 5)) || hl > hw * 1.7) return;
        const d = hl + 6, e = hw + 6, gs = (x, z) => W.real.height(x, z); // (the survey's heights: the same at every tier)
        const gu = (gs(ox + ux * d, oz + uz * d) - gs(ox - ux * d, oz - uz * d)) / (2 * d), gn = (gs(ox - uz * e, oz + ux * e) - gs(ox + uz * e, oz - ux * e)) / (2 * e);
        if (Math.hypot(gu, gn) > 0.05) across = Math.abs(gn) > Math.abs(gu);
        else { // level: whichever way the walls on a street face
          const sw = streetWalls(roads, P, 8); let su = 0, sn = 0;
          for (let k = 0; k < P.length; k++) if (sw[k]) { const a = P[k], c = P[(k + 1) % P.length], ex = c[0] - a[0], ez = c[1] - a[1]; su += Math.abs(ex * ux + ez * uz); sn += Math.abs(-ex * uz + ez * ux); }
          across = su > sn * 1.2;
        }
        if (across) { [ux, uz] = [-uz, ux]; [hl, hw] = [hw, hl]; }
      };
      if (trop && roofCell === C.THATCH && roof !== 0) { pitch = 0.95; heights(); } // (thatch is steep, on a house too)
      if (alpine && chalet && roof !== 0 && roof !== 3) {
        const rc = buildingRng(seed0 + 23, cx, cz);
        pitch = kind === 2 ? 0.45 : 0.42;
        orient(); heights();
        overZ = Math.min(2.1, 1.4 + hw * 0.08);
        if ((kind === 2 && rc() < 0.3) || (hAbs > 1000 && rc() < 0.1)) roofCell = C.ROOF_STONES;
      }
      const endCell = END[tierCells(wallCell)[1]] ?? C.PLAIN; // gable ends: the upper floors' wall without windows
      const seed = (r() * 255) | 0, extra = r(); // (extra: which end a steeple stands at; whether a chalet has a balcony)
      // set back from the roads (setback.js): cut back off the tarmac and verge, or left out where the road runs through
      // (after all its draws: every other building keeps its looks). Under a box roof (which covers the footprint's whole
      // rectangle) the house is trimmed as that rectangle: a smaller house under the same roof; a cut gable follows any cut.
      const ts = performance.now(), sb = setBack(roads, P, A0 >= MAJOR.area || hTag >= MAJOR.height || lv >= 8, roof === 1 || roof === 2, { h: walls + rise, tagged: hTag > 0 || lv > 0 }); this.setbacks.ms += performance.now() - ts;
      if (sb.through) this.setbacks.through++;
      if (sb.drop) { this.setbacks.dropped++; return; }
      if (sb.cut) { this.setbacks.cut++; P = sb.P; [cx, cz, area] = ring(); ({ ox, oz, ux, uz, hl, hw } = obb() || O0); if (overZ != null) orient(); heights(); }
      const n = P.length;
      // the collision box: the footprint's, kept off the road (setback.js fitBox: a box reaches over the tarmac where the
      // walls don't, past a cut-off corner or an L's yard); a box roof over that box would overhang the road too: a gable
      // cut to the footprint then
      const tb = performance.now(), cb = fitBox(roads, { x: ox, z: oz, ux, uz, hl, hw }); // (a passage under it too: its box off the road where it can be) this.setbacks.ms += performance.now() - tb;
      if (cb?.fit && (roof === 1 || roof === 2)) { roof = 5; this.setbacks.flat++; }
      // (an irregular footprint, an L, a U, a cross: a few boxes that hug its walls instead, setback.js footBoxes, worked
      // out when first wanted; its box till then the one round its footprint, FOOT.out wider. So is one whose box moved
      // in off the road, cb.fit, leaving a slice of it bare)
      const tf = performance.now(), irr = (cb?.fit && 4 * cb.hl * cb.hw < 0.93 * Math.abs(area)) || irregular(P, Math.abs(area), ox, oz, ux, uz, hl, hw); this.footStats.n++; this.footStats.load += performance.now() - tf;
      // ---- geometry: everything a building has goes into its chunk's builder in one run (destruction.js)
      const ch = this.chunk(cx, cz), B = ch.B, n0 = B.n;
      B.seed = seed; B.lyOff = wet ? 0 : hAbs - base; // (heights for the facade programs from the mean ground: a plinth shows its height above that, more downhill)
      B.setFrame(0, base, 0, 0);
      const nx = -uz, nz = ux, yaw0 = Math.atan2(ux, uz), ccw = area > 0; // (walls need the outside on their front: walk the ring so the face normal points out)
      // a veranda (Bora Bora's houses) or a walkway (motels) under the roof carried on down: on the long side facing
      // downhill (the lagoon, the car park)
      const porch = roof === 1 && !wet && ((trop && (kind === 0 || kind === 7) && !small && A < 400 && hl > 3) || motel);
      let side = 1; // +1: the porch is on the +n side
      if (porch) { const d = hw + 3; side = W.sampleGrid(ox + nx * d, oz + nz * d) <= W.sampleGrid(ox - nx * d, oz - nz * d) ? 1 : -1; }
      // (a motel under a roof cut to its footprint: the walkway along its longest wall)
      let walkK = -1; if (motel && roof === 5) { let bl = 0; for (let k = 0; k < n; k++) { const a = P[k], c = P[(k + 1) % n], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L > bl) { bl = L; walkK = k; } } }
      // ground floors (buildings.js facade programs): a door on a wall facing the street, a plinth, shop fronts
      const fac = this.facades(wallCell, kind, chalet, wet, eave, buildingRng(seed0 + 11, cx, cz)()), street = fac?.front ? streetWalls(roads, P, 8) : null;
      for (let k = 0; k < n; k++) {
        const a = P[k], c = P[(k + 1) % n], [s, e] = ccw ? [c, a] : [a, c];
        let cell = wallCell, u0 = 0, yf = 0;
        if (motel) { const L = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1, on = ((s[1] - e[1]) * nx + (e[0] - s[0]) * nz) / L; if (porch ? on * side > 0.7 : k === walkK) cell = C.MOTEL_DOOR; } // (its outward normal along the walkway side)
        else if (fac) { const front = street && street[k]; cell = front ? fac.front : fac.rear; yf = B.lyOff + fac.yf; if (front) u0 = -Math.floor(Math.max(1, Math.round(Math.hypot(e[0] - s[0], e[1] - s[1]) / 3)) / 2); }
        B.wall(s[0], s[1], e[0], e[1], 0, eave, cell, wallCol, 3, 3, u0, yf);
      }
      if (walkK >= 0) { const a = P[walkK], c = P[(walkK + 1) % n]; this.walkway(B, ccw ? c : a, ccw ? a : c, eave); }
      const yaw = porch && side < 0 ? yaw0 + Math.PI : yaw0; // (the gable's -x side is the porch side)
      if (roof === 1 || roof === 2) {
        B.setFrame(ox, base, oz, yaw);
        // (thatch: a deep eave, and its edge and underside thatch too, thick and with no gutter)
        const thatch = roofCell === C.THATCH, over = kind === 4 ? 0.3 : chalet ? 1.2 : thatch ? 1.0 : 0.6, deep = porch ? (motel ? 2.3 : 2.6) : over;
        const edge = thatch ? { trim: C.THATCH, trimCol: new THREE.Color(roofC).multiplyScalar(0.72).getHex(), th: 0.4, gutter: false } : chalet ? { trim: C.WOOD, trimCol: 0x6a5038, th: 0.3 } : {}; // (a chalet's fascia and barge boards: dark timber, not white)
        if (roof === 1) B.gable(hw * 2, hl * 2, eave, rise, over, roofCell, roofC, endCell, wallCol, { under: chalet ? C.WOOD : null, overN: deep, overZ: overZ ?? over, ...edge });
        else B.hip(hw * 2, hl * 2, eave, rise, over, roofCell, roofC, edge);
        if (porch) this.porch(B, hw, hl, eave, rise, deep, motel);
        // a chalet's balcony: across the gable end facing downhill, on top of the masonry ground floor (the carved railing)
        if (chalet && roof === 1 && wallCell === TIER.CHALET && hw > 2.5 && extra < 0.6) {
          const zs = W.sampleGrid(ox + ux * (hl + 2), oz + uz * (hl + 2)) <= W.sampleGrid(ox - ux * (hl + 2), oz - uz * (hl + 2)) ? 1 : -1;
          this.balcony(B, hw - 0.4, hl * zs, zs, B.lyOff + 2.8); this.stats.balcony++;
        }
      } else if (roof === 5) this.fitGable(B, P, ccw, ox, oz, nx, nz, hw, eave, rise, roofCell, roofC, endCell, wallCol);
      else this.flatRoof(B, P, eave, C.ROOF_GRAVEL, kind === 4 ? 0x9a968e : 0x8a867e); // (a roof cell: the tint decides, not the bright photo)
      // a church's steeple: a white tower at one end, up through the roof, a spire on top
      const steeple = kind === 3 && A > 50;
      if (steeple) {
        B.setFrame(ox, base, oz, yaw0);
        // (at an end of the nave, or wherever along it the tower stands inside the walls: an L-shaped church's arm)
        const s = Math.max(3, Math.min(6, hw * 1.2)), fits = (z) => Math.max(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => outsideRing(P, ox + ux * (z + a * s / 2) + nx * b * s / 2, oz + uz * (z + a * s / 2) + nz * b * s / 2)));
        let zt = (hl - s / 2) * (extra < 0.5 ? 1 : -1);
        if (fits(zt) > 0.5) zt = [-zt, 0, zt * 0.5, -zt * 0.5].reduce((m, z) => (fits(z) < fits(m) ? z : m), zt);
        const y1 = eave + rise + Math.max(3, s * 0.9), sp = s * (trop ? 1.4 : 2.2);
        B.box(0, 0, zt, s, y1, s, C.PLAIN, wallCol, { top: false });
        B.setFrame(ox + ux * zt, base, oz + uz * zt, yaw0);
        B.hip(s + 0.3, s + 0.3, y1, sp, 0, trop ? C.SEAM : rustic ? C.SHINGLE : C.SLATE, trop ? 0xa8442e : rustic ? 0x5a463a : 0x4a4c52);
      }
      if (wet) this.bungalowDeck(B, ox, oz, ux, uz, hl, hw, base);
      B.lyOff = 0;
      const st = this.stats; st.n++; st.roof[roof]++; if (chalet && wallCell === TIER.CHALET) st.tiered++; if (porch) st.porch++; if (walkK >= 0) st.walk++; if (steeple) st.steeple++;
      ch.n++; ch.x += cx; ch.z += cz;
      // collisions: a disc per building (the aircraft's parts are tested against these)
      const key = Math.floor(cx / 50) + ',' + Math.floor(cz / 50);
      if (!this.grid.has(key)) this.grid.set(key, []);
      const e = [cx, base, cz, eave + rise, Math.sqrt(Math.abs(area) / Math.PI)];
      e.solid = true; e.src = src; e.n = sb.cut; e.fp = P; if (sb.through) e.through = true; e.dk = 'r' + this.count; e.rng = [[B, n0, B.n - n0]]; e.ob = irr ? { x: ox, z: oz, ux, uz, hl: hl + FOOT.out, hw: hw + FOOT.out } : cb || { x: ox, z: oz, ux, uz, hl, hw }; if (irr) osmBoxes(this, e, ux, uz, !sb.through, roads, [cb || { x: ox, z: oz, ux, uz, hl, hw }]); if (irr && A > FOOT.eager) void e.parts; // (a big one now: not a hitch later) // destructible (destruction.js); its boxes (World.wallBoxes)
      e.wet = wet; e.kind = kind; e.roof = roof; e.rect = rect; e.walls = walls; e.chalet = chalet; e.pitch = roof === 0 ? 0 : rise / Math.max(0.1, hw); e.rise = rise; e.ridge = [ux, uz]; e.overMax = Math.hypot(chalet ? 1.2 : 0.6, overZ ?? (chalet ? 1.2 : 0.6)); e.stones = roofCell === C.ROOF_STONES; e.tagged = hTag > 0 || lv > 0; e.porch = porch || walkK >= 0; e.steeple = steeple; e.wet = wet; // (what it was built as: tools/test/bldcheck.js)
      this.grid.get(key).push(e);
      this.count++;
    };
    // which buildings now: within NOW_R of where the flight starts (World.startAt) or NOW_SITE of a site a start may pick
    // after the World is built (the stunt parks' pads, the marina, the open-water spot): Jungfrau's 53k footprints,
    // 20 % of them within 3.5 km of the airfield, were 0.8 s of the start (#371). Without a start (bakes, Node), all now.
    list.forEach(one);
    this.footStats.ready = true; this.loadWork = { ...workSince(w0), irr: this.footStats.irr, n: this.footStats.n }; // (setback.js WORK at load: tools/test/setbacks.js)
    this.buildPiers(W.real.osm.piers || []);
  }
  // piers and jetties (OSM man_made=pier): plank decks on piles, walkways out to the overwater bungalows
  buildPiers(list) {
    const W = this.w, wl = W.waterLevel;
    for (const [area, width, flat] of list) {
      const P = []; for (let k = 0; k < flat.length; k += 2) P.push([flat[k], flat[k + 1]]);
      if (P.length < 2 || P.some((p) => inAirport(p[0], p[1], KEEP_BUILDING))) continue;
      const deck = (x, z) => Math.max(wl + DECK, W.sampleGrid(x, z) + 0.25);
      if (area) {
        if (P.length < 3) continue;
        let cx = 0, cz = 0; for (const p of P) { cx += p[0] / P.length; cz += p[1] / P.length; }
        const ch = this.chunk(cx, cz); ch.B.setFrame(0, 0, 0, 0);
        this.flatRoof(ch.B, P, deck(cx, cz), C.BOARDS, 0x9a7a58);
        ch.n++; ch.x += cx; ch.z += cz;
        continue;
      }
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) continue;
        const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, y = Math.max(deck(a[0], a[1]), deck(b[0], b[1]));
        const ch = this.chunk(cx, cz), B = ch.B; B.setFrame(0, 0, 0, 0);
        B.obox(cx, cz, ux, uz, L / 2 + width * 0.3, width / 2, y - 0.25, y, C.BOARDS, 0x9a7a58);
        for (let t = 0; t <= L; t += 4) for (const sd of [-1, 1]) {
          const px = a[0] + ux * t - uz * sd * (width / 2 - 0.15), pz = a[1] + uz * t + ux * sd * (width / 2 - 0.15), g = W.sampleGrid(px, pz);
          if (g > y - 0.6) continue;
          B.box(px, Math.min(g, wl - 0.5), pz, 0.24, y - 0.25 - Math.min(g, wl - 0.5), 0.24, C.DARKWOOD, 0x5a4634, { top: false });
        }
        ch.n++; ch.x += cx; ch.z += cz;
      }
    }
  }
  chunk(x, z) {
    const k = Math.floor(x / this.chunkM) + ',' + Math.floor(z / this.chunkM);
    let c = this.chunks.get(k);
    if (!c) {
      this.chunks.set(k, (c = { B: new Builder(), n: 0, x: 0, z: 0 }));
      c.B.leanCut = FACADE_CUT.on; c.B.lvFar = c.B.leanCut && TOWN_FAR.on; /* (#642 vehicles rest: the walls' far level, Builder.cutWall) */ /* (New mode: composed walls written as plain pieces, Builder.cutWall; the layer: src/gfx/layers/towns.js) */
      // High / Ultra: gutters and downpipes (fine 2: no window sills), written into the same builder (so each building's vertices
      // stay one contiguous run for destruction.js, and no extra draw call)
      if (this.w.qBase === 'high') { c.B.det = c.B; c.B.fine = 2; }
    }
    return c;
  }
  // A gable roof cut to any footprint: the two planes of a ridge along the long axis (through the oriented box's centre,
  // normal n across it), over the footprint grown by a short eave (and a soffit under that eave), the walls carried up
  // under them: a gable end wherever a wall crosses the ridge. Nothing hangs over an empty corner. (World frame at base.)
  fitGable(B, P, ccw, ox, oz, nx, nz, hw, eave, rise, cell, col, endCell, wallCol) {
    const k = rise / hw, sl = Math.hypot(1, k) / 3, n = P.length, ux = nz, uz = -nx, OV = 0.45;
    const vOf = (p) => (p[0] - ox) * nx + (p[1] - oz) * nz, hOf = (p) => eave + rise - Math.abs(vOf(p)) * k;
    const cut = (p, q) => { const a = vOf(p), b = vOf(q), t = a / (a - b); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
    // the walls above the eaves
    for (let i = 0; i < n; i++) {
      const a = P[i], c = P[(i + 1) % n], [s, e] = ccw ? [c, a] : [a, c], pts = [s];
      if (vOf(s) * vOf(e) < 0) pts.push(cut(s, e));
      pts.push(e);
      let u0 = 0;
      for (let j = 1; j < pts.length; j++) {
        const p = pts[j - 1], q = pts[j], L = Math.hypot(q[0] - p[0], q[1] - p[1]), hp = hOf(p), hq = hOf(q), u1 = u0 + L / 3, v = eave / 3;
        if (L > 0.05 && (hp > eave + 0.05 || hq > eave + 0.05)) {
          if (hp < eave + 0.02) B.tri([p[0], eave, p[1]], [q[0], eave, q[1]], [q[0], hq, q[1]], [u0, v, u1, v, u1, hq / 3], endCell, wallCol);
          else if (hq < eave + 0.02) B.tri([p[0], eave, p[1]], [q[0], eave, q[1]], [p[0], hp, p[1]], [u0, v, u1, v, u0, hp / 3], endCell, wallCol);
          else B.quad([p[0], eave, p[1]], [q[0], eave, q[1]], [q[0], hq, q[1]], [p[0], hp, p[1]], [u0, v, u1, v, u1, hq / 3, u0, hp / 3], endCell, wallCol);
        }
        u0 = u1;
      }
    }
    // the footprint grown by the eave: each corner out along its mitre
    const sg = ccw ? 1 : -1, Q = [];
    for (let i = 0; i < n; i++) {
      const p = P[i], a = P[(i + n - 1) % n], c = P[(i + 1) % n], l1 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, l2 = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1;
      const m1x = sg * (p[1] - a[1]) / l1, m1z = -sg * (p[0] - a[0]) / l1, m2x = sg * (c[1] - p[1]) / l2, m2z = -sg * (c[0] - p[0]) / l2, f = OV / Math.max(0.5, 1 + m1x * m2x + m1z * m2z);
      Q.push([p[0] + (m1x + m2x) * f, p[1] + (m1z + m2z) * f]);
    }
    simplifyRing(Q, 0.2); // (the mapped curves' extra points: under the eave's 45 cm they'd only cost vertices)
    const m = Q.length;
    // the roof: each side of the ridge one plane over its half of the grown footprint
    for (const sgn of [1, -1]) {
      const H = [];
      for (let i = 0; i < m; i++) {
        const p = Q[(i + m - 1) % m], q = Q[i], vp = sgn * vOf(p), vq = sgn * vOf(q);
        if ((vp >= 0) !== (vq >= 0)) H.push(cut(p, q));
        if (vq >= 0) H.push(q);
      }
      const R = H.filter((p, i) => Math.hypot(p[0] - H[(i + 1) % H.length][0], p[1] - H[(i + 1) % H.length][1]) > 0.01);
      if (R.length < 3) continue;
      // (one plane: its vertices shared, Builder.fan)
      const T = [];
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(R.map((p) => new THREE.Vector2(p[0], p[1])), [])) {
        const pa = R[a], pb = R[b], pc = R[c], w = (pb[1] - pa[1]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[1] - pa[1]);
        if (Math.abs(w) > 0.02) T.push(w > 0 ? [a, b, c] : [a, c, b]); // (slivers left out: in float32 world positions they can flip over)
      }
      const uv = R.map((p) => [((p[0] - ox) * ux + (p[1] - oz) * uz) / 3, (hw - Math.abs(vOf(p))) * sl]);
      B.fan(R.map((p) => [p[0], hOf(p), p[1]]), uv, T, cell, col);
      // its underside (the soffit under the eaves; the rest is inside the walls), High only like the gutters: on a tablet
      // it'd double these roofs' vertices for a strip seen from below
      if (this.w.qBase === 'high') B.fan(R.map((p) => [p[0], hOf(p) - 0.16, p[1]]), uv, T.map(([a, b, c]) => [a, c, b]), C.TRIM, 0xe6e2da); // (real uvs: the shader's tangent frame needs them to vary)
    }
  }
  // A building's facade programs (buildings.js facade): { front: its walls facing a street, rear: the others, yf: the
  // floor datum (v = 0) above the mean ground (Builder.lyOff) }, or null for plain walls. From the reference photos: chalets on a whitewashed masonry ground
  // floor (their door in it) or a stone plinth, the barns on stone; the valley towns' plastered houses on a grey
  // plinth with their door on the street, and the shops (Interlaken, Wengen, Grindelwald) in the ground floor of the
  // hotels and commercial blocks; Bora Bora's houses on their slab, the canyon's adobe with its turquoise door. (u: a
  // draw of the building's own, not from its style sequence)
  facades(cell, kind, chalet, wet, eave, u) {
    const st = this.w.loc.osmStyle, F = facade, stone = linHex(0x8a867e), slab = linHex(0xc8c2b6);
    if (st === 'rustic') return cell === C.ADOBE_WIN && eave > 2.5 ? { front: F({ upper: cell, door: C.ADOBE_DOOR, doorUp: true }), rear: cell, yf: 0 } : null;
    if (st === 'tropical') {
      if (wet || !(cell === C.WIN || cell === C.CLAP_WIN || cell === C.PLAIN)) return null;
      const o = { upper: cell, ground: C.CONCRETE, gH: 0.3, metric: true, groundCol: slab };
      return { front: F({ ...o, door: cell === C.CLAP_WIN ? C.CLAP_DOOR : C.DOOR, doorUp: true }), rear: F(o), yf: 0 };
    }
    if (cell === TIER.CHALET) return { front: F({ upper: C.WOOD_WIN, ground: C.MASONRY_WIN, gH: 2.8, door: C.MASONRY_DOOR }), rear: cell, yf: -0.2 };
    if (chalet || kind === 2) { const o = { upper: cell, ground: C.STONE, gH: 0.8, metric: true, groundCol: stone }; return { front: cell === C.WOOD_WIN ? F({ ...o, door: C.WOOD_DOOR, doorUp: true }) : F(o), rear: F(o), yf: 0 }; }
    if (eave < 3) return null;
    const plinth = { upper: cell, ground: C.CONCRETE, gH: 0.5, metric: true, groundCol: stone };
    // shops: in a hotel's or a commercial block's ground floor, some apartment houses'; the floors above fitted over it
    if (eave > 7 && ((kind === 5 && u < 0.6) || (kind === 4 && cell === C.CONCRETE && u < 0.7) || (kind === 1 && u < 0.3)))
      return { front: F({ upper: cell, ground: C.SHOPFRONT, door2: C.SHOP_DOOR, every: 3, gH: 3.6, band: 0.35, bandCell: C.PLAIN, shop: true }), rear: F(plinth), yf: 0.6 };
    const door = cell === C.WIN || cell === C.WIN_GREEN || cell === C.WIN_BLUE || cell === C.APT || cell === C.BALCONY || cell === C.PLAIN ? C.DOOR : -1;
    return { front: door >= 0 ? F({ ...plinth, door, doorUp: true }) : F(plinth), rear: F(plinth), yf: 0 };
  }
  // Bora Bora's verandas, the motels' walkways (gable frame: the porch is under the roof's deep -x side)
  porch(B, hw, hl, eave, rise, deep, motel) {
    const under = (x) => eave - (-x - hw) * rise / hw - 0.24; // the roof's underside at x (x < -hw)
    // (not the side facing the house; Low: only the face out from under the roof, like the gutters: a 20 cm post
    // seen side on is a pixel wide on a tablet)
    const post = (x, z, c, col) => B.obox(x, z, 1, 0, 0.1, 0.1, 0, under(x), c, col, { top: false, sides: this.w.qName === 'low' ? [3] : [0, 2, 3] });
    if (motel) { // the upper floor's walkway: a slab off the wall, an iron railing, timber posts down to the ground
      const y = 3.6, x1 = -(hw + 1.9);
      face(B, [[x1, y, -hl], [-hw, y, -hl], [-hw, y, hl], [x1, y, hl]], C.CONCRETE, 0xc8c0b4, 0, 1, 0);
      face(B, [[x1, y - 0.25, -hl], [-hw, y - 0.25, -hl], [-hw, y - 0.25, hl], [x1, y - 0.25, hl]], C.CONCRETE, 0xb0a89c, 0, -1, 0);
      face(B, [[x1, y - 0.25, -hl], [x1, y - 0.25, hl], [x1, y, hl], [x1, y, -hl]], C.CONCRETE, 0xc8c0b4, -1, 0, 0);
      const L = (2 * hl) / 1.2;
      B.panel([x1 + 0.05, y, -hl], [x1 + 0.05, y, hl], [x1 + 0.05, y + 1, hl], [x1 + 0.05, y + 1, -hl], C.RAIL_IRON, 0x4a3a2c, 3, [0, 0, L, 0, L, 1, 0, 1]);
      const m = Math.max(2, Math.round((2 * hl) / 5) + 1);
      for (let k = 0; k < m; k++) post(x1 + 0.15, -hl + 0.3 + ((2 * hl - 0.6) * k) / (m - 1), C.DARKWOOD, 0x6a4a30);
    } else { // a veranda: a low floor along the side (its top: 15 cm above the ground at the low corner), white posts at its edge
      const x0 = -(hw + deep - 0.3), y = 0.75;
      face(B, [[x0 - 0.15, y, -hl], [-hw, y, -hl], [-hw, y, hl], [x0 - 0.15, y, hl]], C.CONCRETE, 0xd8d2c8, 0, 1, 0);
      for (const z of hl > 6 ? [-hl + 0.3, 0, hl - 0.3] : [-hl + 0.3, hl - 0.3]) post(x0, z, C.TRIM, 0xf2f0ea);
    }
  }
  // a motel's walkway along one wall s -> e (world frame at base): slab, railing, posts and a lean-to cover
  walkway(B, s, e, eave) {
    const L = Math.hypot(e[0] - s[0], e[1] - s[1]); if (L < 4) return;
    const ux = (e[0] - s[0]) / L, uz = (e[1] - s[1]) / L, ox = -uz, oz = ux, y = 3.6, D = 1.9; // (o: out of the wall)
    const at = (t, d, yy) => [s[0] + ux * t + ox * d, yy, s[1] + uz * t + oz * d];
    face(B, [at(0, 0, y), at(L, 0, y), at(L, D, y), at(0, D, y)], C.CONCRETE, 0xc8c0b4, 0, 1, 0);
    face(B, [at(0, 0, y - 0.25), at(L, 0, y - 0.25), at(L, D, y - 0.25), at(0, D, y - 0.25)], C.CONCRETE, 0xb0a89c, 0, -1, 0);
    face(B, [at(0, D, y - 0.25), at(L, D, y - 0.25), at(L, D, y), at(0, D, y)], C.CONCRETE, 0xc8c0b4, ox, 0, oz);
    const n = L / 1.2; B.panel(at(0, D - 0.05, y), at(L, D - 0.05, y), at(L, D - 0.05, y + 1), at(0, D - 0.05, y + 1), C.RAIL_IRON, 0x4a3a2c, 3, [0, 0, n, 0, n, 1, 0, 1]);
    const top = Math.max(y + 2.4, eave - 0.1), lo = top - 0.5;
    face(B, [at(0, 0, top), at(L, 0, top), at(L, D + 0.3, lo), at(0, D + 0.3, lo)], C.SEAM, 0x4a6a4a, 0, 1, 0);
    face(B, [at(0, 0, top - 0.12), at(L, 0, top - 0.12), at(L, D + 0.3, lo - 0.12), at(0, D + 0.3, lo - 0.12)], C.TRIM, 0xe8e4dc, 0, -1, 0);
    const m = Math.max(2, Math.round(L / 5) + 1);
    for (let k = 0; k < m; k++) { const p = at(0.3 + ((L - 0.6) * k) / (m - 1), D - 0.1, 0); B.box(p[0], 0, p[2], 0.2, lo - 0.1, 0.2, C.DARKWOOD, 0x6a4a30, { top: false }); }
  }
  // a chalet's balcony across a gable end (gable frame: the end at z = zEnd, outward zs), the carved timber railing
  balcony(B, hx, zEnd, zs, y) {
    const z1 = zEnd + zs * 1.2, L = (2 * hx) / 1.5;
    face(B, [[-hx, y, zEnd], [hx, y, zEnd], [hx, y, z1], [-hx, y, z1]], C.WOOD, 0x8a6a4a, 0, 1, 0);
    face(B, [[-hx, y - 0.2, zEnd], [hx, y - 0.2, zEnd], [hx, y - 0.2, z1], [-hx, y - 0.2, z1]], C.WOOD, 0x7a5a3e, 0, -1, 0);
    B.panel([-hx * zs, y, z1 - zs * 0.05], [hx * zs, y, z1 - zs * 0.05], [hx * zs, y + 1, z1 - zs * 0.05], [-hx * zs, y + 1, z1 - zs * 0.05], C.RAIL_WOOD, 0xb08a64, 3, [0, 0, L, 0, L, 1, 0, 1]);
  }
  // an overwater bungalow's deck, on piles down to the lagoon floor: a walk round the house, wide on the side facing the
  // open lagoon (deepest water), with a ladder of piles under its edge (world frame)
  bungalowDeck(B, ox, oz, ux, uz, hl, hw, base) {
    const W = this.w, wl = W.waterLevel, nx = -uz, nz = ux;
    const sides = [[ux, uz, hl], [-ux, -uz, hl], [nx, nz, hw], [-nx, -nz, hw]];
    let deep = 0, lo = Infinity;
    sides.forEach(([dx, dz, e], k) => { const g = W.sampleGrid(ox + dx * (e + 6), oz + dz * (e + 6)); if (g < lo) { lo = g; deep = k; } });
    const m = [1.2, 1.2, 1.2, 1.2]; m[deep] = 3.8;
    const cu = (m[0] - m[1]) / 2, cn = (m[2] - m[3]) / 2, hu = hl + (m[0] + m[1]) / 2, hn = hw + (m[2] + m[3]) / 2, dx = ox + ux * cu + nx * cn, dz = oz + uz * cu + nz * cn;
    B.setFrame(0, 0, 0, 0);
    B.obox(dx, dz, ux, uz, hu, hn, base - 0.3, base, C.BOARDS, 0xb08a62);
    for (const [a, c] of this.w.qName === 'low' ? [[-1, -1], [1, -1], [1, 1], [-1, 1]] : [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) { // (Low: the corner piles)
      const px = dx + ux * a * (hu - 0.3) + nx * c * (hn - 0.3), pz = dz + uz * a * (hu - 0.3) + nz * c * (hn - 0.3), y0 = Math.min(wl - 0.5, W.sampleGrid(px, pz));
      B.box(px, y0, pz, 0.36, base - 0.3 - y0, 0.36, C.DARKWOOD, 0x4a3a2c, { top: false });
    }
  }
  flatRoof(B, P, y, cell, colr) {
    const contour = P.map((p) => new THREE.Vector2(p[0], p[1]));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const [a, b, c] of tris) {
      const pa = P[a], pb = P[b], pc = P[c];
      // face up: (b - a) x (c - a) must have +y
      const up = (pb[1] - pa[1]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[1] - pa[1]) > 0;
      const q = up ? [pa, pb, pc] : [pa, pc, pb];
      B.tri([q[0][0], y, q[0][1]], [q[1][0], y, q[1][1]], [q[2][0], y, q[2][1]], [q[0][0] / 3, q[0][1] / 3, q[1][0] / 3, q[1][1] / 3, q[2][0] / 3, q[2][1] / 3], cell, colr);
    }
  }

}
// an irregular building's boxes (setback.js footBoxes), each kept off the roads (fitBox) unless a road runs through it,
// worked out when something first asks for them (lazyParts; out here: a closure in the build loop would keep its
// chunk's builder alive with it)
function osmBoxes(S, e, ux, uz, fit, roads, fallback) {
  lazyParts(e, () => {
    const FS = S.footStats, t0 = performance.now(), w0 = { ...WORK }, B = footBoxes(e.fp, [], ux, uz);
    FS.irr++; if (B) { FS.boxes += B.length; FS.max = Math.max(FS.max, B.length); } { const dt = performance.now() - t0; FS.ms += dt; if (FS.ready && dt > FS.lazy) FS.lazy = dt; }
    if (FS.ready) { const w = workSince(w0); if (w.cells + w.verts > (FS.lazyWork?.cells ?? 0) + (FS.lazyWork?.verts ?? 0)) FS.lazyWork = { ...w, walls: e.fp.length, boxes: B?.length ?? 0 }; } // (the most work any one took: tools/test/setbacks.js)
    // (a huge one under FOOT.retry covered: these for now, then cut into squares a piece at a time, RealScenery.refiner)
    if (B?.refine) S.refiner.add(e.fp, [], ux, uz, (T) => { if (S.w.destruct?.states.has(e.dk)) return; e.parts = fit ? T.map((f) => fitBox(roads, f)) : T; FS.boxes += T.length; FS.max = Math.max(FS.max, T.length); });
    return B ? (fit ? fillBare(e.fp, [], ux, uz, B, (f) => fitBox(roads, f)) : B) : fallback;
  });
}
const NONE = [];
// how far (m) a point is outside a ring of [x, z] points: 0 inside
function outsideRing(P, x, z) {
  let inside = false, d = Infinity;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, az] = P[j], [bx, bz] = P[i];
    if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
    const ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    d = Math.min(d, Math.hypot(ax + ex * t - x, az + ez * t - z));
  }
  return inside ? 0 : d;
}
// drop a ring's points that lie within tol of the line through their neighbours (in place; keeps at least 3)
function simplifyRing(Q, tol) {
  for (let i = 0; Q.length > 3 && i < Q.length;) {
    const a = Q[(i + Q.length - 1) % Q.length], p = Q[i], c = Q[(i + 1) % Q.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const d = L > 1e-6 ? Math.abs((c[0] - a[0]) * (p[1] - a[1]) - (c[1] - a[1]) * (p[0] - a[0])) / L : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (d < tol) Q.splice(i, 1); else i++;
  }
}
// a quad facing (nx, ny, nz): written in whichever order makes its front face that way
function face(B, q, cell, col, nx, ny, nz) {
  const ax = q[1][0] - q[0][0], ay = q[1][1] - q[0][1], az = q[1][2] - q[0][2], bx = q[3][0] - q[0][0], by = q[3][1] - q[0][1], bz = q[3][2] - q[0][2];
  if ((ay * bz - az * by) * nx + (az * bx - ax * bz) * ny + (ax * by - ay * bx) * nz < 0) q = [q[1], q[0], q[3], q[2]];
  B.plainQuad(q[0], q[1], q[2], q[3], cell, col);
}
// a building's own random sequence, seeded from its position (centroid, to half a metre)
export const buildingRng = (seed, x, z) => mulberry32((Math.imul(Math.round(x * 2), 73856093) ^ Math.imul(Math.round(z * 2), 19349663) ^ Math.imul(seed, 83492791)) >>> 0);

const LEAN_CUT = new Set([40, 46, 47]), PQ = 16, PIECE = 125, MAXV = 65536, LIFT = 48;
const pad8 = (a, first, n) => { const o = new Uint8Array(n * 4); for (let v = 0; v < n; v++) { const i = (first + v) * 3; o[v * 4] = a[i]; o[v * 4 + 1] = a[i + 1]; o[v * 4 + 2] = a[i + 2]; o[v * 4 + 3] = 255; } return o; };
/* one vertex buffer of the city's layout (CITY order: position, tangents, uv, colour, atl, dmg) for vertices first .. first + n - 1 of a
   chunk's three geometry, the piece's middle c */
export function conv(k, A, first, n, c, shR = null) {
  if (k === 0) { const P = A.position.array, o = new Int16Array(n * 4); for (let v = 0; v < n; v++) { const i = (first + v) * 3; o[v * 4] = Math.round((P[i] - c[0]) * PQ); o[v * 4 + 1] = Math.round((P[i + 1] - c[1]) * PQ); o[v * 4 + 2] = Math.round((P[i + 2] - c[2]) * PQ); o[v * 4 + 3] = 1; } return o; }
  if (k === 1) return quats(A.normal.array, first, n, new Int8Array(n * 4));
  if (k === 2) { const U = A.uv.array, o = new Uint16Array(n * 2); for (let v = 0; v < n * 2; v++) o[v] = toHalfFloat(U[first * 2 + v]); return o; }
  if (k === 3) { /* (the colour, w the piece byte: Builder.cutWall's runs, 255 elsewhere; facade_lean.mat CUSTOM0) */
    const o = pad8(A.color.array, first, n); if (shR) for (const [a, m, b] of shR) for (let v = Math.max(a, first), e = Math.min(a + m, first + n); v < e; v++) o[(v - first) * 4 + 3] = b;
    return o; }
  if (k === 4) return A.atl.array.slice(first * 4, (first + n) * 4);
  const D = A.dmg.array, o = new Uint8Array(n * 4); for (let v = 0; v < n; v++) o[v * 4] = D[first + v]; return o;
}
const box6 = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
const grow = (b, P, i) => { for (let k = 0; k < 3; k++) { const x = P[i + k]; if (x < b[k]) b[k] = x; if (x > b[k + 3]) b[k + 3] = x; } };

/* a chunk's pieces: runs of its index list whose vertices span under MAXV (the Builder writes each primitive's triangles after its
   vertices, so a run's vertices are one range [vs, ve)), each with its triangles split by kind (cut-out cell or not) and ordered by
   tile, its box and its tiles' boxes */
/* (#642 vehicles rest: with the walls' far level (Builder.cutWall, userData.lv) each tile is up to three parts a kind: the
   triangles both levels share, the near level's (a cut wall's pieces) and the far level's (its whole quad), in that order
   in the index, each part with its level for the core (SG_PARTS_LEVELS: within / beyond TOWN_FAR.d of the tile's box)) */
function levelsOf(geo, nt) {
  const L = geo.userData.lv; if (!L || !L.near.length) return null;
  const lv = new Uint8Array(nt);
  for (const [R, v] of [[L.near, 1], [L.far, 2]]) for (let k = 0; k < R.length; k += 2) for (let t = R[k] / 3, e = (R[k] + R[k + 1]) / 3; t < e; t++) lv[t] = v;
  return lv;
}
export function piecesOf(geo) {
  const I = geo.index.array, P = geo.attributes.position.array, atl = geo.attributes.atl.array, nt = I.length / 3, out = [], LV = levelsOf(geo, nt);
  let t0 = 0;
  while (t0 < nt) {
    let vs = Infinity, vm = -1, t = t0;
    for (; t < nt; t++) { const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2], lo = Math.min(a, b, c), hi = Math.max(a, b, c); if (Math.max(vm, hi) - Math.min(vs, lo) >= MAXV) break; vs = Math.min(vs, lo); vm = Math.max(vm, hi); }
    out.push({ t0, t1: t, vs, ve: vm + 1 }); t0 = t;
  }
  for (const p of out) {
    const b = box6(); for (let v = p.vs; v < p.ve; v++) grow(b, P, v * 3);
    p.box = [b[0] - 1, b[1] - LIFT, b[2] - 1, b[3] + 1, b[4] + LIFT, b[5] + 1]; p.c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
    const nx = Math.max(1, Math.ceil((b[3] - b[0]) / PIECE)), nz = Math.max(1, Math.ceil((b[5] - b[2]) / PIECE)), nt1 = nx * nz, nk = nt1 * 3; /* (nk: tiles x the three levels) */
    const cnt = new Uint32Array(nk * 2), key = new Uint32Array(p.t1 - p.t0);
    for (let t = p.t0; t < p.t1; t++) {
      const a = I[t * 3], bb = I[t * 3 + 1], c = I[t * 3 + 2], cut = LEAN_CUT.has(atl[a * 4]) || LEAN_CUT.has(atl[bb * 4]) || LEAN_CUT.has(atl[c * 4]);
      const x = (P[a * 3] + P[bb * 3] + P[c * 3]) / 3, z = (P[a * 3 + 2] + P[bb * 3 + 2] + P[c * 3 + 2]) / 3;
      const k = (cut ? nk : 0) + (LV ? LV[t] : 0) * nt1 + Math.min(nz - 1, Math.max(0, Math.floor((z - b[2]) / PIECE))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((x - b[0]) / PIECE)));
      key[t - p.t0] = k; cnt[k]++;
    }
    const at = new Uint32Array(nk * 2 + 1); for (let k = 0; k < nk * 2; k++) at[k + 1] = at[k] + cnt[k];
    const ix = new Uint16Array((p.t1 - p.t0) * 3), fill = at.slice(0, nk * 2), tb = [];
    for (let k = 0; k < nk * 2; k++) tb.push(cnt[k] ? box6() : null);
    for (let t = p.t0; t < p.t1; t++) { const k = key[t - p.t0], o = fill[k]++ * 3; for (let j = 0; j < 3; j++) { const v = I[t * 3 + j]; ix[o + j] = v - p.vs; grow(tb[k], P, v * 3); } }
    p.ix = ix; p.nMain = at[nk] * 3; p.nCut = (at[nk * 2] - at[nk]) * 3;
    /* (a level's part takes its tile's box over every level, so the two levels of a tile switch at the same distance) */
    const tbox = (k) => { const t = k % nt1, base = k - (k % nk); let o = null; for (let l = 0; l < 3; l++) { const q = tb[base + l * nt1 + t]; if (!q) continue; o ||= box6(); for (let j = 0; j < 3; j++) { o[j] = Math.min(o[j], q[j]); o[j + 3] = Math.max(o[j + 3], q[j + 3]); } } return o; };
    p.parts = [[], []]; p.lv = false;
    for (let k = 0; k < nk * 2; k++) if (cnt[k]) { const q = LV ? tbox(k) : tb[k], level = Math.floor((k % nk) / nt1); if (level) p.lv = true; p.parts[k < nk ? 0 : 1].push({ offset: at[k] * 3, count: cnt[k] * 3, level, box: [q[0] - 1, q[1] - 1, q[2] - 1, q[3] + 1, q[4] + 1, q[5] + 1] }); }
    p.box = p.box.map((x) => Math.round(x * 100) / 100);
  }
  return out;
}
// a piece (kern/village.h Piece): bufs: the core's vertex buffers but the damage (towns.js), ix: its triangles; parts: [what's drawn whole, what's cut out], each tile's run at each level
export function pieceOf(buf, p) {
  const q = new Uint32Array(buf, p, 14), d = new Float64Array(buf, p + 56, 9), [pos, tan, uv, ix, col, atl, at, vs, nv, ni, nMain, n0, n1, lv] = q, of = (T, a, n) => new T(buf, a, n).slice(), D = new Float64Array(buf, at, (n0 + n1) * 9), parts = [[], []];
  for (let k = 0; k < n0 + n1; k++) parts[k < n0 ? 0 : 1].push({ offset: D[k * 9], count: D[k * 9 + 1], level: D[k * 9 + 2], box: Array.from(D.subarray(k * 9 + 3, k * 9 + 9)) }); const P = of(Int16Array, pos, nv * 4);
  return { vs, nv, pos: P, bufs: [P, of(Int8Array, tan, nv * 4), of(Uint16Array, uv, nv * 2), of(Uint8Array, col, nv * 4), of(Uint8Array, atl, nv * 4)], ix: of(Uint16Array, ix, ni), nMain, nCut: ni - nMain, lv: !!lv, parts, box: Array.from(d.subarray(0, 6)), c: Array.from(d.subarray(6, 9)) };
}
