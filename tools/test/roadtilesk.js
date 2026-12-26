// The road tiles' page side (kern/roadTiles.h, src/roadsK.js) over a World:
//  dropped   where New York's new ground is: no triangle, no post of the old roads; elsewhere every one there was
//  lanes     made in the stream pool's workers (made of handlers here, answering when told to): the same blocks as in place, heights asked for or read there; every lane given back:
//            done, wanted now, the worker failing, the World gone mid-job
import { STEP } from '../../src/stepClock.js';
import { roadPlace, RIBBONS, STRUCTURES } from '../../src/roadsK.js';
import { Runner, GROUND, NET, BAD } from '../../src/jobsK.js';
import { WorldK } from '../../src/worldK.js';
import { streamPool } from '../../src/pool.js';
import { outOf, putIn } from '../../src/kernMod.js';
import { answerOf } from './node/roadblock.mjs';
export const nodeSuite = { files: ['kern/stood.h', 'kern/roadTiles.h', 'kern/roadFlow.h', 'kern/door.h', 'src/groundDoor.js', 'kern/roads.h', 'kern/land.h', 'kern/things.h', 'kern/ground.cpp', 'kern/game.cpp', 'src/roadsK.js', 'src/roadJobs.js', 'src/jobsK.js', 'kern/jobs.cpp', 'kern/jobGround.h', 'kern/jobKinds.h', 'kern/queue.h', 'src/pool.js', 'src/roads.js', 'src/soilK.js', 'kern/scene.h', 'src/thingsK.js', 'tools/test/node/roadblock.mjs', 'tools/test/roadtilesk.js'], headless: true };
export const cases = () => [['lanes', 'islands', 'low'], ['lanes', 'nyc', 'low'], ['dropped', 'nyc', 'low']].map(([what, loc, q]) => ({ id: `${what} ${loc} ${q}`, what, loc, q, world: loc, cost: loc === 'nyc' ? 30 : 8 }));

const same = (a, b) => a.length === b.length && !a.some((v, i) => v !== b[i] && !(v !== v && b[i] !== b[i]));
// what a place's own World (Low) gives another quality's roads: nothing here reads more of it than its tier
const tier = (w, q) => (q === w.qName ? w : Object.create(w, { qName: { value: q } }));
// two answers' blocks: every array of one the other's (between them, where they're lined up, there's nothing meant)
const flat = (v) => (ArrayBuffer.isView(v) ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(flat) : [[v]]), sameB = (a, b) => { if (a?.length !== b.length) return false; const [p, q] = [a, b].map((x) => flat(answerOf('tile', x.buffer))); return p.length === q.length && p.every((v, i) => same(v, q[i])); };
const near = (T, x, z) => Math.hypot(T.x - x, T.z - z);

export async function runCase(c) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) });
  const { worldAt } = await import('./node/world.mjs'), { world } = await worldAt(c.loc), w = tier(world, c.q), A = w.layout?.active, was = STEP.on; if (A && 'off' in A) A.off++; /* (no chunk meshed) */
  try { await CASES[c.what]({ w, ok, add: (name, bad, why = '') => ok(name, !bad, bad || why) }); } finally { STEP.on = was; if (A && 'off' in A) A.off--; }
  return out;
}

const CASES = {
  // where the new ground's squares are (kern/squares.h): no triangle, no post; everywhere else what there was
  async dropped({ w, ok }) {
    const net = w.net, SIDE = 400, KIND = RIBBONS | STRUCTURES; STEP.on = true; let full = null, map = null;
    const make = (on) => {
      const U = roadPlace(w, net).userData, E = WorldK.of(w).E; full ||= [...U.tiles].sort((a, b) => b.roads.length - a.roads.length)[60]; map ||= { a: Math.floor(full.x / SIDE), c: Math.floor(full.z / SIDE) - 5, na: 9, nc: 11 }; const { a, c, na, nc } = map, tri = new Map(), far = new Map(), posts = new Set(); let blocks = 0;
      if (on) { const p = putIn(E, new Uint8Array(na * nc).fill(1)); E.squareIndex(a, c, na, nc, p); E.hfree(p); }
      for (let i = 0; i < 8; i++) { U.update({ x: full.x, y: 500, z: full.z }, 1, 0); for (const q of U.fresh(KIND)) if (q.at) { blocks++; const B = outOf(E, Uint8Array, q.at, q.bytes), h = new Int32Array(B.buffer, 0, 256), at = (T, s) => new T(B.buffer, h[s * 2], h[s * 2 + 1]);
        for (let s = 8; s <= 80; s += 8) { const n = h[s * 2 + 1]; if (!n) continue; const P = at(Float32Array, s), add = (I, L) => { for (let k = 0; k < I.length; k += 3) { const [x, y, z] = [I[k], I[k + 1], I[k + 2]]; if (x === y && y === z) continue; const v = [x, y, z].flatMap((e) => [P[e * 3], P[e * 3 + 1], P[e * 3 + 2]]); L.set(q.tile + ':' + s + ':' + v.join(), [(v[0] + v[3] + v[6]) / 3, (v[2] + v[5] + v[8]) / 3]); } }; add(at(n / 3 > 65535 ? Uint32Array : Uint16Array, s + 5), tri); if (s >= 64 && h[(s + 3) * 2 + 1]) add(at(Uint32Array, s + 3), far); } } U.took(KIND); }
      U.tiles.forEach((t, i) => { if (t.built) for (let k = 0; k < t.posts.length; k += 4) posts.add([i, ...t.posts.subarray(k, k + 4)].join()); }); const built = U.tiles.flatMap((t, i) => (t.built ? [i] : [])).join(); if (on) E.squareForget(); U.dispose(); return { tri, far, posts, blocks, built };
    };
    const old = make(false), now = make(true), out = (x, z) => Math.max(map.a * SIDE - x, x - (map.a + map.na) * SIDE, map.c * SIDE - z, z - (map.c + map.nc) * SIDE); // (how far outside the squares)
    const over = (M) => [...M.values()].filter(([x, z]) => out(x, z) < -1e-3).length, more = (A, B) => [...B.keys()].filter((k) => !A.has(k)).length, lost = (A, B) => { let n = 0; for (const [k, [x, z]] of A) if (out(x, z) > 40 && !B.has(k)) n++; return n; }, P = (S) => [...S].map((k) => k.split(',').map(Number)), pOver = (S) => P(S).filter((p) => out(p[1], p[3]) < 0).length;
    ok('the same tiles are made', now.built === old.built && old.blocks > 3, `${old.built.split(',').length} tiles, ${old.blocks} blocks, then ${now.blocks}`);
    ok('no triangle of the old roads over the squares', !over(now.tri) && !over(now.far) && over(old.tri) > 1000, `${over(now.tri)} and ${over(now.far)} far; before, ${over(old.tri)} and ${over(old.far)}`); ok('all of them elsewhere, and none that was not there', !lost(old.tri, now.tri) && !more(old.tri, now.tri) && old.tri.size - over(old.tri) > 1000, `${lost(old.tri, now.tri)} of ${old.tri.size - over(old.tri)} lost, ${more(old.tri, now.tri)} new`);
    ok('no post over them, the rest where they were', !pOver(now.posts) && pOver(old.posts) > 5 && old.posts.size - pOver(old.posts) > 5 && now.posts.size === old.posts.size - pOver(old.posts) && [...now.posts].every((p) => old.posts.has(p)), `${now.posts.size} of ${old.posts.size}, ${pOver(old.posts)} over them before`);
  },

  async lanes({ w, ok, add }) {
    const net = w.net, mail = [], made = []; let deaf = false; /* (deaf: it hasn't the ground, and says nothing of it) */
    class Fake { constructor() { this.G = []; this.run = new Runner(); made.push(this); } postMessage(m, tr = []) { if (m.kind === GROUND) { this.G.push(m); if (!deaf) say(this.run.run(GROUND, m.b, m.ext)); return; } for (const b of tr) if (!(b instanceof ArrayBuffer)) throw new Error('not to be sent'); mail.push([this, structuredClone(m, { transfer: tr })]); } terminate() {}
      take(m) { const r = this.run.run(m.kind, m.b, m.ext); seen.push([m.kind === NET ? 'net' : 'tile', ['done', 'ask', 'cant', 'err'][r.end], r.bufs[0]?.byteLength]); this.onmessage({ data: answered(m, r) }); }
      afresh() { this.run = new Runner(); this.G.length = 0; } }
    const say = (r) => { if (r.end) throw new Error('the ground: ' + r.why); }, answered = (m, r) => ({ n: m.n, r: { ...r, ms: 0 }, kd: m.kd, tq: 0, ts: 0, te: 0, wb: 0, wbk: {}, wbn: {}, wn: 0 }); /* (as streamWorker.js answers) */
    const seen = [], post = () => { for (const [W, m] of mail.splice(0)) W.take(m); }, P = () => streamPool().ws, isHeld = (W) => { const Q = streamPool(); return Q.E.jqHeld(Q.q, W.i) !== 0; }, held = () => P().filter(isHeld).length, Was = globalThis.Worker;
    const T0 = roadPlace(w, net).userData, full = [...T0.tiles].sort((a, b) => b.roads.length - a.roads.length)[w.net.roads.length > 9000 ? 60 : 0], cam = { x: full.x, y: 500, z: full.z };
    // the tiles as made in place
    const blocks = (U) => { const L = U.fresh(RIBBONS | STRUCTURES), r = L.filter((q) => q.at).map((q) => [q.tile, outOf(U.E, Uint8Array, q.at, q.bytes)]); U.took(RIBBONS | STRUCTURES); return r; }; STEP.on = true; const want = new Map(); for (let i = 0; i < 3; i++) { T0.update(cam, 1, 0); for (const [t, b] of blocks(T0)) want.set(t, b); } STEP.on = false; const T0at = T0.tiles.map((t) => ({ x: t.x, z: t.z })); T0.dispose();
    const apart = (U, got) => { for (const [t, b] of blocks(U)) got.set(t, b); };
    try {
      globalThis.Worker = Fake; ok('a pool of them', P().length > 1 && made.length === P().length, `${P().length}`);
      for (const how of ['the ground there', 'every height asked for']) {
        deaf = how !== 'the ground there'; for (const W of P()) W.groundOf = null; for (const W of made) W.afresh(); seen.length = 0; const U = roadPlace(w, net).userData, got = new Map(); let most = 0, waits = 0, n = 0; U.update(cam, 1e9, 0); const one = mail.length; const sent = mail.reduce((s, [, m]) => s + m.b.byteLength, 0);
        for (; n < 400 && got.size < want.size; n++) { most = Math.max(most, held()); post(); U.update(cam, 1e9, 0); waits++; apart(U, got); } const bad = [...want].find(([t, b]) => !got.has(t) || !sameB(got.get(t), b));
        add(`${how}: the same blocks as made in place`, bad ? `tile ${bad[0]}: ${got.get(bad[0])?.length ?? 'none'} bytes, not ${bad[1].length}` : want.size < 2 ? 'too few to tell' : seen.some((s) => s[1] === 'err') ? 'a job failed' : '', `${want.size} tiles of ${[...want.values()].map((b) => b.length)} bytes, ${waits} turns, the network's job ${sent} bytes, ${seen.filter((s) => s[1] === 'ask').length} times asked`);
        ok(`${how}: one job at a time, one block a message`, one === 1 && most === 1, `${one} sent at first, ${most} lanes held at most`); if (deaf) ok('and it did ask', seen.some((s) => s[1] === 'ask')); else ok('and it read them', !seen.some((s) => s[1] === 'ask' && s[0] === 'net'));
        /* (mid-job) */ U.update(cam, 1e9, 0); const mid = held(); U.dispose(); ok(`${how}: the World gone mid-job, its lane given back`, mid === 1 && !held(), `${mid} held, then ${held()}`); post(); ok('and what comes after is nobody\'s', U.update(cam, 1e9, 0) === true && !held());
      }
      deaf = false; { // wanted now, with a worker at it: made here at once
        const at = [...want.keys()][0], M = T0at[at], U = roadPlace(w, net).userData; U.update(cam, 1e9, 0); const h0 = held(), all = U.update(cam, 0, 10 + near(M, cam.x, cam.z)); /* (from where it was made: what it leaves out goes by that) */ ok('wanted now while a worker has it: made on the page, the lane given back', h0 === 1 && all === true && U.tiles[at].built && held() <= 1, `${h0} held, built ${U.tiles[at].built}`); const got = new Map(); apart(U, got); add('and the same block', !got.has(at) || !sameB(got.get(at), want.get(at)) ? 'another' : ''); post(); U.update(cam, 1e9, 0);
        // the test stepper comes on mid-job: in place
        U.update(cam, 1e9, 0); const h1 = held(); STEP.on = true; const b0 = U.tiles.filter((t) => t.built).length; U.update(cam, 1, 0); ok('the stepper on mid-job: its tile built in place, the lane given back', !held() && U.tiles.filter((t) => t.built).length > b0, `${h1} held, then ${held()}`); STEP.on = false; U.dispose(); post();
      }
      { // a worker that fails: the roads go on, on the page
        const warn = console.warn; let said = 0; console.warn = () => { said++; }; try {
          const U = roadPlace(w, net).userData; U.update(cam, 1e9, 0); mail.splice(0); const W = P().find(isHeld), h0 = held(); W.w.onerror({ message: 'gone' }); ok('a worker gone: its lane given back', h0 === 1 && !held() && said); U.update(cam, -1, 0); for (let i = 0; i < 20 && !U.tiles[full.i].built; i++) U.update(cam, -1, 0); ok('and the tile made on the page', U.tiles[full.i].built && !mail.length); U.dispose();
          const V = roadPlace(w, net).userData; V.update(cam, 1e9, 0); const [[Q, m]] = mail.splice(0); Q.onmessage({ data: answered(m, { end: BAD, bufs: [], why: 'made up' }) }); V.update(cam, -1, 0); ok('a job that failed there: made here, the lane given back', said > 1 && V.tiles.some((t) => t.built || V.known) && held() <= 1, `${held()} held`); V.dispose(); ok('and none held at the end', !held());
        } finally { console.warn = warn; } }
    } finally { STEP.on = false; if (Was) globalThis.Worker = Was; else delete globalThis.Worker; streamPool(); mail.length = 0; }
  },
};
