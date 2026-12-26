// Node suite: buildings knocked about (kern/wreck.h, src/destruction.js): blows of every size make holes and bring them down, the same twice; debris lies on the ground in its building's colour;
// a tower's top comes off, is met in the air and lands; all of it whole again after a reset.
import * as THREE from 'three';
import { putIn } from '../../src/kernMod.js';
import { Effects } from '../../src/effects.js';
import { debrisDrawn, debrisOf } from './records.js';
export const nodeSuite = { files: ['kern/wreck.h', 'kern/touch.h', 'kern/homes.h', 'kern/placeTowns.h', 'kern/fx.h', 'kern/game.cpp', 'src/destruction.js', 'src/effects.js', 'src/solidsK.js', 'tools/test/records.js', 'tools/test/wreckk.js'], headless: true };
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
  const D = W.destruct, fx = new Effects({ world: W }); D.fx = fx; const h0 = L.map((e) => e[3]), go = () => run(D, (q, B, E, p, d) => q.damage(B, E, p, d), (q, B) => q.state(B), fx);
  const rnd = Math.random; let a, b; Math.random = () => 0.5; try { go(); D.reset(); /* (the first time round, the ground under a town settles as it is first stood on) */ D.here().rdChance(7); a = go(); D.reset(); D.here().rdChance(7); b = go(); } finally { Math.random = rnd; }
  { const nums = b.rows.flat().every(Number.isFinite), low = L.filter((e, i) => e[3] < h0[i] - 1).length, holes = Math.max(...b.rows.map((r) => r[6])), gave = b.gives.every((g) => g >= 0 && g <= 1); add('blows make holes and bring buildings down', nums && gave && holes > 0 && low > 0 && b.ev.length > 3 && L.every((e, i) => e[3] <= h0[i] + 1e-6), `${b.gives.length} blows, ${holes} holes at most, ${low} of ${L.length} lower, ${b.ev.length} sounds`); }
  { const differ = a.rows.length !== b.rows.length || a.rows.some((r, i) => r.some((v, k) => Math.abs(v - b.rows[i][k]) > 1e-3)); add('the same twice', !differ && String(a.gives) === String(b.gives), `${a.rows.length} rows, ${b.rows.length}`); }
  // debris: in its building's colour, and lying on the ground in the end
  { const NC = 256, looks = new Float32Array(NC * 8); for (let k = 0; k < NC; k++) looks.set([1, 1, 1, 0, 0, 1, 1, 1], k * 8); for (let f = 0; f < 1800; f++) D.update(DT, fx, { x: 0, y: 0, z: 0 }, []); { const E = D.K.E; E.wrLooks(D.p, putIn(E, looks), NC); } const I = debrisDrawn(D), n = I[1], q = debrisOf(D, I, 0); const up = [...D.states.values()].map((B) => [B.ob, D.state(B)]).filter(([, s]) => s.top === s.top && s.top - s.y0 > 10).map(([o]) => o); let under = 0, high = 0;
    for (let k = 0; k < n; k++) { const o = k * 16, x = q[o + 3], y = q[o + 7], z = q[o + 11], g = W.sampleToday(x, z); if (y < g - 0.5) under++; if (y > g + 16 && !up.some((o) => Math.hypot(o.x - x, o.z - z) < 70)) high++; } add('debris lies on the ground', n > 20 && !under && !high, `${n} chunks, ${under} under it, ${high} well over it (but on a tower's stump)`); }
  D.reset(); { const e = L.at(-1), B = D.get(e), w = B.look.wall; D.fx = fx; D.damage(B, D.state(B).hp * 2, V(B.ob.x + B.ob.ux * B.ob.hl * 0.99, e[1] + e[3] / 2, B.ob.z + B.ob.uz * B.ob.hl * 0.99), V(-B.ob.ux, 0, -B.ob.uz)); for (let f = 0; f < 90; f++) D.update(DT, fx, { x: 0, y: 0, z: 0 }, []); const I = debrisDrawn(D), n = I[1], q = debrisOf(D, I, 0); let own = 0; for (let k = 0; k < n; k++) { const s = q[k * 16 + 12] / Math.max(1e-6, w[0]); if (s > 0.85 && s < 1.11 && [1, 2].every((j) => Math.abs(q[k * 16 + 12 + j] - w[j] * s) < 0.02)) own++; } add('debris has its building\'s colour', n > 10 && own > n * 0.4, `${own} of ${n}: wall ${w.map((x) => x.toFixed(2))}`); }
  D.reset();
  // a top knocked off: a plane meets it while it falls, and it lands and breaks up
  const tall = L.find((e) => e[3] > 90); if (tall) {
    const dir = V(1, 0, 0); D.reset(); D.fx = fx; /* (after the reset, which forgets it) */ const B = D.get(tall); D.behead(B, V(B.ob.x, tall[1] + tall[3] * 0.75, B.ob.z), dir); const q = new THREE.Matrix4(); let hit = 0, tried = 0, f = 0; add('a top comes off', D.tops === 1 && D.falling()[0].boxes.length > 0, `${D.tops} falling`);
    for (; D.tops && f < 40; f++) { D.update(DT, fx, { x: 0, y: 0, z: 0 }, []); const F = D.falling()[0]; if (!F) break; q.fromArray(F.m); if (f % 8 === 0) for (const b2 of F.boxes) { tried++; if (D.pieceHit(V(b2.x, b2.y, b2.z).applyMatrix4(q))) hit++; } }
    add('a plane meets it where it is', tried && hit === tried, `${hit} of ${tried}`); let g = 0; while (D.tops && g++ < 1200) D.update(DT, fx, { x: 0, y: 0, z: 0 }, []); add('it lands and breaks up', !D.tops && D.info().chunks > 10, `after ${((g + f) * DT).toFixed(1)} s, ${JSON.stringify(D.info())}`);
  }
  // a town's house: its own vertices are marked, all of them and nobody else's, and none once it is whole again (kern/touch.h paint, homes.h)
  if (!T.city) { const E = D.K.E, H = T.grid.homes.p, m = E.halloc(32) >>> 0, marked = () => [E.hmMarked(H, m), ...new Float64Array(E.memory.buffer, m, 4)], bad = []; let some = 0;
    for (const e of L) { D.reset(); if (marked()[0]) bad.push(`${e.dk}: marks left`); D.fx = fx; const B = D.get(e), o = B.ob; D.damage(B, D.state(B).hp * 2, V(o.x + o.ux * o.hl * 0.99, e[1] + e[3] / 2, o.z + o.uz * o.hl * 0.99), V(-o.ux, 0, -o.uz)); for (let f = 0; f < 60; f++) D.update(DT, fx, { x: e[0], y: e[1], z: e[2] }, []);
      const [n, x0, z0, x1, z1] = marked(), want = e.rng.reduce((s, r) => s + r[2], 0), r = Math.hypot(o.hl, o.hw) + 4; if (D.states.size > 1) continue; /* (a neighbour caught it too) */ some++; if (n !== want || x0 < o.x - r || x1 > o.x + r || z0 < o.z - r || z1 > o.z + r) bad.push(`${e.dk}: ${n} marked of ${want}, ${[x0 - o.x, z0 - o.z, x1 - o.x, z1 - o.z].map(Math.round)} from its middle`); }
    D.reset(); const [n] = marked(); E.hfree(m); add('a house\'s own vertices are marked', some > 2 && !bad.length && !n, bad.join(' | ') || `${some} houses`); }
  D.reset(); const i = D.info(), left = Object.entries(i).filter(([k, v]) => (k === 'free' ? v !== 254 : v)); add('whole again after a reset', !left.length && L.every((e, k) => Math.abs(e[3] - h0[k]) < 1e-6), `${JSON.stringify(i)}`);
  // the particles: a start is written as asked (what is sent of them: fxdraw.js)
  { const P = fx.smoke, s0 = P.look().spawns; P.add(1, 2, 3, 4, 5, 6, 7, 8, 9, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6); const k = P.look(), r = new Float32Array(fx.E.memory.buffer, k.at + ((k.head + 2999) % 3000) * 80, 20); add('a particle\'s start as asked', k.spawns === s0 + 1 && [1, 2, 3, k.t, 4, 5, 6, 7].every((v, j) => Math.abs(r[j] - v) < 1e-3) && Math.abs(r[10] - 0.5) < 1e-6 && Math.abs(r[17] - 9) < 1e-6, JSON.stringify(k));
    const n0 = fx.fire.look().spawns; fx.explosion(V(0, 5, 0), 1); add('an explosion', fx.fire.look().spawns > n0, `${fx.fire.look().spawns} of fire`); fx.dispose(); D.fx = null; }
  return out;
}
