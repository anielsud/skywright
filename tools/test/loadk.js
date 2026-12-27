// Node suite: a place's World built in C++ (kern/place.h, src/buildingK.js), from one loaded place:
//  - what the build makes (the two height grids, a city's open ground, the surface index, the road points by cell, normals, occlusion, the hills' shadow, the land cover's picture) and what
//    stands on it (heights at thousands of points, walls, tunnels, sites, starts, runways, wind): finite, the same after a restart and in a second World of the same place, and
//    with it gone no place is left in the module
//  - files in any order make the same World; one that is missing or wrong stops the load by its name; a start of the game's: what it asks for, holds and tells, in what order
import { World, LOCATIONS } from '../../src/world.js';
import { loadReal, realData } from '../../src/realworld.js';
import { placesReady } from '../../src/placeModels.js';
import { picturesReady } from '../../src/pictures.js';
import { Stage } from '../../src/place.js';
import { noWorld } from '../../src/worldK.js';
import { decodeCliff } from '../../src/layout/cliff.js';
import { gunzipSync, gzipSync } from 'node:zlib';
import { mulberry32 } from '../../src/noise.js';
import { decodeFarCity } from '../bake/farRead.mjs';
export const nodeSuite = { files: ['kern/place.h', 'kern/here.h', 'kern/net*.h', 'kern/net.cpp', 'kern/field.cpp', 'kern/placeData.h', 'kern/placeFiles.h', 'kern/placeOpen.h', 'kern/placeNet.h', 'kern/placeCity.h', 'kern/placeSites.h', 'kern/placeSteps.h', 'kern/placeSoil.h', 'kern/placeWaters.h', 'kern/placeExtra.h', 'kern/spill.h', 'kern/scenery.h', 'src/waterways.js', 'src/realBuildings.js', 'kern/scene.h', 'src/soilK.js', 'kern/looks.h', 'src/storedK.js', 'vendor/kern/game.js', 'src/buildingK.js', 'src/lies.js', 'src/world.js', 'src/worldK.js', 'src/groundK.js', 'src/netK.js', 'src/netCols.js', 'src/roads.js', 'src/fieldK.js', 'src/realworld.js', 'tools/test/loadk.js'] };
const PLACES = ['islands', 'canyon', 'lauterbrunnen', 'nyc'];

// where two values differ first ('' nowhere): numbers by their bits, objects key by key, in order
const bits = (A) => Buffer.from(A.buffer, A.byteOffset, A.byteLength), one = (v) => (Object.is(v, -0) ? '-0' : String(v));
function differ(a, b, at = '') {
  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) { if (a.constructor !== b.constructor || a.length !== b.length) return `${at}: ${a.constructor.name} ${a.length}, not ${b.constructor.name} ${b.length}`; if (!Buffer.compare(bits(a), bits(b))) return ''; let n = 0, k = -1; for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i]) && !n++) k = i; return `${at}: ${n} of ${a.length}, at ${k} ${a[k]} not ${b[k]}`; }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return Object.is(a, b) ? '' : `${at}: ${one(a)} not ${one(b)}`;
  if (a instanceof Map || a instanceof Set) return a.constructor === b.constructor ? differ([...a], [...b], at) : `${at}: another kind`;
  const ka = Object.keys(a), kb = Object.keys(b); if (Array.isArray(a) !== Array.isArray(b) || ka.length !== kb.length || (!Array.isArray(a) && ka.join() !== kb.join())) return `${at}: ${ka.length} (${ka.slice(0, 20)}), not ${kb.length} (${kb.slice(0, 20)})`;
  for (const k of ka) { const d = differ(a[k], b[k], `${at}.${k}`); if (d) return d; } return '';
}
export const cases = () => [...[...PLACES.map((id) => [id, 'low']), ['islands', 'ultra'], ['nyc', 'ultra']].map(([id, q]) => ({ id: `${id} ${q}`, place: id, q, cost: id === 'nyc' ? 15 : 4 })), { id: 'nyc low on its new squares', place: 'nyc', q: 'low', squares: true, cost: 25 }, ...['canyon', 'lauterbrunnen'].map((id) => ({ id: `${id} low with its cliffs`, place: id, q: 'low', squares: true, cost: 8 })), ...['nyc', 'canyon', 'lauterbrunnen', 'islands'].map((id) => ({ id: `a start at ${id}`, start: id, cost: 10 })), { id: 'a start\'s files missing or wrong', lost: 'nyc', cost: 10 }, { id: 'files in any order', order: 'islands', cost: 5 }, { id: 'a file after those that need it', late: 'nyc', cost: 5 }, { id: 'files missing or wrong', wrong: 'canyon', cost: 5 }];

const renderer = new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : () => ({})) }), real = globalThis.fetch, OFF = /^https?:|geo\.bin$/;
// the network: nothing past the repo's own files; first: what a test does with one
async function withFiles(first, f) { globalThis.fetch = (u, o) => { const s = String(u?.url ?? u); return first?.(s, () => real(u, o)) ?? (OFF.test(s) ? Promise.reject(new Error('offline (tests)')) : real(u, o)); }; try { return await f(); } finally { globalThis.fetch = real; } }
const make = (id, q) => { const w = new World(renderer, new Stage(), { location: id, quality: q, time: 11, weather: 'clear', layoutAt: [0, 840] }); while (w.later?.length) w.later.shift()(); return w; };
const plain = (A) => (A ? A.constructor.from(A) : null), pic = (t) => plain(t?.image?.data), V = (v) => (v ? [v.x, v.y, v.z] : null);

// what the build made
const made = (w) => { const S = w.roadSurf, H = w.roadHash, D = w.cityD; return {
  coarse: plain(w.H), fine: plain(w.Hh), sizes: [w.N, w.step, w.half, w.hR, w.hStep, w.coreK, w.shadowR], city: D ? { L: plain(D.L), t: plain(D.t), R: D.R, st: D.st } : null,
  surface: { ...Object.fromEntries(['seg', 'start', 'ids', 'cs', 'sf'].map((k) => [k, plain(S[k])])), n: [S.half, S.S, S.cell, S.B, S.nC], jb: S.jb, jcell: S.jcell }, cells: { ...H, start: plain(H.start), d: plain(H.d) },
  occlusion: pic(w.albedoTex), normals: pic(w.normalTex), shadow: plain(w.shadowData), lit: w.shadowLit, cover: pic(w.terrainMaps.city?.tex) }; };
// what stands on it, asked as the game does. core: only within the core map (past it the ground is the streamed tiles', which a restart keeps: World.reset)
function stands(w, core = false) {
  const r = mulberry32(91), P = Array.from({ length: 4000 }, (_, k) => { const s = k % 4 ? w.half * (core ? 1.98 : 2.1) : 3000; return [(r() - 0.5) * s, (r() - 0.5) * s]; }), T = w.tubes ? Array.from(new Float64Array(noWorld().E.memory.buffer, w.tubes.p, w.tubes.n * 8)) : [], walls = (L) => L.map((b) => [b.x, b.z, b.ux, b.uz, b.hl, b.hw, b.y0, b.y1]), start = (s) => (s ? { h: s.heading, at: [0, 1, 2, 5].map((k) => V(s.at?.(k))) } : null);
  return { heights: Float64Array.from(P, ([x, z]) => w.sampleGrid(x, z)), raw: Float64Array.from(P, ([x, z]) => w.rawHeight(x, z)), ground: P.slice(0, 2000).map(([x, z]) => { const g = w.groundAt(x, z); return [g.h, V(g.n), g.type]; }), top: Float64Array.from(P, ([x, z]) => w.maxGround(x, z)), road: Uint8Array.from(P, ([x, z]) => w.nearRoad(x, z, 12)),
    walls: P.slice(0, 200).map(([x, z]) => walls(w.wallBoxes(x, z, 60))), tubes: T, tunnels: Array.from({ length: Math.min(60, T.length / 8) }, (_, k) => walls(w.tunnelWalls(T[k * 8], T[k * 8 + 1], 30))), hit: Uint8Array.from(P, ([x, z]) => w.treeHit({ x, y: w.sampleGrid(x, z) + 2, z })),
    bare: w.flora.none, keep: w.flora.keep, sites: w.sites.map((s) => [s.kind, s.name, V(s.pos), s.heading, s.y, s.r, s.afloat, [0, 1, 2, 5].map((k) => V(s.at?.(k)))]), picks: [{ heli: true }, { boat: true }, {}].map((st) => w.startSite(st)?.kind ?? null),
    starts: ['road', 'park', 'evel'].map((k) => start(w.landStart(k))), runways: w.runways.map((s) => [s.name, s.back, s.x, s.z, s.h, s.len, s.width, s.heading, V(s.threshold)]), minimap: ['deep', 'shallow', 'sand'].map((k) => w.waterPal[k]), pad: [w.pad.x, w.pad.z, w.pad.yaw, w.pad.top], marina: start(w.marina?.start), park: start(w.waterParks?.start), wind: V(w.windBase), sun: V(w.lightDir), weather: w.wx.heap.slice(), globe: new Float64Array(w.wx.E.memory.buffer, w.wx.E.wxEcef(w.wx.p) >>> 0, 9).slice(), thermals: w.thermals.slice(), chunks: (({ i0, j0, n, m, S, b }) => [i0, j0, n, m, S, ...b])(w.layGrid()), plan: w.stuntPlan ? JSON.stringify([w.stuntPlan.pads, w.stuntPlan.cut]) : null, park: w.stuntPlan ? [w.stuntPlan.park, w.stuntPlan.cut.length] : null };
}
const next = (w) => Array.from({ length: 5 }, () => w.rnd());
const checker = () => { const out = []; return { out, ok: (name, bad, why = '') => out.push({ name, ok: !bad, why: String(bad || why).slice(0, 400) }), same(name, a, b, why) { let bad; try { bad = differ(b, a); } catch (e) { bad = e.message; } this.ok(name, bad, why); }, each(name, a, b) { for (const k in b) this.same(`${name}: ${k}`, a[k], b[k], ArrayBuffer.isView(b[k]) ? `${b[k].length}` : ''); } }; };

export async function runCase(c) {
  Date.now = () => 1.8e12; { const D = Date; globalThis.Date = class extends D { constructor(...a) { super(...(a.length ? a : [1.8e12])); } }; } /* (the moon's age: the same for all of them) */
  await placesReady(); await picturesReady(); if (c.order) return anyOrder(c.order); if (c.late) return late(c.late); if (c.wrong) return wrong(c.wrong); if (c.start) return starts(c.start); if (c.lost) return lost(c.lost);
  const K = checker(), { place: id, q } = c, count = () => noWorld().E.worldCount(); await withFiles(null, () => loadReal(LOCATIONS[id], q, null, c.squares ? { at: null } : null)); /* (as a start has it: the squares, the far city, the cliffs) */
  return withFiles(null, async () => {
    noWorld(); realData(LOCATIONS[id]).F; const none = count() - (realData(LOCATIONS[id]).net.first ? 1 : 0) /* (the roads opened as the place was loaded: the first World's, which goes with it) */, A = make(id, q), a = made(A), sa = stands(A), core = stands(A, true), n = A.building.is.drawn; K.ok(`${c.id}: one random number drawn while it was built`, n === 1 ? '' : `${n}, not 1`);
    K.ok(`${c.id}: heights finite`, [a.coarse, a.fine, sa.heights, sa.raw, sa.top].every((L) => L.length && L.every(Number.isFinite)) ? '' : 'not all', `${a.coarse.length} and ${a.fine.length}`); K.ok(`${c.id}: roads and somewhere to start`, a.cells.d.length && sa.runways.length ? '' : `${a.cells.d.length} road points, ${sa.runways.length} runways`);
    A.reset(); const again = make(id, q), sb = stands(again); K.each(`${c.id} made again`, made(again), a); K.each(`${c.id} made again stands`, sb, sa); K.each(`${c.id} after a restart`, made(A), a); { const { sun, wind, weather, thermals, ...r } = stands(A, true), { sun: s1, wind: w1, weather: w2, thermals: t2, ...f } = core; K.each(`${c.id} after a restart stands`, r, f); }
    if (id !== 'nyc' && c.squares) K.ok(`${c.id}: they are there`, A.layout?.clv ? '' : 'none'); A.dispose(); again.dispose(); if (c.squares) plainly(realData(LOCATIONS[id])); K.ok(`${c.id}: nothing of them left in the module`, count() === none ? '' : `${count()} places, ${none} before`); return K.out;
  });
}
// each file kept back a while of its own, by the seed
async function anyOrder(id) {
  const K = checker(), built = []; for (const seed of [1, 2, 3]) { const r = mulberry32(seed), came = []; await withFiles(null, () => loadReal(LOCATIONS[id], 'low'));
    await withFiles((s, get) => (OFF.test(s) ? null : new Promise((res) => setTimeout(res, r() * 40)).then(() => { came.push(s.split('/').pop()); return get(); })), () => loadReal(LOCATIONS[id], 'medium')); const w = await withFiles(null, async () => make(id, 'medium')); built.push({ came: came.join(' '), m: made(w), s: stands(w) }); w.dispose(); }
  K.ok('the files came in three orders', new Set(built.map((b) => b.came)).size === 3 ? '' : 'no other order', built[0].came); for (const b of built.slice(1)) { K.same('the same made of them', b.m, built[0].m); K.same('the same standing on it', b.s, built[0].s); } return K.out;
}
// one held back till those that can't be opened before it have come (New York's: it has the residuals too)
async function late(id) {
  const K = checker(), r = mulberry32(5), P = Array.from({ length: 3000 }, () => [(r() - 0.5) * 24000, (r() - 0.5) * 24000]), said = (D) => ({ H: Float32Array.from(D.hi.H), far: Float32Array.from(D.far.H), cover: Uint8Array.from(D.cover.d), at: P.map(([x, z]) => D.height(x, z)), fine: P.map(([x, z]) => D.fineAt(x, z)), rails: D.osm.rails?.length, lat: D.meta.lat0 });
  const want = said(await withFiles(null, () => loadReal(LOCATIONS[id], 'low'))); K.ok('there are residuals', want.fine.some((v) => v) ? '' : 'none');
  for (const [f, before, q] of [['hi.bin.gz', ['fine.bin.gz'], 'medium'], ['meta.json', ['hi.bin.gz', 'far.bin.gz', 'cover.png', 'osm.json', 'roads.bin.gz', 'net.bin.gz', 'city.bin.gz'], 'low']]) {
    const left = new Set(before), log = []; let go; const all = new Promise((res) => { go = res; }); const D = await withFiles((s, get) => { const n = s.split('/').pop(); if (n === f) return all.then(() => { log.push(n); return get(); }); if (!left.has(n)) return null; return get().then(async (a) => { const b = await a.arrayBuffer(); log.push(n); left.delete(n); if (!left.size) setTimeout(go, 0); return new Response(b); }); }, () => loadReal(LOCATIONS[id], q));
    K.ok(`${f} came last of them`, log.at(-1) === f && log.length === before.length + 1 ? '' : log.join(' '), log.join(' ')); K.same(`${f} last: the same data`, said(D), want);
  } return K.out;
}
async function wrong(id) {
  const K = checker(), files = ['meta.json', 'hi.bin.gz', 'far.bin.gz', 'cover.png', 'osm.json', 'roads.bin.gz', 'net.bin.gz']; const said = async (first) => { await withFiles(null, () => loadReal(LOCATIONS[id], 'low')); try { await withFiles(first, () => loadReal(LOCATIONS[id], 'high')); return 'it loaded'; } catch (e) { return e.message; } };
  for (const f of files) for (const [how, answer] of [['missing', async () => new Response('', { status: 404 })], ['cut short', async (get) => { const b = await (await get()).arrayBuffer(); return new Response(b.slice(0, b.byteLength >> 1)); }]]) { const m = await said((s, get) => (s.endsWith('/' + f) || s.endsWith(`/${f}?sky-dl=1`) ? answer(get) : null)); K.ok(`${f} ${how}: said by its name`, (how === 'missing' ? m === `assets/real/${id}/${f}: 404` : m.startsWith(`assets/real/${id}/${f}: `)) ? '' : m, m); }
  await withFiles(null, () => loadReal(LOCATIONS[id], 'low')); const w = await withFiles(null, async () => make(id, 'low')); K.ok('and with all of them there again it loads', w.Hh?.length ? '' : 'nothing built'); w.dispose(); return K.out;
}
const plainly = (D) => { D.squares = D.farCity = D.cliffs = null; D.E.poNearLet(D.p); if (!D.net) D.key = ''; }; // (a place that has let go of its old roads, kern/roadside.h: not to be had again without them, loaded anew)
// A start of the game's (kern/placeFiles.h START): what it loads past the place's own, what is asked for and told, in what order; and the next start here, which asks only for what is about it
async function starts(id) {
  { const D = realData(LOCATIONS[id]); if (D) D.key = ''; } /* (whatever the case before on this worker left: loaded anew) */
  const K = checker(), loc = LOCATIONS[id], dir = `assets/real/${id}/`, mem = (E, p, n, T) => new T(E.memory.buffer, p, n), onDisk = async (f) => new Uint8Array(await (await real(f)).arrayBuffer());
  const go = async (at, q = 'low', more = {}) => { const log = [], part = (k) => () => { log.push(k); return new Promise((r) => setTimeout(r, 5)).then(() => { log.push(k + ' done'); }); }, start = { at, ...more, ready: Object.fromEntries(['models', 'pictures', 'cars', 'walls', 'blocks', 'shown'].map((k) => [k, part(k)])) };
    const D = await withFiles((s, get) => { if (OFF.test(s)) return null; log.push(s.split('?')[0]); return get().then((r) => { log.push(s.split('?')[0] + ' done'); return r; }); }, () => loadReal(loc, q, null, start)); return { D, log, where: start.where }; };
  const base = `${dir}layout/`, isNear = (s) => s.startsWith(base) && !s.includes('index.json') && !s.includes(' done');
  // the layout's chunks about the start: held as their files unpack, each given out once
  const about = async (D, name, log) => { const X = D.layout?.index; if (!X) { K.ok(`${name}: no layout, none of it`, log.some(isNear) ? 'some' : ''); return; }
    const { E } = D; let bad = '', k = 0; for (const e of X.chunks) for (const [kind, f] of [[0, e.file], [1, e.pm]]) { if (!f || !log.includes(base + f)) continue; const p = E.poNear(D.p, e.ix, e.iz, kind) >>> 0; if (!p) { bad ||= `${f}: not held`; continue; } const [b, m] = mem(E, p, 2, Float64Array); bad ||= Buffer.compare(mem(E, b, m, Uint8Array).slice(), gunzipSync(await onDisk(base + f))) ? `${f}: other bytes` : ''; k++; E.hfree(b); if (E.poNear(D.p, e.ix, e.iz, kind)) bad ||= `${f}: held after it was taken`; } K.ok(`${name}: the chunks about it held, each given out once`, bad || (k || !log.some(isNear) ? '' : 'none'), `${k} of them`); E.poNearLet(D.p); };
  const at = id === 'nyc' ? [-8750, 7250] : [0, 840] /* (New York's: over the river, by the new squares' edge) */, a = await go(at), { D, log } = a, i = (s) => log.indexOf(s); K.same('where it starts', a.where, at);
  const ix = ['nyc', 'islands'].includes(id) ? JSON.parse(await (await real(dir + 'squares.json')).text()) : null, bed = !!ix?.bed && (ix.n.length || ix.m?.length); /* (bed: a place that is no city; its converted squares aren't in git: with none it is as it was) */
  if (ix && (!ix.bed || bed)) K.same('the squares\' index', [D.squares?.index.n, D.squares?.index.f, D.squares?.index.m, D.squares?.dir], [ix.n, ix.f, ix.m, dir + (ix.dir || 'squares/')]); else K.ok('no squares', D.squares ? 'some' : '');
  if (loc.city) { const far = await decodeFarCity(await onDisk(`${dir}${id === 'nyc' ? 'squares/' : ''}farcity.bin.gz`)), { E, p } = D, want = far.W, q = E.halloc(want.length * 2) >>> 0, ok = E.poFar(p, 0, want.length, q); K.ok('every word of the far city', !ok ? 'refused' : differ(want, new Int16Array(E.memory.buffer, q, want.length).slice()), `${want.length} words`); K.ok('and none past its end', E.poFar(p, want.length - 1, 2, q) ? 'taken' : ''); E.hfree(q); }
  if (['canyon', 'lauterbrunnen'].includes(id)) { const c = D.cliffs, w = decodeCliff(new Uint8Array(gunzipSync(await onDisk(dir + 'cliff.bin.gz')))); K.same('the cliffs', [c.x0, c.z0, c.sp, c.f, c.q, c.sub, c.n, mem(D.E, c.K, w.K.length, Int32Array).slice(), mem(D.E, c.D, w.D.length, Int16Array).slice()], [w.x0, w.z0, w.sp, w.f, w.q, w.sub, w.n, w.K, w.D]); } else K.ok('no cliffs', D.cliffs ? 'some' : '');
  const files = log.map((s, k) => (s.endsWith('.gz done') || s.endsWith('.json done') ? k : -1)).filter((k) => k >= 0); K.ok('the page\'s own parts begun with the files', ['models', 'pictures', 'cars', 'walls'].every((k) => i(k) >= 0 && i(k) < files[0]) ? '' : log.join(' ')); K.ok('the photographs for the chip after all the files', i('blocks') > files.at(-1) ? '' : log.slice(-9).join(' ')); K.ok('the words on the screen last of all', log.slice(-2).join() === 'shown,shown done' && i('shown') > i('blocks done') && ['models', 'pictures', 'cars', 'walls'].every((k) => i(k + ' done') < i('shown')) ? '' : log.slice(-9).join(' '));
  await about(D, 'the start', log); K.ok('there are some', log.some(isNear) || !D.layout?.index || bed ? '' : 'none'); if (bed) K.ok('its squares are made of all of its layout: none of that', log.some(isNear) ? 'some' : '');
  const r = await go('road'); K.ok('on the road: somewhere', r.where?.length >= 2 && r.where.every(Number.isFinite) ? '' : String(r.where)); K.ok('again: only what is about it asked for', r.log.filter((s) => s.startsWith('assets') && !isNear(s) && !s.endsWith(' done')).join(' ')); await about(r.D, 'on the road', r.log);
  const s = await go([0, 840], 'low', { kept: true }); K.ok('again, its World kept too: nothing asked for', s.log.filter((q) => q.startsWith('assets')).join(' ')); K.ok('and the words still last', s.log.at(-1) === 'shown done' ? '' : s.log.join(' '));
  const m = await go('road', 'medium'); K.same('on the road, the place not yet here: the same spot', m.where, r.where); plainly(m.D); return K.out;
}
// a start's file that is missing, cut short or of another bake: the load ends by its name, as it did
async function lost(id) {
  const K = checker(), loc = LOCATIONS[id], dir = `assets/real/${id}/`, ix = JSON.parse(await (await real(dir + 'squares.json')).text()); const canyon = LOCATIONS.canyon; await withFiles(null, async () => { await loadReal(loc, 'medium'); await loadReal(canyon, 'medium'); }); /* (what is held of them is of another tier: every try below asks for all of it) */
  const run = async (id2, first) => withFiles(first, () => loadReal(LOCATIONS[id2], 'low', null, { at: null })).then((D) => { plainly(D); return 'it loaded'; }, (e) => e.message);
  const index = (o) => async () => new Response(JSON.stringify({ ...ix, ...o })), half = async (get) => { const b = await (await get()).arrayBuffer(); return new Response(b.slice(0, b.byteLength >> 1)); };
  for (const [name, o, want] of [['another format', { v: 9 }, /format 9/], ['half a square', { n: ix.n.slice(1) }, /list of squares/], ['squares not numbers', { f: ['a', 'b'] }, /list of squares/], ['near without far', { n: ix.n.slice(2) }, /not the same/], ['trees off them', { t: [999, 999] }, /no ground/], ['parts without a library', { lib: null }, /library/], ['a part by a wrong name', { names: ['../x'] }, /names/], ['parts without names', { names: [] }, /names/]]) { const got = await run(id, (s) => (s.endsWith('/squares.json') ? index(o)() : null)); K.ok(`the index, ${name}: said by its name`, got.startsWith(`${dir}squares.json: `) && want.test(got) ? '' : got, got); }
  K.ok('the index names no buildings', /buildings\.gz: the index names none/.test(await run(id, (s) => (s.endsWith('/squares.json') ? index({ b: '' })() : null))) ? '' : 'said otherwise');
  for (const [p, f, cut] of [[id, 'squares.json', 1], [id, 'buildings.gz', 1], [id, 'farcity.bin.gz', 1], ['canyon', 'cliff.bin.gz', 1]]) for (const [how, answer] of [['missing', async () => new Response('', { status: 404 })], ['cut short', half]]) { const m = await run(p, (s, get) => (s.split('?')[0].endsWith('/' + f) ? answer(get) : null)); K.ok(`${f} ${how}: said by its name`, m !== 'it loaded' && m.includes(f) && m.startsWith('assets/real/') && (how !== 'missing' || m.includes('404')) ? '' : m, m); }
  { const m = await run(id, (s, get) => (s.split('?')[0].endsWith('/buildings.gz') ? get().then(async (r) => { const b = gunzipSync(await r.arrayBuffer()); b[b.length >> 1] ^= 1; return new Response(gzipSync(b)); }) : null)); K.ok('buildings.gz, a byte of it changed: said by its name', m.includes('buildings.gz') && m !== 'it loaded' ? '' : m, m); }
  /* (the photographs' pixels from photos.js: neither JPEG asked for, theirs what the ground's colours come of; one that fails is said by its name) */
  { const asked = [], n = 64, px = (v) => ({ d: new Uint8Array(n * n * 4).fill(v), n }), P = { hi: px(90), far: px(40) }, get = (pixels) => withFiles((s) => { if (/^assets\/.*\.jpg/.test(s)) asked.push(s); /* (not the land's streamed tiles, from their own servers) */ return null; }, () => loadReal(canyon, 'low', null, { at: null, pixels })).then((D) => { const o = [0, 1].map((q) => { const p = new Uint32Array(D.E.memory.buffer, D.E.pdTables(D.p) >>> 0, 4)[2 + q]; return new Uint8Array(D.E.memory.buffer, p, n * n * 4).slice(); }), w = [D.hiBmp.width, D.farBmp.width]; plainly(D); return [w, ...o]; }, (e) => e.message);
    const bad = Promise.reject(new Error('assets/photos/x: 404')); bad.catch(() => {}); const m = await get(bad); K.ok('stored photographs that fail: said by their name', m === 'assets/photos/x: 404' ? '' : String(m).slice(0, 200)); K.same('stored photographs: their pixels taken', await get(Promise.resolve(P)), [[n, n], P.hi.d, P.far.d]); K.ok('and no JPEG asked for', asked.join(' ')); }
  const D = await withFiles(null, () => loadReal(loc, 'low', null, { at: null })); K.ok('and with all of them there again it loads', D.squares && D.farCity ? '' : 'not all of it'); plainly(D); return K.out;
}
