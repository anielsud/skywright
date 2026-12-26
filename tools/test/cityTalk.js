// New York's jobs as the page used to ask for them, in messages (ref/cityKern.js: their bytes made, their answers read): the checks of the builder itself (citykern.js, fits.js, onepath.js) and the old
// city they are held to (ref/realCity.js). The game's are made and read by kern/cityStream.h
import { TALK, Asker, CITY, LOW, TALL, FAR, RELIEF, ASKS, CANT, BAD } from '../../src/jobsK.js';
import { cityBlock, buildBlock, farJob, reliefBlock, cityRead, cityReply, namesOf } from './ref/cityKern.js';
const LAID = 3, cat = (a, b) => { const c = new Float64Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; }; // (kern/jobKinds.h ASK_LAID)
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
TALK.city = () => new City();
