// Bakes a city's far layer (src/farCity.js, #493): every building of city.bin as a box, and the 2.5D relief of the
// whole city at two coarser levels, written to assets/real/<id>/farcity.bin.gz (committed; built locally, never on
// deploy). The game draws it past the reach of the detailed buildings (realCity.js), so the whole city stands to the
// horizon at every tier. Deterministic: the same city.bin and image give the same bytes (gzip without a timestamp).
//
//   node --import ./tools/test/node/setup.mjs tools/bake/farcity.mjs nyc
//
// - boxes: per city.bin tile, its buildings' min-area rectangles (a footprint that fills less than FILL of its rectangle
//   shrunk to its area), from the ground to the top the game builds (cityBuild.js building(): tags, levels, use), in
//   classes by city.bin's height (low | tall < 35 | 35-70 | 70-150 | >= 150 m: cityBuild.js LEVELS), so the far layer's
//   draw range leaves out what the detailed buildings draw (farCity.js). Colours: the walls the style palette the game
//   picks (building()'s rules without the street checks), the roof the aerial image's colour over the footprint.
// - relief: levels 0 (fine) and 1 (coarse) the low buildings, 2 (coarse) all below 150 m, 3 (fine) below 35 m, 4 (coarse) below
//   70 m (FAR_CITY.C: the classes below what a tall group draws at each distance; the rest: the skyline's, or boxes over the relief, farCity.js) rasterised into cells of RES m
//   (the highest building's top in each, a building smaller than a cell still raising its cell), tops of equal height
//   merged into rectangles and the walls between cells of different heights into runs, per group of G x G tiles. A top's
//   colour is the mean of its buildings' walls.
import { writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { readRec, aboveWater, hash, PAL, LEVELS, c565, pick, inside } from '../../src/cityBuild.js';
import { FAR_CITY } from '../../src/farCity.js';
import { farCityKey } from './farcityKey.mjs';
import { farFile, farRounded, along } from './farPack.mjs';
import { pack, farCuts } from './pieces.mjs';
/*fits:*/
import { farFits } from './farcityFits.mjs'; /* (with the squares' folder after the place: of the buildings on the new streets, written there; its marks: farcityFits.mjs) */
/*:fits*/
const id = process.argv[2] || 'nyc', dir = `assets/real/${id}/`;
const { G, RES, HQ, FILL, C } = FAR_CITY;
const z = gunzipSync(readFileSync(dir + 'city.bin.gz')), hl = z.readUInt32LE(4), H = JSON.parse(z.subarray(8, 8 + hl).toString());
const ab = z.buffer.slice(z.byteOffset + 8 + hl, z.byteOffset + z.length), U = new Uint16Array(ab), S = new Int16Array(ab);
const meta = JSON.parse(readFileSync(dir + 'meta.json', 'utf8'));
/*fits:*/const fits = farFits(process.argv[3], H, U);
/*:fits*/
// the aerial images as raw RGB, through Python's PIL (no JPEG decoder in Node here): the detailed square's (hi.jpg), and round it the
// far one (far.jpg), for the buildings past the square's edge
mkdirSync('.cache', { recursive: true });
const picture = (name, at) => { const raw = `.cache/farcity-${id}-${name}.rgb`; execFileSync('python3', ['-c', `from PIL import Image; im = Image.open('${dir}${name}.jpg').convert('RGB'); open('${raw}', 'wb').write(im.tobytes())`]); const img = readFileSync(raw); return { img, IW: Math.round(Math.sqrt(img.length / 3)), hi: at }; };
const near = picture('hi', meta.hi), wide = picture('far', meta.far), over = (h, x, z) => x >= h.x0 && z >= h.z0 && x < h.x0 + h.size && z < h.z0 + h.size;
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const LIN = Float32Array.from({ length: 256 }, (_, i) => toLin(i / 255));
// the roof: the image's mean colour over the rectangle (pixel centres inside it; the nearest pixel if none), linear
function roofColour(cx, cz, ux, uz, hw, hl2) {
  const { img, IW, hi } = over(near.hi, cx, cz) ? near : wide, px = (x) => ((x - hi.x0) / hi.size) * IW, r = Math.hypot(hw, hl2), s = IW / hi.size;
  const i0 = Math.max(0, Math.floor(px(cx - r))), i1 = Math.min(IW - 1, Math.ceil(px(cx + r))), j0 = Math.max(0, Math.floor(((cz - r - hi.z0) / hi.size) * IW)), j1 = Math.min(IW - 1, Math.ceil(((cz + r - hi.z0) / hi.size) * IW));
  let n = 0, R = 0, Gc = 0, B = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = hi.x0 + (i + 0.5) / s - cx, zz = hi.z0 + (j + 0.5) / s - cz, u = x * ux + zz * uz, v = -x * uz + zz * ux;
    if (Math.abs(u) > hw || Math.abs(v) > hl2) continue; const o = (j * IW + i) * 3; R += LIN[img[o]]; Gc += LIN[img[o + 1]]; B += LIN[img[o + 2]]; n++;
  }
  if (!n) { const i = Math.min(IW - 1, Math.max(0, Math.floor(px(cx)))), j = Math.min(IW - 1, Math.max(0, Math.floor(((cz - hi.z0) / hi.size) * IW))), o = (j * IW + i) * 3; return [LIN[img[o]], LIN[img[o + 1]], LIN[img[o + 2]]]; }
  return [R / n, Gc / n, B / n];
}
const hex3 = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const to565 = ([r, g, b]) => (Math.round(Math.min(1, r) * 31) << 11) | (Math.round(Math.min(1, g) * 63) << 5) | Math.round(Math.min(1, b) * 31);
// the walls' tint: cityBuild.js building()'s style rules, without what needs the streets or the neighbours (kiosks,
// detached houses among towers); the same hashes, so the same pick as the building drawn near
// what a wall near by looks like from afar (facade_lean.mat's far blend): the mean colour of its cell that is the same on every building, and of what takes the building's tint
// (tools/bake/wallmeans.mjs prints them). In shares of WALL_K (horizon.h K)
const WALL_K = 0.5, /* of assets/walls, key: */ MEANS_OF = '98710623e92f5573', MEANS = { APT: [0.128, 0.127, 0.123, 0.379, 0.365, 0.352], GLASS: [0.117, 0.122, 0.127, 0.009, 0.01, 0.011], METAL: [0.011, 0.011, 0.011, 0.103, 0.103, 0.103], BRICK: [0, 0, 0, 0.412, 0.408, 0.405],
  CONCRETE: [0.272, 0.272, 0.272, 0.184, 0.184, 0.184], GARAGE: [0.347, 0.34, 0.318, 0.3, 0.291, 0.279], BRICK_WIN: [0.089, 0.082, 0.076, 0.302, 0.298, 0.295], CLAP_WIN: [0.08, 0.106, 0.109, 0.383, 0.349, 0.227],
  WIN_TALL: [0.096, 0.118, 0.128, 0.365, 0.352, 0.341], LIME_WIN: [0.062, 0.064, 0.055, 0.391, 0.376, 0.363], BROWN_WIN: [0.049, 0.047, 0.045, 0.398, 0.381, 0.367] };
const seen = (cell, tint) => hex3(tint).map((t, c) => (MEANS[cell][c] + MEANS[cell][3 + c] * t) / WALL_K);
const brickOf = (c) => [16, 8, 0].reduce((q, s) => q | (Math.min(255, Math.trunc((((c >> s) & 255) ** 2) / 140)) << s), 0); // (kern/cityBuild.h building(): a mapped colour as a brick wall's tint)
function wallTint(R, top, tall, A) {
  const p0 = R.P[0], w = R.whole, hseed = w ? hash(w.o, 19) : hash(Math.round(p0[0] * 4), Math.round(p0[1] * 4)); if (w) { R = { ...R, ...w }; ({ top, A } = w); tall = w.flags & 1; } /* (a piece of a building: as the whole of it, kern/cityFit.h Whole) */
  const h2 = hash(R.o, 7), h3 = hash(R.o, 13), kind = R.kind;
  const date = (R.flags >> 8) & 7, glassTag = R.flags & 4, brickTag = R.flags & 8, stoneTag = R.flags & 16, concTag = R.flags & 32, metalTag = R.flags & 64;
  let col, cell = 'APT';
  if (kind === 3) [cell, col] = ['LIME_WIN', pick(PAL.lime, hseed)];
  else if (top >= 25 || tall) {
    let pg = date >= 6 ? 0.88 : date === 5 ? 0.6 : date === 4 ? 0.4 : date >= 1 ? 0.02 : top > 150 ? 0.72 : top > 70 ? 0.48 : 0.22;
    if (glassTag) pg = 1; else if (brickTag || stoneTag) pg = 0;
    if (h2 < pg || metalTag) return seen('GLASS', R.flags & 128 ? c565(R.col) : pick(PAL.glass, hseed));
    if ((date >= 1 && date <= 3) || (date === 0 && h3 < 0.62) || brickTag || stoneTag) [cell, col] = stoneTag || (!brickTag && h3 < 0.5) ? ['LIME_WIN', pick(PAL.lime, hseed)] : ['BRICK_WIN', pick(PAL.brick, hseed)];
    else [cell, col] = [concTag || h3 < 0.8 ? 'APT' : 'WIN_TALL', pick(PAL.concrete, hseed)];
  } else if (kind === 4) [cell, col] = h2 < 0.45 ? ['BRICK', pick(PAL.brick, hseed)] : h2 < 0.8 ? ['CONCRETE', pick(PAL.concrete, hseed)] : ['METAL', 0xc8ccd0];
  else if (kind === 2) [cell, col] = ['GARAGE', pick(PAL.concrete, hseed)];
  else if ((kind === 0 || kind === 7) && A < 200 && top < 11.5 && h2 < 0.55 && !brickTag) [cell, col] = ['CLAP_WIN', pick(PAL.siding, hseed)];
  else if (A < 220 && top < 20) [cell, col] = h2 < 0.35 ? ['BROWN_WIN', pick(PAL.brown, hseed)] : ['BRICK_WIN', pick(PAL.brick, hseed)];
  else [cell, col] = h2 < 0.62 ? ['BRICK_WIN', pick(PAL.brick, hseed)] : h2 < 0.82 ? ['LIME_WIN', pick(PAL.lime, hseed)] : ['APT', pick(PAL.concrete, hseed)];
  return seen(cell, R.flags & 128 ? (cell === 'BRICK' || cell === 'BRICK_WIN' ? brickOf(c565(R.col)) : c565(R.col)) : col);
}
const cls = (rTop, tall) => (!tall ? 0 : rTop >= LEVELS[0] ? 4 : rTop >= LEVELS[1] ? 3 : rTop >= LEVELS[2] ? 2 : 1); // (the tall groups' levels go by city.bin's top, realCity.js buildTall)

// ---- every building: its box
const blds = []; const R = {}; let splits = 0; const SPLIT = 6;
for (const t of H.tiles) {
  const [i, j, off, nT, nL] = t, cx = H.x0 + (i + 0.5) * H.tile, cz = H.z0 + (j + 0.5) * H.tile; let o = off;
  for (let r = 0; r < nT + nL; r++) {
    readRec(U, S, o, H.q, cx, cz, R); o = R.next; /*fits:*/if (fits && !fits.next(R)) continue; /*:fits*/aboveWater(R, meta.water); // (as the game builds it: no ground under the water)
    const P = R.P, tall = r < nT;
    let A = 0, mx = 0, mz = 0;
    for (let k = 0; k < P.length; k++) { const a = P[k], c = P[(k + 1) % P.length], cr = a[0] * c[1] - c[0] * a[1]; A += cr; mx += (a[0] + c[0]) * cr; mz += (a[1] + c[1]) * cr; }
    A /= 2; if (Math.abs(A) > 1e-6) { mx /= 6 * A; mz /= 6 * A; } else { mx = P[0][0]; mz = P[0][1]; } A = Math.abs(A);
    let best = null; // (the min-area rectangle on one of the ring's edges)
    for (let k = 0; k < P.length; k++) {
      const a = P[k], c = P[(k + 1) % P.length]; let ex = c[0] - a[0], ez = c[1] - a[1]; const L = Math.hypot(ex, ez); if (L < 0.5) continue; ex /= L; ez /= L;
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const p of P) { const u = (p[0] - mx) * ex + (p[1] - mz) * ez, v = -(p[0] - mx) * ez + (p[1] - mz) * ex; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      const ar = (u1 - u0) * (v1 - v0); if (!best || ar < best.ar - 1e-9) best = { ar, ux: ex, uz: ez, cu: (u0 + u1) / 2, cv: (v0 + v1) / 2, hw: (u1 - u0) / 2, hl: (v1 - v0) / 2 };
    }
    best ??= { ar: 1, ux: 1, uz: 0, cu: 0, cv: 0, hw: 0.5, hl: 0.5 }; // (a sliver: a 1 m box, never dropped)
    const bx = mx + best.cu * best.ux - best.cv * best.uz, bz = mz + best.cu * best.uz + best.cv * best.ux, fill = A / Math.max(best.ar, 1e-6);
    const top = R.top > 0 ? R.top : R.lv > 0 ? R.lv * 3.2 + 1 : R.kind === 0 ? 8 : R.kind === 2 ? 3.5 : A > 400 ? 12 : 9.5, part = R.flags & 1;
    const g = (R.g0 + R.g1) / 2, base = part && R.mh > 0.5 ? R.mh : -3 - (R.g1 - R.g0) / 2; // (a raised part from its own bottom; else into the ground)
    const one = { i, j, c: cls(R.top, tall), ux: best.ux, uz: best.uz, g, base, top: /*fits:*/Math.min(fits ? R.cap : Infinity, /*:fits*/Math.max(top, base + 2.5)/*fits:*/)/*:fits*/, wall: to565(wallTint(/*fits:*/fits ? { ...R, P: R.was } : /*:fits*/R, top, tall, A)) };
    const push = (x, z, hw, hl2) => blds.push({ ...one, x, z, hw: Math.max(hw, 0.5), hl: Math.max(hl2, 0.5), roof: to565(roofColour(x, z, best.ux, best.uz, Math.max(hw, 0.5), Math.max(hl2, 0.5))) });
    // a big footprint that fills its rectangle badly (an L, a U, a courtyard block, a complex): the rectangles a grid
    // over it (in its rectangle's frame, ~SPLIT cells a side) merges into, each a box; else the one box (a small L or T
    // shrunk to its area)
    let parts = null;
    if ((fill < 0.85 || R.holes.length) && best.ar > 400) {
      const s = Math.max(2, Math.sqrt(best.ar) / SPLIT), nu = Math.max(1, Math.round((2 * best.hw) / s)), nv = Math.max(1, Math.round((2 * best.hl) / s)), su = (2 * best.hw) / nu, sv = (2 * best.hl) / nv;
      const at = (a, b) => [bx + (-best.hw + (a + 0.5) * su) * best.ux - (-best.hl + (b + 0.5) * sv) * best.uz, bz + (-best.hw + (a + 0.5) * su) * best.uz + (-best.hl + (b + 0.5) * sv) * best.ux];
      const inC = new Uint8Array(nu * nv); let any = 0;
      for (let b = 0; b < nv; b++) for (let a = 0; a < nu; a++) { const [x, z] = at(a, b); if (inside(P, x, z) && !R.holes.some((h) => inside(h, x, z))) { inC[b * nu + a] = 1; any++; } }
      if (any) {
        parts = [];
        for (let b = 0; b < nv; b++) for (let a = 0; a < nu; a++) {
          if (!inC[b * nu + a]) continue; let w = 1; while (a + w < nu && inC[b * nu + a + w]) w++;
          let d = 1; grow: while (b + d < nv) { for (let q = 0; q < w; q++) if (!inC[(b + d) * nu + a + q]) break grow; d++; }
          for (let y = 0; y < d; y++) for (let q = 0; q < w; q++) inC[(b + y) * nu + a + q] = 0;
          const [x0, z0] = at(a, b), [x1, z1] = at(a + w - 1, b + d - 1); parts.push([(x0 + x1) / 2, (z0 + z1) / 2, (w * su) / 2, (d * sv) / 2]);
        }
      }
    }
    if (parts) { for (const q of parts) push(...q); splits += parts.length - 1; }
    else { let { hw, hl: hl2 } = best; if (fill < FILL && !R.holes.length) { const k = Math.sqrt(fill / FILL); hw *= k; hl2 *= k; } push(bx, bz, hw, hl2); } // (an L or a T: not the whole of its rectangle)
  }
}

// ---- the file's words (int16), and its header; how they are stored: farPack.mjs. A class's boxes in the order of a curve along the ground, so that the next is near (nothing asks which is which)
const W = []; const tiles = [];
const byTile = new Map(); for (const b of blds) { const k = b.i + ',' + b.j; if (!byTile.has(k)) byTile.set(k, []); byTile.get(k).push(b); }
for (const t of H.tiles) {
  const k = t[0] + ',' + t[1]; if (tiles.some((q) => q[0] === t[0] && q[1] === t[1])) continue; /* (a square may have two tiles there: one here) */ const L = byTile.get(k) || [], cx = H.x0 + (t[0] + 0.5) * H.tile, cz = H.z0 + (t[1] + 0.5) * H.tile;
  const n = [0, 0, 0, 0, 0]; for (const b of L) n[b.c]++;
  tiles.push([t[0], t[1], W.length, ...n]);
  const S = L.map((b) => { const r = farRounded(b.x - cx, b.z - cz, b.hw, b.hl, Math.atan2(b.uz, b.ux)); return { b, r, d: along(r[0] / 2, r[1] / 2) }; }).sort((p, q) => p.b.c - q.b.c || p.d - q.d);
  for (const { b, r } of S) W.push(...r, Math.round(b.g * 4), Math.round(b.base * 4), Math.round(b.top * 4), b.wall << 16 >> 16, b.roof << 16 >> 16);
}
// ---- the relief, per level
// (its grid: the tiles there are, from a group's corner: a tile may lie past the square, below 0 or past nx, nz)
const relief = [], GS = G * H.tile, NONE = -1e9, span = (k) => { const a = Math.floor(H.tiles.reduce((m, t) => Math.min(m, t[k]), Infinity) / G), b = Math.floor(H.tiles.reduce((m, t) => Math.max(m, t[k]), -Infinity) / G); return [a, (b - a + 1) * G]; };
const [GI, NI] = span(0), [GJ, NJ] = span(1), X0 = H.x0 + GI * GS, Z0 = H.z0 + GJ * GS;
for (let lv = 0; lv < RES.length; lv++) {
  const r = RES[lv], hq = HQ[lv], nx = Math.round((NI * H.tile) / r), nz = Math.round((NJ * H.tile) / r), gn = Math.round(GS / r);
  const top = new Int32Array(nx * nz), base = new Int32Array(nx * nz).fill(1 << 30), who = new Int32Array(nx * nz).fill(-1);
  blds.forEach((b, bi) => {
    if (b.c >= C[lv]) return; /* (a level has the classes below its C: 0, 1 the low ones (the tall ones the skyline's, or boxes over it); 2 all below 150 m; 3 below 35 m; 4 below 70 m: farCity.js) */
    const yt = Math.round((b.g + b.top) / hq), yb = Math.floor((b.g - 3) / hq), R2 = Math.hypot(b.hw, b.hl);
    const i0 = Math.max(0, Math.floor((b.x - R2 - X0) / r)), i1 = Math.min(nx - 1, Math.floor((b.x + R2 - X0) / r)), j0 = Math.max(0, Math.floor((b.z - R2 - Z0) / r)), j1 = Math.min(nz - 1, Math.floor((b.z + R2 - Z0) / r));
    let hit = 0; const put = (k) => { if (who[k] < 0 || yt > top[k]) { top[k] = yt; who[k] = bi; } base[k] = Math.min(base[k], yb); hit++; };
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const px = X0 + (i + 0.5) * r - b.x, pz = Z0 + (j + 0.5) * r - b.z, u = px * b.ux + pz * b.uz, v = -px * b.uz + pz * b.ux; if (Math.abs(u) <= b.hw && Math.abs(v) <= b.hl) put(j * nx + i); }
    if (!hit) { const i = Math.floor((b.x - X0) / r), j = Math.floor((b.z - Z0) / r); if (i >= 0 && j >= 0 && i < nx && j < nz) put(j * nx + i); } // (smaller than a cell: never dropped)
  });
  const col = (k) => blds[who[k]].wall; // (a top's too: what its roofs look like is the photograph's to say, its walls are what is seen of it from the side: far_city_low.mat)
  const un = (c) => [((c >> 11) & 31) / 31, ((c >> 5) & 63) / 63, (c & 31) / 31];
  for (let gj = 0; gj * gn < nz; gj++) for (let gi = 0; gi * gn < nx; gi++) {
    const I0 = gi * gn, J0 = gj * gn, I1 = Math.min(nx, I0 + gn), J1 = Math.min(nz, J0 + gn), off = W.length, used = new Uint8Array(gn * gn);
    let nTop = 0, nWall = 0;
    for (let j = J0; j < J1; j++) for (let i = I0; i < I1; i++) { // tops: greedy rectangles of one height
      const k = j * nx + i; if (who[k] < 0 || used[(j - J0) * gn + i - I0]) continue;
      const h = top[k], same = (ii, jj) => who[jj * nx + ii] >= 0 && top[jj * nx + ii] === h && !used[(jj - J0) * gn + ii - I0];
      let w = 1; while (i + w < I1 && same(i + w, j)) w++;
      let d = 1; grow: while (j + d < J1) { for (let q = 0; q < w; q++) if (!same(i + q, j + d)) break grow; d++; }
      const c = [0, 0, 0]; for (let y = 0; y < d; y++) for (let q = 0; q < w; q++) { used[(j + y - J0) * gn + i + q - I0] = 1; const u = un(col((j + y) * nx + i + q)); c[0] += u[0]; c[1] += u[1]; c[2] += u[2]; }
      W.push(i - I0, j - J0, w, d, h * hq * 4, to565(c.map((v) => v / (w * d))) << 16 >> 16); nTop++;
    }
    // walls: each cell edge where this side is higher than the other (outside the group: as if empty), facing the lower
    // side, as runs along the edge of the same top and bottom (f: 0 +x, 1 -x, 2 +z, 3 -z)
    const hAt = (i, j) => (i < I0 || j < J0 || i >= I1 || j >= J1 ? NONE : who[j * nx + i] < 0 ? NONE : top[j * nx + i]);
    for (const [f, di, dj] of [[0, 1, 0], [1, -1, 0], [2, 0, 1], [3, 0, -1]]) {
      const alongI = dj !== 0; // (an edge facing z runs along x)
      const outer = alongI ? [J0, J1] : [I0, I1], inner = alongI ? [I0, I1] : [J0, J1];
      for (let a = outer[0]; a < outer[1]; a++) {
        let run = null;
        const flush = () => { if (run) { W.push(f, run.i - I0, run.j - J0, run.n, run.y0 * hq * 4, run.y1 * hq * 4, run.c << 16 >> 16); nWall++; run = null; } };
        for (let b = inner[0]; b < inner[1]; b++) {
          const i = alongI ? b : a, j = alongI ? a : b, h = hAt(i, j);
          if (h === NONE) { flush(); continue; }
          const o = hAt(i + di, j + dj), k = j * nx + i, y0 = o !== NONE ? o : base[k];
          if (o !== NONE && o >= h) { flush(); continue; }
          if (run && run.y0 === y0 && run.y1 === h) { run.n++; continue; }
          flush(); run = { i, j, n: 1, y0, y1: h, c: col(k) };
        }
        flush();
      }
    }
    if (nTop || nWall) relief.push([lv, GI + gi, GJ + gj, off, nTop, nWall]);
  }
}
const hdr = { key: farCityKey(readFileSync(dir + 'city.bin.gz')/*fits:*/, fits?.z/*:fits*/), tile: H.tile, x0: H.x0, z0: H.z0, nx: H.nx, nz: H.nz, n: blds.length, city: H.tiles.reduce((s, t) => s + t[3] + t[4], 0), tiles, relief };
const raw = farFile(hdr, Int16Array.from(W)), out = pack(raw, farCuts(raw));
writeFileSync(/*fits:*/fits ? fits.at + 'farcity.bin.gz' : /*:fits*/dir + 'farcity.bin.gz', out);/*fits:*/ if (fits) console.log(fits.nums);/*:fits*/
const lvN = RES.map((_, lv) => relief.filter((g) => g[0] === lv).reduce((s, g) => [s[0] + g[4], s[1] + g[5]], [0, 0]));
console.log(`farcity.bin.gz ${id}: ${blds.length} boxes (${hdr.city} buildings, ${splits} more boxes for big irregular ones), relief ${RES.map((r, lv) => `${r} m: ${lvN[lv][0]} tops ${lvN[lv][1]} walls`).join(', ')}; ${(out.length / 1e6).toFixed(2)} MB (${(raw.length / 1e6).toFixed(1)} MB unzipped, ${(W.length * 2 / 1e6).toFixed(1)} MB as the game has it)`);
