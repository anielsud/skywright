// Node suite: every place's committed bakes are keyed to today's code and data (tools/bake/all.mjs prints the same at the
// end of a bake). A bake that isn't is ignored by the game, which works it out again at load instead, silently: #391
// changed one import line in src/roadgrade.js (in NET_CODE) and New York's start went from 5.3 to 15.3 s (#393).
//  - the network bake (assets/real/<id>/net.bin.gz, src/netBake.js): its key's data and code parts (not the stunt sites')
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
import { NET_CODE, netHeader, netData, netCode } from '../../src/netBake.js';
import { overlayKey, hashBytes, SETBACK_CODE, setbacksHeader } from '../../src/layout/setbacks.js';
import { MESH_CODE, meshCodeKey } from '../../src/layout/meshPack.js';
import { createHash } from 'node:crypto';
import { idBytes } from '../../src/gunzip.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url)), PLACES = ['islands', 'lauterbrunnen', 'canyon', 'nyc'];
export const nodeSuite = { files: [...NET_CODE, ...SETBACK_CODE, ...MESH_CODE, 'src/stockBoats.js', 'src/design.js', 'src/boat.js', 'src/parts.js', 'tools/test/bakekeys.js', 'tools/bake/groundmap.mjs', 'tools/realworld/ground.json', 'assets/real/nyc/roads.json', 'src/laneGraph.js', 'src/laneBake.js', 'tools/bake/lanes.mjs'], headless: true };

export function cases() { return [...PLACES.map((id) => ({ id: `bakes keyed to today: ${id}`, place: id, cost: 1 })), { id: 'stock boats table', boats: true, cost: 2 }, { id: 'mesh code list', mesh: true, cost: 1 }, { id: 'measured-ground switch', ground: true, cost: 1 }]; }

export async function runCase(c) {
  if (c.ground) { // (the switch, roads.json "measured", off: the files are the base blobs and there's no fine.bin, so the game is today's; on: what the DEM was)
    const G = JSON.parse(readFileSync(REPO + 'tools/realworld/ground.json', 'utf8')), blob = (f) => { const b = readFileSync(f); return createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex'); };
    const on = (id) => { try { return JSON.parse(readFileSync(`${REPO}assets/real/${id}/roads.json`, 'utf8')).measured === true; } catch { return false; } };
    return Object.entries(G).flatMap(([id, g]) => on(id) ? [{ name: `${id}: measured ground on, its DEM inputs recorded and its fine residuals there`, ok: !!g.inputs?.sha256 && existsSync(`${REPO}assets/real/${id}/fine.bin.gz`), why: g.inputs ? `${g.inputs.tiles} tiles` : 'no inputs: run tools/realworld/demground.py ' + id }]
      : [...[['hi.bin.gz', g.base], ['city.bin.gz', g.cityBase], ['meta.json', g.metaBase]].filter(([, b]) => b).map(([f, b]) => { const h = blob(`${REPO}assets/real/${id}/${f}`); return { name: `${id}: measured ground off, ${f} is the base`, ok: h === b, why: h === b ? b.slice(0, 10) : `${f} is ${h.slice(0, 10)}, the base ${b.slice(0, 10)}: run tools/realworld/demground.py ${id} (or a re-bake of it: set the base to it)` }; }),
        { name: `${id}: measured ground off, no fine.bin.gz`, ok: !existsSync(`${REPO}assets/real/${id}/fine.bin.gz`), why: 'run tools/realworld/demground.py ' + id }]); }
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
  if (!existsSync(d + 'net.bin.gz')) out.push({ name: `${id}: network bake`, ok: false, why: `no net.bin.gz (${fix})` });
  else {
    const k = netHeader(new Uint8Array(gunzipSync(readFileSync(d + 'net.bin.gz')))).key || '';
    const now = netData(readFileSync(d + 'roads.bin.gz'), readFileSync(d + 'hi.bin.gz'), JSON.parse(readFileSync(d + 'meta.json', 'utf8')), JSON.parse(readFileSync(d + 'osm.json', 'utf8')), LOCATIONS[id], (({ fine }) => (fine ? readFileSync(d + fine) : null))(JSON.parse(readFileSync(d + 'meta.json', 'utf8'))), (({ structures: f }) => (f ? JSON.parse(readFileSync(d + f, 'utf8')) : null))(JSON.parse(readFileSync(d + 'meta.json', 'utf8')))) + '-' + netCode(NET_CODE.map((f) => readFileSync(REPO + f, 'utf8')));
    out.push({ name: `${id}: network bake keyed to today's data and network code`, ok: k.startsWith(now + '-'), why: k.startsWith(now + '-') ? k : `STALE: baked ${k}, today ${now}-... (${fix})` });
  }
  if (existsSync(d + 'setbacks.bin.gz')) {
    const k = setbacksHeader(new Uint8Array(gunzipSync(readFileSync(d + 'setbacks.bin.gz')))).key;
    const now = overlayKey(JSON.parse(readFileSync(d + 'layout/index.json', 'utf8')), hashBytes(idBytes(readFileSync(d + 'city.bin.gz'))), SETBACK_CODE.map((f) => readFileSync(REPO + f, 'utf8')));
    out.push({ name: `${id}: setbacks overlay keyed to today's layout, city.bin and setback code`, ok: k === now, why: k === now ? k : `STALE: baked ${k}, today ${now} (${fix})` });
  }
  { const ix = JSON.parse(readFileSync(d + 'layout/index.json', 'utf8')), now = meshCodeKey(MESH_CODE.map((f) => readFileSync(REPO + f, 'utf8'))), ok = typeof ix.mk === 'string' && ix.mk.startsWith(now + '-');
    out.push({ name: `${id}: layout fine points keyed to today's mesh code`, ok, why: ok ? ix.mk : `STALE: baked ${ix.mk}, today ${now}-... (${fix})` }); }
  { // the traffic lanes (lanes.bin.gz, src/laneBake.js, #603 step 5): baked for a place with its measured roads on, from its network bake, layout and lane code; none for one with them off
    const { layKey, laneCodeKey, LANE_CODE, lanesHeader } = await import('../../src/laneBake.js'), ix = JSON.parse(readFileSync(d + 'layout/index.json', 'utf8')), on = (() => { try { return JSON.parse(readFileSync(d + 'roads.json', 'utf8')).measured === true; } catch { return false; } })();
    if (!on) out.push({ name: `${id}: no baked lanes with the measured roads off`, ok: !existsSync(d + 'lanes.bin.gz') && !ix.lanes, why: `lanes.bin.gz ${existsSync(d + 'lanes.bin.gz') ? 'there' : 'none'}, index lanes ${ix.lanes ?? '-'} (${fix})` });
    else if (!existsSync(d + 'lanes.bin.gz')) out.push({ name: `${id}: baked lanes`, ok: false, why: `no lanes.bin.gz (${fix})` });
    else { const H = lanesHeader(new Uint8Array(gunzipSync(readFileSync(d + 'lanes.bin.gz')))), nk = existsSync(d + 'net.bin.gz') ? netHeader(new Uint8Array(gunzipSync(readFileSync(d + 'net.bin.gz')))).key : null, lk = layKey(ix), ck = laneCodeKey(LANE_CODE.map((f) => readFileSync(REPO + f, 'utf8'))), ok = !!ix.lanes && H.key === nk && H.lay === lk && H.code === ck;
      out.push({ name: `${id}: baked lanes keyed to today's network bake, layout and lane code`, ok, why: ok ? `${H.key} ${H.lay} ${H.code}` : `STALE: network ${H.key === nk ? 'ok' : H.key + ' vs ' + nk}, layout ${H.lay === lk ? 'ok' : H.lay + ' vs ' + lk}, code ${H.code === ck ? 'ok' : H.code + ' vs ' + ck}, index lanes ${ix.lanes ?? '-'} (${fix})` }); }
  }
  if (existsSync(d + 'groundmap.png')) { const { groundMapKey, groundMapKeyOf } = await import('../bake/groundmap.mjs'), k = groundMapKeyOf(d + 'groundmap.png'), now = groundMapKey(d);
    out.push({ name: `${id}: ground map keyed to today's layout`, ok: k === now, why: k === now ? k : `STALE: baked ${k}, today ${now} (re-bake: node --import ./tools/test/node/setup.mjs tools/bake/groundmap.mjs ${id})` }); }
  return out;
}
