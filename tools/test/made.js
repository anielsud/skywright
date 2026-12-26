// Node suite: a vehicle made of its design in C++ (kern/made.h, src/aircraft.js) against the JavaScript that did it (tools/test/ref/aircraft.js, bike.js, boat.js): every
// stock design and hundreds thrown together: each part's numbers, strips, wheels, engines and hull, its balance, what kind of vehicle it is and how it's set up as that;
// set down and stood on a slope; damaged, broken and mended; and another player's, moved by their controls.
import * as THREE from 'three';
import { Aircraft, REALISM, airDensity, speedOfSound } from '../../src/aircraft.js';
import { field } from '../../src/flightK.js';
import * as old from './ref/aircraft.js';
import { DRIVE } from './ref/drive.js';
import { heap, rng } from './bench.js';

export const nodeSuite = { files: ['kern/made.h', 'kern/bench.h', 'kern/flight.h', 'kern/game.cpp', 'src/aircraft.js', 'src/flightK.js', 'src/bench.js', 'src/remote.js', 'src/*arts.js', 'assets/models/parts.bin.gz', 'tools/test/bench.js', 'tools/test/ref/aircraft.js', 'tools/test/ref/bike.js', 'tools/test/ref/boat.js', 'tools/test/ref/scale.js', 'tools/test/ref/drive.js'], headless: true };
export const cases = ({ presets }) => [...presets.map((d) => ({ id: d.name })), ...[1, 2, 3, 4].map((seed) => ({ id: `thrown together ${seed}`, seed, cost: 3 })), { id: 'the air', air: true }, { id: 'flames', flames: true }];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), slope = (x, z) => 3 + x * 0.12 - z * 0.07;
const env = () => ({ groundAt: (x, z) => ({ h: slope(x, z), n: V(-0.12, 1, 0.07).normalize(), type: 'grass' }), maxGround: () => 1e3, windAt: () => V(), waveAmp: 0.1, groundHeightAtSpawn: 2 });
const WHAT = ['isHeli', 'isCar', 'isRocket', 'rocketPure', 'isBike', 'isBoat', 'hasEngine', 'hasRetract', 'hasSmoke', 'hasAB', 'hasRCS'];

// where the two differ, or ''
function apart(a, b, mode) {
  let bad = ''; const n = (at, x, y, e = 1e-9) => { if (bad) return; x = +(x ?? 0); y = +(y ?? 0); if (!(x === y || Math.abs(x - y) <= e * Math.max(1, Math.abs(x)))) bad = `${at} ${x} / ${y}`; }, v = (at, x, y, e) => { for (const k of ['x', 'y', 'z']) n(`${at}.${k}`, x?.[k], y?.[k], e); };
  if (a.parts.length !== b.parts.length) return `${a.parts.length} / ${b.parts.length} parts`; for (const k of WHAT) n(k, !!a[k], b[k]); for (const k of ['mass', 'initialMass', 'hArea', 'radius', ...(a.wheelbase ? ['wheelbase', 'cornerG', 'rollG'] : []), 'motorCount', 'rocketK', 'rho', 'airFx', 'gearT', 'flaps', 'g']) n(k, a[k], b[k]); v('com', a.com, b.com);
  a.parts.forEach((p, i) => {
    const q = b.parts[i], at = p.name, raw = (k) => q._f[field(q, 'part', k)]; n('which', p.i, q.i); for (const k of ['mass', 'hp', 'dmg', 'alive']) n(`${at} ${k}`, p[k], q[k]); v(`${at} middle`, p.center, q.center); v(`${at} size`, p.size, q.size); v(`${at} drag`, p.dragA, V(raw('ax'), raw('ay'), raw('az'))); n(`${at} dragged`, !!p.dragA, raw('hasDrag')); p.rot.elements.forEach((x, k) => n(`${at} turn ${k}`, x, q.rot.elements[k])); p.m.elements.forEach((x, k) => n(`${at} place ${k}`, x, q.m.elements[k]));
    n(`${at} parent`, a.parts.findIndex((o) => o.i === p.p.parent), raw('parent')); n(`${at} core`, p.i === 0, raw('core')); n(`${at} limit`, p.gear?.limit || 4, raw('limit')); n(`${at} wing`, p.d.cat === 'wing', raw('wing')); n(`${at} flaps`, !!p.d.wing?.flaps, raw('flaps')); n(`${at} rcs`, !!p.d.rcs, raw('rcs')); n(`${at} gear`, !!p.gear, raw('gear')); n(`${at} folds`, !!p.gear?.retract, raw('retract'));
    n(`${at} strips`, p.surfaces.length, q.surfaces.length); p.surfaces.forEach((s, k) => { const u = q.surfaces[k], w = (x) => u._f[field(u, 'surf', x)]; v(`${at} strip`, s.pos, u.pos); for (const x of ['n', 'f', 's']) v(`${at} strip ${x}`, s[x], u[x]); for (const x of ['area', 'ar', 'cl0']) n(`${at} strip ${x}`, s[x], u[x]); n(`${at} strip thin`, s.isDelta, w('delta')); for (const x of ['flap', 'fixed', 'ctrl']) n(`${at} strip ${x}`, s.role === x, w(x)); if (s.role !== u.role) bad ||= `${at} ${s.role} / ${u.role}`; for (const x of ['pitch', 'roll', 'yaw']) n(`${at} mixes ${x}`, s.mix?.[x], u.mix[x], 1e-7); });
    n(`${at} hull`, p.hull.length, q.hull.length); p.hull.forEach((h, k) => v(`${at} hull`, h, q.hull[k])); n(`${at} wheels`, p.gear?.wheels.length, q.gear?.wheels.length);
    p.gear?.wheels.forEach((w, k) => { const u = q.gear.wheels[k]; v(`${at} wheel`, w.top, u.top); v(`${at} strut`, w.dir, u.dir); for (const x of ['len', 'r', 'steer', 'brake', 'drive', 'float']) n(`${at} wheel ${x}`, w[x], u[x]); n(`${at} grip`, w.grip, u._f[field(u, 'wheel', 'grip')]); n(`${at} steers square`, w.L !== undefined, u._f[field(u, 'wheel', 'hasL')]); if (w.L !== undefined) { n(`${at} L`, w.L, u.L); n(`${at} xo`, w.xo, u.xo); } });
    if (!!p.engine !== !!q.engine) bad ||= `${at}: an engine or not`; if (p.engine) { const e = p.engine, f = q.engine, w = (x) => f._f[field(f, 'engine', x)], boat = a.boat && e.type === 'marine'; v(`${at} engine`, e.pos, f.pos); v(`${at} push`, e.dir, f.dir); for (const x of ['thrust', 'ab', 'burn', 'spoolT']) n(`${at} ${x}`, e[x], f[x]); for (const x of ['idleRpm', 'maxRpm', 'vmax', 'spinDir']) n(`${at} ${x}`, e[x], w(x)); n(`${at} ram`, !!e.ram, w('ram')); n(`${at} electric`, e.sound === 'electric', w('electric')); if (e.type !== f.type || e.sound !== f.sound || e.cyl !== f.cyl) bad ||= `${at}: another engine`;
      if (boat) { const d = p.d.engine, at3 = (q) => (q ? V(...q).applyMatrix4(p.m) : null); v(`${at} screw`, at3(d.propAt), V(w('pax'), w('pay'), w('paz'))); v(`${at} jet`, at3(d.thrustAt), f.thrustAt); if (d.rudderAt) v(`${at} rudder`, at3(d.rudderAt), V(w('rax'), w('ray'), w('raz'))); n(`${at} has a rudder`, !!d.rudderAt, w('hasRud')); n(`${at} turns`, d.steer, w('steerMax')); n(`${at} swivels`, d.kind === 'swivel', w('swivel')); n(`${at} rudder's size`, d.rudderArea, w('rudderArea')); v(`${at} ahead`, V(0, 0, -1).transformDirection(p.m), V(w('fwx'), w('fwy'), w('fwz'))); } }
  });
  const H = (k) => b._f[field(b, 'head', k)]; for (const [k, x] of Object.entries(old.REALISM[mode])) if (typeof x === 'number') n(k, x, H(k)); n('its own driving', b.isCar && !b.isBike, H('hasD')); if (H('hasD')) for (const [k, x] of Object.entries(DRIVE[mode])) if (typeof x === 'number') n(k, x, H(k));
  if (a.bike && b.bike) { for (const k of ['L', 'cdA', 'leanMax']) n(`bike ${k}`, a.bike[k], b.bike[k]); const W = a.parts.flatMap((p) => p.gear?.wheels || []); n('front wheel', W.indexOf(a.bike.front), H('bFront')); n('back wheel', W.indexOf(a.bike.rear), H('bRear')); }
  if (a.boat && b.boat) { for (const k of ['L', 'Awp', 'planing', 'turn', 'bank', 'cH']) n(`boat ${k}`, a.boat[k], b.boat[k]); n('columns', a.boat.cols.length, b.boat.cols.length); a.boat.cols.forEach((c, k) => { const d = b.boat.cols[k]; if (!d) return; for (const x of ['b', 'a']) v(`column ${x}`, c[x], d[x], 1e-6); v('column n', c.n, d.n, 1e-6); for (const x of ['h', 'dA', 'side']) n(`column ${x}`, c[x], d[x], 1e-6); n('column of', a.parts.indexOf(c.ref), d._f[field(d, 'col', 'part')]); n('column cp', c.H.cp, d._f[field(d, 'col', 'cp')]); n('column lat', c.H.lat, d._f[field(d, 'col', 'lat')]); }); }
  return bad;
}
// the parts' boxes, in the JavaScript that asked for them (peopleK.js, sonic.js)
function boxes(a, tyres) { const e = V(); return a.parts.flatMap((p) => { const lo = V(Infinity, Infinity, Infinity), hi = lo.clone().negate(), add = (q) => { lo.min(q); hi.max(q); }; p.hull.forEach(add); if (tyres) for (const w of p.gear?.wheels || []) { for (const s of [-1, 1]) add(e.copy(w.top).addScaledVector(w.dir, w.len).add(V(0, s * w.r, s * w.r))); add(w.top); } return [...lo.toArray(), ...hi.toArray()]; }); }
const same = (X, Y, e = 1e-9) => X.length === Y.length && X.every((x, i) => x === Y[i] || Math.abs(x - Y[i]) <= e * Math.max(1, Math.abs(x)));
// set down, stood, broken and mended
function life(a, b, R) {
  const E = env(), F = env(), at = V(R() * 40, 0, R() * 40), way = R() * 6, at2 = () => { const d = ['x', 'v', 'q', 'com'].find((k) => !same(a[k].toArray(), b[k].toArray(), 1e-7)); return d ? `${d} ${a[d].toArray()} / ${b[d].toArray()}` : ''; }; let w;
  if (!a.isBoat) { a.spawn(E, at, way, { pitch: R() }); b.spawn(F, at, way, { pitch: 0 }); a.spawn(E, at, way); if ((w = at2())) return `set down: ${w}`; }
  for (const q of [a, b]) q.spawn(q === a ? E : F, at, way, { air: true, alt: 500, speed: 70, pitch: 0.2 }); if ((w = at2())) return `set flying: ${w}`; if (a.gearDown !== b.gearDown || a.gearT !== b.gearT) return 'its wheels up or down';
  { const p = V(), low = (q, B) => { let up = -Infinity; for (const o of q.parts) { for (const h of o.hull) { q.worldPoint(h, p); up = Math.max(up, slope(p.x, p.z) - p.y); } for (const u of o.gear?.wheels || []) { q.worldPoint(u.top.clone().addScaledVector(u.dir, u.len + u.r), p); up = Math.max(up, slope(p.x, p.z) - p.y); } } return up; }; a.x.y = b.x.y = 60; b.rest(F); const y = 60 + low(a) - 0.001; if (Math.abs(b.x.y - y) > 1e-7) return `stood at ${b.x.y}, not ${y}`; a.x.copy(b.x); }
  for (const t of [true, false]) if (!same(boxes(a, t), b.boxes(t))) return `the parts' boxes (${t})`;
  // knocked, a part or two off, then mended
  const k = 1 + Math.floor(R() * (a.parts.length - 1)); if (a.parts.length > 1) {
    for (const q of [a, b]) { q.wW.set(9, -8, 10); q.events.length = 0; for (const p of q.parts) if (p.engine) p.engine.spoolT = 0.5; q.damage(q.parts[0], q.parts[0].hp * 0.6, q.x); q.breakPart(q.parts[k].i, 'impact'); }
    const [p, q] = [a, b].map((o) => o.events.filter((e) => e.type === 'debris')); if (p.length !== q.length) return `${p.length} / ${q.length} pieces`; for (let i = 0; i < p.length; i++) { const c = p[i].debris, d = q[i].debris; if (!same(c.x.toArray(), d.x.toArray(), 1e-6) || !same([c.mass, c.radius, c.burning, c.hull.length * 3], [d.mass, d.radius, d.burning, d.hull.length], 1e-6) || !same(c.hull.flatMap((h) => h.toArray()), d.hull, 1e-6) || c.v.distanceTo(d.v) > 4.7 || c.wW.distanceTo(d.wW) > 7 || p[i].names.join() !== q[i].names.join() || p[i].why !== q[i].why) return `the piece ${p[i].names}: ${c.x.toArray()} ${c.mass} ${c.radius} ${c.burning} / ${d.x.toArray()} ${d.mass} ${d.radius} ${d.burning}`; }
    if (a.stats.partsLost !== b.stats.partsLost || a.hasEngine !== b.hasEngine || !!a.hasRCS !== b.hasRCS || !a.damaged !== !b.damaged) return 'what it lost'; if ((w = at2())) return `broken: ${w}`; const n = [a.repair(), b.repair()]; if (n[0] !== n[1]) return `${n} mended`; if ((w = at2())) return `mended: ${w}`; if (b.damaged || b.vessel.nOff || b.parts.some((o) => !o.alive)) return 'still damaged'; if (Math.abs(b.mass - b.initialMass) > 1e-9 * b.mass) return 'its mass';
  }
  return '';
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// another player's, as remote.js moved it: its surfaces and engines
function theirs(a, b, R) {
  const E = env(); for (const p of a.parts) if (p.engine) p.engine.spoolT = 0; for (const p of b.parts) if (p.engine) p.engine.spoolT = 0;
  for (let f = 0; f < 40; f++) {
    const s = { pitch: R() * 2 - 1, roll: R() * 2 - 1, yaw: R() * 2 - 1, throttle: R() < 0.3 ? 0 : R() < 0.5 ? 1 : R() }, rocket = f % 9 > 4, dt = 1 / 60, notch = Math.floor(f / 8) % 4, defl = [0, 0.18, 0.35, 0.6][notch];
    Object.assign(b.ctl, s); b.flaps = notch; b.airspeed = 200 + f; b.x.y = 9000; b.mimic(dt, E, rocket);
    for (const [i, p] of a.parts.entries()) { const q = b.parts[i]; for (const [k, sf] of p.surfaces.entries()) { const d = clamp(s.pitch * sf.mix.pitch + s.roll * sf.mix.roll + s.yaw * sf.mix.yaw, -1, 1) * 0.38 + (sf.role === 'flap' && p.d.wing?.flaps ? defl : 0); if (Math.abs(d - q.surfaces[k].delta) > 1e-7) return `frame ${f}: ${p.name} ${d} / ${q.surfaces[k].delta}`; }
      const e = p.engine, g = q.engine; if (!e) continue; const spool = e.type === 'jet' ? 3 : e.type === 'rocket' ? 0.15 : e.sound === 'electric' ? 0.1 : 0.5; e.spoolT += ((e.type === 'rocket' ? +rocket : s.throttle) - e.spoolT) * Math.min(1, dt / (spool * 0.5)); const rpm = e.type === 'prop' ? (s.throttle <= 0.001 && e.spoolT < 0.01 ? 0 : e.idleRpm + (e.maxRpm - e.idleRpm) * e.spoolT) : e.spoolT;
      if (Math.abs(e.spoolT - g.spoolT) > 1e-9 || Math.abs(rpm - g.rpm) > 1e-6 || g.burning !== (e.type === 'rocket' && rocket) || g.abOn !== (e.type === 'jet' && !!e.ab && s.throttle > 0.95 && e.spoolT > 0.9)) return `frame ${f}: ${p.name} ${e.spoolT} ${rpm} / ${g.spoolT} ${g.rpm}`; }
    if (Math.abs(b.mach - (200 + f) / old.speedOfSound(9000)) > 1e-9 || !(b.skinC < 15)) return `Mach ${b.mach}, ${b.skinC} C`;
  } return Math.abs(b.stats.maxAlt - (9000 - E.groundHeightAtSpawn)) < 1e-9 ? '' : `highest ${b.stats.maxAlt}`;
}
export function runCase(c, { presets }) {
  const out = [], add = (name, why, what = '') => out.push({ name: `${c.id}: ${name}`, ok: !why, why: why || what });
  if (c.air) { let w = ''; for (const h of [-50, 0, 500, 10999, 11001, 19000, 25000, 46000, 50000, 60000, 80000, 99000, 119000, 180000, 260000, 400000, NaN]) if (!same([old.airDensity(h), old.speedOfSound(h)], [airDensity(h), speedOfSound(h)], 1e-9)) w ||= `at ${h} m`; add('density and speed of sound, from the runway to space', w); return out; }
  if (c.flames) { // (an afterburner's and a rocket's: up to full in a second, flickering by 15% about it, the core a fifth brighter, and out again; none on an engine without either)
    let w = '', lit = 0; for (const d of presets) { const a = new Aircraft(structuredClone(d), REALISM.pilot), F = env(), run = (n, on) => { a.ctl.throttle = on ? 1 : 0; for (let i = 0; i < n; i++) a.mimic(1 / 30, F, on); }; a.spawn(F, V(), 0); run(240, true);
      for (const p of a.parts) { const e = p.engine; if (!e) continue; const hot = e.type === 'rocket' || e.ab > 0, near = (x, k) => x > k * 0.85 && x < k * 1.15; if (hot) lit++; if (hot ? !near(e.flame, 0.75) || !near(e.core, 0.9) || !near(e.flare, 1) : e.flame || e.core || e.flare) w ||= `${d.name}, ${p.name}: ${e.flame} ${e.core} ${e.flare}`; }
      run(60, false); for (const p of a.parts) if (p.engine && !(p.engine.flame < 0.02)) w ||= `${d.name}, ${p.name}: still ${p.engine.flame} two seconds after`; }
    add('lit, and out again', w || (lit ? '' : 'none lit'), `${lit} engines`); return out;
  }
  const R = rng(c.seed || 7), L = c.seed ? Array.from({ length: 60 }, () => heap(R, 1 + Math.floor(R() * 14))) : [presets.find((p) => p.name === c.id)], bad = ['', '', '', ''], kinds = {};
  if (c.seed) { // (with a part in it the game no longer has: as if it weren't there, those after it still on their own parents)
    let w = ''; L.slice(0, 20).forEach((d, i) => { const e = structuredClone(d); for (const p of e.parts) if (p.parent >= 1) p.parent++; e.parts.splice(1, 0, { ...structuredClone(d.parts[0]), id: 'a_part_long_gone', parent: 0 }); const [a, b] = [d, e].map((q) => new Aircraft(q, REALISM.pilot)); if (a._f.length !== b._f.length || a._f.some((v, k) => !Object.is(v, b._f[k]))) w ||= `design ${i}`; });
    add('a part the game no longer has is left out', w);
  }
  L.forEach((d, i) => ['arcade', 'pilot', 'sim'].forEach((mode, m) => {
    if (c.seed && m !== i % 3) return; const D = () => JSON.parse(JSON.stringify(d)), a = new old.Aircraft(D(), old.REALISM[mode]), b = new Aircraft(D(), REALISM[mode]), say = (k, w) => { if (w) bad[k] ||= `${c.seed ? `design ${i}, ` : ''}${mode}: ${w}`; }; for (const k of WHAT) if (a[k]) kinds[k] = (kinds[k] || 0) + 1;
    say(0, apart(a, b, mode)); say(1, life(a, b, R)); say(2, theirs(a, b, R)); const to = ['arcade', 'pilot', 'sim'][(m + 1) % 3]; b.R = REALISM[to]; for (const [k, x] of Object.entries(old.REALISM[to])) if (typeof x === 'number' && b._f[field(b, 'head', k)] !== x) say(3, `${k} after changing to ${to}`);
  }));
  add('made the same', bad[0], JSON.stringify(kinds)); add('set down, stood, broken and mended the same', bad[1]); add('another player\'s moves the same', bad[2]); add('its mode changed', bad[3]); return out;
}
