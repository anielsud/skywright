// The city's jobs (kern/cityStream.h) as real stream workers did them, against the same jobs done here on the page: every byte of their answers. What a worker says hangs on what it was
// sent before (records and facade programs it has aren't sent or named again), so each worker's jobs are done here in its order. A worker reads its ground from what it was sent
// (pool.js groundTo); here the job asks for its heights and the World answers. Which tiles, in what order and what is made of the answers: citystream.js, in Node.
// cityKeep: before the city is built (each worker's first MOST jobs are kept, as sent and as answered, and all there are till a tall group and far copies are among them: with one worker for the city those can come late); cityWorkerCheck: in flight, as soon as the kinds the tier has have come back.
import { CityScenery } from '../../../src/realCity.js';
import { Runner, CITY, LOW, TALL, FAR, RELIEF, ASKS, DONE } from '../../../src/jobsK.js';
import { hashArrays } from '../hash.js';

const MOST = 12, NAMES = { [LOW]: 'low tiles', [TALL]: 'tall groups', [FAR]: 'far copies', [RELIEF]: 'relief' };
let kept = null;
export function cityKeep() {
  kept = { by: new Map(), kinds: new Set(), city: null, made: 0, asked: 0, dead: '' }; const P = CityScenery.prototype, { post, told } = P;
  P.post = function (W, o, ...a) {
    kept.city ||= this; if (kept.city === this) { let L = kept.by.get(W); if (!L) kept.by.set(W, (L = [])); if (L.length < MOST || !kept.kinds.has(TALL) || !kept.kinds.has(FAR)) kept.kinds.add(o.kind), L.push({ kind: o.kind, key: o.key, b: o.b.slice(), ext: o.ext.map((e) => e.slice()), got: null }); }
    return post.call(this, W, o, ...a); };
  P.told = function (d, i) {
    if (kept.city === this) { if (d.dead) kept.dead = d.why; else { const { o, r } = d; if (r.end === ASKS) kept.asked++; else if (r.end === DONE) { kept.made++; const j = kept.by.get(this.lanes[i].W)?.findLast((q) => q.key === o.key); if (j) j.got = r.bufs.map((b) => new Uint8Array(b).slice()); } } }
    return told.call(this, d, i); };
  return () => { P.post = post; P.told = told; };
}

export async function cityWorkerCheck(T) {
  const C = T.F.world.towns?.city, all = () => [...kept.by.values()].flat(), some = (kind) => all().some((j) => j.kind === kind && j.got), late = !kept.city; if (C?.lanes && late) await T.until(() => kept.city, { what: "the city's first job sent" }); /* (a slow machine's flight begins before its workers have room for one) */ T.log(late ? 'the city had sent no job yet as the flight began' : 'the city had sent jobs as the flight began'); if (!T.check('the city and its workers', !!C?.lanes && kept?.city === C, !C ? 'no city' : !C.lanes ? 'no workers' : kept?.city === C ? '' : 'its jobs were not kept: another city sent the first (cityKeep)')) return;
  await T.until(() => kept.dead || (some(TALL) && some(FAR)), { what: 'a tall group and its far copies back from the workers' });
  const n = {}, bad = {}; let bytes = 0;
  for (const L of kept.by.values()) {
    const R = new Runner(); for (const j of L) {
      const o = { ext: j.ext }; let r = R.run(j.kind, j.b, o.ext); while (r.end === ASKS) r = R.run(j.kind, j.b, C.heights(o, r)); if (j.kind === CITY || !j.got) continue; n[j.kind] = (n[j.kind] || 0) + 1;
      const h = (bufs) => bufs.map((b) => `${b.byteLength} ${hashArrays([new Uint8Array(b)])}`), a = h(r.bufs), b = h(j.got), k = a.findIndex((s, i) => s !== b[i]); for (const g of j.got) bytes += g.byteLength;
      if (r.end !== DONE) bad[j.kind] ||= r.why || `ended ${r.end}`; else if (k >= 0 || a.length !== b.length) bad[j.kind] ||= `buffer ${k} of ${a.length}: here ${a[k]}, the worker's ${b[k]}`; } }
  for (const k of [LOW, TALL, FAR, RELIEF]) if (n[k]) T.check(`${NAMES[k]}: a worker's answer byte for byte the page's`, !bad[k], bad[k] || `${n[k]} of them`);
  if (crossOriginIsolated) T.check('the workers read their ground themselves (no heights asked)', !kept.asked, `${kept.asked} asked the page`);
  T.check('the workers still there', !kept.dead, kept.dead); return `${Object.entries(n).map(([k, v]) => `${v} ${NAMES[k]}`).join(', ')}, ${(bytes / 1e6).toFixed(1)} MB; ${kept.made} jobs in ${kept.by.size} worker(s)`;
}
