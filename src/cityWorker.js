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
//  'far'   in: a batch of jobs (each one's records, its cell), their groups' room (as it will be once the page has
//          finished what it has back), the facade programs made since; a group's pack and index the first time (kept
//          till its last job: drop). Out, each job's: its own vertices, its triangles over the group's vertices (a cell's
//          sorted by sector: cityBuild.js farOut), its runs, for the page to finish (CityScenery.farFinish).
// The records are kept in one buffer the size of city.bin's, filled tile by tile (the pages a tile's records are in:
// what's never sent is never written, so never takes memory).
import { CityBuilder, readRec, area2, farRun, farOut } from './cityBuild.js';
import { indexSegs } from './setback.js';
import { facadeSync, facadeTable } from './facades.js';

const SEG = 10; // (numbers a building-line segment: setback.js indexSegs)
let C = null; // the city (WorkerCity)

class WorkerCity extends CityBuilder {
  constructor(m) {
    const buf = new ArrayBuffer(m.n * 2), city = { hdr: m.hdr, U: new Uint16Array(buf), S: new Int16Array(buf) };
    super(city, m.qn, { masts: m.masts, hole: m.hole, helipads: m.helipads });
    this.dens = new Map(m.dens); // (the page's: dense() counts every tile's tall records, and this has only some tiles)
    this.have = new Set(); this.feet = null; this.hy = null; this.hw = null; this.ops = null;
  }
  layoutOn() { return this.lyOn; }
  layoutY(x, z) { return this.hy.get(x + ',' + z) ?? NaN; }
  worldY(x, z) { return this.hw.get(x + ',' + z) ?? NaN; }
  marinaPatch() { return this.patch; }
  restore(t) { t.re = true; }
  lazyBoxes(t, P, holes, q, fit, one, exact) { t.lz = [P, holes, q, fit, one, exact]; }
  linesOf() { return this.J; }
  // the footprints worked out in 'foot', for 'build' (footprintOf's counters counted once)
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
    this.roofStats = { flat: 0, tanks: 0, bulkheads: 0, plant: 0, units: 0, hatches: 0, cake: 0, screen: 0, copper: 0, flood: 0, crownBox: 0, cells: {}, cols: new Set() };
    this.grounded = 0; this.nested = 0; this.kiosks = 0; this.passages = []; this.gf = { front: 0, ground: 0, parts: 0, miss: [] };
  }
}

// ---- 'foot': the tile's records, lines and footprints
function foot(m) {
  const U = C.city.U;
  for (const r of m.recs) { U.set(r.data, r.off); C.have.add(r.key); }
  facadeSync(m.fac); C.fac0 = facadeTable().length;
  const segs = []; for (let k = 0; k < m.segs.length; k += SEG) segs.push(Array.from(m.segs.subarray(k, k + SEG)));
  C.J = indexSegs(segs, m.set); C.J.kept = m.kept; C.roads = C.J;
  C.lyOn = m.lyOn; C.patch = m.patch; C.zero(); C.feet = new Map();
  const t = m.t, R = {}, S = C.city.S, minA = C.qn === 'low' ? 60 : C.qn === 'medium' ? 25 : 0, ly = [], wp = [];
  let o = t.lowOff;
  for (let r = 0; r < t.nLow; r++) { // (lowRecords' walk: the same records, the same footprints)
    readRec(U, S, o, C.q, ...C.tileCentre(t.i, t.j), R); o = R.next;
    if (C.skipped(R)) continue;
    if (minA && Math.abs(area2(R.P)) < minA) break;
    const F = C.footprintOf(R, false); C.feet.set(R.o, F);
    if (!F) continue;
    if (C.lyOn) for (const p of F.P) ly.push(p[0], p[1]);
    if (F.pass?.length) for (const p of F.P) wp.push(p[0], p[1]);
  }
  const L = Float64Array.from(ly), W = Float64Array.from(wp);
  return [{ id: m.id, ly: L, wp: W }, [L.buffer, W.buffer]];
}

// ---- 'build': the tile, as lowRecords builds it
function build(m) {
  const at = (pts, h) => { const M = new Map(); for (let k = 0; k < h.length; k++) M.set(pts[k * 2] + ',' + pts[k * 2 + 1], h[k]); return M; };
  C.hy = at(m.ly, m.hy); C.hw = at(m.wp, m.hw); C.ops = [];
  const t = m.t, st = { o: t.lowOff, r: 0, cells: new Map() };
  C.lowRecords(t, st, () => true);
  const tr = [], ck = new Map(), cells = [];
  for (const [k, M] of st.cells) {
    ck.set(M, k);
    const c = { ck: k, cx: M.cx, cz: M.cz, n: M.n, ni: M.ni, lni: M.lni, late: M.late, seed: M.seed, yg: M.yg, top: M.top,
      pos: M.pos.slice(0, M.n * 3), nor: M.nor.slice(0, M.n * 3), uv: M.uv.slice(0, M.n * 2), col: M.col.slice(0, M.n * 3), atl: M.atl.slice(0, M.n * 4), idx: M.idx.slice(0, M.ni), lidx: M.lidx.slice(0, M.lni) };
    tr.push(c.pos.buffer, c.nor.buffer, c.uv.buffer, c.col.buffer, c.atl.buffer, c.idx.buffer, c.lidx.buffer); cells.push(c);
  }
  const furn = (K) => { const n = K.n, f = { kind: K.kind, n, mx: K.mx.slice(0, n * 16), fi: K.fi.slice(0, n * 4), ca: K.ca.slice(0, n * 3), cb: K.cb.slice(0, n * 3), fl: K.fl.slice(0, n), ex: K.ex.slice(0, n * 6) }; tr.push(f.mx.buffer, f.fi.buffer, f.ca.buffer, f.cb.buffer, f.fl.buffer, f.ex.buffer); return f; };
  const fw = st.fw ? { cx: st.fw.cx, cz: st.fw.cz, box: furn(st.fw.box), tank: furn(st.fw.tank) } : null;
  const wr = (h) => (h === st.fw?.box ? 'box' : h === st.fw?.tank ? 'tank' : ck.get(h));
  const ops = C.ops.map(({ t: e, b, y0, y1, tile }) => {
    const p = {}; for (const k of ['parts', 'below', 'through', 'passage', 'fixed', 'dk', 'look', 'type', 'lz', 're']) if (e[k] !== undefined) p[k] = e[k];
    if (e.rng) p.rng = e.rng.map(([h, s, n]) => [wr(h), s, n]);
    return { b, y0, y1, tile, p };
  });
  const RS = C.roofStats, stats = { setbacks: C.setbacks, footStats: C.footStats, roofStats: { ...RS, cols: [...RS.cols] }, gf: C.gf, grounded: C.grounded, nested: C.nested, kiosks: C.kiosks, passages: C.passages };
  const fac = facadeTable().slice(C.fac0); // (the programs this tile made, in order: ids from NCELL + fac0)
  C.feet = C.hy = C.hw = C.ops = null;
  return [{ id: m.id, cells, fw, occ: st.occ || [], ops, stats, fac, fac0: C.fac0 }, tr];
}

// ---- 'far': a batch of far jobs, all of it (each group's room filling as the page's will: a job's copies after the last's)
const groups = new Map(); // (the tall groups' packs and indices, by the page's id for them)
function far(m) {
  facadeSync(m.fac);
  for (const g of m.groups) { if (g.data) groups.set(g.gid, g.data); const G = groups.get(g.gid); if (!G) throw new Error('city worker: far group ' + g.gid + ' not sent'); Object.assign(G, { used: g.used, room: g.room, base: g.base }); }
  const outs = [], tr = [];
  for (const job of m.jobs) {
    const G = groups.get(job.gid), j = { ...job, k: 0 }, over = farRun(G, G.I, G.used, G.room, j, () => true), M = j.F, n = M.n;
    const o = farOut(j, G.I, G.base + G.used); G.used += n;
    o.F = { n, pos: M.pos.slice(0, n * 3), nor: M.nor.slice(0, n * 3), uv: M.uv.slice(0, n * 2), col: M.col.slice(0, n * 3), atl: M.atl.slice(0, n * 4) }; o.runs = j.runs; o.over = over;
    tr.push(o.F.pos.buffer, o.F.nor.buffer, o.F.uv.buffer, o.F.col.buffer, o.F.atl.buffer, ...(o.K ? [o.K.buffer, o.off.buffer] : [o.J.buffer]));
    outs.push(o);
  }
  for (const g of m.groups) if (g.drop) groups.delete(g.gid);
  return [{ id: m.id, far: true, outs }, tr];
}

self.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === 'init') { C = new WorkerCity(m); facadeSync(m.fac); return; }
    const [out, tr] = m.type === 'far' ? far(m) : m.type === 'foot' ? foot(m) : build(m);
    self.postMessage(out, tr);
  } catch (err) { self.postMessage({ id: m.id, far: m.type === 'far', err: String(err?.stack || err) }); }
};
