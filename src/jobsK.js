// The page's side of the stream workers' door (kern/jobs.cpp): a job's bytes made of what a streamer asks for, and its answer read. The kinds, how a job ends and what it may
// ask for: kern/jobKinds.h, in its order. What a kind's block holds: kern/jobs.cpp, beside the code that does it.
//   Runner      one module and its memory, that does jobs: a stream worker's (streamWorker.js), or one of the page's own
//   talkers     TALK.city, road, flora, square, layout: out(message) -> the job (kind, b, ext, and what reading its answer needs); in(it, answer) -> the reply
//   inPlace     a talker with a Runner of its own: message -> [reply] or null, at once: under the test stepper, in Node, and for what the page wants now
//   groundIn .. forget  the World's ground told to a worker (pool.js groundTo): JOB_GROUND's
import { WASM } from '../vendor/kern/build.js';
import { always, putIn } from './kernMod.js';
import { canShare } from './ground.js';
import { roadArrays } from './groundK.js';
import { cityBlock, buildBlock, farJob, reliefBlock, cityRead, cityReply, namesOf } from './cityKern.js';
import { placeBlock, cellsBlock, tuftsBlock, cellsRead, tuftsRead } from './woodsK.js';
import { chunkJob, chunkRead } from './layout/layoutK.js';

export const [GROUND, CHUNK, SQUARE, NET, TILE, RAIL, WOODS, CELLS, TUFTS, CITY, LOW, TALL, FAR, RELIEF] = Array.from({ length: 14 }, (_, k) => k);
export const [DONE, ASKS, CANT, BAD] = [0, 1, 2, 3];
const LAID = 3, WORLD = 4, [ALL, SQ_IN, SQ_OUT, TILE_IN, TILE_OUT, CHUNK_IN, CHUNK_OUT, FORGET] = [0, 1, 2, 3, 4, 5, 6, 7];

// arrays into one block (kern/roads.h packOpen): a pair { where, how many } a slot, then each at a multiple of 16; none: 0, 0
export function block(slots) {
  let o = (slots.length * 8 + 15) & ~15; const H = new Int32Array(slots.length * 2); slots.forEach((a, k) => { if (!a?.length) return; H[k * 2] = o; H[k * 2 + 1] = a.length; o = (o + a.byteLength + 15) & ~15; });
  const b = new Uint8Array(o); b.set(new Uint8Array(H.buffer)); slots.forEach((a, k) => { if (a?.length) b.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), H[k * 2]); }); return b;
}
const slot = (b, T, s) => { const [at, n] = new Int32Array(b.buffer, b.byteOffset + s * 8, 2); return new T(b.buffer, b.byteOffset + at, n); }, i32 = (...v) => Int32Array.from(v), f64 = (...v) => Float64Array.from(v);

const text = new TextDecoder();
export class Runner {
  constructor() { this.chunks = new Map(); this.E = null; }
  // (a chunk of the layout that a height is wanted over: its arrays put in: kern/jobGround.h)
  piece(i, j) { const c = this.chunks.get(i + ',' + j), { E } = this; if (c) E.jobPiece(i, j, ...c.map((A) => (A ? putIn(E, A) : 0))); }
  // a job done: { end, bufs: its answer's buffers, why }. A module that gives up (no memory left) is let go of: what stood in it is gone, the next job gets a new one
  run(kind, b, ext = []) {
    try {
      const E = (this.E ||= always('build', WASM, { env: { piece: (i, j) => this.piece(i, j) } })); if (kind === GROUND) ext = this.ground(b, ext);
      const X = new Uint32Array(ext.length * 2); ext.forEach((a, k) => { if (a?.byteLength) { X[k * 2] = putIn(E, new Uint8Array(a.buffer || a, a.byteOffset || 0, a.byteLength)); X[k * 2 + 1] = a.byteLength; } });
      const x = ext.length ? putIn(E, X) : 0, end = E.jobRun(kind, putIn(E, b), b.length, x, ext.length), mem = E.memory.buffer, [n, m, bufs, pieces, why] = new Uint32Array(mem, E.jobAnswer() >>> 0, 5), B = new Int32Array(mem, bufs, n * 4), P = new Uint32Array(mem, pieces, m * 3), out = [];
      for (let k = 0; k < n; k++) { const [bytes, shared, from, count] = B.subarray(k * 4, k * 4 + 4), o = new Uint8Array(shared && canShare() ? new SharedArrayBuffer(bytes) : bytes); for (let q = from * 3; q < (from + count) * 3; q += 3) o.set(new Uint8Array(mem, P[q], P[q + 1]), P[q + 2]); out.push(o.buffer); }
      let e = why; const u = new Uint8Array(mem); if (end > ASKS) while (u[e]) e++; const r = { end, bufs: out, why: end > ASKS ? text.decode(u.slice(why, e)) : '' }; E.jobOver(); return r;
    } catch (e) { this.E = null; this.chunks.clear(); return { end: BAD, bufs: [], why: String(e?.stack || e) }; }
  }
  // the layout's chunks kept here as they are, not in the module's memory till they are wanted
  ground(b, ext) {
    const h = b.length >= 88 ? new Int32Array(b.buffer, b.byteOffset, 2) : [0, 0], n = h[1]; if (n < 1 || h[0] < 88 || h[0] & 15 || h[0] + n * 4 > b.length) return ext; /* (broken: jobRun says so) */ const [op, i, j] = new Int32Array(b.buffer, b.byteOffset + h[0], n);
    if (op === ALL || op === FORGET) this.chunks.clear(); else if (op === CHUNK_IN && n > 3 && ext.length > 4) { this.chunks.set(i + ',' + j, ext); return []; } else if (op === CHUNK_OUT) this.chunks.delete(i + ',' + j); return ext; }
}

// ---- the ground: { b, ext } each, in order; the same eleven slots whatever it tells
const told = (slots) => block([...slots, ...Array(11 - slots.length).fill(null)]);
export const chunkIn = (c) => ({ b: told([i32(CHUNK_IN, c.ix, c.iz, c.nc), f64(c.x0, c.z0)]), ext: [c.pos, c.phys, c.idx, c.start, c.list, c.tk || null] });
export const chunkOut = (ix, iz) => ({ b: told([i32(CHUNK_OUT, ix, iz)]), ext: [] });
export const tileIn = (t) => ({ b: told([i32(TILE_IN, t.i, t.j, t.segs, t.n), f64(t.x0, t.z0, t.st), null, null, null, null, null, null, null, null, t.H]), ext: [] });
export const tileOut = (i, j) => ({ b: told([i32(TILE_OUT, i, j)]), ext: [] });
export const squareIn = (b) => ({ b: told([i32(SQ_IN)]), ext: [b] });
export const squareOut = (a, c, far) => ({ b: told([i32(SQ_OUT, a, c, far)]), ext: [] });
export const forget = () => ({ b: told([i32(FORGET)]), ext: [] });
// all of it: G: ground.js Ground; T: the outer tiles' side; squares: squares.js message()
export function groundIn(G, chunks = [], T = 0, tiles = [], squares = null) {
  const D = G.cityD, R = G.rs, A = R ? roadArrays(R) : null, I = squares?.index;
  const b = told([i32(ALL), f64(G.half, G.step, G.hStep || 1, G.lsize || 0, D?.st || 1, T, ...(A ? A.d : [0, 0, 0, 0])), i32(G.N, G.hR || 0, D?.R || 0, R ? 1 : 0, ...(A ? A.n : [0, 0, 0]), I?.a0 || 0, I?.c0 || 0, I?.na || 0, I?.nc || 0), A?.jd, A?.jn, A?.jo, A?.jt, A?.ck, A?.cl, I?.is]);
  return [{ b, ext: [G.H, G.Hh || null, D?.L || null, D?.t || null, ...(R ? [R.seg, R.start, R.ids, R.cs, R.sf] : [])] }, ...tiles.map(tileIn), ...chunks.map(chunkIn), ...(squares?.blocks || []).map(squareIn)];
}

// ---- who asks: a message out as a job, its answer in as the reply
const cat = (a, b) => { const c = new Float64Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; }, NONE = new Float64Array(0);
// a job that may ask for heights: kept till they come, then sent again, the same bytes, with all that have been answered
class Asker {
  constructor() { this.open = new Map(); }
  asked(o, r) { const Q = new Float64Array(r.bufs[0]); this.open.set(o.id, { ...o, kp: o.ext[0] || NONE, kh: o.ext[1] || NONE, Q }); return Q; }
  again(id, h) { const o = this.open.get(id); if (!o) return null; this.open.delete(id); return { ...o, again: true, ext: [cat(o.kp, o.Q), cat(o.kh, h)] }; }
}
class City extends Asker {
  out(m) {
    const k = m.type, o = { id: m.id, ext: [], tall: k === 'tall' };
    if (k === 'init') { this.names = namesOf(m.hdr); this.at = new Map(this.names.map((n, i) => [n, i])); this.open.clear(); return { ...o, kind: CITY, quiet: true, b: cityBlock(m) }; }
    if (k === 'build') return this.again(m.id, cat(m.hy, m.hw)); if (k === 'far') return { ...o, kind: FAR, ...farJob(m) }; if (k === 'rel') return { ...o, kind: RELIEF, b: reliefBlock(m) };
    return { ...o, kind: o.tall ? TALL : LOW, b: buildBlock(m, this.at) };
  }
  in(o, r) {
    const { id, tall, kind } = o; if (r.end === BAD) return { id, far: kind === FAR, rel: kind === RELIEF, tall, err: r.why }; if (r.end === CANT) return { id, tall, page: true, why: r.why }; if (kind === CITY) return null;
    if (r.end === ASKS) { const Q = this.asked(o, r), L = [], W = []; for (let k = 0; k < Q.length; k += 3) (Q[k + 2] === LAID ? L : W).push(Q[k], Q[k + 1]); return { id, tall, ask: true, ly: Float64Array.from(L), wp: Float64Array.from(W) }; }
    const a = cityRead(r.bufs), N = new Float64Array(r.bufs[1]); if (kind === FAR) return { id, far: true, outs: a }; if (kind === RELIEF) return { id, rel: true, outs: a, RS: a.RS }; return { id, tall, one: !o.again, ...cityReply(a, this.names, N[0]) };
  }
}
class Road extends Asker {
  out(m) { if (m.type === 'heights') return this.again(m.id, m.h); return { id: m.id, kind: { net: NET, tile: TILE, rail: RAIL }[m.type], b: m.B ? new Uint8Array(m.B) : block([...m.A, ...Array(16 - m.A.length).fill(null)]), ext: [] }; }
  in(o, r) {
    const { id } = o; if (r.end > ASKS) return { id, err: r.why }; if (r.end === ASKS) return { id, ask: this.asked(o, r) }; const B = r.bufs[0]; if (o.kind !== RAIL) return { id, B }; const b = new Uint8Array(B), at = (T, s) => slot(b, T, s);
    return { id, geos: ['ballast', 'coarse', 'steel'].map((key, q) => { const s = 8 + q * 8, P = at(Float32Array, s), n = P.length / 3; return n ? { key, attrs: [['position', P, 3], ['normal', at(Float32Array, s + 1), 3]], index: at(n > 65535 ? Uint32Array : Uint16Array, s + 5), box: at(Float64Array, s + 6) } : null; }).filter(Boolean) };
  }
}
class Flora {
  out(m) { const o = { id: m.id, ext: [] }; if (m.type === 'init') { this.m = m.m; return { ...o, kind: WOODS, quiet: true, b: placeBlock(m.m) }; } const cells = m.type === 'cells'; return { ...o, cells: m.cells, kind: cells ? CELLS : TUFTS, b: (cells ? cellsBlock : tuftsBlock)(this.m, m.cells) }; }
  in(o, r) { const { id, cells } = o; if (r.end !== DONE) return { id, err: r.why }; if (o.kind === WOODS) return null; return o.kind === CELLS ? { id, outs: cellsRead(cells, r.bufs) } : { id, tufts: true, outs: tuftsRead(cells, r.bufs) }; }
}
class Square {
  out(m) { const { a, c, far } = m, z = m.z instanceof Uint8Array ? m.z : new Uint8Array(m.z); return { a, c, far, kind: SQUARE, b: block([i32(a, c, far, m.sea ? 1 : 0, m.names || 0)]), ext: [z] }; }
  in({ a, c, far }, r) { return r.end === DONE ? { type: 'square', a, c, far, b: new Uint8Array(r.bufs[0]) } : { type: 'square', a, c, far, err: r.why }; }
}
// (a chunk its own compiled code leaves, js: layout/layoutWork.js does it, where the job would have run)
class Layout {
  out(m) { const o = chunkJob(m), { gen, id, uid, level } = m; return { gen, id, uid, level, m, kind: CHUNK, ...(o || { js: m }) }; }
  in(o, r) { const { gen, id, uid, level } = o, to = { gen, id, uid, level, ms: r.ms || 0 }; if (r.js) return { ...to, ...r.js }; return r.end === DONE ? { ...to, ...chunkRead(o, r.bufs), st: { kern: r.ms || 0 } } : { ...to, err: r.why }; }
}
export const TALK = { city: () => new City(), road: () => new Road(), flora: () => new Flora(), square: () => new Square(), layout: () => new Layout() };

// a talker over a Runner here: its replies at once. The network's numbers are 16 MB at New York, once: a module of its own, let go of after
export function inPlace(who, run = new Runner()) { const T = TALK[who](); return Object.assign((m) => { const o = T.out(m); if (!o) return null; const r = T.in(o, (o.kind === NET ? new Runner() : run).run(o.kind, o.b, o.ext)); return r && [r, []]; }, { run }); }
// one square's file opened: its block, or an error that says what is wrong with it (far: 0 near, 1 far, 2 its ways, 3 its parts)
let one = null; const open = (z, a, c, far, more) => { const r = (one ||= inPlace('square'))({ z, a, c, far, ...more })[0]; if (r.err) throw new Error(r.err); return r.b; };
export const openSquare = (z, a, c, far, sea) => open(z, a, c, far ? 1 : 0, { sea }), openWays = (z, a, c) => open(z, a, c, 2), openParts = (z, a, c, names) => open(z, a, c, 3, { names });
