// Node suite: the hangar's room, the wind tunnel's and its smoke, a mapped place's railways and river, and an explosion's flash as C++ draws them (kern/rooms.h, shed.h, flow.h,
// tracks.h, flash.h), through the page's own layers (src/gfx/layers/hangar.js, tunnel.js, towns.js, flash.js) with a renderer made of maps (node/pagecore.mjs): there, in their
// programs, finite; nothing sent while nothing changes, nothing refused, nothing left behind; put by and taken back; a new renderer.
import * as THREE from 'three';
import { tableOf } from './knocks.js';
import { now, drawn, views, unused, gone } from './node/besideFx.mjs';
import { pageCore } from './node/pagecore.mjs';
import { core } from '../../src/gfx/mode.js';
import { Stage } from '../../src/place.js';
import { HangarEnv } from '../../src/hangarEnv.js';
import { FROM, nOut } from '../../src/hangarK.js';
import { stageOf } from '../../src/gfx/stageK.js';
import { PICS } from './node/stage.mjs';
import { roomProps } from '../../src/roomProps.js';
import { propsFile } from '../hangar/props.mjs';
import { WindTunnel } from '../../src/windTunnel.js';
import { HEADLESS } from '../../src/aircraft.js';
import { Effects } from '../../src/effects.js';
import { TracksK } from '../../src/tracksK.js';
import { putIn } from '../../src/kernMod.js';
import { StreamK } from '../../src/streamK.js';
import { noWorld } from '../../src/worldK.js';
import { idsFrom } from '../../src/penIds.js';
import { mulberry32 } from '../../src/noise.js';
import { riverAt } from './node/laid.mjs';
for (const f of ['hangar', 'tunnel', 'towns', 'flash']) await import(`../../src/gfx/layers/${f}.js`);
export const nodeSuite = { files: ['kern/shed.h', 'kern/rooms.h', 'kern/plait.h', 'kern/hangar.h', 'kern/tunnelRun.h', 'kern/geom.h', 'kern/setup.h', 'kern/stage.h', 'kern/show.h', 'src/rooms.js', 'src/roomPictures.js', 'src/roomProps.js', 'kern/props.h', 'kern/roam.h', 'assets/hangar/props*', 'tools/hangar/props.mjs', 'tools/hangar/*.glb', 'src/hangarK.js', 'src/gfx/stageK.js', 'assets/models/rooms.bin.gz', 'tools/models/rooms.mjs', 'kern/flow.h', 'kern/tracks.h', 'kern/townFrames.h', 'kern/skypics.h', 'src/gfx/layers/towns.js', 'src/soilK.js', 'kern/flash.h', 'kern/fx.h', 'kern/things.h', 'kern/pen.h', 'kern/game.cpp', 'src/tracksK.js', 'src/thingsK.js', 'src/tunnelFlow.js', 'src/windTunnel.js', 'src/tunnelScene.js', 'src/hangarFloor.js', 'src/hangarEnv.js', 'src/effects.js', 'src/gfx/pen.js', 'src/gfx/layers/hangar.js', 'src/gfx/layers/tunnel.js', 'src/gfx/layers/towns.js', 'src/gfx/layers/flash.js', 'tools/test/shedk.js'], headless: true };
export const cases = () => [{ id: 'hangar', cost: 3 }, { id: 'tunnel low', what: 'tunnel', tier: 'low', plane: 0, cost: 2 }, { id: 'tunnel ultra', what: 'tunnel', tier: 'ultra', plane: 4, cost: 4 }, { id: 'rails', world: 'canyon', cost: 3 }, { id: 'flash', world: 'islands', cost: 3 }];

const PAGE = { width: 960, height: 540 }; let R; const pick = (L) => L[Math.floor(R() * L.length)], turn = () => new Promise((r) => setTimeout(r));
// the layers ids over a flight of F's, their own renderer
async function one(ids, F, o) { // o: what else their ctx has (hangar, tunnel)
  const N = await pageCore(); idsFrom(N.gfx); const L = []; for (const id of ids) L.push(await N.layer(now(id), F, o)); const each = (f) => L.reduce((s, l) => s + f(l), 0);
  return { N, L, frame: (cam) => each((l) => l.frame({ camera: cam })), again: (cam) => each((l) => l.frame({ camera: cam })), on(v) { for (const l of L) l.ctx.on = v; }, park: (v) => each((l) => l.park(v)), end() { for (const l of L) l.end(); } };
}
const finite = (D) => (D.every((d) => d.box.every(Number.isFinite) && [...d.m].every(Number.isFinite)) ? '' : 'not finite');
export async function runCase(c, ctx) {
  R = mulberry32(7); const get = document.getElementById, had = core.renderer; document.getElementById = (id) => (id === 'c' ? PAGE : get.call(document, id)); core.renderer = { toneMappingExposure: 1 };
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }), add = (name, bad, why = '') => ok(name, !bad, bad || why);
  try { await CASES[c.what || c.id]({ c, ok, add, ...ctx }); } finally { document.getElementById = get; core.renderer = had; idsFrom(null); } return out;
}

// ---- the hangar, without its buttons: its room (hangarEnv.js), what stands on its floor, what is drawn over it
const picture = (w, h = w) => Object.assign(new THREE.Texture({ width: w, height: h }), { version: 1, flipY: false });
const flat = (color, o = {}) => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95, ...o });
const PX = { floor: [1024, 2048], plate: [256, 512], plywood: [256, 512], rubber: [256, 512] }, MEAN = { lo: [0.34128675, 0.29337376, 0.25237429], hi: [0.34100955, 0.29361058, 0.25239863] }; // (kern/rooms.h MEAN)
// the page's side of it: the pictures of both qualities there to be had, what stands about as it is stored, the marks over the room
async function shed() {
  const { pics } = await propsFile(), SETS = {}; await roomProps(256, true).catch(() => {});
  for (const [i, set] of ['lo', 'hi'].entries()) SETS[set] = Object.fromEntries(['floor', 'cladding', 'door', 'plate', 'plywood', 'block', 'apron', 'rubber'].map((name) => { const c = {}; for (const k of ['map', 'normalMap', 'roughnessMap']) { const t = (c[k] = picture(16 << i)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = name === 'floor' || name === 'apron' ? 16 : 4; if (k === 'map') { t.colorSpace = THREE.SRGBColorSpace; t.userData.hgMean = MEAN[set]; } } const im = c.map.image, d = {}; d.p = new Promise((r) => { d.come = () => r(name === 'floor' ? im : { width: im.width, height: im.height, copy: { of: im, turned: false } }); }); PICS[`assets/hangar/${name}_${(PX[name] || [512, 1024])[i]}_${name === 'floor' ? 'c' : 'w'}.webp`] = d.p; return [name, { ...c, come: d.come }]; }));
  for (const set of Object.values(SETS)) for (const { come } of Object.values(set)) come();
  const scene = new Stage(), canvas = { width: 960, height: 540 };
  const markers = new THREE.Group(), ball = (c) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14), flat(c)); m.renderOrder = 10; markers.add(m); return m; }, com = ball(0xffd400), col = ball(0x3ab0ff), ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 24), flat(0x111111, { transparent: false })); ring.renderOrder = 11; com.add(ring);
  const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 3, 0xff5a36, 0.6, 0.35); arrow.traverse((o) => { if (o.material) { o.material.depthTest = false; o.renderOrder = 10; } }); markers.add(arrow); scene.add(markers);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 24 }, (_, i) => (((i / 3) | 0) >> (i % 3)) & 1 ? 0.5 : -0.5), 3)); g.setIndex([0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7]); const selBox = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffd400 })); selBox.visible = false; scene.add(selBox);
  const H = { renderer: { domElement: canvas }, sphere: new THREE.Sphere(new THREE.Vector3(0, 2, 0), 6), markers, selBox, built: null, stand: null, holding: false, design: { parts: [] }, needsRender: false };
  const N = new HangarEnv(null, new Stage()), K = noWorld().E, o = K.halloc(nOut * 8) >>> 0; let paints = 0; N.paintDecal = () => { N.decal = { image: picture(64).image, version: --paints }; }; N.fetch = N.furnish = () => {}; const stood = { px: 256, few: true, images: pics.map((p, i) => ({ width: 16, height: 16, i })) }; Object.defineProperty(N, 'props', { get: () => stood });
  const ghost = { id: -1, at: [3, 1, 2] }, flight = Object.create(H, { env: { value: N }, scene: { value: N.scene }, K: { value: { o, E: K, one: (k) => new Float64Array(K.memory.buffer, o, nOut)[FROM[k]] } }, needsRender: { value: false, writable: true } }), say = () => {
    const D = new Float64Array(K.memory.buffer, o, nOut), put = (k, ...v) => D.set(v, FROM[k]), a = arrow; a.position.copy(com.position); put('dots', +markers.visible); put('com', ...com.position); put('col', ...col.position); put('push', ...a.quaternion.toArray()); put('lifts', +col.visible); put('pushes', +a.visible); put('length', a.cone.position.y); put('placing', ghost.id); put('ghost', ghost.id >= 0 ? 1 : 0); put('gAt', ...ghost.at); put('gQ', 0, 0, 0, 1); put('flip', 1); put('clear', 0.4); put('box', +selBox.visible); put('bMid', ...selBox.position); put('bSize', ...selBox.scale); };
  return { H, N, flight, say, scene, com, ghost, free() { K.hfree(o); for (const f of Object.keys(PICS)) if (f.startsWith('assets/hangar/')) delete PICS[f]; } };
}
const HANGAR = ['env.root', 'hangar.props'];

const CASES = {
  // the room by day and night at every quality: drawn, nothing sent while nothing changes, put by and taken back, a new renderer
  async hangar({ ok, add }) {
    const S = await shed(), { N } = S, cam = new THREE.PerspectiveCamera(50, 1.7, 0.1, 3000), seen = new Set(), set = () => { S.say(); cam.updateMatrixWorld(); }; let B = null, bad = '', idle = 0, mirrored = 0;
    const tier = (t) => { N.setTier(t); if (B) stageOf(B.N.gfx).now({ view: 'hangar', tier: t, map: null, sun: 1, shadows: true, post: true, smooth: true, pace: -1 }); }; N.setHour(10); tier('low'); set();
    B = await one(HANGAR, S.H, { hangar: S.flight }); tier('low'); const settle = async () => { for (let i = 0; i < 4; i++) { B.frame(cam); await turn(); } };
    for (const [t, h] of [['low', 10], ['medium', 18.4], ['high', 23], ['ultra', 6.2]]) {
      tier(t); N.setHour(h); cam.position.set(14, 4, 17); cam.lookAt(0, 2, 0); set(); await settle(); for (let i = 0; i < 12; i++) { S.com.position.set(R() * 4, R() * 4, R()); set(); if (N.animating) N.update(0.016); B.frame(cam); bad ||= finite(drawn(B.N)); if (views(B.N.C).some((V) => V.asked)) mirrored++; for (const d of drawn(B.N)) seen.add(d.mat); }
    }
    add('drawn, finite', bad, [...seen].join()); ok('the room and its things seen, the floor mirrored at the higher qualities', ['hangar_low', 'hangar_low_floor', 'hangar_sky_low', 'inst_std_low'].every((k) => seen.has(k)) && mirrored > 0, `${[...seen]}; ${mirrored} frames`); ok('no mesh kept that nothing is drawn with', unused(B.N.C) === 0, unused(B.N.C));
    tier('low'); N.setHour(10); set(); await settle(); idle = B.again(cam); ok('nothing changed, nothing sent', idle === 0, idle);
    { const flat_ = () => drawn(B.N).filter((d) => d.mat === 'hangar_flat_low'), a = flat_().length; S.ghost.id = 0; set(); B.frame(cam); const L = flat_(), g = L.find((d) => d.m[12] === 3 && d.m[13] === 1 && d.m[14] === 2); ok('a part being put on is seen where the pointer has it', L.length === a + 1 && g, `${L.length} plain things of ${a}`); ok('and nothing more is sent for it', B.again(cam) === 0); S.ghost.id = -1; set(); B.frame(cam); ok('put down, it is gone', flat_().length === a && unused(B.N.C) === 0, flat_().length); }
    const n = B.N.C.shown().length; B.park(true); const hid = B.N.C.shown().length, had = B.N.C.left(); B.park(false); B.frame(cam); ok('put by, nothing shows; taken back, nothing made afresh', !hid && n > 20 && B.N.C.shown().length === n && had.every((x) => B.N.C.left().includes(x)), `${hid} of ${n}, then ${B.N.C.shown().length}`);
    B.end(); add('nothing refused, nothing left', await gone(B.N)); B = await one(HANGAR, S.H, { hangar: S.flight }); tier('low'); await settle(); ok('a new renderer: drawn', B.N.C.shown().length > 20, B.N.C.shown().length); B.end(); add('nothing left of that either', await gone(B.N)); S.free();
  },
  // the tunnel itself (windTunnel.js), driven: speed, angles, flaps, the smoke's looks, a sweep, free on its sting, fewer lines and more
  async tunnel({ c, ok, add, presets }) {
    const T = new WindTunnel({ tier: c.tier, render() {} }); { const was = HEADLESS.on; HEADLESS.on = false; try { await T.open(JSON.parse(JSON.stringify(presets[c.plane]))); } finally { HEADLESS.on = was; } } const N = T.flow, cam = T.camera, st = T.st, seen = new Set(); T.budget = 1e9; /* (every line each frame, whatever the machine) */
    let B = await one(['tunnel-set'], T, { tunnel: T }), bad = '', idle = 0, frames = 0; const see = (dt) => { T.frame(dt); B.frame(cam); idle += B.again(cam); for (const d of drawn(B.N)) seen.add(d.mat); bad ||= finite(drawn(B.N)); frames++; };
    const DO = [() => { st.V = 20 + R() * 80; }, () => { st.aoa = -10 + R() * 45; }, () => { st.beta = -20 + R() * 40; }, () => { st.elev = R() * 2 - 1; st.ail = R() * 2 - 1; }, () => { st.flaps = pick([0, 0.5, 1]); }, () => { st.mode = 1; N.setMode(1); }, () => { st.V = 380 + R() * 500; }, () => { N.setActive(0.5); }, () => { st.mode = 2; N.setMode(2); }, () => { st.aoa += 3; }, () => { N.setActive(1); }, () => { T.setPivot(true); }, () => { st.V = 60; }, () => { T.setPivot(false); st.aoa = 25; }, () => { T.startSweep(); }, () => { st.V = 4; }];
    for (let i = 0; i < 2 * DO.length; i++) { if (i % 2) DO[(i >> 1) % DO.length](); B.on(i % 23 !== 22); see(i % 7 === 6 ? 0 : 1 / 30); } B.on(true); T.sweep = null; T.setPivot(false); see(0.03); see(0.03);
    add('drawn, finite', bad, `${frames} frames, ${N.active} lines, ${[...seen]}`); ok('all of it was seen', ['hangar_low', 'hangar_low_blend', 'hangar_flat_low', 'tunnel_flow_low', 'tunnel_cone_low'].every((k) => seen.has(k)), [...seen].join());
    { const C = T.ac.built, was = () => tableOf(C), rows = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 16) n += a.subarray(i, i + 16).some((v, j) => Math.abs(v - b[i + j]) > 1e-4); return n; }; /* (its controls swing over, and its propeller turns in the wind) */
      if (!C) ok('its moving parts', false, 'no vehicle built'); else { st.V = 60; st.elev = st.ail = st.rud = 0; st.flaps = 0; for (const p of T.ac.parts) if (p.engine) p.engine.rpm = 0; for (let i = 0; i < 40; i++) T.frame(1 / 30); const a = was(); T.frame(1 / 30); const props = rows(a, was()), b = was(), still = T.ac.parts.some((p) => p.engine?.type === 'prop'); st.elev = 1; st.rud = -1; for (let i = 0; i < 20; i++) T.frame(1 / 30); const all = rows(b, was()); ok('its controls swing over, its propeller turns', all > props && (props > 0) === still, `${props} rows turning, ${all} with the controls over`); st.elev = st.rud = 0; } }
    B.frame(cam); const had = B.N.C.shown().length; B.park(true); const hid = B.N.C.shown().length; B.park(false); B.frame(cam); ok('put by, nothing shows; taken back', !hid && B.N.C.shown().length === had && had > 8, `${hid} of ${had}`);
    B.end(); add('nothing refused, nothing left', await gone(B.N)); B = await one(['tunnel-set'], T, { tunnel: T }); B.frame(cam); ok('a new renderer: drawn', B.N.C.shown().length > 8, B.N.C.shown().length); N.dispose(); B.frame(cam); B.end(); add('the smoke gone before its layer: nothing left', await gone(B.N));
  },
  // railways: squares coming as they are made, passed at every distance, cut by the layout's chunks; and the river
  async rails({ ok, add }) {
    const { worldAt } = await import('./node/world.mjs'), { world: C0 } = await worldAt('canyon'); C0.reset?.(); const E = noWorld().E, U = { layBits: { value: new Uint32Array(242) }, layWin: { value: new THREE.Vector4(-4000, -4000, 500, 16) } }, V = { steel: 900, ballast: 6000 }, std = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness }), M = { ballast: std(0x4e463e, 0, 1), steelM: std(0x8b9097, 0.8, 0.4) };
    /* (building: the ground as it is told, but of streets of the test's own: kern/scene.h Soil layout, stream) */
    // a river of the test's own: a winding ribbon
    const rg = new THREE.BufferGeometry(), XY = [], Nn = [], UV = [], I = []; for (let i = 0; i < 60; i++) { const x = Math.sin(i * 0.3) * 200, z = i * 50 - 1500, h = 40 - i * 0.2, w = 15 + (i % 5) * 2; XY.push(x - w, h, z, x + w, h, z); Nn.push(0, 1, 0, 0, 1, 0); UV.push(0, i, 1, i); if (i) I.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2); }
    rg.setAttribute('position', new THREE.Float32BufferAttribute(XY, 3)); rg.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); rg.setIndex(I); const ripples = new THREE.DataTexture(new Uint8Array(64).fill(128), 4, 4); ripples.needsUpdate = true;
    const river = Object.assign(new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0x2a4a5a, normalMap: ripples })), { p: riverAt(rg) }), rm = river.material;
    const T = { group: new THREE.Group(), railMats: M, railChunks: [], railView: V, river, rails: new TracksK(E, (E.areset(), E.tracksNew(900, 6000, putIn(E, Float32Array.of(0.077, 0.056, 0.048, 0, 1, 0.258, 0.296, 0.31, 0.8, 0.4), E.aalloc)) >>> 0)) }, P = []; for (let ix = -16; ix < 16; ix++) for (let iz = -16; iz < 16; iz++) P.push({ ix, iz }); const sk = new StreamK(500, P, { fine: 900, load: 2500, drop: 4000, ahead: 4 }), W = Object.create(C0, Object.fromEntries(Object.entries({ towns: T, building: { E: { soilTell(p, ...a) { C0.building.E.soilTell(p, ...a); new Float64Array(E.memory.buffer, p, 394).set([1, sk.p], 383); } } }, group: new THREE.Group(), high: false, layout: { U, sk }, disposed: false }).map(([k, value]) => [k, { value, writable: true }]))), mark = (k, on) => { sk.E.stMark(sk.p, k, on ? 1 : 0); }, seen = () => { if (!sk.version) return; const { i, j, n, s } = sk.window(U.layBits.value); U.layWin.value.set(i * s, j * s, s, n); }, cam = new THREE.PerspectiveCamera(60, 1.7, 1, 1e5);
    const square = (key, i, j, k) => { const n = key === 'coarse' ? 20 : 60, pos = new Float32Array(n * 9), nor = new Float32Array(n * 9), big = k % 3 === 0, ix = big ? new Uint32Array(n * 3) : new Uint16Array(n * 3), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let v = 0; v < n * 3; v++) { const p = [i * 2000 + R() * 2000, R() * 20, j * 2000 + R() * 2000]; for (let q = 0; q < 3; q++) { pos[v * 3 + q] = p[q]; nor[v * 3 + q] = q === 1 ? 1 : 0; lo[q] = Math.min(lo[q], pos[v * 3 + q]); hi[q] = Math.max(hi[q], pos[v * 3 + q]); } ix[v] = n * 3 - 1 - v; }
      const mid = lo.map((a, q) => (a + hi[q]) / 2), r = Math.hypot(...lo.map((a, q) => (hi[q] - a) / 2)); E.areset(); E.tracksTake(T.rails.p, { ballast: 0, steel: 1, coarse: 2 }[key], ...[Int32Array.of(n * 3, ix.length, ix.BYTES_PER_ELEMENT), pos, nor, ix, Float64Array.of(...lo, ...hi, ...mid, r)].map((A) => putIn(E, A, E.aalloc))); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(), 3)); g.setIndex(new THREE.BufferAttribute(ix.slice(), 1)); g.boundingBox = new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...hi)); T.railChunks.push({ m: new THREE.Mesh(g, key === 'steel' ? M.steelM : M.ballast), x: mid[0], z: mid[2], r, steel: key === 'steel', coarse: key === 'steel' ? 0 : key === 'coarse' ? 1 : -1 }); };
    let B = await one(['world.towns.rails', 'world.towns.river'], { world: W }); let bad = '', idle = 0, k = 0, cut = 0; const kinds = new Set(), go = (i) => { cam.updateMatrixWorld(); B.frame(cam); bad ||= finite(drawn(B.N)); idle += B.again(cam); for (const d of drawn(B.N)) { kinds.add(`${d.mat} ${d.par.albedo.map((x) => x.toFixed(2))} ${d.M.nix}`); if (d.from + d.count < d.M.nix) cut++; } };
    for (let i = 0; i < 400; i++) { if (i < 160 && i % 5 === 0) { const [a, b] = [(k % 4) - 2, Math.floor(k / 4) % 4 - 2]; for (const q of ['ballast', 'coarse', 'steel']) square(q, a, b, k); k++; } cam.position.set(Math.sin(i * 0.05) * i * 28, 50, Math.cos(i * 0.031) * i * 28); if (i % 11 === 3) mark(Math.floor(R() * 1024), true); if (i % 60 === 59) sk.look(cam.position.x, cam.position.z, i * 16); if (i === 300 || i === 340) for (let k = 0; k < 1024; k++) mark(k, i === 300); seen(); W.high = i % 41 === 40; T.group.visible = i % 37 !== 36; river.visible = i % 29 !== 28; C0.wx.heap[C0.wx.at('t', 1)] = i * 0.4; rm.normalMap.offset.y = -i * 0.4 * 0.06; B.on(i % 43 !== 42); go(i); }
    add('drawn, finite', bad, `400 frames, ${T.rails.count} meshes, ${[...kinds].join('; ')}`); ok('all of it was seen, and cut', kinds.size === 4 && cut > 50, `${kinds.size} kinds, ${cut} cut`); ok('nothing changed, nothing sent', idle === 0, idle);
    /* (a layer gone and made again while the World stands: its meshes stay) */
    B.on(true); W.high = false; T.group.visible = river.visible = true; cam.position.set(300, 50, 300); go(400); const many = B.N.C.shown().length, l = B.L[0], meshes = B.N.C.mesh.size; l.end(); const kept = B.N.C.mesh.size; B.L[0] = await B.N.layer(now('world.towns.rails'), { world: W }, {}); go(401); add('its layer made again: drawn, no mesh sent again', (many < 10 || B.N.C.shown().length !== many ? `${many} shown, then ${B.N.C.shown().length}` : '') || (kept !== meshes ? `${kept} meshes left of ${meshes}` : ''), `${meshes} meshes`);
    W.disposed = true; T.rails.free(); sk.free(); B.end(); add('nothing refused, nothing left', await gone(B.N));
  },
  // an explosion's light on the ground, over hills and water, by day and night, one on another
  async flash({ ok, add }) {
    const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt('islands'); W.reset?.(); const X = new Effects({ world: W }), F = { world: Object.create(W, { qName: { value: 'medium' } }), effects: X } /* (no flash at Low) */, night = Object.getOwnPropertyDescriptor(W, 'night'); let dark = false; Object.defineProperty(W, 'night', { configurable: true, get: () => dark });
    const B = await one(['fx.flash'], F), cam = new THREE.PerspectiveCamera(), wind = new THREE.Vector3(), p = new THREE.Vector3(), lit = new Set(); let idle = 0, booms = 0;
    for (let i = 0; i < 300; i++) {
      if ([3, 20, 26, 80, 130, 131, 200].includes(i)) { p.set((R() - 0.5) * 6000, 0, (R() - 0.5) * 6000); p.y = Math.max(W.heightAt(p.x, p.z), W.waterLevel ?? 0) + [0, 30, 4][booms % 3]; X.explosion(p, [1, 0.3, 2][booms++ % 3]); }
      X.update(1 / 30, wind); dark = i > 100; B.on(i % 17 !== 16); B.frame(cam); idle += B.again(cam); for (const d of drawn(B.N)) lit.add(d.par.pts[2]);
    }
    ok('it was seen, its strength finite', lit.size > 100 && [...lit].every(Number.isFinite), `${booms} explosions, ${lit.size} strengths`); ok('nothing changed, nothing sent', idle === 0, idle); B.end(); X.dispose(); if (night) Object.defineProperty(W, 'night', night); else delete W.night; add('nothing refused, nothing left', await gone(B.N));
  },
};
