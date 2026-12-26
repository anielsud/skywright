// Node suite: what a blow does to a building in C++ (kern/wreck.h, src/destruction.js) against the JavaScript it was ported from
// (tools/test/ref/destruction.js): the same share of the blow given back, the same holes, cuts, slots, heights and sounds, frame by frame, as
// buildings are holed, brought down, beheaded; a toppling top turns the same way until it lets go (when it does is chance). Then
// what chance has a hand in: debris comes to rest on the ground, in its building's colour; and everything is whole again after a reset.
import * as THREE from 'three';
import { putIn } from '../../src/kernMod.js';
import { Effects } from '../../src/effects.js';
import { Destruction as Ref } from './ref/destruction.js';
import { debrisDrawn, debrisOf } from './ref/airlayers/drawn.js';
export const nodeSuite = { files: ['kern/wreck.h', 'kern/fx.h', 'kern/game.cpp', 'src/destruction.js', 'src/effects.js', 'src/solidsK.js', 'tools/test/ref/destruction.js', 'tools/test/wreckk.js'], headless: true };
export const cases = () => ['nyc', 'lauterbrunnen', 'islands'].map((id) => ({ id, world: id, cost: id === 'nyc' ? 6 : 3 }));
const noop = new Proxy(function () {}, { get: () => noop, apply: () => noop }), V = (x, y, z) => new THREE.Vector3(x, y, z), DT = 1 / 60;

export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt(c.world), out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) }); W.reset();
  const T = W.towns, all = new Map(); for (const g of [T.city ? null : T.grid, T.city?.grid]) if (g) for (const a of g.values()) for (const e of a) if (e.dk && e[3] > 3 && !e.through && !e.passage && !all.has(e.dk)) all.set(e.dk, e);
  // spread out, so that what one does isn't in another's way: tall ones and low ones
  const L = [], pick = (E, n) => { let k = 0; for (const e of E) { if (k === n) break; if (L.every((q) => Math.hypot(q[0] - e[0], q[2] - e[2]) > 400)) { L.push(e); k++; } } }, E = [...all.values()].sort((a, b) => (a.dk < b.dk ? -1 : 1));
  pick(E.filter((e) => e[3] > 90), 4); pick(E.filter((e) => e.parts?.length > 1), 3); pick(E.filter((e) => e[3] < 40), 9 - L.length); if (L.length < 3) { add('buildings to hit', false, L.length); return out; }
  // what is done: [frame, building, share of what brings it down, how high up, which side]
  const DO = L.flatMap((e, i) => { const t = i * 7; return e[3] > 90 ? [[t, i, 0.02, 0.5, 0], [t + 30, i, i % 2 ? 0.3 : 0.2, i % 2 ? 0.45 : 0.4, 1]] : i % 3 === 0 ? [0.08, 0.05, 0.06, 0.07, 0.1].map((f, k) => [t + k * 30, i, f, 0.3 + k * 0.1, k]) : i % 3 === 1 ? [[t, i, 0.3, 0.5, 0], [t + 40, i, 0.9, 0.5, 2]] : [[t, i, 1.3, 0.4, 3]]; });
  // -> a row a building every 10 frames, the gives, the sounds
  const run = (D, blow, state, fx) => {
    const was = W.destruct; W.destruct = D; const rows = [], gives = [], ev = [], B = []; let n = 0; try {
      for (let f = 0; f < 700; f++) {
        for (const [t, i, share, up, side] of DO) if (t === f) { const e = L[i]; B[i] ||= D.get(e); const o = B[i].ob, s = state(D, B[i]), d = [[1, 0], [0, 1], [-1, 0], [0, -1]][side % 4], x = d[0] * o.hl * 0.98, z = d[1] * o.hw * 0.98, u = V(o.ux * d[0] - o.uz * d[1], 0, o.uz * d[0] + o.ux * d[1]); gives.push(blow(D, B[i], s.hp * share, V(o.x + x * o.ux - z * o.uz, s.y0 + (s.y1 - s.y0) * up, o.z + x * o.uz + z * o.ux), u.negate())); }
        const E = []; D.update(DT, fx, { x: L[0][0], y: 100, z: L[0][2] }, E); for (const e of E) ev.push(`${f} ${e.type} ${e.phase || (['wood', 'metal', 'glass', 'fuel'].includes(e.material) ? e.material : 'stone') /* (what it sounds of) */ + ' ' + e.glass} ${e.size.toFixed(2)} ${(e.power || 0).toFixed(3)} ${e.pos.x.toFixed(4)},${e.pos.y.toFixed(4)},${e.pos.z.toFixed(4)}`);
        if (f % 10 === 0) B.forEach((b, i) => { const s = state(D, b); rows.push([f, i, s.cut > 1e8 ? 0 : s.cut, s.slot, s.down ? 1 : 0, s.falling ? 1 : 0, s.holes, L[i][3], b.flag]); }); n = Math.max(n, D.states.size);
      } } finally { W.destruct = was; } return { rows, gives, ev, n };
  };
  const R = new Ref(W); R.fx = noop; R.setFlag = (B, v) => { B.flag = v; }; /* (whose vertices are marked: citystream.js, framek.js) */ { const { shift } = R; R.shift = (ks, dys, n) => { const m = W.kern.E.memory.buffer, G = T.grid; new Int32Array(m, ks, n).forEach((k, i) => { const B = G.at?.[k] && R.states.get(G.at[k].dk); if (B) shift.call(R, B, new Float32Array(m, dys, n)[i]); }); }; } /* (all that moved in one call now) */ const rnd = Math.random; let a; Math.random = () => 0.5; try { for (let k = 0; k < 2; k++) { if (k) { R.reset(); R.fx = noop; } a = run( /* (twice: the first time round, the ground under a town settles as it is first stood on) */ R, (q, B, E, p, d) => q.damage(B, E, p, d, q.normal(B, p, V()), 40), (_, B) => ({ y0: B.y0, y1: B.y1, hp: B.hp, cut: B.cut, slot: B.slot, down: B.collapsed, falling: !!B.anim, holes: B.holes.length }), noop); } R.reset(); } finally { Math.random = rnd; }
  const D = W.destruct, fx = new Effects({ world: W }); D.fx = fx; const h0 = L.map((e) => e[3]), b = run(D, (q, B, E, p, d) => q.damage(B, E, p, d), (q, B) => q.state(B), fx);
  const worst = (x, y) => { let m = x.length === y.length ? 0 : Infinity, at = ''; x.forEach((r, i) => r.forEach((v, k) => { const d = Math.abs(v - y[i]?.[k]); if (!(d <= m)) { m = d; at = `row ${r} against ${y[i]}`; } })); return [m, at]; };
  { const [m, at] = worst(a.rows, b.rows); add('cuts, holes, slots and heights as before', m < 1e-3, `${a.rows.length} rows, ${a.n} buildings, worst ${m} ${at}`); }
  { const [m, at] = worst([a.gives], [b.gives]); add('the same share of each blow given back', m < 1e-9, `${a.gives.length} blows: ${b.gives.join(' ')}; worst ${m} ${at}`); }
  // (a toppled top lands where chance has it: what it lands on aside, the same sounds)
  { const like = (s, t) => { const a = s.split(' '), b = t.split(' '), q = b.pop().split(','); return a.pop().split(',').every((v, i) => Math.abs(v - q[i]) <= 2e-3) && a.join(' ') === b.join(' '); }, own = (E) => E.filter((s) => { const p = s.split(' ').at(-1).split(',').map(Number); return L.some((e) => Math.hypot(e[0] - p[0], e[2] - p[2]) < 60); }), x = own(a.ev), y = own(b.ev), top = L.some((e) => e[3] > 90), miss = x.filter((s) => !y.some((t) => like(s, t))); add('the same sounds', top ? miss.length <= x.length * 0.1 : !miss.length && x.length === y.length, `${x.length} against ${y.length}; ${miss.slice(0, 4).join(' | ')} AGAINST ${y.filter((s) => !x.some((t) => like(s, t))).slice(0, 4).join(' | ')}`); }
  // debris: in its building's colour, and lying on the ground in the end
  { const NC = 256, looks = new Float32Array(NC * 8); for (let k = 0; k < NC; k++) looks.set([1, 1, 1, 0, 0, 1, 1, 1], k * 8); for (let f = 0; f < 1800; f++) D.update(DT, fx, { x: 0, y: 0, z: 0 }, []); { const E = D.K.E; E.wrLooks(D.p, putIn(E, looks), NC); } const I = debrisDrawn(D), n = I[1], q = debrisOf(D, I, 0); const up = [...D.states.values()].map((B) => [B.ob, D.state(B)]).filter(([, s]) => s.top === s.top && s.top - s.y0 > 10).map(([o]) => o); let under = 0, high = 0;
    for (let k = 0; k < n; k++) { const o = k * 16, x = q[o + 3], y = q[o + 7], z = q[o + 11], g = W.sampleToday(x, z); if (y < g - 0.5) under++; if (y > g + 16 && !up.some((o) => Math.hypot(o.x - x, o.z - z) < 70)) high++; } add('debris lies on the ground', n > 20 && !under && !high, `${n} chunks, ${under} under it, ${high} well over it (but on a tower's stump)`); }
  D.reset(); { const e = L.at(-1), B = D.get(e), w = B.look.wall; D.fx = fx; D.damage(B, D.state(B).hp * 2, V(B.ob.x + B.ob.ux * B.ob.hl * 0.99, e[1] + e[3] / 2, B.ob.z + B.ob.uz * B.ob.hl * 0.99), V(-B.ob.ux, 0, -B.ob.uz)); for (let f = 0; f < 90; f++) D.update(DT, fx, { x: 0, y: 0, z: 0 }, []); const I = debrisDrawn(D), n = I[1], q = debrisOf(D, I, 0); let own = 0; for (let k = 0; k < n; k++) { const s = q[k * 16 + 12] / Math.max(1e-6, w[0]); if (s > 0.85 && s < 1.11 && [1, 2].every((j) => Math.abs(q[k * 16 + 12 + j] - w[j] * s) < 0.02)) own++; } add('debris has its building\'s colour', n > 10 && own > n * 0.4, `${own} of ${n}: wall ${w.map((x) => x.toFixed(2))}`); }
  D.reset();
  // a top knocked off: turning over its edge as before (the last moment before it lets go), and what a plane meets is where it is
  const tall = L.find((e) => e[3] > 90); if (tall) {
    const at = (q) => V(q.ob.x, tall[1] + tall[3] * 0.75, q.ob.z), dir = V(1, 0, 0); R.fx = noop; W.destruct = R; let P, m = 0, f = 0; try { const B = R.get(tall); R.topCollapse(B, at(B), dir, dir.clone().negate(), 'topple'); P = R.proxies[0]; } finally { W.destruct = D; }
    D.fx = fx; R.reset(); const B = D.get(tall); D.behead(B, at(B), dir); const q = new THREE.Matrix4(); let hit = 0, tried = 0; add('a top comes off', P && D.tops === 1 && D.falling()[0].boxes.length === P.boxes.length, `${D.tops} falling, ${P?.boxes.length} boxes`);
    if (P && D.tops) { for (; P.th < 0.3 && f < 900; f++) { P.release = 9; R.stepProxy(P, DT); D.update(DT, fx, { x: 0, y: 0, z: 0 }, []); const F = D.falling()[0]; if (!F) break; q.fromArray(F.m); for (let k = 0; k < 16; k++) m = Math.max(m, Math.abs(q.elements[k] - P.mesh.matrixWorld.elements[k])); if (f % 20 === 0) for (const b2 of F.boxes) { tried++; if (D.pieceHit(V(b2.x, b2.y, b2.z).applyMatrix4(q))) hit++; } }
      add('it turns over its edge as before', f > 20 && m < 0.02, `${f} frames, worst ${m}`); add('a plane meets it where it is', tried && hit === tried, `${hit} of ${tried}`); let g = 0; while (D.tops && g++ < 1200) D.update(DT, fx, { x: 0, y: 0, z: 0 }, []); add('it lands and breaks up', !D.tops && D.info().chunks > 10, `after ${(g * DT).toFixed(1)} s, ${JSON.stringify(D.info())}`); }
  }
  D.reset(); const i = D.info(), left = Object.entries(i).filter(([k, v]) => (k === 'free' ? v !== 254 : v)); add('whole again after a reset', !left.length && L.every((e, k) => Math.abs(e[3] - h0[k]) < 1e-6), `${JSON.stringify(i)}`);
  // the particles: a start is written as asked (what is sent of them: fxdraw.js)
  { const P = fx.smoke, s0 = P.look().spawns; P.add(1, 2, 3, 4, 5, 6, 7, 8, 9, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6); const k = P.look(), r = new Float32Array(fx.E.memory.buffer, k.at + ((k.head + 2999) % 3000) * 80, 20); add('a particle\'s start as asked', k.spawns === s0 + 1 && [1, 2, 3, k.t, 4, 5, 6, 7].every((v, j) => Math.abs(r[j] - v) < 1e-3) && Math.abs(r[10] - 0.5) < 1e-6 && Math.abs(r[17] - 9) < 1e-6, JSON.stringify(k));
    const n0 = fx.fire.look().spawns; fx.explosion(V(0, 5, 0), 1); add('an explosion', fx.fire.look().spawns > n0, `${fx.fire.look().spawns} of fire`); fx.dispose(); D.fx = null; }
  return out;
}
