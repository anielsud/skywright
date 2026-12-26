/* What the C++ that sets layers up (kern/stage.h) knows without a page: the materials by name with their parameters' names, which layer draws which of them, on what
   maps, at what quality, needing what of the flight (each layer's OUTPUTS), the shadow and glow twins: kern/outputs.h. And the tables of what each quality has
   (src/gfx/quality.js, read as it is, which stays the one place they are written): kern/quality.h. Written by gfx/build/warm_manifest.mjs, and checked with it. */
import * as Q from '../../src/gfx/quality.js';
import { numbers } from './numbers.mjs';
export const OUTPUTS_H = 'kern/outputs.h', QUALITY_H = 'kern/quality.h';
const TIERS = ['low', 'medium', 'high', 'ultra'], word = (s) => s.replace(/\W/g, '_'), bits = (L, all, what) => (L ? L.reduce((b, x) => { const k = all.indexOf(x); if (k < 0) throw new Error(`${what}: no ${x}`); return b | (1 << k); }, 0) : 255);
const f = (x) => { const s = String(+x || 0); return /[.e]/.test(s) ? s : s + '.0'; }, S = (s) => `"${s}"`;

export function tablesText(manifest) {
  const { outs, of, own } = numbers(), ids = Object.keys(manifest.layers).sort(), srcs = Object.keys(of), maps = [...new Set(ids.flatMap((i) => manifest.layers[i].outputs.flatMap((o) => o.maps || [])))].sort(), facts = [...new Set(ids.flatMap((i) => manifest.layers[i].outputs.flatMap((o) => (o.needs || []).map((n) => n.replace(/^!/, '')))))].sort();
  if (maps.length > 8) throw new Error('more than 8 maps in OUTPUTS: kern/outputs.h Out.maps is a byte'); const rows = [], from = [0], NEAR = 4, OWN = 2, COLD = 1;
  for (const id of ids) {
    for (const o of manifest.layers[id].outputs) {
      const needs = o.needs || []; if (needs.length > 2) throw new Error(`${id} ${o.output}: more than 2 needs`); const twin = /^(.*)_(sh|hdr)$/.exec(o.output), base = twin && !outs.includes(o.output) ? twin[1] : o.output, no = outs.indexOf(base) + 1; if (!no) throw new Error(`${id}: ${o.output} has no number`);
      const n = needs.map((q) => (q[0] === '!' ? -1 : 1) * (facts.indexOf(q.replace(/^!/, '')) + 1)); rows.push(`{${no}, ${base === o.output ? 0 : twin[2] === 'sh' ? 1 : 2}, ${(o.variants || ['plain']).reduce((b, v) => b | { plain: 1, skinned: 2 }[v], 0)}, ${bits(o.tiers, TIERS, id)}, ${bits(o.maps, maps, id)}, ${(o.warm === false ? COLD : 0) | (o.twin === false ? OWN : 0) | (id === 'world.flora.group' && o.output.startsWith('veg_low') ? NEAR : 0)}, {${n[0] || 0}, ${n[1] || 0}}}`);
    } from.push(rows.length);
  }
  const wrap = (L, k) => { const o = []; for (let i = 0; i < L.length; i += k) o.push('  ' + L.slice(i, i + k).join(', ')); return o.join(',\n'); };
  const all = srcs.map((s) => of[s]), mask = (n) => { let b = 0n; for (const p of own[n].names) b |= 1n << BigInt(of[own[n].src].indexOf(p)); return `0x${b.toString(16)}ull`; }; for (const L of all) if (L.length > 64) throw new Error('a material with more than 64 parameters: kern/outputs.h MAT_HAS is 64 bits');
  const at = []; let k = 0; for (const L of all) { at.push(k); k += L.length; } at.push(k);
  const h = `// Made by gfx/build/warm_manifest.mjs from gfx/materials and the OUTPUTS of src/gfx/layers: don't edit. Which layer draws which material, when (kern/stage.h reads it), and the names.
#pragma once
#include "mats.h"
namespace lays { enum : int { none, ${ids.map(word).join(', ')}, COUNT }; }
namespace fact { enum : int { none, ${facts.map(word).join(', ')}, COUNT }; }
namespace outputs {
static const char* const LAYER[] = {"",
${wrap(ids.map(S), 10)}};
static const char* const FACT[] = {"",
${wrap(facts.map(S), 14)}};
static const char* const MAPS[] = {${[...maps.map(S), '0'].join(', ')}};
static const char* const NAME[] = {"",
${wrap(outs.map(S), 10)}};
// which twins a material has: 1 its shadow's, 2 its glow's
static const unsigned char TWINS[] = {0,
${wrap(outs.map((n) => String((manifest.shadow[n] ? 1 : 0) | (manifest.hdr[n] ? 2 : 0))), 60)}};
// its parameters: which source's list, which of them it has; a source's names, from PAR_AT on
static const unsigned char SOURCE[] = {0,
${wrap(outs.map((n) => String(srcs.indexOf(own[n].src))), 50)}};
static const unsigned long long HAS[] = {0,
${wrap(outs.map(mask), 16)}};
static const short PAR_AT[] = {
${wrap(at.map(String), 40)}};
static const char* const PAR[] = {
${wrap(all.flat().map(S), 14)}};
// variants: 1 plain, 2 skinned; tiers, maps: a bit each; need: a fact by number, or not it (-), 0 none
enum { COLD = 1, OWN = 2, NEAR = 4 }; // (never warmed; drawn as itself, no twin; its near ones cast)
struct Out { short mat; unsigned char twin, variants, tiers, maps, how; short need[2]; };
static const Out OUT[] = {
${wrap(rows, 6)}};
static const short FROM[] = {0, // (a layer's: from FROM[layer] to FROM[layer + 1])
${wrap(from.map(String), 40)}};
}
`;
  if (srcs.length > 255) throw new Error('more than 255 sources: kern/outputs.h SOURCE is a byte');
  const sh = (c) => (c ? `{1, ${c.mapSize}, ${c.cascades}, ${[c.far, c.nearHint, c.farHint, c.constantBias, c.normalBias].map(f).join(', ')}, {${(c.splits || [0, 0, 0]).map(f).join(', ')}}, ${f(c.fillKeep)}}` : '{}'), po = (c) => (c ? `{1, ${c.bloom ? 1 : 0}, ${c.bloom?.threshold ? 1 : 0}, ${c.bloom?.add ? 1 : 0}, ${c.bloom?.levels || 0}, ${c.vignette ? 1 : 0}, ${f(c.vignette?.midPoint)}, ${f(c.vignette?.roundness ?? 0.5)}, ${f(c.vignette?.feather ?? 0.5)}}` : '{}');
  const casts = ids.map((i) => String(TIERS.reduce((b, t, n) => b | (Q.CASTERS_BY_TIER[t].includes(i) ? 1 << n : 0), 0)));
  const q = `// Made by gfx/build/warm_manifest.mjs from src/gfx/quality.js, where each of these is explained: don't edit. What each quality has: low, medium, high, ultra.
#pragma once
#include "outputs.h"
namespace quality {
enum { LOW, MEDIUM, HIGH, ULTRA, TIERS };
static const char* const NAME[] = {${TIERS.map(S).join(', ')}};
struct Shadows { int on, mapSize, cascades; double far, nearHint, farHint, constantBias, normalBias, splits[3], fillKeep; };
static const Shadows SHADOWS[TIERS] = {${TIERS.map((t) => sh(Q.SHADOWS[t])).join(',\n  ')}};
struct Post { int on, bloom, threshold, add, levels, vignette; double midPoint, roundness, feather; };
static const Post POST[TIERS] = {${TIERS.map((t) => po(Q.POST[t])).join(',\n  ')}};
enum { AO = 1, SHAFTS = 2, SHOCK = 4, SHIMMER = 8 };
static const int SCREEN[TIERS] = {${TIERS.map((t) => { const c = Q.SCREEN[t] || {}; return (c.ao ? 1 : 0) | (c.shafts ? 2 : 0) | (c.shock ? 4 : 0) | (c.shimmer ? 8 : 0); }).join(', ')}};
struct Looks { int on; double env, glass; };
static const Looks LOOKS[TIERS] = {${TIERS.map((t) => { const c = Q.LOOKS[t]; return c ? `{1, ${f(c.env)}, ${f(c.glass)}}` : '{}'; }).join(', ')}};
struct Grounds { double pave, hemi, env; };
static const Grounds GROUNDS[TIERS] = {${TIERS.map((t) => { const c = { pave: 0, hemi: 1, env: 1, ...Q.GROUNDS[t] }; return `{${f(c.pave)}, ${f(c.hemi)}, ${f(c.env)}}`; }).join(', ')}};
static constexpr double NIGHT_SUN = ${f(Q.NIGHT_SUN)}, BLOOM_K = ${f(Q.BLOOM_K)}, HDR_GAIN = ${f(Q.HDR_GAIN)}, PTS_FXAA = ${f(Q.PTS.fxaa)}, LOOK_K = ${f(Q.LOOK.k)}, LOOK_SHEEN = ${f(Q.LOOK.sheen)};
static const unsigned char CASTS[] = {0, // (by layer, a bit a quality: all of it throws a shadow)
${wrap(casts, 60)}};
}
`;
  return { [OUTPUTS_H]: h, [QUALITY_H]: q };
}
