// Stage 7 prototype (area B): lanepaths.py's corridors given heights from the surface each lane is on and written for the
// game: assets/real/nyc/lanes7.bin.gz (src/laneBake.js encodeMeasured; read by vehicles.js measuredLanes, used by
// LaneGraph.useMeasured).
//   node --import ./tools/test/node/setup.mjs tools/proto/stage7/lanes7bake.mjs OUTDIR [--dry] -12,-5 ...
//   -> assets/real/nyc/lanes7.bin.gz, OUTDIR/lanes7_baked.json (the lanes and turns as written, for checks)
// Heights per point: a measured deck there for a lane at today's height (Layout.deckAt, World.groundAt's rule: the deck
// unless the lane is well below it); else on today's decks and tubes (a bridge's point of today's lane under it) today's
// height; else the chunk's surface as the game builds it (Layout.heightAt). Points are then dropped where the lane stays
// within 3 cm across and 2 cm in height of the line between its neighbours.
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { worldAt } from '../../test/node/world.mjs';
import { encodeMeasured } from '../../../src/laneMeasured.js';

const args = process.argv.slice(2), dry = args.includes('--dry'), [PD, ...CH] = args.filter((a) => a !== '--dry');
const ROOT = new URL('../../../', import.meta.url).pathname, C = JSON.parse(readFileSync(`${PD}/corridors.json`, 'utf8')), B = JSON.parse(readFileSync(`${PD}/base_lanes.json`, 'utf8'));
const { world: w } = await worldAt('nyc'), Lay = w.layout; if (w.netKey !== C.netKey) throw new Error('corridors made on another network: run lanesout.mjs again');
const base = new Map(B.lanes.map((L) => [L.i, L])), st = { deck: 0, today: 0, surface: 0, none: 0 };
/* (today's lane under a point: its height and whether it's a deck's or a tube's there) */
const refOf = (ids) => { const S = []; for (const i of ids) { const L = base.get(i), P = L.pts; for (let k = 0; k + 1 < P.length; k++) S.push([P[k], P[k + 1], L.br[k], L.br[k + 1]]); } return S; };
const under = (S, x, z) => { let best = null, bd = Infinity; for (const [a, b, ba, bb] of S) { const dx = b[0] - a[0], dz = b[2] - a[2], l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / l)) : 0, d = Math.hypot(a[0] + dx * t - x, a[2] + dz * t - z); if (d < bd) { bd = d; best = { y: a[1] + (b[1] - a[1]) * t, br: t < 0.5 ? ba : bb }; } } return best; };
const height = (x, z, r) => {
  const D = r ? Lay.deckAt(x, z, r.y) : null; if (D) { st.deck++; return D.h; }
  if (r?.br) { st.today++; return r.y; }
  const h = Lay.heightAt(x, z); if (h === h) { st.surface++; return h; }
  st.none++; return r ? r.y : 0;
};
/* (3D Douglas-Peucker: a point kept where the line between the ones kept leaves it by over 3 cm across or 2 cm in height) */
const simplify = (P) => { const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1;
  const go = (a, b) => { let m = -1, me = 1; const [ax, ay, az] = P[a], [bx, by, bz] = P[b], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1e-9;
    for (let i = a + 1; i < b; i++) { const [x, y, z] = P[i], t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (l * l))), e = Math.max(Math.abs((x - ax) * dz - (z - az) * dx) / l / 0.03, Math.abs(y - (ay + (by - ay) * t)) / 0.02); if (e > me) { me = e; m = i; } }
    if (m >= 0) { keep[m] = 1; go(a, m); go(m, b); } };
  go(0, P.length - 1); return P.filter((_, i) => keep[i]); };
const lanes = C.lanes.map((n) => { const S = refOf(C.chains[n.chain]); return simplify(n.pts.map(([x, z]) => { const r = under(S, x, z); return [x, height(x, z, r), z]; })); });
const nP = lanes.reduce((s, P) => s + P.length, 0), dense = C.lanes.reduce((s, n) => s + n.pts.length, 0);
/* (a turn: heights from the surface under it, today's height between the two lanes' ends for its decks) */
const turns = C.lanes.map((n, i) => n.nx.map((lk) => { if (!lk.turn) return null; const a = lanes[i].at(-1), b = lk.to >= 0 ? lanes[lk.to][0] : base.get(-lk.to - 1).pts[0], m = lk.turn.length - 1;
  return simplify(lk.turn.map(([x, z], k) => { const y = a[1] + (b[1] - a[1]) * (k / m), r = { y, br: 0 }; const D = Lay.deckAt(x, z, y); if (D) return [x, D.h, z]; const h = Lay.heightAt(x, z); return [x, h === h ? h : y, z]; })); }));
/* (a way on whose two ends are further apart in height than a car could climb across the junction (a deck's lane and
   the street under it meeting at one node of the network): dropped) */
const climb = (i, j) => { const lk = C.lanes[i].nx[j], a = lanes[i].at(-1), b = lk.to >= 0 ? lanes[lk.to][0] : base.get(-lk.to - 1).pts[0], T = turns[i][j]; let l = 0; if (T) for (let k = 1; k < T.length; k++) l += Math.hypot(T[k][0] - T[k - 1][0], T[k][2] - T[k - 1][2]); return Math.abs(a[1] - b[1]) > 0.5 + 0.08 * l; };
st.dropped = 0; for (let i = 0; i < C.lanes.length; i++) { const keep = C.lanes[i].nx.map((_, j) => !climb(i, j)); st.dropped += keep.filter((k) => !k).length; C.lanes[i].nx = C.lanes[i].nx.filter((_, j) => keep[j]); turns[i] = turns[i].filter((_, j) => keep[j]); }
const index = JSON.parse(readFileSync(`${ROOT}assets/real/nyc/layout/index.json`, 'utf8')), sf = {}; for (const k of CH) { const [ix, iz] = k.split(',').map(Number), e = index.chunks.find((c) => c.ix === ix && c.iz === iz); sf[k] = e?.sf || null; }
const bytes = encodeMeasured({ key: w.netKey, n: B.nBase ?? null, sf, lanes: C.lanes.map((n, i) => ({ from: n.from_, to: n.to, b0: n.base0, b1: n.base1, stop: n.stop, pts: lanes[i], nx: n.nx.map((lk, j) => ({ to: lk.to, turn: turns[i][j] })) })),
  retired: C.retired, nodes: Object.entries(C.nodes).map(([k, d]) => [+k, d]) }), gz = gzipSync(bytes, { level: 9 });
if (!dry) writeFileSync(`${ROOT}assets/real/nyc/lanes7.bin.gz`, gz);
writeFileSync(`${PD}/lanes7_baked.json`, JSON.stringify({ lanes: C.lanes.map((n, i) => ({ ...n, pts: lanes[i], nx: n.nx.map((lk, j) => ({ to: lk.to, turn: turns[i][j] })) })), retired: C.retired, set: C.set }));
const r = { lanes: lanes.length, points: nP, densePoints: dense, turns: turns.flat().filter(Boolean).length, heights: st, bytes: gz.length, sf, written: !dry };
writeFileSync(`${PD}/lanes7bake.json`, JSON.stringify(r, null, 1)); console.log(JSON.stringify(r));
process.exit(0);
