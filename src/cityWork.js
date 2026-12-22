// The city worker's work (#402: cityWorker.js runs it in a worker; realCity.js runs the very same code in place, under the
// test stepper: InlineWorker). cityWorker() -> handle(message) -> [reply, transfer list] or null.
// Builds a city's low tiles off the main thread (realCity.js CityScenery: lowJob), with the code that builds them on the
// page (cityBuild.js CityBuilder.lowRecords), so the same bytes come out. A tile in two steps:
//  'foot'  in: the tile, the records of the city tiles round it this worker hasn't got yet (each a city.bin slice at
//          its own offset), the tile's building lines (a road index's segments, flat), whether the layout's surface is
//          what buildings stand on, the marina's patch, the facade programs the page has made since. Works out every
//          building's footprint (setback.js: off the streets) and out: the footprints' corners whose ground it needs.
//  'build' in: those corners' heights (the layout's, and the World's under a passage). Builds the tile and out: each
//          cell's writer's arrays, the roof furniture's, the occluders, the collision boxes (as made, in order: the
//          page makes them again, CityScenery.lowArrive), what the stats counted, the facade programs it made.
// And the tall buildings' far copies (CityScenery.farSend), with the code that makes them on the page (cityBuild.js farRun):
//  'tall'  in: a tall group left till after the start (realCity.js tallSend): its records (tallest first), the records of
//          the tiles round it this worker hasn't got, their baked setbacks' tapes, the facade programs made since. Built
//          with the ground it hasn't got unknown (tallRecords: building() as the page builds it); out, the points whose
//          ground it needs (ask: layoutY's, worldY's), or, a tape it couldn't follow (it can't work the roads out: no
//          index here), page: the page builds the group.
//  'tallh' in: those points' ground. Built again (asks again if new points came up), out: the group's writer, its cells'
//          index runs, levels, roof furniture, occluders, far pack (its collision entries by their place in ops), the
//          collision boxes as made (ops), the stats, the facade programs made.
//  'far'   in: a batch of jobs (each one's records, its cell), their groups' room (as it will be once the page has
//          finished what it has back), the facade programs made since; a group's pack and index the first time (kept
//          till its last job: drop). Out, each job's: its own vertices, its triangles over the group's vertices (a cell's
//          sorted by sector: cityBuild.js farOut), its runs, for the page to finish (CityScenery.farFinish).
// Given the ground (#404: 'ground', ground.js Ground.data(), shared memory; then 'chunk' / 'drop' as the baked layout's
// chunks go active and are dropped, in order with the jobs) it reads those heights itself, bit for bit as the page's
// layoutY (the layout's surface) and worldY (World.sampleGrid): a low tile in one round ('foot' builds it straight
// away: its reply is 'build''s), a tall group with nothing to ask. It asks only where its Ground has no ground (NaN:
// past the core, the page's streamed terrain tiles).
// The records are kept in one buffer the size of city.bin's, filled tile by tile (the pages a tile's records are in:
// what's never sent is never written, so never takes memory).
import { CityBuilder, readRec, area2, farRun, farOut, farDone, MeshW, FurnK, FACADE_CUT, FAR_WALLS } from './cityBuild.js';
import { reliefJob } from './relief.js';
import { skyMerge } from './skyline.js';
import { indexSegs } from './setback.js';
import { Facades, withFacades } from './facades.js';
import { packWriter, packFurn, packOps, packStats } from './cityMsg.js';
import { Ground } from './ground.js';
import { WG } from './workerGround.js';
import { assembleTall, NEAR_PIECES } from './tallAssemble.js';
import { pack, unpack } from './numPack.js';

const SEG = 10; // (numbers a building-line segment: setback.js indexSegs)

class WorkerCity extends CityBuilder {
  constructor(m) {
    const buf = new ArrayBuffer(m.n * 2), city = { hdr: m.hdr, U: new Uint16Array(buf), S: new Int16Array(buf) };
    super(city, m.qn, { masts: m.masts, hole: m.hole, helipads: m.helipads, water: m.water });
    this.coreCut = !!m.cut; FACADE_CUT.lean = this.coreCut; if (m.pieces) NEAR_PIECES.k = m.pieces; if (m.farWalls != null) FAR_WALLS.on = !!m.farWalls; /* (#642 lod-far: the page's switch, cityBuild.js FAR_WALLS) */ /* (New mode's wall cut: cityBuild.js MeshW.cutWall; lean: the far copies' writers, farRun) */
    this.dens = new Map(m.dens); // (the page's: dense() counts every tile's tall records, and this has only some tiles)
    this.have = new Set(); this.feet = null; this.hy = null; this.hw = null; this.ops = null;
  }
  layoutOn() { return this.lyOn; }
  // (a tall group's round, miss: a height it hasn't got asked for, and 0 meanwhile, not NaN: building() stops at a
  // footprint's first corner off the layout, so NaN would ask for one corner a round)
  layoutY(x, z) { if (this.G) return this.G.layoutAt(x, z); const k = x + ',' + z, y = this.hy.get(k); if (y !== undefined) return y; if (!this.miss) return NaN; if (!this.miss.seen.has('l' + k)) { this.miss.seen.add('l' + k); this.miss.ly.push(x, z); } return 0; }
  worldY(x, z) { if (this.G) { const y = this.G.sampleGrid(x, z); if (y === y) return y; } const k = x + ',' + z, y = this.hw.get(k); if (y !== undefined) return y; if (!this.miss) return NaN; if (!this.miss.seen.has('w' + k)) { this.miss.seen.add('w' + k); this.miss.wp.push(x, z); } return 0; }
  marinaPatch() { return this.patch; }
  restore(t) { t.re = true; }
  lazyBoxes(t, P, holes, q, fit, one, exact, bt) { t.lz = [P, holes, q, fit, one, exact]; if (bt) t.lzT = bt.i + ',' + bt.j; } // (bt: the tile they're worked out for; a low tile's own)
  linesOf() { return this.J; }
  // the footprints worked out in 'foot', for 'build' (footprintOf's counters counted once)
  tap(k, f) { this.tapKey = k; return super.tap(k, f); } // (which answer it was after: a tall group's tape miss, tallRun)
  footprint(R, tall) { return (this.lastFoot = this.feet && this.feet.has(R.o) ? this.feet.get(R.o) : this.footprintOf(R, tall)); }
  // a collision box: kept for the page (it makes it again, in this order), not in a grid here
  addBox(b, y0, y1, tileKey) {
    const t = [b.cx, y0, b.cz, y1 - y0, Math.hypot(b.hl, b.hw), b.ux, b.uz, b.hl, b.hw];
    t.solid = true; t.tile = tileKey; this.ops.push({ t, b: { cx: b.cx, cz: b.cz, ux: b.ux, uz: b.uz, hl: b.hl, hw: b.hw }, y0, y1, tile: tileKey });
    return t;
  }
  // which supIndex tiles' records are in (a tile not sent can't be indexed: the page sends every tile round the tile's box)
  supIndex(i, j) { const k = i + ',' + j; if (this.tiles.has(k) && !this.have.has(k)) throw new Error('city worker: tile ' + k + ' not sent'); return super.supIndex(i, j); }
  // the stats a tile's build adds to (counted from zero each tile: the page adds them up)
  zero() {
    this.setbacks = { cut: 0, dropped: 0, through: 0, ms: 0 }; this.footStats = { n: 0, irr: 0, boxes: 0, max: 0, ms: 0, lazy: 0, load: 0 };
    this.roofStats = { flat: 0, tanks: 0, bulkheads: 0, plant: 0, units: 0, hatches: 0, cake: 0, screen: 0, copper: 0, flood: 0, crownBox: 0, rParapet: 0, rCornice: 0, rBracket: 0, rLedge: 0, rSill: 0, rSign: 0, rAwning: 0, rCanopy: 0, rBulk: 0, rCrown: 0, rStoop: 0, rEscape: 0, rEscBox: 0, rTower: 0, cells: {}, cols: new Set() };
    this.grounded = 0; this.nested = 0; this.kiosks = 0; this.passages = []; this.gf = { front: 0, ground: 0, parts: 0, miss: [] };
  }
}

export function cityWorker() {
  let C = null, G = null; // the city (WorkerCity); the ground (ground.js), once sent
  const F = new Facades(), groups = new Map(); // (F: the page's facade programs, as sent; groups: the tall groups' packs and indices, by the page's id for them)

  // ---- 'foot': the tile's records, lines and footprints
  function foot(m) {
    const U = C.city.U;
    for (const r of m.recs) { U.set(r.data, r.off); C.have.add(r.key); }
    F.sync(m.fac); C.jobF = F.fork(); C.fac0 = F.count; // (the page's programs made since; this job's own on a fork: facades.js)
    const segs = []; for (let k = 0; k < m.segs.length; k += SEG) segs.push(Array.from(m.segs.subarray(k, k + SEG)));
    C.J = indexSegs(segs, m.set); C.J.kept = m.kept; C.roads = C.J;
    C.lyOn = m.lyOn; C.patch = m.patch; C.zero(); C.feet = new Map();
    const t = m.t, R = {}, S = C.city.S, minA = C.qn === 'low' ? 60 : C.qn === 'medium' ? 25 : 0, ly = [], wp = [];
    let o = t.lowOff;
    for (let r = 0; r < t.nLow; r++) { // (lowRecords' walk: the same records, the same footprints)
      readRec(U, S, o, C.q, ...C.tileCentre(t.i, t.j), R); o = R.next;
      if (C.skipped(R)) continue;
      if (minA && Math.abs(area2(R.P)) < minA) break;
      const fp = withFacades(C.jobF, () => C.footprintOf(R, false)); C.feet.set(R.o, fp);
      if (!fp) continue;
      if (C.lyOn) for (const p of fp.P) ly.push(p[0], p[1]);
      if (fp.pass?.length) for (const p of fp.P) wp.push(p[0], p[1]);
    }
    const L = Float64Array.from(ly), W = Float64Array.from(wp);
    const GG = C.G; if (GG) { let all = true; for (let k = 0; k < W.length && all; k += 2) { const y = GG.sampleGrid(W[k], W[k + 1]); all = y === y; } // (its ground all here: built now, one round)
      if (all) return build({ id: m.id, t: m.t, ly: new Float64Array(0), wp: new Float64Array(0), hy: new Float64Array(0), hw: new Float64Array(0) }, true); }
    return [{ id: m.id, ly: L, wp: W }, [L.buffer, W.buffer]];
  }

  // ---- 'build': the tile, as lowRecords builds it
  function build(m, one = false) {
    const at = (pts, h) => { const M = new Map(); for (let k = 0; k < h.length; k++) M.set(pts[k * 2] + ',' + pts[k * 2 + 1], h[k]); return M; };
    C.hy = at(m.ly, m.hy); C.hw = at(m.wp, m.hw); C.ops = [];
    const t = m.t, st = { o: t.lowOff, r: 0, cells: new Map() };
    withFacades(C.jobF, () => C.lowRecords(t, st, () => true));
    const tr = [], ck = new Map(), cells = [];
    for (const [k, M] of st.cells) { ck.set(M, k); cells.push(packWriter(M, tr, { ck: k })); }
    const fw = st.fw ? packFurn(st.fw, tr) : null;
    const ops = packOps(C.ops, (h) => (h === st.fw?.box ? 'box' : h === st.fw?.tank ? 'tank' : ck.get(h)), tr), stats = packStats(C);
    const fac = C.jobF.list(C.fac0); // (the programs this tile made, in order: ids from NCELL + fac0)
    C.feet = C.hy = C.hw = C.ops = C.jobF = null;
    return [{ id: m.id, cells, fw, occ: st.occ || [], ops, stats, fac, fac0: C.fac0, one }, tr];
  }

  // ---- 'tall', 'tallh': a tall group (realCity.js tallSend, tallArrive)
  const TAPE_MISS = new Error('city worker: a tape it can\'t follow'), NO_ROADS = new Proxy({}, { get() { throw TAPE_MISS; } }); // (in a tall group: no road index here)
  function tall(m) {
    const U = C.city.U;
    for (const r of m.data) { U.set(r.data, r.off); C.have.add(r.key); }
    F.sync(m.fac); C.fac0 = F.count;
    C.ov = { tapes: unpack(m.tapes) }; C.lyOn = m.lyOn; C.patch = m.patch; C.roads = NO_ROADS; C.J = null; C.curLines = null;
    C.tjob = { F: F.fork(), id: m.id, cx: m.cx, cz: m.cz, recs: unpack(m.recs).map((r) => ({ ...r, t: C.tiles.get(r.tk) })) };
    C.hy = new Map(); C.hw = new Map();
    return tallRun();
  }
  function tallh(m) {
    if (C.tjob?.id !== m.id) return null;
    for (let k = 0; k < m.hy.length; k++) C.hy.set(m.ly[k * 2] + ',' + m.ly[k * 2 + 1], m.hy[k]);
    for (let k = 0; k < m.hw.length; k++) C.hw.set(m.wp[k * 2] + ',' + m.wp[k * 2 + 1], m.hw[k]);
    return tallRun();
  }
  // the group built with the ground known so far: what it still needs, or all of it
  function tallRun() {
    const j = C.tjob; C.zero(); C.ovStats = { used: 0, miss: 0, left: 0 }; C.ops = []; C.miss = { ly: [], wp: [], seen: new Set() };
    const M = C.cellWriter(j.cx, j.cz, 16384); let G;
    try { G = withFacades(j.F, () => C.tallRecords(M, j.recs)); } catch (e) { if (e !== TAPE_MISS) throw e; const why = `record ${C.curOrd} (${C.tp ? 'its tape has no ' + C.tapKey : 'no tape'})`; C.tjob = C.miss = null; return [{ id: j.id, tall: true, page: true, why }, []]; }
    const miss = C.miss; C.miss = null;
    if (miss.ly.length || miss.wp.length) { const ly = Float64Array.from(miss.ly), wp = Float64Array.from(miss.wp); return [{ id: j.id, tall: true, ask: true, ly, wp }, [ly.buffer, wp.buffer]]; }
    const tr = [], pk = farDone(G.pk), A = C.coreCut && M.n ? assembleTall(M, G.lv, G.cells, G.ckOf, pk, tr) : null, Mo = A ? { cx: M.cx, cz: M.cz, n: M.n, rd: M.rd } : packWriter(M, tr); // (New mode: its meshes worked out here, tallAssemble.js, and only what the page needs of the writer)
    const names = new Map([[M, 'M']]), fws = [];
    for (const [fk, fw] of G.fws) { names.set(fw.box, 'b:' + fk); names.set(fw.tank, 't:' + fk); fws.push([fk, packFurn(fw, tr)]); }
    const at = new Map(C.ops.map((o, i) => [o.t, i]));
    const ops = packOps(C.ops, (h) => names.get(h), tr);
    const tIdx = G.pk.t.map((e) => (e ? at.get(e) ?? -1 : -1)); delete pk.t;
    tr.push(pk.prm.buffer, pk.rings.buffer, pk.pts.buffer, pk.str.buffer, pk.edges.buffer);
    const occ = G.occ.map((ob) => { const { t, ...o } = ob; return { ...o, tk: t.i + ',' + t.j }; }), occP = pack(occ, tr);
    const stats = packStats(C, true);
    const fac = j.F.list(C.fac0), out = { id: j.id, tall: true, M: Mo, A, ...(A ? {} : { lv: G.lv, cells: [...G.cells], ckOf: [...G.ckOf] }), fws, occ: occP, ops, pk, tIdx, n: G.n, stats, fac, fac0: C.fac0 };
    C.tjob = C.ops = C.hy = C.hw = null; C.roads = null; C.ov = null;
    return [out, tr];
  }

  // ---- 'far': a batch of far jobs, all of it (each group's room filling as the page's will: a job's copies after the last's)
  function far(m) {
    F.sync(m.fac); const FJ = F.fork(); // (far copies make no programs of their own: a fork anyway, so nothing could reach the mirror)
    for (const g of m.groups) { if (g.data) groups.set(g.gid, g.data); const G = groups.get(g.gid); if (!G) throw new Error('city worker: far group ' + g.gid + ' not sent'); G.base = g.base; }
    const outs = [], tr = [];
    for (const job of m.jobs) {
      const G = groups.get(job.gid), j = { ...job, k: 0 }, over = withFacades(FJ, () => farRun(G, G.I, 0, job.size, j, () => true)), M = j.F, n = M.n; // (in the job's own slot: realCity.js farSlots)
      const o = farOut(j, G.I, G.base + job.off);
      o.F = { n, pos: M.pos.slice(0, n * 3), nor: M.nor.slice(0, n * 3), uv: M.uv.slice(0, n * 2), col: M.col.slice(0, n * 3), atl: M.atl.slice(0, n * 4) }; o.runs = j.runs; o.over = over;
      tr.push(o.F.pos.buffer, o.F.nor.buffer, o.F.uv.buffer, o.F.col.buffer, o.F.atl.buffer, ...(o.K ? [o.K.buffer, o.off.buffer] : [o.J.buffer]));
      outs.push(o);
    }
    for (const g of m.groups) if (g.drop) groups.delete(g.gid);
    return [{ id: m.id, far: true, outs }, tr];
  }

  // ---- 'rel': buildings' relief (realCity.js relSend): each job a cell's (relief.js reliefJob: its buildings, each
  // with its levels by its sub-cell's distance), its mesh's arrays as drawn back
  // (one batch at a time, REL_BATCH buildings or so)
  function rel(m) {
    const RS = {}, R = new Proxy(RS, { get: (t, k) => t[k] ?? 0 }), outs = [], tr = [];
    for (const j of m.jobs) { const [o, t] = reliefJob(j, R, MeshW, FurnK); outs.push(o); tr.push(...t); }
    return [{ id: m.id, rel: true, outs, RS }, tr];
  }

  return (m) => {
    try {
      if (m.type === 'rel') return rel(m); // (needs nothing the init sends)
      if (m.type === 'forget') { C = null; G = null; groups.clear(); return null; } /* (its World gone, pool.js forget: the next city's init starts afresh; F stays, as the page's table) */
      if (m.type === 'init') { C = new WorkerCity(m); F.sync(m.fac); groups.clear(); G = null; return null; }
      if (m.type === 'ground') { G = new Ground(m.data); for (const c of m.chunks) G.addChunk(c); C.G = G; return null; }
      if (m.type === 'chunk') { G?.addChunk(m.c); return null; }
      if (m.type === 'drop') { G?.dropChunk(m.ix, m.iz); return null; }
      if (m.type === 'sky') { const r = skyMerge(m.parts, m.pq); return [{ id: m.id, sky: true, ...r }, [r.pos.buffer, r.nor.buffer, r.uv.buffer, r.col.buffer, r.atl.buffer, r.dmg.buffer, r.idx.buffer, r.at.buffer, r.box.buffer]]; } // (a block of the far skyline's: skyline.js)
      if (C) C.G = G || WG.G; // (its own ground, or the worker's one: workerGround.js) // (a pool worker is kept between flights: a new city's init starts it afresh; F only grows, as the page's table)
      return (m.type === 'far' ? far(m) : m.type === 'tall' ? tall(m) : m.type === 'tallh' ? tallh(m) : m.type === 'foot' ? foot(m) : build(m)) || null;
    } catch (err) { if (C) C.tjob = C.miss = C.jobF = null; return [{ id: m.id, far: m.type === 'far', sky: m.type === 'sky', rel: m.type === 'rel', tall: m.type === 'tall' || m.type === 'tallh', err: String(err?.stack || err) }, []]; }
  };
}
