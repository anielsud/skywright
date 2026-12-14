// Bakes a place's traffic lanes (#603 step 5, src/laneBake.js) from its finished road surface: the layout as committed
// (assets/real/<id>/layout/: every chunk's fine mesh, as the game makes it, on a worker per core: lanesWork.mjs) and
// today's roads in the chunks that keep them (World.groundAt), on the network the game loads (net.bin.gz). Writes
// assets/real/<id>/lanes.bin.gz for a place whose measured roads are on (tools/roads/place.mjs), removes it for one
// whose are off. Deterministic. Run after the layout's bake (tools/bake/all.mjs runs it), or on its own:
//
//   node --import ./tools/test/node/setup.mjs tools/bake/lanes.mjs nyc [--force (bake it with the switch off too)]
//
// Each lane segment that isn't on a deck or in a tube (nor has an end in one; one with an end on a deck from that end at
// the deck's height) is sampled every SAMPLE m; its points get
// the surface's height at them, and points are added where the surface bends more than TOL from the straight line
// between them (Douglas-Peucker). Each junction node gets the surface's height at its point (the turns through it).
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { onWorkers, workers } from './pool.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2), id = a.find((x) => !x.startsWith('--'));
  if (!id) { console.error(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n')); process.exit(1); }
  const r = await bakeLanes(id, { force: a.includes('--force') }); console.log('@@lanes ' + JSON.stringify(r)); process.exit(0);
}

export async function bakeLanes(id, { force = false } = {}) {
  const t0 = performance.now(), out = `${REPO}assets/real/${id}/lanes.bin.gz`;
  const { placeRoads } = await import('../roads/place.mjs');
  if (!(await placeRoads(id)).measured && !force) { if (existsSync(out)) unlinkSync(out); console.log(`${id}: measured roads off: no baked lanes`); return { id, off: true }; }
  const { worldAt } = await import('../test/node/world.mjs'), { LaneGraph } = await import('../../src/laneGraph.js'), { encodeLanes, layKey, laneCodeKey, LANE_CODE, NONE, NODE_NONE, SAMPLE, TOL } = await import('../../src/laneBake.js');
  const { groundBytes, decodeLayout } = await import('../../src/layout/format.js'), { gHash } = await import('../../src/layout/meshPack.js'), { groundGrid } = await import('../../src/layout/rules.js');
  const { world: w } = await worldAt(id), Lay = w.layout; if (!Lay) throw new Error(`${id}: no layout`); if (!w.netKey) throw new Error(`${id}: the World has no network key`);
  const tw = performance.now(), S = Lay.size, G = new LaneGraph(w.net, () => 0.5), lanes = G.lanes, n = lanes.length, ck = (x, z) => Math.floor(x / S) + ',' + Math.floor(z / S);
  const dk = (x, z) => { const e = Lay.index.get(ck(x, z)); return !!(e && e.sf && e.sh); }; /* (stage 6 prototype: a chunk whose surface has measured decks, layout/surfaceDeck.js: its deck lanes baked on them) */
  // ---- the samples: per lane segment off decks and tubes, every SAMPLE m; each on its chunk's mesh, or today's roads
  const segs = []; let nS = 0, nP = 0; const per = new Map(), main = []; /* (per: chunk -> sample count; main: samples outside the layout's chunks) */
  for (const L of lanes) { G.ensure(L); const P = L.pts, B = L.bridge; nP += P.length;
    for (let k = 0; k + 1 < P.length; k++, nS++) { const a = P[k], b = P[k + 1], od = dk((a.x + b.x) / 2, (a.z + b.z) / 2); if ((B[k] && B[k + 1] && !od) || L.piece.rd.tube?.[L.vi[k]] || L.piece.rd.tube?.[L.vi[k + 1]]) continue; const m = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / SAMPLE)); segs.push([L.i, k, nS, m, od ? -1 : B[k] ? 0 : B[k + 1] ? m : -1]); } }
  /* (a segment from a deck's end onto the ground (de: its sample at the deck's end): on the surface it runs onto, from the
     deck's end at the deck's height; before, a straight line, which flew over or dug under a ramp that isn't one) */
  const nodes = lanes.map((L) => { const { rd, a, b } = L.piece; return L.to >= 0 ? rd.pts[L.fwd ? b : a] : null; }), nodeAt = new Map(); /* (a junction's point: sampled once, each lane ending there given its height less its own road's there) */
  let tot = 0; for (const s of segs) tot += s[3] + 1; { const u = new Set(); for (const p of nodes) if (p) u.add(p.x + ',' + p.z); tot += u.size; }
  const X = new Float64Array(tot), Z = new Float64Array(tot), Y0 = new Float64Array(tot), H = new Float32Array(tot).fill(NaN);
  { let q = 0; for (const [i, k, , m] of segs) { const P = lanes[i].pts, a = P[k], b = P[k + 1]; for (let j = 0; j <= m; j++, q++) { const t = j / m; X[q] = a.x + (b.x - a.x) * t; Z[q] = a.z + (b.z - a.z) * t; Y0[q] = a.y + (b.y - a.y) * t; } }
    for (const p of nodes) { if (!p) continue; const k = p.x + ',' + p.z; if (nodeAt.has(k)) continue; nodeAt.set(k, q); X[q] = p.x; Z[q] = p.z; Y0[q] = p.y; q++; } }
  const at = new Map(); for (let q = 0; q < tot; q++) { const k = ck(X[q], Z[q]); if (Lay.index.has(k)) { let c = at.get(k); if (!c) at.set(k, (c = [])); c.push(q); } else main.push(q); }
  // (the layout's chunks: their meshes on the workers)
  const grid = groundGrid(w), jobs = [];
  for (const [k, list] of at) { const e = Lay.index.get(k), [ix, iz] = k.split(',').map(Number), dir = REPO + Lay.dir;
    const buf = e.file ? (() => { const b = gunzipSync(readFileSync(dir + e.file)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); })() : groundBytes(ix, iz, !!w.loc.city).buffer;
    const L = decodeLayout(buf), { G: Gl } = Lay.lattice(L), edgeH = Lay.edgeH({ ix, iz, L }), pmOk = e.pm && !edgeH && e.mg === gHash(Gl); /* (the game's choice: runtime.js bakedOk) */
    const pm = pmOk ? (() => { const b = gunzipSync(readFileSync(dir + e.pm)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); })() : null;
    const xz = new Float32Array(list.length * 2); list.forEach((q, j) => { xz[j * 2] = X[q]; xz[j * 2 + 1] = Z[q]; });
    const sf = e.sf ? (() => { const b = gunzipSync(readFileSync(dir + e.sf)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); })() : null; /* (stage 8b prototype: the chunk's whole-chunk surface, layout/surface.js) */
    const y0 = new Float32Array(list.length); list.forEach((q, j) => { y0[j] = Y0[q]; });
    jobs.push({ ix, iz, buf, pm, sf, G: Gl, edgeH, xz, list, y0, deck: !!(e.sf && e.sh) }); per.set(k, list.length); }
  const ts = performance.now(), res = await onWorkers(new URL('./lanesWork.mjs', import.meta.url), jobs.map(({ list, ...j }) => j), { grid }, workers(jobs.length)), byK = new Map(jobs.map((j) => [j.ix + ',' + j.iz, j.list]));
  for (const r of res) { const list = byK.get(r.ix + ',' + r.iz); list.forEach((q, j) => { H[q] = r.h[j]; }); }
  // (outside them: a chunk that keeps today's roads; the surface under the road, no deck more than 0.5 m over it)
  for (const q of main) { const g = w.groundAt(X[q], Z[q], Y0[q] - 1.5); H[q] = g && g.h === g.h ? g.h : NaN; }
  const tm = performance.now();
  // ---- each segment's points and the ones it needs added
  const dy = new Int16Array(nP), sg = new Uint8Array(nS).fill(NONE), ET = [], EY = [], po = new Int32Array(n + 1); for (let i = 0; i < n; i++) po[i + 1] = po[i] + lanes[i].pts.length;
  const set = new Uint8Array(nP), cm = (v) => Math.round(v * 100), keep = []; let worst = 0, q0 = 0, added = 0, baked = 0, half = 0; /* (half: segments off the surface at one end, not baked) */
  const dp = (s, y, a, b) => { let m = -1, md = TOL; for (let i = a + 1; i < b; i++) { const e = Math.abs(y[i] - (y[a] + (y[b] - y[a]) * (s[i] - s[a]) / (s[b] - s[a]))); if (e > md) { md = e; m = i; } } if (m >= 0) { dp(s, y, a, m); keep.push(m); dp(s, y, m, b); } };
  for (const [i, k, si, m, de] of segs) { const q = q0; q0 += m + 1; const L = lanes[i], a = L.pts[k], b = L.pts[k + 1], p = po[i] + k; if (de >= 0) H[q + de] = de ? b.y : a.y; /* (the deck's end: its own height) */
    /* (a sample off the mesh (between two triangles' edges, a portal's lip): skipped, as the game's car keeps its lane's line
       there; an end off it: the segment not baked) */
    const ok = H[q] === H[q] && H[q + m] === H[q + m], d0 = cm(H[q] - a.y), d1 = cm(H[q + m] - b.y); if (!ok || Math.abs(d0) > 32000 || Math.abs(d1) > 32000) { if (ok || H[q] === H[q] || H[q + m] === H[q + m]) half++; continue; }
    if (!set[p]) { dy[p] = d0; set[p] = 1; } if (!set[p + 1]) { dy[p + 1] = d1; set[p + 1] = 1; }
    const ya = a.y + dy[p] / 100, yb = b.y + dy[p + 1] / 100, s = [], y = [], J = []; for (let j = 0; j <= m; j++) { if (!(H[q + j] === H[q + j])) continue; s.push(j / m); y.push(j === 0 ? ya : j === m ? yb : H[q + j]); J.push(j); }
    const M = s.length - 1; keep.length = 0; dp(s, y, 0, M); if (keep.length > 254) keep.length = 254;
    sg[si] = keep.length; added += keep.length; baked++;
    const sx = [0], sy = [ya]; for (const j of keep) { const t = Math.round(s[j] * 65535) / 65535, e = cm(y[j] - (ya + (yb - ya) * t)); ET.push(Math.round(s[j] * 65535)); EY.push(e); sx.push(t); sy.push(ya + (yb - ya) * t + e / 100); } sx.push(1); sy.push(yb);
    /* (how far the lane as stored is off the surface between its points, at the samples) */
    for (let j = 0, u = 0; j <= M; j++) { while (u + 2 < sx.length && sx[u + 1] < s[j]) u++; const f = (s[j] - sx[u]) / ((sx[u + 1] - sx[u]) || 1); worst = Math.max(worst, Math.abs(y[j] - (sy[u] + (sy[u + 1] - sy[u]) * Math.min(1, Math.max(0, f))))); } }
  const nd = new Int16Array(n).fill(NODE_NONE); nodes.forEach((p, j) => { if (!p) return; const h = H[nodeAt.get(p.x + ',' + p.z)]; if (h === h && Math.abs(cm(h - p.y)) <= 32000) nd[j] = cm(h - p.y); });
  const bytes = encodeLanes({ code: laneCodeKey(LANE_CODE.map((f) => readFileSync(REPO + f, 'utf8'))), key: w.netKey, lay: layKey(JSON.parse(readFileSync(REPO + Lay.dir + 'index.json', 'utf8'))), n, dy, sg, et: Uint16Array.from(ET), ey: Int16Array.from(EY), nd }), gz = gzipSync(bytes, { level: 9 });
  writeFileSync(out, gz);
  const r = { id, lanes: n, points: nP, segments: nS, baked, unbakedAtGrade: segs.length - baked, half, added, nodes: nodeAt.size, nodesBaked: nd.filter((v) => v !== NODE_NONE).length, samples: tot, onToday: main.length, chunks: jobs.length, worstCm: +(worst * 100).toFixed(1), kb: +(gz.length / 1024).toFixed(0), rawKb: +(bytes.length / 1024).toFixed(0),
    s: { world: +((tw - t0) / 1000).toFixed(1), plan: +((ts - tw) / 1000).toFixed(1), sample: +((tm - ts) / 1000).toFixed(1), all: +((performance.now() - t0) / 1000).toFixed(1) } };
  console.log(`${id}: lanes baked: ${baked} of ${nS} segments (the rest on decks or in tubes; ${segs.length - baked} off the surface, ${half} of them at one end only), ${added} points added, lanes' junction heights ${r.nodesBaked} of ${n} (${nodeAt.size} junction points); ${(gz.length / 1e6).toFixed(2)} MB (${(bytes.length / 1e6).toFixed(2)} MB raw); worst off the surface between points ${r.worstCm} cm; ${main.length} of ${tot} samples on today's roads; ${JSON.stringify(r.s)} s`);
  return r;
}
