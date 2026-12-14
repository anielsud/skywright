// Stage 7 prototype (area B): today's traffic lanes near the measured set, as the game makes them (src/laneGraph.js on
// World.net, with the place's baked lanes if they are the network's: LaneGraph.useBaked), for lanepaths.py.
//   node --import ./tools/test/node/setup.mjs tools/proto/stage7/lanesout.mjs OUTDIR -12,-5 -12,-6 ...
//   -> OUTDIR/base_lanes.json { set, netKey, lanes: [{ i, fwd, from, to, kind, speed, oneway, width, rd, a, b, rev, pts
//      [[x, y, z]], br (deck or tube per point), dFrom, dTo (road pieces at its ends), centre [[x, z]] (the road's own
//      line, in the lane's direction)}], out: { node: [lane, ...] }, sig: { node: { lane: group } } }
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { LaneGraph } from '../../../src/laneGraph.js';
import { decodeLanes, lanesHeader } from '../../../src/laneBake.js';
import { Signals } from '../../../src/signals.js';
import { worldAt } from '../../test/node/world.mjs';

const [PD, ...CH] = process.argv.slice(2), ROOT = new URL('../../../', import.meta.url).pathname;
const { world: w } = await worldAt('nyc'), G = new LaneGraph(w.net, () => 0.5);
const lf = `${ROOT}assets/real/nyc/lanes.bin.gz`; let baked = false;
if (existsSync(lf)) { const u8 = new Uint8Array(gunzipSync(readFileSync(lf))), H = lanesHeader(u8); if (H.key === w.netKey && H.lay === w.layout.layKey) baked = G.useBaked(decodeLanes(u8)); }
const xs = CH.map((c) => +c.split(',')[0] * 500), zs = CH.map((c) => +c.split(',')[1] * 500), SET = [Math.min(...xs), Math.min(...zs), Math.max(...xs) + 500, Math.max(...zs) + 500], PAD = 400;
const near = (p) => p.x > SET[0] - PAD && p.x < SET[2] + PAD && p.z > SET[1] - PAD && p.z < SET[3] + PAD;
const pick = G.lanes.filter((L) => { const { rd, a, b } = L.piece; for (let i = a; i <= b; i++) if (near(rd.pts[i])) return true; return false; });
const S = new Signals(G, { city: true }), sig = {};
for (const [k, n] of S.nodes) if (pick.some((L) => L.to === k)) { sig[k] = {}; for (const [L, g] of n.lanes) sig[k][L.i] = g; }
const lanes = pick.map((L) => { G.ensure(L); const { rd, a, b } = L.piece, idx = []; for (let i = a; i <= b; i++) idx.push(i); if (!L.fwd) idx.reverse();
  return { i: L.i, fwd: L.fwd, from: L.from, to: L.to, kind: L.kind, speed: L.speed, oneway: rd.oneway, width: rd.width, rd: w.net.roads.indexOf(rd), a, b, rev: L.rev ? L.rev.i : -1,
    pts: L.pts.map((q) => [+q.x.toFixed(3), +q.y.toFixed(3), +q.z.toFixed(3)]), br: L.bridge.map((v) => (v ? 1 : 0)), fix: L.fix.map((v) => (v ? 1 : 0)),
    dFrom: G.deg.get(L.from) || 0, dTo: G.deg.get(L.to) || 0, centre: idx.map((i) => [+rd.pts[i].x.toFixed(3), +rd.pts[i].z.toFixed(3), +rd.pts[i].y.toFixed(3)]) }; });
const nodes = new Set(); for (const L of lanes) { nodes.add(L.from); nodes.add(L.to); }
const out = {}; for (const k of nodes) out[k] = (G.out.get(k) || []).map((L) => L.i);
writeFileSync(`${PD}/base_lanes.json`, JSON.stringify({ set: SET, netKey: w.netKey, nBase: G.lanes.length, baked, lanes, out, sig }));
console.log(`${lanes.length} lanes near the set, ${nodes.size} nodes, ${Object.keys(sig).length} signalled; baked lanes ${baked}; towns ${w.net.towns?.length}`);
process.exit(0);
