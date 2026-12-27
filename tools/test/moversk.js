// Node suite: the boats, the helicopter, the plane in the circuit and a city's traffic lights (kern/movers.h, src/moversK.js): a few minutes of them, the camera going about: the boats on the water and
// leaving a wake, the helicopter and the plane flying over the ground, poles put up at the crossroads and their lamps lit and changing.
import * as THREE from 'three';
import { Stage } from '../../src/place.js';
import { Traffic } from '../../src/traffic.js';
import { HELI, PLANE } from '../../src/moversK.js';
import { goesAbout } from './ref/abroad.js';
import { boatsDrawn, rigAll, rigged, signalsDrawn, recordsOf } from './records.js';
export const nodeSuite = { files: ['kern/movers.h', 'kern/abroad.h', 'kern/traffic.h', 'kern/game.cpp', 'src/moversK.js', 'src/traffic.js', 'src/signals.js', 'tools/test/records.js', 'tools/test/ref/abroad.js', 'tools/test/moversk.js'], headless: true };
export const cases = () => ['nyc', 'islands', 'canyon'].map((id) => ({ id, world: id, cost: id === 'nyc' ? 3 : 2 }));

export async function runCase(c, { presets }) {
  const { worldAt } = await import('./node/world.mjs'), { world: W } = await worldAt(c.world), out = [], asks = {}, add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) }); W.reset();
  const T = new Traffic(new Stage(), W, presets), K = T.movers, cam = new THREE.Vector3(0, 60, 0), v = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), m = new THREE.Matrix4(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 1e5);
  { // (where each starts, and the circuit: as the JavaScript that was had them)
    const old = goesAbout(W), S = T.vehicles.K, E = K.E, rows = (p, n, w) => { const d = new Float64Array(E.memory.buffer, p >>> 0, n * w); return Array.from({ length: n }, (_, i) => [...d.subarray(i * w, i * w + w)]); }, now = { flocks: rows(S.at[4], 7, 8), birds: rows(S.at[3], 140, 8), boats: rows(E.mvAt(K.p, 1), K.nB, 12), lap: rows(E.mvAt(K.p, 6), 1024, 7) };
    for (const k of Object.keys(old)) { let far = 0, on = ''; old[k].forEach((o, i) => o.forEach((v, j) => { const d = Math.abs(v - (now[k][i]?.[j] ?? NaN)); if (!(d <= far)) { far = d === d ? d : Infinity; on = `${i}.${j}: ${v}, now ${now[k][i]?.[j]}`; } })); add(`the ${k} start as they did`, now[k].length === old[k].length && far < 1e-7, `${old[k].length}, ${now[k].length} now; ${far} at the most ${on}`); }
  }
  const obj = new THREE.Object3D(), rotor = new THREE.Object3D(); rotor.position.set(0, 1.7, 0); obj.add(rotor); obj.updateMatrixWorld(true); /* (what stands for a rig: its body, its rotor) */
  if (T.heli) rigged(K, HELI, [{ o: obj, when: 3 }, { o: rotor, when: 1 }], [{ o: rotor, axis: 1 }], 800); if (T.pattern) rigged(K, PLANE, [{ o: obj, when: 3 }], [], 800);
  let puffs = 0, wet = 0, nan = 0, under = 0, boats = 0, first = null, sailed = 0; const rigs = { heli: { at: [], on: !!T.heli, k: HELI }, plane: { at: [], on: !!T.pattern, k: PLANE } };
  for (let f = 0; f < 3600; f++) {
    const p = K.step(1 / 30, cam); if (p) puffs += p.length / 4; if (f % 30) continue; camera.position.copy(cam); camera.updateMatrixWorld();
    const B = boatsDrawn(K, cam, asks); boats = K.nB; if (!first) first = B.T.slice(); for (let i = 0; i < K.nB; i++) { v.fromArray(B.T, i * 16 + 12); if (![v.x, v.y, v.z].every(Number.isFinite)) nan++; else if (W.sampleToday(v.x, v.z) > -2.5) wet++; sailed = Math.max(sailed, Math.hypot(B.T[i * 16 + 12] - first[i * 16 + 12], B.T[i * 16 + 14] - first[i * 16 + 14])); }
    for (const R of Object.values(rigs)) if (R.on) { m.fromArray(rigAll(K, R.k, camera).M, 0).decompose(v, q, s); if (![v.x, v.y, v.z, q.x, q.w].every(Number.isFinite)) nan++; else if (v.y < W.heightAt(v.x, v.z) - 1) under++; R.at.push(v.clone()); }
    if (f % 600 === 0 && K.nB) { v.fromArray(B.T, ((f / 600) % K.nB) * 16 + 12); cam.set(v.x + 60, v.y + 30, v.z); }
  }
  add('nothing anywhere but somewhere', !nan && !under, `${nan} not numbers, ${under} under the ground`);
  if (boats) add('the boats sail, on water, leaving a wake', sailed > 20 && !wet && puffs > 50, `${boats} boats, ${sailed.toFixed()} m, ${puffs} puffs, ${wet} aground`);
  for (const [name, R] of Object.entries(rigs)) if (R.on) { const moved = Math.max(...R.at.map((p) => p.distanceTo(R.at[0]))), step = Math.max(...R.at.slice(1).map((p, i) => p.distanceTo(R.at[i]))); add(`the ${name === 'heli' ? 'helicopter flies its round' : 'plane flies its circuit'}`, moved > 100 && step < 90, `${moved.toFixed()} m from its start, ${step.toFixed()} m a second at most`); }
  const S = T.vehicles.signals; if (S.n) { // (the lights: under the camera as it goes about, red and green by turns)
    const E = S.E, at = new THREE.Vector3(), show = (t) => T.vehicles.K.call(() => E.sgShow(S.p, at.x, at.z, t, 0)); let poles = 0, lit = 0, changed = 0, was = '';
    for (let f = 0; f < 240; f++) { if (f % 80 === 0) at.set((f / 80 - 1) * 150, 0, (f / 80 - 1) * 100); show(f / 4); const I = signalsDrawn(S), P = recordsOf(E, I, 3); poles = Math.max(poles, I[1]); let now = ''; for (let i = 0; i < I[3 * 9 + 1]; i++) for (let j = 0; j < 3; j++) { const x = P[i * 16 + 12 + j]; if (!Number.isFinite(x)) now = 'bad'; if (x > 1) { lit++; now += `${i}.${j};`; } } if (was && now !== was) changed++; was = now; }
    add('poles at the crossroads, their lamps lit and changing', poles > 0 && lit > 100 && changed > 0 && !was.startsWith('bad'), `${S.n} crossroads, ${poles} poles, ${lit} lit, ${changed} changes`); }
  T.dispose(); return out;
}
