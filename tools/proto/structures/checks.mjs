/* Stage 6 checks in the game (a probe: node --import ./tools/test/node/setup.mjs tools/test/node/probe.mjs once nyc
   tools/proto/structures/checks.mjs, env S6_PROBE = checks.py's probe points, S6_OUT = where the numbers go). The Node
   World applies the chunks' surface files as the game's worker does (tools/test/node/world.mjs lazyLayout), so the same
   probe on the state before and after gives both sides of each number. What the game answers:
     G1 World.groundAt at the scan's deck points (y = the point's + 0.5: what a car there stands on) minus the point
     G2 the step at the deck's ends: at stage 6's tie samples, groundAt 0.15 m inside the deck vs 0.15 m outside (y = the
        deck's top + 0.5); and at today's deck ends (the network's), 0.3 m onto the deck vs 0.3 m onto the ground
     G3 the ground under the decks (Layout.heightAt: the mesh, not the deck) on the rail runs vs the rail bed
     G4 today's decks hidden over the measured ones: World.roadSurf answering (a deck or tube) at points inside the decks
     G5 the lanes (vehicles.js bakedLanes, laneGraph.js) over the decks: a lane point's height vs groundAt there */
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
