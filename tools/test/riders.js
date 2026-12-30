// Crew rigs under stress (browser module, driven by riders.py): every stock vehicle with people in it is stepped with
// the game's own physics at 60 Hz while its controls sweep, and each person's skeleton is checked every frame:
//   - the arms hold together: each hand bone sits at the end of its forearm (a hand that can't reach its grip lets go;
//     it never stretches the skin between forearm and hand);
//   - nothing flies off: every bone stays within 1.5 m of the hips (rig metres);
//   - the cost: the posing work per frame (poses, and arm placements tried by the IK: crew.js evals), with the
//     milliseconds as information only (a timing verdict depends on the machine).
// A hard stop: the rider braces (hips back, arms straight) without letting go or going into the bike, and sits back
// up once stopped. Full gas: they lean forward over the bars, the same way.
// Then the bikes lose their forks (the fork part breaks off and flies away, as in a crash): the riders must let go and
// stay in one piece. Physics + rig only, no rendering.
import { folk } from '../../src/crew.js';
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../src/aircraft.js';
import { dent, fling } from './knocks.js';

const flat = (h = 0) => ({ groundAt: () => ({ h, n: new THREE.Vector3(0, 1, 0), type: 'runway' }), maxGround: () => h, windAt: () => new THREE.Vector3(), night: false, groundHeightAtSpawn: h });
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const ARMS = [[3, 4, 16], [5, 6, 17]]; // (kern/draw.h B_: uArmR, fArmR, handR / uArmL, fArmL, handL)

const crews = (ac) => ac.built.crew.map((c) => c.who);
// its bones now: places, turns
const bonesOf = (r) => { const b = r.bones; return { p: Array.from({ length: 18 }, (_, i) => V(b[i * 3], b[i * 3 + 1], b[i * 3 + 2])), q: Array.from({ length: 18 }, (_, i) => new THREE.Quaternion(b[54 + i * 4], b[55 + i * 4], b[56 + i * 4], b[57 + i * 4])) }; };

// how far each hand bone is from the end of its forearm, and the furthest any bone is from the hips (rig metres)
export function skeletonCheck(r) {
  const { p, q } = bonesOf(r); let gap = 0, far = 0;
  for (const [, f, h] of ARMS) { const end = V(0, r.fore, 0).applyQuaternion(q[f]).add(p[f]); gap = Math.max(gap, end.distanceTo(p[h])); }
  for (let i = 0; i < 11; i++) far = Math.max(far, p[i].distanceTo(p[0]));
  for (const i of [16, 17]) far = Math.max(far, p[i].distanceTo(p[0]));
  return { gap, far, finite: p.every((v) => Number.isFinite(v.x + v.y + v.z)) && q.every((v) => Number.isFinite(v.x + v.y + v.z + v.w)) };
}

// times every crew update of this vehicle (ms per frame, summed over its people: information) and counts its work
// (work per frame: poses + arm placements tried, crew.js evals, summed over its people: what a verdict reads)
function timed(ac) {
  const t = { ms: 0, work: 0 }, A = ac.built.aboard, people = crews(ac), pose = A.pose.bind(A), done = () => people.reduce((s, r) => s + r.evals, 0);
  A.pose = (a, dt) => { const e0 = done(), t0 = performance.now(), m = pose(a, dt); t.ms += performance.now() - t0; t.work += done() - e0 + people.reduce((s, r, k) => s + (A.view(3 + k, 1)[0] & 2) / 2, 0); return m; }; return t; // (view: which of them it posed: kern/aboard.h abAt)
}

export function run(design, { T = 6, mode = 'pilot', breakFork = false, script = null, spawn = {} } = {}) {
  const ac = new Aircraft(design, REALISM[mode]), env = flat();
  ac.spawn(env, V(0, 0, 0), 0, spawn);
  if (spawn.speed) ac.v.set(0, spawn.vy || 0, -spawn.speed);
  if (spawn.alt) { ac.x.y = spawn.alt; ac.syncVisual(); }
  const people = crews(ac); if (!people.length) return null;
  const stand = people[0].ctl === 'bars' && !!people[0].posture[15]; // (a standing rider: an attack stance, fitted when the vehicle is built)
  const tm = timed(ac), dt = 1 / 60, out = { name: design.name, people: people.length, stand, gap: 0, far: 0, finite: true, letGo: 0, held: null, knee: [], hits: 0, msBefore: [], msAfter: [], workBefore: [], workAfter: [], broke: null, events: [] };
  let deb = null;
  for (let f = 0; f * dt < T; f++) {
    const t = f * dt;
    const c = script ? script(t, ac) : { throttle: 0.6, pitch: Math.sin(t * 2.1) * 0.8, roll: Math.sin(t * 1.3), yaw: Math.sin(t * 0.7) * 0.6, rev: 0, hand: 0 };
    ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0, rev: 0, hand: 0, ...c });
    if (breakFork && !deb && t >= 1.5) {
      const fork = ac.parts.find((p) => p.alive && p.p.id.startsWith('b_fork'));
      if (fork) { ac.breakPart(fork.i, 'impact'); for (const e of ac.events) if (e.type === 'debris') deb = e.debris; out.broke = fork.p.id; }
    }
    if (deb) { deb.v.set(4, 6, -25); fling(deb, dt); } // (flying away fast)
    tm.ms = 0; tm.work = 0; ac.step(dt, env);
    for (const e of ac.events.splice(0)) if (['msg', 'wreck'].includes(e.type)) out.events.push([+t.toFixed(2), e.type, e.text || '']);
    if (f > 2) { (deb ? out.msAfter : out.msBefore).push(tm.ms); (deb ? out.workAfter : out.workBefore).push(tm.work); }
    for (const r of people) { const s = skeletonCheck(r); if (f > 0) { out.gap = Math.max(out.gap, s.gap); out.far = Math.max(out.far, s.far); out.finite &&= s.finite; } }
    for (const r of people) { const { p, q } = bonesOf(r), up = V(0, 1, 0), kn = Math.min(...[[7, 8], [9, 10]].map(([a, b]) => 180 - Math.acos(Math.max(-1, Math.min(1, up.clone().applyQuaternion(q[a]).dot(up.clone().applyQuaternion(q[b]))))) * 57.3)); out.knee.push(+kn.toFixed(1)); (out.hipZ ||= []).push(+p[0].z.toFixed(4));
      if (r.ctl === 'bars') { const { held, ...h } = r.hits(); const hh = Math.max(h.legs, h.torso, h.head); if (out.hitsRest == null) out.hitsRest = hh; if (hh > out.hits) out.hitsBy = Object.fromEntries(Object.entries(h).map(([a, b]) => [a, +(b * 100).toFixed(1)])); out.hits = Math.max(out.hits, hh); } }
    for (const r of people) for (const t of r.hits().held) if (t < 1) out.letGo++; // (hand-frames off their grips)
    out.held = people.every((r) => r.hits().held.every((t) => t >= 1)); // (at the end)
    if (ac.dead) break;
  }
  const stat = (a) => a.length ? { mean: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3), p95: +[...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)].toFixed(3) } : null;
  out.msBefore = stat(out.msBefore); out.msAfter = stat(out.msAfter); out.workBefore = stat(out.workBefore); out.workAfter = stat(out.workAfter);
  const kn = out.knee; out.knee = kn.length ? { rest: kn[0], min: Math.min(...kn), max: Math.max(...kn), end: kn.at(-1) } : null; out.hits = +out.hits.toFixed(3);
  out.gap = +out.gap.toFixed(4); out.far = +out.far.toFixed(3);
  return out;
}

const isBike = (d) => d.parts.some((p) => /^b_fork/.test(p.id));
const common = (r, bad) => {
  if (!r.finite) bad.push('NaN in the skeleton');
  if (r.gap > 0.01) bad.push(`hand ${(r.gap * 100).toFixed(1)} cm off its forearm`);
};
const intoBike = (r, bad, than) => { if (r.hits - (r.hitsRest || 0) > 0.01) bad.push(`rider ${((r.hits - r.hitsRest) * 100).toFixed(1)} cm further into the bike than ${than} (${(r.hitsRest * 100).toFixed(1)} cm)`); };
// Each check: one run of one vehicle, judged. Returns the row (or null: no crew).
export const CHECKS = {
  // every vehicle with people in it, controls sweeping
  ride(d) {
    const r = run(d); if (!r) return null;
    const bad = []; common(r, bad);
    if (r.far > 1.5) bad.push(`a bone ${r.far.toFixed(2)} m from the hips`);
    if (r.letGo) bad.push(`a hand let go of an intact control (${r.letGo} hand-frames)`);
    if (r.hitsRest > 0.012) bad.push(`the rider sits ${(r.hitsRest * 100).toFixed(1)} cm into the bike at rest`); // (0.8 cm on the Sport Bike, a leg against the tank: not to be seen, #186)
    return { ...r, check: 'ride', ok: !bad.length, why: bad.join('; ') };
  },
  // (every bike) the fork breaks off mid-ride: the rider lets go and stays in one piece
  'fork lost'(d) {
    const r = run(d, { breakFork: true, T: 4, script: (t) => ({ throttle: 0.5, roll: Math.sin(t * 2) * 0.5 }) }); if (!r) return null;
    const bad = [];
    if (!r.broke) bad.push('fork did not break off');
    common(r, bad);
    if (r.far > 1.5) bad.push(`a bone ${r.far.toFixed(2)} m from the hips`);
    if (r.held) bad.push('still holding the handlebars that flew away');
    // (counted work, not ms: holding the bars ~105 a frame now, after the fork goes 1 (one pose, no arm to place); a
    // hand still searching for its lost grip every frame would cost more than holding it)
    if (r.workAfter && r.workBefore && r.workAfter.mean > r.workBefore.mean) bad.push(`posing work jumped ${r.workBefore.mean} -> ${r.workAfter.mean} per frame (poses + arm placements tried) after the fork went (${r.msBefore?.mean} -> ${r.msAfter?.mean} ms, info)`);
    return { ...r, check: 'fork lost', ok: !bad.length, why: bad.join('; ') };
  },
  // landing a jump (every bike): from 2.5 m at 15 m/s the rider's knees bend to soak it up (a standing rider's by
  // 15 degrees or more, a seated one's at least a little), come back afterwards, and nothing goes through the bike
  landing(d) {
    const r = run(d, { T: 5, spawn: { air: true, alt: 2.5, speed: 15, vy: 3, pitch: 0.12 }, script: () => ({ throttle: 0.4 }) }); if (!r) return null;
    const bad = [], k = r.knee, flex = k.rest - k.min; common(r, bad);
    if (flex < (r.stand ? 15 : 2)) bad.push(`knees bent only ${flex.toFixed(1)} deg on landing`);
    if (Math.abs(k.end - k.rest) > 3) bad.push(`knees did not come back (${k.rest} -> ${k.end} deg)`);
    intoBike(r, bad, 'sitting still');
    return { ...r, check: 'landing', ok: !bad.length, why: bad.join('; ') };
  },
  // a hard stop from 18 m/s (every bike): the hips go back (a standing rider's by 6 cm or more, a seated one's by 2.5),
  // the hands keep hold, nothing goes into the bike, and once stopped the rider is back where they started
  'hard stop'(d) {
    const r = run(d, { T: 6, spawn: { speed: 18 }, script: (t, ac) => t < 0.5 ? { throttle: 0.3 } : { rev: Math.abs(ac.groundSpeed) > 0.3 ? 0.9 : 0 } }); if (!r) return null;
    const bad = [], z0 = r.hipZ[20], back = Math.max(...r.hipZ) - z0; common(r, bad);
    if (r.letGo) bad.push(`a hand let go of the bars (${r.letGo} hand-frames)`);
    if (back < (r.stand ? 0.06 : 0.025)) bad.push(`hips went back only ${(back * 100).toFixed(1)} cm`);
    if (Math.abs(r.hipZ.at(-1) - z0) > 0.01) bad.push(`hips did not come back (${(z0 * 100).toFixed(1)} -> ${(r.hipZ.at(-1) * 100).toFixed(1)} cm)`);
    intoBike(r, bad, 'riding along');
    return { ...r, back: +back.toFixed(3), check: 'hard stop', ok: !bad.length, why: bad.join('; ') };
  },
  // full gas from a roll (Sim: no wheelie trick): the rider leans forward over the bars (hips forward by 3 cm or more
  // standing, 1 sitting), keeps hold, goes no further into the bike, and sits back in place once stopped
  'full gas'(d) {
    const r = run(d, { mode: 'sim', T: 9, spawn: { speed: 3 }, script: (t, ac) => t < 0.5 ? { throttle: 0.2 } : t < 3.5 ? { throttle: 1 } : { rev: Math.abs(ac.groundSpeed) > 0.3 ? 0.6 : 0 } }); if (!r) return null;
    const bad = [], z0 = r.hipZ[20], fwd = z0 - Math.min(...r.hipZ); common(r, bad);
    if (r.letGo) bad.push(`a hand let go of the bars (${r.letGo} hand-frames)`);
    if (fwd < (r.stand ? 0.03 : 0.01)) bad.push(`hips went forward only ${(fwd * 100).toFixed(1)} cm`);
    if (Math.abs(r.hipZ.at(-1) - z0) > 0.01) bad.push(`hips did not come back (${(z0 * 100).toFixed(1)} -> ${(r.hipZ.at(-1) * 100).toFixed(1)} cm)`);
    intoBike(r, bad, 'riding along');
    return { ...r, back: +(-fwd).toFixed(3), check: 'full gas', ok: !bad.length, why: bad.join('; ') };
  },
  // a wheelie (Arcade: full gas lifts the front): the rider sits back (hips back by 2 cm or more standing, 1 sitting),
  // keeps hold and stays out of the bike
  wheelie(d) {
    const r = run(d, { mode: 'arcade', T: 4, spawn: { speed: 3 }, script: (t) => ({ throttle: t < 0.5 ? 0.2 : 1 }) }); if (!r) return null;
    const bad = [], back = Math.max(...r.hipZ) - r.hipZ[20]; common(r, bad);
    if (r.letGo) bad.push(`a hand let go of the bars (${r.letGo} hand-frames)`);
    if (back < (r.stand ? 0.02 : 0.01)) bad.push(`hips went back only ${(back * 100).toFixed(1)} cm`);
    intoBike(r, bad, 'riding along');
    return { ...r, back: +back.toFixed(3), check: 'wheelie', ok: !bad.length, why: bad.join('; ') };
  },
  // (every vehicle with people in it) a crash dents the part they sit in, hard, right where they are: the people are
  // not dented (their body mesh is shared by every build of that figure, so a dent would stay on the next flight's
  // driver after a restart), the part itself still is, and a fresh build's people match the first ones
  dented(d) {
    const ac = new Aircraft(d, REALISM.pilot); ac.spawn(flat(), V(0, 0, 0), 0, {}); const people = crews(ac); if (!people.length) return null;
    const snap = (rs) => rs.map((r) => { const F = folk(), L = r.lent(F, new THREE.Matrix4().elements); return new Float32Array(F.memory.buffer, L.at[0], L.n * 3).slice(); });
    const before = snap(people), bad = []; let dented = 0;
    for (const p of ac.parts) {
      const rs = ac.built.crew.filter((c) => c.part === p.i); if (!rs.length) continue; const { shop: S, V: it } = ac.built, own = () => { const { n, p: at, node } = S.soup(it), out = []; for (let i = 0; i < n * 9; i++) if (ac.built.parts[node[(i / 9) | 0]] === p.i) out.push(at[i]); return out; }, was = own();
      for (const r of rs) { const at = V().setFromMatrixPosition(r.root.matrixWorld); for (const n of [V(0, -1, 0), V(1, 0, 0), V(0, 0, 1)]) dent(ac.built, p.i, at, n, 0.5); }
      const now = own(); if (now.length !== was.length || now.some((x, i) => x !== was[i])) dented++;
    }
    const moved = (a, b) => { let m = 0; a.forEach((x, k) => x.forEach((v, i) => { m = Math.max(m, Math.abs(v - b[k][i])); })); return m; };
    const m = moved(before, snap(people)); if (m > 0) bad.push(`a person dented by ${(m * 100).toFixed(1)} cm`);
    if (!dented) bad.push('the part they sit in was not dented either');
    const ac2 = new Aircraft(d, REALISM.pilot); ac2.spawn(flat(), V(0, 0, 0), 0, {}); const m2 = moved(before, snap(crews(ac2)));
    if (m2 > 0) bad.push(`the next build's people dented by ${(m2 * 100).toFixed(1)} cm`);
    return { name: d.name, people: people.length, gap: 0, far: 0, check: 'dented', ok: !bad.length, why: bad.join('; ') };
  },
};
const BIKE_ONLY = ['fork lost', 'landing', 'hard stop', 'full gas', 'wheelie'];

// the whole test, as riders.py prints it (the browser path): rows in the old order
export function plan(presets) {
  const out = [];
  for (const k of ['ride', 'dented', ...BIKE_ONLY]) for (const d of k === 'ride' ? presets : presets.filter(isBike)) { const r = CHECKS[k](d); if (r) out.push(r); }
  return out;
}

// two seats in one spot (#186: a bike's saddle fitted into a Jet Ski, its rider inside the other): one of them is left empty; far enough apart, both are taken
function sharedSeat(presets) {
  const by = (n) => structuredClone(presets.find((d) => d.name === n)), frame = by('Dirt Bike').parts[0], bad = [], said = [];
  for (const [z, want] of [[0, 1], [0.2, 1], [0.6, 2]]) { const d = by('Jet Ski'); d.parts.push({ ...frame, pos: [0, 0.5, z], parent: 0 }); const ac = new Aircraft(d, REALISM.pilot), n = ac.built.crew.length; said.push(`${z} m: ${n}`); if (n !== want) bad.push(`a saddle ${z} m behind the rider's: ${n} people, not ${want}`); ac.dispose?.(); }
  return [{ name: 'two seats in one spot: one person', ok: !bad.length, why: bad.join('; '), info: said.join(', ') }];
}
// Node tier (tools/test/node/run.mjs): the crew rigs are the subject, so not headless. One case per vehicle: its ride,
// and for a bike every bike check too (building a vehicle's crew is most of the cost, and a repeat build of the same
// design is much cheaper, so a bike's checks share one worker). Each row carries the posing cost (msBefore / msAfter:
// ms per frame, on Node's clock) as information.
export const nodeSuite = { files: ['src/crew.js', 'src/aboard.js', 'kern/aboard.h', 'kern/sitter.h', 'kern/folk/*', 'vendor/kern/folk.js', 'kern/folk.cpp', 'src/bikeParts.js', 'src/built.js', 'src/shop.js', 'kern/build/*', 'vendor/kern/works.js', 'kern/works.cpp', 'src/worksK.js', 'src/aircraft.js', 'tools/test/riders.js'], headless: false };
export function cases({ presets }) { return [{ id: 'two seats in one spot', cost: 1 }, ...presets.map((d) => ({ id: d.name, name: d.name, bike: isBike(d), key: 'crew:' + d.name, cost: 2 }))]; } // (key: gvision builds the same crews)
export function runCase(c, { presets }) {
  if (c.id === 'two seats in one spot') return sharedSeat(presets);
  const d = presets.find((x) => x.name === c.name);
  return ['ride', 'dented', ...(c.bike ? BIKE_ONLY : [])].map((k) => CHECKS[k](d)).filter(Boolean).map((r) => {
    const pose = r.msBefore ? `pose ${r.msBefore.mean} ms (p95 ${r.msBefore.p95})${r.msAfter ? `, after ${r.msAfter.mean}` : ''}, work ${r.workBefore?.mean}${r.workAfter ? ` -> ${r.workAfter.mean}` : ''} a frame` : '';
    return { name: `${r.check} ${r.name} x${r.people}`, ok: r.ok, why: r.why, info: `hand gap ${(r.gap * 100).toFixed(2)} cm, far ${r.far} m, ${pose}${r.check === 'landing' ? `, knees ${r.knee.rest}->${r.knee.min}->${r.knee.end}` : ''}${r.back != null ? `, hips back ${(r.back * 100).toFixed(1)} cm` : ''}`, msBefore: r.msBefore, msAfter: r.msAfter };
  });
}
