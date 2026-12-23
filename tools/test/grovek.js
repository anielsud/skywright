// Node suite: the trees and the grass round the camera as they're kept in C++ (kern/grove.h, src/groveK.js), against what plain loops over
// every cell say: which cells there are, the models, the nearer pictures and the chunks (every tree drawn once, in blocks whose boxes hold it), what
// is hit; the ground moved under them; cells that come back from a worker late; the grass's pages. Made-up trees: no place needed.
import { GroveK, LawnK, MOST } from '../../src/groveK.js';
import { CELL, STRIDE, TUFT } from '../../src/woodsK.js';
export const nodeSuite = { files: ['kern/grove.h', 'src/groveK.js', 'src/flora.js', 'tools/test/grovek.js'], headless: true };
export const cases = () => [{ id: 'low' }, { id: 'ultra' }, { id: 'late' }, { id: 'grass' }];
const rnd = (s) => () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
const LOOKS = [{ R: 4, H: 18, bR: 10, bY: 9, hit: true, small: false }, { R: 3, H: 12, bR: 7, bY: 6, hit: true, small: false }, { R: 1, H: 1.5, bR: 1.5, bY: 0.7, hit: false, small: true }, { R: 1.4, H: 0.9, bR: 1.6, bY: 0.4, hit: false, small: true }];
const high = (x, z) => 40 * Math.sin(x / 900) * Math.cos(z / 700);
function plants(c, dense, K) { // a cell's: K of them dense, a tenth sparse, the last few near-only
  const r = rnd(c.ci * 7919 + c.cj * 104729), nBase = Math.round(K / 10), nRest = dense ? 3 : 0, n = dense ? K + nRest : nBase, data = new Float32Array(n * STRIDE);
  for (let k = 0; k < n; k++) { const x = (c.ci + r() * 0.998 + 0.001) * CELL, z = (c.cj + r() * 0.998 + 0.001) * CELL; data.set([x, c.only ? -500 : high(x, z), z, 0.6 + r() * 0.8, Math.floor(r() * 4), r() * 6.28], k * STRIDE); }
  return { data, n, nBase, nRest };
}
const drawn = (c) => (c.dense ? c.n - (c.d < 700 ? 0 : c.nRest) : c.nBase), all = (c) => (c.dense ? c.n : c.nBase);
const name = (x, y, z, s) => `${x.toFixed(2)} ${y.toFixed(1)} ${z.toFixed(2)} ${Math.abs(s).toFixed(4)}`;
const sameList = (A, B) => { if (A.length !== B.length) return `${A.length}, not ${B.length}`; A.sort(); B.sort(); const k = A.findIndex((a, i) => a !== B[i]); return k < 0 ? '' : `${A[k]}, not ${B[k]}`; };
// a set's records in its blocks, in order, none left out, each inside its block's box and the set's
function blocksBad(p, w, box) {
  const u = new Uint32Array(p.blocks.buffer, p.blocks.byteOffset, p.nb * 8); let at = 0;
  for (let b = 0; b < p.nb; b++) { if (u[b * 8] !== at) return `block ${b} starts at ${u[b * 8]}, not ${at}`; const B = p.blocks.subarray(b * 8 + 2, b * 8 + 8), n = u[b * 8 + 1]; if (!n) return `block ${b} is empty`;
    for (let k = at; k < at + n; k++) for (let q = 0; q < 3; q++) { const v = p.rec[k * w + q]; if (v < B[q] || v > B[q + 3]) return `record ${k} is outside block ${b}`; if (Math.abs(v - box.center[q]) > box.half[q] + 0.01) return `record ${k} is outside the set's box`; } at += n; }
  return at === p.n ? '' : `${at} of ${p.n} in blocks`;
}
function make(G, K, stop = Infinity) { let n = 0; for (let c; n < stop && (c = G.next()) !== null;) if (c) { G.put(c.k, 0, plants(c, c.dense, K), c.dense, c.only); n++; } return n; }
// (what a layer holds of the chunks)
function drain(G, held) {
  let guard = 0, why = ''; const gone = () => { for (const k of G.gone()) if (!held.delete(k)) why ||= `chunk ${k} let go twice`; };
  for (;;) { const c = G.lump(); if (!c) { gone(); if (!G.busy || ++guard > 100) break; G.look(held.eye, held.lo); continue; } const d = c.d; gone(); const L = []; let w = '';
    for (let s = 0; s * MOST < d.n; s++) { const p = d.part(s); w ||= blocksBad(p, 8, d.box); for (let k = 0; k < p.n; k++) L.push([name(p.rec[k * 8], p.rec[k * 8 + 1], p.rec[k * 8 + 2], p.rec[k * 8 + 3]), p.rec[k * 8 + 3] < 0]); } const m = L.findIndex((l) => l[1]); if ((m < 0 ? d.n : m) !== d.m || L.slice(d.m).some((l) => !l[1])) w ||= 'the small things are not last'; why ||= w; held.set(c.k, { L: L.map((l) => l[0]), m: d.m }); }
  return why;
}

export async function runCase(c) {
  const out = [], add = (n, why, ok) => out.push({ name: `${c.id}: ${n}`, ok: !why, why: String(why || ok || '') });
  if (c.id === 'low' || c.id === 'ultra') {
    const U = c.id === 'ultra', T = U ? { reach: 9000, lo: 700, near: 220, models: 1200, tile: 5500 } : { reach: 5000, lo: 150, near: 0, tile: 5500 }, K = U ? 60 : 40, Rd = U ? 3000 : 2500, G = new GroveK(LOOKS, T), held = new Map(), bad = {}, b = (k, w) => { if (w) bad[k] ||= w; };
    const segs = 20, tiles = []; for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) if (!(i >= -2 && i <= 1 && j >= -2 && j <= 1)) { const t = { i, j, x0: i * 5500, z0: j * 5500, st: 275, segs, n: segs + 1, H: new Float32Array((segs + 1) ** 2) }; for (let q = 0; q <= segs; q++) for (let p = 0; p <= segs; p++) t.H[q * (segs + 1) + p] = high(t.x0 + p * 275, t.z0 + q * 275); tiles.push(t); G.tile(t, true); }
    const street = []; for (let i = -60; i < 60; i += 3) for (let j = -60; j < 60; j += 4) street.push(i + ',' + j); G.street(street); const S = new Set(street); let trees = 0, near = 0, hits = 0, ms = 0, frames = 0, tm = performance.now();
    held.lo = T.lo; const path = [[0, 0], [160, 40], [900, 300], [4000, 1200], [8000, 2000], [8400, -3000], [2000, -7000], [0, 0]];
    for (const [x, z] of path) {
      const eye = (held.eye = { x, y: 120, z }); tm = performance.now(); G.plan(x, z, Rd, T.reach * 0.6, T.reach); make(G, K); ms += performance.now() - tm; let M = null; for (let k = 0; k < 40; k++) { G.look(eye, T.lo); const m = G.models(); if (m) M = m.map((d) => ({ ...d, rec: d.rec.slice(), w: d.nb ? blocksBad(d, 12, d.box) : '', nb: d.nb })); frames++; } const cut = G.cut;
      G.look(eye, T.lo); const N = (G.fresh(), G.look(eye, T.lo), G.models()).map((d) => ({ a: d.a, b: d.b, n: d.n, rec: d.rec.slice(), w: d.nb ? blocksBad(d, 12, d.box) : '', nb: d.nb })), cut2 = G.cut; b('models', M && Math.abs(cut - cut2) > (U ? 700 : 0) ? `the reach went from ${cut} to ${cut2}` : ''); held.clear();
      const cells = new Map([...G.cells()].map((q) => [q.key, q])), want = []; for (let i = Math.floor((x - T.reach) / CELL); i <= (x + T.reach) / CELL; i++) for (let j = Math.floor((z - T.reach) / CELL); j <= (z + T.reach) / CELL; j++) { const d = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z), only = d > T.reach * 0.6; if (d <= T.reach && (!only || S.has(i + ',' + j))) want.push([i + ',' + j, d < Rd, only]); }
      for (const [k, dense, only] of want) { const q = cells.get(k); if (!q || !q.data || q.dense !== dense || q.only !== only) { b('cells', `${k} is ${q ? `${q.data ? 'made' : 'empty'}, dense ${q.dense}, only ${q.only}` : 'missing'}`); break; } }
      for (const q of cells.values()) if (q.d > T.reach * 1.05) b('cells', `${q.key} kept at ${q.d}`);
      // the models
      const r2 = (cut2 + (U ? 45 : 20) + 15) ** 2, n1 = Math.min(T.near, cut2 * 0.7) ** 2, sets = Array.from({ length: LOOKS.length * 2 }, () => []); let inReach = 0;
      for (const q of cells.values()) if (q.data) for (let k = 0; k < all(q); k++) { const o = q.data.subarray(k * STRIDE, k * STRIDE + STRIDE), d = (o[0] - x) ** 2 + (o[1] - 120) ** 2 + (o[2] - z) ** 2; if (d <= r2) { sets[o[4] * 2 + (d < n1 ? 1 : 0)].push(name(...o)); inReach++; } }
      for (const d of N) { const L = Array.from({ length: d.n }, (_, k) => name(...d.rec.subarray(k * 12, k * 12 + 4))); near += d.n; b('models', d.w || (U && d.n && !d.nb ? 'no blocks' : '') || sameList(L, sets[d.a * 2 + d.b])); if (!U) for (let k = 1, a = 0; k < d.n; k++) { const e = Math.hypot(d.rec[k * 12] - x, d.rec[k * 12 + 1] - 120, d.rec[k * 12 + 2] - z); if (e < a - 0.2) b('models', 'not nearest first'); a = Math.max(a, e); } for (let k = 0; k < d.n; k++) { const o = d.rec.subarray(k * 12, k * 12 + 12); if (Math.abs(Math.hypot(o[4], o[5]) - o[3]) > 1e-3 || !(o[7] >= 0.82 && o[7] <= 1.18)) b('models', `a record ${[...o]}`); } }
      if (U && inReach > T.models * 3) b('models', `${inReach} models, where ${T.models} are wanted`);
      // the nearer pictures
      const P = [], Pw = []; for (const d of G.stands()) { let a = 0; for (let k = 0; k < d.n; k++) { const o = d.rec.subarray(k * 8, k * 8 + 8), e = Math.hypot(o[0] - x, o[1] - 120, o[2] - z); P.push(name(...o)); if (e < a - 18) b('stands', 'not front to back'); a = Math.max(a, e); for (let q = 0; q < 3; q++) if (Math.abs(o[q] - d.box.center[q]) > d.box.half[q] + 0.01) b('stands', 'outside its box'); } }
      for (const q of cells.values()) if (q.data) for (let k = 0; k < drawn(q); k++) { const o = q.data.subarray(k * STRIDE); if ((o[0] - x) ** 2 + (o[1] - 120) ** 2 + (o[2] - z) ** 2 <= 850 ** 2) Pw.push(name(o[0], o[1], o[2], o[3])); } b('stands', sameList(P, Pw));
      // the chunks: every tree once
      b('chunks', drain(G, held)); const A = [], B = []; for (const h of held.values()) for (const l of h.L) A.push(l); for (const q of cells.values()) if (q.data) for (let k = 0; k < drawn(q); k++) { const o = q.data.subarray(k * STRIDE); B.push(name(o[0], o[1], o[2], o[3])); } trees = Math.max(trees, B.length); b('chunks', sameList(A, B));
      G.place(); let far = 0; for (const [k, h] of held) { const l = G.lumpIs(k); if (l.n !== h.L.length && l.n !== h.m) b('chunks', `chunk ${k} draws ${l.n} of ${h.L.length}`); far += l.n < h.L.length; } if (T.reach > 6000 && !far) b('chunks', 'no far chunk leaves its small things out');
      // what's hit, and the trunks
      for (const q of cells.values()) { if (!q.data || q.d > 1500) continue; const o = q.data, l = LOOKS[o[4]], at = [0, 0, 0, 0, 0], k = G.hit(o[0], o[1] + 0.5, o[2], 0, at); let w = -1; for (let i = 0; i < all(q); i++) { const p = o.subarray(i * STRIDE), v = LOOKS[p[4]], R = Math.max(1.2, v.R * p[3] * 0.5); if (v.hit && (o[0] - p[0]) ** 2 + (o[2] - p[2]) ** 2 <= R * R && o[1] + 0.5 > p[1] && o[1] + 0.5 < p[1] + v.H * p[3]) { w = i; break; } } if (k !== w) b('hit', `${q.key}: ${k}, not ${w}`); if (l.hit) hits++; }
      { const L = [], W = [], t = G.trunks(x, z, 400); for (let k = 0; k < t.length; k += 8) L.push(`${t[k].toFixed(2)} ${t[k + 2].toFixed(2)} ${t[k + 3].toFixed(3)} ${t[k + 5]},${t[k + 6]}:${t[k + 7]}`); for (const q of cells.values()) if (q.data) for (let k = 0; k < all(q); k++) { const p = q.data.subarray(k * STRIDE), v = LOOKS[p[4]], r = Math.min(0.5, Math.max(0.12, v.R * p[3] * 0.07)); if (v.hit && Math.hypot(p[0] - x, p[2] - z) <= 400 + r) W.push(`${p[0].toFixed(2)} ${p[2].toFixed(2)} ${r.toFixed(3)} ${q.key}:${k}`); } b('hit', sameList(L, W)); }
    }
    add('the cells there should be, dense or not', bad.cells, `${path.length} places, planned and filled in ${(ms / path.length).toFixed(1)} ms each`); add('the models: every one near, by variant and detail', bad.models, `${near} in all`); add('the nearer pictures', bad.stands); add('the chunks: every tree once, in blocks that hold it', bad.chunks, `up to ${trees}`); add('what is hit, and the trunks', bad.hit, `${hits} trees`);
    // a tile made again higher: its trees go with it, none made again
    { const t = tiles.find((q) => q.i === 1 && q.j === -4) || tiles[0], n = { ...t, H: t.H.map((h) => h + 7) }, [x, z] = [t.x0 + 2000, t.z0 + 2000]; G.plan(x, z, Rd, T.reach * 0.6, T.reach); make(G, K); const was = new Map([...G.cells()].map((q) => [q.key, q])); G.tile(t, false); const none = make(G, K); G.tile(n, true); const again = make(G, K); let w = none || again ? `${none} and ${again} made again` : '', on = 0;
      for (const q of G.cells()) { const a = was.get(q.key), on1 = Math.floor(q.ci / 20) === t.i && Math.floor(q.cj / 20) === t.j; if (!a?.data) continue; if (!q.data) { w ||= `${q.key} lost`; continue; } for (let k = 1; k < q.data.length; k += STRIDE) if (Math.abs(q.data[k] - a.data[k] - (on1 ? 7 : 0)) > 0.001) { w ||= `${q.key} moved ${q.data[k] - a.data[k]}`; break; } on += on1; } add('the ground made again under them: they move with it', w || (on < 50 ? `${on} cells on it` : ''), `${on} cells`); }
    G.free();
  }
  if (c.id === 'late') {
    const G = new GroveK(LOOKS, { reach: 3000, lo: 150, near: 0, tile: 5500 }), first = () => { G.clear(); G.plan(0, 0, 2000, 3000, 3000); return G.next(); }, get = (k) => [...G.cells()].find((q) => q.key === k);
    let q = first(); G.sent(q.k, 5); add('another worker\'s reply isn\'t taken', G.put(q.k, 4, plants(q, q.dense, 40), q.dense, q.only) ? 'it was' : ''); add('its own is', G.put(q.k, 5, plants(q, q.dense, 40), q.dense, q.only) && get(q.key).data ? '' : 'it wasn\'t');
    q = first(); G.sent(q.k, 6); G.redo(-1e6, -1e6, 1e6, 1e6); G.put(q.k, 6, plants(q, q.dense, 40), q.dense, q.only); let again = false; for (let n; (n = G.next());) again ||= n.key === q.key; add('changed while a worker had it: made once more', again ? '' : 'it wasn\'t');
    q = first(); G.sent(q.k, 7); G.plan(20000, 0, 2000, 3000, 3000); add('gone meanwhile: not taken', G.put(q.k, 7, plants(q, true, 40), true, false) ? 'it was' : '');
    q = first(); G.sent(q.k, 8); G.plan(3200, 0, 2000, 3400, 3400); const r = G.put(q.k, 8, plants(q, true, 40), true, false), n = G.next(); add('wanted sparse now: asked for again, first', r || n?.key !== q.key || n.dense ? `${r} ${n?.key}` : '');
    q = first(); G.back(q.k, 0, true); const m = G.next(); add('one a worker can\'t make comes back at once, marked', m.key === q.key && m.no ? '' : `${m.key} ${m.no}`);
    q = first(); G.sent(q.k, 9); G.backAll(); add('the workers given up: theirs asked for again', G.next().key === q.key ? '' : 'they weren\'t');
    // out past the core: the tile gone and another in while a worker has the cell
    { const t = (h) => ({ i: 2, j: 0, x0: 11000, z0: 0, st: 275, segs: 20, n: 21, H: new Float32Array(441).fill(h) }), a = t(3), b = t(9); G.clear(); G.plan(12500, 1500, 1000, 1000, 1000); add('no ground yet: nothing asked for', G.next() === null ? '' : 'something was'); G.tile(a, true); q = G.next(); const o = plants(q, true, 40); G.sent(q.k, 10); G.tile(a, false); G.tile(b, true); const took = G.put(q.k, 10, o, true, false); add('made on ground that has gone: made again', took ? 'taken' : G.next()?.key === q.key ? '' : 'not asked for'); }
    G.free();
  }
  if (c.id === 'grass') {
    const size = [16, 8, 8], subs = [40, 30, 30], L = new LawnK(size, subs), buf = size.map(() => new Map()), R = 60; let bad = '', sent = 0, tufts = 0; const had = new Map();
    const cell = (ci, cj) => { const r = rnd(ci * 31 + cj * 977), o = { b: new Float32Array(18) }; ['g', 'e', 'f'].forEach((k, q) => { const n = Math.floor(r() * [60, 12, 9][q]), A = (o[k] = new Float32Array(n * TUFT)), B = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; for (let i = 0; i < n; i++) { const v = [(ci + r()) * 16, r() * 5, (cj + r()) * 16]; A.set(v, i * TUFT); A[i * TUFT + 3] = q; for (let u = 0; u < 3; u++) { B[u] = Math.min(B[u], v[u] - 0.5); B[u + 3] = Math.max(B[u + 3], v[u] + 0.5); } } o.b.set(B, q * 6); }); return o; };
    for (let s = 0; s < 80; s++) {
      const x = s * 5 - (s > 50 ? (s - 50) * 40 : 0), z = Math.sin(s / 9) * 60; for (const k of L.look(x, z, R)) { const c = L.cell(k), o = cell(c.ci, c.cj), P = L.put(k, 0, o); if (!P) { bad ||= 'not taken'; continue; } had.set(c.ci + ',' + c.cj, o); for (let q = 0; q < P.length; q += 4) { const [kind, page, from, n] = P.slice(q, q + 4); buf[kind].set(page, o['gef'[kind]].slice(from * TUFT, (from + n) * TUFT)); sent += n; } }
      if (!L.dirty) continue; for (let kind = 0; kind < 3; kind++) { const B = L.blocks(kind), A = [], W = []; B.subs.forEach((u, si) => { const w = new Uint32Array(u.blocks.buffer, u.blocks.byteOffset, u.nb * 8); let end = 0; for (let b = 0; b < u.nb; b++) { const f = w[b * 8], n = w[b * 8 + 1], p = buf[kind].get(si * subs[kind] + f / size[kind]); if (f < end || f + n > size[kind] * subs[kind] || !p) { bad ||= `block at ${f}`; continue; } end = f + n; for (let k = 0; k < n; k++) { A.push(name(p[k * TUFT], p[k * TUFT + 1], p[k * TUFT + 2], 0)); for (let q = 0; q < 3; q++) if (p[k * TUFT + q] < u.blocks[b * 8 + 2 + q] || p[k * TUFT + q] > u.blocks[b * 8 + 5 + q]) bad ||= 'outside its block'; } } });
        for (const [k, o] of had) { const [i, j] = k.split(',').map(Number), a = Math.max(0, Math.abs((i + 0.5) * 16 - x) - 8), e = Math.max(0, Math.abs((j + 0.5) * 16 - z) - 8); if (a * a + e * e > R * R) continue; const p = o['gef'[kind]]; for (let q = 0; q < p.length; q += TUFT) W.push(name(p[q], p[q + 1], p[q + 2], 0)); } bad ||= sameList(A, W); tufts += A.length; }
    }
    add('what is drawn is the tufts within reach, wherever they sit', bad, `${sent} sent for ${tufts} drawn`); L.clear(); add('let go: all asked for again', L.look(0, 0, R).length > 40 ? '' : 'they weren\'t'); L.free();
  }
  return out;
}
