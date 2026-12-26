// (src/jobsK.js had it: the talker of the layout's chunks, for ./runtime.js, the layout as its JavaScript streamed it)
import { TALK, CHUNK, DONE } from '../../../../src/jobsK.js';
import { chunkJob, chunkRead } from '../../../../src/layout/layoutK.js';
class Layout {
  out(m) { const o = chunkJob(m), { gen, id, uid, level } = m; if (!o) throw new Error(`${id}: no job for it`); return { gen, id, uid, level, m, kind: CHUNK, ...o }; }
  in(o, r) { const { gen, id, uid, level } = o, to = { gen, id, uid, level, ms: 0 }; return r.end === DONE ? { ...to, ...chunkRead(o, r.bufs), st: { kern: 0 } } : { ...to, err: r.why }; }
}
TALK.layout = () => new Layout();
