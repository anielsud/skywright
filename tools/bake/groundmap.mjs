// The layout's ground map (#521): what each baked layout chunk's fine surface is (carriageway, pavement, alley, pavers,
// gravel, railway bed), drawn from above into the place's detailed imagery square (meta.json hi), so past the fine
// mesh's reach (layout/runtime.js FINE_D) the ground photo shows the streets in the near ground's own colours instead of
// a blurred photo of them: no ring where the fine mesh stops, the streets read to the horizon. Baked here (local,
// committed: tools/bake/all.mjs bakes the layout, this reads its files), drawn into the imagery once at load
// (realworld.js, the canvas airportGround.js paints the infield on): no texture read, no memory, no triangle added.
//
//   node --import ./tools/test/node/setup.mjs tools/bake/groundmap.mjs nyc [lauterbrunnen ...]
//   ... groundmap.mjs nyc:ix0,iz0,ix1,iz1 --out /tmp/x.png   (only those chunks: to try colours on a corner)
//
// Writes assets/real/<id>/groundmap.png: the imagery square's size, RGBA, the colour of what covers each texel and how
// much of it does (alpha; 3 x 3 samples a texel), transparent where only ground (the photo stays). The colours (PAINT)
// are the ones that come out on screen as the near materials do (runtime.js roadMat and the like: tarmac ~92, pavements
// ~175 sRGB from the air, NYC Low at noon), matched by drawing the ground with flat imagery of known values (the ground's
// lighting lifts the photo: 50 -> ~64, 80 -> ~119, 130 -> ~190), divided by the place's gain (as airportGround.js does). Deterministic: same files, same
// bytes (PNG written without a timestamp).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gunzipSync, deflateSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { worldAt } from '../test/node/world.mjs';
import { decodeLayout, KIND } from '../../src/layout/format.js';
import { meshChunk, latticeOf } from '../../src/layout/mesh.js';
import { applySurface } from '../../src/layout/surface.js';
import { unpackMesh, pointsFrom } from '../../src/layout/meshPack.js';
import { groundGrid, latticeHeights } from '../../src/layout/rules.js';

globalThis.SKY_LAYOUT ??= false;
// what's painted, by surface kind (format.js KIND): sRGB 0-255 as the photo would show it (before the place's gain)
// and how much a sample of it counts towards the texel's colour and cover (a carriageway over 1: a street a texel or two
// wide still reads as a dark line from the air, not averaged into the photo's blur and its own light pavements, which
// count for less: they're the photo's shade anyway)
export const PAINT = {
  [KIND.tarmac]: [66, 66, 68, 2.5], [KIND.alley]: [70, 70, 72, 1.6], [KIND.kerb]: [126, 121, 113, 0.4], [KIND.pave]: [126, 121, 113, 0.4],
  [KIND.pavers]: [126, 121, 113, 1], [KIND.gravel]: [118, 110, 96, 1], [KIND.verge]: [118, 110, 96, 1], [KIND.ballast]: [60, 55, 50, 1.4],
};
const SUB = 3; // (samples a texel side)

export async function bakeGroundMap(arg, out) {
  const [id, box] = arg.split(':'), bb = box?.split(',').map(Number), dir = `assets/real/${id}/`, meta = JSON.parse(readFileSync(dir + 'meta.json', 'utf8')), idx = JSON.parse(readFileSync(dir + 'layout/index.json', 'utf8'));
  const N = pngSize(dir + 'hi.jpg') ?? meta.hi.n, { x0, z0, size } = meta.hi, ppm = N / size, t0 = performance.now();
  const { world } = await worldAt(id), grid = groundGrid(world), gain = world.real?.gainS ?? 1;
  const R = new Float32Array(N * N), Gc = new Float32Array(N * N), B = new Float32Array(N * N), A = new Uint8Array(N * N), K = new Float32Array(N * N);
  let n = 0, tris = 0, MASK = null;
  for (const e of idx.chunks) {
    if (!e.file || (bb && (e.ix < bb[0] || e.iz < bb[1] || e.ix > bb[2] || e.iz > bb[3]))) continue;
    const buf = gunzipSync(readFileSync(dir + 'layout/' + e.file)), L = decodeLayout(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    const pts = e.pm && existsSync(dir + 'layout/' + e.pm) ? pointsFrom(unpackMesh(gunzipSync(readFileSync(dir + 'layout/' + e.pm)))) : undefined;
    const Gl = latticeHeights(world, grid, latticeOf(L, grid)), m = meshChunk(L, grid, Gl, 'fine', null, pts ? { pts } : {});
    if (e.sf) applySurface(m, unpackMesh(gunzipSync(readFileSync(dir + 'layout/' + e.sf))), { L, grid, G: Gl }); /* (stage 8b prototype: a whole-chunk surface, layout/surface.js) */
    /* (a measured deck's top (surfaceDeck.js m.deckS: the stage 6 prototype) is what is seen from above where it stands: its
       texels take its colours, not the ground's under it) */
    const DS = m.deckS, dm = DS ? (MASK ||= new Uint8Array(N * N)) : null;
    if (DS) for (let q = 0; q < DS.tk.length; q++) { const c = PAINT[DS.tk[q]]; if (!c) continue; tris++; const a = DS.idx[q * 3], b = DS.idx[q * 3 + 1], d = DS.idx[q * 3 + 2], Q = DS.pos;
      fill(N, ppm, x0, z0, Q[a * 3], Q[a * 3 + 2], Q[b * 3], Q[b * 3 + 2], Q[d * 3], Q[d * 3 + 2], c, R, Gc, B, A, K, dm, 1); }
    const P = m.pos, I = m.idx;
    for (let q = 0; q < m.tk.length; q++) { const c = PAINT[m.tk[q]]; if (!c) continue; tris++;
      const a = I[q * 3], b = I[q * 3 + 1], d = I[q * 3 + 2];
      fill(N, ppm, x0, z0, P[a * 3], P[a * 3 + 2], P[b * 3], P[b * 3 + 2], P[d * 3], P[d * 3 + 2], c, R, Gc, B, A, K, dm, 0); }
    if (++n % 200 === 0) console.log(`  [groundmap] ${id}: ${n} chunks, ${Math.round((performance.now() - t0) / 1000)} s`);
  }
  // (sRGB out, divided by the gain the shader multiplies the photo by: realworld.js satGain)
  const px = new Uint8Array(N * N * 4), S2 = SUB * SUB;
  for (let i = 0; i < N * N; i++) { const k = K[i]; if (!A[i]) continue; px[i * 4] = Math.min(255, Math.round(R[i] / k / gain)); px[i * 4 + 1] = Math.min(255, Math.round(Gc[i] / k / gain)); px[i * 4 + 2] = Math.min(255, Math.round(B[i] / k / gain)); px[i * 4 + 3] = Math.round(Math.min(1, K[i] / S2) * 255); }
  writeFileSync(out || dir + 'groundmap.png', png(N, N, px, { layout: groundMapKey(dir) }));
  console.log(`  [groundmap] ${id}: ${n} chunks, ${tris} triangles painted, ${N} px (${(1 / ppm).toFixed(2)} m), ${Math.round((performance.now() - t0) / 1000)} s`);
}

// what a place's ground map is made from: its layout's index (which names every chunk file by its bytes, and the mesh
// code's key) and the colours; kept in the PNG (a tEXt 'layout'), checked by tools/test/bakekeys.js
export const groundMapKey = (dir) => createHash('sha1').update(readFileSync(dir + 'layout/index.json')).update(JSON.stringify(PAINT) + SUB).digest('hex').slice(0, 16);
export function groundMapKeyOf(file) {
  const b = readFileSync(file); for (let o = 8; o < b.length - 12;) { const l = b.readUInt32BE(o), t = b.toString('latin1', o + 4, o + 8); if (t === 'tEXt') { const [k, v] = b.toString('latin1', o + 8, o + 8 + l).split('\0'); if (k === 'layout') return v; } if (t === 'IDAT') return null; o += 12 + l; }
  return null;
}
// a triangle's samples (SUB x SUB a texel) added to the texels it covers
// (mask, set: a deck's texels marked (set 1), the ground's samples skipped there (set 0); no mask, neither)
function fill(N, ppm, x0, z0, ax, az, bx, bz, cx, cz, col, R, G, B, A, K, mask = null, set = 0) {
  const s = ppm * SUB; ax = (ax - x0) * s; az = (az - z0) * s; bx = (bx - x0) * s; bz = (bz - z0) * s; cx = (cx - x0) * s; cz = (cz - z0) * s;
  const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax); if (Math.abs(area) < 1e-9) return;
  const M = N * SUB, i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), i1 = Math.min(M - 1, Math.ceil(Math.max(ax, bx, cx))), j0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), j1 = Math.min(M - 1, Math.ceil(Math.max(az, bz, cz)));
  const sg = area > 0 ? 1 : -1;
  for (let j = j0; j <= j1; j++) { const pz = j + 0.5;
    for (let i = i0; i <= i1; i++) { const px = i + 0.5;
      const w0 = ((bx - px) * (cz - pz) - (bz - pz) * (cx - px)) * sg, w1 = ((cx - px) * (az - pz) - (cz - pz) * (ax - px)) * sg, w2 = ((ax - px) * (bz - pz) - (az - pz) * (bx - px)) * sg;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue; /* (a sample on a shared edge counts for both: the sums are averaged by K) */
      const t = Math.floor(j / SUB) * N + Math.floor(i / SUB); if (mask) { if (set) mask[t] = 1; else if (mask[t]) continue; } R[t] += col[0] * col[3]; G[t] += col[1] * col[3]; B[t] += col[2] * col[3]; A[t]++; K[t] += col[3]; } }
}

// the size of a JPEG (its SOF marker), or null
function pngSize(f) {
  if (!existsSync(f)) return null; const b = readFileSync(f);
  for (let o = 2; o < b.length - 9;) { if (b[o] !== 0xff) return null; const t = b[o + 1], l = b.readUInt16BE(o + 2); if (t >= 0xc0 && t <= 0xc2) return b.readUInt16BE(o + 7); o += 2 + l; }
  return null;
}
// an RGBA PNG (no timestamp: the same bytes for the same pixels)
function png(w, h, px, text = {}) {
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const out = Buffer.alloc(12 + data.length), t = Buffer.from(type, 'latin1'); out.writeUInt32BE(data.length, 0); t.copy(out, 4); data.copy(out, 8); out.writeUInt32BE(crc(Buffer.concat([t, data])), 8 + data.length); return out; };
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(px.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), ...Object.entries(text).map(([k, v]) => chunk('tEXt', Buffer.from(k + '\0' + v, 'latin1'))), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2), o = a.indexOf('--out'), out = o >= 0 ? a.splice(o, 2)[1] : null; if (!a.length) { console.error('usage: groundmap.mjs <place>[:ix0,iz0,ix1,iz1] [...] [--out file.png]'); process.exit(1); }
  for (const id of a) await bakeGroundMap(id, out);
  process.exit(0);
}
