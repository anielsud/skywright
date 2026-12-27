// The stamps of the stored files (src/stamps.js): what the game was built for, whether that is still right for today's data and code, and stamping a file anew.
//   node --import ./tools/test/node/setup.mjs tools/bake/stamps.mjs --check     each stamped file: its own stamp, the game's, today's; exit 1 where they part (tools/release.py runs it)
//   node --import ./tools/test/node/setup.mjs tools/bake/stamps.mjs --write     src/stamps.js written from the files' own stamps (the bakes of the network, layout, setbacks and lanes do this at their end)
// Whether a file whose stamp isn't today's may be stamped anew instead of baked again: restamp.mjs, which first proves that its contents are what today's code makes.
// A kind of stored file that carries a stamp is a line in KINDS: where it is, the stamp in it, the stamp today's data and code would give it (or its first part), how a new one is written into it.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { netToday } from './network.mjs';
import { netHeader } from './netFile.mjs';
import { overlayKey, hashBytes, SETBACK_CODE, setbacksHeader } from '../../src/layout/setbacks.js';
import { MESH_CODE, meshCodeKey } from '../../src/layout/meshPack.js';
import { layKey, laneCodeKey, LANE_CODE, lanesHeader } from '../../src/laneBake.js';
import { farCityKey } from './farcityKey.mjs';
import { idBytes } from '../../src/gunzip.js';

export const REPO = fileURLToPath(new URL('../../', import.meta.url)), PLACES = ['islands', 'lauterbrunnen', 'canyon', 'nyc'], TABLE = REPO + 'src/stamps.js';
const open = (f) => new Uint8Array(gunzipSync(readFileSync(f))), json = (f) => JSON.parse(readFileSync(f, 'utf8')), texts = (L) => L.map((f) => readFileSync(REPO + f, 'utf8')), indexOf = (d) => json(d + 'layout/index.json');
const headed = (header) => ({ its: (f) => header(open(f)).key || '', set: (f, key) => writeFileSync(f, gzipSync(rekeyed(open(f), key), { level: 9 })) });
const farAt = (d) => { try { const Q = json(d + 'squares.json'); return Q.n.length && Q.far ? Q.dir : ''; } catch { return ''; } }; // (the far city of the buildings on the new streets lies with the squares: src/cityFits.js withFits)
export const KINDS = { // (d: the place's folder. partly: today's is only the first part of a stamp)
  net: { file: () => 'net.bin.gz', ...headed(netHeader), partly: true, today: (d, loc) => netToday(loc) + '-' }, // (its last part, the stunt sites', is a World's: the netbake suite compares the whole network)
  layout: { file: () => 'layout/index.json', its: (f) => json(f).mk || '', partly: true, today: () => meshCodeKey(texts(MESH_CODE)) + '-' }, // (its fine points: the mesh code, then the ground's grid)
  setbacks: { file: () => 'setbacks.bin.gz', ...headed(setbacksHeader), today: (d) => overlayKey(indexOf(d), hashBytes(idBytes(readFileSync(d + 'city.bin.gz'))), texts(SETBACK_CODE)) },
  lanes: { file: () => 'lanes.bin.gz', its: (f) => { const H = lanesHeader(open(f)); return `${H.key} ${H.lay} ${H.code}`; }, today: (d) => `${KINDS.net.its(d + 'net.bin.gz')} ${layKey(indexOf(d))} ${laneCodeKey(texts(LANE_CODE))}` },
  roadside: { file: () => 'roadside.bin.gz', ...headed(netHeader), today: (d) => roadsideKey(d) }, // (what the old roads left: tools/bake/roadside.mjs)
  farcity: { file: (d) => farAt(d) + 'farcity.bin.gz', its: (f) => { const b = open(f), n = new DataView(b.buffer).getUint32(4, true); return JSON.parse(new TextDecoder().decode(b.subarray(8, 8 + n))).key || ''; }, today: (d) => farCityKey(readFileSync(d + 'city.bin.gz'), farAt(d) ? readFileSync(d + farAt(d) + 'buildings.gz') : null) },
};
// what roads left: which network, and which mapped roads (its plazas, its start) it was read off
export function roadsideKey(d) { return `${KINDS.net.its(d + 'net.bin.gz')}-${hashBytes(readFileSync(d + 'roads.bin.gz'))}`; }
const dirOf = (id) => `${REPO}assets/real/${id}/`, at = (id, K) => dirOf(id) + K.file(dirOf(id));
// a file that starts with its header's length and the header (JSON, its key among it, padded with spaces to 4 bytes): the same with another key, everything after the header as it was
export function rekeyed(u8, key) {
  const hl = new DataView(u8.buffer, u8.byteOffset).getUint32(0, true), text = new TextDecoder().decode(u8.subarray(4, 4 + hl)).trimEnd(), H = JSON.parse(text), was = JSON.stringify(H.key), at = text.indexOf(`"key":${was}`); if (at < 0) throw new Error('no key in its header');
  const now = new TextEncoder().encode(text.slice(0, at) + `"key":${JSON.stringify(key)}` + text.slice(at + 6 + was.length)), pad = (4 - ((now.length + 4) % 4)) % 4, out = new Uint8Array(4 + now.length + pad + u8.length - 4 - hl);
  new DataView(out.buffer).setUint32(0, now.length + pad, true); out.set(now, 4); out.fill(32, 4 + now.length, 4 + now.length + pad); out.set(u8.subarray(4 + hl), 4 + now.length + pad); return out;
}
// what the game was built for, as src/stamps.js has it now (read, not imported: a bake may have just written it), each stamp as a file has it (the table has : for -, see there)
export const table = () => JSON.parse(readFileSync(TABLE, 'utf8').match(/\/\* stamps \*\/([^]*?)\/\* end \*\//)[1], (k, v) => (typeof v === 'string' ? v.replaceAll(':', '-') : v));
// it written from the files' own stamps; true: it changed
export function writeTable() {
  const T = {}; for (const id of PLACES) for (const [kind, K] of Object.entries(KINDS)) if (existsSync(at(id, K))) (T[id] ??= {})[kind] = K.its(at(id, K)).replaceAll('-', ':');
  const was = readFileSync(TABLE, 'utf8'), now = was.replace(/\/\* stamps \*\/[^]*?\/\* end \*\//, () => `/* stamps */ ${JSON.stringify(T, null, 2)} /* end */`); if (now !== was) writeFileSync(TABLE, now); return now !== was;
}
// the same, said: for the bakes, after a file is written
export function keep() { console.log(writeTable() ? 'src/stamps.js: the stamps of the files as they are now' : 'src/stamps.js as it was'); }
// every stamped file of a place: { id, kind, file, its, game, today, ok: the file is the one the game wants and today's data and code would give it this stamp }
export function look(loc, T = table()) {
  const { id } = loc; return Object.entries(KINDS).filter(([kind, K]) => existsSync(at(id, K)) || T[id]?.[kind]).map(([kind, K]) => {
    const f = at(id, K); let its = '', today = ''; try { its = K.its(f); } catch { /* (not there, or broken) */ } try { today = K.today(dirOf(id), loc); } catch (e) { today = `not worked out (${e.message})`; }
    return { id, kind, file: `assets/real/${id}/${K.file(dirOf(id))}`, its, game: T[id]?.[kind] || '', today, partly: !!K.partly, ok: !!its && its === T[id]?.[kind] && (K.partly ? its.startsWith(today) : its === today) };
  });
}
export const said = (r) => { const now = !!r.its && (r.partly ? r.its.startsWith(r.today) : r.its === r.today); return `${r.file}: ${r.ok ? `stamp ${r.its}` : now ? `its stamp ${r.its} is today's, the game wants ${r.game || 'none'}: stamps.mjs --write` : `its stamp ${r.its || 'none'}, today's data and code ${r.today}${r.partly ? '...' : ''}, the game wants ${r.game || 'none'} (bake again: all.mjs ${r.id}; or, its contents proved the same, stamp anew: restamp.mjs ${r.id})`}`; };

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  if (process.argv.includes('--write')) { keep(); process.exit(0); }
  const { LOCATIONS } = await import('../../src/world.js'), L = PLACES.flatMap((id) => look(LOCATIONS[id])); for (const r of L) console.log((r.ok ? 'ok    ' : 'WRONG ') + said(r)); process.exit(L.every((r) => r.ok) ? 0 : 1);
}
