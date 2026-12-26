// Node suite: what is built into the world and what comes down in it as C++ draws them (kern/things.h, kern/nightlamps.h, kern/signs.h, kern/wreck.h; src/thingsK.js), through the page's own
// layers (src/gfx/layers/signs.js, lights.js, landmarkBridges.js, roadStructures.js, layoutStructures.js, furniture.js, destruct.js, sites.js, parts.js), with a renderer made of maps
// (node/pagecore.mjs): there, finite, every kind of it seen as the camera goes and things change; nothing refused, nothing sent while nothing changes, nothing left. The bridges are
// New York's file at every level of quality; the roads' and the layout's meshes made up here (Node's World has none built); the signs those of New York's survey, on another place's ground.
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Place, Stage } from '../../src/place.js';
import { mulberry32 } from '../../src/noise.js';
import { idsFrom } from '../../src/penIds.js';
import { WorldK } from '../../src/worldK.js';
import { STEP } from '../../src/stepClock.js';
import { SolidsK } from '../../src/solidsK.js';
import { CrowdK } from '../../src/peopleK.js';
import { Effects } from '../../src/effects.js';
import { NavLights } from '../../src/navLights.js';
import { Signs } from '../../src/signs.js';
import { furnitureModels } from '../../src/placeModels.js';
import { bridgesFile, openBridges } from '../../src/bridges.js';
import { buildingMaterial, updateBuildingLights, DMG } from '../../src/buildings.js';
import { pieces } from '../../src/gfx/layers/pieces.js';
import { ChunksK } from '../../src/layout/chunksK.js';
import { StreamK, COARSE, FINE } from '../../src/streamK.js';
import { packed } from './node/layoutblock.mjs';
import { setLook } from '../../src/matLook.js';
import { RingRace } from '../../src/missions.js';
import { STOCK_FIT } from '../../src/launchpad.js';
import { analyze } from '../../src/design.js';
import { castersOf, shadowCfg } from '../../src/gfx/quality.js';
import { STRUCT_PIECE } from '../../src/roadsK.js';
import { noWorld } from '../../src/worldK.js';
import { putIn } from '../../src/kernMod.js';
import { roadStart } from '../../src/landStart.js';
import { glowTexture } from '../../src/materials.js';
import { ROAD_U } from '../../src/roadSurface.js';
import { paving } from '../../src/soilK.js';
import { recOf, lender } from './node/roadblock.mjs';
import { PAGE, one, finite, beside, cam, look, gone, drawn, noisy } from './node/beside.mjs';
const FILES = ['signs', 'lights', 'landmarkBridges', 'roadStructures', 'layoutStructures', 'furniture', 'destruct', 'sites', 'parts'];
for (const f of FILES) { await import(`../../src/gfx/layers/${f}.js`); }
export const nodeSuite = { files: ['kern/stood.h', 'kern/facade.h', 'kern/cells.h', 'src/gfx/walls.js', 'src/gfx/layers/landmarkBridges.js', 'kern/scene.h', 'src/soilK.js', 'kern/things.h', 'kern/lining.h', 'kern/chunks.h', 'kern/chunkBlock.h', 'src/layout/chunksK.js', 'tools/test/node/layoutblock.mjs', 'kern/nightlamps.h', 'kern/signs.h', 'kern/wreck.h', 'kern/debris.h', 'kern/roam.h', 'kern/geom.h', 'kern/skypics.h', 'kern/traffic.h', 'kern/weld.h', 'kern/pen.h', 'kern/world.h', 'kern/game.cpp', 'src/thingsK.js', 'src/signs.js', 'src/destruction.js', 'src/bridges.js', 'src/navLights.js', 'src/worldK.js', 'src/roadsK.js', 'src/gfx/pen.js', 'src/gfx/layers/pieces.js', ...FILES.map((f) => `src/gfx/layers/${f}.js`), 'assets/real/nyc/bridges*.bin.gz', 'tools/test/node/pagecore.mjs', 'tools/test/node/beside.mjs', 'tools/test/tapecore.js', 'tools/test/structk.js', 'kern/partsShown.h', 'kern/partsDraw.h', 'kern/boards.h', 'kern/sited.h', 'kern/sitesBuild.h', 'src/launchpad.js', 'src/marina.js', 'src/helipad.js', 'src/stuntKit.js', 'src/missions.js', 'src/realLandmarks.js'], headless: true };
export const cases = () => [['roads', 'islands', 2], ['lining', 'islands', 2], ['bridges', 'islands', 4], ['signs', 'islands', 4], ['wreck', 'islands', 4], ['sites', 'canyon', 8], ['sites', 'lauterbrunnen', 8], ['sites', 'islands', 8], ['sites', 'nyc', 12], ['lamps', 'islands', 2], ['parts', 'nyc', 10]].map(([what, place, cost]) => ({ id: `${what} ${place}`, what, place, ...(what === 'parts' ? {} : { world: place }), cost })); // (parts: a World of its own, on the new ground's squares)

const SITES = ['stuntPark', 'waterPark', 'evelJump', 'evelJump-chute', 'world.pad.group', 'world.pad.stand', 'world.marina.group', 'world.marina.boats', 'world.helipads.group', 'F.mission.group', 'world.towns.landmarks'];
// one side of a pair: its layers over their own renderer; apart(): '' or what of it isn't finite
const both = async (ids, F, o) => { const B = await one(ids, F, o); B.apart = () => finite(drawn(B.N)); return B; };
let R; const jig = (k = 1) => (R() - 0.5) * k, pick = (L) => L[Math.floor(R() * L.length)], tint = (m) => { m.color.setRGB(R(), R(), R()); m.emissive?.setRGB(R(), R(), R()); if (m.emissive) m.emissiveIntensity = R() * 3; if (m.isMeshStandardMaterial) { m.roughness = R(); m.metalness = R(); } };
const picture = (n = 4) => { const t = new THREE.DataTexture(Uint8Array.from({ length: n * n * 4 }, () => R() * 255), n, n); t.needsUpdate = true; return t; };
// n triangles strewn over a square `wide` across, with normals and whatever else is asked: { uv, color, aMR }
function strewn(n, wide, { more = {}, index = Uint16Array, x = 0, z = 0 } = {}) {
  const g = new THREE.BufferGeometry(), P = [], N = [], v = new THREE.Vector3(); for (let i = 0; i < n; i++) { const a = x + jig(wide), b = z + jig(wide); for (let k = 0; k < 3; k++) { P.push(a + jig(8), R() * 9, b + jig(8)); v.randomDirection(); N.push(v.x, v.y, v.z); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); for (const [k, s] of Object.entries(more)) g.setAttribute(k, new THREE.Float32BufferAttribute(Array.from({ length: n * 3 * s }, () => R()), s));
  if (index) { const I = index.from({ length: n * 3 }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); for (let k = 0; k < 3; k++) [I[i * 3 + k], I[j * 3 + k]] = [I[j * 3 + k], I[i * 3 + k]]; } g.setIndex(new THREE.BufferAttribute(I, 1)); } return g;
}
const lampsWas = () => new THREE.PointsMaterial({ size: 3, color: new THREE.Color(3.2, 2.2, 1.1), map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }); // (a lamps' material, as the old roads have: roadsK.js)
let c0 = null; const topOf = (o) => { while (o.parent) o = o.parent; return o; };
export async function runCase(c, { presets }) {
  c0 = c;
  R = mulberry32(5); let sky = null; const real = performance.now, get = document.getElementById, rnd = Math.random, bmp = globalThis.createImageBitmap; let clock = 0; performance.now = () => (clock += 1e-3); document.getElementById = (id) => (id === 'c' ? PAGE : get.call(document, id));
  try {
    const { worldAt, nodeWorld, squaresAt } = await import('./node/world.mjs'), { world: W } = c.world ? await worldAt(c.place) : await nodeWorld(c.place, 'low', { squares: true }), out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }); if (c.world) { W.reset(); W.destruct?.reset(); /* (another suite's flight may have left its marks) */ } else { const { pos } = roadStart(W); await squaresAt(W, pos.x, pos.z); W.from = pos; } sky = [W, W.wx.heap.slice()]; Math.random = () => R(); await CASES[c.what]({ W, ok, presets, add: (name, bad, why = '') => ok(name, !bad, bad || why) }); idsFrom(null); return out;
  } finally { sky?.[0].wx.heap.set(sky[1]); performance.now = real; document.getElementById = get; Math.random = rnd; globalThis.createImageBitmap = bmp; STEP.on = false; }
}
// n frames of a pair: change(i) before each, half of them asked for again with nothing changed; now and then not shown, or put by and taken back -> how they differ, first; what programs were seen
async function run(B, n, change, { seen = new Map(), how, off = true } = {}) {
  let bad = '', idle = 0, first = 0; for (let i = 0; i < n; i++) { await change(i); B.on(!off || i % 23 !== 22); const k = B.frame(cam); if (!i) first = k; const w = B.apart(how); if (w) bad ||= `frame ${i}: ${w}`; if (i % 3 === 0) idle += B.again(cam); for (const d of drawn(B.N)) { const s = `${d.mat}${d.parts?.levels ? ' levels' : d.parts ? ' pieces' : ''}${d.within?.near ? ' band' : ''}`; seen.set(s, (seen.get(s) || 0) + 1); } }
  B.on(true); return { bad, idle, first, seen, told: [...seen].map(([k, v]) => `${k} ${v}`).join(', ') };
}
// the same after: put by (nothing shown, nothing sent) and taken back; a new renderer; all let go
async function lives({ ok, add }, B, ids, F) {
  B.frame(cam); const n0 = B.N.C.shown().length; for (const l of B.L) l.now.park(true); const hid = B.N.C.shown().length, sent = B.L.reduce((s, l) => s + l.now.frame({ camera: cam }), 0); for (const l of B.L) l.now.park(false); B.frame(cam); ok('put by, nothing of it shows; taken back, it is all there', !hid && !sent && n0 > 0 && B.N.C.shown().length === n0, `${n0} shown, then ${hid}, ${sent} sent, then ${B.N.C.shown().length}`);
  B.end(); add('nothing refused, nothing left', await gone(B.N)); const C = await both(ids, F, { caster: false }); C.frame(cam); C.frame(cam); add('a new renderer: drawn, with no shadows', C.apart() || (C.N.C.shown().length ? '' : 'nothing drawn')); C.end(); add('nothing left of that either', await gone(C.N));
}

const CASES = {
  // road tiles and the baked layout's structures: made, made again, taken away; their pieces, their far forms, the lamps
  async roads({ W, ok, add }) {
    const S = { ...W.roadGroup.userData.structs }, burn = (v) => { W.wx.set({ lampsOn: v }); S.lampMat.opacity = v; S.lampMat.visible = v > 0; }; S.lampMat = lampsWas(); /* (as the World's roads have them; the lamps by the hour: world.js relit) */
    const tile = () => ({ built: false, meshes: [], lampObjs: null, lampPoles: null }), G = new Place('roads'), T = Array.from({ length: 6 }, tile), U = (G.userData = lender(noWorld().E, putIn, S)), KEY = new Map([[S.concrete, 'bridge'], [S.tubeMat, 'tube'], [S.tubeLight, 'light']]); U.tiles = T; /* (one's tiles of meshes, the other's blocks) */
    const mesh = (m, kind) => { const g = strewn(kind ? 60 + Math.floor(R() * 200) : 9, kind ? 40 + R() * 2000 : 4, { x: 120, z: 120 }); g.computeBoundingBox(); if (kind > 1) { const I = g.index.array, p = pieces(I, g.attributes.position.array, [0, I.length], STRUCT_PIECE)[0], w = g.boundingBox; for (const q of p) q.box ||= [...w.min, ...w.max]; g.userData.parts = p; if (kind > 2) { const runs = [], F = []; p.forEach((q, i) => { const n = i % 3 ? Math.floor(q.count / 6) * 3 : 0; runs.push(F.length, n); for (let k = 0; k < n; k++) F.push(I[q.offset + k]); }); g.userData.far = { index: Uint32Array.from(F), runs: Int32Array.from(runs) }; } } return new THREE.Mesh(g, m); };
    const lamps = (t) => { const n = 1 + Math.floor(R() * 90), P = Array.from({ length: n }, () => [jig(1500), R() * 20, jig(1500), R() * 6].map(Math.fround)); t.lampPoles = P.flat(); const pts = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap((p) => [p[0], p[1] + 7, p[2]]), 3)), S.lampMat); t.lampObjs = [new THREE.Object3D(), pts]; U.light(T.indexOf(t), t.lampPoles, pts.geometry.attributes.position.array); };
    const F = { world: Object.create(W, { roadGroup: { value: G } }) }, ids = ['world.roadGroup.structures'], B = await both(ids, F, { caster: true });
    const r = await run(B, 90, (i) => {
      look(jig(3000), 5 + R() * 300, jig(3000), 0, 0, 0); const t = pick(T); if (i % 3 === 0) { t.built = true; const m = mesh(pick([S.concrete, S.tubeMat, S.tubeLight]), Math.floor(R() * 4)), u = m.geometry.userData; t.meshes = [...t.meshes, m]; U.give(T.indexOf(t), { structs: [recOf(m.geometry, KEY.get(m.material), { parts: u.parts, far: u.far })] }); } if (i % 5 === 1 && t.built) lamps(t); if (i % 17 === 16) { t.lampObjs = null; U.light(T.indexOf(t), [], []); }
      burn(i % 9 < 6 && i % 11 !== 10 ? R() : 0); G.visible = i % 13 !== 12; G.high = i % 29 === 28;
    });
    add('drawn, finite', r.bad, r.told); ok('nothing changed, nothing sent', !r.idle, `${r.idle}: ${[...noisy]}`); ok('all of it was seen', ['struct_low pieces', 'struct_low levels', 'struct_low', 'struct_low_inst', 'struct_low_unlit', 'lamp_pts_low'].every((k) => r.seen.has(k)), r.told); G.visible = true; G.high = false; burn(1); await lives({ ok, add }, B, ids, F);
  },
  // the baked layout's retaining walls and railways: chunks come, are drawn near and far, and go
  async lining({ W, ok, add }) {
    const std = (o) => new THREE.MeshStandardMaterial(o), group = new Place('layout'), [, gravel, slabs] = paving().map((u) => { const t = (u.value = picture().clone()); t.needsUpdate = true; return t; }), blunt = (t) => { const c = t.clone(); c.anisotropy = 1; c.needsUpdate = true; return c; }, mats = { wall: std({ map: blunt(slabs), color: 0xffffff, roughness: 0.92 }), ballast: std({ color: 0x4e463e, roughness: 0.92 }), deck: std({ color: 0x9a968e, roughness: 0.9 }), tube: std({ color: 0x6e6c66, emissive: 0x2a2924, roughness: 0.9, side: THREE.DoubleSide }), sleeper: std({ color: 0x5a4a3a, roughness: 0.95 }), steel: std({ color: 0x8b9097, metalness: 0.8, roughness: 0.4 }) };
    setLook(mats.ballast, 'test-ballast', [{ tDet: { value: blunt(gravel) } }]); const late = mats.wall.map.image; mats.wall.map.image = { width: 0, height: 0 };
    let eager = false; const ground = (x, z) => Math.sin(x) * 4, SIZE = 250, sk = new StreamK(SIZE, Array.from({ length: 256 }, (_, i) => ({ ix: (i & 15) - 8, iz: (i >> 4) - 8 })), { fine: 900, load: 2500, drop: 4000, ahead: 4 }), ck = new ChunksK({ sampleGrid: ground }, sk, false, () => {}), num = (c) => sk.num(c.ix, c.iz), box = (c) => [c.ix * SIZE, c.iz * SIZE, SIZE]; ck.open(mats, false);
    // (a chunk's walls and railways, in its fine block; its level, which it may have by its coarse one before that is in)
    const N = { put(c, d) { const B = packed(d, box(c)); ck.put(num(c), FINE, B, false); ck.works(num(c), B, true); if (!c.far) { c.far = true; ck.put(num(c), COARSE, packed({}, box(c)), false); } }, level(c, lv) { if (!c.far) { c.far = true; ck.put(num(c), COARSE, packed({}, box(c)), false); } ck.show(num(c), lv === 'fine' ? FINE : COARSE, 0, false, false); }, drop(c) { ck.drop(num(c)); c.far = false; } };
    const F = { world: Object.create(W, { layout: { value: { group, mats, ck, sk, eager: () => eager } } }) }, ids = ['world.layout.structures'], live = new Map();
    const lists = (c, n, wide, idx) => { const g = strewn(n, wide, { more: { uv: 2 }, index: idx, x: (c.ix + 0.5) * SIZE, z: (c.iz + 0.5) * SIZE }), A = g.attributes; return { pos: A.position.array, nrm: A.normal.array, uv: A.uv.array, idx: g.index.array }; }, tell = (f, ...a) => N[f](...a);
    const come = (c) => { const what = R(), d = {}; live.set(`${c.ix},${c.iz}`, c); if (what < 0.7) d.wall = lists(c, 12 + Math.floor(R() * 60), 240, pick([Uint16Array, Uint32Array])); if (what > 0.4) { const rb = { pos: {}, nrm: {}, idx: {}, piers: Float32Array.from({ length: 6 * Math.floor(R() * 4) }, (_, i) => [(c.ix + R()) * SIZE, (c.iz + R()) * SIZE, 2 + R() * 9, 0.6, 0.8, 1 + R() * 3][i % 6]) }; for (const k of ['ballast', 'deck', 'tube', 'sleeper', 'steel']) if (R() < 0.75) { const L = lists(c, 10 + Math.floor(R() * 80), 240, Uint32Array); rb.pos[k] = L.pos; rb.nrm[k] = L.nrm; rb.idx[k] = L.idx; } d.rails = rb; } N.put(c, d); };
    const step = () => { const c = { ix: Math.floor(jig(12)), iz: Math.floor(jig(12)) }, k = `${c.ix},${c.iz}`, had = live.get(k); if (!had) { if (R() < 0.5) tell('level', c, 'coarse'); come(c); } else if (R() < 0.35) { tell('drop', c); live.delete(k); } else { had.level = R() < 0.5 ? 'fine' : 'coarse'; tell('level', c, had.level); } };
    const B = await both(ids, F, { caster: true }), on = (l, k) => { let n = 0; for (const d of drawn(l)) if (d.mat === k) n += d.count; return n; }; let bad = '', idle = 0; const seen = new Map();
    for (let i = 0; i < 60; i++) { // (each time, long enough for all that waits to be joined, one square a frame)
      for (let k = 0; k < 1 + (i % 5) * 2; k++) step(); if (i === 4) mats.wall.map.image = late; look(jig(3000), 5 + R() * 300, jig(3000), 0, 0, 0); group.visible = i % 13 !== 12; eager = i % 3 === 0; for (let k = 0; k < (eager ? 1 : 26); k++) { STEP.skew += 401; B.frame(cam); } const w = B.apart(); if (w) bad ||= `step ${i}${eager ? ' (loading)' : ''}: ${w}`; STEP.skew += 401; idle += B.again(cam); for (const d of drawn(B.N)) seen.set(d.mat + (d.parts ? ' pieces' : ''), 1);
    }
    add('settled, drawn, finite', bad, [...seen.keys()].join(', ')); ok('nothing changed, nothing sent', !idle, idle); ok('all of it was seen', ['struct_low pieces', 'struct_low_tex pieces', 'struct_low_vcol pieces', 'struct_low_det pieces'].every((k) => seen.has(k)), [...seen.keys()]);
    // in flight: no wall is ever missing, one square a frame is joined at most, and none twice within 400 ms
    group.visible = true; eager = false; let gap = '', many = 0, joins = 0; for (const c of live.values()) tell('level', c, 'fine'); for (let k = 0; k < 40; k++) { STEP.skew += 401; B.frame(cam); } B.frame(cam); const all = on(B.N, 'struct_low_tex'), big = () => new Set([...B.N.C.mesh.values()]);
    for (const c of live.values()) tell('level', c, 'coarse'); const t0 = performance.now(); let frames = 0; for (let k = 0; k < 60; k++) { const a = big(); STEP.skew += 10; B.frame(cam); const got = [...big()].filter((m) => !a.has(m)).length; if (got) { joins++; frames = k + 1; } many = Math.max(many, got); const n = on(B.N, 'struct_low_tex'); if (n < all) gap ||= `frame ${k}: ${n} corners of ${all}`; }
    ok('in flight no wall is missing while they are joined', all > 0 && !gap, gap || `${all} corners`); ok('a square a frame', many === 1 && joins > 3 && frames <= 16, /* (a square with one wall has none to join) */ `${many} at once, ${joins} in ${frames} frames`);
    const c0 = [...live.values()].find((c) => [...live.values()].filter((d) => Math.floor(d.ix / 4) === Math.floor(c.ix / 4) && Math.floor(d.iz / 4) === Math.floor(c.iz / 4)).length > 2), before = big(); STEP.skew += 401; B.frame(cam); N.put(c0, { wall: lists(c0, 9, 200, Uint16Array) }); B.frame(cam); const first = [...big()].filter((m) => !before.has(m)).length, mid = big(); tell('drop', c0); live.delete(`${c0.ix},${c0.iz}`); for (let k = 0; k < 20; k++) { STEP.skew += 10; B.frame(cam); } const soon = [...big()].filter((m) => !mid.has(m)).length; STEP.skew += 401; B.frame(cam); const then = [...big()].filter((m) => !mid.has(m)).length;
    ok('joined again at most every 400 ms', first > 0 && !soon && then > 0, `${first} at once, ${soon} within 200 ms, ${then} after`); for (let k = 0; k < 9; k++) { STEP.skew += 401; B.frame(cam); } add('and drawn after that', B.apart());
    await lives({ ok, add }, B, ids, F); ck.free(); sk.free(); ok('nothing to ask for once let go', !ck.lining && !ck.drawn);
  },
  // New York's bridges at every level of quality, as they are neared and left
  async bridges({ W, ok, add }) {
    const old = lampsWas(), mat = buildingMaterial({ cellPx: 128, interiors: false, lean: true }), all = new Map(), group = new Place('towns'); let bad = '', idle = 0, counts = 0; const lie = (m) => (m.p0 ? m : { p0: [m.c[0], 40, m.c[1]], p1: [m.c[0], 40, m.c[1]], halfW: 30 }); /* (Low has no lines: its bridges are of one level) */ const burn = (v) => { W.wx.heap[W.wx.at('lights', 1)] = v; old.opacity = v; old.visible = true; }; burn(1); /* (the weather's word for the lamps, and what World.relit makes of it) */
    for (const q of ['low', 'medium', 'high', 'ultra']) {
      const f = await openBridges(await (await fetch(new URL(`../../assets/real/nyc/${bridgesFile(q)}`, import.meta.url))).arrayBuffer(), q), F = { world: Object.create(W, { rwyLightsMat: { value: old }, qName: { value: q }, towns: { value: { group, landmarks: { bridges: f, mat } } } }) }, ids = ['world.towns.bridges', 'world.towns.bridgeLights'], B = await both(ids, F, { caster: true }), had = new Set(), m = f.items.map((it) => it.m), seen = new Map();
      F.world.time = W.wx.heap[W.wx.at('time', 1)] = 21.4; const r = await run(B, 40, (i) => { updateBuildingLights(F.world, F.world.t); const b = lie(m[(i >> 2) % m.length]), d = 200 + (i % 4) * 2400 * R(); look((b.p0[0] + b.p1[0]) / 2 + d, 60 + R() * 200, (b.p0[2] + b.p1[2]) / 2 + jig(d), b.p0[0], 40, b.p0[2]); group.visible = i % 11 !== 10; if (i % 7 === 6) burn(pick([0, 0.4, 1])); }, { seen });
      for (const d of drawn(B.N)) had.add(`${d.mat} ${d.count}`); bad ||= r.bad && `${q}: ${r.bad}`; idle += r.idle; for (const [k, v] of seen) all.set(`${q} ${k}`, v); group.visible = true; burn(1); const by = new Set(); for (const d of [100, 1200, 3000, 5000, 9000]) { const b = lie(m[0]); look(b.p0[0] - d - b.halfW, b.p0[1], b.p0[2], 0, 0, 0); B.frame(cam); const w = B.apart(); if (w) bad ||= `${q}, ${d} m off: ${w}`; by.add(drawn(B.N).filter((d) => d.mat === 'building_low_ddn').map((d) => d.count).join()); } counts = by.size;
      if (q === 'ultra') await lives({ ok, add }, B, ids, F); else { B.end(); const w = await gone(B.N); if (w) bad ||= `${q}: left ${w}`; }
    }
    add('drawn, finite, at every level of quality', bad, [...all].map(([k, v]) => `${k} ${v}`).join(', ')); ok('nothing changed, nothing sent', !idle, `${idle}: ${[...noisy]}`); ok('all of it was seen, Ultra at each of its levels', counts >= 4 && ['low struct_low_line', 'high struct_low_cable', 'ultra lamp_pts_low', 'ultra building_low_ddn'].every((k) => all.has(k)), `${counts} levels; ${[...all.keys()].join(', ')}`);
  },
  // the signs: relief cells asked for and dropped, the streets' about the camera; as many a frame as there is time for; those there gone and there again
  async signs({ W, ok, add }) {
    const at = Object.create(W, { loc: { value: {} } }), meta = { north: 0, lat0: 40.758, lon0: -73.9855 }, SD = JSON.parse(gunzipSync(readFileSync(new URL('../../assets/real/nyc/signs.json.gz', import.meta.url)))), K = WorldK.of(W), session = noWorld().E, near = new SolidsK({ E: session }); /* (as in the game: made in the session's heap, drawn from the World's) */
    const signs = () => { const S = new Signs(at, meta, 'ultra', near); S.w = W; S.survey(SD); return S; }, A = signs(), F = { world: Object.create(W, { towns: { value: { city: { signs: A } } }, qName: { value: 'ultra' } }) }, ids = ['world.towns.signs'], live = [];
    const cell = () => { const x = jig(800), z = jig(800), L = [], sb = []; for (let i = 0; i < 9; i++) { const n = 4, bx = x + jig(200), bz = z + jig(200), w = 6 + R() * 20, y = 5, h = 6 + R() * 40, a0 = R() * 6, P = Array.from({ length: n }, (_, j) => [bx + Math.cos(a0 - j / n * 6.2831853) * w, bz + Math.sin(a0 - j / n * 6.2831853) * w]), D = new Float64Array(32 + 3 * n); D[0] = Math.floor(R() * 1e6); D[2] = n; D[4] = 1; D[6] = y; D[7] = y + h; D[8] = y + h + 1; P.forEach((p, j) => { D.set(p, 32 + j * 2); D[32 + 2 * n + j] = 1; }); L.push(...D); sb.push(...P[1], ...P[0], R() * 2, 3 + R() * (w - 2), y + 3, y + 3.5, R()); } const b = R() < 0.8 ? Float64Array.from(sb) : null, D = Float64Array.from(L); live.push(A.cell(x, z, D, b)); };
    const sheet = { width: 64, height: 32, close() {} }; globalThis.createImageBitmap = async () => sheet; STEP.on = true; look(0, 80, 0, 100, 0, 100); const B = await both(ids, F, { caster: true });
    const room = session.snRoom(A.p) >>> 0;
    const r = await run(B, 60, (i) => { if (i % 4 === 0) cell(); if (i % 7 === 6 && live.length) A.drop(live.splice(Math.floor(R() * live.length), 1)[0]); look((i >> 3) * 160 + jig(10), 60, (i >> 4) * 90, 0, 0, 0); W.lightsK = i % 9 > 5 ? R() * 0.2 : 0; A.update(); });
    ok("what the session's module made, the World's never made longer", room && session.snRoom(A.p) >>> 0 === room, `${room}, then ${session.snRoom(A.p) >>> 0}`);
    add('drawn, finite', r.bad, `${r.told}; ${live.length} cells`); ok('nothing changed, nothing sent', !r.idle, r.idle); ok('all three kinds and the streets\' were seen', Object.values(A.stats).filter((n) => n > 0).length >= 6, JSON.stringify(A.stats));
    const all = drawn(B.N), left = B.N.C.left().length; F.world.towns.city.signs = { on: true, p: 0 }; B.L[0].now.frame({ camera: cam }); F.world.towns.city.signs = A; const none = B.N.C.shown().length; ok('the signs gone, what was drawn of them is gone', !none && B.N.C.left().length < left, `${none} shown`); STEP.on = false; let frames = 0, most = 0; const more = () => { const n = B.N.C.mesh.size; B.L[0].now.frame({ camera: cam }); most = Math.max(most, B.N.C.mesh.size - n); }; more(); const asked = drawn(B.N).length; while (beside(all, drawn(B.N)) && frames++ < 200) more();
    ok('made again: the cells asked for at once, the streets\' a few a frame till all are there', frames > 0 && frames < 200 && asked >= live.length && asked < all.length, `${frames} frames, ${asked} at first, ${most} groups at most`); STEP.on = true; B.end(); add('nothing refused, nothing left', await gone(B.N)); const N = await both(ids, F, { caster: false }); N.L[0].now.frame({ camera: cam }); add('a new renderer: all there', beside(all.map((d) => ({ ...d, cast: false })), drawn(N.N))); N.end(); add('nothing left of that either', await gone(N.N)); A.free(); near.free();
  },
  // buildings knocked about: chunks, glass, mounds, marks, hollows, a falling top; and the street's furniture
  async wreck({ W, ok, add }) {
    const X = W.destruct, T = W.towns, fx = new Effects({ world: W }), E = new Map(); for (const g of [T.city ? null : T.grid, T.city?.grid]) if (g) for (const a of g.values()) for (const e of a) if (e.dk && e[3] > 3 && !e.through && !e.passage) E.set(e.dk, e); const L = [...E.values()].sort((a, b) => b[3] - a[3]), at = (e, up) => { const o = X.get(e).ob; return new THREE.Vector3(o.x + o.ux * o.hl * 0.98, e[1] + e[3] * up, o.z + o.uz * o.hl * 0.98); };
    const fm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 }), K = WorldK.of(W), k = new CrowdK(K, {}), crowd = { w: W, furnKinds: furnitureModels().map((geometry) => ({ geometry, material: fm })), group: new Place('crowd'), k: null }, ver = [0, 0, 0], furnish = (j) => { const n = Math.floor(R() * 40), p = K.E.halloc(n * 64 + 64) >>> 0; new Float32Array(K.E.memory.buffer, p, n * 16).set(Float32Array.from({ length: n * 16 }, () => jig(200))); new Float64Array(K.E.memory.buffer, k.fp, 27).set([p, n, ++ver[j], -100, -100, -100, 100, 100, 100], j * 9); };
    const F = { world: Object.create(W, { crowd: { value: crowd }, qName: { value: 'high' } }) }, ids = ['world.destruct.group', 'world.crowd.furn'], seen = new Map(); X.reset(); R = mulberry32(8); const B = await both(ids, F, { caster: true }); let tops = 0, pools = 0, hol = 0; X.fx = fx; look(L[0][0] + 80, 60, L[0][2], L[0][0], 0, L[0][2]);
    const { destructStats } = await import('../../src/gfx/layers/destruct.js');
    const hour = (i) => { W.time = W.wx.heap[W.wx.at('time', 1)] = 9 + (i % 30) / 2; updateBuildingLights(W, W.t); }, was0 = W.time; const r = await run(B, 150, (i) => { hour(i);
      if (i === 3) crowd.k = k; if (i >= 3 && i % 6 === 3) furnish(Math.floor(i / 6) % 3); crowd.group.visible = i % 19 !== 18; const e = L[(i * 7) % 60];
      if (i % 12 === 5) X.damage(X.get(e), X.state(X.get(e)).hp * pick([0.06, 0.3, 1.4]), at(e, 0.4), new THREE.Vector3(-1, 0, 0)); if (i === 10 || i === 60) { const b = X.get(L[i === 10 ? 0 : 1]); X.behead(b, at(L[i === 10 ? 0 : 1], 0.6), new THREE.Vector3(1, 0, 0)); } if (i === 130) { X.reset(); X.fx = fx; } X.update(1 / 30, fx, cam.position, []); if (i === 90) DMG.tex.needsUpdate = true;
      tops = Math.max(tops, X.tops); const s = destructStats({ live: new Map([['world.destruct.group', B.L[0].now]]) }); pools |= s.pools.reduce((n, p, j) => n | (p.n > 0) << j, 0) | (s.chunks[0].n > 0) << 3 | (s.chunks[2].n > 0) << 4; hol = Math.max(hol, X.p ? X.info().cav : 0);
    }, { seen, off: false });
    X.group.visible = crowd.group.visible = true; B.frame(cam); const shows = B.N.C.shown().length; B.on(false); B.frame(cam); ok('hidden, nothing of it shows', shows && !B.N.C.shown().length, `${shows}, then ${B.N.C.shown().length}`); B.on(true);
    add('drawn, finite', r.bad, r.told); ok('nothing changed, nothing sent', !r.idle, `${r.idle}: ${[...noisy]}`); ok('all of it was seen, a top falling too', tops > 0 && hol > 0 && (pools & 15) === 15 && ['inst_std_low', 'inst_std_low_blend', 'cavity_low', 'building_low_ddn'].every((q) => seen.has(q)), `${tops} tops, ${hol} hollows, kinds ${pools}; ${r.told}`);
    X.damage(X.get(L[5]), X.state(X.get(L[5])).hp, at(L[5], 0.4), new THREE.Vector3(-1, 0, 0)); B.frame(cam); hour(3); B.frame(cam); add('and after it is all whole again', B.apart()); B.end(); add('nothing refused, nothing left', await gone(B.N));
    for (const tier of ['low', 'medium', 'ultra']) { /* (the same at the other qualities) */
      X.reset(); X.fx = fx; const B = await both(['world.destruct.group'], { world: Object.create(W, { qName: { value: tier } }) }, { caster: tier === 'ultra' }), seen = new Set(); let bad = '', tops = 0;
      for (let i = 0; i < 70; i++) { hour(i); const e = L[2 + (i * 5) % 40]; if (i % 6 === 1) X.damage(X.get(e), X.state(X.get(e)).hp * [0.06, 0.3, 1.4][(i / 6 | 0) % 3], at(e, 0.4), new THREE.Vector3(-1, 0, 0)); if (i === 4) X.behead(X.get(L[0]), at(L[0], 0.6), new THREE.Vector3(1, 0, 0)); X.update(1 / 30, fx, cam.position, []); tops = Math.max(tops, X.tops); B.frame(cam); const w = B.apart(); if (w) bad ||= `frame ${i}: ${w}`; for (const d of drawn(B.N)) seen.add(d.mat); }
      add(`${tier}: drawn, finite`, bad, [...seen].join(', ')); ok(`${tier}: all of it was seen`, tops && seen.has('cavity_low') && seen.size >= 3, [...seen].join()); B.end(); add(`${tier}: nothing refused, nothing left`, await gone(B.N));
    } hour(0); W.time = W.wx.heap[W.wx.at('time', 1)] = was0; updateBuildingLights(W, W.t); X.reset(); fx.dispose();
  },
  // the parks, the pad and its stand, the marina and its boats, the helipads, the landmarks as the place has them, and a race: by day, at dusk and by night, near and far, at every quality
  async sites({ W, ok, add, presets }) {
    const sky = W.W, seen = new Map(), at = (k) => W.wx.at(k, 1), put = (k, v) => { W.wx.heap[at(k)] = v; }, G = W.group, was = [W.high, G.visible, W.towns.group.visible, W.windBase.clone()], casts = (q) => (id) => castersOf(shadowCfg(q) ? q : null).has(id); let bad = '', idle = 0, frames = 0, hung = 0;
    const tall = presets.filter((d) => analyze(d)?.vertical), stand = (i) => (i < 0 ? W.pad.setStand(null) : W.pad.setStand(JSON.parse(JSON.stringify(i ? tall.find((d) => d.name !== 'Rocket') || tall[0] : tall.find((d) => d.name === 'Rocket') || tall[0])), i ? null : STOCK_FIT)); if (W.marina && !W.marina.mooredMesh) W.marina.buildBoats();
    if (W.towns.landmarks && !W.towns.landmarks.scan && c0.place === 'nyc') throw new Error('no statue'); const race = new RingRace(W, { radius: 6 }, 'pilot'), N = () => race.N, spots = [['pad', W.pad], ['marina', W.marina], ['park', W.stunts?.park.O], ['evel', W.stunts?.evel?.O], ['water', W.waterParks?.park.O], ['statue', W.towns.landmarks?.statuePos], ['helipad', W.helipads?.start && { x: W.helipads.start.cx, z: W.helipads.start.cz }]].filter(([, p]) => p);
    const hour = () => { const n = pick([0, 0, 1]); put('night', n); { const k = pick([0, 0.4, 0.6, 1]); put('dark', k); W.W = { ...sky, dark: k }; } put('lights', pick([0, R(), 1])); put('windows', pick([0, R(), 1])); put('lightsK', pick([0, 0.31, R(), 1])); };
    stand(0);
    try {
      for (const q of ['low', 'medium', 'high', 'ultra']) {
        const WQ = Object.create(W, { qName: { value: q } }); const scene = topOf(G), F = { world: WQ, scene, mission: race }; look(0, 50, 0, 1, 50, 0); hour(); updateBuildingLights(W, W.t); G.updateMatrixWorld();
        const B = await both(SITES, F, { caster: casts(q) }), full = q === 'low', n = full ? 40 : 12;
        for (let i = 0; i < n * spots.length; i++) {
          const [, p] = spots[Math.floor(i / n)], d = pick([60, 400, 1200, 6900, 7100, 8990, 9100]), a = R() * 6.3; look(p.x + Math.cos(a) * d, 30 + R() * 200, p.z + Math.sin(a) * d, p.x, 20, p.z); if (i % 3 === 0) hour(); W.t += 0.05; if (i % 5 === 0) W.windBase.set(jig(20) * (i % 10 ? 1 : 0), 0, i % 10 ? jig(20) : 0); updateBuildingLights(W, W.t);
          W.high = i % 17 === 16; W.pad.group.high = W.high; if (W.marina) W.marina.group.high = W.high; G.visible = i % 19 !== 18; W.towns.group.visible = i % 29 !== 28; { const M = N(), k = i % 12; M[7 + k * 9 + 7] = 0.4 + R() * 3; M[7 + k * 9 + 8] = 0.8 + R() * 0.4; if (i % 9 === 0) M[7 + (i / 9 % 12) * 9 + 6] = 1; /* (one flown through stays so) */ }
          if (W.stunts?.evel) { const { E, P } = W.stunts.K.K(); E.areset(); const o = E.aalloc(64) >>> 0; new Float64Array(E.memory.buffer, o, 8).set([i % 4 ? 1 : 0, jig(900), 40 + R() * 90, jig(900), jig(900), i % 11 ? jig(200) : 1e5, jig(900), 0.3 + R()]); E.pkHang(P, o); hung += i % 4 ? 1 : 0; }
          if (W.pad.stand && i % 6 === 0) { W.pad.arm.rotation.y = jig(3); W.pad.stand.updateMatrixWorld(true); } if (i % 21 === 20) { const M = W.marina?.mooredMesh; if (M) M.visible = !M.visible; }
          if (i === n || i === n * 2) { stand(i === n ? -1 : 1); B.frame(cam); await new Promise((f) => setTimeout(f)); await new Promise((f) => setTimeout(f)); }
          B.on(i % 23 !== 22); B.frame(cam); const w = B.apart(); if (w) bad ||= `${q}, frame ${i}: ${w}`; if (i % 3 === 0) idle += B.again(cam); for (const d of drawn(B.N)) { const k = d.mat + (d.within?.near ? ' band' : ''); seen.set(k, (seen.get(k) || 0) + 1); } frames++;
        }
        B.on(true); G.visible = true; W.high = false; B.end(); add(`${q}: nothing refused, nothing left`, await gone(B.N)); stand(0);
      }
      const F = { world: W, scene: topOf(G), mission: race }, B = await both(SITES, F, {}); await lives({ ok, add }, B, SITES, F);
    } finally { [W.high, G.visible, W.towns.group.visible] = was; W.windBase.copy(was[3]); W.pad.group.high = false; if (W.marina) W.marina.group.high = false; stand(-1); race.dispose(); W.W = sky; }
    const need = { canyon: ['glow_quad_low', 'struct_low', 'struct_low_vcol', 'inst_std_low', 'building_low_ddn', 'lamp_pts_low'], lauterbrunnen: ['struct_low_line', 'building_low_ddn'], nyc: ['inst_std_low_mask', 'struct_low_vcol_em band', 'struct_low_vcol_em', 'glow_quad_low'], islands: ['inst_std_low', 'building_low_ddn'] }[c0.place];
    add('drawn, finite', bad, `${frames} frames, ${[...seen].map(([k, v]) => `${k} ${v}`).join(', ')}`); ok('nothing changed, nothing sent', !idle, `${idle}: ${[...noisy]}`); ok('all of it was seen', need.every((k) => seen.has(k)) && [...seen.keys()].some((k) => k.startsWith('vehicle_')) && (c0.place !== 'canyon' || hung > 100), [...seen.keys()].join());
    { const { E } = noWorld(), P = (k) => { const n = k ? 64 : 1024, a = E.sitePicture(k) >>> 0; return new Uint8Array(E.memory.buffer, a, n * n * 4).slice(); }, d = P(0), n = P(1), px = (x, y) => [...d.subarray((( 1023 - y) * 1024 + x) * 4, ((1023 - y) * 1024 + x) * 4 + 3)], m = 1024 / 24, C = 512; const is = (v, w, t = 2) => v.every((x, i) => Math.abs(x - w[i]) <= t);
      ok('the helipad\'s deck and net are painted as they were', is(px(C, C), [247, 247, 242]) && is(px(Math.round(C + 6.6 * m), C), [245, 197, 24]) && is(px(Math.round(0.5 * m), 300), [242, 242, 238]) && is(px(Math.round(C - 1.6 * m), Math.round(1024 - 2.4 * m)), [247, 247, 242]) && px(300, 200)[0] < 100 && n[3] === 255 && n[(16 * 64 + 16) * 4 + 3] === 0 && n[(16 * 64 + 32) * 4 + 3] === 255, `${px(C, C)}; ${px(Math.round(C + 6.6 * m), C)}; ${px(Math.round(0.5 * m), 300)}`); }
  },
  // New York's placed parts and their signs, on its squares: by day and by night, near and far, some knocked down, the squares themselves gone and back
  async parts({ W, ok, add }) {
    const lampMat = lampsWas(), ids = ['world.parts'], put = (k, v) => { W.wx.heap[W.wx.at(k, 1)] = v; }, sky = W.W, P = { ...W.from, x: W.from.x, z: W.from.z, y: W.groundAt(W.from.x, W.from.z, 1e3).h }, { E } = noWorld(), seen = new Map(), casts = (q) => (id) => castersOf(shadowCfg(q) ? q : null).has(id); let bad = '', idle = 0, frames = 0, down = 0, F;
    const hour = () => { const l = pick([0, 0, R(), 1]), k = pick([0, 0.5, 0.7, 1]); put('lampsOn', l); put('dark', k); W.W = { ...sky, dark: k }; ROAD_U.rLamp.value = l; lampMat.opacity = Math.max(l, k > 0.6 ? 1 : 0); };
    try {
      for (const q of ['low', 'medium', 'high', 'ultra']) {
        const own = { qName: { value: q } }; F = { world: Object.create(W, own) }; hour(); look(P.x, P.y + 20, P.z, P.x + 10, P.y, P.z); const B = await both(ids, F, { caster: casts(q) });
        const r = await run(B, q === 'low' ? 60 : 30, (i) => { const d = pick([20, 80, 400, 1500]), a = R() * 6.3, x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d; look(x, P.y + 4 + R() * R() * 300, z, P.x + jig(60), P.y + 5, P.z + jig(60)); W.t += 0.7; if (i % 3 === 0) hour(); if (i % 4 === 1) { const [h, o] = W.squares.ask(8, (E, q) => E.partHit(P.x + jig(120), P.y + 1 + R() * 4, P.z + jig(120), 8, q)); if (h) down += E.partDown(o[0], o[1], o[2]); } }, { seen });
        if (r.bad) bad ||= `${q}, ${r.bad}`; idle += r.idle; frames += q === 'low' ? 60 : 30; B.end(); add(`${q}: nothing refused, nothing left`, await gone(B.N));
      }
      hour(); put('lampsOn', 1); lampMat.opacity = ROAD_U.rLamp.value = 1; look(P.x + 40, P.y + 8, P.z + 40, P.x, P.y + 5, P.z); const B = await both(ids, F, {}); await lives({ ok, add }, B, ids, F);
    } finally { W.W = sky; ROAD_U.rLamp.value = 0; }
    ok('some were knocked down', down > 3, down); add('drawn, finite', bad, `${frames} frames, ${[...seen].map(([k, v]) => `${k} ${v}`).join(', ')}`); ok('nothing changed, nothing sent', !idle, `${idle}: ${[...noisy]}`); ok('all of it was seen', ['parts_low', 'lamp_pts_low', 'sign_low'].every((k) => [...seen.keys()].some((s) => s.startsWith(k))), [...seen.keys()].join()); W.dispose();
  },
  // the landing lights: beams and the pool on the ground, over land and sea, low and high, level and steep
  async lamps({ W, ok, add }) {
    const root = new THREE.Object3D(), L = [[-3, 0, -2], [3, 0, -2]].map((p, i) => ({ mode: 3, pos: new THREE.Vector3(...p), dir: new THREE.Vector3(i * 0.05, -0.08, -1).normalize(), color: [1, 0.93, 0.8 - i * 0.2], size: 1 + i, power: 6, part: -1 })), N = new NavLights(root, L, { spot: true }), F = { world: W, nav: N, scene: W.group }; const ids = ['F.nav']; look(0, 100, 0, 1, 0, 0); let pool = 0; const B = await both(ids, F, {}); R = mulberry32(5); /* (the same flight however many things were made before it: three takes its names from here too) */ /* (it casts none: quality.js names no nav among its casters) */
    const r = await run(B, 160, (i) => { if (i % 40 < 25) { const x = jig(6000), z = jig(6000); root.position.set(x, Math.max(W.heightAt(x, z), i % 3 ? W.waterLevel ?? 0 : 0) + (i % 5 === 4 ? -2 : 1 + R() * R() * 400), z); root.rotation.set(jig(i % 7 ? 0.5 : 3), R() * 6, jig(1)); } root.updateMatrixWorld(true); N.update(0.2, { land: i % 40 < 34 ? 1 : 0, night: i % 27 > 23 ? 0 : 0.3 + R() * 0.7 }); root.visible = i % 21 !== 20; N.spot.angle = 0.2 + R() * 0.3; if (i % 11 === 0) { N.spot.distance = pick([0, 400, 1600]); N.beams[0].k = 0; } if (i % 9 === 8) N.spot.color.setRGB(R(), R(), R()); pool += drawn(B.N).some((d) => d.mat === 'landing_pool_low') ? 1 : 0; });
    add('drawn, finite', r.bad, r.told); ok('nothing changed, nothing sent', !r.idle, r.idle); ok('the pool lay on the ground often enough', pool > 40 && r.seen.get('landing_beam_low') > 100, `${pool}, ${r.told}`); N.land = 1; root.visible = true; root.position.set(0, W.groundAt(0, 0, 1e3).h + 20, 0); root.rotation.set(0, 0, 0); root.updateMatrixWorld(true); N.update(1, { land: 1, night: 1 }); B.frame(cam); const kept = W.disposed; W.disposed = true; B.frame(cam); const none = B.N.C.shown().length; W.disposed = kept; B.frame(cam); ok("the World's module gone, they are gone; made again, there again", !none && !B.apart(), `${none}; ${B.apart()}`); await lives({ ok, add }, B, ids, F);
  },
};
