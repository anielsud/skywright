// The one queue, the one budget and the one door to the workers (kern/queue.h, kern/jobs.cpp).
//  - against the JavaScript they replaced (ref/claims.js, ref/frameBudget.js): a long made-up day of asking, answers, failures and Worlds going gives every job the same worker, or none; every
//    streamer the same milliseconds
//  - what is new: answers taken in lowest number first, a gone World's dropped and its numbers never given out again, who is more urgent goes first, when a piece of ground may be freed
//  - a broken job is refused, whatever is broken in it, never a trap; and the next one's answer is as if it had never been
import { readFileSync } from 'node:fs';
import { noWorld } from '../../src/worldK.js';
import { mulberry32 } from '../../src/noise.js';
import { STEP } from '../../src/stepClock.js';
import * as now_ from '../../src/frameBudget.js';
import * as was_ from './ref/frameBudget.js';
import { Claims } from './ref/claims.js';
import { Ground, shareable } from '../../src/ground.js';
import * as J from '../../src/jobsK.js';
import { farJob } from './ref/cityKern.js';

const A = 'assets/real/', REPO = new URL('../../', import.meta.url).pathname;
export const nodeSuite = { files: ['kern/queue.h', 'kern/jobs.cpp', 'kern/jobGround.h', 'kern/jobKinds.h', 'kern/game.cpp', 'vendor/kern/game.js', 'vendor/kern/build.js', 'src/pool.js', 'src/jobsK.js', 'src/frameBudget.js', 'tools/test/ref/claims.js', 'tools/test/ref/frameBudget.js', 'tools/test/fits.js', 'tools/test/queue.js'], headless: true };
export function cases() { return [...[1, 2, 3, 4, 8].map((n) => ({ id: `${n} workers`, n })), { id: 'the rules' }, { id: 'the budget' }, { id: 'broken jobs', cost: 6 }]; }
const ASKS = 1;

export async function runCase(c) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }), { E } = noWorld();
  if (c.n) day(E, c.n, ok); else if (c.id === 'the rules') rules(E, ok); else if (c.id === 'the budget') budget(ok); else await broken(ok); return out;
}

// ---- a day of asking, both ways
function day(E, n, ok) {
  const R = mulberry32(n * 7 + 1), int = (k) => Math.floor(R() * k), O = new Claims(n), q = E.jqNew(n), TAGS = ['low', 'tall', 'far', 'rel', 'net', 'tile', 'flora'], C = [], chunks = [], seen = { held: 0, none: 0, chunks: 0, most: 0, ended: 0, lost: 0, late: 0 }; let bad = '', at = 0, ids = 0;
  const born = () => C.push({ o: O.client(), g: E.jqBegin(q), jobs: [] }), no = (why) => { bad ||= `step ${at}: ${why}`; }; for (let k = 0; k < 4; k++) born();
  for (; at < 60000 && !bad; at++) {
    const c = C[int(C.length)], p = R(), t = int(TAGS.length);
    if (p < 0.34) { const most = [1, 1, 2, 3, 1e6][int(5)], on = R() < 0.15 ? int(n) : -1, L = on < 0 ? c.o.claim(TAGS[t], most) : c.o.claimOn(on, TAGS[t]), j = E.jqAsk(q, c.g, t, 1, on < 0 ? most : 1e6, 0, on, 0, at * 3); if (!L !== !j || (L && E.jqWorker(q, j) !== L.W.i)) no(`${TAGS[t]}: worker ${j ? E.jqWorker(q, j) : 'none'}, not ${L ? L.W.i : 'none'}`); if (j) { c.jobs.push({ j, L }); seen.held++; } else seen.none++; }
    else if (p < 0.6 && c.jobs.length) { const [b] = c.jobs.splice(int(c.jobs.length), 1); if (R() < 0.7) { if (R() < 0.3 && !E.jqBack(q, b.j, ASKS)) no('its question not heard'); if (!E.jqBack(q, b.j, 0)) no('its answer not wanted'); if (E.jqNext(q, c.g) !== b.j) no('another to be taken in'); } c.o.release(b.L); E.jqDone(q, b.j); }
    else if (p < 0.8) { const id = ++ids, w = O.chunk(id), j = E.jqAsk(q, c.g, 0, 0, 1e6, 1, -1, 0, at * 3); if (!j || E.jqWorker(q, j) !== w) no(`a chunk: worker ${E.jqWorker(q, j)}, not ${w}`); chunks.push({ id, j, c, w }); seen.chunks++; seen.most = Math.max(seen.most, O.ws[w].lay.length); }
    else if (p < 0.985 && chunks.length) { for (let k = chunks.length > 12 ? 4 : 1; k-- && chunks.length;) { const [b] = chunks.splice(int(chunks.length), 1); O.back(b.id); const wanted = !!E.jqBack(q, b.j, 0); if (wanted !== !b.c.gone) no('a chunk of a World gone, wanted'); if (!wanted) seen.late++; else if (E.jqNext(q, b.c.g) !== b.j) no('another chunk to be taken in'); } }
    else if (p < 0.992 && C.length > 1) { const [b] = C.splice(C.indexOf(c), 1); b.gone = true; b.o.stop(); E.jqEnd(q, b.g); born(); seen.ended++; }
    else if (p > 0.998) { // a worker fails: who had something there is told, once each, and gives it up
      const i = int(n); E.jqLost(q, i); const L = []; for (let j; (j = E.jqFailed(q));) L.push(j); O.lost(i); const want = []; for (const b of C) { b.jobs = b.jobs.filter((e) => { if (e.L.W.i !== i) return true; want.push(e.j); b.o.release(e.L); return false; }); } for (let k = chunks.length; k--;) if (chunks[k].w === i) { if (!chunks[k].c.gone) want.push(chunks[k].j); chunks.splice(k, 1); } want.sort((a, b) => a - b); if (want.join() !== L.join()) no(`lost with worker ${i}: ${L}, not ${want}`); seen.lost++; }
    for (let i = 0; i < n; i++) if (E.jqLoad(q, i) !== O.load(O.ws[i])) no(`worker ${i} has ${E.jqLoad(q, i)}, not ${O.load(O.ws[i])}`);
  }
  ok('every job the worker it had, or none', !bad, bad || JSON.stringify(seen)); ok('all of it happened', seen.held > 500 && seen.none > 500 && seen.chunks > 5000 && seen.most > 2 && seen.ended > 100 && seen.lost > 30 && seen.late > 20, JSON.stringify(seen)); E.jqFree(q);
}

// ---- what there was not before
function rules(E, ok) {
  const q = E.jqNew(3), g = E.jqBegin(q), h = E.jqBegin(q), chunk = (G) => E.jqAsk(q, G, 0, 0, 1e6, 1, -1, 0, 0), all = (G) => { const L = []; for (let n; (n = E.jqNext(q, G));) L.push(n); return L; };
  { const L = [0, 1, 2, 3, 4, 5].map(() => chunk(g)), M = chunk(h); ok('numbers go up', L.every((v, k) => !k || v > L[k - 1]) && M > L[5], [...L, M]); for (const k of [4, 0, 5, 2]) E.jqBack(q, L[k], 0); E.jqBack(q, M, 0); ok('answers that wait: lowest number first, each World its own', all(g).join() === [L[0], L[2], L[4], L[5]].join() && all(h).join() === String(M)); ok('an answer twice: the second is nobody\'s', !E.jqBack(q, L[0], 0)); E.jqBack(q, L[3], 3); E.jqBack(q, L[1], 2); ok('one that failed, one that can\'t: taken in like any', all(g).join() === [L[1], L[3]].join()); }
  { const a = chunk(h), b = E.jqAsk(q, h, 1, 1, 1, 0, -1, 0, 0), w = E.jqWorker(q, b); E.jqBack(q, a, 0); E.jqEnd(q, h); ok('a World gone: what it had waiting, had asked for and asks is nothing', !E.jqNext(q, h) && !E.jqBack(q, b, 0) && !chunk(h) && !E.jqHeld(q, w)); const k = E.jqBegin(q), n = chunk(k); ok('its number is not given out again, nor its jobs\'', k > h && n > b, `${h} then ${k}; ${b} then ${n}`); E.jqBack(q, n, 0); all(k); }
  { // urgency: what's behind waits, not for ever
    const ask = (what, u, t, G = g) => E.jqAsk(q, G, what, 1, 9, 0, -1, u, t), a = ask(1, 5, 0), b = ask(1, 5, 0); ok('two of three held: no more', a && b && !ask(1, 5, 1)); const no = !ask(2, 1, 2); E.jqDone(q, a); ok('one free: not for the less urgent while a more urgent one waits', no && !ask(1, 5, 3)); const c = ask(2, 1, 4); ok('but for that one', c); E.jqDone(q, b); const d = ask(1, 5, 5); ok('and then the other', d); E.jqDone(q, c); E.jqDone(q, d);
    const e = ask(1, 5, 10), f = ask(1, 5, 10); ask(3, 0, 11); E.jqDone(q, e); ok('one that asked and never came back is waited for a quarter of a second', !ask(1, 5, 12) && !ask(1, 5, 260) && ask(1, 5, 262)); E.jqDone(q, f); for (let n; (n = [0, 1, 2].map((i) => E.jqHeld(q, i)).find(Boolean));) E.jqDone(q, n);
    const k = E.jqBegin(q), x = ask(1, 5, 1000), y = ask(1, 5, 1000); ask(2, 0, 1001, k); E.jqEnd(q, k); E.jqDone(q, x); const z = ask(1, 5, 1002); ok('nor for one whose World has gone', z); E.jqDone(q, y); E.jqDone(q, z); const m = ask(1, 2, 2000), n = ask(1, 2, 2000); ask(2, 2, 2001); E.jqDone(q, m); const o = ask(1, 2, 2002); ok('as urgent as each other: who asks', o); E.jqDone(q, n); E.jqDone(q, o); }
  { // when a piece of ground may be freed
    const sent = (...L) => L.forEach((i) => E.jqSent(q, i)), did = (...L) => L.forEach((i) => E.jqDid(q, i)); sent(0, 0, 1, 2); E.jqLeaving(q, 77); sent(0, 1); E.jqLeaving(q, 78); const L = [E.jqGone(q)]; did(0, 1, 2); L.push(E.jqGone(q)); did(0); L.push(E.jqGone(q), E.jqGone(q)); did(0); L.push(E.jqGone(q)); did(1); L.push(E.jqGone(q), E.jqGone(q)); ok('a piece of ground freed once every worker has done all it was sent before the drop', L.join() === '0,0,77,0,0,78,0', L.join());
    sent(1, 1); E.jqLeaving(q, 79); const a = E.jqGone(q); E.jqLost(q, 1); ok('a worker that failed is waited for no more', !a && E.jqGone(q) === 79); }
  ok('nothing left in it', !E.jqJobs(q), E.jqJobs(q)); E.jqFree(q);
}

// ---- the milliseconds, both ways, by one clock
function budget(ok) {
  const real = performance.now, on = STEP.on, F = now_.FB, O = was_.FB, rest = F.rest, R = mulberry32(5), W = ['layout', 'city', 'roads', 'flora', 'tiles', 'later', 'far']; let clock = 5e5, bad = '', n = 0, stepped = 0, shares = new Set(); performance.now = () => clock; F.rest = null;
  const eq = (what, a, b) => { n++; if (!bad && !Object.is(a, b) && !(a == null && b == null)) bad = `${what}: ${a}, not ${b}`; };
  try {
    now_.frameBegin(); was_.frameBegin(); // (both begin with nobody having had work)
    for (let f = 0; f < 4000; f++) {
      STEP.on = f % 50 > 44; stepped += STEP.on; now_.frameBegin(); was_.frameBegin(); const heavy = [2, 9, 30, 80][Math.floor(f / 300) % 4]; let ms = 0;
      for (const w of W) { if (R() < 0.45) continue; for (let k = R() < 0.1 ? 2 : 1; k--;) { const fixed = 2 + Math.floor(R() * 5); eq(`frame ${f}, ${w}`, now_.grant(w, fixed), was_.grant(w, fixed)); const t = R() * 5; clock += t; ms += t; if (R() < 0.95) { now_.spent(w); was_.spent(w); } if (R() < 0.05) { now_.spent(w); was_.spent(w); } } }
      now_.sub('x', 1); was_.sub('x', 1); clock += R() * 4; const js = ms * (R() < 0.05 ? 0.5 : 1) + R() * heavy; eq(`frame ${f}, used`, F.used, O.used); now_.frameEnd(js); was_.frameEnd(js); for (const k of ['share', 'used', 'rest']) eq(`frame ${f}, ${k}`, F[k], O[k]); for (const k of ['share', 'used']) eq(`frame ${f}'s ${k}`, F.frame[k], O.frame[k]); const flat = (o) => JSON.stringify(Object.entries(o).sort()); eq(`frame ${f}, by whom`, flat(F.frame.by), flat(O.frame.by)); eq(`frame ${f}, sub`, flat(F.frame.sub), flat(O.frame.sub)); shares.add(F.share);
    }
  } finally { performance.now = real; STEP.on = on; F.rest = rest; now_.frameBegin(); }
  ok('every streamer the milliseconds it had, bit for bit', !bad, bad || `${n} numbers over 4000 frames`); ok('at every pace', Math.min(...shares) < 4 && Math.max(...shares) === 12 && shares.size > 1000 && stepped > 300, `${shares.size} shares from ${Math.min(...shares)} to ${Math.max(...shares)}`);
}

// ---- jobs that are broken
async function broken(ok) {
  const jobs = [], inTurn = []; { // real ones, as they were handed in
    const run = J.Runner.prototype.run, { layoutK } = await import('../../src/layout/layoutK.js'), { chunksOf, jobOf } = await import('./layoutkern.js'), { hiGrid } = await import('./layoutcheck.js'), fits = await import('./fits.js'); const got = new Map();
    J.Runner.prototype.run = function (kind, b, ext = []) { const L = got.get(kind) || got.set(kind, []).get(kind), j = { kind, b: b.slice(), ext: ext.map((e) => (e ? new Uint8Array(e.buffer || e, e.byteOffset || 0, e.byteLength).slice() : null)) }; if (L.length < 3) L.push(j); if ([J.CITY, J.LOW, J.TALL].includes(kind) && !ext.length) inTurn.push(j); return run.call(this, kind, b, ext); };
    try {
      const { dir, ix, list } = chunksOf('canyon', 4), H = hiGrid('canyon'); for (const level of ['fine', 'coarse']) layoutK(jobOf('canyon', dir, ix, list.find((e) => e.file && e.pm), level, H));
      { const file = (d) => new Uint8Array(readFileSync(`${REPO}${A}nyc/squares/${d}/-10_-1.gz`)), held = J.openSquare(file('f'), -10, -1, 1, false); for (const [far, d] of ['n', 'f', 't', 'p'].entries()) J.inPlace('square')({ z: file(d), a: -10, c: -1, far, sea: 0, names: 4000, held: far ? null : held }); }
      await fits.runCase({ id: 'built as the file says' }); await fits.runCase({ id: 'on a slope: medium' });
    } finally { J.Runner.prototype.run = run; }
    for (const L of got.values()) jobs.push(...L);
  }
  const N = 64, half = 640, H = shareable(Float32Array, (N + 1) ** 2); for (let k = 0; k < H.length; k++) H[k] = 5 + Math.sin(k); const cut = { i: 1, j: 0, segs: 4, n: 5, x0: 640, z0: 0, st: 160, H: new Float32Array(25).fill(3) }, G = Object.assign(new Ground({ H, N, half, step: 2 * half / N, Hh: null, hR: 0, hStep: 1, lsize: 0 })); G.rs = null;
  const told = J.groundIn(G, [], 640, [cut]).map((o) => ({ kind: J.GROUND, b: o.b, ext: o.ext.map((e) => (e ? new Uint8Array(new Uint8Array(e.buffer, e.byteOffset, e.byteLength)) : null)) })); jobs.push(...told);
  jobs.push({ kind: J.RAIL, b: J.block([Float64Array.of(0, 0, 640), Int32Array.of(4, 0, 3, 1), Float64Array.of(10, 10, 60, 40, 120, 60, 200, 60, 30, 300, 90, 310, 160, 330), ...Array(13).fill(null)]), ext: [] });
  const kinds = new Set(jobs.map((j) => j.kind)); ok('real jobs to break', [J.GROUND, J.CHUNK, J.SQUARE, J.CITY, J.LOW, J.TALL].every((k) => kinds.has(k)), [...kinds]);
  const R = mulberry32(3), int = (k) => Math.floor(R() * k), traps = [], ends = [0, 0, 0, 0], run = new J.Runner(), trap = /unreachable|out of bounds|RuntimeError|indirect call|divide|RangeError/, go = (what, j) => { const E = run.E, r = run.run(j.kind, j.b, j.ext); ends[r.end]++; if (r.end === J.BAD && (trap.test(r.why) || !r.why)) traps.push(`kind ${j.kind}, ${what}: ${r.why.split('\n')[0]}`); if (E && !run.E) run.run(J.GROUND, told[0].b, told[0].ext); return r; };
  const same = (a, b) => a.end === b.end && a.bufs.length === b.bufs.length && a.bufs.every((x, k) => Buffer.compare(Buffer.from(new Uint8Array(x)), Buffer.from(new Uint8Array(b.bufs[k]))) === 0);
  for (const j of jobs) {
    for (let k = 0; k < 24; k++) go('its block cut short', { ...j, b: j.b.slice(0, k < 4 ? k * 8 : int(j.b.length / 8) * 8) });
    const slots = Math.max(1, Math.min(new Int32Array(j.b.buffer, 0, 2)[0] >> 3, 16)); // (its head: a pair a slot)
    for (let k = 0; k < 60; k++) { const b = j.b.slice(), h = new Int32Array(b.buffer, 0, slots * 2), q = int(h.length); h[q] = [-1, 1, 3, 0x7fffffff, -0x80000000, j.b.length, h[q] + 8, h[q] * 2 + 1, 0x10000000][int(9)]; go(`slot ${q >> 1}'s ${q & 1 ? 'count' : 'place'} ${h[q]}`, { ...j, b }); }
    j.ext.forEach((e, q) => { if (!e) return; for (let k = 0; k < 12; k++) go(`what lies elsewhere (${q}) cut short`, { ...j, ext: j.ext.map((x, i) => (i === q ? e.slice(0, k ? int(e.length / 8) * 8 : 0) : x)) }); go(`what lies elsewhere (${q}) not there`, { ...j, ext: j.ext.map((x, i) => (i === q ? null : x)) }); });
    if (j.ext.length) go('nothing that lies elsewhere', { ...j, ext: [] });
    if (j.kind === J.SQUARE) for (let k = 0; k < 40; k++) { const e = j.ext[0].slice(); for (let q = 0; q < 3; q++) e[int(e.length)] = int(256); go('its file changed', { ...j, ext: [e] }); }
    if (j.kind === J.CHUNK) for (let k = 0; k < 120; k++) { const b = j.b.slice(), at = new Int32Array(b.buffer, 0, 1)[0], q = [16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 65][int(34)], D = new Float64Array(b.buffer, at, 73); D[q] = [NaN, -1, 1e6 - 1, 1e12, 2 ** 40 * 9, D[q] + 1e7, Infinity, 5e5][int(8)]; go(`its number ${q}: ${D[q]}`, { ...j, b }); }
  }
  for (const kind of [-1, 14, 99]) go('no such kind', { kind, b: new Uint8Array(64), ext: [] }); for (let kind = 0; kind < 14; kind++) { go('nothing in it', { kind, b: new Uint8Array(0), ext: [] }); go('noughts', { kind, b: new Uint8Array(256), ext: [] }); go('ones', { kind, b: new Uint8Array(256).fill(255), ext: [] }); }
  ok('refused, never a trap', !traps.length && ends[J.BAD] > 1000, traps.length ? `${traps.length}: ${[...new Set(traps)].slice(0, 6).join(' | ')}` : `${ends[J.BAD]} refused, ${ends[J.DONE]} done all the same, ${ends[J.ASKS]} asked, ${ends[J.CANT]} not possible`);
  { // (a city's jobs lean on its records, sent before: each city's in the order they came, then one of every other kind)
    const last = jobs.filter((j) => ![J.CITY, J.LOW, J.TALL, J.GROUND].includes(j.kind)), all = [told[0], ...inTurn, ...last], play = (r) => all.map((j) => r.run(j.kind, j.b, j.ext)), a = play(new J.Runner()), b = play(run), bad = all.flatMap((j, k) => (same(a[k], b[k]) ? [] : [`kind ${j.kind}: ended ${b[k].end} (${b[k].why}), not ${a[k].end} (${a[k].why})`])), done = a.filter((r) => r.end === J.DONE).length;
    ok('and the good ones after them as in a worker that never had any', !bad.length && done > 20, bad.length ? bad.slice(0, 4).join('; ') : `${all.length} jobs, ${done} done`); }
    // (far copies of as many tall groups as there are: six arrays each)
    const far = Array.from({ length: 40 }, (_, k) => ({ gid: 900 + k, base: 0, drop: true, data: { prm: new Float32Array(26), rings: new Int32Array(3), pts: new Int16Array(4), str: new Uint8Array(4), edges: new Int32Array(4), I: new Uint16Array(6) } })), r = run.run(J.FAR, ...Object.values(farJob({ groups: far, jobs: [], fac: [] })));
    ok('a job with 240 arrays lying elsewhere', r.end === J.DONE, r.why);
}
