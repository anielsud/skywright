// Situations a bug needs, made without the app, a page or a picture: a probe (probe.mjs) or a suite takes one and steps it. Setting these up is what takes the time, so when you make a new one, ADD IT HERE.
//   make('Dune Buggy')                      a stock vehicle (the second argument: 'arcade', 'pilot' or 'sim')
//   flat(h), sea(h), slope(g)               where it is, with no map: level ground; water (30 m deep; bedAt: () => y another bottom); ground rising g m a metre to the east. With a map: worldAt(place).env (world.mjs)
//   stand(ac, env)                          put there and settled on its wheels, floats or hull
//   steps(ac, env, T, { controls, each })   T seconds at 60 a second; controls(t, ac): what is held; each(t, ac): looked at after every step (true: stop)
//   wreck(ac, env, how)                     how, of WRECKS: 'wheels off', 'on its roof', 'on its side'; then let lie
//   tunnel(world, place, { T, way, out, each })  the Dune Buggy driven from the open through the place's longest tunnel, a camera behind it (out: from so many m before its far end, and out of it); each({ t, ac, cam, floor, inside })
//   follow(world, path, way, { dt, each })  a vehicle carried along a path of points ([x, y, z], on the floor) at 14 m/s with a camera behind it, no physics: many tunnels in the time of one drive; each({ ac, cam, p, i })
//   takeoff(world, k, back, name)           full power from an end of the world's k-th runway (back: from its far one) till it is 12 m up or a minute has gone: { ac, up: s or 0, run: m used, lost: parts }
//   Eye                                     the flight's camera worked by hand (../eye.js)
import * as THREE from 'three';
import { Aircraft, REALISM } from '../../../src/aircraft.js';
import { makePresets } from '../../../src/design.js';
import { Eye } from '../eye.js';
export { Eye };

const DT = 1 / 60, still = () => new THREE.Vector3(), NONE = { pitch: 0, roll: 0, yaw: 0, throttle: 0, rev: 0, hand: 0 };
const level = (type) => (h = 0) => ({ groundAt: () => ({ h, n: new THREE.Vector3(0, 1, 0), type }), maxGround: () => h, windAt: still, night: false, groundHeightAtSpawn: h, waveAmp: 0 });
export const flat = level('runway'), sea = level('water');
export const slope = (g) => { const l = Math.hypot(1, g), n = new THREE.Vector3(-g / l, 1 / l, 0); return { ...flat(), groundAt: (x) => ({ h: x * g, n, type: 'grass' }), maxGround: () => 1e3 }; };
let stock = null;
export function make(name, mode = 'pilot') { stock ||= makePresets(); const d = stock.find((p) => p.name === name); if (!d) throw new Error(`no ${name}: ${stock.map((p) => p.name).join(', ')}`); return new Aircraft(structuredClone(d), REALISM[mode]); }
export function steps(ac, env, T, { controls = () => NONE, each = () => false } = {}) {
  for (let i = 0, n = Math.round(T / DT); i < n; i++) { ac.setControls({ ...NONE, ...controls(i * DT, ac) }); ac.step(DT, env); ac.events.length = 0; if (each((i + 1) * DT, ac)) break; }
  return ac;
}
export function stand(ac, env, at = still(), heading = 0) { ac.spawn(env, at, heading); ac.brake = 1; return steps(ac, env, 1); }
export const WRECKS = ['wheels off', 'on its roof', 'on its side'];
export function wreck(ac, env, how, at = still()) {
  stand(ac, env, at);
  if (how === 'wheels off') { for (const p of ac.parts.filter((q) => q.gear)) if (p.alive) ac.breakPart(p.i, 'impact'); }
  else { ac.q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), how === 'on its roof' ? Math.PI : Math.PI / 2)); ac.x.y += 1; }
  ac.brake = 1; return steps(ac, env, 4);
}
export async function takeoff(world, k, back, name = 'Kestrel') {
  const { settle, envOf } = await import('./world.mjs'), env = envOf(world), R = world.runways[k], a = (R.turn || 0) * Math.PI / 180 + (back ? Math.PI : 0), l = R.len / 2, at = (v) => [R.x + Math.sin(a) * v, R.z + Math.cos(a) * v], [x, z] = at(l - 60), ac = make(name);
  settle(world, x, z); ac.spawn(env, new THREE.Vector3(x, world.groundAt(x, z).h, z), a); const parts = () => ac.parts.filter((p) => p.alive).length, had = parts(); let up = 0;
  steps(ac, env, 60, { controls: () => ({ throttle: 1, pitch: ac.v.length() > 30 ? 0.35 : 0 }), each: (t) => { if (ac.x.y > world.groundAt(ac.x.x, ac.x.z).h + 12) { up = t; return true; } if (Math.round(t * 60) % 600 === 0) settle(world, ac.x.x, ac.x.z); return false; } });
  const [ex, ez] = at(l); return { ac, up, run: Math.hypot(ac.x.x - ex, ac.x.z - ez), lost: had - parts() };
}
const found = new WeakMap(); // (a World's longest tunnel: 14 s to find in New York)
export async function tunnel(world, place, { T = 25, way = 'chase', speed = 14, out = 0, each = () => false } = {}) {
  const { settle, envOf } = await import('./world.mjs'), { longest } = await import('../roadcheck.js'), env = envOf(world), best = found.get(world) ?? await longest(place, world, settle); found.set(world, best); if (!best) throw new Error(`no tunnel at ${place}`);
  const P = []; for (let k = 0; k + 1 < best.L.length; k++) { const p = best.L[k], q = best.L[k + 1], l = Math.hypot(q[0] - p[0], q[2] - p[2]); for (let s = 0; s < l; s++) P.push({ x: p[0] + (q[0] - p[0]) * s / l, y: p[1] + (q[1] - p[1]) * s / l, z: p[2] + (q[2] - p[2]) * s / l, inside: k >= best.a && k < best.b }); }
  settle(world, P[0].x, P[0].z); const ac = make('Dune Buggy'), cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 6e4), eye = new Eye(cam); eye.set(way);
  let bi = 0; if (out) { let last = P.length - 1; while (last > 0 && !P[last].inside) last--; bi = Math.max(0, last - out); }
  const p0 = P[bi], p3 = P[bi + 3], at = { x: p0.x, z: p0.z }; settle(world, p0.x, p0.z); ac.spawn(env, new THREE.Vector3(p0.x, p0.y + 1, p0.z), Math.atan2(p0.x - p3.x, p0.z - p3.z)); if (out) ac.x.y += p0.y - env.groundAt(p0.x, p0.z).h; // (put down in it, not on the land over it)
  steps(ac, env, T, {
    controls: () => { const t = P[Math.min(P.length - 1, bi + 8)], f = ac.forward, e = Math.atan2(ac.x.x - t.x, ac.x.z - t.z) - Math.atan2(-f.x, -f.z); return { throttle: ac.v.length() < speed ? 0.5 : 0, roll: Math.max(-1, Math.min(1, -Math.atan2(Math.sin(e), Math.cos(e)) * 2)) }; },
    each: (t) => {
      if (Math.hypot(ac.x.x - at.x, ac.x.z - at.z) > 250) { at.x = ac.x.x; at.z = ac.x.z; settle(world, at.x, at.z); }
      let bd = 1e9; for (let i = Math.max(0, bi - 20); i < Math.min(P.length, bi + 40); i++) { const d = (P[i].x - ac.x.x) ** 2 + (P[i].z - ac.x.z) ** 2; if (d < bd) { bd = d; bi = i; } }
      eye.update(DT, ac, world); return each({ t, ac, cam: cam.position, floor: P[bi].y, inside: P[bi].inside }) || bi >= P.length - 8;
    } });
  eye.free(); return { ac, metres: best.m };
}
export function follow(world, path, way, { dt = 1 / 28, name = 'Dune Buggy', each }) {
  const L = [], ac = make(name), cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 6e4), eye = new Eye(cam); eye.set(way); for (let k = 0; k + 1 < path.length; k++) { const p = path[k], q = path[k + 1], l = Math.hypot(q[0] - p[0], q[2] - p[2]); for (let u = 0; u < l; u += 14 * dt) L.push([0, 1, 2].map((e) => p[e] + (q[e] - p[e]) * u / l)); }
  for (let i = 0; i + 4 < L.length; i++) { const p = L[i], q = L[i + 4], l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1; ac.x.set(p[0], p[1] + 0.75, p[2]); ac.v.set((q[0] - p[0]) / l * 14, (q[1] - p[1]) / l * 14, (q[2] - p[2]) / l * 14); ac.q.setFromEuler(new THREE.Euler(Math.atan2(q[1] - p[1], l), Math.atan2(p[0] - q[0], p[2] - q[2]), 0, 'YXZ')); eye.update(dt, ac, world); if (each({ ac, cam: cam.position, p, i })) break; }
  eye.free(); ac.end();
}
