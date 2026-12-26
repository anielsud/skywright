// Node suite: people in C++ (kern/people.h, kern/throng.h, src/peopleK.js): New York's people and street furniture worked out round a busy corner at Low and at Ultra: there, finite, drawn
// as the figures they should be, sent only when someone changes, and nothing left behind. (On foot and knocked over: walker.js, crowd.js.)
import { OLD_STREETS } from './crowd.js';
import * as THREE from 'three';
import { pageCore } from './node/pagecore.mjs';
import { layerDefs } from '../../src/gfx/layers.js';
import '../../src/gfx/layers/people.js';
export const nodeSuite = { files: ['kern/people.h', 'kern/throng.h', 'kern/pen.h', 'kern/setup.h', 'kern/show.h', 'src/gfx/stageK.js', 'src/gfx/layers/people.js', 'tools/test/node/pagecore.mjs', 'tools/test/tapecore.js', 'kern/game.cpp', 'src/peopleK.js', 'src/worldK.js', 'src/crowd.js', 'tools/test/peoplek.js'], headless: true };
export const cases = () => [{ id: 'crowd low', tier: 'low', world: 'nyc', cost: 4 }, { id: 'crowd ultra', tier: 'ultra', world: 'nyc', cost: 7 }];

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
export async function runCase(c) {
  const out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt('nyc'), { Crowd } = await import('../../src/crowd.js'); W.reset();
  const was = W.qName, held = [...W.group.children]; W.qName = c.tier; const b = new Crowd(W, OLD_STREETS); W.qName = was; const [x, z] = b.ts, cam = new THREE.PerspectiveCamera(); cam.position.set(x + 10, W.layout.heightAt(x, z) + 2, z + 10);
  const some = [...new Set([[0, 0], [-120, 0], [120, 0], [0, 400], [0, -400]].map(([i, k]) => { W.layout.heightAt(x + i, z + k); return W.layout.at(x + i, z + k); }))]; // (the chunks round there, by name: the World is shared, and another suite may have loaded others first)
  for (const L of some) b.come(L); for (let k = 0; k < 600; k++) b.K().come({ ix: 1e4 + k, iz: 1e4, L: { x0: 1e6 + k, z0: 1e6, size: 500 } }); /* (more chunks than any flight holds: its tables grow) */
  for (const L of some) { b.K().make(L); b.go(L.k); b.come(L); b.K().make(L); } const only = new Set(some.map((L) => L.k)); for (const k of [...b.chunks.keys()]) if (!only.has(k)) b.go(k);
  b.gather(b.at = cam.position); const R = b.k.runs, near = [[], []]; for (let k = 0; k < R.length / 9; k++) if (R[k * 9 + 1]) near[k & 1].push(...rowsOf(b.k.rows(R[k * 9], R[k * 9 + 1])));
  add('people and street furniture round the corner', b.stats.people > 80 && (c.tier === 'low') === !b.stats.furn && near.every((L) => L.length > 5 && L.flat().every(Number.isFinite)), `${b.stats.people} people, ${b.stats.furn} pieces; ${near[0].length} near and ${near[1].length} far drawn`);
  await drawn(W, b, near, add);
  if (c.tier === 'ultra') { const F = b.k.furniture, n = [0, 1, 2].map((k) => rowsOf(b.k.rows(F[k * 9], F[k * 9 + 1])).length); add('benches, hydrants and bins', n.every((v) => v > 0), n.join()); }
  const about = b.around(x, z, 60); add('the people about a point are by it', about.length > 3 && about.every((o) => Math.hypot(o.x - x, o.z - z) < 75 && [o.y, o.yaw, o.sp].every(Number.isFinite)), `${about.length}`);
  for (const o of [...W.group.children]) if (!held.includes(o)) W.group.remove(o); /* (the World is shared: another suite looks at all it holds) */ return out;
}
