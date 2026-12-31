/* The materials and their parameters by number: kern/mats.h for the C++ that writes the renderer's records (kern/pen.h), src/gfx/matNames.js
   for the page, which fetches the files and gives each material's parameters these numbers as it makes it (gfx.js createMaterial). From
   gfx/materials/materials.json and the sources' own parameter lists, so a name that isn't a material's fails to compile. A source's outputs
   share its numbers. Written by gfx/build/warm_manifest.mjs, and checked with it. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const REPO = fileURLToPath(new URL('../../', import.meta.url)), SRC = REPO + 'gfx/materials/';
export const MATS_H = 'kern/mats.h', MATS_JS = 'src/gfx/matNames.js';

export function numbers() {
  const cfg = JSON.parse(readFileSync(SRC + 'materials.json', 'utf8')), of = {}, own = {}, outs = Object.keys(cfg.outputs), text = {};
  for (const name of outs) {
    const o = cfg.outputs[name], T = { ...o.templates }; text[o.source] ||= readFileSync(SRC + o.source, 'utf8');
    let s = text[o.source]; const from = s.search(/^\s*parameters\s*:\s*\[/m); s = from < 0 ? '' : s.slice(from); let depth = 0, end = s.indexOf('['); for (let i = end; i < s.length; i++) { if (s[i] === '[') depth++; else if (s[i] === ']' && !--depth) { end = i; break; } } s = s.slice(0, end); /* (a list's own [n]: counted) */
    for (let k = 0; k < 4 && /\$\{/.test(s); k++) s = s.replace(/\$\{(\w+)\}/g, (_, t) => T[t] ?? readFileSync(SRC + cfg.templates[t], 'utf8'));
    const src = o.source.replace(/\.mat$/, ''), L = (of[src] ||= []); own[name] = { src, names: [] };
    for (const [, p] of s.replace(/\/\/[^\n]*/g, '').matchAll(/\bname\s*:\s*(\w+)/g)) { if (p === 'gGlobals' || p === 'gShade') continue; if (!L.includes(p)) L.push(p); own[name].names.push(p); }
  }
  return { outs, of, own };
}
export function numbersText() {
  const { outs, of, own } = numbers(), S = Object.keys(of);
  const h = `// Made by gfx/build/warm_manifest.mjs from gfx/materials: don't edit. mat: a material by number; par: a source's parameters by number, as
// the page binds them (src/gfx/matNames.js).
#pragma once
namespace mat { enum : int { none, ${outs.join(', ')}, COUNT }; }
namespace par {
${S.filter((s) => of[s].length).map((s) => `namespace ${s} { static constexpr int ${of[s].map((n, k) => `${n} = ${k}`).join(', ')}; }`).join('\n')}
}
`;
  const js = `// Made by gfx/build/warm_manifest.mjs from gfx/materials: don't edit. The materials by number and each one's parameters by theirs, as the
// C++ has them (kern/mats.h).
export const MATS = ['none', ${outs.map((n) => `'${n}'`).join(', ')}];
const P = {
${S.map((s) => `  ${s}: [${of[s].map((p) => `'${p}'`).join(', ')}],`).join('\n')}
};
const OF = { ${outs.map((n) => (own[n].names.length === of[own[n].src].length ? `${n}: '${own[n].src}'` : `${n}: ['${own[n].src}', '${own[n].names.join(' ')}']`)).join(', ')} };
// an output's parameters: [name, number] each (its shadow and glow twins': the same)
export function paramsOf(output) { const o = OF[output] || OF[output.replace(/_(sh|hdr)$/, '')]; if (!o) return []; const L = P[typeof o === 'string' ? o : o[0]], own = typeof o === 'string' ? null : o[1].split(' '); return L.map((n, k) => [n, k]).filter(([n]) => !own || own.includes(n)); }
export const matNo = (output) => { const k = MATS.indexOf(output); if (k < 1) throw new Error('no material ' + output); return k; };
`;
  return { [MATS_H]: h, [MATS_JS]: js };
}
