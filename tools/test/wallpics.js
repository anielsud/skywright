// Node suite: the building walls' stored pictures (assets/walls/, tools/bake/walls.py): painted from what's there now (the painter, its photographs, the windows' places,
// the cells' numbers), all there, each as big as its quality's cells, and the game asks for no other. `node ... tools/test/wallpics.js key`: the key written (the bake's last step).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { WALLS, WINDOW_RECTS, COLS, ROWS, PAD, AVG_ROWS } from '../../src/buildings.js';
import { C, NCELL } from '../../src/facades.js';
export const nodeSuite = { files: ['src/buildings.js', 'src/facades.js', 'tools/bake/walls/*', 'tools/bake/walls.py', 'tools/bake/farcity.mjs', 'assets/walls/*', 'tools/test/wallpics.js'] };
const ROOT = new URL('../../', import.meta.url), at = (f) => new URL(f, ROOT), DIR = 'assets/walls/';
const key = () => { const h = createHash('sha256'); for (const f of ['paint.js', 'mat_color.jpg', 'mat_normal.jpg', 'mat_rough.jpg']) h.update(readFileSync(at('tools/bake/walls/' + f))); h.update(JSON.stringify([WALLS, WINDOW_RECTS, C, NCELL, COLS, ROWS, PAD, AVG_ROWS])); return h.digest('hex').slice(0, 16); };
// a lossless WebP's size: 14 bits each after its signature (VP8L, maybe behind a VP8X header)
function size(b) { if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return 'not a WebP'; const i = b.indexOf('VP8L', 12, 'latin1'); if (i < 0) return 'not lossless'; const v = b.readUInt32LE(i + 9); return [(v & 16383) + 1, ((v >>> 14) & 16383) + 1]; }
// pictures whose mean colours for the far city are those of others, to the last digit wallmeans.mjs prints (what was painted anew stands in no city): its 15 MB needn't be baked again
const SAME = { '542405df9da00808': '2e2b0f0862439421' };
export const cases = () => [{ id: 'the walls\' pictures', cost: 1 }];
export function runCase() {
  const out = [], was = existsSync(at(DIR + 'key.txt')) ? readFileSync(at(DIR + 'key.txt'), 'utf8').trim() : 'none', now = key(); out.push({ name: 'the walls: painted from what is there now', ok: was === now, why: was === now ? now : `${was}, not ${now}: python3 tools/bake/walls.py` });
  const of = /MEANS_OF = '(\w+)'/.exec(readFileSync(at('tools/bake/farcity.mjs'), 'utf8'))?.[1]; out.push({ name: 'the walls: the far city has their mean colours', ok: of === was || SAME[was] === of, why: of === was || SAME[was] === of ? '' : `farcity.mjs MEANS are of ${of}, not ${was}: tools/bake/wallmeans.mjs, then bake farcity.bin.gz` });
  const bad = []; for (const [px, q] of WALLS) for (const k of q === 'low' ? ['colour', 'masks'] : ['colour', 'masks', 'relief']) { const f = `${DIR}${q}-${k}.webp`; if (!existsSync(at(f))) { bad.push(`${f}: not there`); continue; } const s = size(readFileSync(at(f))); if (`${s}` !== `${px * COLS},${px * ROWS}`) bad.push(`${f}: ${s}`); }
  const n = readFileSync(at(DIR + 'averages.bin')).length; if (n !== WALLS.length * NCELL * 4 * AVG_ROWS) bad.push(`averages.bin: ${n} bytes`); out.push({ name: 'the walls: every picture there, lossless, its quality\'s size', ok: !bad.length, why: bad.join('; ') || `${WALLS.length} qualities` }); return out;
}
if (process.argv[2] === 'key' && process.argv[1]?.endsWith('wallpics.js')) { writeFileSync(at(DIR + 'key.txt'), key() + '\n'); console.log('key', key()); }
