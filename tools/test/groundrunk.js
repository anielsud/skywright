// The ground's streaming in C++ (kern/squareRun.h, laying.h, roadFlow.h) beside the JavaScript it was (ref/ground/), all of it at once: the new roads' squares, the layout's chunks outside them and
// the road tiles, over one flight at New York from the squares out over New Jersey's chunks and back, by the same clock, files and workers' answers coming late and in the same order:
//   asked      every file fetched and every message to a worker (which one, what kind, its bytes), each in the same order, frame by frame
//   states     each chunk's level and whether it is drawn, each square's, each road tile's; the first view's progress
//   ground     heights and kinds on a grid about the camera
//   drawn      every drawing the layers of the three have shown, by its bytes
// and, of the new alone: a stored file that is missing, or of another game, stops the load and is named (broken); in flight it is said, and the flight goes on.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { STEP } from '../../src/stepClock.js';
import { FB, frameBegin } from '../../src/frameBudget.js';
import { WorldK, noWorld } from '../../src/worldK.js';
import { streamPool } from '../../src/pool.js';
import { Runner, GROUND, NET } from '../../src/jobsK.js';
import { mulberry32 } from '../../src/noise.js';
import { lookU } from '../../src/matLook.js';
import { layerDefs } from '../../src/gfx/layers.js';
import { idsFrom } from '../../src/penIds.js';
import * as SqNow from '../../src/squares.js';
import * as LayNow from '../../src/layout/runtime.js';
import * as RoadNow from '../../src/roadsK.js';
import * as SqWas from './ref/ground/squares.js';
import * as LayWas from './ref/ground/runtime.js';
import * as RoadWas from './ref/ground/roadsK.js';
import './ref/ground/layoutTalk.js';
import { pageCore } from './node/pagecore.mjs';
import { drawn, PAGE } from './node/beside.mjs';
import { sinesAsBaked } from './node/sines.mjs';
for (const f of ['layout', 'squares', 'roads', 'roadStructures', 'layoutStructures']) await import(`../../src/gfx/layers/${f}.js`);

export const nodeSuite = { files: ['src/soilK.js', 'kern/scene.h', 'kern/laying.h', 'kern/squareRun.h', 'kern/roadFlow.h', 'kern/door.h', 'kern/headJson.h', 'kern/stream.h', 'kern/squareStream.h', 'kern/roadTiles.h', 'kern/queue.h', 'kern/jobs.cpp', 'kern/game.cpp', 'src/squares.js', 'src/layout/runtime.js', 'src/roadsK.js', 'src/groundDoor.js', 'src/doors.js', 'src/pool.js', 'src/jobsK.js', 'tools/test/ref/ground/*.js', 'tools/test/node/pagecore.mjs', 'tools/test/groundrunk.js'], headless: true };
export const cases = () => [...['low', 'high'].map((q) => ({ id: `there and back ${q}`, what: 'flight', q })), { id: 'files missing', what: 'lost', q: 'low' }].map((c) => ({ ...c, loc: 'nyc', world: 'nyc', cost: 40 }));

const REPO = new URL('../../', import.meta.url), S = 500, AT = [-18, 14], IDS = ['world.layout.group', 'world.squares', 'world.roadGroup.ribbons', 'world.roadGroup.structures', 'world.layout.structures'];
const hash = (b) => createHash('md5').update(b instanceof ArrayBuffer || b instanceof SharedArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength)).digest('hex').slice(0, 12), str = JSON.stringify, tick = () => new Promise((r) => setTimeout(r));
const KINDS = ['ground', 'chunk', 'square', 'net', 'tile'], WAYS = { was: [SqWas, LayWas, RoadWas], now: [SqNow, LayNow, RoadNow] };

export async function runCase(c) { sinesAsBaked();
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }), { worldAt } = await import('./node/world.mjs'), { world } = await worldAt('nyc'), K = WorldK.of(world);
  const kept = [world.squares, world.layout, world.roadGroup, world.qName, performance.now, globalThis.fetch, globalThis.Worker, FB.rest, STEP.on, document.getElementById, console.error, console.warn], out0 = () => { for (const [k, q] of [...K.at]) K.out(k, q); };
  document.getElementById = (id) => (id === 'c' ? PAGE : kept[9].call(document, id)); out0(); STEP.on = false; world.qName = c.q;
  try { if (c.what === 'flight') { const A = await fly(world, WAYS.was, out0), B = await fly(world, WAYS.now, out0); same(A, B, ok); } else await lost(world, ok, out0); }
  finally { out0(); if (kept[6]) globalThis.Worker = kept[6]; else delete globalThis.Worker; streamPool(); [world.squares, world.layout, world.roadGroup, world.qName, performance.now, globalThis.fetch, , FB.rest, STEP.on, document.getElementById, console.error, console.warn] = kept; idsFrom(null); }
  return out;
}

// what is on the disk, unpacked where the page would unpack it (a promise fewer), kept for the next time it is asked for
const disk = new Map(), read = (u) => { const f = String(u).split('?')[0]; let b = disk.get(f); if (!b) { b = readFileSync(new URL(f, REPO)); disk.set(f, b); } return b; };
// the page round it: files that come when told to, workers that answer when told to; said: all that was asked, in order. gone(file): 404, or false
function around(said, gone = () => false) {
  const files = [], mail = [], hands = [], before = globalThis.fetch; let i = 0;
  globalThis.fetch = (u, o) => { if (!/assets\/real\/nyc\/(layout|squares)\/|^src\/layout\/|^vendor\/layout\//.test(String(u))) return before(u, o); /* (a layer's picture, or the like) */ said.push(`file ${String(u).split('?')[0]}`); return new Promise((yes) => { files.push(() => { const no = gone(String(u)); yes(no ? { ok: false, status: 404, url: u } : { ok: true, status: 200, url: u, arrayBuffer: async () => { const b = read(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, text: async () => read(u).toString(), json: async () => JSON.parse(read(u)) }); }); }); };
  globalThis.Worker = class { constructor() { this.i = i++; this.run = new Runner(); hands.push(this); } terminate() {}
    postMessage(m, tr = []) { const big = (a) => (a ? `${a.byteLength}${a.byteLength < 4e6 ? ':' + hash(a) : ''}` : '-'); said.push(`worker ${this.i} ${KINDS[m.kind]} ${big(m.b)} ${m.ext.map((a) => big(unnamed(a))).join(' ')}`); const o = structuredClone(m, { transfer: tr }); if (m.kind === GROUND) { const r = this.run.run(GROUND, o.b, o.ext); if (r.end) throw new Error(r.why); return; } mail.push([this, o]); }
    take(m) { const r = (m.kind === NET ? new Runner() : this.run).run(m.kind, m.b, m.ext); this.onmessage({ data: { n: m.n, r: { ...r, ms: 0 }, kd: m.kd, tq: 0, ts: 0, te: 0, wb: 0, wbk: {}, wbn: {}, wn: 0 } }); } };
  return { files, mail, before, end() { for (const W of hands) W.run = null; } }; /* (end: 160 MB each, held as long as anything holds the pool they were in: 1.3 GB, 2026-12) */
}
// (a square that is in is told of as it lies there, with the number it was given as it was put in (kern/squares.h Head uid), where its answer was sent on before: whoever gets it gives it one of its own)
function unnamed(a) { if (!a || a.byteLength < 128 || new Uint32Array(a.buffer || a, a.byteOffset || 0, 1)[0] !== 0x31515357) return a; const b = new Uint8Array(a.buffer || a, a.byteOffset || 0, a.byteLength).slice(); new Uint32Array(b.buffer)[30] = 0; return b; }
// one more way to have the three: { L, Q, G } put in the World's place
function placed(world, [Sq, Lay, Road], start, pre) {
  const R = world.real, index = JSON.parse(read('assets/real/nyc/squares.json')); world.squares = null; const Q = (world.squares = Sq.Squares.of(world, { index: Sq.checkIndex(index), dir: 'assets/real/nyc/squares/' })); Q.into(WorldK.of(world).E);
  const L = (world.layout = new Lay.Layout(world, R.layout.index, R.layout.dir)); L.early(...start, pre); Q.update(start[0], 20, start[1]);
  L.start({ ...world.terrainMaps, albedo: new THREE.DataTexture(new Uint8Array(16), 2, 2) }); const G = (world.roadGroup = Road.roadPlace(world, world.net)); return { L, Q, U: G.userData };
}
// the way: over the squares nearest that chunk, out over it, and back
function wayOf(world) {
  const ix = JSON.parse(read('assets/real/nyc/squares.json')).n, x1 = (AT[0] + 0.5) * S, z1 = (AT[1] + 0.5) * S; let b = null; for (let i = 0; i < ix.length; i += 2) { const x = (ix[i] + 0.5) * 400, z = (ix[i + 1] + 0.5) * 400, d = Math.hypot(x - x1, z - z1); if (!b || d < b.d) b = { d, x, z }; }
  const k = 900 / b.d; return { a: [b.x + (b.x - x1) * k, b.z + (b.z - z1) * k], b: [x1, z1] };
}

async function fly(world, ways, out0) {
  const R = mulberry32(5), said = [], page = around(said), way = wayOf(world), frames = [], start = way.a, near = (e) => Math.hypot((e.ix + 0.5) * S - start[0], (e.iz + 0.5) * S - start[1]) < 2200, dir = world.real.layout.dir, has = new Set(LayNow.Layout && [...(world.real.layout.index.chunks || [])].filter(near).flatMap((e) => [e.file, e.pm]));
  const pre = { has: (f) => has.has(f), get: (f) => { if (!has.has(f)) return undefined; const b = gunzipSync(read(dir + f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, delete: (f) => has.delete(f) };
  let clock = 1e6, T0 = clock; performance.now = () => (clock += 1e-4); FB.rest = null; const { L, Q, U } = placed(world, ways, start, pre), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 1e5), P = await pageCore(); idsFrom(P.gfx);
  for (const m of [...Object.values(L.mats), L.matCliff]) for (const u of m ? [...Object.values(m.userData?.U || {}), ...(m.look?.U || []).flatMap((q) => Object.values(typeof q === 'function' ? q() : q))] : []) if (u?.value?.isTexture && !u.value.image) u.value.image = { data: new Uint8Array(4), width: 1, height: 1 };
  const flight = { world, scene: world.scene, warm: true }, layers = []; for (const id of IDS) layers.push(await P.layer(layerDefs().find((d) => d.id === id), flight)); const seen = { asked: 0, chunks: 0, squares: 0, tiles: 0, drawn: 0, ready: 0 };
  const LOAD = 24, N = 106, turn = 66, E = noWorld().E;
  for (let f = 0; f < N; f++) {
    const k = f < LOAD ? 0 : f < turn ? (f - LOAD) / (turn - LOAD) : Math.max(0, 1 - (f - turn) / 30), x = way.a[0] + (way.b[0] - way.a[0]) * k * 1.3, z = way.a[1] + (way.b[1] - way.a[1]) * k * 1.3; if (f === LOAD) { flight.warm = false; T0 += 11000; }
    T0 += 60 + R() * 60; clock = T0; frameBegin(); cam.position.set(x, 260, z); L.update(cam); await tick(); /* (a chunk of only ground was in a turn of the page later than it was asked for: now at once) */ clock = T0 + 5; U.update(cam.position); clock = T0 + 8;
    for (const l of layers) { clock = T0 + 10; l.frame({ camera: cam, n: f }); }
    for (let k = f < LOAD ? 4 : 1; k > 0; k--) { /* (loading: four turns of the page to a frame) */
    for (let n = Math.floor(R() * (f < LOAD ? 90 : 9)); n > 0 && page.files.length; n--) { clock = T0 + 20; page.files.splice(Math.floor(R() * Math.min(4, page.files.length)), 1)[0](); await tick(); await tick(); }
    for (let n = f < LOAD || f % 7 === 6 ? 1e9 : f % 7 > 3 ? 0 : Math.floor(R() * 9); n > 0 && page.mail.length; n--) /* (none for a while, then all at once) */ { clock = T0 + 30; const of = page.mail[Math.floor(R() * page.mail.length)][0], q = page.mail.findIndex(([w]) => w === of), [[W, m]] = page.mail.splice(q, 1); W.take(m); await tick(); }
    }
    const a0 = Math.floor(x / 400), c0 = Math.floor(z / 400), sq = []; for (let c = c0 - 9; c <= c0 + 9; c++) for (let a = a0 - 9; a <= a0 + 9; a++) sq.push(E.squareState(a, c)); clock = T0 + 40; const grid = []; for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const g = world.groundAt(x + i * 170, z + j * 170); grid.push(g.h, g.type); }
    const all = said.splice(0), F = { files: all.filter((q) => q[0] === 'f'), jobs: all.filter((q) => q[0] === 'w'), chunks: [...L.chunks.values()].map((q) => `${q.k} ${q.shown} ${L.isDrawn(q.k)} ${!!L.active.has(q.k)}`), squares: sq.join(), tiles: U.tiles.flatMap((t, i) => (t.built ? [`${i}:${t.left.length}:${hash(t.posts)}`] : [])).join(' '), first: [L.firstView(), Q.progress(), L.viewReady(), U.busy()].join(), grid: grid.join() };
    if (f % 6 === 5) F.drawn = drawn(P).map((d) => str([d.mat, d.mesh, d.run, d.from, d.count, d.order, d.rank, d.bits, d.cast, d.par && Object.entries(d.par).map(([p, v]) => [p, [...v]]).sort(), Object.entries(d.tex).sort(), d.box && [[...d.box.center], [...d.box.half]], [...d.m]])).sort(); frames.push(F);
    seen.asked += all.length; if (f < N - 40) seen.ready += Q.ready() && L.viewReady(); seen.chunks = Math.max(seen.chunks, F.chunks.length); seen.squares = Math.max(seen.squares, sq.filter(Boolean).length); seen.tiles = Math.max(seen.tiles, F.tiles ? F.tiles.split(' ').length : 0); seen.drawn = Math.max(seen.drawn, F.drawn?.length || 0);
  }
  const lost = [Q.lost.length, L.broken?.message || '', Q.broken?.message || ''].join(); for (const l of layers) l.end(); await tick(); P.gfx.flush(); const bad = P.C.bad[0] || '', left = P.C.left().join(); U.dispose(); L.dispose(); Q.dispose(); out0(); delete globalThis.Worker; streamPool(); globalThis.fetch = page.before; page.end(); return { frames, seen, lost, bad, left };
}

const apart = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; i = Math.max(0, i - 80); return `${a.slice(0, 40)} … ${a.slice(i, i + 200)}, not ${b.slice(i, i + 200)}`; }; // (from where they part)
function same(A, B, ok) {
  const first = (k, f = (v) => v) => { for (let i = 0; i < A.frames.length; i++) { const a = f(A.frames[i][k]), b = f(B.frames[i][k]); if (Array.isArray(a) ? a.length === b?.length && !a.some((v, q) => v !== b[q]) : a === b) continue; if (!Array.isArray(a)) return `frame ${i}: ${String(b).slice(0, 200)}, not ${String(a).slice(0, 200)}`; const q = a.findIndex((v, n) => v !== b[n]), n = q < 0 ? a.length : q; return `frame ${i}, the ${n}th of ${a.length} (${b.length} now): ${apart(String(b[n]), String(a[n]))}`; } return ''; };
  const say = (name, k, why) => { const d = first(k); ok(name, !d, d || why); }, s = A.seen;
  say('the same files asked for, in the same order, each frame', 'files'); say('the same told to the workers, in the same order', 'jobs', `${s.asked} asked in all`); say('the chunks', 'chunks', `at most ${s.chunks}`); say('the squares', 'squares', `at most ${s.squares}`); say('the road tiles, what they left out, their posts', 'tiles', `${s.tiles} built`); say('the first view', 'first'); say('heights and kinds about the camera', 'grid'); say('drawn', 'drawn', `at most ${s.drawn}`);
  ok('nothing lost, nothing refused that was not (High\'s pictures are empty here), nothing left', A.lost === B.lost && B.lost === '0,,' && B.bad === A.bad && !B.left && !A.left, `${B.lost} (${A.lost}); ${B.bad} (${A.bad}); ${B.left}`); ok('all of it happened', s.asked > 300 && s.chunks > 40 && s.squares > 60 && s.tiles > 0 && s.drawn > 60 && s.ready > 20, str(s));
}

// the new alone, a file or two not as they should be: gone: 404; far: the network fails, so many times; mk: the points' key; late: only from this frame on, in flight
async function lost(world, ok, out0) {
  const way = wayOf(world), R = world.real, ix = R.layout.index, base = R.layout, said = console.error; let told = []; console.error = console.warn = (...a) => { if (/^\[(layout|squares)/.test(a[0])) told.push(a.join(' ')); };
  const run = async ({ gone = () => false, down = () => 0, mk = ix.mk, late = 0, frames = 60 }) => {
    const asks = [], tries = new Map(); let f = 0; const page = around(asks, (u) => f >= late && gone(u)); { const was = globalThis.fetch; globalThis.fetch = (u) => { const k = String(u).split('?')[0], n = (tries.get(k) || 0) + 1; tries.set(k, n); if (n > down(k)) return was(u); asks.push(`file ${k}`); return new Promise((_, no) => page.files.push(() => no(new Error('the network')))); }; }
    let clock = 1e6, T0 = clock; performance.now = () => (clock += 1e-4); FB.rest = null; told = []; R.layout = { ...base, index: { ...ix, mk } }; const { L, Q, U } = placed(world, WAYS.now, way.b, undefined), cam = new THREE.PerspectiveCamera(); let at = -1, ready = -1;
    for (; f < frames && at < 0; f++) { T0 += 400; clock = T0; frameBegin(); cam.position.set(way.b[0] + Math.max(0, f - late) * (late ? 90 : 0), 260, way.b[1]); L.update(cam); for (const g of page.files.splice(0)) { g(); await tick(); } await tick(); for (const [W, m] of page.mail.splice(0)) { W.take(m); await tick(); } if (ready < 0 && L.viewReady()) ready = f; if (L.broken || Q.broken) at = f; }
    const r = { why: L.broken?.message || Q.broken?.message || '', at, ready, lost: Q.lost.length, told: told.slice(), tries, chunks: [...L.chunks.values()].map((q) => [q.k, q.shown]) }; U.dispose(); L.dispose(); Q.dispose(); out0(); R.layout = base; delete globalThis.Worker; streamPool(); globalThis.fetch = page.before; page.end(); return r;
  };
  const chunk = `${AT}`.replace(',', '_') + '.', all = await run({}); ok('all of them there: the first view comes, nothing said', all.ready > 0 && !all.why && !all.told.length, `${all.ready}; ${all.why}; ${all.told[0]}`);
  const file = [...all.tries.keys()].find((k) => k.includes('/layout/' + chunk) && !/\.p\w+\.bin/.test(k)), pts = [...all.tries.keys()].find((k) => k.includes('/layout/' + chunk) && /\.p\w+\.bin/.test(k)), near = [...all.tries.keys()].find((k) => k.includes('/squares/n/')), named = (r, f) => r.why.includes(f) && r.ready < 0;
  for (const [what, f] of [['a chunk\'s file', file], ['its points', pts], ['a square\'s', near]]) { if (!f) { ok(what, false, 'none was asked for'); continue; } let r = await run({ gone: (u) => u.includes(f) }); ok(`${what} missing: the load is stopped, the file named`, named(r, f), `${f}: ${r.why || 'not stopped'}, ready ${r.ready}`);
    r = await run({ down: (k) => (k === f ? 2 : 0) }); ok(`${what} not come twice: it is asked for again, and the load goes on`, !r.why && r.ready > 0 && r.tries.get(f) === 3, `${r.why}; ready ${r.ready}, asked ${r.tries.get(f)} times`);
    r = await run({ down: (k) => (k === f ? 99 : 0) }); ok(`${what} never: stopped after three`, named(r, f) && r.tries.get(f) === 3, `${r.why}; asked ${r.tries.get(f)} times`); }
  { const r = await run({ mk: 'another' }); ok('points of another game\'s mesh code: stopped, a file named', /layout\/\S+/.test(r.why) && r.ready < 0, r.why || 'not stopped'); }
  { const r = await run({ gone: (u) => /layout\/|squares\/[nf]/.test(u), late: all.ready + 1, frames: all.ready + 40 }); ok('missing in flight: said, not stopped', !r.why && r.ready > 0 && r.told.length > 0, `${r.why}; ${r.told.length} said`); }
  console.error = said;
}
