// Node suite: a place that is no city, whose old lanes were made its squares' own (tools/bake/lanes_ways.cpp: Bora Bora's): the same streets, driven as before.
//   stored     every file opens and says what the old lanes say: each stretch of them has a lane over it, the same way, at the same speed; a junction for each place three stretches meet and no other; all links
//              lead to a line that begins or ends at that very cm; nobody has a light or a sign to stop at, no street a name; those near the town on the ground there; a car
//              that starts on the road stands where it did, on one of them
//   low ..     at every level of detail: nobody on the old lanes any more; as many cars about as there used to be, as far as cars were drawn; no taxi, no city bus; minutes of driving with nobody
//              lost, off the ground or stuck for good; nobody walks
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const nodeSuite = { files: ['kern/driving.h', 'kern/cars.h', 'kern/ways.h', 'kern/lanes.h', 'kern/roadStart.h', 'src/vehicles.js', 'src/squares.js', 'src/roadLanes.js', 'tools/bake/lanes_ways.cpp', 'tools/bake/lanes_cut.mjs'], headless: true };
const DIR = fileURLToPath(new URL('../../assets/real/islands/squares/', import.meta.url)), ABOUT = { low: 62, medium: 106, high: 166, ultra: 166 }, FAR = { low: 1200, medium: 1800, high: 3000, ultra: 3000 }, TOWN = [5699, -3909], START = [5704.6, -3899.2];
export const cases = () => (existsSync(DIR + 't') ? [{ id: 'stored', cost: 6 }, ...Object.keys(ABOUT).map((id) => ({ id, cost: 8 }))] : []);

export async function runCase(c) {
  const { nodeWorld, squaresAt } = await import('./node/world.mjs'), { roadLanes } = await import('../../src/roadLanes.js'), out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: good ? '' : String(why) });
  const tier = c.id === 'stored' ? 'low' : c.id, { world: w } = await nodeWorld('islands', tier, { squares: true }), S = await squaresAt(w, ...TOWN);
  try {
    if (c.id === 'stored') {
      const { read } = await import('./fixtures/ways.js'), W = new Map(readdirSync(DIR + 't').map((f) => { const r = read(readFileSync(DIR + 't/' + f)); return [f.slice(0, -3), r]; })), L = roadLanes(w.net), C = L.C, q = L.col, SPEED = { highway: 27, main: 20, street: 11 };
      // (every line's points, m; a grid of its stretches)
      const lines = [], grid = new Map(), bad = { link: [], ctl: 0, name: 0 }, ends = new Map(); let joints = 0, metres = 0;
      for (const [k, r] of W) { const v = r.v; joints += v.j_x.length; bad.ctl += v.l_ctl.some(Boolean) + v.j_kind.some(Boolean) + v.p_x.length + v.s_x.length; bad.name += r.h.names.some(Boolean);
        for (const t of 'lt') { const P = t === 'l' ? r.lanes : r.turns; P.forEach((p, i) => lines.push({ t, p, v: v[t + '_speed'][i] / 5 })); ends.set(t + k, P); } }
      const at = (sq, a, c1, n) => ends.get(`l${a + (sq % 3) - 1}_${c1 + Math.floor(sq / 3) - 1}`)?.[n], meet = (p, r) => p && r && p.every((u, e) => Math.abs(u - r[e]) < 0.006);
      for (const [k, r] of W) { const [a, c1] = k.split('_').map(Number), v = r.v, T = ends.get(`t${k}`), L1 = ends.get(`l${k}`); let o = 0; v.l_nnext.forEach((n, i) => { for (let e = 0; e < n; e++, o++) if (!meet(L1[i].at(-1), at(v.n_sq[o], a, c1, v.n_lane[o])?.[0])) bad.link.push(`${k} lane ${i}`); }); T.forEach((p, i) => { if (!meet(p[0], at(v.t_from_sq[i], a, c1, v.t_from[i])?.at(-1)) || !meet(p.at(-1), at(v.t_to_sq[i], a, c1, v.t_to[i])?.[0])) bad.link.push(`${k} turn ${i}`); }); }
      for (const l of lines) for (let e = 0; e + 1 < l.p.length; e++) { const [x0, , z0] = l.p[e], [x1, , z1] = l.p[e + 1], d = Math.hypot(x1 - x0, z1 - z0); if (l.t === 'l') metres += d; const s = { x0, z0, ux: (x1 - x0) / d, uz: (z1 - z0) / d, d, l }; for (let i = Math.floor((Math.min(x0, x1) - 3) / 20); i <= (Math.max(x0, x1) + 3) / 20; i++) for (let j = Math.floor((Math.min(z0, z1) - 3) / 20); j <= (Math.max(z0, z1) + 3) / 20; j++) (grid.get(i + ',' + j) || grid.set(i + ',' + j, []).get(i + ',' + j)).push(s); }
      let n = 0, off = 0, slow = 0; const miss = []; for (let i = 0; i < L.n; i++) { const rd = L.roads[q.road[i]], o = C.start[q.road[i]], by = rd.oneway ? 0 : rd.width / 4, sg = q.fwd[i] ? 1 : -1; for (let e = q.a[i]; e < q.b[i]; e++) { const dx = (C.x[o + e + 1] - C.x[o + e]) * sg, dz = (C.z[o + e + 1] - C.z[o + e]) * sg, d = Math.hypot(dx, dz); if (d < 1) continue; const x = (C.x[o + e] + C.x[o + e + 1]) / 2 - dz / d * by, z = (C.z[o + e] + C.z[o + e + 1]) / 2 + dx / d * by; n++; let best = 9, is = null;
        for (const s of grid.get(Math.floor(x / 20) + ',' + Math.floor(z / 20)) || []) { if ((s.ux * dx + s.uz * dz) / d < 0.7) continue; const t = Math.max(0, Math.min(s.d, (x - s.x0) * s.ux + (z - s.z0) * s.uz)), g = Math.hypot(s.x0 + s.ux * t - x, s.z0 + s.uz * t - z); if (g < best) { best = g; is = s; } } if (best > 1.6) miss.push([x | 0, z | 0, best.toFixed(1)]); off = Math.max(off, best); if (is?.l.t === 'l' && best < 0.3 && Math.abs(is.l.v - (SPEED[rd.kind] ?? 14)) > 0.21) slow++; } }
      ok('every stretch of the old lanes has a lane or a turn over it, the same way', n > 5000 && miss.length < n * 0.002, `${miss.length} of ${n}: ${miss.slice(0, 5).join(' | ')}`); ok('at the speed it had', !slow, slow); ok('all of them, no more', metres > L.cum[L.n - 1] * 0.9 && metres < L.cum[L.n - 1], [metres, L.cum[L.n - 1]]);
      ok('a junction where three stretches meet', joints === L.deg.reduce((m, d) => m + (d >= 3), 0), joints); ok('lines meet at the very cm', !bad.link.length, `${bad.link.length}: ${bad.link.slice(0, 5)}`); ok('no light, no sign, no name', !bad.ctl && !bad.name, [bad.ctl, bad.name]);
      const H = []; for (const l of lines) for (const [x, y, z] of l.p) { if (Math.hypot(x - TOWN[0], z - TOWN[1]) > 600) continue; const g = S.height(x, z); if (g === g) H.push(Math.abs(y - g)); } H.sort((a, b) => a - b); ok('on the ground', H.length > 1000 && H[Math.floor(H.length * 0.99)] < 0.02 && H.at(-1) < 0.12, [H.length, H.at(-1)]);
      const { roadStart } = await import('../../src/landStart.js'), { pos: p, heading: h } = roadStart(w); let by = 9; for (const r of W.values()) for (const l of r.lanes) for (let e = 0; e + 1 < l.length; e++) { const dx = l[e + 1][0] - l[e][0], dz = l[e + 1][2] - l[e][2], d = Math.hypot(dx, dz), t = Math.max(0, Math.min(d, ((p.x - l[e][0]) * dx + (p.z - l[e][2]) * dz) / d)); if ((-Math.sin(h) * dx - Math.cos(h) * dz) / d > 0.95) by = Math.min(by, Math.hypot(l[e][0] + dx / d * t - p.x, l[e][2] + dz / d * t - p.z)); }
      ok('a start on the road: where it was, on a lane, the way it goes', Math.hypot(p.x - START[0], p.z - START[1]) < 1 && by < 1.5, [p.x, p.z, by]);
      return out;
    }
    const { Vehicles } = await import('../../src/vehicles.js'), V = new Vehicles({ add() {}, remove() {} }, w, 0), K = V.K, cam = { x: TOWN[0], y: 40, z: TOWN[1] };
    try {
      ok('nobody on the old lanes', K.nMove === ABOUT[tier] + 3, K.nMove); ok('the old lanes are not even made', K.L.n === 0, K.L.n); { const first = K.nMove - ABOUT[tier], pool = K.list.slice(first, K.nMove).map((q) => q.type); ok('no city bus, no taxi', !pool.some((t) => t === 'taxi' || t === 'citybus'), pool); } ok('nobody walks', !w.crowd?.on);
      const stood = new Map(), many = []; let low = 0, far = 0, long = 0, lost = 0, sum = 0, n = 0; for (let i = 0; i < 1800; i++) { w.t += 0.1; V.update(0.1, cam); if (i % 10) continue; const D = K.driven(); many.push(D.length); for (const q of D) { n++; sum += q.v; if (!(Math.abs(q.y) < 500)) lost++; const d = Math.hypot(q.x - cam.x, q.z - cam.z); far = Math.max(far, d); if (q.v < 0.1) { const k = (stood.get(q.i) || 0) + 1; stood.set(q.i, k); long = Math.max(long, k); } else stood.delete(q.i); if (d < 500) { const g = S.height(q.x, q.z); if (g === g && Math.abs(q.y - 0.02 - g) > 0.35) low++; } } }
      ok('as many about as there were', Math.min(...many) > ABOUT[tier] * 0.7 && Math.max(...many) <= ABOUT[tier], [Math.min(...many), Math.max(...many)]); ok('as far as they are drawn', far > FAR[tier] * 0.9 && far < FAR[tier] * 1.02, far); ok('they get on', sum / n > 6 && long < 60, [sum / n, long]); ok('none lost, none off the ground', !lost && !low, [lost, low]);
    } finally { V.dispose(); }
    return out;
  } finally { w.dispose(); }
}
