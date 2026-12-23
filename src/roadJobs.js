// The page's side of the roads' jobs (roadWork.js runs them, in the stream pool's workers or in place): the network and a
// tile put into flat arrays, sent, asked heights answered, the finished arrays made meshes of. What each array holds: kern/roads.h.
import * as THREE from 'three';
import { STEP } from './stepClock.js';
import { isShared } from './ground.js';
import { Lanes } from './pool.js';
import { roadWorker } from './roadWork.js';
import { TARMAC_LIFT } from './junctions.js';
import { PAVE } from './roadgrade.js';
import { colsOf } from './netCols.js';

export const STRUCT_PIECE = 250; // (m: the squares a tile's bridges and tubes are drawn by, src/gfx/layers/roadStructures.js)
export const WAIT = {}; // (what run() yields while a worker has the job: on next frame)
const F = { mesh: 1, struct: 2, minor: 4, real: 8, closed: 16, baked: 32, lean: 64, rail: 128, highway: 256, street: 512 };
export const T = { city: 1, walk: 2, deck: 4, skirts: 8, mapped: 16, layout: 32, measured: 64, rs: 128 };
const flagsOf = (rd) => (rd.minor ? F.minor : 0) | (rd.real ? F.real : 0) | (rd.closed ? F.closed : 0) | (rd.baked ? F.baked : 0) | (rd.kind === 'rail' ? F.rail : rd.kind === 'highway' ? F.highway : rd.kind === 'street' ? F.street : 0);

// the network's arrays, from its columns (netCols.js; New York: 750,000 points). tileIx: each road's tile, of nt
export function netArrays(net, { city, us, tileIx, nt }) {
  const R = net.roads, C = colsOf(net), nr = C.R, n = C.P, X = new Float64Array(n * 2), Fp = new Uint8Array(n), W = new Float64Array(nr * 3), fl = new Uint8Array(nr);
  for (let i = 0; i < n; i++) { X[i * 2] = C.x[i]; X[i * 2 + 1] = C.z[i]; Fp[i] = C.pf[i] & 5 ? 1 : 0; }
  for (let k = 0; k < nr; k++) { const rd = R[k]; W[k * 3] = rd.width / 2; W[k * 3 + 1] = (rd.cls ?? 2) * 100 - rd.width; W[k * 3 + 2] = rd.width; fl[k] = (rd.minor ? 1 : 0) | (rd.kind === 'street' && !rd.lane ? 2 : 0); }
  const bn = [], ba = [], ar = []; (net.junctions || []).forEach((J, b) => { for (const nd of J.nds) bn.push(nd, b); for (const [key, r] of J.r) if (r != null) { const [k, j, s] = key.split(':').map(Number); ba.push(b, k, j, s); ar.push(r); } });
  return [Float64Array.of(city ? 1 : 0, us ? 1 : 0, nt), C.start.slice(), X, Fp, W, fl, tileIx.slice(), C.jStart.slice(), C.jj.slice(), Int32Array.from(bn), Int32Array.from(ba), Float64Array.from(ar)];
}
// a network without junction nodes (roads.js findJunctions' lists): the same answer's junctions
export function flatJunctions(L) {
  const start = new Int32Array(L.length + 1), J = [], code = (j, r) => Math.round((r ?? j.r) * 16) * 32 + (j.stop ? 1 : 0) + (j.walk ? 2 : 0) + (j.side >= 0 ? 4 : 0) + (j.side <= 0 ? 8 : 0) + (j.box ? 16 : 0);
  L.forEach((a, k) => { for (const j of a) J.push(j.s, j.r, code(j, j.rA), code(j, j.rB)); start[k + 1] = J.length / 4; }); return { start, J: Float64Array.from(J) };
}
// a tile's arrays. N: the network's answer ({ start, J }: the roads' junctions); roads ks to mesh (lean(k): from a thinned centre
// line), structs' bridges and tubes to build, near: the roads those look at; js, as: junction boxes and plazas to mesh; boxes: every
// junction box; style(rd): roadSurface.js roadStyle; o: { flags, tier, SW, size, post, chunk, keys }
export function tileArrays(net, N, { ks, lean, structs, near, js, as, boxes, style, o }) {
  const R = net.roads, C = colsOf(net), mine = new Set(ks), own = new Set(structs), all = [...new Set([...ks, ...structs, ...(structs.length ? near : [])])].sort((a, b) => a - b); let np = 0, nj = 0; for (const k of all) { np += C.start[k + 1] - C.start[k]; if (mine.has(k)) nj += N.start[k + 1] - N.start[k]; }
  const I = new Int32Array(all.length * 6), D = new Float64Array(all.length * 5), P = new Float64Array(np * 3), Fp = new Uint8Array(np), J = new Float64Array(nj * 3), sk = []; let p = 0, j = 0, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  all.forEach((k, q) => {
    const rd = R[k], c0 = C.start[k], n = C.start[k + 1] - c0, m = mine.has(k); let ns = 0;
    for (let i = 0; i < n; i++, p++) { const x = C.x[c0 + i], z = C.z[c0 + i], f = C.pf[c0 + i]; P[p * 3] = x; P[p * 3 + 1] = C.y[c0 + i]; P[p * 3 + 2] = z; Fp[p] = (f & 1) | ((f & 4) >> 1) | ((f & 2) << 1); /* (netCols.js: 1 bridge, 2 span, 4 tube; here 1 bridge, 2 tube, 4 span) */ if (m) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } }
    if (own.has(k) && rd.skew) for (const [i, phi] of rd.skew) if (phi) { sk.push(i, Math.tan(phi), Math.cos(phi), Math.sin(phi)); ns++; }
    const a = N.start[k], c = m ? N.start[k + 1] - a : 0; for (let e = a; e < a + c; e++) { J[j++] = N.J[e * 4]; J[j++] = N.J[e * 4 + 2]; J[j++] = N.J[e * 4 + 3]; }
    I.set([k, n, flagsOf(rd) | (m ? F.mesh : 0) | (own.has(k) ? F.struct : 0) | (m && lean(k) ? F.lean : 0), rd.surf || 0, c, ns], q * 6); D.set([rd.width, m && !rd.minor ? style(rd) : 0, PAVE[rd.kind] ?? 3.5, TARMAC_LIFT[rd.kind] ?? 0.04, (k * 7.31) % 97], q * 5);
  });
  const bi = [], bd = [], bk = [], M = 64; if (ks.length) for (const B of boxes || []) { const b = B.bb; if (b[0] > x1 + M || b[2] < x0 - M || b[1] > z1 + M || b[3] < z0 - M) continue; bi.push(B.box.length / 2, B.ks.size ?? B.ks.length); bd.push(...b, ...B.box); bk.push(...B.ks); } // (64 m: past any ribbon's reach)
  const mi = [], md = [], mt = []; for (const B of js) { mi.push(B.vtx.length / 2, B.tris.length, B.pave.length); md.push(B.x, B.z, (B.nd * 7.31) % 97, ...B.vtx, ...B.hy, ...B.lift); mt.push(...B.tris); for (const L of B.pave) { mi.push(L.length); for (const v of L) md.push(v); } }
  const ai = [], ad = []; for (const A of as) { const r = A.ring, sf = A.surf ?? 1; ai.push(r.length / 2, A.surf || 32, sf === 1 || sf === 2 ? 1 : 0); ad.push(...A.bb, Math.abs(r[0] * 0.37 + r[1] * 0.11) % 97); for (const v of r) ad.push(v); }
  const i32 = (a) => Int32Array.from(a), f64 = (a) => Float64Array.from(a);
  return [f64([o.flags, o.tier, o.SW, o.size || 1, o.post, STRUCT_PIECE, o.chunk || 0]), I, D, P, Fp, J, f64(sk), i32(bi), f64(bd), i32(bk), i32(mi), f64(md), i32(mt), i32(ai), f64(ad), o.keys ? o.keys.slice() : new Int32Array(0)];
}

// a mesh's geometry of a job's finished arrays, its bounds known
export function geoOf(g) {
  const G = new THREE.BufferGeometry(), b = g.box; for (const [name, a, z] of g.attrs) G.setAttribute(name, new THREE.BufferAttribute(a, z)); G.setIndex(new THREE.BufferAttribute(g.index, 1));
  G.boundingBox = new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])); G.boundingSphere = new THREE.Sphere(new THREE.Vector3(b[6], b[7], b[8]), b[9]); if (g.parts) G.userData.parts = g.parts; if (g.far) G.userData.far = g.far; return G;
}

// A place's jobs: in the stream pool's workers (pool.js Lanes), or in place under the test stepper and in Node (InlineWorker, #402)
export class RoadJobs {
  constructor(world, on = true) {
    this.w = world; this.on = on; this.id = 0; this.jobs = new Map(); this.L = undefined; this.gone = false;
    world.layout?.onChunk((c, on2) => { if (this.L) for (const L of this.L.lanes) if (L.st.g && L.iw) L.postMessage(on2 ? { type: 'chunk', c: world.layout.physData(c) } : { type: 'drop', ix: c.ix, iz: c.iz }); });
  }
  static inline() { return STEP.on || typeof Worker === 'undefined'; }
  // the workers' lanes, or in place; null: none (each job then here and now)
  lanes() {
    if (this.gone) return null; const inl = RoadJobs.inline(); if (this.L && this.L.inline !== inl) { this.L.stop(); this.L = undefined; this.jobs.clear(); } // (the mode changed: a thread's job given up, made again in place, or back)
    if (this.L !== undefined) return this.L; this.L = null; if (!this.on) return null;
    try {
      this.L = new Lanes('road', inl, roadWorker, (d, L) => { if (d.dead) { if ([...this.jobs.values()].some((j) => j.L === L)) { console.warn('[road worker]', d.why); this.stop(); } return; } const j = this.jobs.get(d.id); if (j) j.reply = d; });
      if (!inl) for (const L of this.L.lanes) this.ground(L); // (every lane the ground now, not with its first job: a lane never given one before a check, or a busy pool, would have none, #433)
    } catch (e) { console.warn('[road worker]', e); this.L = null; }
    return this.L;
  }
  // a lane's ground, once (#404: its arrays shared, nothing copied) with the layout's active chunks, then each as it goes active or
  // is dropped, in order with the jobs. Not when the page can't share memory: that worker asks for every height
  ground(L) {
    const G = this.w.ground, LY = this.w.layout; if (L.st.g || !G?.Hh || !isShared(G.Hh)) return; if (L.W) { L.st.g = this.L.pool.groundTo(L.W, this.w); return; } // (a thread: the worker's one ground, pool.js)
    L.st.g = true; L.postMessage({ type: 'ground', data: G.data(), chunks: LY ? [...LY.active.values()].map((c) => LY.physData(c)) : [] });
  }
  hasGround() { return !!this.L?.lanes.some((L) => L.st.g); }
  stop() { this.L?.stop(); this.L = null; this.jobs.clear(); }
  dispose() { this.stop(); this.gone = true; }
  height(x, z, what) { const w = this.w; return what === 1 ? w.ground.meshH(x, z) : what === 2 ? (w.roadSurf?.q(x, z) && w.roadSurf.nIn > 1 ? 1 : 0) : w.sampleGrid(x, z); }
  // here, at once, the page's own heights
  now(type, A) { const H = (this.here ||= roadWorker()); let r = H({ type, id: 0, A })[0]; while (r.ask) { const n = r.ask.length / 3, h = new Float64Array(n); for (let k = 0; k < n; k++) h[k] = this.height(r.ask[k * 3], r.ask[k * 3 + 1], r.ask[k * 3 + 2]); r = H({ type: 'heights', id: 0, h })[0]; } if (r.err) throw new Error(r.err); return r; }
  // a generator: a job of a kind (make(): its arrays) in a worker, at most one of the kind at once; yields WAIT while it has it. next('page'): wanted
  // now, made here; as when there's no worker
  *run(type, make) {
    let L; while (!(L = this.lanes()?.claim('road.' + type, 1))) { if (this.gone) return null; if (!this.L || (yield WAIT) === 'page') return this.now(type, make()); }
    const A = make(), id = ++this.id, job = { id, L, reply: null }, own = A.filter((a) => a.byteLength && a.buffer instanceof ArrayBuffer).map((a) => a.buffer); this.jobs.set(id, job); this.ground(L); L.postMessage({ type, id, A }, own);
    const done = () => { this.jobs.delete(id); this.L?.release(L); };
    for (;;) {
      if (L.iw) this.L?.drain(); else if ((yield WAIT) === 'page' || this.jobs.get(id) !== job) { done(); return this.gone ? null : this.now(type, make()); }
      const r = job.reply; if (!r) continue; job.reply = null;
      if (r.err) { console.warn('[road worker]', r.err); done(); return this.now(type, make()); }
      if (!r.ask) { done(); return r; }
      const Q = r.ask, n = Q.length / 3, h = new Float64Array(n); for (let k = 0; k < n; k++) { h[k] = this.height(Q[k * 3], Q[k * 3 + 1], Q[k * 3 + 2]); if (!L.iw && (k & 511) === 511 && (yield) === 'page') { done(); return this.now(type, make()); } }
      if (this.jobs.get(id) !== job) { done(); return this.gone ? null : this.now(type, make()); } L.postMessage({ type: 'heights', id, h }, [h.buffer]);
    }
  }
}
