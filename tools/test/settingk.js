// Node suite: what a place is set up with as a flight starts, in C++, against the JavaScript it was (tools/test/ref/setting/): the cars (kern/cars.h: every one that drives, its lane, speed and
// paint, those of the new roads, the parked ones), in all four places, at every detail, with and without the new roads' squares; where a flight on a road starts (kern/roadStart.h), from many
// a hint; and the trees and the grass of a scripted flight (kern/flora.h), frame by frame: the same cells in the same order, every plant and tuft, with fixed trees, a city's street trees and the
// squares' own, the ground changed under them; with the workers', the same jobs byte for byte in the same order, and their answers taken in.
import * as THREE from 'three';
import { Stage } from '../../src/place.js';
import { Vehicles } from '../../src/vehicles.js';
import { carsOf } from './ref/setting/cars.js';
import { roadStart as startRef } from './ref/setting/landStart.js';
import { Flora as FloraRef } from './ref/setting/flora.js';
import { cellsBlock, tuftsBlock, cellsRead, tuftsRead, woodsOf as woodsRef } from './ref/setting/woodsK.js';
import { decodeStreetTrees } from './ref/setting/streetTrees.js';
import { Flora } from '../../src/flora.js';
import { woodsOf, placeBlock } from '../../src/woodsK.js';
import { Crowd } from '../../src/crowd.js';
import { roadStart } from '../../src/landStart.js';
import { noWorld, WorldK } from '../../src/worldK.js';
import { groundJobs } from '../../src/pool.js';
import { Runner, GROUND, WOODS, CELLS, TUFTS } from '../../src/jobsK.js';
import { STEP, stepping } from '../../src/stepClock.js';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
export const nodeSuite = { files: ['kern/cars.h', 'kern/flora.h', 'kern/crowd.h', 'src/crowd.js', 'kern/living.h', 'kern/roadStart.h', 'src/flora.js', 'src/woodsK.js', 'src/landStart.js', 'tools/test/ref/setting/flora.js', 'tools/test/ref/setting/woodsK.js', 'tools/test/ref/setting/landStart.js', 'kern/lanes.h', 'src/vehicles.js', 'src/roadLanes.js', 'src/trafficK.js', 'tools/test/ref/setting/cars.js', 'tools/test/settingk.js'], headless: true };
export const cases = () => ['nyc', 'islands', 'canyon', 'lauterbrunnen'].map((world) => ({ id: world, world, cost: world === 'nyc' ? 8 : 3 })).concat({ id: 'new roads', cost: 10 });

const TIERS = [['low', 'low'], ['medium', 'medium'], ['high', 'high'], ['high', 'ultra']], COL = new THREE.Color();
export async function runCase(c) {
  const { worldAt, nodeWorld, squaresAt } = await import('./node/world.mjs'), { world: W } = c.world ? await worldAt(c.world) : await nodeWorld('nyc', 'low', { squares: true }), out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  if (!c.world) { const { pos } = roadStart(W); await squaresAt(W, pos.x, pos.z); } /* (New York on the new ground's squares, as the game has it) */
  for (const [base, tier] of TIERS) {
    const w = Object.create(W, { qBase: { value: base }, qName: { value: tier } }), R = carsOf(w, base, tier, W.squares || null), V = new Vehicles(new Stage(), w); V.disposed = true; const bad = [], say = (s) => { if (bad.length < 3) bad.push(s); };
    const same = (o, q, what) => { COL.set(o.color); if (o.type !== q.type || Math.abs(COL.r - q.r) + Math.abs(COL.g - q.g) + Math.abs(COL.b - q.b) > 1e-9) say(`${what}: ${o.type} ${o.color.toString(16)}, now ${q.type} ${q.r} ${q.g} ${q.b}`); };
    if (R.movers.length !== V.cars.length) say(`${R.movers.length} cars, now ${V.cars.length}`); else R.movers.forEach((o, i) => { const q = V.cars[i]; same(o, q, `car ${i}`); const on = R.on[i]; if (!on) { if (q.path) say(`car ${i} on a lane`); return; }
      const [p, s, v, want] = on, L = q.path; if ((p.loop ? !L.loop : L.i !== p.i) || Math.abs(L.total - p.total) > 1e-6 || Math.abs(q.s - s) + Math.abs(q.v - v) + Math.abs(q.want - want) > 1e-6) say(`car ${i} on ${p.i ?? 'the apron'} of ${p.total} at ${s}, ${v}, ${want}; now ${L.i} of ${L.total} at ${q.s}, ${q.v}, ${q.want}`); });
    const P = V.parked; if (P.length !== R.parked.length) say(`${R.parked.length} parked, now ${P.length}`); else R.parked.forEach((o, i) => { const q = P[i]; same(o, q, `parked ${i}`); if (Math.hypot(o.p.x - q.p.x, o.p.z - q.p.z) > 1e-6 || Math.abs(o.p.y - q.p.y) > 1e-3 || Math.abs(Math.sin(o.yaw) - q.s) + Math.abs(Math.cos(o.yaw) - q.c) > 1e-9) say(`parked ${i} at ${o.p.x}, ${o.p.y}, ${o.p.z}, now ${q.p.x}, ${q.p.y}, ${q.p.z}`); });
    add(`${tier}: the same cars, where they were`, !bad.length && R.on.length > 3, bad.join('; ') || `${R.on.length} on the old roads, ${R.pool?.n || 0} for the new, ${P.length} parked`); V.dispose();
  }
  starts(W, add); for (const q of c.world ? ['low', 'medium', 'high', 'ultra'] : ['low', 'ultra']) flight(W, q, add); workers(W, add); if (!c.world) { crowds(W, add); W.dispose(); }
  return out;
}

// ---- where a flight on a road starts
function starts(W, add) {
  const say = (S) => (S ? [S.id, S.pos.x, S.pos.z, S.heading, S.lane, S.dist, S.found, S.at(0).x, S.at(3).z] : null), bad = [], met = W.real.meta; let n = 0, none = 0;
  const near = [W.loc.roadStart || {}]; for (const [dx, dz] of [[0, 0], [0.01, 0.02], [-0.03, 0.01], [0.05, -0.04], [-0.02, -0.06]]) for (const maxClass of [0, 2, 5]) near.push({ near: { lat: met.lat0 + dx, lon: met.lon0 + dz }, maxClass });
  for (const h of near) { const w = Object.create(W, { loc: { value: { ...W.loc, roadStart: h } } }), a = say(startRef(w)), b = say(roadStart(w)); n++; if (!a) none++; if (!a !== !b || a?.some((v, k) => (typeof v === 'number' ? !(Math.abs(v - b[k]) < 1e-6) : v !== b[k]))) bad.push(`${JSON.stringify(h)}: ${a}, now ${b}`); }
  add('a flight on a road starts where it did', !bad.length && none < n / 2, bad.slice(0, 3).join('; ') || `${n} hints, ${none} with no road`);
}

// ---- the crowd, frame by frame (kern/crowd.h; who they are and how they are drawn: peoplek.js): one more square's people worked out a frame while any in reach has none, who is drawn chosen again
// when one has come and each time the camera is more than 8 m from where it last was
function crowds(W, add) {
  for (const q of ['low', 'ultra']) {
    const w = Object.create(W, { qName: { value: q }, group: { value: new Stage() }, crowd: { value: null, writable: true } }), C = new Crowd(w), bad = [], [x, z] = C.ts, at = new THREE.Vector3(x, W.heightAt(x, z) + 2, z), eye = at.clone(), S = C.stats; let squares = 0, chosen = 0, k = 0; w.t = 0;
    stepping(() => { for (; k < 120 && !bad.length; k++) { const c = S.chunks, g = S.gathers; at.x += k < 40 ? 0 : 1.7; w.t += 0.05; C.update({ position: at }); const came = S.chunks - c, again = S.gathers - g, want = came || !k || at.distanceTo(eye) > 8 ? 1 : 0; if (came > 1) bad.push(`frame ${k}: ${came} squares at once`); if (came && squares !== k && k < 40) bad.push(`frame ${k}: none came before, one now`); if (again !== want) bad.push(`frame ${k}, ${at.distanceTo(eye).toFixed(1)} m on, ${came} came: chosen ${again} times`); if (again) eye.copy(at); squares += came; chosen += again; } });
    add(`${q}: the crowd worked out a square a frame, and who is drawn chosen again as the camera goes`, !bad.length && squares > 2 && chosen > squares + 5 && S.people > 100, bad[0] || `${squares} squares, ${S.people} people, chosen ${chosen} times in ${k} frames`);
  }
}

// ---- the trees and the grass
const bytes = (E, p, n) => Buffer.from(E.memory.buffer, p, n);
// what a Flora has: each cell in the order they lie, its plants; the lawn: its plots, whose each page is, and the records still to be sent (kern/grove.h Lawn)
function has(F) {
  const o = new Map(); for (const c of F.grove.cells()) o.set(c.key, `${[c.k, c.d, c.dense, c.only, c.no, c.wantDense, c.n, c.nBase, c.nRest]} ${c.data ? Buffer.from(c.data.buffer).toString('latin1') : ''}`);
  const L = F.cover.lawn; if (L) { const { E } = noWorld(), I = new Int32Array(E.memory.buffer, L.p, 27648 + 34), at = 27648; o.set('plots', bytes(E, L.p, 27648 * 4).toString('latin1')); for (let k = 0; k < 3; k++) o.set('pages ' + k, bytes(E, I[at + k * 3], I[at + k * 3 + 1] * 8).toString('latin1'));
    const S = new Int32Array(E.memory.buffer, L.p + (at + 31) * 4, 2), R = new Int32Array(E.memory.buffer, S[0], S[1] * 4); for (let k = 0; k < S[1]; k++) o.set('sent ' + k, `${R.subarray(k * 4, k * 4 + 3)} ${bytes(E, R[k * 4 + 3], R[k * 4 + 2] * 48).toString('latin1')}`); }
  return o;
}
function differ(a, b) { const A = has(a), B = has(b), K = [...A.keys()], J = [...B.keys()]; if (K.length !== J.length) return `${K.length} cells, now ${J.length}`; for (let k = 0; k < K.length; k++) { if (K[k] !== J[k]) return `the ${k}th is ${K[k]}, now ${J[k]}`; if (A.get(K[k]) !== B.get(K[k])) return `${K[k]}: ${A.get(K[k]).slice(0, 60)}, now ${B.get(K[k]).slice(0, 60)}`; } return ''; }
const file = () => new Uint8Array(gunzipSync(readFileSync(new URL('../../assets/real/nyc/trees.bin.gz', import.meta.url))));
// one as it was and one as it is, of a World at a quality, the same done to both
function two(W, q) {
  const w = Object.create(W, { qName: { value: q }, group: { value: new Stage() }, flora: { value: null, writable: true } }), was = [W.layout?.on, W.squares?.planted?.length], F = [new FloraRef(w), new Flora(w)], M = W.flora;
  for (const f of F) { f.setForestMask(M.mask, M.parks); f.keepOff(M.none); f.cover.drawn = true; f.tilesDirty = true; }
  // (both tell the module what grows here: each its own again)
  const both = (g) => { for (const f of F) { f.woods = null; g(f); } }, street = () => { const b = file(), S = decodeStreetTrees(b), f = F[0], sv = { y: [], m: [], o: [] }; for (const gr of f.groups) if (gr.street) for (const V of gr.vars) sv[V.age === 'o' ? 'o' : V.age === 'y' ? 'y' : 'm'].push(V);
    f.street = S; f.extra.vars = sv.m.length ? sv : f.kinds.broadleaf.vars; f.extra.S = S; f.extra.clear(); f.grove.street(new Set([...S.at.keys(), ...f.parted()])); f.grove.redo(-Infinity, -Infinity, Infinity, Infinity); f.wantAt = null; return F[1].street(b); };
  return { w, F, both, street, end() { for (const f of F) { f.over = true; f.dispose(); } if (was[1] != null) W.squares.planted.length = was[1]; } };
}
const placeAt = (W) => { const p = W.loc.id === 'nyc' ? roadStart(W)?.pos : null; return p ? { x: p.x, z: p.z } : { x: W.runway?.x || 0, z: (W.runway?.z || 0) + 400 }; };
function flight(W, q, add) {
  const T = two(W, q), { F, both } = T, bad = [], cam = new THREE.Vector3(), at = placeAt(W), up = (h) => { cam.y = Math.max(W.sampleGrid(cam.x, cam.z), W.waterLevel) + h; }; let n = 0, laid = true;
  const same = (what) => { const d = differ(...F); if (d) bad.push(`${what}: ${d}`); n++; }; cam.set(at.x, 0, at.z); up(3);
  stepping(() => {
    const go = (what, k, ms) => { for (let i = 0; i < k && !bad.length; i++) { both((f) => f.update(cam, ms)); same(`${what} ${i}`); } };
    go('at the start', 3); if (W.loc.id === 'nyc') { laid = T.street(); go('the street trees in', 3, 30); }
    const kind = Object.keys(F[0].kinds)[0]; both((f) => f.addTrees([{ x: cam.x + 30, z: cam.z - 20, kind }, { x: cam.x + 31.5, z: cam.z + 40 }, { x: cam.x - 400, z: cam.z, scale: 1.3 }])); go('trees added', 2, 20);
    for (let k = 0; k < 6; k++) { cam.x += 70; cam.z += 25; up(3 + k * 40); go(`on the way ${k}`, 1); } up(3);
    if (W.squares) { const f = F[0], b = [cam.x - 100, cam.z - 100, cam.x + 156, cam.z + 156]; f.plant(...b); F[1].E.gnPlant(F[1].p, ...b); go('a square in', 3, 20); }
    { const b = { x0: cam.x - 300, z0: cam.z - 200, x1: cam.x + 200, z1: cam.z + 90 }, [f, g] = F; f.grove.redo(b.x0, b.z0, b.x1, b.z1); if (W.squares?.here(b.x0 + 1, b.z0 + 1)) f.cover.lawn?.redo(b.x0, b.z0, b.x1, b.z1); g.E.gnRedo(g.p, b.x0, b.z0, b.x1, b.z1); go('new ground', 2, 20); }
    for (const p of [1, 2, 0]) { both((f) => f.setPerf(p)); go(`slower ${p}`, 1); } both((f) => f.reset()); go('all again', 2, 15);
  });
  const c = F[1].grove.stats(), g = F[1].cover; add(`${q}: the same trees and grass, frame by frame`, !bad.length && laid && c.trees > 300, bad[0] || `${n} frames; ${c.cells} cells, ${c.trees} trees${g.P ? `, grass to ${Math.round(g.R)} m` : ''}`); T.end();
}
// with two workers (one of them really here): what each is sent, the answers taken in
function workers(W, add) {
  const T = two(W, 'high'), { F, both } = T, [old, now] = F, { E } = noWorld(), R = new Runner(), bad = [], cam = new THREE.Vector3(), at = placeAt(W), was = STEP.on, sent = [[], []]; cam.set(at.x, 0, at.z); cam.y = Math.max(W.sampleGrid(cam.x, cam.z), W.waterLevel) + 3;
  if (W.loc.id === 'nyc') T.street(); const told = (r) => { if (r.end) throw new Error(r.why); return r; }; for (const o of groundJobs(W)) told(R.run(GROUND, o.b, o.ext)); told(R.run(WOODS, placeBlock(woodsOf(now))));
  const q = E.jqNew(2) >>> 0, jq = E.jqNew(2) >>> 0, og = E.jqBegin(q), TAG = { flora: 1, grass: 2 }, lanes = [0, 1].map((i) => ({ i, st: { init: true }, postMessage: (m) => sent[0].push(m) }));
  old.fwId = 0; old.fwBusy = new Map(); old.fwDone = []; old.fw = () => old.fwL; old.fwL = { claim: (tag, most) => { const n = E.jqAsk(q, og, TAG[tag], 1, most, 0, -1, 0, performance.now()); return n ? Object.assign(lanes[E.jqWorker(q, n)], { n }) : null; }, release: (L) => E.jqDone(q, L.n), stop() {} };
  now.fw = () => now.fwL; now.fwL = { pool: { q: jq }, lanes: [{ st: { init: true } }, { st: { init: true } }], post: (l, n, m) => sent[1].push(m), stop() {} }; now.E.gnLanes(now.p, jq, E.jqBegin(jq)); let cells = 0, tufts = 0, back = 0; STEP.on = false;
  try {
    for (let k = 0; k < 14 && !bad.length; k++) {
      if (k === 6) { cam.x += 200; cam.z -= 60; } if (k === 9) both((f) => f.addTrees([{ x: cam.x + 20, z: cam.z + 20 }])); both((f) => f.update(cam, 1e5)); const [A, B] = sent.map((s) => s.splice(0)), m = woodsRef(old); if (A.length !== B.length) { bad.push(`frame ${k}: ${A.length} jobs, now ${B.length}`); break; }
      for (let j = 0; j < A.length; j++) {
        const a = A[j], b = B[j], g = a.type === 'tufts', want = (g ? tuftsBlock : cellsBlock)(m, a.cells); if (a.type !== b.type || b.kind !== (g ? TUFTS : CELLS) || Buffer.compare(want, b.b)) { bad.push(`frame ${k}, job ${j}: ${a.type} of ${a.cells.length}, ${want.length} bytes; now ${b.type}, ${b.b.length}`); break; }
        const r = told(R.run(b.kind, b.b)), outs = (g ? tuftsRead : cellsRead)(a.cells, r.bufs); back += outs.filter((o) => o.page).length; if (g) tufts += a.cells.length; else cells += a.cells.length;
        if (k === 12) continue; /* (some never come: given up below) */ old.fwReply({ id: a.id, outs, tufts: g }, null); E.jqBack(jq, b.id, 0); now.fwReply({ id: b.id, bufs: r.bufs }); }
      const d = bad.length ? '' : differ(...F); if (d) bad.push(`frame ${k}: ${d}`); if (k === 12) { both((f) => f.fwStop()); const d = differ(...F); if (d) bad.push(`given up: ${d}`); break; }
    }
  } finally { STEP.on = was; }
  add('the workers are sent the same jobs, and their answers taken in the same', !bad.length && cells > 60 && tufts > 30, bad[0] || `${cells} cells and ${tufts} of grass, ${back} handed back`); T.end();
}
