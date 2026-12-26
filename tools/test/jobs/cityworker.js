// The city's jobs (kern/cityStream.h) as real stream workers did them, against the same jobs done here on the page: every byte of their answers. What a worker says hangs on what it was
// sent before (records and facade programs it has aren't sent or named again), so each worker's jobs are done here in its order. A worker reads its ground from what it was sent
// (pool.js groundTo); here the job asks for its heights and the World answers. Which tiles, in what order and what is made of the answers: citystream.js, in Node.
// cityKeep: before the city is built (each worker's first MOST jobs are kept, as sent and as answered, and all there are till a tall group and far copies are among them: with one worker for the city those can come late); cityWorkerCheck: in flight, as soon as the kinds the tier has have come back.
import { ASK } from '../../../src/worldK.js';
import { CREW } from '../../../src/crewK.js';
import { streamPool } from '../../../src/pool.js';
import { Runner, CITY, LOW, TALL, FAR, RELIEF, ASKS, DONE } from '../../../src/jobsK.js';
import { hashArrays } from '../hash.js';

const MOST = 12, NAMES = { [LOW]: 'low tiles', [TALL]: 'tall groups', [FAR]: 'far copies', [RELIEF]: 'relief' };
const LAID = 3; // (kern/jobKinds.h ASK_LAID: a height of the layout's surface)
let kept = null;
export function cityKeep() {
  kept = { by: new Map(), kinds: new Set(), world: null, made: 0, asked: 0, dead: '' }; const pool = streamPool(), C = ASK.crew, { post } = C, { back, told } = CREW, send = pool?.post; let of = null; if (!pool) return () => {};
  C.post = function (o, w) { of = w; try { return post.call(this, o, w); } finally { of = null; } };
  pool.post = function (W, n, o, ...a) { // (a job of the city's, before its bytes go)
    if (of && (n || o.kind === CITY) && o.kind >= CITY && o.kind <= RELIEF) { kept.world ||= of; if (kept.world === of) { let L = kept.by.get(W); if (!L) kept.by.set(W, (L = [])); const again = L.findLast((j) => j.key === n); if (!again && (L.length < MOST || !kept.kinds.has(TALL) || !kept.kinds.has(FAR))) kept.kinds.add(o.kind), L.push({ kind: o.kind, key: n, b: o.b.slice(), ext: o.ext.map((e) => e.slice()), got: null }); } }
    return send.call(this, W, n, o, ...a); };
  CREW.back = function (q, n, r) { for (const L of kept.by.values()) { const j = L.findLast((v) => v.key === n); if (!j) continue; if (r.end === ASKS) kept.asked++; else if (r.end === DONE) { kept.made++; j.got ||= r.bufs.map((b) => new Uint8Array(b).slice()); } } return back.call(this, q, n, r); };
  CREW.told = function (d, ...a) { if (d.dead) kept.dead = d.why; return told.call(this, d, ...a); };
  return () => { C.post = post; delete pool.post; CREW.back = back; CREW.told = told; };
}
// the heights a job asked for, on the end of all it has had
function heights(W, o, r) {
  const Q = new Float64Array(r.bufs[0]), h = new Float64Array(Q.length / 3), cat = (a, b) => { const c = new Float64Array((a?.length || 0) + b.length); if (a) c.set(a); c.set(b, a?.length || 0); return c; }; for (let k = 0; k < h.length; k++) h[k] = (Q[k * 3 + 2] === LAID ? W.layout : W).heightAt(Q[k * 3], Q[k * 3 + 1]); return (o.ext = [cat(o.ext[0], Q), cat(o.ext[1], h)]);
}

export async function cityWorkerCheck(T) {
  const W = T.F.world, C = W.towns?.city, pool = streamPool(), all = () => [...kept.by.values()].flat(), some = (kind) => all().some((j) => j.kind === kind && j.got), late = !kept.world; if (C && pool && late) await T.until(() => kept.world, { what: "the city's first job sent" }); /* (a slow machine's flight begins before its workers have room for one) */ T.log(late ? 'the city had sent no job yet as the flight began' : 'the city had sent jobs as the flight began'); if (!T.check('the city and its workers', !!C && !!pool && kept.world === W, !C ? 'no city' : !pool ? 'no workers' : kept.world === W ? '' : 'its jobs were not kept: another World\'s sent the first (cityKeep)')) return;
  await T.until(() => kept.dead || (some(TALL) && some(FAR)), { what: 'a tall group and its far copies back from the workers' });
  const n = {}, bad = {}; let bytes = 0;
  for (const L of kept.by.values()) {
    const R = new Runner(); for (const j of L) {
      const o = { ext: j.ext }; let r = R.run(j.kind, j.b, o.ext); while (r.end === ASKS) r = R.run(j.kind, j.b, heights(W, o, r)); if (j.kind === CITY || !j.got) continue; n[j.kind] = (n[j.kind] || 0) + 1;
      const h = (bufs) => bufs.map((b) => `${b.byteLength} ${hashArrays([new Uint8Array(b)])}`), a = h(r.bufs), b = h(j.got), k = a.findIndex((s, i) => s !== b[i]); for (const g of j.got) bytes += g.byteLength;
      if (r.end !== DONE) bad[j.kind] ||= r.why || `ended ${r.end}`; else if (k >= 0 || a.length !== b.length) bad[j.kind] ||= `buffer ${k} of ${a.length}: here ${a[k]}, the worker's ${b[k]}`; } }
  for (const k of [LOW, TALL, FAR, RELIEF]) if (n[k]) T.check(`${NAMES[k]}: a worker's answer byte for byte the page's`, !bad[k], bad[k] || `${n[k]} of them`);
  if (crossOriginIsolated) T.check('the workers read their ground themselves (no heights asked)', !kept.asked, `${kept.asked} asked the page`);
  T.check('the workers still there', !kept.dead, kept.dead); return `${Object.entries(n).map(([k, v]) => `${v} ${NAMES[k]}`).join(', ')}, ${(bytes / 1e6).toFixed(1)} MB; ${kept.made} jobs in ${kept.by.size} worker(s)`;
}
