// Node suite: the trees and the grass round the camera as they're kept and drawn in C++ (kern/grove.h, kern/trees.h, src/groveK.js), against what plain
// loops over every cell say: which cells there are; the models, the nearer pictures and the chunks as a renderer ends up with them (tapecore.js: every
// tree drawn once, in blocks whose boxes hold it, nothing the renderer would refuse, nothing left behind); what is hit; the ground moved under them;
// cells that come back from a worker late; the grass. Made-up trees: no place needed.
import { readFileSync } from 'node:fs';
import { GroveK, LawnK } from '../../src/groveK.js';
import { noWorld } from '../../src/worldK.js';
import { putIn } from '../../src/kernMod.js';
import { layerDefs } from '../../src/gfx/layers.js';
import '../../src/gfx/layers/flora.js';
import { pageCore, inUse } from './node/pagecore.mjs';
import { CELL, STRIDE, TUFT } from '../../src/woodsK.js';
const MOST = 32767, AHEAD = CELL * 0.7072 + 150, NEAR_ONLY = 800 + AHEAD; // (kern/grove.h AHEAD_M, STREET_NEAR)
export const nodeSuite = { files: ['kern/grove.h', 'gfx/materials/include/wood_far.glsl', 'kern/flora.h', 'kern/trees.h', 'kern/pen.h', 'kern/setup.h', 'src/groveK.js', 'src/gfx/stageK.js', 'src/gfx/layers/flora.js', 'tools/test/node/pagecore.mjs', 'src/gfx/pen.js', 'tools/test/tapecore.js', 'src/flora.js', 'tools/test/grovek.js'], headless: true };
export const cases = () => [{ id: 'low' }, { id: 'ultra' }, { id: 'late' }, { id: 'grass' }, { id: 'turns' }, { id: 'made' }, { id: 'comes', tier: 'low' }, { id: 'comes', tier: 'medium' }, { id: 'comes', tier: 'ultra' }];
const rnd = (s) => () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
const LOOKS = [{ R: 4, H: 18, bR: 10, bY: 9, hit: true, small: false }, { R: 3, H: 12, bR: 7, bY: 6, hit: true, small: false }, { R: 1, H: 1.5, bR: 1.5, bY: 0.7, hit: false, small: true }, { R: 1.4, H: 0.9, bR: 1.6, bY: 0.4, hit: false, small: true }];
const USUAL = (() => { const V = LOOKS.filter((l) => !l.small), w = (l) => l.R * l.H; return 1.2 * V.reduce((s, l) => s + w(l) * l.bR, 0) / V.reduce((s, l) => s + w(l), 0); })(); // (kern/grove.h usualOf)
const high = (x, z) => 40 * Math.sin(x / 900) * Math.cos(z / 700);
function plants(c, dense, K) { // a cell's: K of them dense, a tenth sparse, the last few near-only
  const r = rnd(c.ci * 7919 + c.cj * 104729), nBase = Math.round(K / 10), nRest = dense ? 3 : 0, n = dense ? K + nRest : nBase, data = new Float32Array(n * STRIDE);
  for (let k = 0; k < n; k++) { const x = (c.ci + r() * 0.998 + 0.001) * CELL, z = (c.cj + r() * 0.998 + 0.001) * CELL; data.set([x, c.only ? -500 : high(x, z), z, 0.6 + r() * 0.8, Math.floor(r() * 4), r() * 6.28], k * STRIDE); }
  return { data, n, nBase, nRest };
}
const drawn = (c) => (c.dense ? c.n - (c.d < NEAR_ONLY ? 0 : c.nRest) : c.nBase), all = (c) => (c.dense ? c.n : c.nBase);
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
// a plant's form, made up: one triangle, known by its first corner; wide: a stone's
const form = (k, wide = false) => ({ arrays: { n: 3, tris: 1, idx: Uint16Array.of(0, 1, 2), pos: Float32Array.of(k, 0, 0, k + 1, 0, 0, k, 2, 0), uv: wide ? new Float32Array(6).fill(k) : new Uint16Array(6).fill(k), nor: new Int8Array(12).fill(k), col: new Uint16Array(12).fill(k), wind: new Uint8Array(12).fill(k), wide, box: [k, 0, -1, k + 1, 2, 1] } });
// what the C++ is given of it (kern/setup.h Greens, PlantForm; trees.h Plant): its cells, its numbers, each form its plants and its grass have, once
function greens(E, fl) {
  const tmp = (A) => putIn(E, A, E.aalloc), forms = [], no = (f) => { let k = forms.indexOf(f); if (k < 0) k = forms.push(f) - 1; return k; }, near = !!fl.T.near, cover = fl.cover.P ? fl.cover : null;
  const D = new ArrayBuffer(fl.vars.length * 40), f = new Float32Array(D), u = new Uint32Array(D); fl.vars.forEach((V, i) => { f.set([V.bC.x, V.bC.y, V.bC.z, V.bR, V.model.sway || 0], i * 10); u.set([V.rock ? 1 : 0, V.cast ? 1 : 0, no(V.far), near ? no(V.near) : 0, V.mid ? no(V.mid) + 1 : 0], i * 10 + 5); });
  const grass = [0, 1, 2].map((k) => (cover ? no(cover.forms[k]) : -1)), F = forms.flatMap((q) => { const a = q.arrays; return [a.n, a.tris * 3, ...['pos', 'uv', 'nor', 'col', 'wind', 'idx'].map((k) => tmp(a[k])), a.wide ? 1 : 0, ...a.box]; });
  return [fl.grove.p, cover?.lawn.p || 0, fl.vars.length, fl.q >= 2 ? 1 : 0, near ? 1 : 0, fl.impGX, fl.impGY, fl.oct, fl.impCell, fl.band, forms.length, tmp(Float64Array.from(F)), tmp(new Uint8Array(D)), ...grass];
}
// the layer over G and L as the game has it (gfx/layers/flora.js), of a made-up World at a quality: its renderer C, frame(eye, lo) a frame of it, form(a mesh) -> which one it is
const PHOTO = { width: 4, height: 4 };
async function layer(G, L, tier, detail, plain = true, page = null) {
  const forms = LOOKS.flatMap((l, k) => [form(k * 2, k === 3), form(k * 2 + 1, k === 3)]), mids = [form(50), form(51)], q = ['low', 'medium', 'high', 'ultra'].indexOf(tier), P = page || await pageCore({}, plain), { C } = P; let n = 0; P.gfx.stats = () => ({ frame: n++ });
  const fl = { grove: G, q, T: { near: detail ? 220 : 0 }, lo: 0, impGX: 2, impGY: 2, oct: 4, impCell: 16, band: 20, group: { visible: true, parent: null }, vars: LOOKS.map((l, k) => ({ bC: { x: 0, y: l.bY, z: 0 }, bR: l.bR, model: { sway: 0.1 }, rock: k === 3, cast: k < 2, far: forms[k * 2], near: forms[k * 2 + 1], mid: k < 2 ? mids[k] : null })), cover: { lawn: L, P: L ? {} : null, forms: [100, 101, 102].map((k) => form(k)), R: 0, on: true, n: 0 }, atlas: { tex: { image: null } }, rockTex: { image: null }, greens: (E) => greens(E, fl) };
  const world = { qName: tier, flora: fl, t: 1, detailU: { rN: { value: { image: null } } } }, Y = await P.layer(layerDefs().find((d) => d.id === 'world.flora.group'), { world }, { caster: q >= 2 }), e = new Float64Array(16), cam = { matrixWorld: { elements: e }, position: { x: 0, y: 0, z: 0 } };
  const frame = (eye, lo, R = 0) => { e[12] = eye.x; e[13] = eye.y; e[14] = eye.z; Object.assign(cam.position, eye); fl.lo = lo; fl.cover.R = R; fl.cover.on = R > 0; return Y.frame({ camera: cam }); };
  return { C, fl, forms: [...forms, ...fl.cover.forms, ...mids], Y, frame, form: (id) => { const m = C.mesh.get(id); return m?.bufs.length === 5 ? new Float32Array(m.bufs[0])[0] : -1; }, photos() { fl.atlas.tex.image = fl.rockTex.image = world.detailU.rN.value.image = PHOTO; }, end() { Y.end(); return C.left(); } };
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
  const { nodeWorld } = await import('./node/world.mjs'), { STEP } = await import('../../src/stepClock.js');
  const { world: W } = await nodeWorld('islands', 'high'); const F = W.flora, was = STEP.on, got = [], jobs = [];
  const { E } = noWorld(), q = E.jqNew(1) >>> 0, lane = { st: { init: true } }; F.fwL = { pool: { q }, lanes: [lane], post: (l, n, m) => { got.push(m.type); jobs.push(m); }, stop() {} }; F.fw = () => F.fwL; F.E.gnLanes(F.p, q, E.jqBegin(q));
  const cam = W.startPos ? W.startPos.clone() : new (await import('three')).Vector3(0, 0, 0); cam.y = W.sampleGrid(cam.x, cam.z) + 3; F.cover.drawn = true; F.reset(); F.cover.lawn.clear();
  STEP.on = false; try { for (let k = 0; k < 12; k++) { F.update(cam, 1000); for (const m of jobs.splice(0)) { E.jqBack(q, m.id, 0); F.fwReply({ id: m.id, bufs: [new ArrayBuffer(640), new ArrayBuffer(72)] }); } } /* (nothing grows in any of them) */ } finally { STEP.on = was; }
  const n = (t) => got.filter((g) => g === t).length, left = F.grove.left(); W.dispose?.();
  add('there are trees waiting all along', left > 1000 ? '' : `${left} cells left`, `${left} cells left`);
  add('the trees and the grass take turns with one worker', n('tufts') >= 4 && n('cells') >= 4 ? '' : `12 frames went to ${got.join(' ')}`, got.join(' '));
}
// towards a forest, 100 m at a time (the cells wanted are looked at every 150): no tree may come, or go, where it would be seen: each is there before it is within the distance it is seen from
// (a whole 275 m square used to come at once, #878). And there are never fewer trees than their share says
async function comes(tier, add) {
  const { nodeWorld } = await import('./node/world.mjs'), { STEP } = await import('../../src/stepClock.js'), { world: W } = await nodeWorld('lauterbrunnen', tier), F = W.flora, T = F.T, was = STEP.on; F.canopy = null;
  const low = T.far + 400, reach = T.dense * 1.75 + 400, steps = tier === 'ultra' ? 6 : 12, seen = (o) => Math.min(o[6] > 0 ? T.dense * o[6] ** -0.1875 : low, low, o[6] < 0 ? 800 : Infinity), size = (d, r) => { const t = Math.min(1, Math.max(0, (d / r - 0.87) / 0.13)); return 1 - t * t * (3 - 2 * t); };
  const look = (x, y, z) => { const M = new Map(); for (const q of F.grove.cells()) if (q.data && q.d < reach) for (let k = 0, n = q.dense ? q.n : q.nBase; k < n; k++) { const o = q.data.subarray(k * STRIDE, k * STRIDE + STRIDE); if (F.vars[o[4]].model?.H < 3) continue; const s = size(Math.hypot(o[0] - x, o[1] - y, o[2] - z), seen(o)); if (s > 0) M.set(`${o[0]} ${o[2]}`, [s, o[6]]); } return M; };
  let w = '', most = 0, n = 0, prev = null; const lv = new Set(); STEP.on = true; try { for (let k = 0; k < steps; k++) { const x = -900 + k * 55, y = 1250, z = 3400 - k * 83.5; for (let i = 0; i < 400 && (i < 2 || F.grove.left(reach + 500) > 0); i++) F.update({ x, y, z }, 400); if (F.grove.left(reach + 500)) w ||= 'the cells are not all made'; const now = look(x, y, z);
    for (const q of F.grove.cells()) if (q.data && q.d < reach) lv.add(q.n > q.nBase);
    if (prev) for (const [A, B] of [[now, prev], [prev, now]]) for (const [key, [s, share]] of A) if (!B.has(key) && share > 0) { n++; if (s > most) most = s; } prev = now; } } finally { STEP.on = was; } W.dispose?.();
  add(`${tier}: a tree comes when it is still too small to see`, w || (most > 0.35 ? `one came at ${(most * 100).toFixed(0)}% of its size` : lv.size < 2 || n < 100 ? `${n} came` : ''), `${n} came or went, the biggest at ${(most * 100).toFixed(1)}% of its size`);
}
export async function runCase(c) {
  const out = [], add = (n, why, ok) => out.push({ name: `${c.id}: ${n}`, ok: !why, why: String(why || ok || '') });
  if (c.id === 'comes') return comes(c.tier, add).then(() => out);
  /* (as fewer trees are drawn the rest widen (wood_far.glsl), by the share there is where a tree of that share goes (falls): a wood covers as much from afar, till they are as wide as they may be) */
  if (c.id === 'low') { const t = readFileSync(new URL('../../gfx/materials/include/wood_far.glsl', import.meta.url), 'utf8'), power = +/pow\(max\(D \/ full, 1\.0\), ([\d.]+)\)/.exec(t)[1], most = +/WOOD_WIDE = ([\d.]+)/.exec(t)[1]; let w = '';
    for (const share of [0.9, 0.6, 0.4, 0.25]) { const wide = Math.min(share ** (-3 / 16 * power), most), covers = share * wide * wide; if (Math.abs(covers - 1) > 0.01 && wide < most) w = `where ${share} of the trees are drawn they cover ${covers.toFixed(2)}`; } add('a wood covers as much where fewer of its trees are drawn', w || (most < 1.9 ? `${most} times as wide at most` : '')); }
  if (c.id === 'turns') return turns(add).then(() => out);
  if (c.id === 'low' || c.id === 'ultra') {
    const U = c.id === 'ultra', T = U ? { reach: 9000, lo: 700, near: 220, models: 1200, tile: 5500 } : { reach: 5000, lo: 150, near: 0, tile: 5500 }, K = U ? 60 : 40, Rd = U ? 3000 : 2500, G = new GroveK(LOOKS, T), MID = U ? 300 : 70, bad = {}, b = (k, w) => { if (w) bad[k] ||= w; }; G.mid(MID);
    const segs = 20, tiles = []; for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) if (!(i >= -2 && i <= 1 && j >= -2 && j <= 1)) { const t = { i, j, x0: i * 5500, z0: j * 5500, st: 275, segs, n: segs + 1, H: new Float32Array((segs + 1) ** 2) }; for (let q = 0; q <= segs; q++) for (let p = 0; p <= segs; p++) t.H[q * (segs + 1) + p] = high(t.x0 + p * 275, t.z0 + q * 275); tiles.push(t); G.tile(t, true); }
    const street = []; for (let i = -60; i < 60; i += 3) for (let j = -60; j < 60; j += 4) street.push(i + ',' + j); G.street(street); const S = new Set(street); let trees = 0, tris = 0, near = 0, hits = 0, ms = 0, frames = 0, tm = performance.now();
    const path = [[0, 0], [160, 40], [900, 300], [4000, 1200], [8000, 2000], [8400, -3000], [2000, -7000], [0, 0]];
    for (const [x, z] of path) {
      const eye = { x, y: 120, z }; tm = performance.now(); G.plan(x, z, Rd, T.reach * 0.6, T.reach); make(G, K); ms += performance.now() - tm;
      const Y = await layer(G, null, U ? 'ultra' : 'low', U), C = Y.C; Y.frame(eye, T.lo); b('atlas', C.view.size || C.target.size || Y.fl.captured || [...C.set.values()].some((q) => q.texels !== 3) ? 'the trees\' pictures taken with no photo in' : ''); Y.photos(); for (let k = 0; k < 4; k++) { Y.frame(eye, T.lo); if (k === 1) b('atlas', C.view.size !== 3 || [...C.view.values()].some((v) => v.asked !== 1) ? `${C.view.size} views` : ''); }
      b('atlas', !Y.fl.captured || !Y.fl.rockCaptured ? 'not taken in 4 frames' : C.view.size || C.target.size || [...C.mi.values()].some((m) => /^imp/.test(m.name)) ? 'its own things are still there' : ''); for (let k = 0; k < 400 && G.busy; k++) Y.frame(eye, T.lo); b('chunks', G.busy ? 'still at it' : ''); const cut2 = G.cut, D = kinds(C); b('shown', shownBad(C, x, 120, z)); tris += [...C.draw.values()].filter((d) => d.shown && C.mi.get(d.mi).name === 'tree_far').length;
      b('records', C.bad[0]);
      const cells = new Map([...G.cells()].map((q) => [q.key, q])), want = []; for (let i = Math.floor((x - T.reach) / CELL); i <= (x + T.reach) / CELL; i++) for (let j = Math.floor((z - T.reach) / CELL); j <= (z + T.reach) / CELL; j++) { const d = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z), only = d > T.reach * 0.6; if (d <= T.reach && (!only || S.has(i + ',' + j))) want.push([i + ',' + j, d < Rd, only]); }
      for (const [k, dense, only] of want) { const q = cells.get(k); if (!q || !q.data || q.dense !== dense || q.only !== only) { b('cells', `${k} is ${q ? `${q.data ? 'made' : 'empty'}, dense ${q.dense}, only ${q.only}` : 'missing'}`); break; } }
      for (const q of cells.values()) if (q.d > T.reach * 1.05) b('cells', `${q.key} kept at ${q.d}`);
      // the models
      const step = U ? 45 : 20, swap = Math.min(MID, cut2 * 0.45), tall = (v, s) => LOOKS[v].small ? 0.55 : Math.min(1.6, Math.max(0.6, LOOKS[v].bR * s / USUAL)), r2 = (v, s) => (cut2 * tall(v, s) + step + 15) ** 2, n1 = Math.min(T.near, swap) ** 2, sets = Array.from({ length: LOOKS.length * 3 }, () => []); let inReach = 0; // (the last: the middle models; over the change to them a tree is in both, as near as the next look may bring it)
      for (const q of cells.values()) if (q.data) for (let k = 0; k < all(q); k++) { const o = q.data.subarray(k * STRIDE, k * STRIDE + STRIDE), d = (o[0] - x) ** 2 + (o[1] - 120) ** 2 + (o[2] - z) ** 2; if (d <= r2(o[4], o[3])) { const m = o[4] < 2; if (!m || d < (swap + step) ** 2) sets[o[4] * 2 + (d < n1 ? 1 : 0)].push(name(...o)); if (m && d > Math.max(0, swap * 0.8 - step) ** 2) sets[LOOKS.length * 2 + o[4]].push(name(...o)); inReach++; } }
      for (let v = 0; v < sets.length; v++) { const d = D.models.find((m) => Y.form(m.mesh) === (v < LOOKS.length * 2 ? v : 50 + v - LOOKS.length * 2)), w = 12, n = d?.count || 0; if (sets[v].length !== n) { b('models', `variant ${v}: ${n}, not ${sets[v].length}`); continue; } if (!n) continue; near += n; b('models', (d.shown ? '' : `variant ${v} is hidden`) || (d.cast !== (U && v % 2 === 1 && v < 4) ? `variant ${v}'s shadow` : '') || (d.blocks ? blocksBad(d, n) : U ? 'no blocks' : '')); b('models', sameList(Array.from({ length: n }, (_, k) => name(...d.rec.subarray(k * w, k * w + 4))), sets[v]));
        if (!U) for (let k = 1, a = 0; k < n; k++) { const e = Math.hypot(d.rec[k * w] - x, d.rec[k * w + 1] - 120, d.rec[k * w + 2] - z); if (e < a - 0.2) b('models', 'not nearest first'); a = Math.max(a, e); } for (let k = 0; k < n; k++) { const o = d.rec.subarray(k * w, k * w + w); if (Math.abs(o[9] - (v < LOOKS.length * 2 ? 0 : swap)) > 0.01 || Math.abs(o[11] - (v < 4 ? 1 : v < LOOKS.length * 2 ? tall(v >> 1, o[3]) : tall(v - LOOKS.length * 2, o[3]))) > 1e-4 || Math.abs(Math.hypot(o[4], o[5]) - o[3]) > 1e-3 || !(o[7] >= 0.82 && o[7] <= 1.18)) b('models', `a record ${[...o]}`); } }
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
      if (x === 900) { const was = C.shown().map((d) => d.id).sort().join(); for (let k = 0; k < 60; k++) Y.frame({ x: x + k * 40, y: 120 + k * 60, z }, T.lo); b('shown', shownBad(C, x + 2360, 3660, z)); Y.Y.ctx.pen.park(true); Y.Y.ctx.gfx.flush(); b('records', C.shown().length ? `${C.shown().length} shown between flights` : ''); const n = C.records; Y.Y.ctx.pen.park(false); Y.Y.ctx.gfx.flush(); b('records', C.shown().length ? '' : 'none shown after'); for (let k = 0; k < 200; k++) Y.frame(eye, T.lo); const now = kinds(C), F = now.far.reduce((t, h) => t + h.has, 0); b('chunks', F !== A.length ? `${F} once back, not ${A.length}` : ''); b('records', C.bad[0]); frames = C.records - n;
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
  // the layer made at each quality: the forms as they are stored, each once; what draws the grass; all gone after it
  if (c.id === 'made') { const page = await pageCore({}, false), used = {}; for (const [turn, tier] of ['low', 'medium', 'high', 'ultra', 'low', 'ultra', 'medium', 'high'].entries()) { /* (one renderer, flight after flight) */
    const q = ['low', 'medium', 'high', 'ultra'].indexOf(tier), G = new GroveK(LOOKS, { reach: 3000, lo: 150, near: q > 1 ? 220 : 0, tile: 5500 }), L = q ? new LawnK([16, 8, 8], [40, 30, 30]) : null, Y = await layer(G, L, tier, q > 1, false, page), { C } = Y; let w = ''; Y.photos(); G.plan(0, 0, 2000, 3000, 3000); make(G, 40);
    if (L) for (const k of L.look(0, 0, 60)) L.put(k, 0, { b: new Float32Array(18).fill(1), g: new Float32Array(TUFT).fill(1), e: new Float32Array(0), f: new Float32Array(0) }); for (let k = 0; k < 60; k++) Y.frame({ x: 0, y: 5, z: 0 }, 150, q ? 60 : 0);
    const want = Y.forms.filter((f, k) => (k < 8 ? q > 1 || k % 2 === 0 : k > 10 || q > 0)), M = [...C.mesh.keys()].filter((id) => C.mesh.get(id).bufs.length === 5), of = new Map(M.map((id) => [Y.form(id), C.mesh.get(id)])); if (of.size !== want.length || M.length !== want.length) w = `${M.length} forms, not ${want.length}`;
    for (const f of want) { const a = f.arrays, m = of.get(a.pos[0]); if (!m) { w ||= `form ${a.pos[0]} isn't made`; continue; } [a.pos, a.uv, a.nor, a.col, a.wind].forEach((A, i) => { if (Buffer.compare(Buffer.from(A.buffer), Buffer.from(m.bufs[i]))) w ||= `form ${a.pos[0]}: list ${i}`; }); if ([...m.ix].join() !== '0,1,2') w ||= `form ${a.pos[0]}: ${[...m.ix]}`; for (let k = 0; k < 3; k++) if (m.box.center[k] - m.box.half[k] !== a.box[k] || m.box.center[k] + m.box.half[k] !== a.box[k + 3]) w ||= `form ${a.pos[0]}'s box`; }
    add(`${turn + 1}, ${tier}: the plants' forms, each once, as they are stored`, w, `${M.length}`); const on = (f) => [...new Set([...C.draw.values()].filter((d) => f(Y.form(d.mesh))).map((d) => C.mi.get(d.mi).name))].sort().join(), tw = q > 1 ? '_sh' : '';
    add(`${turn + 1}, ${tier}: what draws the grass, and the trees`, on((k) => k >= 100) !== (q ? 'veg_low' + tw : '') ? `grass: ${on((k) => k >= 100)}` : on((k) => k >= 0 && k < 8) !== [`veg_low${tw}`, `veg_low_rock${tw}`].sort().join() ? `trees: ${on((k) => k >= 0 && k < 8)}` : '', on((k) => k >= 0)); const left = Y.end(); add(`${turn + 1}, ${tier}: nothing refused, nothing left behind`, C.bad[0] || left.join()); L?.free(); G.free(); const n = inUse(); if (used[tier]) add(`${turn + 1}, ${tier}: as much of the C++'s memory in use as after the last such flight`, n === used[tier] ? '' : `${n}, ${used[tier]} then`, n); used[tier] = n;
  } }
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
    const size = [16, 8, 8], subs = [40, 30, 30], L = new LawnK(size, subs), G = new GroveK(LOOKS, { reach: 1000, lo: 150, near: 0 }), Y = await layer(G, L, 'ultra', true), C = Y.C, R = 60; let bad = '', tufts = 0; const had = new Map(); Y.photos();
    const cell = (ci, cj) => { const r = rnd(ci * 31 + cj * 977), o = { b: new Float32Array(18) }; ['g', 'e', 'f'].forEach((k, q) => { const n = Math.floor(r() * [60, 12, 9][q]), A = (o[k] = new Float32Array(n * TUFT)), B = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; for (let i = 0; i < n; i++) { const v = [(ci + r()) * 16, r() * 5, (cj + r()) * 16]; A.set(v, i * TUFT); A[i * TUFT + 3] = q; for (let u = 0; u < 3; u++) { B[u] = Math.min(B[u], v[u] - 0.5); B[u + 3] = Math.max(B[u + 3], v[u] + 0.5); } } o.b.set(B, q * 6); }); return o; };
    for (let s = 0; s < 80; s++) {
      const x = s * 5 - (s > 50 ? (s - 50) * 40 : 0), z = Math.sin(s / 9) * 60; for (const k of L.look(x, z, R)) { const c = L.cell(k), o = cell(c.ci, c.cj); if (!L.put(k, 0, o)) { bad ||= 'not taken'; continue; } had.set(c.ci + ',' + c.cj, o); }
      Y.frame({ x, y: 5, z }, 150, R); const sets = [...C.set.values()].map((q) => ({ ...q, ...C.draw.get(q.draw) })).filter((q) => Y.form(q.mesh) >= 100 && q.shown); for (let kind = 0; kind < 3; kind++) { const A = [], W = []; for (const q of sets) if (Y.form(q.mesh) === 100 + kind) for (const b of q.blocks) for (let k = b.first; k < b.first + b.n; k++) { const p = q.rec.subarray(k * TUFT, k * TUFT + 3); A.push(name(p[0], p[1], p[2], 0)); for (let u = 0; u < 3; u++) if (p[u] < b.box[u] || p[u] > b.box[u + 3]) bad ||= 'outside its block'; }
        for (const [k, o] of had) { const [i, j] = k.split(',').map(Number), a = Math.max(0, Math.abs((i + 0.5) * 16 - x) - 8), e = Math.max(0, Math.abs((j + 0.5) * 16 - z) - 8); if (a * a + e * e > R * R) continue; const p = o['gef'[kind]]; for (let q = 0; q < p.length; q += TUFT) W.push(name(p[q], p[q + 1], p[q + 2], 0)); } bad ||= sameList(A, W); tufts += A.length; }
    }
    add('what is drawn is the tufts within reach, wherever they sit', bad, `${tufts} drawn`); { const n = Y.end().length; add('nothing refused, nothing left behind', C.bad[0] || (n ? `${n} left` : '')); } L.clear(); add('let go: all asked for again', L.look(0, 0, R).length > 40 ? '' : 'they weren\'t'); L.free(); G.free();
  }
  return out;
}
