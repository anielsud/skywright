// Node suite: the new ground's squares as they are drawn (kern/sheets.h): those far off joined, SIDE x SIDE to a mesh, and their water (kern/waters.h). A camera goes over a made-up city whose
// squares come late and in any order, turns round, climbs and comes down; every frame, what the renderer has been told is put together again as it draws it (gfx/core/drawbox.inl cullRuns), and each
// square that is shown must be there, near or far as it is shown, every triangle once; nothing else but the banks round the edge. No times: the steps are counted, the chances drawn from a seed.
//   flown      all that is told of a frame is in view, and only half of it; the renderer lost on the way; how many draws it comes to, and that far squares keep no mesh of their own
//   water      the same of the water, through the page's own layer
//   country    a place that is no city: stored squares and ones made of bare ground (tools/test/bare.js), one over 655 m high, joined: every triangle where its square has it, the banks with their
//              third row; and the water over its ground, joined: as much of it as lies under the sea, each piece with its depth and its share of the open sea's
import * as THREE from 'three';
import { TapeCore } from './tapecore.js';
import { Pen } from '../../src/gfx/pen.js';
import { mulberry32 } from '../../src/noise.js';
import { noWorld } from '../../src/worldK.js';
import { putIn } from '../../src/kernMod.js';
import { files, sheet, up, both, bits, sg, cat } from './squares.js';
import { told as recipeOf, read } from './bare.js';
export const nodeSuite = { files: ['kern/sheets.h', 'kern/waters.h', 'kern/squares.h', 'kern/squareStream.h', 'kern/pen.h', 'kern/setup.h', 'kern/bare.h', 'tools/test/squares.js', 'tools/test/bare.js', 'tools/test/tapecore.js', 'src/gfx/layers/water.js'], headless: true };
export const cases = () => [{ id: 'flown', cost: 4 }, { id: 'water', cost: 4 }, { id: 'country', cost: 3 }];

const [G, ROAD, SIDE, WATER] = [0, 1, 4, 14], A0 = -13, C0 = -6, NA = 30, NC = 13, S = 400, NAMES = ['squares_low', 'squares_strip'];
const no = (a, c) => (c - C0) * NA + a - A0, key = (T) => T.sort().join('|');
// a square's triangles, by hand: far, level ground in a few pieces with a road, in some a river; near, the same a metre higher with a wall. One is all water, some have no near file
function made(a, c) {
  const k = no(a, c), h = 10 + (k % 7), n = 1 + (k % 5), wet = k % 3 === 0, all = k === 200; const M = (y, wall) => { const F = sheet(0); if (all) return F.quad(WATER, ...up(0, 400, 0, 400, () => y)).T(); const w = 340 / n; for (let i = 0; i < n; i++) F.quad(i & 1 ? ROAD : G, ...up(i * w, (i + 1) * w, 0, 400, () => y)); F.quad(wet ? WATER : G, ...up(340, 400, 0, 400, () => y)); if (wall) F.quad(SIDE, [100, y, 150], [100, y + 3, 150], [120, y + 3, 150], [120, y, 150]); return F.T(); };
  return { far: M(h), near: M(h + 1, true), id: 1000 + k, lines: all ? new Uint8Array(0) : cat([bits([0, 10]), bits([1000, 4000].map(sg)), bits([(h + 1) * 100, 0].map(sg)), bits([10500, 0].map(sg))]) };
}
const told = (T, a, c, water) => T.filter((t) => (t[0] === WATER) === water).map((t) => key(t.slice(1).map((p) => `${p[0] + a * S * 100},${p[1]},${p[2] + c * S * 100}`)));
async function city(E) {
  const { openSquare } = await import('../../src/jobsK.js'), L = new Map(); for (let c = C0; c < C0 + NC; c++) for (let a = A0; a < A0 + NA; a++) { if ((a === 4 && c === 2) || (a === -9 && c < -3)) continue; /* (none there) */ const T = made(a, c), b = both(openSquare, files(T), a, c); L.set(`${a} ${c}`, { a, c, ...b, T: { near: told(T.near, a, c, false), far: told(T.far, a, c, false) }, W: { near: told(T.near, a, c, true), far: told(T.far, a, c, true) }, lost: no(a, c) % 23 === 5 }); }
  const is = new Uint8Array(NA * NC); for (const q of L.values()) is[no(q.a, q.c)] = 1; const p = putIn(E, is); E.squareIndex(A0, C0, NA, NC, p); E.hfree(p); E.squareReach(700, 950, 1250, 3000, 3300, 0); return L;
}
// the camera's way, a step at a time: along it, back, up where nothing is near, down again. Each square asked for comes some steps later, in any order. each(step, camera): after each step
function* way(E, L, seed = 3) {
  const R = mulberry32(seed), on = []; let t = 0, x = -3000, y = 60, z = 100; const legs = [[40, 0, 0, 0], [130, 45, 0, 4], [25, 0, 0, 0], [60, -70, 0, -9], [30, 0, 110, 0], [15, 0, 0, 0], [30, 0, -110, 0], [60, 30, 0, 12], [130, 0, 0, 0]];
  const put = (q, far) => { const b = far ? q.f : q.n, p = E.halloc(b.length) >>> 0; new Uint8Array(E.memory.buffer, p, b.length).set(b); E.squarePut(p); };
  for (const [n, dx, dy, dz] of legs) for (let k = 0; k < n; k++) {
    x += dx; y += dy; z += dz; t += 33; E.squareLook(x, y, z, t);
    for (let i = 0; i < 6 && on.length < 14 && E.squareNext(); i++) { const [a, c, far] = new Int32Array(E.memory.buffer, E.answer() >>> 0, 3); on.push({ q: L.get(`${a} ${c}`), a, c, far, at: 1 + Math.floor(R() * 9) }); }
    for (let i = on.length - 1; i >= 0; i--) { const o = on[i]; if (--o.at > 0) continue; if (!o.far && !(E.squareState(o.a, o.c) & 2)) { if (on.some((p) => p.far && p.a === o.a && p.c === o.c)) continue; E.squareCame(o.a, o.c, 0, 0); on.splice(i, 1); continue; } on.splice(i, 1); const lost = !o.far && o.q.lost; E.squareCame(o.a, o.c, o.far, lost ? 1 : 0); if (!lost) put(o.q, o.far); }
    E.squareLook(x, y, z, t); yield { t, x, y, z, over: k };
  }
}
// what of a drawable is drawn, as runs of its corners: all of it, or its pieces in view, those that follow each other, or have a few out of view between, as one
function runs(C, d, seen) {
  const M = C.mesh.get(d.mesh), end = d.count === 0xffffffff ? M.nix : d.from + d.count; if (!d.parts?.list.length) return [[d.from, end]]; const L = []; for (const p of [...d.parts.list].sort((a, b) => a.from - b.from)) { if (!seen(p.box)) continue; const a = Math.max(p.from, d.from), e = Math.min(p.from + p.count, end); if (e <= a) continue; const was = L.at(-1); if (was && a >= was[1] && a - was[1] <= d.parts.gap * 3) was[1] = e; else L.push([a, e]); } return L;
}
// a mesh's corners in the world, whole cm
function cornersOf(C, d) { const M = C.mesh.get(d.mesh); if (M.cm?.m === d.m) return M.cm.P; const A = M.attrs.find((a) => a.slot === 0), F = A.type >> 2 === 0 ? new Float32Array(M.bufs[A.buf]) : new Uint16Array(M.bufs[A.buf], 0, (M.bufs[A.buf].byteLength >> 1)), w = A.stride / F.BYTES_PER_ELEMENT, P = Array.from({ length: M.verts }, (_, i) => [0, 1, 2].map((k) => Math.round((d.m[k * 5] * F[i * w + k] + d.m[12 + k]) * 100)).join()); M.cm = { m: d.m, P }; return P; }
function drawn(C, name, seen = () => true) { const got = new Map(); let draws = 0; for (const d of C.shown()) { if (!name(d)) continue; const P = cornersOf(C, d), I = C.mesh.get(d.mesh).ix; for (const [a, e] of runs(C, d, seen)) { draws++; for (let i = a; i < e; i += 3) { const k = key([P[I[i]], P[I[i + 1]], P[I[i + 2]]]); got.set(k, (got.get(k) || 0) + 1); } } } return { got, draws }; }

// 8 x 8 squares from (0, 0) on: every third is a stored one (level, a road on it, 10 m under or over the sea), the others hills made here; one is a cliff. Where the hills are low the sea is over them
async function country(E, out) {
  const ok = (name, good, why = '') => out.push({ name: `country: ${name}`, ok: !!good, why: good ? '' : String(why) }), { openSquare } = await import('../../src/jobsK.js'), N = 8, f = (x, z) => (x > 800 && x < 1200 && z > 400 && z < 800 ? 2.2 * (x - 800) : 12 * Math.sin(x / 150) + 9 * Math.cos(z / 190)), stored = (a, c) => (a + c * N) % 3 === 0, made = (a, c) => (a < 0 || c < 0 || a >= N || c >= N ? undefined : !stored(a, c)), L = [];
  for (let c = 0; c < N; c++) for (let a = 0; a < N; a++) {
    let b; if (stored(a, c)) { const F = sheet(0), y = a & 1 ? 10 : -10; F.quad(ROAD, ...up(0, 100, 0, 400, () => y)).quad(G, ...up(100, 400, 0, 400, () => y)); const Z = files({ far: F.T(), near: F.T(), id: 5000 + a + c * N }); for (const z of [Z.f, Z.n]) new DataView(z.buffer, z.byteOffset).setUint32(12, 2, true); b = both(openSquare, Z, a, c, 2).f; } else b = openSquare(recipeOf(f, a, c, made), a, c, 1, 2);
    const B = read(b), P = (i) => [B.x(i) + a * S * 100, B.y(i), B.z(i) + c * S * 100], T = []; let wet = 0; for (let q = 0; q < B.nt * 3; q += 3) { const t = [0, 1, 2].map((k) => P(B.I[q + k])); T.push(key(t.map((p) => p.join()))); if (B.N[B.I[q] * 4 + 3] === G) wet += under(t); } /* (no road is under the sea: nothing is drawn over one) */ L.push({ a, c, b, T, wet, up: B.up }); }
  const is = new Uint8Array(N * N).map((_, k) => (stored(k % N, Math.floor(k / N)) ? 17 : 49)), p = putIn(E, is); E.squareIndex(0, 0, N, N, p); E.hfree(p); E.squareReach(1, 2, 3, 9000, 9500, 0); for (const q of L) { const at = E.halloc(q.b.length) >>> 0; new Uint8Array(E.memory.buffer, at, q.b.length).set(q.b); E.squarePut(at); } E.squareLook(1600, 5000, 1600, 1); ok('one is told in steps of 2 cm', L.filter((q) => q.up === 2).length === 1, L.map((q) => q.up)); return { L, ok, N };
}
// how much of a triangle lies under 0 (m2, seen from above)
function under(t) { const o = []; for (let i = 0; i < 3; i++) { const p = t[i], q = t[(i + 1) % 3]; if (p[1] < 0) o.push([p[0], p[2]]); if (p[1] < 0 !== q[1] < 0) { const k = p[1] / (p[1] - q[1]); o.push([p[0] + (q[0] - p[0]) * k, p[2] + (q[2] - p[2]) * k]); } } return areaOf(o); }
function areaOf(o) { let s = 0; for (let i = 0; i < o.length; i++) { const p = o[i], q = o[(i + 1) % o.length]; s += p[0] * q[1] - p[1] * q[0]; } return Math.abs(s) / 2e4; }
const landed = (E) => {
  const p = E.shNew() >>> 0, C = new TapeCore(), pen = new Pen(C.ctx(undefined, true), E, p); E.penFresh(1); pen.mats(TapeCore.mats(['squares_land', 'squares_land_open', 'squares_strip']));
  const at = E.shFeed(p) >>> 0, F = new Float32Array(E.memory.buffer, at, 128), u = new Uint32Array(E.memory.buffer, at + 288, 20); F.set([-1000, -1000, 1 / 9000, 0], 16); F.set([1200, 1e-3, 490, 1 / 150], 64); F[69] = 1; for (let k = 0; k < 10; k++) u[k * 2] = C.give('tex', 1e6 + k);
  return { p, C, pen };
};
async function countryCase(E, out) {
  const world = (await (await import('./node/world.mjs')).worldAt('islands')).world, { L, ok, N } = await country(E, out), { p, C, pen } = landed(E);
  for (let k = 0; k < 400; k++) { const r = E.shRim(p); if (r) { const R = new Float32Array(E.memory.buffer, E.shRimAt(p) >>> 0, r * 6); for (let i = 0; i < r; i++) { R[i * 6 + 3] = R[i * 6 + 2] - 2; R[i * 6 + 5] = R[i * 6 + 2] + 1; } } E.shFrame(p, 1); pen.send(); }
  const { got } = drawn(C, (d) => d.name.startsWith('squares_land')), want = new Set(L.flatMap((q) => q.T)), all = L.flatMap((q) => q.T), lost = all.filter((k) => got.get(k) !== 1), more = [...got.keys()].filter((k) => !want.has(k)); ok('joined, all of them', E.shJoints(p, 2) === N * N && E.shJoints(p, 1) === 4, [E.shJoints(p, 2), E.shJoints(p, 1)]); ok('every triangle where its square has it, once', all.length > 3000 && !lost.length, `${lost.length} of ${all.length}: ${lost.slice(0, 2).join('; ')}`);
  { const Q = more.map((k) => k.split('|').map((v) => v.split(',').map(Number))), E_ = N * S * 100, out_ = Q.filter((t) => t.some((v) => v[0] < 0 || v[2] < 0 || v[0] > E_ || v[2] > E_)), flat = out_.reduce((s, t) => s + areaOf(t.map((v) => [v[0], v[2]])), 0); ok('nothing else but the banks, seen from both sides', more.every((k) => got.get(k) === 2), more.length); ok('their third row 4 m out, all round', Math.abs(flat - N * S * 4 * 4) < 40 && out_.every((t) => t.every((v) => Math.min(...[v[0], v[2]].map((e) => Math.min(e + 400, E_ + 400 - e))) >= -0.6)), flat); }
  { /* (open land has a program of its own, squares_low.mat SQ_OPEN, which can draw nothing else: all of it goes there, and nothing that isn't) */
    const kinds = (name) => { const n = [0, 0]; for (const d of C.shown()) { if (d.name !== name) continue; const M = C.mesh.get(d.mesh), A = M.attrs.find((q) => q.slot !== 0), K = new Int8Array(M.bufs[A.buf]); for (const [a, e] of runs(C, d, () => true)) for (let i = a; i < e; i++) n[K[M.ix[i] * A.stride + 3] === G ? 0 : 1]++; } return n; }, open = kinds('squares_land_open'), hard = kinds('squares_land');
    ok('open land by its own program, all else by the other', open[0] > 3000 && !open[1] && hard[1] > 50 && !hard[0], [open, hard]); }
  ok('nothing the renderer would refuse', !C.bad.length, C.bad.slice(0, 4).join('; ')); pen.drop(); E.shFree(p);
  const { pageCore } = await import('./node/pagecore.mjs'), { layerDefs } = await import('../../src/gfx/layers.js'); await import('../../src/gfx/layers/water.js'); const had = world.squares, pg = await pageCore(); world.squares = { on: true };
  try {
    const Y = await pg.layer(layerDefs().find((d) => d.id === 'world.water'), { world }), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 1e5), own = new Set(pg.C.mesh.keys()); cam.position.set(1600, 5000, 1600); cam.updateMatrixWorld(); for (let n = 1; n < 4; n++) Y.frame({ camera: cam, n, globals: {}, draw: true });
    let area = 0, draws = 0, odd = 0; const share = [2, -1]; for (const d of pg.C.shown()) { if (own.has(d.mesh) || !d.name.startsWith('water_low')) continue; draws++; const M = pg.C.mesh.get(d.mesh), P = cornersOf(pg.C, d).map((k) => k.split(',').map(Number)), I = M.ix, A = M.attrs.find((q) => q.slot !== 0), D = new Float32Array(M.bufs[A.buf]), w = A.stride / 4; if (w !== 2) odd++; for (let i = 0; i < I.length; i += 3) area += areaOf([0, 1, 2].map((q) => [P[I[i + q]][0], P[I[i + q]][2]])); for (let v = 0; v < P.length; v++) { if (!(D[v * w] >= 0) || P[v][1] !== 0) odd++; share[0] = Math.min(share[0], D[v * w + 1]); share[1] = Math.max(share[1], D[v * w + 1]); } }
    const wet = L.reduce((s, q) => s + q.wet, 0); ok('the water over what of its ground is under the sea', wet > 1e5 && Math.abs(area - wet) < wet * 1e-3, [area, wet]); ok('a piece for each 4 x 4', draws === 4, draws); ok('each corner on the sea, with its depth', !odd, odd); ok('the open sea\'s share: all at the edge, none further in', share[0] === 0 && share[1] === 1, share); ok('nothing the renderer would refuse there', !pg.C.bad.length, pg.C.bad.slice(0, 4).join('; ')); Y.end();
  } finally { world.squares = had; }
  { /* (those far off let go of: the old ground is drawn there again, and a bank stands where what is left ends) */
    const { p, C, pen } = landed(E); E.squareReach(1, 2, 3, 700, 800, 0); E.squareLook(200, 50, 200, 2); const on = new Set(L.filter((q) => E.squareState(q.a, q.c) & 12).map((q) => `${q.a} ${q.c}`)), ends = [...on].flatMap((k) => { const [a, c] = k.split(' ').map(Number); return [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([i, j]) => !on.has(`${a + i} ${c + j}`)); }).length, inner = [...on].filter((k) => k.split(' ').every((v) => +v < N - 1)).length;
    for (let k = 0; k < 200; k++) { const r = E.shRim(p); if (r) { const R = new Float32Array(E.memory.buffer, E.shRimAt(p) >>> 0, r * 6); for (let i = 0; i < r; i++) { R[i * 6 + 3] = R[i * 6 + 2] + 900; R[i * 6 + 5] = R[i * 6 + 2] + 900; } } E.shFrame(p, 1); pen.send(); }
    const { got } = drawn(C, (d) => d.name.startsWith('squares_land')); let flat = 0; const top = (o) => Math.max(...o.map((k) => Math.max(...k.split('|').map((v) => +v.split(',')[1])))), above = top([...got.keys()].filter((k) => !want.has(k))) - top([...want.keys()]); for (const [k, m] of got) if (!want.has(k) && m === 2) flat += areaOf(k.split('|').map((v) => { const q = v.split(',').map(Number); return [q[0], q[2]]; }));
    ok('and all round what is left when the others are out of sight', on.size > 3 && on.size < N * N / 2 && inner > 3 && Math.abs(flat - ends * S * 4) < 40, [on.size, ends, flat]); ok('up to an old ground hundreds of metres off, as at a cliff', above > 3e4, above); ok('nothing the renderer would refuse of that', !C.bad.length, C.bad.slice(0, 4).join('; ')); pen.drop(); E.shFree(p);
  }
}

export async function runCase(c) {
  if (c.id === 'country') { const E = noWorld().E, out = []; try { await countryCase(E, out); } finally { E.squareForget(); } return out; }
  const E = noWorld().E, out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: good ? '' : String(why) }), world = c.id === 'water' ? (await (await import('./node/world.mjs')).worldAt('canyon')).world : null, L = await city(E) /* (after the World: its making lets go of the squares there were) */, mine = [...L.values()], part = c.id === 'water' ? 'W' : 'T';
  const lv = (q) => { const s = E.squareState(q.a, q.c); return s < 0 ? null : s & 8 ? 'near' : s & 4 ? 'far' : null; }, all = new Set(mine.flatMap((q) => [...q[part].near, ...q[part].far])), missing = [], twice = [], odd = [];
  const check = (n, C, name, side) => { // (side: only what is on that side of the camera is in view)
    const seen = side ? (b) => b[3] > side : () => true, { got, draws } = drawn(C, name, seen); let bank = 0, wide = 0; for (const q of mine) { const l = lv(q); if (!l || (side && !((q.a + 1) * S > side))) continue; for (const k of q[part][l]) if (!got.get(k)) missing.push(`${n}: ${q.a} ${q.c} ${l}`); }
    const want = new Set(mine.flatMap((q) => (lv(q) ? q[part][lv(q)] : []))); for (const [k, m] of got) { if (m > 1 && all.has(k)) twice.push(`${n}: ${k}`); if (!want.has(k)) { if (all.has(k)) odd.push(`${n}: ${k}`); else { bank++; if (m !== 2) twice.push(`${n}: a bank's ${k}`); /* (seen from both sides) */ const P = k.split('|').map((p) => p.split(',')); wide += Math.max(...[0, 2].map((e) => Math.max(...P.map((p) => +p[e])) - Math.min(...P.map((p) => +p[e])))); } } } return { draws, bank, wide };
  };
  try {
    if (c.id === 'flown') {
      const p = E.shNew() >>> 0; let C, pen; const begin = () => { E.penFresh(1); C = new TapeCore(); pen = new Pen(C.ctx(undefined, true), E, p); pen.mats(TapeCore.mats(NAMES)); const at = E.shFeed(p) >>> 0, f = new Float32Array(E.memory.buffer, at, 72), u = new Uint32Array(E.memory.buffer, at + 288, 20); f.set([-1000, -1000, 1 / 4000, 0], 16); f.set([1200, 1e-3, 490, 1 / 150], 64); for (const k of [0, 1, 2, 3, 8]) u[k * 2] = C.give('tex', 1e6 + k); /* (the last: what wear left, which a city's ground waits for) */ };
      begin(); const ground = (d) => d.name === 'squares_low', joints = (k) => E.shJoints(p, k); let n = 0, told_ = 0, most = 0, alone = 0, laid = 0, burst = 0, strips = [], rows = 0;
      for (const s of way(E, L)) {
        n++; if (n === 330) begin(); /* (the renderer lost, another made) */ { const r = E.shRim(p), at = E.shRimAt(p) >>> 0; if (r) { const f = new Float32Array(E.memory.buffer, at, r * 6); for (let k = 0; k < r; k++) f[k * 6 + 3] = f[k * 6 + 2] - 2; } }
        E.shFrame(p, 1); pen.send(); const now = joints(0); burst = Math.max(burst, now - laid); laid = now; const a = check(n, C, ground, 0), b = check(n, C, ground, s.x); const shown = mine.filter((q) => lv(q)).length, near = mine.filter((q) => lv(q) === 'near'); told_ = Math.max(told_, shown);
        const lines = C.shown().filter((d) => d.name === 'squares_strip').length; if (lines !== near.filter((q) => no(q.a, q.c) !== 200).length) strips.push(`${n}: ${lines} of ${near.length}`);
        const own = joints(5), nearIn = mine.filter((q) => E.squareState(q.a, q.c) & 1).length; if (own > nearIn + joints(3)) alone++; most = Math.max(most, own); rows = b.draws; s.draws = a.draws; Object.assign(way, { last: { ...s, shown, near: near.length, own, bank: joints(4), draws: a.draws, wide: a.wide / 200 } });
      }
      const e = way.last; for (let k = 0; k < 300; k++) { E.shFrame(p, 1); pen.send(); } /* (a square alone waits longest: kern/sheets.h WORTH) */ e.draws = check('at rest', C, ground, 0).draws; ok('every square shown is drawn, in every frame', !missing.length, `${missing.length}: ${missing.slice(0, 4).join('; ')}`); ok('none twice', !twice.length, `${twice.length}: ${twice.slice(0, 3).join('; ')}`); ok('none that is not shown', !odd.length, `${odd.length}: ${odd.slice(0, 3).join('; ')}`); ok('the kerbs and lines of the near ones, and only those', !strips.length, strips.slice(0, 4).join('; '));
      ok('many were', told_ > 100 && n > 500, [told_, n]); ok('one joint a frame at most', burst === 1, burst); const of = new Map(); for (const q of mine) if (lv(q) === 'far') { const k = `${Math.floor(q.a / 4)} ${Math.floor(q.c / 4)}`; of.set(k, (of.get(k) || 0) + 1); } const lone = [...of.values()].filter((n) => n === 1).length; ok('at rest, no far square is on its own but one that has no other to join', joints(3) <= lone && lone < 6 && e.own <= e.near + 60 && joints(2) >= e.shown - e.near - 1 - lone, [lone, joints(3), e.own, joints(2), e.shown, e.near]); ok('a far square that is joined keeps no mesh', !alone, alone);
      { const edges = mine.filter((q) => lv(q)).flatMap((q) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, c]) => !L.has(`${q.a + a} ${q.c + c}`))).length; ok('a bank all along the edge, once', edges > 20 && Math.abs(e.wide - edges * S) < 1, `${e.wide} m, not ${edges * S}`); } ok('few draws', e.draws < e.near * 2 + (e.shown - e.near) / 3, JSON.stringify(e)); const L0 = joints(0); for (let k = 0; k < 200; k++) { E.shFrame(p, 1); pen.send(); } ok('and nothing is laid again', joints(0) === L0, joints(0) - L0); const w = C.records; E.shFrame(p, 1); pen.send(); ok('nor anything told', C.records === w, C.records - w);
      E.shFrame(p, 0); pen.send(); ok('hidden: nothing drawn', !C.shown().length, C.shown().length); E.shFrame(p, 1); pen.send(); check('shown again', C, ground, 0); ok('shown again, as it was', !missing.length && !twice.length && !odd.length, [missing[0], twice[0], odd[0]]);
      E.squareForget(); E.shFrame(p, 1); pen.send(); ok('the squares gone: nothing drawn, no mesh left', !C.shown().length && !C.mesh.size, [C.shown().length, C.mesh.size]); ok('nothing the renderer would refuse', !C.bad.length, C.bad.slice(0, 4).join('; ')); pen.drop(); ok('all let go of', !C.left().length, C.left().slice(0, 4)); E.shFree(p);
    } else {
      const { pageCore } = await import('./node/pagecore.mjs'), { layerDefs } = await import('../../src/gfx/layers.js'); await import('../../src/gfx/layers/water.js'); const had = world.squares, pg = await pageCore(); world.squares = { on: true };
      try {
        const Y = await pg.layer(layerDefs().find((d) => d.id === 'world.water'), { world }), cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 1e5), own = new Set(pg.C.mesh.keys()), ours = (d) => !own.has(d.mesh); let n = 0, most = 0, wet = 0, draws = 0;
        for (const s of way(E, L)) { n++; cam.position.set(s.x, s.y, s.z); cam.updateMatrixWorld(); Y.frame({ camera: cam, n, globals: {}, draw: true }); draws = check(n, pg.C, ours, 0).draws; const w = mine.filter((q) => lv(q) && q.W.far.length).length; if (w > wet) { wet = w; most = draws; } }
        ok('the water of every square shown, in every frame', !missing.length, `${missing.length}: ${missing.slice(0, 4).join('; ')}`); ok('none twice', !twice.length, twice.slice(0, 3).join('; ')); ok('none that is not shown', !odd.length, odd.slice(0, 3).join('; ')); ok('joined', wet > 30 && most < wet / 2, [wet, most]); ok('nothing the renderer would refuse', !pg.C.bad.length, pg.C.bad.slice(0, 4).join('; ')); Y.end();
      } finally { world.squares = had; }
    }
  } finally { E.squareForget(); } return out;
}
