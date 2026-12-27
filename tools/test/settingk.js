// Node suite: what a place is set up with as a flight starts, in C++: in all four places and on the new roads' squares, at low and
// ultra, the cars (kern/cars.h), a flight on a road's start (kern/roadStart.h), the trees and the grass (kern/flora.h) over a
// scripted flight, with and without workers; and New York's crowd (kern/crowd.h).
import * as THREE from 'three';
import { Stage } from '../../src/place.js';
import { Vehicles } from '../../src/vehicles.js';
import { Flora } from '../../src/flora.js';
import { Crowd } from '../../src/crowd.js';
import { roadStart } from '../../src/landStart.js';
import { noWorld, WorldK } from '../../src/worldK.js';
import { groundJobs } from '../../src/pool.js';
import { Runner, GROUND, WOODS } from '../../src/jobsK.js';
import { STEP, stepping } from '../../src/stepClock.js';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
export const nodeSuite = { files: ['kern/cars.h', 'kern/flora.h', 'kern/crowd.h', 'src/crowd.js', 'kern/living.h', 'kern/roadStart.h', 'src/flora.js', 'kern/placeTrees.h', 'src/landStart.js', 'kern/lanes.h', 'src/vehicles.js', 'src/roadLanes.js', 'src/trafficK.js', 'tools/test/settingk.js'], headless: true };
export const cases = () => ['nyc', 'islands', 'canyon', 'lauterbrunnen'].map((world) => ({ id: world, world, cost: world === 'nyc' ? 8 : 3 })).concat({ id: 'new roads', cost: 10 });

const TIERS = [['low', 'low'], ['high', 'ultra']];
export async function runCase(c) {
  const { worldAt, nodeWorld, squaresAt } = await import('./node/world.mjs'), { world: W } = c.world ? await worldAt(c.world) : await nodeWorld('nyc', 'low', { squares: true }), out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  if (!c.world) { const { pos } = roadStart(W); await squaresAt(W, pos.x, pos.z); } /* (New York on the new ground's squares, as the game has it) */
  for (const [base, tier] of TIERS) {
    const w = Object.create(W, { qBase: { value: base }, qName: { value: tier } }), V = new Vehicles(new Stage(), w); V.disposed = true; const at = c.world ? null : roadStart(W).pos;
    if (at) for (let i = 0; i < 100; i++) { w.t += 0.1; V.update(0.1, { x: at.x, y: 20, z: at.z }); } /* (on the squares' own lanes they come in as it goes: kern/driving.h) */
    const lanes = at ? V.K.driven() : [], old = V.cars.filter((q) => q.path), driving = [...old, ...lanes], odd = lanes.filter((q) => ![q.s, q.v, q.x, q.y, q.z, q.yaw].every(Number.isFinite)).length + old.filter((q) => !Number.isFinite(q.s + q.v + q.want) || !(q.path.total > 0)).length + V.parked.filter((q) => !Number.isFinite(q.p.x + q.p.y + q.p.z + q.s + q.c)).length;
    add(`${tier}: cars on the roads, and parked`, (at ? lanes : driving).length > 3 && !odd, `${driving.length} driving, ${V.parked.length} parked, ${odd} with numbers that aren't`); V.dispose();
  }
  starts(W, add); for (const q of ['low', 'ultra']) flight(W, q, add); workers(W, add); if (!c.world) { crowds(W, add); W.dispose(); }
  return out;
}

// ---- where a flight on a road starts
function starts(W, add) {
  const S = roadStart(W), good = !!S && [S.pos.x, S.pos.z, S.heading, S.at(0).x, S.at(3).z].every(Number.isFinite) && Math.abs(S.pos.x) < W.half * 4 && Math.abs(S.pos.z) < W.half * 4;
  add('a flight on a road has somewhere to start', good, S ? `${S.pos.x.toFixed(0)}, ${S.pos.z.toFixed(0)}` : 'none');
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
const file = () => new Uint8Array(gunzipSync(readFileSync(new URL('../../assets/real/nyc/trees.bin.gz', import.meta.url))));
// one of a World at a quality
function grown(W, q) {
  const w = Object.create(W, { qName: { value: q }, group: { value: new Stage() }, flora: { value: null, writable: true } }), was = [W.layout?.on, W.squares?.planted?.length], f = new Flora(w, true);
  f.cover.drawn = true; f.tilesDirty = true;
  const street = () => f.street(file());
  return { w, f, street, end() { f.over = true; f.dispose(); if (was[1] != null) W.squares.planted.length = was[1]; } };
}
const placeAt = (W) => { const p = W.loc.id === 'nyc' ? roadStart(W)?.pos : null; return p ? { x: p.x, z: p.z } : { x: W.runway?.x || 0, z: (W.runway?.z || 0) + 400 }; };
function flight(W, q, add) {
  const T = grown(W, q), { f } = T, cam = new THREE.Vector3(), at = placeAt(W), up = (h) => { cam.y = Math.max(W.sampleGrid(cam.x, cam.z), W.waterLevel) + h; }; let laid = true;
  cam.set(at.x, 0, at.z); up(3);
  stepping(() => {
    const go = (k, ms) => { for (let i = 0; i < k; i++) f.update(cam, ms); };
    go(3); if (W.loc.id === 'nyc') { laid = T.street(); go(3, 30); }
    const kind = Object.keys(f.kinds)[0]; f.addTrees([{ x: cam.x + 30, z: cam.z - 20, kind }, { x: cam.x + 31.5, z: cam.z + 40 }, { x: cam.x - 400, z: cam.z, scale: 1.3 }]); go(2, 20);
    for (let k = 0; k < 6; k++) { cam.x += 70; cam.z += 25; up(3 + k * 40); go(1); } up(3);
    for (const p of [1, 2, 0]) { f.setPerf(p); go(1); } f.reset(); go(2, 15);
  });
  const c = f.grove.stats(), g = f.cover; add(`${q}: trees grow round the flight`, laid && c.trees > 300, `${c.cells} cells, ${c.trees} trees${g.P ? `, grass to ${Math.round(g.R)} m` : ''}`); T.end();
}
// with two workers (one of them really here): what each is sent, the answers taken in
function workers(W, add) {
  const T = grown(W, 'high'), { f } = T, { E } = noWorld(), R = new Runner(), cam = new THREE.Vector3(), at = placeAt(W), was = STEP.on, sent = []; cam.set(at.x, 0, at.z); cam.y = Math.max(W.sampleGrid(cam.x, cam.z), W.waterLevel) + 3;
  if (W.loc.id === 'nyc') T.street(); const told = (r) => { if (r.end) throw new Error(r.why); return r; }; for (const o of groundJobs(W)) told(R.run(GROUND, o.b, o.ext)); told(R.run(WOODS, f.woods()));
  const jq = E.jqNew(2) >>> 0; f.fw = () => f.fwL; f.fwL = { pool: { q: jq }, lanes: [{ st: { init: true } }, { st: { init: true } }], post: (l, n, m) => sent.push(m), stop() {} }; f.E.gnLanes(f.p, jq, E.jqBegin(jq)); let jobs = 0; STEP.on = false;
  try {
    for (let k = 0; k < 14; k++) {
      if (k === 6) { cam.x += 200; cam.z -= 60; } if (k === 9) f.addTrees([{ x: cam.x + 20, z: cam.z + 20 }]); f.update(cam, 1e5);
      for (const b of sent.splice(0)) { const r = told(R.run(b.kind, b.b)); jobs++; if (k === 12) continue; /* (some never come: given up below) */ E.jqBack(jq, b.id, 0); f.fwReply({ id: b.id, bufs: r.bufs }); }
      if (k === 12) { f.fwStop(); break; }
    }
  } finally { STEP.on = was; }
  const c = f.grove.stats(); add('the workers are sent jobs and their trees come in', jobs > 5 && c.trees > 100, `${jobs} jobs, ${c.trees} trees`); T.end();
}
