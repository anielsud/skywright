// The ground's streaming (kern/squareRun.h, laying.h, roadFlow.h) at New York, with a stored file missing or of another game: it stops the load and is named; in flight it is
// said, and the flight goes on.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { STEP } from '../../src/stepClock.js';
import { FB, frameBegin } from '../../src/frameBudget.js';
import { WorldK } from '../../src/worldK.js';
import { streamPool } from '../../src/pool.js';
import { Runner, GROUND, NET } from '../../src/jobsK.js';
import { Squares } from '../../src/squares.js';
import { Layout } from '../../src/layout/runtime.js';
import { roadPlace } from '../../src/roadsK.js';

export const nodeSuite = { files: ['src/soilK.js', 'kern/scene.h', 'kern/laying.h', 'kern/squareRun.h', 'kern/roadFlow.h', 'kern/door.h', 'kern/headJson.h', 'kern/stream.h', 'kern/squareStream.h', 'kern/roadTiles.h', 'kern/queue.h', 'kern/jobs.cpp', 'kern/game.cpp', 'src/squares.js', 'src/layout/runtime.js', 'src/roadsK.js', 'src/groundDoor.js', 'src/doors.js', 'src/pool.js', 'src/jobsK.js', 'tools/test/groundrunk.js'], headless: true };
export const cases = () => [{ id: 'files missing', loc: 'nyc', world: 'nyc', cost: 40 }];

const REPO = new URL('../../', import.meta.url), S = 500, AT = [-18, 14];
const hash = (b) => createHash('md5').update(b instanceof ArrayBuffer || b instanceof SharedArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength)).digest('hex').slice(0, 12), tick = () => new Promise((r) => setTimeout(r));
const KINDS = ['ground', 'chunk', 'square', 'net', 'tile'];

export async function runCase(c) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }), { worldAt } = await import('./node/world.mjs'), { world } = await worldAt('nyc'), K = WorldK.of(world);
  const kept = [world.squares, world.layout, world.roadGroup, world.qName, performance.now, globalThis.fetch, globalThis.Worker, FB.rest, STEP.on, console.error, console.warn], out0 = () => { for (const [k, q] of [...K.at]) K.out(k, q); };
  out0(); STEP.on = false; world.qName = 'low';
  try { await lost(world, ok, out0); }
  finally { out0(); if (kept[6]) globalThis.Worker = kept[6]; else delete globalThis.Worker; streamPool(); [world.squares, world.layout, world.roadGroup, world.qName, performance.now, globalThis.fetch, , FB.rest, STEP.on, console.error, console.warn] = kept; }
  return out;
}

// what is on the disk, unpacked where the page would unpack it (a promise fewer), kept for the next time it is asked for
const disk = new Map(), read = (u) => { const f = String(u).split('?')[0]; let b = disk.get(f); if (!b) { b = readFileSync(new URL(f, REPO)); disk.set(f, b); } return b; };
// the page round it: files that come when told to, workers that answer when told to; said: all that was asked, in order. gone(file): 404, or false
function around(said, gone = () => false) {
  const files = [], mail = [], hands = [], before = globalThis.fetch; let i = 0;
  globalThis.fetch = (u, o) => { if (!/assets\/real\/nyc\/(layout|squares|round)\/|^src\/layout\/|^vendor\/layout\//.test(String(u))) return before(u, o); /* (a layer's picture, or the like) */ said.push(`file ${String(u).split('?')[0]}`); return new Promise((yes) => { files.push(() => { const no = gone(String(u)); yes(no ? { ok: false, status: 404, url: u } : { ok: true, status: 200, url: u, arrayBuffer: async () => { const b = read(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, text: async () => read(u).toString(), json: async () => JSON.parse(read(u)) }); }); }); };
  globalThis.Worker = class { constructor() { this.i = i++; this.run = new Runner(); hands.push(this); } terminate() {}
    postMessage(m, tr = []) { const big = (a) => (a ? `${a.byteLength}${a.byteLength < 4e6 ? ':' + hash(a) : ''}` : '-'); said.push(`worker ${this.i} ${KINDS[m.kind]} ${big(m.b)} ${m.ext.map((a) => big(unnamed(a))).join(' ')}`); const o = structuredClone(m, { transfer: tr }); if (m.kind === GROUND) { const r = this.run.run(GROUND, o.b, o.ext); if (r.end) throw new Error(r.why); return; } mail.push([this, o]); }
    take(m) { const r = (m.kind === NET ? new Runner() : this.run).run(m.kind, m.b, m.ext); this.onmessage({ data: { n: m.n, r: { ...r, ms: 0 }, kd: m.kd, tq: 0, ts: 0, te: 0, wb: 0, wbk: {}, wbn: {}, wn: 0 } }); } };
  return { files, mail, before, end() { for (const W of hands) W.run = null; } }; /* (end: 160 MB each, held as long as anything holds the pool they were in: 1.3 GB, 2026-12) */
}
// (a square that is in is told of as it lies there, with the number it was given as it was put in (kern/squares.h Head uid), where its answer was sent on before: whoever gets it gives it one of its own)
function unnamed(a) { if (!a || a.byteLength < 128 || new Uint32Array(a.buffer || a, a.byteOffset || 0, 1)[0] !== 0x32515357) return a; const b = new Uint8Array(a.buffer || a, a.byteOffset || 0, a.byteLength).slice(); new Uint32Array(b.buffer)[30] = 0; return b; }
// the squares, the layout and the road tiles of a World made anew: { L, Q, U }
function placed(world, start, old) {
  const R = world.real, index = JSON.parse(read('assets/real/nyc/squares.json')); if (old) delete index.round; else delete index.round.m; /* (m: what the game makes itself, no file: suite bare. old: the land round the city of the old layout's chunks, as in places that have them) */ world.squares = null; const Q = (world.squares = Squares.of(world, { index, dir: 'assets/real/nyc/squares/' })); Q.into(WorldK.of(world).E);
  const L = (world.layout = new Layout(world, R.layout.index, R.layout.dir)); L.early(...start); Q.update(start[0], 20, start[1]);
  L.start({ ...world.terrainMaps, albedo: new THREE.DataTexture(new Uint8Array(16), 2, 2) }); const G = (world.roadGroup = roadPlace(world, world.net)); return { L, Q, U: G.userData };
}
// the way: over the squares nearest that chunk, out over it, and back
function wayOf(world) {
  const ix = JSON.parse(read('assets/real/nyc/squares.json')).n, x1 = (AT[0] + 0.5) * S, z1 = (AT[1] + 0.5) * S; let b = null; for (let i = 0; i < ix.length; i += 2) { const x = (ix[i] + 0.5) * 400, z = (ix[i + 1] + 0.5) * 400, d = Math.hypot(x - x1, z - z1); if (!b || d < b.d) b = { d, x, z }; }
  const k = 900 / b.d; return { a: [b.x + (b.x - x1) * k, b.z + (b.z - z1) * k], b: [x1, z1] };
}

// a file or two not as they should be: gone: 404; far: the network fails, so many times; mk: the points' key; late: only from this frame on, in flight
async function lost(world, ok, out0) {
  const way = wayOf(world), R = world.real, ix = R.layout.index, base = R.layout, said = console.error; let told = []; console.error = console.warn = (...a) => { if (/^\[(layout|squares)/.test(a[0])) told.push(a.join(' ')); };
  const run = async ({ gone = () => false, down = () => 0, mk = ix.mk, late = 0, frames = 60, old = false }) => {
    const asks = [], tries = new Map(); let f = 0; const page = around(asks, (u) => f >= late && gone(u)); { const was = globalThis.fetch; globalThis.fetch = (u) => { const k = String(u).split('?')[0], n = (tries.get(k) || 0) + 1; tries.set(k, n); if (n > down(k)) return was(u); asks.push(`file ${k}`); return new Promise((_, no) => page.files.push(() => no(new Error('the network')))); }; }
    let clock = 1e6, T0 = clock; performance.now = () => (clock += 1e-4); FB.rest = null; told = []; R.layout = { ...base, index: { ...ix, mk } }; const { L, Q, U } = placed(world, way.b, old), cam = new THREE.PerspectiveCamera(); let at = -1, ready = -1;
    for (; f < frames && at < 0; f++) { T0 += 400; clock = T0; frameBegin(); cam.position.set(way.b[0] + Math.max(0, f - late) * (late ? 90 : 0), 260, way.b[1]); L.update(cam); for (const g of page.files.splice(0)) { g(); await tick(); } await tick(); for (const [W, m] of page.mail.splice(0)) { W.take(m); await tick(); } if (ready < 0 && L.viewReady()) ready = f; if (L.broken || Q.broken) at = f; }
    const r = { why: L.broken?.message || Q.broken?.message || '', at, ready, lost: Q.lost.length, told: told.slice(), tries, chunks: [...L.chunks.values()].map((q) => [q.k, q.shown]) }; U.dispose(); L.dispose(); Q.dispose(); out0(); R.layout = base; delete globalThis.Worker; streamPool(); globalThis.fetch = page.before; page.end(); return r;
  };
  const chunk = `${AT}`.replace(',', '_') + '.', all = await run({}), before = await run({ old: true }); for (const [r, of] of [[all, ''], [before, ', chunks round the city']]) ok(`all of them there${of}: the first view comes, nothing said`, r.ready > 0 && !r.why && !r.told.length, `${r.ready}; ${r.why}; ${r.told[0]}`);
  ok('with squares all round the city no chunk is asked for', all.tries.size > 0 && ![...all.tries.keys()].some((k) => k.includes('/layout/' + chunk) || /\/layout\/-?\d+_-?\d+\./.test(k)), [...all.tries.keys()].find((k) => k.includes('/layout/')) || 'none');
  const file = [...before.tries.keys()].find((k) => k.includes('/layout/' + chunk) && !/\.p\w+\.bin/.test(k)), pts = [...before.tries.keys()].find((k) => k.includes('/layout/' + chunk) && /\.p\w+\.bin/.test(k)), near = [...all.tries.keys()].find((k) => k.includes('/squares/n/')), land = [...all.tries.keys()].find((k) => k.includes('/round/n/')), named = (r, f) => r.why.includes(f) && r.ready < 0;
  for (const [what, f, old] of [['a chunk\'s file', file, true], ['its points', pts, true], ['a square\'s', near], ['one\'s of the land round the city', land]]) { if (!f) { ok(what, false, 'none was asked for'); continue; } let r = await run({ old, gone: (u) => u.includes(f) }); ok(`${what} missing: the load is stopped, the file named`, named(r, f), `${f}: ${r.why || 'not stopped'}, ready ${r.ready}`);
    r = await run({ old, down: (k) => (k === f ? 2 : 0) }); ok(`${what} not come twice: it is asked for again, and the load goes on`, !r.why && r.ready > 0 && r.tries.get(f) === 3, `${r.why}; ready ${r.ready}, asked ${r.tries.get(f)} times`);
    r = await run({ old, down: (k) => (k === f ? 99 : 0) }); ok(`${what} never: stopped after three`, named(r, f) && r.tries.get(f) === 3, `${r.why}; asked ${r.tries.get(f)} times`); }
  { const r = await run({ old: true, mk: 'another' }); ok('points of another game\'s mesh code: stopped, a file named', /layout\/\S+/.test(r.why) && r.ready < 0, r.why || 'not stopped'); }
  { const r = await run({ gone: (u) => /layout\/|(squares|round)\/[nf]/.test(u), late: all.ready + 1, frames: all.ready + 40 }); ok('missing in flight: said, not stopped', !r.why && r.ready > 0 && r.told.length > 0, `${r.why}; ${r.told.length} said`); }
  console.error = said;
}
