// People about town (#625): the baked figures (tools/people/crowd.mjs -> assets/people/crowd.*) and the crowd at New York.
//   bake      the committed files are what the bake makes today (the crew rig, the body or the gait changed: re-bake);
//             the levels within their triangle budgets; every pose finite, standing 1 tall on y = 0, the walk looping
//             (its last frame flows into its first), sitting lower than standing; every kind of clothing present
//   nyc       the crowd is on at Low (Niam's tier) in New York, its people worked out round Times Square, and drawn
//   ragdoll   a person knocked over at 4, 8 and 15 m/s on flat ground: finite, never under the ground, the body's links
//             held, comes to rest, gets up on its feet; thrown at a wall: never inside it
//   knock     at New York: a car driven at someone knocks them over, they tumble and get back up into the crowd where
//             they stood up (and nobody else is lost); a walker running into someone knocks them over, walking into
//             someone shoves them aside (the walker isn't held back) and never passes through them
import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const nodeSuite = { files: ['kern/people.h', 'src/peopleK.js', 'kern/afoot.h', 'src/walker.js', 'src/crowd.js', 'src/crew.js', 'kern/folk/*', 'vendor/kern/folk.js', 'kern/folk.cpp', 'assets/people/gait.json', 'assets/people/crowd.json', 'assets/people/crowd.bin', 'tools/people/crowd.mjs', 'tools/test/crowd.js'], headless: true };
export function cases() { return [{ id: 'bake', kind: 'bake', cost: 3 }, { id: 'nyc crowd at Low', kind: 'nyc', world: 'nyc', cost: 4 }, { id: 'ragdoll', kind: 'ragdoll', cost: 4 }, { id: 'nyc knocked over', kind: 'knock', world: 'nyc', cost: 8 }, { id: 'nyc what stands on the sidewalks', kind: 'things', world: 'nyc', cost: 8 }]; }
const REPO = fileURLToPath(new URL('../../', import.meta.url));

// every chunk of people worked out
function everyone(C, cam) { for (let i = 0; i < 400 && C.work(cam.position, Infinity); i++); C.update(cam); }
const jointsOf = (rd) => { const d = rd.at(); return Array.from({ length: 17 }, (_, i) => new THREE.Vector3(d[i * 3], d[i * 3 + 1], d[i * 3 + 2])); };
export async function runCase(c) {
  const out = [], add = (name, ok, why = '') => out.push({ name, ok: !!ok, why: String(why) });
  if (c.kind === 'bake') {
    const { bakeCrowd } = await import('../people/crowd.mjs'), b = bakeCrowd();
    const meta = JSON.parse(readFileSync(REPO + 'assets/people/crowd.json', 'utf8')), bin = readFileSync(REPO + 'assets/people/crowd.bin');
    add('the committed people are today\'s bake (else: node --import ./tools/test/node/setup.mjs tools/people/crowd.mjs)', JSON.stringify(meta) === JSON.stringify(b.meta) && Buffer.compare(bin, b.bin) === 0, `${bin.length} bytes committed, ${b.bin.length} baked`);
    const [near, far] = meta.levels, F = meta.frames, n = F.count, h = THREE.DataUtils.fromHalfFloat;
    add('levels within budget', near.tris <= 1400 && near.tris > 900 && far.tris <= 260 && far.tris > 150, `near ${near.tris}, far ${far.tris} triangles`);
    for (const L of meta.levels) {
      const vat = new Uint16Array(bin.buffer, bin.byteOffset + L.vat, n * L.verts * 8), mat = new Uint8Array(bin.buffer, bin.byteOffset + L.mat, L.verts);
      const P = (f, j, k) => h(vat[(f * L.verts + j) * 8 + k]);
      let bad = 0; for (let i = 0; i < vat.length; i++) if ((i & 3) !== 3 && !Number.isFinite(h(vat[i]))) bad++;
      const box = (f) => { let y0 = Infinity, y1 = -Infinity; for (let j = 0; j < L.verts; j++) { y0 = Math.min(y0, P(f, j, 1)); y1 = Math.max(y1, P(f, j, 1)); } return [y0, y1]; };
      const [s0, s1] = box(F.stand), [, sit1] = box(F.sit);
      // the walk loops: the last frame to the first moves no more than an average frame to the next
      const step = (a, b) => { let m = 0; for (let j = 0; j < L.verts; j++) m = Math.max(m, Math.hypot(P(a, j, 0) - P(b, j, 0), P(a, j, 1) - P(b, j, 1), P(a, j, 2) - P(b, j, 2))); return m; };
      const W = F.walk[1]; let avg = 0; for (let f = 0; f < W - 1; f++) avg += step(f, f + 1) / (W - 1);
      const kinds = new Set(mat);
      add(`${L.name}: every pose finite`, !bad, `${bad} not finite`);
      add(`${L.name}: standing 1 tall, feet on the ground`, Math.abs(s0) < 0.01 && Math.abs(s1 - 1) < 0.01, `y ${s0.toFixed(3)} to ${s1.toFixed(3)}`);
      add(`${L.name}: sitting is lower than standing`, sit1 < 0.85, `top of the head ${sit1.toFixed(2)} sitting`);
      add(`${L.name}: the walk loops`, step(W - 1, 0) < avg * 2, `last to first ${step(W - 1, 0).toFixed(3)}, a frame on average ${avg.toFixed(3)} (heights)`);
      add(`${L.name}: skin, shirt, trousers, shoes and hair all there`, [0, 1, 2, 3, 4].every((k) => kinds.has(k)), [...kinds].sort().join(','));
    }
    return out;
  }
  if (c.kind === 'ragdoll') {
    const { Walker } = await import('../../src/walker.js'), { standing } = await import('./node/world.mjs');
    const up = new THREE.Vector3(0, 1, 0), wall = { x: 6, z: 0, ux: 1, uz: 0, hl: 1, hw: 4, y0: 0, y1: 10, e: null };
    for (const [sp, withWall] of [[4, false], [8, false], [15, false], [10, true]]) {
      const env = { groundAt: () => ({ h: 0, n: up.clone(), type: 'runway' }), ...(withWall ? { walls: (x, z, r, o = []) => { o.length = 0; o.push(wall); return o; } } : {}) };
      await standing(withWall ? [wall] : []); const scene = new THREE.Group(), w = new Walker({ seed: 1 }).place(env, 0, 0, -Math.PI / 2); scene.add(w.root);
      w.knock({ v: new THREE.Vector3(sp, 0, 0), y: 0.6 }, env);
      let t = 0, under = 0, nan = 0, inWall = 0, flyStretch = { share: 0, m: 0 };
      while ((w.step(1 / 60, null, env, null), w.down) && t < 15) {
        t += 1 / 60; const rd = w.down;
        for (const v of jointsOf(rd)) { if (!Number.isFinite(v.x + v.y + v.z)) nan++; if (v.y < -0.01) under++; if (withWall && Math.abs(v.x - wall.x) < wall.hl - 0.05 && Math.abs(v.z) < wall.hw && v.y < wall.y1) inWall++; }
        if (rd.state === 'fly') { const st = rd.stretch(); if (st.m > flyStretch.m) flyStretch = st; }
      }
      const label = withWall ? `thrown at a wall at ${sp} m/s` : `knocked at ${sp} m/s`;
      add(`ragdoll ${label}: finite, never under the ground${withWall ? ', never inside the wall' : ''}`, !nan && !under && !inWall, `${nan} not finite, ${under} under the ground, ${inWall} in the wall`);
      add(`ragdoll ${label}: the body holds together`, flyStretch.m < 0.04, `links within ${(flyStretch.m * 100).toFixed(1)} cm of their lengths while it tumbled (worst ${(flyStretch.share * 100).toFixed(0)} %)`); // (a short link's cm reads as a big share)
      add(`ragdoll ${label}: comes to rest and gets back up`, !w.down && t < 12, `${w.down?.state || 'up'} after ${t.toFixed(1)} s`);
      const ft = w.root.position.y; add(`ragdoll ${label}: stands on the ground`, Math.abs(ft) < 0.02, `feet at ${ft.toFixed(3)} m`);
    }
    await standing(); return out;
  }
  if (c.kind === 'knock') {
    const { worldAt, settle } = await import('./node/world.mjs'), { world, env } = await worldAt('nyc'), { Crowd } = await import('../../src/crowd.js'), C = new Crowd(world), W = Object.create(world, { crowd: { value: C } }), { Aircraft, REALISM } = await import('../../src/aircraft.js'), { makePresets } = await import('../../src/design.js'), { Walker } = await import('../../src/walker.js');
    W.reset(); const [x0, z0] = C.ts, cam = new THREE.PerspectiveCamera(); cam.position.set(x0, settle(world, x0, z0).height(x0, z0) + 2, z0);
    everyone(C, cam);
    const total = () => C.around(x0, z0, 1e4).length, n0 = total();
    // someone walking near Times Square, on open pavement (no building within 6 m of them or the car's run-up)
    const cands = C.around(x0, z0, 120).filter((o) => o.sp > 0), dt = 1 / 60;
    let target = null, ac = null;
    for (const o of cands) {
      const ax = Math.sin(o.yaw + Math.PI / 2), az = Math.cos(o.yaw + Math.PI / 2), start = new THREE.Vector3(o.x - ax * 14, o.y, o.z - az * 14); // (from the side, 14 m out)
      if (env.walls(start.x, start.z, 3, []).length || env.walls(o.x, o.z, 3, []).length) continue;
      if (Math.abs(W.groundAt(start.x, start.z, o.y + 2).h - o.y) > 0.5) continue;
      ac = new Aircraft(JSON.parse(JSON.stringify(makePresets().find((p) => p.name === 'Dune Buggy'))), REALISM.pilot);
      ac.spawn(env, start, Math.atan2(-ax, -az)); ac.v.set(ax, 0, az).multiplyScalar(12); target = o; break;
    }
    add('knock: a pedestrian on open pavement and a car lined up at them', !!target, `${cands.length} walking near Times Square`);
    if (!target) return out;
    const there = (o) => C.around(o.x, o.z, 60).some((q) => q.plot === o.plot && q.i === o.i); let knocked = false, upAgain = false, t = 0, maxF = 0;
    for (; t < 14; t += dt) {
      ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: knocked ? 0 : 0.6, rev: 0, hand: knocked ? 1 : 0 }); ac.brake = knocked ? 1 : 0; ac.step(dt, env);
      W.t += dt; C.t = W.t % 4096;
      C.people(dt, { ac, env }); maxF = Math.max(maxF, C.fallers.length);
      if (!there(target)) knocked = true; else if (knocked) upAgain = true; if (upAgain && !C.fallers.length) break; /* (it may have knocked over others beside them) */
    }
    add('knock: the car knocks them over', knocked, `${maxF} down at most; car at ${ac.v.length().toFixed(1)} m/s`);
    add('knock: they get back up into the crowd', upAgain && C.fallers.length === 0, `${upAgain ? 'up' : 'not up'} after ${t.toFixed(1)} s, ${C.fallers.length} still down`);
    add('knock: nobody lost from the crowd', total() === n0, `${total()} of ${n0}`);
    { const all = C.around(x0, z0, 1e4), lost = all.filter((o) => !C.around(o.x, o.z, 0.5).some((q) => q.plot === o.plot && q.i === o.i)).length; add('everyone is found where they are (however long their walk)', all.length > 100 && !lost, `${lost} of ${all.length} not found`); }
    // a walker running into someone knocks them over; walking into someone, never through them
    const w = new Walker({ figure: false }), others = C.around(x0, z0, 150).filter((o) => o.sp === 0 && !env.walls(o.x, o.z, 3, []).length);
    if (others.length >= 2) {
      const a = others[0], b = others.find((o) => Math.hypot(o.x - a.x, o.z - a.z) > 15) ?? others[1]; // (well away: running at the one moves those beside them)
      w.place(env, a.x - 6, a.z, 0, a.y + 2); let ok = false, through = 0;
      for (let k = 0; k < 180 && !ok; k++) { w.step(dt, { mx: 1, mz: (a.z - w.x.z) * 0.5, run: true }, env, W); W.t += dt; C.t = W.t % 4096; C.people(dt, { walker: w, env }); if (!there(a)) ok = true; }
      add('walker: running into someone knocks them over', ok, `${C.fallers.length} down`);
      C.standAllUp();
      w.place(env, b.x - 5, b.z, 0, b.y + 2); let closest = Infinity;
      for (let k = 0; k < 300; k++) { w.step(dt, { mx: 1, mz: (b.z - w.x.z) * 2, run: false }, env, W); C.people(dt, { walker: w, env }); const o = C.around(w.x.x, w.x.z, 2).find((q) => q.plot === b.plot && q.i === b.i); if (o) closest = Math.min(closest, Math.hypot(o.x - w.x.x, o.z - w.x.z)); }
      add('walker: walking into someone shoves them aside, never through them', closest > 0.35 && there(b), `closest ${closest.toFixed(2)} m, still standing ${there(b)}`);
      add('walker: and isn\'t held back by them (walks on past)', w.x.x > b.x + 2 && w.shoved > 0, `${(w.x.x - b.x).toFixed(1)} m past where they stood, ${w.shoved} shoves`);
    }
    return out;
  }
  if (c.kind === 'things') { // what stands on the sidewalks: some hold as a wall does, the rest goes flying and lies where it lands, and a restart has it all back
    const { worldAt, settle } = await import('./node/world.mjs'), { world, env } = await worldAt('nyc'), { Crowd } = await import('../../src/crowd.js'), { Aircraft, REALISM } = await import('../../src/aircraft.js'), { makePresets } = await import('../../src/design.js');
    const C = new Crowd(Object.create(world, { qName: { value: 'high' } })), [x0, z0] = C.ts, cam = new THREE.PerspectiveCamera(); cam.position.set(x0, settle(world, x0, z0).height(x0, z0) + 2, z0); everyone(C, cam); const K = C.K(), dt = 1 / 60;
    const NAMES = ['bench', 'hydrant', 'basket', 'basketful', 'heap', 'recycling', 'boxes', 'news', 'news2', 'mail', 'rack', 'rack2', 'cone', 'crates', 'hole', 'sack', 'sack2', 'carton'], HARD = ['bench', 'hydrant', 'mail', 'rack', 'rack2'];
    const rows = (k) => { const F = K.furniture, at = F[k * 9], n = F[k * 9 + 1]; return Array.from(K.rows(at, n)); }, all = () => { K.gather(cam.position); return NAMES.map((_, k) => rows(k)); }, was = all(), near = (x, z, r = 1) => env.walls(x, z, r, []).filter((w) => w.y1 - w.y0 < 1.6 && Math.hypot(w.x - x, w.z - z) < .7).length;
    const car = makePresets().find((p) => p.name === 'Dune Buggy'), met = {}, bad = [], done = []; let flew = 0, worst = 0, still = 0, nan = 0, under = 0;
    for (let k = 0; k < 14; k++) for (let i = 0, n = 0; i < was[k].length / 16 && n < 3; i++) {
      const R = was[k].slice(i * 16, i * 16 + 16), [x, y, z] = [R[3], R[7], R[11]], name = NAMES[k]; n++; met[name] = n; if (HARD.includes(name) !== near(x, z) > 0) { bad.push(`${name}: ${near(x, z)} walls there`); continue; } if (HARD.includes(name)) continue;
      if (done.some(([a, b]) => Math.hypot(a - x, b - z) < 7)) { n--; continue; } done.push([x, z]); /* (not one that lies in the way of the last) */
      const ac = new Aircraft(JSON.parse(JSON.stringify(car)), REALISM.pilot); ac.spawn(env, new THREE.Vector3(x + 5, y, z), Math.PI / 2); ac.x.y = y + .8; ac.v.set(-12, 0, 0); const had = K.loose; let hit = 0, v; for (let s = 0; s < 45 && !(hit > .05); s++) { ac.x.x -= .1; ({ hit, v } = K.ram(ac)); } /* (driven up to it) */ if (!(hit > 0) || K.loose <= had) { bad.push(`${name}: not hit`); continue; }
      const lost = 12 + v[0]; if (!(lost > 0 && lost < 4)) bad.push(`${name}: took ${lost.toFixed(2)} m/s off a car at 12`); worst = Math.max(worst, lost); ac.x.y += 300; flew++;
    }
    add('sidewalk things: what stands fast is a wall, what is loose is none but is hit', !bad.length && flew > 12, `${bad.slice(0, 4).join('; ')} ${JSON.stringify(met)}, the most off the car ${worst.toFixed(2)} m/s`);
    const n0 = K.loose; let t = world.t, most = 0; for (let s = 0; s < 60 * 14; s++) { t += dt; const a = performance.now(); K.step(cam.position, t, false); most = Math.max(most, performance.now() - a); }
    const now = all(), moved = now.flatMap((r, k) => { const o = []; for (let i = 0; i < r.length; i += 16) { const R = r.slice(i, i + 16); if (R.some((v) => !Number.isFinite(v))) nan++; if (R[5] !== 0 && k < 18 && (Math.abs(R[1]) + Math.abs(R[9]) > .02 || k > 14)) { o.push(R); const g = world.groundAt(R[3], R[11], R[7] + 2).h; if (R[7] < g - .9) under++; } } return o; });
    add('sidewalk things: they land, lie still, none under the ground', !nan && !under && moved.length > 5 && K.loose === n0, `${n0} loose, ${moved.length} lie tipped over, ${under} under the ground, ${nan} not finite`);
    { const v0 = K.furniture[4 * 9 + 2]; for (let s = 0; s < 30; s++) { t += dt; K.step(cam.position, t, false); } still = K.furniture[4 * 9 + 2] === v0; } add('sidewalk things: once still, nothing is sent again', still);
    K.E.crTidy(K.p); const back = all(); add('sidewalk things: a restart has them all back', JSON.stringify(back) === JSON.stringify(was) && K.loose === 0, `${K.loose} loose`); return out;
  }
  if (c.kind === 'nyc') {
    const { worldAt, settle } = await import('./node/world.mjs'), { world: W } = await worldAt('nyc'), { Crowd } = await import('../../src/crowd.js'), C = new Crowd(W);
    add('the crowd is on at Low in New York', C?.on && C.level === 0, `on ${C?.on}, level ${C?.level}`);
    // every level builds, street furniture and all (Medium up: benches, hydrants, bins), on the same World as if it were
    // that quality (a level's own setup only reads the quality's name)
    { const errs = [];
      for (const q of ['medium', 'high', 'ultra']) { try { const c2 = new Crowd(Object.create(W, { qName: { value: q } })); if (!c2.on) errs.push(`${q}: off`); if (!c2.furnished) errs.push(`${q}: furniture`); c2.group?.removeFromParent(); } catch (e) { errs.push(`${q}: ${e.message}`); } }
      add('the crowd builds at every level, furniture and all', !errs.length, errs.join('; ') || 'medium, high, ultra'); }
    if (!C?.on) return out;
    const [x, z] = C.ts, y = settle(W, x, z).height(x, z), cam = new THREE.PerspectiveCamera(); cam.position.set(x + 10, (y === y ? y : 0) + 2, z + 10);
    everyone(C, cam);
    C.gather(cam.position);
    add('people round Times Square at Low, walking, drawn', C.stats.people > 50 && C.stats.near + C.stats.far > 20, `${C.stats.people} people worked out, ${C.stats.near} near + ${C.stats.far} far drawn`);
    const walking = C.around(x, z, 1e4).filter((o) => o.sp > 0).length;
    add('at Low they walk (not just stand)', walking > 10, `${walking} walking`);
    return out;
  }
  return out;
}
