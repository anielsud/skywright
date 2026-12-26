#!/usr/bin/env node
/* Takes out of a place's old layout what its new squares made needless (SQUARES.md 4): every chunk that touches a square, which src/layout/runtime.js never fetches.
     node tools/bake/layout_trim.mjs nyc [--squares <index.json>] [--root <folder>] [--write]
   Without --write it only says what would go. With it: index.json loses those chunks (the rest as it was, in its order) and their files are deleted.
     --squares  the squares' index to go by (else assets/real/<place>/squares.json, the switch: with no squares in that, nothing touches one)
     --root     the folder with assets/ in it (else this checkout): to try it on a copy
   What is keyed to the layout's index is stale after it, and is made again in this order (the suites bakekeys and layoutcheck hold them to it):
     node --import ./tools/test/node/setup.mjs tools/bake/setbacks.mjs <place>
     node --import ./tools/test/node/setup.mjs tools/bake/lanes.mjs <place>
     node --import ./tools/test/node/setup.mjs tools/bake/groundmap.mjs <place>
   To be run once, with the switch: a layout trimmed has nothing to show where a square is taken away again. (git has the files.)
   Spans of ground without a file (index.ground) stay: they are a few numbers, and the game passes over those that touch a square. */
import { existsSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SIDE = 400; /* (m: src/squares.js SIDE; imported there it would bring the kernel with it: tools/test/packs.js holds the two equal) */
// the index without the chunks that touch a square, and those chunks: the game's own question (src/squares.js touches, src/layout/runtime.js)
export function trimLayout(index, squares) {
  const S = index.size, is = new Set(); for (let i = 0; i < squares.n.length; i += 2) is.add(squares.n[i] + '_' + squares.n[i + 1]);
  const touches = (x0, z0, x1, z1) => { for (let c = Math.floor(z0 / SIDE); c * SIDE < z1; c++) for (let a = Math.floor(x0 / SIDE); a * SIDE < x1; a++) if (is.has(a + '_' + c)) return true; return false; };
  const gone = [], chunks = index.chunks.filter((c) => { const t = touches(c.ix * S, c.iz * S, (c.ix + 1) * S, (c.iz + 1) * S); if (t) gone.push(c); return !t; });
  return { index: { ...index, chunks }, gone };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2), write = a.includes('--write'), opt = (k) => { const i = a.indexOf(k); return i < 0 ? null : a.splice(i, 2)[1]; }, root = opt('--root') || fileURLToPath(new URL('../../', import.meta.url)), sq = opt('--squares'), id = a.find((x) => !x.startsWith('--'));
  if (!id) { console.error('usage: node tools/bake/layout_trim.mjs <place> [--squares <index.json>] [--root <folder>] [--write]'); process.exit(2); }
  const d = `${root}/assets/real/${id}/`, dir = d + 'layout/', at = sq || d + 'squares.json'; if (!existsSync(at)) { console.error(`no ${at}: no squares to go by`); process.exit(1); }
  const was = JSON.parse(readFileSync(dir + 'index.json', 'utf8')), { index, gone } = trimLayout(was, JSON.parse(readFileSync(at, 'utf8')));
  const files = gone.flatMap((c) => [c.file, c.pm]).filter(Boolean), kept = new Set(index.chunks.flatMap((c) => [c.file, c.pm])), lost = files.filter((f) => !existsSync(dir + f)), out = files.filter((f) => !lost.includes(f) && !kept.has(f));
  const mb = (L) => (L.reduce((s, f) => s + statSync(dir + f).size, 0) / 1e6).toFixed(1), left = readdirSync(dir).filter((f) => f !== 'index.json' && !out.includes(f)), odd = left.filter((f) => !kept.has(f));
  console.log(`${id}: ${gone.length} of ${was.chunks.length} chunks touch a square: ${out.length} files, ${mb(out)} MB; ${index.chunks.length} stay: ${left.length} files, ${mb(left)} MB${lost.length ? `; ${lost.length} files not there already` : ''}${odd.length ? `; ${odd.length} files no index names, left alone` : ''}`);
  if (!gone.length) process.exit(0);
  if (!write) { console.log('nothing changed (--write does it)'); process.exit(0); }
  writeFileSync(dir + 'index.json', JSON.stringify(index) + '\n'); /* (first: an index naming deleted files would be the worse half) */ for (const f of out) unlinkSync(dir + f);
  console.log(`done. Now stale, make again in this order:\n${['setbacks', 'lanes', 'groundmap'].map((t) => `  node --import ./tools/test/node/setup.mjs tools/bake/${t}.mjs ${id}`).join('\n')}`);
}
