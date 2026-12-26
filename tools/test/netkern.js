// Node suite: the road network's compiled code at a World's load (kern/net.cpp, src/netK.js) against the JavaScript it stands in for, bit for bit,
// over each place's baked network and baked layout:
//  - the network opened: its columns; which roads the baked layout has whole
//  - the junctions' shapes: those the layout leaves, and every one
//  - the coarse and the fine height grid with the roads in, a city's open ground, the surface physics stands on
//  - the points by cell, the traffic's lanes, the signals
//  - a place's height grids decoded and their flat sea carved (src/realworld.js)
// The JavaScript stays in the game's own files: it is what runs without WebAssembly (kernMod.js KMOD), what the network's and the layout's bakes run,
// and the reference here.
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { KMOD } from '../../src/kernMod.js';
import { openNet, roadsNear, roadCells } from '../../src/netCols.js';
import { junctionShapes } from '../../src/junctions.js';
import { flattenGrid, flattenHi, cityGround, roadSurface, inLayout } from '../../src/roads.js';
import { heightGrid } from '../../src/fieldK.js';
import { padsHeight } from '../../src/stuntPark.js';
import { roadLanes, lanesIn, lanesOnly } from '../../src/roadLanes.js';
import { signalsOf } from '../../src/signals.js';
import { noWorld } from '../../src/worldK.js';
import { placeHeights } from '../../src/netK.js';
import { decodeSetbacks } from '../../src/layout/setbacks.js';
import { openSetbacks, tapeOf } from '../../src/setbackTapes.js';
import { carveFlatSea } from '../../src/realworld.js';
export const nodeSuite = { files: ['kern/net.cpp', 'kern/net.h', 'kern/netJunc.h', 'kern/netGrid.h', 'vendor/kern/net.js', 'src/netK.js', 'src/netCols.js', 'src/roads.js', 'src/junctions.js', 'src/roadgrade.js', 'src/roadLanes.js', 'src/signals.js', 'src/realworld.js', 'tools/test/netkern.js'] };
export const cases = () => ['islands', 'canyon', 'lauterbrunnen', 'nyc'].map((loc) => ({ id: loc, loc, world: loc, cost: loc === 'nyc' ? 20 : 4 }));

// where two values differ first ('' nowhere): numbers by their bits, objects key by key, in order
const bits = (A) => Buffer.from(A.buffer, A.byteOffset, A.byteLength), one = (v) => (Object.is(v, -0) ? '-0' : String(v));
export function differ(a, b, at = '') {
  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) { if (a.constructor !== b.constructor || a.length !== b.length) return `${at}: ${a.constructor.name} ${a.length}, not ${b.constructor.name} ${b.length}`; if (!Buffer.compare(bits(a), bits(b))) return ''; let n = 0, k = -1; for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i]) && !n++) k = i; return `${at}: ${n} of ${a.length}, at ${k} ${a[k]} not ${b[k]}`; }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return Object.is(a, b) ? '' : `${at}: ${one(a)} not ${one(b)}`;
  if (a instanceof Map || a instanceof Set) return a.constructor === b.constructor ? differ([...a], [...b], at) : `${at}: another kind`;
  const ka = Object.keys(a), kb = Object.keys(b); if (Array.isArray(a) !== Array.isArray(b) || ka.length !== kb.length || (!Array.isArray(a) && ka.join() !== kb.join())) return `${at}: ${ka.length} (${ka.slice(0, 20)}), not ${kb.length} (${kb.slice(0, 20)})`;
  for (const k of ka) { const d = differ(a[k], b[k], `${at}.${k}`); if (d) return d; } return '';
}
const js = (fn) => { KMOD.on = false; try { return fn(); } finally { KMOD.on = true; } };

export async function runCase(c) {
  const out = [], { worldAt } = await import('./node/world.mjs'), { world: w } = await worldAt(c.loc), city = !!w.loc.city, dir = new URL(`../../assets/real/${c.loc}/`, import.meta.url), file = (f) => new Uint8Array(gunzipSync(readFileSync(new URL(f, dir))));
  const check = (name, fa, fb) => { let t = performance.now(); const a = js(fa), ta = performance.now() - t; t = performance.now(); const b = fb(), d = differ(b, a), tb = performance.now() - t; out.push({ name: `${c.loc}: ${name}`, ok: !d, why: d || `the same (${ta.toFixed(0)} ms in JavaScript, ${tb.toFixed(0)} compiled and compared)` }); return [a, b]; };
  const u8 = file('net.bin.gz'), strip = ({ K, lay, props, ...C }) => Object.fromEntries(Object.entries(C).filter(([k]) => k !== 'pi' && k !== 'bb').sort(([p], [q]) => (p < q ? -1 : 1)));
  let A, B; check('the columns', () => strip((A = openNet(u8)).cols), () => strip((B = openNet(u8)).cols)); const K = B.cols.K; if (!K) return [...out, { name: `${c.loc}: compiled code`, ok: false, why: 'none' }];
  check('every junction\'s shape', () => junctionShapes(A.roads, city), () => openNet(u8).cols.K.junctions(city));
  const lay = !!w.layout, on = (net) => Object.assign(Object.create(w), { net }); if (lay) K.layout(w.layBaked || w.layGrid());
  check('the roads the layout has whole', () => Uint8Array.from(A.roads, (r) => (inLayout(w, r) ? 1 : 0)), () => (lay ? B.cols.lay.slice() : new Uint8Array(B.roads.length)));
  const far = lay ? (x, z) => !w.layoutAround(x, z, 120) : null, [JA, JB] = check('the junctions the layout leaves', () => junctionShapes(roadsNear({ roads: A.roads, cols: A.cols }, far), city, lay ? (J) => !w.layoutAround(J.x, J.z, 40) : null, far), () => K.junctions(city));
  const net = (N, J) => ({ roads: N.roads, cols: N.cols, junctions: J, towns: [], fields: [], rail: null }), NA = net(A, JA), NB = net(B, JB), wa = on(NA), wb = on(NB); NB.grids = K.grids(w);
  const raw = (R) => { const st = w.size / R, H = new Float32Array((R + 1) ** 2); heightGrid(w, H, { x0: -w.half, z0: -w.half, sx: st, ni: R + 1, nj: R + 1 }); return H; }, coarse = (x) => { x.H = raw(w.N); flattenGrid(x, x.net); return x.H; }, fine = (x) => { x.Hh = raw(w.hR); flattenHi(x, x.net, x.Hh, w.hR); return x.Hh; };
  check('the coarse grid with the roads in', () => coarse(wa), () => coarse(wb)); check('the fine grid with the roads in', () => fine(wa), () => fine(wb));
  const pads = w.stuntPlan ? (x, z) => padsHeight(w.stuntPlan.pads, x, z, 1e4) !== 1e4 : null, plain = (D) => D && { ...D, L: Float32Array.from(D.L), t: Float32Array.from(D.t) };
  check('the open ground', () => plain(cityGround(wa, NA, wa.Hh, w.hR, pads)), () => plain(cityGround(wb, NB, wb.Hh, w.hR, pads)));
  const surf = (S) => ({ half: S.half, S: S.S, cell: S.cell, B: S.B, nC: S.nC, seg: S.seg.slice(), start: S.start.slice(), ids: S.ids.slice(), cs: S.cs.slice(), sf: S.sf.slice(), jb: S.jb, jcell: S.jcell }), nums = (o) => (o && ArrayBuffer.isView(o) ? o.constructor.from(o) : o);
  check('the surface physics stands on', () => { const S = surf(roadSurface(wa, NA)); for (const k in S) S[k] = nums(S[k]); return S; }, () => { const S = surf(roadSurface(wb, NB)); for (const k in S) S[k] = nums(S[k]); return S; }); NB.grids = null;
  const ex = Float64Array.from({ length: 500 }, (_, i) => Math.sin(i) * w.half), ez = ex.map((v, i) => Math.cos(i * 1.7) * w.half), eh = ex.map(() => 2.5), cells = (N) => { const h = roadCells(N, ex, ez, eh); return { ...h, start: Int32Array.from(h.start), d: Float64Array.from(h.d) }; };
  check('the points by cell', () => cells(NA), () => cells(NB));
  const lanes = ({ n, top, slots, col, cum, grid, out, into, deg }) => ({ n, top, slots, col, cum, grid, out, into, deg });
  let GA, GB; check('the traffic\'s lanes', () => lanes((GA = roadLanes(NA))), () => lanes((GB = roadLanes(NB))));
  const sig = (S) => ({ ...S, c: Float64Array.from(S.c, (v) => Math.round(v * 1e6)), n: S.n }), order = ({ n, group, key, p, at, g, yaw, c }) => ({ n, group, key, p, at, g, yaw, c }); let SB; check('the signals', () => order(sig(signalsOf(GA))), () => order(sig((SB = signalsOf(GB)))));
  { /* the new roads' squares take the east half of the roads: only the lanes outside are left, and where some are near */
    const { E } = noWorld(), G = lanesIn(GB, SB), C = GB.C, L = GB.col, mid = Float64Array.from(C.x).sort()[C.x.length >> 1], gone = (x) => x > mid, end = (i, q) => C.x[C.start[L.road[i]] + q], stays = (i) => !gone(end(i, L.a[i])) && !gone(end(i, L.b[i])), all = Array.from({ length: GB.n }, (_, i) => i), k = lanesOnly(E, G, GB, all.map((i) => !stays(i))), first = all.find(stays) ?? 0, p = C.start[L.road[first]] + (L.fwd[first] ? L.a[first] : L.b[first]), left = (x, z, r) => !!E.lnLeft(G, x, z, r);
    let bad = 0; const met = new Set(); for (let n = 0; n < 300; n++) { const i = E.lnPick(G, 9, n); met.add(i); if (!stays(i)) bad++; } const near = left(C.x[p], C.z[p], 10) && !left(mid + 1300, 0, 500) && left(mid + 1300, 0, 1e6); lanesOnly(E, G, GB, all.map(() => 1)); out.push({ name: `${c.loc}: the old lanes where new roads are: none driven, none near`, ok: k > 0 && k < 1 && !bad && met.size > 20 && near && !left(C.x[p], C.z[p], 1e6), why: `${(k * 100).toFixed(1)} % left, ${bad} wrong` }); E.lnEnd(G); }
  const meta = JSON.parse(readFileSync(new URL('meta.json', dir))), wl = meta.water ?? w.loc.water;
  for (const f of ['hi', 'far']) { const n = meta[f].n, sp = meta[f].size / (n - 1), b = file(f + '.bin.gz'), u = new Uint16Array(b.buffer, b.byteOffset, n * n);
    const decode = () => { const H = new Float32Array(n * n); for (let j = 0; j < n; j++) { let acc = 0; for (let i = 0, k = j * n; i < n; i++, k++) { acc = (acc + u[k]) & 0xffff; H[k] = acc / 8 - 200; } } return H; };
    check(`the ${f} heights`, decode, () => placeHeights(u, n)[0]); check(`the ${f} heights' sea`, () => { const H = decode(), m = carveFlatSea({ n, H, sp }, wl); return [H, m]; }, () => placeHeights(u, n, { sp, wl, k: 0.05, dmax: 25, minRun: 64 })); }
  if (existsSync(new URL('setbacks.bin.gz', dir))) { const b = file('setbacks.bin.gz'), A2 = decodeSetbacks(b), B2 = openSetbacks(b), { tapes: t1, ...h1 } = A2, { tapes: t2, ...h2 } = B2; let d = differ(h2, h1); for (let k = t1.length - 1; k >= 0 && !d; k--) d = differ(tapeOf(B2, k), t1[k], `tape ${k}`); out.push({ name: `${c.loc}: the baked setbacks, opened as asked`, ok: !d, why: d || `${t1.length} tapes` }); } /* (src/setbackTapes.js) */
  out.push({ name: `${c.loc}: the module's memory`, ok: true, why: `${(K.bytes / 1e6).toFixed(1)} MB for ${B.cols.P} points` }); return out;
}
