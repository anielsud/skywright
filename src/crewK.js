// The stream workers as the C++ has them (kern/crew.h): its jobs posted to the pool's workers (pool.js) under the queue's own numbers, or done here at once where it says so (the test stepper, Node); each answer
// kept as it came till the C++ has read it, straight to where it is to stay. Nothing is decided here.
import { ASK, noWorld } from './worldK.js';
import { streamPool } from './pool.js';
import { Runner, SQUARE, CITY, LOW, TALL, FAR, RELIEF, ASKS, BAD } from './jobsK.js';

const NAME = { [SQUARE]: 'square.square', [CITY]: 'city.init', [LOW]: 'city.foot', [TALL]: 'city.tall', [FAR]: 'city.far', [RELIEF]: 'city.rel' }; // (for the pool's account)
const answers = new Map(), runners = new Map(), mem = (T, at, n) => new T(noWorld().E.memory.buffer, at >>> 0, n), words = (s) => new TextEncoder().encode(String(s)).slice().buffer; // (runners: what is done here, a builder for each that asks: Post.of)
const keep = (n, r) => { answers.set(n, r.end > ASKS ? [words(r.why)] : r.bufs); return r.end; };
// (a client of the pool's: a worker gone)
export const CREW = { told(d) { if (d.dead) noWorld().E.crewLost(); }, back(q, n, r) { noWorld().E.crewBack(q, n, keep(n, r)); } };
// the workers there are, for what the C++ is to ask of them (0: none)
export function crewed() { const P = streamPool(); if (!P) return 0; P.clients.add(CREW); return P.q; }

ASK.crew = {
  // o: kern/crew.h Post; w: the World it is of, whose ground its worker is to stand on (a square needs none)
  post(o, w) {
    const [i, n, kind, of] = mem(Int32Array, o, 4), [b, nb, x, nx] = mem(Uint32Array, o + 16, 4), X = mem(Uint32Array, x, nx * 4), job = { kind, b: mem(Uint8Array, b, nb).slice(), ext: Array.from({ length: nx }, (_, k) => { const [at, m, from, q] = X.subarray(k * 4, k * 4 + 4); if (!from) return mem(Uint8Array, at, m).slice(); const B = answers.get(from | 0)[q]; return B instanceof ArrayBuffer ? new Uint8Array(B.slice(at, at + m)) : new Uint8Array(B, at, m); }) }; // (shared memory goes as it is)
    if (i < 0) { let R = runners.get(of); if (!R) runners.set(of, (R = new Runner())); const r = R.run(kind, job.b, job.ext); if (n) keep(n, r); else if (r.end === BAD) console.error('[crew]', r.why); return r.end; }
    const P = streamPool(), W = P.ws[i]; answers.delete(n); if (n && kind !== SQUARE && w?.ground) P.groundTo(W, w); if (n) P.sent.set(n, { C: CREW, W, o: job }); job.tr = [job.b.buffer, ...job.ext.filter((a) => a.buffer instanceof ArrayBuffer).map((a) => a.buffer)]; P.post(W, n, job, NAME[kind]); return 0;
  },
  buf(n, k, at, bytes, to) { const B = answers.get(n)?.[k]; if (!B) { if (answers.has(n)) return 0; throw new Error(`[crew] an answer read after it was let go of (${n})`); } if (!to) return B.byteLength; mem(Uint8Array, to, bytes).set(new Uint8Array(B, at, bytes)); return bytes; },
  drop(n) { answers.delete(n); },
  idle(of) { runners.delete(of); }, // (New York's builder is 128 MB)
};
// (tests: how many answers are still held)
export const crewHolds = () => answers.size;
