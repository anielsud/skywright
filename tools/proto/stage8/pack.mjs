// Stage 8b prototype (area B): tile_tin.py's whole-chunk sheets packed (meshPack.js), gzipped and written beside each
// chunk's layout file as <ix>_<iz>.<layout hash>.s<hash>.bin.gz, its index entry given sf (no sh: the whole chunk is
// measured). Then today's and the new chunk's counts, as the worker hands them over (draw.js; layoutWork.js), as
// tools/bake/surfaceTin.mjs counts them.
//   node --import ./tools/test/node/setup.mjs tools/proto/stage8/pack.mjs TINDIR [--dry] -12,-5 ...
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { decodeLayout } from '../../../src/layout/format.js';
import { meshChunk, latticeOf } from '../../../src/layout/mesh.js';
import { drawBuffers, railBuffers } from '../../../src/layout/draw.js';
import { unpackMesh, packMesh, pointsFrom } from '../../../src/layout/meshPack.js';
import { groundGrid, latticeHeights } from '../../../src/layout/rules.js';
import { applySurface, mergeRails } from '../../../src/layout/surface.js';
import { encodeWhole } from '../../../src/layout/surfaceDeck.js';
import { scopedWorld } from '../../bake/layout.mjs';

const args = process.argv.slice(2), dry = args.includes('--dry'), [TIN, ...CH] = args.filter((a) => a !== '--dry');
const ROOT = new URL('../../../', import.meta.url).pathname, dir = `${ROOT}assets/real/nyc/layout/`, index = JSON.parse(readFileSync(dir + 'index.json', 'utf8'));
const w = await scopedWorld('nyc'), grid = groundGrid(w), reps = [];
const arr = (b, C) => { const u = Buffer.from(b, 'base64'); return new C(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)); };
const bytesOf = (o) => { let n = 0; const walk = (v) => { if (!v) return; if (ArrayBuffer.isView(v)) { n += v.byteLength; return; } if (Array.isArray(v)) { v.forEach(walk); return; } if (typeof v === 'object') for (const k in v) walk(v[k]); }; walk(o); return n; };
const count = (m, d) => { const parts = Object.entries(d.parts).filter(([, p]) => p), alley = Array.from(d.surf.groups).some((v, k) => k % 3 === 2 && v === 1), rails = d.rails ? Object.keys(d.rails.pos) : [];
  const near = rails.some((k) => k === 'sleeper' || k === 'steel' || k === 'paint') ? 1 : 0, block = rails.filter((k) => ['ballast', 'deck', 'tube'].includes(k)).length;
  const draws = d.surf.groups.length / 3 - (alley && d.parts.tarmac ? 1 : 0) + parts.length + (d.water ? 1 : 0) + (m.walls?.length ? 1 : 0) + near + block;
  const tris = d.surf.groups.reduce((a, v, k) => a + (k % 3 === 1 ? v / 3 : 0), 0) + parts.reduce((a, [, p]) => a + p.idx.length / 3, 0) + (d.water ? d.water.idx.length / 3 : 0) + rails.reduce((a, k) => a + d.rails.idx[k].length / 3, 0);
  return { draws, drawnTris: Math.round(tris), meshTris: m.tk.length, surfGroups: Array.from(d.surf.groups).filter((v, k) => k % 3 === 2), parts: Object.fromEntries(parts.map(([k, p]) => [k, p.idx.length / 3])), rails: Object.fromEntries(rails.map((k) => [k, d.rails.idx[k].length / 3])),
    gpuBytes: bytesOf(d.surf) + bytesOf(d.parts) + bytesOf(d.water) + bytesOf(d.rails), gpuParts: Object.fromEntries(parts.map(([k, p]) => [k, bytesOf(p)])), physBytes: m.pos.byteLength + m.phys.byteLength + m.idx.byteLength + m.tk.byteLength }; };
for (const at of CH) {
  const [IX, IZ] = at.split(',').map(Number), e = index.chunks.find((c) => c.ix === IX && c.iz === IZ), T = JSON.parse(readFileSync(`${TIN}/tin_${IX}_${IZ}.json`, 'utf8'));
  const nv = Buffer.from(T.g.x, 'base64').length / 2, narrow = (I) => (nv < 65536 ? Uint16Array.from(I) : I);
  const S = { v: 2, whole: 1, ix: IX, iz: IZ, g: { x: arr(T.g.x, Uint16Array), z: arr(T.g.z, Uint16Array), y: arr(T.g.y, Int16Array), idx: narrow(arr(T.g.idx, Uint32Array)), kind: arr(T.g.kind, Uint8Array), faces: narrow(arr(T.g.faces, Uint32Array)) }, rim: { i: narrow(arr(T.rim.i, Uint32Array)), y: arr(T.rim.y, Float32Array) } };
  if (T.d) { const nd = Buffer.from(T.d.x, 'base64').length / 2, nw = (I) => (nd < 65536 ? Uint16Array.from(I) : I); S.d = { x: arr(T.d.x, Uint16Array), z: arr(T.d.z, Uint16Array), y: arr(T.d.y, Int16Array), idx: nw(arr(T.d.idx, Uint32Array)), kind: arr(T.d.kind, Uint8Array), edges: nw(arr(T.d.edges, Uint32Array)), ...(T.d.faces ? { faces: nw(arr(T.d.faces, Uint32Array)) } : {}) }; } /* (stage 6: the chunk's deck sheet, layout/surfaceDeck.js) */
  if (e.sf && existsSync(dir + e.sf)) { const old = unpackMesh(gunzipSync(readFileSync(dir + e.sf))); for (const k of Object.keys(old)) if (!(k in S) && !['g', 'rim', 'd', 'stats'].includes(k)) S[k] = old[k]; } /* (a later stage's additions to the file, e.g. stage 7's markings p: kept; re-run that stage to fit them to the new sheet) */
  const packed = packMesh(encodeWhole(S)) /* (the sheet's compact form: layout/surfaceDeck.js) */, gz = gzipSync(packed, { level: 9 }), sf = `${IX}_${IZ}.${e.file.split('.')[1]}.s${createHash('sha256').update(gz).digest('hex').slice(0, 8)}.bin.gz`;
  const buf = gunzipSync(readFileSync(dir + e.file)), L = decodeLayout(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)), G = latticeHeights(w, grid, latticeOf(L, grid));
  const pts = e.pm ? pointsFrom(unpackMesh(gunzipSync(readFileSync(dir + e.pm)))) : null, mesh = () => meshChunk(L, grid, G, 'fine', null, pts ? { pts } : {});
  const today = (() => { const m = mesh(), d = drawBuffers(m, w.waterLevel ?? null); d.rails = railBuffers(L, m); return count(m, d); })();
  const ours = (() => { const m = mesh(), sx = applySurface(m, unpackMesh(packed), { L, grid, G }), d = drawBuffers(m, w.waterLevel ?? null); d.rails = mergeRails(railBuffers(L, m), sx); return { ...count(m, d), surf: m.surfStats }; })();
  const rep = { chunk: `${IX},${IZ}`, tin: T.stats, bytes: { layout: readFileSync(dir + e.file).length, points: e.pm ? readFileSync(dir + e.pm).length : 0, surface: gz.length, surfaceRaw: packed.length }, today, ours };
  console.log(JSON.stringify(rep)); reps.push(rep);
  if (dry) continue;
  if (e.sf && e.sf !== sf && existsSync(dir + e.sf)) unlinkSync(dir + e.sf);
  writeFileSync(dir + sf, gz); e.sf = sf; if (T.sh) e.sh = T.sh; else delete e.sh; /* (stage 6: today's decks hidden over its decks, roads.js holeAt) */
}
writeFileSync(`${TIN}/pack_report.json`, JSON.stringify(reps, null, 1));
if (!dry) { writeFileSync(dir + 'index.json', JSON.stringify(index) + '\n'); console.log('index written'); }
process.exit(0);
