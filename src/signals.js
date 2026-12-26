// Traffic lights (#228): a city's crossroads (four or more legs meeting at a junction node) run signals. The lanes
// coming in are split by heading into two groups (one street, the cross street); the groups take turns: green, amber,
// then all red, each junction's cycle offset from its neighbours'. Cars stop at the stop line when their group isn't green (kern/traffic.h); the lights are drawn at the junctions near the
// camera, their poles put up and their lamps lit by kern/movers.h Lights. Which junctions, their lanes' groups and headings and the corner each pole stands on: compiled code, of all of them
// at once (kern/net.h signals); signalsOf's own, and corner(), are its twin, for a network that wasn't opened by it.
import * as THREE from 'three';
import { crossing } from './netK.js';
import { noWorld } from './worldK.js';
import { putIn } from './kernMod.js';

const CYCLE = 2 * (18 + 3 + 2); // seconds: green, amber, all red (per group: kern/movers.h)

// The pole's place at a junction (node point c, the lanes in and out of it): on a corner's pavement, KERB metres past
// the kerbs of the two roads either side of it (the corner of two neighbouring legs, 30-170 degrees apart), clear of
// the carriageway of every road piece near (pieces: this junction's and its neighbours' within 35 m, e.g. a divided
// avenue's other half); the nearest such corner. null if there is none.
const KERB = 1.2;
function nearby(graph, into, key, c) {
  const pieces = new Set(), seen = new Set([key]); let front = [key];
  for (let d = 0; d < 2 && front.length; d++) {
    const next = [];
    for (const k of front) for (const L of [...(into.get(k) || []), ...(graph.out.get(k) || [])]) {
      pieces.add(L.piece);
      const o = L.to === k ? L.from : L.to; if (seen.has(o)) continue; seen.add(o);
      const { rd, a, b } = L.piece, q = rd.pts[(L.to === k) === L.fwd ? a : b]; // (the other end)
      if (Math.hypot(q.x - c.x, q.z - c.z) < 35) next.push(o);
    }
    front = next;
  }
  return pieces;
}
function corner(c, lanes, key, pieces) {
  const legs = [], seen = new Set();
  for (const L of lanes) {
    const { rd, a, b } = L.piece; if (seen.has(L.piece)) continue; seen.add(L.piece);
    const P = rd.pts, atA = (L.to === key) !== L.fwd, i0 = atA ? a : b, st = atA ? 1 : -1; // (the piece's end at this node, and the way along it away from the node)
    let i = i0; while (i + st >= a && i + st <= b && Math.hypot(P[i].x - c.x, P[i].z - c.z) < 6) i += st;
    const dx = P[i].x - c.x, dz = P[i].z - c.z, l = Math.hypot(dx, dz); if (l < 0.5) continue;
    legs.push({ ux: dx / l, uz: dz / l, hw: rd.width / 2, ang: Math.atan2(dz, dx) });
  }
  if (legs.length < 2) return null;
  legs.sort((p, q) => p.ang - q.ang);
  const room = (x, z) => { // (how far outside every piece's carriageway: negative, on one)
    let r = Infinity;
    for (const { rd, a, b } of pieces) for (let i = a; i < b; i++) {
      const p = rd.pts[i], q = rd.pts[i + 1], ex = q.x - p.x, ez = q.z - p.z, l = ex * ex + ez * ez, t = l ? Math.max(0, Math.min(1, ((x - p.x) * ex + (z - p.z) * ez) / l)) : 0;
      r = Math.min(r, Math.hypot(p.x + ex * t - x, p.z + ez * t - z) - rd.width / 2);
    }
    return r;
  };
  let best = null, bd = Infinity, most = null, mr = -Infinity; // (the nearest clear corner; failing that, the clearest)
  for (let k = 0; k < legs.length; k++) {
    const A = legs[k], B = legs[(k + 1) % legs.length]; let gap = B.ang - A.ang; if (gap <= 0) gap += Math.PI * 2;
    if (gap < 0.52 || gap > 2.97) continue;
    // A's kerb on B's side, B's on A's: c + nA (hwA + KERB) + t uA = c + nB (hwB + KERB) + s uB
    const ax = -A.uz * (A.hw + KERB), az = A.ux * (A.hw + KERB), bx = B.uz * (B.hw + KERB), bz = -B.ux * (B.hw + KERB);
    const den = A.ux * -B.uz - A.uz * -B.ux; if (Math.abs(den) < 1e-6) continue;
    const rx = bx - ax, rz = bz - az, t = (rx * -B.uz - rz * -B.ux) / den;
    const x = c.x + ax + A.ux * t, z = c.z + az + A.uz * t, d = Math.hypot(x - c.x, z - c.z);
    if (t <= 0 || d > 40) continue;
    const r = room(x, z);
    if (r > KERB * 0.6 && d < bd) { best = [x, z]; bd = d; }
    if (r > mr) { most = [x, z]; mr = r; }
  }
  return best || most;
}


// the signals of a network's lanes (roadLanes.js), L: { n, group: each lane's at the signal it arrives at (-1: none there), key: their nodes, p: x, y, z and the place in the cycle, 4 each,
// at: where each one's ways in start in g (their groups) and yaw (their headings), c: x, z of the corner its pole stands on (NaN: none) }
export function signalsOf(L) {
  const M = L.K?.signals(); if (M) return M;
  const { road, a, b, fwd, piece, from, to } = L.col, { start, x: X, y: Y, z: Z } = L.C, [is, il] = L.into, [os, ol] = L.out, slot = (k) => (k >= 0 ? k : L.top - k), seen = new Uint8Array(L.slots), LEG = [0, 0, 0];
  const yawOf = (i) => { const s = start[road[i]], f = fwd[i], p = s + (f ? b[i] : a[i]), q = s + (f ? Math.max(a[i], b[i] - 1) : Math.min(b[i], a[i] + 1)); return Math.atan2(X[p] - X[q], Z[p] - Z[q]); };
  /* (the lanes as corner() reads them) */
  const pieces = new Map(), lane = (i) => { let P = pieces.get(piece[i]); if (!P) pieces.set(piece[i], (P = { rd: L.roads[road[i]], a: a[i], b: b[i] })); return { piece: P, fwd: !!fwd[i], from: from[i], to: to[i] }; }, table = (S, A) => ({ get: (k) => Array.from(A.subarray(S[slot(k)], S[slot(k) + 1]), lane) }), into = table(is, il), out = table(os, ol);
  const group = new Int8Array(L.n).fill(-1), key = [], P = [], at = [0], g = [], yaw = [], C = [];
  for (let l = 0; l < L.n; l++) {
    const k = to[l], s = slot(k); if (!(k >= 0) || seen[s]) continue; seen[s] = 1; // (a junction's node, not a dead end: laneGraph.js)
    let n = 0, four = false; for (const [S, A] of [[is, il], [os, ol]]) for (let i = S[s]; i < S[s + 1] && !four; i++) { const p = piece[A[i]]; let q = 0; while (q < n && LEG[q] !== p) q++; if (q === n) { if (n === 3) four = true; else LEG[n++] = p; } }
    if (!four) continue; // (a crossroads: the lanes there of four pieces of road or more, one-way or two-way)
    const i0 = is[s], i1 = is[s + 1], ys = Array.from(il.subarray(i0, i1), yawOf), gs = ys.map((y) => crossing(y, ys[0])); if (!gs.includes(0) || !gs.includes(1)) continue; // (a fork, not a crossroads)
    gs.forEach((q, i) => { group[il[i0 + i]] = q; }); g.push(...gs); yaw.push(...ys); at.push(g.length); key.push(k);
    const e = il[i0], p = start[road[e]] + (fwd[e] ? b[e] : a[e]), c = { x: X[p], y: Y[p], z: Z[p] }; P.push(c.x, c.y, c.z, (((String(k).length + 1) * 7.13 + k * 0.6180339) % 1) * CYCLE); // (as from its old key, 'n' + id)
    C.push(...(corner(c, [...into.get(k), ...out.get(k)], k, nearby({ out }, into, k, c)) || [NaN, NaN]));
  }
  return { n: key.length, group, key: Int32Array.from(key), p: Float64Array.from(P), at: Int32Array.from(at), g: Uint8Array.from(g), yaw: Float64Array.from(yaw), c: Float64Array.from(C) };
}
export class Signals {
  // M: signalsOf's (null: not a city); laid: the place has a baked layout; fresh: it has new roads, whose signals are in their squares (kern/movers.h)
  constructor(M, { laid = false, fresh = false } = {}) {
    this.n = M?.n || 0; if (!this.n && !fresh) return; const E = (this.E = noWorld().E), at = M ? [M.p, M.c, M.at, Float32Array.from(M.yaw), M.g].map((A) => putIn(E, A)) : [0, 0, putIn(E, new Int32Array(1)), 0, 0]; this.p = E.sgNew(this.n, ...at, laid ? 1 : 0) >>> 0; this.K = this; /* (p: the module's; K: what draws them reads that, gfx/layers/traffic.js) */
    // what the lights look like: poles, an arm and a head over each way in, three lamps a head
    const pole = new THREE.CylinderGeometry(0.09, 0.11, 5.2, 6).translate(0, 2.6, 0);
    const arm = new THREE.BoxGeometry(0.08, 0.08, 3.2).translate(0, 5.0, 1.6);
    const head = new THREE.BoxGeometry(0.34, 1.0, 0.28).translate(0, 4.4, 3.0);
    const metal = new THREE.MeshStandardMaterial({ color: 0x2f3a34, roughness: 0.6, metalness: 0.4 });
    const lamp = new THREE.CircleGeometry(0.11, 10).translate(0, 0, 0.145);
    this.parts = [[pole, metal], [arm, metal], [head, new THREE.MeshStandardMaterial({ color: 0x1a1a14, roughness: 0.5 })], [lamp, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), true]].map(([geometry, material, lit = false]) => ({ geometry, material, lit }));
  }
  dispose() { if (this.p) this.E.sgEnd(this.p); this.p = 0; this.K = null; }
}
