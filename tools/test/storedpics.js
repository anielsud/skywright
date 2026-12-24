// Node suite: the pictures that never change (assets/pictures/, tools/bake/pictures.py): painted from what's there now (the painters, and the layouts the game shares with
// them), each one the game knows there and without loss, and no other. `node ... tools/test/storedpics.js key`: the key written (the bake's last step).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PICTURES, picture, picturesOf, picturesReady } from '../../src/pictures.js';
import { FILES, FROM } from '../bake/pictures/index.js';
export const nodeSuite = { files: ['src/pictures.js', 'src/cabKit.js', 'src/jetCockpit.js', 'src/bubbleCockpit.js', 'src/partDetail.js', 'src/planeMaterials.js', 'tools/bake/pictures/*', 'tools/bake/pictures.py', 'assets/pictures/*', 'tools/test/storedpics.js'] };
const at = (f) => new URL('../../' + f, import.meta.url), DIR = 'assets/pictures/';
const key = () => { const h = createHash('sha256'); for (const f of FILES) h.update(readFileSync(at(`tools/bake/pictures/${f}.js`))); h.update(JSON.stringify(FROM, (_, v) => (typeof v === 'function' ? String(v) : v))); return h.digest('hex').slice(0, 16); };
const lossless = (b) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' && b.indexOf('VP8L', 12, 'latin1') > 0;
// pictures that come late, or not at first (in a process of its own: here they are all in from the start)
async function lateCase() {
  const fetch0 = globalThis.fetch; let down = true; globalThis.fetch = (u, o) => (down && /pictures\//.test(String(u)) ? Promise.reject(new Error('no network')) : fetch0(u, o)); const warn = console.warn; console.warn = () => {}; /* (every download fails, a texture made, then the network back) */
  const { placesReady } = await import('../../src/placeModels.js'); await placesReady(); const { Built } = await import('../../src/built.js'), { PARTS } = await import('../../src/parts.js'), jet = { name: 'jet', parts: [{ id: 'ck_fighter', pos: [0, 0, 0], rot: [0, 0, 0], color: PARTS.ck_fighter.color }] };
  let early, v0, dim0, dim1, same; try {
    early = picture('dial'); v0 = early.image ? -1 : early.version; await picturesReady(); down = false; await picturesReady({ parts: [] });
    let go; const held = new Promise((r) => (go = r)), net = globalThis.fetch; globalThis.fetch = async (u, o) => { if (/pictures\//.test(String(u))) await held; return net(u, o); }; /* (the jet's pictures on their way while it is built and lit, in while the same works are at work: worksK.js) */
    const A = new Built(jet, {}).shop; dim0 = A.dim?.size; go(); await picturesReady(jet); const B = new Built(jet, {}).shop; same = A === B; dim1 = B.dim?.size;
  } finally { globalThis.fetch = fetch0; console.warn = warn; }
  const late = v0 === 0 && !!early.image && early.version > v0 && !!picture('dial').image;
  return { late, same, dim0, dim1 };
}
export const cases = () => [{ id: 'the stored pictures', cost: 1 }];
export async function runCase() {
  const { late, same, dim0, dim1 } = JSON.parse(execFileSync(process.execPath, ['--import', fileURLToPath(at('tools/test/node/setup.mjs')), fileURLToPath(import.meta.url), 'late'], { encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n').pop());
  const { placesReady } = await import('../../src/placeModels.js'); await placesReady(); const { Built } = await import('../../src/built.js'), { PARTS } = await import('../../src/parts.js');
  const was = existsSync(at(DIR + 'key.txt')) ? readFileSync(at(DIR + 'key.txt'), 'utf8').trim() : 'none', now = key(), there = readdirSync(at(DIR)).filter((f) => f.endsWith('.webp')).map((f) => f.slice(0, -5));
  const bad = [...PICTURES.filter((n) => !there.includes(n)).map((n) => `${n}: not there`), ...there.filter((n) => !PICTURES.includes(n)).map((n) => `${n}: the game never asks for it`), ...there.filter((n) => !lossless(readFileSync(at(`${DIR}${n}.webp`)))).map((n) => `${n}: not a lossless WebP`)];
  const short = []; let shown = 0; /* (each part by itself: the pictures its paints show, among those asked for with a vehicle that has it) */
  for (const id of Object.keys(PARTS)) { const d = { name: id, parts: [{ id, pos: [0, 0, 0], rot: [0, 0, 0], color: PARTS[id].color }] }, L = picturesOf(d); const B = new Built(d, {}); B.batch; for (const q of B.solos) if (q.paint >= 0) B.material(q.paint); /* (a head-up display has none) */ for (const m of B.mats.values()) for (const k in m) { const n = m[k]?.userData?.picture; if (n) { shown++; if (!L.includes(n)) short.push(`${id}: ${n}`); } } }
  return [{ name: 'the stored pictures: loaded with every part that shows them', ok: shown > 50 && !short.length, why: short.length ? short.slice(0, 5).join('; ') : `${shown} shown` }, { name: 'the stored pictures: a cockpit lit before its panels were in is lit by them after', ok: same && dim0 > 0 && dim1 === 0, why: `${dim0} not in, then ${dim1}${same ? '' : ' (another works: nothing shown)'}` }, { name: 'the stored pictures: one whose download failed shows once it is in', ok: late, why: late ? 'in' : 'its texture never got its image' }, { name: 'the stored pictures: painted from what is there now', ok: was === now, why: was === now ? now : `${was}, not ${now}: python3 tools/bake/pictures.py` }, { name: 'the stored pictures: every one there, lossless, and no other', ok: !bad.length, why: bad.join('; ') || `${there.length}` }];
}
if (process.argv[2] === 'key' && process.argv[1]?.endsWith('storedpics.js')) { writeFileSync(at(DIR + 'key.txt'), key() + '\n'); console.log('key', key()); }
if (process.argv[2] === 'late' && process.argv[1]?.endsWith('storedpics.js')) { console.log(JSON.stringify(await lateCase())); process.exit(0); }
