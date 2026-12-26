// Node suite: people in C++ (kern/people.h, src/peopleK.js) against the JavaScript they were ported from (tools/test/ref/crowd.js,
// walker.js, ragdoll.js):
//   crowd     New York's people and street furniture worked out round a busy corner at Low and at Ultra: the same people, each in
//             the same place, clothes and all, and the same near and far figures drawn
//   on foot   the same walks at the same buildings, trees, kerbs, water and a parked buggy: in the same place every step
//   knocked   a body knocked over on flat ground, by a wall and on a buggy: its joints a quarter of a second in and where it stands up
import { OLD_STREETS } from './crowd.js';
import * as THREE from 'three';
import { pageCore } from './node/pagecore.mjs';
import { layerDefs } from '../../src/gfx/layers.js';
import '../../src/gfx/layers/people.js';
export const nodeSuite = { files: ['kern/people.h', 'kern/throng.h', 'kern/pen.h', 'kern/setup.h', 'kern/show.h', 'src/gfx/stageK.js', 'src/gfx/layers/people.js', 'tools/test/node/pagecore.mjs', 'tools/test/tapecore.js', 'kern/game.cpp', 'src/peopleK.js', 'src/worldK.js', 'src/crowd.js', 'src/walker.js', 'kern/afoot.h', 'tools/test/ref/crowd.js', 'tools/test/ref/walker.js', 'tools/test/ref/ragdoll.js', 'tools/test/peoplek.js'], headless: true };
export const cases = () => [{ id: 'crowd low', kind: 'crowd', tier: 'low', world: 'nyc', cost: 5 }, { id: 'crowd medium', kind: 'crowd', tier: 'medium', world: 'nyc', cost: 6 }, { id: 'crowd high', kind: 'crowd', tier: 'high', world: 'nyc', cost: 7 }, { id: 'crowd ultra', kind: 'crowd', tier: 'ultra', world: 'nyc', cost: 8 }, { id: 'nyc on foot', kind: 'foot', world: 'nyc', cost: 5 }, { id: 'islands on foot', kind: 'foot', world: 'islands', cost: 4 }, { id: 'knocked', kind: 'doll', cost: 3 }];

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
export async function runCase(c, { presets }) {
  const out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  if (c.kind === 'crowd') {
    const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt('nyc'), { Crowd } = await import('../../src/crowd.js'), { Crowd: Ref } = await import('./ref/crowd.js'); W.reset();
    const was = W.qName, held = [...W.group.children]; W.qName = c.tier; const a = new Ref(W, OLD_STREETS), b = new Crowd(W, OLD_STREETS); W.qName = was; const [x, z] = b.ts, cam = new THREE.PerspectiveCamera(); cam.position.set(x + 10, W.layout.heightAt(x, z) + 2, z + 10);
    const some = [...new Set([[0, 0], [-120, 0], [120, 0], [0, 400], [0, -400]].map(([i, k]) => { W.layout.heightAt(x + i, z + k); return W.layout.at(x + i, z + k); }))]; // (the chunks round there, by name: the World is shared, and another suite may have loaded others first)
    for (const L of some) { b.come(L); a.chunks.set(L.k, { c: L, cells: null }); } for (let k = 0; k < 600; k++) b.K().come({ ix: 1e4 + k, iz: 1e4, L: { x0: 1e6 + k, z0: 1e6, size: 500 } }); /* (more chunks than any flight holds: its tables grow) */ const made = (C, L) => C.K().make(L);
    let tJ = 0, tC = 0, d = 0, n = 0; for (const L of some) { for (const _ of a.chunkGen({ c: L })); } a.stats.people = a.stats.furn = 0; for (const L of some) { made(b, L); b.go(L.k); b.come(L); const e = a.chunks.get(L.k), t0 = performance.now(); for (const _ of a.chunkGen(e)); const t1 = performance.now(); made(b, L); tJ += t1 - t0; tC += performance.now() - t1; }
    for (const k of [...a.chunks.keys()]) if (!some.some((L) => L.k === k)) a.chunks.delete(k); const only = new Set(some.map((L) => L.k)); for (const k of [...b.chunks.keys()]) if (!only.has(k)) b.go(k);
    a.gather(cam.position); b.gather(b.at = cam.position); const R = b.k.runs, near = [[], []], old = [rowsOf(a.near.userData.ib.array.subarray(0, a.near.geometry.instanceCount * 16)), rowsOf(a.far.userData.ib.array.subarray(0, a.far.geometry.instanceCount * 16))];
    for (let k = 0; k < R.length / 9; k++) if (R[k * 9 + 1]) near[k & 1].push(...rowsOf(b.k.rows(R[k * 9], R[k * 9 + 1])));
    add('as many people and pieces of furniture', b.stats.people === a.stats.people && b.stats.furn === a.stats.furn && a.stats.people > 80, `${a.stats.people} people, ${a.stats.furn} pieces, now ${b.stats.people} and ${b.stats.furn}; ${tJ.toFixed(1)} ms, now ${tC.toFixed(1)}`);
    for (const [k, w] of [[0, 'near'], [1, 'far']]) { n = old[k].length; d = apart(old[k], near[k]); add(`the same ${w} figures drawn`, n > 5 && d < 2e-3, `${n}, now ${near[k].length}; most apart ${d.toExponential(1)}`); }
    await drawn(W, b, near, add);
    if (c.tier === 'ultra') { const F = b.k.furniture; [0, 1, 2].forEach((k) => { const m = a.furnKinds[k], A = Array.from({ length: m.count }, (_, i) => { const e = m.instanceMatrix.array.subarray(i * 16, i * 16 + 16); return [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]]; }), B = rowsOf(b.k.rows(F[k * 9], F[k * 9 + 1])).map((r) => r.slice(0, 12)), e = apart(A, B); add(`the same ${['benches', 'hydrants', 'bins'][k]}`, A.length > 0 && e < 2e-3, `${A.length}, now ${B.length}; most apart ${e.toExponential(1)}`); }); }
    b.t = a.U.uCrT.value = 123.4; const p = a.around(x, z, 60).map((o) => [o.x, o.y, o.z, o.yaw, o.sp, o.h, o.ph]), q = b.around(x, z, 60).map((o) => [o.x, o.y, o.z, o.yaw, o.sp, o.h, o.ph]), e = apart(p, q); add('the people about a point are where they were', p.length > 3 && e < 1e-3, `${p.length}, now ${q.length}; most apart ${e.toExponential(1)}`); for (const o of [...W.group.children]) if (!held.includes(o)) W.group.remove(o); /* (the World is shared: another suite looks at all it holds) */ return out;
  }
  const { Walker } = await import('../../src/walker.js'), { Walker: Ref, exitSpot: refSpot, reach: refReach } = await import('./ref/walker.js'), { exitSpot, reach } = await import('../../src/walker.js'), { Aircraft, REALISM } = await import('../../src/aircraft.js'), buggy = () => new Aircraft(JSON.parse(JSON.stringify(presets.find((p) => p.name === 'Dune Buggy'))), REALISM.pilot);
  if (c.kind === 'foot') {
    const { worldAt } = await import('./node/world.mjs'), { world: W, env } = await worldAt(c.world); W.reset(); const no = Object.create(W, { crowd: { value: null } }), s = W.landStart('park')?.pos ?? new THREE.Vector3(W.runway.x, 0, W.runway.len / 2 - 60), ac = buggy(); ac.spawn(env, new THREE.Vector3(s.x, W.groundAt(s.x, s.z).h, s.z), 0.7);
    let worst = 0, where = '', n = 0, blocked = 0, off = 0, tJ = 0, tC = 0;
    for (let k = 0; k < 24; k++) {
      const h = k * 0.2618, a = new Ref({ figure: false }), b = new Walker({ figure: false }), r = k % 3 === 0 ? 6 : 40 + k * 14; for (const w of [a, b]) { w.vehicle = ac; w.place(env, s.x + Math.sin(h) * r, s.z + Math.cos(h) * r, 0); }
      for (let f = 0; f < 360; f++) { const g = h + (k % 3 === 0 ? Math.PI : 0) + 0.4 * Math.sin(f / 70), i = { mx: Math.sin(g), mz: Math.cos(g), run: k % 2 === 0, jump: f % 90 === 40 }, t0 = performance.now(); a.step(1 / 60, i, env, no); const t1 = performance.now(); b.step(1 / 60, i, env, no); tJ += t1 - t0; tC += performance.now() - t1; n++; const d = a.x.distanceTo(b.x); if (d > worst) { worst = d; where = `walk ${k}, ${(f / 60).toFixed(1)} s, at ${a.x.x.toFixed(0)}, ${a.x.z.toFixed(0)}`; } }
      blocked += a.blocked ? 1 : 0; off = Math.max(off, Math.abs(a.heading - b.heading), Math.abs(a.blocked - b.blocked));
    }
    add('every walk goes as it did', worst < 1e-6 && off < 1e-6 && blocked > 5, `most apart ${worst.toExponential(1)} m${worst > 1e-6 ? ` (${where})` : ''} over ${n} steps, ${blocked} of 24 walks held up by something; ${(tJ / n * 1e3).toFixed(1)} us a step, now ${(tC / n * 1e3).toFixed(1)}`);
    const p = refSpot(ac, env, no), q = exitSpot(ac, env, no); add('out of the buggy at the same spot', p && q && Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < 1e-9 && Math.abs(p.heading - q.heading) < 1e-9, `${JSON.stringify(p)}, now ${JSON.stringify(q)}`);
    let far = 0; for (let k = 0; k < 40; k++) { const f = new THREE.Vector3(s.x + Math.sin(k) * k * 0.2, ac.x.y - 0.5, s.z + Math.cos(k) * k * 0.2); far = Math.max(far, Math.abs(refReach(ac, f) - reach(ac, f))); } add('as far from it', far < 1e-9, far.toExponential(1)); return out;
  }
  const { Ragdoll: RefDoll } = await import('./ref/ragdoll.js'), { BONES } = await import('./ref/people.js'), { standing } = await import('./ref/hits.js'), wall = { x: 6, z: 0, ux: 0.8, uz: 0.6, hl: 1, hw: 4, y0: 0, y1: 10, e: null };
  for (const how of ['open ground', 'a wall', 'a buggy']) {
    const env = { groundAt: () => ({ h: 0, n: new THREE.Vector3(0, 1, 0), type: 'runway' }), maxGround: () => 0, windAt: () => new THREE.Vector3(), ...(how === 'a wall' ? { walls: (x, z, r, o = []) => { o.length = 0; o.push(wall); return o; } } : {}) }, ac = how === 'a buggy' ? buggy() : null; await standing(how === 'a wall' ? [wall] : []); ac?.spawn(env, new THREE.Vector3(2.5, 0, 0), 0.4);
    const [a, b] = [[Ref, (w, h) => new RefDoll(w.figure, w.rig, BONES, h, { env, ac })], [Walker, (w, h) => { w.vehicle = ac; w.knock(h, env); return { update: (dt) => { w.step(dt, null, env, null); return !!w.down; }, at: () => w.down.at() }; }]].map(([W, mk]) => { const w = new W({ seed: 1 }).place(env, 0, 0, -Math.PI / 2); new THREE.Group().add(w.root); return { w, d: mk(w, { v: new THREE.Vector3(9, 0, 1), y: 0.6, hop: 2 }) }; });
    let early = 0, bones = 0, tJ = 0, tC = 0, n = 0, on = [true, true]; 
    for (let f = 0; f < 900 && (on[0] || on[1]); f++) { const t0 = performance.now(); if (on[0]) on[0] = a.d.update(1 / 60); const t1 = performance.now(); if (on[1]) on[1] = b.d.update(1 / 60); if (f < 60) { tJ += t1 - t0; tC += performance.now() - t1; n++; }
      if (f < 15) { const P = b.d.at(); a.d.x.forEach((v, i) => { early = Math.max(early, Math.hypot(v.x - P[i * 3], v.y - P[i * 3 + 1], v.z - P[i * 3 + 2])); }); const B = b.w.rig.bones; a.w.figure.children.filter((q) => q.isBone).forEach((q, i) => { const p = q.position, u = q.quaternion, o = 54 + i * 4; bones = Math.max(bones, Math.hypot(p.x - B[i * 3], p.y - B[i * 3 + 1], p.z - B[i * 3 + 2]), 1 - Math.abs(u.x * B[o] + u.y * B[o + 1] + u.z * B[o + 2] + u.w * B[o + 3])); }); } }
    add(`by ${how}: tumbles as it did`, early < 1e-5 && bones < 1e-5, `joints ${early.toExponential(1)} m apart at most in the first quarter second, bones ${bones.toExponential(1)}; ${(tJ / n).toFixed(3)} ms a frame, now ${(tC / n).toFixed(3)}`);
    const d = a.w.root.position.distanceTo(b.w.root.position); add(`by ${how}: gets up, near where it did`, !on[0] && !on[1] && d < 0.6 && Math.abs(b.w.root.position.y) < 1e-6, `${d.toFixed(2)} m apart`); /* (a tumble makes much of a last bit) */
  }
  await standing(); return out;
}
