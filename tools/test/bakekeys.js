// Node suite: every place's stored files carry the stamp the game was built for (src/stamps.js), and it is still today's code's and data's (tools/bake/stamps.mjs works that out; tools/release.py
// asks the same before a release). A file with another stamp than the game's is an error at load, by name (src/stamps.js stamped).
//  - the roads (assets/real/<id>/net.bin.gz, tools/bake/network.mjs): the stamp's data and code parts (not the stunt sites': the netbake suite works the whole network out)
//  - a city's setbacks overlay (setbacks.bin.gz, src/layout/setbacks.js): the layout's index, city.bin, SETBACK_CODE
//  - the layout's fine points (layout/index.json mk, src/layout/meshPack.js): MESH_CODE's, which must be mesh.js's imports
//  - the traffic lanes (lanes.bin.gz, src/laneBake.js, #603 step 5): with the measured roads on, the network bake's key, the
//    layout's and LANE_CODE's; with them off, none
//  - the layout's ground map (groundmap.png, tools/bake/groundmap.mjs: its tEXt 'layout'): the layout's index and the colours
//    (re-bake: node --import ./tools/test/node/setup.mjs tools/bake/groundmap.mjs <place>)
//  - the measured ground (tools/realworld/demground.py, #603; its switch: assets/real/<id>/roads.json "measured"): a place with
//    it off has its base hi grid, city.bin and meta.json byte for byte (the git blobs tools/realworld/ground.json names) and no
//    fine.bin.gz; one with it on, the DEM's inputs recorded
// A failure says which file to re-bake: node --import ./tools/test/node/setup.mjs tools/bake/all.mjs <place>.
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { posix } from 'node:path';
import { NET_CODE } from '../bake/network.mjs';
import { look, said, table, KINDS, PLACES, rekeyed } from '../bake/stamps.mjs';
import { STAMPS, wanted } from '../../src/stamps.js';
import { SETBACK_CODE } from '../../src/layout/setbacks.js';
import { MESH_CODE } from '../../src/layout/meshPack.js';
import { createHash } from 'node:crypto';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const nodeSuite = { files: ['src/stamps.js', 'tools/bake/stamps.mjs', 'tools/bake/farcityKey.mjs', ...NET_CODE, ...SETBACK_CODE, ...MESH_CODE, 'src/stockBoats.js', 'src/design.js', 'src/boat.js', 'src/parts.js', 'tools/test/bakekeys.js', 'tools/bake/groundmap.mjs', 'tools/realworld/ground.json', 'assets/real/nyc/roads.json', 'src/laneGraph.js', 'src/laneBake.js', 'tools/bake/lanes.mjs'], headless: true };

export function cases() { return [...PLACES.map((id) => ({ id: `bakes keyed to today: ${id}`, place: id, cost: 1 })), { id: 'stock boats table', boats: true, cost: 2 }, { id: 'mesh code list', mesh: true, cost: 1 }, { id: 'stamps', stamps: true, cost: 1 }, { id: 'measured-ground switch', ground: true, cost: 1 }]; }

export async function runCase(c) {
  if (c.ground) { // (the switch, roads.json "measured", off: the files are the base blobs and there's no fine.bin, so the game is today's; on: what the DEM was)
    const G = JSON.parse(readFileSync(REPO + 'tools/realworld/ground.json', 'utf8')), blob = (f) => { const b = readFileSync(f); return createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex'); };
    const on = (id) => { try { return JSON.parse(readFileSync(`${REPO}assets/real/${id}/roads.json`, 'utf8')).measured === true; } catch { return false; } };
    return Object.entries(G).flatMap(([id, g]) => on(id) ? [{ name: `${id}: measured ground on, its DEM inputs recorded and its fine residuals there`, ok: !!g.inputs?.sha256 && existsSync(`${REPO}assets/real/${id}/fine.bin.gz`), why: g.inputs ? `${g.inputs.tiles} tiles` : 'no inputs: run tools/realworld/demground.py ' + id }]
      : [...[['hi.bin.gz', g.base], ['city.bin.gz', g.cityBase], ['meta.json', g.metaBase]].filter(([, b]) => b).map(([f, b]) => { const h = blob(`${REPO}assets/real/${id}/${f}`); return { name: `${id}: measured ground off, ${f} is the base`, ok: h === b, why: h === b ? b.slice(0, 10) : `${f} is ${h.slice(0, 10)}, the base ${b.slice(0, 10)}: run tools/realworld/demground.py ${id} (or a re-bake of it: set the base to it)` }; }),
        { name: `${id}: measured ground off, no fine.bin.gz`, ok: !existsSync(`${REPO}assets/real/${id}/fine.bin.gz`), why: 'run tools/realworld/demground.py ' + id }]); }
  if (c.stamps) { // (the table; and a file stamped anew is the same but for its stamp)
    const u = new Uint8Array(gunzipSync(readFileSync(`${REPO}assets/real/islands/net.bin.gz`))), body = (b) => Buffer.from(b.subarray(4 + new DataView(b.buffer, b.byteOffset).getUint32(0, true))), H = (b) => JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + new DataView(b.buffer, b.byteOffset).getUint32(0, true)))), a = rekeyed(u, 'another, longer by far than the one it had, and with "quotes" in it, for the padding'), b = rekeyed(a, H(u).key);
    return [{ name: 'the game reads the table the tool writes', ok: JSON.stringify(Object.keys(STAMPS)) === JSON.stringify(Object.keys(table())) && Object.entries(table()).every(([id, o]) => Object.keys(o).length === Object.keys(STAMPS[id]).length && Object.entries(o).every(([k, v]) => wanted(id, k) === v)), why: `${Object.values(STAMPS).reduce((n, o) => n + Object.keys(o).length, 0)} stamps` }, { name: 'a file stamped anew is the same but for its stamp', ok: !Buffer.compare(body(a), body(u)) && !Buffer.compare(Buffer.from(b), Buffer.from(u)) && JSON.stringify({ ...H(a), key: 0 }) === JSON.stringify({ ...H(u), key: 0 }), why: `${u.length} bytes` }, { name: 'no stamp in the table looks like a secret key', ok: !/[0-9a-f]{32}-[0-9a-f]{8}-[0-9a-f]{8}/.test(JSON.stringify(STAMPS)), why: 'its parts are written with : between them' }];
  }
  if (c.mesh) { // (MESH_CODE: mesh.js's imports, all of them, and meshPack.js: a file left out could change the meshes without staling the bake)
    const seen = new Set(), walk = (f) => { if (seen.has(f)) return; seen.add(f); for (const m of readFileSync(REPO + f, 'utf8').matchAll(/^import[^'"]*['"]([^'"]+)['"]/gm)) if (m[1] !== 'three') walk(posix.normalize(posix.join(posix.dirname(f), m[1]))); };
    walk('src/layout/mesh.js'); walk('src/layout/meshPack.js');
    const want = [...seen].sort(), have = [...MESH_CODE].sort(), ok = want.join() === have.join();
    return [{ name: 'MESH_CODE is mesh.js and meshPack.js with everything they import', ok, why: ok ? `${have.length} files` : `MESH_CODE ${have.join(' ')}; imports ${want.join(' ')}` }];
  }
  if (c.boats) { // (src/stockBoats.js: every stock hull design's analysis as tools/bake/stockboats.mjs works it out today)
    const { stockBoatTable } = await import('../bake/stockboats.mjs'), { STOCK_BOATS } = await import('../../src/stockBoats.js'), now = JSON.stringify(stockBoatTable()), kept = JSON.stringify(STOCK_BOATS);
    return [{ name: 'stock boats table (src/stockBoats.js) as analyze works it out today', ok: now === kept, why: now === kept ? `${Object.keys(STOCK_BOATS).length} designs` : `STALE: run tools/bake/stockboats.mjs (kept ${kept.slice(0, 200)} / today ${now.slice(0, 200)})` }];
  }
  const id = c.place, d = `${REPO}assets/real/${id}/`, out = [], fix = `re-bake: tools/bake/all.mjs ${id}`;
  const { LOCATIONS } = await import('../../src/world.js');
  for (const r of look(LOCATIONS[id])) out.push({ name: `${id}: ${r.kind} stamped for this game, and for today's data and code`, ok: r.ok, why: said(r) });
  for (const k of ['net', 'layout']) if (!existsSync(d + KINDS[k].file(d))) out.push({ name: `${id}: ${k}`, ok: false, why: `none (${fix})` });
  { // the traffic lanes (lanes.bin.gz, src/laneBake.js, #603 step 5): baked for a place with its measured roads on, from its network bake, layout and lane code; none for one with them off
    const ix = JSON.parse(readFileSync(d + 'layout/index.json', 'utf8')), on = (() => { try { return JSON.parse(readFileSync(d + 'roads.json', 'utf8')).measured === true; } catch { return false; } })(), there = existsSync(d + 'lanes.bin.gz');
    out.push({ name: `${id}: baked lanes with the measured roads on, none with them off`, ok: there === on && !!ix.lanes === on, why: `lanes.bin.gz ${there ? 'there' : 'none'}, index lanes ${ix.lanes ?? '-'}, measured ${on} (${fix})` });
  }
  if (existsSync(d + 'groundmap.png')) { const { groundMapKey, groundMapKeyOf } = await import('../bake/groundmap.mjs'), k = groundMapKeyOf(d + 'groundmap.png'), now = groundMapKey(d);
    out.push({ name: `${id}: ground map keyed to today's layout`, ok: k === now, why: k === now ? k : `STALE: baked ${k}, today ${now} (re-bake: node --import ./tools/test/node/setup.mjs tools/bake/groundmap.mjs ${id})` }); }
  return out;
}
