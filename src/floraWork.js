// Flora's cells in the stream pool (#404 step 5; pool.js streamWorker.js hosts it). floraWorker() -> handle(message) ->
// [reply, transfer list] or null. A cell's trees as the page makes them (floraGen.js genCellData, the same code), with
// what it reads made here from shared data:
//  - heights: ground.js Ground (the layout's active chunks too: 'ground', 'chunk', 'drop', in order with the jobs). Past
//    the core it has none (NaN): that cell goes back to the page whole ({ key, page }).
//  - near a road: ground.js nearRoadIn over World.roadHash (its arrays shared)
//  - paving: Ground.kindAt (the layout chunks' triangle kinds, shared)
//  - forest: the real place's mapped forests (realworld.js forest: its cover raster, shared), the noise outside them
//    (World.forestAt at a real place)
//  - species: floraBiome.js biome, their variants' ids as the page numbered them
// What it leaves to the page (flora.js fwInstall): Flora's bare mask (a chain of the place's own tests: its pavements, a
// plaza, a stunt site, a marina's foot) and real rivers (realworld.js waterAt). Each is a pure rejection after every
// random draw of its candidate, so the page dropping a candidate's instances afterwards gives exactly the page's cell:
// each instance comes back with its candidate's number (cid, -1: a fixed tree, never rejected by them).
// At the real places (every place: their towns sent; World.forestAt the noise; no baked hydrology: landAt all zeros).
//  'init'  { seed, wl (the water level), biome: { id, snowline }, vars (each group's variants' ids), T: { base, cand },
//          fl: null or { h (loc.flora.h's source: the same function, so the same bits), wl }, keep (airportGround.js
//          KEEP_PARTS), towns ([{ c: { x, z }, size }]: World.net's), roads (World.roadHash), cover (null or realworld.js cover: { x0, z0, size, n, d }) }
//  'cells' { id, cells: [{ ci, cj, key, d, dense, only (its fixed trees only), extra (the cell's injected trees or null), exFar (how many of them are far, or null: all) }] }
//          -> { id, outs: [{ key, dense, only, data, n, nBase, y0, y1, cid } | { key, dense, only, page: true }] }
import { genCellData, grassCell } from './floraGen.js';
import { biome } from './floraBiome.js';
import { makeNoise, smoothstep } from './noise.js';
import { Ground, nearRoadIn } from './ground.js';
import { WG } from './workerGround.js';
import { KIND } from './layout/format.js';

const PAGE = { page: true };
export function floraWorker() {
  let W = null, Fl = null, G = null, roads = null, gr = null;
  const g = () => G || WG.G; // (its own, given by a 'ground' (in place, a test's worker), or the worker's one: workerGround.js)
  const sampleGrid = (x, z) => { const gg = g(), y = gg ? gg.sampleGrid(x, z) : NaN; if (y !== y) throw PAGE; return y; };
  const paved = { on: true, pavedAt: (x, z) => { const k = g().kindAt(x, z); return k >= KIND.tarmac && k !== KIND.out; }, kindAt: (x, z) => g().kindAt(x, z) };

  function init(m) {
    const noise = makeNoise(m.seed), C = m.cover;
    roads = m.roads;
    // (as realworld.js forest, then World.forestAt at a real place: Flora.forestAt's order)
    const forest = (x, z) => {
      if (C) { const n = C.n, i = Math.floor((x - C.x0) / C.size * n), j = Math.floor((z - C.z0) / C.size * n);
        if (!(i < 0 || j < 0 || i >= n || j >= n)) { const v = C.d[j * n + i]; return v <= 1 ? 0 : (v - 1) / 254; } }
      return smoothstep(-0.02, 0.18, noise.fbm(x / 260 + 7, z / 260, 3));
    };
    const fl = m.fl ? { h: new Function('return (' + m.fl.h + ')')(), wl: m.fl.wl } : null; // (the place's own function, made again from its text: the same arithmetic)
    W = {
      noise, waterLevel: m.wl, loc: { seed: m.seed, desert: false, flora: fl }, net: { towns: m.towns, fields: [] },
      sampleGrid, nearRoad: (x, z, d) => nearRoadIn(roads, x, z, d), layout: null, landAt: null, real: null,
    };
    const groups = biome(m.biome, m.wl);
    groups.forEach((g, k) => { g.vars = m.vars[k].map((idx) => ({ idx })); });
    const kinds = {}; for (const g of groups) if (g.kind) kinds[g.kind] = g;
    Fl = { forestAt: forest, sharp: !!m.sharp, bare: null, extra: new Map(), groups, T: m.T, kinds, keep: m.keep, cid: null };
    gr = m.grass; // (grass: { per, desert, straw, snowline }, or null: none at this quality)
  }

  function cells(m) {
    W.layout = g() && g().chunks.size ? paved : null; // (the page's layout.on: once it has a chunk; off it, kindAt -1: not paved)
    const outs = [], tr = [];
    for (const c of m.cells) {
      Fl.extra = c.extra ? new Map([[c.key, c.extra]]) : new Map(); Fl.exFar = c.exFar != null ? new Map([[c.key, c.exFar]]) : null; Fl.cid = [];
      try {
        const r = genCellData(W, Fl, c, c.dense), cid = Int32Array.from(Fl.cid);
        outs.push({ key: c.key, dense: c.dense, only: !!c.only, data: r.data, n: r.n, nBase: r.nBase, nRest: r.nRest, y0: r.y0, y1: r.y1, cid, ys: r.ys }); tr.push(r.data.buffer, cid.buffer, r.ys.buffer);
      } catch (e) { if (e !== PAGE) throw e; outs.push({ key: c.key, dense: c.dense, only: !!c.only, page: true }); }
    }
    Fl.cid = null;
    return [{ id: m.id, outs }, tr];
  }

  // grass cells (flora.js GroundCover: genIn's corners' colours and forest sent with each): the page's own tests left
  // out (water, bare, runway), each instance's (x, z) back for them
  function tufts(m) {
    const outs = [], tr = [];
    for (const c of m.cells) {
      try {
        const o = grassCell(W, c.ci, c.cj, { cc: c.cc, F: c.F, per: gr.per, desert: gr.desert, straw: gr.straw, snowline: gr.snowline, water: null, bare: null, runway: null, xz: true });
        outs.push({ key: c.key, ci: c.ci, cj: c.cj, ...o }); for (const k of ['g', 'gc', 'e', 'ec', 'f', 'fc']) tr.push(o[k].buffer); tr.push(o.xz.g.buffer, o.xz.e.buffer, o.xz.f.buffer);
      } catch (e) { if (e !== PAGE) throw e; outs.push({ key: c.key, ci: c.ci, cj: c.cj, page: true }); }
    }
    return [{ id: m.id, tufts: true, outs }, tr];
  }

  return (m) => {
    try {
      if (m.type === 'forget') { W = Fl = G = roads = gr = null; return null; } /* (its World gone, pool.js forget: the next World's init sets them again) */
      if (m.type === 'init') { init(m); G = null; return null; }
      if (m.type === 'ground') { G = new Ground(m.data); for (const c of m.chunks) G.addChunk(c); return null; }
      if (m.type === 'chunk') { G?.addChunk(m.c); return null; }
      if (m.type === 'drop') { G?.dropChunk(m.ix, m.iz); return null; }
      if (m.type === 'cells') return cells(m);
      if (m.type === 'tufts') return tufts(m);
      return null;
    } catch (err) { return [{ id: m.id, err: String(err?.stack || err) }, []]; }
  };
}
