// Node suite: the sky, clouds, water and weather drawn by C++ (kern/skies.h, kern/waters.h; src/gfx/layers/sky.js, clouds.js, space.js, precip.js, flare.js, water.js, falls.js) against the
// JavaScript they were ported from (tools/test/ref/sky/), side by side on one real World, each over a renderer made of maps (ref/sky/page.js): through the
// day, the weathers, at sea level, in the clouds, over them and up in space, what is shown is the same meshes, in the same places, with the same numbers, pictures and order. A frame where
// nothing changed sends nothing, nothing is refused, a parked layer shows nothing and comes back as it was, nothing is left once dropped.
import * as THREE from 'three';
import { nodeWorld } from './node/world.mjs';
import { page } from './ref/sky/page.js';
import { packed } from './ref/layout/block.js';
import { paramsOf } from '../../src/gfx/matNames.js';
export const nodeSuite = { files: ['kern/spill.h', 'src/waterways.js', 'kern/skies.h', 'kern/waters.h', 'kern/air.h', 'kern/pen.h', 'kern/record.h', 'kern/stream.h', 'kern/chunks.h', 'src/layout/chunksK.js', 'kern/game.cpp', 'src/skyK.js', 'src/airK.js', 'kern/stage.h', 'kern/setup.h', 'kern/skypics.h', 'kern/outputs.h', 'src/gfx/stageK.js', 'src/gfx/layers.js', 'tools/test/node/stage.mjs', 'src/globe.js', 'src/weatherK.js', 'kern/weather.h', 'kern/clouds.h', 'src/world.js', 'src/shaders.js', 'src/gfx/pen.js', ...['sky', 'clouds', 'space', 'precip', 'flare', 'water', 'falls', 'groundKit'].map((k) => `src/gfx/layers/${k}.js`), 'tools/test/ref/air.js', 'tools/test/ref/sky/', 'tools/test/tapecore.js', 'tools/test/airdraw.js'], headless: true };
export const cases = () => [...[['islands', 'low'], ['lauterbrunnen', 'low'], ['canyon', 'medium'], ['islands', 'high'], ['lauterbrunnen', 'ultra']].map(([place, tier]) => ({ id: `${place} ${tier}`, place, tier, cost: 6 }))];
export const runCase = (c) => beside(c);

const LAYERS = ['world.sky', 'world.water', 'world.streams.group', 'world.rain', 'world.snow', 'world.clouds.mesh', 'world.deck', 'world.space.sheet', 'world.falls.group', 'post.flare'];
const near = (a, b, tol) => { if (!a || !b || a.length !== b.length) return Infinity; let w = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d !== 0) w = Math.max(w, d === d ? d / Math.max(tol, Math.abs(b[i])) : Infinity); } return w; };

// ---- what a page shows, told so that two can be compared: not by ids, which differ
const LIN = { f32x1: 0, f32x2: 1, f32x3: 2, f32x4: 3 };
function picture(C, id) {
  const T = C.tex.get(id); if (!T) return 'gone'; const at = `${T.w}x${T.h} f${T.format} l${T.levels}`; if (T.src) return at + ' ' + (T.src.key || 'a copy');
  for (const [t, o] of C.target) if (o.colour === id) for (const [v, w] of C.view) if (w.target === t) return `table ${at} seen ${[...C.draw.values()].filter((d) => d.bits & 192).map((d) => d.bits).sort().join()} asked`;
  if (!T.data) return at + ' empty'; if (T.told === T.writes + !!T.mips * 1e6) return T.tale; T.told = T.writes + !!T.mips * 1e6; return (T.tale = tale(T, at)); }
function tale(T, at) {
  const b = new Uint8Array(T.data), z = b.length / (T.w * T.h); let flat = true; for (let i = z; i < b.length && flat; i++) flat = b[i] === b[i - z]; if (flat) return `flat ${b.slice(0, z).join()} f${T.format}`; // (one colour all over: how big it is doesn't show)
  let h = 0; for (let i = 0; i < b.length; i++) h = (Math.imul(h, 31) + b[i]) | 0; return `${at} #${h}${T.mips ? ' mips' : ''}`;
}
// which of the sky's two tables a texture is: the bits its bake is drawn by
const bakedBy = (C, id) => { for (const [t, o] of C.target) if (o.colour === id) for (const w of C.view.values()) if (w.target === t) return w; return null; };
const WIDE = { 0: 4 }; // (an attribute's type: gfx.js ATTR)
function corners(M, d) { // [each attribute's floats, a corner after another, in the order they are drawn], by slot
  const from = d.from, n = d.count === 0xffffffff ? M.nix - from : Math.min(d.count, M.nix - from), out = {}; for (const a of M.attrs) { const F = new Float32Array(M.bufs[a.buf]), w = a.stride / 4, o = new Float32Array(n * w); for (let i = 0; i < n; i++) { const v = M.ix[from + i] * w; for (let k = 0; k < w; k++) o[i * w + k] = F[v + k]; } out[a.slot + ':' + a.type] = o; } return out;
}
const triangles = (C) => { const K = Object.keys(C), P = C[K[0]], n = P.length / 9, T = []; for (let t = 0; t < n; t++) { let q = 0; for (let k = 1; k < 3; k++) for (let a = 0; a < 3; a++) { const d = P[t * 9 + k * 3 + a] - P[t * 9 + q * 3 + a]; if (d < 0) { q = k; break; } if (d > 0) break; } T.push([0, 1, 2].map((k) => K.map((s) => { const w = C[s].length / (n * 3), at = (t * 3 + (q + k) % 3) * w; return C[s].subarray(at, at + w).join(); }).join('/')).join('|')); } return T.sort().join('\n'); }; // (each from its least corner: the same way round)
const shapes = new Map(); // (two meshes already found the same: both written once)
function shape(R, N, a, b) {
  const A = R.mesh.get(a.mesh), B = N.mesh.get(b.mesh), key = [A, B, A.writes, B.writes, a.from, a.count, b.from, b.count].map((x) => (typeof x === 'object' ? (x.no ||= ++shape.n) : x)).join(); if (shapes.has(key)) return shapes.get(key);
  let why = ''; if (A.prim !== B.prim) why = `drawn as ${B.prim}, not ${A.prim}`; const P = corners(A, a), Q = corners(B, b); if (!why && Object.keys(P).join() !== Object.keys(Q).join()) why = `corners of ${Object.keys(Q)}, not ${Object.keys(P)}`;
  if (!why && a.name.startsWith('precip')) { const p = P[Object.keys(P)[0]], q = Q[Object.keys(Q)[0]], w = near(q, p.subarray(0, q.length), 1); if (!(w < 2e-5)) why = `drops ${w.toExponential(1)} apart`; for (let i = q.length; i < p.length && !why; i++) if (p[i]) why = `${q.length / 3} ends, more in the old`; if (!q.length) why = 'no drops'; }
  else if (!why) { const same = Object.keys(P).every((k) => near(Q[k], P[k], 1) < 1e-6); if (!same && (P[Object.keys(P)[0]].length !== Q[Object.keys(Q)[0]].length || triangles(P) !== triangles(Q))) why = `other triangles (${Q[Object.keys(Q)[0]].length / 9}, not ${P[Object.keys(P)[0]].length / 9})`; }
  if (!why && !a.name.startsWith('precip') && (near(B.box.half, A.box.half, 1) > 1e-5 || near(B.box.center, A.box.center, 1) > 1e-4) && a.cull) why = `its box ${JSON.stringify(B.box)}, not ${JSON.stringify(A.box)}`; shapes.set(key, why); return why;
}
shape.n = 0;
// what differs between what the two pages show; '' nothing
function apart(R, N, seen) {
  const out = [], sort = (C) => C.shown().filter((d) => !(d.bits & 192)).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : (a.rank || 0) - (b.rank || 0) || size(C, a) - size(C, b) || a.m[13] - b.m[13])), size = (C, d) => C.mesh.get(d.mesh).nix, A = sort(R), B = sort(N), names = (L) => L.map((d) => d.name).join();
  // the sky's two tables: made from the same light
  for (const bit of [128, 64]) { const [p, q] = [R, N].map((C) => { const d = [...C.draw.values()].find((d) => d.bits === bit); return d && { d, mi: C.mi.get(d.mi) }; }); if (!p || !q) return 'no table'; if (!q.d.shown || q.d.cull) return 'a table not drawn'; for (const [name, id] of paramsOf('sky_lut')) if (p.mi.par[id] && !(near(q.mi.par[id], p.mi.par[id], 1e-3) < 1e-5)) return `table ${bit}: ${name} ${q.mi.par[id]}, not ${p.mi.par[id]}`; }
  if (names(A) !== names(B)) return `shown: ${names(B)}; not ${names(A)}`;
  A.forEach((a, i) => { const b = B[i], no = (w) => out.push(`${a.name}: ${w}`), P = R.mi.get(a.mi), Q = N.mi.get(b.mi); seen.add(a.name);
    { const w = shape(R, N, a, b); if (w) no(w); } if (a.order !== b.order || (a.rank || 0) !== (b.rank || 0)) no(`order ${b.order}/${b.rank}, not ${a.order}/${a.rank}`); if (a.cull !== b.cull || a.bits !== b.bits || a.cast !== b.cast) no(`cull ${b.cull}, bits ${b.bits}, casts ${b.cast}; not ${a.cull}, ${a.bits}, ${a.cast}`);
    if (near(b.m, a.m, 1) > 1e-6) no(`at ${b.m}, not ${a.m}`); if (JSON.stringify(P.state || null) !== JSON.stringify(Q.state || null)) no(`state ${JSON.stringify(Q.state)}, not ${JSON.stringify(P.state)}`);
    for (const [name, id] of paramsOf(a.name)) {
      if (id in P.tex || id in Q.tex) { if (name === 'sgInstances' && a.set) continue; const p = P.tex[id], q = Q.tex[id], wp = bakedBy(R, p), wq = bakedBy(N, q); if (wp || wq) { if (!wp || !wq || wp.asked !== wq.asked && a.name !== 'deck_low') no(`${name}: another table (${wq?.asked}, not ${wp?.asked} bakes)`); } else { const x = picture(R, p), y = picture(N, q); if (x !== y) no(`${name}: ${y}, not ${x}`); } if (P.how[id] !== Q.how[id]) no(`${name}: read by ${Q.how[id]}, not ${P.how[id]}`); continue; }
      const p = P.par[id], q = Q.par[id]; if (!p && !q) continue; if (name === 'uTime' && a.name.startsWith('sky') && !(R.par(a.mi, 'stars')[0] > 0.002)) continue; /* (the stars' twinkle: not sent while there are none) */
      const w = near(q, p, 1e-3); if (!(w < 3e-4)) no(`${name} ${q}, not ${p}`); else apart.worst = Math.max(apart.worst, w); }
    if (!!a.set !== !!b.set) no('a set'); else if (a.set) { if (a.set.count !== b.set.count || a.set.texels !== b.set.texels) no(`${b.set.count} of a set, not ${a.set.count}`); else { const n = a.set.count * a.set.texels * 4, w = near(b.set.rec.subarray(0, n), a.set.rec.subarray(0, n), 1); if (!(w < 2e-5)) no(`its set ${w.toExponential(1)} apart`); } }
  }); return out.slice(0, 4).join('; ');
}
apart.worst = 0;

async function beside({ place, tier }) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${place} ${tier}: ${name}`, ok: !!good, why: String(why).slice(0, 900) });
  const Q = await import('../../src/gfx/quality.js'), { FOG, PLANET, MOON_U } = await import('./ref/sky/weather.js'), { MOON } = await import('../../src/moon.js'), { EARTH } = await import('../../src/globe.js'), { STREAMS } = await import('../../src/waterways.js'), { layerDefs } = await import('../../src/gfx/layers.js'), { air } = await import('../../src/airK.js'), { mulberry32 } = await import('../../src/noise.js');
  for (const m of ['sky', 'water', 'falls', 'precip', 'clouds', 'space', 'flare']) { await import(`../../src/gfx/layers/${m}.js`); await import(`./ref/sky/${m}.js`); }
  const { DEFS } = await import('./ref/sky/defs.js'), { oldWorld } = await import('./ref/sky/world.js'), refStreams = await import('./ref/sky/streams.js'), refAir = await import('./ref/air.js'), now = new Map(layerDefs().map((d) => [d.id, d]));
  const ring0 = Object.fromEntries(Object.entries(refAir.FOG_RING).map(([k, c]) => [k, c.clone()])), space0 = Object.fromEntries(Object.entries(refAir.LITE_SPACE).map(([k, c]) => [k, c.clone ? c.clone() : c])), image = (key) => ({ key, complete: true, naturalWidth: 256, naturalHeight: 256, width: 256, height: 256 });
  const { makeWaterways } = await import('../../src/waterways.js'), lazy = globalThis.SKY_LAYOUT_LAZY; if (tier !== 'low') globalThis.SKY_LAYOUT_LAZY = false; /* (at Low the layout's own chunks come in as it goes, each meshed here: slow) */ let W; try { W = (await nodeWorld(place, tier)).world; } finally { if (lazy === undefined) delete globalThis.SKY_LAYOUT_LAZY; else globalThis.SKY_LAYOUT_LAZY = lazy; }
  const A = air(), was = Q.QUALITY.post, post = !!Q.postCfg(tier), moon0 = MOON.face, earth0 = [EARTH.day, EARTH.lights]; MOON.face = MOON_U.moonTex.value = EARTH.day = EARTH.lights = null; A.E.airNew && resetSky(A);
  const rnd = Math.random; let seed = 0; const seeds = { rain: 11, snow: 12 };
  try {
    W.renderer = { domElement: { width: 1280, height: 720 }, getDrawingBufferSize: (v) => v.set(1280, 720), setClearColor() {} }; if (W.falls || W.streams) { W.building.E.plDrapes(0, 0); Object.assign(W, makeWaterways(W)); } /* (once more: on the ground as asking for it left it, the same for both) */
    W.snow.map = { image: { key: 'glow', width: 64, height: 64 } }; const O = oldWorld(W, seeds), R = await page({ world: O, scene: O.scene }), N = await page({ world: W, scene: W.scene }, false, { 'pictures/glow.webp': { key: 'glow', width: 64, height: 64 } }), cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 4e5), vel = new THREE.Vector3(), old = [], cur = [], seen = new Set(); W.setWeather('clear'); Math.random = mulberry32(3); if (W.layout) W.layout.update = ({ position: p }) => { W.layout.sk.look(p.x, p.z, performance.now()); W.layout.winSync(); }; /* (its window follows; its own chunks don't come: suite chunksk has them; some made up, below) */
    for (const id of LAYERS) old.push(await R.layer(DEFS.get(id)));
    for (const id of LAYERS) { const k = id === 'world.rain' ? 'rain' : id === 'world.snow' ? 'snow' : null, r = Math.random; if (k) Math.random = () => seeds[k] / 2 ** 32; cur.push(await N.layer(now.get(id))); Math.random = r; }
    { const far = (A, B, e) => { if (!(A.length === B.length)) return `${B.length} numbers, not ${A.length}`; for (let k = 0; k < A.length; k++) if (!(Math.abs(A[k] - B[k]) <= e)) return `number ${k}: ${B[k]}, not ${A[k]}`; return ''; };
      if (W.streams) { const a = O.streams, b = W.streams, g = a.mesh.geometry, at = g.attributes, why = far(at.position.array, b.pos, 2e-3) || far(at.aSt.array, b.st, 2e-3) || far(at.aDir.array, b.dir, 1e-5) || far(g.index.array, b.index, 0) || far([a.nRiver, a.nAll], [b.nRiver, b.nAll], 0); ok('the rivers and streams lie where they did', !why && b.nRiver > 0 && b.nAll > b.nRiver, why || `${b.nAll / 6} pieces, ${b.nRiver / 6} of rivers`); }
      if (W.falls) { const a = O.falls, b = W.falls, g = a.ribbon.geometry, why = far(g.attributes.position.array, b.pos, 2e-3) || far(g.attributes.aWf.array, b.along, 2e-3) || far(g.index.array, b.index, 0) || far(a.mist.geometry.attributes.aPuff.array, b.puffs, 2e-3) || (a.falls.map((f) => f.name + f.w).join() !== b.falls.map((f) => f.name + f.w).join() ? 'other falls' : ''); ok('the waterfalls hang where they did', !why && b.falls.length > 3, why || `${b.falls.length}: ${b.falls.map((f) => `${f.name} ${f.drop.toFixed(0)} m`).join(', ')}`); } }
    const look = { grade: { uniforms: { sunUV: { value: new THREE.Vector2(0.4, 0.6) }, sunVis: { value: 0.7 }, sunTint: { value: new THREE.Color(1, 0.8, 0.5) }, aspect: { value: 1.78 }, film: { value: 0.2 } } } }; let n = 0, fail = '', idle = [0, 0], frames = 0;
    const draw = async () => { n++; cam.updateMatrixWorld(); O.streamed(); R.sent = N.sent = 0; const q = { camera: cam, n, globals: { look } }; for (const l of old) R.sent += l.frame(q); for (const l of cur) { const k = l.frame(q); N.sent += k; if (k) (N.by ||= {})[l.def.id] = k; } await new Promise((r) => setImmediate(r)); };
    const step = async (dt = 1 / 30) => { W.update(dt, cam, vel, []); O.follow(dt, cam, vel); await draw(); await draw(); frames++; /* (the second: the table's rows are in) */ if (!fail) { const w = apart(R.C, N.C, seen); if (w) fail = `${step.at}: ${w}`; } wrong ||= told(); };
    const scene = async (name, k = 3) => { step.at = name; for (let i = 0; i < k; i++) await step(); N.by = {}; await draw(); await draw(); /* (the World standing still) */ idle[0] += N.sent; if (N.sent) idle[1] += ` ${name} ${JSON.stringify(N.by)}`; };
    const at = (x, y, z, pitch = 0, yaw = 0) => { cam.position.set(x, y, z); cam.rotation.set(pitch, yaw, 0, 'YXZ'); };
    // what the World reads of them: the sky's colours, the clouds it hangs its thermals under, whether a point is in one
    const E = W.wx.E, cloud = (i) => new Float64Array(E.memory.buffer, E.cloudsAt(W.wx.field) >>> 0, (i + 1) * 8).subarray(i * 8), inOne = (p) => E.cloudsIn(W.wx.field, p.x, p.y, p.z), three = (k) => [...W.wx.heap.subarray(W.wx.at(k, 3), W.wx.at(k, 3) + 3)];
    const told = () => { const o = O.clouds.list, p = { x: 0, y: 0, z: 0 }, n = E.cloudsCount(W.wx.field); if (near([...three('horizon'), ...three('zenith')], [...O.atmo.horizon, ...O.atmo.zenith], 1) > 1e-6) return 'the horizon and the zenith'; if (E.cloudsList && n < o.length) return `${n} clouds, not ${o.length}`;
      for (let i = 0; i < o.length; i++) { const c = cloud(i); if (near([c[0], c[2], c[3], c[5]], [o[i].x, o[i].z, o[i].r, o[i].base], 1) > 1e-9) return 'cloud ' + i; p.x = o[i].x + i * 9 - 60; p.y = o[i].y + 20; p.z = o[i].z; if (Math.abs(inOne(p) - O.clouds.inCloud(p)) > 1e-9) return 'in cloud ' + i; deep = Math.max(deep, inOne(p)); } return ''; };
    let deep = 0, wrong = ''; const base = W.loc.cloudBase;
    at(100, W.waterLevel + 60, 200); await scene('noon by the water');
    MOON.face = MOON_U.moonTex.value = { image: image('moon') }; W.setTime(19.2); vel.set(40, 2, -30); at(2500, 900, -3100, -0.2, 1.2); await scene('dusk'); W.setTime(23.5); await scene('night'); look.grade.uniforms.sunVis.value = 0; await scene('no flare'); look.grade.uniforms.sunVis.value = 0.5; Q.QUALITY.post = false; await scene('post off'); Q.QUALITY.post = was;
    W.setTime(6.4); at(-9000, base + 100, 7000, 0.1, 2); await scene('dawn at the clouds, further on');
    for (const [w, t] of [['cloudy', 14], ['overcast', 10], ['rain', 16], ['storm', 12], ['snow', 9], ['fog', 8]]) { W.setWeather(w); W.setTime(t); at(300 + t * 50, base - 700, -500, 0, t); await scene(w, 4); at(400, base + 60, -700, -0.1, 1); await scene(w + ' in the cloud'); at(500, base + 1500, 900, -0.5, 2); await scene(w + ' from above'); }
    { W.setWeather('cloudy'); const d = O.clouds.list[0]; at(d.x, W.loc.cloudBase + 250, d.z); await scene('inside a cumulus'); }
    W.setPerfLevel?.(2); await scene('fewer clouds'); W.setPerfLevel?.(0);
    // up: before the Earth's pictures are in, then with them; the haze's height, the planet, the melt, the sea of cloud
    for (const [y, w] of [[5200, 'clear'], [8000, 'cloudy'], [14000, 'overcast'], [40000, 'clear'], [120000, 'cloudy']]) { if (W.weatherId !== w) W.setWeather(w); W.setTime(11 + y / 4e4); at(800, y, -900, -0.7, 0.4); await scene(`${y} m up`); if (y === 8000) { EARTH.day = tex('day', 256); EARTH.day.colorSpace = THREE.SRGBColorSpace; EARTH.lights = tex('lights', 128); for (const t of [EARTH.day, EARTH.lights]) { t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; } /* (as globe.js has them) */ await scene('over the planet'); } }
    W.setWeather('clear'); W.setTime(12); at(0, 700, 0); await scene('down again');
    // the layout's water: chunks and blocks come, turn and go; the window
    if (W.layout) {
      const L = W.layout, E = L.sk.E, wet = (x, z, k) => { const pos = [], dep = [], idx = []; for (let i = 0; i < k; i++) { pos.push(x + (i % 5) * 30, W.waterLevel, z + ((i / 5) | 0) * 30); dep.push(i % 4 + 0.25); if (i % 5 < 4 && i + 6 < k) idx.push(i, i + 5, i + 1, i + 1, i + 5, i + 6); } return { pos: new Float32Array(pos), dep: new Float32Array(dep), idx: new Uint32Array(idx) }; };
      const S = L.size, sk = L.sk, ck = L.ck, mid = (a) => 4 * Math.floor((a + sk.n / 2) / 4), A = [0, 1, 2, 3].map((d) => [mid(sk.i0) + d, mid(sk.j0)]), k = A.map(([i, j]) => sk.num(i, j)), put = (q, lv, w, cliff = false) => ck.put(k[q], lv, packed({ water: w }, [A[q][0] * S, A[q][1] * S, S]), cliff), show = (q, lv) => ck.show(k[q], lv, 0, false, false), a = wet(0, 0, 30), b = wet(500, 0, 20), far = [wet(0, 0, 25), wet(700, 200, 35), wet(-300, 90, 15)]; sk.look(cam.position.x, cam.position.z, 1); L.winSync(); const e0 = k.every((q) => q >= 0 && !E.chShown(ck.p, q));
      put(0, 2, a); put(3, 2, b, true); show(0, 2); show(3, 2); O.wet.set('a', { parts: [a], cliff: false }); O.wet.set('b', { parts: [b], cliff: true }); await scene('a chunk\'s water'); far.forEach((w, q) => { put(q, 1, w); show(q, 1); }); const joined = ck.due(1e9); ck.join(joined, 1e9); O.wet.delete('a'); O.wet.set('block', { parts: far, cliff: false }); await scene('a block\'s'); L.cliffGroup.visible = false; await scene('no cliffs'); L.cliffGroup.visible = true;
      ck.drop(k[3]); O.wet.delete('b'); await scene('one gone'); L.group.visible = false; await scene('the layout hidden'); L.group.visible = true; ok('the layout\'s water was there to see', e0 && joined >= 0 && seen.has('water_low_vdepth' + (W.loc.id === 'islands' ? '_reef' : '')), `${k}, ${joined}`); for (const q of [0, 1, 2]) ck.drop(k[q]); ck.join(ck.due(3e9), 3e9); O.wet.clear(); await scene('all of it gone');
    }
    // the streamed tiles' depths, the dry far cells: made, written again, made again
    { const U = W.waterU, t = (n, F, T, f) => { const a = new F(n * n); for (let i = 0; i < a.length; i++) a[i] = f(i); return { image: { data: a, width: n, height: n }, version: 1 }; }, keep = [U.outerTex.value, U.farMask.value, U.farMaskSize.value]; U.outerTex.value = t(16, Uint16Array, 0, (i) => i * 90); U.outerSize.value = 4000; U.farMask.value = t(8, Uint8Array, 0, (i) => (i % 3) * 127); U.farMaskSize.value = 8; await scene('depths'); U.outerTex.value.image.data[3] = 7; U.outerTex.value.version++; U.farMask.value.image.data[5] = 9; U.farMask.value.version++; await scene('written again'); U.outerTex.value = t(32, Uint16Array, 0, (i) => i * 20); await scene('made again'); [U.outerTex.value, U.farMask.value, U.farMaskSize.value] = keep.map((v, i) => v ?? [U.outerTex.value, U.farMask.value, 8][i]); }
    // each number of the sea's changed by itself (the light's: suite weatherk)
    W.setWeather('overcast'); await scene('overcast again');
    for (const [what, U] of Object.entries({ sea: W.waterU })) for (const [k, h] of Object.entries(U)) { const q = h.value; if (typeof q !== 'number' && (!q || q.isTexture || q.image)) continue; const c = typeof q === 'number' ? q : q.clone(); if (typeof q === 'number') h.value = q + 0.125; else if (q.isColor) q.g += 0.125; else q.y += 0.125; await draw(); const w = apart(R.C, N.C, seen); if (w && !fail) fail = `${what} ${k}: ${w}`; if (typeof q === 'number') h.value = c; else q.copy(c); }
    // the lakes: a city's ponds with colours of their own, and a valley's
    if (W.towns) { const had = W.towns.lakes, lake = { parts: [{ pos: new Float32Array([0, 50, 0, 90, 50, 0, 0, 50, 90, 90, 50, 90]), dep: new Float32Array([0, 1, 2, 3]), idx: new Uint32Array([0, 2, 1, 1, 2, 3]) }], pond: null }; W.towns.lakes = lake; await scene('a lake'); const C = THREE.Color; W.towns.lakes = { parts: lake.parts, pond: { deep: new C(0.1, 0.2, 0.3), shallow: new C(0.4, 0.5, 0.6), sand: new C(0.7, 0.8, 0.9), foam: 0.15 } }; await scene('a pond'); W.towns.lakes = had; }
    if (W.streams) for (const lv of [1, 0, 2]) { STREAMS.level = refStreams.STREAMS.level = lv; await scene('streams, level ' + lv); }
    if (W.falls) { W.falls.group.visible = false; await scene('falls hidden'); W.falls.group.visible = true; }
    { const k = R.gfx.readback; R.gfx.readback = N.gfx.readback = async (...a) => { const r = await k(...a); r.data.fill(NaN); return r; }; W.setTime(15); await scene('a table read back as nothing'); } /* (what was known stays) */
    W.water.visible = false; await scene('no plane'); W.water.visible = true; W.group.visible = false; await scene('nothing of the World'); W.group.visible = true; at(0, 700, 0); await scene('all back');
    W.setWeather('rain'); await scene('rain, before a break'); for (const l of [...old, ...cur]) l.park(true); { const s = [R, N].map((p) => p.C.shown().filter((d) => !(d.bits & 192)).length); ok('parked: nothing shown', !s[1], `${s[1]} of C++, ${s[0]} of the old`); }
    await draw(); { const s = N.C.shown().filter((d) => !(d.bits & 192)).length; ok('nor drawn while parked', !s, s); } for (const l of [...old, ...cur]) l.park(false); await scene('back from a break');
    const need = ['sky_low', 'sky_low_space', 'sky_low_melt', 'cloud_low', 'deck_low', 'cloudsea_low', 'precip_low_rain', 'precip_low_snow', ...(post ? ['flare_low'] : []), ...(W.streams ? ['stream_low'] : []), ...(W.falls ? ['fall_low', 'fall_low_mist'] : [])].filter((k) => !seen.has(k));
    ok('the same shown, in every state', !fail, fail || `${frames} frames, ${apart.worst.toExponential(1)} at most`); ok('the World is told the same', !wrong && deep > 0.5, wrong || deep); ok('all of it was seen', !need.length, need.join()); if (!post) ok('no flare without post-processing', !seen.has('flare_low'));
    ok('nothing changed: nothing sent', !idle[0], idle.join('')); ok('nothing refused', !N.C.bad.length, N.C.bad.join('; ')); ok('nor of the old (so the page here is a true one)', !R.C.bad.length, R.C.bad.join('; '));
    for (const l of cur) l.end(); await new Promise((r) => setTimeout(r, 5)); N.gfx.flush(); ok('dropped: nothing left', !N.C.left().filter((k) => k !== 'view 0').length && !N.C.bad.length, N.C.left().slice(0, 9).join() + ' ' + N.C.bad.join('; '));
    for (const l of old.reverse()) l.end(); W.dispose();
  } finally { Math.random = rnd; Q.QUALITY.post = was; MOON.face = moon0; [EARTH.day, EARTH.lights] = earth0; MOON_U.moonTex.value = PLANET.earthDay.value = PLANET.earthLights.value = null; PLANET.space.value = FOG.fogSpace.value = 0; STREAMS.level = refStreams.STREAMS.level = 2; for (const k in ring0) refAir.FOG_RING[k].copy(ring0[k]); for (const k in space0) if (space0[k].isColor) refAir.LITE_SPACE[k].copy(space0[k]); else refAir.LITE_SPACE[k] = space0[k]; }
  return out;
  function tex(key, k) { const t = new THREE.Texture({ ...image(key), width: k, height: k, naturalWidth: k, naturalHeight: k }); t.version = 1; return t; }
}
const SKY0 = [0.55, 0.67, 0.82, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.2, 0.35, 0.7, 0.75, 0.69, 0.7, -0.15, -0.14, -0.135, 0.09, 0.085, 0.082, 0, 0, 0, 0.125, 0]; // (as the module starts: ref/air.js FOG_RING, LITE_SPACE)
const resetSky = (A) => A.heap.I.set(SKY0, A.ins.get('ringA')[0]);
