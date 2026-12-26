// What the ground's streaming in C++ (kern/door.h: the new squares, the layout's chunks, the road tiles) asks of the page: a file's bytes, a job posted to a stream worker, and what is to be said to
// whoever listens on the page (each under a number of its own: doors.js). Nothing is decided here.
//   Postbox      one's place in the stream pool (pool.js): its jobs go under the numbers the C++ got from the queue itself (kern/queue.h), their answers back to it whole
//   run          a job done here at once: under the test stepper, and where there are no workers (Node)
//   landed       a file's or an answer's bytes in the module's memory, there to stay: whoever they are given to keeps them, or lets them go
import { streamPool } from './pool.js';
import { Runner } from './jobsK.js';

export const landed = (E, A) => { const u = A instanceof Uint8Array ? A : new Uint8Array(A), p = E.halloc(u.length) >>> 0; new Uint8Array(E.memory.buffer, p, u.length).set(u); return p; };
// a job as it lies there (kern/door.h Errand), its bytes copied out: { worker, n, kind, of, b, ext }
export function errand(E, at) {
  const m = E.memory.buffer, [worker, n, kind, of] = new Int32Array(m, at, 4), [b, nb, x, nx] = new Uint32Array(m, at + 16, 4), X = new Uint32Array(m, x, nx * 2);
  return { worker, n, kind, of, b: new Uint8Array(m, b, nb).slice(), ext: Array.from({ length: nx }, (_, k) => new Uint8Array(m, X[k * 2], X[k * 2 + 1]).slice()) };
}
let here = null; export const run = (o) => (here ||= new Runner()).run(o.kind, o.b, o.ext);

export class Postbox {
  // told(job, answer): Runner.run's answer to it, its ms with it; dead(why): a worker failed, what it had is lost
  constructor(told, dead) { const P = (this.pool = streamPool()); this.onTold = told; this.dead = dead; this.g = 0; if (!P) return; this.lanes = P.ws.map((W) => ({ W, talk: { in: (o, r) => ({ o, r }) } })); P.clients.add(this); }
  get q() { return this.pool ? this.pool.q : 0; }
  // o: errand's; name: what it is, for the pool's account; gen: whose the queue has it as
  post(o, name, gen) { const W = this.pool.ws[o.worker]; this.g = gen; this.pool.sent.set(o.n, { C: this, W, o }); this.pool.post(W, o.n, { kind: o.kind, b: o.b, ext: o.ext, js: o.js, tr: o.js ? [] : [o.b.buffer, ...o.ext.map((a) => a.buffer)] }, name); }
  told(d) { if (d.dead) this.dead(d.why, d.lost); else this.onTold(d.o, d.r); }
  // (its jobs' numbers are gone from the queue: kern/queue.h end)
  forget() { if (this.pool) for (const [n, s] of this.pool.sent) if (s.C === this) this.pool.sent.delete(n); }
  close() { this.forget(); this.pool?.clients.delete(this); }
}
