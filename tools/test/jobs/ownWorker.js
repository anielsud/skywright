// A stream worker of a check's own (the game's have their streaming to do), asked as the pool asks its own (src/pool.js): the same talker, the same jobs' bytes, the same ground.
import { TALK, GROUND } from '../../../src/jobsK.js';
import { groundJobs } from '../../../src/pool.js';

export function ownWorker(kind) {
  const w = new Worker(new URL('../../../src/streamWorker.js', import.meta.url), { type: 'module' }), talk = TALK[kind](), post = (n, o) => w.postMessage({ n, kd: kind, tq: 0, kind: o.kind, b: o.b, ext: o.ext, js: o.js });
  return { ground: (world) => { for (const o of groundJobs(world)) post(0, { kind: GROUND, ...o }); }, // (the World's ground as it is now)
    tell: (m) => post(0, talk.out(m)), // (what is answered only if it goes wrong)
    send: (m) => new Promise((res, no) => { const o = talk.out(m); w.onmessage = (e) => (e.data.n ? res(talk.in(o, e.data.r)) : no(new Error(e.data.r.why))); post(1, o); }), end: () => w.terminate() };
}
