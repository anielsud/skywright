// Node suite: what the game stands on and runs into (kern/world.h, src/worldK.js), at every place: the ground answers a height and
// an upward normal all over, along roads, decks, tunnels, rivers, the airfield and the launch pad; past the core the outer tiles
// give the World's own heights; rays and points meet the built structures.
import { placed } from './ref/sites/placed.js';
import { parkModel } from '../models/placeModels.mjs';
import { pointsOf } from '../bake/points.mjs';
import * as THREE from 'three';
import { OuterK } from '../../src/fieldK.js';
import { sampleTile } from '../../src/ground.js';
export const nodeSuite = { files: ['tools/bake/points.mjs', 'src/layout/meshPack.js', 'kern/world.h', 'kern/outer.h', 'kern/tile.h', 'src/fieldK.js', 'kern/game.cpp', 'kern/ground.h', 'kern/ground.cpp', 'src/worldK.js', 'src/groundK.js', 'src/world.js', 'src/collide.js', 'src/launchpad.js', 'src/layout/runtime.js', 'tools/test/worldk.js'] };
const PLACES = ['islands', 'lauterbrunnen', 'canyon', 'nyc'];
export function cases() { return PLACES.map((id) => ({ id, world: id, cost: id === 'nyc' ? 6 : 3 })); }

export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs');
  const w = (await worldAt(c.world)).world, half = w.half, out = [], P = [], say = (name, bad, n, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !bad.length && n > 0, why: bad.length ? `${bad.length} of ${n} wrong, first ${bad[0]}` : `${n} right${why}` });
  { const F = pointsOf(w); say('the stored points of the layout\'s chunks are of today\'s mesh code and this ground (tools/bake/points.mjs)', F.key ? F.stale.map(({ e }) => `${e.ix},${e.iz}`) : ['the whole index'], F.n); }
  let s = 2024; const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2654435761) + 12345) >>> 0) / 4294967296), add = (x, z, y) => P.push([x, z, y]);
  for (let k = 0; k < 6000; k++) add((rnd() * 2 - 1) * half * 1.05, (rnd() * 2 - 1) * half * 1.05, undefined);
  for (let k = 0; k < 3000; k++) add(rnd() * 700 - 300, (rnd() * 2 - 1) * 1000, rnd() * 50);
  const near = (x, z, y, m) => add(x + (rnd() - 0.5) * m, z + (rnd() - 0.5) * m, y);
  const step = Math.max(1, Math.floor(w.net.roads.length / 1500)); for (let q = 0; q < w.net.roads.length; q += step) { const rd = w.net.roads[q], i = Math.floor(rnd() * rd.pts.length), p = rd.pts[i]; near(p.x, p.z, p.y + 1, rd.width + 6); }
  let decks = 0; for (const rd of w.net.roads) if (rd.bridge || rd.tube) for (let i = 0; i < rd.pts.length && decks < 6000; i++) if (rd.bridge?.[i] || rd.tube?.[i]) { const p = rd.pts[i]; for (const dy of [1, -4, -12]) { near(p.x, p.z, p.y + dy, rd.width + 3); decks++; } }
  for (const L of w.real?.rivers || []) for (const p of L.slice(0, 300)) near(p.x, p.z, undefined, p.w * 2.4);
  for (const A of (w.net.areas || []).slice(0, 400)) near((A.bb[0] + A.bb[2]) / 2, (A.bb[1] + A.bb[3]) / 2, undefined, A.bb[2] - A.bb[0]);
  if (w.pad) { if (!w.pad.slab) { const { STOCK_FIT } = await import('../../src/launchpad.js'), { makePresets, analyze } = await import('../../src/design.js'), R = makePresets().find((d) => analyze(d).vertical); w.pad.setStand(R, STOCK_FIT); } for (let k = 0; k < 4000; k++) near(w.pad.x, w.pad.z, w.pad.top + rnd() * 12 - 2, 80); }
  /* on the ground under the layout everywhere; and on the layout, in a few of its chunks (meshing every one would take minutes): those about the airfield, the pad and the structures, and some of the rest */
  const L = w.layout, T = L?.size, ofChunk = new Map(); if (L) { for (const p of P) { const k = Math.floor(p[0] / T) + ',' + Math.floor(p[1] / T); if (L.index.has(k)) (ofChunk.get(k) || ofChunk.set(k, []).get(k)).push(p); } }
  const few = [...ofChunk.values()].sort((a, b) => b.length - a.length).slice(0, 14); for (const l of few) { const [x, z] = l[0], x0 = Math.floor(x / T) * T, z0 = Math.floor(z / T) * T; for (let k = 0; k < 500; k++) l.push([x0 + rnd() * T, z0 + rnd() * T, k % 3 ? undefined : rnd() * 60]); }
  const check = (name, P, on) => {
    const was = L?.on; if (L) L.on = on; if (!on) for (const [k, c] of [...(w.kern?.at || [])]) w.kern.out(k, c); /* (chunks another suite stood on, still in: out, as the layout's own drop does) */ const bad = [], kinds = {};
    try {
      for (const [x, z, y] of P) { const a = w.groundAt(x, z, y), top = w.maxGround(x, z); kinds[a.type] = (kinds[a.type] || 0) + 1; if (!(Number.isFinite(a.h) && a.n.y > 0 && Math.abs(a.n.length() - 1) < 1e-3 && Number.isFinite(top) && (y !== undefined || a.type === 'water' || top >= a.h - 0.5))) bad.push(`(${x.toFixed(2)}, ${z.toFixed(2)}, ${y?.toFixed?.(1)}): ${a.type} ${a.h} ${a.n.toArray()}, top ${top}`); }
      say(`groundAt and maxGround, ${name}`, bad, P.length, ` (${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(', ')})`);
    } finally { if (L) L.on = was; }
  };
  check("today's ground", P, false); if (few.length) check(`${few.length} chunks of the layout`, few.flat(), true);
  { // past the core, where the outer tiles are built and where they aren't: the place's own module answers (kern/outer.h Here)
    const T = w.size / 4, K = w.kern, { E: F, p: at } = K.link.here, O = new OuterK(w, 64, 0), tiles = new Map(), cx = half + T * 0.6, cz = T * 0.4; O.look(cx, cz); /* (tiles of its own: the World's are other suites' too) */
    for (let k = 0; k < 40000 && tiles.size < 5; k++) { const s = O.slice(cx, cz); if (!s) break; if (s === 2) { const t = O.tile(); tiles.set(t.i + ',' + t.j, { ...t, x0: t.i * T, z0: t.j * T, st: T / t.segs, H: t.H.slice() }); } }
    let on = 0; const bad = [], n = 4000; try { for (let k = 0; k < n; k++) { const x = half + rnd() * T * 3, z = (rnd() * 2 - 1) * T * 2, t = tiles.get(Math.floor(x / T) + ',' + Math.floor(z / T)); on += t ? 1 : 0;
      [[t ? sampleTile(t, x, z) : w.height(x, z), F.hereOut(at, x, z)], [w.rawHeight(x, z), F.hereRaw(at, x, z)], [w.real.height(x, z), F.hereLand(at, x, z)]].forEach(([a, b], q) => { if (!(a === b)) bad.push(`${['as drawn', 'levelled', 'as surveyed'][q]} (${x}, ${z}): ${a}, now ${b}`); }); }
    } finally { O.free(); F.hereTiles(at, w.tiles.K?.p || 0); }
    let flat = 0; for (let k = 0; k < n; k++) { const x = (rnd() * 2 - 1) * 3000, z = (rnd() * 2 - 1) * 3000, r = w.rawHeight(x, z), s = w.real.height(x, z); flat += r !== s ? 1 : 0; if (!(r === F.hereRaw(at, x, z) && s === F.hereLand(at, x, z))) bad.push(`by the airport (${x}, ${z}): ${r}, ${s}, now ${F.hereRaw(at, x, z)}, ${F.hereLand(at, x, z)}`); }
    if (!(flat > 100)) bad.push(`${flat} of ${n} points by the airport levelled`); if (!(on > 200 && on < n - 200)) bad.push(`${on} of ${n} points on ${tiles.size} built tiles`); say('heights past the core: drawn, levelled, surveyed', bad, n * 5, `, ${on} points on ${tiles.size} built tiles, ${flat} on levelled ground`);
  }
  const surfs = [...(w.stunts?.sites || []).map((s, k) => [k ? 'evel' : `stunt.${w.loc.stunts.theme || 'canyon'}`, s]), ...(w.waterParks ? [[`water.${w.loc.waterPark.theme || 'tropical'}`, w.waterParks.park]] : [])].map(([id, s]) => placed(parkModel(id).coll(), s.O, s.cs, s.sn)); if (surfs.length) {
    const o = new THREE.Vector3(), d = new THREE.Vector3(); let rays = 0, hits = 0, inside = 0; const bad = [];
    for (const m of surfs) for (let k = 0; k < Math.min(m.n, 1500); k++) {
      const q = Math.floor(rnd() * m.n) * 20, R = m.raw, u = rnd(), e = rnd() * (1 - u), at = (j) => R[q + j] * (1 - u - e) + R[q + 3 + j] * u + R[q + 6 + j] * e, x = at(0), y = at(1), z = at(2);
      d.set(rnd() - 0.5, -rnd(), rnd() - 0.5).normalize(); o.set(x, y, z).addScaledVector(d, -rnd() * 3); const a = w.surfRay(o, d, 4); rays++; if (a) { hits++; if (!(a.t >= 0 && a.t <= 4.001 && Number.isFinite(a.n.x + a.n.y + a.n.z))) bad.push(`ray at ${o.toArray()}: ${a.t}`); }
      o.set(x + (rnd() - 0.5) * 0.6, y + (rnd() - 0.7) * 0.8, z + (rnd() - 0.5) * 0.6); if (w.surfPoint(o)) inside++;
    }
    if (hits < rays * 0.8) bad.push(`${rays - hits} rays went through`); if (!inside) bad.push('no point found inside any');
    say(`rays and points meet the ${surfs.length} parks`, bad, rays, ` (${hits} of ${rays} rays hit, ${inside} points inside)`);
  }
  return out;
}
