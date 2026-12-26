// What src/flightK.js had for a vehicle when the page held it together: a piece of wreckage a step on, all of it whole again, another player's moved
import * as THREE from 'three';
import { ASK, SURF, noWorld } from '../../../../src/worldK.js';
import { into, lent } from '../../../../src/flightK.js';
export * from '../../../../src/flightK.js';
const v3 = (d, o, v) => { d[o] = v.x; d[o + 1] = v.y; d[o + 2] = v.z; }, doubles = (K, p, n) => new Float64Array(K.E.memory.buffer, p, n),
  buffer = (K, key, bytes) => { const B = (K.bufs ||= {}), b = B[key]; if (b && b.n >= bytes) return b.p; if (b) K.E.hfree(b.p); const n = Math.ceil(bytes * 1.3) + 64; return (B[key] = { p: K.E.halloc(n) >>> 0, n }).p; };
// a broken-off piece, one step; hit(p, speed, surface): its hard knocks
export function pieceStep(P, dt, env, hit) {
  const K = into(env, false), n = P.hull.length / 3, p = buffer(K, 'piece', (16 + n * 8) * 8), d = doubles(K, p, 16 + n * 3), q = P.q; v3(d, 0, P.x); v3(d, 3, P.v); v3(d, 6, q); d[9] = q.w; v3(d, 10, P.wW); d[13] = P.mass; d[14] = P.radius; d[15] = P.sleep; d.set(P.hull, 16);
  let m; try { m = K.E.piece(p, p + 128, n, dt, p + 128 + n * 24, n); } finally { ASK.env = null; } const r = doubles(K, p, 16 + n * 8);
  P.x.set(r[0], r[1], r[2]); P.v.set(r[3], r[4], r[5]); q.set(r[6], r[7], r[8], r[9]); P.wW.set(r[10], r[11], r[12]); P.sleep = r[15];
  if (m && hit) for (let k = 0; k < m; k++) { const o = 16 + n * 3 + k * 5; hit(new THREE.Vector3(r[o], r[o + 1], r[o + 2]), r[o + 3], SURF[r[o + 4]]); }
}
export const mend = (ac) => { const K = noWorld(); return lent(ac, K, (d, c) => K.E.mend(d, c)); };
export const mimic = (ac, dt, env, rocket) => { const K = noWorld(); lent(ac, K, (d, c) => K.E.vsOther(0, 0, d, c, dt, rocket ? 1 : 0, env.groundHeightAtSpawn || 0, 0)); };
