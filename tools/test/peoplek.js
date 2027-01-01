// Node suite: people in C++ (kern/people.h, kern/throng.h, src/peopleK.js): New York's people and street furniture worked out round a busy corner at Low and at Ultra: there, finite, drawn
// as the figures they should be, sent only when someone changes, and nothing left behind. (On foot and knocked over: walker.js, crowd.js.)
import * as THREE from 'three';
import { pageCore } from './node/pagecore.mjs';
import { layerDefs } from '../../src/gfx/layers.js';
import '../../src/gfx/layers/people.js';
export const nodeSuite = { files: ['kern/people.h', 'kern/throng.h', 'kern/pen.h', 'kern/setup.h', 'kern/show.h', 'src/gfx/stageK.js', 'src/gfx/layers/people.js', 'tools/test/node/pagecore.mjs', 'tools/test/tapecore.js', 'kern/game.cpp', 'src/peopleK.js', 'src/worldK.js', 'src/crowd.js', 'tools/test/peoplek.js'], headless: true };
export const cases = () => [{ id: 'crowd low', tier: 'low', world: 'nyc', cost: 4 }, { id: 'crowd ultra', tier: 'ultra', world: 'nyc', cost: 7 }, { id: 'village', tier: 'medium', world: 'lauterbrunnen', cost: 5 }];

const rowsOf = (P) => { const out = []; for (let i = 0; i < P.length; i += 16) out.push(Array.from(P.subarray(i, i + 16))); return out; };
const order = (a, b) => { for (let k = 0; k < a.length; k++) if (Math.abs(a[k] - b[k]) > 1e-3) return a[k] - b[k]; return 0; };
// the most two lists of rows differ in any number (Infinity: not as many)
function apart(A, B) { if (A.length !== B.length) return Infinity; A.sort(order); B.sort(order); let d = 0; for (let i = 0; i < A.length; i++) for (let k = 0; k < A[i].length; k++) d = Math.max(d, Math.abs(A[i][k] - B[i][k])); return d; }
// the crowd as the renderer ends up with it (kern/throng.h): every run a drawable of its own figure, its rows as they are, in a box they're all within; a run written again sent again, the rest not; hidden; put away
async function drawn(W, C, rows, add) {
  const mine = W.crowd; W.crowd = C; try { await drawnBy(W, C, rows, add); } finally { W.crowd = mine; }
}
async function drawnBy(W, C, rows, add) {
  const P = await pageCore(), T = P.C, LY = await P.layer(layerDefs().find((d) => d.id === 'world.crowd.group'), { world: W }), cam = new THREE.PerspectiveCamera(), go = (on = true) => { C.group.visible = on; return LY.frame({ camera: cam }); }; go(); go();
  const L = C.figures.meta.levels, got = [[], []], bad = []; for (const d of T.shown()) { const M = T.mesh.get(d.mesh), k = L.findIndex((l) => l.verts === M.verts), S = d.set; if (k < 0 || M.nix !== L[k].tris * 3 || d.count < M.nix) bad.push(`a figure of ${M.verts} points`); const R = rowsOf(S.rec.subarray(0, S.count * 16)); got[Math.max(0, k)].push(...R); for (const r of R) for (const s of [0, 1]) for (const h of [0, r[10]]) for (const w of [-0.3, 0.3]) { /* (their feet and the top of their head, an arm's reach each way) */ const p = [r[0] + r[4] * r[3] * s + w, r[1] + r[6] * s + h, r[2] + r[5] * r[3] * s + w]; if (p.some((x, a) => Math.abs(x - S.box.center[a]) > S.box.half[a] + 1e-3)) bad.push('someone outside their box'); }
    const v = T.tex.get(Object.values(T.mi.get(d.mi).tex)[0]); if (v.w !== L[k].verts * 2 || v.h !== C.figures.meta.frames.count || v.format !== 3 || v.data.byteLength !== v.w * v.h * 8) bad.push('its poses'); }
  add('drawn: everyone, as the figure they should be', !bad.length && [0, 1].every((k) => got[k].length === rows[k].length && apart(got[k], [...rows[k]]) === 0), bad.slice(0, 3).join('; ') || `${got[0].length} near and ${got[1].length} far in ${T.shown().length} runs`);
  const quiet = go(), runs = T.shown().length; const who = C.around(C.ts[0], C.ts[1], 100)[0]; C.k.hide(who); C.k.gather(C.at); const again = go(); C.k.show(who); C.k.gather(C.at); go(); add('drawn: nothing sent till someone changes, then their chunk\'s', quiet === 0 && again > 0 && again <= 8, `${quiet} records, then ${again} of ${runs} runs`);
  go(false); const hid = T.shown().length; go(); add('drawn: hidden and back', hid === 0 && T.shown().length === runs, `${hid}, then ${T.shown().length} of ${runs}`);
  { const at = C.at; C.k.gather({ x: at.x + 1e5, y: at.y, z: at.z }); go(); const none = T.shown().length; C.k.gather(at); go(); add('drawn: nobody once they are all far behind, and back', none === 0 && T.shown().length === runs, `${none}, then ${T.shown().length} of ${runs}`); }
  LY.end(); await new Promise((r) => setTimeout(r)); P.gfx.flush(); const no = [...T.bad, ...T.left().map((x) => x + ' left')]; /* (the ground's kit goes a moment after its last layer) */ add('drawn: nothing the renderer would refuse, nothing left behind', !no.length, no.slice(0, 4).join('; '));
}
// a mountain village's things (kern/people.h lane): its own kinds and none of New York's, on dry land that is no road, and none where there is no village
async function village(c, add) {
  const { worldAt, settle } = await import('./node/world.mjs'), { world: W } = await worldAt('lauterbrunnen'), { Crowd } = await import('../../src/crowd.js'); W.reset(); const was = W.qName, held = [...W.group.children]; W.qName = c.tier; const b = new Crowd(W); W.qName = 'low'; const none = new Crowd(W); W.qName = was;
  const all = (b, x, z) => { const p = new THREE.Vector3(x, settle(W, x, z).height(x, z) + 2, z); while (b.work(p, Infinity)); b.gather(p); const F = b.k.furniture, n = F.length / 9; return Array.from({ length: n }, (_, k) => rowsOf(b.k.rows(F[k * 9], F[k * 9 + 1]))); };
  const K = all(b, 8519, 4177), own = K.slice(15, -1), L = own.flat(), kinds = own.filter((r) => r.length).length; add('the village has things of its own, and none of a city\'s', L.length > 60 && kinds >= 10 && !K.slice(0, 15).flat().length, `${L.length} of ${kinds} kinds, ${K.slice(0, 15).flat().length} of a city's`);
  const bad = L.filter((r) => !r.every(Number.isFinite) || W.squares.kind(r[3], r[11]) === 2 || Math.abs(W.squares.height(r[3], r[11]) - r[7]) > 0.6); add('each on the ground there, and on no road', !bad.length, `${bad.length} of ${L.length}${bad.length ? ': ' + bad.slice(0, 5).map((r) => [r[3], r[7], r[11]].map(Math.round).join(' ')).join('; ') : ''}`);
  add('none at Low', !all(none, 8519, 4177).flat().length, 'some'); for (const o of [...W.group.children]) if (!held.includes(o)) W.group.remove(o);
}
export async function runCase(c) {
  const out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) }); if (c.id === 'village') { await village(c, add); return out; }
  const { worldAt, settle } = await import('./node/world.mjs'), { world: W } = await worldAt('nyc'), { Crowd } = await import('../../src/crowd.js'); W.reset();
  const was = W.qName, held = [...W.group.children]; W.qName = c.tier; const b = new Crowd(W); W.qName = was; const [x, z] = b.ts, cam = new THREE.PerspectiveCamera(); cam.position.set(x + 10, settle(W, x, z).height(x, z) + 2, z + 10);
  while (b.work(cam.position, Infinity));
  b.gather(b.at = cam.position); const R = b.k.runs, near = [[], []]; for (let k = 0; k < R.length / 9; k++) if (R[k * 9 + 1]) near[k & 1].push(...rowsOf(b.k.rows(R[k * 9], R[k * 9 + 1])));
  add('people and street furniture round the corner', b.stats.people > 80 && (c.tier === 'low') === !b.stats.furn && near.every((L) => L.length > 5 && L.flat().every(Number.isFinite)), `${b.stats.people} people, ${b.stats.furn} pieces; ${near[0].length} near and ${near[1].length} far drawn`);
  await drawn(W, b, near, add);
  if (c.tier === 'ultra') { const F = b.k.furniture, n = [0, 1, 2].map((k) => rowsOf(b.k.rows(F[k * 9], F[k * 9 + 1])).length); add('hydrants (the benches and bins are parts of their squares)', n[1] > 20 && !n[0] && !n[2], n.join()); }
  if (c.tier === 'ultra') { /* trash, boxes, crates and newspapers stand where there are houses, not on a park's grass */
    const city = (px, pz) => { const p = new THREE.Vector3(px, settle(W, px, pz).height(px, pz) + 2, pz); while (b.work(p, Infinity)); b.gather(p); const F = b.k.furniture; return [4, 5, 6, 7, 8, 13].map((k) => rowsOf(b.k.rows(F[k * 9], F[k * 9 + 1])).filter((r) => Math.hypot(r[3] - px, r[11] - pz) < 150).length).reduce((a, n) => a + n, 0); };
    const park = city(-6700, 4300), town = city(x, z); add('no trash in the park by the lake, and some in the streets', !park && town > 3, `${park} in the park, ${town} in the streets`); }
  const about = b.around(x, z, 60); add('the people about a point are by it', about.length > 3 && about.every((o) => Math.hypot(o.x - x, o.z - z) < 75 && [o.y, o.yaw, o.sp].every(Number.isFinite)), `${about.length}`);
  for (const o of [...W.group.children]) if (!held.includes(o)) W.group.remove(o); /* (the World is shared: another suite looks at all it holds) */ return out;
}
