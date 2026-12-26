// Traffic lights (#228): a city's crossroads (four or more legs meeting at a junction node) run signals. The lanes
// coming in are split by heading into two groups (one street, the cross street); the groups take turns: green, amber,
// then all red, each junction's cycle offset from its neighbours'. Cars (vehicles.js) stop at the stop line when their
// group isn't green; the lights are drawn at the junctions near the camera (poles and heads instanced, the lamps'
// colours set every frame). Which junctions, their lanes' groups and the corner each pole stands on: compiled code, of all of them at once (kern/net.h signals);
// corner() and the rest here are its twin, for where there's none. What the road layout moves a pole by is added here (pole()): only the page has it.
import * as THREE from 'three';
import { KIND } from './layout/format.js';
import { crossing } from './netK.js';
import { LightsK } from './moversK.js';

const G = 18, A = 3, R = 2, CYCLE = 2 * (G + A + R); // seconds: green, amber, all red (per group)

// The pole's place at a junction (node point c, the lanes in and out of it): on a corner's pavement, KERB metres past
// the kerbs of the two roads either side of it (the corner of two neighbouring legs, 30-170 degrees apart), clear of
// the carriageway of every road piece near (pieces: this junction's and its neighbours' within 35 m, e.g. a divided
// avenue's other half); the nearest such corner. null if there is none.
const KERB = 1.2, KIND_TARMAC = KIND.tarmac, KIND_KERB = KIND.kerb;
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

// (a signal's junction, its heads made when it's first near the camera)
class Node { constructor(M, q, make) { this.c = M.c[q * 2] === M.c[q * 2] ? [M.c[q * 2], M.c[q * 2 + 1]] : null; this.key = M.key[q]; this.x = M.p[q * 4]; this.y = M.p[q * 4 + 1]; this.z = M.p[q * 4 + 2]; this.off = M.p[q * 4 + 3]; this._q = q; this._make = make; } get heads() { return (this._heads ??= this._make(this._q)); } }
export class Signals {
  constructor(graph, { city = false, layout = null, fresh = false } = {}) {
    this.fresh = fresh; /* (the place has new roads: their signals are in their squares, kern/movers.h) */
    this.lay = layout; // (the baked road layout, #294: where it's in, a pole stands KERB past its kerb, on its surface)
    this.nodes = new Map(); // node key -> { key, x, y, z, off, heads: [{ yaw, group }], px, pz (the pole, once placed) }
    if (!city) { graph?.K?.done(); return; }
    /* (from the graph's columns, roadLanes.js: a node's lanes are made into objects only when its pole is placed or a car asks) */
    const g = (this.graph = graph), into = (this.into = graph.into), out = g.out, seen = new Uint8Array(g.slots), LEG = [0, 0, 0];
    const yawOf = (i) => { const { road, a, b, fwd } = g.col, { start, x: X, z: Z } = g.C, s = start[road[i]], f = fwd[i], p = s + (f ? b[i] : a[i]), q = s + (f ? Math.max(a[i], b[i] - 1) : Math.min(b[i], a[i] + 1)); return Math.atan2(X[p] - X[q], Z[p] - Z[q]); };
    const M = g.K?.signals(); /* (compiled: kern/net.h signals, the same as below; its columns are read afresh after: the module's memory may have grown) */
    if (M) { this.group = M.group; const make = (q) => { const s = into.start[g.slot(M.key[q])]; return Array.from(M.g.subarray(M.at[q], M.at[q + 1]), (group, i) => ({ yaw: yawOf(into.at[s + i]), group })); }; for (let q = 0; q < M.n; q++) this.nodes.set(M.key[q], new Node(M, q, make)); return; }
    const { road, a, b, fwd, piece, to } = g.col, { start, x: X, y: Y, z: Z } = g.C; this.group = new Int8Array(g.n).fill(-1); /* (a lane's group at the signal it arrives at; -1: none there) */
    for (let l = 0; l < g.n; l++) {
      const key = to[l], s = g.slot(key); if (!(key >= 0) || seen[s]) continue; seen[s] = 1; // (a junction's node, not a dead end: laneGraph.js)
      const i0 = into.start[s], i1 = into.start[s + 1];
      let n = 0, four = false; for (const T of [into, out]) for (let i = T.start[s]; i < T.start[s + 1] && !four; i++) { const p = piece[T.at[i]]; let k = 0; while (k < n && LEG[k] !== p) k++; if (k === n) { if (n === 3) four = true; else LEG[n++] = p; } }
      if (!four) continue; // (a crossroads: the lanes there of four pieces of road or more, one-way or two-way)
      const y0 = yawOf(into.at[i0]);
      const groups = [0, 0], heads = []; for (let i = i0; i < i1; i++) { const yaw = yawOf(into.at[i]), group = crossing(yaw, y0); heads.push({ yaw, group }); groups[group]++; }
      if (!groups[0] || !groups[1]) continue; // (a fork, not a crossroads)
      for (let i = i0; i < i1; i++) this.group[into.at[i]] = heads[i - i0].group;
      const e = into.at[i0], p = start[road[e]] + (fwd[e] ? b[e] : a[e]), h = ((String(key).length + 1) * 7.13 + key * 0.6180339) % 1; // (as from its old key, 'n' + id)
      this.nodes.set(key, { key, x: X[p], y: Y[p], z: Z[p], off: h * CYCLE, heads });
    }
  }
  // 'g' | 'a' | 'r' for lane L arriving at its junction at time t (null: no signal there)
  state(L, t) {
    const n = this.nodes.get(L.to); if (!n) return null;
    const g = this.group[L.i]; if (!(g >= 0)) return null;
    const c = (t + n.off + (g ? G + A + R : 0)) % CYCLE;
    return c < G ? 'g' : c < G + A ? 'a' : 'r';
  }
  // where junction n's pole stands (its corner, onto the layout's kerb: the first time it's near the camera: x, z)
  pole(n) {
    if (n.px === undefined) {
      const p = n, c = n.c !== undefined ? n.c : corner(p, [...(this.into.get(n.key) || []), ...(this.graph.out.get(n.key) || [])], n.key, nearby(this.graph, this.into, n.key, p)), y0 = n.heads[0].yaw;
      n.px = c ? c[0] : p.x - Math.sin(y0 + 0.8) * 9; n.pz = c ? c[1] : p.z - Math.cos(y0 + 0.8) * 9; // (no corner at all: as before, 9 m out)
      n.py = n.y; const L = this.lay;
      if (L?.on) { // (a baked layout chunk: out from the junction's middle through the corner to the layout's kerb (its tarmac and kerb's end), KERB past it; on its surface)
        const dx = n.px - p.x, dz = n.pz - p.z, l = Math.hypot(dx, dz);
        if (l > 0.5 && L.kindAt(p.x, p.z) >= 0) { const ux = dx / l, uz = dz / l, road = (k) => k === KIND_TARMAC || k === KIND_KERB; let e = -1, was = false;
          for (let s = 0; s < l + 12; s += 0.1) { const k = L.kindAt(p.x + ux * s, p.z + uz * s); if (k < 0) break; if (road(k)) was = true; else if (was) { e = s; break; } }
          if (e > 0 && Math.abs(e + KERB - l) > 0.5) { n.px = p.x + ux * (e + KERB); n.pz = p.z + uz * (e + KERB); } }
        const y = L.placeY(n.px, n.pz); if (y === y) n.py = y;
      }
    }
    return n;
  }
  // a layout chunk's surface arrived (box): the poles in it placed again (on the next update)
  relayout(b) { this.K?.again(b.x0 - 40, b.z0 - 40, b.x1 + 40, b.z1 + 40); }
  // what the lights look like (parts: poles, an arm and a head over each way in, three lamps a head), and which are near the camera (kern/movers.h Lights)
  build() {
    if (!this.nodes.size && !this.fresh) return; const list = [...this.nodes.values()]; this.K = new LightsK(list, (k) => { const n = list[k]; n.px = undefined; return this.pole(n); });
    const pole = new THREE.CylinderGeometry(0.09, 0.11, 5.2, 6).translate(0, 2.6, 0);
    const arm = new THREE.BoxGeometry(0.08, 0.08, 3.2).translate(0, 5.0, 1.6);
    const head = new THREE.BoxGeometry(0.34, 1.0, 0.28).translate(0, 4.4, 3.0);
    const metal = new THREE.MeshStandardMaterial({ color: 0x2f3a34, roughness: 0.6, metalness: 0.4 });
    const lamp = new THREE.CircleGeometry(0.11, 10).translate(0, 0, 0.145);
    this.parts = [[pole, metal], [arm, metal], [head, new THREE.MeshStandardMaterial({ color: 0x1a1a14, roughness: 0.5 })], [lamp, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), true]].map(([geometry, material, lit = false]) => ({ geometry, material, lit }));
  }
  update(cam, t, clock) { if (cam) this.K?.update(cam.x, cam.z, t, clock); } /* (clock: the new roads', trafficK.js clockOf) */
  dispose() { this.K?.end(); this.K = null; }
}
