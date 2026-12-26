// Node suite: the airport and what goes about round it as C++ draws them (kern/things.h, kern/build/coats.h; src/thingsK.js), through the page's own layers (src/gfx/layers/airport.js,
// airportArea.js, traffic.js, airWater.js), beside the JavaScript they were before (ref/airlayers/): both on one World at a real place, each with a renderer made of maps (node/pagecore.mjs)
// under the page's own. What is drawn is the same, frame by frame: with which program, every parameter, picture, state, order and place, the meshes bit for bit, the records. And
// nothing is refused, nothing sent while nothing changes, nothing left behind; hidden between flights and taken back; a new renderer; the World's module made again, and gone first.
import * as THREE from 'three';
import { Traffic, parkedStatic } from '../../src/traffic.js';
import { trafficModels } from '../../src/trafficModels.js';
import { dressed } from './ref/living/street.js';
import { Stage } from '../../src/place.js';
import { BLD_U, DMG, FAC_UTEX, updateBuildingLights } from '../../src/buildings.js';
import { STANDS } from '../../src/airportPlan.js';
import { castersOf, shadowCfg } from '../../src/gfx/quality.js';
import { oldField } from './ref/airfieldWas.js';
import { FORMS } from '../../src/gfx/layers/airportArea.js';
import { ALS } from '../../src/airportKit.js';
import { CABIN } from '../../src/cabinLight.js';
import { PLANE_FX } from '../../src/planeMaterials.js';
import { mulberry32 } from '../../src/noise.js';
import { idsFrom } from '../../src/penIds.js';
import { PAGE, both, cam, look, kept, gone, drawn, noisy } from './node/beside.mjs';
import { WorldK } from '../../src/worldK.js';
import { roadLanes } from '../../src/roadLanes.js';
import { signalsOf } from '../../src/signals.js';
for (const f of ['airport', 'airportArea', 'traffic', 'airWater']) { await import(`../../src/gfx/layers/${f}.js`); await import(`./ref/airlayers/${f}.js`); }
export const nodeSuite = { files: ['kern/things.h', 'kern/rigs.h', 'assets/traffic/rigs.bin.gz', 'tools/traffic/rigs.mjs', 'kern/roam.h', 'kern/geom.h', 'kern/motors.h', 'kern/setup.h', 'src/gfx/stageK.js', 'tools/test/ref/living/street.js', 'tools/test/ref/trafficModels.js', 'kern/airfield.h', 'kern/movers.h', 'kern/traffic.h', 'kern/pen.h', 'kern/game.cpp', 'kern/build/coat.h', 'kern/build/coats.h', 'kern/vehicle.cpp', 'kern/simplify.cpp', 'src/thingsK.js', 'src/moversK.js', 'src/trafficK.js', 'src/worldK.js', 'src/paints.js', 'src/gfx/pen.js', 'src/gfx/layers/airport.js', 'src/gfx/layers/airportArea.js', 'src/gfx/layers/traffic.js', 'src/gfx/layers/airWater.js', 'src/gfx/layers/threeKit.js', 'tools/test/ref/airlayers/vehicle.js', 'src/gfx/layers/vehicleShow.js', 'tools/test/ref/airlayers/*.js', 'tools/test/ref/airfield.js', 'tools/test/node/pagecore.mjs', 'tools/test/node/beside.mjs', 'tools/test/tapecore.js', 'tools/test/thingsk.js', 'kern/airside.h', 'kern/airport.h', 'kern/stood.h', 'src/soilK.js', 'tools/test/ref/airfieldWas.js'], headless: true };
export const cases = () => [{ id: 'airport', place: 'islands', cost: 4 }, { id: 'about', place: 'islands', cost: 5 }, { id: 'about', place: 'nyc', cost: 9 }, { id: 'lives', place: 'islands', cost: 3 }, { id: 'tiers', place: 'nyc', cost: 5 }].map((c) => ({ ...c, what: c.id, id: `${c.id} ${c.place}`, world: c.place }));

const FIELD = ['airport.ground', 'airport.lights', 'world.papi', 'world.rabbit', 'world.airportLOD', 'world.parked', 'world.radar', 'world.beacon', 'world.sock', 'world.airfield.signs', 'airport.nameBoard', 'airport.fence'], ABOUT = ['traffic.cars', 'traffic.signals', 'traffic.birds', 'traffic.boats', 'traffic.pattern', 'traffic.heli'];

// (the pictures the page painted on canvases, which are empty here: airpaint.js has what is on them; the windsock, whose cone three.js turned with a cosine of 6e-17)
const casts = (q) => (id) => id !== 'world.parked' || castersOf(shadowCfg(q) ? q : null).has(id); // (the parked planes throw one where the terminal does)
const PAINTED = { drawnOn: (m) => m.startsWith('inst_std'), soft: (M) => M.verts === 78 };
// ---- both, over one World
let R, clock = 0; const jig = (k = 1) => (R() - 0.5) * k, pick = (L) => L[Math.floor(R() * L.length)], flight = (W, T = null) => ({ world: W, traffic: T });
const traffic = async (W, presets) => { const T = new Traffic(new Stage(), W, presets); if (!T.vehicles.K.drawn) throw new Error('no car models'); return dressed(T, W.qBase === 'high'); };
const step = (T, dt) => { updateBuildingLights(T.world, T.world.t); T.vehicles.update(dt, cam.position); T.vehicles.K.fly(dt, cam.position); T.movers.step(dt, cam.position); T.heli?.nav.update(dt, { land: T.movers.land }); T.pattern?.nav.update(dt, { land: 1 }); };

export async function runCase(c, { presets }) {
  R = mulberry32(11); const real = performance.now, get = document.getElementById; clock = 0; performance.now = () => clock; document.getElementById = (id) => (id === 'c' ? PAGE : get.call(document, id)); try { return await run(c, presets); } finally { performance.now = real; document.getElementById = get; }
}
async function run(c, presets) {
  const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt(c.place), out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }), add = (name, bad, why = '') => ok(name, !bad, bad || why);
  W.reset(); const parked = [2, 0, 4, 7].map((i) => parkedStatic(presets[i])); W.addParked(parked); /* (each case's own: the renderer has their lists let go once it has them) */ await trafficModels('low'); await CASES[c.what]({ W, ok, add, presets, c, parked }); idsFrom(null); return out;
}
const CASES = {
  // the airfield, by day and night, from the ground and the air, near and far, as the wind blows, at every quality
  async airport({ W, ok, add, parked }) {
    let O = oldField(W, parked); const C = O.airportLOD.centre, Pk = O.parkedLOD.centre, forms = new Set(), seen = new Map(), whites = new Set(), rows = new Set(), at = (k) => W.wx.at(k, 1), put = (k, v) => { W.wx.heap[at(k)] = v; }, back = kept([], [W.group]), was = W.time, nums = W.wx.heap.slice(); let bad = '', idle = 0, frames = 0, most = 0;
    const hour = (i = 0, n0 = 1) => { put('time', (W.time = R() * 24)); put('sunElev', jig(2.4)); put('lightsK', pick([0, R() * 0.2, R(), 1])); put('lights', i % n0 && views[Math.floor(i / n0)] === papi ? 1 : pick([0, R(), 1])); put('windows', pick([0, R(), 1])); }, lit = () => { updateBuildingLights(W, W.t); O.sync(); };
    const papi = (k) => look(O.papiAt.x + 3, O.papiAt.y + 900 * Math.tan((2 + k * 0.04) * Math.PI / 180), O.papiAt.z + 900, O.papiAt.x, O.papiAt.y, O.papiAt.z);
    const views = [(k) => look(C.x + 120, C.y + 12, C.z + 160 - k, C.x, C.y, C.z), papi, (k) => look(Pk.x + 700 + k * 6, Pk.y + 60, Pk.z, Pk.x, Pk.y, Pk.z), (k) => look(C.x, C.y + 400, C.z + O.airportLOD.dist * (0.9 + k * 0.006), C.x, C.y, C.z), (k) => look(C.x, C.y + 900, C.z - O.airportLOD.dist * (1.2 - k * 0.006), C.x, C.y, C.z)];
    try {
      hour(); lit(); views[0](0); for (const q of ['low', 'medium', 'high', 'ultra']) {
        const WQ = Object.create(W, { qName: { value: q } }), F = flight(WQ); if (q !== 'low') { O.parked.dispose(); O = oldField(WQ, parked); lit(); } const B = await both(FIELD, F, { caster: casts(q) }, undefined, flight(O)), full = q === 'low', n0 = full ? 55 : 12, wide = views[1]; let none = 0;
        for (let i = 0; i < 5 * n0; i++) {
          W.t += 0.037; W.gust.set(jig(12), 0, jig(12)); if (frames % 40 < 4) W.gust.copy(W.windBase).negate(); if (frames % 3 === 1) hour(i, n0); (full ? views[Math.floor(i / n0)] : views[Math.floor(i / n0)])(Math.floor((i % n0) * 55 / n0)); cam.fov = frames % 60 > 50 ? 25 : 60; if (views[Math.floor(i / n0)] === wide) cam.fov = 60;
          W.group.visible = frames % 50 !== 49; if (frames % 97 === 96) B.on(false); else B.on(true); lit();
          const n = B.frame(cam); most = Math.max(most, i ? n : 0); const w = B.apart(PAINTED); if (w) bad ||= `${q}, frame ${i}: ${w}`; if (frames % 4 === 0) idle += B.again(cam); const D = drawn(B.N); if (!D.length) none++; for (const d of D) { seen.set(d.mat, (seen.get(d.mat) || 0) + 1); if (d.M.verts === 8 && d.mat === 'lamp_pts_low') whites.add(d.from); }
          { const d = D.find((d) => d.mat === 'lamp_pts_low' && d.M.verts === O.rabbit.geometry.attributes.position.count); if (d) rows.add(d.from / d.count); } forms.add(B.L[4].was.ctx.field.forms); frames++;
        }
        if (none > 5 * n0 / 10) bad ||= `${q}: nothing drawn in ${none} frames`;
        if (full) { const far = ['world.radar', 'world.sock'].map((id) => B.L.find((l) => l.id === id)); W.group.visible = true; B.on(true); lit(); cam.fov = 60; look(C.x, C.y + 100, C.z + 9000, C.x, C.y, C.z); B.frame(cam); W.t += 1; W.gust.set(9, 0, -9); ok('too far off to see it turn: nothing sent', far.reduce((s, l) => s + l.now.frame({ camera: cam }), 0) === 0); }
        B.end(); add(`${q}: nothing refused, nothing left`, await gone(B.N));
      }
    } finally { back(); W.wx.heap.set(nums); W.time = was; O.parked?.dispose(); }
    add('every frame, drawn as it was', bad, `${frames} frames, ${[...seen].map(([k, v]) => `${k} ${v}`).join(', ')}`); ok('all of it was seen: every form of the terminal and its planes, every count of the PAPI\'s white, every row of the rabbit, every program', forms.size === 4 && whites.size === 5 && rows.size === ALS.rows && ['inst_std_low', 'inst_std_low_mask', 'lamp_pts_low', 'building_low_ddn', 'vehicle_lean_grime', 'vehicle_lean_skin_r', 'vehicle_lean_glass', 'vehicle_low_blend_l0'].every((k) => seen.has(k)), `${[...forms]}; white from ${[...whites]}; ${rows.size} of ${ALS.rows} rows; ${[...seen.keys()]}`);
    ok('nothing changed, nothing sent; little when something does', idle === 0 && most < 60, `${idle} idle: ${[...noisy]}, ${most} records at most`);
    ok("the page's numbers for it are the C++'s", STANDS.length === 6 && FORMS.area(W).dist === O.airportLOD.dist && FORMS.planes === O.parkedLOD.dist && C.distanceTo(FORMS.area(W).centre) < 1e-9, '');
  },
  // the street, the lights, the birds, the boats, the plane and the helicopter, for a while, from by each and from far off
  async about({ W, ok, add, presets, c }) {
    const T = await traffic(W, presets), lit = T.vehicles.signals?.n > 3 && signalsOf(roadLanes(W.net)).p, /* (the signals' places, 4 each: the fourth is looked at) */ F = flight(W, T), B = await both(ABOUT, F, { caster: true }), seen = new Map(), v = new THREE.Vector3(); let bad = '', idle = 0, frames = 0, sets = 0, thin = 0; const S = T.vehicles.signals, high = W.high, extra = W.highHideExtra; W.highHideExtra = [T.group, T.vehicles.group]; const mats = [], back = kept(mats, [T.vehicles.group]);
    const car = () => { const L = T.vehicles.cars; return L.find((q) => q.path) || L[0]; }, by = (p, d, h = 0.4) => look(p.x + d, p.y + d * h, p.z + d * 0.7, p.x, p.y, p.z);
    const views = [(k) => { const q = car(); by(v.set(q.px, q.py || W.heightAt(q.px, q.pz), q.pz), 12 + k * 3); }, (k) => by(T.movers.at[1], 8 + k * k * 0.6), (k) => by(T.movers.at[0], 8 + k * k * 0.6), (k) => { if (T.movers.nB) { const M = T.movers.places(); by(v.fromArray(M, 12), 10 + k * k * 0.12); } }, (k) => { T.flocks[0].left; by(T.flocks[0].c, 20 + k * 5); }, (k) => { if (lit) look(lit[12] + 20 + k, 40, lit[14] + 30, lit[12], 5, lit[14]); else look(0, 900, 0, 1, 0, 1); }];
    try {
      const N = 40; for (let i = 0; i < 60; i++) { views[0](0); step(T, 1 / 30); } for (let i = 0; i < views.length * N; i++) {
        step(T, 1 / 30); views[Math.floor(i / N)](i % N); cam.fov = i % N > 34 ? 20 : 60; PLANE_FX.navTime.value += 0.03; clock += 33; if (i % 16 === 0) { PLANE_FX.navNight.value = R(); CABIN.uCabinNight.value = PLANE_FX.navNight.value; }
        if (i % 9 === 4 && mats.length) { const m = pick(mats); m.color.setRGB(R(), R(), R()); m.opacity = 0.3 + R() * 0.7; if (m.roughness !== undefined) m.roughness = R(); } T.vehicles.group.visible = i % 31 !== 30; W.high = i % 37 === 36; if (i % 43 === 42) B.on(false); else B.on(true);
        B.frame(cam); const w = B.apart({ tol: 1e-6, fewer: true }); if (w) bad ||= `frame ${i}: ${w}`; if (i % 5 === 0) idle += B.again(cam); for (const d of drawn(B.N)) { seen.set(d.mat, (seen.get(d.mat) || 0) + 1); if (d.set) sets = Math.max(sets, d.set.n);  } frames++;
      }
      T.vehicles.group.visible = true; W.high = false; B.on(true); cam.fov = 60; for (const q of [0, 1]) for (let k = 0; k < 120; k++) { by(T.movers.at[q], 6 * 1.025 ** k); B.frame(cam); for (const d of drawn(B.N)) if (d.from && d.mat.startsWith('vehicle')) thin++; const w = B.apart({ tol: 1e-6, fewer: true }); if (w) bad ||= `rig ${q}, off ${k}: ${w}`; } // (where each piece of them is drawn thinned, going away)
    } finally { back(); W.high = high; W.highHideExtra = extra; }
    add('every frame, drawn as it was', bad, `${frames} frames, ${sets} of one shape at most; ${[...seen].map(([k, n]) => `${k} ${n}`).join(', ')}`); ok('all of it was seen', ['inst_std_low_mask', 'inst_std_low_blend', 'inst_std_low', 'vehicle_low_a', 'vehicle_lean_grime', 'vehicle_lean_glass', 'vehicle_lamp_low', 'building_low_ddn'].every((k) => seen.has(k)) && thin > 20 && (c.place !== 'nyc' || (S.K && sets > 8)), `${[...seen.keys()]}, ${thin} thinned`);
    ok('nothing changed, nothing sent', idle === 0, `${idle} idle: ${[...noisy]}`); B.end(); T.dispose(); add('nothing refused, nothing left', await gone(B.N));
  },
  // the same at every quality of picture: near, by night, further off
  async tiers({ W, add, ok, presets }) {
    for (const tier of ['medium', 'high', 'ultra', 'low']) {
      const w2 = Object.create(W, { qName: { value: tier }, qBase: { value: tier === 'ultra' ? 'high' : tier } }), T = await traffic(w2, presets), F = flight(w2, T), B = await both(ABOUT, F, { caster: tier === 'high' || tier === 'ultra' }), seen = new Set(), lit = signalsOf(roadLanes(W.net)).p; let bad = '';
      for (let i = 0; i < 40; i++) { step(T, 1 / 30); clock += 33; const q = T.vehicles.cars.find((q) => q.path), v = T.movers.at[i % 2]; if (i < 12) look(q.px + 14 + i, q.py + 6, q.pz + 9, q.px, q.py, q.pz); else if (i < 24) look(lit[12] + 20 + i, 40, lit[14] + 30, lit[12], 5, lit[14]); else look(v.x + 9 + i * 4, v.y + 3, v.z + 9, v.x, v.y, v.z); B.frame(cam); const w = B.apart({ tol: 1e-6, fewer: true }); if (w) bad ||= `frame ${i}: ${w}`; for (const d of drawn(B.N)) seen.add(d.mat); }
      add(`${tier}: every frame, drawn as it was`, bad, [...seen].join(', ')); ok(`${tier}: the street was seen`, seen.has('inst_std_low_mask') && seen.has('inst_std_low_blend') && seen.has('inst_std_low'), [...seen].join()); B.end(); T.dispose(); add(`${tier}: nothing refused, nothing left`, await gone(B.N));
    }
  },
  // hidden between flights and taken back; a World's module gone and made again; a picture that comes late, or is drawn again; a new renderer
  async lives({ W, add, ok, presets, parked }) {
    const O = oldField(W, parked), T = await traffic(W, presets), F = flight(W, T), FO = flight(O, T), all = [...FIELD, ...ABOUT], C = O.airportLOD.centre, go = (B, n = 3) => { let w = ''; for (let i = 0; i < n; i++) { step(T, 1 / 30); W.t += 0.03; clock += 33; look(C.x + 90 + i, C.y + 30, C.z + 200, C.x, C.y, C.z); updateBuildingLights(W, W.t); O.sync(); B.frame(cam); w ||= B.apart({ tol: 1e-6, fewer: true, ...PAINTED }); } return w; };
    const others = new Set(WorldK.of(W).ends); /* (the World is shared: what an earlier case has still drawn from it isn't this one's) */ let B = await both(all, F, { caster: false }, undefined, FO), N = B.N; add('drawn as it was with no shadows of its own', go(B)); const had = N.C.left(), n0 = N.C.shown().length;
    for (const l of B.L) l.now.park(true); const hid = N.C.shown().length, sent = B.L.reduce((s, l) => s + l.now.frame({ camera: cam }), 0); for (const l of B.L) l.now.park(false); const w = go(B), stay = had.map((x) => N.C.left().includes(x)); ok('put by, nothing of it shows and nothing is sent; taken back, it is all there again, none of it made afresh', !hid && !sent && !w && stay.every(Boolean) && n0 > 40, `${hid} shown, ${sent} sent, ${w}, ${stay.filter(Boolean).length} of ${had.length} things still there`);
    const K = WorldK.of(W), was = N.C.left().length, held = [...K.ends].filter((f) => !others.has(f)), p = T.movers.p; T.movers.p = 0; for (let i = 0; i < 2; i++) for (const l of B.L) l.now.frame({ camera: cam }); T.movers.p = p; N.gfx.flush(); const less = N.C.left().length, again = go(B); ok("the World's module gone, what was drawn from it is gone from the renderer; made again, it is drawn again", !held.length && /* (all of them set up in C++, which see for themselves that it is gone, or another: soilK.js still) */ less < was && !again && N.C.left().length > less + 50, `${held.length} layers of it, ${was} things, ${less}, ${N.C.left().length}: ${again}`);
    const L = B.L.find((l) => l.id === 'world.parked').now.ctx.T, wears = [...L.wears].map((k) => L.paints.pics[k]).filter((t) => t.image?.width > 0 && !t.isDataTexture), t = wears[0]; let re = 0; if (t) { const at = N.C.records; t.needsUpdate = true; go(B, 1); re = N.C.records - at; } add('a picture of a paint drawn again is given again', !t ? 'no picture' : re ? '' : 'nothing sent', re);
    if (t) { const im = t.image; t.image = { width: 0, height: 0 }; L.make(() => L.give(L.paints.pics.indexOf(t))); const waits = L.late.size, dark = go(B, 1); t.image = im; const w = go(B, 1); ok('one that comes late is worn when it comes, a dark one till then', waits === 1 && L.late.size === 0 && dark && !w, `${waits}, then ${L.late.size}; ${dark}; ${w}`); }
    B.end(); add('nothing left, nor refused', await gone(N)); B = await both(all, F, { caster: casts('low') }, undefined, FO); add('a new renderer: drawn as it was', go(B)); B.end(); T.dispose(); add('nothing left of that either', await gone(B.N));
  },
};
