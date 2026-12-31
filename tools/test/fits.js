// Node suite: New York's buildings fitted to its new streets (tools/bake/fits.mjs, src/cityFits.js, kern/cityFit.h).
//   a small city made here, a building of each kind, and the bake's file of it, written the plainest way: put in place by the tool, handed over a tile
//   at a time and built by the city's own builder: each stands where the file says, at the heights it says, asking for no ground;
//   one the file says nothing of is an error. And what must not pass: another version, another city, a file cut
//   short or too long, one of other squares, an index that has squares and no buildings
//   one whose ground is in cm, its street wall down into it, and such carried over into another bake's file (fits_keep.mjs)
//   on a slope, at every quality level: the ground floor in steps, the wall whole, each shop's sign at its own shop's level
//   the file put beside the baked squares, where they are linked in (not in git): read here by another reader (no code shared with the game's)
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { CityFits, LOW, TALL } from '../../src/cityFits.js';
import { withFits } from './ref/place/startFiles.js';
import { inPlace } from '../../src/jobsK.js';
import { reliefList } from './ref/cityKern.js';
import './cityTalk.js';
import { unpack } from '../../src/numPack.js';
import { COLS, fitsFile, fnv } from '../bake/fits.mjs';
import { farFits } from '../bake/farcityFits.mjs';
import { pack } from '../bake/pieces.mjs';
import { PLAIN, SHOPS, fitsBytes, joined, split } from '../bake/fitCols.mjs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { C as CELLS } from '../../src/buildings.js';
import { NCELL } from '../../src/facades.js';

export const nodeSuite = { files: ['src/cityFits.js', 'tools/bake/looks.mjs', 'tools/bake/shops.mjs', 'tools/bake/fitCols.mjs', 'kern/shopKinds.h', 'kern/cityFit.h', 'kern/cityBuild.h', 'kern/cityRelief.h', 'kern/city.cpp', 'tools/test/ref/cityKern.js', 'src/jobsK.js', 'kern/jobs.cpp', 'kern/jobGround.h', 'kern/jobKinds.h', 'tools/bake/fits.mjs', 'tools/bake/fitCols.mjs', 'tools/bake/fits_keep.mjs', 'tools/bake/farcityFits.mjs', 'tools/bake/squares_index.mjs'], headless: true };
const REPO = fileURLToPath(new URL('../../', import.meta.url)), REAL = REPO + 'assets/real/nyc/squares/';
export function cases() { return [{ id: 'built as the file says' }, { id: 'stoops on a slope' }, { id: 'broken files' }, { id: 'on streets like the old ones' }, { id: 'one look a building' }, { id: 'shops where the records have them' }, ...['low', 'medium', 'high', 'ultra'].map((q) => ({ id: `on a slope: ${q}` })), ...(existsSync(REAL + 'buildings.gz') ? [{ id: 'the baked file', cost: 6 }, { id: 'the tall ones far off', cost: 6 }] : [])]; }

// ---- the plainest city: tile 0,0 of 1000 m from (0, 0), its middle (500, 500); a record: { P: corners in m from the middle, top, g0, g1, flags ... }
const rect = (x, z, w, d) => [[x, z], [x, z + d], [x + w, z + d], [x + w, z]];
function city(tiles) {
  const W = [], T = []; for (const { i, j, tall, low } of tiles) { T.push([i, j, W.length, tall.length, low.length]);
    for (const R of [...tall, ...low]) { W.push(R.P.length, R.flags || 0, R.top * 4, (R.mh || 0) * 4, R.g0 * 4, ((R.g1 ?? R.g0) - R.g0) * 4, (R.kind ?? 1) | (R.roof || 0) << 4, 0, 0, 0); let a = 0, b = 0; for (const [x, z] of R.P) { W.push(x * 8 - a, z * 8 - b); a = x * 8; b = z * 8; } } }
  let h = JSON.stringify({ v: 1, tile: 1000, x0: 0, z0: 0, nx: 2, nz: 1, q: 8, names: [], tiles: T }); h += ' '.repeat((4 - (h.length % 4)) % 4); const b8 = Buffer.alloc(8); b8.write('SKYC'); b8.writeUInt32LE(h.length, 4); return Buffer.concat([b8, Buffer.from(h), Buffer.from(Uint16Array.from(W, (v) => v & 65535).buffer)]);
}
// the bake's file; F: a building's each, null: nothing there. Points in m from the tile's middle
const B = (n, f) => { const b = Buffer.alloc(n); f(b); return b; }, i16 = (...v) => B(v.length * 2, (b) => v.forEach((x, k) => b.writeInt16LE(x, k * 2))), i32 = (...v) => B(v.length * 4, (b) => v.forEach((x, k) => b.writeInt32LE(x, k * 4))), u8 = (...v) => Buffer.from(v), cm = (v) => Math.round(v * 100);
const line = (P) => Buffer.concat([i16(P.length), ...P.map(([x, z], k) => (k ? i16(cm(x) - cm(P[k - 1][0]), cm(z) - cm(P[k - 1][1])) : i32(cm(x), cm(z))))]), lines = (L) => Buffer.concat([u8(L.length), ...L.map(line)]);
const BIT = { g: 2, cut: 4, over: 8, cap: 32, floor: 64, base: 2048, walls: 128, box: 4096, walk: 8192 }, WRITE = { g: (v) => i16(v[0] * 4, v[1] * 4), cut: (v) => Buffer.concat([line(v.P), lines(v.H || [])]), over: (v) => Buffer.concat([i32(cm(v.y)), lines(v.low), lines(v.slab), u8(v.leg.length), ...v.leg.map((q) => i32(...q.map(cm)))]), cap: (v) => i16(v * 4), floor: (v) => u8(v * 4), base: (v) => i32(cm(v)),
  walls: (v) => { const b = Buffer.alloc((v.length + 7) >> 3); v.forEach((w, k) => { if (w) b[k >> 3] |= 1 << (k & 7); }); return b; }, box: (v) => Buffer.concat([u8(v.length), ...v.map(([x, z, a, hl, hw]) => Buffer.concat([i32(cm(x), cm(z)), i16(a * 10000, cm(hl), cm(hw))]))]),
  /* a street wall's ground: [t, m over the floor] from its first corner to its next; []: at the floor */
  walk: (v) => Buffer.concat(v.map((L) => Buffer.concat([u8(L.length), ...L.map(([t, y], k) => { const b = Buffer.alloc(1); b.writeInt8(Math.round(y * 8)); return k && k < L.length - 1 ? Buffer.concat([u8(Math.round(t * 255)), b]) : b; })]))) };
function bake(raw, F, o = {}) {
  const C = Object.fromEntries(COLS.map((c) => [c, []])); for (const f of F) { let m = f ? 1 | (f.bits || 0) : 0; for (const k in BIT) if (f?.[k] !== undefined) { m |= BIT[k]; C[k].push(WRITE[k](f[k])); } C.mask.push(i16(m)); }
  const body = COLS.map((c) => Buffer.concat(C[c])), h = Buffer.from(JSON.stringify({ v: o.v ?? 4, city: o.city ?? fnv(raw), n: o.n ?? F.length, cols: Object.fromEntries(COLS.map((c, k) => [c, body[k].length])) })), out = Buffer.concat([i32(h.length), h, ...body]); return out;
}
const OUTER = rect(-100, -100, 40, 40), OWN = rect(100, 100, 20, 30), sq = [0, 0, 1, 0, 2, 0, 0, 1, 1, 1, 2, 1, 0, 2, 1, 2, 2, 2];
const TALL_ = [{ P: OUTER, top: 60, g0: 10 }, { P: rect(-200, 0, 30, 30), top: 40, g0: 10 }], LOW_ = [{ P: OWN, top: 12, g0: 5 }, { P: rect(200, 200, 20, 20), top: 12, g0: 5 }, { P: rect(0, 200, 20, 20), top: 30, g0: 5 }];
const CITY = city([{ i: 0, j: 0, tall: TALL_, low: LOW_ }]), CUT = rect(-95, -100, 35, 40), SHIFT = rect(103, 100, 20, 30);
const FITS = [{ cut: { P: CUT }, g: [1, 2], over: { y: 18.5, low: [rect(-95, -100, 10, 40)], slab: [rect(-60, -80, 2, 4)], leg: [[-59, -78, 9.5]] } }, { box: [[-185, 15, 0, 15, 14]], walls: [1, 0, 0, 1] }, { cut: { P: SHIFT }, g: [0.5, 1], floor: 1.5, walls: [1, 0, 0, 0] }, { bits: 16 }, { cap: 9 }];
const open = (F, raw = CITY, s = sq) => { const f = fitsFile(bake(raw, F), raw, s); return new CityFits(new Uint8Array(pack(f.body, f.cuts))); };
const head = (raw) => { const n = raw.readUInt32LE(4); return [JSON.parse(raw.subarray(8, 8 + n)), new Uint16Array(new Uint8Array(raw.subarray(8 + n)).buffer)]; };
// a tile built by the city's builder: 'tall' or 'low'
function build(fits, which, { raw = CITY, qn = 'high' } = {}) {
  const [H, W] = head(raw), w = inPlace('city'), T = H.tiles[0], fit = fits?.tile(0, W) || null; w({ type: 'init', hdr: H, qn, water: null, hole: null, masts: [], helipads: [], fac: [], cut: true });
  let o = T[2]; const off = []; for (let r = 0; r < T[3] + T[4]; r++) { off.push(o); o += 10 + W[o] * 2; }
  const m = { id: 1, data: [{ key: '0,0', off: 0, data: W, fit }], fac: [], patch: null };
  const [r] = which === 'low' ? w({ ...m, type: 'foot', t: { i: 0, j: 0, lowOff: off[T[3]] } }) : w({ ...m, type: 'tall', cx: 500, cz: 500, recs: Float64Array.from(off.slice(0, T[3]).flatMap((a, k) => [a, 0, k, 60])) });
  return { r, w, ops: r.ops ? unpack(r.ops) : [] };
}
const near = (a, b, t = 0.02) => Math.abs(a - b) <= t, at = (b, x, z, hx, hz) => near(b.cx, 500 + x) && near(b.cz, 500 + z) && [[b.hl, b.hw], [b.hw, b.hl]].some(([p, q]) => near(p, hx) && near(q, hz));
const fails = (f, re) => { try { f(); return 'nothing was wrong'; } catch (e) { return re.test(e.message) ? '' : `said: ${e.message}`; } };

export async function runCase({ id }) {
  const out = [], put = (name, ok, why = '') => out.push({ name: `${id}: ${name}`, ok: !!ok, why: String(why) });
  if (id === 'built as the file says') {
    const F = open(FITS), t = build(F, 'tall'), l = build(F, 'low'), T = t.ops, L = l.ops, say = (O) => JSON.stringify(O.map((o) => [o.b, o.y0, o.y1, o.p.below ? 'below' : ''])).slice(0, 700);
    put('all of it there', F.all(0, LOW) && F.all(0, TALL) && !t.r.err && !l.r.err && !t.r.page, t.r.err || l.r.err);
    /* the tower over the road: its ground 11 and 12, so its top at 11.5 + 60 */
    put('over a road: from its underside up', T.some((o) => at(o.b, -77.5, -80, 17.5, 20) && near(o.y0, 18.5) && near(o.y1, 71.5)), say(T)); put('over a road: what stands on the ground, up to the underside', T.some((o) => o.p.below && at(o.b, -90, -80, 5, 20) && near(o.y0, 10) && near(o.y1, 18.5)), say(T));
    put('over a road: its platform and its column', T.some((o) => at(o.b, -59, -78, 1, 2) && near(o.y0, 18.5) && near(o.y1, 19.8)) && T.some((o) => at(o.b, -59, -78, 0.65, 0.65) && near(o.y0, 8.5) && near(o.y1, 18.5)), say(T));
    put('the box round it, whatever the file says (only what stands under one over a road has boxes in the file)', T.some((o) => at(o.b, -185, 15, 15, 15) && near(o.y1, 50)), say(T));
    put('moved, on the ground it was given', L.some((o) => at(o.b, 113, 115, 10, 15) && near(o.y0, 4.5) && near(o.y1, 17.75)), say(L)); put('left out', !L.some((o) => at(o.b, 210, 210, 10, 10)), say(L)); put('under a bridge: no higher than it may be', L.some((o) => at(o.b, 10, 210, 10, 10) && near(o.y1, 14)), say(L));
    /* the drawing: every corner inside what the file says of the ground below the underside */
    { const c = l.r.cells[0], P = c.a.position; let low = Infinity, x0 = Infinity; const n = P.length / c.n; for (let k = 0; k < P.length; k += n) { const x = P[k] / 16 + c.cx - 500, y = P[k + 1] / 16; if (x > 90 && x < 130) { x0 = Math.min(x0, x); low = Math.min(low, y); } } put('drawn where it was moved to', near(x0, 103, 0.7) && x0 > 102, `from ${x0}, ${low}`); }
    const half = build(open([null, null, null, FITS[3], null], CITY, []), 'low'), none = build(null, 'low'); put('nothing said of a building, or no file: an error', !!half.r.err && !!none.r.err && !half.ops.length, `${half.r.err}; ${none.r.err}`); const bare = open(Array(5).fill(null), CITY, []); put('nothing said of a tile: nothing handed over', bare.tile(0, head(CITY)[1]) === null && !bare.all(0, LOW));
  }
  if (id === 'stoops on a slope') { /* a brownstone 8 m wide whose floor is `down` over the lowest ground at its foot: the relief's stoop (kern/cityRelief.h) */
    const w = inPlace('city'); w({ type: 'init', hdr: head(CITY)[0], qn: 'high', water: null, hole: null, masts: [], helipads: [], fac: [], cut: true }); const at = {};
    for (const down of [0, 0.25, 0.5, 0.75, 1, 3.5]) {
      const rd = Float64Array.from([11, 0, 4, 0, 1, 1, 20, 34, 35, 1, 0, 20, 3, 0, 0, 15, 0, 0, 7, 20 - down, CELLS.BROWN_WIN, 0x5a3a2c, 2.6, 0, 1, 0, 1, 0, 3, 0, NaN, 0, 0, 0, 0, 0, 0, /* its outline, its street walls */ 0, 0, 8, 0, 8, 15, 0, 15, 1, 0, 0, 0]);
      const [r] = w({ type: 'rel', id: 1, jobs: [{ x: 0, z: 0, fe: true, signs: true, max: 2, rd, lvs: Uint8Array.of(2) }] }), o = r.outs?.[0], ys = new Set(); if (r.err || !o) { put('built', false, r.err || 'nothing'); return out; }
      const p = o.a?.position || o.pos, st = p.length / o.n; for (let k = 0; k < p.length; k += st) { const y = p[k + 1] / 16; if (y < 21.75) ys.add(y); } at[down] = { n: r.RS.rStoop || 0, ys: [...ys].sort((a, b) => a - b) };
    }
    const say = JSON.stringify(at), step = (d) => { const L = at[d].ys.filter((y) => y <= 21.7); return Math.max(...L.slice(1).map((y, k) => y - L[k])); };
    put('its steps go down to the ground, none higher than a step', [0, 0.25, 0.5].every((d) => at[d].n === 1 && Math.abs(at[d].ys[0] - (20 - d)) < 0.07 && step(d) < 0.32), say); /* (a front whose ground is further off than that has stretches of its own, and its stoops stand on them: lower ground than that is behind the house) */ put('no deeper than the ground before a front with no stretches can be', [0.75, 1, 3.5].every((d) => at[d].n === 1 && Math.abs(at[d].ys[0] - 19.5) < 0.07), say);
  }
  if (id.startsWith('on a slope')) { const qn = id.split(': ')[1];
    /* a row of buildings of every kind, each on one street wall 24 m long (its right side, from low z to high: the game goes round it the other way), the ground before it falling 5 m; the same with that ground level, and with no word of it */
    const BL = [], base = 40, at_ = (t) => 1.5 - 5 * t; for (let k = 0; k < 48; k++) BL.push({ P: rect(-460 + (k % 12) * 76, -300 + (k / 12 | 0) * 90, 18, 24), top: [9, 13, 17, 26][k & 3], g0: base, kind: [1, 3, 4, 5, 6, 7][k % 6] });
    const raw = city([{ i: 0, j: 0, tall: [], low: BL }]), F = (walk) => open(BL.map(() => ({ walls: [1, 0, 0, 0], ...(walk ? { walk: [walk] } : {}) })), raw, [0, 0, 1, 0, 2, 0, 0, 1, 1, 1, 2, 1, 0, 2, 1, 2, 2, 2]), go = (walk) => build(F(walk), 'low', { raw, qn });
    const slope = go([[0, at_(0)], [0.4, at_(0.4)], [1, at_(1)]]), level = go([]), none = go(null); put('built', !slope.r.err && !level.r.err && !none.r.err, slope.r.err || level.r.err || none.r.err); if (slope.r.err || level.r.err || none.r.err) return out;
    const buf = (o) => JSON.stringify(o.r.cells.map((c) => Array.from(c.a.position))); put('the ground at the floor: as with no word of it', buf(level) === buf(none));
    /* the street walls' triangles, each building's: along the wall (m from its corner 0), height, whether of the ground floor's kind */
    const walls = (o, cells = o.r.cells) => { const W = BL.map(() => []); for (const c of cells) { const P = c.a.position, n = P.length / c.n, I = c.I, A = c.a.atl; for (let q = 0; q < I.length; q += 3) { const v = [0, 1, 2].map((k) => { const i = I[q + k]; return [P[i * n] / 16 + c.cx - 500, P[i * n + 1] / 16, P[i * n + 2] / 16 + c.cz - 500, A[i * 4]]; });
      for (const [b, B_] of BL.entries()) { const [x, z] = B_.P[0]; if (v.every((p) => Math.abs(p[0] - x - 18) < 0.04 && p[2] > z - 0.05 && p[2] < z + 24.05)) W[b].push(v.map((p) => [p[2] - z, p[1], p[3] >= NCELL])); } } } return W; };
    const S = walls(slope), N = walls(level), side = (T, x, y) => T.map((a, k) => { const b = T[(k + 1) % 3]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); }), over = (L, x, y) => L.filter((T) => { const s = side(T, x, y); return s.every((v) => v >= 0) || s.every((v) => v <= 0); }).length;
    /* (twice: more than the 6 cm the upper wall is let down over the stretches) */
    const whole = (S, N) => { let bad = '', stepped = 0, seen = 0; S.forEach((L, b) => { if (!L.length) { bad ||= `${b}: no wall`; return; } const top = Math.max(...L.flat().map((p) => p[1])); for (let x = 0.33; x < 24; x += 0.71) for (let y = base - 5.283; y < top - 0.1; y += 0.43) { seen++; const n = over(L, x, y), m = over(N[b], x, y); if ((n < 1 && y > base + Math.max(-3, at_(x / 24)) + 0.05) || (m < 1 && y > base) || m > 1 || (n > 1 && over(L, x, y - 0.07) > 1 && over(L, x, y + 0.07) > 1)) bad ||= `${b}: ${n} pieces at ${x.toFixed(2)}, ${y.toFixed(2)}, on the level ${m}`; } if (new Set(L.flat().map((p) => p[1])).size > new Set(N[b].flat().map((p) => p[1])).size) stepped++; }); return { bad, stepped, seen }; }, { bad, stepped, seen } = whole(S, N);
    /* the same buildings, tall ones: the group's near list and what their low tile has of them are the whole wall together; the group's far quads are it alone, without a step */
    { const R2 = city([{ i: 0, j: 0, tall: BL, low: [{ P: rect(420, 420, 12, 12), top: 9, g0: base, kind: 5 }] }]), F2 = (walk) => open([...BL.map(() => ({ walls: [1, 0, 0, 0], ...(walk ? { walk: [walk] } : {}) })), { walls: [0, 0, 0, 0] }], R2, [0, 0, 1, 0, 2, 0, 0, 1, 1, 1, 2, 1, 0, 2, 1, 2, 2, 2]), W2 = [[0, at_(0)], [0.4, at_(0.4)], [1, at_(1)]], T = build(F2(W2), 'tall', { raw: R2, qn }), T0 = build(F2([]), 'tall', { raw: R2, qn }), B = build(F2(W2), 'low', { raw: R2, qn });
      const why = T.r.err || T0.r.err || B.r.err || (T.r.A.chunked && 'in several meshes'); put('tall ones built', !why, why); if (!why) { const m = (o, I) => ({ a: o.r.A.meshes[0].a, n: o.r.A.meshes[0].n, cx: o.r.M.cx, cz: o.r.M.cz, I }), A = T.r.A, near = m(T, A.I.slice(0, A.all)), feet = B.r.cells.filter((c) => c.foot.length).map((c) => ({ ...c, I: c.I.slice(c.np - c.pb, c.np + c.cb) })), N2 = walls(0, [m(T0, T0.r.A.I.slice(0, T0.r.A.all))]);
        const a = whole(walls(0, [near, ...feet]), N2), b = whole(walls(0, [m(T, A.I.slice(A.all))]).map((L, k) => (L.length ? L : N2[k])), N2), un = feet.reduce((n, c) => n + c.foot.length / 6, 0); put('tall: each wall whole with its low tile', !a.bad && a.seen > 1000 && a.stepped > BL.length * 0.7, a.bad || `${a.stepped} in steps`); put('tall: far off a whole plain wall, from the ground', !b.bad && !b.stepped, b.bad || `${b.stepped} in steps`); put('tall: their ground floors in the low tile', un > BL.length * 0.7 && A.foot.length === feet.length, `${un} of ${BL.length}, ${A.foot.length} cells, ${feet.length}`);
        put('tall: nothing of the tile\'s own among them', feet.every((c) => { const I = new Set(c.I), V = new Uint8Array(c.n); for (let k = 0; k < c.foot.length; k += 6) V.fill(1, c.foot[k + 3], c.foot[k + 3] + c.foot[k + 4]); const all = B.r.cells.find((q) => q.ck === c.ck), rest = [...all.I.slice(0, c.np - c.pb), ...all.I.slice(c.np + c.cb)]; return [...I].every((v) => V[v]) && rest.every((v) => !V[v]); }), ''); } }
    put('each wall whole: no gap, nothing twice', !bad && seen > 1000, bad || seen); put('most of them in steps', stepped > BL.length * 0.7, `${stepped} of ${BL.length}`);
    /* shops: every sign over its own shop, and the shop's floor at the sidewalk at its door; awnings and piers no lower than that ground */
    const rds = slope.r.cells.map((c) => c.rd).filter((d) => d?.length); if (rds.length) { const rd = Float64Array.from(rds.flatMap((d) => [...d])), lv = { medium: 2, high: 2, ultra: 3 }[qn], n = reliefList(rd).length, [o] = slope.w({ type: 'rel', id: 1, jobs: [{ x: 500, z: 500, rd, lvs: new Uint8Array(n).fill(lv), fe: lv > 1, signs: true, max: lv }] }); put('relief built', !o.err, o.err);
      const G = o.outs?.[0]?.signs ?? [], off = []; let shops = 0; for (let q = 0; q < G.length; q += 10) { shops++; const [, z1, , z2, a, z, y0] = G.slice(q, q + 10), B_ = BL.find((R) => Math.abs(R.P[0][0] + 518 - G[q]) < 0.1 && G[q + 1] > R.P[0][1] + 499 && G[q + 1] < R.P[0][1] + 525), t = (m) => ((z1 + (Math.sign(z2 - z1) * m)) - 500 - B_.P[0][1]) / 24, g = [at_(t(a)), at_(t(z))].map((v) => v + base), fl = y0 - 3.2; if (fl < Math.min(...g) - 0.2 || fl > Math.max(...g) + 0.2) off.push([fl, ...g].map((v) => v.toFixed(2)).join(' ')); }
      put('shop signs at their shops\' own levels', lv < 2 ? !shops : shops > 12 && !off.length, `${shops} shops; ${off.slice(0, 4).join('; ')}`); }
    else put('no relief at Low', qn === 'low', '');
  }
  if (id === 'on streets like the old ones') { /* the same building by a fit of the new streets and by one of the old: 1.37 m up in cm (WRITE.g takes quarter metres), its street wall from 3 m under its ground, not from the shop fronts' floor */
    const OUT = { bits: 16 }, one = (f) => build(open([null, null, f, OUT, OUT], CITY, []), 'low'), foot = (b) => { let y = Infinity; for (const c of b.r.cells) { const P = c.a.position, n = P.length / c.n; for (let k = 0; k < P.length; k += n) if (Math.abs(P[k] / 16 + c.cx - 500 - 110) < 11 && Math.abs(P[k + 2] / 16 + c.cz - 500 - 115) < 16) y = Math.min(y, P[k + 1] / 16); } return y; };
    const a = one({ g: [1.5, 1.5], walls: [1, 1, 1, 1] }), b = one({ bits: PLAIN, g: [137 / 4, 137 / 4], walls: [1, 1, 1, 1] }), box = (t, y) => t.ops.some((o) => at(o.b, 110, 115, 10, 15) && near(o.y0, y)); put('its ground to the centimetre', box(a, 5.5) && box(b, 5.37), JSON.stringify(b.ops.map((o) => [o.b, o.y0]))); put('its street wall goes down into the ground', near(foot(b), 3.37, 0.04) && foot(a) > 6, `${foot(b)}, one fitted to the new streets ${foot(a)}`);
    /* the file apart and together, and carried over */
    const F = open(FITS), L = split(F, 0), same = joined(L).equals(Buffer.from(F.tile(0, head(CITY)[1]))); put('taken apart and put together: the same bytes', same && L.length === 5 && L.every(Boolean));
    const T = mkdtempSync(tmpdir() + '/fits-'), to = (d, f) => { mkdirSync(`${T}/${d}`); const G = open(f, CITY, []); G.P.need(0, G.P.out.length); writeFileSync(`${T}/${d}/buildings.gz`, fitsBytes(G.hdr, [joined(split(G, 0))], G.hdr.tiles)); }, old = { bits: PLAIN, g: [30, 31], walls: [0, 1, 0, 0] };
    try { to('new', [FITS[0], null, FITS[2], null, null]); to('was', [old, old, old, FITS[3], old]); execFileSync(process.execPath, [REPO + 'tools/bake/fits_keep.mjs', T + '/new', T + '/was']); const N = split(new CityFits(new Uint8Array(readFileSync(T + '/new/buildings.gz'))), 0), m = N.map((e) => e && (e.m & PLAIN ? 'kept' : 'new')); put('carried over: those the new bake has not, and only ones on such streets', JSON.stringify(m) === '["new","kept","new",null,"kept"]', JSON.stringify(m)); } finally { rmSync(T, { recursive: true }); }
  }
  if (id === 'shops where the records have them') { /* four houses in a row, 20 m along the street: an office the records say has no shop, flats with a pharmacy at one end and a laundry at the other, an office nothing is said of, one storey of shops */
    const L = [{ kind: 5, top: 12 }, { kind: 1, top: 12 }, { kind: 5, top: 12 }, { kind: 1, top: 5 }].map((q, k) => ({ P: rect(k * 40, 0, 12, 24), g0: 5, ...q })), raw = city([{ i: 0, j: 0, tall: [], low: L }]), G = open(L.map(() => ({ walls: [1, 0, 0, 0] })), raw, []); G.P.need(0, G.P.out.length);
    const said = split(G, 0), S = [[1], [4, 6, 0, 4, 7, 0, 20], [0], [3, 1, 0, 10]]; said.forEach((e, k) => { e.c[SHOPS] = Buffer.from(S[k]); }); const F = new CityFits(new Uint8Array(fitsBytes(G.hdr, [joined(said)], [joined(said).length, ...G.hdr.tiles.slice(1)]))), b = build(F, 'low', { raw, qn: 'medium' }); put('built', !b.r.err, b.r.err); if (b.r.err) return out;
    const rd = Float64Array.from(b.r.cells.flatMap((c) => [...(c.rd || [])])), [o] = b.w({ type: 'rel', id: 1, jobs: [{ x: 500, z: 500, rd, lvs: new Uint8Array(reliefList(rd).length).fill(2), fe: true, signs: true, max: 2 }] }), g = o.outs?.[0]?.signs ?? [], at = [[], [], [], []]; for (let q = 0; q < g.length; q += 10) { const along = Math.sign(g[q + 3] - g[q + 1]) * (g[q + 4] + g[q + 5]) / 2 + g[q + 1] - 500; at[Math.round((g[q] - 500) / 40)]?.push([Math.round(along), g[q + 9]]); } at.forEach((v) => v.sort((p, q) => p[0] - q[0])); const say = JSON.stringify(at);
    put('none where there are none', !at[0].length, say); put('each of its kind, at its own end', at[1].length >= 2 && at[1][0][1] === 6 && at[1].at(-1)[1] === 7, say); put('by chance where nothing is said', at[2].length > 1 && at[2].every(([, k]) => k > 0 && k < 19), say); put('shops one storey high', at[3].length > 1 && at[3].some(([, k]) => k === 1), say);
  }
  if (id === 'one look a building') { /* four pieces the map has in one outline (brick, of the 1920s): a base, a tower whose bottom hangs 3 m over it, which the streets' bake let down to the ground, one wholly inside the base, a wing; and a house of its own */
    const P = [{ P: rect(100, 100, 40, 40), top: 15, g0: 5, flags: 1 }, { P: rect(110, 110, 20, 20), top: 40, mh: 18, g0: 5, flags: 1 }, { P: rect(112, 112, 10, 10), top: 12, g0: 5, flags: 1 }, { P: rect(140, 100, 20, 40), top: 9, g0: 5, flags: 1 }, { P: rect(300, 300, 20, 20), top: 12, g0: 5 }], raw = city([{ i: 0, j: 0, tall: [], low: P }]);
    const T = mkdtempSync(tmpdir() + '/looks-'), run = () => { execFileSync(process.execPath, [REPO + 'tools/bake/looks.mjs', T, '--city', T + '/city.gz', '--of', T + '/of.gz']); return readFileSync(T + '/buildings.gz'); };
    try {
      const G = open([{}, { base: 0 }, {}, {}, {}], raw, []); G.P.need(0, G.P.out.length); writeFileSync(T + '/buildings.gz', fitsBytes(G.hdr, [joined(split(G, 0))], G.hdr.tiles)); writeFileSync(T + '/city.gz', gzipSync(raw)); writeFileSync(T + '/of.gz', gzipSync(JSON.stringify([[5, 3, -1, 2, 160, ...rect(600, 600, 60, 40).flat().map((v) => v * 10)]])));
      const was = build(G, 'low', { raw }), z = run(), again = run(), F = new CityFits(new Uint8Array(z)), now = build(F, 'low', { raw }), of = (b) => b.ops.filter((o) => o.p.look).map((o) => ({ x: Math.round(o.b.cx - 500), y0: o.y0, l: JSON.stringify(o.p.look) })), mine = (b) => of(b).filter((o) => o.x < 200), walls = (b) => new Set(mine(b).map((o) => { const l = JSON.parse(o.l); return l.cell + ' ' + l.col; }));
      put('all its pieces the same walls', walls(now).size === 1 && walls(was).size > 1, `${[...walls(was)]} -> ${[...walls(now)]}`); put('the one inside another left out', mine(was).length === 4 && mine(now).length === 3, `${mine(was).length} -> ${mine(now).length}`);
      const tower = (b) => mine(b).filter((o) => o.x === 120).map((o) => o.y0); put('the tower stops on the base', tower(now).some((y) => near(y, 20)), `${tower(was)} -> ${tower(now)}`); put('a house of its own is as it was', JSON.stringify(of(was).filter((o) => o.x > 200)) === JSON.stringify(of(now).filter((o) => o.x > 200)) && of(now).some((o) => o.x > 200)); put('done twice: the same file', z.equals(again));
    } finally { rmSync(T, { recursive: true }); }
  }
  if (id === 'broken files') {
    const whole = bake(CITY, FITS), put_ = (raw, s = sq) => fitsFile(raw, CITY, s); const is = (name, f, re) => { const w = fails(f, re); put(name, !w, w); };
    is('another version', () => put_(bake(CITY, FITS, { v: 2 })), /format 2, not 4/); is('another city', () => put_(bake(CITY, FITS, { city: '01234567' })), /made for city.bin 01234567/); is('cut short', () => put_(whole.subarray(0, whole.length - 3)), /bytes, not/); is('not one at all', () => put_(Buffer.from('nothing of the kind here')), /not a file/);
    is('a building too few', () => put_(bake(CITY, FITS.slice(0, 4))), /4 buildings/); is('a column that ends too soon', () => put_(bake(CITY, FITS.slice(0, 4), { n: 5 })), /ends inside tile 0/); is('one too many', () => put_(bake(CITY, [...FITS, FITS[0]], { n: 5 })), /bytes over/); is('a building on a square left out', () => put_(bake(CITY, [...FITS.slice(0, 4), null])), /1 buildings on the squares are not in it/);
    const f = put_(whole), z = (g) => { const b = Buffer.from(f.body); g(b); return new Uint8Array(pack(b, f.cuts)); }, F = new CityFits(z(() => {}));
    is('the game: another version', () => new CityFits(z((b) => { b.write('"v":4', b.indexOf('"v":6')); })), /format 4, this game reads 6/); is('the game: another file', () => new CityFits(z((b) => { b.write('SKF1'); })), /not a file of buildings/); is('the game: squares it is not of', () => F.covers({ n: [...sq, 9, 9] }), /1 squares it is not of/); is('the game: another city', () => F.of({ tiles: [[0, 0, 0, 2, 2]] }), /made for a city of 5/);
    is('the game: a tile\'s records are others', () => { const W = head(CITY)[1].slice(); W[2]++; new CityFits(z(() => {})).tile(0, W); }, /another city.bin/); let why = ''; try { await withFits({ index: { n: [0, 0] }, dir: 'x/' }); } catch (e) { why = e.message; } put('the game: squares and no buildings named', /the index names none/.test(why), why);
    { const [H, W] = head(CITY), fit = F.tile(0, W); fit[fit.length - 1] ^= 1; new DataView(fit.buffer).setUint32(0, 8, true); const r = build({ tile: () => fit }, 'low'); put('the builder: a part that isn\'t its tile\'s', /aren't its own/.test(r.r.err || ''), r.r.err || 'built'); void H; }
  }
  if (id === 'the baked file') {
    const raw = gunzipSync(readFileSync(REPO + 'assets/real/nyc/city.bin.gz')), [H, U] = head(raw), F = new CityFits(new Uint8Array(readFileSync(REAL + 'buildings.gz'))).of(H), S = new Int16Array(U.buffer), far = farFits(REAL, H, U); let n = 0, cut = 0, bad = '', out_ = 0, walks = 0, pieces = 0, quiet = 0, shopped = 0; const whole = new Map(), kinds = new Set();
    H.tiles.forEach((t, i) => {
      const f = F.tile(i, new Uint16Array(U.subarray(t[2], H.tiles[i + 1]?.[2] ?? U.length))), v = f && new DataView(f.buffer), p = [], e = []; if (f) { let a = 48; for (let c = 0; c < 12; c++) { p.push(a); a += v.getUint32(c * 4, true); e.push(a); } } const mx = H.x0 + (t[0] + 0.5) * H.tile, mz = H.z0 + (t[1] + 0.5) * H.tile; let o = t[2];
      const ring = (c) => { const k = v.getUint16(p[c], true), L = []; p[c] += 2; let x = 0, z = 0; for (let q = 0; q < k; q++) { if (q) { x += v.getInt16(p[c], true); z += v.getInt16(p[c] + 2, true); p[c] += 4; } else { x = v.getInt32(p[c], true); z = v.getInt32(p[c] + 4, true); p[c] += 8; } L.push([mx + x / 100, mz + z / 100]); } return L; }, rings = (c) => Array.from({ length: f[p[c]++] }, () => ring(c));
      for (let r = 0; r < t[3] + t[4]; r++) {
        const k = U[o] & 4095, nh = U[o] >> 12, P = []; let q = o + 10, x = 0, z = 0; for (let a = 0; a < k; a++) { x += S[q++]; z += S[q++]; P.push([mx + x / H.q, mz + z / H.q]); } for (let h = 0; h < nh; h++) q += 1 + 2 * U[q]; o = q; const R = { P, holes: [], g0: 0, g1: 0 }, kept = far.next(R); if (!f) { bad ||= `${i}: nothing there`; continue; }
        const m = v.getUint16(p[0], true); p[0] += 2; if (m) n++; if (!m) bad ||= `${i}, ${r}: nothing said of it`; let g = [0, 0], C = null, cap = Infinity; if (m & 2) { g = [0, 2].map((q) => v.getInt16(p[1] + q, true) / (m & PLAIN ? 100 : 4)); p[1] += 4; } if (m & 4) { C = ring(2); rings(2); cut++; } if (m & 8) { p[3] += 4; rings(3); rings(3); p[3] += 1 + 12 * f[p[3]]; } if (m & 32) { cap = v.getInt16(p[4], true) / 4; p[4] += 2; } if (m & 64) p[5]++; if (m & 2048) p[6] += 4; if (m & 128) { const w = v.getUint16(p[7], true); if (m & 8192) for (let k = 0; k < w; k++) if (f[p[7] + 2 + (k >> 3)] >> (k & 7) & 1) { const n = f[p[9]]; p[9] += n < 2 ? 1 + n : 2 * n - 1; walks++; } if (C && w !== C.length) bad ||= `${i}, ${r}: ${w} walls, ${C.length} corners`; p[7] += 2 + ((w + 7) >> 3); const s = f[p[11]++]; if (s === 1) quiet++; else if (s > 2) { shopped++; for (let k = 2; k < s; k++, p[11] += 3) { kinds.add(f[p[11]]); if (f[p[11]] > 18) bad ||= `${i}, ${r}: a shop of kind ${f[p[11]]}`; } } else if (s === 2) bad ||= `${i}, ${r}: shops, but none`; } if (m & 4096) p[8] += 1 + 14 * f[p[8]];
        if (m & 32768) { const w = R.whole; pieces++; whole.set(w.o, (whole.get(w.o) || 0) + 1); if (w.o !== v.getUint32(p[10], true) || w.col !== v.getUint16(p[10] + 6, true) || !(w.top > 0) || w.kind > 7) bad ||= `${i}, ${r}: as a whole ${JSON.stringify(w)}`; p[10] += 14; } else if (R.whole) bad ||= `${i}, ${r}: a whole of nothing`;
        if (kept === !!(m & 16) || R.cap !== cap || Math.abs(R.g0 - g[0]) + Math.abs(R.g1 - g[1]) > 1e-9 || (C ? R.P.length !== C.length || R.P.some((a, b) => Math.hypot(a[0] - C[b][0], a[1] - C[b][1]) > 1e-6) : R.P !== P)) bad ||= `${i}, ${r}`; if (!kept) out_++;
      }
      if (f && p.some((a, c) => a !== e[c])) bad ||= `${i}: ${p} not ${e}`;
    });
    put('every building of the city in it', H.tiles.every((t, i) => F.all(i, LOW) && F.all(i, TALL)) && JSON.parse(readFileSync(REPO + 'assets/real/nyc/squares.json', 'utf8')).every === true); put('read here and by the game: the same', !bad && n > 0 && walks > 0, bad || `${n} buildings, ${cut} cut or moved, ${out_} left out, ${walks} walls with the ground before them`);
    put('the city\'s shops: some buildings have them, most have none, every kind there is', shopped > 40000 && quiet > shopped * 5 && kinds.size >= 18, `${shopped} with, ${quiet} without; ${kinds.size} kinds`);
    put('the buildings the map has in pieces: one look each', whole.size > 4000 && pieces > 18000 && Math.max(...whole.values()) < 400, `${whole.size} buildings of ${pieces} pieces, at most ${Math.max(...whole.values())}`);
  }
  if (id === 'the tall ones far off') { /* York Avenue's group of tiles, its walls in steps, in several meshes: every number in the lists the page draws (near, far, and the far copies' as src/realCity.js farFinish puts them) is a corner of the mesh it's for */
    const raw = gunzipSync(readFileSync(REPO + 'assets/real/nyc/city.bin.gz')), [H, U] = head(raw), F = new CityFits(new Uint8Array(readFileSync(REAL + 'buildings.gz'))).of(H), NP = 24, gi = 5, gj = 10, cx = H.x0 + (gi + 0.5) * 2 * H.tile, cz = H.z0 + (gj + 0.5) * 2 * H.tile;
    let ord = 0; const recs = [], data = []; H.tiles.forEach((t, i) => { const mine = t[0] >> 1 === gi && t[1] >> 1 === gj, W = U.slice(t[2], H.tiles[i + 1]?.[2] ?? U.length); if (mine) { data.push([t, W, F.tile(i, W)]); let o = 0; for (let r = 0; r < t[3]; r++) { recs.push([o + t[2], i, ord + r, W[o + 2] / 4]); const nh = W[o] >> 12; let q = o + 10 + (W[o] & 4095) * 2; for (let h = 0; h < nh; h++) q += 1 + 2 * W[q]; o = q; } } ord += t[3]; }); recs.sort((a, b) => b[3] - a[3]);
    for (const qn of ['low', 'medium', 'high', 'ultra']) {
      const w = inPlace('city'); w({ type: 'init', hdr: H, qn, water: null, hole: null, masts: [], helipads: [], fac: [], cut: true }); const [r] = w({ id: 1, type: 'tall', data: data.map(([t, W, fit]) => ({ key: t[0] + ',' + t[1], off: t[2], data: W.slice(), fit: fit.slice() })), fac: [], patch: null, cx, cz, recs: Float64Array.from(recs.flat()) }); if (!r.A) { put(`${qn}: built`, false, r.err || r.why); continue; }
      const { A, pk } = r, all = A.map ? A.map.length : A.meshes[0].nN; let bad = '', far = 0, stepped = 0; for (const v of pk.str) stepped += v === 3;
      A.meshes.forEach((m, h) => { for (const v of m.X) if (v >= m.nN) bad ||= `mesh ${h}: ${v} of ${m.nN}`; const mine = m.cis && new Set(m.cis), L = []; for (let q = 0; q < pk.n && pk.prm[q * NP] >= 35; q++) if (!mine || mine.has(pk.prm[q * NP + 1])) L.push(q); if (!L.length) return;
        const cp = (o) => o.slice(), [f] = w({ type: 'far', id: 2, fac: [], groups: [{ gid: h + 1, data: { prm: cp(pk.prm), rings: cp(pk.rings), pts: cp(pk.pts), str: cp(pk.str), edges: cp(pk.edges), n: pk.n, I: cp(A.I) }, base: all, drop: true }], jobs: [{ gid: h + 1, ci: -1, recs: L, cx, cz, off: 0, size: m.room }] }), o = f.outs?.[0]; if (!o) { bad ||= f.err || 'no far copies'; return; }
        if (o.F.n > m.room || o.nL > m.lvN) bad ||= `mesh ${h}: ${o.F.n} corners in room for ${m.room}, ${o.nL} of ${m.lvN}`; for (let q = 0; q < o.nL; q++) { far++; const v = o.J[q], to = v >= all ? v - all + m.nN : A.map ? A.map[v] : v; if (!(to >= 0 && to < m.n)) bad ||= `mesh ${h}, far ${q}: ${to} of ${m.n}`; } });
      put(`${qn}: every corner is there`, !bad && far > 1000 && stepped > 100, bad || `${A.meshes.length} meshes, ${far} far, ${stepped} walls in steps`);
    }
  }
  return out;
}
