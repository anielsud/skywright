// Where cars and bikes start (the flight setup's land choices, World.landStart): 'park' at the stunt park's start arch, 'evel' at the canyon jump's run-up (stuntPark.js), 'runway' on the runway
// (main.js), and 'road': on a street among the buildings, near the place's hint (loc.roadStart: a named place from the map data, or a lat/lon): a Manhattan avenue, the village street of
// Wilderswil, Bora Bora's ring road at Vaitape, the main road through Tusayan. Stored with what the place's old roads left (kern/roadside.h start).
// 'track': the race circuit's grid (#1003, kern/raceway.h grid).
import * as THREE from 'three';
import { WorldK } from './worldK.js';

// look (a start in the new roads' squares only): asked again as their lanes come in (the hand-over from the loading screen: main.js reseat); true: found, pos and heading are the lane's
// k: which of the place's streets with something to see (places.h sights), its lane leading at it; none: the place's own
export function roadStart(w, k = null) {
  const s = w.loc.sights?.[k]; if (s) { const [name, x, z, tx, tz] = s, l = Math.hypot(tx - x, tz - z); return found(w, [x, z, (tx - x) / l, (tz - z) / l, 0, 0], [tx, tz], name); }
  const { E } = WorldK.of(w), p = E.plRoadStart() >>> 0; return p ? found(w, [...new Float64Array(E.memory.buffer, p, 6)]) : null;
}
function found(w, [x, z, fx, fz, lane, d], to = null, msg = '') {
  const f = new THREE.Vector3(fx, 0, fz), S = { id: 'road', pos: new THREE.Vector3(x, 0, z), heading: Math.atan2(-fx, -fz), lane, msg, at: (slot) => S.pos.clone().addScaledVector(f, -12 * slot), dist: Math.round(d) };
  S.found = false; S.look = () => { if (S.found || !w.squares || w.squares.gone) return false; const q = w.squares.startNear(x, z, to); if (!q) return false; S.found = true; S.pos.set(q.x, 0, q.z); if (to) S.on = q.y + 0.5; f.set(q.fx, 0, q.fz); S.heading = Math.atan2(-q.fx, -q.fz); return true; }; S.look(); return S;
}
// the race circuit's grid, where the place has one: the first place in front; online, the others behind it
export function trackStart(w) {
  const { E } = WorldK.of(w), at = (k) => { const p = E.rwGrid(k) >>> 0; return p ? new Float64Array(E.memory.buffer, p, 4) : null; }, q = at(0); if (!q) return null; const V = (o) => new THREE.Vector3(o[0], o[1], o[2]);
  return { id: 'track', pos: V(q), heading: q[3], at: (slot) => V(at(slot)) };
}
