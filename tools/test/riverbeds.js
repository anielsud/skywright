// Node suite: a mountain place's rivers lie in beds of their own (tools/realworld/rivers.py, kern/spill.h bed), not over the land. A point every 4 m of every river (osm.json `beds`):
//   the water stands over the ground under it, and the land on both sides stands over the water; a road or a railway there is over it or beside it, never under it; and it runs uphill only in a gorge already 4 m deep, where the squares' land goes up and the real one doesn't
//   #891: each was a flat ribbon half a metre over the ground, 14 m wide, over streets, bridges and its own banks. No small stream lies on a road either
import { readFileSync } from 'node:fs';
export const nodeSuite = { files: ['kern/spill.h', 'kern/placeWaters.h', 'kern/squaresAsk.h', 'tools/realworld/rivers.py', 'tools/realworld/brooks.mjs', 'tools/bake/squares.cpp'], headless: true };
export const cases = () => [{ id: 'lauterbrunnen', world: 'lauterbrunnen', cost: 6 }];

const HARD = new Set([2, 4]); /* (road and walk, as kern/squares.h KINDS `old` numbers them) */
export async function runCase({ id }) {
  const { worldAt, settle } = await import('./node/world.mjs'), { world: w } = await worldAt(id), O = JSON.parse(readFileSync(new URL(`../../assets/real/${id}/osm.json`, import.meta.url))), S = w.squares;
  const L = []; O.beds.forEach((b, r) => { for (let i = 4; i + 8 <= b.length; i += 4) { const [x, z, y, hw] = b.slice(i, i + 4); if (y > -900) L.push({ x, z, y, hw, r, dx: b[i + 4] - b[i - 4], dz: b[i + 5] - b[i - 3], up: b[i - 2] > -900 ? y - b[i - 2] : 0 }); } });
  const N = []; for (const s of O.streams) if (s[0] < 5) for (let i = 1; i + 3 < s.length; i += 2) { const l = Math.hypot(s[i + 2] - s[i], s[i + 3] - s[i + 1]); for (let t = 0; t < l; t += 2) N.push({ x: s[i] + (s[i + 2] - s[i]) * t / l, z: s[i + 1] + (s[i + 3] - s[i + 1]) * t / l, small: true }); }
  const land = [], over = [], wet = [], roads = [], uphill = []; let n = 0; const by = new Map(); for (const p of [...L, ...N]) { const k = `${Math.floor(p.x / 800)}_${Math.floor(p.z / 800)}`; if (p.small && !by.has(k)) continue; /* (streams: where a river's squares are in anyway) */ by.has(k) || by.set(k, []); by.get(k).push(p); }
  for (const P of by.values()) {
    settle(w, P[0].x, P[0].z); for (const p of P) {
      const at = [p.x, p.z].map(Math.round).join(' '); if (p.small) { if (S.kind(p.x, p.z) === 2) roads.push(at); continue; }
      n++; const l = Math.hypot(p.dx, p.dz) || 1, h = (o) => S.height(p.x - p.dz / l * o, p.z + p.dx / l * o), mid = h(0); if (p.up > 0.02 && Math.min(h(-p.hw - 6), h(p.hw + 6)) < p.y + 4) uphill.push(at); if (mid > p.y + 1.2) continue; /* (a bridge) */
      if (mid > p.y - 0.05) (HARD.has(S.kind(p.x, p.z)) ? wet : land).push(at); if (h(-p.hw - 6) < p.y - 0.1 && h(p.hw + 6) < p.y - 0.1) over.push(at);
    }
  }
  // a river at the lakes' own level (rivers.py LAKE, #1070): there the lakes' water is over its bed, on its middle and 8 m to either side, but under a bridge. Was the photograph's blue on dry ground
  const A = [[-1306, -1395], [-1464, -1140], [-1565, -967], [-1659, -791], [-1754, -615], [-1792, -319], [-1853, -131], [-1957, 40], [-2011, 124], [-2177, 374], [-2247, 560], [-2274, 656], [-2053, 1038], [-1955, 1312], [-2007, 1497], [-1682, 2232]], dry = []; for (const [x, z] of A) { settle(w, x, z); for (const o of [-8, 0, 8]) if (w.groundAt(x + o, z).type !== 'water') dry.push(`${x + o} ${z}`); }
  // the small streams as they are drawn: on the ground drawn close by, between their points too. Laid on the coarse heights a tenth hung over 3.7 m in the air, 27 m at the most (#1069)
  const off = []; let m = 0; { const { p } = w.building.laid.streams, M = w.kern.E.memory.buffer, D = new Int32Array(M, p, 8), pos = new Float32Array(M, D[0], D[4] * 3).slice(), st = new Float32Array(M, D[1], D[4] * 4).slice(), ix = new Uint32Array(M, D[3], D[6]).slice(); /* (waters.h Spilt) */
    const T = new Map(); for (let i = 0; i < ix.length; i += 6) { const a = ix[i], b = ix[i + 1]; if (st[a * 4 + 3] >= 4) continue; const k = `${Math.floor(pos[a * 3] / 800)}_${Math.floor(pos[a * 3 + 2] / 800)}`; T.has(k) || T.set(k, []); T.get(k).push([a, b]); }
    for (const P of [...T.values()].filter((_, i) => i % 12 === 0)) { settle(w, pos[P[0][0] * 3], pos[P[0][0] * 3 + 2]); for (const [a, b] of P) { const [x, y, z] = [0, 1, 2].map((e) => (pos[a * 3 + e] + pos[b * 3 + e]) / 2), g = S.height(x, z); if (g !== g) continue; m++; if (Math.abs(y - g - 0.5) > 1) off.push(`${Math.round(x)} ${Math.round(z)}`); } } }
  const few = (A, of = n) => `${A.length} of ${of} points${A.length ? `: ${A.slice(0, 6).join('; ')}` : ''}`;
  return [{ name: `${id}: the Aare is water from lake to lake`, ok: !dry.length, why: few(dry, A.length * 3) }, { name: `${id}: a river's water stands over its bed (all but one point in a hundred)`, ok: n > 5000 && land.length < n / 100, why: few(land) }, { name: `${id}: and under the land beside it`, ok: over.length < n / 200, why: few(over) },
    { name: `${id}: it runs over no road`, ok: !wet.length, why: few(wet) }, { name: `${id}: nor uphill, but in a gorge`, ok: uphill.length < n / 50, why: few(uphill) }, { name: `${id}: a small stream lies on the ground, half a metre up`, ok: m > 300 && off.length < m / 50, why: few(off, m) }, { name: `${id}: no stream lies on a road`, ok: roads.length < N.length / 200, why: few(roads, N.length) }];
}
