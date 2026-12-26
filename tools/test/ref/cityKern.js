// New York's jobs for the stream workers' module (kern/city.cpp through kern/jobs.cpp): their bytes made, their answers read (jobsK.js City): tall groups, low tiles,
// far copies, relief. An answer is a list of tagged numbers and typed arrays. No World, no three.js.
import { block } from '../../../src/jobsK.js';
import { C } from '../../../src/facades.js';
import { PAL, ROOF, TANK, FURN, RELIEF_LV } from '../../../src/cityBuild.js';
import { PAINT } from '../../../src/relief.js';

// ---- the answers' format: numPack.js's tagged numbers, and a typed array in the module's memory. The key lists: kern/cityOut.h's k_ list, in its order
const BUFS = ['position', 'normal', 'uv', 'color', 'atl', 'dmg'], CUTN = ['walls', 'trivial', 'cut', 'ground', 'band', 'upper', 'top', 'topPx', 'corn', 'flood', 'mapped', 'bandMould', 'cornMould', 'cornMiss', 'farOwn', 'farFoot', 'farUp', 'farNoGround', 'farByte'];
const OCC = ['x', 'y', 'z', 'ux', 'uz', 'hl', 'hw', 'hh', 'r', 'a', 'dk', 'ck', 'm', 's', 'b'], TC = ['ck', 'ci', 'base', 'n', 'np', 'box', 'occL', 'parts'];
const KEYS = [[], ['b', 'y0', 'y1', 'tile', 'p'], ['cx', 'cz', 'ux', 'uz', 'hl', 'hw'], ['x', 'z', 'ux', 'uz', 'hl', 'hw'], ['x', 'z', 'ux', 'uz', 'hl', 'hw', 'fit'], ['cell', 'col', 'rcol', 'glass'], ['cx', 'cz', 'ux', 'uz'],
  OCC, [...OCC, 'tk'], ['cx', 'cz', 'box', 'tank'], ['n', 'rec', 'ex', 'bb', 'occL'], BUFS, ['ck', 'cx', 'cz', 'n', 'ni', 'np', 'a', 'I', 'cut', 'box', 'occL', 'rd', 'cutN', 'pb', 'cb', 'foot'], [], ['prm', 'rings', 'pts', 'str', 'edges', 'n'],
  ['all', 'main', 'I', 'chunked', 'parts', 'meshes', 'farQuads', 'farVerts', 'cutN', 'map', 'foot'], ['n', 'nN', 'room', 'a', 'cut', 'rank', 'X', 'lvN', 'fS', 'tot', 'lv', 'fLv', 'box', 'gbox', 'occL', 'map', 'cis', 'cells'],
  TC, [...TC, 'fb', 'fn', 'fparts'], ['n', 'off', 'box'], ['n', 'off', 'box'], ['nL', 'b0', 'h', 'K', 'off', 'oE', 'F', 'runs', 'over'], ['nL', 'b0', 'h', 'J', 'lv', 'F', 'runs', 'over'], ['n', 'a'],
  ['n', 'np', 'a', 'idx', 're', 'sph', 'occL', 'at', 'signs', 'fe', 'n2', 'box', 'cut'], [], ['M', 'A', 'cells', 'fw', 'rd', 'pk', 'tIdx', 'n', 'ops', 'occ', 'masks', 'tiles', 'stats', 'fac', 'done', 'npads', 'pads'], ['cx', 'cz', 'n'], CUTN,
  ['st', 'rs', 'cells', 'cols', 'miss', 'passages', 'crowns', 'work']];
const TYPES = [Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array];
const BOX_KEYS = ['parts', 'below', 'through', 'passage', 'fixed', 'dk', 'look', 'type', 'lz', 'lzT', 're', 'rng']; // (a collision box's own: kern/cityBuild.h O_*, a bit each)
const RS_KEYS = ['flat', 'tanks', 'bulkheads', 'plant', 'units', 'hatches', 'cake', 'screen', 'copper', 'flood', 'crownBox', 'rParapet', 'rCornice', 'rBracket', 'rLedge', 'rSill', 'rSign', 'rAwning', 'rCanopy', 'rBulk', 'rCrown', 'rStoop', 'rEscape', 'rEscBox', 'rTower'];
const CROWN = ['screen', 'flat', 'copper', 'slate'];

// ---- a facade program as 16 numbers (facades.js facade's options; NaN: none) and back
const FN = 16, B01 = (v) => (v ? 1 : 0), OR = (v) => v ?? NaN, NU = (v) => (v === v ? v : null);
export function facRow(o, D, k) {
  const { upper, ground = upper, gH = 0, door = -1, door2 = -1, every = 0, band = 0, bandCell = C.LIME, bandCol = null, groundCol = null, shop, metric, doorUp, top = -1, cornice, flood } = o;
  D.set([upper, ground, gH, door, door2, every, band, bandCell, OR(bandCol), OR(groundCol), B01(shop), B01(metric), B01(doorUp), top, B01(cornice), B01(flood)], k);
}
export const facOpts = (D) => { const out = []; for (let k = 0; k < D.length; k += FN) { const [upper, ground, gH, door, door2, every, band, bandCell, bandCol, groundCol, shop, metric, doorUp, top, cornice, flood] = D.slice(k, k + FN); out.push({ upper, ground, gH, door, door2, every, band, bandCell, bandCol: NU(bandCol), groundCol: NU(groundCol), shop: !!shop, metric: !!metric, doorUp: !!doorUp, top, cornice: !!cornice, flood: !!flood }); } return out; };

// a tall building's baked setbacks (layout/setbacks.js: each answer a list, one asked at most but the walls') as numbers, onto out:
// kern/cityBuild.h tapeOf reads them back
export function tapeFlat(T, out) {
  const g = T.g?.[0], sb = T.sb?.[0], base = T.base?.[0], box = T.box?.[0], bp = T.bp?.[0], roof = T.roof || [], walls = T.walls || [];
  if (g) out.push(1, g[0], g[1]); else out.push(0);
  if (!sb) out.push(0); else if (sb.drop) out.push(2); else if (sb.through) { out.push(4, sb.pass.length); for (const s of sb.pass) for (let k = 0; k < 5; k++) out.push(s[k]); } else if (sb.cut) { out.push(3, sb.P.length); for (const p of sb.P) out.push(p[0], p[1]); } else out.push(1);
  if (base != null) out.push(1, base); else out.push(0);
  if (T.dense?.length) out.push(1, B01(T.dense[0])); else out.push(0);
  out.push(roof.length); for (const v of roof) out.push(B01(v));
  out.push(walls.length); for (const w of walls) { out.push(w.length); for (let k = 0; k < w.length; k++) out.push(B01(w[k])); }
  if (box) out.push(1, box[0], box[1], box[2], box[3]); else out.push(0);
  if (bp) { out.push(1, bp.length); for (const Q of bp) { out.push(Q.length); for (const f of Q) out.push(f.x, f.z, f.ux, f.uz, f.hl, f.hw); } } else out.push(0);
}

// a building's relief descriptor in a flat list of them (kern/cityRelief.h D_*): its header, its corners, which walls face a
// street, its water towers. What the page asks of one (signs.js, realCity.js relSubs) read where it lies
const D_o = 0, D_ck = 1, D_n = 2, D_tanks = 3, D_hasStreet = 4, D_hasF2 = 5, D_yFloor = 6, D_eave = 7, D_wTop = 8, D_raised = 13, DH = 32;
class ReliefAt {
  constructor(F, a) { this.F = F; this.at = a; this.len = DH + 3 * F[a + D_n] + 7 * F[a + D_tanks]; }
  get o() { return this.F[this.at + D_o]; } get ck() { return this.F[this.at + D_ck]; } get F2() { return !!this.F[this.at + D_hasF2]; } get raised() { return !!this.F[this.at + D_raised]; }
  get yFloor() { return this.F[this.at + D_yFloor]; } get eave() { return this.F[this.at + D_eave]; } get wTop() { return this.F[this.at + D_wTop]; }
  get P() { const n = this.F[this.at + D_n], P = [], a = this.at + DH; for (let k = 0; k < n; k++) P.push([this.F[a + k * 2], this.F[a + k * 2 + 1]]); return P; }
  get street() { if (!this.F[this.at + D_hasStreet]) return null; const n = this.F[this.at + D_n], a = this.at + DH + 2 * n; return Array.from(this.F.subarray(a, a + n), Boolean); }
  get flat() { return this.F.subarray(this.at, this.at + this.len); }
}
export function reliefList(F) { const out = []; for (let a = 0; a < F.length;) { const r = new ReliefAt(F, a); out.push(r); a += r.len; } return out; }
// some of them as one flat list (a relief job's)
export function reliefFlat(L) { let n = 0; for (const r of L) n += r.len; const F = new Float64Array(n); n = 0; for (const r of L) { F.set(r.flat, n); n += r.len; } return F; }

// ---- the jobs' bytes (kern/jobs.cpp JOB_CITY and on)
const i32 = (L) => Int32Array.from(L), f64 = (L) => Float64Array.from(L), progs = (list) => { const D = new Float64Array(list.length * FN); list.forEach((o, i) => facRow(o, D, i * FN)); return D; };
let tables = null; // (its colours (cityBuild.js, relief.js) and the few sines and cosines its shapes turn by, JavaScript's own)
function tablesOf() {
  if (tables) return tables;
  const lists = [...['brick', 'brown', 'lime', 'glass', 'concrete', 'siding', 'kiosk', 'roofs'].map((k) => PAL[k]), ...['membrane', 'silver', 'tar', 'gravel', 'pavers', 'green', 'plant', 'unit', 'screen', 'hatch', 'hatchLight', 'copper', 'slate'].map((k) => ROOF[k]), TANK.staves, TANK.cone, ...['row', 'tenement', 'stone', 'copper', 'terra', 'coping', 'metal', 'sign', 'letters', 'awning', 'pier', 'canopy', 'stoop', 'door', 'escape'].map((k) => PAINT[k])].map((x) => [].concat(x));
  const at = [0], all = []; for (const x of lists) { all.push(...x); at.push(all.length); }
  const rt =   new Float64Array(52), N = 10, seg = 8;
  for (let k = 0; k < N; k++) { const t = (k + 0.5) * (2 * Math.PI / N); rt[k] = Math.cos(t); rt[10 + k] = Math.sin(t); } rt[20] = Math.sin(Math.PI / N);
  for (let r = 0; r <= 4; r++) { const t = r / 4; rt[24 + r] = Math.cos(t * Math.PI / 2); rt[29 + r] = Math.sin(t * Math.PI / 2); }
  for (let k = 0; k <= seg; k++) { const t = (k / seg) * Math.PI * 2; rt[34 + k] = Math.sin(t); rt[43 + k] = Math.cos(t); }
  return (tables = [i32(at), i32(all), rt]);
}
export const namesOf = (H) => H.tiles.map((t) => t[0] + ',' + t[1]);
// the city: { hdr, qn, masts, hole, helipads, water, dens, fac, cut, farWalls } (realCity.js cwInit)
export function cityBlock(m) {
  const H = m.hdr, F = FURN[m.qn] ?? FURN.medium, dens = []; for (const [k, n] of m.dens) dens.push(...k.split(',').map(Number), n);
  const a = Float64Array.of(H.x0, H.z0, H.tile, H.q, m.water ?? NaN, m.hole ? m.hole[0] : NaN, m.hole ? m.hole[1] : NaN, m.qn === 'low' ? 60 : m.qn === 'medium' ? 25 : 0, RELIEF_LV[m.qn] ?? 0, F.units, F.hatch, F.tanks ?? 1, B01(F.stair), B01(m.cut), B01(m.farWalls ?? true));
  return block([...tablesOf(), a, i32(H.tiles.flatMap((t) => t.slice(0, 5))), i32(dens), f64((m.masts || []).flatMap((s) => [s.x, s.z, s.top, B01(s.done)])), f64((m.helipads || []).flatMap((s) => [s.x, s.z])), progs(m.fac)]);
}
// a low tile ('foot') or a tall group ('tall'). data: the tiles' records the worker hasn't had, with fit: a tile's part of the buildings fitted to the new streets (cityFits.js), if any;
// segs: the building lines (setback.js segments, flat, 10 numbers each; null: none here); at: a tile's place by its name
export function buildBlock(m, at) {
  const p = m.patch, tall = m.type === 'tall', R = [], words = m.data.reduce((n, r) => n + r.data.length, 0), W = new Uint16Array(words), F = new Uint8Array(m.data.reduce((n, r) => n + (r.fit?.length || 0), 0)); let w = 0, f = 0;
  for (const r of m.data) { const n = r.fit?.length || 0; R.push(at.get(r.key), w, r.data.length, f, n); W.set(r.data, w); w += r.data.length; if (n) { F.set(new Uint8Array(r.fit.buffer, r.fit.byteOffset, n), f); f += n; } }
  return block([i32([tall ? 0 : at.get(m.t.i + ',' + m.t.j), tall ? 0 : m.t.lowOff, B01(p), B01(m.lyOn), B01(m.segs)]), f64([m.segs ? m.set : 0, tall ? m.cx : 0, tall ? m.cz : 0, ...(p ? [p.x, p.z, p.cs, p.sn, ...p.F] : [0, 0, 0, 0, 0, 0, 0, 0])]), i32(R), W, F, progs(m.fac), m.segs && f64(m.segs), tall ? f64(m.recs) : null, tall ? f64(m.tapes) : null]);
}
// far copies: { b, ext }
export function farJob(m) {
  const G = [], base = [], ext = [], J = [], C = [], R = [], at = new Map(m.groups.map((g, i) => [g.gid, i]));
  for (const g of m.groups) { const D = g.data; G.push(g.gid, B01(g.drop), D ? D.I.BYTES_PER_ELEMENT : 0); base.push(g.base); if (D) ext.push(D.prm, D.rings, D.pts, D.str, D.edges, D.I); }
  for (const j of m.jobs) { J.push(at.get(j.gid), j.ci, j.size, j.off, R.length, j.recs.length); C.push(j.cx, j.cz); for (const r of j.recs) R.push(r); } return { b: block([i32(G), f64(base), i32(J), f64(C), i32(R), progs(m.fac)]), ext };
}
export function reliefBlock(m) {
  const J = [], C = []; let n = 0, l = 0; for (const j of m.jobs) { J.push(n, j.rd.length, l, j.lvs.length, B01(j.fe), B01(j.signs), j.max || 3); C.push(j.x, j.z); n += j.rd.length; l += j.lvs.length; }
  const D = new Float64Array(n), L = new Uint8Array(l); m.jobs.forEach((j, k) => { D.set(j.rd, J[k * 7]); L.set(j.lvs, J[k * 7 + 2]); }); return block([i32(J), f64(C), D, L]);
}
// ---- an answer read: its list (cityOut.h's), its arrays views of the buffers that came with it. RS: what the roofs counted (far copies' and relief's)
export function cityRead(bufs) {
  const D = new Float64Array(bufs[0]); let i = 0;
  const get = () => {
    switch (D[i++]) {
      case 0: return D[i++]; case 2: return true; case 3: return false; case 4: return null; case 5: return undefined; case 11: return 'c' + D[i++];
      case 6: { const n = D[i++], a = []; for (let q = 0; q < n; q++) a.push(get()); return a; }
      case 7: { const n = D[i++], a = Array.from(D.subarray(i, i + n)); i += n; return a; }
      case 9: { const q = KEYS[D[i++]], x = {}; for (const k of q) x[k] = get(); return x; }
      case 10: { const q = KEYS[D[i++]], x = {}; for (const k of q) x[k] = D[i++]; return x; }
      case 12: { const T = TYPES[D[i]], p = D[i + 1], n = D[i + 2]; i += 3; return new T(bufs[Math.floor(p / 65536)], p % 65536, n); }
      default: throw new Error('city kernel: not a value at ' + (i - 1));
    }
  };
  const r = get(), N = new Float64Array(bufs[1]); if (N.length > 1) { r.RS = {}; RS_KEYS.forEach((k, q) => { if (N[q]) r.RS[k] = N[q]; }); } return r;
}
// a build's answer as the page takes it: the collision boxes and occluders packed (numPack.js), its numbers under their names (names: the tiles'; fac0: the facade programs there were before it)
export function cityReply(r, names, fac0) {
  const s = ['waterTower', 'M', 'b:0', 't:0', 'box', 'tank', ...r.tiles.map((t) => names[t])], S = r.stats, st = S.st, out = { rd: r.rd, pk: r.pk, tIdx: r.tIdx, n: r.n, fw: r.fw, M: r.M, A: r.A, cells: r.cells };
  out.ops = { n: r.ops, s, k: [...KEYS.slice(0, 7), ...r.masks.map((m) => BOX_KEYS.filter((_, i) => m & (1 << i)))], m: r.masks }; out.occ = { n: r.occ, s, k: KEYS };
  const cells = {}; for (let i = 0; i < S.cells.length; i += 2) cells[S.cells[i]] = S.cells[i + 1];
  const groups = (L, n) => { const a = []; for (let i = 0; i < L.length; i += n) a.push(L.slice(i, i + n)); return a; };
  out.stats = { setbacks: { cut: st[0], dropped: st[1], through: st[2], ms: 0 }, footStats: { n: st[3], irr: st[4], boxes: st[5], max: st[6], ms: 0, lazy: 0, load: 0 }, roofStats: { ...Object.fromEntries(RS_KEYS.map((k, i) => [k, S.rs[i]])), cells, cols: S.cols }, gf: { front: st[10], ground: st[11], parts: st[12], miss: groups(S.miss, 4) }, grounded: st[7], nested: st[8], kiosks: st[9], passages: groups(S.passages, 3), ovStats: { used: st[13], miss: st[14], left: st[15] }, crowns: groups(S.crowns, 4).map(([x, z, k, y]) => [x, z, CROWN[k], y]), work: { index: S.work[0], tests: S.work[1], cells: S.work[2], verts: S.work[3] } };
  out.fac = facOpts(r.fac); out.fac0 = fac0; out.done = r.done;
  // (the rooftop helipads this job's roofs came under: which, the eave, the ground, the roof's box and outline)
  out.pads = []; for (let i = 0, q = r.pads; i < q.length;) { const [k, y, g, n, cx, cz, ux, uz, hl, hw, ar] = q.slice(i, i + 11); i += 11; const P = []; for (let e = 0; e < n; e++, i += 2) P.push([q[i], q[i + 1]]); out.pads.push({ k, roof: { y, box: cx === cx ? { cx, cz, ux, uz, hl, hw, ar } : null, P, g } }); }
  return out;
}
