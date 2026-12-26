// Node suite: a place's World built in C++ (kern/place.h, src/buildingK.js) against the World as JavaScript built it (ref/place/world.js, its roads and grids by the game's old JavaScript), both whole,
// from one loaded place, at every place and every tier:
//  - all the build makes, bit for bit: the two height grids, a city's open ground, the surface index, the road points by cell, normals, occlusion, the hills' shadow, the land cover's picture, the water's
//  - what stands on it: heights at thousands of points, walls and tunnels, the runways, a start on the road; the wind, and the random numbers that come next. (The places built into it, their own starts and where nothing grows
//    for them, the reference has not: sitesk.js, airportcheck.js; here they are the same made again)
//  - frame by frame: what the World still waits for, the tunnels near the camera
//  - a restart is as fresh, so is a second World of the same place; and with it gone no place is left in the module
// and: files in any order make the same World; one that is missing or wrong stops the load by its name
import * as THREE from 'three';
import { World, LOCATIONS } from '../../src/world.js';
import { World as Was } from './ref/place/world.js';
import { loadReal, realData } from '../../src/realworld.js';
import { placesReady } from '../../src/placeModels.js';
import { picturesReady } from '../../src/pictures.js';
import { Stage } from '../../src/place.js';
import { TUBES } from '../../src/shaders.js';
import { SoilK } from '../../src/soilK.js';
import { soilFill } from './ref/soilFill.js';
import { noWorld } from '../../src/worldK.js';
import * as Was0 from './ref/place/startFiles.js';
import { prefetchMeshes, premesh } from './ref/ground/runtime.js';
import { decodeCliff } from '../../src/layout/cliff.js';
import { gunzipSync, gzipSync } from 'node:zlib';
import { mulberry32 } from '../../src/noise.js';
import { differ } from './netkern.js';
import { waterWas } from './ref/sky/waterWas.js';
import { cablesOf, lakesOf, riverOf, wetOf } from './ref/place/laid.js';
export const nodeSuite = { files: ['kern/place.h', 'kern/here.h', 'kern/net*.h', 'kern/net.cpp', 'kern/field.cpp', 'kern/placeData.h', 'kern/placeFiles.h', 'kern/placeOpen.h', 'kern/placeNet.h', 'kern/placeCity.h', 'kern/placeSites.h', 'kern/placeSteps.h', 'kern/placeSoil.h', 'kern/placeWaters.h', 'kern/placeExtra.h', 'tools/test/ref/place/startFiles.js', 'kern/spill.h', 'kern/scenery.h', 'src/waterways.js', 'src/realBuildings.js', 'kern/scene.h', 'src/soilK.js', 'tools/test/ref/soilFill.js', 'tools/test/ref/place/sites.js', 'kern/looks.h', 'src/storedK.js', 'vendor/kern/game.js', 'src/buildingK.js', 'src/lies.js', 'src/world.js', 'src/worldK.js', 'src/groundK.js', 'src/netK.js', 'src/netCols.js', 'src/roads.js', 'src/fieldK.js', 'src/realworld.js', 'tools/test/ref/place/*', 'tools/test/loadk.js'] };
const PLACES = ['islands', 'canyon', 'lauterbrunnen', 'nyc'], TIERS = ['low', 'medium', 'high', 'ultra'];
export const cases = () => [...PLACES.flatMap((id) => TIERS.map((q) => ({ id: `${id} ${q}`, place: id, q, cost: id === 'nyc' ? 25 : 5 }))), { id: 'nyc low on its new squares', place: 'nyc', q: 'low', squares: true, cost: 25 }, ...['canyon', 'lauterbrunnen'].map((id) => ({ id: `${id} low with its cliffs`, place: id, q: 'low', squares: true, cost: 8 })), ...['nyc', 'canyon', 'lauterbrunnen', 'islands'].map((id) => ({ id: `a start at ${id}`, start: id, cost: 10 })), { id: 'a start\'s files missing or wrong', lost: 'nyc', cost: 10 }, { id: 'files in any order', order: 'islands', cost: 5 }, { id: 'a file after those that need it', late: 'nyc', cost: 5 }, { id: 'files missing or wrong', wrong: 'canyon', cost: 5 }];

const renderer = new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : () => ({})) }), real = globalThis.fetch, OFF = /^https?:|geo\.bin$/;
// the network: nothing past the repo's own files; first: what a test does with one
async function withFiles(first, f) { globalThis.fetch = (u, o) => { const s = String(u?.url ?? u); return first?.(s, () => real(u, o)) ?? (OFF.test(s) ? Promise.reject(new Error('offline (tests)')) : real(u, o)); }; try { return await f(); } finally { globalThis.fetch = real; } }
const make = (W, id, q) => { const w = new W(renderer, new Stage(), { location: id, quality: q, time: 11, weather: 'clear', layoutAt: [0, 840] }); while (w.later?.length) w.later.shift()(); return w; };
const plain = (A) => (A ? A.constructor.from(A) : null), pic = (t) => plain(t?.image?.data), V = (v) => (v ? [v.x, v.y, v.z] : null);

// what the build made
const made = (w) => { const S = w.roadSurf, H = w.roadHash, D = w.cityD, water = w.waterU ? { U: w.waterU, shore: w.shoreWater } : waterWas(w); return {
  coarse: plain(w.H), fine: plain(w.Hh), sizes: [w.N, w.step, w.half, w.hR, w.hStep, w.coreK, w.shadowR], city: D ? { L: plain(D.L), t: plain(D.t), R: D.R, st: D.st } : null,
  surface: { ...Object.fromEntries(['seg', 'start', 'ids', 'cs', 'sf'].map((k) => [k, plain(S[k])])), n: [S.half, S.S, S.cell, S.B, S.nC], jb: S.jb, jcell: S.jcell }, cells: { ...H, start: plain(H.start), d: plain(H.d) },
  occlusion: pic(w.albedoTex), normals: pic(w.normalTex), shadow: plain(w.shadowData), lit: w.shadowLit, cover: pic(w.terrainMaps.city?.tex), depth: pic(water.U.fineTex?.value), waves: Uint8ClampedArray.from(w.waves || water.U.nrm.value.image.data),
  sea: [water.U.fineGrid.value.toArray(), ...['deepCol', 'shallowCol', 'sandCol'].map((k) => water.U[k].value.toArray().map((v) => +v.toFixed(7))), water.U.foamAmt.value, water.U.reef.value],
  shore: water.shore ? [plain(water.shore.pos), plain(water.shore.index)] : null }; };
// what stands on it, asked as the game does. core: only within the core map (past it the ground is the streamed tiles', which a restart keeps: World.reset)
function stands(w, core = false) {
  const r = mulberry32(91), P = Array.from({ length: 4000 }, (_, k) => { const s = k % 4 ? w.half * (core ? 1.98 : 2.1) : 3000; return [(r() - 0.5) * s, (r() - 0.5) * s]; }), T = w.tubes ? Array.from(new Float64Array(noWorld().E.memory.buffer, w.tubes.p, w.tubes.n * 8)) : [], walls = (L) => L.map((b) => [b.x, b.z, b.ux, b.uz, b.hl, b.hw, b.y0, b.y1]), start = (s) => (s ? { h: s.heading, at: [0, 1, 2, 5].map((k) => V(s.at?.(k))) } : null);
  return { at: P, heights: Float64Array.from(P, ([x, z]) => w.sampleGrid(x, z)), raw: Float64Array.from(P, ([x, z]) => w.rawHeight(x, z)), ground: P.slice(0, 2000).map(([x, z]) => { const g = w.groundAt(x, z); return [g.h, V(g.n), g.type]; }), top: Float64Array.from(P, ([x, z]) => w.maxGround(x, z)), road: Uint8Array.from(P, ([x, z]) => w.nearRoad(x, z, 12)),
    walls: P.slice(0, 200).map(([x, z]) => walls(w.wallBoxes(x, z, 60))), tubes: T, tunnels: Array.from({ length: Math.min(60, T.length / 8) }, (_, k) => walls(w.tunnelWalls(T[k * 8], T[k * 8 + 1], 30))), hit: Uint8Array.from(P, ([x, z]) => w.treeHit({ x, y: w.sampleGrid(x, z) + 2, z })),
    bare: w.flora.none, keep: w.flora.keep, sites: w.sites.map((s) => [s.kind, s.name, V(s.pos), s.heading, s.y, s.r, s.afloat, [0, 1, 2, 5].map((k) => V(s.at?.(k)))]), picks: [{ heli: true }, { boat: true }, {}].map((st) => w.startSite(st)?.kind ?? null),
    starts: ['road', 'park', 'evel'].map((k) => start(w.landStart(k))), runways: w.runways.map((s) => [s.name, s.back, s.x, s.z, s.h, s.len, s.width, s.heading, V(s.threshold)]), minimap: ['deep', 'shallow', 'sand'].map((k) => w.waterPal[k]), pad: w.pad && [w.pad.x, w.pad.z, w.pad.yaw, w.pad.top], marina: start(w.marina?.start), park: start(w.waterParks?.start), wind: V(w.windBase), sun: V(w.lightDir), weather: w.wx.heap.slice(), globe: new Float64Array(w.wx.E.memory.buffer, w.wx.E.wxEcef(w.wx.p) >>> 0, 9).slice(), thermals: w.thermals.slice(), chunks: (({ i0, j0, n, m, S, b }) => [i0, j0, n, m, S, ...b])(w.layGrid()), plan: w.stuntPlan ? JSON.stringify([w.stuntPlan.pads, w.stuntPlan.cut]) : null, arena: w.stuntPlan ? (({ x, z, yaw, h, link }) => [x, z, yaw, h, link])(w.stuntPlan.park) : null };
}
const OWN = ['bare', 'keep', 'sites', 'picks', 'starts', 'pad', 'marina', 'park'], built = (w) => { const near = [[w.pad, 60], [w.marina?.start.pos, 300], ...(w.helipads?.pads || []).map((q) => [q.pos, 30])].filter(([q]) => q), parks = [w.stunts?.park, w.stunts?.evel, w.waterParks?.park].filter(Boolean); return ([x, z]) => near.some(([q, d]) => Math.hypot(x - q.x, z - q.z) < d) || parks.some((q) => q.inside(x, z, 20)); }, without = (S, on) => { const o = { ...S, start: S.starts?.[0], top: S.top.map((h, k) => (on(S.at[k]) ? 0 : h)) }; for (const k of OWN) delete o[k]; return o; }; // (what the reference has none of)
// some frames of flight: what is waited for, the tubes near (the new World's: kern/place.h near; the old one's: the page's)
const near = (w) => { if (!w.building?.within) return null; const n = w.building.is.nNear, D = new Float64Array(w.building.E.memory.buffer, w.building.is._near, 198), q = (i, k) => Array.from(D.subarray(i * 8 + k, i * 8 + k + 4)), L = (k) => Array.from({ length: n }, (_, i) => q(i, k)); return [n, L(0), L(4), Array.from(D.subarray(192, 196)), Array.from(D.subarray(196, 198))]; };
function flown(w) { const cam = new THREE.PerspectiveCamera(60, 1.6, 0.5, 60000), v = new THREE.Vector3(60, 0, 0), T = w.tubes ? new Float64Array(noWorld().E.memory.buffer, w.tubes.p, 2).slice() : null, o = [];
  for (let k = 0; k < 24; k++) { const at = T && k > 7 ? T : [0, 840]; cam.position.set(at[0] + k * 9, w.waterLevel + 400, at[1]); cam.updateMatrixWorld(); w.update(1 / 60, cam, v, []); o.push([w.waitingOn(), k > 7 && T && near(w) ? near(w) : k > 7 && T ? [TUBES.tubeN.value, TUBES.tubeA.value.slice(0, TUBES.tubeN.value).map((q) => q.toArray()), TUBES.tubeB.value.slice(0, TUBES.tubeN.value).map((q) => q.toArray()), TUBES.tubeBox.value.toArray(), TUBES.tubeY.value.toArray()] : null]); }
  return o; }
// what the ground is drawn by (kern/placeSoil.h), against the page's own filling of it from the World's materials: at the last of those frames, then by night, the hills' shadows traced for the moon
function ground(K, id, w) {
  if (!w.tubes) TUBES.tubeN.value = 0; /* (the page's were the last place's that had any) */
  const pics = Array.from({ length: 18 }, (_, k) => k + 1), told = (fill) => { const s = new SoilK(w); fill.call(s, w, pics); const m = s.E.memory.buffer, o = [new Float64Array(m, s.p, 394).slice(), new Uint32Array(m, s.p + 394 * 8, 18).slice()]; s.end(null); return o; };
  for (const when of ['by day', 'by night, in a storm']) {
    if (when !== 'by day') { w.setWeather('storm'); w.setTime(23); } const [[a, p], [b, q]] = [told(SoilK.prototype.fill), told(soilFill)], n = b[288 + 56 + 15]; for (const d of [a, b]) for (let k = n * 4; k < 96; k++) d[k] = d[96 + k] = 0; if (!n) for (const d of [a, b]) d.fill(0, 288 + 56 + 16, 288 + 56 + 24); // (past the tunnels near: whatever was there; none: their box is nowhere)
    for (const d of [a, b]) for (let k = 0; k < 394; k++) if ((k >= 192 && k < 288) || (k >= 312 && k < 316) || (k >= 332 && k < 336)) d[k] = Math.fround(d[k]); // (the rock's colours, as the picture card is given them: the page's power function ends an ulp away)
    K.same(`${id}: what its ground is drawn by, ${when}`, a, b, `${n} tunnels near`); K.same(`${id}: its pictures, ${when}`, p, q);
  }
  w.setWeather('clear'); w.setTime(11);
}
// what lies on its ground out of the map (kern/placeWaters.h). The streams and falls: to a few millimetres (their own JavaScript walked the cliffs with other sums)
const lain = (w) => { const T = w.towns, F = w.falls, S = w.streams, f = F && wetOf(F), s = S && wetOf(S), l = lakesOf(T.lakes), r = riverOf(T.river); return { lakes: l && [l.pos, l.dep, l.index], pond: l && l.pond, river: r && [r.pos, r.uv, r.nor, r.index, r.box], cables: cablesOf(T.cableLines),
  near: [s ? [s.pos, s.st, s.more, s.index, [S.nRiver, S.nAll]] : null, f ? [f.pos, f.st, f.more, f.index, F.falls.flatMap((f) => [...f.top, ...f.foot, ...f.dir, f.w, f.drop])] : null], names: F ? F.falls.map((f) => f.name) : null }; };
function lies(K, id, A, B) {
  const { near: a, ...x } = lain(A), { near: b, ...y } = lain(B); K.each(`${id}: on its ground`, x, y); let bad = '', n = 0;
  for (const i of [0, 1]) { if (!a[i] !== !b[i]) bad ||= 'only one has any'; else if (a[i]) for (let k = 0; k < b[i].length; k++) { const p = a[i][k], q = b[i][k]; if (p.length !== q.length) { bad ||= `list ${i} ${k}: ${p.length} long, not ${q.length}`; continue; } n += q.length; for (let v = 0; v < q.length; v++) if (!(Math.abs(p[v] - q[v]) <= 3e-3)) { bad ||= `list ${i} ${k}, number ${v}: ${p[v]}, not ${q[v]}`; break; } } } K.ok(`${id}: on its ground: streams and falls`, bad, `${n} numbers`);
}
const next = (w) => Array.from({ length: 5 }, () => w.rnd());
const checker = () => { const out = []; return { out, ok: (name, bad, why = '') => out.push({ name, ok: !bad, why: String(bad || why).slice(0, 400) }), same(name, a, b, why) { let bad; try { bad = differ(b, a); } catch (e) { bad = e.message; } this.ok(name, bad, why); }, each(name, a, b) { for (const k in b) this.same(`${name}: ${k}`, a[k], b[k], ArrayBuffer.isView(b[k]) ? `${b[k].length}` : ''); } }; };

export async function runCase(c) {
  Date.now = () => 1.8e12; { const D = Date; globalThis.Date = class extends D { constructor(...a) { super(...(a.length ? a : [1.8e12])); } }; } /* (the moon's age: the same for all of them) */
  await placesReady(); await picturesReady(); if (c.order) return anyOrder(c.order); if (c.late) return late(c.late); if (c.wrong) return wrong(c.wrong); if (c.start) return starts(c.start); if (c.lost) return lost(c.lost);
  const K = checker(), { place: id, q } = c, count = () => noWorld().E.worldCount(); await withFiles(null, () => loadReal(LOCATIONS[id], q, null, c.squares ? { at: null } : null)); /* (as a start has it: the squares, the far city, the cliffs) */
  return withFiles(null, async () => {
    noWorld(); realData(LOCATIONS[id]).F; const none = count() - (realData(LOCATIONS[id]).net.first ? 1 : 0) /* (the roads opened as the place was loaded: the first World's, which goes with it) */, A = make(World, id, q), B = make(Was, id, q), a = made(A), sa = stands(A), core = stands(A, true); K.each(`${c.id} built`, a, made(B)); lies(K, c.id, A, B); K.each(`${c.id} stands`, without(sa, built(A)), without(stands(B), built(A))); const n = A.building.is.drawn; K.same(`${c.id}: the random numbers that come next`, next(A), next(B), `${n} drawn while it was built`); K.ok(`${c.id}: and none more drawn`, n === 1 ? '' : `${n}, not 1`);
    K.same(`${c.id}: frame by frame, what is waited for and the tunnels near`, flown(A), flown(B), A.tubes ? `${A.tubes.n} walls` : 'no tunnel'); ground(K, c.id, A); B.dispose();
    A.reset(); const again = make(World, id, q), sb = stands(again); K.each(`${c.id} made again`, made(again), a); K.each(`${c.id} made again stands`, sb, sa); K.each(`${c.id} after a restart`, made(A), a); { const { sun, wind, weather, thermals, ...r } = stands(A, true), { sun: s1, wind: w1, weather: w2, thermals: t2, ...f } = core; K.each(`${c.id} after a restart stands`, r, f); }
    if (id !== 'nyc' && c.squares) K.ok(`${c.id}: they are there`, A.layout?.clv ? '' : 'none'); A.dispose(); again.dispose(); if (c.squares) plainly(realData(LOCATIONS[id])); K.ok(`${c.id}: nothing of them left in the module`, count() === none ? '' : `${count()} places, ${none} before`); return K.out;
  });
}
// each file kept back a while of its own, by the seed
async function anyOrder(id) {
  const K = checker(), built = []; for (const seed of [1, 2, 3]) { const r = mulberry32(seed), came = []; await withFiles(null, () => loadReal(LOCATIONS[id], 'low'));
    await withFiles((s, get) => (OFF.test(s) ? null : new Promise((res) => setTimeout(res, r() * 40)).then(() => { came.push(s.split('/').pop()); return get(); })), () => loadReal(LOCATIONS[id], 'medium')); const w = await withFiles(null, async () => make(World, id, 'medium')); built.push({ came: came.join(' '), m: made(w), s: stands(w) }); w.dispose(); }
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
  await withFiles(null, () => loadReal(LOCATIONS[id], 'low')); const w = await withFiles(null, async () => make(World, id, 'low')); K.ok('and with all of them there again it loads', w.Hh?.length ? '' : 'nothing built'); w.dispose(); return K.out;
}
const plainly = (D) => { D.squares = D.farCity = D.cliffs = null; D.E.poNearLet(D.p); };
// A start of the game's (kern/placeFiles.h START): what it loads past the place's own, against the JavaScript that did (ref/place/startFiles.js, ref/ground/runtime.js prefetchMeshes); what is asked for and told, in what order;
// and the next start here, which asks only for what is about it
async function starts(id) {
  const K = checker(), loc = LOCATIONS[id], dir = `assets/real/${id}/`, old = {}, mem = (E, p, n, T) => new T(E.memory.buffer, p, n);
  await withFiles(null, async () => { old.squares = await Was0.loadSquares(loc).then(Was0.withFits); if (loc.city) old.far = await Was0.decodeFarCity(await Was0.farBytes(loc, Promise.resolve(old.squares))); if (['canyon', 'lauterbrunnen'].includes(id)) old.cliff = decodeCliff(new Uint8Array(gunzipSync(await (await real(dir + 'cliff.bin.gz')).arrayBuffer()))); });
  const go = async (at, q = 'low', more = {}) => { const log = [], part = (k) => () => { log.push(k); return new Promise((r) => setTimeout(r, 5)).then(() => { log.push(k + ' done'); }); }, start = { at, ...more, ready: Object.fromEntries(['models', 'pictures', 'cars', 'walls', 'blocks', 'shown'].map((k) => [k, part(k)])) };
    const D = await withFiles((s, get) => { if (OFF.test(s)) return null; log.push(s.split('?')[0]); return get().then((r) => { log.push(s.split('?')[0] + ' done'); return r; }); }, () => loadReal(loc, q, null, start)); return { D, log, where: start.where }; };
  const base = `${dir}layout/`, isNear = (s) => s.startsWith(base) && !s.includes('index.json') && !s.includes(' done');
  const about = async (D, at, name, log) => { const X = D.layout?.index; if (!X) { K.ok(`${name}: no layout, none of it`, log.some(isNear) ? 'some' : ''); return; } const S = X.size || 500, { squares: Q } = old, n = Q && new Set(Array.from({ length: Q.index.n.length / 2 }, (_, i) => Q.index.n[i * 2] + ',' + Q.index.n[i * 2 + 1])), on = (e) => { if (!n) return false; for (let c = Math.floor(e.iz * S / 400); c * 400 < (e.iz + 1) * S; c++) for (let a = Math.floor(e.ix * S / 400); a * 400 < (e.ix + 1) * S; a++) if (n.has(a + ',' + c)) return true; return false; };
    const asked = [], pre = await withFiles((s, get) => { if (s.startsWith(base) && !s.includes('index.json')) asked.push(s.split('?')[0]); return get(); }, () => prefetchMeshes(base, at).then(() => premesh(base))), skip = new Set(X.chunks.filter(on).flatMap((e) => [e.file, e.pm].filter(Boolean).map((f) => base + f)));
    K.same(`${name}: the chunks about it asked for`, log.filter(isNear).sort(), asked.filter((f) => !skip.has(f)).sort(), `${log.filter(isNear).length} of ${asked.length}`);
    const { E } = D; let bad = '', k = 0; for (const e of X.chunks) for (const [kind, f] of [[0, e.file], [1, e.pm]]) { if (!f || skip.has(base + f) || !asked.includes(base + f)) continue; const p = E.poNear(D.p, e.ix, e.iz, kind) >>> 0; if (!p) { bad ||= `${f}: not held`; continue; } const [b, m] = mem(E, p, 2, Float64Array), was = new Uint8Array(await pre.get(f)); bad ||= Buffer.compare(mem(E, b, m, Uint8Array), was) ? `${f}: other bytes` : ''; k++; E.hfree(b); if (E.poNear(D.p, e.ix, e.iz, kind)) bad ||= `${f}: held after it was taken`; } K.ok(`${name}: and held, each given out once`, bad || (k || !log.some(isNear) ? '' : 'none'), `${k} of them`); E.poNearLet(D.p); };
  const at = id === 'nyc' ? [-8750, 7250] : [0, 840] /* (New York's: over the river, by the new squares' edge) */, a = await go(at), { D, log } = a, i = (s) => log.indexOf(s); K.same('where it starts', a.where, at);
  if (old.squares) { const { fits, ...Q } = old.squares, now = D.squares; const by = (o) => Object.fromEntries(Object.entries(o || {}).sort(([a], [b]) => (a < b ? -1 : 1))); K.same('the squares\' index', { index: by(now?.index), dir: now?.dir }, { index: by(Q.index), dir: Q.dir }); } else K.ok('no squares', D.squares ? 'some' : ''); K.same('the far city\'s head', D.farCity?.hdr, old.far?.hdr);
  if (old.far) { const { E, p } = D, want = old.far.W, at = E.halloc(want.length * 2) >>> 0, ok = E.poFar(p, 0, want.length, at); K.ok('every word of the far city', !ok ? 'refused' : differ(want, new Int16Array(E.memory.buffer, at, want.length).slice()), `${want.length} words`); K.ok('and none past its end', E.poFar(p, want.length - 1, 2, at) ? 'taken' : ''); E.hfree(at); }
  if (old.cliff) { const c = D.cliffs, w = old.cliff; K.same('the cliffs', [c.x0, c.z0, c.sp, c.f, c.q, c.sub, c.n, mem(D.E, c.K, w.K.length, Int32Array).slice(), mem(D.E, c.D, w.D.length, Int16Array).slice()], [w.x0, w.z0, w.sp, w.f, w.q, w.sub, w.n, w.K, w.D]); } else K.ok('no cliffs', D.cliffs ? 'some' : '');
  const files = log.map((s, k) => (s.endsWith('.gz done') || s.endsWith('.json done') ? k : -1)).filter((k) => k >= 0); K.ok('the page\'s own parts begun with the files', ['models', 'pictures', 'cars', 'walls'].every((k) => i(k) >= 0 && i(k) < files[0]) ? '' : log.join(' ')); K.ok('the photographs for the chip after all the files', i('blocks') > files.at(-1) ? '' : log.slice(-9).join(' ')); K.ok('the words on the screen last of all', log.slice(-2).join() === 'shown,shown done' && i('shown') > i('blocks done') && ['models', 'pictures', 'cars', 'walls'].every((k) => i(k + ' done') < i('shown')) ? '' : log.slice(-9).join(' '));
  await about(D, at, 'the start', log); K.ok('there are some', log.some(isNear) ? '' : 'none'); if (old.squares) K.ok('some were left to the squares', D.layout.index.chunks.some((e) => e.file) ? '' : 'none');
  const hint = Was0.roadHint(loc, D.meta, D.osm.places), r = await go('road'); K.same('on the road: where that is', r.where, hint); K.ok('again: only what is about it asked for', r.log.filter((s) => s.startsWith('assets') && !isNear(s) && !s.endsWith(' done')).join(' ')); await about(r.D, hint, 'on the road', r.log);
  const s = await go([0, 840], 'low', { kept: true }); K.ok('again, its World kept too: nothing asked for', s.log.filter((q) => q.startsWith('assets')).join(' ')); K.ok('and the words still last', s.log.at(-1) === 'shown done' ? '' : s.log.join(' '));
  const m = await go('road', 'medium'); K.same('on the road, the place not yet here: where that is', m.where, hint); plainly(m.D); return K.out;
}
// a start's file that is missing, cut short or of another bake: the load ends by its name, as it did
async function lost(id) {
  const K = checker(), loc = LOCATIONS[id], dir = `assets/real/${id}/`, ix = JSON.parse(await (await real(dir + 'squares.json')).text()); const canyon = LOCATIONS.canyon; await withFiles(null, async () => { await loadReal(loc, 'medium'); await loadReal(canyon, 'medium'); }); /* (what is held of them is of another tier: every try below asks for all of it) */
  const run = async (id2, first) => withFiles(first, () => loadReal(LOCATIONS[id2], 'low', null, { at: null })).then((D) => { plainly(D); return 'it loaded'; }, (e) => e.message);
  const index = (o) => async () => new Response(JSON.stringify({ ...ix, ...o })), half = async (get) => { const b = await (await get()).arrayBuffer(); return new Response(b.slice(0, b.byteLength >> 1)); }, was = (o) => { try { Was0.checkIndex({ ...ix, ...o }, dir + 'squares.json'); return 'fine'; } catch (e) { return e.message; } };
  for (const [name, o] of Object.entries({ 'another format': { v: 9 }, 'half a square': { n: ix.n.slice(1) }, 'squares not numbers': { f: ['a', 'b'] }, 'near without far': { n: ix.n.slice(2) }, 'trees off them': { t: [999, 999] }, 'parts without a library': { lib: null }, 'a part by a wrong name': { names: ['../x'] }, 'parts without names': { names: [] } })) { const want = was(o), got = await run(id, (s) => (s.endsWith('/squares.json') ? index(o)() : null)); K.ok(`the index, ${name}: as it was said`, got === want && want !== 'fine' ? '' : `${got} <> ${want}`, got); }
  K.ok('the index names no buildings', /buildings\.gz: the index names none/.test(await run(id, (s) => (s.endsWith('/squares.json') ? index({ b: '' })() : null))) ? '' : 'said otherwise');
  for (const [p, f, cut] of [[id, 'squares.json', 1], [id, 'buildings.gz', 1], [id, 'farcity.bin.gz', 1], ['canyon', 'cliff.bin.gz', 1]]) for (const [how, answer] of [['missing', async () => new Response('', { status: 404 })], ['cut short', half]]) { const m = await run(p, (s, get) => (s.split('?')[0].endsWith('/' + f) ? answer(get) : null)); K.ok(`${f} ${how}: said by its name`, m !== 'it loaded' && m.includes(f) && m.startsWith('assets/real/') && (how !== 'missing' || m.includes('404')) ? '' : m, m); }
  { const m = await run(id, (s, get) => (s.split('?')[0].endsWith('/buildings.gz') ? get().then(async (r) => { const b = gunzipSync(await r.arrayBuffer()); b[b.length >> 1] ^= 1; return new Response(gzipSync(b)); }) : null)); K.ok('buildings.gz, a byte of it changed: said by its name', m.includes('buildings.gz') && m !== 'it loaded' ? '' : m, m); }
  /* (the photographs' pixels from photos.js: neither JPEG asked for, theirs what the ground's colours come of; one that fails is said by its name) */
  { const asked = [], n = 64, px = (v) => ({ d: new Uint8Array(n * n * 4).fill(v), n }), P = { hi: px(90), far: px(40) }, get = (pixels) => withFiles((s) => { if (/\.jpg/.test(s)) asked.push(s); return null; }, () => loadReal(canyon, 'low', null, { at: null, pixels })).then((D) => { const o = [0, 1].map((q) => { const p = new Uint32Array(D.E.memory.buffer, D.E.pdTables(D.p) >>> 0, 4)[2 + q]; return new Uint8Array(D.E.memory.buffer, p, n * n * 4).slice(); }), w = [D.hiBmp.width, D.farBmp.width]; plainly(D); return [w, ...o]; }, (e) => e.message);
    const bad = Promise.reject(new Error('assets/photos/x: 404')); bad.catch(() => {}); const m = await get(bad); K.ok('stored photographs that fail: said by their name', m === 'assets/photos/x: 404' ? '' : String(m).slice(0, 200)); K.same('stored photographs: their pixels taken', await get(Promise.resolve(P)), [[n, n], P.hi.d, P.far.d]); K.ok('and no JPEG asked for', asked.join(' ')); }
  const D = await withFiles(null, () => loadReal(loc, 'low', null, { at: null })); K.ok('and with all of them there again it loads', D.squares && D.farCity ? '' : 'not all of it'); plainly(D); return K.out;
}
