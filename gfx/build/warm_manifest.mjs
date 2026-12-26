#!/usr/bin/env node
/* The warm-up manifest (#642 D1, src/gfx/LAYERS.md "Warm-up"): every render-core layer's declared outputs, read as static
   data, checked against the baked outputs, written as one file the game hands to the core at the loading screen.

     node gfx/build/warm_manifest.mjs           write assets/gfx/materials/warm.json
     node gfx/build/warm_manifest.mjs --check   exit 1 if it is not what the declarations make today (the Node tier,
                                                tools/test/warmmanifest.js, runs the same)

   A layer module declares, next to its registerLayer calls, one constant of pure data (no names, no calls: it is read
   from the source text, never by running the module):

     export const OUTPUTS = {
       'world.sky': ['sky_lut', 'sky_low'],                                  (an output: drawn unskinned)
       'F.ac.crew': [{ output: 'crew_low', variants: ['plain', 'skinned'] }], (skinned drawables too)
       'world.layout.group': [{ output: 'road_low', maps: ['nyc'] }],        (only on these maps; tiers: [...] likewise)
       'world.water': [{ output: 'water_low_reef', needs: ['reef'] }],       (only when these facts of the flight hold:
                                                                             src/gfx/layers.js warmFacts, '!x' for not x)
       'world.terrain': [{ output: 'terrain_low', warm: false }],            (obtained but never warmed: a diagnostic's only)
     };

   Variants are what makes a distinct GL program for one material in the core (gfx/core/warm.inl): 'plain' and
   'skinned'. 'skinned' is refused for an output whose source filters the skinning variant out (variantFilter): such a
   draw would be a Filament abort. Outputs come from gfx/materials/materials.json; a declared output that is not baked,
   and a baked output no layer declares (dead: bake time, download and memory for nothing), are listed. */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { numbersText } from './numbers.mjs';
import { tablesText } from './tables.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const LAYER_DIR = 'src/gfx/layers/', OUT_FILE = 'assets/gfx/materials/warm.json';
const VARIANTS = ['plain', 'skinned'];

/* the object literal after `export const OUTPUTS =` in a source text (strings and comments skipped), or null */
export function outputsLiteral(text) {
  const m = /export const OUTPUTS\s*=\s*\{/.exec(text); if (!m) return null;
  let i = m.index + m[0].length - 1, depth = 0;
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2) + 1; continue; }
    if (c === '/' && text[i + 1] === '/') { i = text.indexOf('\n', i); continue; }
    if (c === "'" || c === '"' || c === '`') { const q = c; for (i++; i < text.length && text[i] !== q; i++) if (text[i] === '\\') i++; continue; }
    if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') { if (--depth === 0) return text.slice(m.index + m[0].length - 1, i + 1); }
  }
  throw new Error('OUTPUTS: no closing brace');
}

/* every output's facts from materials.json and its source: { name: { source, skinning, candidate } } */
export function bakedOutputs() {
  const cfg = JSON.parse(readFileSync(REPO + 'gfx/materials/materials.json', 'utf8')), out = {};
  /* (#642 Medium 2: an output with shadowTwin also bakes <name>_sh, its shadow twin: gfx/build/materials.py outputs()) */
  const all = {}; for (const [name, o] of Object.entries(cfg.outputs)) { all[name] = o; if (o.shadowTwin) all[name + '_sh'] = { ...o, shadowOf: name }; if (o.hdrTwin) all[name + '_hdr'] = { ...o, hdrOf: name }; } /* (#642 Medium 3: hdrTwin, <name>_hdr) */
  for (const [name, o] of Object.entries(all)) {
    const src = readFileSync(REPO + 'gfx/materials/' + o.source, 'utf8').replace(/\/\/[^\n]*/g, '');
    const vf = /variantFilter\s*:\s*\[([^\]]*)\]/.exec(src);
    out[name] = { source: o.source, skinning: !(vf && /\bskinning\b/.test(vf[1])), candidate: !!o.candidate, shadowOf: o.shadowOf || null, hdrOf: o.hdrOf || null };
  }
  return out;
}

/* the declarations, the manifest, and what is wrong or wasted: { manifest, problems: [..], dead: [..], undeclared: [..] } */
export function buildManifest() {
  const baked = bakedOutputs(), layers = {}, problems = [], files = readdirSync(REPO + LAYER_DIR).filter((f) => f.endsWith('.js')).sort(), undeclared = [];
  for (const f of files) {
    const text = readFileSync(REPO + LAYER_DIR + f, 'utf8'), lit = outputsLiteral(text);
    if (!lit) { if (/ctx\.material\(|vehSetup\(ctx\)|vehicleMats\(ctx|crewMats\(ctx\)/.test(text)) undeclared.push(f); continue; } /* (a module that obtains outputs, itself or through vehicle.js's setup) */
    let decl; try { decl = Function(`"use strict"; return (${lit});`)(); } catch (e) { problems.push(`${f}: OUTPUTS is not plain data: ${e.message}`); continue; }
    for (const [id, list] of Object.entries(decl)) {
      if (layers[id]) { problems.push(`${f}: layer ${id} declared twice (also in ${layers[id].file})`); continue; }
      const outs = [];
      for (const e of list) {
        const o = typeof e === 'string' ? { output: e } : { ...e };
        o.variants = o.variants || ['plain'];
        if (!baked[o.output]) problems.push(`${f}: ${id} declares ${o.output}, which materials.json does not bake`);
        for (const v of o.variants) if (!VARIANTS.includes(v)) problems.push(`${f}: ${id} ${o.output}: variant ${v} (${VARIANTS.join(', ')})`);
        if (o.needs !== undefined && !(Array.isArray(o.needs) && o.needs.every((n) => typeof n === 'string' && /^!?[\w:.-]+$/.test(n)))) problems.push(`${f}: ${id} ${o.output}: needs is a list of fact names ('city', '!rock', 'veh:vehicle_low')`);
        for (const k of ['maps', 'tiers']) if (o[k] !== undefined && !(Array.isArray(o[k]) && o[k].every((n) => typeof n === 'string'))) problems.push(`${f}: ${id} ${o.output}: ${k} is a list of names`);
        if (o.variants.includes('skinned') && baked[o.output] && !baked[o.output].skinning) problems.push(`${f}: ${id} ${o.output}: skinned, but ${baked[o.output].source} filters the skinning variant out`);
        outs.push(o);
      }
      layers[id] = { file: LAYER_DIR + f, outputs: outs };
    }
  }
  const used = new Set(Object.values(layers).flatMap((L) => L.outputs.map((o) => o.output)));
  /* (#642 Medium: an output's shadow twin, materials.json shadowOf: drawn in its place above Low with shadows on, src/gfx/layers.js twin(); used where it is) */
  const shadow = {}; for (const [n, b] of Object.entries(baked)) if (b.shadowOf) { if (!baked[b.shadowOf]) problems.push(`${n}: shadowOf ${b.shadowOf}, which materials.json does not bake`); shadow[b.shadowOf] = n; if (used.has(b.shadowOf)) used.add(n); }
  /* (#642 Medium 3: an output's glow twin, materials.json hdrTwin: drawn in its place where the tier's post-processing has bloom, src/gfx/layers.js twin()) */
  const hdr = {}; for (const [n, b] of Object.entries(baked)) if (b.hdrOf) { if (!baked[b.hdrOf]) problems.push(`${n}: hdrOf ${b.hdrOf}, which materials.json does not bake`); hdr[b.hdrOf] = n; if (used.has(b.hdrOf)) used.add(n); }
  const dead = Object.keys(baked).filter((n) => !used.has(n) && !baked[n].candidate), candidates = Object.keys(baked).filter((n) => baked[n].candidate && !used.has(n));
  const programs = Object.values(layers).flatMap((L) => L.outputs.filter((o) => o.warm !== false).flatMap((o) => o.variants.map((v) => o.output + ':' + v)));
  const manifest = { _doc: 'Generated by gfx/build/warm_manifest.mjs from each layer module\'s OUTPUTS (src/gfx/LAYERS.md "Warm-up"): do not edit.', programs: new Set(programs).size, layers, shadow, hdr };
  return { manifest, problems, dead, candidates, undeclared };
}

export const manifestText = (m) => JSON.stringify(m, null, 1) + '\n';

if (import.meta.url === `file://${process.argv[1]}`) {
  const { manifest, problems, dead, candidates, undeclared } = buildManifest(), text = manifestText(manifest);
  for (const p of problems) console.error('problem: ' + p);
  console.log(`${Object.keys(manifest.layers).length} layers declare ${manifest.programs} programs (output x variant)`);
  if (undeclared.length) console.log(`layer modules with no OUTPUTS (the compatibility path): ${undeclared.join(', ')}`);
  console.log(`baked outputs no layer declares (dead): ${dead.length ? dead.join(' ') : 'none'}`);
  if (candidates.length) console.log(`bench candidates (materials.json "candidate", not drawn by the game): ${candidates.length}`);
  const files = { [OUT_FILE]: text, ...numbersText(), ...tablesText(manifest) };
  if (process.argv.includes('--check')) {
    for (const [f, t] of Object.entries(files)) { let now = ''; try { now = readFileSync(REPO + f, 'utf8'); } catch { /* none */ }
      if (now !== t) { console.error(`${f} is stale: run node gfx/build/warm_manifest.mjs`); process.exit(1); } }
    process.exit(problems.length ? 1 : 0);
  }
  if (problems.length) process.exit(1);
  for (const [f, t] of Object.entries(files)) { writeFileSync(REPO + f, t); console.log('wrote ' + f); }
}
