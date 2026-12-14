// Traffic on the measured lanes (#638 stage 7 prototype): in the chunks whose roads were rebuilt from measurements, the
// cars drive the centres of the painted travel lanes. The lanes are baked (tools/proto/stage7: lanepaths.py lays them on
// stage 4's placed lanes, lanes7bake.mjs gives them their surface's heights) into assets/real/<id>/lanes7.bin.gz; here
// they replace today's lanes there (laneGraph.js: one a road piece and direction, rd.width / 4 right of the line).
//
// A measured lane runs from a node to a node: a junction's (it starts at the junction area's exit and ends at the arm's
// painted stop bar: `stop`), a dead end's, or one of its own where the lane count changes (a merge: cars give way there,
// 3 pieces; a lane leaving another: 2). It carries the ways on from its end (`nx`: the lanes it may take, lane by lane)
// and the path across the junction to each (`tb`: null where the two meet), all baked, so nothing is worked out when a
// car first uses one. At the measured set's edge the lanes merge and ease onto today's path before it, so a car goes
// on to today's lanes outside without a step. Every point's height is final (fix): no surface lookups for them.
//
// lanes7.bin.gz, little-endian: uint32 header length, JSON header { v, key (the network's: World.netKey), n (today's
// lanes: LaneGraph.lanes before), sf (the surface files the heights came from, by chunk), N, P, X, T, R, S }, padded to
// 4; then, each padded to 4 bytes:
//   from, to, b0, b1 int32 x N   per lane: its nodes, and today's lanes it replaces first and last (speed, kind,
//                                signal group; b1's piece and end: LaneGraph.turn from it)
//   stop uint8 x N               1: it ends at a painted stop bar (cars stop there)
//   pn uint32 x N, xn uint8 x N  its points, its ways on
//   px, py, pz float32 x P       the points, lane after lane
//   lto int32 x X                per way on: the lane (>= 0 a measured one, else -(today's lane + 1))
//   tn uint16 x X                its path's points (0: none, the lanes meet)
//   tx, ty, tz float32 x T
//   ret int32 x R                today's lanes replaced (kept for the cars on them, never chosen again)
//   nk int32 x S, nd uint8 x S   the lanes' own nodes and their road pieces (3: a merge)
import * as THREE from 'three';

export const MEASURED_V = 1;
const pad4 = (n) => (4 - (n % 4)) % 4;
const SPEC = (H) => [['from', Int32Array, H.N], ['to', Int32Array, H.N], ['b0', Int32Array, H.N], ['b1', Int32Array, H.N], ['stop', Uint8Array, H.N], ['pn', Uint32Array, H.N], ['xn', Uint8Array, H.N],
  ['px', Float32Array, H.P], ['py', Float32Array, H.P], ['pz', Float32Array, H.P], ['lto', Int32Array, H.X], ['tn', Uint16Array, H.X], ['tx', Float32Array, H.T], ['ty', Float32Array, H.T], ['tz', Float32Array, H.T],
  ['ret', Int32Array, H.R], ['nk', Int32Array, H.S], ['nd', Uint8Array, H.S]];

// { key, n, sf, lanes: [{ from, to, b0, b1, stop, pts [[x, y, z]], nx [{ to, turn [[x, y, z]] | null }] }], retired, nodes [[key, pieces]] } -> Uint8Array
export function encodeMeasured(o) {
  const L = o.lanes, N = L.length, P = L.reduce((s, l) => s + l.pts.length, 0), X = L.reduce((s, l) => s + l.nx.length, 0), T = L.reduce((s, l) => s + l.nx.reduce((u, k) => u + (k.turn ? k.turn.length : 0), 0), 0);
  const H = { v: MEASURED_V, key: o.key, n: o.n, sf: o.sf, N, P, X, T, R: o.retired.length, S: o.nodes.length }, A = {};
  for (const [name, Ty, k] of SPEC(H)) A[name] = new Ty(k);
  let p = 0, x = 0, t = 0;
  L.forEach((l, i) => { A.from[i] = l.from; A.to[i] = l.to; A.b0[i] = l.b0; A.b1[i] = l.b1; A.stop[i] = l.stop ? 1 : 0; A.pn[i] = l.pts.length; A.xn[i] = l.nx.length;
    for (const [px, py, pz] of l.pts) { A.px[p] = px; A.py[p] = py; A.pz[p] = pz; p++; }
    for (const k of l.nx) { A.lto[x] = k.to; A.tn[x] = k.turn ? k.turn.length : 0; x++; if (k.turn) for (const [qx, qy, qz] of k.turn) { A.tx[t] = qx; A.ty[t] = qy; A.tz[t] = qz; t++; } } });
  o.retired.forEach((r, i) => { A.ret[i] = r; }); o.nodes.forEach(([k, d], i) => { A.nk[i] = k; A.nd[i] = d; });
  const hdr = new TextEncoder().encode(JSON.stringify(H)), hl = hdr.length + pad4(hdr.length + 4); let total = 4 + hl;
  for (const [name] of SPEC(H)) total += A[name].byteLength + pad4(A[name].byteLength);
  const out = new Uint8Array(total); new DataView(out.buffer).setUint32(0, hl, true); out.set(hdr, 4); out.fill(32, 4 + hdr.length, 4 + hl);
  let at = 4 + hl; for (const [name] of SPEC(H)) { out.set(new Uint8Array(A[name].buffer), at); at += A[name].byteLength + pad4(A[name].byteLength); }
  return out;
}
export function measuredHeader(u8) { const hl = new DataView(u8.buffer, u8.byteOffset).getUint32(0, true); return JSON.parse(new TextDecoder().decode(u8.subarray(4, 4 + hl)).trim()); }
export function decodeMeasured(u8) {
  const hl = new DataView(u8.buffer, u8.byteOffset).getUint32(0, true), H = measuredHeader(u8), o = { ...H }; let at = u8.byteOffset + 4 + hl;
  if (H.v !== MEASURED_V) throw new Error(`measured lanes v${H.v}, want ${MEASURED_V}`);
  for (const [name, T, k] of SPEC(H)) { o[name] = new T(u8.buffer.slice(at, at + k * T.BYTES_PER_ELEMENT)); at += k * T.BYTES_PER_ELEMENT + pad4(k * T.BYTES_PER_ELEMENT); }
  return o;
}

const cellKey = (i, j) => (i + 32768) * 65536 + (j + 32768); // (laneGraph.js's 400 m cells)
// a path's lengths and bounding circle (laneGraph.js ensure's)
function measure(L) {
  const P = L.pts; L.len = []; let s = 0; P.forEach((q, i) => { if (i) s += Math.hypot(q.x - P[i - 1].x, q.z - P[i - 1].z); L.len.push(s); }); L.total = Math.max(s, 0.01);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const q of P) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
  L.cx = (x0 + x1) / 2; L.cz = (z0 + z1) / 2; L.r = Math.hypot(x1 - x0, z1 - z0) / 2 + 10;
}
// the measured lanes (decodeMeasured) into graph G (a LaneGraph of the network they were baked on, before any): today's
// lanes they replace taken out of the choices (their cars drive on to their ends), theirs added. -> the new lanes, or
// null (not this graph's)
export function applyMeasured(G, M) {
  if (G.measured || !M || M.n !== G.lanes.length) return null;
  const old = G.lanes, n0 = old.length, gone = new Set(); for (const r of M.ret) { const L = old[r]; if (L) { L.gone = true; gone.add(L); } }
  const nu = []; let p = 0;
  for (let i = 0; i < M.N; i++) {
    const b0 = old[M.b0[i]], b1 = old[M.b1[i]], k = M.pn[i], pts = [];
    for (let j = 0; j < k; j++, p++) pts.push(new THREE.Vector3(M.px[p], M.py[p], M.pz[p]));
    const L = { i: n0 + i, piece: b1.piece, fwd: b1.fwd, piece0: b0.piece, fwd0: b0.fwd, from: M.from[i], to: M.to[i], speed: Math.min(b0.speed, b1.speed), kind: b1.kind, base: b1, base0: b0, measured: true,
      pts, bridge: pts.map(() => false), fix: pts.map(() => true), vi: pts.map(() => -1), list: [], rev: null, nx: null, tb: null };
    measure(L); if (M.stop[i]) L.stop = L.total; /* (the stop bar at its end: vehicles.js's stop line) */
    nu.push(L);
  }
  // (their ways on, and the paths across)
  let x = 0, t = 0;
  for (let i = 0; i < M.N; i++) {
    const A = nu[i], m = M.xn[i]; if (!m) continue; A.nx = []; A.tb = new Map();
    for (let j = 0; j < m; j++, x++) {
      const to = M.lto[x], B = to >= 0 ? nu[to] : old[-to - 1], c = M.tn[x];
      if (!B) { t += c; continue; }
      A.nx.push(B);
      if (!c) { A.tb.set(B, null); continue; }
      const pts = []; for (let q = 0; q < c; q++, t++) pts.push(new THREE.Vector3(M.tx[t], M.ty[t], M.tz[t]));
      const T = { pts, bridge: pts.map(() => false), fix: pts.map(() => true), speed: Math.min(A.speed, B.speed) * 0.6, kind: A.kind, list: [], then: B, transient: true, from: A, node: A.to };
      measure(T); A.tb.set(B, T);
    }
    if (!A.nx.length) A.nx = A.tb = null; /* (none left: the node's ways out, LaneGraph.next) */
  }
  // (the graph: their own nodes, the ways out of every node, the cells and lengths that pick lanes for new cars)
  for (let i = 0; i < M.S; i++) G.deg.set(M.nk[i], M.nd[i]);
  for (const [k, o] of G.out) if (o.some((L) => L.gone)) G.out.set(k, o.filter((L) => !L.gone));
  for (const L of nu) { let o = G.out.get(L.from); if (!o) G.out.set(L.from, (o = [])); o.push(L); }
  for (const L of old) if (L.moves) for (const B of L.moves.keys()) if (B.gone) L.moves.delete(B);
  G.lanes = old.concat(nu);
  G.cells = new Map(); for (const L of G.lanes) { if (L.gone) continue; const p0 = L.measured ? L.pts[0] : L.piece.rd.pts[L.fwd ? L.piece.a : L.piece.b], k = cellKey(Math.floor(p0.x / 400), Math.floor(p0.z / 400)); let c = G.cells.get(k); if (!c) G.cells.set(k, (c = [])); c.push(L); }
  G.cum = new Float64Array(G.lanes.length); let acc = 0; G.lanes.forEach((L, i) => { if (!L.gone) acc += L.total; G.cum[i] = acc; }); G.totalLen = acc;
  G.measured = nu;
  return nu;
}
