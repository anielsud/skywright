// The stamps of the stored files (src/stamps.js): what the game was built for, whether that is still right for today's data and code, and stamping a file anew.
//   node --import ./tools/test/node/setup.mjs tools/bake/stamps.mjs --check     each stamped file: its own stamp, the game's, today's; exit 1 where they part (tools/release.py runs it)
//   node --import ./tools/test/node/setup.mjs tools/bake/stamps.mjs --write     src/stamps.js written from the files' own stamps (the bakes do this at their end)
// Whether a file whose stamp isn't today's may be stamped anew instead of baked again: restamp.mjs, which first proves that its contents are what today's code makes.
// A kind of stored file that carries a stamp is a line in KINDS: where it is, the stamp in it, the stamp today's data and code would give it (or its first part), how a new one is written into it.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { netToday } from './network.mjs';
import { netHeader } from './netFile.mjs';
import { overlayKey, hashBytes, SETBACK_CODE, setbacksHeader } from '../../src/layout/setbacks.js';
import { idBytes } from '../../src/gunzip.js';

export const REPO = fileURLToPath(new URL('../../', import.meta.url)), PLACES = ['islands', 'lauterbrunnen', 'canyon', 'nyc'], TABLE = REPO + 'src/stamps.js';
const dirOf = (id) => `${REPO}assets/real/${id}/`, open = (f) => new Uint8Array(gunzipSync(readFileSync(f)));
const headed = (header) => ({ its: (f) => header(open(f)).key || '', set: (f, key) => writeFileSync(f, gzipSync(rekeyed(open(f), key), { level: 9 })) });
export const KINDS = {
  net: { file: 'net.bin.gz', ...headed(netHeader), today: (id, loc) => netToday(loc) + '-' }, // (its last part, the stunt sites', is a World's: the netbake suite compares the whole network)
  setbacks: { file: 'setbacks.bin.gz', ...headed(setbacksHeader), today: (id) => overlayKey(JSON.parse(readFileSync(dirOf(id) + 'layout/index.json', 'utf8')), hashBytes(idBytes(readFileSync(dirOf(id) + 'city.bin.gz'))), SETBACK_CODE.map((f) => readFileSync(REPO + f, 'utf8'))) },
};
// a file that starts with its header's length and the header (JSON, its key among it, padded with spaces to 4 bytes): the same with another key, everything after the header as it was
export function rekeyed(u8, key) {
  const hl = new DataView(u8.buffer, u8.byteOffset).getUint32(0, true), text = new TextDecoder().decode(u8.subarray(4, 4 + hl)).trimEnd(), H = JSON.parse(text), was = JSON.stringify(H.key), at = text.indexOf(`"key":${was}`); if (at < 0) throw new Error('no key in its header');
  const now = new TextEncoder().encode(text.slice(0, at) + `"key":${JSON.stringify(key)}` + text.slice(at + 6 + was.length)), pad = (4 - ((now.length + 4) % 4)) % 4, out = new Uint8Array(4 + now.length + pad + u8.length - 4 - hl);
  new DataView(out.buffer).setUint32(0, now.length + pad, true); out.set(now, 4); out.fill(32, 4 + now.length, 4 + now.length + pad); out.set(u8.subarray(4 + hl), 4 + now.length + pad); return out;
}
// what the game was built for, as src/stamps.js has it now (read, not imported: a bake may have just written it)
export const table = () => JSON.parse(readFileSync(TABLE, 'utf8').match(/\/\* stamps \*\/([^]*?)\/\* end \*\//)[1]);
// it written from the files' own stamps; true: it changed
export function writeTable() {
  const T = {}; for (const id of PLACES) for (const [kind, K] of Object.entries(KINDS)) if (existsSync(dirOf(id) + K.file)) (T[id] ??= {})[kind] = K.its(dirOf(id) + K.file);
  const was = readFileSync(TABLE, 'utf8'), now = was.replace(/\/\* stamps \*\/[^]*?\/\* end \*\//, () => `/* stamps */ ${JSON.stringify(T, null, 2)} /* end */`); if (now !== was) writeFileSync(TABLE, now); return now !== was;
}
// every stamped file of a place: { id, kind, file, its, game, today, ok: the file is the one the game wants and today's data and code would give it this stamp }
export function look(loc, T = table()) {
  const { id } = loc; return Object.entries(KINDS).filter(([kind, K]) => existsSync(dirOf(id) + K.file) || T[id]?.[kind]).map(([kind, K]) => {
    const f = dirOf(id) + K.file, there = existsSync(f); let its = ''; try { its = there ? K.its(f) : ''; } catch { its = ''; } const game = T[id]?.[kind] || '', today = K.today(id, loc);
    return { id, kind, file: `assets/real/${id}/${K.file}`, its, game, today, ok: !!its && its === game && its.startsWith(today) };
  });
}
export const said = (r) => `${r.file}: ${r.ok ? `stamp ${r.its}` : `its stamp ${r.its || 'none'}, the game wants ${r.game || 'none'}, today's data and code ${r.today}${r.kind === 'net' ? '...' : ''} (bake again: all.mjs ${r.id}; or, its contents proved the same, stamp anew: restamp.mjs ${r.id})`}`;

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  if (process.argv.includes('--write')) { console.log(writeTable() ? 'src/stamps.js written' : 'src/stamps.js as it was'); process.exit(0); }
  const { LOCATIONS } = await import('../../src/world.js'), L = PLACES.flatMap((id) => look(LOCATIONS[id])); for (const r of L) console.log((r.ok ? 'ok    ' : 'WRONG ') + said(r)); process.exit(L.every((r) => r.ok) ? 0 : 1);
}
