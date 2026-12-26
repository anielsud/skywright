// The page's side of the small sites built in C++ (kern/sitesBuild.h): the launch complex, the helipads, the stunt park's pad, the marina, and every stored
// model's collision triangles stood in its place. Handed over: what the page holds (stored shapes, the roads' cells, the ground's colour); taken back: copies.
import * as THREE from 'three';
import { Builder } from './buildings.js';
import { CollisionMesh } from './collide.js';
import { putIn, outOf } from './kernMod.js';
import { WorldK, noWorld } from './worldK.js';
import { ALS, LOC_Z } from './airportKit.js';
import { FENCE_PARTS, landsideStyle } from './airportGround.js';

const F = (L) => Float64Array.from(L);
// what's put into the module for one call, given back after it: f(put) with put(typed array) -> where
function lent(E, f) { const held = []; try { return f((A) => { const p = putIn(E, A); held.push(p); return p; }); } finally { for (const p of held) E.hfree(p); } }
// stored shapes (tools/models: pos, nor, uv, col, atl, idx) as the module's table of them
const shapesIn = (put, shapes) => put(Int32Array.from(shapes.flatMap((s) => [put(s.pos), put(s.nor), put(s.uv), put(s.col), put(s.atl), put(s.idx), s.pos.length / 3, s.idx.length])));
// a mesh where the module has it (where its numbers are, how many corners, indices), copied out as a Builder's
function builtAt(E, [pos, nor, uv, col, atl, idx, n, ni]) {
  if (!n) return new Builder().toGeometry(); const B = new Builder(), m = E.memory.buffer; B.n = n; B.ni = ni; B.pos = new Float32Array(m, pos, n * 3); B.nor = new Int8Array(m, nor, n * 3); B.uv = new Float32Array(m, uv, n * 2); B.col = new Uint8Array(m, col, n * 3); B.atl = new Uint8Array(m, atl, n * 4); B.idx = new Uint32Array(m, idx, ni); return B.toGeometry();
}
// what a call made: its mesh (as a Builder's, drawn like any), its lamps and its runs of numbers
function made(E, o) {
  const b = E.memory.buffer, [pos, nor, uv, col, atl, idx, n, ni, lp, lc, nl, nums, nn, coll, nc] = new Uint32Array(b, o >>> 0, 15);
  const mesh = () => builtAt(E, [pos, nor, uv, col, atl, idx, n, ni]);
  return { geometry: mesh, lampPos: outOf(E, Float32Array, lp, nl), lampCol: outOf(E, Float32Array, lc, nl), nums: outOf(E, Float64Array, nums, nn), coll: outOf(E, Float64Array, coll, nc) };
}

// a stored model's collision triangles (20 numbers each, its own frame), standing at O, turned about y (c, s: its cosine and sine)
export function placedMesh(a, O, c, s) {
  const { E } = noWorld(), n = a.length / 20, m = new CollisionMesh(); m.n = n;
  lent(E, (put) => { const p = put(a instanceof Float64Array ? a : F(a)); E.sbStand(p, n, O.x, O.y, O.z, c, s); m.raw = outOf(E, Float64Array, p, a.length); });
  return m;
}

// The launch complex (into L, the World's Launch): { x, z, yaw, cs, sn, lo, g0, top, floorY, solids, shell, lamps }
export function launchPad(world, L, dims, pieces, seed) {
  const { E } = WorldK.of(world), H = world.roadHash, rw = world.runways || [], G = world.gate;
  const d = F([dims.HALF, dims.RAISE, dims.SPILL, dims.SITE, ALS.half, ALS.start, ALS.rows, ALS.step, LOC_Z, G ? 1 : 0, G?.x || 0, G?.z || 0, rw.length, ...rw.flatMap((r) => [r.x, r.len, r.width]), FENCE_PARTS.length, ...FENCE_PARTS.flat(), H.C, H.i0, H.j0, H.nI, H.nJ,
    pieces.length, ...pieces.flatMap(({ at, lamps, solids }) => [...at, lamps.length, ...lamps.flatMap(([x, y, z, c]) => [x, y, z, ...c]), solids.length, ...solids.flat()])]);
  return lent(E, (put) => {
    const r = made(E, E.sbPad(L, put(d), shapesIn(put, pieces.map((p) => p.shape)), put(Int32Array.from(H.start)), put(F(H.d)), seed)), [x, z, yaw, cs, sn, lo, g0, top, floorY] = r.nums, solids = [];
    for (let i = 9; i < r.nums.length; i += 5) { const [lx, lz, rad, y0, y1] = r.nums.subarray(i, i + 5); solids.push({ lx, lz, r: rad, y0, y1 }); }
    return { x, z, yaw, cs, sn, lo, g0, top, floorY, solids, shell: r.geometry(), lamps: [r.lampPos, r.lampCol] };
  });
}
// its slab and trench for a stand (uprightStage's info): { slab, w, tower } (the tower told to L)
export function padSlab(world, L, I, lo, dims) {
  const { E } = WorldK.of(world);
  return lent(E, (put) => {
    const r = made(E, E.sbSlab(L, put(F([I.rIn, I.rOut, I.legR, I.tower.x, I.tower.z, I.tower.w, I.tower.top, I.c.x, I.c.y, dims.RAMP, dims.RAMP_W])), lo)), [w, lx, lz, hw, top] = r.nums;
    return { slab: r.geometry(), w, tower: { lx, lz, hw, top } };
  });
}

// The airport (kern/airport.h): the stored buildings T (placeModels.js) and everything built round them, at the runway's height; RWY { len }, World.runways as they are. It stays in the World's module, `air` { E, p; at: the list of where all of it lies }, where
// what draws it finds it (kern/airside.h: src/gfx/layers/airport.js, airportArea.js, roads.js). What the page asks of it: { air, ground: { fenceSegs, roadPts, gate }, kit: { solids, nSigns } }
const SIGNS = ['hold', 'loc', 'dir', 'dist', 'info'];
export function airport(world, T, RWY) {
  const { E } = WorldK.of(world), W = world, RW = W.runways, panels = (e) => [...e.front, ...(e.back || [])], B = T.nameBoard, L = T.lamps;
  const d = F([W.loc.rwyH, W.waterLevel, RWY.len, W.gate ? 1 : 0, landsideStyle(W), RW.length, ...RW.flatMap((r) => [r.x, r.len, r.width]), ...T.radar.at, ...T.beacon, B.x, B.y, B.z, B.w, B.h, L.p.length / 3, ...L.p, ...L.c]);
  const more = F(T.signs.flatMap((e) => [e.x, e.z, e.yaw, e.base, e.h || 0, e.frame === false ? 1 : 0, e.front.length, e.back?.length || 0, ...panels(e).map(([k]) => SIGNS.indexOf(k))]));
  const says = [...RW.flatMap((r) => [r.name, r.back]), ...T.signs.flatMap((e) => panels(e).map(([, t]) => t)), (W.loc.name || 'Skywright').toUpperCase() + ' AIRPORT'].map((t) => t + '\0').join('');
  return lent(E, (put) => {
    const q = E.apBuild(put(d), put(new TextEncoder().encode(says)), put(more), T.signs.length, shapesIn(put, [T.near, T.far, T.radar.shape])) >>> 0, o = new Uint32Array(E.memory.buffer, q, 49).slice(), list = (q, w) => { const v = outOf(E, Float64Array, o[q], o[q + 1]); return Array.from({ length: v.length / w }, (_, k) => Array.from(v.subarray(k * w, k * w + w))); };
    return { air: { E, p: o[48], at: q }, ground: { fenceSegs: list(40, 4), roadPts: list(44, 2), gate: W.gate }, kit: { solids: list(42, 4).map(([x, z, hx, hz]) => ({ x, z, hx, hz })), nSigns: o[47] } };
  });
}
// the parked planes' far stand-ins, given to the airport: L [{ at, yaw, far: the faces, farLod.js standIn }]
export const parkedFar = ({ E, p }, L) => lent(E, (put) => E.apParked(p, L.length, put(F(L.flatMap(({ at, yaw, far }) => [at.x, at.y, at.z, yaw, far.length, ...far.flatMap(([f, col]) => [col, f.length, ...f.flat()])])))));

// where each helipad stands on its roof: roofs { ux, uz, cx, cz, hl, y }, look { x, z } or none, D the deck's half size -> { cx, cz, back, heading, off }
export function padRoofs(list, net) {
  const { E } = noWorld(), n = list.length; if (!n) return [];
  return lent(E, (put) => {
    const o = put(new Float64Array(n * 5)); E.sbRoofs(put(F(list.flatMap(({ roof: b, look, D }) => [b.ux, b.uz, b.cx, b.cz, b.hl, b.y, look ? 1 : 0, look?.x || 0, look?.z || 0, D]))), n, net, o);
    const r = outOf(E, Float64Array, o, n * 5); return list.map((q, k) => ({ cx: r[k * 5], cz: r[k * 5 + 1], back: r[k * 5 + 2], heading: r[k * 5 + 3], off: r[k * 5 + 4] }));
  });
}
// runs of points or directions stood on their roofs, all in one call: [{ a (x, y, z ...), turn (directions), pad { ux, uz, cx, cz, roofY } }] -> Float32Array each
export function turned(runs) {
  const { E } = noWorld(), n = runs.reduce((q, r) => q + r.a.length, 0);
  return lent(E, (put) => {
    const a = new Float64Array(n); let o = 0; for (const r of runs) { a.set(r.a, o); o += r.a.length; }
    const out = put(new Float32Array(n)); E.sbTurned(put(a), put(F(runs.flatMap(({ a: v, turn, pad: p }) => [v.length / 3, turn ? 1 : 0, p.ux, p.uz, p.cx, p.roofY, p.cz]))), runs.length, out);
    const all = outOf(E, Float32Array, out, n); o = 0; return runs.map((r) => all.subarray(o, (o += r.a.length)));
  });
}

// the stunt park's pad (kern/sitesBuild.h sbStuntPad): P its half sizes, XS, RT, dirt, dirtD (THREE.Color), real: the ground's colour at each grid point, linear, or null
export function stuntPad(seed, [PX, PZ], XS, RT, dirt, dirtD, real) {
  const { E } = noWorld();
  return lent(E, (put) => {
    const o = E.sbStuntPad(seed, put(F([PX, PZ, XS, RT, dirt.r, dirt.g, dirt.b, dirtD.r, dirtD.g, dirtD.b])), real ? put(real) : 0) >>> 0, [pos, color, uv, idx, n, ni] = new Uint32Array(E.memory.buffer, o, 6);
    const g = new THREE.BufferGeometry(), nrm = new Float32Array(n * 3); for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
    g.setAttribute('position', new THREE.BufferAttribute(outOf(E, Float32Array, pos, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.BufferAttribute(outOf(E, Float32Array, color, n * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(outOf(E, Float32Array, uv, n * 2), 2)); g.setIndex(Array.from(outOf(E, Uint32Array, idx, ni)));
    return g;
  });
}

// the marina (sbMarina): its shell, what drives onto it, its house's floor, moorings, and where its boats lie ({ pick: 0..1 of the small ones, -1 the big; x, y: the water; z, yaw })
export function marinaBuild(world, m, M) {
  const { E } = WorldK.of(world), h = M.house, S = h.solid, slips = M.slips || [], tie = M.tie;
  const d = F([m.x, m.z, m.wl, m.yaw, m.cs, m.sn, m.river ? 1 : 0, m.seed, M.pier?.z || 0, M.pier?.y || 0, M.pier?.len || 0, M.dock?.z || 0, M.dock?.y || 0, M.rampFoot || 0, h.at[0], h.at[1], h.w, h.d,
    slips.length, ...slips.flatMap((s) => [s.lx, s.lz, s.yaw]), tie ? 1 : 0, tie?.lx || 0, tie?.lz || 0, tie?.yaw || 0]);
  return lent(E, (put) => {
    const r = made(E, E.sbMarina(put(d), shapesIn(put, [M.shape, h.shape, M.mooring || M.shape]))), N = r.nums; let q = 0;
    const base = N[q++], moorings = [], boats = [];
    for (let n = N[q++]; n--; q += 3) moorings.push({ lx: N[q], lz: N[q + 1], yaw: N[q + 2] });
    for (let n = N[q++]; n--; q += 5) boats.push({ pick: N[q], x: N[q + 1], y: N[q + 2], z: N[q + 3], yaw: N[q + 4] });
    return { shell: r.geometry(), ramps: r.coll, house: { ...S, y0: S.y0 + base, y1: S.y1 + base }, moorings, boats };
  });
}
