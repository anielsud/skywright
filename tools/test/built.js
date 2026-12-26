// What C++ built into a World (kern/placeBuilt.h), read whole, for the suites: the game's own page asks for less of it.
import * as THREE from 'three';

const f64 = (E, p, n) => Array.from(new Float64Array(E.memory.buffer, p >>> 0, n)), u32 = (E, p, n) => Array.from(new Uint32Array(E.memory.buffer, p >>> 0, n)), V = (x, y, z) => new THREE.Vector3(x, y, z);
// a site's (kern/sitesBuild.h Site) runs of numbers and of collision triangles
export const site = (E, p) => { const [a, n, c, m] = u32(E, p, 4); return { nums: f64(E, a, n), coll: f64(E, c, m) }; };
// the airport: { at: the list of where all of it lies, segs: the fence's stretches [ax, az, bx, bz], solids: { x, z, hx, hz }, road: the landside road's points [x, z], nSigns }
export function airportOf(W) { const { E } = W.building, at = E.btAir() >>> 0, o = u32(E, at, 49), rows = (q, w) => { const v = f64(E, o[q], o[q + 1]); return Array.from({ length: v.length / w }, (_, k) => v.slice(k * w, k * w + w)); };
  return { at, o, fenceSegs: rows(40, 4), solids: rows(42, 4).map(([x, z, hx, hz]) => ({ x, z, hx, hz })), roadPts: rows(44, 2), nSigns: o[47], gate: W.gate }; }
// the launch complex: what is solid on it, its lowest and highest ground; the trench's half width and the tower, as the stand there now has them
export function padOf(W) { const { E } = W.building, P = W.pad, n = site(E, P.site).nums, [w, lx, lz, hw, top] = P.slab ? site(E, P.slab).nums : []; return { lo: n[5], g0: n[6], solids: Array.from({ length: (n.length - 9) / 5 }, (_, k) => { const [lx, lz, r, y0, y1] = n.slice(9 + k * 5); return { lx, lz, r, y0, y1 }; }), w, tower: P.slab ? { lx, lz, hw, top } : null }; }
// a helipad (helipad.js helipads): local (u along its roof's long axis, w across) <-> world, half its roof's length and width, the stair house's end, how far along the roof it stands, its windsock
export function deckOf(W, q) { const { E } = W.building, k = W.helipads.pads.indexOf(q), [, , , , back, , off, hl, hw, , , , sx, sy, sz] = f64(E, W.helipads.p + k * 168, 15), { x, z } = q.pos; return { back, off, hl, hw, sockAt: V(sx, sy, sz), W: (u, y, w) => V(x + q.ux * u - q.uz * w, y, z + q.uz * u + q.ux * w), local: (px, pz) => { const dx = px - x, dz = pz - z; return [dx * q.ux + dz * q.uz, -dx * q.uz + dz * q.ux]; } }; }
// the marina: its angle, local (x along the shore, z out over the water) <-> world, its moorings { lx, lz, yaw }
export function quayOf(W) { const { E } = W.building, [x, z, , yaw, cs, sn, , , , n, ...m] = f64(E, E.btQuay(), 10 + 3 * f64(E, E.btQuay(), 10)[9]); return { yaw, cs, sn, moorings: Array.from({ length: n }, (_, k) => ({ lx: m[k * 3], lz: m[k * 3 + 1], yaw: m[k * 3 + 2] })), W: (lx, lz, y = 0) => V(x + lx * cs + lz * sn, y, z - lx * sn + lz * cs), L: (px, pz) => { const dx = px - x, dz = pz - z; return [dx * cs - dz * sn, dx * sn + dz * cs]; } }; }
// a park's (parksK.js parkAt) frame <-> world: places and directions
export const parkOf = (S) => ({ W: (p) => V(S.O.x + (p.x * S.cs + p.z * S.sn), S.O.y + p.y, S.O.z + (-p.x * S.sn + p.z * S.cs)), Wd: (d) => V(d.x * S.cs + d.z * S.sn, d.y, -d.x * S.sn + d.z * S.cs), Lp: (p) => { const [x, z] = S.local(p.x, p.z); return V(x, p.y - S.O.y, z); }, Ld: (d) => V(d.x * S.cs - d.z * S.sn, d.y, d.x * S.sn + d.z * S.cs) });
