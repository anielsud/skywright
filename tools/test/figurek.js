// Node suite: a crew figure built in compiled code (kern/cloth.h, src/figureK.js) is the one JavaScript built (ref/figure.js): each outfit
// seated at each kind of control it's worn at, a rider, one standing; every triangle's corners, colours and bones, whatever order its points are in.
import { buildCrew, OUTFITS } from '../../src/crew.js';
import { figureGeometry } from './ref/figure.js';
export const nodeSuite = { files: ['src/crew.js', 'src/body.js', 'src/figureK.js', 'src/kernMod.js', 'kern/figure.cpp', 'kern/cloth.h', 'kern/prims.h', 'kern/mem.h', 'kern/common.h', 'vendor/kern/figure.js', 'tools/test/figurek.js', 'tools/test/ref/figure.js'] };
const CTL = { airline: 'yoke', heli: 'cyclic', medic: 'none', driver: 'wheel', boat: 'wheel', mx: 'bars', sport: 'bars' };
export function cases() {
  const L = Object.keys(OUTFITS).map((o, i) => ({ id: `${o} seated`, o, ctl: CTL[o] || 'stick', seed: i, cost: 2 })); L.push({ id: 'street clothes, standing', o: 'light', ctl: 'none', stand: true, seed: 2, colors: { head: 'bare', glasses: true }, cost: 2 }, { id: 'pressure suit, standing', o: 'space', ctl: 'none', stand: true, seed: 1, cost: 2 });
  L.push({ id: 'in a seat, on the floor', o: 'jet', ctl: 'stick', seed: 3, seat: { panTop: -0.06, backZ: 0.13, tilt: 0.25, backTop: 0.62, floor: -0.35, feet: 'floor' }, cost: 2 }, { id: 'pressure suit in a seat', o: 'space', ctl: 'stick', seed: 0, seat: { panTop: -0.08, backZ: 0.12, tilt: 0.2, backTop: 0.7, floor: null, feet: 'pedals' }, cost: 2 }, { id: 'F-16 grips, toe brakes', o: 'racer', ctl: 'stick', seed: 2, helm: { grips: 'f16', toeBrakes: 1 }, cost: 2 }); return L;
}
// a material's triangles without the ones with no area (two corners in one place): each corner's 17 numbers, bones spread out over the rig's 18
const K = 9 + 18; function corners(g) {
  const { position: p, normal: n, color: c, skinIndex: b, skinWeight: w } = g.attributes, ix = g.index.array, P = p.array, o = []; const same = (i, j) => Math.abs(P[i * 3] - P[j * 3]) + Math.abs(P[i * 3 + 1] - P[j * 3 + 1]) + Math.abs(P[i * 3 + 2] - P[j * 3 + 2]) < 2e-7;
  for (let t = 0; t < ix.length; t += 3) { const T = [ix[t], ix[t + 1], ix[t + 2]]; if (same(T[0], T[1]) || same(T[1], T[2]) || same(T[2], T[0])) continue; const f = new Float64Array(3 * K); T.forEach((i, e) => { for (let k = 0; k < 3; k++) { f[e * K + k] = P[i * 3 + k]; f[e * K + 3 + k] = n.array[i * 3 + k]; f[e * K + 6 + k] = c.array[i * 3 + k]; } for (let k = 0; k < 4; k++) f[e * K + 9 + b.array[i * 4 + k]] += w.array[i * 4 + k]; }); o.push(f); } return o;
}
const turned = (f, r) => { const o = new Float64Array(f.length); for (let e = 0; e < 3; e++) o.set(f.subarray(((e + r) % 3) * K, ((e + r) % 3 + 1) * K), e * K); return o; };
export const LIM = [2e-5, 0.02, 1e-6, 1e-4]; // (a point: 20 micrometres; a normal: a degree; a colour; a bone's share)
export function differences(A, B) { // (the worst of each, and how many triangles are over)
  const worst = [0, 0, 0, 0], off = []; for (let t = 0; t < B.length; t++) { let best = null; for (let r = 0; r < 3; r++) { const f = r ? turned(A[t], r) : A[t], m = [0, 0, 0, 0]; for (let i = 0; i < f.length; i++) { const k = i % K, j = k < 3 ? 0 : k < 6 ? 1 : k < 9 ? 2 : 3, d = Math.abs(f[i] - B[t][i]); if (!(d <= m[j])) m[j] = d; } if (!best || m[0] < best[0]) best = m; if (best[0] < LIM[0]) break; } best.forEach((d, j) => { if (!(d <= worst[j])) worst[j] = d; }); if (best.some((d, j) => !(d <= LIM[j]))) off.push(t); } return { worst, off };
}
export async function runCase(c) {
  let F; const t0 = performance.now(); try { F = buildCrew(c.o, c.ctl, { stand: !!c.stand, seed: c.seed, colors: c.colors || null, seat: c.seat || null, helm: c.helm || null }); } catch (e) { return [{ name: `${c.id}: builds`, ok: false, why: e.stack }]; } const ms = performance.now() - t0;
  const A = Object.fromEntries(F.children.filter((m) => m.isSkinnedMesh).map((m) => [m.material.name.replace('crew_', ''), m.geometry])), B = figureGeometry(F.userData.crewRig.rig), bad = [], w = [0, 0, 0, 0]; let n = 0;
  for (const k of new Set([...Object.keys(A), ...Object.keys(B).filter((k) => B[k])])) { if (!A[k] || !B[k]) { bad.push(`${k}: ${A[k] ? 'not in the reference' : 'missing'}`); continue; } const a = corners(A[k]), b = corners(B[k]); n += b.length; if (a.length !== b.length) { bad.push(`${k}: ${a.length} triangles / ${b.length}`); continue; } const d = differences(a, b); d.worst.forEach((x, j) => { if (!(x <= w[j])) w[j] = x; }); if (d.off.length) bad.push(`${k}: ${d.off.length} of ${b.length} off (from ${d.off.slice(0, 3)}), worst ${d.worst.map((x) => x.toPrecision(2))}`); }
  const spare = Object.values(A).reduce((s, g) => s + g.attributes.position.count - new Set(g.index.array).size, 0);
  return [{ name: `${c.id}: the figure is the JavaScript's`, ok: n > 1e4 && !bad.length, why: bad.join('; ') || `${n} triangles, off by ${w.map((x) => x.toPrecision(2)).join(' / ')}; ${ms.toFixed(0)} ms with its posture` }, { name: `${c.id}: no points nothing uses`, ok: spare < 600, why: `${spare}` }];
}
