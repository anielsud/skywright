// The city worker's work (#402: cityWorker.js and streamWorker.js run it in a worker; realCity.js runs the very same code in
// place, for what the page builds itself and under the test stepper: InlineWorker). cityWorker() -> handle(message) -> [reply,
// transfer list] or null. The building is all compiled (kern/city.cpp, called through cityKern.js): this only says which job, and gets the ground.
//  'init'  the city: its tiles, tier, density map, masts, helipads. The records come tile by tile, with the jobs that first need them (recs).
//  'foot'  a low tile: its building lines (a road index's segments, flat), whether the layout's surface is what buildings stand
//          on, the marina's patch, the facade programs the page has made since. Out (as 'tall', 'build'): its cells' meshes
//          finished (arrays, 16 or 32-bit indices, bounds in columns), the roof furniture's instances, the occluders, the collision
//          boxes (as made, in order: the page makes them, CityScenery.lowArriveGen), what the stats counted, the facade programs it made.
//  'tall'  a tall group (realCity.js tallMsg): its records tallest first and their baked setbacks' tapes, flat. Out: its meshes
//          worked out (kern/cityTall.h), its far pack (its collision entries by their place in ops) and the rest as a low tile's.
//          A tape it couldn't follow and no street lines sent (segs): page: the page builds it, with today's.
//  'build' the heights a job asked for (ask: points the ground here hasn't got; ly the layout's, wp the World's): the job goes on.
//  'far'   a batch of far copies (each one's records, its cell), their groups' room (as it will be once the page has finished
//          what it has back); a group's pack and index the first time (kept till its last job: drop). Out, each job's: its own
//          vertices, its triangles over the group's vertices (a cell's sorted by sector), its runs, for the page to finish (farFinish).
//  'rel'   buildings' relief (realCity.js relSend): each job a cell's, its buildings' descriptors flat, each with its levels.
//  'sky'   a block of the far skyline's (skyline.js).
// Given the ground (#404: 'ground', ground.js Ground.data(), shared memory; then 'chunk' / 'drop' as the baked layout's
// chunks go active and are dropped, in order with the jobs) it reads the heights itself, bit for bit as the page's
// layoutY (the layout's surface) and worldY (World.sampleGrid), and asks only where its Ground has none (NaN: past the
// core, the page's streamed terrain tiles).
import { CityKern } from './cityKern.js';
import { Ground } from './ground.js';
import { WG } from './workerGround.js';

const WHY = ['', 'it needs the street lines', "a tile's records weren't sent", "the facade programs' table is full"];

export function cityWorker() {
  let K = null, G = null, J = null, lines = null; // (the module's instance, the city in it; the ground, once sent; the job under way; the street lines it has)
  const groups = new Map(); // (the tall groups' packs and indices, by the page's id for them)
  const kern = () => (K ||= new CityKern());

  // a build: its footprints, then the ground under them, here or asked for
  function foot(m) {
    const tall = m.type === 'tall'; J = null;
    K.records(m.data); K.programs(m.fac); K.place(m.patch, m.lyOn);
    if (m.segs !== lines) { K.streets(m.segs, m.set); lines = m.segs; }
    const s = tall ? K.footTall(m) : K.footLow(m.t);
    if (s === 1) return [{ id: m.id, tall, page: true, why: `record ${K.E.missed()} (a tape it can't follow)` }, []];
    if (s) throw new Error('city worker: ' + WHY[s]);
    const { ly, wp } = K.points(), GG = G || WG.G, hy = new Float64Array(ly.length / 2), hw = new Float64Array(wp.length / 2);
    J = { id: m.id, tall, hy, hw, ly: null, wp: null };
    if (GG) { for (let k = 0; k < hy.length; k++) hy[k] = GG.layoutAt(ly[k * 2], ly[k * 2 + 1]); for (let k = 0; k < hw.length; k++) hw[k] = GG.sampleGrid(wp[k * 2], wp[k * 2 + 1]); }
    // (what's missing: each point asked once; the layout's NaN here is its answer, off it)
    const need = (P, h) => { const at = []; for (let k = 0; k < h.length; k++) if (!(h[k] === h[k])) at.push(k); const Q = new Float64Array(at.length * 2); at.forEach((k, i) => { Q[i * 2] = P[k * 2]; Q[i * 2 + 1] = P[k * 2 + 1]; }); return [at, Q]; };
    if (!GG) { hy.fill(NaN); hw.fill(NaN); }
    const [la, L] = GG ? [[], new Float64Array(0)] : need(ly, hy), [wa, W] = need(wp, hw);
    if (!la.length && !wa.length) return build(true);
    J.la = la; J.wa = wa; return [{ id: m.id, tall, ask: true, ly: L, wp: W }, [L.buffer, W.buffer]];
  }
  function heights(m) {
    if (J?.id !== m.id) return null;
    J.la.forEach((k, i) => { J.hy[k] = m.hy[i]; }); J.wa.forEach((k, i) => { J.hw[k] = m.hw[i]; });
    return build(false);
  }
  function build(one) {
    const { id, tall, hy, hw } = J, r = K.build(hy, hw); J = null;
    if (r === 1) return [{ id, tall, page: true, why: "a tape it can't follow" }, []];
    if (typeof r === 'number') throw new Error('city worker: ' + WHY[r]);
    const tr = K.tr, o = K.reply(r); tr.push(o.ops.n.buffer, o.occ.n.buffer);
    return [{ id, tall, one, ...o }, [...new Set(tr)]];
  }

  function far(m) {
    K.programs(m.fac);
    for (const g of m.groups) { if (g.data) groups.set(g.gid, g.data); const D = groups.get(g.gid); if (!D) throw new Error('city worker: far group ' + g.gid + ' not sent'); D.base = g.base; }
    const at = new Map();
    const [outs] = K.xJobs(m.jobs.length, (i) => {
      const j = m.jobs[i], D = groups.get(j.gid); let p = at.get(D); if (!p) at.set(D, (p = [D.prm, D.rings, D.pts, D.str, D.edges, D.I].map((A) => K.x(A))));
      K.E.far(...p, D.I.BYTES_PER_ELEMENT, K.x(Int32Array.from(j.recs)), j.recs.length, j.ci, j.cx, j.cz, j.size, D.base + j.off, K.lean ? 1 : 0);
    });
    for (const g of m.groups) if (g.drop) groups.delete(g.gid);
    return [{ id: m.id, far: true, outs }, K.tr];
  }
  function rel(m) {
    const [outs, RS] = kern().xJobs(m.jobs.length, (i) => { const j = m.jobs[i]; K.E.relief(j.x, j.z, K.x(j.rd), K.x(j.lvs), j.lvs.length, j.fe ? 1 : 0, j.signs ? 1 : 0, j.max || 3); });
    return [{ id: m.id, rel: true, outs, RS }, K.tr];
  }
  function sky(m) {
    const [[r]] = kern().xJobs(1, () => {
      const P = new Uint32Array(m.parts.length * 10), o = new Float64Array(m.parts.length * 2);
      m.parts.forEach((p, i) => { P.set([K.x(p.pos), K.x(p.nor), K.x(p.uv), K.x(p.col), K.x(p.atl), p.dmg ? K.x(p.dmg) : 0, p.sh ? K.x(p.sh) : 0, K.x(p.idx.BYTES_PER_ELEMENT === 4 ? p.idx : Uint32Array.from(p.idx)), p.pos.length / 3, p.idx.length], i * 10); o.set([p.ox, p.oz], i * 2); });
      K.E.sky(K.x(P), K.x(o), m.parts.length, m.pq);
    });
    return [{ id: m.id, sky: true, ...r }, K.tr];
  }

  return (m) => {
    const k = m.type;
    try {
      if (k === 'init') { K = new CityKern(); K.init(m); K.lean = !!m.cut; K.programs(m.fac); groups.clear(); G = J = lines = null; return null; } /* (a pool worker is kept between flights: a new city's init starts afresh, its memory too) */
      if (k === 'forget') { K = G = J = lines = null; groups.clear(); return null; } /* (its World gone, pool.js forget) */
      if (k === 'ground') { G = new Ground(m.data); for (const c of m.chunks) G.addChunk(c); return null; }
      if (k === 'chunk') { G?.addChunk(m.c); return null; }
      if (k === 'drop') { G?.dropChunk(m.ix, m.iz); return null; }
      return k === 'rel' ? rel(m) : k === 'sky' ? sky(m) : k === 'far' ? far(m) : k === 'build' ? heights(m) : foot(m);
    } catch (err) { const tall = J?.tall || k === 'tall'; J = null; return [{ id: m.id, far: k === 'far', sky: k === 'sky', rel: k === 'rel', tall, err: String(err?.stack || err) }, []]; }
  };
}
