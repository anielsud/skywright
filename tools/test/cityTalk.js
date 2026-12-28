// New York's jobs as the page used to ask for them, in messages (ref/cityKern.js: their bytes made, their answers read): for fits.js's checks of the builder itself. The game's are made and read by
// kern/cityStream.h
import { TALK, CITY, LOW, TALL, FAR, RELIEF, CANT, BAD } from '../../src/jobsK.js';
import { cityBlock, buildBlock, farJob, reliefBlock, cityRead, cityReply, namesOf } from './ref/cityKern.js';
class City {
  out(m) {
    const k = m.type, o = { id: m.id, ext: [], tall: k === 'tall' };
    if (k === 'init') { this.names = namesOf(m.hdr); this.at = new Map(this.names.map((n, i) => [n, i])); return { ...o, kind: CITY, quiet: true, b: cityBlock(m) }; }
    if (k === 'far') return { ...o, kind: FAR, ...farJob(m) }; if (k === 'rel') return { ...o, kind: RELIEF, b: reliefBlock(m) };
    return { ...o, kind: o.tall ? TALL : LOW, b: buildBlock(m, this.at) };
  }
  in(o, r) {
    const { id, tall, kind } = o; if (r.end === BAD) return { id, far: kind === FAR, rel: kind === RELIEF, tall, err: r.why }; if (r.end === CANT) return { id, tall, page: true, why: r.why }; if (kind === CITY) return null;
    const a = cityRead(r.bufs), N = new Float64Array(r.bufs[1]); if (kind === FAR) return { id, far: true, outs: a }; if (kind === RELIEF) return { id, rel: true, outs: a, RS: a.RS }; return { id, tall, ...cityReply(a, this.names, N[0]) };
  }
}
TALK.city = () => new City();
