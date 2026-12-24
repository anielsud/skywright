// Node suite: the pictures that never change (assets/pictures/, tools/bake/pictures.py): painted from what's there now (the painters, and the layouts the game shares with
// them), each one the game knows there and without loss, and no other. `node ... tools/test/storedpics.js key`: the key written (the bake's last step).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { PICTURES, picture, picturesReady } from '../../src/pictures.js';
import { FILES, FROM } from '../bake/pictures/index.js';
export const nodeSuite = { files: ['src/pictures.js', 'src/cabKit.js', 'src/jetCockpit.js', 'src/bubbleCockpit.js', 'src/partDetail.js', 'src/planeMaterials.js', 'tools/bake/pictures/*', 'tools/bake/pictures.py', 'assets/pictures/*', 'tools/test/storedpics.js'] };
const at = (f) => new URL('../../' + f, import.meta.url), DIR = 'assets/pictures/';
const key = () => { const h = createHash('sha256'); for (const f of FILES) h.update(readFileSync(at(`tools/bake/pictures/${f}.js`))); h.update(JSON.stringify(FROM, (_, v) => (typeof v === 'function' ? String(v) : v))); return h.digest('hex').slice(0, 16); };
const lossless = (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' && b.indexOf('VP8L', 12, 'latin1') > 0;
export const cases = () => [{ id: 'the stored pictures', cost: 1 }];
export async function runCase() {
  const fetch0 = globalThis.fetch; let down = true; globalThis.fetch = (u, o) => (down ? Promise.reject(new Error('no network')) : fetch0(u, o)); const warn = console.warn; console.warn = () => {}; /* (every download fails, a texture made, then the network back) */
  let early, v0; try { early = picture('dial'); v0 = early.image ? -1 : early.version; await picturesReady(); down = false; await picturesReady(); } finally { globalThis.fetch = fetch0; console.warn = warn; }
  const late = v0 === 0 && !!early.image && early.version > v0 && !!picture('dial').image;
  const was = existsSync(at(DIR + 'key.txt')) ? readFileSync(at(DIR + 'key.txt'), 'utf8').trim() : 'none', now = key(), there = readdirSync(at(DIR)).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5));
  const bad = [...PICTURES.filter((n) => !there.includes(n)).map((n) => `${n}: not there`), ...there.filter((n) => !PICTURES.includes(n)).map((n) => `${n}: the game never asks for it`), ...there.filter((n) => !lossless(readFileSync(at(`${DIR}${n}.webp`)))).map((n) => `${n}: not a lossless WebP`)];
  return [{ name: 'the stored pictures: one whose download failed shows once it is in', ok: late, why: late ? 'in' : 'its texture never got its image' }, { name: 'the stored pictures: painted from what is there now', ok: was === now, why: was === now ? now : `${was}, not ${now}: python3 tools/bake/pictures.py` }, { name: 'the stored pictures: every one there, lossless, and no other', ok: !bad.length, why: bad.join('; ') || `${there.length}` }];
}
if (process.argv[2] === 'key' && process.argv[1]?.endsWith('storedpics.js')) { writeFileSync(at(DIR + 'key.txt'), key() + '\n'); console.log('key', key()); }
