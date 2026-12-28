// Node suite: every place's stored files carry the stamp the game was built for (src/stamps.js), and it is still today's code's and data's (tools/bake/stamps.mjs works that out; tools/release.py
// asks the same before a release). A file with another stamp than the game's is an error at load, by name (src/stamps.js stamped).
//  - what a place keeps of its old roads (roadside.bin.gz), a city's far layer (farcity.bin.gz): every place has the first
//  - the measured ground (tools/realworld/demground.py, #603; its switch: assets/real/<id>/roads.json "measured"): a place with
//    it off has its base hi grid, city.bin and meta.json byte for byte (the git blobs tools/realworld/ground.json names) and no
//    fine.bin.gz; one with it on, the DEM's inputs recorded
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { look, said, table, KINDS, PLACES, rekeyed } from '../bake/stamps.mjs';
import { STAMPS, wanted } from '../../src/stamps.js';
import { createHash } from 'node:crypto';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const nodeSuite = { files: ['src/stamps.js', 'tools/bake/stamps.mjs', 'tools/bake/farcityKey.mjs', 'tools/test/bakekeys.js', 'tools/realworld/ground.json', 'assets/real/nyc/roads.json'], headless: true };

export function cases() { return [...PLACES.map((id) => ({ id: `bakes keyed to today: ${id}`, place: id, cost: 1 })), { id: 'stamps', stamps: true, cost: 1 }, { id: 'measured-ground switch', ground: true, cost: 1 }]; }

export async function runCase(c) {
  if (c.ground) { // (the switch, roads.json "measured", off: the files are the base blobs and there's no fine.bin, so the game is today's; on: what the DEM was)
    const G = JSON.parse(readFileSync(REPO + 'tools/realworld/ground.json', 'utf8')), blob = (f) => { const b = readFileSync(f); return createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex'); };
    const on = (id) => { try { return JSON.parse(readFileSync(`${REPO}assets/real/${id}/roads.json`, 'utf8')).measured === true; } catch { return false; } };
    return Object.entries(G).flatMap(([id, g]) => on(id) ? [{ name: `${id}: measured ground on, its DEM inputs recorded and its fine residuals there`, ok: !!g.inputs?.sha256 && existsSync(`${REPO}assets/real/${id}/fine.bin.gz`), why: g.inputs ? `${g.inputs.tiles} tiles` : 'no inputs: run tools/realworld/demground.py ' + id }]
      : [...[['hi.bin.gz', g.base], ['city.bin.gz', g.cityBase], ['meta.json', g.metaBase]].filter(([, b]) => b).map(([f, b]) => { const h = blob(`${REPO}assets/real/${id}/${f}`); return { name: `${id}: measured ground off, ${f} is the base`, ok: h === b, why: h === b ? b.slice(0, 10) : `${f} is ${h.slice(0, 10)}, the base ${b.slice(0, 10)}: run tools/realworld/demground.py ${id} (or a re-bake of it: set the base to it)` }; }),
        { name: `${id}: measured ground off, no fine.bin.gz`, ok: !existsSync(`${REPO}assets/real/${id}/fine.bin.gz`), why: 'run tools/realworld/demground.py ' + id }]); }
  if (c.stamps) { // (the table; and a file stamped anew is the same but for its stamp)
    const u = new Uint8Array(gunzipSync(readFileSync(`${REPO}assets/real/islands/roadside.bin.gz`))), body = (b) => Buffer.from(b.subarray(4 + new DataView(b.buffer, b.byteOffset).getUint32(0, true))), H = (b) => JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + new DataView(b.buffer, b.byteOffset).getUint32(0, true)))), a = rekeyed(u, 'another, longer by far than the one it had, and with "quotes" in it, for the padding'), b = rekeyed(a, H(u).key);
    return [{ name: 'the game reads the table the tool writes', ok: JSON.stringify(Object.keys(STAMPS)) === JSON.stringify(Object.keys(table())) && Object.entries(table()).every(([id, o]) => Object.keys(o).length === Object.keys(STAMPS[id]).length && Object.entries(o).every(([k, v]) => wanted(id, k) === v)), why: `${Object.values(STAMPS).reduce((n, o) => n + Object.keys(o).length, 0)} stamps` }, { name: 'a file stamped anew is the same but for its stamp', ok: !Buffer.compare(body(a), body(u)) && !Buffer.compare(Buffer.from(b), Buffer.from(u)) && JSON.stringify({ ...H(a), key: 0 }) === JSON.stringify({ ...H(u), key: 0 }), why: `${u.length} bytes` }, { name: 'no stamp in the table looks like a secret key', ok: !/[0-9a-f]{32}-[0-9a-f]{8}-[0-9a-f]{8}/.test(JSON.stringify(STAMPS)), why: 'its parts are written with : between them' }];
  }
  const id = c.place, d = `${REPO}assets/real/${id}/`, out = [];
  const { LOCATIONS } = await import('../../src/world.js');
  for (const r of look(LOCATIONS[id])) out.push({ name: `${id}: ${r.kind} stamped for this game, and for today's data and code`, ok: r.ok, why: said(r) });
  if (!existsSync(d + KINDS.roadside.file(d))) out.push({ name: `${id}: what the old roads left`, ok: false, why: 'none (SQUARES.md: the tag old-roads)' });
  return out;
}
