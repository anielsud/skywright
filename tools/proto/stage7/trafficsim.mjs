// Stage 7 prototype (area B): what the game's traffic does in the measured set, for trafficchecks.py: every path a car
// can take there (lanes, and the paths across junctions from each lane to each way on) sampled every metre as
// Vehicles.pathPoint draws a car, with the surface under it; and the cars driven there for a while (all of them put on
// the set's lanes, the camera over its middle), where the first car of each queue stands at a junction.
//   node --import ./tools/test/node/setup.mjs tools/proto/stage7/trafficsim.mjs OUTDIR before|after -12,-5 ...
//   -> OUTDIR/sim_<label>.json { set, samples [[x, y, z, hx, hz, surface, kind (0 lane, 1 across a junction), path, measured]],
//      links [gap m between a path's end and the next one's start], stops [[x, z, hx, hz, measured, toLine]], stats }
// before: SKY_MEASURED_LANES = false (today's lanes only).
import { writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { worldAt } from '../../test/node/world.mjs';

const [PD, label, ...CH] = process.argv.slice(2); if (label === 'before') globalThis.SKY_MEASURED_LANES = false;
const { world: w } = await worldAt('nyc'), Lay = w.layout, { Vehicles } = await import('../../../src/vehicles.js');
const V = new Vehicles(new THREE.Scene(), w), G = V.graph; await V.lanesReady;
const xs = CH.map((c) => +c.split(',')[0] * 500), zs = CH.map((c) => +c.split(',')[1] * 500), SET = [Math.min(...xs), Math.min(...zs), Math.max(...xs) + 500, Math.max(...zs) + 500];
const inSet = (q) => q.x > SET[0] && q.x < SET[2] && q.z > SET[1] && q.z < SET[3];
const lanes = G.lanes.filter((L) => !L.gone && (L.measured || (() => { const { rd, a, b } = L.piece; for (let i = a; i <= b; i++) if (inSet(rd.pts[i])) return true; return false; })()));
for (const L of lanes) G.ensure(L);
const p = new THREE.Vector3(), d = new THREE.Vector3(), samples = [], links = [], st = { lanes: lanes.length, measured: lanes.filter((L) => L.measured).length, turns: 0 };
const surf = (x, z, y) => { const D = Lay.deckAt(x, z, y); if (D) return D.h; const h = Lay.heightAt(x, z); return h === h ? h : null; };
const sample = (path, kind, id, m) => { for (let s = 0; s <= path.total; s += 1) { V.pathPoint(path, Math.min(s, path.total - 1e-3), p, d); if (!inSet(p)) continue; const l = Math.hypot(d.x, d.z) || 1, y = p.y - 0.02, h = surf(p.x, p.z, y); samples.push([+p.x.toFixed(2), +y.toFixed(3), +p.z.toFixed(2), +(d.x / l).toFixed(3), +(d.z / l).toFixed(3), h == null ? null : +h.toFixed(3), kind, id, m ? 1 : 0]); } };
let tid = 0;
for (const L of lanes) {
  sample(L, 0, L.i, L.measured);
  const outs = (L.nx || G.out.get(L.to) || []).filter((M) => M !== L.rev);
  for (const M of outs) { const mv = G.move(L, M), T = mv.T, e = L.pts.at(-1);
    if (T) { st.turns++; sample(T, 1, -(++tid), L.measured); links.push(Math.hypot(T.pts[0].x - e.x, T.pts[0].z - e.z), Math.hypot(T.pts.at(-1).x - M.pts[0].x, T.pts.at(-1).z - M.pts[0].z)); }
    else if (inSet(e)) links.push(Math.hypot(M.pts[0].x - e.x, M.pts[0].z - e.z)); }
}
// ---- the cars, all on the set's lanes, the camera over its middle
const cam = new THREE.Vector3((SET[0] + SET[2]) / 2, 300, (SET[1] + SET[3]) / 2), pool = lanes.filter((L) => !L.transient);
const cum = []; let acc = 0; for (const L of pool) { acc += L.total; cum.push(acc); }
const pickIn = () => { const t = V.r() * acc; let i = cum.findIndex((c) => c >= t); return pool[Math.max(0, i)]; };
for (const c of V.cars) if (!c.path.loop) for (let k = 0; k < 6 && !V.place(c, pickIn()); k++);
const stops = []; let seen = 0, still = 0, onSet = 0;
for (let k = 0; k < 120 * 20; k++) {
  V.update(1 / 20, cam);
  if (k > 300 && k % 10 === 0) for (const L of pool) { if (!L.list.length || L.transient) continue; const line = L.stop ?? Math.max(L.total * 0.5, L.total - 10);
    let first = null; for (const c of L.list) if (!first || c.s > first.s) first = c;
    for (const c of L.list) { seen++; if (c.v < 0.5) still++; }
    if (first && first.v < 0.1 && G.deg.get(L.to) >= 3) { const h = V.model(first.type).L * 0.5, to = line - first.s - h; if (to < 15) { V.pathPoint(L, Math.min(first.s + h, L.total - 1e-3), p, d); const l = Math.hypot(d.x, d.z) || 1; if (inSet(p)) stops.push([+p.x.toFixed(2), +p.z.toFixed(2), +(d.x / l).toFixed(3), +(d.z / l).toFixed(3), L.measured ? 1 : 0, +to.toFixed(2), L.stop != null ? 1 : 0]); } } }
  if (k % 100 === 0) onSet += V.cars.filter((c) => !c.path.loop && inSet(c.path.pts[0])).length;
}
Object.assign(st, { samples: samples.length, links: links.length, stopsSeen: stops.length, standingShare: +(still / Math.max(1, seen)).toFixed(3), carsOnSetAvg: +(onSet / 24).toFixed(0), cars: V.cars.length });
writeFileSync(`${PD}/sim_${label}.json`, JSON.stringify({ set: SET, samples, links, stops, stats: st }));
console.log(label, JSON.stringify(st));
process.exit(0);
