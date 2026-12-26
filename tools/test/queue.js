// The one queue, the one budget and the one door to the workers (kern/queue.h, kern/jobs.cpp).
//  - the budget: the streamers' share of light, full and slow frames
//  - answers taken in lowest number first, a gone World's dropped and its numbers never given out again, who is more urgent goes first, when a piece of ground may be freed
//  - a broken job is refused, whatever is broken in it, never a trap; and the next one's answer is as if it had never been
import { readFileSync } from 'node:fs';
import { noWorld } from '../../src/worldK.js';
import { mulberry32 } from '../../src/noise.js';
import { STEP } from '../../src/stepClock.js';
import * as now_ from '../../src/frameBudget.js';
import { Ground, shareable } from '../../src/ground.js';
import * as J from '../../src/jobsK.js';
import { farJob } from './ref/cityKern.js';

const A = 'assets/real/', REPO = new URL('../../', import.meta.url).pathname;
export const nodeSuite = { files: ['kern/queue.h', 'kern/jobs.cpp', 'kern/jobGround.h', 'kern/jobKinds.h', 'kern/game.cpp', 'vendor/kern/game.js', 'vendor/kern/build.js', 'src/pool.js', 'src/jobsK.js', 'src/frameBudget.js', 'tools/test/fits.js', 'tools/test/queue.js'], headless: true };
export function cases() { return [{ id: 'the rules' }, { id: 'the budget' }, { id: 'broken jobs', cost: 6 }]; }

export async function runCase(c) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }), { E } = noWorld();
  if (c.id === 'the rules') rules(E, ok); else if (c.id === 'the budget') budget(ok); else await broken(ok); return out;
}

// ---- the queue's rules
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

// ---- the milliseconds, by a made-up clock
function budget(ok) {
  const real = performance.now, on = STEP.on, F = now_.FB, rest = F.rest, W = ['layout', 'city', 'roads', 'flora', 'tiles', 'later', 'far']; let clock = 5e5; performance.now = () => clock; F.rest = null;
  const run = (frames, busy) => { let least = Infinity; for (let f = 0; f < frames; f++) { now_.frameBegin(); let ms = 0; for (const w of W) { least = Math.min(least, now_.grant(w, 4)); clock += 0.5; ms += 0.5; now_.spent(w); } clock += busy; now_.frameEnd(ms + busy); } return { share: F.share, least }; };
  try {
    STEP.on = false; const light = run(200, 1), full = run(200, 12), slow = run(200, 60), stepped = (STEP.on = true, now_.grant('city', 3));
    ok('light frames leave the streamers plenty', light.share > 8, `${light.share} ms`); ok('nearly full ones less', full.share < 5, `${full.share} ms`); ok('frames slow anyway their most', slow.share === 12, `${slow.share} ms`); ok('and every streamer some', light.least > 0 && full.least > 0, `${light.least}, ${full.least}`); ok('under the test stepper each gets what it asked', stepped === 3, stepped);
  } finally { performance.now = real; STEP.on = on; F.rest = rest; now_.frameBegin(); }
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
