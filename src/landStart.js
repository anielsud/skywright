// Where cars and bikes start (the flight setup's land choices, World.landStart): 'park' at the stunt park's start arch, 'evel' at the canyon jump's run-up (stuntPark.js), 'runway' on the runway
// (main.js), and 'road': on a street among the buildings, near the place's hint (loc.roadStart: a named place from the map data, or a lat/lon): a Manhattan avenue, the village street of
// Wilderswil, Bora Bora's ring road at Vaitape, the main road through Tusayan. Stored with what the place's old roads left (kern/roadside.h start).
import * as THREE from 'three';
import { WorldK } from './worldK.js';

// look (a start in the new roads' squares only): asked again as their lanes come in (the hand-over from the loading screen: main.js reseat); true: found, pos and heading are the lane's
export function roadStart(w) {
  const { E } = WorldK.of(w), p = E.plRoadStart() >>> 0; return p ? found(w, [...new Float64Array(E.memory.buffer, p, 6)]) : null;
}
function found(w, [x, z, fx, fz, lane, d]) {
  const f = new THREE.Vector3(fx, 0, fz), S = { id: 'road', pos: new THREE.Vector3(x, 0, z), heading: Math.atan2(-fx, -fz), lane, at: (slot) => S.pos.clone().addScaledVector(f, -12 * slot), dist: Math.round(d) };
  S.found = false; S.look = () => { if (S.found || !w.squares || w.squares.gone) return false; const q = w.squares.startNear(x, z); if (!q) return false; S.found = true; S.pos.set(q.x, 0, q.z); f.set(q.fx, 0, q.fz); S.heading = Math.atan2(-q.fx, -q.fz); return true; }; S.look(); return S;
}
