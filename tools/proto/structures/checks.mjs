/* Stage 6 checks in the game (a probe: node --import ./tools/test/node/setup.mjs tools/test/node/probe.mjs once nyc
   tools/proto/structures/checks.mjs, env S6_PROBE = checks.py's probe points, S6_OUT = where the numbers go). The Node
   World applies the chunks' surface files as the game's worker does (tools/test/node/world.mjs lazyLayout), so the same
   probe on the state before and after gives both sides of each number. What the game answers:
     G1 World.groundAt at the scan's deck points (y = the point's + 0.5: what a car there stands on) minus the point
     G2 the step at the deck's ends: at stage 6's tie samples, groundAt 0.15 m inside the deck vs 0.15 m outside (y = the
        deck's top + 0.5); and at today's deck ends (the network's), 0.3 m onto the deck vs 0.3 m onto the ground
     G3 the ground under the decks (Layout.heightAt: the mesh, not the deck) on the rail runs vs the rail bed
     G4 today's decks hidden over the measured ones: World.roadSurf answering (a deck or tube) at points inside the decks
     G5 the lanes (vehicles.js bakedLanes, laneGraph.js) over the decks: a lane point's height vs groundAt there
     G6 drops of more than 1 m round the decks with no wall or parapet box at them (wedges, short walls, bare edges) */
import { readFileSync, writeFileSync } from 'node:fs';
export default async function ({ w, src }) {
  const P = JSON.parse(readFileSync(process.env.S6_PROBE, 'utf8')), out = {}, L = w.layout;
  const st = (a) => { const v = a.filter((x) => x === x).map(Math.abs).sort((p, q) => p - q); if (!v.length) return { n: 0 }; const q = (f) => +v[Math.min(v.length - 1, Math.floor(f * v.length))].toFixed(3); return { n: v.length, p50: q(0.5), p95: q(0.95), max: +v[v.length - 1].toFixed(3) }; };
  for (const [x, z] of [[-5717, -2358], [-5420, -3100], [-5435, -3230], [-5275, -2965], [-5777, -2232]]) L.heightAt(x, z); /* (the chunks meshed) */
  const g = (x, z, y) => { const r = w.groundAt(x, z, y); return r ? r.h : NaN; };
  out.G1 = {}; out.G2 = {}; out.G4 = {};
  for (const [id, S] of Object.entries(P.structures)) {
    out.G1[id] = st(S.pts.map(([x, z, y]) => g(x, z, y + 0.5) - y));
    const steps = [], big = [];
    S.ties.forEach(([x, z, nx, nz], k) => { const yt = g(x - nx * 0.15, z - nz * 0.15, 1e4), a = g(x - nx * 0.15, z - nz * 0.15, yt + 0.5), b = g(x + nx * 0.15, z + nz * 0.15, yt + 0.5); steps.push(a - b); if (Math.abs(a - b) > 0.1) big.push([+x.toFixed(1), +z.toFixed(1), +(a - b).toFixed(2)]); });
    out.G2[id] = { ...st(steps), over_10cm: big.length, at: big.slice(0, 12) };
    let rs = 0; for (const [x, z] of S.inside) if (w.roadSurf && w.roadSurf.q(x, z, true, Infinity)) rs++;
    out.G4[id] = { points: S.inside.length, today_deck_answers: rs };
  }
  if (P.tie_edges) { const s2 = [], big = []; for (const [x, z, nx, nz] of P.tie_edges) { const yt = g(x - nx * 0.05, z - nz * 0.05, 1e4), a = g(x - nx * 0.05, z - nz * 0.05, yt + 0.5), b = g(x + nx * 0.05, z + nz * 0.05, yt + 0.5); s2.push(a - b); if (Math.abs(a - b) > 0.1) big.push([+x.toFixed(1), +z.toFixed(1), +(a - b).toFixed(2)]); } out.G2.exported_tie_edges = { ...st(s2), over_10cm: big.length, at: big.slice(0, 12) }; } /* (the decks' ends as exported: 5 cm either side) */
  out.G2.today_deck_ends = st(P.deck_ends_today.map(([x, z, dx, dz, y]) => g(x - dx * 0.3, z - dz * 0.3, y + 0.5) - g(x + dx * 0.3, z + dz * 0.3, y + 0.5)));
  out.G2.today_deck_ends.each = P.deck_ends_today.map(([x, z, dx, dz, y]) => [+x.toFixed(1), +z.toFixed(1), +(g(x - dx * 0.3, z - dz * 0.3, y + 0.5) - g(x + dx * 0.3, z + dz * 0.3, y + 0.5)).toFixed(2)]);
  { const d = P.rail_bed_under_decks.map(([x, z, bed]) => L.heightAt(x, z) - bed); const v = d.filter((x) => x === x); out.G3 = { n: v.length, above_30cm: v.filter((x) => x > 0.3).length, max_above: v.length ? +Math.max(...v).toFixed(2) : null, below_30cm: v.filter((x) => x < -0.3).length }; }
  /* G6: unguarded drops round the decks: World.groundAt from above on a 0.25 m grid over each structure's box + 4 m, a pair
     of neighbours more than 1 m apart in height with no wall (World.wallBoxes: retaining walls, parapets) within 0.3 m of
     the pair's middle (a wedge, a corner where a wall stops short of the deck, a deck edge with no parapet) */
  { out.G6 = {}; const B = [];
    const walled = (x, z) => { w.wallBoxes(x, z, 1, B); for (const b of B) { const dx = x - b.x, dz = z - b.z, u = dx * b.ux + dz * b.uz, v = dz * b.ux - dx * b.uz; if (Math.abs(u) <= b.hl + 0.3 && Math.abs(v) <= b.hw + 0.3) return true; } return false; };
    for (const [id, S] of Object.entries(P.structures)) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const [x, z] of S.inside) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      x0 -= 5; z0 -= 5; x1 += 5; z1 += 5; const s = 0.25, nx = Math.ceil((x1 - x0) / s), nz = Math.ceil((z1 - z0) / s), near = (x, z) => S.inside.some(([a, b]) => Math.abs(a - x) <= 5 && Math.abs(b - z) <= 5);
      let prev = null, n = 0, pairs = 0; const at = [];
      for (let i = 0; i <= nz; i++) { const z = z0 + i * s, row = new Float64Array(nx + 1); for (let j = 0; j <= nx; j++) { const g = w.groundAt(x0 + j * s, z, 1e4); row[j] = g ? g.h : NaN; }
        for (let j = 0; j <= nx; j++) for (const [h2, xm, zm] of [[j < nx ? row[j + 1] : NaN, x0 + (j + 0.5) * s, z], [prev ? prev[j] : NaN, x0 + j * s, z - s / 2]]) {
          if (!(Math.abs(row[j] - h2) > 1)) continue; if (!near(xm, zm)) continue; pairs++; if (walled(xm, zm)) continue; n++; if (at.length < 12) at.push([+xm.toFixed(2), +zm.toFixed(2), +Math.abs(row[j] - h2).toFixed(2)]); }
        prev = row; }
      out.G6[id] = { drops_over_1m: pairs, unguarded: n, at }; } }
  /* G5: the baked lanes over the decks */
  try {
    const { bakedLanes } = await src('vehicles.js'), { LaneGraph } = await src('laneGraph.js'), B = await bakedLanes(w), G = new LaneGraph(w.net, () => 0.5); if (B) G.useBaked(B);
    const fps = Object.values(P.structures).map((S) => S.inside), inS = (x, z) => fps.some((A) => A.some(([a, b]) => Math.abs(a - x) <= 1 && Math.abs(b - z) <= 1)), d = [];
    const [x0, z0, x1, z1] = P.set;
    for (const Ln of G.lanes) { G.ensure(Ln); for (const p of Ln.pts) { if (p.x < x0 || p.x > x1 || p.z < z0 || p.z > z1 || !inS(p.x, p.z)) continue; d.push(p.y - g(p.x, p.z, p.y + 0.5)); } }
    out.G5 = { baked: !!B, ...st(d) };
  } catch (e) { out.G5 = { error: String(e).slice(0, 200) }; }
  if (process.env.S6_OUT) writeFileSync(process.env.S6_OUT, JSON.stringify(out, null, 1));
  return out;
}
