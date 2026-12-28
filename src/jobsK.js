// The page's side of the stream workers' door (kern/jobs.cpp): a job's bytes made of what a streamer asks for, and its answer read. The kinds, how a job ends and what it may
// ask for: kern/jobKinds.h, in its order. What a kind's block holds: kern/jobs.cpp, beside the code that does it.
//   Runner      one module and its memory, that does jobs: a stream worker's (streamWorker.js), or one of the page's own
//   talkers     TALK.flora, square (New York's jobs are made and read in C++: kern/cityStream.h, realCity.js): out(message) -> the job (kind, b, ext, and what reading its answer needs); in(it, answer) -> the reply
//   inPlace     a talker with a Runner of its own: message -> [reply] or null, at once: under the test stepper, in Node, and for what the page wants now
//   groundIn .. forget  the World's ground told to a worker (pool.js groundTo): JOB_GROUND's
import { WASM } from '../vendor/kern/build.js';
import { always, putIn } from './kernMod.js';
import { canShare } from './ground.js';

export const [GROUND, SQUARE, RAIL, WOODS, CELLS, TUFTS, CITY, LOW, TALL, FAR, RELIEF] = Array.from({ length: 11 }, (_, k) => k);
export const [DONE, ASKS, CANT, BAD] = [0, 1, 2, 3];
const [ALL, SQ_IN, SQ_OUT, TILE_IN, TILE_OUT, FORGET] = [0, 1, 2, 3, 4, 5]; // (kern/jobGround.h)

// arrays into one block (kern/pack.h packOpen): a pair { where, how many } a slot, then each at a multiple of 16; none: 0, 0
export function block(slots) {
  let o = (slots.length * 8 + 15) & ~15; const H = new Int32Array(slots.length * 2); slots.forEach((a, k) => { if (!a?.length) return; H[k * 2] = o; H[k * 2 + 1] = a.length; o = (o + a.byteLength + 15) & ~15; });
  const b = new Uint8Array(o); b.set(new Uint8Array(H.buffer)); slots.forEach((a, k) => { if (a?.length) b.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), H[k * 2]); }); return b;
}
const i32 = (...v) => Int32Array.from(v), f64 = (...v) => Float64Array.from(v);

const text = new TextDecoder();
export class Runner {
  constructor() { this.E = null; }
  // a job done: { end, bufs: its answer's buffers, why }. A module that gives up (no memory left) is let go of: what stood in it is gone, the next job gets a new one
  run(kind, b, ext = []) {
    try {
      const E = (this.E ||= always('build', WASM));
      const X = new Uint32Array(ext.length * 2); ext.forEach((a, k) => { if (a?.byteLength) { X[k * 2] = putIn(E, new Uint8Array(a.buffer || a, a.byteOffset || 0, a.byteLength)); X[k * 2 + 1] = a.byteLength; } });
      const x = ext.length ? putIn(E, X) : 0, end = E.jobRun(kind, putIn(E, b), b.length, x, ext.length), mem = E.memory.buffer, [n, m, bufs, pieces, why] = new Uint32Array(mem, E.jobAnswer() >>> 0, 5), B = new Int32Array(mem, bufs, n * 4), P = new Uint32Array(mem, pieces, m * 3), out = [];
      for (let k = 0; k < n; k++) { const [bytes, shared, from, count] = B.subarray(k * 4, k * 4 + 4), o = new Uint8Array(shared && canShare() ? new SharedArrayBuffer(bytes) : bytes); for (let q = from * 3; q < (from + count) * 3; q += 3) o.set(new Uint8Array(mem, P[q], P[q + 1]), P[q + 2]); out.push(o.buffer); }
      let e = why; const u = new Uint8Array(mem); if (end > ASKS) while (u[e]) e++; const r = { end, bufs: out, why: end > ASKS ? text.decode(u.slice(why, e)) : '' }; E.jobOver(); return r;
    } catch (e) { this.E = null; return { end: BAD, bufs: [], why: String(e?.stack || e) }; }
  }
}

// ---- the ground: { b, ext } each, in order; the same four slots whatever it tells
const told = (slots) => block([...slots, ...Array(4 - slots.length).fill(null)]);
export const tileIn = (t) => ({ b: told([i32(TILE_IN, t.i, t.j, t.segs, t.n), f64(t.x0, t.z0, t.st), null, t.H]), ext: [] });
export const tileOut = (i, j) => ({ b: told([i32(TILE_OUT, i, j)]), ext: [] });
export const squareIn = (b) => ({ b: told([i32(SQ_IN)]), ext: [b] });
export const squareOut = (a, c, far) => ({ b: told([i32(SQ_OUT, a, c, far)]), ext: [] });
export const forget = () => ({ b: told([i32(FORGET)]), ext: [] });
// all of it: G: ground.js Ground; T: the outer tiles' side; squares: squares.js message()
export function groundIn(G, T = 0, tiles = [], squares = null) {
  const D = G.cityD, I = squares?.index;
  const b = told([i32(ALL), f64(G.half, G.step, G.hStep || 1, D?.st || 1, T), i32(G.N, G.hR || 0, D?.R || 0, I?.a0 || 0, I?.c0 || 0, I?.na || 0, I?.nc || 0), I?.is]);
  return [{ b, ext: [G.H, G.Hh || null, D?.L || null, D?.t || null] }, ...tiles.map(tileIn), ...(squares?.blocks || []).map(squareIn)];
}

// ---- who asks: a message out as a job, its answer in as the reply
// (its jobs' bytes are made, and their answers read, by what asks for them: kern/flora.h)
class Flora {
  out(m) { return m.type === 'init' ? { ext: [], kind: WOODS, quiet: true, b: m.b } : { ext: [], n: m.id, kind: m.kind, b: m.b }; }
  in(o, r) { return o.kind === WOODS ? null : r.end === DONE ? { id: o.n, bufs: r.bufs } : { id: o.n, err: r.why }; }
}
class Square {
  out(m) { const { a, c, far } = m, z = m.z instanceof Uint8Array ? m.z : new Uint8Array(m.z); return { a, c, far, kind: SQUARE, b: block([i32(a, c, far, Number(m.sea) || 0, m.names || 0)]), ext: m.held ? [z, m.held] : [z] }; } /* (held: a near one's far block: kern/squares.h) */
  in({ a, c, far }, r) { return r.end === DONE ? { type: 'square', a, c, far, b: new Uint8Array(r.bufs[0]) } : { type: 'square', a, c, far, err: r.why }; }
}
export const TALK = { flora: () => new Flora(), square: () => new Square() };

// a talker over a Runner here: its replies at once.
export function inPlace(who, run = new Runner()) { const T = TALK[who](); return Object.assign((m) => { const o = T.out(m); if (!o) return null; const r = T.in(o, run.run(o.kind, o.b, o.ext)); return r && [r, []]; }, { run }); }
// one square's file opened: its block, or an error that says what is wrong with it (far: 0 near, 1 far, 2 its ways, 3 its parts; held: a near one's far block)
let one = null; const open = (z, a, c, far, more) => { const r = (one ||= inPlace('square'))({ z, a, c, far, ...more })[0]; if (r.err) throw new Error(r.err); return r.b; };
export const openSquare = (z, a, c, far, sea, held) => open(z, a, c, far ? 1 : 0, { sea, held }), openWays = (z, a, c) => open(z, a, c, 2), openParts = (z, a, c, names) => open(z, a, c, 3, { names });
