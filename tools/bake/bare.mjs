// For the bakes: what the game makes a square of bare ground of (kern/placeRest.h Bed: the same bytes, tools/test/bare.js same), as kern/bare.h Recipe: the place's own natural heights over it, and what is beside it.
import { heightGrid, rawHeight } from '../../src/fieldK.js';

const MARK = 0x45524142, SIDE = 400, TOLD = 101, HEAD = 80 + 4 * 4 + 4 * TOLD * 4, OUT = 2, STAY = 30, TURN = 100; // (OUT: grid points past the square on each side: a normal on its border reads one step out)
// (a square of the rim, r: one that is there only so that no stored one lies beside the old terrain. The place's old roads had none there: the terrain is what was seen, a coarser grid of the same
// heights, with another shoreline here and there. It has the natural ground for STAY m from any square that isn't of the rim, so that they meet, and is the terrain's TURN m further on)
const [OPEN, TIP, FULL, LEVEL, CALM] = [1, 16, 256, 4096, 16384], BY = [[-1, 0], [1, 0], [0, -1], [0, 1]];
// w: the World; made(a, c): undefined no square there, true one made here, false a stored one; rim(a, c): one of the rim. file: a stored square's own, put after it. -> its bytes
// creases(a, c): which way the place's baked ground split its cells there, where that matters (creasesOf), a flat list: the cell's first point (i, j of the whole grid), 0: from (i + 1, j) to (i, j + 1), or 1
const NONE = () => [], SMOOTH = () => null;
// lifts(ci, cj): a cell of the grid's fine cliffs (liftsOf), sub * sub steps of q m, or null; level: how much of them a made square has (layout/cliffData.js). A cell with any has no crease
export function recipe(w, a, c, made, rim, file = null, creases = NONE, lifts = null, calm = false) { /* (calm: the game's own say, where a far one is shaded as the grid is: kern/bare.h normals) */
  const G = w.real.hi, X = a * SIDE, Z = c * SIDE, i0 = Math.floor((X - G.x0) / G.sp) - OUT, j0 = Math.floor((Z - G.z0) / G.sp) - OUT, ni = Math.ceil(SIDE / G.sp) + 2 * OUT + 1, at = lifts?.at || SMOOTH, C_ = []; for (let j = 0; j < ni; j++) for (let i = 0; i < ni; i++) { const v = at(i0 + i, j0 + j); if (v) C_.push([j * ni + i, v]); }
  const nl = C_.length, sub = nl ? lifts.sub : 0, X_ = made(a, c) ? creases(a, c) : [], nx = X_.length / 3, h1 = HEAD + ni * ni * 4, h2 = h1 + nx * 8, h3 = h2 + (nl ? ((ni * ni + 1) & ~1) * 2 : 0), n = h3 + nl * sub * sub * 2, B = new ArrayBuffer(n + (file ? file.byteLength : 0)), self = made(a, c);
  let what = (nl ? lifts.level * LEVEL : 0) + (calm ? CALM : 0); const S = new Float32Array(B, 96, 4 * TOLD), T = new Float32Array(B, 80, 4);
  BY.forEach(([i, j], e) => { const by = made(a + i, c + j); if (by === undefined) { what |= OPEN << e; for (let k = 0; k < TOLD; k++) { const t = k * (SIDE / (TOLD - 1)); S[e * TOLD + k] = e < 2 ? today(w, X + (e & 1) * SIDE, Z + t) : today(w, X + t, Z + (e & 1) * SIDE); } } else if (!by || !self) what |= FULL << e; });
  for (let k = 0; k < 4; k++) { const i = k & 1, j = k >> 1; if ([[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([p, q]) => made(a + i + p, c + j + q) === undefined)) { what |= TIP << k; T[k] = today(w, X + i * SIDE, Z + j * SIDE); } }
  new Int32Array(B, 0, 10).set([MARK, n, a, c, what, i0, j0, ni, ni, nx]); new Float64Array(B, 40, 3).set([G.x0, G.z0, G.sp]); if (nl) { new Int32Array(B, 64, 2).set([nl, sub]); new Float64Array(B, 72, 1)[0] = lifts.q; const M = new Uint16Array(B, h2, ni * ni); C_.forEach(([k, v], q) => { M[k] = q + 1; new Int16Array(B, h3 + q * sub * sub * 2, sub * sub).set(v); }); } /* (their places in the block: 40, 48, 56) */
  const H = new Float32Array(B, HEAD, ni * ni); heightGrid(w, H, { x0: G.x0, z0: G.z0, sx: G.sp, i0, j0, ni, nj: ni, snap: true }); if (rim(a, c)) turned(w, H, a, c, made, rim, { x0: G.x0 + i0 * G.sp, z0: G.z0 + j0 * G.sp, sp: G.sp, n: ni });
  if (nx) { const V = new DataView(B, h1); for (let k = 0; k < nx; k++) { const i = X_[k * 3] - i0, j = X_[k * 3 + 1] - j0, o = j * ni + i; V.setUint16(k * 8, i, true); V.setUint16(k * 8 + 2, j, true); V.setFloat32(k * 8 + 4, X_[k * 3 + 2] ? (H[o] + H[o + ni + 1]) / 2 : (H[o + 1] + H[o + ni]) / 2, true); } }
  if (file) new Uint8Array(B, n).set(new Uint8Array(file.buffer || file, file.byteOffset || 0, file.byteLength)); return new Uint8Array(B);
}
// the old terrain's height at a point. Past the core map it is drawn of tiles, finer or coarser as they came in: there the ground they are all made of, or a square would depend on when it was made
const core = (w, x, z) => { const h = w.ground.half; return x >= -h && z >= -h && x < h && z < h; };
const today = (w, x, z) => (core(w, x, z) ? w.sampleToday(x, z) : w.shoreSnap(rawHeight(w, x, z)));
function turned(w, H, a, c, made, rim, { x0, z0, sp, n }) {
  const L = [], P = [], K = []; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (made(a + i, c + j) !== undefined && !rim(a + i, c + j)) L.push([(a + i) * SIDE, (c + j) * SIDE]);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = x0 + i * sp, z = z0 + j * sp; if (!core(w, x, z)) continue; let d = Infinity; for (const [X, Z] of L) d = Math.min(d, Math.hypot(Math.max(0, X - x, x - X - SIDE), Math.max(0, Z - z, z - Z - SIDE))); const t = Math.min(1, (d - STAY) / TURN); if (t > 0) { P.push(x, z); K.push(j * n + i, t); } }
  const T = w.ground.many(Float64Array.from(P), true); for (let k = 0; k < T.length; k++) { const q = K[k * 2], t = K[k * 2 + 1]; H[q] = t < 1 ? w.shoreSnap(H[q] + (T[k] - H[q]) * t) : T[k]; }
}
// a place's fine cliffs by the cell of its grid: cl: { sub, q, n }, K, D: () => its cells' and steps' arrays (src/storedK.js CliffFile)
export function liftsOf(cl, K, D, level) {
  const by = new Map(), k = K(), m = cl.sub * cl.sub; for (let c = 0; c < cl.n; c++) by.set(k[c * 2 + 1] * 65536 + k[c * 2], c); return { sub: cl.sub, q: cl.q, level, at: (i, j) => { const c = by.get(j * 65536 + i); return c === undefined ? null : D().subarray(c * m, (c + 1) * m); } };
}
// the index's creases (tools/bake/layout_cut.mjs: numbers going up, each less the one before: (j * 4096 + i) * 2 + which way), by square
export function creasesOf(w, list) {
  const G = w.real.hi, by = new Map(); let at = 0; for (const d of list || []) { at += d; const t = at & 1, i = (at >> 1) % 4096, j = Math.floor((at >> 1) / 4096), k = Math.floor((G.x0 + (i + 0.5) * G.sp) / SIDE) + ',' + Math.floor((G.z0 + (j + 0.5) * G.sp) / SIDE); (by.get(k) || by.set(k, []).get(k)).push(i, j, t); }
  return (a, c) => by.get(a + ',' + c) || [];
}
// does it need the old terrain's heights (which are there only once that is built)?
export const outer = (a, c, made, rim) => { if (rim(a, c)) return true; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (made(a + i, c + j) === undefined) return true; return false; };
