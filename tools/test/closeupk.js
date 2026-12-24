// Node suite: the ground round the camera in C++ (kern/closeup.h, src/closeUpK.js) against the JavaScript it was ported from (ref/closeup.js), both beside one real
// World: where the two squares are, whether they are shown, what is left out under them, and every point and triangle, along flights low over the roads, up
// and down, out of the place and back; and that a move works out only the heights it hasn't got.
import { nodeWorld } from './node/world.mjs';
import { mulberry32 } from '../../src/noise.js';
import { closeUpOf } from './ref/closeup.js';
export const nodeSuite = { files: ['kern/closeup.h', 'kern/ground.h', 'kern/game.cpp', 'src/closeUpK.js', 'src/world.js', 'src/roadgrade.js', 'tools/test/ref/closeup.js', 'tools/test/closeupk.js'], headless: true };
export const cases = () => [['nyc', 'low', 20], ['canyon', 'medium', 5], ['islands', 'high', 5], ['lauterbrunnen', 'ultra', 5]].map(([place, tier, cost]) => ({ id: `${place} ${tier}`, place, tier, cost }));

export async function runCase({ place, tier }) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${place} ${tier}: ${name}`, ok: !!good, why: String(why).slice(0, 400) });
  const lazy = globalThis.SKY_LAYOUT_LAZY; let W; globalThis.SKY_LAYOUT_LAZY = false; /* (its roads' chunks aren't in it) */ try { W = (await nodeWorld(place, tier)).world; } finally { if (lazy === undefined) delete globalThis.SKY_LAYOUT_LAZY; else globalThis.SKY_LAYOUT_LAZY = lazy; }
  const N = W.near, O = closeUpOf(W), R = mulberry32(9), D = O.detailD, n = D + 1, half = W.half; let bad = '', turned = 0, frames = 0, moves = 0, most = 0, last = -1; const saw = new Set();
  const look = (what, c) => {
    frames++; N.update(c); O.updatePatch(c); O.updateDetail(c); if (bad) return; const no = (s) => { bad ||= `${what} (${[c.x, c.y, c.z].map(Math.round)}): ${s}`; };
    for (const [q, o, m] of [[N.patch, O.patch, W.terrainMat], [N.detail, O.detail, W.patchMat]]) {
      const name = q === N.patch ? 'the patch' : 'the detail', skip = m.userData.U.skipRect.value.toArray(), was = (q === N.patch ? O.terrainMat : O.patchMat).userData.U.skipRect.value.toArray();
      if (q.shown !== o.visible) no(`${name} shown: ${q.shown}`); if (skip.some((v, i) => v !== was[i])) no(`${name} leaves out ${skip}, not ${was}`); saw.add(name + q.shown); if (!q.shown) continue;
      const P = q.array(0), G = o.geometry.attributes, A = G.position.array; if (P.length !== (q === N.patch ? A.length : (n * n + 4 * D) * 3)) no(`${name}: ${P.length} numbers`); /* (the old one kept room for its skirt twice) */ for (let i = 0; i < P.length; i++) if (P[i] !== A[i]) { no(`${name}'s number ${i} of ${A.length}: ${P[i]}, not ${A[i]}`); break; }
      const b = q.box; if (Math.fround(b[0]) !== A[0] || Math.fround(b[1]) !== A[2] || Math.abs(b[2] - A[(q === N.patch ? O.patchP : D) * 3]) > 0.01) no(`${name}'s square ${b}`);
      if (q === N.detail) { const F = q.array(1), B = G.normal.array; for (let i = 0; i < F.length; i++) { const d = Math.abs(F[i] - B[i]); if (!(d <= turned)) turned = d === d ? d : Infinity; } }
    }
    if (N.detail.shown && N.detail.ver !== last) { if (moves++ && last === N.detail.ver - 1 && what === 'along') most = Math.max(most, N.worked); last = N.detail.ver; }
  };
  const roads = W.net.roads.filter((r) => r.kind !== 'rail' && r.pts.length > 10), over = (x, z, up) => ({ x, y: W.sampleGrid(x, z) + up, z });
  look('first', over(0, 0, 3));
  for (let k = 0; k < 12; k++) { const r = roads[Math.floor(R() * roads.length)], p = r.pts[Math.floor(R() * r.pts.length)]; look('a road', over(p.x, p.z, 3)); }
  for (let k = 0; k < 4; k++) { let x = (R() - 0.5) * half, z = (R() - 0.5) * half; const a = R() * 6.28, s = O.detailS * D / 14; look('there', over(x, z, 20)); for (let i = 0; i < 40; i++) { x += Math.cos(a) * s; z += Math.sin(a) * s; look('along', over(x, z, 20 + 10 * Math.sin(i))); } }
  for (const up of [100, 300, 380, 600, 300, 5]) look(`${up} m up`, over(400, -300, up));
  for (const [a, b] of [[1, 0], [0, -1], [-1, 0.99]]) for (const f of [0.8, 0.97, 0.999, 1.001, 1.3, 2, 1.3, 1.001, 0.99, 0.9]) look(`${f} of the way out`, over(a * f * half, b * f * half, 10));
  ok('the same squares, shown when they were, every point where it was', !bad, bad || `${frames} frames, ${moves} moves`); ok('facing the same way', turned < 2e-7, turned); ok('all of it was seen', saw.size === 4, [...saw]);
  const same = (q, o) => { const A = q.array(2), B = o.geometry.index.array; return A.length === B.length && A.every((v, i) => v === B[i]); }; ok('the same triangles', same(N.patch, O.patch) && same(N.detail, O.detail));
  ok('a move works out only what it hasn\'t got', moves > 40 && most < 0.36 * n * n + 16 * n, `${most} of ${n * n} at most`);
  return out;
}
