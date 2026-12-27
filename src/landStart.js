// Where cars and bikes start (the flight setup's land choices, World.landStart): 'park' at the stunt park's start arch, 'evel' at the canyon jump's run-up (stuntPark.js), 'runway' on the runway
// (main.js), and 'road': on a street among the buildings, near the place's hint (loc.roadStart: a named place from the map data, or a lat/lon): a Manhattan avenue, the village street of
// Wilderswil, Bora Bora's ring road at Vaitape, the main road through Tusayan. Found in C++ (kern/roadStart.h); the place's roads lie in the same module: read where they are.
import * as THREE from 'three';
import { WorldK } from './worldK.js';
import { putIn } from './kernMod.js';

// look (a start in the new roads' squares only): asked again as their lanes come in (the hand-over from the loading screen: main.js reseat); true: found, pos and heading are the lane's
export function roadStart(w) {
  const { E } = WorldK.of(w); if (w.aside) { const p = E.plRoadStart() >>> 0; return p ? found(w, [...new Float64Array(E.memory.buffer, p, 6), 1]) : null; } /* (found when its old roads were let go of: kern/roadside.h) */
  const R = w.real.roads(), [hx, hz] = w.real.roadHint();
  const L = [R.x, R.z, R.y, R.start, R.count, R.cls, R.width, R.flags].map((A) => A.byteOffset), cut = (w.stuntPlan?.cut || []).flatMap((c) => [c.x, c.z, c.c, c.s, c.hx, c.hz]), D = putIn(E, Float64Array.from([hx, hz, w.size / 2 - 400, w.waterLevel, 0, 0, 0, 0, 0, 0, 0, ...cut]));
  const p = putIn(E, Uint32Array.from(L)), n = putIn(E, Int32Array.of(R.ways, w.loc.roadStart?.maxClass ?? 3, cut.length / 6)), ok = E.rsFind(p, D, n, D + 88, D + 32), o = [...new Float64Array(E.memory.buffer, D + 32, 7)]; for (const q of [D, p, n]) E.hfree(q);
  return ok ? found(w, o) : null;
}
function found(w, [x, z, fx, fz, lane, d, squares]) {
  const f = new THREE.Vector3(fx, 0, fz), S = { id: 'road', pos: new THREE.Vector3(x, 0, z), heading: Math.atan2(-fx, -fz), lane, at: (slot) => S.pos.clone().addScaledVector(f, -12 * slot), dist: Math.round(d) }; if (!squares) return S;
  S.found = false; S.look = () => { if (S.found || !w.squares || w.squares.gone) return false; const q = w.squares.startNear(x, z); if (!q) return false; S.found = true; S.pos.set(q.x, 0, q.z); f.set(q.fx, 0, q.fz); S.heading = Math.atan2(-q.fx, -q.fz); return true; }; S.look(); return S;
}
