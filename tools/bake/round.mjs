/* The land round a city whose own squares were made of other data (New York's): what tools/bake/layout_cut.mjs --round needs to know of the city to make the old baked roads round it squares that go on from the city's.
     has       is a square the city's?
     sheet     how far the old ground is to be raised, at a point, to meet the city's along the border: all of it there, nothing a few dozen metres off
     edge      the city's own points along one side of a square of the land round it: those that square must have, at the same heights. Where the city has water (it has no bed), the land is to be under it
     built     the same for what is built over or under the ground: bridges and tunnels, by how the city's go on where the old ones run into them
     over      what the city has not, of the old roads that come over its border and end there in nothing: cells of CELL m, found by going on along the old road from the border till the city's own begins
     laid      a surface of the old roads laid on the city's open ground there: cut along the city's own triangles, LIFT cm over them (pavements WALK_UP), so that there is no step and no hole
   What comes of over and laid is added to the city's square, in a file of its own (squares.cpp --own): the city's file stays as it is. */
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { openSquare } from '../../src/jobsK.js';
import { noWorld } from '../../src/worldK.js';

export const SIDE = 40000, key = (a, c) => a + ',' + c; /* (cm) */
const CELL = 400, LIFT = 3, WALK_UP = 5, DRY = -30, FAR_LAND = 6000, FAR_SEA = 1500, SLOPE = .06, FAR_BUILT = 6000, SLOPE_BUILT = .03, SUNK = 3, NEAR_CITY = 600, NEAR_TUBE = 2000, DEEP_TUBE = 1500, WIDE = 3, RINGS = 2; /* (cm; WIDE: cells) */
const [GROUND, ROAD, WALK, KERB, , , DECK, , , , FLOOR] = Array.from({ length: 11 }, (_, k) => k), WATER = 14, GRAVEL = 16, PAVERS = 17, BALLAST = 18, HARD = new Set([ROAD, WALK, KERB, DECK, FLOOR, PAVERS, BALLAST]), RUN = new Set([ROAD, DECK, FLOOR]);
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return 1 - t * t * (3 - 2 * t); };

export class Round {
  constructor(id) {
    noWorld(); this.dir = new URL(`../../assets/real/${id}/`, import.meta.url); const I = JSON.parse(readFileSync(new URL('squares.json', this.dir), 'utf8')); if (I.bed || !I.water) throw new Error(`${id}: no city's squares`);
    this.at = new URL(I.dir, this.dir); this.S = new Set(); for (let k = 0; k < I.n.length; k += 2) this.S.add(key(I.n[k], I.n[k + 1])); this.T = new Set(); for (let k = 0; k < I.t.length; k += 2) this.T.add(key(I.t[k], I.t[k + 1])); this.sq = new Map(); this.sides = new Map(); this.land = new Map(); this.joints = new Map(); this.cells = new Map(); this.stats = { joints: 0, most: 0 };
    /* (its squares near the border: only those are ever read) */
    this.near = new Set(); let L = [...this.S].filter((k) => { const [a, c] = k.split(',').map(Number); for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (!this.S.has(key(a + i, c + j))) return true; return false; }); for (let r = 0; r < RINGS; r++) { const n = []; for (const k of L) if (!this.near.has(k)) { this.near.add(k); const [a, c] = k.split(',').map(Number); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.S.has(key(a + i, c + j))) n.push(key(a + i, c + j)); } L = n; }
  }
  has(k) { return this.S.has(k); }
  /* one of its squares: v: x y z kind of each corner (cm of the world), its near triangles and its far ones: which corners, and how many of them are ground of its own (soft), sheet at all (flat), before its water (dry) */
  open(k) {
    let s = this.sq.get(k); if (s) return s; const [a, c] = k.split(',').map(Number), gz = (f) => { const b = readFileSync(new URL(`${f}/${a}_${c}.gz`, this.at)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, B = openSquare(gz('n'), a, c, 0, 0, openSquare(gz('f'), a, c, 1, 0)), d = new DataView(B.buffer, B.byteOffset), u = (i) => d.getInt32(i * 4, true);
    const nv = u(6), nt = u(7), nf = u(32), wide = u(8), y0 = u(9), pos = u(22), ix = u(23), v = new Int32Array(nv * 4); for (let i = 0; i < nv; i++) { const o = pos + i * 8; v[i * 4] = d.getUint16(o, true) + a * SIDE; v[i * 4 + 1] = d.getUint16(o + 2, true) + y0; v[i * 4 + 2] = d.getUint16(o + 4, true) + c * SIDE; v[i * 4 + 3] = d.getUint16(o + 6, true); }
    const I = new Int32Array((nt + nf) * 3); for (let i = 0; i < I.length; i++) I[i] = wide ? d.getUint32(ix + i * 4, true) : d.getUint16(ix + i * 2, true); const make = (I, p) => ({ I, soft: u(p + 1), flat: u(p + 2), dry: u(p + 3), n: u(p + 4) }); s = { a, c, v, near: make(I.subarray(0, nt * 3), 12), far: make(I.subarray(nt * 3), 33), bins: null }; this.sq.set(k, s); return s;
  }
  /* its triangles over a point, of the near make: f(height, kind, is it of the sheet or water) */
  faces(x, z, f) {
    const k = key(Math.floor(x / SIDE), Math.floor(z / SIDE)); if (!this.S.has(k)) return; const s = this.open(k), G = 40, W = SIDE / G, { v, near: { I, flat, dry, n } } = s;
    if (!s.bins) { s.bins = new Map(); for (let t = 0; t < n; t++) { const X = [0, 1, 2].map((e) => v[I[t * 3 + e] * 4] - s.a * SIDE), Z = [0, 1, 2].map((e) => v[I[t * 3 + e] * 4 + 2] - s.c * SIDE); for (let j = Math.floor(Math.min(...Z) / W); j <= Math.floor(Math.max(...Z) / W); j++) for (let i = Math.floor(Math.min(...X) / W); i <= Math.floor(Math.max(...X) / W); i++) { const q = j * (G + 1) + i; (s.bins.get(q) || s.bins.set(q, []).get(q)).push(t); } } }
    for (const t of s.bins.get(Math.floor((z - s.c * SIDE) / W) * (G + 1) + Math.floor((x - s.a * SIDE) / W)) || []) { const [A, B, C] = [0, 1, 2].map((e) => I[t * 3 + e] * 4), dd = (v[B + 2] - v[A + 2]) * (v[C] - v[A]) - (v[B] - v[A]) * (v[C + 2] - v[A + 2]); if (!(dd > 0)) continue; const l1 = ((v[B + 2] - v[A + 2]) * (x - v[A]) - (v[B] - v[A]) * (z - v[A + 2])) / dd, l2 = ((v[A + 2] - v[C + 2]) * (x - v[C]) - (v[A] - v[C]) * (z - v[C + 2])) / dd; if (l1 < -1e-9 || l2 < -1e-9 || l1 + l2 > 1 + 1e-9) continue; f(v[A + 1] * (1 - l1 - l2) + v[B + 1] * l2 + v[C + 1] * l1, v[A + 3], t < flat || t >= dry); }
  }
  /* the city's sheet along side e (0 x low, 1 x high, 2 z low, 3 z high: of the city's square k): its points, [how far along (cm of the world), height, is it water] */
  profile(k, e) {
    const id = k + ' ' + e; let P = this.sides.get(id); if (P) return P; const { a, c, v, near: { I, flat, dry, n } } = this.open(k), ax = e < 2 ? 0 : 2, line = (e < 2 ? a : c) * SIDE + (e & 1 ? SIDE : 0), M = new Map();
    for (let t = 0; t < n; t++) { if (t >= flat && t < dry) continue; for (let q = 0; q < 3; q++) { const A = I[t * 3 + q] * 4, B = I[t * 3 + (q + 1) % 3] * 4; if (v[A + ax] !== line || v[B + ax] !== line) continue; for (const i of [A, B]) { const at = v[i + 2 - ax], w = t >= dry, o = M.get(at); if (!o || (o[2] && !w) || (o[2] === w && v[i + 1] > o[1])) M.set(at, [at, v[i + 1], w]); } } }
    P = [...M.values()].sort((p, q) => p[0] - q[0]); this.sides.set(id, P); return P;
  }
  /* the side of the city's that a point on a square's border lies on, and its height there: { y, sea } or null. on: both the lines through it */
  onEdge(x, z) {
    let o = null; const X = x / SIDE, Z = z / SIDE, look = (k, e, at) => { if (!this.S.has(k)) return; const P = this.profile(k, e); let i = 0; while (i < P.length && P[i][0] < at) i++; if (i === P.length || (!i && P[0][0] > at)) return; const q = P[i], p = i ? P[i - 1] : q, f = q[0] > p[0] ? (at - p[0]) / (q[0] - p[0]) : 1, r = { y: p[1] + (q[1] - p[1]) * f, sea: q[0] === at ? q[2] : p[2] || q[2] }; if (!o || (o.sea && !r.sea)) o = r; };
    if (Number.isInteger(X)) for (const c of Number.isInteger(Z) ? [Z - 1, Z] : [Math.floor(Z)]) { look(key(X, c), 0, z); look(key(X - 1, c), 1, z); } if (Number.isInteger(Z)) for (const a of Number.isInteger(X) ? [X - 1, X] : [Math.floor(X)]) { look(key(a, Z), 2, x); look(key(a, Z - 1), 3, x); } return o;
  }
  /* the points a side of the land's square k needs: those of the city's square beside it */
  edge(k, e) { const [a, c] = k.split(',').map(Number), n = key(a + [-1, 1, 0, 0][e], c + [0, 0, -1, 1][e]); return this.S.has(n) ? this.profile(n, e ^ 1) : null; }
  /* a height on the border itself */
  meet(x, y, z) { const o = this.onEdge(x, z); return !o ? y : o.sea ? Math.min(y, DRY, Math.floor(o.y)) : Math.round(o.y); }

  /* ---- the ground raised or lowered. old(x, z): the old ground's height, cm. only: squares looked at, or null */
  measure(old, only) {
    for (const k of this.near) { const [a, c] = k.split(',').map(Number); for (let e = 0; e < 4; e++) { const n = key(a + [-1, 1, 0, 0][e], c + [0, 0, -1, 1][e]); if (this.S.has(n) || (only && !only(n))) continue; const P = this.profile(k, e); if (!P.length) continue; for (let at = P[0][0]; at <= P.at(-1)[0]; at += CELL) { const x = e < 2 ? (a + (e & 1)) * SIDE : at, z = e < 2 ? at : (c + (e & 1)) * SIDE, y = old(x, z), o = this.onEdge(x, z); if (!(y === y) || !o) continue; const d = o.sea ? Math.min(0, Math.min(DRY, o.y) - y) : o.y - y; this.note(this.land, { x, z, d, far: o.sea ? FAR_SEA : Math.max(FAR_LAND / 2, Math.min(FAR_LAND, Math.abs(d) / SLOPE)) }); } } }
  }
  note(M, s) { const k = key(Math.floor(s.x / 10000), Math.floor(s.z / 10000)); (M.get(k) || M.set(k, []).get(k)).push(s); }
  field(M, x, z, reach, on) { const i0 = Math.floor(x / 10000), j0 = Math.floor(z / 10000), R = Math.ceil(reach / 10000); let sw = 0, sd = 0, bd = Infinity, b = null; for (let j = j0 - R; j <= j0 + R; j++) for (let i = i0 - R; i <= i0 + R; i++) for (const s of M.get(key(i, j)) || []) { if (!on(s)) continue; const r = Math.hypot(s.x - x, s.z - z); if (r < bd) { bd = r; b = s; } const w = 1 / (r + 50) ** 3; sw += w; sd += s.d * w; } return b && bd < b.far ? sd / sw * smooth(bd / b.far) : 0; }
  sheet(x, z) { return this.field(this.land, x, z, FAR_LAND, () => true); }

  /* ---- what is built. T: the old bridges' and tunnels' ways (their middles: x, y, z), there where the city's own may be */
  join(P) {
    for (const [x, y, z] of P) { let b = Infinity; this.faces(x, z, (h, kind, flat) => { if ((RUN.has(kind) || !flat) && kind !== WATER && Math.abs(h - y) < Math.abs(b) && RUN.has(kind)) b = h - y; }); if (Math.abs(b) > 600) continue; this.note(this.joints, { x, z, y, d: b, far: Math.max(FAR_BUILT, Math.abs(b) / SLOPE_BUILT) }); this.stats.joints++; if (Math.abs(b) > this.stats.most) { this.stats.most = Math.abs(b); this.stats.at = [x, y, z].map(Math.round); } }
  }
  built(x, y, z) { return this.field(this.joints, x, z, 20000, (s) => y - s.y > -300 && y - s.y < 650); }

  /* ---- what the city has not. T: the old roads' triangles in its squares near the border, [9 numbers, kind] */
  over(T) {
    const old = new Map(), tubes = new Set(), mine = new Map(), C = (v) => Math.floor(v / CELL), id = (i, j) => i * 1e6 + j, sq = (i, j) => key(Math.floor(i * CELL / SIDE), Math.floor(j * CELL / SIDE)), each = (p, f) => { const X = [p[0], p[3], p[6]], Z = [p[2], p[5], p[8]], up = (Z[1] - Z[0]) * (X[2] - X[0]) - (X[1] - X[0]) * (Z[2] - Z[0]); if (!up) return; for (let j = C(Math.min(...Z)); j <= C(Math.max(...Z)); j++) for (let i = C(Math.min(...X)); i <= C(Math.max(...X)); i++) { const x = (i + .5) * CELL, z = (j + .5) * CELL, l1 = ((Z[1] - Z[0]) * (x - X[0]) - (X[1] - X[0]) * (z - Z[0])) / up, l2 = ((Z[0] - Z[2]) * (x - X[2]) - (X[0] - X[2]) * (z - Z[2])) / up; if (l1 >= 0 && l2 >= 0 && l1 + l2 <= 1) f(i, j, p[1] + (p[7] - p[1]) * l1 + (p[4] - p[1]) * l2); } };
    for (const t of T) if (RUN.has(t[9])) each(t, (i, j, y) => { if (!this.near.has(sq(i, j))) return; if (t[9] === FLOOR) tubes.add(id(i, j) + ' ' + y); (old.get(id(i, j)) || old.set(id(i, j), []).get(id(i, j))).push(y); });
    /* (has the city any road, bridge or pavement there, or within NEAR_CITY cm, that this one could be? One 6 m over or under it is another. A tunnel, which nobody sees from outside, is the city's own if that has one within NEAR_TUBE cm, DEEP_TUBE over or under it: the two sets of data have the tubes in a river some way apart) */
    const tube = (i, j, y) => { const n = NEAR_TUBE / 400; for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) { let is = false; this.faces((i + .5) * CELL + a * 400, (j + .5) * CELL + b * 400, (h, kind) => { is ||= kind === FLOOR && Math.abs(h - y) < DEEP_TUBE; }); if (is) return true; } return false; };
    const city = (i, j, y) => { const q = id(i, j); if (!mine.has(q)) { const L = [], n = Math.round(NEAR_CITY / 200); for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) this.faces((i + .5) * CELL + a * 200, (j + .5) * CELL + b * 200, (h, kind) => { if (HARD.has(kind)) L.push(h); }); mine.set(q, L); } return mine.get(q).some((h) => Math.abs(h - y) < 600); };
    const lies = (i, j, y) => { let is = false; this.faces((i + .5) * CELL, (j + .5) * CELL, (h, kind) => { is ||= kind !== WATER && Math.abs(h - y) < 300; }); return is; };
    let F = new Map(), met = false; const Q = [], seen = new Map(), all = new Map(), go = (i, j, y) => { for (const h of old.get(id(i, j)) || []) { const L = seen.get(id(i, j)); if (Math.abs(h - y) > 300 || L?.some((v) => Math.abs(v - h) < 300)) continue; if (city(i, j, h) || (tubes.has(id(i, j) + ' ' + h) && tube(i, j, h))) { met = true; continue; } (L || seen.set(id(i, j), []).get(id(i, j))).push(h); if (F.has(id(i, j))) F.get(id(i, j)).push(h); else F.set(id(i, j), [h]); Q.push([i, j, h]); } };
    for (const [q, L] of old) { const i = Math.round(q / 1e6), j = q - i * 1e6; if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => sq(i + a, j + b) !== sq(i, j) && !this.S.has(sq(i + a, j + b)))) for (const y of L) { /* (from here as far as it goes: a bridge or a tunnel, that comes to a road of the city's. One that lies on the ground ends at the border, as it always did: there the city's own ground is blank, and it would only end further in) */ if (lies(i, j, y)) continue; F = new Map(); met = false; go(i, j, y); while (Q.length) { const [i, j, y] = Q.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) go(i + a, j + b, y); } if (met) for (const [q, L] of F) all.set(q, [...(all.get(q) || []), ...L]); } }
    F = all;
    for (const [q, L] of F) { const i = Math.round(q / 1e6), j = q - i * 1e6; for (let b = -WIDE; b <= WIDE; b++) for (let a = -WIDE; a <= WIDE; a++) { const k = sq(i + a, j + b); if (!this.S.has(k)) continue; const M = this.cells.get(k) || this.cells.set(k, new Map()).get(k), at = id(i + a, j + b), had = M.get(at); if (!had) M.set(at, [...L]); else for (const y of L) if (!had.some((v) => Math.abs(v - y) < 50)) had.push(y); } } return this.cells;
  }
  /* the stretches of cells of a square that a triangle's height is told of, row by row: [x0, x1, z0, z1] */
  stretches(k, p) {
    const M = this.cells.get(k), o = []; if (!M) return o; const X = [p[0], p[3], p[6]], Y = [p[1], p[4], p[7]], Z = [p[2], p[5], p[8]], lo = Math.min(...Y) - 800, hi = Math.max(...Y) + 800; for (let j = Math.floor(Math.min(...Z) / CELL); j <= Math.floor(Math.max(...Z) / CELL); j++) { let from = null; const i1 = Math.floor(Math.max(...X) / CELL) + 1; for (let i = Math.floor(Math.min(...X) / CELL); i <= i1; i++) { const on = i < i1 && M.get(i * 1e6 + j)?.some((y) => y > lo && y < hi); if (on && from === null) from = i; if (!on && from !== null) { o.push([from * CELL, i * CELL, j * CELL, (j + 1) * CELL]); from = null; } } } return o;
  }
  /* its square k's placed parts (kern/parts.h open), but for those that stand in the way of what is added: the wall round the end of a deck that goes on now. In the way: over it by less than 1.5 m, and INSIDE cm in from its edges.
     near: what `added` gave. -> { file, gone }: how many are left out; null: it has none */
  parts(k, near) {
    const [a, c] = k.split(',').map(Number), u = new URL(`p/${a}_${c}.gz`, this.at), INSIDE = 60; if (!existsSync(u)) return null; const z = readFileSync(u), b = gunzipSync(z), nS = b.readUInt32LE(16), m = b.readUInt32LE(20), nT = b.readUInt32LE(24), base = b.readFloatLE(12), S = []; let o = 28; for (let q = 0; q < nS; q++, o += 8) S.push([b.readUInt16LE(o), b[o + 2], b[o + 3], b.readUInt32LE(o + 4)]);
    const C = []; for (let q = 0; q < 8; q++) { let v = 0; const L = new Uint16Array(m); for (let i = 0; i < m; i++) { const w = b[o + q * 2 * m + i] | (b[o + q * 2 * m + m + i] << 8); L[i] = v = (v + ((w >>> 1) ^ -(w & 1))) & 65535; } C.push(L); }
    const T = near.filter((t) => RUN.has(t[9]) && (t[5] - t[2]) * (t[6] - t[0]) - (t[3] - t[0]) * (t[8] - t[2]) > 0), under = (x, y, z) => T.some((t) => { const dd = (t[5] - t[2]) * (t[6] - t[0]) - (t[3] - t[0]) * (t[8] - t[2]), l1 = ((t[5] - t[2]) * (x - t[0]) - (t[3] - t[0]) * (z - t[2])) / dd, l2 = ((t[2] - t[8]) * (x - t[6]) - (t[0] - t[6]) * (z - t[8])) / dd; if (l1 < 0 || l2 < 0 || l1 + l2 > 1) return false; const h = t[1] * (1 - l1 - l2) + t[4] * l2 + t[7] * l1; return y - h > -100 && y - h < 150; });
    const keep = []; let i = 0, gone = 0; for (const s of S) { let n = 0; for (let j = 0; j < s[3]; j++, i++) { const x = a * SIDE + C[0][i] / 1.6, y = (base + C[1][i] / 160) * 100, h = c * SIDE + C[2][i] / 1.6; if (!s[2] && [[0, 0], [INSIDE, 0], [-INSIDE, 0], [0, INSIDE], [0, -INSIDE]].every(([p, q]) => under(x + p, y, h + q))) { gone++; continue; } keep.push(i); n++; } s[3] = n; }
    if (!gone) return { file: z, gone }; const Q = S.filter((s) => s[3]), M = keep.length, head = Buffer.alloc(28 + Q.length * 8), col = Buffer.alloc(M * 16); b.copy(head, 0, 0, 16); head.writeUInt32LE(Q.length, 16); head.writeUInt32LE(M, 20); head.writeUInt32LE(nT, 24); Q.forEach((s, q) => { head.writeUInt16LE(s[0], 28 + q * 8); head[30 + q * 8] = s[1]; head[31 + q * 8] = s[2]; head.writeUInt32LE(s[3], 32 + q * 8); });
    for (let q = 0; q < 8; q++) { let v = 0; keep.forEach((i, e) => { const d = ((C[q][i] - v) << 16) >> 16, w = ((d << 1) ^ (d >> 31)) & 65535; v = C[q][i]; col[q * 2 * M + e] = w & 255; col[q * 2 * M + M + e] = w >> 8; }); } return { file: gzipSync(Buffer.concat([head, col, b.subarray(o + m * 16)]), { level: 9 }), gone };
  }
  /* the old roads' painted lines there: [points (cm), yellow, width, off] -> [how many points, yellow, width, x y z ...] each: on a bridge as high as that was laid, on the ground on what was laid there */
  painted(k, L) {
    const out = [], M = this.cells.get(k), STEP = 200; if (!M) return out; const has = (x, y, z) => M.get(Math.floor(x / CELL) * 1e6 + Math.floor(z / CELL))?.some((h) => Math.abs(h - y) < 300);
    for (const [P, yellow, wide, off] of L) { let run = []; const end = () => { if (run.length > 1) out.push([run.length, yellow, wide, ...run.flat()]); run = []; };
      const at = ([x, y, z]) => { if (!has(x, y, z)) { end(); return; } let h = null; if (off) h = y + this.built(x, y, z) - SUNK; else this.faces(x, z, (v, kind) => { if (kind === GROUND) h = Math.max(h ?? -1e9, v + LIFT); }); if (h === null) { end(); return; } const p = [x, h, z].map(Math.round), q = run.at(-1); if (!q || q[0] !== p[0] || q[2] !== p[2]) run.push(p); };
      for (let i = 0; i + 1 < P.length; i++) { const n = Math.max(1, Math.ceil(Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][2] - P[i][2]) / STEP)); for (let u = i ? 1 : 0; u <= n; u++) at([0, 1, 2].map((d) => P[i][d] + (P[i + 1][d] - P[i][d]) * u / n)); } end(); }
    return out;
  }
  /* what is added to its square k of those triangles: { near, far }: [9 numbers, kind] each */
  added(k, T) {
    const s = this.open(k), out = { near: [], far: [] }; const clip = (P, d, v, sg) => { const o = []; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], a = (p[d] - v) * sg, b = (q[d] - v) * sg; if (a >= 0) o.push(p); if ((a > 0 && b < 0) || (a < 0 && b > 0)) { const f = a / (a - b); o.push([0, 1, 2].map((e) => (e === d ? v : p[e] + (q[e] - p[e]) * f))); } } return o; };
    const grounds = (m) => { const { v } = s, { I, soft } = s[m], B = new Map(), W = 1000; for (let t = 0; t < soft; t++) { const A = [0, 1, 2].map((e) => { const i = I[t * 3 + e] * 4; return [v[i], v[i + 1], v[i + 2]]; }); for (let j = Math.floor(Math.min(...A.map((p) => p[2])) / W); j <= Math.floor(Math.max(...A.map((p) => p[2])) / W); j++) for (let i = Math.floor(Math.min(...A.map((p) => p[0])) / W); i <= Math.floor(Math.max(...A.map((p) => p[0])) / W); i++) { const q = key(i, j); (B.get(q) || B.set(q, []).get(q)).push(A); } } return { B, W }; };
    const G = { near: grounds('near'), far: grounds('far') }, push = (L, P, kind) => { for (let i = 1; i + 1 < P.length; i++) { const q = [P[0], P[i], P[i + 1]].map((p) => p.map(Math.round)); const d = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]); if (kind === null || d > 0) L.push([...q.flat(), kind]); } };
    for (const p of T) { const kind = p[9], solid = !(kind === ROAD || kind === WALK || kind === KERB || kind === PAVERS || kind === GRAVEL || kind === BALLAST); if (kind === GROUND) continue;
      for (const [x0, x1, z0, z1] of this.stretches(k, p)) { let P = [p.slice(0, 3), p.slice(3, 6), p.slice(6, 9)]; for (const [d, v, sg] of [[0, Math.max(x0, s.a * SIDE), 1], [0, Math.min(x1, (s.a + 1) * SIDE), -1], [2, Math.max(z0, s.c * SIDE), 1], [2, Math.min(z1, (s.c + 1) * SIDE), -1]]) P = P.length > 2 ? clip(P, d, v, sg) : P; if (P.length < 3) continue;
        if (solid) { const Q = P.map(([x, y, z]) => [Math.round(x), Math.round(y + this.built(x, y, z)) - SUNK, Math.round(z)]); for (let i = 1; i + 1 < Q.length; i++) for (const m of ['near', 'far']) out[m].push([...Q[0], ...Q[i], ...Q[i + 1], kind]); continue; }
        const up = kind === WALK ? WALK_UP : kind === KERB ? LIFT + 1 : LIFT, bx = P.map((q) => q[0]), bz = P.map((q) => q[2]);
        for (const m of ['near', 'far']) { const { B, W } = G[m], done = new Set(); for (let j = Math.floor(Math.min(...bz) / W); j <= Math.floor(Math.max(...bz) / W); j++) for (let i = Math.floor(Math.min(...bx) / W); i <= Math.floor(Math.max(...bx) / W); i++) for (const A of B.get(key(i, j)) || []) { if (done.has(A)) continue; done.add(A); let Q = P; const [a, b, c] = A, dd = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); if (!(dd > 0)) continue;
          for (let e = 0; e < 3 && Q.length > 2; e++) { const p0 = A[e], p1 = A[(e + 1) % 3], in_ = (q) => (p1[2] - p0[2]) * (q[0] - p0[0]) - (p1[0] - p0[0]) * (q[2] - p0[2]), o = []; for (let u = 0; u < Q.length; u++) { const q = Q[u], r = Q[(u + 1) % Q.length], f = in_(q), g = in_(r); if (f >= 0) o.push(q); if ((f > 0 && g < 0) || (f < 0 && g > 0)) { const t = f / (f - g); o.push([0, 1, 2].map((d) => q[d] + (r[d] - q[d]) * t)); } } Q = o; } if (Q.length < 3) continue;
          push(out[m], Q.map(([x, , z]) => { const l1 = ((b[2] - a[2]) * (x - a[0]) - (b[0] - a[0]) * (z - a[2])) / dd, l2 = ((a[2] - c[2]) * (x - c[0]) - (a[0] - c[0]) * (z - c[2])) / dd; return [x, a[1] * (1 - l1 - l2) + b[1] * l2 + c[1] * l1 + up, z]; }), kind); } } } }
    return out;
  }
}
