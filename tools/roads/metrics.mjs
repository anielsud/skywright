// The road measures (#603 step 1, from #599's survey): a road "station" (a point on a street, main road or highway's
// centre line) measured on a World the way the game draws and drives it, against measured ground (tools/bake/dem.mjs).
// Used by score.mjs (the scorecard), cases.mjs (the case list) and report.mjs (per-chunk metrics for the change report).
//
// Per station (row):
//   cls       street | main | highway;  st: the stratum (#599): tunnel, portal (within 40 m of a tube's end), elevated,
//             ramp (a highway's grade > 3%), junction (within half the width + 10 m of a junction node), waterfront,
//             sloped (the natural ground's grade > 3%), flat
//   cs        the drawn surface's cross-slope across the carriageway (rise / run, both edges tarmac; at grade)
//   cst       the measured ground's cross-slope there (the DEM)
//   dz        the drawn surface's height at the centre minus the DEM's (at grade, on tarmac)
//   step      the biggest height jump between 1 m samples of the drawn surface along the next 10 m (at grade, tarmac)
//   traffic   a traffic car's height (the game's LaneGraph + Vehicles.pathPoint) minus the deck it should be on:
//             physics (World.groundAt) at grade and on bridges: the surface under the car, a deck at most 0.5 m over
//             it (#603 step 5: not a deck over the road it's on), the road's own height in a tube
//   kerb      pavement minus carriageway edge, each side that has one
import { pathToFileURL, fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const src = (n) => import(pathToFileURL(REPO + 'src/' + n).href);
export const CLASSES = ['street', 'main', 'highway'];
export const STRATA = ['flat', 'sloped', 'waterfront', 'junction', 'ramp', 'portal', 'elevated', 'tunnel'];
export const CHUNK = 500;
export const chunkOf = (x, z) => [Math.floor(x / CHUNK), Math.floor(z / CHUNK)];

// the place's baked lanes (src/laneBake.js) for World w, read from its layout's bake (tools/roads/world.mjs: the working
// tree's or another), if they're its network's and layout's (as vehicles.js bakedLanes): else null
export async function lanesFor(w) {
  const { readFileSync, existsSync } = await import('node:fs'), { gunzipSync } = await import('node:zlib'), { decodeLanes, lanesHeader } = await src('laneBake.js');
  const dir = w.layout?.dir; if (!dir) return null; const f = (dir.startsWith('/') ? '' : REPO) + dir.replace(/layout\/$/, '') + 'lanes.bin.gz'; if (!existsSync(f)) return null;
  const u8 = new Uint8Array(gunzipSync(readFileSync(f))), H = lanesHeader(u8);
  if (H.key !== w.netKey || H.lay !== w.layout.layKey) { console.warn(`[lanes] ${f}: baked against another network or layout, not used`); return null; }
  return decodeLanes(u8);
}
// what the measures need from a World, built once: lanes, junction cells
export async function roadCtx(w, dem) {
  const { KIND } = await src('layout/format.js'), { LaneGraph } = await src('laneGraph.js'), { Vehicles } = await import('../test/ref/vehicles.js'), THREE = await import('three');
  const L = w.layout, R = w.net.roads;
  if (!L) throw new Error('no layout in this World');
  const jk = (i, j) => (i + 50000) * 100000 + j + 50000, jcell = new Map(); R.forEach((rd) => (rd.jn || []).forEach(([j]) => { const p = rd.pts[j]; if (!p) return; const k = jk(Math.floor(p.x / 20), Math.floor(p.z / 20)); (jcell.get(k) || jcell.set(k, []).get(k)).push(p); }));
  const nearJ = (x, z, r) => { for (let i = Math.floor((x - r) / 20); i <= Math.floor((x + r) / 20); i++) for (let j = Math.floor((z - r) / 20); j <= Math.floor((z + r) / 20); j++) { const c = jcell.get(jk(i, j)); if (c) for (const p of c) if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) return true; } return false; };
  let seed = 777; const G = new LaneGraph(w.net, () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)); G.surf = (x, z) => L.placeY(x, z);
  const baked = await lanesFor(w), usedBaked = baked ? G.useBaked(baked) : false; /* (the place's baked lanes, #603 step 5, as the game uses them: vehicles.js bakedLanes) */
  const byRoad = new Map(); for (const ln of G.lanes) (byRoad.get(ln.piece.rd) || byRoad.set(ln.piece.rd, []).get(ln.piece.rd)).push(ln);
  const V = { world: w }, o3 = new THREE.Vector3(), d3 = new THREE.Vector3();
  const carAt = (rd, i, x, z) => {
    const ln = (byRoad.get(rd) || []).find((q) => q.piece.a <= i && i < q.piece.b); if (!ln) return null;
    G.ensure(ln); let best = 1e9, bs = 0;
    for (let k = 0; k + 1 < ln.pts.length; k++) { const a = ln.pts[k], b = ln.pts[k + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1; let u = ((x - a.x) * dx + (z - a.z) * dz) / l2; u = Math.max(0, Math.min(1, u)); const d = (a.x + dx * u - x) ** 2 + (a.z + dz * u - z) ** 2; if (d < best) { best = d; bs = ln.len[k] + u * (ln.len[k + 1] - ln.len[k]); } }
    Vehicles.prototype.pathPoint.call(V, ln, bs, o3, d3, null, false); return { y: o3.y - 0.02, x: o3.x, z: o3.z };
  };
  // each road's cumulative length and where its tubes start and end (portals)
  const geo = new Map();
  const geoOf = (rd) => { let g = geo.get(rd); if (g) return g; const P = rd.pts, S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
    const trans = []; if (rd.tube) for (let i = 1; i < P.length; i++) if (!!rd.tube[i] !== !!rd.tube[i - 1]) trans.push(S[i]); geo.set(rd, (g = { S, trans })); return g; };
  const wanted = (rd) => rd.kind !== 'rail' && !rd.minor && CLASSES.includes(rd.kind) && rd.pts.length >= 2;
  return { w, L, R, KIND, dem, nearJ, carAt, geoOf, wanted, lanesBaked: usedBaked };
}

// the stratum of a station on segment i of road rd at x, z (sa: its distance along the road)
export function stratum(ctx, rd, i, x, z, sa) {
  const P = rd.pts, seg = Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z) || 1, { trans } = ctx.geoOf(rd);
  const tube = rd.tube?.[i] && rd.tube?.[i + 1], br = rd.bridge?.[i] && rd.bridge?.[i + 1], tg = Math.abs((rd.terr ? rd.terr[i + 1] - rd.terr[i] : 0) / seg);
  let wet = false; if (rd.wet || rd.terr) for (let k = Math.max(0, i - 3); k <= Math.min(P.length - 1, i + 4); k++) if (rd.wet?.[k] || (rd.terr && rd.terr[k] < 1.5)) wet = true;
  return tube ? 'tunnel' : trans.some((q) => Math.abs(q - sa) < 40) ? 'portal' : br ? 'elevated' : (rd.kind === 'highway' && Math.abs((P[i + 1].y - P[i].y) / seg) > 0.03) ? 'ramp' : ctx.nearJ(x, z, rd.width / 2 + 10) ? 'junction' : wet ? 'waterfront' : tg > 0.03 ? 'sloped' : 'flat';
}

// measure one station: road index ri, segment i, t along it
export function measure(ctx, ri, i, t) {
  const { L, R, KIND, dem, w } = ctx, rd = R[ri], P = rd.pts, a = P[i], b = P[i + 1], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
  const x = a.x + dx * t, z = a.z + dz * t, roadY = a.y + (b.y - a.y) * t, sa = ctx.geoOf(rd).S[i] + l * t, st = stratum(ctx, rd, i, x, z, sa);
  const hw = rd.width / 2, e = Math.max(1, hw - 0.4), [ix, iz] = chunkOf(x, z);
  const r = { ri, i, t: +t.toFixed(4), x: +x.toFixed(2), z: +z.toFixed(2), ch: ix + ',' + iz, cls: rd.kind, st };
  const at = (o) => { const px = x - uz * o, pz = z + ux * o, h = L.heightAt(px, pz); return { x: px, z: pz, h, k: L.kindAt(px, pz) }; };
  const C = at(0); if (st === 'elevated') r.deck = +roadY.toFixed(3); /* (the deck's height there: deck_vs_lidar_max, cases.mjs) */
  if (st !== 'tunnel' && st !== 'elevated') {
    const Lf = at(e), Rt = at(-e);
    if (Lf.k === KIND.tarmac && Rt.k === KIND.tarmac && Lf.h === Lf.h && Rt.h === Rt.h) r.cs = +(Math.abs(Lf.h - Rt.h) / (2 * e)).toFixed(4);
    if (dem) { const tl = dem(Lf.x, Lf.z), tr = dem(Rt.x, Rt.z), tc = dem(x, z); if (tl != null && tr != null) r.cst = +(Math.abs(tl - tr) / (2 * e)).toFixed(4); if (tc != null && C.h === C.h && C.k === KIND.tarmac) r.dz = +(C.h - tc).toFixed(3); }
    if (C.k === KIND.tarmac && C.h === C.h) { let prev = C.h, mx = 0; for (let s = 1; s <= 10; s++) { const px = x + ux * s, pz = z + uz * s, h = L.heightAt(px, pz); if (h !== h || L.kindAt(px, pz) !== KIND.tarmac) break; mx = Math.max(mx, Math.abs(h - prev)); prev = h; } r.step = +mx.toFixed(3); }
    for (const sd of [1, -1]) for (const d of [hw + 0.8, hw + 1.5, hw + 2.5]) { const q = at(sd * d); if (q.k === KIND.pave) { const ed = sd > 0 ? Lf : Rt; if (q.h === q.h && ed.h === ed.h) (r.kerb ||= []).push(+(q.h - ed.h).toFixed(3)); break; } }
  }
  const car = ctx.carAt(rd, i, x, z);
  if (car) { let deck = st === 'tunnel' ? roadY : w.groundAt(car.x, car.z, car.y - 1.5)?.h; const ly = st === 'tunnel' ? NaN : L.heightAt(car.x, car.z); if (ly === ly && ly <= car.y + 0.5 && !(deck >= ly)) deck = ly; if (deck != null && deck === deck) r.traffic = +(car.y - deck).toFixed(3); } /* (the surface under the car: the highest of a deck (World.groundAt takes decks up to its y + 2) and the layout's no more than 0.5 m over it; before #603 step 5 the deck was looked for up to 4.5 m over the network's height, which at a stacked interchange was the deck over the road the car was on) */
  return r;
}

// every station 10 m apart (from 5 m in) on the wanted roads with a segment start inside box [x0, z0, x1, z1], or
// (chunks: a Set of 'ix,iz') whose station is in one of those chunks
export function dense(ctx, { box, chunks, step = 10 } = {}) {
  const rows = [];
  ctx.R.forEach((rd, ri) => { if (!ctx.wanted(rd)) return; const P = rd.pts;
    for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z); if (l < 0.5) continue;
      if (box && !(a.x > box[0] && a.x < box[2] && a.z > box[1] && a.z < box[3])) continue;
      if (chunks) { const c0 = chunkOf(a.x, a.z), c1 = chunkOf(b.x, b.z); if (!chunks.has(c0.join()) && !chunks.has(c1.join())) continue; }
      for (let s = Math.min(5, l / 2); s < l; s += step) { const t = s / l; if (chunks && !chunks.has(chunkOf(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t).join())) continue; rows.push(measure(ctx, ri, i, t)); } } });
  return rows;
}

// #599's stratified random sample: every 10 m of the network (random phase), class x stratum, up to K a stratum by
// reservoir sampling, seed fixed: the same network gives the same stations. -> { counts (population), rows }
export function stratified(ctx, { seed = 12345, K = 30 } = {}) {
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296), res = new Map(), seen = new Map();
  ctx.R.forEach((rd, ri) => { if (!ctx.wanted(rd)) return; const P = rd.pts, { S } = ctx.geoOf(rd);
    for (let i = 0; i + 1 < P.length; i++) { const seg = S[i + 1] - S[i]; if (seg < 0.5) continue;
      for (let s = rnd() * 10; s < seg; s += 10) { const t = s / seg, x = P[i].x + (P[i + 1].x - P[i].x) * t, z = P[i].z + (P[i + 1].z - P[i].z) * t;
        if (Math.abs(x) > 1e9) continue;
        const key = rd.kind + '|' + stratum(ctx, rd, i, x, z, S[i] + s), c = (seen.get(key) || 0) + 1; seen.set(key, c);
        let arr = res.get(key); if (!arr) res.set(key, (arr = []));
        const it = { ri, i, t }; if (arr.length < K) arr.push(it); else { const j = Math.floor(rnd() * c); if (j < K) arr[j] = it; } } } });
  const rows = []; for (const arr of res.values()) for (const it of arr) rows.push(measure(ctx, it.ri, it.i, it.t));
  return { counts: Object.fromEntries([...seen].sort()), rows };
}

// ---- summaries
const q = (v, p) => { if (!v.length) return null; const s = [...v].sort((a, b) => a - b), k = (s.length - 1) * p, i = Math.floor(k); return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (k - i); };
const r2 = (v) => (v == null ? null : +v.toFixed(2)), pct = (n, d) => (d ? +(100 * n / d).toFixed(1) : null);
// one group of rows: n, and per measure its count, median / p90 of |value| and the share over its limit
export function summarize(rows) {
  const ab = (k) => rows.map((r) => r[k]).filter((v) => v != null).map(Math.abs);
  const cs = ab('cs'), cst = ab('cst'), dz = ab('dz'), tr = ab('traffic'), stp = ab('step'), kb = rows.flatMap((r) => r.kerb || []);
  const bank = rows.filter((r) => r.cs != null && r.cst != null);
  return { n: rows.length,
    cs: { n: cs.length, gt4: pct(cs.filter((v) => v > 0.04).length, cs.length), p90: r2(q(cs, 0.9) * 100) },
    cst: { n: cst.length, gt4: pct(cst.filter((v) => v > 0.04).length, cst.length) },
    bankOnLevel: { n: bank.length, pct: pct(bank.filter((r) => r.cs > 0.04 && r.cst < 0.02).length, bank.length) },
    dz: { n: dz.length, med: r2(q(dz, 0.5)), p90: r2(q(dz, 0.9)), gt1: pct(dz.filter((v) => v > 1).length, dz.length) },
    step: { n: stp.length, gt05: stp.filter((v) => v > 0.5).length, max: r2(stp.length ? Math.max(...stp) : null) },
    traffic: { n: tr.length, med: r2(q(tr, 0.5)), p90: r2(q(tr, 0.9)), gt05: pct(tr.filter((v) => v > 0.5).length, tr.length) },
    kerb: { n: kb.length, off03: pct(kb.filter((v) => Math.abs(v - 0.15) > 0.3).length, kb.length) } };
}
// per chunk, counts only (what the change report compares: deterministic, so any difference is real)
export function perChunk(rows) {
  const m = new Map();
  for (const r of rows) { let c = m.get(r.ch); if (!c) m.set(r.ch, (c = { n: 0, dzN: 0, dz: [], cs: 0, csN: 0, step: 0, stepN: 0, tr: 0, trN: 0 })); c.n++;
    if (r.dz != null) { c.dzN++; c.dz.push(Math.abs(r.dz)); } if (r.cs != null) { c.csN++; if (r.cs > 0.04) c.cs++; if (!c.wCs || r.cs > c.wCs[0]) c.wCs = [r.cs, r.x, r.z]; } if (r.dz != null && (!c.wDz || Math.abs(r.dz) > c.wDz[0])) c.wDz = [Math.abs(r.dz), r.x, r.z]; if (r.step != null && (!c.wSt || r.step > c.wSt[0])) c.wSt = [r.step, r.x, r.z]; if (r.step != null) { c.stepN++; if (r.step > 0.5) c.step++; } if (r.traffic != null) { c.trN++; if (Math.abs(r.traffic) > 0.5) c.tr++; } }
  const out = {};
  for (const [k, c] of [...m].sort()) out[k] = { n: c.n, dzN: c.dzN, dzMed: r2(q(c.dz, 0.5)), dzP90: r2(q(c.dz, 0.9)), dzGt1: c.dz.filter((v) => v > 1).length, csN: c.csN, csGt4: c.cs, stepN: c.stepN, steps: c.step, trN: c.trN, trOff: c.tr, at: { cs: c.wCs?.slice(1).map(Math.round), dz: c.wDz?.slice(1).map(Math.round), step: c.wSt?.slice(1).map(Math.round) } }; /* (at: each measure's worst station, for links) */
  return out;
}
