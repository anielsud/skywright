// Node suite: that every committed module (vendor/kern) is today's source's (kern/build.sh).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const nodeSuite = { files: ['tools/native/core.mjs', 'tools/native/app/*', 'gfx/core/*', 'gfx/materials/*', ...readdirSync(REPO + 'kern').map((f) => 'kern/' + f), 'vendor/kern/*', 'src/*.js', 'src/*/*.js', 'src/*/*/*.js', 'tools/test/kern.js'], headless: true };
export function cases() { return [{ id: 'kernels', cost: 2 }]; }

export async function runCase() {
  const out = [], t = (name, ok, why = '') => out.push({ name, ok, why });
  for (const f of readdirSync(REPO + 'kern').filter((x) => x.endsWith('.cpp') && !/^\/\/ in: /m.test(readFileSync(REPO + 'kern/' + x, 'utf8')))) { /* (the rest are part of one: kern/build.cpp) */
    const m = f.replace('.cpp', ''), H = createHash('sha256'), seen = new Set();
    const add = (g) => { if (seen.has(g)) return; seen.add(g); const b = readFileSync(REPO + 'kern/' + g); for (const [, h] of b.toString().matchAll(/^#include "(.*)"/gm)) add(h); H.update(b); }; add(f); // (kern/build.sh SRC: every header it includes, each once, before what includes it)
    const src = H.digest('hex').slice(0, 16), { SRC, FAST } = await import(REPO + `vendor/kern/${m}.js`);
    t(`vendor/kern/${m}.js is built for release`, !FAST, FAST ? `built ${FAST}, for working only: kern/build.sh --changed` : 'yes');
    t(`vendor/kern/${m}.js is today's kern/${f}`, src === SRC, src === SRC ? src : `STALE (built from ${SRC}, the source is ${src}): kern/build.sh`);
  }
  { const { sum, given } = await import('../native/core.mjs'), g = given(), of = sum(); t('the number of the C++ a set of files needs is this C++’s', g.core === g.n && g.of === of, `core.txt says ${g.core}; core.sum: ${g.n} for ${g.of}, the sources are ${of}: git fetch origin main; node tools/native/core.mjs`); } // (an app would take files its C++ can't read: tools/native/core.mjs)
  { const { calls, wrong } = await counted(); t('every call from the page gives a function as many arguments as it takes', !wrong.length && calls > 1000, wrong.join('; ') || `${calls} calls`); }
  return out;
}

// a module's function called from JavaScript with one argument too many or too few says nothing: the rest move up a place, or come as 0 (2026-12: a flight's loading screen went while the shaders were still
// being made ready). So each E.name(...) in src/ is counted against the functions of that name. (a list spread into a call isn't counted)
const OTHERS = new Set(['at']); // (an array called E)
async function counted() {
  const takes = new Map(), wrong = [], files = []; let calls = 0;
  for (const f of readdirSync(REPO + 'vendor/kern').filter((x) => x.endsWith('.js'))) {
    const m = new WebAssembly.Module(Buffer.from((await import(REPO + 'vendor/kern/' + f)).WASM, 'base64')), imports = {};
    for (const i of WebAssembly.Module.imports(m)) (imports[i.module] ||= {})[i.name] = i.kind === 'function' ? () => 0 : i.kind === 'memory' ? new WebAssembly.Memory({ initial: 2000, maximum: 65536 }) : i.kind === 'table' ? new WebAssembly.Table({ initial: 4000, element: 'anyfunc' }) : new WebAssembly.Global({ value: 'i32', mutable: !/base/.test(i.name) }, 0);
    for (const [k, v] of Object.entries(new WebAssembly.Instance(m, imports).exports)) if (typeof v === 'function') { if (!takes.has(k)) takes.set(k, new Set()); takes.get(k).add(v.length); }
  }
  const walk = (d) => { for (const n of readdirSync(d)) { const p = d + '/' + n; if (statSync(p).isDirectory()) walk(p); else if (n.endsWith('.js')) files.push(p); } }; walk(REPO + 'src');
  for (const f of files) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/\bE\.([A-Za-z_]\w*)\(/g)) {
      const want = takes.get(m[1]); if (!want || OTHERS.has(m[1])) continue; let deep = 0, commas = 0, any = false, quote = null, spread = false;
      for (let i = m.index + m[0].length; i < s.length; i++) {
        const c = s[i]; if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; } if (c === '/' && s[i + 1] === '*') { i = s.indexOf('*/', i) + 1; continue; } if (c === "'" || c === '"' || c === '`') { quote = c; any = true; continue; }
        if (!deep && s.startsWith('...', i)) spread = true; if ('([{'.includes(c)) deep++; else if (')]}'.includes(c)) { if (!deep) break; deep--; } else if (c === ',' && !deep) { commas++; continue; } if (c.trim()) any = true;
      }
      const gets = any ? commas + 1 : 0; calls++; if (!spread && !want.has(gets)) wrong.push(`${f.slice(REPO.length)}:${s.slice(0, m.index).split('\n').length}: ${m[1]} gets ${gets}, takes ${[...want].join(' or ')}`);
    }
  }
  return { calls, wrong };
}
