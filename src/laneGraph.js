// Traffic's road graph (#228): cars drive from one road onto the next at the junctions instead of turning round at the
// end of every road (OSM splits a road at almost every junction, so Manhattan's cars U-turned mid-avenue).
//
// Every road is cut at its junctions (rd.jn: the node ids roads.bin gives each junction point) into pieces; each piece
// has a lane each way it may be driven (one-way roads: one), on the driver's right. A lane is a path for vehicles.js
// ({ pts, len, total, speed, kind, bridge }) whose points are only made when a car first uses it (New York has ~300k
// lanes). At a lane's end the car picks a lane leaving that junction: never straight back the way it came unless the
// road ends there (a dead end, or where the map's core cuts the road), and more often straight on than round a corner.
import * as THREE from 'three';
import { NONE, NODE_NONE } from './laneBake.js';

// the point s metres along a made lane (x, z)
function at(L, s) {
  const P = L.pts, S = L.len; let i = 0; while (i + 2 < P.length && S[i + 1] < s) i++;
  const a = P[i], b = P[Math.min(i + 1, P.length - 1)], l = (S[i + 1] ?? S[i]) - S[i], t = l > 0 ? Math.min(1, Math.max(0, (s - S[i]) / l)) : 0;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

const SPEED = { highway: 27, main: 20, street: 11 };
const cellKey = (i, j) => (i + 32768) * 65536 + (j + 32768); // (a 400 m cell's key)

export class LaneGraph {
  constructor(net, rand = Math.random) {
    this.r = rand; this.lanes = []; this.made = []; this.surf = null; // (surf(x, z): the baked layout's height there, NaN off it: vehicles.js)
    // node keys are numbers: a junction's node id (>= 0), a dead end -(2 * road + 1 or 2) (as strings, 'n' + id and
    // 'e' + road + ':' + index, they were most of New York's 148k-lane graph build)
    this.out = new Map(); // node key -> lanes leaving it
    this.deg = new Map(); // node key -> road pieces meeting there (3+: a junction, where crossing traffic gives way: vehicles.js)
    net.roads.forEach((rd, ri) => {
      const P = rd.pts, n = P.length; if (n < 2 || rd.kind === 'rail' || rd.minor) return; // (no traffic off the street network: pedestrian streets, plazas, alleys, tracks)
      const jn = rd.jn || [], cuts = [0]; let in0 = -1, in1 = -1; // (the junctions at the road's two ends, if any)
      for (const [j, nd] of jn) { if (j === 0) in0 = nd; else if (j === n - 1) in1 = nd; else if (j > 0 && j < n - 1) cuts.push(j); }
      if (cuts.length > 2) cuts.sort((a, b) => a - b); else if (cuts.length === 2 && cuts[1] < cuts[0]) cuts.reverse(); cuts.push(n - 1);
      const jAt = cuts.length > 2 ? new Map(jn) : null;
      const S = new Map(); { let acc = 0, c = 0; for (let i = 0; i < n; i++) { if (i) acc += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z); while (c < cuts.length && cuts[c] === i) { S.set(i, acc); c++; } } } // (the length along the road at each cut)
      const key = (j) => (j === 0 ? (in0 >= 0 ? in0 : -(2 * ri + 1)) : j === n - 1 ? (in1 >= 0 ? in1 : -(2 * ri + 2)) : jAt.get(j));
      for (let c = 0; c + 1 < cuts.length; c++) {
        const a = cuts[c], b = cuts[c + 1]; if (b <= a || S.get(b) - S.get(a) < 0.5) continue;
        const piece = { rd, a, b, len: S.get(b) - S.get(a) }, made = [];
        for (const fwd of [true, false]) {
          if ((fwd && rd.oneway < 0) || (!fwd && rd.oneway > 0)) continue;
          const L = { i: this.lanes.length, piece, fwd, from: key(fwd ? a : b), to: key(fwd ? b : a), total: piece.len, speed: SPEED[rd.kind] ?? 14, kind: rd.kind, pts: null, list: [], rev: null };
          this.lanes.push(L); made.push(L);
          let o = this.out.get(L.from); if (!o) this.out.set(L.from, (o = [])); o.push(L);
        }
        if (made.length === 2) { made[0].rev = made[1]; made[1].rev = made[0]; }
        if (made.length) for (const k of [key(a), key(b)]) this.deg.set(k, (this.deg.get(k) || 0) + 1);
      }
    });
    // lanes by 400 m square of their start (pickNear)
    this.cells = new Map(); this.lanes.forEach((L) => { const { rd, a, b } = L.piece, p = rd.pts[L.fwd ? a : b], k = cellKey(Math.floor(p.x / 400), Math.floor(p.z / 400)); let c = this.cells.get(k); if (!c) this.cells.set(k, (c = [])); c.push(L); });
    this.cum = new Float64Array(this.lanes.length); let acc = 0; this.lanes.forEach((L, i) => { acc += L.total; this.cum[i] = acc; }); this.totalLen = acc;
  }
  // the lane's points (offset to the driver's right), lengths and bounding circle, made the first time they're needed
  ensure(L) {
    if (L.pts) return L;
    const { rd, a, b } = L.piece, P = rd.pts, idx = []; for (let i = a; i <= b; i++) idx.push(i); if (!L.fwd) idx.reverse();
    const off = rd.oneway ? 0 : rd.width * 0.25, pts = [], br = [];
    for (let k = 0; k < idx.length; k++) {
      const p = P[idx[k]], q0 = P[idx[Math.max(0, k - 1)]], q1 = P[idx[Math.min(idx.length - 1, k + 1)]];
      let dx = q1.x - q0.x, dz = q1.z - q0.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      pts.push(new THREE.Vector3(p.x - dz * off, p.y, p.z + dx * off)); br.push(!!(rd.bridge?.[idx[k]] || rd.tube?.[idx[k]])); /* (a deck: a bridge's, or a tunnel's floor in its tube: the road's own height, never the ground over it) */
    }
    let fix = br, vi = idx; const B = this.bk; /* (fix: the points whose heights are final: a deck's, a tube's, the bake's (#603 step 5); vi: each point's road point, -1 for one the bake added) */
    if (B) { // (the baked lane, laneBake.js: its points' heights from the finished surface, and the points it added where that bends between them)
      const p0 = B.po[L.i], s0 = p0 - L.i, n = pts.length, Y = new Float64Array(n), bp = new Uint8Array(n), P2 = [], br2 = [], fix2 = [], vi2 = []; let e = B.eo[L.i];
      for (let k = 0; k < n; k++) { bp[k] = (k > 0 && B.sg[s0 + k - 1] !== NONE) || (k + 1 < n && B.sg[s0 + k] !== NONE) ? 1 : 0; Y[k] = pts[k].y + (bp[k] ? B.dy[p0 + k] / 100 : 0); }
      for (let k = 0; k < n; k++) { const q = pts[k]; q.y = Y[k]; P2.push(q); br2.push(br[k]); fix2.push(br[k] || !!bp[k]); vi2.push(idx[k]);
        const c = k + 1 < n ? B.sg[s0 + k] : NONE; if (c === NONE) continue;
        for (let j = 0; j < c; j++, e++) { const t = B.et[e] / 65535, r = pts[k + 1]; P2.push(new THREE.Vector3(q.x + (r.x - q.x) * t, Y[k] + (Y[k + 1] - Y[k]) * t + B.ey[e] / 100, q.z + (r.z - q.z) * t)); br2.push(false); fix2.push(true); vi2.push(-1); } }
      pts.length = 0; pts.push(...P2); br.length = 0; br.push(...br2); fix = fix2; vi = vi2;
    }
    this.onSurf(pts, fix); this.made.push(L);
    L.pts = pts; L.bridge = br; L.fix = fix; L.vi = vi; L.len = []; let s = 0; pts.forEach((q, i) => { if (i) s += Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z); L.len.push(s); }); L.total = Math.max(s, 0.01);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const q of pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
    L.cx = (x0 + x1) / 2; L.cz = (z0 + z1) / 2; L.r = Math.hypot(x1 - x0, z1 - z0) / 2 + 10;
    return L;
  }
  // a lane's points onto the baked layout's surface where it's in (#294; not a bridge's deck nor a tunnel's tube, nor a
  // point the lanes' bake gave its height: fix marks those)
  onSurf(pts, fix) { const f = this.surf; if (f) pts.forEach((q, i) => { if (fix?.[i]) return; const y = f(q.x, q.z); if (y === y) q.y = y; }); }
  // the place's baked lanes (#603 step 5, laneBake.js decodeLanes) for this graph, if they're its network's (the caller
  // checks the keys): each lane's first point and first added point.
  // Lanes made already are made again from them (their cars keep their places: the lanes' lengths are along the ground,
  // the same), and so are their turns. -> whether they're used
  useBaked(B) {
    const n = this.lanes.length; if (!B || B.n !== n) return false;
    const po = new Int32Array(n + 1), eo = new Int32Array(n + 1), sg = B.sg; let p = 0, e = 0;
    for (let i = 0; i < n; i++) { const { a, b } = this.lanes[i].piece, s1 = p + b - a - i; for (let s = p - i; s < s1; s++) { const c = sg[s]; if (c !== NONE) e += c; } p += b - a + 1; po[i + 1] = p; eo[i + 1] = e; }
    if (p !== B.P || B.S !== B.P - n || e !== B.E || B.N !== n) return false;
    this.bk = { ...B, po, eo };
    const made = this.made; this.made = [];
    for (const L of made) { L.pts = null; this.ensure(L); }
    for (const L of made) if (L.moves) for (const M of L.moves.values()) if (M.T) { const T = this.turn(M.A, M.B); if (T) for (const k of ['pts', 'bridge', 'fix', 'len', 'total']) M.T[k] = T[k]; }
    return true;
  }
  // a layout chunk's surface arrived (box: x0, z0, x1, z1): the lanes and turns made already within it, onto it
  relevel(b) {
    const inB = (pts) => pts.some((q) => q.x >= b.x0 && q.x < b.x1 && q.z >= b.z0 && q.z < b.z1);
    /* (#469: a lane whose circle (cx, cz, r) is more than TURN_R from the box skipped whole, its turns too (they leave
       from its end): every point of every lane was looked at for each chunk arriving, up to 40 ms of a 4x-throttled frame) */
    const TURN_R = 40, near = (L) => L.cx == null || Math.max(b.x0 - L.cx, 0, L.cx - b.x1) ** 2 + Math.max(b.z0 - L.cz, 0, L.cz - b.z1) ** 2 <= (L.r + TURN_R) ** 2;
    for (const L of this.made) { if (!near(L)) continue; if (inB(L.pts)) this.onSurf(L.pts, L.fix); if (L.moves) for (const M of L.moves.values()) if (M.T && inB(M.T.pts)) this.onSurf(M.T.pts, M.T.fix); }
  }
  // a random lane, by length (where to put a car)
  pick() {
    const t = this.r() * this.totalLen, C = this.cum; let lo = 0, hi = C.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (C[m] < t) lo = m + 1; else hi = m; }
    return this.lanes[lo];
  }
  // a random lane starting between r0 and r1 metres from (x, z) (null if none: a few tries)
  pickNear(x, z, r0, r1) {
    for (let t = 0; t < 12; t++) {
      const a = this.r() * Math.PI * 2, d = r0 + this.r() * (r1 - r0), cx = Math.floor((x + Math.cos(a) * d) / 400), cz = Math.floor((z + Math.sin(a) * d) / 400), c = this.cells.get(cellKey(cx, cz));
      if (c?.length) { const L = c[Math.floor(this.r() * c.length)], { rd, a: i0, b: i1 } = L.piece, p = rd.pts[L.fwd ? i0 : i1], dd = Math.hypot(p.x - x, p.z - z); if (dd > r0 * 0.8 && dd < r1 * 1.2) return L; }
    }
    return null;
  }
  // the lane a car takes at the end of L: one leaving L's end junction, not L reversed unless there is no other
  // (a dead end); weighted to straight on. null: nowhere to go (a one-way road's dead end): the car is put elsewhere.
  next(L) {
    this.ensure(L);
    const out = L.nx || this.out.get(L.to) || [], cand = out.filter((M) => M !== L.rev); /* (nx: a measured lane's own ways on, laneMeasured.js) */
    if (!cand.length) return L.rev || null;
    if (cand.length === 1) return cand[0];
    const e = L.pts, ax = e.at(-1).x - e.at(-2).x, az = e.at(-1).z - e.at(-2).z, al = Math.hypot(ax, az) || 1;
    const w = cand.map((M) => { this.ensure(M); const bx = M.pts[1].x - M.pts[0].x, bz = M.pts[1].z - M.pts[0].z, c = (ax * bx + az * bz) / (al * (Math.hypot(bx, bz) || 1)); return Math.max(0.15, 0.5 + 1.5 * c) * (M.kind === L.kind ? 1.3 : 1) * ((M.nx || this.out.get(M.to) || []).some((X) => X !== M.rev) ? 1 : 0.15); }); // (rarely into a road that only leads to a dead end)
    let t = this.r() * w.reduce((s, x) => s + x, 0);
    for (let i = 0; i < cand.length; i++) { t -= w[i]; if (t <= 0) return cand[i]; }
    return cand[cand.length - 1];
  }
  // the way from lane A onto lane B through A's end junction, made once per pair and kept (cars taking it share it, so
  // they follow each other round the turn): its turn curve T (null where the lanes meet), and its line (poly: from A's
  // stop line through the junction to a few metres into B), which vehicles.js compares with the others' to see whose
  // ways cross in the junction
  move(A, B) {
    let M = (A.moves ??= new Map()).get(B); if (M) return M;
    this.ensure(A); this.ensure(B);
    const T = A.tb?.has(B) ? A.tb.get(B) : this.turn(A, B), a = at(A, A.total - Math.min(10, A.total * 0.5)), b = at(B, Math.min(6, B.total * 0.5)); /* (tb: a measured lane's baked paths across, laneMeasured.js) */
    if (T) { T.from = A; T.node = A.to; }
    const e = A.pts.at(-1), f = B.pts[0], m = T ? T.pts[3] : null;
    M = { A, B, T, node: A.to, poly: [a.x, a.z, e.x, e.z, ...(m ? [m.x, m.z] : []), f.x, f.z, b.x, b.z] }; if (T) T.mv = M;
    A.moves.set(B, M); return M;
  }
  // a short curve from the end of lane A to the start of lane B through the junction (a transient path: the car rides
  // it, then joins B)
  turn(A, B) {
    const p0 = A.pts.at(-1), p2 = B.pts[0], c = A.piece.rd.pts[A.fwd ? A.piece.b : A.piece.a], pts = [];
    if (Math.hypot(p2.x - p0.x, p2.z - p0.z) < 0.6) return null;
    const deck = !!(A.bridge?.at(-1) && B.bridge?.[0]), K = this.bk, nd = K && !A.bridge?.at(-1) && !B.bridge?.[0] && A.fix?.at(-1) && B.fix?.[0] ? K.nd[A.i] : NODE_NONE; /* (a turn on or off a deck: as before) */
    /* (through a junction the lanes' bake gave a height (#603 step 5): the curve with the surface's height at the node in its
       middle, the lanes' ends at theirs; within 3 cm of the junction's surface (prototype, 786 turns)) */
    const cy = nd !== NODE_NONE ? c.y + nd / 100 : NaN, baked = cy === cy;
    for (let k = 0; k <= 6; k++) { const t = k / 6, u = 1 - t; pts.push(new THREE.Vector3(u * u * p0.x + 2 * u * t * c.x + t * t * p2.x, u * u * p0.y + 2 * u * t * (baked ? cy : c.y) + t * t * p2.y, u * u * p0.z + 2 * u * t * c.z + t * t * p2.z)); }
    const br = pts.map(() => deck), fix = baked ? pts.map(() => true) : br; /* (a junction out on a deck (a bridge's, a tunnel's): the turn on it too, not on the ground) */
    this.onSurf(pts, fix);
    const T = { pts, bridge: br, fix, len: [], total: 0, speed: Math.min(A.speed, B.speed) * 0.6, kind: A.kind, list: [], then: B, transient: true };
    let s = 0; pts.forEach((q, i) => { if (i) s += Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z); T.len.push(s); }); T.total = Math.max(s, 0.01);
    T.cx = c.x; T.cz = c.z; T.r = s / 2 + 10;
    return T;
  }
}
