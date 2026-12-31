// What the bakes and the tests still use of the city's builder in JavaScript (the game's is C++: kern/cityBuild.h): a record of city.bin read, the colours, the writers of quantised
// vertex arrays (MeshW, FurnK) the landmark bridges are made with (tools/bake/cityBake.js). No three.js scene, no World.
import { V2, triangulateShape, toHalfFloat } from './math3.js'; // (pure maths, no three.js: the half floats, a roof's triangles, as three works them out: #401)
import { C, facadeSpec, facadeWords, linHex, LY0, LYS, NCELL, leanVar } from './facades.js';
import { PQ, LEVELS, FACADE_CUT } from './cityShared.js';
export { PQ, LEVELS, FACADE_CUT };
// roof furniture per tier: tank sides, rooftop units, hatches; both faces of a tank's stand (seen through it)
// (Low: no platform beams under a tank, no stair bulkheads on the walk-ups, which have no elevator)
export const FURN = { low: { seg: 6, units: 0, hatch: 0, both: false, platform: false, stair: false, tanks: 0.75 }, medium: { seg: 6, units: 1, hatch: 0, both: false, platform: false, stair: true },
  high: { seg: 10, units: 2, hatch: 2, both: true, platform: true, stair: true }, ultra: { seg: 12, units: 3, hatch: 2, both: true, platform: true, stair: true } };
// building relief (relief.js) per tier: the levels built (1 the roofline, 2 the street, 3 the close-up; realCity.js RELIEF_D their reach)
export const RELIEF_LV = { low: 0, medium: 1, high: 2, ultra: 3 };
export const half = toHalfFloat;
/* a half float's value (its 16 bits) */
export function unHalf(h) { const e = (h >> 10) & 31, m = h & 1023, sg = h & 32768 ? -1 : 1; return e === 0 ? sg * m * 2 ** -24 : e === 31 ? (m ? NaN : sg * Infinity) : sg * (1 + m / 1024) * 2 ** (e - 15); }
export const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---------------- palettes (tints over the photo atlas cells) ----------------
export const PAL = {
  brick: [0x9c4a2c, 0x6a2618, 0xcc6236, 0x6b3a22, 0x864026, 0xa85c3a, 0xd49450, 0xe6b878, 0xb4543a], // (linear, over a grey brick of 0.41: seven reds and browns, tan, buff; white brick is where the map says so)
  brown: [0x5e3426, 0x6c3e2c, 0x523024, 0x74462f], // (vertex colours are linear: these read as chocolate sandstone on the pale ashlar cell)
  lime: [0xe6dcc6, 0xd6c8ac, 0xcfc2a8, 0xe8e2d4, 0xc8bca4, 0xdcd4c4],
  glass: [0x8fb0c8, 0x7aa0a8, 0xb4c2cc, 0x5a6c7c, 0x9aaabb, 0x9fb4a8, 0x6f8aa8, 0xc0c8cc],
  concrete: [0xd0ccc4, 0xb8b4ac, 0xdcd8d0, 0xc4c0b6],
  siding: [0xeae6dc, 0xd8dce0, 0xe4d4b4, 0xc8d4c0, 0xf0e8e0, 0xd8c8b8],
  kiosk: [0x2e4a3a, 0x5a2420, 0x26304a, 0x2c2c2e, 0x6a5428, 0x3a3e42], // (a kiosk's frames and fascia: dark green, oxblood, navy, black, bronze, gunmetal)
  roofs: [0x5a5c60, 0x6a6c70, 0x7a6a5c, 0x6e4a3c, 0x4e5056],
  white: [0xf2f3f0, 0xe6eaea, 0xf4efe2, 0xe9e6dc], // (glazed brick)
  post: [0x9c4a2c, 0x7c3420, 0xb4683e, 0xd8a468, 0xe6c08c, 0x6a3220, 0xc8885a], // (the plain brick of the 1950s on: red, brown, tan, buff)
  iron: [0xe8e2d2, 0xd6ccb4, 0xf0ede4, 0xb8bcb4, 0xe2d2a8, 0x8c9894, 0xc89c84], // (painted cast iron)
  ribbon: [0xe2ded4, 0xccc8bc, 0xf0eee8, 0xa8b8bc, 0xb8a48c, 0xd8ccb0], // (the bands between windows from end to end: stone, concrete, painted metal)
  bronze: [0xe0a878, 0x9c8068, 0x70706e, 0xb89a78, 0x5c5450], // (what dark glass gives back, and its ribs)
  sleek: [0xa4c4dc, 0x8cb0d0, 0xc4d8e4, 0x98bccc, 0x84a0c4, 0xb0c8c4], // (clear, blue and green glass)
  slab: [0xf0eee8, 0xdcdad4, 0xc8c8c4, 0xe8dcc8], // (bare floors)
};
// roofs and what stands on them (sRGB, as the photos show them: stored as MeshW's linear bytes)
export const L = (a) => (Array.isArray(a) ? a.map(linHex) : linHex(a));
export const ROOF = {
  membrane: L([0xd6d6d2, 0xcacac6, 0xdedcd6, 0xc2c6c8, 0xe2e2de]), silver: L([0xdcdcda, 0xcacac8, 0xbebebc]), tar: L([0x7a7876, 0x6a6866, 0x86827c]),
  gravel: L([0xd8d0c2, 0xc6beb0, 0xbab4a8]), pavers: L([0xcaa48c, 0xbca088, 0xd4c4ac]), green: L([0x8ca472, 0x9cb07c]),
  plant: L([0xc4c6c8, 0xb2b6b8, 0xd2d0cc]), unit: L([0xd8d8d4, 0xc8c8c4, 0xb8bab8]), screen: L(0xb4b8bc), hatch: L(0x4a4c4e), hatchLight: L(0xb8b8b4),
  copper: L([0x6c9c88, 0x5e8f7c, 0x78a896]), slate: L(0x55585e),
};
export const TANK = { staves: L([0xf4f0e8, 0xe6ded2, 0xd8cab8, 0xfcfaf4, 0xd0c8be]), cone: L([0xb8987a, 0xa48a6c, 0x9a9a98, 0x7a7a78, 0xb0aca4]), steel: L(0x343434) };


// ---------------- mesh writer: the buildings.js vertex layout, quantised ----------------
/* New mode's wall cut (MeshW.cutWall): on, the city's writers in New mode cut composed walls (realCity.js, cityKern.js: read when a city
   is made; off: the walls as Classic's, for a before / after comparison). lean: the cut is on for the city being built (CityScenery,
   the city worker's init): its far copies' writers then write a composed code as its upper code (farRun) */
export class MeshW {
  constructor(cx, cz, cap = 8192) { this.cx = cx; this.cz = cz; this.n = 0; this.ni = 0; this.cap = 0; this.idx = new Uint32Array(cap * 2); this.grow(cap); this.seed = 0; this.yg = 0; this.top = 0; this.late = false; this.lidx = new Uint32Array(1024); this.lni = 0; this.fw = null; }
  // Late triangles (roof furniture): their vertices go with the building's (one run, destruction.js), their indices
  // to a second list drawn after all the others, so a draw range can leave them out far away (CityScenery.update)
  setLate(on) { if (on === this.late) return; [this.idx, this.lidx] = [this.lidx, this.idx]; [this.ni, this.lni] = [this.lni, this.ni]; this.late = on; }
  // Relief triangles (relief.js, Medium up: cornices, parapets' thickness, storefronts, ledges), by level k 1..3: their
  // vertices with the building's (one run, destruction.js), their indices in a list per level, drawn after the late
  // ones in level order, so a draw range by distance draws the nearer levels only (CityScenery.update: an LOD chain in
  // one draw). rel(0): back to the main list. (Not while setLate(true).)
  rel(k) {
    const c = this.rcur || 0; if (k === c) return;
    if (!this.rx) { this.rx = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)]; this.rn = [0, 0, 0]; }
    if (c) { [this.idx, this.rx[c - 1]] = [this.rx[c - 1], this.idx]; [this.ni, this.rn[c - 1]] = [this.rn[c - 1], this.ni]; }
    if (k) { [this.idx, this.rx[k - 1]] = [this.rx[k - 1], this.idx]; [this.ni, this.rn[k - 1]] = [this.rn[k - 1], this.ni]; }
    this.rcur = k;
  }
  grow(need) {
    if (need <= this.cap) return;
    const cap = Math.max(need, this.cap * 2), cp = (A, T, k) => { const b = new T(cap * k); if (A) b.set(A.subarray(0, this.n * k)); return b; };
    this.pos = cp(this.pos, Int16Array, 3); this.nor = cp(this.nor, Int8Array, 3); this.uv = cp(this.uv, Uint16Array, 2); this.col = cp(this.col, Uint8Array, 3); this.atl = cp(this.atl, Uint8Array, 4);
    if (this.sh) { const b = new Uint8Array(cap).fill(255); b.set(this.sh.subarray(0, this.n)); this.sh = b; }
    this.cap = cap;
  }
  /* New mode's wall cut (#642 facade cut, facade lean adopt; FACADE_CUT): every composed wall in pieces of their own code, drawn by
     facade_lean (src/gfx/layers/buildings.js FACADE). The writer then keeps sh (a byte a vertex: the shade and flood byte,
     gfx/materials/facade_lean.mat CUSTOM0 w; 255 none) and writes any other composed code (v(): roofs, crowns) as its upper code */
  /* (#642 lod-far, FAR_WALLS) the far stream on: cutWall then records its pieces' index range (cutR) and writes the wall's far
     quad (fq: its six indices); farEnd(a) appends the triangles of the main list from a on, but the pieces, then the quads */
  farOn() { if (this.sh && !this.fidx) { this.fidx = new Uint32Array(4096); this.fni = 0; this.cutR = []; this.fq = []; this.fr = new Map(); this.farQuads = 0; this.farVerts = 0; } return this; }
  farEnd(a) {
    const f0 = this.fni, R = this.cutR, Q = this.fq; let need = this.ni - a + Q.length; if (f0 + need > this.fidx.length) { const b = new Uint32Array(Math.max(f0 + need, this.fidx.length * 2)); b.set(this.fidx.subarray(0, f0)); this.fidx = b; }
    const F = this.fidx, I = this.idx; let o = f0, at = a;
    for (let r = 0; r < R.length; r += 2) { if (R[r] < a) continue; for (let i = at; i < R[r]; i++) F[o++] = I[i]; at = R[r + 1]; }
    for (let i = at; i < this.ni; i++) F[o++] = I[i];
    for (let i = 0; i < Q.length; i++) F[o++] = Q[i];
    this.fni = o; R.length = 0; Q.length = 0; return [f0, o];
  }
  cutOn() { if (!this.sh) { this.sh = new Uint8Array(this.cap).fill(255); this.cutN = { walls: 0, trivial: 0, cut: 0, ground: 0, band: 0, upper: 0, top: 0, topPx: 0, corn: 0, flood: 0, mapped: 0, bandMould: 0, cornMould: 0, cornMiss: 0, farOwn: 0, farFoot: 0, farUp: 0, farNoGround: 0, farByte: 0 }; } return this; }
  growI(k) { if (this.ni + k > this.idx.length) { const b = new Uint32Array(Math.max(this.ni + k, this.idx.length * 2)); b.set(this.idx); this.idx = b; } }
  color(hex) { this.cr = (hex >> 16) & 255; this.cg = (hex >> 8) & 255; this.cb = hex & 255; }
  v(x, y, z, nx, ny, nz, u, w, cell) {
    if ((this.sh || this.upOnly) && cell >= NCELL) { const W = facadeWords(cell); if (W) { cell = W[0]; if (this.sh) { this.cutN.mapped++; if (W[7] & 64) this.sh[this.n] = 127; } } } /* (lean: cutOn, farRun) */
    const i = this.n++, P = this.pos, N = this.nor, Cl = this.col, A = this.atl, U = this.uv, k = i * 3, a = i * 4;
    P[k] = Math.round((x - this.cx) * PQ); P[k + 1] = Math.round(y * PQ); P[k + 2] = Math.round((z - this.cz) * PQ);
    N[k] = nx * 127; N[k + 1] = ny * 127; N[k + 2] = nz * 127;
    U[i * 2] = half(u); U[i * 2 + 1] = half(w);
    Cl[k] = this.cr; Cl[k + 1] = this.cg; Cl[k + 2] = this.cb;
    A[a] = cell; A[a + 1] = this.seed; A[a + 2] = Math.max(0, Math.min(255, (y - this.yg + LY0) * LYS)); A[a + 3] = this.top;
    return i;
  }
  // room for k more vertices and m more indices (the checks inline: grow / growI only when it's full)
  room(k, m) { if (this.n + k > this.cap) this.grow(this.n + k); if (this.ni + m > this.idx.length) this.growI(m); }
  // vertical wall seen from outside, a -> b: u counts bays (from u0: a facade program's door is bay 0), v floors (from
  // yf, the floor datum)
  // (t0, t1: only that stretch of it, its bays where the whole wall's are: a wall broken by a passage)
  wall(ax, az, bx, bz, y0, y1, yf, cell, bay, fl, u0 = 0, t0 = 0, t1 = 1) {
    const L = Math.hypot(bx - ax, bz - az); if (L < 0.05 || y1 - y0 < 0.05 || (t1 - t0) * L < 0.05) return;
    if (this.upOnly && cell >= NCELL) cell = facadeWords(cell)?.[0] ?? cell; /* (a far copy for the lean facade: its upper code, farRun) */
    const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux, nb = Math.max(1, Math.round(L / bay)), v0 = (y0 - yf) / fl, v1 = (y1 - yf) / fl;
    // (a facade program's ground floor reads the height above the floor, atl.z, which stops 60 m up: a taller wall is
    // two quads, so the lower one's heights interpolate true)
    const ys = this.yg + 255 / LYS - LY0 - 4; if (y1 > ys + 1 && y0 < ys - 1 && facadeSpec(cell)?.gH > 0) { this.wall(ax, az, bx, bz, y0, ys, yf, cell, bay, fl, u0, t0, t1); this.wall(ax, az, bx, bz, ys, y1, yf, cell, bay, fl, u0, t0, t1); return; }
    if (this.n + 4 > this.cap) this.grow(this.n + 4); if (this.ni + 6 > this.idx.length) this.growI(6);
    const o = this.n, x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1, ua = u0 + nb * t0, ub = u0 + nb * t1;
    // the four corners written straight in (what v() writes: (x0, y0) (x1, y0) (x1, y1) (x0, y1), each value once)
    const P = this.pos, N = this.nor, U = this.uv, Cl = this.col, A = this.atl, k = o * 3, a = o * 4, w = o * 2;
    const px0 = Math.round((x0 - this.cx) * PQ), pz0 = Math.round((z0 - this.cz) * PQ), px1 = Math.round((x1 - this.cx) * PQ), pz1 = Math.round((z1 - this.cz) * PQ), py0 = Math.round(y0 * PQ), py1 = Math.round(y1 * PQ);
    P[k] = px0; P[k + 1] = py0; P[k + 2] = pz0; P[k + 3] = px1; P[k + 4] = py0; P[k + 5] = pz1; P[k + 6] = px1; P[k + 7] = py1; P[k + 8] = pz1; P[k + 9] = px0; P[k + 10] = py1; P[k + 11] = pz0;
    const qx = nx * 127, qz = nz * 127; for (let j = k; j < k + 12; j += 3) { N[j] = qx; N[j + 1] = 0; N[j + 2] = qz; }
    const ha = half(ua), hb = half(ub), h0 = half(v0), h1 = half(v1); U[w] = ha; U[w + 1] = h0; U[w + 2] = hb; U[w + 3] = h0; U[w + 4] = hb; U[w + 5] = h1; U[w + 6] = ha; U[w + 7] = h1;
    const cr = this.cr, cg = this.cg, cb = this.cb; for (let j = k; j < k + 12; j += 3) { Cl[j] = cr; Cl[j + 1] = cg; Cl[j + 2] = cb; }
    const l0 = Math.max(0, Math.min(255, (y0 - this.yg + LY0) * LYS)), l1 = Math.max(0, Math.min(255, (y1 - this.yg + LY0) * LYS)), sd = this.seed, tp = this.top;
    for (let j = 0; j < 4; j++) { const b = a + j * 4; A[b] = cell; A[b + 1] = sd; A[b + 2] = j < 2 ? l0 : l1; A[b + 3] = tp; }
    this.n = o + 4;
    const I = this.idx, i = this.ni; I[i] = o; I[i + 1] = o + 1; I[i + 2] = o + 2; I[i + 3] = o; I[i + 4] = o + 2; I[i + 5] = o + 3; this.ni += 6;
    if (this.sh && cell >= NCELL) this.cutWall(o, cell);
  }
  /* (New mode, cutOn: #642 facade lean adopt) the composed wall quad just written at vertex o (corners (x0, y0) (x1, y0) (x1, y1)
     (x0, y1), triangles 012 023) replaced by pieces along its height, each with the code its pixels draw, so facade_lean has no
     composed path: from the foot up
       ground   ly < gH (or, a doorUp door with no ground floor: v < 1): the composed code kept (facade_lean_gf reads its words:
                the doors by bay, a shop's colours by three-bay group, the ground colour, the storey's v, the band's shade), with
                a row at gH - 0.35 under a band (the shade's foot: per vertex)
       band     gH <= ly < gH + band: the band's code and colour
       upper    the upper code; under a cornice a row at the top line - 0.12, the shade 1 there and 0.55 at the line (per vertex)
       top      v >= the top line: the parapet code (the band's colour with one)
     A piece's rows sit on the quad's upright edges (x, z the corners', y on the int16 grid; pieces share their edges' positions:
     no gap, no overlap) with the values the quad interpolated there (v, atl.z), rounded as the writer rounds them. A floodlit
     program's pieces carry the flood bit (sh). A program equal to its upper code is just written over */
  cutWall(o, cell) {
    const W = facadeWords(cell), N = this.cutN; N.walls++;
    if (!W) return;
    const fl = W[7], flood = (fl & 64) !== 0, SH = this.sh;
    const A = this.atl, P = this.pos, U = this.uv, a = o * 4, up = W[0], gH = W[4] / 20, bH = W[5] / 80, top = A[a + 3];
    const doorUp = (fl & 32) && W[2] < 255, needG = gH > 0 || bH > 0 || doorUp, needT = top > 0.5 && (W[15] !== up || (fl & 24) !== 0), corn = top > 0.5 && (fl & 16) !== 0;
    /* (the piece byte, facade_lean.mat CUSTOM0 w: the flood bit and the top line drawn per pixel: its layer + 1, a moulded cornice's
       detail layer with a cornice (facades.js LEAN_VAR, #642 facade detail; none for the code: the plain code, no shade)) */
    const cnL = (tc) => { const L = leanVar('corn', tc); if (L < 0) N.cornMiss++; return L < 0 ? tc : L; };
    const sb = (tc = -1, cn = false) => (flood ? 0 : 128) + (tc < 0 ? 0 : 1 + (cn ? cnL(tc) : tc));
    if (flood) N.flood++;
    if (!needG && !needT) { for (let j = 0; j < 4; j++) { A[a + j * 4] = up; SH[o + j] = sb(); } N.trivial++; return; }
    const yB = P[o * 3 + 1], yT = P[o * 3 + 10], lB = A[a + 2], lT = A[a + 14], vB = unHalf(U[o * 2 + 1]), vT = unHalf(U[o * 2 + 7]);
    if (yT <= yB) { for (let j = 0; j < 4; j++) { A[a + j * 4] = up; SH[o + j] = sb(); } return; }
    const tL = (L) => (lT > lB ? ((L + LY0) * LYS - lB) / (lT - lB) : lB / LYS - LY0 < L ? 1 : 0), tV = (V) => (vT > vB ? (V - vB) / (vT - vB) : vB >= V ? 0 : 1);
    const cl = (t) => Math.min(1, Math.max(0, t));
    /* (the quad's columns: left corners 0 / 3, right 1 / 2) */
    const col = [0, 1].map((c) => { const k = (o + c) * 3; return { x: P[k], z: P[k + 2], nx: this.nor[k], ny: this.nor[k + 1], nz: this.nor[k + 2], cr: this.col[k], cg: this.col[k + 1], cb: this.col[k + 2], u: U[(o + c) * 2] }; });
    const seed = A[a + 1];
    /* (the top line: drawn per pixel by the upper piece (its code in the piece byte), but with the band's colour on the parapet:
       a piece of its own then, the upper piece keeping the cornice's shade) */
    const bandC = fl & 8 ? [W[8], W[9], W[10]] : null, topPiece = needT && !!bandC;
    const gE = cl(gH > 0 ? tL(gH) : doorUp ? tV(1) : 0), bE = bH > 0 ? Math.max(gE, cl(tL(gH + bH))) : gE, tT = topPiece ? Math.max(bE, cl(tV(top))) : 1;
    const tS = gH > 0 && bH > 0 ? Math.min(gE, cl(tL(gH - 0.35))) : -1;
    const upB = !needT ? sb() : topPiece ? sb(corn ? W[15] : -1, corn) : sb(W[15], corn); /* (with a top piece the layer over the line is never drawn here: the cornice's, for its shade under the line) */
    /* pieces: [rows (t), code, colour (null: the building's), kind, piece byte] */
    const pieces = [];
    /* (#642 lod-far, FAR_WALLS: the far quad's foot is the ground piece's bottom row, so the ground piece takes the upper piece's
       piece byte (the top line's layer) where its pixels can never reach the line: its v (as facade_lean_gf rescales it, at
       most 1, or gH / 3 for a metal shopfront) under the line by more than the cornice shade's 0.12) */
    const farW = !!this.fq && !this.late && !this.rcur, gpb = farW && (upB === sb() || top > Math.max(1, gH / 3) + 0.15) ? upB : sb();
    if (gE > 0) pieces.push([[0, ...(tS > 0 && tS < gE ? [tS] : []), gE], cell, null, 'ground', gpb]);
    /* (#642 facade detail: a band drawn all in its moulded layer (LEAN_VAR band: v 0..1 over the band, no top line), a parapet
       piece with a cornice in the cornice's) */
    const bandL = flood ? -1 : leanVar('band', W[11]);
    if (bE > gE) pieces.push([[gE, bE], W[11], bandC, 'band', bandL < 0 ? sb() : 129 + bandL, bandL < 0 ? null : [gE, bE]]);
    if (tT > bE) pieces.push([[bE, tT], up, null, 'upper', upB]);
    if (tT < 1) pieces.push([[tT, 1], W[15], bandC, 'top', corn ? sb(W[15], true) : sb()]);
    if (bandL >= 0 && bE > gE) N.bandMould++; if (corn) N.cornMould++;
    if (needT && !topPiece) N.topPx++; if (corn) N.corn++;
    this.n = o; this.ni -= 6; /* (the quad's own vertices and triangles: written again as pieces) */
    this.room(28, 48);
    const far = farW, p0 = this.ni; /* (#642 lod-far: the far stream, main list only) */
    const Pn = this.pos, Nn = this.nor, Un = this.uv, Cl = this.col, An = this.atl, Sh = this.sh;
    const vx = (c, y, t, code, cc, pb, vb) => {
      const i = this.n++, k = i * 3, b = i * 4, q = col[c];
      Pn[k] = q.x; Pn[k + 1] = y; Pn[k + 2] = q.z; Nn[k] = q.nx; Nn[k + 1] = q.ny; Nn[k + 2] = q.nz;
      if (cc) { Cl[k] = cc[0]; Cl[k + 1] = cc[1]; Cl[k + 2] = cc[2]; } else { Cl[k] = q.cr; Cl[k + 1] = q.cg; Cl[k + 2] = q.cb; }
      Un[i * 2] = q.u; Un[i * 2 + 1] = half(vb ? Math.min(0.995, Math.max(0, (t - vb[0]) / (vb[1] - vb[0]))) : vB + t * (vT - vB));
      An[b] = code; An[b + 1] = seed; An[b + 2] = Math.round(lB + t * (lT - lB)); An[b + 3] = vb ? 0 : top; Sh[i] = pb;
      return i;
    };
    let topL = -1, topR = -1, tp0 = -1, tp1 = -1, gL = -1, gR = -1, uL = -1, uR = -1; /* (#642 lod-far: the upper piece's top row, the far quad's top corners; the top piece's triangles, kept in the far level) */
    for (const [rows, code, cc, kind, pb, vb] of pieces) {
      let prev = -1, pl = 0, pr = 0, any = false; const j0 = this.ni;
      for (const t of rows) {
        const y = Math.round(yB + t * (yT - yB)); if (any && y === prev) continue;
        const tt = (y - yB) / (yT - yB), l = vx(0, y, tt, code, cc, pb, vb), r = vx(1, y, tt, code, cc, pb, vb);
        if (any) { const I = this.idx, j = this.ni; I[j] = pl; I[j + 1] = pr; I[j + 2] = r; I[j + 3] = pl; I[j + 4] = r; I[j + 5] = l; this.ni += 6; }
        if (!any && kind === 'ground') { gL = l; gR = r; } else if (!any && kind === 'upper') { uL = l; uR = r; }
        prev = y; pl = l; pr = r; any = true;
      }
      if (kind === 'upper' && any && this.ni > j0) { topL = pl; topR = pr; } else if (kind === 'top') { tp0 = j0; tp1 = this.ni; }
      N[kind]++;
    }
    N.cut++;
    if (far) { /* (the wall's far quad: the upper code from the foot to the top, the top line per pixel; FAR_WALLS) */
      /* (the upper piece's top corners, and a top piece (a parapet in the band's colour) kept as it is above them: two
         vertices of its own a wall, the foot's, with the upper piece's values; with no upper piece, a quad of its own) */
      /* (best: no vertex of its own, the foot the ground piece's bottom row: its composed code read as the upper code by facade_lean_fu) */
      const own = topL < 0, foot = !own && gL >= 0 && Sh[gL] === Sh[topL], up0 = !own && gL < 0 && bE <= 0, pb = own ? (needT ? sb(W[15], corn) : sb()) : Sh[topL];
      const l0 = foot ? gL : up0 ? uL : vx(0, yB, 0, up, null, pb, null), r0 = foot ? gR : up0 ? uR : vx(1, yB, 0, up, null, pb, null); /* (up0: the upper piece from the foot: it is the quad) */
      N[own ? 'farOwn' : foot ? 'farFoot' : up0 ? 'farUp' : gL < 0 ? 'farNoGround' : 'farByte']++;
      const r1 = own ? vx(1, yT, 1, up, null, pb, null) : topR, l1 = own ? vx(0, yT, 1, up, null, pb, null) : topL;
      this.cutR.push(p0, this.ni); this.fq.push(l0, r0, r1, l0, r1, l1); if (!own && tp1 > tp0) for (let i = tp0; i < tp1; i++) this.fq.push(this.idx[i]);
      this.farQuads++; this.farVerts += own ? 4 : foot || up0 ? 0 : 2;
    }
  }
  // any planar polygon (counter-clockwise from its front), uv in metres / s from its first point
  poly(P, cell, s = 3) {
    const n = P.length; if (n < 3) return;
    const a = P[0], b = P[1], c = P[n - 1];
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    // in-plane axes for the uv
    let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    this.room(n, (n - 2) * 3);
    const o = this.n;
    for (const p of P) { const dx = p[0] - a[0], dy = p[1] - a[1], dz = p[2] - a[2]; this.v(p[0], p[1], p[2], nx, ny, nz, (dx * tx + dy * ty + dz * tz) / s, (dx * bx + dy * by + dz * bz) / s, cell); }
    for (let k = 1; k < n - 1; k++) { const I = this.idx, j = this.ni; I[j] = o; I[j + 1] = o + k; I[j + 2] = o + k + 1; this.ni += 3; }
  }
  // a planar polygon with its own uvs (UV: [u, v] per point; counter-clockwise from its front)
  q(P, UV, cell) {
    const n = P.length, a = P[0], b = P[1], c = P[n - 1];
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.room(n, (n - 2) * 3);
    const o = this.n;
    for (let k = 0; k < n; k++) this.v(P[k][0], P[k][1], P[k][2], nx, ny, nz, UV[k][0], UV[k][1], cell);
    for (let k = 1; k < n - 1; k++) { const I = this.idx, j = this.ni; I[j] = o; I[j + 1] = o + k; I[j + 2] = o + k + 1; this.ni += 3; }
  }
  // a surface of revolution about the upright through (x, z): rows [radius, y, v, normal out, normal up] round seg
  // sides, smooth (the vertices shared round it and down it); u from 0 to uMax round it. apex: the last row is a point
  // (one vertex, its normal straight up)
  lathe(x, z, rows, seg, cell, uMax, apex = false) {
    const m = seg + 1, nr = rows.length - (apex ? 1 : 0); this.room(m * nr + 1, seg * (rows.length - 1) * 6);
    const o = this.n;
    for (let j = 0; j < nr; j++) { const [r, y, v, no, nu] = rows[j]; for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); this.v(x + s * r, y, z + c * r, s * no, nu, c * no, (k / seg) * uMax, v, cell); } }
    if (apex) { const [, y, v] = rows[nr]; this.v(x, y, z, 0, 1, 0, uMax / 2, v, cell); }
    const I = this.idx;
    for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < seg; k++) {
      const a = o + j * m + k, b = a + m, i = this.ni;
      if (apex && j === nr - 1) { I[i] = a; I[i + 1] = a + 1; I[i + 2] = o + nr * m; this.ni += 3; } else { I[i] = a; I[i + 1] = a + 1; I[i + 2] = b + 1; I[i + 3] = a; I[i + 4] = b + 1; I[i + 5] = b; this.ni += 6; }
    }
  }
  // flat roof over a footprint (x, z pairs) with holes, at height y, facing up (down: a ceiling, facing down)
  roof(P, holes, y, cell, down = false) {
    let tris = !holes.length && earFast(P);
    if (!tris) {
      const ct = P.map((p) => new V2(p[0], p[1])), hs = holes.map((h) => h.map((p) => new V2(p[0], p[1])));
      try { tris = triangulateShape(ct, hs).flat(); } catch (e) { return; }
    }
    const all = holes.length ? [...P, ...holes.flat()] : P, n = all.length, ox = P[0][0], oz = P[0][1], nt = tris.length;
    this.room(n, nt);
    const o = this.n, Pp = this.pos, N = this.nor, U = this.uv, Cl = this.col, A = this.atl, py = Math.round(y * PQ), ny = (down ? -1 : 1) * 127;
    const ly = Math.max(0, Math.min(255, (y - this.yg + LY0) * LYS)), cr = this.cr, cg = this.cg, cb = this.cb, sd = this.seed, tp = this.top;
    for (let j = 0; j < n; j++) { // (v(p[0], y, p[1], 0, +-1, 0, ...), written straight in)
      const p = all[j], i = o + j, k = i * 3, a = i * 4;
      Pp[k] = Math.round((p[0] - this.cx) * PQ); Pp[k + 1] = py; Pp[k + 2] = Math.round((p[1] - this.cz) * PQ);
      N[k] = 0; N[k + 1] = ny; N[k + 2] = 0;
      U[i * 2] = half((p[0] - ox) / 3); U[i * 2 + 1] = half((p[1] - oz) / 3);
      Cl[k] = cr; Cl[k + 1] = cg; Cl[k + 2] = cb;
      A[a] = cell; A[a + 1] = sd; A[a + 2] = ly; A[a + 3] = tp;
    }
    this.n = o + n;
    const I = this.idx;
    for (let t = 0; t < nt; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2], Aa = all[a], B = all[b], Cc = all[c], up = ((B[1] - Aa[1]) * (Cc[0] - Aa[0]) - (B[0] - Aa[0]) * (Cc[1] - Aa[1]) > 0) !== down;
      const j = this.ni; I[j] = o + a; I[j + 1] = o + (up ? b : c); I[j + 2] = o + (up ? c : b); this.ni += 3;
    }
  }
  // oriented box (centre, axis u, half sizes), sides + top
  box(cx, cz, ux, uz, hu, hn, y0, y1, cell, s = 3) {
    const nx = -uz, nz = ux, c = (a, b) => [cx + ux * a + nx * b, cz + uz * a + nz * b];
    const Q = [c(-hu, hn), c(hu, hn), c(hu, -hn), c(-hu, -hn)];
    for (let k = 0; k < 4; k++) { const p = Q[k], q = Q[(k + 1) % 4]; this.poly([[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], cell, s); }
    this.poly([[Q[0][0], y1, Q[0][1]], [Q[1][0], y1, Q[1][1]], [Q[2][0], y1, Q[2][1]], [Q[3][0], y1, Q[3][1]]], cell, s);
  }
  // upright frustum, seg sides, optional point / flat cap
  cyl(cx, cz, y0, y1, r0, r1, seg, cell, cap = false) {
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2, p = (a, r, y) => [cx + Math.sin(a) * r, y, cz + Math.cos(a) * r];
      if (r1 > 0.01) this.poly([p(a0, r0, y0), p(a1, r0, y0), p(a1, r1, y1), p(a0, r1, y1)], cell);
      else this.poly([p(a0, r0, y0), p(a1, r0, y0), [cx, y1, cz]], cell);
      if (cap && r1 > 0.01) this.poly([p(a0, r1, y1), p(a1, r1, y1), [cx, y1, cz]], cell);
    }
  }
}

// ---------------- roof furniture: instanced ----------------
// The roof furniture (CityScenery.roofTop, crown) is instances of a unit shape per kind, not vertices in the merged
// meshes: 'box' (bulkheads, plant rooms, rooftop units, hatches: four walls and a top, buildings.js furnMaterial uv
// modes 1-3) and 'tank' (a water tank on its stand: the stand's sides, the platform's beams, the staves and the conical
// roof, its heights a + b * legs + c * diameter). One InstancedMesh per kind per tall group (#474) or low tile
// (its own frustum and occlusion tests, its own distance: CityScenery.update); a building's
// instances are a run in each (destruction.js: their dmg flags, like its vertices').
// One kind's instances in one group or tile, as they're written (positions in metres from the writer's centre), then its mesh
export class FurnK {
  constructor(kind) { this.kind = kind; this.n = 0; this.cap = 0; this.geo = null; this.grow(8); }
  grow(need) {
    if (need <= this.cap) return;
    const cap = Math.max(need, this.cap * 2), cp = (A, T, k) => { const b = new T(cap * k); if (A) b.set(A.subarray(0, this.n * k)); return b; };
    this.mx = cp(this.mx, Float32Array, 16); this.fi = cp(this.fi, Uint8Array, 4); this.ca = cp(this.ca, Uint8Array, 3); this.cb = cp(this.cb, Uint8Array, 3); this.fl = cp(this.fl, Float32Array, 1); this.ex = cp(this.ex, Float32Array, 6); this.cap = cap;
  }
  // at (x, y, z), its x axis along (ux, uz) (its z axis (-uz, ux), as CityScenery.roofTop's at()), the unit shape scaled
  // (sx, sy, sz); fl, the cells, seed, ly, colours (hex bytes): buildings.js furnMaterial; r, h: its reach round (x, z)
  // and its height (its box, for culling)
  add(x, y, z, ux, uz, sx, sy, sz, fl, c0, c1, seed, ly, ca, cb, r, h) {
    if (this.n >= this.cap) this.grow(this.n + 1);
    const i = this.n++, M = this.mx, o = i * 16, f = i * 4, c = i * 3, e = i * 6;
    M[o] = ux * sx; M[o + 1] = 0; M[o + 2] = uz * sx; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = sy; M[o + 6] = 0; M[o + 7] = 0;
    M[o + 8] = -uz * sz; M[o + 9] = 0; M[o + 10] = ux * sz; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
    this.fi[f] = c0; this.fi[f + 1] = c1; this.fi[f + 2] = seed; this.fi[f + 3] = ly;
    this.ca[c] = (ca >> 16) & 255; this.ca[c + 1] = (ca >> 8) & 255; this.ca[c + 2] = ca & 255; this.cb[c] = (cb >> 16) & 255; this.cb[c + 1] = (cb >> 8) & 255; this.cb[c + 2] = cb & 255;
    this.fl[i] = fl;
    const X = this.ex; X[e] = x - r; X[e + 1] = y; X[e + 2] = z - r; X[e + 3] = x + r; X[e + 4] = y + h; X[e + 5] = z + r;
  }
}

// A roof's triangles without holes, as THREE.ShapeUtils.triangulateShape gives them (its earcut, 2.2.4, in three r170):
// the same linked ring, the same ear tests in the same order, so the same triangles, flat [a, b, c, ...]. Only the
// common case: no holes, at most 80 points (earcut's z-order hashing starts past that), no repeated end point
// (triangulateShape drops it), every ear found in earcut's first pass; null otherwise (the full triangulateShape then).
export const EAR = { nx: new Int32Array(81), pv: new Int32Array(81) };
export function earFast(P) {
  const n = P.length; if (n < 3 || n > 80) return null;
  const L = P[n - 1], F = P[0]; if (L[0] === F[0] && L[1] === F[1]) return null;
  let sum = 0; for (let i = 0, j = n - 1; i < n; j = i++) sum += (P[j][0] - P[i][0]) * (P[i][1] + P[j][1]);
  const nx = EAR.nx, pv = EAR.pv, fwd = sum > 0; // (earcut's linkedList(.., clockwise = true): in order if its signed area > 0, else backwards)
  for (let i = 0; i < n; i++) { if (fwd) { nx[i] = (i + 1) % n; pv[i] = (i + n - 1) % n; } else { nx[i] = (i + n - 1) % n; pv[i] = (i + 1) % n; } }
  let ear = fwd ? n - 1 : 0; // (the last node inserted)
  const del = (e) => { nx[pv[e]] = nx[e]; pv[nx[e]] = pv[e]; };
  if (P[ear][0] === P[nx[ear]][0] && P[ear][1] === P[nx[ear]][1]) { del(ear); ear = nx[ear]; }
  if (nx[ear] === pv[ear]) return [];
  const area = (p, q, r) => (P[q][1] - P[p][1]) * (P[r][0] - P[q][0]) - (P[q][0] - P[p][0]) * (P[r][1] - P[q][1]);
  const out = []; let stop = ear;
  while (pv[ear] !== nx[ear]) {
    const a = pv[ear], b = ear, c = nx[ear];
    let ok = area(a, b, c) < 0;
    if (ok) { // (earcut isEar: no other point of the ring in the triangle)
      const ax = P[a][0], ay = P[a][1], bx = P[b][0], by = P[b][1], cx = P[c][0], cy = P[c][1];
      const x0 = ax < bx ? (ax < cx ? ax : cx) : (bx < cx ? bx : cx), y0 = ay < by ? (ay < cy ? ay : cy) : (by < cy ? by : cy), x1 = ax > bx ? (ax > cx ? ax : cx) : (bx > cx ? bx : cx), y1 = ay > by ? (ay > cy ? ay : cy) : (by > cy ? by : cy);
      for (let m = nx[c]; m !== a; m = nx[m]) {
        const px = P[m][0], py = P[m][1];
        if (px >= x0 && px <= x1 && py >= y0 && py <= y1 && (cx - px) * (ay - py) >= (ax - px) * (cy - py) && (ax - px) * (by - py) >= (bx - px) * (ay - py) && (bx - px) * (cy - py) >= (cx - px) * (by - py) && area(pv[m], m, nx[m]) >= 0) { ok = false; break; }
      }
    }
    if (ok) { out.push(a, b, c); del(b); ear = nx[c]; stop = nx[c]; continue; }
    ear = c;
    if (ear === stop) return null; // (earcut's later passes: filtering, curing, splitting)
  }
  return out;
}

// ---------------- reading city.bin ----------------
// A building's ground never under the water (the 🐞 of 2026-12-06: the Holland Tunnel's ventilation building and
// Pier 40 in the Hudson): the bake carves the sea, the rivers and the harbour into the heights (bake.py carve_water: a
// bed sloping down from the shore), so a footprint standing out over the water (a pier shed, a vent shaft, a ferry
// terminal, a corner over the river's edge) read its ground off the river bed, from city.bin: its walls stood from 13 m down, its roof that much too low (Pier 40's at the water line).
// Its ground is the water's surface where it's below it (its walls still go 3 m down into the water: no gap).
export function aboveWater(R, wl) { if (wl === wl && wl != null) { if (R.g0 < wl) R.g0 = wl; if (R.g1 < wl) R.g1 = wl; } return R; }

export function readRec(U, S, o, q, cx, cz, R) {
  const w0 = U[o], n = w0 & 4095, nh = w0 >> 12;
  R.flags = U[o + 1]; R.top = S[o + 2] / 4; R.mh = S[o + 3] / 4; R.g0 = S[o + 4] / 4; R.g1 = R.g0 + U[o + 5] / 4;
  const k6 = U[o + 6]; R.kind = k6 & 15; R.roof = (k6 >> 4) & 15; R.lv = k6 >> 8; R.rh = S[o + 7] / 4; R.col = U[o + 8]; R.name = U[o + 9]; R.o = o;
  let p = o + 10;
  const ring = (m) => { const P = []; let x = 0, z = 0; for (let k = 0; k < m; k++) { x += S[p++]; z += S[p++]; P.push([cx + x / q, cz + z / q]); } return P; };
  R.P = ring(n); R.holes = [];
  for (let h = 0; h < nh; h++) { const m = U[p++]; R.holes.push(ring(m)); }
  R.next = p;
  return R;
}
export const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
export const c565 = (c) => { const r = (c >> 11) & 31, g = (c >> 5) & 63, b = c & 31; return ((r * 255 / 31) << 16) | ((g * 255 / 63) << 8) | (b * 255 / 31); };
export const pick = (a, h) => a[Math.floor(h * a.length) % a.length];

