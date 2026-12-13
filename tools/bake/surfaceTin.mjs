// #638 step 8 prototype: a layout chunk's measured surface file (src/layout/surface.js), for a place whose roads.json has
// "surface" on. Run after the layout bake (the hole's rim is the baked chunk's own mesh, so a re-bake of the chunk needs this
// again):
//   node tools/bake/surfaceTin.mjs nyc:-7,-9 [--dry]
// 1. tools/proto/surface/s8_tin.py mask: the chunk's 1 m hole mask (measured pavement or deck);
// 2. the chunk meshed as the game meshes it (its baked fine points), the triangles the mask cuts out written for s8_tin.py;
// 3. s8_tin.py tin: the TIN's two sheets, its faces, the deck's edges and the markings;
// 4. packed (meshPack.js), gzipped, written beside the chunk's file; the index's entry gets sf (the file) and sh (the
//    mask, for roads.js: today's bridge decks not drawn in the hole). Then today's and the new chunk's counts.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { decodeLayout } from '../../src/layout/format.js';
import { meshChunk, latticeOf } from '../../src/layout/mesh.js';
import { drawBuffers, railBuffers } from '../../src/layout/draw.js';
import { unpackMesh, packMesh, pointsFrom } from '../../src/layout/meshPack.js';
import { groundGrid, latticeHeights } from '../../src/layout/rules.js';
import { holeTest, cutOf, applySurface, mergeRails } from '../../src/layout/surface.js';
import { placeRoadsSync } from '../roads/place.mjs';
import { scopedWorld } from './layout.mjs';

const [place, at] = (process.argv[2] || 'nyc:-7,-9').split(':'), [IX, IZ] = at.split(',').map(Number), dry = process.argv.includes('--dry');
const cfg = placeRoadsSync(place).surface; if (!cfg) { console.log(`${place}: roads.json has no "surface": nothing to do`); process.exit(0); }
const area = cfg.areas.find((a) => a.box[0] < (IX + 1) * 500 && a.box[2] > IX * 500 && a.box[1] < (IZ + 1) * 500 && a.box[3] > IZ * 500); if (!area) throw new Error(`no surface area reaches ${IX},${IZ}`);
const ROOT = new URL('../../', import.meta.url).pathname, dir = `${ROOT}assets/real/${place}/layout/`, tmp = process.env.SKY_SURFACE_TMP || `${homedir()}/.cache/skywright-real/${place}/planimetric/out/bake/s8/`; mkdirSync(tmp, { recursive: true });
const PY = process.env.SKY_S8_PY || `${homedir()}/Development/skywright/.cache/lidar-venv/bin/python`, S8 = process.env.SKY_S8_SCRIPT || `${ROOT}tools/proto/surface/s8_tin.py`; /* (SKY_S8_SCRIPT: another producer with the same CLI, e.g. tools/proto/spike/e8_tin.py) */
const index = JSON.parse(readFileSync(dir + 'index.json', 'utf8')), e = index.chunks.find((c) => c.ix === IX && c.iz === IZ); if (!e?.file) throw new Error(`${IX},${IZ}: no layout file`);
const t0 = performance.now();
// 1. the mask
execFileSync(PY, [S8, 'mask', area.id, IX, IZ, tmp + 'mask.json'], { stdio: 'inherit' });
const mj = JSON.parse(readFileSync(tmp + 'mask.json', 'utf8')), mask = { x0: mj.x0, z0: mj.z0, nx: mj.nx, nz: mj.nz, bits: new Uint8Array(Buffer.from(mj.bits, 'base64')) };
// 2. today's chunk, meshed as the game does (from its baked fine points)
const w = await scopedWorld(place), grid = groundGrid(w);
const buf = gunzipSync(readFileSync(dir + e.file)), L = decodeLayout(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)), G = latticeHeights(w, grid, latticeOf(L, grid));
const pts = e.pm ? pointsFrom(unpackMesh(gunzipSync(readFileSync(dir + e.pm)))) : null;
const mesh = () => meshChunk(L, grid, G, 'fine', null, pts ? { pts } : {});
const m0 = mesh(), cut = cutOf(m0.pos, m0.idx, holeTest(mask)), tris = [];
for (let q = 0; q < cut.length; q++) if (cut[q]) for (let r = 0; r < 3; r++) { const v = m0.idx[q * 3 + r]; tris.push(m0.pos[v * 3], m0.pos[v * 3 + 1], m0.pos[v * 3 + 2]); }
{ let dmax = 0; for (let v = 0; v < m0.phys.length; v++) dmax = Math.max(dmax, Math.abs(m0.phys[v] - m0.pos[v * 3 + 1])); console.log(`today's ${IX},${IZ}: ${m0.tk.length} triangles, ${tris.length / 9} cut by the mask (drawn vs physics heights differ by up to ${dmax.toFixed(3)} m)`); }
writeFileSync(tmp + 'dropped.json', JSON.stringify({ tris }));
// 3. the TIN
execFileSync(PY, [S8, 'tin', area.id, IX, IZ, tmp + 'dropped.json', tmp + 'tin.json'], { stdio: 'inherit' });
const T = JSON.parse(readFileSync(tmp + 'tin.json', 'utf8')), arr = (b, C) => { const u = Buffer.from(b, 'base64'); return new C(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)); };
const sheet = (s, extra) => ({ x: arr(s.x, Uint16Array), z: arr(s.z, Uint16Array), y: arr(s.y, Int16Array), idx: narrow(arr(s.idx, Uint32Array), s.x), ...extra });
const narrow = (I, xs) => (Buffer.from(xs, 'base64').length / 2 < 65536 ? Uint16Array.from(I) : I);
const pack8 = (u) => { const b = new Uint8Array(Math.ceil(u.length / 8)); u.forEach((v, i) => { if (v) b[i >> 3] |= 1 << (i & 7); }); return b; };
const S = { v: T.v, ix: IX, iz: IZ, mask: { ...mask, bits: pack8(mask.bits), packed: 1 }, g: sheet(T.g, { kind: arr(T.g.kind, Uint8Array), faces: narrow(arr(T.g.faces, Uint32Array), T.g.x) }), d: sheet(T.d, { kind: arr(T.d.kind, Uint8Array), edges: narrow(arr(T.d.edges, Uint32Array), T.d.x) }), p: sheet(T.p, { col: arr(T.p.col, Uint8Array) }) };
const packed = packMesh(S), gz = gzipSync(packed, { level: 9 }), sf = `${IX}_${IZ}.${e.file.split('.')[1]}.s${createHash('sha256').update(gz).digest('hex').slice(0, 8)}.bin.gz`;
// 4. counts: today's chunk and the chunk with its surface, as the worker hands them over (draw.js; layoutWork.js)
const bytesOf = (o) => { let n = 0; const walk = (v) => { if (!v) return; if (ArrayBuffer.isView(v)) { n += v.byteLength; return; } if (Array.isArray(v)) { v.forEach(walk); return; } if (typeof v === 'object') for (const k in v) walk(v[k]); }; walk(o); return n; };
const count = (m, d) => { const parts = Object.entries(d.parts).filter(([, p]) => p), alley = Array.from(d.surf.groups).some((v, k) => k % 3 === 2 && v === 1), rails = d.rails ? Object.keys(d.rails.pos) : [];
  const near = rails.some((k) => k === 'sleeper' || k === 'steel' || k === 'paint') ? 1 : 0, block = rails.filter((k) => ['ballast', 'deck', 'tube'].includes(k)).length;
  const draws = d.surf.groups.length / 3 - (alley && d.parts.tarmac ? 1 : 0) + parts.length + (d.water ? 1 : 0) + (m.walls?.length ? 1 : 0) + near + block;
  const tris = d.surf.groups.reduce((a, v, k) => a + (k % 3 === 1 ? v / 3 : 0), 0) + parts.reduce((a, [, p]) => a + p.idx.length / 3, 0) + (d.water ? d.water.idx.length / 3 : 0) + rails.reduce((a, k) => a + d.rails.idx[k].length / 3, 0);
  return { draws, drawnTris: Math.round(tris), meshTris: m.tk.length, parts: Object.fromEntries(parts.map(([k, p]) => [k, p.idx.length / 3])), rails: Object.fromEntries(rails.map((k) => [k, d.rails.idx[k].length / 3])), gpuBytes: bytesOf(d.surf) + bytesOf(d.parts) + bytesOf(d.water) + bytesOf(d.rails), physBytes: m.pos.byteLength + m.phys.byteLength + m.idx.byteLength + m.tk.byteLength + (m.deckS ? bytesOf(m.deckS) : 0) }; };
const today = (() => { const m = mesh(), d = drawBuffers(m, w.waterLevel ?? null); d.rails = railBuffers(L, m); return count(m, d); })();
const ours = (() => { const m = mesh(), S2 = unpackMesh(packed), sx = applySurface(m, S2), d = drawBuffers(m, w.waterLevel ?? null); d.rails = mergeRails(railBuffers(L, m), sx); return { ...count(m, d), surf: m.surfStats }; })();
const layoutGz = readFileSync(dir + e.file).length, pmGz = e.pm ? readFileSync(dir + e.pm).length : 0;
const rep = { chunk: `${IX},${IZ}`, area: area.id, tin: T.stats, bytes: { layout: layoutGz, points: pmGz, surface: gz.length, surfaceRaw: packed.length }, today, ours, sec: +((performance.now() - t0) / 1000).toFixed(1) };
console.log(JSON.stringify(rep, null, 1)); writeFileSync(tmp + 'report.json', JSON.stringify(rep, null, 1));
if (dry) process.exit(0);
// written: the file, and the index's entry (sf; sh the mask, base64 of its bits)
for (const f of index.chunks.filter((c) => c.sf && c.ix === IX && c.iz === IZ)) delete f.sf;
writeFileSync(dir + sf, gz); e.sf = sf; e.sh = { x0: mask.x0, z0: mask.z0, nx: mask.nx, nz: mask.nz, bits: Buffer.from(pack8(mask.bits)).toString('base64') }; /* (a bit a cell, low bit first) */
writeFileSync(dir + 'index.json', JSON.stringify(index) + '\n');
console.log(`wrote ${sf} (${gz.length} B) and the index's ${IX},${IZ} entry (sf, sh)`); process.exit(0);
