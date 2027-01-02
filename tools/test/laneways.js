// Node suite: a place that is no city, whose squares' lanes were made of its old roads' (tag old-roads; Bora Bora's; the Jungfrau's, up hills and through tunnels).
//   stored     every file opens; hardly a lane between two junctions too short for a car; all links
//              lead to a line that begins or ends at that very cm; nobody has a light or a sign to stop at (in the Jungfrau side roads give way); those near the town on the ground there; a car
//              that starts on the road stands on one of them
//   low ..     at every level of detail: as many cars about as there used to be, as far as cars are drawn; no taxi, no city bus; minutes of driving with nobody
//              lost, off the ground or stuck for good; people walk in the Jungfrau's villages (#891), nowhere in Bora Bora
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const nodeSuite = { files: ['kern/driving.h', 'kern/cars.h', 'kern/ways.h', 'src/vehicles.js', 'src/squares.js', 'assets/real/*/squares/t/*'], headless: true };
const PLACES = { islands: { town: [5699, -3909], start: [5593.5, -3867.1] }, lauterbrunnen: { town: [-1757, 585], start: [259.4, 1830.7] } }, dirOf = (place) => fileURLToPath(new URL(`../../assets/real/${place}/squares/`, import.meta.url)), ABOUT = { low: 62, medium: 106, high: 166, ultra: 166 }, FAR = { low: 1200, medium: 1800, high: 3000, ultra: 3000 };
export const cases = () => Object.keys(PLACES).flatMap((place) => (existsSync(dirOf(place) + 't') ? [{ id: `${place} stored`, place, tier: 'stored', cost: 6 }, ...(place === 'islands' ? Object.keys(ABOUT) : ['low', 'high']).map((tier) => ({ id: `${place} ${tier}`, place, tier, cost: 8 }))] : []));

export async function runCase(c) {
  const { nodeWorld, squaresAt } = await import('./node/world.mjs'), out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: good ? '' : String(why) });
  const DIR = dirOf(c.place), { town: TOWN, start: START } = PLACES[c.place], tier = c.tier === 'stored' ? 'low' : c.tier, { world: w } = await nodeWorld(c.place, tier), S = await squaresAt(w, ...TOWN);
  try {
    if (c.tier === 'stored') {
      const { read } = await import('./fixtures/ways.js'), W = new Map(readdirSync(DIR + 't').map((f) => { const r = read(readFileSync(DIR + 't/' + f)); return [f.slice(0, -3), r]; }));
      // (every line's points, m)
      const lines = [], bad = { link: [], ctl: 0, name: 0 }, ends = new Map(); let joints = 0, metres = 0;
      for (const [k, r] of W) { const v = r.v; joints += v.j_x.length; bad.ctl += v.l_ctl.some((x) => x === 1 || x === 2) + v.p_x.length + v.s_x.length; bad.name += r.h.names.some(Boolean);
        for (const t of 'lt') { const P = t === 'l' ? r.lanes : r.turns; P.forEach((p) => lines.push(p)); ends.set(t + k, P); } }
      const at = (sq, a, c1, n) => ends.get(`l${a + (sq % 3) - 1}_${c1 + Math.floor(sq / 3) - 1}`)?.[n], meet = (p, r) => p && r && p.every((u, e) => Math.abs(u - r[e]) < 0.006);
      for (const [k, r] of W) { const [a, c1] = k.split('_').map(Number), v = r.v, T = ends.get(`t${k}`), L1 = ends.get(`l${k}`); let o = 0; v.l_nnext.forEach((n, i) => { for (let e = 0; e < n; e++, o++) if (!meet(L1[i].at(-1), at(v.n_sq[o], a, c1, v.n_lane[o])?.[0])) bad.link.push(`${k} lane ${i}`); }); T.forEach((p, i) => { if (!meet(p[0], at(v.t_from_sq[i], a, c1, v.t_from[i])?.at(-1)) || !meet(p.at(-1), at(v.t_to_sq[i], a, c1, v.t_to[i])?.[0])) bad.link.push(`${k} turn ${i}`); }); }
      for (const p of lines) for (let e = 1; e < p.length; e++) metres += Math.hypot(p[e][0] - p[e - 1][0], p[e][2] - p[e - 1][2]);
      /* (New York's have 126 in 280 824; the Jungfrau's come from the same pipeline) */ let tight = 0, many = 0; for (const r of W.values()) r.lanes.forEach((p, i) => { many++; if (r.v.l_from[i] >= 0 && r.v.l_to[i] >= 0 && p.reduce((m, e, k) => (k ? m + Math.hypot(e[0] - p[k - 1][0], e[2] - p[k - 1][2]) : 0), 0) < 4.5) tight++; }); ok('hardly a lane between two junctions too short for a car', tight <= many / 1000, `${tight} of ${many}`);
      ok('lanes and junctions', metres > 5000 && joints > 5, [metres, joints]); ok('lines meet at the very cm', !bad.link.length, `${bad.link.length}: ${bad.link.slice(0, 5)}`); ok('no light, no stop sign; only in the Jungfrau does a side road give way, and have a name', !bad.ctl && (c.place === 'islands' ? !bad.name && ![...W.values()].some((r) => r.v.l_ctl.some(Boolean)) : bad.name > 100 && [...W.values()].some((r) => r.v.l_ctl.includes(3))), [bad.ctl, bad.name]);
      const H = []; for (const l of lines) for (const [x, y, z] of l) { if (Math.hypot(x - TOWN[0], z - TOWN[1]) > 600) continue; if (S.height(x, z) !== S.height(x, z)) continue; H.push(Math.abs(y - w.groundAt(x, z, y + 0.3).h)); } /* (at its height: over a bridge, in a tunnel. One in a hundred is 3 to 20 cm off: points at the very border of two squares, and where a bank was cut after the lane was laid; 118 of 12,361 in 1.643.0, 125 since the roads beyond the valley) */ H.sort((a, b) => a - b); ok('on the ground', H.length > 1000 && H[Math.floor(H.length * 0.985)] < 0.03 && H.at(-1) < (c.place === 'islands' ? 0.12 : 0.35), [H.length, H.at(-1)]);
      const { roadStart } = await import('../../src/landStart.js'), { pos: p, heading: h } = roadStart(w); let by = 9; for (const r of W.values()) for (const l of r.lanes) for (let e = 0; e + 1 < l.length; e++) { const dx = l[e + 1][0] - l[e][0], dz = l[e + 1][2] - l[e][2], d = Math.hypot(dx, dz), t = Math.max(0, Math.min(d, ((p.x - l[e][0]) * dx + (p.z - l[e][2]) * dz) / d)); if ((-Math.sin(h) * dx - Math.cos(h) * dz) / d > 0.95) by = Math.min(by, Math.hypot(l[e][0] + dx / d * t - p.x, l[e][2] + dz / d * t - p.z)); }
      ok('a start on the road: where it was, on a lane, the way it goes', Math.hypot(p.x - START[0], p.z - START[1]) < 1 && by < 1.5, [p.x, p.z, by]);
      return out;
    }
    await (await import('../../src/trafficModels.js')).trafficModels('low'); /* (the cars at their real sizes, as in the game: else a suite that had loaded them before this one, places, changed how they drove here, #894) */
    const { Vehicles } = await import('../../src/vehicles.js'), V = new Vehicles({ add() {}, remove() {} }, w, 0), K = V.K, cam = { x: TOWN[0], y: 40, z: TOWN[1] };
    try {
      ok('as many as it is given', K.nMove === ABOUT[tier] + 3, K.nMove); { const first = K.nMove - ABOUT[tier], pool = K.list.slice(first, K.nMove).map((q) => q.type); ok('no city bus, no taxi', !pool.some((t) => t === 'taxi' || t === 'citybus'), pool); } ok(c.place === 'islands' ? 'nobody walks' : 'people walk in its villages', !!w.crowd?.on === (c.place !== 'islands'));
      /* (they stood along a made-up street through each town's middle: across the Jungfrau's meadows, #1070) */ { const out_ = K.parked.filter((q) => Math.hypot(q.p.x, q.p.z) > 900).map((q) => [q.type, Math.round(q.p.x), Math.round(q.p.z)]); ok('no car parked away from the airfield, where nothing lays out a place for it', !out_.length, `${out_.length}: ${JSON.stringify(out_.slice(0, 4))}`); }
      /* (how far from the ground a car is: that a metre round it at the nearest, for one that cuts a bend stands beside the road's edge, where a bank may be 36 cm up; failed now and then by a centimetre, 2026-12) */
      const off = (q) => Math.min(...[[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => Math.abs(q.y - 0.02 - w.groundAt(q.x + x, q.z + z, q.y + 0.3).h)));
      const stood = new Map(), many = []; let first = '', low = 0, far = 0, long = 0, lost = 0, sum = 0, n = 0; for (let i = 0; i < 1800; i++) { w.t += 0.1; V.update(0.1, cam); if (i % 10) continue; const D = K.driven(); many.push(D.length); for (const q of D) { n++; sum += q.v; if (!(q.y > -5 && q.y < 4000)) lost++; const d = Math.hypot(q.x - cam.x, q.z - cam.z); far = Math.max(far, d); if (q.v < 0.1) { const k = (stood.get(q.i) || 0) + 1; stood.set(q.i, k); long = Math.max(long, k); } else stood.delete(q.i); if (d < 500) { if (S.height(q.x, q.z) === S.height(q.x, q.z) && off(q) > 0.35) { low++; first ||= `car ${q.i} at ${[q.x, q.y, q.z].map((e) => e.toFixed(1))}, second ${i / 10}`; } } } }
      ok('as many about as there were', Math.min(...many) > ABOUT[tier] * 0.7 && Math.max(...many) <= ABOUT[tier], [Math.min(...many), Math.max(...many)]); ok('as far as they are drawn', far > FAR[tier] * 0.9 && far < FAR[tier] * 1.02, far); ok('they get on', sum / n > 6 && long < 60, [sum / n, long]); ok('none lost, none off the ground', !lost && !low, [lost, low, first]);
    } finally { V.dispose(); }
    return out;
  } finally { w.dispose(); }
}
