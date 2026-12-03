// The city worker (realCity.js lowJob, src/cityWorker.js) builds a low tile byte for byte as the page does
// (buildLowStep): the few tiles with low buildings nearest the aircraft, each built on the page and then in the worker, compared: every
// cell's mesh (its arrays as written, before the GPU upload empties them), the roof furniture's instances, the
// occluders, the collision boxes (their numbers, parts, flags, look, and which mesh's vertices they damage). Also: the
// worker is still there at the end (a throw in it puts the tiles back on the page for good, with only a warning).
// And the tall buildings' far copies (realCity.js farSend, cityWorker.js 'far'): a group's jobs made on the page
// (cityBuild.js farRun) and in a city worker of the check's own (the game's has its streaming to do), compared: each
// job's own vertices, triangles, sectors, runs and levels (farCheck).
// Real time (the worker's replies): a second or two.
import { hashArrays } from './bld-hash.js';
import { CityScenery } from '../../../src/realCity.js';
import { farRun, farOut, FAR_NP, LEVELS } from '../../../src/cityBuild.js';
import { facadeTable } from '../../../src/facades.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// streaming's own job in the worker (if any) done first, as the city's update would (one job in the worker at a time)
async function drain(city) { while (city.cwBusy && city.cwW) { const b = city.cwBusy; if (city.lowJob(b)) { const i = city.queue.indexOf(b); if (i >= 0) city.queue.splice(i, 1); } else await sleep(20); } }
const text = (s) => new TextEncoder().encode(s);

// a built tile, part by part (strings: the first that differs is the detail)
function tileParts(city, t) {
  const key = t.i + ',' + t.j, out = [];
  for (const m of t.meshes) { const g = m.geometry; out.push(`mesh@${m.position.x},${m.position.z} ` + hashArrays([...Object.keys(g.attributes).sort().map((k) => g.attributes[k].array), g.index.array])); }
  for (const f of t.furn) { const g = f.geometry; out.push(`furn ${g.attributes.fi.count} ` + hashArrays([...['fi', 'fcA', 'fcB', 'fl', 'dmg'].map((k) => g.attributes[k].array), f.instanceMatrix.array])); }
  out.push(`occluders ${t.occL.length} ` + hashArrays([text(JSON.stringify(t.occL.map((o) => [o.x, o.y, o.z, o.ux, o.uz, o.hl, o.hw, o.hh, o.dk, o.b, t.meshes.indexOf(o.m)])))]));
  const seen = new Set(), boxes = [];
  for (const a of city.grid.values()) for (const e of a) {
    if (seen.has(e) || e.tile !== key) continue; seen.add(e);
    boxes.push(JSON.stringify([[...e], e.parts || null, !!e.through, !!e.passage, !!e.below, !!e.fixed, e.dk || '', e.look || null, e.type || '', (e.rng || []).map(([h, s, n]) => [t.meshes.findIndex((m) => m.geometry === h.geo), t.furn.findIndex((f) => f.geometry === h.geo), s, n])]));
  }
  out.push(`boxes ${boxes.length} ` + hashArrays([text(boxes.sort().join('|'))]));
  return out;
}

export async function cityWorkerCheck(T, n = 3) {
  const city = T.F.world.towns?.city;
  if (!T.check('the city has its worker', !!city?.cw(), city ? 'none made (no building lines?)' : 'no city')) return;
  const ac = T.F.ac.x, d = (t) => { const [x, z] = city.tileCentre(t.i, t.j); return Math.hypot(x - ac.x, z - ac.z); };
  // (whether or not streaming has got to them: their building lines fetched now; one not built before is dropped
  // again after, so the steps after this see the city as streaming left it)
  const tiles = [...city.tiles.values()].filter((t) => t.nLow > 0).sort((a, b) => d(a) - d(b)).slice(0, n);
  if (!T.check('low tiles near the aircraft', tiles.length > 0)) return;
  await city.lines.prime(tiles);
  const got = new Map(), fin = city.lowFinish; // (the worker's tile hashed as it's finished: the next frame uploads it)
  city.lowFinish = function (t, ...a) { fin.call(this, t, ...a); if (got.has(t)) got.get(t).w = tileParts(this, t); };
  const out = [];
  try {
    for (const t of tiles) {
      const key = t.i + ',' + t.j, t0 = performance.now(), was = !!t.low;
      // (its ground in first, as streaming waits for it (CityScenery.update): built before, the page's corners would
      // read NaN off the layout and the worker's, a moment later, its heights)
      const LY = T.F.world.layout, T2 = city.city.hdr.tile / 2 + 40, [cx, cz] = city.tileCentre(t.i, t.j);
      if (LY) await T.until(() => LY.readyIn(cx - T2, cz - T2, cx + T2, cz + T2), { what: `tile ${key}'s layout ground in` });
      await drain(city);
      city.dropLow(t); while (!city.buildLowStep(t, 1e9)); got.set(t, { p: tileParts(city, t) });
      city.dropLow(t);
      city.lowJob(t);
      while (!t.low && city.cwW) { await sleep(20); if (city.cwBusy === t) city.lowJob(t); }
      const { p, w } = got.get(t), k = w ? p.findIndex((s, i) => s !== w[i]) : 0;
      T.check(`tile ${key}: the worker's == the page's`, !!w && k < 0 && p.length === w.length, !w ? 'not built in the worker' : k >= 0 ? `page ${p[k]} / worker ${w[k]}` : p.length !== w.length ? `${p.length} vs ${w.length} parts` : `${p.length} parts`);
      if (!was) city.dropLow(t);
      out.push(`${key} ${p.length} parts ${Math.round(performance.now() - t0)} ms`);
    }
  } finally { delete city.lowFinish; }
  T.check('the worker still there', !!city.cwW, city.cwW ? '' : 'it failed: its tiles are built on the page');
  return out.join('; ');
}

// A tall group's far pack kept for farCheck (the first group whose copies were all made before the check: its pack and
// index, dropped by farFree, kept here). Install before the city is built.
let kept = null;
export function farKeep() {
  const free = CityScenery.prototype.farFree;
  CityScenery.prototype.farFree = function (g) { const f = g.far; if (!kept && f.pk && f.jobs === 0 && f.used) kept = { pk: f.pk, I: f.I, cells: f.cells, cx: f.M.cx, cz: f.M.cz, room: f.room, base: g.nearN }; free.call(this, g); };
}
const farHash = (o) => hashArrays([o.F.pos.subarray(0, o.F.n * 3), o.F.nor.subarray(0, o.F.n * 3), o.F.uv.subarray(0, o.F.n * 2), o.F.col.subarray(0, o.F.n * 3), o.F.atl.subarray(0, o.F.n * 4), Int32Array.from(o.runs), Int32Array.of(o.over, o.nL, o.b0, o.h, o.oE ?? -1), o.K || o.J, o.off || Int32Array.from(o.lv)]);
// a group's far jobs (as farPlan makes them: its cells', then the group mesh's; at most n), each made on the page and in a
// city worker of the check's own, in order (the room filling as the page's does), compared
export async function farCheck(T, n = 8) {
  const city = T.F.world.towns?.city; if (!city) return;
  const live = city.tallGroups.find((g) => g.far?.pk), f = live ? { pk: live.far.pk, I: live.far.I, cells: live.far.cells, cx: live.far.M.cx, cz: live.far.M.cz, room: live.far.room, base: live.nearN } : kept;
  if (!T.check('a tall group\'s far pack to compare', !!f, f ? '' : 'none left (farKeep not installed?)')) return;
  const pk = f.pk, per = f.cells.map(() => []), jobs = [];
  for (let r = 0; r < pk.n; r++) per[pk.prm[r * FAR_NP + 1]].push(r);
  per.forEach((recs, ci) => { if (recs.length && f.cells[ci]) jobs.push({ ci, recs }); });
  const grp = []; for (let r = 0; r < pk.n && pk.prm[r * FAR_NP] >= LEVELS[LEVELS.length - 2]; r++) grp.push(r);
  const js = jobs.slice(0, n - 1); if (grp.length) js.push({ ci: -1, recs: grp });
  const w = new Worker(new URL('../../../src/cityWorker.js', import.meta.url), { type: 'module' });
  const r = await new Promise((res) => { w.onmessage = (e) => res(e.data); w.postMessage({ type: 'far', id: 1, fac: facadeTable(), groups: [{ gid: 1, data: { prm: pk.prm, rings: pk.rings, pts: pk.pts, str: pk.str, edges: pk.edges, n: pk.n, I: f.I }, used: 0, room: f.room, base: f.base, drop: true }], jobs: js.map((j) => ({ gid: 1, ...j, cx: f.cx, cz: f.cz })) }); });
  w.terminate();
  if (r.err) { T.check('the far worker ran', false, r.err); return; }
  const out = []; let used = 0, bad = 0, over = 0;
  for (let k = 0; k < js.length; k++) {
    const p = { ...js[k], cx: f.cx, cz: f.cz, k: 0 }, ov = farRun(pk, f.I, used, f.room, p, () => true), o = farOut(p, f.I, f.base + used);
    Object.assign(o, { F: p.F, runs: p.runs, over: ov });
    const a = farHash(o), b = r.outs[k] ? farHash(r.outs[k]) : 'none';
    if (a !== b) bad++;
    out.push(`${js[k].ci < 0 ? 'group' : 'cell ' + js[k].ci} ${js[k].recs.length} bld ${a === b ? a : a + '/' + b}`);
    used += p.F.n; over += ov;
  }
  T.check(`far copies: the worker's == the page's (${js.length} jobs of ${live ? 'a group still to make' : 'a made group'})`, js.length > 0 && !bad, bad ? `${bad} differ: ${out.join('; ')}` : '');
  return `${js.length} far jobs, ${over} copied as they are; ${out.join('; ')}`;
}
