// Node suite: every tunnel of a place's squares (kern/squares.h), from its lanes, on both sides: a wall (or a gallery's parapet) and a roof all the way, facing in, and a road to drive on that no square is missing under.
// Which squares have tunnels: those with their lamps (or, where a place has none of those, all of its squares' lanes under its land). A point every 4 m, and nothing asked of the last 6 m by a mouth.
//   #904: one wall of every tunnel faced out, seen from nowhere inside and driven through; four tunnels stopped under the middle of a river, where all is water and no square had been drawn
import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { read } from './fixtures/ways.js';
export const nodeSuite = { files: ['kern/squares.h', 'kern/parts.h', 'kern/squaresAsk.h', 'kern/tubes.h', 'tools/test/fixtures/ways.js', 'tools/bake/squares.cpp'], headless: true };
export const cases = () => [{ id: 'nyc', world: 'nyc', cost: 25 }, { id: 'lauterbrunnen', world: 'lauterbrunnen', cost: 6 }];

const STEP = 4, SIDE = 400, MOUTH = 6, UNDER = -3, sq = (x, z) => `${Math.floor(x / SIDE)}_${Math.floor(z / SIDE)}`;
export async function runCase({ id }) {
  const { worldAt, settle } = await import('./node/world.mjs'), { world: w } = await worldAt(id), dir = new URL(`../../assets/real/${id}/squares/`, import.meta.url), idx = JSON.parse(readFileSync(new URL(`../../assets/real/${id}/squares.json`, import.meta.url)));
  const lamp = idx.names.indexOf('tunnel_lamp'), has = new Set(), lit = new Set(); for (let i = 0; i < idx.n.length; i += 2) has.add(`${idx.n[i]}_${idx.n[i + 1]}`);
  if (lamp >= 0) for (let i = 0; i < idx.p.length; i += 2) { const k = `${idx.p[i]}_${idx.p[i + 1]}`, b = gunzipSync(readFileSync(new URL(`p/${k}.gz`, dir))); for (let s = 0; s < b.readUInt32LE(16); s++) if (b.readUInt16LE(28 + s * 8) === lamp) lit.add(k); }
  const at = new Map(), seen = new Set(), lost = []; const names = readdirSync(new URL('t/', dir)).map((f) => f.split('.')[0]).filter((k) => !lit.size || lit.has(k));
  for (const f of names) { const r = read(readFileSync(new URL(`t/${f}.gz`, dir))); for (const p of [...r.lanes, ...r.turns]) for (let k = 0; k + 1 < p.length; k++) {
    const a = p[k], b = p[k + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]); for (let s = Math.min(l, STEP) / 2; s < l; s += STEP) {
      const [x, y, z] = [0, 1, 2].map((e) => a[e] + (b[e] - a[e]) * s / l), c = sq(x, z), K = `${Math.round(x / 2)},${Math.round(z / 2)},${Math.round(y / 3)}`; if (y < UNDER && !has.has(c)) lost.push(c); if (seen.has(K) || !has.has(c) || (!lit.size && w.groundAt(x, z, 1e4).h - y < 2.5)) continue;
      seen.add(K); at.has(c) || at.set(c, []); at.get(c).push([x, y, z, (b[0] - a[0]) / l, (b[2] - a[2]) / l]); } } }
  const E = w.squares.E, r = E.halloc(56) >>> 0, o = E.halloc(80) >>> 0, hit = (...a) => { new Float64Array(E.memory.buffer, r, 7).set(a); return E.squareRay(r, 0, o) || E.partRay(r, o); }, walls = [], roofs = [], lids = [], shut = [], skins = []; let n = 0, lamps = 0, off = 0, made = 0;
  try {
    for (const [c, L] of at) {
      const [a, b] = c.split('_').map(Number); settle(w, (a + 0.5) * SIDE, (b + 0.5) * SIDE);
      if (id === 'nyc') { E.tubesTold(a, b, o); const q = Array.from(new Float64Array(E.memory.buffer, o, 9)); made += q[1]; lamps += q[6]; off += q[7]; if (q[0] && !(q[1] >= q[0] * 0.98 && q[2] < 1.2 && q[3] > 0.8 && q[8] <= q[0] * 0.01 && q[4] > -0.5 && q[5] < 9)) skins.push(`${c}: ${q.map((v) => +v.toFixed(2))}`); }
      for (const [x, y, z, dx, dz] of L) {
        if (E.squareTunnel(x, z, y + 0.5) && (w.wallBoxes(x, z, 1, []) || []).some((b) => b.id < 5e6 && b.y0 < y + 2.5 && b.y1 > y + 2.5 && Math.abs((x - b.x) * b.ux + (z - b.z) * b.uz) < b.hl && Math.abs((z - b.z) * b.ux - (x - b.x) * b.uz) < b.hw)) shut.push([x, y, z].map(Math.round).join(' '));
        for (let e = 0; e < STEP; e++) { const X = x + dx * e, Z = z + dz * e; if (E.squareTunnel(X, Z, y + 0.5) && [0.9, 1.3, 1.7, 2.1, 2.5].some((h) => w.groundAt(X, Z, y + h).h > y + 1)) { lids.push([X, y, Z].map(Math.round).join(' ')); break; } }
        if (![0, MOUTH, -MOUTH].every((s) => E.squareTunnel(x + dx * s, z + dz * s, y + 0.5))) continue; n++;
        for (const s of [-1, 1]) if (![[0.5, 0], [1.2, 0], [0.5, 0.1]].some(([h, e]) => hit(x + dx * e, y + h, z + dz * e, -dz * s, 0, dx * s, 40))) walls.push([x, y, z].map(Math.round).join(' ')); /* (0.1 m on: between two of a parapet's blocks is a hair's breadth) */ if (!hit(x, y + 1, z, 0, 1, 0, 60)) roofs.push([x, y, z].map(Math.round).join(' '));
      }
    }
  } finally { E.hfree(r); E.hfree(o); }
  const few = (L) => `${L.length} of ${n} points in ${at.size} squares${L.length ? `: ${L.slice(0, 6).join('; ')}` : ''}`;
  const skin = id === 'nyc' ? [{ name: 'nyc: the tiles on every tunnel lie along it, neither stretched nor squeezed (#1026)', ok: !skins.length && made > 1e4, why: `${skins.length} squares of ${at.size} (square: triangles there, made, most and least along, lowest and highest up, lamps, off, ceiling pulled): ${skins.slice(0, 8).join('; ')}` }, { name: 'nyc: and every lamp hangs where the light in them is', ok: lamps > 500 && off <= lamps * 0.05, why: `${off} of ${lamps}` }] : [];
  return [...skin, { name: `${id}: a wall on both sides of every tunnel, all the way`, ok: !walls.length && n > 100, why: few(walls) }, { name: `${id}: and a roof`, ok: !roofs.length, why: few(roofs) }, { name: `${id}: a car's roof is never put up on what is over a tunnel, by its mouth neither`, ok: !lids.length, why: few(lids) }, { name: `${id}: no building over a tunnel has its walls down in it (tools/bake/feet.mjs)`, ok: !shut.length, why: few(shut) }, { name: `${id}: no road under the water runs into a square that isn't there`, ok: !lost.length, why: [...new Set(lost)].join(' ') || `${has.size} squares` }];
}
