// Node suite: the building walls' stored pictures (assets/walls/, tools/bake/walls.py): painted from what's there now (the painter, its photographs, the windows' places,
// the cells' numbers), all there, each as big as its quality's cells, and the game asks for no other. The near walls' layers (lean-*.ktx2): made of today's pictures by today's code, all there, opened for each kind of chip, and no thin line lost in the blocks. `node ... tools/test/wallpics.js key`: the key written (the bake's last step).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { WALLS, WINDOW_RECTS, COLS, ROWS, PAD, AVG_ROWS } from '../../src/buildings.js';
import { C, NCELL, LEAN_VAR } from '../../src/facades.js';
import { LEAN, SETS, leanFrom, formatFor } from '../../src/gfx/walls.js';
import { made, opened } from '../../src/photoWorker.js';
import { sendLayers } from '../../src/gfx/stored.js';
import { TEXFMT } from '../../src/gfx/gfx.js';
export const nodeSuite = { files: ['src/buildings.js', 'src/facades.js', 'tools/bake/walls/*', 'tools/bake/walls.py', 'tools/bake/farcity.mjs', 'assets/walls/*', 'tools/test/wallpics.js', 'tools/bake/leanwalls.mjs', 'kern/atlas.cpp', 'kern/cells.h', 'gfx/photo/*', 'vendor/gfx/photo.wasm', 'src/gfx/walls.js', 'src/gfx/stored.js', 'src/photoWorker.js'] };
const ROOT = new URL('../../', import.meta.url), at = (f) => new URL(f, ROOT), DIR = 'assets/walls/';
const key = () => { const h = createHash('sha256'); for (const f of ['paint.js', 'mat_color.jpg', 'mat_normal.jpg', 'mat_rough.jpg']) h.update(readFileSync(at('tools/bake/walls/' + f))); h.update(JSON.stringify([WALLS, WINDOW_RECTS, C, NCELL, COLS, ROWS, PAD, AVG_ROWS])); return h.digest('hex').slice(0, 16); };
// what the layers are made of: the pictures' key, the code that bakes them, the encoder
export const leanKey = () => { const h = createHash('sha256').update(key()).update(JSON.stringify(LEAN)); for (const f of ['kern/atlas.cpp', 'kern/cells.h', 'gfx/photo/encode_layers.cpp', 'tools/bake/leanwalls.mjs']) h.update(readFileSync(at(f))); return h.digest('hex').slice(0, 16); };
// a lossless WebP's size: 14 bits each after its signature (VP8L, maybe behind a VP8X header)
function size(b) { if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return 'not a WebP'; const i = b.indexOf('VP8L', 12, 'latin1'); if (i < 0) return 'not lossless'; const v = b.readUInt32LE(i + 9); return [(v & 16383) + 1, ((v >>> 14) & 16383) + 1]; }
// pictures whose mean colours for the far city are those of others, to the last digit wallmeans.mjs prints (what was painted anew stands in no city): its 15 MB needn't be baked again
const SAME = { '542405df9da00808': '2e2b0f0862439421' };
export const cases = () => [{ id: 'the walls\' pictures', cost: 1 }];
export async function runCase() {
  const out = [], was = existsSync(at(DIR + 'key.txt')) ? readFileSync(at(DIR + 'key.txt'), 'utf8').trim() : 'none', now = key(); out.push({ name: 'the walls: painted from what is there now', ok: was === now, why: was === now ? now : `${was}, not ${now}: python3 tools/bake/walls.py` });
  const of = /MEANS_OF = '(\w+)'/.exec(readFileSync(at('tools/bake/farcity.mjs'), 'utf8'))?.[1]; out.push({ name: 'the walls: the far city has their mean colours', ok: of === was || SAME[was] === of, why: of === was || SAME[was] === of ? '' : `farcity.mjs MEANS are of ${of}, not ${was}: tools/bake/wallmeans.mjs, then bake farcity.bin.gz` });
  const bad = []; for (const [px, q] of WALLS) for (const k of ['colour', 'masks']) { const f = `${DIR}${q}-${k}.webp`; if (!existsSync(at(f))) { bad.push(`${f}: not there`); continue; } const s = size(readFileSync(at(f))); if (`${s}` !== `${px * COLS},${px * ROWS}`) bad.push(`${f}: ${s}`); }
  const n = readFileSync(at(DIR + 'averages.bin')).length; if (n !== WALLS.length * NCELL * 4 * AVG_ROWS) bad.push(`averages.bin: ${n} bytes`); out.push({ name: 'the walls: every picture there, lossless, its quality\'s size', ok: !bad.length, why: bad.join('; ') || `${WALLS.length} qualities` }); return [...out, ...await layers(), ...await moduleKept()];
}
// a stored set opened as the page's worker does: -> leanFrom's, with f the format
export async function opener() { const m = await WebAssembly.instantiate(readFileSync(at('vendor/gfx/photo.wasm')), { env: { emscripten_notify_memory_growth() {} }, wasi_snapshot_preview1: { fd_close: () => 0, fd_write: () => 0, fd_seek: () => 0 } }); m.instance.exports._initialize(); return m.instance.exports; }
export function setAs(E, set, f, from = 0) { const c = readFileSync(at(DIR + 'lean-codes.bin')); return leanFrom(set, made(E, readFileSync(at(`${DIR}lean-${set}.ktx2`)), { 6: TEXFMT[f] }, 0, from), c.buffer.slice(c.byteOffset, c.byteOffset + c.length), from); }
async function layers() {
  const E = await opener(), k = leanKey(), L = NCELL + LEAN_VAR.length, stale = [], odd = [], off = [], said = [], want = SETS.map((s) => `lean-${s}.ktx2`), there = readdirSync(at(DIR)).filter((f) => f.startsWith('lean-') && f !== 'lean-codes.bin');
  if (`${[...there].sort()}` !== `${[...want].sort()}`) odd.push(`there: ${there}`); for (const s of SETS) if (!readFileSync(at(`${DIR}lean-${s}.ktx2`)).includes(k)) stale.push(s);
  const all = (n, one) => { let t = 0; for (; n; n >>= 1) t += one(n); return t * L; }, size = { astc6: (n) => Math.ceil(n / 6) ** 2 * 16, bc7: (n) => Math.ceil(n / 4) ** 2 * 16, srgba8: (n) => n * n * 4 };
  for (const s of SETS) for (const f of ['astc6', 'bc7', 'srgba8']) for (const from of f === 'srgba8' ? [0, 1] : [0]) try {
    const P = setAs(E, s, f, from), n = LEAN[s].n >> from, sent = []; if (P.levels.reduce((a, b) => a + b.length, 0) !== all(n, size[f])) odd.push(`${s} ${f}: its bytes`);
    sendLayers({ textureData: (_, b, r) => { const o = (sent[r.level] ||= { b: 0, z: 0 }); if (r.z !== o.z || b.length !== size[f](r.width) * r.depth || (f === 'astc6' && r.depth !== L)) odd.push(`${s} ${f} level ${r.level}: layers ${r.z} on`); o.b += b.length; o.z += r.depth; } }, 1, P); if (sent.some((o, i) => o.z !== L || o.b !== P.levels[i].length) || sent.length !== P.levels.length) odd.push(`${s} ${f}: not all of it sent`);
    /* (what alpha says is what is drawn there: a hole, a window, a wall. And no layer paler or darker than its own far end, which is its plain average) */
    if (f === 'astc6') continue; if (f === 'srgba8' && !from) { const d = P.levels[0]; for (const c of [C.FRAME, C.RAIL_WOOD, C.RAIL_IRON]) { let hole = 0, half = 0; for (let i = c * n * n * 4 + 3; i < (c + 1) * n * n * 4; i += 4) { hole += d[i] < 64; half += d[i] >= 64 && d[i] < 120; } const q = half / (n * n); said.push(q); if (!hole || q > 0.02) off.push(`${s} cell ${c}: ${hole} holes, ${(q * 100).toFixed(1)}% neither`); } }
  } catch (e) { odd.push(`${s} ${f}: ${e.message}`); }
  const way = [['astc6', 'astc6', 0], ['bc7', 'bc7', 0], ['etc2', 'srgba8', 1], [null, 'srgba8', 1]].filter(([has, f, from]) => { const o = formatFor({ pictureFormat: () => has }); return o.format !== f || o.from !== from; });
  return [{ name: 'the near walls: made of today\'s pictures by today\'s code', ok: !stale.length, why: stale.length ? `${stale}: python3 tools/bake/walls.py --lean` : k }, { name: 'the near walls: each set there, opened and sent whole for every kind of chip', ok: !odd.length && !way.length, why: [...odd, ...way].slice(0, 5).join('; ') }, { name: 'the near walls: a railing\'s holes stay holes', ok: !off.length, why: off.slice(0, 5).join('; ') || `at most ${(Math.max(...said) * 100).toFixed(1)}% in between` }];
}
/* just after an update the kept copy of the module can be the last release's (here: one with nothing in it). Then it comes from the network */
async function moduleKept() {
  const asked = [], old = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0), now = readFileSync(at('vendor/gfx/photo.wasm')), get = (kept) => async (u) => { asked.push(u); return new Response(kept && !u.includes('sky-dl') ? old : now); };
  const E = await opened('m', get(true)).catch((e) => e), F = await opened('m', get(false)).catch((e) => e), ok = !!E.photo_layers && !!F.photo_layers && `${asked}` === 'm,m?sky-dl=1,m';
  return [{ name: 'the last release\'s module, still kept after an update, is asked for again', ok, why: `${asked} ${E.message || ''}` }];
}
if (process.argv[2] === 'key' && process.argv[1]?.endsWith('wallpics.js')) { writeFileSync(at(DIR + 'key.txt'), key() + '\n'); console.log('key', key()); }
