// Node suite: the compiled geometry kernels (src/kern.js, kern/mesh.cpp) against their JavaScript twins, bit for bit: over
// New York's own footprints (every tall building, a share of the low ones), every direction a normal can point, and made-up
// meshes at the sizes the city's have. And that every committed module (vendor/kern) is today's source's (kern/build.sh).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { KERN, kernels, obb, obbJS, inscribed, quats8, MeshK } from '../../src/kern.js';
import { inscribedBoxJS, binsOf } from '../../src/occlusion.js';
import { quats } from '../../src/gfx/quats.js';
import { readRec } from '../../src/cityBuild.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const nodeSuite = { files: ['src/kern.js', 'tools/native/core.mjs', 'tools/native/app/*', 'gfx/core/*', 'gfx/materials/*', ...readdirSync(REPO + 'kern').map((f) => 'kern/' + f), 'vendor/kern/mesh.js', 'vendor/kern/build.js', 'src/occlusion.js', 'src/gfx/quats.js', 'src/cityBuild.js', 'src/*.js', 'src/*/*.js', 'src/*/*/*.js', 'tools/test/kern.js'], headless: true };
export function cases() { return [{ id: 'kernels', cost: 2 }]; }

const same = (a, b) => (a === null || b === null ? a === b : typeof a === 'number' ? Object.is(a, b) || (a === 0 && b === 0) : ArrayBuffer.isView(a) || Array.isArray(a) ? a.length === b.length && a.every((x, i) => same(x, b[i])) : Object.keys(a).every((k) => same(a[k], b[k])));
export async function runCase() {
  const out = [], t = (name, ok, why = '') => out.push({ name, ok, why });
  t('the module starts here', !!kernels(), 'WebAssembly with SIMD');
  for (const f of readdirSync(REPO + 'kern').filter((x) => x.endsWith('.cpp') && !/^\/\/ in: /m.test(readFileSync(REPO + 'kern/' + x, 'utf8')))) { /* (the rest are part of one: kern/build.cpp) */
    const m = f.replace('.cpp', ''), H = createHash('sha256'), seen = new Set();
    const add = (g) => { if (seen.has(g)) return; seen.add(g); const b = readFileSync(REPO + 'kern/' + g); for (const [, h] of b.toString().matchAll(/^#include "(.*)"/gm)) add(h); H.update(b); }; add(f); // (kern/build.sh SRC: every header it includes, each once, before what includes it)
    const src = H.digest('hex').slice(0, 16), { SRC } = await import(REPO + `vendor/kern/${m}.js`);
    t(`vendor/kern/${m}.js is today's kern/${f}`, src === SRC, src === SRC ? src : `STALE (built from ${SRC}, the source is ${src}): kern/build.sh`);
  }
  { const { sum, given } = await import('../native/core.mjs'), g = given(), of = sum(); t('the number of the C++ a set of files needs is this C++’s', g.core === g.n && g.of === of, `core.txt says ${g.core}; core.sum: ${g.n} for ${g.of}, the sources are ${of}: git fetch origin main; node tools/native/core.mjs`); } // (an app would take files its C++ can't read: tools/native/core.mjs)
  { const { calls, wrong } = await counted(); t('every call from the page gives a function as many arguments as it takes', !wrong.length && calls > 1000, wrong.join('; ') || `${calls} calls`); }
  // footprints: city.bin's, their boxes and the largest box inside each
  const z = gunzipSync(readFileSync(REPO + 'assets/real/nyc/city.bin.gz')), hl = z.readUInt32LE(4), C = JSON.parse(z.subarray(8, 8 + hl).toString()), ab = z.buffer.slice(z.byteOffset + 8 + hl, z.byteOffset + z.length), U = new Uint16Array(ab), I16 = new Int16Array(ab), R = {};
  let n = 0, found = 0, holed = 0; const bad = [];
  for (const T of C.tiles) { let o = T[2]; for (let r = 0; r < T[3]; r++) {
    readRec(U, I16, o, C.q, T[0] * C.tile, T[1] * C.tile, R); o = R.next; const P = R.P.map((p) => [p[0], p[1]]), holes = (R.holes || []).map((h) => h.map((p) => [p[0], p[1]]));
    n++; if (holes.length) holed++; const a = obb(P), b = obbJS(P); if (!same(a, b)) bad.push('obb ' + R.o); if (!b) continue;
    for (const s of [2, 0.5]) { const c = inscribed(P, holes, b, s, () => 'twin'), d = b.hw - s < 1.5 ? null : inscribedBoxJS(P, holes, b, s); if (c) found++; if (!same(c, d)) bad.push('inscribed ' + R.o); }
  } }
  t('footprints: the box round each and the largest box inside it', n > 30000 && found > 10000 && holed > 100 && !bad.length, bad.length ? `${bad.length} differ: ${bad.slice(0, 5)}` : `${n} footprints (${holed} with holes), ${found} inner boxes`);
  // tangents: normals all round the sphere, zero, the poles
  const N = new Int8Array(3 * 200000); for (let i = 0; i < N.length; i += 3) { const u = (i / N.length) * 2 - 1, a = i * 2.399963, s = Math.sqrt(1 - u * u); N[i] = Math.cos(a) * s * 127; N[i + 1] = u * 127; N[i + 2] = Math.sin(a) * s * 127; } N.fill(0, 30, 36); N.set([0, 0, -127, 0, 0, 127, 0, 0, -127], 36);
  t('tangents of 200,000 normals', same(quats8(N, N.length / 3), quats(N, 0, N.length / 3, new Int8Array(N.length / 3 * 4))));
  // a mesh's boxes, 16 and 32-bit indices (rnd: the same numbers every run)
  let q = 7; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, miss = [];
  for (const [nv, ni, T] of [[60000, 90000, Uint16Array], [90000, 120000, Uint32Array], [3, 3, Uint16Array]]) {
    const P = Int16Array.from({ length: nv * 3 }, () => (rnd() - 0.5) * 65535), I = T.from({ length: ni }, () => rnd() * nv), F = Uint32Array.from({ length: ni }, () => rnd() * nv), nb = 40;
    const Q = new Uint32Array(nb * 4); for (let b = 0; b < nb; b++) for (const e of [0, 2]) { Q[b * 4 + e] = rnd() * ni; Q[b * 4 + e + 1] = b % 7 ? rnd() * Math.min(900, ni - Q[b * 4 + e]) : 0; }
    const run = () => { const K = new MeshK(P, I, F), m = Math.floor(ni / 9) * 3; return { box: K.box(m, m), none: K.box(0, 0), all: K.vbox(0, nv), some: K.vbox(1, nv - 1), bins4: K.bins(m, m, 4, twin), bins8: K.bins(0, ni, 8, twin), boxes: K.boxes(Q), spans: K.spans(Q), far: K.spans(Q, true) }; };
    const twin = (p, i, c, k) => Float64Array.from(binsOf(p, i, c, k)), a = run(); KERN.on = false; let b; try { b = run(); } finally { KERN.on = true; }
    for (const k in a) if (!same(a[k], b[k])) miss.push(`${k} (${nv} vertices)`);
  }
  t('meshes: boxes, columns, buildings\' boxes and vertex runs', !miss.length, miss.join());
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
