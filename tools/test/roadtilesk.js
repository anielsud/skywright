// The roads' page side in C++ (kern/roadTiles.h, src/roadsK.js) against the JavaScript it replaced (ref/roads/page.js), over the same World, bit for bit:
//  tiles     which road, junction box and plaza is whose; along a camera's way: the jobs, array by array, in the same order; the tiles built, a step at a time; what each left out to the
//            baked layout; the lamps' posts, placed again as chunks of the layout come in; what update says
//  drawn     the two layers that draw them beside what they were over three.js meshes (ref/airlayers/): the same shown, nothing sent while nothing changes, no block left behind; a ribbon
//            wholly under the layout's drawn chunks hidden, and back; and the same at a place with no baked layout
//  dropped   where New York's new ground is: no triangle, no post of the old roads; elsewhere every one there was
//  lanes     the same in the stream pool's workers (made of handlers here, answering when told to): the same blocks, heights asked for or read there; every lane given back:
//            done, wanted now, the worker failing, the World gone mid-job
import * as THREE from 'three';
import { STEP } from '../../src/stepClock.js';
import { roadPlace, RIBBONS, STRUCTURES } from '../../src/roadsK.js';
import { Runner, GROUND, NET, BAD } from '../../src/jobsK.js';
import { WorldK } from '../../src/worldK.js';
import { streamPool } from '../../src/pool.js';
import { outOf, putIn } from '../../src/kernMod.js';
import { layerDefs } from '../../src/gfx/layers.js';
import { idsFrom } from '../../src/penIds.js';
import { buildRoadMeshes } from './ref/roads/page.js';
import { jobOf, answerOf } from './ref/roads/block.js';
import { pageCore } from './node/pagecore.mjs';
import { beside, drawn, PAGE } from './node/beside.mjs';
import { DEFS as WAS } from './ref/airlayers/defs.js';
const LAYERS = ['roads', 'roadStructures'], IDS = ['world.roadGroup.ribbons', 'world.roadGroup.structures'];
for (const f of LAYERS) { await import(`../../src/gfx/layers/${f}.js`); await import(`./ref/airlayers/${f}.js`); }
export const nodeSuite = { files: ['kern/stood.h', 'kern/roadTiles.h', 'kern/roadFlow.h', 'kern/door.h', 'src/groundDoor.js', 'kern/roads.h', 'kern/land.h', 'kern/things.h', 'kern/ground.cpp', 'kern/game.cpp', 'src/roadsK.js', 'src/roadJobs.js', 'src/jobsK.js', 'kern/jobs.cpp', 'kern/jobGround.h', 'kern/jobKinds.h', 'kern/queue.h', 'src/pool.js', 'src/roads.js', 'src/soilK.js', 'kern/scene.h', 'src/thingsK.js', ...LAYERS.map((f) => `src/gfx/layers/${f}.js`), 'tools/test/ref/roads/*.js', ...LAYERS.map((f) => `tools/test/ref/airlayers/${f}.js`), 'tools/test/node/beside.mjs', 'tools/test/node/pagecore.mjs', 'tools/test/tapecore.js', 'tools/test/roadtilesk.js'], headless: true };
const PLACES = ['islands', 'canyon', 'lauterbrunnen', 'nyc'];
export const cases = () => [...PLACES.flatMap((loc) => ['low', 'high'].map((q) => ['tiles', loc, q])), ['tiles', 'islands', 'low', true], ['lanes', 'islands', 'low'], ['lanes', 'nyc', 'low'], ['dropped', 'nyc', 'low']].map(([what, loc, q, bare]) => ({ id: `${what} ${loc} ${q}${bare ? ', no baked layout' : ''}`, what, loc, q, bare, world: loc, cost: loc === 'nyc' ? 30 : 8 }));

const same = (a, b) => a.length === b.length && !a.some((v, i) => v !== b[i] && !(v !== v && b[i] !== b[i])), str = JSON.stringify;
// a job as it was put together before: the network's points two by two as numbers, only bridges and tubes flagged
const asWas = (type, A) => { if (type !== 'net') return A; const [C, st, X, F, ...r] = A, x = r[8], z = r[9], P = X.length ? X : new Float64Array(x.length * 2); if (!X.length) for (let i = 0; i < x.length; i++) { P[i * 2] = x[i] / C[3]; P[i * 2 + 1] = z[i] / C[3]; } return [C.slice(0, 3), st, P, F.map((f) => (f & 5 ? 1 : 0)), ...r.slice(0, 8)]; };
const listen = (jobs, L, read) => { const run = jobs.run.bind(jobs); jobs.run = (type, make, here) => { L.push([type, read(type, make())]); return run(type, make, here); }; };
// what a place's own World (Low) gives another quality's roads: nothing here reads more of it than its tier
const tier = (w, q) => (q === w.qName ? w : Object.create(w, { qName: { value: q } }));
// two answers' blocks: every array of one the other's (between them, where they're lined up, there's nothing meant)
const flat = (v) => (ArrayBuffer.isView(v) ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(flat) : [[v]]), sameB = (a, b) => { if (a?.length !== b.length) return false; const [p, q] = [a, b].map((x) => flat(answerOf('tile', x.buffer))); return p.length === q.length && p.every((v, i) => same(v, q[i])); };
const near = (T, x, z) => Math.hypot(T.x - x, T.z - z);

export async function runCase(c) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }), get = document.getElementById; document.getElementById = (id) => (id === 'c' ? PAGE : get.call(document, id));
  const { worldAt } = await import('./node/world.mjs'), { world } = await worldAt(c.loc), w = tier(world, c.q), A = w.layout?.active, was = STEP.on, LY = world.layout; if (A && 'off' in A) A.off++; if (c.bare) { const K = WorldK.of(world); for (const [k, s] of [...K.at]) K.out(k, s); world.layout = null; } /* (its chunks out of the C++'s ground too: in again as they're asked for) */ /* (no chunk meshed but those asked for here) */
  try { await CASES[c.what]({ w, c, ok, add: (name, bad, why = '') => ok(name, !bad, bad || why), chunk: (k) => { A.off--; try { return A.get(k); } finally { A.off++; } } }); } finally { STEP.on = was; world.layout = LY; if (A && 'off' in A) A.off--; document.getElementById = get; idsFrom(null); }
  return out;
}

const CASES = {
  async tiles({ w, c, ok, add, chunk }) {
    const net = w.net, O = buildRoadMeshes(w, net), N = roadPlace(w, net), o = O.userData, n = N.userData, jo = [], jn = []; listen(o.jobs, jo, (t, a) => a); n.hear((kind, b) => { const t = kind === NET ? 'net' : 'tile'; jn.push([t, asWas(t, jobOf(t, b))]); }); STEP.on = true;
    // whose is what
    const T = o.tiles, U = n.tiles, no = new Map((net.junctions || []).map((B, i) => [B, i])), na = new Map((net.areas || []).map((B, i) => [B, i])); let bad = T.length === U.length ? '' : `${U.length} tiles, not ${T.length}`;
    T.forEach((t, i) => { const u = U[i]; bad ||= u.key !== t.key || u.x !== t.x || u.z !== t.z ? `tile ${i}: ${u.key}, not ${t.key}` : !same(u.roads, t.roads) ? `${t.key}: its roads` : !same(u.juncs, (t.juncs || []).map((B) => no.get(B))) ? `${t.key}: its junctions` : !same(u.plazas, (t.plazas || []).map((B) => na.get(B))) ? `${t.key}: its plazas` : ''; });
    add('the tiles', bad, `${T.length} of them, ${net.roads.length} roads, ${no.size} junctions, ${na.size} plazas`);
    // the layers over each
    const PN = await pageCore(), PO = await pageCore(); idsFrom({ reserveIds(k, m) { const [a, b] = [PN, PO].map((q) => q.gfx.reserveIds(k, m)); if (a === b) return a; (a < b ? PN : PO).gfx.reserveIds(k, Math.abs(a - b)); PN.gfx.reserveIds(k, m); return PO.gfx.reserveIds(k, m); } }); /* (the C++ draws in both: numbers neither has) */ const def = (id) => layerDefs().find((d) => d.id === id), fly = (G) => ({ world: Object.create(w, { roadGroup: { value: G } }) }), LN = [], LO = [];
    for (const id of IDS) { LN.push(await PN.layer(def(id), fly(N))); LO.push(await PO.layer(WAS.get(id), fly(O))); } const cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 1e5);
    const left = (t) => (t.skip || []).map(([k, x]) => (k === 'roads' ? [0, x] : k === 'juncs' ? [1, no.get(x)] : [2, na.get(x)])), seen = { built: 0, left: 0, again: 0, posts: 0, tiles: 0, frames: 0, kinds: new Set() }; let step = '', say = '', busy = '', lay = '', lamps = '', draw = '', idle = 0, at = 0;
    const heard = (when) => { for (; at < Math.max(jo.length, jn.length); at++) { const [a, b] = [jo[at], jn[at]]; if (!a || !b || a[0] !== b[0]) { step ||= `${when}: job ${at} ${b?.[0] ?? 'not there'}, not ${a?.[0] ?? 'there'}`; continue; } const k = a[1].findIndex((v, q) => !same(v, b[1][q])); if (k >= 0) { const v = a[1][k], u = b[1][k], i = v.findIndex((e, q) => e !== u[q]); step ||= `${when}: job ${at} (${a[0]}), array ${k}: ${u.length} numbers, not ${v.length}; ${i}: ${u[i]}, not ${v[i]}`; } seen.kinds.add(a[0]); } };
    const look = (when, whole = true) => {
      heard(when); T.forEach((t, i) => { const u = U[i]; if (t.built !== u.built) step ||= `${when}: ${t.key} ${u.built ? 'built' : 'not built'}`; if (!t.built) return; if (!same(left(t).flat(), u.left.flat())) lay ||= `${when}: ${t.key} left out ${u.left.length}, not ${left(t).length}: ${str(u.left.slice(0, 3))}, not ${str(left(t).slice(0, 3))}`; seen.left = Math.max(seen.left, left(t).length);
        const p = Float32Array.from(t.poles ? t.lampPoles : []); if (!same(p, u.posts)) { const k = p.findIndex((v, q) => v !== u.posts[q]); lamps ||= `${when}: ${t.key} ${u.posts.length / 4} posts, not ${p.length / 4}; ${k}: ${u.posts[k]}, not ${p[k]}`; } });
      if (o.busy() !== n.busy()) busy ||= `${when}: busy ${n.busy()}, not ${o.busy()}`; if (!whole) return;
      for (const t of T) if (t.lampPoles) t.lampPoles = Float32Array.from(t.lampPoles); /* (as they went to the drawing) */ for (const l of [...LN, ...LO]) l.frame({ camera: cam }); idle += LN.reduce((s, l) => s + l.frame({ camera: cam }), 0); const b = beside(drawn(PO), drawn(PN)); if (b) draw ||= `${when}: ${b}`; seen.frames++;
    };
    const go = (when, x, z, ms, within, whole) => { cam.position.set(x, 900, z); const a = o.update({ x, y: 900, z }, ms, within), b = n.update({ x, y: 900, z }, ms, within); if (!!a !== b) say ||= `${when}: ${b}, not ${a}`; look(when, whole); };
    // a way across the busiest tiles, a tile or two a step; the layout's chunks coming in under the lamps
    const S = o.structs.TILE, city = c.loc === 'nyc', full = [...T].sort((a, b) => b.roads.length - a.roads.length), s = full[city ? 60 : 0], far = full.slice(0, city ? 200 : 40).sort((a, b) => near(b, s.x, s.z) - near(a, s.x, s.z))[0], steps = city ? 12 : 24;
    for (let i = 0; i < steps; i++) { const f = i / steps, x = s.x + 137 + (far.x - s.x) * f * f, z = s.z - 91 + (far.z - s.z) * f * f; go(`step ${i}`, x, z, i % 5 === 4 ? 2 : 1, 0, i % 4 === 3); }
    // wanted now, a tile's width round; back where it began (what a tile left out: made once the layout's far off, or never)
    STEP.on = false; go('wanted now', far.x, far.z, -1, S * 0.5); go('and again', far.x + 30, far.z, -1, S * 0.5); STEP.on = true; for (let i = 0; i < 4; i++) go(`back ${i}`, s.x, s.z + i * 21, 1, 0);
    // chunks come in under posts: placed again at once, or a road's a frame
    const LY = w.layout; let came = 0; if (LY?.index.size) for (const now of [true, false]) { STEP.on = now; const was = lampsOf(T); for (const t of T.filter((q) => q.built && q.poles).sort((a, b) => b.lampPoles.length - a.lampPoles.length).slice(0, 3)) for (let k = now ? 0 : 200, n1 = 0; k < t.lampPoles.length / 4 && n1 < 2; k += 40) { const e = [...LY.index].find(([, q]) => q.ix === Math.floor(t.lampPoles[k * 4] / LY.size) && q.iz === Math.floor(t.lampPoles[k * 4 + 2] / LY.size)); if (!e || LY.active.has(e[0])) continue; n1++; if (chunk(e[0])) came++; }
      for (let i = 0; !now && i < 4000 && (i < 2 || o.busy() || n.busy()); i++) { const p = { x: s.x, y: 900, z: s.z }; o.update(p, -1, 1e-3); n.update(p, -1, 1e-3); } look(now ? 'chunks in' : 'chunks in, a road a frame'); seen.again += lampsOf(T) !== was; }
    seen.built = T.filter((t) => t.built).length; seen.posts = T.reduce((q, t) => q + (t.poles ? t.lampPoles.length / 4 : 0), 0); const told = `${seen.built} tiles built of ${T.length}`;
    add('the jobs: the same arrays, the same order, the same tiles a step', step || (jo.length > 2 ? '' : 'nothing made'), `${jo.length} jobs, ${told}`); add('what update says', say); add('and whether it has more to do', busy); add('what is left out to the layout', lay, `at most ${seen.left} of a tile`); add('the lamps', lamps, `${seen.posts} posts; ${came} chunks came in, ${seen.again} times others for it`);
    const all = drawn(PN); add('drawn as it was', draw || (all.length ? '' : 'nothing drawn'), `${all.length} drawn, looked at ${seen.frames} times`); ok('nothing sent while nothing changes', !idle, idle);
    ok('every block given and let go of', !n.fresh(RIBBONS).length && !n.fresh(STRUCTURES).length);
    // under the layout's drawn chunks: a ribbon all of whose box they cover isn't drawn, and is again
    if (LY?.sk && LY.index.size) { const K = LY.sk, L = [...LY.index.values()].map((e) => K.num(e.ix, e.iz)), up = () => { for (const l of LN) l.frame({ camera: cam }); return PN.C.shown().length; }, inAll = all.filter((d) => /^(street|path|terrain)/.test(d.mat) && d.within && (() => { const b = d.within.box, z = LY.size; for (let i = Math.floor(b[0] / z); i <= Math.floor(b[3] / z); i++) for (let j = Math.floor(b[2] / z); j <= Math.floor(b[5] / z); j++) if (!LY.index.has(keyOf(LY, i, j))) return false; return true; })()).length, n0 = up(); for (const i of L) K.E.stMark(K.p, i, 1); const n1 = up(); for (const i of L) K.E.stMark(K.p, i, 0); const n2 = up();
      ok('a ribbon wholly under drawn chunks: not drawn, then drawn again', n0 - n1 === inAll && n2 === n0, `${n0} drawn, ${n0 - n1} under chunks (${inAll} by their boxes), ${n2} after`); }
    for (const l of [...LN, ...LO]) l.end(); await new Promise((r) => setTimeout(r)); PN.gfx.flush(); add('nothing refused, nothing left', PN.C.bad[0] || PN.C.left().join()); n.dispose(); o.dispose();
    ok('disposed: it says it has nothing to do', n.update({ x: 0, y: 0, z: 0 }, 1, 1e9) === true && !n.busy() && !n.fresh(RIBBONS).length);
  },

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
const lampsOf = (T) => T.map((t) => (t.poles ? Array.from(t.lampPoles).join() : '')).join('|');
const keyOf = (LY, i, j) => { const e = LY.byIJ || (LY.byIJ = new Map([...LY.index].map(([k, q]) => [q.ix + ',' + q.iz, k]))); return e.get(i + ',' + j); };
