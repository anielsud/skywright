// People's side of their compiled code (kern/people.h, in the World's own module: worldK.js): the crowd on a city's
// pavements (CrowdK), whoever is on foot (stepFoot, exitFrom, reachOf) and a body knocked over (DollK).
import * as THREE from 'three';
import { WorldK, noWorld, ASK, SURF } from './worldK.js';
import { into } from './flightK.js';
import { tableOf } from './kernMod.js';

const put = (E, A) => { const p = E.aalloc(A.byteLength) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; };
const doubles = (E, p, n) => new Float64Array(E.memory.buffer, p, n);

// ---- the parked vehicle as boxes in its own frame, its live parts' hull points and whole tyres: [x, q, how many, low and high corners]
export function partBoxes(ac) {
  const key = ac.parts.reduce((n, p) => n + (p.alive ? 1 : 0), 0); if (ac._boxes?.key === key) return ac._boxes;
  const list = [], B = ac.boxes(); ac.parts.forEach((p, k) => { const o = k * 6; if (p.alive && Number.isFinite(B[o])) list.push({ lo: new THREE.Vector3().fromArray(B, o), hi: new THREE.Vector3().fromArray(B, o + 3), cat: p.d.cat, centre: p.center }); });
  const block = new Float64Array(8 + list.length * 6); block[7] = list.length; list.forEach((q, k) => block.set([q.lo.x, q.lo.y, q.lo.z, q.hi.x, q.hi.y, q.hi.z], 8 + k * 6)); return (ac._boxes = { key, list, block });
}
const bodyIn = (E, ac) => { if (!ac) return 0; const { block } = partBoxes(ac), { x, q } = ac; block[0] = x.x; block[1] = x.y; block[2] = x.z; block[3] = q.x; block[4] = q.y; block[5] = q.z; block[6] = q.w; return put(E, block); };
// what is solid within r of (x, z): the walls' boxes (a building's, a tunnel's) and, on foot, the trees' trunks
const SOLID = 9, _w = [], _t = [], _k = [];
function solids(E, env, world, x, z, r, { tunnels = true, trees = true } = {}) {
  const W = env.walls ? env.walls(x, z, r, _w) : [], T = tunnels && env.tunnelWalls ? env.tunnelWalls(x, z, r, _t) : [], K = trees && world?.flora?.trunks ? world.flora.trunks(x, z, r, _k) : [], all = (ASK.walls = [...W, ...T]); if (trees) world?.squares?.posts(x, z, r, K);
  const S = new Float64Array(all.length * SOLID); all.forEach((B, k) => S.set([B.x, B.z, B.ux, B.uz, B.hl, B.hw, B.y0, B.y1, B.e && env.wallPass ? 1 : 0], k * SOLID)); return [put(E, S), all.length, put(E, Float64Array.from(K.flat())), K.length];
}
// f with env's ground and walls in reach of the module
function asking(env, f) { const K = into(env, false), E = K.E; E.areset(); try { return f(E, K); } finally { ASK.env = ASK.walls = null; } }

// The ground under feet at (x, z) from a little above y: { h, n, type } (water is type 'water' at its surface)
export const groundBelow = (env, x, z, y) => asking(env, (E, K) => { E.wkBelow(x, z, y); const r = answer(E); return { h: r[0], n: new THREE.Vector3(r[1], r[2], r[3]), type: SURF[r[4]] }; });
const answer = (E) => doubles(E, E.answer() >>> 0, 8);
const RUN = 1, JUMP = 2, FOOT = 16; // (Foot: x, v, heading, on the ground, air, blocked, shoved, the ground's height, normal and type)
// the walker's frame (walker.js Walker), in steps of 1/60 s
export function stepFoot(w, dt, input, env, world) {
  asking(env, (E, K) => {
    const { x, v } = w, C = world?.crowd?.on ? world.crowd.K(K) : null, F = put(E, Float64Array.of(x.x, x.y, x.z, v.x, v.y, v.z, w.heading, w.onGround ? 1 : 0, w.air, w.blocked, w.shoved, 0, 0, 0, 0, 0)), S = solids(E, env, world, x.x, x.z, 1.3 + 7 * dt), B = bodyIn(E, w.vehicle);
    E.wkStep(F, dt, input?.mx || 0, input?.mz || 0, (input?.run ? RUN : 0) | (input?.jump ? JUMP : 0), ...S, B, C ? C.p : 0, C ? world.crowd.t : 0); const r = doubles(E, F, FOOT);
    x.set(r[0], r[1], r[2]); v.set(r[3], r[4], r[5]); w.heading = r[6]; w.onGround = r[7] !== 0; w.air = r[8]; w.blocked = r[9]; w.shoved = r[10]; w.ground = { h: r[11], n: new THREE.Vector3(r[12], r[13], r[14]), type: SURF[r[15]] };
  });
}
// the camera behind whoever is on foot (cameras.h walk; rig: Eye): nothing between it and them, a wall within r or the vehicle
export function walked(rig, w, env, world, ac, r) { asking(env, (E) => { const [S, n] = solids(E, env, world, w.x.x, w.x.z, r, { tunnels: false, trees: false }); E.rigWalk(rig, w.x.x, w.x.y, w.x.z, w.heading, w.speed, S, n, bodyIn(E, ac)); }); }
// how far feet at f are from the vehicle (its nearest part, at body height)
export function reachOf(ac, f) { const E = noWorld().E; E.areset(); return E.wkReach(bodyIn(E, ac), f.x, f.y, f.z); }
// where to get out of the vehicle: { x, y, z, heading } (feet on the ground), or null if there's nowhere clear
export function exitFrom(ac, env, world) {
  const { list } = partBoxes(ac); if (!list.length) return null; const from = ['cockpit', 'car', 'fuselage'].map((c) => list.find((b) => b.cat === c)).find(Boolean) || list[0];
  const s = ac.worldPoint(from.centre), span = Math.max(...list.map((b) => Math.max(b.lo.length(), b.hi.length())));
  return asking(env, (E) => { const S = solids(E, env, world, s.x, s.z, span + 3.5); if (!E.wkExit(bodyIn(E, ac), s.x, s.y, s.z, ...S)) return null; const r = answer(E); return { x: r[0], y: r[1], z: r[2], heading: r[3] }; });
}

// ---- a body knocked over (ragdoll.js): it stays in the module it fell in
const NB = 18, _m = new THREE.Matrix4();
const poseIn = (E, who) => put(E, who.bones.slice()); // (crew.js Crew)
export class DollK {
  constructor(who, hit, env) {
    this.who = who; const K = env?.world ? WorldK.of(env.world) : noWorld(); this.E = K.E; /* (no areset: the traffic may be asking, its own numbers in there) */
    this.p = this.E.dlNew(this.joints(this.E.aalloc(17 * 24) >>> 0), hit.v.x, hit.v.y, hit.v.z, hit.y ?? NaN, hit.hop ?? 2.5) >>> 0; this.read();
  }
  // the figure's joints as it is posed now, in the world
  joints(to) { const { E, who } = this; who.root.updateWorldMatrix(true, false); const p = poseIn(E, who); E.dlJoints(p, p + NB * 24, put(E, Float64Array.from(who.root.matrixWorld.elements)), ...who.legs, to); return to; }
  read() { const d = this.at(), a = (this.pelvis ||= new THREE.Vector3()); a.set(d[0], d[1], d[2]); this.state = ['fly', 'lie', 'rise', 'done'][this.E.dlState(this.p)]; }
  at() { return doubles(this.E, this.E.dlPose(this.p, -1) >>> 0, 51); }
  // a frame -> 1: its bones moved; 2: it gets up now; 3: it stands
  step(dt, env, world, ac) {
    return asking(env, (E) => { if (E !== this.E) return 0; let S = [0, 0]; if (this.state === 'fly') { E.dlSpan(this.p, dt); const r = answer(E), x = r[0], z = r[1], R = r[2]; S = solids(E, env, world, x, z, R, { tunnels: false, trees: false }); } const q = E.dlStep(this.p, dt, S[0], S[1], bodyIn(E, ac && !ac.dead ? ac : null)); this.read(); return q; });
  }
  rise(turn, env) { return asking(env, (E) => { E.dlRise(this.p, turn); this.read(); return Array.from(answer(E).subarray(0, 4)); }); }
  // the figure's pose now, kept: 1 crouched, 2 standing
  pose(k) { this.E.areset(); this.joints(this.E.dlPose(this.p, k) >>> 0); }
  // the bones from the joints, into the figure
  bones() {
    const { E, who } = this; E.areset(); who.root.updateWorldMatrix(true, false); const M = put(E, Float64Array.from(_m.copy(who.root.matrixWorld).invert().elements)), p = poseIn(E, who); E.dlBones(this.p, M, p, p + NB * 24); who.bones.set(doubles(E, p, NB * 7).slice()); who.moved();
  }
  stretch() { this.E.dlStretch(this.p); const r = answer(this.E); return { share: r[0], m: r[1] }; }
  free() { if (this.p) this.E.hfree(this.p); this.p = 0; }
}

// ---- the crowd: o: { looks: [Looks], hot, ped: [[x, z, r, v]], cloth: [4 lists of colours], walkable, footway }
const RP = { ped: 1, deck: 2, skip: 4, road: 8 }, ROADS = new Set(['highway', 'main', 'street', 'service']), MET = 13;
export class CrowdK {
  constructor(K, o) { const E = (this.E = K.E); this.of = K; E.areset(); this.p = E.crNew(put(E, Float64Array.from([o.looks, o.hot, o.ped, ...o.cloth].flat(2))), put(E, Int32Array.of(o.hot.length, o.ped.length, ...o.cloth.map((c) => c.length), o.walkable, o.footway))) >>> 0; this.fp = E.crFurn(this.p) >>> 0; }
  add(L) { return this.E.crAdd(this.p, L.x0, L.z0, L.size); }
  drop(k) { this.E.crDrop(this.p, k); }
  roads(all = false) { this.E.crRoads(this.p, all ? 1 : 0); this.seen = this.E.waysSeen(); }
  wanted(c) { if (this.seen !== undefined && this.E.waysSeen() !== this.seen) this.roads(); return this.E.crWanted(this.p, c.x, c.y, c.z); }
  // a chunk's streets and plazas in: its people are worked out from them a street at a time (work)
  feed(k, L, seed) {
    const E = this.E, R = L.net.runs, J = L.net.junctions, A = L.areas.filter((a) => a.surf === 1 && a.ring.length >= 3), np = R.reduce((s, r) => s + r.pts.length / 2, 0), nq = A.reduce((s, a) => s + a.ring.length, 0), d = new Float64Array(R.length * 5 + np * 3 + J.length * 3 + nq * 2 + A.length + 1); let at = 0, o = R.length * 5;
    R.forEach((r, i) => { const ped = r.kind === 'ped' || r.kind === 'track', off = r.off; /* (New York's park paths are its 'track' ways) */
      d.set([r.hw, r.pave, (ped ? RP.ped : 0) | (off === 'deck' ? RP.deck : 0) | (off === 'tube' || off === 'rails' || r.kind === 'rail' || r.kind === 'highway' || (!ped && !(r.pave > 0.8)) || r.pts.length < 4 ? RP.skip : 0) | (!off && ROADS.has(r.kind) ? RP.road : 0), at, r.pts.length / 2], i * 5); d.set(r.pts, o + at * 2); at += r.pts.length / 2; });
    o += np * 2; at = 0; for (const r of R) { const n = r.pts.length / 2; for (let i = 0; i < n; i++) d[o + at + i] = r.h?.[i] ?? NaN; at += n; } o += np; for (const j of J) { d[o++] = j.x; d[o++] = j.z; d[o++] = j.r; } at = 0; const s = o + nq * 2;
    A.forEach((a, i) => { d[s + i] = at; for (const [x, z] of a.ring) { d[o++] = x / 100; d[o++] = z / 100; } at += a.ring.length; }); d[s + A.length] = at;
    const p = E.halloc(d.byteLength) >>> 0; doubles(E, p, d.length).set(d); E.areset(); E.crFeed(this.p, k, seed, p, put(E, Int32Array.of(R.length, np, J.length, A.length, nq)));
  }
  work() { return !!this.E.crWork(this.p); } // (one more street or plaza -> whether that was the last)
  state(q) { return this.E.crState(this.p, q); }
  get chunks() { return this.state(0); } get near() { return this.state(1); } get far() { return this.state(2); } get people() { return this.state(3); } get things() { return this.state(4); } get busy() { return this.state(5) >= 0; } get dirty() { return this.state(6) !== 0; }
  gather(c) { this.E.crGather(this.p, c.x, c.y, c.z); }
  // what to draw: two runs of rows a chunk, near and far, and the furniture's three: [where, how many, which version, box] each
  get runs() { return (this._r = tableOf(this._r, this.E, this.E.crTiles(this.p), this.chunks * 18)); }
  get furniture() { return (this._f = tableOf(this._f, this.E, this.fp, 27)); }
  rows(at, n) { return new Float32Array(this.E.memory.buffer, at, n * 16); }
  met(p) { const n = answer(this.E)[0], d = doubles(this.E, p >>> 0, n * MET), out = []; for (let k = 0; k < n; k++) { const a = d.subarray(k * MET); out.push({ plot: a[0], i: a[1], x: a[2], y: a[3], z: a[4], yaw: a[5], sp: a[6], h: a[7], ph: a[8], wears: [a[9], a[10], a[11], a[12]] }); } return out; }
  around(t, x, z, r) { this.E.areset(); return this.met(this.E.crAround(this.p, t, x, z, r)); }
  hits(t, ac, w) { const E = this.E; E.areset(); return this.met(ac ? E.crHits(this.p, t, bodyIn(E, ac), ac.radius, 0, 0, 0) : E.crHits(this.p, t, 0, 0, w.x.x, w.x.y, w.x.z)); }
  hide(o) { o.stamp = this.E.crHide(this.p, o.plot, o.i); }
  show(o, up = null) { this.E.areset(); this.E.crShow(this.p, o.plot, o.stamp, o.i, o.h, up ? put(this.E, Float64Array.from(up)) : 0); }
}
// ---- the crowd on the screen (kern/throng.h; gfx/layers/people.js). file: assets/people/crowd.bin, meta: its .json
export class ThrongK {
  constructor(crowd, meta, file) {
    const E = (this.E = crowd.E), at = E.halloc(file.byteLength + 8) >>> 0; new Uint8Array(E.memory.buffer, at, file.byteLength).set(new Uint8Array(file)); E.areset(); const f = meta.frames;
    this.of = crowd; this.p = E.thNew(crowd.p, put(E, Int32Array.from([...meta.levels.flatMap((L) => [L.verts, L.tris, L.index, L.mat, L.vat]), f.count])), at, put(E, Float64Array.of(meta.stride, f.walk[1] - f.walk[0], f.stand, f.sit))) >>> 0;
  }
  frame(on) { return this.E.thFrame(this.p, on ? 1 : 0); } // (-> runs drawn)
  free() { if (this.p) this.E.thFree(this.p); this.p = 0; }
}
