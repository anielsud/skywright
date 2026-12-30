// Drives the stock cars and bikes round the stunt park (#870) and over the canyon jump on the real flight model at a fixed 60 Hz, and says what happened: in Node (the suite below) and in the page (placecheck.py). Nothing
// steers but the driver here: a bot that looks a little ahead along the course's middle line, turns towards it, and works gas and brake. Positions are in the park's own frame (parks.js: x along it, z across).
//   lap      a whole lap from the start tower, over everything, and nothing broken
//   hands    hands off in the loop: over the top on its wheels and out again; hands off at a berm: off the course, as there is nobody to steer but you
//   leap     the canyon jump, leaving the lip at so much of the speed it is made for: up to a quarter too slow still makes it, slower comes down in the canyon by parachute
//   round    into the loop as people drive it (#942): at each speed, off the middle, not quite straight, the wheel held a little over: round it, whole
//   walls    into the park's walls at a crawl, in town and flat out, square on and at a slant, coasting (#935): never thrown up, never faster for it
//   air      the wheel held over in the air (#937): an ordinary jump lands about the way it was going, a long one can be spun right round
//   place    at each place: the site, and where cars and bikes start; a lap on its own ground
import { stuntOf, leapOf } from './parks.js';
import { stepping } from '../../src/stepClock.js';
import { COURSE_LINE as WAY, ON, N } from '../models/parks/plan.mjs';
const DT = 1 / 60, park = (S) => stuntOf(S.F.world), leap = (S) => leapOf(S.F.world), r2 = (v) => Math.round(v * 100) / 100, clamp1 = (v) => Math.max(-1, Math.min(1, v));

// a fresh vehicle of the given preset at a spot of the site, heading (tx, tz) there, at v m/s
function place(S, name, realism, x, z, tx, tz, v, site) {
  const F = S.F, ac = new S.Aircraft(JSON.parse(JSON.stringify(S.presets.find((d) => d.name === name))), S.REALISM[realism]), d = site.Wd(new S.THREE.Vector3(tx, 0, tz));
  ac.spawn(F.env, site.W(new S.THREE.Vector3(x, 0, z)), Math.atan2(-d.x, -d.z)); ac.engineRunning = true; if (v) ac.v.copy(d.multiplyScalar(v)); S.F.world.stunts.K.reset(); return ac;
}
function step(S, ac, roll, gas, brake, msgs) {
  ac.setControls({ pitch: 0, roll, yaw: 0, throttle: gas, rev: 0, hand: 0 }); ac.brake = brake; ac.step(DT, S.F.env); const m = S.F.world.stunts.K.drive(ac, DT); if (m) for (const x of m) if (x.center || x.toast) msgs.push(x.center || x.toast); ac.events.length = 0;
}
const alive = (ac) => ac.parts.filter((p) => p.alive).length, round = (s) => ((s % WAY.L) + WAY.L) % WAY.L, TURNS = ['berm1', 'wall', 'berm2', 'sweep'];
// how each rides it: the speed in the turns (m/s; the sweeper is taken faster: so many times), and how much of the sweeper is done before the gas opens. A road bike goes carefully
export const RIDE = { 'Dune Buggy': [19, 1.45, 0.8], Chomper: [19, 1.45, 0.8], 'Dirt Bike': [14, 1.45, 0.8], 'Sport Bike': [12, 1.3, 0.95] }, FULL = 31; // (FULL: into the loop and out of the sweeper, m/s)
// the driver: on(ac): one step's steering, gas and brake; s: how far round it is
export function driver(S, name, site, s0) {
  const [vt, sw, open] = RIDE[name], fwd = new S.THREE.Vector3(); let s = s0;
  return (ac) => {
    const p = site.Lp(ac.x), v = ac.v.length(); let b = 1e9, bs = s; for (let q = s - 6; q < s + 14; q += 0.5) { const f = WAY.at(q), d = Math.hypot(f.p.x - p.x, f.p.z - p.z); if (d < b) { b = d; bs = q; } } s = bs;
    const u = round(s), key = ['A', 'berm1', 'B', 'wall', 'C', 'berm2', 'D', 'sweep'].find((k) => u >= WAY[k].s0 && u < WAY[k].s0 + WAY[k].L), f = WAY.at(s), ah = s + 5 + v * 0.45, g = WAY.at(ah), a = round(ah); let tx = g.p.x, tz = g.p.z;
    if (p.z > 66 && p.x < -14 && p.z < 82 && p.x > -130) { tx = p.x + 14; tz = N.START_Z; } else if (a >= 4 && a < ON.loop + 16) tz = N.START_Z; // (down off the tower; and the loop is gone into on its right)
    fwd.set(0, 0, -1).applyQuaternion(ac.q); const l = site.Ld(fwd); let e = Math.atan2(tz - p.z, tx - p.x) - Math.atan2(l.z, l.x); e = Math.atan2(Math.sin(e), Math.cos(e));
    const here = u - WAY[key].s0, loop = key === 'A' && here > ON.loop - 5 && here < ON.loop + 34 && (p.y > 1.7 || here < ON.loop + 22); let lim = 99;
    for (const k of TURNS) { const w = WAY[k], t = k === 'sweep' ? vt * sw : vt, d = round(w.s0 - u); lim = Math.min(lim, u >= w.s0 && u < w.s0 + w.L * (k === 'sweep' ? open : 1) ? t : Math.sqrt(t * t + 12 * d)); } if ((key === 'A' && here < ON.loop + 60) || key === 'sweep') lim = Math.min(lim, FULL);
    return { s, key, p, v, off: (p.x - f.p.x) * f.r.x + (p.z - f.p.z) * f.r.z, roll: loop || !ac.onGround ? 0 : clamp1(e * (2 + v * 0.08)), gas: v < lim ? 1 : 0, brake: v > lim + 2 ? 0.5 : 0 };
  };
}
export function lapRun(S, name, realism) {
  const P = park(S), st = S.F.world.stunts.start, at = P.Lp(st.pos), ac = place(S, name, realism, at.x, at.z, 1, 0, 0, P), drive = driver(S, name, P, -20), parts = ac.parts.length, msgs = [], legs = {}; let t = 0, still = 0, end = 'out of time', up = 1, last = null, wall = 0;
  for (; t < 130; t += DT) {
    const d = (last = drive(ac)), g = (legs[d.key] ??= [0, 0]); if (d.s > 0) g[0] = Math.max(g[0], Math.abs(d.off)); g[1] = Math.max(g[1], d.p.y); step(S, ac, d.roll, d.gas, d.brake, msgs); if (d.key === 'wall') wall = Math.max(wall, d.p.y);
    if (ac.up.y < -0.9 && ac.onGround) up = Math.min(up, ac.up.y); still = d.v < 1.5 && t > 4 ? still + DT : 0;
    if (ac.dead) { end = 'wrecked'; break; } if (still > 3) { end = 'stuck'; break; } if (Math.abs(d.p.x) > 200 || Math.abs(d.p.z) > 140) { end = 'off the park'; break; } if (d.s > WAY.L + 20) { end = 'round'; break; }
  }
  return { name, realism, end, t: r2(t), parts, alive: alive(ac), at: last.key, x: last.p.toArray().map(r2), upside: r2(up), wall: r2(wall), says: [...new Set(msgs)], legs: Object.entries(legs).map(([k, g]) => `${k} ${g.map((v) => v.toFixed(0)).join('/')}`).join(', ') };
}
// nobody at the wheel: from the loop's foot (with the boost's speed, the wheels straight), and into the first berm as fast as it is ridden, gas on
export function loopHands(S, name, realism) {
  const P = park(S), L = P.loopInfo, ac = place(S, name, realism, L.entryX - 14, N.START_Z, 1, 0, FULL, P), parts = ac.parts.length, msgs = []; let up = 1, out = false; for (let t = 0; t < 9 && !ac.dead && !out; t += DT) { step(S, ac, 0, 1, 0, msgs); if (ac.onGround) up = Math.min(up, ac.up.y); const p = P.Lp(ac.x); out = up < -0.9 && ac.up.y > 0.8 && p.y < 4.5 && p.x > L.exitXpark - 4; }
  return { name, realism, out, upside: r2(up), parts, alive: alive(ac), x: P.Lp(ac.x).toArray().map(r2) };
}
export function bermHands(S, name, realism) {
  const P = park(S), w = WAY.berm1, f = WAY.at(w.s0 - 8), ac = place(S, name, realism, f.p.x, f.p.z, f.t.x, f.t.z, RIDE[name][0], P); let off = 0; for (let t = 0; t < 8; t += DT) { step(S, ac, 0, 0.6, 0, []); const p = P.Lp(ac.x); let b = 1e9; for (let q = 0; q < WAY.L; q += 2) { const g = WAY.at(q).p; b = Math.min(b, Math.hypot(g.x - p.x, g.z - p.z)); } off = Math.max(off, b); }
  return { name, realism, off: r2(off) };
}
// into the loop at v m/s from 14 m before it, dz off the middle, yaw off straight, the wheel held at `steer`
export const WAYS_IN = [...[-1, 0, 1].flatMap((dz) => [-0.1, 0, 0.1].map((yaw) => [dz, yaw, 0])), [-2, 0, 0], [2, 0, 0], [0, 0, -0.2], [0, 0, 0.2]];
export function roundRun(S, name, realism, v) {
  const P = park(S), L = P.loopInfo, bad = [];
  for (const [dz, yaw, steer] of WAYS_IN) {
    const ac = place(S, name, realism, L.entryX - 14, N.START_Z + dz, Math.cos(yaw), Math.sin(yaw), v, P), parts = ac.parts.length; let up = 1, out = false, t = 0;
    for (; t < 8 && !ac.dead && !out; t += DT) { step(S, ac, steer, 1, 0, []); up = Math.min(up, ac.up.y); const p = P.Lp(ac.x); out = up < -0.9 && ac.up.y > 0.8 && p.y < 4.5 && p.x > L.exitXpark - 4; }
    if (!out || alive(ac) < parts) bad.push(`${dz} m off, ${yaw} rad off straight, wheel ${steer}: ${ac.dead ? 'wrecked' : out ? 'something broken' : 'not round'} at ${P.Lp(ac.x).toArray().map(r2)}`);
  }
  return { name, realism, v, n: WAYS_IN.length, bad };
}
// coasting into two of the park's walls (where the owner hit them) -> how far up it went, and the most it gained in a step (J a kg)
export function wallRun(S, name) {
  const P = park(S), out = [];
  for (const [x, z, tx, tz] of [[57.9, 73, 0.96, -0.3], [85.5, 69.9, 0.8, -0.6]]) for (const v of [3, 10, 25]) for (const yaw of [0, 0.7]) {
    const a = Math.atan2(tz, tx) + yaw, c = Math.cos(a), s = Math.sin(a), b = Math.max(3, v * 0.25), ac = place(S, name, 'pilot', x - c * b, z - s * b, c, s, 0, P); for (let i = 0; i < 20; i++) step(S, ac, 0, 0, 1, []);
    ac.v.copy(P.Wd(new S.THREE.Vector3(c, 0, s))).multiplyScalar(v); const y0 = ac.x.y, E = () => ac.v.lengthSq() / 2 + 9.81 * (ac.x.y - y0); let gain = 0, rise = 0, low = v; for (let t = 0; t < 2.5; t += DT) { const e = E(); step(S, ac, 0, 0, 0, []); gain = Math.max(gain, E() - e); rise = Math.max(rise, ac.x.y - y0); low = Math.min(low, ac.v.length()); }
    out.push({ v, yaw, gain, rise, hit: low < v * 0.6 });
  }
  return { name, out };
}
// thrown up at vy m/s off the flat, the wheel held at `steer`: how far round it turned, degrees
export function airRun(S, name, vy, steer) {
  const P = park(S), ac = place(S, name, 'pilot', -60, -20, 1, 0, 0, P); for (let i = 0; i < 20; i++) step(S, ac, 0, 0, 0, []); ac.v.copy(P.Wd(new S.THREE.Vector3(14, 0, 0))); ac.v.y = vy; let yaw = 0, t = 0;
  do { step(S, ac, steer, 0.5, 0, []); yaw += ac.w.y * DT; t += DT; } while (t < 0.1 || (!ac.onGround && t < 4)); return { name, vy, steer, t: r2(t), turned: Math.abs(yaw * 57.2958) };
}
// over the canyon: it leaves the lip at k times the speed the jump is made for, straight, hands off
export function leapRun(S, name, realism, k) {
  const E = leap(S), P = E.P, ac = place(S, name, realism, P.ramp0 - 30, 0, 1, 0, 0, E), parts = ac.parts.length, msgs = [], q = new S.THREE.Vector3(); let set = false, down = null, far = false, t = 0;
  for (let since = 0; t < 45; t += DT) { const p = E.Lp(ac.x); if (Math.abs(t - 0.5) < DT / 2) ac.v.copy(E.Wd(q.set(k * P.v0 * 0.97, 0, 0))); if (!set && p.x > -8) { set = true; ac.v.setLength(k * P.v0); } step(S, ac, 0, !down && p.x < P.gap ? 1 : 0, down ? 1 : 0, msgs); if (set && !down && ac.onGround && p.x > 20) down = [p.x, p.y].map(r2); if (ac.dead || (down && ((since += DT) > (p.y < P.yB - 3 ? 0.5 : 9) || ac.v.length() < 1))) break; }
  const p = E.Lp(ac.x); far = p.x > P.gap && p.y > P.yB - 3; return { name, realism, k, far, down, gap: r2(P.gap), dead: !!ac.dead, parts, alive: alive(ac), up: r2(ac.up.y), end: p.toArray().map(r2), says: [...new Set(msgs)] };
}
// from its own start, full gas, no steering, as a player does it first
export function evelRun(S, name, realism) {
  const E = leap(S), P = E.P, s0 = E.Lp(E.start.pos), ac = place(S, name, realism, s0.x, 0, 1, 0, 0, E), parts = ac.parts.length, msgs = []; let lip = 0; for (let t = 0; t < 45; t += DT) { const p = E.Lp(ac.x); if (p.x < -8) lip = ac.v.length(); step(S, ac, 0, p.x < P.gap ? 1 : 0, p.x > P.gap && ac.onGround ? 0.6 : 0, msgs); if (ac.dead || p.y < -150 || (p.x > P.gap && ac.onGround && ac.v.length() < 1)) break; }
  const p = E.Lp(ac.x); return { name, realism, lip: r2(lip), v0: r2(P.v0), far: p.x > P.gap && p.y > P.yB - 3, dead: !!ac.dead, parts, alive: alive(ac), up: r2(ac.up.y), end: p.toArray().map(r2), runEnd: r2(P.runEnd), says: [...new Set(msgs)] };
}

// The park's site: dry, flat and clear (no water, buildings, roads, woods or, where the place asks, tree canopy)
export function siteCheck(S) {
  const w = S.F.world, P = w.stuntPlan, R = w.real, k = stuntOf(w), L = k.L; let n = 0, wet = 0, bare = 0, wood = 0, can = 0, lo = Infinity, hi = -Infinity;
  const c = { r: 0, g: 0, b: 0, setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }, lerp(o, t) { this.r += (o.r - this.r) * t; this.g += (o.g - this.g) * t; this.b += (o.b - this.b) * t; return this; } };
  for (let x = -L.pad[0]; x <= L.pad[0]; x += 8) for (let z = -L.pad[1]; z <= L.pad[1]; z += 8) {
    const p = k.W(new S.THREE.Vector3(x, 0, z)), h = w.height(p.x, p.z); n++;
    lo = Math.min(lo, h); hi = Math.max(hi, h); if (h < w.waterLevel + 0.5 || R.waterAt(p.x, p.z) != null) wet++; if (R.bare(p.x, p.z)) bare++; if ((R.forest(p.x, p.z) ?? 0) > 0.5) wood++;
    R.color(p.x, p.z, c); const s = c.r + c.g + c.b; if (s / 3 < 0.315 && (2 * c.g - c.r - c.b) / s > 0.08) can++;
  }
  const g = w.groundAt(k.start.pos.x, k.start.pos.z), cfg = w.loc.stunts, site = k.site;
  const fixed = !!(site.fixed || site.atJump), woodOK = (cfg.maxForest ?? 0.25) > 0.5 ? 1e9 : 0, canopyOK = cfg.canopy ? (cfg.maxCanopy ?? 0.12) + 0.03 : 1, range = hi - lo, canopy = can / n;
  const ok = wet === 0 && range < (fixed ? 40 : 12) && (fixed || (bare === 0 && wood <= woodOK && canopy <= canopyOK));
  const why = `(${site.x.toFixed(0)}, ${site.z.toFixed(0)}) yaw ${(site.yaw * 57.2958).toFixed(0)}, ${(Math.hypot(k.O.x, k.O.z) / 1000).toFixed(1)} km from the runway; ground range ${range.toFixed(1)} m, water ${wet}, buildings/roads ${bare}, woods ${wood}, canopy ${(canopy * 100).toFixed(0)}% of ${n} points; start ${(g.h - k.O.y).toFixed(2)} m off the pad`;
  return { ok, why, site: { x: site.x, z: site.z, yaw: site.yaw }, n, wet, bare, wood, canopy, range, fixed };
}
// A car or bike started the way main.js starts one at World.landStart(start) ('park', 'road', 'evel'), left a second
// with the brake on: where it is, which way it faces, and whether any part of it is in a building or a tree
export function startAt(S, name, start) {
  const w = S.F.world, s = w.landStart(start); if (!s) return null;
  const ac = new S.Aircraft(JSON.parse(JSON.stringify(S.presets.find((d) => d.name === name))), S.REALISM.pilot);
  const at = s.at ? s.at(0) : s.pos;
  // (the trees round it: Flora grows them near the camera; a fixed amount of work per call, not 100 ms of it, so how far
  // it gets doesn't depend on the machine: stepClock.js)
  if (w.flora?.update) stepping(() => { for (let i = 0; i < 60; i++) { w.flora.update(at, 100); if (!w.flora.grove?.left(400)) break; } });
  ac.spawn(S.F.env, at, s.heading);
  for (let i = 0; i < 60; i++) { ac.setControls({ pitch: 0, roll: 0, yaw: 0, throttle: 0, rev: 0, hand: 0 }); ac.brake = 1; ac.step(DT, S.F.env); }
  const f = new S.THREE.Vector3(0, 0, -1).applyQuaternion(ac.q), ax = new S.THREE.Vector3(-Math.sin(s.heading), 0, -Math.cos(s.heading)), g = w.groundAt(ac.x.x, ac.x.z);
  let hit = 0; for (const p of ac.parts) for (const h of p.hull) if (w.treeHit(ac.worldPoint(h, new S.THREE.Vector3()))) hit++;
  return { d: Math.hypot(ac.x.x - s.pos.x, ac.x.z - s.pos.z), fx: f.dot(ax), car: ac.isCar, bike: !!ac.isBike, ground: g.type, onRoad: w.nearRoad ? w.nearRoad(ac.x.x, ac.x.z, 2) : null, hit,
    evel: start !== 'evel' || s === w.stunts.evel?.start, road: s.id === 'road' ? { x: Math.round(s.pos.x), z: Math.round(s.pos.z), dist: s.dist } : null };
}


// [name, ok, why] of what was driven
export const judge = {
  lap: (l) => { const n = `${l.name} (${l.realism})`, why = `${l.end} after ${l.t} s in ${l.at} at ${l.x}, ${l.alive}/${l.parts} parts; metres off its line and up: ${l.legs}; ${l.says.join(', ')}`;
    return [[`${n}: round the whole course`, l.end === 'round', why], [`${n}: nothing broken`, l.alive === l.parts, why], [`${n}: over the top of the loop`, l.upside < -0.9 && l.says.includes('LOOP THE LOOP!'), why], [`${n}: through the ring of fire`, l.says.includes('RING OF FIRE!'), why], [`${n}: into the air`, l.says.some((m) => /AIR/.test(m)), why]]; },
  loop: (l) => [[`${l.name} (${l.realism}): hands off in the loop, over the top on its wheels and out`, l.out && l.alive === l.parts, `out ${l.out}, up ${l.upside}, at ${l.x}, ${l.alive}/${l.parts} parts`]],
  berm: (b) => [[`${b.name} (${b.realism}): hands off at a berm, off the course`, b.off > 10, `never more than ${b.off} m from its middle line`]],
  round: (r) => [[`${r.name} (${r.realism}): round the loop at ${r.v} m/s, straight or not quite`, !r.bad.length, `${r.n - r.bad.length} of ${r.n}; ${r.bad.join('; ')}`]],
  walls: (w) => { const n = w.out.filter((o) => o.hit).length, up = Math.max(...w.out.map((o) => o.rise)), g = Math.max(...w.out.map((o) => o.gain)); return [[`${w.name}: into the park's walls, never thrown up`, n >= 4 && up < 1.6 && g < 16, `${n} of ${w.out.length} hit something; at most ${r2(up)} m up, ${r2(g)} J a kg gained in a step`]]; },
  air: (a) => [[`${a.name}: ${a.t} s in the air, the wheel ${a.steer} over: ${a.vy < 7 ? 'about the way it was going' : 'spun right round'}`, a.vy < 7 ? a.turned > 4 && a.turned < 30 : a.turned > 330, `turned ${a.turned.toFixed(0)} degrees`]],
  leap: (l) => { const made = l.k > 0.75; return [[`${l.name} (${l.realism}): the canyon at ${l.k} of the speed: ${made ? 'across' : 'short, and down by parachute'}`, !l.dead && l.alive === l.parts && (l.up > 0.5 || !made) && l.far === made && (made || l.says.includes('PARACHUTE!')), `down at ${l.down} (gap ${l.gap}), ended at ${l.end}, up ${l.up}, ${l.alive}/${l.parts} parts; ${l.says.join(', ')}`]]; },
  evel: (e) => [[`${e.name} (${e.realism}): the canyon jump from its start, full gas`, e.far && !e.dead && e.alive === e.parts && e.up > 0.8 && e.end[0] < e.runEnd && e.says.includes('YOU MADE IT!'), `${e.lip} m/s at the lip (made for ${e.v0}), ended at ${e.end} (the run-out ends at ${e.runEnd}), up ${e.up}, ${e.alive}/${e.parts} parts; ${e.says.join(', ')}`]],
};

// ---- the suite, on real Worlds built in Node (node/world.mjs). New York's site needs its imagery (tree canopy), which Node can't read: placecheck.py looks at that in the page.
export const LOCS = ['canyon', 'nyc', 'lauterbrunnen', 'islands'], CARS = Object.keys(RIDE);
export const nodeSuite = { files: ['kern/made.h', 'kern/people.h', 'kern/flight.h', 'kern/parks.h', 'kern/sitePlans.h', 'kern/placeSites.h', 'tools/models/parks/*.mjs', 'src/stuntPark.js', 'src/parksK.js', 'tools/test/parks.js', 'src/aircraft.js', 'src/collide.js', 'src/world.js', 'src/realworld.js', 'src/landStart.js', 'tools/test/stunts.js', 'tools/test/node/world.mjs'], headless: true };
export const cases = () => [
  ...CARS.map((car) => ({ id: `lap ${car}`, car, loc: 'islands', world: 'islands' })), ...CARS.map((car) => ({ id: `canyon jump ${car}`, leap: true, car, loc: 'canyon', world: 'canyon' })), { id: 'hands off', hands: true, loc: 'islands', world: 'islands' },
  ...[['Dune Buggy', 'pilot'], ['Dune Buggy', 'arcade'], ['Chomper', 'pilot']].map(([car, how]) => ({ id: `into the loop ${car} ${how}`, round: how, car, loc: 'islands', world: 'islands' })), { id: 'walls and air', walls: true, loc: 'islands', world: 'islands' },
  ...LOCS.map((loc) => ({ id: `${loc} site, starts, a lap`, place: true, loc, world: loc }))];
export async function runCase(c, { presets }) {
  const { worldAt, skyOf } = await import('./node/world.mjs'), w = await worldAt(c.loc), S = skyOf(w, presets), W = w.world, out = [], say = (rows) => { for (const [name, ok, why] of rows) out.push({ name: `${c.loc}: ${name}`, ok: !!ok, why }); };
  W.reset(); W.gust.set(0, 0, 0); W.gustT.set(0, 0, 0);
  if (c.leap) { say(judge.evel(evelRun(S, c.car, 'pilot'))); for (const k of [0.6, 0.76, 1, 1.15]) say(judge.leap(leapRun(S, c.car, 'arcade', k))); return out; }
  if (c.hands) { for (const car of CARS) { if (!/Bike/.test(car)) say(judge.loop(loopHands(S, car, 'arcade'))); say(judge.berm(bermHands(S, car, 'arcade'))); } return out; } /* (a bike's rider has to hold it straight) */
  if (c.round) { for (const v of [24, 31]) say(judge.round(roundRun(S, c.car, c.round, v))); return out; }
  if (c.walls) { for (const car of CARS) say(judge.walls(wallRun(S, car))); for (const [vy, st] of [[5.4, 0.5], [5.4, 1], [9, 1]]) say(judge.air(airRun(S, 'Dune Buggy', vy, st))); return out; }
  if (!c.place) { for (const how of c.car === 'Sport Bike' ? ['arcade'] : ['arcade', 'pilot']) say(judge.lap(lapRun(S, c.car, how))); return out; }
  if (c.loc === 'nyc') out.push({ name: 'nyc: site: dry, flat and clear', ok: true, skip: true, why: 'needs the imagery (tree canopy): looked at in the page (placecheck.py)' }); else { const s = siteCheck(S); say([['site: dry, flat and clear', s.ok, s.why]]); }
  const told = w.warns.filter((m) => m.includes('[stunts]')), n = stuntOf(W).stats.collTris; say([['no stunt site warnings', !told.length, told.join('; ')], ['park built', W.stunts.park && n > 0, `${n} collision triangles`]]);
  for (const car of CARS) {
    const p = startAt(S, car, 'park'), q = startAt(S, car, 'road'), e = W.stunts.evel && startAt(S, car, 'evel');
    say([[`${car} starts on the start tower, facing down it`, p && p.car && p.d < 3 && p.fx > 0.95 && p.hit === 0, p ? `${p.d.toFixed(1)} m from the spot, heading ${p.fx.toFixed(2)}, ${p.hit} parts in something` : 'no park start'], [`${car} starts on the road, in its lane, facing along it`, q && q.d < 3 && q.fx > 0.95 && q.hit === 0, q ? `${q.d.toFixed(1)} m from the spot ${JSON.stringify(q.road)}, heading ${q.fx.toFixed(2)}, ground ${q.ground}, on a drawn road ${q.onRoad}, ${q.hit} parts in a building or tree` : 'no road start']]);
    if (e) say([[`${car} picks the canyon jump: at its run-up, facing the ramp`, e.d < 3 && e.fx > 0.95 && e.evel, `${e.d.toFixed(1)} m from it, heading ${e.fx.toFixed(2)}`]]);
  }
  if (W.stunts.evel) { const { gapFor } = await import('../sites/find.mjs'), E = (await import('../../src/sites.js')).JUMP_GAPS[W.loc.id], G = gapFor(W), d = G ? Math.max(...['x', 'z', 'gap', 'hA', 'hB'].map((k) => Math.abs(G[k] - E[k]))) : NaN; say([['the canyon jump crosses the gap that is there (src/sites.js, found again by tools/sites/find.mjs)', d < 0.002, `pinned gap ${E.gap}, rims ${E.hA}, ${E.hB}; found ${JSON.stringify(G)}`]]); }
  if (c.loc === 'nyc') { // (the city's people keep off its grounds, #939)
    const { settle } = await import('./node/world.mjs'), { Crowd } = await import('../../src/crowd.js'), P = stuntOf(W); settle(W, P.O.x, P.O.z); const C = new Crowd(W), at = { x: P.O.x, y: 5, z: P.O.z }; for (let i = 0; i < 400 && C.work(at, Infinity); i++);
    const all = C.around(P.O.x, P.O.z, 600), into = all.filter((o) => { const l = P.Lp(new S.THREE.Vector3(o.x, 0, o.z)); return Math.abs(l.x) < P.L.pad[0] && Math.abs(l.z) < P.L.pad[1]; }); say([['nobody strolls through the park', all.length > 5 && !into.length, `${into.length} of the ${all.length} people within 600 m are on its grounds`]]);
  }
  if (c.loc !== 'islands') say(judge.lap(lapRun(S, 'Dune Buggy', 'arcade'))); return out;
}
