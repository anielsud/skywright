// What C++ built into a World (kern/placeBuilt.h), read whole, for the suites: the game's own page asks for less of it.
import * as THREE from 'three';
import { CollisionMesh } from '../../src/collide.js';
import { Builder } from '../../src/buildings.js';
import { outOf } from '../../src/kernMod.js';
import { helipadModels, marinaModel } from '../models/placeModels.mjs';

const f64 = (E, p, n) => Array.from(new Float64Array(E.memory.buffer, p >>> 0, n)), u32 = (E, p, n) => Array.from(new Uint32Array(E.memory.buffer, p >>> 0, n)), V = (x, y, z) => new THREE.Vector3(x, y, z);
// a site's (kern/sitesBuild.h Site) runs of numbers and of collision triangles
export const site = (E, p) => { const [a, n, c, m] = u32(E, p, 4); return { nums: f64(E, a, n), coll: f64(E, c, m) }; };
// the airport: { at: the list of where all of it lies, segs: the fence's stretches [ax, az, bx, bz], solids: { x, z, hx, hz }, road: the landside road's points [x, z], nSigns }
export function airportOf(W) { const { E } = W.building, at = E.btAir() >>> 0, o = u32(E, at, 49), rows = (q, w) => { const v = f64(E, o[q], o[q + 1]); return Array.from({ length: v.length / w }, (_, k) => v.slice(k * w, k * w + w)); };
  return { at, o, fenceSegs: rows(40, 4), solids: rows(42, 4).map(([x, z, hx, hz]) => ({ x, z, hx, hz })), roadPts: rows(44, 2), nSigns: o[47], gate: W.gate }; }
// the launch complex: L: a place in the World in its own frame; what is solid on it, its lowest and highest ground; the trench's half width and the tower, as the stand there now has them
export function padOf(W) { const { E } = W.building, P = W.pad, n = site(E, P.site).nums, [w, lx, lz, hw, top] = P.slab ? site(E, P.slab).nums : []; return { lo: n[5], g0: n[6], L: (x, z) => { const dx = x - P.x, dz = z - P.z; return [dx * P.cs - dz * P.sn, dx * P.sn + dz * P.cs]; }, solids: Array.from({ length: (n.length - 9) / 5 }, (_, k) => { const [lx, lz, r, y0, y1] = n.slice(9 + k * 5); return { lx, lz, r, y0, y1 }; }), w, tower: P.slab ? { lx, lz, hw, top } : null }; }
// a helipad (helipad.js helipads): local (u along its roof's long axis, w across) <-> world, half its roof's length and width, the stair house's end, how far along the roof it stands, its windsock
export function deckOf(W, q) { const { E } = W.building, k = W.helipads.pads.indexOf(q), [, , , , back, , off, hl, hw, , , , sx, sy, sz] = f64(E, W.helipads.p + k * 168, 15), { x, z } = q.pos; return { back, off, hl, hw, sockAt: V(sx, sy, sz), W: (u, y, w) => V(x + q.ux * u - q.uz * w, y, z + q.uz * u + q.ux * w), local: (px, pz) => { const dx = px - x, dz = pz - z; return [dx * q.ux + dz * q.uz, -dx * q.uz + dz * q.ux]; } }; }
// the marina: its angle, local (x along the shore, z out over the water) <-> world, its moorings { lx, lz, yaw }
export function quayOf(W) { const { E } = W.building, [x, z, , yaw, cs, sn, , , , n, ...m] = f64(E, E.btQuay(), 10 + 3 * f64(E, E.btQuay(), 10)[9]); return { yaw, cs, sn, moorings: Array.from({ length: n }, (_, k) => ({ lx: m[k * 3], lz: m[k * 3 + 1], yaw: m[k * 3 + 2] })), W: (lx, lz, y = 0) => V(x + lx * cs + lz * sn, y, z - lx * sn + lz * cs), L: (px, pz) => { const dx = px - x, dz = pz - z; return [dx * cs - dz * sn, dx * sn + dz * cs]; } }; }
// a park's (parksK.js parkAt) frame <-> world: places and directions
export const parkOf = (S) => ({ W: (p) => V(S.O.x + (p.x * S.cs + p.z * S.sn), S.O.y + p.y, S.O.z + (-p.x * S.sn + p.z * S.cs)), Wd: (d) => V(d.x * S.cs + d.z * S.sn, d.y, -d.x * S.sn + d.z * S.cs), Lp: (p) => { const [x, z] = S.local(p.x, p.z); return V(x, p.y - S.O.y, z); }, Ld: (d) => V(d.x * S.cs - d.z * S.sn, d.y, d.x * S.sn + d.z * S.cs) });
// a stored model's triangles (a: raw's 20 numbers each, in the model's own frame), standing at O, turned about y (c, s: its cosine and sine)
export function placed(a, O, c, s) {
  const m = new CollisionMesh(), r = (m.raw = Float64Array.from(a)); m.n = a.length / 20;
  for (let i = 0; i < r.length; i += 20) {
    for (let k = i; k < i + 9; k += 3) { const x = r[k], z = r[k + 2]; r[k] = O.x + (x * c + z * s); r[k + 1] += O.y; r[k + 2] = O.z + (-x * s + z * c); }
    for (let k = i + 11; k < i + 20; k += 3) { const x = r[k], z = r[k + 2]; r[k] = x * c + z * s; r[k + 2] = -x * s + z * c; }
  }
  return m;
}
// The places built into the World as the page made and dressed them before the C++ did (kern/sited.h; launchpad.js, marina.js, stuntKit.js, stuntPark.js, waterPark.js, evelJump.js, realLandmarks.js, realBuildings.js and
const listed = ({ E, p }) => { E.areset(); const o = E.aalloc(68) >>> 0; E.siteLists(p, o); return new Uint32Array(E.memory.buffer, o, 17).slice(); };
const geo = (L) => { const g = new THREE.BufferGeometry(); for (const [k, a, n] of L) g.setAttribute(k, new THREE.BufferAttribute(a, n)); return g; };
// a site's walls as a Builder's geometry, its lamps' points
export function shellOf(site) {
  const { E } = site, m = E.memory.buffer, [pos, nor, uv, col, atl, idx, n, ni, lp, lc, nl] = listed(site), B = new Builder(); if (!n) return { geometry: B.toGeometry(), lamps: null };
  B.n = n; B.ni = ni; B.pos = new Float32Array(m, pos, n * 3); B.nor = new Int8Array(m, nor, n * 3); B.uv = new Float32Array(m, uv, n * 2); B.col = new Uint8Array(m, col, n * 3); B.atl = new Uint8Array(m, atl, n * 4); B.idx = new Uint32Array(m, idx, ni);
  return { geometry: B.toGeometry(), lamps: nl ? geo([['position', outOf(E, Float32Array, lp, nl * 3), 3], ['color', outOf(E, Float32Array, lc, nl * 3), 3]]) : null };
}
// the stunt park's lot
export function lotOf(site) {
  const { E } = site, L = listed(site), n = L[15], N = new Float32Array(n * 3); for (let i = 1; i < N.length; i += 3) N[i] = 1;
  const g = geo([['position', outOf(E, Float32Array, L[11], n * 3), 3], ['normal', N, 3], ['color', outOf(E, Float32Array, L[12], n * 3), 3], ['uv', outOf(E, Float32Array, L[13], n * 2), 2]]); g.setIndex(Array.from(outOf(E, Uint32Array, L[14], L[16]))); return g;
}
const tiled = (name) => { const t = picture(name, { srgb: true, anisotropy: 8 }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
// what is solid of a helipad (on its roof) and of the marina, as their models have it: boxes in their own frames
export const deckSolids = (q) => helipadModels().pads[q.name].solids.map((s) => ({ ...s, y0: s.y0 + q.roofY, y1: s.y1 + q.roofY }));
export const quaySolids = (W) => { const T = marinaModel(W.loc.marina.river ? 'landing' : 'harbour'), M = W.marina, base = site(W.building.E, M.p).nums[0], up = (s, y) => ({ ...s, y0: s.y0 + y, y1: s.y1 + y }); return [...T.solids.map((s) => up(s, M.wl)), up(T.house.solid, base)]; };
