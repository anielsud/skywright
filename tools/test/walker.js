// On foot (#620): src/walker.js and the crew rig's gait (crew.js Rig.standFrame), in Node.
//   gait       every outfit's standing figure builds, and its gait is sound at every speed: finite, the planted foot
//              on the floor, the swinging one off it, the hips over the feet
//   stand-in   flat ground and the walls suite's stand-in buildings: walked and run into head on and at angles, the
//              walker never gets inside one, comes up against the face, and slides along it at an angle
//   <place>    a real place's World: its real building faces, the same; then a long wander from the start in random
//              directions (into whatever is there: buildings, trees, slopes, water: it swims), checking it never stands on
//              water, inside a building or below the ground, and never climbs more than a step at once
//   sky        jumped out high, low, fast and diving: how fast it falls, where the parachute opens by itself, how softly it opens and lands
//   vehicles   every stock vehicle and random builds parked on the canyon's runway: there is a clear, dry spot to get
//              out (boats afloat excepted), the walker walking into the vehicle from every side never gets inside it,
//              and ends up within reach of getting back in
//   repair     every stock vehicle scorched, dented and every other part broken off, then repaired (Aircraft.repair):
//              each part back on at its place as built, its own materials and shape back, the mass as built, nothing
//              left to fix; a Dune Buggy dropped nose first from 14 m onto the runway (a real crash: dented, scorched) repaired drives off again
import * as THREE from 'three';
import { dent, knocked } from './knocks.js';
import { STANDINS, faces } from './walls.js';
import { randomBuilds } from './meshcheck.js';
import { WorldK } from '../../src/worldK.js';
import { stepping } from '../../src/stepClock.js';
import { standing } from './node/world.mjs';

const OUTFITS = ['jet', 'space', 'light', 'warbird', 'racer', 'heli', 'medic', 'driver', 'mx', 'sport', 'boat', 'airline']; // (kern/folk/outfit.h's)
// How deep a person with feet at f is in the vehicle's parts: the most any height up the body is inside a part's box (its hull, its wheels down) widened by the body's radius, sideways. 0: clear
function bodyOverlap(ac, f, r = 0.3) {
  const P = new THREE.Vector3(), inv = ac.q.clone().invert(), boxes = []; for (const p of ac.parts) { if (!p.alive) continue; const b = new THREE.Box3(); for (const h of p.hull) b.expandByPoint(h); for (const w of p.gear?.wheels || []) for (const s of [-1, 1]) { b.expandByPoint(w.top); b.expandByPoint(new THREE.Vector3(0, s * w.r, s * w.r).add(w.top).addScaledVector(w.dir, w.len)); } if (!b.isEmpty()) boxes.push(b); }
  let o = 0; for (let k = 0; k < 9; k++) { P.set(f.x, f.y + 0.3 + k * 0.18, f.z).sub(ac.x).applyQuaternion(inv); for (const b of boxes) { if (P.y < b.min.y || P.y > b.max.y) continue; o = Math.max(o, Math.min(P.x - (b.min.x - r), b.max.x + r - P.x, P.z - (b.min.z - r), b.max.z + r - P.z)); } } return o;
}
export const nodeSuite = { files: ['kern/people.h', 'src/peopleK.js', 'src/walker.js', 'src/crew.js', 'kern/folk/*', 'vendor/kern/folk.js', 'kern/folk.cpp', 'src/collide.js', 'src/flora.js', 'src/world.js', 'tools/test/walker.js', 'tools/test/walls.js', 'tools/test/node/world.mjs'], headless: true };
const PLACES = ['nyc', 'canyon', 'islands'];
export function cases() {
  return [
    { id: 'gait', kind: 'gait', cost: 3 },
    { id: 'stand-in buildings', kind: 'standin', cost: 1 },
    ...PLACES.map((loc) => ({ id: `${loc} on foot`, kind: 'place', loc, world: loc, cost: 4 })),
    { id: 'in the air', kind: 'sky', world: 'canyon', cost: 2 },
    { id: 'vehicles: stock', kind: 'vehicles', set: 'stock', world: 'canyon', cost: 6 },
    { id: 'repair', kind: 'repair', world: 'canyon', cost: 4 },
    { id: 'vehicles: random builds', kind: 'vehicles', set: 'random', world: 'canyon', cost: 6 },
  ];
}
const DT = 1 / 60;
// how far feet f (radius r) are inside an oriented box (0: not), at body height
const inBox = (B, f, r) => {
  if (B.y1 < f.y + 0.5 || B.y0 > f.y + 1.75 + 2.5) return 0;
  const dx = f.x - B.x, dz = f.z - B.z, u = dx * B.ux + dz * B.uz, v = -dx * B.uz + dz * B.ux;
  const ou = Math.abs(u) - B.hl, ov = Math.abs(v) - B.hw; // (outside the box by these; the body's circle reaches r past it, round the corners too)
  if (ou > 0 || ov > 0) return Math.max(0, r - Math.hypot(Math.max(ou, 0), Math.max(ov, 0)));
  return r - Math.max(ou, ov);
};
// walk w with a fixed world direction for T s: { maxPen (m into any of boxes beyond the radius), path (m), end }
function walkFor(w, env, world, dir, T, { run = true, boxes = null, each = null } = {}) {
  let maxPen = 0; const p0 = w.x.clone();
  for (let i = 0; i < T / DT; i++) {
    w.step(DT, { mx: dir.x, mz: dir.z, run }, env, world);
    if (boxes) for (const B of boxes) maxPen = Math.max(maxPen, inBox(B, w.x, 0.3 - 0.01));
    each?.(w, i);
  }
  return { maxPen, moved: w.x.distanceTo(p0) };
}

export async function runCase(c, { presets }) {
  const out = [], add = (name, ok, why = '') => out.push({ name, ok: !!ok, why: String(why) });
  const { Walker, WALK, exitSpot, reach, groundBelow } = await import('../../src/walker.js');

  if (c.kind === 'gait') {
    const { Crew } = await import('../../src/crew.js'), bad = [];
    for (const o of OUTFITS) {
      let R; try { R = Crew.of(o, 'none', { stand: true, seed: 1 }); } catch (e) { bad.push(`${o}: ${e.message}`); continue; }
      if (!R.triangles(0, R.root.matrixWorld).length) bad.push(`${o}: no mesh`);
      for (const [sp, stride] of [[0, 0], [0.8, 1.2], [1.6, 1.6], [3, 2.2], [4.8, 2.9]]) for (let k = 0; k < 16; k++) {
        R.walk({ phase: k / 16, stride, speed: sp });
        if (R.bones.some((x) => !Number.isFinite(x))) { bad.push(`${o} ${sp} m/s phase ${k}/16: not finite`); continue; }
      }
    }
    add('every outfit\'s standing figure builds and poses', !bad.length, bad.slice(0, 4).join('; ') || `${OUTFITS.length} outfits x 80 poses`);
    // the gait itself, through a walker on flat ground: the planted foot on the floor, the other off it while it swings
    const up = new THREE.Vector3(0, 1, 0), env = { groundAt: () => ({ h: 0, n: up.clone(), type: 'runway' }) };
    const boneAt = (r, b, y) => { const B = r.bones, q = 54 + b * 4; return r.root.localToWorld(new THREE.Vector3(0, y, 0).applyQuaternion(new THREE.Quaternion(B[q], B[q + 1], B[q + 2], B[q + 3])).add(new THREE.Vector3(B[b * 3], B[b * 3 + 1], B[b * 3 + 2]))); }; // (a point y along a bone, in the world)
    const w = new Walker({ seed: 2 }).place(env, 0, 0, 0), fig = w.figure;
    { const toe = (b) => { const q = w.rig.bones.slice(54 + b * 4, 58 + b * 4), v = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion(...q)); return Math.atan2(v.x, -v.z) * 57.3; }, r = toe(13), l = -toe(14); add('standing: the toes point out a little', r > 5 && r < 15 && l > 5 && l < 15, `right ${r.toFixed(1)}, left ${l.toFixed(1)} degrees`); } // (dead parallel they looked turned in, #186)
    let low = 0, high = 0, n = 0, hipLo = Infinity, runN = 0, runDown = 0;
    const [thigh, shin] = w.rig.legs, k = w.scale, ankle = -w.rig.floorY - (thigh + shin) * 0.995; // (the rig's own proportions and units; the walker scales the figure to a person's height)
    for (let i = 0; i < 360; i++) {
      w.step(DT, { mx: 0, mz: -1, run: i > 180 }, env, null); fig.updateMatrixWorld(true);
      if (w.speed < 1) continue;
      const ys = [8, 10].map((b) => boneAt(w.rig, b, shin).y - ankle * k);
      if (w.speed <= WALK.walk + 0.05) { low = Math.max(low, Math.abs(Math.min(...ys))); n++; } else if (w.speed > 4) { runN++; if (Math.min(...ys) < 0.04) runDown++; } // (running: both feet are off the ground between strides)
      high = Math.max(high, Math.max(...ys));
      hipLo = Math.min(hipLo, boneAt(w.rig, 0, 0).y);
    }
    add('walking: the lower foot stays on the ground', n > 100 && low < 0.04, `lowest sole within ${low.toFixed(3)} m of the ground over ${n} frames`);
    add('running: a foot is down for a good part of each stride', runN > 100 && runDown / runN > 0.3 && runDown / runN < 0.95, `${runDown} of ${runN} frames`);
    add('walking and running: the feet lift as they swing', high > 0.08 && high < 0.65, /* (a runner's heel kicks up behind, toward the seat) */ `highest sole ${high.toFixed(2)} m`);
    add('walking and running: the hips stay up', hipLo > 0.65, `lowest hip ${hipLo.toFixed(2)} m`);
    // planted feet stay put: the ball of each foot, while it's on the ground (within 2 cm), moves no more than a few cm
    // (the phase runs at the gait's own stride, so the body passes over a planted foot without it skating)
    for (const run of [false, true]) {
      const w2 = new Walker({ seed: 2 }).place(env, 0, 0, 0), FL = 0.16 * (thigh + shin) / 0.9;
      for (let i = 0; i < 120; i++) w2.step(DT, { mx: 0, mz: -1, run }, env, null);
      let worst = 0, m = 0; const down = {};
      for (let i = 0; i < 240; i++) { w2.step(DT, { mx: 0, mz: -1, run }, env, null); w2.figure.updateMatrixWorld(true);
        for (const j of [13, 14]) { const ball = boneAt(w2.rig, j, FL); if (ball.y < 0.02) { if (!down[j]) down[j] = ball.clone(); else { worst = Math.max(worst, Math.hypot(ball.x - down[j].x, ball.z - down[j].z)); m++; } } else down[j] = null; } }
      add(`${run ? 'running' : 'walking'}: planted feet don't skate`, m > 40 && worst < 0.06, `worst ${worst.toFixed(3)} m over ${m} planted samples`);
    }
    add('it moves at the walking and running speeds', Math.abs(w.speed - WALK.run) < 0.05, `${w.speed.toFixed(2)} m/s at the end (run ${WALK.run})`);
    return out;
  }

  if (c.kind === 'standin') {
    const up = new THREE.Vector3(0, 1, 0), boxes = {};
    for (const [k, s] of Object.entries(STANDINS)) {
      const e = [s.x, s.y0, s.z, s.h], ux = Math.cos(s.yaw), uz = -Math.sin(s.yaw); e.solid = true;
      boxes[k] = (s.parts || [[0, 0, s.hl, s.hw]]).map(([u, v, hl, hw]) => ({ x: s.x + u * ux - v * uz, z: s.z + u * uz + v * ux, ux, uz, hl, hw, y0: s.y0, y1: s.y0 + s.h, e }));
    }
    const all = Object.values(boxes).flat();
    const env = { groundAt: () => ({ h: 0, n: up.clone(), type: 'runway' }), walls: (x, z, r, o = []) => { o.length = 0; for (const B of all) if (Math.hypot(B.x - x, B.z - z) < r + Math.hypot(B.hl, B.hw)) o.push(B); return o; } };
    await standing(all); for (const [k, Bs] of Object.entries(boxes)) {
      const B = Bs[0], runs = [];
      for (const [nu, nv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const a of [0, 35, 70]) for (const run of [false, true]) {
        const nx = nu * B.ux - nv * B.uz, nz = nu * B.uz + nv * B.ux, half = nu ? B.hl : B.hw, cx = B.x + nx * half, cz = B.z + nz * half;
        const r = (a * Math.PI) / 180, dx = -(nx * Math.cos(r) - nz * Math.sin(r)), dz = -(nz * Math.cos(r) + nx * Math.sin(r)); // (towards the face, turned by a)
        const w = new Walker({ figure: false }).place(env, cx - dx * 8, cz - dz * 8, 0), x0 = w.x.x, z0 = w.x.z;
        const res = walkFor(w, env, null, new THREE.Vector3(dx, 0, dz), 8, { run, boxes: Bs });
        const gap = (w.x.x - cx) * nx + (w.x.z - cz) * nz, along = Math.abs((w.x.x - x0) * -nz + (w.x.z - z0) * nx) - 8 * Math.sin(r); // (past where it met the wall: sliding)
        runs.push({ a, run, pen: res.maxPen, gap, along, side: `${nu},${nv}` });
      }
      const worst = runs.reduce((m, x) => (x.pen > m.pen ? x : m)), far = runs.filter((x) => x.a === 0 && x.gap > WALK.radius + 0.05 && x.side !== '0,1' && k !== 'lshape'), stuck = runs.filter((x) => x.a === 70 && x.along < 1 && k !== 'lshape');
      add(`stand-in ${k}: the walker stays out of it (${runs.length} walks)`, worst.pen < 0.01, `deepest ${worst.pen.toFixed(3)} m (${worst.side}, ${worst.a} deg)`);
      add(`stand-in ${k}: walking straight at it stops at the wall`, !far.length, far.length ? `${far.length} stopped short (gap ${far[0].gap.toFixed(2)} m)` : 'every one at the wall');
      add(`stand-in ${k}: at an angle it slides along the wall`, !stuck.length, stuck.length ? `${stuck.length} stuck (${stuck[0].along.toFixed(2)} m along)` : 'every one slid');
    }
    await standing(); return out;
  }

  const { worldAt, skyOf } = await import('./node/world.mjs');
  const w0 = await worldAt(c.world), W = w0.world, env = w0.env; W.reset();

  if (c.kind === 'place') {
    const start = W.landStart('park')?.pos ?? new THREE.Vector3(W.runway.x, 0, W.runway.len / 2 - 60);
    // real buildings' faces, walked into as the stand-ins were (New York's and the islands' towns; the canyon has few)
    const fs = faces(skyOf(w0, presets), start, { max: 3, minH: 4 });
    if (c.loc === 'nyc') add('nyc: clear building faces found', fs.length >= 1, fs.length);
    let worst = 0, far = 0;
    for (const f of fs) for (const a of [0, 40]) {
      const r = (a * Math.PI) / 180, dx = -(f.nx * Math.cos(r) - f.nz * Math.sin(r)), dz = -(f.nz * Math.cos(r) + f.nx * Math.sin(r));
      const w = new Walker({ figure: false }).place(env, f.cx - dx * 10, f.cz - dz * 10, 0, f.gy + 1);
      const near = env.walls(f.cx, f.cz, 40, []);
      worst = Math.max(worst, walkFor(w, env, W, new THREE.Vector3(dx, 0, dz), 6, { boxes: near }).maxPen);
      if (a === 0 && (w.x.x - f.cx) * f.nx + (w.x.z - f.cz) * f.nz > WALK.radius + 0.1) far++;
    }
    if (fs.length) { add(`${c.loc}: walking into real buildings, it stays out`, worst < 0.01, `deepest ${worst.toFixed(3)} m over ${fs.length} faces`); add(`${c.loc}: walking straight at a building stops at its wall`, !far, `${far} stopped short`); }
    // the shore (where there's water near the start): run straight at it from 15 m inland, and along it
    if (c.loc !== 'canyon') {
      let shore = null;
      for (let R0 = 20; R0 < 3000 && !shore; R0 *= 1.3) for (let k = 0; k < 24 && !shore; k++) {
        const a = (k / 24) * Math.PI * 2, x = start.x + Math.sin(a) * R0, z = start.z + Math.cos(a) * R0;
        if (W.groundAt(x, z).type === 'water') { // (step back to the water's edge, then 15 m inland: on dry, walkable ground)
          let d = R0; while (d > 0 && W.groundAt(start.x + Math.sin(a) * d, start.z + Math.cos(a) * d).type === 'water') d -= 0.5;
          const g = groundBelow(env, start.x + Math.sin(a) * (d - 15), start.z + Math.cos(a) * (d - 15), 1e4);
          if (g.type !== 'water' && g.n.y > WALK.slope) shore = { a, d };
        }
      }
      add(`${c.loc}: a shore found near the start`, !!shore, shore ? `${shore.d.toFixed(0)} m away` : 'none');
      if (shore) {
        const yaw = Math.atan2(-Math.sin(shore.a), -Math.cos(shore.a)), w = new Walker({ figure: false }).place(env, start.x + Math.sin(shore.a) * (shore.d - 15), start.z + Math.cos(shore.a) * (shore.d - 15), 0), how = () => w.K.sky.how; let t = 0, in_ = 0, out_ = 0, stood = 0;
        for (; t < 12 && !in_; t += DT) { w.K.go(DT, { sy: 1, yaw, run: true }, env); w.look(); if (how() === 'afloat') in_ = t; else if (w.onGround && w.ground.type === 'water') stood++; }
        for (t = 0; in_ && t < 4; t += DT) { w.K.go(DT, { sy: 1 }, env); w.look(); } const off = w.x.clone(), wl = W.groundAt(off.x, off.z).h; /* (out a little, then round and back) */
        for (t = 0; in_ && t < 60 && !out_; t += DT) { const want = yaw + Math.PI, e = Math.atan2(Math.sin(want - w.heading), Math.cos(want - w.heading)); w.K.go(DT, { sx: Math.max(-1, Math.min(1, -e * 2)), sy: Math.abs(e) < 0.5 ? 1 : 0, run: true }, env); w.look(); if (how() === 'foot') out_ = t; }
        add(`${c.loc}: running at the water, it swims, and climbs out where it went in`, in_ && out_ && !stood && off.y < wl - 0.5 && off.y > wl - 2, `in after ${in_.toFixed(1)} s, ${(wl - off.y).toFixed(2)} m down in it, out after ${out_.toFixed(1)} s, ${stood} frames standing on it`);
      }
    }
    // trees: grown round the start (as stunts.js startAt does), then walked into, trunk by trunk, from 6 m
    if (W.flora?.update) stepping(() => { for (let i = 0; i < 60; i++) { W.flora.update(start, 100); if (!W.flora.grove?.left(400)) break; } });
    const trunks = W.flora ? WorldK.of(W).hits.trunks(start.x, start.z, 300).filter((t, i) => i % 7 === 0).slice(0, 12) : [];
    if (c.loc !== 'nyc') add(`${c.loc}: trees grown near the start`, trunks.length >= 3, trunks.length);
    let closest = Infinity, tried = 0;
    for (const t of trunks) {
      const w = new Walker({ figure: false }).place(env, t[0] + 6, t[2], 0, t[1] + 2); if (Math.abs(w.x.y - t[1]) > 1) continue; tried++;
      walkFor(w, env, W, new THREE.Vector3(-1, 0, 0), 4, { each: (ww) => { if (ww.x.y < t[1] + t[4]) closest = Math.min(closest, Math.hypot(ww.x.x - t[0], ww.x.z - t[2]) - t[3]); } });
    }
    if (tried) add(`${c.loc}: walking into a tree stops at its trunk`, closest > WALK.radius - 0.02, `closest ${closest.toFixed(2)} m from a trunk's bark over ${tried} trees`);
    // the wander: 40 s from the start, a new random direction every 2-4 s, running
    let s = 12345; const R = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    const w = new Walker({ figure: false }).place(env, start.x, start.z, 0, start.y + 2), bad = { water: 0, inside: 0, under: 0, climb: 0 }; let path = 0, prevY = w.x.y, prev = w.x.clone();
    let dir = new THREE.Vector3(), until = 0;
    for (let i = 0; i < 40 / DT; i++) {
      if (i >= until) { const a = R() * Math.PI * 2; dir.set(Math.sin(a), 0, Math.cos(a)); until = i + Math.round((2 + R() * 2) / DT); }
      w.step(DT, { mx: dir.x, mz: dir.z, run: true }, env, W);
      const g = groundBelow(env, w.x.x, w.x.z, w.x.y);
      if (g.type === 'water' && w.onGround) bad.water++;
      if (w.x.y < g.h - 0.02) bad.under++;
      if (w.onGround && w.x.y - prevY > WALK.stepUp + 0.05) bad.climb++;
      for (const B of env.walls(w.x.x, w.x.z, 2, [])) if (inBox(B, w.x, 0.29) > 0.01 && !(B.e && env.wallPass?.(B.e, new THREE.Vector3(w.x.x, w.x.y + 1, w.x.z)))) { bad.inside++; break; }
      path += Math.hypot(w.x.x - prev.x, w.x.z - prev.z); prev.copy(w.x); prevY = w.x.y;
    }
    add(`${c.loc}: a 40 s wander never stands in water, in a building, under the ground or climbs a wall`, !bad.water && !bad.inside && !bad.under && !bad.climb, `${JSON.stringify(bad)} frames; ${path.toFixed(0)} m walked`);
    add(`${c.loc}: the wander gets somewhere`, path > 40, `${path.toFixed(0)} m walked, ${w.blocked} blocked steps`);
    return out;
  }

  if (c.kind === 'sky') {
    const H = W.heightAt(0, 0), dt = 1 / 60, jump = (h, v, stick = () => ({})) => { // -> the fastest it fell, how high up the parachute opened, the hardest pull (m/s2), how fast it came down at the end
      const w = new Walker({ outfit: 'light', seed: 1 }); w.place(env, 0, 0, 0); w.K.leap(new THREE.Vector3(0, H + h, 0), v, 0); const o = { fast: 0, open: null, pull: 0, sink: 0, how: '', bad: 0 };
      for (let t = 0; t < 400; t += dt) { const s = w.K.sky, was = s.how, over = s.over, v0 = w.v.clone(); w.K.go(dt, stick(t, s), env); w.look(); if (![...w.rig.bones].every(Number.isFinite)) o.bad++; const now = w.K.sky.how; if (now === 'falling') o.fast = Math.max(o.fast, -w.v.y); if (now === 'open') { if (was !== 'open') o.open = over; o.pull = Math.max(o.pull, w.v.clone().sub(v0).length() / dt); } if (now === 'foot') { o.sink = -v0.y; o.how = w.down ? 'tumbled' : 'stood'; break; } }
      return o;
    }, V = (x, y, z) => new THREE.Vector3(x, y, z), say = (o) => `fell at ${o.fast.toFixed(0)} m/s, open ${o.open?.toFixed(0)} m up, pulled ${o.pull.toFixed(0)} m/s2, down at ${o.sink.toFixed(1)} m/s, ${o.how}`;
    const flat = jump(1500, V(0, 0, -60)), dive = jump(2500, V(0, 0, -60), (t, s) => ({ sy: s.how === 'falling' ? 1 : 0 })), low = jump(40, V(0, 0, -50)), fast = jump(800, V(0, 0, -300)), soon = jump(600, V(0, 0, -60), (t) => ({ jump: t > 1 && t < 1.1 })), soft = jump(600, V(0, 0, -60), (t, s) => ({ jump: t > 1 && t < 1.1, sy: s.how === 'open' && s.over < 4 ? -1 : 0 }));
    add('hands off: 55 m/s, and it opens by itself about 60 m up', Math.abs(flat.fast - 55) < 3 && flat.open > 50 && flat.open < 80 && flat.how === 'stood', say(flat)); add('diving: faster, and it opens higher', dive.fast > 70 && dive.fast < 90 && dive.open > flat.open + 20 && dive.how === 'stood', say(dive));
    add('from 40 m: opens at once', low.open > 20 && low.how !== '', say(low)); add('out of a jet at 300 m/s: all right', fast.open > 45 && fast.how === 'stood', say(fast)); add('the button opens it high up', soon.open > 500 && soon.how === 'stood', say(soon)); add('pulled back just before the ground: softer', soft.sink < soon.sink - 1 && soft.how === 'stood', `${soft.sink.toFixed(1)} against ${soon.sink.toFixed(1)} m/s`);
    const all = [flat, dive, low, fast, soon, soft]; add('never a pull of more than about 3 g (4 with your own weight)', all.every((o) => o.pull < 42), all.map((o) => o.pull.toFixed(0)).join(', ')); add('every bone finite', all.every((o) => !o.bad)); return out;
  }

  if (c.kind === 'repair') {
    const { Aircraft, HEADLESS, REALISM } = await import('../../src/aircraft.js'), was = HEADLESS.on; HEADLESS.on = false; // (what's seen of it is the subject)
    const pos = new THREE.Vector3(W.runway.x, 0, W.runway.len / 2 - 120), bad = [];
    // as built: where every triangle is and which paint it wears (what's drawn from it: kern/build/draw.h), each part's place
    const drawn = (ac) => { const B = ac.built, { n, p, how, node } = B.shop.soup(B.V), at = p.slice(0, n * 9), who = node.slice(0, n), was = how.slice(0, n), N = B.nodes(); return { at, how: was, who, paint: Array.from(who, (k) => N.paint(k)) }; };
    const snap = (ac) => ({ parts: ac.parts.map((p) => ({ p, m: p.m.clone() })), ...drawn(ac), hurt: knocked(ac.built).length });
    const differs = (ac, S0, mass0) => {
      const why = [];
      for (const { p, m } of S0.parts) {
        if (!p.alive || ac.vessel.off(p.i)) { why.push(`${p.name} not on`); continue; }
        if (p.m.elements.some((v, i) => Math.abs(v - m.elements[i]) > 1e-9)) why.push(`${p.name} out of place`);
        if (p.dmg || p.scorched) why.push(`${p.name} still damaged`);
      }
      ac.built.step(0); const now = drawn(ac), whose = (i) => ac.parts[ac.built.parts[S0.who[i]]]?.name ?? 'a link'; if (knocked(ac.built).length !== S0.hurt) why.push('parts still drawn as hurt');
      if (now.who.length !== S0.who.length) why.push(`${now.who.length} triangles of ${S0.who.length}`);
      else { const k = now.at.findIndex((v, i) => Math.abs(v - S0.at[i]) > 1e-5), q = now.paint.findIndex((v, i) => v !== S0.paint[i]); if (k >= 0) why.push(`${whose((k / 9) | 0)} dented or out of place`); if (q >= 0) why.push(`${whose(q)} scorched`); }
      if (Math.abs(ac.mass - mass0) > mass0 * 1e-6) why.push(`mass ${ac.mass.toFixed(1)} of ${mass0.toFixed(1)}`);
      if (ac.damaged) why.push('still says damaged');
      return why;
    };
    let n = 0, lost = 0, dmgSeen = 0;
    for (const d of presets) {
      const ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot); ac.spawn(env, pos.clone(), 0.4);
      const S0 = snap(ac), mass0 = ac.mass; ac.root.updateMatrixWorld(true);
      if (ac.damaged) { bad.push(`${d.name}: damaged as built`); continue; }
      ac.parts.forEach((p, k) => { if (!k) return; const c0 = ac.worldPoint(p.center); dent(ac.built, p.i, p.center, new THREE.Vector3(0, -1, 0), 0.25); ac.damage(p, p.hp * 0.6, c0); });
      ac.parts.forEach((p, k) => { if (k && k % 2 === 0 && p.alive) ac.breakPart(p.i, 'impact'); });
      if (ac.dead) continue; // (nothing left but the core: not a case)
      if (ac.damaged) dmgSeen++; lost += ac.parts.filter((p) => !p.alive).length;
      const back = ac.repair(); n++;
      const why = differs(ac, S0, mass0); if (why.length) bad.push(`${d.name}: ${why.slice(0, 3).join(', ')} (${back} back)`);
    }
    add('repair: every stock vehicle, broken and repaired, is as built', !bad.length && n > 10 && dmgSeen === n, bad.slice(0, 5).join('; ') || `${n} vehicles, ${lost} parts put back on`);
    // a real crash: a Dune Buggy dropped nose first from 14 m onto the runway, then repaired, drives off
    { const ac = new Aircraft(JSON.parse(JSON.stringify(presets.find((p) => p.name === 'Dune Buggy'))), REALISM.pilot), at = pos.clone().setX(pos.x + 30);
      ac.spawn(env, at, 0, { air: true, alt: W.groundAt(at.x, at.z).h + 14, pitch: -1.1, speed: 6 }); const S0 = snap(ac), mass0 = ac.mass;
      for (let i = 0; i < 240; i++) { ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0 }); ac.step(DT, env); }
      const off = ac.parts.filter((p) => !p.alive).length, hurt = ac.damaged;
      ac.spawn(env, at, 0); const back = ac.repair(); const why = differs(ac, S0, mass0);
      const x0 = ac.x.clone(); for (let i = 0; i < 180; i++) { ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 1 }); ac.step(DT, env); }
      add('repair: a Dune Buggy crashed nose first is damaged, and repaired is as built', hurt && !ac.dead && !why.length, `${hurt ? 'damaged' : 'not damaged'}, ${off} parts off, ${back} back; ${why.join(', ') || 'as built'}`);
      add('repair: and drives off again', ac.x.distanceTo(x0) > 8, `${ac.x.distanceTo(x0).toFixed(1)} m in 3 s at full gas`); }
    HEADLESS.on = was; return out;
  }
  if (c.kind === 'vehicles') {
    const { Aircraft, REALISM } = await import('../../src/aircraft.js');
    const designs = c.set === 'stock' ? presets : randomBuilds(12, 11);
    const pos = new THREE.Vector3(W.runway.x, 0, W.runway.len / 2 - 120), noSpot = [], inside = [], noReach = [], boats = [];
    for (const d of designs) {
      const ac = new Aircraft(JSON.parse(JSON.stringify(d)), REALISM.pilot);
      ac.spawn(env, pos.clone(), 0.4);
      for (let i = 0; i < 120; i++) { ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0 }); ac.brake = 1; ac.step(DT, env); }
      if (ac.isBoat && !ac.isCar) { boats.push(d.name); continue; } // (afloat, nowhere to step: a boat ties up first, Phase 2)
      const spot = exitSpot(ac, env, W);
      if (!spot) { noSpot.push(d.name); continue; }
      // into the vehicle from the exit spot and from around it, walking straight at its middle
      let deepest = 0, far = 0, near = Infinity;
      for (let k = 0; k < 6; k++) {
        const w = new Walker({ figure: false }); w.vehicle = ac;
        if (k === 0) w.place(env, spot.x, spot.z, spot.heading, spot.y + 1);
        else { const a = (k / 5) * Math.PI * 2, R0 = 14; w.place(env, ac.x.x + Math.sin(a) * R0, ac.x.z + Math.cos(a) * R0, 0, ac.x.y + 2); }
        const toward = new THREE.Vector3(ac.x.x - w.x.x, 0, ac.x.z - w.x.z).normalize();
        walkFor(w, env, W, toward, k === 0 ? 3 : 8, { run: k % 2 === 0, each: (ww) => { deepest = Math.max(deepest, bodyOverlap(ac, ww.x)); near = Math.min(near, reach(ac, ww.x)); } });
        if (near > WALK.reach) far++; near = Infinity;
      }
      if (deepest > 0.03) inside.push(`${d.name} (${deepest.toFixed(2)} m into a part)`);
      if (far) noReach.push(`${d.name} (${far}/6)`);
    }
    const n = designs.length - boats.length;
    add(`${c.set}: every land vehicle and plane has a spot to get out`, !noSpot.length, noSpot.length ? noSpot.join(', ') : `${n} vehicles${boats.length ? `; boats afloat skipped: ${boats.length}` : ''}`);
    add(`${c.set}: walking into a parked vehicle never gets inside it`, !inside.length, inside.slice(0, 5).join(', ') || `${n} vehicles x 6 walks`);
    add(`${c.set}: walking up to a vehicle gets within reach of getting in`, !noReach.length, noReach.slice(0, 5).join(', ') || `all within ${WALK.reach} m`);
    return out;
  }
  return out;
}
