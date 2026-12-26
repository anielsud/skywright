// Finds where a place's water park could go (find.mjs): deep enough open water for its course (src/waterPark.js COURSE).
import * as THREE from 'three';
import { quayOf } from '../test/built.js';
import { WorldK } from '../../src/worldK.js';
import { mulberry32 } from '../../src/noise.js';
import { toLocal } from '../../src/realworld.js';
import { naturalGround, groundGrid, groundNode } from '../../src/layout/rules.js';
import { COURSE as C } from '../models/parks/plan.mjs';

const centre = (w, near) => (near?.lat != null ? toLocal(w.real.meta, near.lat, near.lon) : near || [0, 0]);
const AIRPORT = { x0: -500, x1: 800, z: 1900 };
// cfg: loc.waterPark. Returns { x, z, yaw, depth, ... } or null.
export function findWaterSite(w, cfg) {
  const t0 = performance.now(), R = w.real, rnd = mulberry32(cfg.seed ?? 211), M = w.marina, quay = M && quayOf(w), P = new THREE.Vector3();
  const [cx, cz] = centre(w, cfg.near), rad = cfg.r ?? 2500, lim = w.size / 2 - 300, need = cfg.depth ?? C.depth;
  const why = { edge: 0, airport: 0, land: 0, shallow: 0, bridge: 0, built: 0, marina: 0 };
  const no = (k) => { why[k]++; return -1; };
  // the water at (x, z) and the floor under it, or null on land. With the baked layout (#294) its chunks are the ground
  // the park will sit on, but most aren't meshed yet while the World is built: there, their natural ground away from the
  // roads (the hi grid's points, shore-snapped: layout/rules.js naturalGround) and the water over it as World.groundAt
  // has it; paving (a street, a quay, a city's lot: World.groundAt's 'runway') is land in the layout too
  const nat = w.layout ? naturalGround(w) : null, S = w.layout?.size;
  // (and there water only where the hi grid's four points round it are all under it: the layout draws the grid's cells as
  // triangles, not bilinear, so a cell with land and water corners has its shore elsewhere than natural ground's, up to
  // metres up the bank; a park's corner on such a cell stood on grass, Lauterbrunnen -3,-4 after the shore fix, #358)
  const grid = w.layout ? groundGrid(w) : null, memo = new Map(), node = (i, j) => { const k = i * 1048576 + j; let v = memo.get(k); if (v === undefined) memo.set(k, (v = groundNode(w, grid, i, j))); return v; };
  const allWet = (x, z) => { const i = Math.floor((x - grid.x0) / grid.sp), j = Math.floor((z - grid.z0) / grid.sp), wl = w.waterLevel; return node(i, j) < wl && node(i + 1, j) < wl && node(i, j + 1) < wl && node(i + 1, j + 1) < wl; };
  const water = (x, z) => {
    const g = w.groundAt(x, z), k = Math.floor(x / S) + ',' + Math.floor(z / S);
    if (nat && g.type !== 'runway' && w.layout.index.has(k) && !(w.layout.on && w.layout.active.has(k))) { if (!allWet(x, z)) return null; const f = nat(x, z), wt = w.waterOver(x, z, f); return wt ? { h: wt.h, floor: f } : null; }
    return g.type === 'water' ? { h: g.h, floor: w.heightAt(x, z) } : null;
  };
  // the water depth at (x, z) if it is open water a boat may use, else -1
  const depth = (x, z) => {
    if (Math.abs(x) > lim || Math.abs(z) > lim || (R && R.inHi(x, z) < 200)) return no('edge');
    if (x > AIRPORT.x0 && x < AIRPORT.x1 && Math.abs(z) < AIRPORT.z) return no('airport');
    const g = water(x, z); if (!g) return no('land');
    const d = g.h - g.floor; if (d < 1) return no('shallow');
    if (w.roadSurf?.q(x, z, true)) return no('bridge');
    if (WorldK.of(w).hits.built(P.set(x, g.h + 2, z)) || WorldK.of(w).hits.built(P.set(x, g.h + 6, z))) return no('built'); // (overwater bungalows, piers)
    if (M) { const [lx, lz] = quay.L(x, z); if (Math.hypot(x - M.x, z - M.z) < 380 || (lz > -40 && lz < (w.marinaSite.channel ?? 300) + 120 && Math.abs(lx) < 90)) return no('marina'); }
    return d;
  };
  const hx = (C.x1 - C.x0) / 2, hz = (C.z1 - C.z0) / 2, mx = (C.x1 + C.x0) / 2; // (the footprint's half size and its middle along x)
  let tested = 0;
  const evaluate = (x, z, yaw, step) => {
    tested++;
    const c = Math.cos(yaw), s = Math.sin(yaw), Pt = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    let lo = Infinity, sum = 0, n = 0;
    for (let u = C.x0 - C.margin; u <= C.x1 + C.margin + 1e-6; u += step) for (let v = C.z0 - C.margin; v <= C.z1 + C.margin + 1e-6; v += step) {
      const [px, pz] = Pt(u, v), d = depth(px, pz), inner = u >= C.x0 && u <= C.x1 && v >= C.z0 && v <= C.z1;
      if (d < 0 || (inner && d < need)) return null;
      if (inner) { lo = Math.min(lo, d); sum += Math.min(d, 20); n++; }
    }
    const [ox, oz] = Pt(mx, 0);
    const mean = sum / n; // (cfg.shallow: a lagoon's turquoise shallows look best: as near this depth as there is room)
    return { x, z, yaw, depth: lo, mean, score: (Math.hypot(ox - cx, oz - cz) / rad) * (cfg.distW ?? 3) + (cfg.shallow ? Math.abs(mean - cfg.shallow) * 0.5 : Math.max(0, 5 - mean) * 0.3) };
  };
  // 1. a map of usable water round the centre and how far each cell is from the nearest unusable one (chamfer)
  const g = Math.max(24, rad / 100), N = Math.ceil((2 * rad) / g) + 1, x0 = cx - rad, z0 = cz - rad, D = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = x0 + i * g, z = z0 + j * g; D[j * N + i] = Math.hypot(x - cx, z - cz) <= rad && depth(x, z) >= need ? 1e9 : 0; }
  const dd = g * Math.SQRT2;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; let d = D[k]; if (!d) continue; if (i) d = Math.min(d, D[k - 1] + g); if (j) d = Math.min(d, D[k - N] + g); if (i && j) d = Math.min(d, D[k - N - 1] + dd); if (j && i < N - 1) d = Math.min(d, D[k - N + 1] + dd); D[k] = d; }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { const k = j * N + i; let d = D[k]; if (!d) continue; if (i < N - 1) d = Math.min(d, D[k + 1] + g); if (j < N - 1) d = Math.min(d, D[k + N] + g); if (i < N - 1 && j < N - 1) d = Math.min(d, D[k + N + 1] + dd); if (j < N - 1 && i) d = Math.min(d, D[k + N - 1] + dd); D[k] = d; }
  // 2. the roomy spots (the park's half width and its margin), nearest the hint first; each tried at every heading
  const spots = [], room = (hz + C.margin) * 0.9;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (D[j * N + i] >= room) { const x = x0 + i * g + (rnd() - 0.5) * g * 0.5, z = z0 + j * g + (rnd() - 0.5) * g * 0.5; spots.push([Math.hypot(x - cx, z - cz) - Math.min(D[j * N + i], hx) * 0.5, x, z]); }
  spots.sort((a, b) => a[0] - b[0]);
  // spread out (one in every 80 m), coarse at every heading; the best few checked finely, then refined round the best
  const picked = []; for (const sp of spots) { if (picked.length >= (cfg.tries || 40)) break; if (!picked.some((q) => Math.hypot(q[1] - sp[1], q[2] - sp[2]) < 80)) picked.push(sp); }
  const yaws = cfg.yaw != null ? [cfg.yaw] : Array.from({ length: 12 }, (_, k) => (k * Math.PI) / 12), coarse = []; // (half a turn: the footprint is a rectangle round its middle)
  for (const [, x, z] of picked) for (const yaw of yaws) {
    const c = Math.cos(yaw), s = Math.sin(yaw), q = evaluate(x - mx * c, z + mx * s, yaw, 40); // (the spot is the footprint's middle: the origin is mx behind it)
    if (q) coarse.push(q);
  }
  coarse.sort((a, b) => a.score - b.score);
  let best = null;
  for (const q of coarse.slice(0, 8)) { const f = evaluate(q.x, q.z, q.yaw, 15); if (f && (!best || f.score < best.score)) best = f; }
  if (best) for (let k = 0; k < 30; k++) {
    const x = best.x + (rnd() - 0.5) * 100, z = best.z + (rnd() - 0.5) * 100, yaw = cfg.yaw ?? best.yaw + (rnd() - 0.5) * 0.3;
    const f = evaluate(x, z, yaw, 15); if (f && f.score < best.score) best = f;
  }
  // the course runs either way along the rectangle: towards the hint's side of the water (the start nearer the shore you see from)
  if (best && cfg.yaw == null) { const c = Math.cos(best.yaw), s = Math.sin(best.yaw), [ax, az] = [best.x + C.x0 * c, best.z - C.x0 * s], [bx, bz] = [best.x + C.x1 * c, best.z - C.x1 * s]; if (Math.hypot(bx - cx, bz - cz) < Math.hypot(ax - cx, az - cz)) { const m2x = best.x + mx * c, m2z = best.z - mx * s; best.yaw += Math.PI; best.x = m2x - mx * Math.cos(best.yaw); best.z = m2z + mx * Math.sin(best.yaw); } }
  if (!best) console.warn('[waterpark] site search: candidates failed on', JSON.stringify(why));
  else Object.assign(best, { why, tested, spots: spots.length, ms: Math.round(performance.now() - t0), x: Math.round(best.x * 10) / 10, z: Math.round(best.z * 10) / 10 });
  return best;
}
