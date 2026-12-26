// Node suite: a place's baked network opened as columns (src/netCols.js) is netFile.mjs decodeNet's, road for road, and the
// game's lane graph on it (src/roadLanes.js) laneGraph.js's: every lane, its node's lanes and pieces, and the same cars' choices.
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeNet } from '../bake/netFile.mjs';
import { openNet, roadCopy, anyBridge, anyTube } from '../../src/netCols.js';
import { LaneGraph } from '../../src/laneGraph.js';
import { RoadLanes } from '../../src/roadLanes.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['src/netCols.js', 'src/roadLanes.js', 'src/laneGraph.js', 'tools/bake/netFile.mjs', 'kern/netOpen.h', 'vendor/kern/net.js', 'tools/test/netcols.js'] };
const file = (p) => new URL(`../../assets/real/${p}/net.bin.gz`, import.meta.url);
export const cases = () => ['canyon', 'islands', 'lauterbrunnen', 'nyc'].filter((p) => existsSync(file(p))).map((id) => ({ id, cost: id === 'nyc' ? 4 : 1 }));
const flat = (v) => (v instanceof Map || v instanceof Set ? [...v] : ArrayBuffer.isView(v) ? [v.constructor.name, ...v] : v), same = (a, b) => JSON.stringify(flat(a)) === JSON.stringify(flat(b));
export function runCase(c) {
  const z = new Uint8Array(readFileSync(file(c.id))), A = decodeNet(new Uint8Array(gunzipSync(z))), B = openNet(z), out = [], every = c.id === 'nyc' ? 7 : 1; let bad = 0, n = 0, first = '';
  A.roads.forEach((a, k) => { if (k % every) return; n++; const r = B.roads[k], b = roadCopy(r, {}), ka = Object.keys(a).sort(); /* (New York: one road in seven) */
    const f = ka.join() !== Object.keys(b).sort().join() ? 'fields' : ka.find((q) => !same(a[q], b[q])) || (anyBridge(a) !== anyBridge(r) || anyTube(a) !== anyTube(r) ? 'any' : ''); if (f && !bad++) first = `road ${k}: ${f}`; });
  out.push({ name: `${c.id}: roads from the columns are the decoder's`, ok: !bad && A.roads.length === B.roads.length, why: bad ? `${bad} differ, ${first}` : `${n} roads` });
  const G = new LaneGraph(A, mulberry32(3)), H = new RoadLanes(B, mulberry32(3)), N = G.lanes.length; bad = 0; first = '';
  const ids = (L) => (L || []).map((M) => M.i).join(), key = (g, L) => [L.i, L.piece.a, L.piece.b, L.fwd, L.from, L.to, L.speed, L.kind, L.rev?.i, L.rev?.piece === L.piece || !L.rev, g.deg.get(L.to), g.deg.get(L.from), ids(g.out.get(L.to))].join('|');
  if (N === H.n) for (let i = 0; i < N; i += every) { const a = G.lanes[i], b = H.lane(i); if ((key(G, a) !== key(H, b) || Math.abs(a.total - b.total) > 1e-6) && !bad++) first = `lane ${i}: ${key(G, a)} / ${key(H, b)}`; }
  out.push({ name: `${c.id}: the lanes are laneGraph.js's`, ok: N === H.n && !bad, why: bad ? `${bad} differ, ${first}` : `${N} and ${H.n} lanes` });
  let a = G.pick(), b = H.pick(), moves = 0; bad = 0; for (let k = 0; k < 400; k++) { if (a?.i !== b?.i) { bad++; break; } const x = a && G.next(a), y = b && H.next(b); if (x && y) { moves++; if (!same(G.move(a, x).poly.map((v) => +v.toFixed(5)), H.move(b, y).poly.map((v) => +v.toFixed(5)))) bad++; } a = x || G.pickNear(0, 0, 100, 2500); b = y || H.pickNear(0, 0, 100, 2500); }
  out.push({ name: `${c.id}: a car drives the same way through both`, ok: !bad && moves > 0, why: `${moves} moves, ${bad} different` }); return out;
}
