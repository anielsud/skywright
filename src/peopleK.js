// People's side of their compiled code (kern/people.h, in the World's own module: worldK.js): the crowd on a city's
// pavements (CrowdK), whoever is on foot (FootK, exitFrom, reachOf) and those knocked over (FallersK): kern/afoot.h runs these.
import * as THREE from 'three';
import { WorldK, noWorld, ASK, SURF } from './worldK.js';
import { into, seen } from './flightK.js';
import { putIn, tableOf } from './kernMod.js';

const put = (E, A) => { const p = E.aalloc(A.byteLength) >>> 0; new A.constructor(E.memory.buffer, p, A.length).set(A); return p; };
const doubles = (E, p, n) => new Float64Array(E.memory.buffer, p, n);

// f with env's ground in reach of the module
function asking(env, f) { const K = into(env, false), E = K.E; E.areset(); try { return f(E, K); } finally { ASK.env = null; } }

// The ground under feet at (x, z) from a little above y: { h, n, type } (water is type 'water' at its surface)
export const groundBelow = (env, x, z, y) => asking(env, (E, K) => { E.wkBelow(x, z, y); const r = answer(E); return { h: r[0], n: new THREE.Vector3(r[1], r[2], r[3]), type: SURF[r[4]] }; });
const answer = (E) => doubles(E, E.answer() >>> 0, 8);
// ---- whoever is on foot (kern/afoot.h Walker): w, the page's Walker (walker.js). It lies in the session's module, so it outlives a World's; what steps it is the World's
const RUN = 1, JUMP = 2, HEAD = 26, DOWN = ['fly', 'lie', 'rise', 'done'];
const gone = new FinalizationRegistry((p) => noWorld().E.afEnd(p)), boned = (R) => [R?.p || 0, R ? R.bonesAt : 0, ...(R ? R.legs : [0, 0]), R?.floorY || 0, R?.top || 1];
export class FootK {
  constructor(w, tall) { this.w = w; this.at = new THREE.Vector3(); this.turn = 0; const { E } = noWorld(); this.p = E.afNew(...boned(w.rig), tall) >>> 0; gone.register(this, this.p, this); }
  get n() { const b = noWorld().E.memory.buffer; if (b !== this.b) { this.b = b; this._n = new Float64Array(b, this.p, HEAD); } return this._n; }
  put() { const { w, n } = this, { x, v } = w; n[0] = x.x; n[1] = x.y; n[2] = x.z; n[3] = v.x; n[4] = v.y; n[5] = v.z; n[6] = w.heading; n[7] = w.onGround ? 1 : 0; n[8] = w.air; n[16] = w.phase; }
  look() {
    const { w, n } = this; w.x.set(n[0], n[1], n[2]); w.v.set(n[3], n[4], n[5]); w.heading = n[6]; w.onGround = n[7] !== 0; w.air = n[8]; w.blocked = n[9]; w.shoved = n[10]; const g = (w.ground ||= { h: 0, n: new THREE.Vector3(), type: '' }); g.h = n[11]; g.n.set(n[12], n[13], n[14]); g.type = SURF[n[15]];
    w.phase = n[16]; w.speed = n[17]; this.at.set(n[18], n[19], n[20]); this.turn = n[21]; w.walked = n[23]; w.fixing = n[24]; w.down = n[22] >= 0 ? this.doll(DOWN[n[22]]) : null;
  }
  // (x: its joints, stretch: how far its links are off their lengths: tests)
  doll(state) { const d = (this.d ||= new DollK(noWorld().E, noWorld().E.afDoll(this.p) >>> 0)); d.state = state; return d; }
  place(env, x, z, heading, y) { asking(env, (E) => E.afPlace(this.p, x, z, heading, y)); }
  step(dt, input, env, world) { const w = this.w; asking(env, (E, K) => { const C = world?.crowd?.on ? world.crowd.K(K) : null, go = (d, n) => E.afStep(this.p, dt, input?.mx || 0, input?.mz || 0, (input?.run ? RUN : 0) | (input?.jump ? JUMP : 0), d, n, C ? C.p : 0, C ? world.crowd.t : 0); if (w.vehicle) seen(w.vehicle, K, go); else go(0, 0); }); }
  sync(dt) { noWorld().E.afSync(this.p, dt); }
  knock(hit) { return !!noWorld().E.afKnock(this.p, hit.v.x, hit.v.y, hit.v.z, hit.y ?? NaN, hit.hop ?? 2.5); } /* (the traffic may be asking, its own numbers in there: nothing put in) */
  push(x, z) { noWorld().E.afPush(this.p, x, z); }
  fix() { noWorld().E.afFix(this.p); }
  free() { if (!this.p) return; gone.unregister(this); noWorld().E.afEnd(this.p); this.p = 0; }
}
// a body knocked over (people.h Doll), to look at
class DollK {
  constructor(E, p) { this.E = E; this.p = p; this._v = new THREE.Vector3(); }
  at() { return doubles(this.E, this.p, 51); }
  get pelvis() { const d = this.at(); return this._v.set(d[0], d[1], d[2]); }
  stretch() { this.E.dlStretch(this.p); const r = answer(this.E); return { share: r[0], m: r[1] }; }
}
// the camera behind whoever is on foot, outside a flight's frame (cameras.h walk; rig: Eye): nothing between it and them, a wall within r or the vehicle
export function walked(rig, w, env, world, ac, r) { asking(env, (E, K) => { const go = (d, n) => E.afLook(rig, w.x.x, w.x.y, w.x.z, w.heading, w.speed, r, d, n); if (ac) seen(ac, K, go); else go(0, 0); }); }
// how far feet at f are from the vehicle (its nearest part, at body height)
export const reachOf = (ac, f) => { const K = noWorld(); let r; seen(ac, K, (d, n) => { r = K.E.afReach(d, n, f.x, f.y, f.z); }); return r; };
// which of a vehicle's parts one gets out from beside (kern/afoot.h outOf), in E, put there by its alloc
export const seatsIn = (E, ac, by) => putIn(E, Int32Array.from(ac.parts, (p) => ['cockpit', 'car', 'fuselage'].indexOf(p.d.cat) + 1), by);
// where to get out of the vehicle: { x, y, z, heading } (feet on the ground), or null if there's nowhere clear
export const exitFrom = (ac, env) => asking(env, (E, K) => { const at = seatsIn(E, ac, E.aalloc); let on; seen(ac, K, (d, n) => { on = E.afExit(d, n, at); }); if (!on) return null; const r = answer(E); return { x: r[0], y: r[1], z: r[2], heading: r[3] }; });

// ---- those of a crowd knocked over (kern/afoot.h Fallers): a figure each made ahead, looks(k) -> crew.js Crew. list: those down, [{ o: who, w: { root, rig }, rd: { state } }], as crowd.js has them
const MOST = 6;
export class FallersK {
  constructor(place, looks) {
    const { E } = noWorld(); this.E = E; this.place = place; this.list = []; this.p = E.flNew() >>> 0; gone.register(this, this.p);
    this.all = Array.from({ length: MOST }, (_, k) => { const rig = looks(k), root = new THREE.Group(); root.name = 'walker'; root.add(rig.root); E.flFigure(this.p, k, ...boned(rig)); return { o: null, w: { root, rig }, rd: { state: 'fly' }, at: E.flOne(this.p, k) >>> 0 }; });
  }
  // as they are now, their figures where they lie
  look() {
    const E = this.E, L = this.list, d = doubles(E, this.p, 1 + MOST), n = d[0]; if (!n && !L.length) return; const now = Array.from(d.subarray(1, 1 + n), (k) => this.all[k]); for (const f of L) if (!now.includes(f)) f.w.root.removeFromParent();
    for (const f of now) {
      const a = doubles(E, f.at, 5 + MET), { root, rig } = f.w; f.o = metAt(a.subarray(5)); f.rd.state = DOWN[a[4]]; root.position.set(a[0], a[1], a[2]); root.rotation.set(0, a[3], 0); const s = f.o.h / (rig.top - rig.floorY); rig.root.scale.setScalar(s); rig.root.position.y = -rig.floorY * s;
      if (!root.parent) this.place.addMoving(root);
    } this.list.length = 0; this.list.push(...now);
  }
  // someone hit, by hand: hit as Walker.knock's; car: they may fall on the vehicle that did it
  knock(C, o, hit, car) { const E = C.E; E.areset(); const r = E.flKnock(this.p, C.p, put(E, Float64Array.of(o.plot, o.i, o.x, o.y, o.z, o.yaw, o.sp, o.h, o.ph, ...o.wears)), hit.v.x, hit.v.y, hit.v.z, hit.y ?? NaN, hit.hop ?? 2.5, car ? 1 : 0); this.look(); return !!r; }
  // a frame of it outside a flight's -> how many were hit
  step(C, t, dt, ac, w, env) { w?.put(); return asking(env, (E, K) => { let r; const go = (d, n) => { r = E.flStep(this.p, C.p, t, dt, d, n, w ? w.p : 0); }; if (ac) seen(ac, K, go); else go(0, 0); this.look(); return r; }); }
  clear(C) { (C ? C.E : this.E).flClear(this.p, C ? C.p : 0); this.look(); }
}

// ---- the crowd (kern/crowd.h: how many, where, what they wear, which are worked out next and who is drawn). o: { level, meta (the place's: north, lat0, lon0), stride (the walk's, in heights),
// busy: a busy spot more, the first: [x, z, radius, people a metre], dens; own: one that is there already }; chunk(k): the layout's chunk of that name, whose streets are asked for
const metAt = (a) => ({ plot: a[0], i: a[1], x: a[2], y: a[3], z: a[4], yaw: a[5], sp: a[6], h: a[7], ph: a[8], wears: [a[9], a[10], a[11], a[12]] }); // (people.h Met)
const RP = { ped: 1, deck: 2, skip: 4, road: 8 }, ROADS = new Set(['highway', 'main', 'street', 'service']), MET = 13;
export class CrowdK {
  constructor(K, { level = 0, meta = {}, stride = 1, busy = null, dens = 1, own = 0 }, chunk = null) { const E = (this.E = K.E); this.of = K; this.chunk = chunk; E.areset(); this.p = own || E.crNew(put(E, Float64Array.of(meta.north || 0, meta.lat0 || 0, meta.lon0 || 0, stride, dens, ...(busy || []))), level, busy ? 1 : 0) >>> 0; this.fp = E.crFurn(this.p) >>> 0; this.at = E.crSaid(this.p) >>> 0; }
  asked(what, ix, iz, plot, seed) { if (what === 0) this.feed(plot, this.chunk(ix + ',' + iz).L, seed); }
  call(f) { const was = ASK.living; ASK.living = this; try { return f(this.E); } finally { ASK.living = was; } }
  come(c) { this.E.crCome(this.p, c.ix, c.iz, c.L.x0, c.L.z0, c.L.size); }
  go(c) { this.E.crWent(this.p, c.ix, c.iz); }
  roads(all = false) { this.E.crRoads(this.p, all ? 1 : 0); }
  step(c, t, stepped) { this.call((E) => E.crStep(this.p, c.x, c.y, c.z, t, stepped ? 1 : 0)); }
  work(c, ms = Infinity) { return this.call((E) => !!E.crMore(this.p, c.x, c.y, c.z, ms)); } // (one more chunk in reach; false: none left)
  make(c) { this.call((E) => E.crMake(this.p, c.ix, c.iz)); }
  gather(c, t = 0) { this.E.crChoose(this.p, c.x, c.y, c.z, t); }
  // a chunk's streets and plazas in: its people are worked out from them a street at a time
  feed(k, L, seed) {
    const E = this.E, R = L.net.runs, J = L.net.junctions, A = L.areas.filter((a) => a.surf === 1 && a.ring.length >= 3), np = R.reduce((s, r) => s + r.pts.length / 2, 0), nq = A.reduce((s, a) => s + a.ring.length, 0), d = new Float64Array(R.length * 5 + np * 3 + J.length * 3 + nq * 2 + A.length + 1); let at = 0, o = R.length * 5;
    R.forEach((r, i) => { const ped = r.kind === 'ped' || r.kind === 'track', off = r.off; /* (New York's park paths are its 'track' ways) */
      d.set([r.hw, r.pave, (ped ? RP.ped : 0) | (off === 'deck' ? RP.deck : 0) | (off === 'tube' || off === 'rails' || r.kind === 'rail' || r.kind === 'highway' || (!ped && !(r.pave > 0.8)) || r.pts.length < 4 ? RP.skip : 0) | (!off && ROADS.has(r.kind) ? RP.road : 0), at, r.pts.length / 2], i * 5); d.set(r.pts, o + at * 2); at += r.pts.length / 2; });
    o += np * 2; at = 0; for (const r of R) { const n = r.pts.length / 2; for (let i = 0; i < n; i++) d[o + at + i] = r.h?.[i] ?? NaN; at += n; } o += np; for (const j of J) { d[o++] = j.x; d[o++] = j.z; d[o++] = j.r; } at = 0; const s = o + nq * 2;
    A.forEach((a, i) => { d[s + i] = at; for (const [x, z] of a.ring) { d[o++] = x / 100; d[o++] = z / 100; } at += a.ring.length; }); d[s + A.length] = at;
    const p = E.halloc(d.byteLength) >>> 0; doubles(E, p, d.length).set(d); E.areset(); E.crFeed(this.p, k, seed, p, put(E, Int32Array.of(R.length, np, J.length, A.length, nq)));
  }
  get said() { return doubles(this.E, this.at, 9); } get chunks() { return this.E.crCount(this.p); } get people() { return this.said[1]; } get busiest() { return doubles(this.E, this.E.crHot(this.p) >>> 0, 4).slice(); }
  // what to draw: two runs of rows a chunk, near and far, and the furniture's three: [where, how many, which version, box] each
  get runs() { return (this._r = tableOf(this._r, this.E, this.E.crTiles(this.p), this.chunks * 18)); }
  get furniture() { return (this._f = tableOf(this._f, this.E, this.fp, 27)); }
  rows(at, n) { return new Float32Array(this.E.memory.buffer, at, n * 16); }
  met(p) { const n = answer(this.E)[0], d = doubles(this.E, p >>> 0, n * MET); return Array.from({ length: n }, (_, k) => metAt(d.subarray(k * MET))); }
  around(t, x, z, r) { this.E.areset(); return this.met(this.E.crAround(this.p, t, x, z, r)); }
  // someone out of it, and back as they were or where they stood up: x, y, z, heading, the time (tests; in play kern/afoot.h does)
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
