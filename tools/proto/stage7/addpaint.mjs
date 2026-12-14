// Stage 7 prototype (area B): paint.py's markings into the chunks' whole-chunk surface files (the file's `p`: dx, dz, dy
// (Int32 cm, each corner from the one before, the first from the chunk's corner and 0), idx, col (0 white, 1 yellow) a
// corner; drawn by layout/surfaceWhole.js in the near rails' mesh), and paint.py's lane paths given heights and linked to the traffic
// graph's lanes. Heights: the chunk's surface as the game builds it (the Node World's lazy layout applies each chunk's
// `sf`: Layout.heightAt), + LIFT. The file is rewritten as <ix>_<iz>.<layout hash>.s<hash>.bin.gz, its index entry's sf
// moved to it (the rest of the file as it was: tile_tin.py / pack.mjs, or another stage's later additions).
//   node --import ./tools/test/node/setup.mjs tools/proto/stage7/addpaint.mjs PAINTDIR [--dry] -12,-5 -12,-6 -11,-5 -11,-6
//   -> PAINTDIR/lanes7_linked.json, PAINTDIR/addpaint.json
// Lane link: each traffic lane (src/laneGraph.js: a lane a road piece and direction, rd.width / 4 right of the network's
// line) near the set, as the game makes its points; a painted lane takes the traffic lane that is nearest the most of its
// points (heading within 45 degrees, within 12 m). Traffic paths are not moved here: the report gives how far they run
// from the painted lane's centre.
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { unpackMesh, packMesh } from '../../../src/layout/meshPack.js';
import { LaneGraph } from '../../../src/laneGraph.js';
import { worldAt } from '../../test/node/world.mjs';

const LIFT = 0.04;
const args = process.argv.slice(2), dry = args.includes('--dry'), [PD, ...CH] = args.filter((a) => a !== '--dry');
const ROOT = new URL('../../../', import.meta.url).pathname, dir = `${ROOT}assets/real/nyc/layout/`, index = JSON.parse(readFileSync(dir + 'index.json', 'utf8'));
const { world: w } = await worldAt('nyc'), Lay = w.layout, rep = { chunks: [] };
const f32 = (b) => { const u = Buffer.from(b, 'base64'); return new Float32Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)); };
const u32 = (b) => { const u = Buffer.from(b, 'base64'); return new Uint32Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)); };
const u8 = (b) => Uint8Array.from(Buffer.from(b, 'base64'));
for (const at of CH) {
  const [IX, IZ] = at.split(',').map(Number), e = index.chunks.find((c) => c.ix === IX && c.iz === IZ), f = `${PD}/paint_${IX}_${IZ}.json`;
  if (!e?.sf || !existsSync(f)) { rep.chunks.push({ chunk: at, skipped: !e?.sf ? 'no surface file' : 'no paint' }); continue; }
  const P = JSON.parse(readFileSync(f, 'utf8')), x = f32(P.x), z = f32(P.z), n = x.length, y = new Float32Array(n); let bad = 0;
  for (let v = 0; v < n; v++) { const h = Lay.heightAt(x[v], z[v]); if (h === h) y[v] = h + LIFT; else { bad++; y[v] = NaN; } }
  /* (a corner off the surface (a chunk's edge): its strip's other corners' height) */
  if (bad) { const I = u32(P.idx); for (let k = 0; k < 3; k++) for (let t = 0; t < I.length; t += 3) for (let c = 0; c < 3; c++) { const v = I[t + c]; if (y[v] === y[v]) continue; for (let d = 1; d < 3; d++) { const u = I[t + (c + d) % 3]; if (y[u] === y[u]) { y[v] = y[u]; break; } } } for (let v = 0; v < n; v++) if (!(y[v] === y[v])) y[v] = 0; }
  const S = unpackMesh(gunzipSync(readFileSync(dir + e.sf)));
  /* (corners as cm deltas from the one before, the first from the chunk's corner (gzip keeps small numbers small: float32
     metres were 2-3x the bytes)) */
  const dq = (A, o) => { const D = new Int32Array(n); let prev = Math.round(o * 100); for (let v = 0; v < n; v++) { const q = Math.round(A[v] * 100); D[v] = q - prev; prev = q; } return D; };
  S.p = { dx: dq(x, IX * 500), dz: dq(z, IZ * 500), dy: dq(y, 0), idx: n < 65536 ? Uint16Array.from(u32(P.idx)) : u32(P.idx), col: u8(P.col) };
  const packed = packMesh(S), gz = gzipSync(packed, { level: 9 }), sf = `${IX}_${IZ}.${e.file.split('.')[1]}.s${createHash('sha256').update(gz).digest('hex').slice(0, 8)}.bin.gz`;
  rep.chunks.push({ chunk: at, verts: n, tris: u32(P.idx).length / 3, offSurface: bad, bytes: gz.length, was: e.sf, sf });
  if (dry) continue;
  writeFileSync(dir + sf, gz); if (e.sf !== sf && existsSync(dir + e.sf)) unlinkSync(dir + e.sf); e.sf = sf;
}
if (!dry) writeFileSync(dir + 'index.json', JSON.stringify(index) + '\n');
// ---- lane paths: heights, and the traffic lane each follows
const lanes = JSON.parse(readFileSync(`${PD}/lanes7.json`, 'utf8')), G = new LaneGraph(w.net, () => 0.5);
let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const l of lanes) for (const [x, z] of l.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
const near = G.lanes.filter((L) => { const { rd, a, b } = L.piece; for (let i = a; i <= b; i++) { const p = rd.pts[i]; if (p.x > x0 - 40 && p.x < x1 + 40 && p.z > z0 - 40 && p.z < z1 + 40) return true; } return false; });
const segs = []; for (const L of near) { G.ensure(L); const Q = L.pts; for (let k = 0; k + 1 < Q.length; k++) segs.push([L, Q[k].x, Q[k].z, Q[k + 1].x, Q[k + 1].z]); }
const B = new Map(), key = (i, j) => i * 100003 + j; segs.forEach((s, q) => { for (let i = Math.floor(Math.min(s[1], s[3]) / 20); i <= Math.floor(Math.max(s[1], s[3]) / 20); i++) for (let j = Math.floor(Math.min(s[2], s[4]) / 20); j <= Math.floor(Math.max(s[2], s[4]) / 20); j++) { const k = key(i, j); (B.get(k) || B.set(k, []).get(k)).push(q); } });
const nearest = (x, z, hx, hz) => { let best = null, bd = 12; const ci = Math.floor(x / 20), cj = Math.floor(z / 20);
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const q of B.get(key(ci + di, cj + dj)) || []) { const [L, ax, az, bx, bz] = segs[q], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < 1e-6) continue;
    if ((dx * hx + dz * hz) / l < 0.7) continue; const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (l * l))), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < bd) { bd = d; best = L; } }
  return best ? [best, bd] : null; };
let linked = 0, lenAll = 0, lenLinked = 0; const dists = [], out = [];
for (const l of lanes) {
  /* (a lane's points in its driving direction: dir +1 the road's own, -1 against it) */
  const pts = l.dir > 0 ? l.pts : [...l.pts].reverse(), votes = new Map(), ds = []; let len = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], r0 = pts[Math.max(i - 1, 0)], hx = q[0] - r0[0], hz = q[1] - r0[1], hl = Math.hypot(hx, hz) || 1;
    if (i) len += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); const m = nearest(p[0], p[1], hx / hl, hz / hl); if (m) { votes.set(m[0], (votes.get(m[0]) || 0) + 1); ds.push(m[1]); } }
  let tl = null, tv = 0; for (const [L, v] of votes) if (v > tv) { tv = v; tl = L; }
  const y = pts.map(([x, z]) => { const h = Lay.heightAt(x, z); return h === h ? +(h).toFixed(2) : null; });
  lenAll += len; if (tl && tv >= pts.length / 2) { linked++; lenLinked += len; } ds.sort((a, b) => a - b); if (ds.length) dists.push(ds[ds.length >> 1]);
  out.push({ ...l, pts: pts.map(([x, z], i) => [x, y[i], z]), traffic: tl && tv >= pts.length / 2 ? { lane: tl.i, fwd: tl.fwd, from: tl.from, to: tl.to, share: +(tv / pts.length).toFixed(2), off_m: ds.length ? +ds[ds.length >> 1].toFixed(2) : null } : null });
}
dists.sort((a, b) => a - b); const pc = (q) => (dists.length ? +dists[Math.min(dists.length - 1, Math.floor(q * dists.length))].toFixed(2) : null);
rep.lanes = { painted: lanes.length, linked, lengthLinkedShare: +(lenLinked / Math.max(lenAll, 1e-9)).toFixed(4), trafficLanesNear: near.length,
  trafficPathFromPaintedCentre_m: { p50: pc(0.5), p90: pc(0.9), p99: pc(0.99) }, note: 'traffic paths are not moved: the game\'s cars still drive rd.width / 4 right of the network line' };
writeFileSync(`${PD}/lanes7_linked.json`, JSON.stringify(out)); writeFileSync(`${PD}/addpaint.json`, JSON.stringify(rep, null, 1));
console.log(JSON.stringify(rep, null, 1));
process.exit(0);
