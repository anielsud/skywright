// Node suite: a layout chunk's whole job in compiled code (kern/layout.cpp, src/layout/layoutK.js) against the JavaScript it takes the
// place of (mesh.js, cliff.js, draw.js, rails.js, roadRecords.js, gpuParts.js: the bake's and the tools' path): the same arrays, every
// bit, for real chunks of each place, from the bake's points (fine) and from the file (coarse), with cliff detail and edge heights where
// they have them. Any array that differs fails, named, with how many of its numbers and the first.
//   SKY_LK_N=<chunks a place> SKY_LK_TIME=1 (their times)
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeLayout, groundBytes, indexChunks } from '../../src/layout/format.js';
import { latticeOf, EDGE_STEP } from '../../src/layout/mesh.js';
import { latticeHeights } from '../../src/layout/rules.js';
import { cliffFor, cliffJob } from '../../src/layout/cliff.js';
import { layoutJs } from '../../src/layout/layoutWork.js';
import { layoutK, blockOf, layoutKern } from '../../src/layout/layoutK.js';
import { partsOf, brinksOf } from './ref/layout/block.js';
import { SQ_BLOCK } from '../../src/layout/gpuParts.js';
import { lay } from './ref/land.js';
import { pieces } from '../../src/gfx/layers/pieces.js';
import { hiGrid } from './layoutcheck.js';
import { cliffsAs } from './node/cliffs.mjs';

export const nodeSuite = { files: ['src/layout/layoutK.js', 'src/layout/layoutWork.js', 'src/jobsK.js', 'kern/jobs.cpp', 'kern/jobGround.h', 'kern/jobKinds.h', 'kern/layoutPack.h', 'kern/chunkBlock.h', 'kern/roads.h', 'tools/test/ref/layout/block.js', 'src/layout/gpuParts.js', 'src/layout/mesh.js', 'src/layout/cliff.js', 'src/layout/draw.js', 'src/layout/rails.js', 'src/layout/rules.js', 'src/layout/roadRecords.js', 'kern/layout.cpp', 'kern/chunk.h', 'kern/rules.h', 'kern/ribs.h', 'kern/draw.h', 'kern/rails.h', 'kern/delaunay.h', 'kern/jsmath.h', 'kern/weld.h', 'kern/mem.h', 'vendor/kern/build.js', 'kern/build.cpp', 'src/buildK.js', 'tools/test/layoutkern.js'] };
const PLACES = ['nyc', 'lauterbrunnen', 'canyon', 'islands'], N = +(process.env.SKY_LK_N || 14);
export function cases() { return [{ id: 'the maths', cost: 1 }, ...PLACES.map((place) => ({ id: `${place} chunks`, place, cost: 4 }))]; }
// (chunks that once went wrong, or have what few do: a rail bridge, a tunnel's portals, walls)
const ALSO = { nyc: ['-7,25', '-4,-3', '16,8', '-1,-14'], lauterbrunnen: ['-3,4', '17,5', '16,6'], canyon: ['-10,-22', '-17,-20'], islands: [] }, NAMED = new Map(); // (NAMED: the name a place's cliffs are under)

// the compiled job's answer as the JavaScript's is: its block (kern/chunkBlock.h) taken apart, its mesh whole
const compiled = (j) => { const K = layoutK(j, true); return K && { m: K.m, B: K.B, d: partsOf(K.B) }; };
// every difference of two results: [name, how many, first]; the points of the four sides, which only the block has; and that block, made of the JavaScript's arrays, byte for byte
export function differ(a, b) {
  const out = [], arr = (n, x, y) => { if (!x?.length && !y?.length) return; if (!x || !y) return out.push([n, x ? 'only JavaScript' : 'only compiled', '']); let k = 0, f = -1; const e = Math.min(x.length, y.length); for (let i = 0; i < e; i++) if (!(x[i] === y[i] || (x[i] !== x[i] && y[i] !== y[i]))) { if (f < 0) f = i; k++; } if (k || x.length !== y.length) out.push([n, `${k} of ${x.length}${x.length !== y.length ? ` (compiled ${y.length})` : ''}`, f < 0 ? '' : `[${f}] ${x[f]} / ${y[f]}`]); };
  const pcs = (n, x, y) => arr(n, x?.flat().flatMap((q) => [q.offset, q.count, ...q.sq, ...q.box.map(Math.fround)]) /* (a square's box goes to the renderer in 32 bits) */, y?.flat().flatMap((q) => [q.offset, q.count, ...q.sq, ...q.box]));
  brinksOf(a.m, a.at).forEach((L, q) => arr('side ' + q, L, b.d.brinks[q])); { const x = new Uint8Array(blockOf(a.m, a.d, a.at)), y = new Uint8Array(b.B); arr('the block', x, y); }
  for (const k of ['pos', 'phys', 'nrm', 'idx', 'tk', 'walls']) arr('m.' + k, a.m[k], b.m[k]); if (a.m.index) for (const k of ['start', 'list']) arr('m.index.' + k, a.m.index[k], b.m.index?.[k]);
  for (const k of ['fixed', 'failed', 'softMissed', 'bendMissed']) if ((a.m.stats[k] || 0) !== (b.m.stats[k] || 0)) out.push(['stats.' + k, a.m.stats[k], b.m.stats[k]]);
  const A = a.d, B = b.d; for (const k of ['pos', 'nrm', 'ang', 'idx', 'groups', 'box']) arr('surf.' + k, A.surf[k], B.surf[k]); pcs('surf.pc', A.surf.pc, B.surf.pc);
  for (const n of ['tarmac', 'walk', 'track']) { const p = A.parts[n], q = B.parts[n]; if (!p && !q) continue; if (!p || !q) { out.push([n, p ? 'only JavaScript' : 'only compiled', '']); continue; } for (const k of ['pos', 'nrm', 'idx', 'box']) arr(n + '.' + k, p[k], q[k]); for (const k in p.attrs) arr(n + '.' + k, p.attrs[k][0], q.attrs[k]?.[0]); pcs(n + '.pc', p.pc, q.pc); if (!p.cut !== !q.cut) out.push([n + '.cut', p.cut, q.cut]); if (p.rec) { arr(n + '.rec', p.rec.table, q.rec.table); if (p.rec.w !== q.rec.w || p.rec.h !== q.rec.h) out.push([n + '.rec size', p.rec.w + ' x ' + p.rec.h, q.rec.w + ' x ' + q.rec.h]); } }
  for (const k of ['pos', 'dep', 'idx']) arr('water.' + k, A.water?.[k], B.water?.[k]); for (const k of ['pos', 'nrm', 'uv', 'idx']) arr('wall.' + k, A.wall?.[k], B.wall?.[k]);
  const some = (r) => r && (r.piers.length || Object.keys(r.pos).length); /* (a chunk whose only railway is out of it: JavaScript's has no meshes in it) */ if (!some(A.rails) !== !some(B.rails)) out.push(['rails', !!A.rails, !!B.rails]); else if (some(A.rails)) { arr('rails.piers', A.rails.piers, B.rails.piers); for (const f of ['pos', 'nrm', 'idx']) for (const k of ['steel', 'sleeper', 'deck', 'tube', 'ballast']) arr(`rails.${f}.${k}`, A.rails[f][k], B.rails[f][k]); }
  return out;
}
export function chunksOf(place, n = N) { const dir = `assets/real/${place}/layout/`, ix = JSON.parse(readFileSync(dir + 'index.json', 'utf8')), all = indexChunks(ix), roads = all.filter((c) => c.file), also = roads.filter((c) => ALSO[place].includes(c.ix + ',' + c.iz)), step = Math.max(1, Math.floor(roads.length / n)); return { dir, ix, list: [...new Set([...also, ...roads.filter((c, i) => i % step === 0), ...all.filter((c) => !c.file).slice(0, 2)])] }; }
export function jobOf(place, dir, ix, c, level, H) {
  const gz = (f) => { const b = gunzipSync(readFileSync(dir + f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, buf = c.file ? gz(c.file) : groundBytes(c.ix, c.iz, place === 'nyc').buffer, L = decodeLayout(buf), wet = place === 'islands' || place === 'nyc', grid = { x0: H.x0, z0: H.z0, sp: H.sp, f: 0, wl: wet ? H.water : -Infinity }, G = latticeHeights(H.w, grid, latticeOf(L, grid)); delete grid.f;
  // (every third chunk as if on the layout's edge: made-up heights along two sides, near the ground's)
  let edgeH = null; if ((c.ix * 7 + c.iz) % 3 === 0) { const S = L.size, n = Math.round(S / EDGE_STEP) + 1, h = (u, v) => H.w.rawHeight(L.x0 + u, L.z0 + v) + Math.sin(u * 0.05 + v * 0.03) * 0.8; edgeH = { w: Float32Array.from({ length: n }, (_, i) => h(0, i * EDGE_STEP)), n: Float32Array.from({ length: n }, (_, i) => h(i * EDGE_STEP, S)), c: [h(0, 0), null, h(0, S), h(S, S)] }; }
  const cl = cliffFor(NAMED.get(place) ?? place), cliff = cl ? cliffJob(cl, c.ix, c.iz, level, 1 + (c.ix & 1)) /* (Low's or the full detail) */ : null; return { buf, grid, G, level, edgeH, wl: wet ? H.water : null, baked: level === 'fine' && c.pm ? gz(c.pm) : null, cliff };
}
export async function runCase(c) {
  if (!c.place) { const E = layoutKern(); let r = 1; const rnd = () => ((r = Math.imul(r ^ (r >>> 15), 2654435761) + 0x6d2b79f5 >>> 0) / 4294967296), bad = []; let near = 0; for (let k = 0; k < 400000; k++) { const x = (rnd() - 0.5) * 40, y = (rnd() - 0.5) * 2000, z = (rnd() - 0.5) * 2000, p = rnd() * rnd() * 60 + 0.05; { const a = E.jsExp(x), b = Math.exp(x); if (a !== b) { near++; if (Math.abs(a - b) > b * 2.3e-16) bad.push(['exp', x]); } } { const a = E.jsAtan2(y, z), b = Math.atan2(y, z); if (a !== b) { near++; if (Math.abs(a - b) > Math.abs(b) * 2.3e-16) bad.push(['atan2', y, z]); } } const a = E.jsPowM8(p), b = Math.pow(p, -8); if (a !== b) { near++; if (Math.abs(a - b) > b * 2.3e-16) bad.push(['x ** -8', p]); } }
    return [{ name: 'exp, atan2 and x ** -8 are the browser\'s to its last bit (which differs from one machine to another)', ok: !!E && !bad.length, why: bad.length ? `${bad.length} differ, first ${bad[0]}` : `400,000 values each; ${near} of theirs a last bit off` }]; }
  const { dir, ix, list } = chunksOf(c.place), H = hiGrid(c.place), out = []; NAMED.set(c.place, await cliffsAs(c.place)); let rock = 0; layoutKern(); let tj = 0, tk = 0, n = 0; const bad = [];
  for (const level of ['fine', 'coarse']) for (const e of list) { if (level === 'fine' && e.file && !e.pm) continue; const j = jobOf(c.place, dir, ix, e, level, H); rock += !!j.cliff; { const E = layoutKern(); E.areset(); const p = E.aalloc(8 << 20) >>> 0; new Uint8Array(E.memory.buffer, p, 8 << 20).fill(n * 37); } /* (memory a job leaves dirty for the next: nothing may be read before it's written) */ const t0 = performance.now(), K = compiled(j), t1 = performance.now(), J = layoutJs(j), t2 = performance.now(); tk += t1 - t0; tj += t2 - t1; n++;
    if (!K) { bad.push(`${e.ix},${e.iz} ${level}: left to the JavaScript`); continue; } const D = differ(J, K); if (D.length) bad.push(`${e.ix},${e.iz} ${level}: ${D.slice(0, 6).map((d) => d.join(' ')).join('; ')}`); }
  out.push({ name: `${c.place}: the compiled job's arrays are the JavaScript's, bit for bit`, ok: n > 0 && !bad.length && (NAMED.get(c.place) === c.place || rock > 1), why: bad.length ? `${bad.length} of ${n}: ${bad.slice(0, 5).join(' | ')}` : `${n} chunks and levels, ${rock} with cliffs (${tj.toFixed(0)} ms in JavaScript, ${tk.toFixed(0)} compiled)` })
  // (a carriageway over 39 m wide: none in the data (nyc's widest is 20 m), a path of its own in the kernel, rules.h wideRoads)
  if (c.place === 'nyc') for (const level of ['coarse', 'fine']) { const e = list.find((q) => q.file && q.pm), j = jobOf(c.place, dir, ix, e, level, H), u8 = new Uint8Array(j.buf), at = 4 + new DataView(j.buf).getUint32(0, true), n = decodeLayout(j.buf).net.runs.length; let w = 0;
    for (let i = 0; i < n && w < 2; i++) if (!(u8[at + i * 8 + 1] & 112)) { u8[at + i * 8 + 2] = 230; w++; }
    const J = layoutJs(j), K = compiled(j), D = K ? differ(J, K) : [['left to the JavaScript']]; out.push({ name: `${c.place}: ${level}, two roads 46 m wide: the compiled job's arrays are the JavaScript's`, ok: w > 0 && !D.length, why: D.length ? D.slice(0, 6).map((d) => d.join(' ')).join('; ') : `${w} roads widened of ${n}` }); }
  // (four coarse chunks side by side laid together by their squares (ref/land.js lay, as kern/streets.h does it), as a block's are on the page: what cutting the whole's own triangles in squares gives)
  { const c0 = list.find((e) => e.file && ix.chunks.some((f) => f.ix === e.ix + 1 && f.iz === e.iz)), S = []; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const e = ix.chunks.find((f) => f.ix === c0.ix + a && f.iz === c0.iz + b && f.file); if (e) S.push(layoutJs(jobOf(c.place, dir, ix, e, 'coarse', H)).d.surf); }
    const pos = Float32Array.from(S.flatMap((s) => Array.from(s.pos))), base = []; let o = 0; for (const s of S) { base.push(o); o += s.pos.length / 3; } const L = S.map((s, k) => ({ idx: s.idx, base: base[k], g: 0, s })) /* (the first group: the ground) */, whole = Uint32Array.from(L.flatMap((e) => Array.from(e.idx.subarray(e.s.groups[e.g * 3], e.s.groups[e.g * 3] + e.s.groups[e.g * 3 + 1]), (v) => v + e.base))), got = new Uint32Array(whole.length);
    const r = lay(L.map((e) => ({ ...e, pc: e.s.pc[e.g] })), got, 0), want = pieces(whole, pos, [0, whole.length], SQ_BLOCK)[0], bad = got.findIndex((v, i) => v !== whole[i]), same = r.pc.length === want.length && r.pc.every((p, i) => p.offset === want[i].offset && p.count === want[i].count && p.box.every((v, k) => v === want[i].box[k]));
    out.push({ name: `${c.place}: a block's coarse chunks laid together are the whole's own squares`, ok: S.length > 1 && bad < 0 && same, why: `${S.length} chunks, ${whole.length / 3} triangles, ${want.length} squares${bad < 0 ? '' : `, first differs at ${bad}`}${same ? '' : ', the pieces differ'}` }); }
  return out;
}
