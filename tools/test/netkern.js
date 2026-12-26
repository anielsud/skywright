// Node suite: the road network's compiled code at a World's load (kern/net.cpp, src/netK.js), over two places' baked networks: opened, its junctions shaped, the lanes and signals:
// there, finite, the same twice; and where the new roads' squares are, the old lanes are not driven. (a place's height grids, decoded and their flat sea carved: placek.js)
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { openNet } from '../../src/netCols.js';
import { roadLanes, lanesIn, lanesOnly } from '../../src/roadLanes.js';
import { signalsOf } from '../../src/signals.js';
import { noWorld } from '../../src/worldK.js';
export const nodeSuite = { files: ['kern/net.cpp', 'kern/net.h', 'kern/netJunc.h', 'kern/netGrid.h', 'vendor/kern/game.js', 'src/netK.js', 'src/netCols.js', 'src/junctions.js', 'src/roadLanes.js', 'src/signals.js', 'kern/netOpen.h', 'tools/test/netkern.js'] };
export const cases = () => ['canyon', 'nyc'].map((loc) => ({ id: loc, loc, cost: loc === 'nyc' ? 5 : 2 }));

export async function runCase(c) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.loc}: ${name}`, ok: !!good, why: String(why) }), city = c.loc === 'nyc';
  const z = new Uint8Array(readFileSync(new URL(`../../assets/real/${c.loc}/net.bin.gz`, import.meta.url)));
  const made = () => { const N = openNet(z), K = N.cols.K, J = K.junctions(city), G = roadLanes({ roads: N.roads, cols: N.cols, junctions: J, towns: [], fields: [], rail: null }), S = signalsOf(G); return { N, J, G, S }; };
  const A = made(), B = made(), { N: GN, J, G: GA, S: SB } = A, GB = GA;
  ok('roads, junctions, lanes and signals there', A.N.roads.length > 0 && J.length > 0 && GA.n > 0 && SB.n >= 0, `${A.N.roads.length} roads, ${J.length} junctions, ${GA.n} lanes, ${SB.n} signals`);
  const nums = (o) => Object.values(o).filter(ArrayBuffer.isView), text = (o) => nums(o).map((a) => a.join()).join(';');
  ok('finite', [GA.C.x, GA.C.z, SB.p, SB.yaw].every((a) => !a || a.every(Number.isFinite)));
  ok('the same twice', J.length === B.J.length && GA.n === B.G.n && text(GA.C) === text(B.G.C) && SB.n === B.S.n, `${J.length} and ${B.J.length} junctions, ${GA.n} and ${B.G.n} lanes`);
  { /* the new roads' squares take the east half of the roads: only the lanes outside are left, and where some are near */
    const { E } = noWorld(), G = lanesIn(GB, SB), C = GB.C, L = GB.col, mid = Float64Array.from(C.x).sort()[C.x.length >> 1], gone = (x) => x > mid, end = (i, q) => C.x[C.start[L.road[i]] + q], stays = (i) => !gone(end(i, L.a[i])) && !gone(end(i, L.b[i])), all = Array.from({ length: GB.n }, (_, i) => i), k = lanesOnly(E, G, GB, all.map((i) => !stays(i))), first = all.find(stays) ?? 0, p = C.start[L.road[first]] + (L.fwd[first] ? L.a[first] : L.b[first]), left = (x, z, r) => !!E.lnLeft(G, x, z, r);
    let bad = 0; const met = new Set(); for (let n = 0; n < 300; n++) { const i = E.lnPick(G, 9, n); met.add(i); if (!stays(i)) bad++; } const near = left(C.x[p], C.z[p], 10) && !left(mid + 1300, 0, 500) && left(mid + 1300, 0, 1e6); lanesOnly(E, G, GB, all.map(() => 1)); out.push({ name: `${c.loc}: the old lanes where new roads are: none driven, none near`, ok: k > 0 && k < 1 && !bad && met.size > 20 && near && !left(C.x[p], C.z[p], 1e6), why: `${(k * 100).toFixed(1)} % left, ${bad} wrong` }); E.lnEnd(G); }
  return out;
}
