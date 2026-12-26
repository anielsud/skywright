// Node suite: a place's baked network opened as columns (src/netCols.js) is netFile.mjs decodeNet's, road for road, and the
// game's lanes on it (src/roadLanes.js, kern/lanes.h) laneGraph.js's: every lane, its node's lanes and pieces, and the same cars' choices.
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeNet } from '../bake/netFile.mjs';
import { openNet, roadCopy, anyBridge, anyTube } from '../../src/netCols.js';
import { LaneGraph } from '../../src/laneGraph.js';
import { roadLanes, lanesIn } from '../../src/roadLanes.js';
import { StreetK } from '../../src/trafficK.js';
import { noWorld } from '../../src/worldK.js';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['src/netCols.js', 'src/roadLanes.js', 'kern/lanes.h', 'src/laneGraph.js', 'tools/bake/netFile.mjs', 'kern/netOpen.h', 'vendor/kern/game.js', 'tools/test/netcols.js'] };
const file = (p) => new URL(`../../assets/real/${p}/net.bin.gz`, import.meta.url);
export const cases = () => ['canyon', 'islands', 'lauterbrunnen', 'nyc'].filter((p) => existsSync(file(p))).map((id) => ({ id, cost: id === 'nyc' ? 4 : 1 }));
const flat = (v) => (v instanceof Map || v instanceof Set ? [...v] : ArrayBuffer.isView(v) ? [v.constructor.name, ...v] : v), same = (a, b) => JSON.stringify(flat(a)) === JSON.stringify(flat(b));
export function runCase(c) {
  const z = new Uint8Array(readFileSync(file(c.id))), A = decodeNet(new Uint8Array(gunzipSync(z))), B = openNet(z), out = [], every = c.id === 'nyc' ? 7 : 1; let bad = 0, n = 0, first = '';
  A.roads.forEach((a, k) => { if (k % every) return; n++; const r = B.roads[k], b = roadCopy(r, {}), ka = Object.keys(a).sort(); /* (New York: one road in seven) */
    const f = ka.join() !== Object.keys(b).sort().join() ? 'fields' : ka.find((q) => !same(a[q], b[q])) || (anyBridge(a) !== anyBridge(r) || anyTube(a) !== anyTube(r) ? 'any' : ''); if (f && !bad++) first = `road ${k}: ${f}`; });
  out.push({ name: `${c.id}: roads from the columns are the decoder's`, ok: !bad && A.roads.length === B.roads.length, why: bad ? `${bad} differ, ${first}` : `${n} roads` });
  const G = new LaneGraph(A, mulberry32(3)), H = roadLanes(B), h = H.col, N = G.lanes.length, slot = (k) => (k >= 0 ? k : H.top - k), revOf = (i) => (i + 1 < N && h.piece[i + 1] === h.piece[i] ? i + 1 : i && h.piece[i - 1] === h.piece[i] ? i - 1 : undefined); bad = 0; first = '';
  const key = (L) => [L.piece.a, L.piece.b, L.fwd, L.from, L.to, L.rev?.i, G.deg.get(L.to), G.deg.get(L.from), (G.out.get(L.to) || []).map((M) => M.i).join()].join('|'), keyH = (i) => [h.a[i], h.b[i], !!h.fwd[i], h.from[i], h.to[i], revOf(i), H.deg[slot(h.to[i])] || undefined, H.deg[slot(h.from[i])] || undefined, H.out[1].subarray(H.out[0][slot(h.to[i])], H.out[0][slot(h.to[i]) + 1]).join()].join('|');
  if (N === H.n) for (let i = 0; i < N; i += every) { const a = G.lanes[i]; if ((key(a) !== keyH(i) || Math.abs(a.total - h.len[i]) > 1e-6 || a.piece.rd.pts.length !== B.roads[h.road[i]].pts.length) && !bad++) first = `lane ${i}: ${key(a)} / ${keyH(i)}`; }
  out.push({ name: `${c.id}: the lanes are laneGraph.js's`, ok: N === H.n && !bad, why: bad ? `${bad} differ, ${first}` : `${N} and ${H.n} lanes` });
  // a street with nothing on it but the old roads, its chance the same
  const { E } = noWorld(), K = new StreetK(null, E.trOn(lanesIn(H), 3), { L: H }), pts = (L) => L.pts.flatMap((p) => [p.x, p.y, p.z]), near = (p, q) => p.length === q.length && p.every((v, i) => Math.abs(v - q[i]) < 1e-6);
  let a = G.ensure(G.pick()), b = K.pick(), moves = 0, turns = 0; bad = 0; for (let k = 0; k < 400; k++) { if (a?.i !== b?.i || (a && !near(pts(G.ensure(a)), pts(b)))) { bad++; break; } const x = a && G.next(a), y = b && K.next(b);
    if (x && y) { moves++; const m = G.move(a, x), n = K.way(b, y); if (!near(m.poly, n.poly) || !m.T !== !n.T || (m.T && (turns++, !near(pts(m.T), pts(n.T)) || Math.abs(m.T.total - n.T.total) > 1e-6))) bad++; } a = x || G.pickNear(0, 0, 100, 2500); b = y || K.pickNear(0, 0, 100, 2500); }
  K.end(); out.push({ name: `${c.id}: a car drives the same way through both`, ok: !bad && moves > 0 && turns > 0, why: `${moves} moves, ${turns} turns, ${bad} different` }); return out;
}
