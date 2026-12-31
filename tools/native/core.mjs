// The app's C++ and the site's files go together: app/core.txt is the number of the C++ a set of the site's files needs (manifest.py), and an app takes no set that needs a newer one than its own.
// So it goes up by one in whatever changes the C++, the materials or a picture the app carries itself (build.sh: the layers' own, the leaves; the trees are the site's, and lie on the leaves' picture: #1013) against what is live; app/core.sum keeps which number was given to which sources.
//   node tools/native/core.mjs    seen to: the number one over main's if the sources aren't main's, and the sum written. (suite kern: whether that was done)
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../../', import.meta.url)), TXT = 'tools/native/app/core.txt', SUM = 'tools/native/app/core.sum', DIRS = ['kern', 'gfx/core', 'gfx/materials', 'gfx/photo', 'tools/native/app'];
// the pictures it carries, as build.sh picks them
export function carried() {
  const L = readFileSync(ROOT + 'kern/stage.h', 'utf8').split('\n'), at = L.findIndex((l) => l.startsWith('static const Pic PICT')); if (at < 0) throw new Error('kern/stage.h: no list of pictures (PICT)');
  const own = [...L.slice(at, at + 17).join('\n').matchAll(/"([^"]*\.[a-z]+)"/g)].map((m) => (existsSync(`${ROOT}assets/${m[1]}`) ? 'assets/' : '') + m[1]);
  return [...new Set([...own, ...readdirSync(ROOT + 'assets/flora').filter((f) => /^foliage_.*\.webp$/.test(f)).map((f) => 'assets/flora/' + f)])].sort();
}
// what the app is compiled from (kern/'s folders too), but for the tests and the recorder, which a player's has not
export function sum() {
  const H = createHash('sha256'); for (const d of DIRS) for (const f of readdirSync(ROOT + d, { recursive: /^(kern|gfx\/materials)$/.test(d) }).filter((x) => /\.(h|cpp|inl|inc|mat|fs|vs|glsl)$/.test(x) && !/(_test\.cpp|^rec\.h|^thumbs\.h)$/.test(x)).sort()) H.update(`${d}/${f}\n`).update(readFileSync(`${ROOT}${d}/${f}`));
  for (const f of carried()) H.update(`${f}\n`).update(readFileSync(ROOT + f));
  return H.digest('hex').slice(0, 16);
}
export const given = (txt = readFileSync(ROOT + TXT, 'utf8'), s = readFileSync(ROOT + SUM, 'utf8')) => { const [n, of] = s.trim().split(' '); return { core: +txt, n: +n, of }; };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const main = (f) => { try { return execFileSync('git', ['show', 'origin/main:' + f], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return ''; } }, live = +main(TXT), of = main(SUM).trim().split(' ')[1], now = sum();
  if (!live) throw new Error('no origin/main here to count from: git fetch origin main'); const n = now === of ? live : live + 1; writeFileSync(ROOT + TXT, n + '\n'); writeFileSync(ROOT + SUM, `${n} ${now}\n`); console.log(`core ${n} (main's: ${live}), of ${now}`);
}
