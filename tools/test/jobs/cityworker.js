// The city's jobs (kern/cityStream.h) as real stream workers did them, against the same jobs done here on the page: every byte of their answers. A worker reads its ground from what
// it was sent (pool.js groundTo); here the job asks for its heights and the World answers. Which tiles, in what order and what is made of the answers: citystream.js, in Node.
// cityKeep: before the city is built (the first few jobs of each kind are kept, as sent and as answered); cityWorkerCheck: once it has streamed.
import { CityScenery } from '../../../src/realCity.js';
import { Runner, CITY, LOW, TALL, FAR, RELIEF, ASKS, DONE } from '../../../src/jobsK.js';
import { hashArrays } from '../hash.js';

const EACH = 3, NAMES = { [LOW]: 'low tiles', [TALL]: 'tall groups', [FAR]: 'far copies', [RELIEF]: 'relief' };
let kept = null;
export function cityKeep() {
  kept = { init: null, jobs: new Map(), city: null, made: 0, asked: 0 }; const P = CityScenery.prototype, { post, told } = P, copy = (o) => ({ kind: o.kind, b: o.b.slice(), ext: o.ext.map((a) => a.slice()) });
  P.post = function (W, o, ...a) {
    if (kept.city && kept.city !== this) return post.call(this, W, o, ...a); kept.city = this;
    if (o.kind === CITY) kept.init ||= copy(o); else if (!kept.jobs.has(o.key) && [...kept.jobs.values()].filter((j) => j.kind === o.kind).length < EACH) kept.jobs.set(o.key, { ...copy(o), got: null });
    return post.call(this, W, o, ...a); };
  P.told = function (d, i) { if (!d.dead && kept.city === this) { if (d.r.end === ASKS) kept.asked++; else if (d.r.end === DONE) kept.made++; } const j = !d.dead && kept.city === this && kept.jobs.get(d.o.key); if (j && d.r.end === DONE) j.got = d.r.bufs.map((b) => new Uint8Array(b).slice()); return told.call(this, d, i); };
  return () => { P.post = post; P.told = told; };
}

export async function cityWorkerCheck(T) {
  const C = T.F.world.towns?.city; if (!T.check('the city and its workers', !!C?.lanes && kept?.city === C && !!kept.init, !C ? 'no city' : C.lanes ? 'its jobs were not kept (cityKeep)' : 'no workers')) return;
  const R = new Runner(), out = []; let r = R.run(CITY, kept.init.b, kept.init.ext); T.check('the builder set up here as in a worker', r.end === DONE, r.why);
  for (const kind of [LOW, TALL, FAR, RELIEF]) {
    const L = [...kept.jobs.values()].filter((j) => j.kind === kind && j.got); if (!L.length) { if (kind !== RELIEF) T.check(`${NAMES[kind]} made in the workers`, false, 'none'); continue; }
    let bad = '', bytes = 0, asked = 0; for (const j of L) {
      const o = { ext: j.ext }; r = R.run(kind, j.b, o.ext); while (r.end === ASKS) { asked++; r = R.run(kind, j.b, C.heights(o, r)); }
      const h = (bufs) => bufs.map((b) => `${b.byteLength} ${hashArrays([new Uint8Array(b)])}`), a = h(r.bufs), b = h(j.got), k = a.findIndex((s, i) => s !== b[i]); for (const g of j.got) bytes += g.byteLength;
      if (r.end !== DONE) bad ||= r.why || `ended ${r.end}`; else if (k >= 0 || a.length !== b.length) bad ||= `buffer ${k} of ${a.length}: here ${a[k]}, the worker's ${b[k]}`; }
    T.check(`${NAMES[kind]}: a worker's answer byte for byte the page's`, !bad, bad); out.push(`${L.length} ${NAMES[kind]} (${(bytes / 1e6).toFixed(1)} MB, ${asked} asked for heights here)`); }
  const { made, asked: asks } = kept; if (crossOriginIsolated) T.check('the workers read their ground themselves (no heights asked)', !asks, `${asks} asked the page`);
  T.check('the workers still there', C.g > 0 && made > 0, `${made} jobs made in them`); return `${out.join('; ')}; ${made} jobs in the workers`;
}
