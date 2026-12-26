// Node suite: the boats, the helicopter, the plane in the circuit and a city's traffic lights in C++ (kern/movers.h, src/moversK.js) against the
// JavaScript they were ported from (tools/test/ref/movers.js): in the same places, turned the same way, frame by frame; the same poles, arms, heads
// and lamps as the camera goes about, lit the same.
import * as THREE from 'three';
import { Stage } from '../../src/place.js';
import { Traffic } from '../../src/traffic.js';
import { HELI, PLANE } from '../../src/moversK.js';
import { boatsDrawn, rigAll, rigged, signalsDrawn, recordsOf } from './ref/airlayers/drawn.js';
import { MoversRef, SignalsRef } from './ref/movers.js';
export const nodeSuite = { files: ['kern/movers.h', 'kern/traffic.h', 'kern/game.cpp', 'src/moversK.js', 'src/traffic.js', 'src/signals.js', 'tools/test/ref/movers.js', 'tools/test/ref/airlayers/drawn.js', 'tools/test/moversk.js'], headless: true };
export const cases = () => ['nyc', 'islands', 'canyon'].map((id) => ({ id, world: id, cost: id === 'nyc' ? 6 : 3 }));

export async function runCase(c, { presets }) {
  const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt(c.world), out = [], asks = {}, add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) }); W.reset();
  // what traffic.js puts in, noted for the reference (its ground is today's grids: src/worldK.js todayAt)
  const M = (await import('../../src/moversK.js')).MoversK.prototype, was = {}, R = new MoversRef({ waterLevel: W.waterLevel, heightAt: (x, z) => W.sampleToday(x, z), sampleGrid: (x, z) => W.sampleToday(x, z) }), note = (k, f) => { was[k] = M[k]; M[k] = function (...a) { f(...a); return was[k].apply(this, a); }; };
  note('boat', (...a) => R.boat(...a)); note('heli', (a, b) => { R.heli = { a: a.clone(), b: b.clone(), t: 0, g: new THREE.Object3D(), rotor: new THREE.Object3D(), tail: new THREE.Object3D() }; });
  note('circuit', (curve) => { const C = new THREE.CatmullRomCurve3(curve.points.map((p) => p.clone()), true); C.arcLengthDivisions = 2000; R.pattern = { obj: new THREE.Object3D(), curve: C, t: 0, speed: 52, len: C.getLength() }; });
  let T; try { T = new Traffic(new Stage(), W, presets); } finally { Object.assign(M, was); }
  const K = T.movers, clock = performance.now, cam = new THREE.Vector3(0, 60, 0), m = new THREE.Matrix4(), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), worst = { boat: 0, turn: 0, heli: 0, plane: 0, lean: 0, bank: 0, spin: 0 }, camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1e5);
  const obj = new THREE.Object3D(), rotor = new THREE.Object3D(), rotorAt = new THREE.Vector3(0, 1.7, 0); rotor.position.copy(rotorAt); obj.add(rotor); obj.updateMatrixWorld(true); /* (what stands for a rig: its body, its rotor) */
  if (T.heli) rigged(K, HELI, [{ o: obj, when: 3 }, { o: rotor, when: 1 }], [{ o: rotor, axis: 1 }], 800); if (T.pattern) rigged(K, PLANE, [{ o: obj, when: 3 }], [], 800);
  let puffs = 0, table = 0, forms = new Set(), wet = 0;
  try {
    for (let f = 0; f < 9000; f++) {
      const dt = 1 / 30; R.now = f * 33.3; performance.now = () => R.now; if (f % 600 === 0) { const b = R.boats[(f / 600) % 8]; if (b) cam.copy(b.position).add(v.set(60, 30, 0)); else cam.set((f / 600 - 7) * 800, 300, 500); } if (R.heli && (f / 300 | 0) % 4 === 3) camera.position.copy(R.heli.g.position).y += 40; else camera.position.copy(cam); camera.updateMatrixWorld();
      const p = K.step(dt, cam); if (p) puffs += p.length / 4; R.updateBoats(dt, null, cam); if (R.heli) R.updateHeli(dt); if (R.pattern) R.updatePattern(dt);
      if (f % 7) continue; const B = boatsDrawn(K, cam, asks); if (B.moved) table++;
      R.boats.forEach((b, i) => { b.updateMatrix(); m.fromArray(B.T, i * 16); worst.boat = Math.max(worst.boat, v.setFromMatrixPosition(m).distanceTo(b.position)); for (let k = 0; k < 12; k++) if (k % 4 < 3) worst.turn = Math.max(worst.turn, Math.abs(B.T[i * 16 + k] - b.matrix.elements[k])); if (W.sampleToday(v.x, v.z) > -2.5) wet++; });
      if (B.I[1]) { let k = 0; R.boats.forEach((_, i) => { if (i % 3) return; for (let r = 0; r < 3; r++) for (let j = 0; j < 4; j++) worst.turn = Math.max(worst.turn, Math.abs(B.R[k * 16 + r * 4 + j] - B.T[i * 16 + j * 4 + r])); k++; }); }
      if (R.heli) { const D = rigAll(K, HELI, camera); forms.add(D.far); m.fromArray(D.M, 0).decompose(v, q, s); worst.heli = Math.max(worst.heli, v.distanceTo(R.heli.g.position)); worst.lean = Math.max(worst.lean, 1 - Math.abs(q.dot(R.heli.g.quaternion))); if (K.land !== R.heli.land) worst.heli = 99;
        if (!D.far) { const o = new THREE.Matrix4().compose(rotorAt, new THREE.Quaternion().setFromEuler(R.heli.rotor.rotation), new THREE.Vector3(1, 1, 1)).premultiply(m.compose(R.heli.g.position, R.heli.g.quaternion, new THREE.Vector3(1, 1, 1))); for (let k = 0; k < 12; k++) worst.spin = Math.max(worst.spin, Math.abs(D.M[16 + k] - o.elements[k])); } }
      if (R.pattern) { m.fromArray(rigAll(K, PLANE, camera).M, 0).decompose(v, q, s); worst.plane = Math.max(worst.plane, v.distanceTo(R.pattern.obj.position)); worst.bank = Math.max(worst.bank, 1 - Math.abs(q.dot(R.pattern.obj.quaternion))); }
    }
  } finally { performance.now = clock; }
  if (R.boats.length) add('the boats go where they went, their sails with them', worst.boat < 0.02 && worst.turn < 1e-3 && puffs > 50 && table > 100 && !wet, `${R.boats.length} boats, ${worst.boat.toFixed(4)} m, turned ${worst.turn.toExponential(1)}, ${puffs} puffs of wake, ${wet} aground`);
  if (R.heli) add('the helicopter flies its round, its rotor turning on it', worst.heli < 0.01 && worst.spin < 0.05 && worst.lean < 1e-6 && forms.size === 2, `${worst.heli.toFixed(4)} m, rotor ${worst.spin.toExponential(1)}, forms ${[...forms]}`);
  if (R.pattern) add('the plane flies its circuit', worst.plane < 0.1 && worst.bank < 1e-4, `${worst.plane.toFixed(4)} m, turned ${worst.bank.toExponential(1)}`);
  { const S = T.vehicles.signals; if (S.n) { // (the lights, as the camera goes about: the poles where the JavaScript had them, on the layout as it is in then)
      const { RoadLanes } = await import('./ref/setting/roadLanes.js'), { Signals: Was } = await import('./ref/setting/signals.js'), O = new Was(new RoadLanes(W.net), { city: true, layout: W.layout }), E = S.E, show = (at, t) => T.vehicles.K.call(() => E.sgShow(S.p, at.x, at.z, t, 0)), relay = (b) => T.vehicles.K.laid(b, S.p);
      const X = new SignalsRef(O.nodes, (n) => O.pole(n)), bad = [], names = ['poles', 'arms', 'heads', 'lamps']; let n = 0, lit = 0, near = 0; const list = [...O.nodes.values()], at = new THREE.Vector3();
      for (let f = 0; f < 600 && !bad.length; f++) { if (f % 60 === 0) { const a = list[(f * 37) % list.length]; at.set(a.x, 0, a.z); if (f === 300) relay({ x0: a.x - 100, x1: a.x + 100, z0: a.z - 100, z1: a.z + 100 }); } at.x += 0.9; const t = f / 4; show(at, t); X.update(at, t);
        const I = signalsDrawn(S); names.forEach((k, w) => { const o = X[k], P = recordsOf(E, I, w); if (I[w * 9 + 1] !== o.count) { bad.push(`${k}: ${o.count}, now ${I[w * 9 + 1]}`); return; } near = Math.max(near, X.near.length);
          for (let i = 0; i < o.count; i++) { const e = o.instanceMatrix.array, C = o.instanceColor?.array; n++; for (let r = 0; r < 3; r++) for (let j = 0; j < 4; j++) if (Math.abs(P[i * 16 + r * 4 + j] - e[i * 16 + j * 4 + r]) > 2e-3) bad.push(`${k} ${i} at ${f}: number ${r * 4 + j}, ${e[i * 16 + j * 4 + r]}, now ${P[i * 16 + r * 4 + j]}`); if (C) for (let j = 0; j < 3; j++) { if (Math.abs(P[i * 16 + 12 + j] - C[i * 3 + j]) > 1e-5) bad.push(`lamp ${i} at ${f}: ${C[i * 3 + j]}, now ${P[i * 16 + 12 + j]}`); if (C[i * 3 + j] > 1) lit++; } } }); }
      add('the same lights at the same crossroads, lit the same', !bad.length && n > 1000 && lit > 100, bad[0] || `${list.length} crossroads, ${near} near at most, ${n} pieces looked at`); } }
  T.dispose(); return out;
}
