// Node suite: the airport and what goes about round it as C++ draws them (kern/things.h, kern/build/coats.h; src/thingsK.js), through the page's own layers (src/gfx/layers/airport.js,
// airportArea.js, traffic.js, airWater.js), beside the JavaScript they were before (ref/airlayers/): both on one World at a real place, each with a renderer made of maps (node/pagecore.mjs)
// under the page's own. What is drawn is the same, frame by frame: with which program, every parameter, picture, state, order and place, the meshes bit for bit, the records. And
// nothing is refused, nothing sent while nothing changes, nothing left behind; hidden between flights and taken back; a new renderer; the World's module made again, and gone first.
import * as THREE from 'three';
import { createHash } from 'node:crypto';
import { pageCore } from './node/pagecore.mjs';
import { paramsOf } from '../../src/gfx/matNames.js';
import { layerDefs } from '../../src/gfx/layers.js';
import { Traffic, parkedStatic } from '../../src/traffic.js';
import { trafficModels } from '../../src/trafficModels.js';
import { Stage } from '../../src/place.js';
import { BLD_U, DMG, FAC_UTEX } from '../../src/buildings.js';
import { ALS } from '../../src/airportKit.js';
import { CABIN } from '../../src/cabinLight.js';
import { PLANE_FX } from '../../src/planeMaterials.js';
import { mulberry32 } from '../../src/noise.js';
import { idsFrom } from '../../src/penIds.js';
import { WorldK } from '../../src/worldK.js';
import { DEFS as WAS } from './ref/airlayers/defs.js';
for (const f of ['airport', 'airportArea', 'traffic', 'airWater']) { await import(`../../src/gfx/layers/${f}.js`); await import(`./ref/airlayers/${f}.js`); }
export const nodeSuite = { files: ['kern/things.h', 'kern/airfield.h', 'kern/movers.h', 'kern/traffic.h', 'kern/pen.h', 'kern/game.cpp', 'kern/build/coat.h', 'kern/build/coats.h', 'kern/vehicle.cpp', 'kern/simplify.cpp', 'src/thingsK.js', 'src/moversK.js', 'src/trafficK.js', 'src/worldK.js', 'src/paints.js', 'src/gfx/pen.js', 'src/gfx/layers/airport.js', 'src/gfx/layers/airportArea.js', 'src/gfx/layers/traffic.js', 'src/gfx/layers/airWater.js', 'src/gfx/layers/threeKit.js', 'src/gfx/layers/vehicle.js', 'src/gfx/layers/vehicleShow.js', 'tools/test/ref/airlayers/*.js', 'tools/test/ref/airfield.js', 'tools/test/node/pagecore.mjs', 'tools/test/tapecore.js', 'tools/test/thingsk.js'], headless: true };
export const cases = () => [{ id: 'airport', place: 'islands', cost: 4 }, { id: 'about', place: 'islands', cost: 5 }, { id: 'about', place: 'nyc', cost: 9 }, { id: 'lives', place: 'islands', cost: 3 }].map((c) => ({ ...c, what: c.id, id: `${c.id} ${c.place}`, world: c.place }));

const FIELD = ['airport.ground', 'airport.lights', 'world.papi', 'world.rabbit', 'world.airportLOD', 'world.radar', 'world.beacon', 'world.sock', 'world.airfield.signs', 'airport.nameBoard', 'airport.fence'], ABOUT = ['traffic.cars', 'traffic.signals', 'traffic.birds', 'traffic.boats', 'traffic.pattern', 'traffic.heli'];
const now = (id) => layerDefs().find((d) => d.id === id), hash = (b) => createHash('md5').update(b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength)).digest('hex').slice(0, 12);

// ---- what a renderer shows of a layer, each thing drawn as itself: nothing in it of who made it, or in what order
const imageNo = new Map(), idOf = (o) => { if (o.copy?.turned) return `${idOf(o.copy.of)} turned`; if (!imageNo.has(o)) imageNo.set(o, imageNo.size + 1); return imageNo.get(o); };
const dug = new WeakMap(), digest = (o, f) => { const k = o.writes ?? 0, by = String(f), D = dug.get(o) || dug.set(o, new Map()).get(o), d = D.get(by); if (d && d[0] === k) return d[1]; const v = f(o); D.set(by, [k, v]); return v; };
const runOf = (M, from, n) => { const R = digest(M, () => new Map()), k = from * 1e7 + n, w = M.ix.byteLength / M.nix; if (!R.has(k)) R.set(k, hash(new Uint8Array(M.ix.buffer || M.ix, (M.ix.byteOffset || 0) + from * w, n * w))); return R.get(k); };
const meshSays = (M, moving, veh) => digest(M, () => `${M.verts} ${veh ? '' : M.nix} ${M.prim} ${M.attrs.map((a) => `${a.slot}:${a.type}:${a.at}/${a.stride} ${moving ? '' : hash(M.bufs[a.buf])}`).sort().join(' ')} ${veh ? '' : hash(M.ix)}`);
const picSays = (T) => digest(T, () => `${T.w}x${T.h} f${T.format} l${T.levels}${T.mips ? 'm' : ''} ${T.src ? 'c' + idOf(T.src) : T.data ? hash(T.data) : 'nothing in it'}`);
function drawn(P) {
  const C = P.C, out = []; for (const d of C.shown()) { if (d.set && !d.set.count) continue; /* (none of it) */
    const M = C.mesh.get(d.mesh), I = C.mi.get(d.mi), N = new Map(paramsOf(I.name).map(([n, k]) => [k, n])), lamps = M.prim === 0, tex = {}, par = {}; for (const [k, t] of Object.entries(I.tex)) { const T = C.tex.get(t), n = N.get(+k); if (n !== 'inst' && !(n === 'parts' && I.name === 'vehicle_low_a')) /* (one alone reads no table) */ tex[n] = `${T ? picSays(T) : 'gone'} read ${I.how[k]}`; } for (const [k, v] of Object.entries(I.par)) par[N.get(+k)] = v;
    const veh = I.name.startsWith('vehicle_') && !lamps, n = d.count === 0xffffffff ? M.nix - d.from : d.count, cars = lamps && I.name === 'lamp_pts_low' && d.count !== 0xffffffff && d.count < M.nix && d.from === 0, S = d.set;
    out.push({ mat: I.name, mesh: meshSays(M, cars, veh), run: veh ? runOf(M, d.from, n) : '', M, from: d.from, count: d.count === 0xffffffff ? M.nix - d.from : d.count, order: d.order, rank: d.rank ?? -1, bits: d.bits, cast: d.cast, cull: d.cull, box: M.box, m: d.m, state: I.state ? { cull: I.state.cull, both: I.state.both, writes: I.state.writes, tests: I.state.tests, back: (I.state.back || [0, 0]).join(), least: I.state.least || 0 } : null, tex, par, parts: d.parts, alone: d.mi,
      set: S && { n: S.count, rec: S.rec.subarray(0, S.count * S.texels * 4), box: S.box }, lit: cars ? [0, 1].map((b) => new Float32Array(M.bufs[b], 0, d.count * 3)) : null });
  } return out;
}
// ---- one beside the other: '' or how they differ. A liveried paint of eight layers or fewer has the shorter program now (the same picture), and the radar and a rig's pieces a box to be culled by (they were always drawn)
const near = (a, b, tol) => a.length === b.length && !a.some((x, i) => !(Math.abs(x - b[i]) <= tol * Math.max(1, Math.abs(x)))), show = (v) => (v?.length > 12 ? `${v.length} numbers` : JSON.stringify(v && [...v].map((x) => +x.toPrecision(6))));
const prog = (n) => (n === 'vehicle_low' ? 'vehicle_low_l8' : n);
// all that is drawn lies in the box it is culled by
function holds({ M, box, from, count, parts }) {
  if (parts) return !parts.list.some((p) => p.box.some((x, i) => (i < 3 ? x < box.center[i] - box.half[i] - 1e-2 : x > box.center[i - 3] + box.half[i - 3] + 1e-2))); // (its pieces' own boxes: beside)
  const P = M.attrs.find((a) => a.slot === 0), B = M.bufs[P.buf], dv = new DataView(B.buffer || B, B.byteOffset || 0), I = M.nix ? (M.ix.byteLength === M.nix * 2 ? new Uint16Array(M.ix.buffer || M.ix, M.ix.byteOffset || 0, M.nix) : new Uint32Array(M.ix.buffer || M.ix, M.ix.byteOffset || 0, M.nix)) : null;
  for (let i = from; i < from + count; i++) { const v = I ? I[i] : i; for (let k = 0; k < 3; k++) if (Math.abs(dv.getFloat32(v * P.stride + P.at + k * 4, true) - box.center[k]) > box.half[k] + 1e-3) return false; } return true;
}
function apart(a, b, { tol = 0, fewer = false } = {}) {
  if (a.parts?.list.length === 1 && !b.parts && b.cull) { const p = a.parts.list[0], c = b.box.center, h = b.box.half; if (p.from === a.from && p.count === a.count && near(p.box, [0, 1, 2, 3, 4, 5].map((i) => (i < 3 ? c[i] - h[i] : c[i - 3] + h[i - 3])), 1e-3)) a = { ...a, parts: undefined, cull: true, box: b.box }; } // (one piece: culled by its box, as it is)
  if (prog(a.mat) !== prog(b.mat)) return `${a.mat}, now ${b.mat}`; const thin = a.run && a.run !== b.run && ((a.from > 0 && b.from === a.from) || (fewer && /^vehicle_low/.test(a.mat) && !a.from && b.from === a.count && b.count < a.count)); /* (those on the whole program weren't thinned before) */ if (thin && !fewer) return `${a.mat}: another run`; for (const k of thin ? ['order', 'rank', 'bits', 'cast'] : ['order', 'rank', 'bits', 'cast', 'from', 'count', 'run']) if (a[k] !== b[k]) return `${a.mat}: its ${k} ${a[k]}, now ${b[k]}`; if (a.cull !== b.cull && (a.cull || !holds(b))) return `${a.mat}: culled ${a.cull}, now ${b.cull}`;
  if (JSON.stringify(a.state) !== JSON.stringify(b.state)) return `${a.mat}: state ${JSON.stringify(a.state)}, now ${JSON.stringify(b.state)}`; if (!near(a.m, b.m, tol || 1e-6)) return `${a.mat}: stands at ${show(a.m.slice(12))}, now ${show(b.m.slice(12))}, or turned`;
  for (const k of new Set([...Object.keys(a.tex), ...Object.keys(b.tex)])) if (a.tex[k] !== b.tex[k]) return `${a.mat}: picture ${k} ${a.tex[k]}, now ${b.tex[k]}`;
  if (b.par.nav && !near([PLANE_FX.navTime.value, PLANE_FX.navNight.value], b.par.nav.slice(0, 2), 1e-6)) return `${b.mat}: its lamps' clock ${show(b.par.nav)}`;
  for (const k of new Set([...Object.keys(a.par), ...Object.keys(b.par)])) if (k !== 'nav') /* (told now and then before: they didn't flash) */ if (!a.par[k] || !b.par[k] || !near(a.par[k], b.par[k], 1e-6)) return `${a.mat}: ${k} ${show(a.par[k])}, now ${show(b.par[k])}`;
  if (a.cull && !b.set && !near([...a.box.center, ...a.box.half], [...b.box.center, ...b.box.half], 1e-3)) return `${a.mat}: its box ${show([...a.box.center, ...a.box.half])}, now ${show([...b.box.center, ...b.box.half])}`;
  if (!a.parts !== !b.parts) return `${a.mat}: in pieces ${!!a.parts}, now ${!!b.parts}`; if (a.parts) { const p = a.parts.list, q = b.parts.list; if (a.parts.flags !== b.parts.flags || p.length !== q.length || p.some((x, i) => x.from !== q[i].from || x.count !== q[i].count || !near(x.box, q[i].box, 1e-3))) return `${a.mat}: its pieces ${JSON.stringify(p[0])} of ${p.length}, now ${JSON.stringify(q[0])} of ${q.length}`; }
  if (!a.set !== !b.set) return `${a.mat}: a set ${!!a.set}, now ${!!b.set}`; if (a.set) { if (a.set.n !== b.set.n) return `${a.mat}: ${a.set.n} of it, now ${b.set.n}`; if (!near(a.set.rec, b.set.rec, 0)) return `${a.mat}: other records`; if (!near([...a.set.box.center, ...a.set.box.half], [...b.set.box.center, ...b.set.box.half], 1e-3)) return `${a.mat}: a set's box ${show([...a.set.box.center, ...a.set.box.half])}, now ${show([...b.set.box.center, ...b.set.box.half])}`; }
  if (a.lit && a.lit.some((x, i) => !b.lit || !near(x, b.lit[i], 0))) return `${a.mat}: other lamps lit`; return '';
}
function beside(A, B, o) {
  const left = B.slice(); for (const a of A) { let best = -1, why = 'nothing like it now'; for (let i = 0; i < left.length; i++) { const b = left[i]; if (a.mesh !== b.mesh || (a.mat[0] === 'i' && a.from !== b.from)) continue; const w = apart(a, b, o); if (!w) { best = i; why = ''; break; } if (best < 0) { best = i; why = w; } } if (why) { const like = left.filter((b) => prog(b.mat) === prog(a.mat)); return best < 0 ? `${a.mat}: no mesh ${a.mesh.slice(0, 30)}..., ${like.length} left on that program: ${like.slice(0, 2).map((b) => b.mesh.slice(0, 30))}` : why; } left.splice(best, 1); }
  return left.length ? `${left.length} more now: ${left.map((b) => b.mat).slice(0, 4)}` : '';
}

// ---- both, over one World
const PAGE = { width: 960, height: 540 }, noisy = new Map(); let R, clock = 0; const jig = (k = 1) => (R() - 0.5) * k, pick = (L) => L[Math.floor(R() * L.length)], flight = (W, T = null) => ({ world: W, traffic: T });
async function both(ids, F, o) {
  noisy.clear(); const N = await pageCore(), O = await pageCore(); idsFrom(N.gfx); const L = []; for (const id of ids) L.push({ id, now: await N.layer(now(id), F, o), was: await O.layer(WAS.get(id), F, o) });
  const each = (f) => L.reduce((s, l) => s + f(l.now), 0); return { N, O, L, frame(cam) { const n = each((l) => l.frame({ camera: cam })); for (const l of L) l.was.frame({ camera: cam }); return n; }, again: (cam) => each((l) => { const n = l.frame({ camera: cam }); if (n) noisy.set(l.def.id, (noisy.get(l.def.id) || 0) + n); return n; }), on(v) { for (const l of L) l.now.ctx.on = l.was.ctx.on = v; }, end() { for (const l of L) { l.now.end(); l.was.end(); } }, apart: (how) => beside(drawn(O), drawn(N), how) };
}
const cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 1e5), look = (x, y, z, tx, ty, tz) => { cam.position.set(x, y, z); cam.lookAt(tx, ty, tz); cam.updateMatrixWorld(); };
// what is changed here, put back after (the World is the worker's)
const KEEP = ['opacity', 'emissiveIntensity', 'roughness', 'metalness', 'side', 'alphaTest', 'depthWrite', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'fog', 'toneMapped', 'visible', 'size'];
function kept(mats, objs) { const M = [...new Set(mats)].map((m) => [m, KEEP.map((k) => m[k]), m.color?.clone(), m.emissive?.clone(), m.map?.offset.clone()]), O = [...new Set(objs)].map((o) => [o, o.visible]), U = ['uLit', 'uProf'].map((k) => [k, BLD_U[k].value.clone()]), n = ['uDay', 'uDark'].map((k) => [k, BLD_U[k].value]);
  return () => { for (const [m, v, c, e, t] of M) { KEEP.forEach((k, i) => { if (v[i] !== undefined) m[k] = v[i]; }); if (c) m.color.copy(c); if (e) m.emissive.copy(e); if (t) m.map.offset.copy(t); } for (const [o, v] of O) o.visible = v; for (const [k, v] of U) BLD_U[k].value.copy(v); for (const [k, v] of n) BLD_U[k].value = v; }; }
const traffic = async (W, presets) => { const T = new Traffic(new Stage(), W, presets); for (let i = 0; i < 80 && !T.vehicles.shapes; i++) await new Promise((r) => setTimeout(r, 25)); if (!T.vehicles.shapes) throw new Error('no car models'); return T; };
const step = (T, dt) => { T.vehicles.update(dt, cam.position); T.vehicles.K.fly(dt, cam.position); T.movers.step(dt, cam.position); T.heli?.nav.update(dt, { land: T.movers.land }); T.pattern?.nav.update(dt, { land: 1 }); };

export async function runCase(c, { presets }) {
  R = mulberry32(11); const real = performance.now, get = document.getElementById; clock = 0; performance.now = () => clock; document.getElementById = (id) => (id === 'c' ? PAGE : get.call(document, id)); try { return await run(c, presets); } finally { performance.now = real; document.getElementById = get; }
}
async function run(c, presets) {
  const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt(c.place), out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: String(why) }), add = (name, bad, why = '') => ok(name, !bad, bad || why);
  W.reset(); if (!W.parked) W.addParked([2, 0, 4, 7].map((i) => parkedStatic(presets[i]))); await trafficModels('low'); await CASES[c.what]({ W, ok, add, presets, c }); idsFrom(null); return out;
}
// refused, or left once all is let go (the World's pictures go a task later: groundKit.js release)
async function gone(P) { await new Promise((r) => setTimeout(r)); P.gfx.flush(); return P.C.bad[0] || P.C.left().join(); }
const CASES = {
  // the airfield, by day and night, from the ground and the air, near and far, its things and their paints changed at random
  async airport({ W, ok, add }) {
    const F = flight(W), B = await both(FIELD, F, { caster: true }), { airportParts } = await import('../../src/gfx/layers/airport.js'), { nameBoard, sockPole } = await import('../../src/gfx/layers/airportArea.js'), P = airportParts(W), objs = [...P.ground, ...P.lights, W.radar, W.beacon, W.sock, sockPole(W), W.airfield.signs, nameBoard(W), W.airportGround.meshes.find((o) => o.name === 'perimeter fence')];
    const std = objs.map((o) => o.material).filter((m) => !m._A && !m.isPointsMaterial && m !== W.beacon.material && m !== sockPole(W).material), pts = P.lights.map((o) => o.material), back = kept([...std, ...pts, W.airportMat, W.radar.material], [...objs, W.group]), C = W.airportLOD.centre, Pk = W.parkedLOD.centre, forms = new Set(), seen = new Map(), whites = new Set(), rows = new Set(); let bad = '', idle = 0, frames = 0, most = 0; const V0 = [DMG.tex.version, FAC_UTEX.version];
    const papi = (k) => { W.papi.visible = W.papi.material.visible = W.group.visible = true; look(W.papiAt.x + 3, W.papiAt.y + 900 * Math.tan((2 + k * 0.04) * Math.PI / 180), W.papiAt.z + 900, W.papiAt.x, W.papiAt.y, W.papiAt.z); };
    const views = [(k) => look(C.x + 120, C.y + 12, C.z + 160 - k, C.x, C.y, C.z), papi, (k) => look(Pk.x + 700 + k * 6, Pk.y + 60, Pk.z, Pk.x, Pk.y, Pk.z), (k) => look(C.x, C.y + 400, C.z + W.airportLOD.dist * (0.9 + k * 0.006), C.x, C.y, C.z), (k) => look(C.x, C.y + 900, C.z - W.airportLOD.dist * (1.2 - k * 0.006), C.x, C.y, C.z)];
    try {
      for (const f of [() => {}, ...Array.from({ length: 5 * 55 }, (_, i) => () => views[Math.floor(i / 55)](i % 55))]) {
        if (!frames) views[0](0); f(); W.t += 0.037; W.gust.set(jig(12), 0, jig(12)); if (frames % 40 < 4) W.gust.copy(W.windBase).negate(); cam.fov = frames % 60 > 50 ? 25 : 60;
        if (frames % 3 === 1) { const m = pick(std); m.color.setRGB(R(), R(), R()); m.emissive?.setRGB(R(), R(), R()); m.emissiveIntensity = R() * 4; if (m.roughness !== undefined) { m.roughness = R(); m.metalness = R(); } }
        if (frames % 7 === 2) { const m = pick(std); [() => { m.side = pick([0, 1, 2]); }, () => { m.depthWrite = !m.depthWrite; }, () => { m.polygonOffset = !m.polygonOffset; }, () => { m.fog = !m.fog; }, () => { m.toneMapped = !m.toneMapped; }, () => { if (m.alphaTest > 0) m.alphaTest = 0.2 + R() * 0.5; }, () => { if (m.map) m.map.offset.set(R(), R()); }][Math.floor(R() * 7)](); }
        if (frames % 5 === 3) { const m = pick(pts); m.opacity = pick([0, R(), 1]); m.visible = R() > 0.2; m.size = 2 + R() * 5; m.color.setRGB(R() * 3, R() * 3, R() * 3); } if (frames % 6 === 4) { pick(objs).visible = R() > 0.5; for (const o of objs) if (R() < 0.3) o.visible = true; }
        if (frames % 8 === 5) { BLD_U.uDark.value = R(); BLD_U.uDay.value = R(); BLD_U.uLit.value.set(R(), R(), R(), R()); BLD_U.uProf.value.x = R(); W.airportMat.emissive.setRGB(R(), R(), R()); } if (frames % 90 === 60) { DMG.data[7] = R(); DMG.tex.needsUpdate = true; } if (frames % 70 === 65) FAC_UTEX.needsUpdate = true; W.group.visible = frames % 50 !== 49; if (frames % 97 === 96) B.on(false); else B.on(true);
        const n = B.frame(cam); most = Math.max(most, frames ? n : 0); const w = B.apart(); if (w) bad ||= `frame ${frames}: ${w}`; if (frames % 4 === 0) idle += B.again(cam); for (const d of drawn(B.N)) { seen.set(d.mat, (seen.get(d.mat) || 0) + 1); if (d.M.verts === 8 && d.mat === 'lamp_pts_low') whites.add(d.from); }
        { const d = drawn(B.N).find((d) => d.mat === 'lamp_pts_low' && d.M.nix === W.rabbit.geometry.attributes.position.count); if (d) rows.add(d.from / d.count); } forms.add(B.L[4].was.ctx.field.forms); frames++;
      }
    } finally { back(); }
    add('every frame, drawn as it was', bad, `${frames} frames, ${[...seen].map(([k, v]) => `${k} ${v}`).join(', ')}`); ok('all of it was seen: every form of the terminal and its planes, every count of the PAPI\'s white, every row of the rabbit, every program', forms.size === 4 && whites.size === 5 && rows.size === ALS.rows && ['inst_std_low', 'inst_std_low_mask', 'lamp_pts_low', 'building_low_ddn', 'vehicle_lean_grime', 'vehicle_lean_skin_r', 'vehicle_lean_glass', 'vehicle_low_blend_l0'].every((k) => seen.has(k)), `${[...forms]}; white from ${[...whites]}; ${rows.size} of ${ALS.rows} rows; ${[...seen.keys()]}`);
    { const far = ['world.radar', 'world.sock'].map((id) => B.L.find((l) => l.id === id)); back(); cam.fov = 60; look(C.x, C.y + 100, C.z + 9000, C.x, C.y, C.z); B.frame(cam); W.t += 1; W.gust.set(9, 0, -9); ok('too far off to see it turn: nothing sent', far.reduce((s, l) => s + l.now.frame({ camera: cam }), 0) === 0); }
    ok('nothing changed, nothing sent; little when something does', idle === 0 && most < 60, `${idle} idle, ${most} records at most`); DMG.tex.version = Math.max(DMG.tex.version, V0[0]); B.end(); add('nothing refused, nothing left', await gone(B.N));
  },
  // the street, the lights, the birds, the boats, the plane and the helicopter, for a while, from by each and from far off
  async about({ W, ok, add, presets, c }) {
    const T = await traffic(W, presets), F = flight(W, T), B = await both(ABOUT, F, { caster: true }), seen = new Map(), v = new THREE.Vector3(); let bad = '', idle = 0, frames = 0, sets = 0, thin = 0; const S = T.vehicles.signals, high = W.high, extra = W.highHideExtra; W.highHideExtra = [T.group, T.vehicles.group]; const mats = [T.vehicles.lamps, ...(S?.parts || []).map((p) => p.material)], back = kept(mats, [T.vehicles.group]);
    const car = () => { const L = T.vehicles.cars; return L.find((q) => q.path) || L[0]; }, by = (p, d, h = 0.4) => look(p.x + d, p.y + d * h, p.z + d * 0.7, p.x, p.y, p.z);
    const views = [(k) => { const q = car(); by(v.set(q.px, q.py || W.heightAt(q.px, q.pz), q.pz), 12 + k * 3); }, (k) => by(T.movers.at[1], 8 + k * k * 0.6), (k) => by(T.movers.at[0], 8 + k * k * 0.6), (k) => { if (T.boats) { const M = T.movers.places(); by(v.fromArray(M, 12), 10 + k * k * 0.12); } }, (k) => { T.flocks[0].left; by(T.flocks[0].c, 20 + k * 5); }, (k) => { const n = S?.K && [...S.nodes.values()][3]; if (n) look(n.x + 20 + k, 40, n.z + 30, n.x, 5, n.z); else look(0, 900, 0, 1, 0, 1); }];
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
  // hidden between flights and taken back; a World's module gone and made again; a picture that comes late, or is drawn again; a new renderer
  async lives({ W, add, ok, presets }) {
    const T = await traffic(W, presets), F = flight(W, T), all = [...FIELD, ...ABOUT], C = W.airportLOD.centre, go = (B, n = 3) => { let w = ''; for (let i = 0; i < n; i++) { step(T, 1 / 30); W.t += 0.03; clock += 33; look(C.x + 90 + i, C.y + 30, C.z + 200, C.x, C.y, C.z); B.frame(cam); w ||= B.apart({ tol: 1e-6, fewer: true }); } return w; };
    let B = await both(all, F, { caster: false }), N = B.N; add('drawn as it was with no shadows of its own', go(B)); const had = N.C.left(), n0 = N.C.shown().length;
    for (const l of B.L) l.now.park(true); const hid = N.C.shown().length, sent = B.L.reduce((s, l) => s + l.now.frame({ camera: cam }), 0); for (const l of B.L) l.now.park(false); const w = go(B), stay = had.map((x) => N.C.left().includes(x)); ok('put by, nothing of it shows and nothing is sent; taken back, it is all there again, none of it made afresh', !hid && !sent && !w && stay.every(Boolean) && n0 > 40, `${hid} shown, ${sent} sent, ${w}, ${stay.filter(Boolean).length} of ${had.length} things still there`);
    const K = WorldK.of(W), was = N.C.left().length, held = [...K.ends]; for (const f of held) f(); N.gfx.flush(); const less = N.C.left().length, again = go(B); ok("the World's module gone, what was drawn from it is gone from the renderer; made again, it is drawn again", held.length === 5 && less < was && !again && N.C.left().length > less + 50, `${held.length} layers of it, ${was} things, ${less}, ${N.C.left().length}: ${again}`);
    const L = B.L.find((l) => l.id === 'world.airportLOD').now.ctx.T, wears = [...L.wears].map((k) => L.paints.pics[k]).filter((t) => t.image?.width > 0 && !t.isDataTexture), t = wears[0]; let re = 0; if (t) { const at = N.C.records; t.needsUpdate = true; go(B, 1); re = N.C.records - at; } add('a picture of a paint drawn again is given again', !t ? 'no picture' : re ? '' : 'nothing sent', re);
    if (t) { const im = t.image; t.image = { width: 0, height: 0 }; L.make(() => L.give(L.paints.pics.indexOf(t))); const waits = L.late.size, dark = go(B, 1); t.image = im; const w = go(B, 1); ok('one that comes late is worn when it comes, a dark one till then', waits === 1 && L.late.size === 0 && dark && !w, `${waits}, then ${L.late.size}; ${dark}; ${w}`); }
    B.end(); add('nothing left, nor refused', await gone(N)); B = await both(all, F, { caster: true }); add('a new renderer: drawn as it was', go(B)); B.end(); T.dispose(); add('nothing left of that either', await gone(B.N));
  },
};
