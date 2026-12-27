// The app's C++ and the site's files go together: app/core.txt is the number of the C++ a set of the site's files needs (manifest.py), and an app takes no set that needs a newer one than its own.
// So it goes up by one in whatever changes the C++ or the materials against what is live; app/core.sum keeps which number was given to which sources.
//   node tools/native/core.mjs    seen to: the number one over main's if the sources aren't main's, and the sum written. (suite kern: whether that was done)
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../../', import.meta.url)), TXT = 'tools/native/app/core.txt', SUM = 'tools/native/app/core.sum', DIRS = ['kern', 'gfx/core', 'gfx/materials', 'gfx/photo', 'tools/native/app'];
// what the app is compiled from (kern/'s folders too), but for the tests and the recorder, which a player's has not
export function sum() {
  const H = createHash('sha256'); for (const d of DIRS) for (const f of readdirSync(ROOT + d, { recursive: /^(kern|gfx\/materials)$/.test(d) }).filter((x) => /\.(h|cpp|inl|inc|mat|fs|vs|glsl)$/.test(x) && !/(_test\.cpp|^rec\.h|^thumbs\.h)$/.test(x)).sort()) H.update(`${d}/${f}\n`).update(readFileSync(`${ROOT}${d}/${f}`));
  return H.digest('hex').slice(0, 16);
}
export const given = (txt = readFileSync(ROOT + TXT, 'utf8'), s = readFileSync(ROOT + SUM, 'utf8')) => { const [n, of] = s.trim().split(' '); return { core: +txt, n: +n, of }; };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const main = (f) => { try { return execFileSync('git', ['show', 'origin/main:' + f], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return ''; } }, live = +main(TXT), of = main(SUM).trim().split(' ')[1], now = sum();
  if (!live) throw new Error('no origin/main here to count from: git fetch origin main'); const n = now === of ? live : live + 1; writeFileSync(ROOT + TXT, n + '\n'); writeFileSync(ROOT + SUM, `${n} ${now}\n`); console.log(`core ${n} (main's: ${live}), of ${now}`);
}
