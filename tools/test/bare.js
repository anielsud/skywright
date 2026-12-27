// Node suite: squares of bare ground, made in the game of a place's heights instead of being stored (kern/bare.h, kern/placeRest.h Bed).
//   made up    a 3 x 3 of them over hills written here, gentle and steep (over 655 m in one square), with a hole beside: their borders the same to the cm, near, far and each other's; every
//              grid point within the thinning's tolerance; no hole, no overlap, nothing face down; the far make's points the near one's; the same bytes each time; the old terrain's heights where
//              no square is beside; stood on as they are drawn
//   creased    cells told which way they are split: the middle of each, and of the side two of them share, where it was told to be; the borders as without
//   broken     what isn't a recipe
//   outer      past the core map, what a worker is sent is the same whatever terrain tiles have come in
//   same       what the game sends a worker, of every one of a place's squares: the bytes the bakes have (tools/bake/bare.mjs)
//   baked      where a place's converted squares are linked in (assets/real/islands/squares: not in git): the border of every stored one is that of the made one beside it. It isn't once the natural
//              ground has been changed: then the squares are to be baked again (tools/bake/layout_squares.sh)
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const nodeSuite = { files: ['kern/bare.h', 'tools/bake/bare.mjs', 'kern/placeRest.h', 'kern/squareRun.h', 'kern/squares.h', 'kern/jobs.cpp', 'src/squares.js', 'kern/field.cpp'], headless: true };
const ROOT = fileURLToPath(new URL('../../', import.meta.url)), DIR = ROOT + 'assets/real/islands/squares/';
export const linked = () => existsSync(DIR + 'n');
export const cases = () => [{ id: 'gentle' }, { id: 'steep' }, { id: 'creased' }, { id: 'broken' }, { id: 'outer', world: 'islands composed', cost: 5 }, ...(linked() ? [{ id: 'same', world: 'islands squares', cost: 3 }, { id: 'baked', world: 'islands composed', cost: 10 }] : [])];

const SIDE = 400, S = 40000, SP = 11.72, X0 = -1210.3, Z0 = -1190.7, HEAD = 1712, TOLD = 101;
const HILLS = { gentle: (x, z) => 40 + 30 * Math.sin(x / 90) * Math.cos(z / 130) + 4 * Math.sin(x / 17 + z / 23), steep: (x, z) => 900 + 2.1 * x + 60 * Math.sin(x / 60) * Math.sin(z / 45) }, old = (f) => (x, z) => f(x, z) + 3 + Math.sin(x / 9 + z / 7);
// what tools/bake/bare.mjs writes, of a function: made(a, c) as there
export function told(f, a, c, made, split = null) {
  const i0 = Math.floor((a * SIDE - X0) / SP) - 2, j0 = Math.floor((c * SIDE - Z0) / SP) - 2, n = Math.ceil(SIDE / SP) + 5, b = new ArrayBuffer(HEAD + n * n * 4), H = new Float32Array(b, HEAD), E = new Float32Array(b, 96, 4 * TOLD), T = new Float32Array(b, 80, 4), o = old(f), self = made(a, c); let what = 0;
  [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([i, j], e) => { const by = made(a + i, c + j); if (by === undefined) { what |= 1 << e; for (let k = 0; k < TOLD; k++) E[e * TOLD + k] = e < 2 ? o((a + (e & 1)) * SIDE, c * SIDE + k * 4) : o(a * SIDE + k * 4, (c + (e & 1)) * SIDE); } else if (!by || !self) what |= 256 << e; });
  for (let k = 0; k < 4; k++) if ([[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([p, q]) => made(a + (k & 1) + p, c + (k >> 1) + q) === undefined)) { what |= 16 << k; T[k] = o((a + (k & 1)) * SIDE, (c + (k >> 1)) * SIDE); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = f(X0 + (i0 + i) * SP, Z0 + (j0 + j) * SP); new Int32Array(b, 0, 10).set([0x45524142, b.byteLength, a, c, what, i0, j0, n, n, 0]); new Float64Array(b, 40, 3).set([X0, Z0, SP]); if (!split) return new Uint8Array(b);
  const L = []; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const t = split(i, j), o = j * n + i; if (t !== undefined) L.push([i, j, t ? (H[o] + H[o + n + 1]) / 2 : (H[o + 1] + H[o + n]) / 2]); } const B = new Uint8Array(b.byteLength + L.length * 8), V = new DataView(B.buffer); B.set(new Uint8Array(b)); V.setInt32(4, B.length, true); V.setInt32(36, L.length, true); L.forEach(([i, j, y], k) => { V.setUint16(b.byteLength + k * 8, i, true); V.setUint16(b.byteLength + k * 8 + 2, j, true); V.setFloat32(b.byteLength + k * 8 + 4, y, true); }); return Object.assign(B, { mids: L.map(([i, j, y]) => [(X0 + (i0 + i + 0.5) * SP - a * SIDE) * 100, (Z0 + (j0 + j + 0.5) * SP - c * SIDE) * 100, y * 100]) });
}
// a block read: its points (cm, world), triangles near and far
export function read(b) {
  const h = new Int32Array(b.buffer, b.byteOffset, 44), u = new Uint32Array(b.buffer, b.byteOffset, 44), V = new Uint16Array(b.buffer, b.byteOffset + u[22], h[6] * 4), N = new Int8Array(b.buffer, b.byteOffset + u[27], h[6] * 4), I = new (h[8] ? Uint32Array : Uint16Array)(b.buffer, b.byteOffset + u[23], (h[7] + h[32]) * 3);
  return { a: h[3], c: h[4], n: h[6], nt: h[7], nf: h[32], np: h[39], up: h[43], lo: h[10], hi: h[11], part: [...h.subarray(12, 17)], I, N, x: (i) => V[i * 4], z: (i) => V[i * 4 + 2], y: (i) => V[i * 4 + 1] * h[43] + h[9] };
}
// a side's points: t -> its height, and its normal
function side(B, e, from = 0, to = B.nt * 3) { const M = new Map(); for (let q = from; q < to; q++) { const i = B.I[q], w = e < 2 ? B.x(i) : B.z(i); if (w === (e & 1 ? S : 0)) M.set(e < 2 ? B.z(i) : B.x(i), `${B.y(i)} ${B.N.slice(i * 4, i * 4 + 3)}`); } return [...M].sort((p, q) => p[0] - q[0]).map((p) => p.join(' ')); }
const heights = (L) => L.map((s) => s.split(' ').slice(0, 2).join(' ')).join();
function whole(B, from, to) { let area = 0, down = 0; for (let q = from * 3; q < to * 3; q += 3) { const [a, b, c] = [B.I[q], B.I[q + 1], B.I[q + 2]], d = (B.z(b) - B.z(a)) * (B.x(c) - B.x(a)) - (B.x(b) - B.x(a)) * (B.z(c) - B.z(a)); area += d; if (d <= 0) down++; } return down ? `${down} face down or are nothing` : area === 2 * S * S ? '' : `it covers ${area / 2 / S / S}`; }
// how far the grid's points are off the triangles over them (cm)
function off(B, from, to, f) {
  let worst = 0; for (let q = from * 3; q < to * 3; q += 3) { const P = [0, 1, 2].map((k) => { const i = B.I[q + k]; return [B.x(i), B.z(i), B.y(i)]; }), [a, b, c] = P, d = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]), wx = B.a * SIDE, wz = B.c * SIDE;
    for (let j = Math.ceil((Math.min(a[1], b[1], c[1]) / 100 + wz - Z0) / SP); Z0 + j * SP - wz <= Math.max(a[1], b[1], c[1]) / 100; j++) for (let i = Math.ceil((Math.min(a[0], b[0], c[0]) / 100 + wx - X0) / SP); X0 + i * SP - wx <= Math.max(a[0], b[0], c[0]) / 100; i++) {
      const x = (X0 + i * SP - wx) * 100, z = (Z0 + j * SP - wz) * 100; if (x < 100 || z < 100 || x > S - 100 || z > S - 100) continue; const l = ((b[1] - a[1]) * (x - a[0]) - (b[0] - a[0]) * (z - a[1])) / d, m = ((a[1] - c[1]) * (x - c[0]) - (a[0] - c[0]) * (z - c[1])) / d; if (l < 0 || m < 0 || l + m > 1) continue;
      worst = Math.max(worst, Math.abs(a[2] * (1 - l - m) + b[2] * m + c[2] * l - Math.fround(f(X0 + i * SP, Z0 + j * SP)) * 100)); } } return worst;
}

export async function runCase(c) {
  const { openSquare } = await import('../../src/jobsK.js'), out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: good ? '' : String(why) });
  if (HILLS[c.id]) {
    const f = HILLS[c.id], made = (a, q) => (Math.abs(a) <= 1 && Math.abs(q) <= 1 && !(a === 1 && q === 1) ? !(a === -1 && q === 0) : undefined), all = new Map(); // (one of them stored: its neighbours keep every point on their borders with it; one not there)
    for (let q = -1; q < 2; q++) for (let a = -1; a < 2; a++) if (made(a, q)) { const z = told(f, a, q, made), F = openSquare(z, a, q, 1, 2), N = openSquare(z, a, q, 0, 2, F); all.set(a + ',' + q, [read(F), read(N)]); if (!a && !q) { ok('the same each time', !Buffer.compare(N, openSquare(z, a, q, 0, 2, F))); ok('and without the far one', !Buffer.compare(N, openSquare(z, a, q, 0, 2))); } }
    let bad = [], n = 0; for (const [k, [F, N]] of all) { for (let e = 0; e < 4; e++) { const far = side(F, e), near = side(N, e), late = side(N, e, N.nt * 3, (N.nt + N.nf) * 3); if (near.join() !== far.join() || late.join() !== far.join()) bad.push(`${k} side ${e}`); n++; } } ok('near and far: the same borders', !bad.length && n === 28, bad);
    bad = []; n = 0; for (const [k, [F, N]] of all) { const [a, q] = k.split(',').map(Number); for (const [i, j, e, o] of [[1, 0, 1, 0], [0, 1, 3, 2]]) { const B = all.get(`${a + i},${q + j}`); if (!B) continue; n++; if (side(N, e).join() !== side(B[0], o).join()) bad.push(`${k} side ${e}`); } } ok('two beside each other: the same border, points and normals', !bad.length && n === 7, bad.concat(n));
    { const L = side(all.get('0,0')[1], 0).length, M = side(all.get('0,0')[1], 1).length, lines = Math.floor((SIDE - Z0) / SP) - Math.floor(-Z0 / SP); ok('beside a stored one, every line of the grid', Math.abs(L - lines - 2) <= 2, [L, lines]); ok('beside a made one, no more than it takes', M <= L, [L, M]); }
    { const B = all.get('0,1')[1], o = old(f), L = side(B, 1).map((s) => s.split(' ').map(Number)); ok('beside no square: the old terrain’s heights', L.length > 20 && L.every(([t, y]) => Math.abs(y - o(SIDE, SIDE + t / 100) * 100) <= 1.01), L.slice(0, 3)); }
    for (const [far, cm] of [[1, 40], [0, 5]]) { const w = [...all.values()].map((B) => Math.max(off(B[1 - far], 0, B[1 - far].nt, f))); ok(`${far ? 'far' : 'near'}: no grid point over ${cm} cm off`, Math.max(...w) <= cm + 2.1, w.map((v) => v.toFixed(1))); }
    bad = [...all].flatMap(([k, [F, N]]) => [whole(F, 0, F.nt), whole(N, 0, N.nt), whole(N, N.nt, N.nt + N.nf)].filter(Boolean).map((w) => `${k}: ${w}`)); ok('no hole, no overlap, all face up', !bad.length, bad);
    ok('the near one has the far triangles over its own points', [...all.values()].every(([F, N]) => { const t = (B, from, m) => Array.from({ length: m * 3 }, (_, q) => { const i = B.I[from * 3 + q]; return `${B.x(i)} ${B.y(i) >> 1} ${B.z(i)}`; }).join(); return N.nf === F.nt && N.np === N.n && t(N, N.nt, N.nf) === t(F, 0, F.nt); }));
    const tall = [...all.values()].some(([, N]) => N.hi - N.lo > 65535); ok(c.id === 'steep' ? 'one is over 655 m high' : 'none is over 655 m high', tall === (c.id === 'steep') && [...all.values()].every(([, N]) => N.up === (N.hi - N.lo > 65534 ? 2 : 1)), [...all.values()].map(([, N]) => [N.hi - N.lo, N.up]));
    { const { buildOnce } = await import('../../src/buildK.js'), E = await buildOnce(), z = told(f, 0, 0, made), b = openSquare(z, 0, 0, 0, 2), p = E.halloc(b.length) >>> 0, u = E.halloc(1) >>> 0; new Uint8Array(E.memory.buffer, u, 1)[0] = 49; E.squareIndex(0, 0, 1, 1, u); E.hfree(u); new Uint8Array(E.memory.buffer, p, b.length).set(b); E.squarePut(p); let w = 0, at = null; for (let x = 3; x < 330; x += 9.7) for (let q = 3; q < 330; q += 11.3) { const d = Math.abs(E.squareLand(x, q) - f(x, q)); if (d > w) { w = d; at = [x, q]; } } ok('stood on: the hill (away from the corner that is the old terrain’s)', w < (c.id === 'steep' ? 3 : 1), `${w} at ${at}`); E.squareForget(); }
    return out;
  }
  if (c.id === 'creased') {
    const f = (x, z) => 200 + (((Math.round((x - X0) / SP) * 7 + Math.round((z - Z0) / SP) * 13) % 11) * 4), made = () => true, z = told(f, 0, 0, made, (i, j) => (i > 12 && i < 24 && j > 12 && j < 24 ? (i * 5 + j * 3) & 1 : undefined)), p = told(f, 0, 0, made); // (points up and down by metres)
    for (const [far, cm] of [[1, 40], [0, 5]]) {
      const B = read(openSquare(z, 0, 0, far, 2)), P = read(openSquare(p, 0, 0, far, 2)), at = (x, y) => { for (let q = 0; q < B.nt * 3; q += 3) { const [a, b, d] = [0, 1, 2].map((k) => { const i = B.I[q + k]; return [B.x(i), B.z(i), B.y(i)]; }), D = (b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1]), l = ((b[1] - a[1]) * (x - a[0]) - (b[0] - a[0]) * (y - a[1])) / D, m = ((a[1] - d[1]) * (x - d[0]) - (a[0] - d[0]) * (y - d[1])) / D; if (l > -1e-9 && m > -1e-9 && l + m < 1 + 1e-9) return a[2] * (1 - l - m) + b[2] * m + d[2] * l; } return NaN; };
      const w = z.mids.map(([x, y, h]) => Math.abs(at(x, y) - h)), side_ = z.mids.filter(([x, y]) => z.mids.some((q) => Math.abs(q[0] - x - SP * 100) < 1 && Math.abs(q[1] - y) < 1)).map(([x, y]) => { const X = Math.round((x / 100 + SP / 2 - X0) / SP) * SP + X0, Z = Math.floor((y / 100 - Z0) / SP) * SP + Z0; return Math.abs(at(x + SP * 50, y) - 50 * (f(X, Z) + f(X, Z + SP))); });
      ok(`${far ? 'far' : 'near'}: the middles where they were told`, w.length === 121 && Math.max(...w) <= cm + 2.1, Math.max(...w)); ok(`${far ? 'far' : 'near'}: the sides they share`, side_.length > 100 && Math.max(...side_) <= cm + 2.1, Math.max(...side_)); ok(`${far ? 'far' : 'near'}: whole`, !whole(B, 0, B.nt), whole(B, 0, B.nt)); ok(`${far ? 'far' : 'near'}: its borders as without`, [0, 1, 2, 3].every((e) => heights(side(B, e)) === heights(side(P, e))));
    } return out;
  }
  if (c.id === 'broken') {
    const f = HILLS.gentle, made = () => true, z = told(f, 2, 3, made), no = (name, b, a = 2, q = 3, far = 1) => { let e = ''; try { openSquare(b, a, q, far, 2); } catch (x) { e = x.message; } ok(name, /bare ground|packed file/.test(e), e || 'opened'); }, w = (k, v) => { const b = z.slice(); new Int32Array(b.buffer)[k] = v; return b; };
    no('cut short', z.subarray(0, 900)); no('a height short', z.subarray(0, z.length - 4)); no('another square', z, 2, 4); no('its size not its own', w(1, z.length + 4)); no('no grid', w(7, 1)); no('then something that is no file', Buffer.concat([z, Buffer.alloc(40, 7)])); ok('and whole, it opens', openSquare(z, 2, 3, 1, 2).length > 1000); return out;
  }
  if (c.id === 'outer') {
    const { worldAt } = await import('./node/world.mjs'), { recipe } = await import('../bake/bare.mjs'), { world: w } = await worldAt('islands', 'composed'), was = w.tiles, made = (a, q) => (q < -29 ? undefined : true), of = (t, rim) => { w.tiles = t; try { return recipe(w, 14, -29, made, () => rim); } finally { w.tiles = was; } };
    for (const rim of [true, false]) { const a = of(null, rim), b = of({ sample: () => -99 }, rim), n = new Int32Array(a.buffer, 0, 10), side = new Float32Array(a.buffer, 96 + 2 * TOLD * 4, TOLD); ok(`${rim ? 'the rim' : 'beside no square'}: not the tiles that are there`, !Buffer.compare(a, b)); ok(`${rim ? 'the rim' : 'beside no square'}: past the core`, n[4] & 4 && side.every((y) => y > -400 && Math.abs(y) >= 0.29), [n[4], side[0]]); }
    return out;
  }
  if (c.id === 'same') {
    const { nodeWorld } = await import('./node/world.mjs'), { recipe, creasesOf } = await import('../bake/bare.mjs'), { world: w } = await nodeWorld('islands', 'low', { squares: true }), S = w.squares, { E } = S, home = w.building.E.place, X = creasesOf(w, S.index.x), bad = [], n = { made: 0, stored: 0, rim: 0 };
    for (let q = S.c0; q < S.c0 + S.nc; q++) for (let a = S.a0; a < S.a0 + S.na; a++) {
      const own = S.made(a, q); if (own === undefined) continue; const z = own ? null : new Uint8Array(readFileSync(`${DIR}n/${a}_${q}.gz`)), J = recipe(w, a, q, S.made, S.rim, z, X), at = z ? E.halloc(z.length) >>> 0 : 0; if (z) new Uint8Array(E.memory.buffer, at, z.length).set(z);
      const p = E.sqBare(S.p, home, a, q, at, z?.length || 0) >>> 0; if (at) E.hfree(at); if (!p || Buffer.compare(new Uint8Array(E.memory.buffer, p, J.length), J)) bad.push(`${a},${q}`); if (p) E.hfree(p); n[own ? 'made' : 'stored']++; if (S.rim(a, q)) n.rim++; }
    ok('every square: the same bytes', !bad.length && n.made > 100 && n.stored > 50 && n.rim > 20, `${bad.length}: ${bad.slice(0, 5)} of ${JSON.stringify(n)}`); w.dispose(); return out;
  }
  // the converted squares of a place
  const { worldAt } = await import('./node/world.mjs'), { recipe } = await import('../bake/bare.mjs'), { world: w } = await worldAt('islands', 'composed'), ix = JSON.parse(readFileSync(ROOT + 'assets/real/islands/squares.json')), has = new Map();
  for (let i = 0; i < ix.n.length; i += 2) has.set(ix.n[i] + ',' + ix.n[i + 1], false); for (let i = 0; i < ix.m.length; i += 3) for (let a = ix.m[i + 1]; a <= ix.m[i + 2]; a++) has.set(a + ',' + ix.m[i], true); const made = (a, q) => has.get(a + ',' + q), bad = [], turned = []; let n = 0, alone = 0; const rims = new Set(); for (let i = 0; i < ix.r.length; i += 3) for (let a = ix.r[i + 1]; a <= ix.r[i + 2]; a++) rims.add(a + ',' + ix.r[i]); const rim = (a, q) => rims.has(a + ',' + q);
  const file = (d, a, q) => readFileSync(`${DIR}${d}/${a}_${q}.gz`);
  for (const [k, m] of has) { if (m) continue; const [a, q] = k.split(',').map(Number), F0 = openSquare(recipe(w, a, q, made, rim, file('f', a, q)), a, q, 1, 2), N = read(openSquare(recipe(w, a, q, made, rim, file('n', a, q)), a, q, 0, 2, F0)), F = read(F0);
    for (const [i, j, e, o] of [[-1, 0, 0, 1], [1, 0, 1, 0], [0, -1, 2, 3], [0, 1, 3, 2]]) { const by = made(a + i, q + j); if (by === undefined) { alone++; continue; } if (!by) continue; const B = read(openSquare(recipe(w, a + i, q + j, made, rim), a + i, q + j, 1, 2)), s = side(B, o); n++; if (heights(s) !== heights(side(N, e)) || heights(s) !== heights(side(F, e))) bad.push(`${k} side ${e}`); else if (s.join() !== side(N, e).join()) turned.push(`${k} side ${e}`); } }
  ok('every stored square’s border is that of the made one beside it', !bad.length && n > 50, `${bad.length} of ${n}: ${bad.slice(0, 5)}`); ok('and shaded alike', !turned.length, `${turned.length}: ${turned.slice(0, 5)}`); ok('none lies beside the old terrain', !alone, alone)
  { const of = new Map(), get = (a, q) => { const k = a + ',' + q; if (!of.has(k)) of.set(k, read(openSquare(recipe(w, a, q, made, rim), a, q, 1, 2))); return of.get(k); }, L = []; let m = 0, stray = 0; for (const k of rims) { const [a, q] = k.split(',').map(Number), B = get(a, q); for (const [i, j, e, o] of [[-1, 0, 0, 1], [1, 0, 1, 0], [0, -1, 2, 3], [0, 1, 3, 2]]) { const by = made(a + i, q + j); if (by) { m++; if (side(B, e).join() !== side(get(a + i, q + j), o).join()) L.push(`${k} side ${e}`); } else if (by === undefined) for (const s of side(B, e)) { const [t, y] = s.split(' ').map(Number); stray = Math.max(stray, Math.abs(y / 100 - w.sampleToday(a * 400 + (e < 2 ? (e & 1) * 400 : t / 100), q * 400 + (e < 2 ? t / 100 : (e & 1) * 400)))); } } }
    ok('the rim’s borders are those of what is beside it', !L.length && m > 50, `${L.length} of ${m}: ${L.slice(0, 5)}`); ok('and the terrain’s where that is', stray < 0.011, stray); }
  return out;
}
