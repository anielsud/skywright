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
import { geoOf, placeOf, arraysOf, instCount, instArrays } from '../cityrec.js';
import { CityScenery, farSlots } from '../../../src/realCity.js';
import { unpack } from '../../../src/numPack.js';
import { farRun, farOut, FAR_NP, LEVELS } from '../../../src/cityBuild.js';
import { facadeTable } from '../../../src/facades.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// streaming's own jobs in the workers (if any) done first, as the city's update would
// (and a tall group's or a far batch's: the game's update finishes them; one in flight when the check sends its tile would run
// between the tile's two steps, registering facade programs in the worker between them, #395)
// (a lane is held for a job's every round, pool.js: another job can't run on the check's worker between its tile's two steps,
// #395; the game's tall group and far batch are waited for anyway, so the check's tile isn't kept waiting for a lane)
// (waited on, not for a fixed 10 s: on a loaded machine the game's job can take longer, and the check's tile sent while
// it runs is the #395 race; the safety net fails loudly, #717)
const drain = (T, city) => T.until(() => !((city.tallJob || city.farBusy) && city.cwL), { what: "the game's tall group / far batch in the city worker to finish", timeout: 120 });
const text = (s) => new TextEncoder().encode(s);

// a built tile, part by part (strings: the first that differs is the detail)
function tileParts(city, t) {
  const key = t.i + ',' + t.j, out = [];
  for (const m of t.meshes) out.push(`mesh@${placeOf(m)} ` + hashArrays(arraysOf(m).map(([, a]) => a)));
  for (const f of t.furn) out.push(`furn ${instCount(f)} ` + hashArrays(instArrays(f)));
  out.push(`occluders ${t.occL.length} ` + hashArrays([text(JSON.stringify(t.occL.map((o) => [o.x, o.y, o.z, o.ux, o.uz, o.hl, o.hw, o.hh, o.dk, o.b, t.meshes.indexOf(o.m)])))]));
  const seen = new Set(), boxes = [];
  for (const a of city.grid.values()) for (const e of a) {
    if (seen.has(e) || e.tile !== key) continue; seen.add(e);
    boxes.push(JSON.stringify([[...e], e.parts || null, !!e.through, !!e.passage, !!e.below, !!e.fixed, e.dk || '', e.look || null, e.type || '', (e.rng || []).map(([h, s, n]) => [t.meshes.findIndex((m) => geoOf(m) === h.geo), t.furn.findIndex((f) => geoOf(f) === h.geo), s, n])]));
  }
  out.push(`boxes ${boxes.length} ` + hashArrays([text(boxes.sort().join('|'))]));
  return out;
}

export async function cityWorkerCheck(T, n = 3) {
  const city = T.F.world.towns?.city;
  const cw = !!city?.cw(); if (!T.check('the city has its worker', cw, cw ? '' : city ? 'none made (no building lines?)' : 'no city')) return;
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
      await drain(T, city);
      city.dropLow(t); while (!city.buildLowStep(t, 1e9)); got.set(t, { p: tileParts(city, t) });
      city.dropLow(t);
      city.lowJob(t);
      while (!t.low && city.cwL) { await sleep(20); city.lowJob(t); } // (sent once a lane is free; then its steps)
      const { p, w } = got.get(t), k = w ? p.findIndex((s, i) => s !== w[i]) : 0;
      T.check(`tile ${key}: the worker's == the page's`, !!w && k < 0 && p.length === w.length, !w ? 'not built in the worker' : k >= 0 ? `page ${p[k]} / worker ${w[k]}` : p.length !== w.length ? `${p.length} vs ${w.length} parts` : `${p.length} parts`);
      if (!was) city.dropLow(t);
      out.push(`${key} ${p.length} parts ${Math.round(performance.now() - t0)} ms`);
    }
  } finally { delete city.lowFinish; }
  if (crossOriginIsolated) T.check('the worker read its ground itself (no heights asked)', !city.cwRounds, city.cwRounds ? `${city.cwRounds} tile(s) asked the page` : '');
  T.check('the worker still there', !!city.cwL, city.cwL ? '' : 'it failed: its tiles are built on the page');
  return out.join('; ');
}

// A tall group's far pack kept for farCheck (the first group whose copies were all made before the check: its pack and
// index, dropped by farFree, kept here). Install before the city is built.
let kept = null;
export function farKeep() {
  const free = CityScenery.prototype.farFree;
  CityScenery.prototype.farFree = function (g) { const f = g.far; if (!kept && f.pk && f.jobs === 0 && f.used) kept = { pk: f.pk, I: f.I, cells: f.cells, cellSet: f.cellSet, cx: f.M.cx, cz: f.M.cz, room: f.room, base: g.nearN }; free.call(this, g); };
}
const farHash = (o) => hashArrays([o.F.pos.subarray(0, o.F.n * 3), o.F.nor.subarray(0, o.F.n * 3), o.F.uv.subarray(0, o.F.n * 2), o.F.col.subarray(0, o.F.n * 3), o.F.atl.subarray(0, o.F.n * 4), Int32Array.from(o.runs), Int32Array.of(o.over, o.nL, o.b0, o.h, o.oE ?? -1), o.K || o.J, o.off || Int32Array.from(o.lv)]);
// a group's far jobs (as farPlan makes them: its cells', then the group mesh's; at most n), each made on the page and in a
// city worker of the check's own, in order (the room filling as the page's does), compared
export async function farCheck(T, n = 8) {
  const city = T.F.world.towns?.city; if (!city) return;
  const live = city.tallGroups.find((g) => g.far?.pk), f = live ? { pk: live.far.pk, I: live.far.I, cells: live.far.cells, cellSet: live.far.cellSet, cx: live.far.M.cx, cz: live.far.M.cz, room: live.far.room, base: live.nearN } : kept;
  if (!T.check('a tall group\'s far pack to compare', !!f, f ? '' : 'none left (farKeep not installed?)')) return;
  const pk = f.pk, per = f.cells.map(() => []), jobs = [], mine = (r) => !f.cellSet || f.cellSet.has(pk.prm[r * FAR_NP + 1]); /* (a chunk of a group: only its cells' records, as farPlan) */
  for (let r = 0; r < pk.n; r++) if (mine(r)) per[pk.prm[r * FAR_NP + 1]]?.push(r);
  per.forEach((recs, ci) => { if (recs.length && f.cells[ci]) jobs.push({ ci, recs }); });
  const grp = []; for (let r = 0; r < pk.n && pk.prm[r * FAR_NP] >= LEVELS[LEVELS.length - 2]; r++) if (mine(r)) grp.push(r);
  const js = jobs.slice(0, n - 1); if (grp.length) js.push({ ci: -1, recs: grp });
  farSlots({ pk, room: f.room }, js); // (each job's own slot of the room, as farPlan gives them: #403)
  const w = new Worker(new URL('../../../src/cityWorker.js', import.meta.url), { type: 'module' });
  city.cw(); w.postMessage(city.cwInit()); // (its settings first, as the game's lanes get them: the wall cut among them)
  const r = await new Promise((res) => { w.onmessage = (e) => res(e.data); w.postMessage({ type: 'far', id: 1, fac: facadeTable(), groups: [{ gid: 1, data: { prm: pk.prm, rings: pk.rings, pts: pk.pts, str: pk.str, edges: pk.edges, n: pk.n, I: f.I }, base: f.base, drop: true }], jobs: js.map((j) => ({ gid: 1, ...j, cx: f.cx, cz: f.cz })) }); });
  w.terminate();
  if (r.err) { T.check('the far worker ran', false, r.err); return; }
  const out = []; let used = 0, bad = 0, over = 0;
  for (let k = 0; k < js.length; k++) {
    const p = { ...js[k], cx: f.cx, cz: f.cz, k: 0 }, ov = farRun(pk, f.I, 0, js[k].size, p, () => true), o = farOut(p, f.I, f.base + js[k].off);
    Object.assign(o, { F: p.F, runs: p.runs, over: ov });
    const a = farHash(o), b = r.outs[k] ? farHash(r.outs[k]) : 'none';
    if (a !== b) bad++;
    out.push(`${js[k].ci < 0 ? 'group' : 'cell ' + js[k].ci} ${js[k].recs.length} bld ${a === b ? a : a + '/' + b}`);
    used += p.F.n; over += ov;
  }
  T.check(`far copies: the worker's == the page's (${js.length} jobs of ${live ? 'a group still to make' : 'a made group'})`, js.length > 0 && !bad, bad ? `${bad} differ: ${out.join('; ')}` : '');
  return `${js.length} far jobs, ${over} copied as they are; ${out.join('; ')}`;
}

// A tall group left till after the start (realCity.js tallLater) held back for tallCheck: the first one queued on the baked
// layout, near enough the start for its chunks to be loaded. Install
// before the city is built.
let held = null;
export function tallKeep() {
  const later = CityScenery.prototype.tallLater;
  CityScenery.prototype.tallLater = function (j) { // (the first whose middle is on the baked layout: its ground the layout's, not city.bin's)
    const LY = this.w.layout, H = this.city.hdr, [gi, gj] = j[0].split(',').map(Number), x = H.x0 + (gi + 0.5) * 2 * H.tile, z = H.z0 + (gj + 0.5) * 2 * H.tile;
    const st = this.w.startAt, near = !st || Math.hypot(x - st[0], z - st[1]) < 3500; // (within the layout's reach of the start, 4 km: its chunks loaded, LOAD_D)
    if (!held && near && (!LY || LY.index.has(Math.floor(x / LY.size) + ',' + Math.floor(z / LY.size)))) { held = { city: this, j }; return; }
    later.call(this, j); };
}
// The held group built in a city worker of the check's own (realCity.js tallMsg, as tallSend sends it; the ground it
// asks for answered here) and then here, for real (tallGroup), compared: its meshes as worked out (tallAssemble.js), the roof furniture, the occluders, the far pack, the collision boxes (their numbers, flags and parts; lazy
// ones' parts by what they're worked out from). Its ground (the layout's chunks under the group) in first.
export async function tallCheck(T) {
  if (!T.check('a tall group held back to compare', !!held, held ? '' : 'none (tallKeep not installed, or none left till after the start)')) return;
  const { city, j } = held, [k, recs] = j, LY = T.F.world.layout, H = city.city.hdr, [gi, gj] = k.split(',').map(Number), S = 2 * H.tile;
  const x0 = H.x0 + gi * S, z0 = H.z0 + gj * S;
  if (LY) await T.until(() => LY.readyIn(x0 - 40, z0 - 40, x0 + S + 40, z0 + S + 40), { what: `tall group ${k}'s layout ground in`, timeout: 120 });
  city.cw(); // (its density map: the worker's init)
  const w = new Worker(new URL('../../../src/cityWorker.js', import.meta.url), { type: 'module' }), send = (m, tr) => new Promise((res) => { w.onmessage = (e) => res(e.data); w.postMessage(m, tr); });
  let r, rounds = 0, nLy = 0, nWp = 0, onLy = 0;
  try {
    w.postMessage(city.cwInit());
    const shared = !!crossOriginIsolated, G = T.F.world.ground; // (#404: the ground as the game's lanes are sent it, realCity.js cwPrep; then it asks for none)
    if (shared) w.postMessage({ type: 'ground', data: G.data(), chunks: LY ? [...LY.active.values()].map((c) => LY.physData(c)) : [] });
    const [msg, tr] = city.tallMsg(j, new Set(), []);
    r = await send(msg, tr);
    while (r.ask && rounds++ < 4) {
      const hy = new Float64Array(r.ly.length / 2), hw = new Float64Array(r.wp.length / 2);
      for (let q = 0; q < hy.length; q++) { hy[q] = city.layoutY(r.ly[q * 2], r.ly[q * 2 + 1]); if (hy[q] === hy[q]) onLy++; }
      nLy += hy.length; nWp += hw.length;
      for (let q = 0; q < hw.length; q++) hw[q] = city.worldY(r.wp[q * 2], r.wp[q * 2 + 1]);
      r = await send({ type: 'tallh', id: r.id, ly: r.ly, hy, wp: r.wp, hw });
    }
  } finally { w.terminate(); }
  if (r.err || r.page) { T.check('the worker built the held group', false, r.err || 'it couldn\'t follow a tape (built on the page)'); city.tallBuilt(j); return; }
  /* its meshes worked out (src/tallAssemble.js assembleTall): every array, and the numbers of each mesh and cell */
  const num = (o) => Object.entries(o).filter(([, v]) => v === null || typeof v !== 'object' || (Array.isArray(v) && typeof v[0] !== 'object')).map(([q, v]) => [q, v instanceof Array ? v.map((x) => (Number.isFinite(x) ? x : String(x))) : v]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const prt = (p) => (p ? [p.off, p.box, p.piece] : []);
  const A = (a) => { const J = [num(a), a.parts, a.meshes.map((m) => [num(m), m.cells.map(num)])]; return hashArrays([new TextEncoder().encode(JSON.stringify(J)), a.I, ...(a.map ? [a.map] : []), ...a.meshes.flatMap((m) => [...Object.keys(m.a).sort().map((q) => m.a[q]), m.nq, m.X, m.occL, ...(m.rank ? [m.rank] : []), ...m.cells.flatMap((c) => [c.occL, ...prt(c.parts), ...prt(c.fparts)])])]) + ` (${a.meshes.length} mesh(es), ${a.meshes.reduce((s, m) => s + m.cells.length, 0)} cells, ${a.I.length} indices)`; };
  const K = (f) => [f.box, f.tank].map((q) => hashArrays([q.mx.subarray(0, q.n * 16), q.fi.subarray(0, q.n * 4), q.ca.subarray(0, q.n * 3), q.cb.subarray(0, q.n * 3), q.fl.subarray(0, q.n), q.ex.subarray(0, q.n * 6)])).join('/');
  // the page's, as tallGroup builds it: its writer etc. as tallMesh gets them, the grid's new entries
  const seen = new Set(); for (const a of city.grid.values()) for (const e of a) seen.add(e);
  let P = null; const make = city.tallMakeGen; city.tallMakeGen = function (...a) { const [, M, X, occ, pk, fws] = a; P = { h: A(X), n: M.n, rd: JSON.stringify(M.rd ?? null), occ, pk, fu: [...fws].map(([fk, f]) => fk + ':' + K(f)).join(' ') }; return make.apply(this, a); }; // (its arrays hashed before its meshes take them)
  try { city.tallBuilt(j); } finally { delete city.tallMakeGen; }
  const fresh = []; for (const a of city.grid.values()) for (const e of a) if (!seen.has(e)) { seen.add(e); fresh.push(e); }
  const { occ, pk } = P;
  const ob = (o) => JSON.stringify(Object.entries(o).filter(([q]) => !['m', 't', 'tk', 'ti', 'tj', 'ord'].includes(q)).sort());
  const box = (e, p) => JSON.stringify([e, ...['through', 'passage', 'below', 'fixed'].map((q) => !!p[q]), p.dk || '', p.look || null, p.type || '', p.lz ? 'lazy' : p.parts ? p.parts.map((q) => [q.x, q.z, q.ux, q.uz, q.hl, q.hw]) : null]);
  const pkA = (q) => [q.prm, q.rings, q.pts, q.str, q.edges].map((x) => Float64Array.from(x));
  const page = [`meshes ${P.n} ${P.h}`, `relief ${P.rd.length} ${hashArrays([new TextEncoder().encode(P.rd)])}`,
    `furniture ${P.fu}`, `occluders ${occ.map(ob).join('|')}`,
    `far pack ${pk.n} ${hashArrays(pkA(pk))} entries ${pk.t.filter(Boolean).length}`,
    `boxes ${fresh.length} ${hashArrays([new TextEncoder().encode(fresh.map((e) => { const lz = !!Object.getOwnPropertyDescriptor(e, 'parts')?.get; return box([...e].map((v) => +v.toFixed(6)), { through: e.through, passage: e.passage, below: e.below, fixed: e.fixed, dk: e.dk, look: e.look, type: e.type, lz, parts: lz ? null : e.parts }); }).sort().join('|'))])}`];
  const ops = unpack(r.ops), wrd = JSON.stringify(r.M.rd ?? null), wfws = new Map(r.fws);
  const wk = [`meshes ${r.M.n} ${A(r.A)}`, `relief ${wrd.length} ${hashArrays([new TextEncoder().encode(wrd)])}`,
    `furniture ${[...wfws].map(([fk, f]) => fk + ':' + K(f)).join(' ')}`, `occluders ${unpack(r.occ).map(ob).join('|')}`,
    `far pack ${r.pk.n} ${hashArrays(pkA(r.pk))} entries ${r.tIdx.filter((i) => i >= 0).length}`,
    `boxes ${ops.length} ${hashArrays([new TextEncoder().encode(ops.map((o) => box([o.b.cx, o.y0, o.b.cz, o.y1 - o.y0, Math.hypot(o.b.hl, o.b.hw), o.b.ux, o.b.uz, o.b.hl, o.b.hw].map((v) => +v.toFixed(6)), o.p)).sort().join('|'))])}`];
  const d = page.findIndex((s, i) => s !== wk[i]);
  T.check(`tall group ${k} (${recs.length} records, ${rounds} round(s)): the worker's == the page's`, d < 0, d >= 0 ? `page ${page[d].slice(0, 300)} / worker ${wk[d].slice(0, 300)}` : '');
  if (crossOriginIsolated) T.check(`tall group ${k}: the worker read its ground itself (no heights asked)`, rounds === 0, rounds ? `${rounds} round(s) of asking` : '');
  return `${k}: ${recs.length} records, ${P.n} vertices, ${fresh.length} boxes, ${rounds} round(s) of ground (${nLy} layout points, ${onLy} on it; ${nWp} under passages; layout ${city.layoutOn() ? 'on' : 'off'})`;
}

// The tall groups' build order and the lane's hand-over (realCity.js tallNext / tallRank / tallMine), counts and order, no timing:
// the first N groups sent are the N ranked nearest the camera (in front first), and the lane is a tall group's whenever no low tile
// could be sent (no idle worker with a group waiting behind a low tile that is waiting for ground)
export function tallOrderCheck(T, n = 6) {
  const city = T.F.world.towns?.city, todo = city?.tallTodo;
  if (!city || !todo?.length || !city.ov || !city.cw()) { T.check('tall order: groups to order and the baked setbacks', true, 'none (skipped)'); return; }
  const H = city.city.hdr, S = 2 * H.tile, ac = T.F.ac.x, keep = { q: city.tallQ, send: city.tallSend, at: city.camAt, dir: city.camDir, job: city.tallJob, turn: city.tallTurn, can: city.lowCan, claim: Object.getOwnPropertyDescriptor(city.cwL, 'claim') };
  const sent = [], at = { x: ac.x, z: ac.z }, dir = [1, 0], ctr = ([k]) => { const [gi, gj] = k.split(',').map(Number); return [H.x0 + (gi + 0.5) * S, H.z0 + (gj + 0.5) * S]; };
  try {
    city.camAt = at; city.camDir = dir; city.tallJob = null; city.tallQ = [...todo].reverse();
    city.tallSend = (j) => { sent.push(j[0]); }; city.cwL.claim = () => ({});
    for (let i = 0; i < n; i++) city.tallNext();
    const want = [...todo].sort((a, b) => city.tallRank(...ctr(a)) - city.tallRank(...ctr(b))).slice(0, n).map((j) => j[0]);
    T.check(`the first ${n} tall groups sent are the ${n} nearest the camera, in front first`, sent.join() === want.join(), `sent ${sent.join(' ')}; want ${want.join(' ')}`);
    T.check('the groups sent are in view first: the first sent is not behind the camera when one is ahead', (() => { const [x, z] = ctr([sent[0]]), c = (x - at.x) * dir[0] + (z - at.z) * dir[1]; return c > 0 || !todo.some((j) => { const [a, b] = ctr(j); return (a - at.x) * dir[0] + (b - at.z) * dir[1] > 0; }); })());
    if (city.cwL.lanes.length === 1) {
      city.tallTurn = false; city.lowCan = false; const idle = city.tallMine();
      city.lowCan = true; const waits = city.tallMine(); city.tallTurn = true; const turn = city.tallMine();
      T.check('the lane is a tall group\'s when no low tile can be sent (never idle behind one), and in turn when one can', idle === true && waits === false && turn === true, JSON.stringify({ idle, waits, turn }));
    }
  } finally {
    city.tallQ = keep.q; city.tallSend = keep.send; city.camAt = keep.at; city.camDir = keep.dir; city.tallJob = keep.job; city.tallTurn = keep.turn; city.lowCan = keep.can;
    if (keep.claim) Object.defineProperty(city.cwL, 'claim', keep.claim); else delete city.cwL.claim;
  }
}
