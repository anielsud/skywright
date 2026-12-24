// src/airK.js's part in the old layers (looks: an instance's parameters, each from a cell of the frame's air or the instance's own numbers), its numbers from the
// JavaScript in ../air.js: nothing of it asks the C++.
import * as R from '../air.js';
let bag = {}, up = 0, sea = 0;
const same = (a, b) => !!a && a.length === b.length && a.every((x, i) => x === b[i]), arr = (v) => (typeof v === 'number' ? [v] : Array.from(v));
export function frameOf(flight, scene, camera) {
  const W = flight.world, B = {}, P = (_, k, t, v) => { B[k] = arr(v); }; R.setLiteFog(scene.fog.color, camera.position.y); up = W.sky.u.space.value > 0.001 ? 1 : 0;
  R.frame(P, 0, W.sky.u); B.skyLSF = B.fogLSF; R.space(P, 0); B.clip = R.clipFromDir(camera); const m = R.melt(camera, up); if (m) { up = 2; B.melt = m.melt; B.meltClip = m.clipFromDir; B.meltScale = m.scale; }
  R.setLiteFogParams({ setParam: P }, 0, scene); B.sea = [R.seaClock()]; bag = B; return up;
}
class Air {
  step(flight, scene, camera) { return frameOf(flight, scene, camera); }
  look(g, mi, list, own = 0) { return { g, mi, list, own: new Float32Array(own), last: [] }; }
  own(l) { return l.own; }
  begin() {} end() {} free() {}
  add(l) { l.list.forEach(([name, type, from = name], i) => { const n = { float: 1, float2: 2, float3: 3, float4: 4, mat3: 9, mat4: 16 }[type], v = typeof from === 'number' ? Array.from(l.own.subarray(from, from + n)) : bag[from]; if (!v) throw new Error('ref air: no ' + from); if (!same(l.last[i], v)) { l.last[i] = v; l.g.setParam(l.mi, name, type, v); } }); }
}
const one = new Air();
export const air = () => one;
