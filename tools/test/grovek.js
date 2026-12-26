// Node suite: the trees and the grass round the camera as they're kept and drawn in C++ (kern/grove.h, kern/trees.h, src/groveK.js), against what plain
// loops over every cell say: which cells there are; the models, the nearer pictures and the chunks as a renderer ends up with them (tapecore.js: every
// tree drawn once, in blocks whose boxes hold it, nothing the renderer would refuse, nothing left behind); what is hit; the ground moved under them;
// cells that come back from a worker late; the grass. Made-up trees: no place needed.
import { show } from '../../src/showK.js';
import { GroveK, LawnK, TreesK, PIC } from '../../src/groveK.js';
import { noWorld } from '../../src/worldK.js';
import { Pen } from '../../src/gfx/pen.js';
import { TapeCore } from './tapecore.js';
import { CELL, STRIDE, TUFT } from '../../src/woodsK.js';
const MOST = 32767;
export const nodeSuite = { files: ['kern/grove.h', 'kern/trees.h', 'kern/pen.h', 'src/groveK.js', 'src/gfx/pen.js', 'tools/test/tapecore.js', 'src/flora.js', 'tools/test/grovek.js'], headless: true };
export const cases = () => [{ id: 'low' }, { id: 'ultra' }, { id: 'late' }, { id: 'grass' }, { id: 'turns' }];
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
// a set's first n records in its blocks, in order, none left out, each inside its block's box and the set's
function blocksBad(S, n = S.has) {
  const w = S.texels * 4; let at = 0;
  for (const [i, b] of S.blocks.entries()) { if (at >= n) break; if (b.first !== at) return `block ${i} starts at ${b.first}, not ${at}`; if (!b.n) return `block ${i} is empty`;
    for (let k = at; k < at + b.n; k++) for (let q = 0; q < 3; q++) { const v = S.rec[k * w + q]; if (v < b.box[q] || v > b.box[q + 3]) return `record ${k} is outside block ${i}`; if (Math.abs(v - S.box.center[q]) > S.box.half[q] + 0.01) return `record ${k} is outside the set's box`; } at += b.n; }
  return at === n ? '' : `${at} of ${n} in blocks`;
}
function make(G, K, stop = Infinity) { let n = 0; for (let c; n < stop && (c = G.next()) !== null;) if (c) { G.put(c.k, 0, plants(c, c.dense, K), c.dense, c.only); n++; } return n; }
const NAMES = ['veg_low', 'veg_low_rock', 'octimp_low', 'octimp_low_solid', 'tree_far', 'impcap_low', 'impsup_low'];
// a layer over G and L as gfx/layers/flora.js makes it: its renderer C, frame(eye, lo) a frame of it
function layer(G, L, U, detail) {
  const C = new TapeCore(), mesh = (id) => C.give('mesh', id), K = new TreesK(G, L, LOOKS.map((l, k) => ({ x: 0, y: l.bY, z: 0, R: l.bR, sway: 0.1, stone: k === 3, cast: k < 2, far: mesh(1e6 + k * 2), near: mesh(1e6 + k * 2 + 1) })), [0, 1, 2].map((k) => mesh(2e6 + k)), { rich: U, detail, gx: 2, gy: 2, oct: 4, cell: 16, band: 20 });
  const pen = new Pen(C.ctx(undefined, true), K.E, K.p), M = TapeCore.mats(NAMES); pen.mats(M); K.open(pen, pen.ctx.def, () => {}); K.cover(M.veg_low); K.pic(PIC.blank, C.give('tex', 1e6)); let n = 0;
  const frame = (eye, lo, R = 0) => { K.frame(eye, lo, 1, R, true, R > 0, n++, 2); show().frame(pen.ctx.gfx); };
  return { C, K, pen, frame, photos() { for (const k of [PIC.leaf, PIC.stone, PIC.stoneN]) K.pic(k, C.give('tex', 1e6 + 1 + k)); }, end() { pen.drop(); K.free(); return C.left(); } };
}
// what is drawn, by kind: imp: a picture's [how near, over how far, from, to]
const kinds = (C) => { const S = [...C.set.values()].map((s) => { const d = C.draw.get(s.draw); return { ...s, mesh: d.mesh, shown: d.shown, cast: d.cast, mi: d.mi, name: C.mi.get(d.mi).name, imp: /octimp|tree_far/.test(C.mi.get(d.mi).name) ? C.par(d.mi, 'imp') : null }; });
  return { models: S.filter((s) => s.texels === 3), near: S.filter((s) => s.imp && s.imp[3] < 1e8 && s.shown), far: S.filter((s) => s.imp && s.imp[3] > 1e8) }; };

// what is shown that shouldn't be, or not as it should: an empty set, a picture's square past its band of distances, a triangle or a block of the wrong corners
const shownBad = (C, x, y, z) => { for (const s of kinds(C).models) if (s.shown && !s.count) return 'a model with nothing to draw is shown';
  for (const s of kinds(C).near) { const b = s.box, g = [x, y, z].map((v, q) => Math.abs(v - b.center[q])), least = Math.hypot(...g.map((v, q) => Math.max(0, v - b.half[q]))), most = Math.hypot(...g.map((v, q) => v + b.half[q])); if (least > s.imp[3] + 1 || most < s.imp[2] - 1) return `a square ${least.toFixed(0)} to ${most.toFixed(0)} m off shown for ${s.imp[2]} to ${s.imp[3]}`; }
  for (const d of C.draw.values()) { const n = C.mi.get(d.mi)?.name; if (n === 'tree_far' ? d.from !== 12 || d.count !== 3 : n === 'octimp_low_solid' && d.from) return `${n} draws ${d.count} from ${d.from}`; } return ''; };

// one lane between the trees and the grass (a device with one or two workers), answered between frames: they take turns (src/flora.js update). The
// trees asked first every frame, and the grass came when 10,000 cells were done
async function turns(add) {
  const { nodeWorld } = await import('./node/world.mjs'), { STEP } = await import('../../src/stepClock.js'), lazy = globalThis.SKY_LAYOUT_LAZY; globalThis.SKY_LAYOUT_LAZY = false;
  const { world: W } = await nodeWorld('islands', 'high'); globalThis.SKY_LAYOUT_LAZY = lazy; const F = W.flora, was = STEP.on, got = [], jobs = []; let held = null;
  const lane = { st: { init: true }, postMessage: (m) => jobs.push(m) }; F.fwId = 0; F.fwBusy = new Map(); F.fwDone = [];
  F.fwL = { claim: (tag) => (held ? null : ((held = lane), got.push(tag), lane)), release: () => { held = null; }, stop() {} }; F.fw = () => F.fwL;
  const cam = W.startPos ? W.startPos.clone() : new (await import('three')).Vector3(0, 0, 0); cam.y = W.sampleGrid(cam.x, cam.z) + 3; F.cover.drawn = true; F.grove.clear(); F.wantAt = null; F.cover.lawn.clear?.();
  STEP.on = false; try { for (let k = 0; k < 12; k++) { F.update(cam, 1000); for (const m of jobs.splice(0)) F.fwReply({ id: m.id, tufts: m.type === 'tufts', outs: [] }, lane); } } finally { STEP.on = was; }
  const n = (t) => got.filter((g) => g === t).length, left = F.grove.left(); W.dispose?.();
  add('there are trees waiting all along', left > 1000 ? '' : `${left} cells left`, `${left} cells left`);
  add('the trees and the grass take turns with one worker', n('grass') >= 4 && n('flora') >= 4 ? '' : `12 frames went to ${got.join(' ')}`, got.join(' '));
}
export async function runCase(c) {
  const out = [], add = (n, why, ok) => out.push({ name: `${c.id}: ${n}`, ok: !why, why: String(why || ok || '') });
  if (c.id === 'turns') return turns(add).then(() => out);
  if (c.id === 'low' || c.id === 'ultra') {
    const U = c.id === 'ultra', T = U ? { reach: 9000, lo: 700, near: 220, models: 1200, tile: 5500 } : { reach: 5000, lo: 150, near: 0, tile: 5500 }, K = U ? 60 : 40, Rd = U ? 3000 : 2500, G = new GroveK(LOOKS, T), bad = {}, b = (k, w) => { if (w) bad[k] ||= w; };
    const segs = 20, tiles = []; for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) if (!(i >= -2 && i <= 1 && j >= -2 && j <= 1)) { const t = { i, j, x0: i * 5500, z0: j * 5500, st: 275, segs, n: segs + 1, H: new Float32Array((segs + 1) ** 2) }; for (let q = 0; q <= segs; q++) for (let p = 0; p <= segs; p++) t.H[q * (segs + 1) + p] = high(t.x0 + p * 275, t.z0 + q * 275); tiles.push(t); G.tile(t, true); }
    const street = []; for (let i = -60; i < 60; i += 3) for (let j = -60; j < 60; j += 4) street.push(i + ',' + j); G.street(street); const S = new Set(street); let trees = 0, tris = 0, near = 0, hits = 0, ms = 0, frames = 0, tm = performance.now();
    const path = [[0, 0], [160, 40], [900, 300], [4000, 1200], [8000, 2000], [8400, -3000], [2000, -7000], [0, 0]];
    for (const [x, z] of path) {
      const eye = { x, y: 120, z }; tm = performance.now(); G.plan(x, z, Rd, T.reach * 0.6, T.reach); make(G, K); ms += performance.now() - tm;
      const Y = layer(G, null, U, U), C = Y.C; Y.frame(eye, T.lo); b('atlas', C.view.size || C.target.size || Y.K.captured || [...C.set.values()].some((q) => q.texels !== 3) ? 'the trees\' pictures taken with no photo in' : ''); Y.photos(); for (let k = 0; k < 4; k++) { Y.frame(eye, T.lo); if (k === 1) b('atlas', C.view.size !== 3 || [...C.view.values()].some((v) => v.asked !== 1) ? `${C.view.size} views` : ''); }
      b('atlas', !Y.K.captured || !Y.K.stones ? 'not taken in 4 frames' : C.view.size || C.target.size || [...C.mi.values()].some((m) => /^imp/.test(m.name)) ? 'its own things are still there' : ''); for (let k = 0; k < 400 && G.busy; k++) Y.frame(eye, T.lo); b('chunks', G.busy ? 'still at it' : ''); const cut2 = G.cut, D = kinds(C); b('shown', shownBad(C, x, 120, z)); tris += [...C.draw.values()].filter((d) => d.shown && C.mi.get(d.mi).name === 'tree_far').length;
      b('records', C.bad[0]);
      const cells = new Map([...G.cells()].map((q) => [q.key, q])), want = []; for (let i = Math.floor((x - T.reach) / CELL); i <= (x + T.reach) / CELL; i++) for (let j = Math.floor((z - T.reach) / CELL); j <= (z + T.reach) / CELL; j++) { const d = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z), only = d > T.reach * 0.6; if (d <= T.reach && (!only || S.has(i + ',' + j))) want.push([i + ',' + j, d < Rd, only]); }
      for (const [k, dense, only] of want) { const q = cells.get(k); if (!q || !q.data || q.dense !== dense || q.only !== only) { b('cells', `${k} is ${q ? `${q.data ? 'made' : 'empty'}, dense ${q.dense}, only ${q.only}` : 'missing'}`); break; } }
      for (const q of cells.values()) if (q.d > T.reach * 1.05) b('cells', `${q.key} kept at ${q.d}`);
      // the models
      const r2 = (cut2 + (U ? 45 : 20) + 15) ** 2, n1 = Math.min(T.near, cut2 * 0.7) ** 2, sets = Array.from({ length: LOOKS.length * 2 }, () => []); let inReach = 0;
      for (const q of cells.values()) if (q.data) for (let k = 0; k < all(q); k++) { const o = q.data.subarray(k * STRIDE, k * STRIDE + STRIDE), d = (o[0] - x) ** 2 + (o[1] - 120) ** 2 + (o[2] - z) ** 2; if (d <= r2) { sets[o[4] * 2 + (d < n1 ? 1 : 0)].push(name(...o)); inReach++; } }
      for (let v = 0; v < sets.length; v++) { const d = D.models.find((m) => m.mesh === 1e6 + v), w = 12, n = d?.count || 0; if (sets[v].length !== n) { b('models', `variant ${v}: ${n}, not ${sets[v].length}`); continue; } if (!n) continue; near += n; b('models', (d.shown ? '' : `variant ${v} is hidden`) || (d.cast !== (U && v % 2 === 1 && v < 4) ? `variant ${v}'s shadow` : '') || (d.blocks ? blocksBad(d, n) : U ? 'no blocks' : '')); b('models', sameList(Array.from({ length: n }, (_, k) => name(...d.rec.subarray(k * w, k * w + 4))), sets[v]));
        if (!U) for (let k = 1, a = 0; k < n; k++) { const e = Math.hypot(d.rec[k * w] - x, d.rec[k * w + 1] - 120, d.rec[k * w + 2] - z); if (e < a - 0.2) b('models', 'not nearest first'); a = Math.max(a, e); } for (let k = 0; k < n; k++) { const o = d.rec.subarray(k * w, k * w + w); if (Math.abs(Math.hypot(o[4], o[5]) - o[3]) > 1e-3 || !(o[7] >= 0.82 && o[7] <= 1.18)) b('models', `a record ${[...o]}`); } }
      if (U && inReach > T.models * 3) b('models', `${inReach} models, where ${T.models} are wanted`);
      // the nearer pictures
      const P = [], Pw = [], forms = new Map(); for (const d of D.near) { const f = d.imp[2] + ' ' + d.imp[3]; forms.set(f, (forms.get(f) || 0) + 1); if (d.imp[2] > 0) continue; let a = 0; for (let k = 0; k < d.count; k++) { const o = d.rec.subarray(k * 8, k * 8 + 8), e = Math.hypot(o[0] - x, o[1] - 120, o[2] - z); P.push(name(...o)); if (e < a - 18) b('stands', 'not front to back'); a = Math.max(a, e); for (let q = 0; q < 3; q++) if (Math.abs(o[q] - d.box.center[q]) > d.box.half[q] + 0.01) b('stands', 'outside its box'); } }
      for (const q of cells.values()) if (q.data) for (let k = 0; k < drawn(q); k++) { const o = q.data.subarray(k * STRIDE); const e = Math.hypot(o[0] - x, o[1] - 120, o[2] - z), F = U ? 700 : 400; if (e < F) Pw.push(name(o[0], o[1], o[2], o[3])); }
      { const S = new Set(P); b('stands', S.size !== P.length ? 'one drawn twice' : Pw.some((q) => !S.has(q)) ? 'one within its reach is missing' : '') ; b('stands', forms.size !== (U ? 1 : 2) ? `${forms.size} forms` : ''); } // (a square past a form's reach is hidden whole)
      // the chunks: every tree once
      const A = [], B = []; let far = 0; for (const h of D.far) { let m = h.has; for (let k = 0; k < h.has; k++) { const small = h.rec[k * 8 + 3] < 0; if (small && m === h.has) m = k; else if (!small && m < h.has) b('chunks', 'the small things are not last'); A.push(name(...h.rec.subarray(k * 8, k * 8 + 4))); } b('chunks', blocksBad(h)); if (h.count !== h.has && h.count !== m) b('chunks', `a chunk draws ${h.count} of ${h.has}, ${m} of them trees`); far += h.count < h.has; }
      for (const q of cells.values()) if (q.data) for (let k = 0; k < drawn(q); k++) { const o = q.data.subarray(k * STRIDE); B.push(name(o[0], o[1], o[2], o[3])); } trees = Math.max(trees, B.length); b('chunks', sameList(A, B));
      if (T.reach > 6000 && !far) b('chunks', 'no far chunk leaves its small things out'); if (D.far.some((h) => h.shown) !== true) b('chunks', 'none shown'); for (const h of D.far) if (h.shown && !h.count) b('chunks', 'an empty one shown');
      // the camera on for a while, and back: the same again; between flights: hidden, then as it was; dropped: nothing left
      if (x === 900) { const was = C.shown().map((d) => d.id).sort().join(); for (let k = 0; k < 60; k++) Y.frame({ x: x + k * 40, y: 120 + k * 60, z }, T.lo); b('shown', shownBad(C, x + 2360, 3660, z)); Y.pen.park(true); Y.frame(eye, T.lo); b('records', C.shown().length ? `${C.shown().length} shown between flights` : ''); const n = C.records; Y.pen.park(false); b('records', C.shown().length ? '' : 'none shown after'); for (let k = 0; k < 200; k++) Y.frame(eye, T.lo); const now = kinds(C), F = now.far.reduce((t, h) => t + h.has, 0); b('chunks', F !== A.length ? `${F} once back, not ${A.length}` : ''); b('records', C.bad[0]); frames = C.records - n;
        /* on to somewhere else in the same layer: what was round here is gone from it */
        G.plan(-9000, 9000, Rd, T.reach * 0.6, T.reach); make(G, K); const there = { x: -9000, y: 120, z: 9000 }; for (let k = 0; k < 400 && (k < 2 || G.busy); k++) Y.frame(there, T.lo); const A2 = [], B2 = []; for (const h of kinds(C).far) for (let k = 0; k < h.has; k++) A2.push(name(...h.rec.subarray(k * 8, k * 8 + 4)));
        for (const q of G.cells()) if (q.data) for (let k = 0; k < drawn(q); k++) { const o = q.data.subarray(k * STRIDE); B2.push(name(o[0], o[1], o[2], o[3])); } b('chunks', sameList(A2, B2) && `gone elsewhere: ${sameList(A2, B2)}`); b('shown', shownBad(C, -9000, 120, 9000)); G.plan(x, z, Rd, T.reach * 0.6, T.reach); make(G, K); }
      { const L = Y.end(); b('records', C.bad[0] || (L.length ? `${L.length} left behind: ${L.slice(0, 3).join(', ')}` : '')); }
      // what's hit, and the trunks
      for (const q of cells.values()) { if (!q.data || q.d > 1500) continue; const o = q.data, l = LOOKS[o[4]], E = noWorld().E, got = (E.hiGive(G.p, 0, 0, 0, 0, 0), E.hiAt(o[0], o[1] + 0.5, o[2], 1)), k = got === 1 ? new Float64Array(E.memory.buffer, E.answer() >>> 0, 5)[4] : -1; let w = -1; for (let i = 0; i < all(q); i++) { const p = o.subarray(i * STRIDE), v = LOOKS[p[4]], R = Math.max(1.2, v.R * p[3] * 0.5); if (v.hit && (o[0] - p[0]) ** 2 + (o[2] - p[2]) ** 2 <= R * R && o[1] + 0.5 > p[1] && o[1] + 0.5 < p[1] + v.H * p[3]) { w = i; break; } } if (k !== w) b('hit', `${q.key}: ${k}, not ${w}`); if (l.hit) hits++; }
      { const L = [], W = [], E = noWorld().E, n = E.hiStems(x, z, 400), t = new Float64Array(E.memory.buffer, new Float64Array(E.memory.buffer, E.answer() >>> 0, 1)[0], n * 5); for (let k = 0; k < t.length; k += 5) L.push(`${t[k].toFixed(2)} ${t[k + 2].toFixed(2)} ${t[k + 3].toFixed(3)}`); for (const q of cells.values()) if (q.data) for (let k = 0; k < all(q); k++) { const p = q.data.subarray(k * STRIDE), v = LOOKS[p[4]], r = Math.min(0.5, Math.max(0.12, v.R * p[3] * 0.07)); if (v.hit && Math.hypot(p[0] - x, p[2] - z) <= 400 + r) W.push(`${p[0].toFixed(2)} ${p[2].toFixed(2)} ${r.toFixed(3)}`); } b('hit', sameList(L, W)); }
    }
    add('the cells there should be, dense or not', bad.cells, `${path.length} places, planned and filled in ${(ms / path.length).toFixed(1)} ms each`); add('the models: every one near, by variant and detail', bad.models, `${near} in all`); add('the pictures taken: two views and the table, once the photos are in', bad.atlas); add('the nearer pictures', bad.stands); add('only what should be is shown, the triangles as triangles', bad.shown || (!U && !tris ? 'no triangles drawn' : ''), `${tris} blocks of triangles`); add('nothing the renderer would refuse, nothing left behind', bad.records, `${frames} records in 200 frames`); add('the chunks: every tree once, in blocks that hold it', bad.chunks, `up to ${trees}`); add('what is hit, and the trunks', bad.hit, `${hits} trees`);
    // a tile made again higher: its trees go with it, none made again
    { const t = tiles.find((q) => q.i === 1 && q.j === -4) || tiles[0], n = { ...t, H: t.H.map((h) => h + 7) }, [x, z] = [t.x0 + 2000, t.z0 + 2000]; G.plan(x, z, Rd, T.reach * 0.6, T.reach); make(G, K); const was = new Map([...G.cells()].map((q) => [q.key, q])); G.tile(t, false); const none = make(G, K); G.tile(n, true); const again = make(G, K); let w = none || again ? `${none} and ${again} made again` : '', on = 0;
      for (const q of G.cells()) { const a = was.get(q.key), on1 = Math.floor(q.ci / 20) === t.i && Math.floor(q.cj / 20) === t.j; if (!a?.data) continue; if (!q.data) { w ||= `${q.key} lost`; continue; } for (let k = 1; k < q.data.length; k += STRIDE) if (Math.abs(q.data[k] - a.data[k] - (on1 ? 7 : 0)) > 0.001) { w ||= `${q.key} moved ${q.data[k] - a.data[k]}`; break; } on += on1; } add('the ground made again under them: they move with it', w || (on < 50 ? `${on} cells on it` : ''), `${on} cells`); }
    noWorld().E.hiGive(0, 0, 0, 0, 0, 0); G.free();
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
    const size = [16, 8, 8], subs = [40, 30, 30], L = new LawnK(size, subs), G = new GroveK(LOOKS, { reach: 1000, lo: 150, near: 0 }), Y = layer(G, L, true, true), C = Y.C, R = 60; let bad = '', tufts = 0; const had = new Map(); Y.photos();
    const cell = (ci, cj) => { const r = rnd(ci * 31 + cj * 977), o = { b: new Float32Array(18) }; ['g', 'e', 'f'].forEach((k, q) => { const n = Math.floor(r() * [60, 12, 9][q]), A = (o[k] = new Float32Array(n * TUFT)), B = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; for (let i = 0; i < n; i++) { const v = [(ci + r()) * 16, r() * 5, (cj + r()) * 16]; A.set(v, i * TUFT); A[i * TUFT + 3] = q; for (let u = 0; u < 3; u++) { B[u] = Math.min(B[u], v[u] - 0.5); B[u + 3] = Math.max(B[u + 3], v[u] + 0.5); } } o.b.set(B, q * 6); }); return o; };
    for (let s = 0; s < 80; s++) {
      const x = s * 5 - (s > 50 ? (s - 50) * 40 : 0), z = Math.sin(s / 9) * 60; for (const k of L.look(x, z, R)) { const c = L.cell(k), o = cell(c.ci, c.cj); if (!L.put(k, 0, o)) { bad ||= 'not taken'; continue; } had.set(c.ci + ',' + c.cj, o); }
      Y.frame({ x, y: 5, z }, 150, R); const sets = [...C.set.values()].map((q) => ({ ...q, ...C.draw.get(q.draw) })).filter((q) => q.mesh >= 2e6 && q.shown); for (let kind = 0; kind < 3; kind++) { const A = [], W = []; for (const q of sets) if (q.mesh === 2e6 + kind) for (const b of q.blocks) for (let k = b.first; k < b.first + b.n; k++) { const p = q.rec.subarray(k * TUFT, k * TUFT + 3); A.push(name(p[0], p[1], p[2], 0)); for (let u = 0; u < 3; u++) if (p[u] < b.box[u] || p[u] > b.box[u + 3]) bad ||= 'outside its block'; }
        for (const [k, o] of had) { const [i, j] = k.split(',').map(Number), a = Math.max(0, Math.abs((i + 0.5) * 16 - x) - 8), e = Math.max(0, Math.abs((j + 0.5) * 16 - z) - 8); if (a * a + e * e > R * R) continue; const p = o['gef'[kind]]; for (let q = 0; q < p.length; q += TUFT) W.push(name(p[q], p[q + 1], p[q + 2], 0)); } bad ||= sameList(A, W); tufts += A.length; }
    }
    add('what is drawn is the tufts within reach, wherever they sit', bad, `${tufts} drawn`); Y.pen.drop(); { const n = C.left().length; add('nothing refused, nothing left behind', C.bad[0] || (n ? `${n} left` : '')); } { const n = L.look(0, 0, R).length; for (const k of L.look(0, 0, R)) { const c = L.cell(k); L.put(k, 0, cell(c.ci, c.cj)); } const none = L.look(0, 0, R).length; L.redo(0, -400, 400, 0); const W = [...L.look(0, 0, R)].map((k) => L.cell(k)); add('new ground in: the cells on it asked for again, no others', n > 40 && !none && W.length > 8 && W.length < n * 0.6 && W.every((c) => c.ci >= -1 && c.cj <= 0) ? '' : `${n}, ${none}, ${W.map((c) => [c.ci, c.cj].join())}`); } L.clear(); add('let go: all asked for again', L.look(0, 0, R).length > 40 ? '' : 'they weren\'t'); Y.K.free(); L.free(); G.free();
  }
  return out;
}
