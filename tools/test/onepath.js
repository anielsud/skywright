// Node suite (#402): the city worker's code (kern/jobs.cpp, run in place: src/pool.js Lanes) and the page's own path
// (CityScenery.buildLowStep: a true fallback now, and what the bakes run) build New York's low tiles alike, byte for byte,
// facade program ids included, with every third job given up after its build made programs in the worker (the case
// that once left the worker's table a program off the page's: walls drawn with the wrong facade, #399's cwTainted).
// The tiles: the 25 with low buildings nearest the start, each built by the worker first (its programs new to the page),
// then on the page; those given up, after all the others.
import { FACADES } from '../../src/facades.js';
import { arraysOf } from './cityrec.js';
export const nodeSuite = { files: ['src/jobsK.js', 'kern/jobs.cpp', 'kern/jobGround.h', 'kern/jobKinds.h', 'src/cityKern.js', 'vendor/kern/build.js', 'kern/build.cpp', 'src/buildK.js', 'src/pool.js', 'src/facades.js', 'src/realCity.js', 'src/cityBuild.js', 'tools/test/onepath.js'] };

export function cases() { return [{ id: 'nyc: low tiles, worker and page alike', world: 'nyc', cost: 20 }]; }

const hs = (A) => { let h = 0x811c9dc5; for (let i = 0; i < A.length; i++) h = Math.imul(h ^ (A[i] * 1000 | 0), 0x01000193); return (h >>> 0).toString(16); };
const parts = (t) => (t.meshes || []).map((m) => Object.fromEntries(arraysOf(m).map(([k, a]) => [k, hs(a)])));

export async function runCase() {
  const { worldAt } = await import('./node/world.mjs'), w = (await worldAt('nyc')).world, C = w.towns.city;
  const W = C.cw(); if (!W?.inline) return [{ name: 'nyc: the city worker runs in place in Node', ok: false, why: W ? 'a thread' : 'none' }];
  const [ax, az] = w.startAt || [0, 0], d = (t) => { const [x, z] = C.tileCentre(t.i, t.j); return Math.hypot(x - ax, z - az); };
  const tiles = [...C.tiles.values()].filter((t) => t.nLow > 0).sort((a, b) => d(a) - d(b)).slice(0, 25);
  await C.lines?.prime?.(tiles);
  const p0 = FACADES.count, bad = []; let cancelled = 0, same = 0;
  // (a tile given up is built again only after the others: their new programs come between, as in play)
  const both = (t) => {
    for (let q = 0; q < 100 && !t.low; q++) { C.lowJob(t); W.drain(); }
    const wk = t.low ? JSON.stringify(parts(t)) : null; C.dropLow(t);
    while (!C.buildLowStep(t, 1e9)); const pg = JSON.stringify(parts(t)); C.dropLow(t);
    if (wk === pg) same++; else bad.push(`${t.i},${t.j}${wk ? '' : ' (not built by the worker)'}`);
  };
  const later = [];
  tiles.forEach((t, k) => {
    C.dropLow(t);
    if (k % 3 === 0) { for (let q = 0; q < 100 && t.job?.phase !== 'build'; q++) { C.lowJob(t); W.drain(); } W.drain(); C.lowCancel(t); cancelled++; later.push(t); return; }
    both(t);
  });
  for (const t of later) both(t);
  return [{ name: 'nyc: low tiles built by the city worker\'s code and on the page alike', ok: !bad.length && same === tiles.length,
    why: `${same} of ${tiles.length} tiles the same, ${cancelled} after a job given up; ${FACADES.count - p0} facade programs made${bad.length ? '; differ: ' + bad.slice(0, 5).join(' ') : ''}` }];
}
