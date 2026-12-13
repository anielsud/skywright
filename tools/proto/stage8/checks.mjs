// Stage 8b prototype checks (area B), on a Node World whose layout applies the chunks' surface files (node/world.mjs
// lazyLayout, as the game's worker): probe.mjs once nyc tools/proto/stage8/checks.mjs  (OUT: env S8_OUT)
//  1 edge points between measured chunks: each chunk's mesh vertices on the shared line (x, z, y) identical; heightAt
//    2 cm either side every 0.5 m
//  2 the outer rim against the unmeasured neighbours: our vertices on the line vs the neighbour's (x, z, y); heightAt
//    2 cm either side every 0.5 m
//  readers: World.sampleGrid, World.groundAt, Layout.heightAt, kindAt at 20,000 points vs the surface file's mesh (physAt)
//  grid: heightAt and kindAt on every 1 m cell centre of the four chunks (for checks 3 and 5, tile_tin's stage5.npz)
import { writeFileSync, mkdirSync } from 'node:fs';
export default async function ({ w, src }) {
  const OUT = process.env.S8_OUT; mkdirSync(OUT, { recursive: true });
  const { physAt, physIndex } = await src('layout/mesh.js');
  const L = w.layout, SET = [-6000, -3000, -5000, -2000], CH = ['-12,-5', '-12,-6', '-11,-5', '-11,-6'], res = {};
  if (process.env.S8_NOSF) for (const k of CH) delete L.index.get(k).sf; /* (the same checks on today's meshes of the chunks: the baseline) */
  const meshOf = (k) => { L.heightAt((+k.split(',')[0] + 0.5) * 500, (+k.split(',')[1] + 0.5) * 500); const c = L.chunks.get(k); return c?.m?.fine; };
  res.surf = Object.fromEntries(CH.map((k) => [k, meshOf(k)?.surfStats || null]));
  const onLine = (m, axis, v, a0, a1) => { const P = m.pos, o = []; const used = new Uint8Array(P.length / 3); for (const q of m.idx) used[q] = 1;
    for (let i = 0; i < P.length / 3; i++) if (used[i] && P[i * 3 + (axis === 'x' ? 0 : 2)] === v) { const t = P[i * 3 + (axis === 'x' ? 2 : 0)]; if (t >= a0 && t <= a1) o.push([t, P[i * 3 + 1]]); }
    const s = new Map(); for (const [t, y] of o) { const k = t.toFixed(4); if (!s.has(k)) s.set(k, new Set()); s.get(k).add(y.toFixed(4)); } return s; };
  const cmp = (A, B) => { let onlyA = 0, onlyB = 0, ydiff = 0, n = 0; for (const [t, ys] of A) { n++; if (!B.has(t)) { onlyA++; continue; } const yb = B.get(t); for (const y of ys) if (!yb.has(y)) { ydiff++; break; } } for (const t of B.keys()) if (!A.has(t)) onlyB++; return { points: n, onlyA, onlyB, heightsDiffer: ydiff }; };
  const sweep = (axis, v, a0, a1) => { let mx = 0, at = null, n = 0, over1 = 0, over5 = 0; for (let t = a0; t <= a1; t += 0.5) { const [x1, z1, x2, z2] = axis === 'x' ? [v - 0.02, t, v + 0.02, t] : [t, v - 0.02, t, v + 0.02]; const a = L.heightAt(x1, z1), b = L.heightAt(x2, z2); if (!(a === a && b === b)) continue; n++; const d = Math.abs(a - b); if (d > 0.01) over1++; if (d > 0.05) over5++; if (d > mx) { mx = d; at = [x1, z1, +a.toFixed(3), +b.toFixed(3)]; } } return { n, max: +mx.toFixed(4), over1cm: over1, over5cm: over5, at }; };
  // 1: inner lines
  const inner = [['x', -5500, -3000, -2000, ['-12,-5', '-11,-5'], ['-12,-6', '-11,-6']], ['z', -2500, -6000, -5000, ['-12,-5', '-12,-6'], ['-11,-5', '-11,-6']]];
  res.inner = inner.map(([ax, v, a0, a1, p, q]) => ({ line: `${ax}=${v}`, verts: [cmp(onLine(meshOf(p[0]), ax, v, a0, a1), onLine(meshOf(p[1]), ax, v, a0, a1)), cmp(onLine(meshOf(q[0]), ax, v, a0, a1), onLine(meshOf(q[1]), ax, v, a0, a1))], sweep: sweep(ax, v, a0, a1) }));
  // 2: outer rim, per side, our chunk vs its neighbour
  const outer = [];
  for (const k of CH) { const [ix, iz] = k.split(',').map(Number);
    for (const [ax, v, nb] of [['x', ix * 500, `${ix - 1},${iz}`], ['x', (ix + 1) * 500, `${ix + 1},${iz}`], ['z', iz * 500, `${ix},${iz - 1}`], ['z', (iz + 1) * 500, `${ix},${iz + 1}`]]) {
      if (CH.includes(nb)) continue; const a0 = ax === 'x' ? iz * 500 : ix * 500, a1 = a0 + 500;
      outer.push({ chunk: k, neighbour: nb, line: `${ax}=${v}`, verts: cmp(onLine(meshOf(k), ax, v, a0, a1), onLine(meshOf(nb), ax, v, a0, a1)), sweep: sweep(ax, v, a0, a1) }); } }
  res.outer = outer;
  // readers
  let rd = { n: 0, sampleGrid: 0, groundAt: 0, heightAt: 0, kind: 0, maxd: 0 }, seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = 0; i < 20000; i++) { const x = SET[0] + rnd() * 1000, z = SET[1] + rnd() * 1000, k = Math.floor(x / 500) + ',' + Math.floor(z / 500), c = L.chunks.get(k), m = c.m.fine, ix = c.phys, h = physAt(c.L, m, ix, x, z); if (!(h === h)) continue; rd.n++;
    const a = w.sampleGrid(x, z), g = w.groundAt(x, z, 1e4), b = L.heightAt(x, z); if (Math.abs(a - h) > 1e-4) rd.sampleGrid++; if (Math.abs(b - h) > 1e-4) rd.heightAt++; if (g && g.type !== 'runway' && Math.abs(g.h - h) > 1e-4) rd.groundAt++; rd.maxd = Math.max(rd.maxd, Math.abs(a - h)); }
  res.readers = rd;
  // grid for checks 3, 5
  const H = new Float32Array(1000 * 1000), K = new Int16Array(1000 * 1000);
  for (let j = 0; j < 1000; j++) for (let i = 0; i < 1000; i++) { const x = SET[0] + i + 0.5, z = SET[1] + j + 0.5; H[j * 1000 + i] = L.heightAt(x, z); K[j * 1000 + i] = L.kindAt(x, z); }
  writeFileSync(OUT + '/grid_h.f32', Buffer.from(H.buffer)); writeFileSync(OUT + '/grid_k.i16', Buffer.from(K.buffer));
  writeFileSync(OUT + '/checks.json', JSON.stringify(res, null, 1));
  return res;
}
