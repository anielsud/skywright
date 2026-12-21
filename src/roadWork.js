// The road worker's work (#402: roadWorker.js runs it in a worker; roads.js runs the very same code in place, under the
// test stepper: InlineWorker). roadWorker() -> handle(message) -> [reply, transfer list] or null.
// Builds a city's road tiles' ribbons off the main thread (roads.js buildRoadMeshes: tileGen), with the code that builds
// them on the page (roadBuild.js roadMesher), so the same bytes come out. A tile in rounds:
//  'tile'    in: its roads (those this worker hasn't got: their points and what their ribbons read), their junctions
//            (junctionPoints), the junction boxes round them it hasn't got (boxMark). Builds them with the ground
//            unknown and out: the points whose ground it needs (ask). In a city a ribbon's points don't depend on the
//            ground's heights, so one round is enough; if they did, it would ask again.
//  'heights' in: those points' ground (World.sampleGrid, on the page). Builds them again and out: each material's
//            geometry, merged (as mergeGeometries merges: its attributes in the first one's order, the indices run on).
// Given the ground (#404: 'ground', ground.js Ground.data(), shared memory; then 'chunk' / 'drop' as the baked layout's
// chunks go active and are dropped, in order with the jobs) it reads its heights itself, bit for bit as the page's
// World.sampleGrid: a tile in one round. It asks only where its Ground has none (NaN: past the core, the page's
// streamed terrain tiles).
import { V3 } from './math3.js'; // (no three.js in the worker, #401)
import { roadMesher } from './roadBuild.js';
import { Ground } from './ground.js';
import { WG } from './workerGround.js';

const PAGE = { page: true };
export function roadWorker() {
  const roads = new Map(), Js = new Map(), boxes = [];
  let cfg = null;
  let M = null, G = null, Gown = null, job = null, known = null, miss = null, seen = null, pending = null;

  const hooks = {
    // the ground: known (answered by the page) or asked for
    sampleGrid(x, z) { if (G) { const y = G.sampleGrid(x, z); if (y === y) return y; } const k = x + ',' + z, h = known.get(k); if (h !== undefined) return h; if (!seen.has(k)) { seen.add(k); miss.push(x, z); } return 0; },
    // the baked grid's height (skirts: off a city), from the ground; where it has none (past the core) the tile goes
    // back to the page whole (PAGE: its reply { id, page })
    meshH(x, z) { const y = G ? G.meshH(x, z) : NaN; if (y === y) return y; throw PAGE; },
    RS: null, // (overlaps: off a city; the ground's road surface, set with it)
    style: (rd) => rd.style,
    J: (k) => Js.get(k),
    add(key, g) { let L = pending.get(key); if (!L) pending.set(key, (L = [])); L.push(g); },
  };

  // a road as sent (its points as numbers): its points Vector3s again (junctionPoints clones and lerps them)
  function road(r) {
    const P = r.pts, pts = []; for (let i = 0; i < P.length; i += 3) pts.push(new V3(P[i], P[i + 1], P[i + 2]));
    return { ...r, pts };
  }

  // the geometries of one material merged: attributes in the first one's order, each concatenated; the indices run on
  function merge(gs) {
    const names = Object.keys(gs[0].attributes), out = { attrs: [], index: null }, tr = [];
    for (const name of names) {
      const s = gs[0].attributes[name].itemSize; let n = 0; for (const g of gs) n += g.attributes[name].array.length;
      const A = new Float32Array(n); let o = 0; for (const g of gs) { A.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      out.attrs.push([name, A, s]); tr.push(A.buffer);
    }
    let n = 0; for (const g of gs) n += g.index.count;
    const I = new Uint32Array(n); let o = 0, v = 0;
    for (const g of gs) { const X = g.index.array; for (let k = 0; k < X.length; k++) I[o + k] = X[k] + v; o += X.length; v += g.attributes.position.count; }
    out.index = I; tr.push(I.buffer);
    return [out, tr];
  }

  // the tile's roads built with the ground known so far: what it still needs, or its geometry
  function run() {
    miss = []; seen = new Set(); pending = new Map();
    for (const k of job.ks) M.roadMesh(roads.get(k), k);
    if (miss.length) { const ask = Float64Array.from(miss); return [{ id: job.id, ask }, [ask.buffer]]; }
    const geos = [], tr = [];
    for (const [key, gs] of pending) { const [g, t] = merge(gs); geos.push([key, g]); tr.push(...t); }
    for (const k of job.ks) { roads.delete(k); Js.delete(k); } // (a road is its tile's only: built once)
    const id = job.id; job = known = miss = seen = pending = null;
    return [{ id, geos }, tr];
  }

  // the ground it reads: its own, or the worker's one; a new one: the mesher made again with its road surface, the boxes
  // it has had added again
  function useGround() {
    const g = Gown || WG.G; if (g === G) return;
    G = g; hooks.RS = G ? G.rs : null; M = roadMesher({ ...cfg, junctions: [] }, hooks); M.addBoxes(boxes);
  }

  return (m) => {
    try {
      if (m.type === 'forget') { roads.clear(); Js.clear(); boxes.length = 0; G = null; Gown = null; hooks.RS = null; job = known = miss = seen = pending = null; M = null; return null; } /* (its World gone, pool.js forget: the next place's init makes the mesher again) */
      if (m.type === 'init') { cfg = m.cfg; roads.clear(); Js.clear(); boxes.length = 0; G = null; Gown = null; hooks.RS = null; job = null; M = roadMesher({ ...cfg, junctions: [] }, hooks); return null; } // (a pool worker is kept between flights: a place's init starts it afresh)
      if (m.type === 'ground') { Gown = new Ground(m.data); for (const c of m.chunks) Gown.addChunk(c); useGround(); return null; } // (its own: in place, a test's worker)
      if (m.type === 'chunk') { Gown?.addChunk(m.c); return null; }
      if (m.type === 'drop') { Gown?.dropChunk(m.ix, m.iz); return null; }
      useGround(); // (else the worker's one, workerGround.js: the mesher made again if it's a new one)
      if (m.type === 'tile') {
        for (const r of m.roads) roads.set(r.k, road(r));
        for (const [k, L] of m.J) Js.set(k, L);
        const bs = m.boxes.map((B) => ({ ...B, ks: new Set(B.ks) })); M.addBoxes(bs); boxes.push(...bs);
        job = { id: m.id, ks: m.ks }; known = new Map();
      } else if (m.type === 'heights') {
        if (job?.id !== m.id) return null;
        for (let k = 0; k < m.h.length; k++) known.set(m.pts[k * 2] + ',' + m.pts[k * 2 + 1], m.h[k]);
      }
      return run();
    } catch (err) {
      if (err === PAGE) { for (const k of job.ks) { roads.delete(k); Js.delete(k); } const id = job.id; job = known = miss = seen = pending = null; return [{ id, page: true }, []]; }
      job = null; return [{ id: m.id, err: String(err?.stack || err) }, []];
    }
  };
}
