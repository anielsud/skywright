// What the running game loads: every script reachable from the page and its Workers by following import, export-from, import('…') and new URL('…js', …), and the files only the bake tools and
// the tests may have, which must not be among them. `node tools/test/pagefiles.js` lists what is reached, with sizes and who imports each. (Suite `pagefiles` of tools/test/node/run.mjs.)
import { readFileSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { posix } from 'node:path';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
// the page's scripts, the Workers it starts (all found by the walk too: named so that one started another way is still looked at), and the drawing core's module (loaded by a name made at run time)
export const ENTRIES = ['src/main.js', 'src/streamWorker.js', 'src/photoWorker.js', 'src/packWorker.js', 'sw.js', 'vendor/gfx/skygfx.js'];
// only the bake tools and the tests may import these
export const BAKE_ONLY = JSON.parse(readFileSync(ROOT + 'tools/bake-only.json', 'utf8')); // (tools/manifest.py leaves them out of the page's list too)
// src/layout/shared.js's copies, and the files they are copied from
const COPIES = { physAt: 'mesh', physIndex: 'mesh', latticeOf: 'mesh', EDGE_STEP: 'mesh', groundGrid: 'rules', setbacksHeader: 'setbacks', hashBytes: 'setbacks', SEG_N: 'walls', TARMAC_LIFT: '../junctions' };
// import() of a name made at run time: each is allowed here with what it loads named in ENTRIES
const MADE_NAMES = { 'src/gfx/gfx.js': 'vendor/gfx/skygfx.js' };

// the source with its comments gone, and each string's text kept apart so that code inside a string or a comment counts for nothing: [code with "n for string n, strings]
function lex(s) {
  let out = '', i = 0; const str = [], n = s.length, keep = (t) => { out += ` "${str.length}" `; str.push(t); };
  const regexHere = () => /(?:^|[(,=:[!&|?{};+\-*%<>~^}]|\b(?:return|typeof|case|in|of|do|else|void|delete|throw|new|yield|await))\s*$/.test(out.slice(-12));
  const template = () => { let t = ''; for (i++; i < n && s[i] !== '`'; i++) { if (s[i] === '\\') { t += s[i] + s[i + 1]; i++; } else if (s[i] === '$' && s[i + 1] === '{') { i += 2; code('}'); } else t += s[i]; } out += ' `` '; };
  function code(until) {
    for (let depth = 0; i < n; i++) {
      const c = s[i], d = s[i + 1];
      if (c === '/' && d === '/') { while (i < n && s[i] !== '\n') i++; out += '\n'; }
      else if (c === '/' && d === '*') { const e = s.indexOf('*/', i + 2); i = e < 0 ? n : e + 1; out += ' '; }
      else if (c === "'" || c === '"') { let t = ''; for (i++; i < n && s[i] !== c && s[i] !== '\n'; i++) { if (s[i] === '\\') t += s[i++]; t += s[i]; } keep(t); }
      else if (c === '`') template();
      else if (c === '/' && regexHere()) { let set = false; for (i++; i < n && s[i] !== '\n' && (set || s[i] !== '/'); i++) { if (s[i] === '\\') i++; else if (s[i] === '[') set = true; else if (s[i] === ']') set = false; } out += ' 0 '; }
      else { if (c === '{') depth++; else if (c === '}') { if (until && !depth) return; depth--; } out += c; }
    }
  }
  code(null); return [out, str];
}

// what one script loads: paths from the repository's top
export function loadsOf(file) {
  const [code, str] = lex(readFileSync(ROOT + file, 'utf8')), out = new Set();
  const add = (k, bare) => { const t = str[+k]; if (t === 'three') out.add('vendor/three.module.min.js'); else if (t.startsWith('.') || (bare && /\.js$/.test(t) && !/^\w+:/.test(t))) { const p = posix.normalize(posix.join(posix.dirname(file), t)); if (/\.m?js$/.test(p) && existsSync(ROOT + p)) out.add(p); else if (/\.m?js$/.test(p)) throw new Error(`${file} loads ${t}: no such file`); } };
  for (const m of code.matchAll(/(?<![\w$.])(?:import|export)(?![\w$])\s*(?:[\w$*{},\s]*?(?<![\w$])from(?![\w$])\s*)?"(\d+)"/g)) add(m[1]);
  for (const m of code.matchAll(/(?<![\w$.])import\s*\(\s*(?:"(\d+)"\s*\))?/g)) if (m[1] != null) add(m[1]); else if (!MADE_NAMES[file]) throw new Error(`${file}: import() of a name made at run time; say in tools/test/pagefiles.js what it loads`);
  for (const m of code.matchAll(/\bimport\s*\(\s*[^()"]*\?\s*"(\d+)"\s*:\s*"(\d+)"\s*\)/g)) add(m[1]), add(m[2]);
  for (const m of code.matchAll(/(?:\bnew\s+URL|\bimportScripts|\bnew\s+(?:Shared)?Worker)\s*\(\s*"(\d+)"/g)) add(m[1], true);
  return [...out];
}

// every script reached: file -> the one that first led to it (null: an entry)
export function reach(entries = ENTRIES, but = []) {
  const from = new Map(entries.map((e) => [e, null])), q = [...entries];
  for (let i = 0; i < q.length; i++) for (const t of loadsOf(q[i])) if (!from.has(t) && !but.includes(t)) { from.set(t, q[i]); q.push(t); }
  return from;
}
// what the page loads where the game is an app of its own (src/linkApp.js): all but what holds the game in a browser. Nothing of the game may be among it: no compiled module, no three, no render core
const HERE = ['src/gameHere.js', 'src/linkWasm.js'], GAMES = /^vendor\/(kern|gfx|three)|^src\/(gfx|layout)\/|K\.js$/;
// each copy in shared.js is its original still (a function's whole text, a value's)
async function copies() {
  const S = await import(ROOT + 'src/layout/shared.js'), said = (v) => (typeof v === 'function' ? String(v) : JSON.stringify(v)), out = [];
  for (const [name, file] of Object.entries(COPIES)) { const was = (await import(`${ROOT}src/layout/${file}.js`))[name]; out.push({ name: `shared.js ${name} is ${posix.normalize('src/layout/' + file + '.js')}'s`, ok: was !== undefined && said(S[name]) === said(was), why: 'change both, or neither' }); }
  // (what physAt and physIndex call or read that neither file exports)
  const text = (f) => readFileSync(ROOT + f, 'utf8'), mine = text('src/layout/shared.js'), mesh = text('src/layout/mesh.js'), tri = (t) => t.match(/\nfunction physTri\([^]*?\n\}\n/)?.[0];
  out.push({ name: 'shared.js physTri is src/layout/mesh.js\'s', ok: !!tri(mine) && tri(mine) === tri(mesh), why: 'change both, or neither' });
  for (const k of ['CELL', 'LAT_PAD']) { const [a, b] = [mine, mesh].map((t) => t.match(new RegExp(`\\b${k} = (\\d+)`))?.[1]); out.push({ name: `shared.js ${k} is src/layout/mesh.js's`, ok: !!a && a === b, why: `${a} and ${b}` }); }
  return out;
}
const chain = (from, f) => { const c = [f]; while (from.get(c[0])) c.unshift(from.get(c[0])); return c.join(' -> '); };
const size = (f) => statSync(ROOT + f).size, total = (fs) => `${fs.length} files, ${(fs.reduce((a, f) => a + size(f), 0) / 1024).toFixed(0)} KB`;

export const nodeSuite = { files: ['src/main.js', 'src/gameHere.js', 'src/linkApp.js', 'src/page/lists.js', 'tools/page/lists.mjs', 'src/streamWorker.js', 'src/layout/shared.js'], headless: true };
export function cases() { return [{ id: 'bake-only files', cost: 1 }]; }
export async function runCase() {
  const from = reach(), checks = BAKE_ONLY.map((f) => ({ name: `the game does not load ${f}`, ok: existsSync(ROOT + f) && !from.has(f), why: existsSync(ROOT + f) ? from.has(f) && chain(from, f) : 'no such file: the list is out of date' }));
  checks.push({ name: `the walk finds the game (${total([...from.keys()])})`, ok: ['src/world.js', 'src/layout/runtime.js', 'src/layout/layoutK.js', 'src/viewer.js', 'vendor/kern/game.js'].every((f) => from.has(f)), why: `${from.size} files` });
  const page = reach(['src/main.js'], HERE), games = [...page.keys()].filter((f) => GAMES.test(f)); checks.push({ name: `the page alone loads nothing of the game (${total([...page.keys()])})`, ok: !games.length && HERE.every((f) => from.has(f)), why: games.map((f) => chain(page, f)).join('; ') });
  const { upToDate } = await import('../page/lists.mjs'); checks.push({ name: "src/page/lists.js is the game's lists", ok: await upToDate(), why: 'node --import ./tools/test/node/setup.mjs tools/page/lists.mjs' });
  return [...checks, ...await copies()];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const from = reach(), all = [...from.keys()].sort((a, b) => size(b) - size(a)), ask = process.argv.slice(2);
  const by = new Map(all.map((f) => [f, []])); for (const f of all) for (const t of loadsOf(f)) by.get(t)?.push(f);
  for (const f of ask.length ? ask : all) console.log(by.has(f) ? `${(size(f) / 1024).toFixed(1).padStart(8)} KB  ${f}  <- ${by.get(f).join(' ') || '(entry)'}` : `         -- ${f}: not reached`);
  console.log(total(all), '; src/ alone:', total(all.filter((f) => f.startsWith('src/'))));
}
