// Restamps a place's bake keys to today's code when its baked outputs can't have changed, instead of the all-places
// re-bake (#603 bake speed). A bake's key names the code that made it (net.bin.gz: NET_CODE's text; the layout index's mk:
// MESH_CODE's; groundmap.png: the index), so an edit to code the outputs don't reach (a measured-roads branch, a comment,
// with the place's switch off) stales them all, and tools/test/bakekeys.js fails until they're re-baked. This proves the
// outputs are the same with today's code, then writes the new keys: byte for byte what a full bake would write.
//
//   node --import ./tools/test/node/setup.mjs tools/bake/restamp.mjs [place ...] [--mesh N] [--areas N] [--dry]
//     (places: islands lauterbrunnen canyon nyc, all of them if none are named)
//
// Per place whose keys aren't today's (one that is: skipped, nothing built):
//  1. the network (net.bin.gz): worked out again from the data with today's code (the World, as the bake builds it) and
//     compared whole with the baked one, all but the key. Not sampled: every road.
//  2. the layout (sampled): scoped bakes held to the committed full bake (layout.mjs: the interior byte-identical to a full
//     bake) of the place's test areas (tools/roads/cases/<place>.json) and --areas N more 3 x 3 areas (default 3, spread
//     over the place, the same every run): every chunk's file and fine points must come out as committed. Needs the full
//     bake's heights (.cache/bake/<id>/ref/, kept by any full bake of this layout: all.mjs).
//  3. the fine points (sampled): --mesh N more chunks (default 300, all of a smaller place), spread over the place, meshed
//     with today's MESH_CODE: each must be its committed points file.
//  4. then the keys: net.bin.gz's header, the index's mk, groundmap.png's 'layout' text; lanes.bin.gz (measured roads on)
//     re-baked by lanes.mjs. A setbacks overlay that isn't today's (SETBACK_CODE or city.bin changed) isn't restamped.
// Any difference: nothing restamped, exit 1, the place needs its full bake (all.mjs <place>). --dry: check only.
//
// It is a sampled check for the layout and the fine points: a change that alters chunks it didn't sample passes. Use it
// only for edits that don't reach the switch-off outputs (measured-only code, refactors, comments); a change meant to
// alter them needs the full bake (tools/roads/README.md, "Keys and restamps").
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gunzipSync, gzipSync, crc32 } from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { bakePlace } from './layout.mjs';
import { worldAt } from '../test/node/world.mjs';
import { onWorkers, workers } from './pool.mjs';
import { groundMapKey, groundMapKeyOf } from './groundmap.mjs';
import { CHUNK, indexChunks } from '../../src/layout/format.js';
import { latticeOf } from '../../src/layout/mesh.js';
import { MESH_CODE, meshKey, meshCodeKey } from '../../src/layout/meshPack.js';
import { groundGrid, latticeHeights } from '../../src/layout/rules.js';
import { NET_CODE, netHeader, netData, netCode } from '../../src/netBake.js';
import { overlayKey, hashBytes, SETBACK_CODE, setbacksHeader } from '../../src/layout/setbacks.js';
import { LOCATIONS } from '../../src/world.js';
import { spawnSync } from 'node:child_process';
import { idBytes } from '../../src/gunzip.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url)), PLACES = ['islands', 'lauterbrunnen', 'canyon', 'nyc'];
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : +args[i + 1]; }, dry = args.includes('--dry');
const places = args.filter((a, i) => !a.startsWith('--') && !['--mesh', '--areas'].includes(args[i - 1])), want = places.length ? places : PLACES;
const MESH_N = opt('--mesh', 300), AREAS_N = opt('--areas', 3), key = (ix, iz) => ix + ',' + iz, rd = (f) => readFileSync(REPO + f);
const code = (L) => L.map((f) => readFileSync(REPO + f, 'utf8'));
let bad = 0;
for (const id of want) {
  const t0 = performance.now(), d = `assets/real/${id}/`, ixText = rd(d + 'layout/index.json').toString(), ix = JSON.parse(ixText), meta = JSON.parse(rd(d + 'meta.json'));
  const netOld = existsSync(REPO + d + 'net.bin.gz') ? new Uint8Array(gunzipSync(rd(d + 'net.bin.gz'))) : null;
  const netNow = netData(rd(d + 'roads.bin.gz'), rd(d + 'hi.bin.gz'), meta, JSON.parse(rd(d + 'osm.json')), LOCATIONS[id], meta.fine ? rd(d + meta.fine) : null, meta.structures ? JSON.parse(rd(d + meta.structures)) : null) + '-' + netCode(code(NET_CODE));
  const netOk = !!netOld && (netHeader(netOld).key || '').startsWith(netNow + '-'), mkOk = typeof ix.mk === 'string' && ix.mk.startsWith(meshCodeKey(code(MESH_CODE)) + '-');
  const gm = existsSync(REPO + d + 'groundmap.png'), gmOk = !gm || groundMapKeyOf(REPO + d + 'groundmap.png') === groundMapKey(REPO + d);
  const sbOk = !existsSync(REPO + d + 'setbacks.bin.gz') || setbacksHeader(new Uint8Array(gunzipSync(rd(d + 'setbacks.bin.gz')))).key === overlayKey(ix, hashBytes(idBytes(rd(d + 'city.bin.gz'))), code(SETBACK_CODE));
  const measured = (() => { try { return JSON.parse(rd(d + 'roads.json')).measured === true; } catch { return false; } })();
  if (netOk && mkOk && gmOk) { console.log(`${id}: keyed to today's code${sbOk ? '' : ' (but its setbacks overlay is STALE: all.mjs ' + id + ')'}`); if (!sbOk) bad++; continue; }
  if (!sbOk) { console.log(`${id}: setbacks overlay STALE (SETBACK_CODE or city.bin changed): not restamped, re-bake: all.mjs ${id}`); bad++; continue; }
  console.log(`${id}: stale keys: ${[!netOk && 'network', !mkOk && 'mesh code', !gmOk && 'ground map'].filter(Boolean).join(', ')}; checking its outputs with today's code`);
  const fail = [];
  // ---- 1. the network, worked out again, whole (the World as layout.mjs builds it: its globals, set by importing it)
  const { world } = await worldAt(id), netNew = world.netBytes;
  if (!netNew) fail.push('the World has no network worked out (netBytes)');
  else if (netOld) { const body = (u) => u.subarray(4 + new DataView(u.buffer, u.byteOffset).getUint32(0, true)), hd = (u) => { const h = netHeader(u); delete h.key; return JSON.stringify(h); };
    if (hd(netOld) !== hd(netNew) || Buffer.compare(Buffer.from(body(netOld)), Buffer.from(body(netNew)))) fail.push('the network (net.bin.gz) comes out different'); }
  console.log(`  network: ${fail.length ? 'DIFFERENT' : 'the same'} (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
  // ---- 2. the layout, sampled: held scoped bakes of the test areas and AREAS_N more, each chunk as committed
  const entries = new Map(indexChunks(ix).map((c) => [key(c.ix, c.iz), c])), withFile = ix.chunks.map((c) => key(c.ix, c.iz)).sort();
  const areas = []; { let cases = {}; try { cases = JSON.parse(rd(`tools/roads/cases/${id}.json`)).areas || {}; } catch { /* (none) */ }
    for (const a of Object.values(cases)) areas.push(a.ix && a.iz ? [a.ix[0], a.ix[1], a.iz[0], a.iz[1]] : null);
    for (let q = 0; q < AREAS_N && withFile.length; q++) { const [cx, cz] = withFile[Math.floor((q + 0.5) * withFile.length / AREAS_N)].split(',').map(Number); areas.push([cx - 1, cx + 1, cz - 1, cz + 1]); } }
  const t1 = performance.now(), log = console.log, quiet = []; let held = true, checked = 0;
  for (const A of areas.filter(Boolean)) { const cs = []; for (let i = A[0]; i <= A[1]; i++) for (let j = A[2]; j <= A[3]; j++) if (entries.has(key(i, j)) || ix.fallback.some((f) => f.ix === i && f.iz === j)) cs.push(key(i, j)); if (!cs.length || fail.length) continue;
    console.log = (...m) => quiet.push(m.join(' ')); try { await bakePlace(`${id}:${cs.join(':')}`, world); } finally { console.log = log; }
    if (quiet.some((l) => l.includes('NOT HELD'))) held = false;
    const after = new Map(indexChunks(JSON.parse(rd(d + 'layout/index.json').toString())).map((c) => [key(c.ix, c.iz), c]));
    for (const k of cs) { const a = entries.get(k), b = after.get(k); checked++; if (a?.file !== b?.file || a?.pm !== b?.pm || a?.mg !== b?.mg) fail.push(`chunk ${k}: ${a?.file ?? 'fallback'} ${a?.pm ?? ''} -> ${b?.file ?? 'fallback'} ${b?.pm ?? ''}`); } }
  if (!held) fail.unshift(`the scoped bakes weren't held to the committed full bake (no reference heights in .cache/bake/${id}/ref/: a full bake of the committed layout keeps them, all.mjs ${id})`);
  console.log(`  layout: ${checked} chunks in ${areas.filter(Boolean).length} areas re-baked held, ${fail.length ? 'DIFFERENT' : 'the same'} (${((performance.now() - t1) / 1000).toFixed(0)} s)`);
  // ---- 3. the fine points, sampled: MESH_N more chunks (all of a smaller place) meshed with today's code
  const grid = groundGrid(world), mk = meshKey(code(MESH_CODE), grid), t2 = performance.now(), sample = [];
  { const n = Math.min(MESH_N, withFile.length); for (let q = 0; q < n; q++) sample.push(withFile[Math.floor((q + 0.5) * withFile.length / n)]); }
  const skip = fail.length > 0;
  if (!skip && sample.length) {
    const jobs = sample.map((k) => { const c = entries.get(k), raw = gunzipSync(rd(d + 'layout/' + c.file)); return { ix: c.ix, iz: c.iz, buf: raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), G: latticeHeights(world, grid, latticeOf({ x0: c.ix * CHUNK, z0: c.iz * CHUNK, size: CHUNK }, grid)) }; });
    const got = await onWorkers(new URL('./meshes.mjs', import.meta.url), jobs, { grid }, workers(jobs.length));
    for (const m of got) { const c = entries.get(key(m.ix, m.iz)), pm = `${c.file.replace(/\.bin\.gz$/, '')}.p${createHash('sha256').update(Buffer.from(m.pts)).digest('hex').slice(0, 8)}.bin.gz`; if (pm !== c.pm || m.mg !== c.mg) fail.push(`fine points ${key(m.ix, m.iz)}: ${c.pm} -> ${pm}`); } }
  if (skip) console.log('  fine points: skipped (the layout differs)'); else console.log(`  fine points: ${sample.length} chunks meshed, ${fail.length ? 'DIFFERENT' : 'the same'} (${((performance.now() - t2) / 1000).toFixed(0)} s)`);
  if (fail.length) { bad++; console.log(`${id}: NOT restamped: ${fail.slice(0, 12).join('; ')}${fail.length > 12 ? ` (${fail.length - 12} more)` : ''}\n  -> it needs its full bake: node --import ./tools/test/node/setup.mjs tools/bake/all.mjs --verify ${id} (git checkout assets/real/${id} first: the scoped bakes wrote their chunks)`); continue; }
  // ---- 4. the keys
  if (dry) { console.log(`${id}: the same with today's code (--dry: not restamped)`); writeFileSync(REPO + d + 'layout/index.json', ixText); continue; }
  if (!netOk) writeFileSync(REPO + d + 'net.bin.gz', gzipSync(netNew, { level: 9 }));
  writeFileSync(REPO + d + 'layout/index.json', JSON.stringify({ ...ix, mk }) + '\n'); /* (as the bake writes it: the same fields in the same order) */
  if (gm) writePngText(REPO + d + 'groundmap.png', 'layout', groundMapKey(REPO + d));
  if (measured) { const r = spawnSync(process.execPath, ['--import', './tools/test/node/setup.mjs', 'tools/bake/lanes.mjs', id], { cwd: REPO, stdio: 'inherit' }); if (r.status) { bad++; console.log(`${id}: lanes.mjs failed`); } }
  console.log(`${id}: restamped (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
}
process.exit(bad ? 1 : 0);

// a PNG's tEXt chunk `k` set to v (the chunk rewritten in place, its CRC again: as groundmap.mjs png() writes it)
function writePngText(file, k, v) {
  const b = readFileSync(file), out = [b.subarray(0, 8)];
  for (let o = 8; o < b.length;) { const l = b.readUInt32BE(o), t = b.toString('latin1', o + 4, o + 8), end = o + 12 + l;
    if (t === 'tEXt' && b.toString('latin1', o + 8, o + 8 + l).split('\0')[0] === k) { const data = Buffer.from(k + '\0' + v, 'latin1'), hd = Buffer.alloc(8), crc = Buffer.alloc(4); hd.writeUInt32BE(data.length, 0); hd.write('tEXt', 4, 'latin1'); crc.writeUInt32BE(crc32(Buffer.concat([hd.subarray(4), data])) >>> 0, 0); out.push(hd, data, crc); }
    else out.push(b.subarray(o, end));
    o = end; }
  writeFileSync(file, Buffer.concat(out));
}
