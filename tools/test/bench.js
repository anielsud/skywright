// Node suite: the workbench (kern/bench.h, src/bench.js): what a design amounts to (every sentence it can say is said at least
// once), long runs of edits that leave the design whole and can all be undone, where a held part is shown, odd designs.
import * as THREE from 'three';
import { PARTS } from '../../src/parts.js';
import { analyze, partMatrix, cloneDesign, sizeAxes, sizeSliders } from '../../src/design.js';
import { Bench } from './onBench.js';

export const nodeSuite = { files: ['kern/bench.h', 'src/bench.js', 'src/design.js', 'src/*arts.js', 'assets/models/parts.bin.gz', 'tools/models/measure.mjs', 'tools/test/onBench.js', 'tools/test/bench.js'], headless: true };
export function cases(ctx) { return [...ctx.presets.map((d) => ({ id: d.name })), ...[1, 2, 3, 4].map((seed) => ({ id: `thrown together ${seed}`, seed, cost: 2 })), { id: 'every sentence', all: true, cost: 4 }, { id: 'odd designs', odd: true }]; }

export const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const IDS = Object.keys(PARTS), near = (a, b) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));
function apart(a, b, at = '') { // (where two things part, or '')
  if (typeof a === 'number' && typeof b === 'number') return near(a, b) || (Number.isNaN(a) && Number.isNaN(b)) ? '' : `${at} ${a} / ${b}`; if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b ? '' : `${at} ${a} / ${b}`;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const w = apart(a[k], b[k], `${at}.${k}`); if (w) return w; } return '';
}
const plain = (P) => P.map((p) => ({ id: p.id, pos: p.pos, quat: p.quat, mirror: !!p.mirror, color: p.color, parent: p.parent, scale: p.scale || [1, 1, 1], power: p.power, burn: p.burn }));
// a heap of parts, each on another
export function heap(R, n, from = IDS) {
  const P = [], r = (a) => (R() - 0.5) * 2 * a; for (let k = 0; k < n; k++) { const q = new THREE.Quaternion(); if (R() < 0.4) q.setFromEuler(new THREE.Euler(r(0.4), r(0.6), r(3))); const p = { id: from[Math.floor(R() * from.length)], pos: [R() < 0.3 ? 0 : r(3), r(1.5), r(6)], quat: q.toArray(), mirror: R() < 0.4, color: Math.floor(R() * 0xffffff), parent: k ? Math.floor(R() * k) : -1 };
    if (R() < 0.3) p.scale = [0.5 + R() * 2, 0.5 + R() * 2, 0.5 + R() * 2]; if (R() < 0.2) p.power = 0.25 + R() * 2.7; if (R() < 0.1) p.burn = 5 + R() * 100; P.push(p); } return { name: 'heap', parts: P, ...(R() < 0.05 ? { vertical: true } : {}) };
}
// what it amounts to, every number of it one
function sound(d) { const bad = []; const look = (v, at) => { if (typeof v === 'number') { if (Number.isNaN(v)) bad.push(at); } else if (v && typeof v === 'object') for (const k in v) look(v[k], `${at}.${k}`); }; look(analyze(d), 'stats'); return bad.slice(0, 3).join(); }
// the design is whole: every part hangs on one there is, its numbers finite
const whole = (P) => P.every((p, i) => p.parent < P.length && p.parent !== i && [...p.pos, ...p.quat, ...(p.scale || [])].every(Number.isFinite));
function edit(R, B) {
  const P = B.design.parts, n = P.length, r = (a) => (R() - 0.5) * 2 * a, sel = B.sel, p = P[sel], first = true, k = Math.floor(R() * 14), still = [0, 0, 0, 1];
  if (k === 0 || !p) { B.sel = Math.floor(R() * n); return 'chose'; }
  if (k === 1) { B.apply([0, 2, 3, 4][Math.floor(R() * 4)]); return 'made over'; }
  if (k <= 3) { B.move(p.pos.map((x) => x + r(0.5)), first); return 'moved'; }
  if (k === 4) { B.spin([...p.quat], Math.floor(R() * 3), r(90), still, first); return 'turned'; }
  if (k === 5) { const S = sizeSliders(p.id), [a, , lo, hi] = S[Math.floor(R() * S.length)]; B.size(sizeAxes(p.id, a), lo + R() * (hi - lo), first); return 'sized'; }
  if (k === 6) { B.tune(R() < 0.3, 0.25 + R() * 2.7, 1, first); return 'tuned'; }
  if (k === 7) { if (R() < 0.5) B.flip(); else B.paint(Math.floor(R() * 0xffffff)); return 'flipped or painted'; }
  if (k === 8) { B.align(Math.floor(R() * 2), R() < 0.4, still); return 'lined up'; }
  if (k === 9 && sel) { B.cut(); return 'cut'; }
  if (k === 10) { B.undo(); return 'back'; } if (k === 11) { B.redo(); return 'forward'; }
  const N = new THREE.Vector3(r(1), r(1), r(1)).normalize(); B.place(IDS[Math.floor(R() * IDS.length)], { p: new THREE.Vector3(r(2), r(1.5), r(5)), n: N, part: sel }); return 'put on';
}
function edits(d, seed, steps) {
  const R = rng(seed), B = new Bench(); B.load(cloneDesign(d)); const began = plain(B.design.parts).map((p) => structuredClone(p)), did = []; let most = 0;
  for (let k = 0; k < steps; k++) { did.push(edit(R, B)); most = Math.max(most, B.design.parts.length); if (!whole(B.design.parts)) return { why: `step ${k}, ${did.slice(-3).join(', ')}: not whole` }; }
  const why = sound(B.design); if (why) return { why }; while (B.undo()); return { why: apart(began, plain(B.design.parts), 'all undone'), most };
}
// parts held and moved: each is shown where it is now, however it was sized or turned since it was built
function held(d, seed) {
  const R = rng(seed), B = new Bench(); B.load(cloneDesign(d)); B.built(); const was = B.design.parts.map((p) => partMatrix(p)), shown = was.map((m) => m.clone()); const e = (a, b) => Math.max(...a.elements.map((v, i) => Math.abs(v - b.elements[i])));
  for (let k = 0; k < 30; k++) { B.sel = Math.floor(R() * was.length); const p = B.design.parts[B.sel], first = k % 5 === 0; if (R() < 0.5) B.move(p.pos.map((v) => v + (R() - 0.5)), first); else if (R() < 0.5) B.spin(p.quat, 1, 20 * R(), [0, 0, 0, 1], first); else B.size([0, 1, 2], 0.6 + R(), first); if (k % 11 === 10) B.undo();
    for (const [i, m] of B.moved()) shown[i] = m.multiply(was[i]); for (let i = 0; i < was.length; i++) if (e(shown[i], partMatrix(B.design.parts[i])) > 1e-9) return `step ${k}: part ${i} isn't where it's shown`; if (B.moved().length) return 'moved again with nothing done'; const s = B.sel; if (s >= 0 && e(B.moved(s)[0][1].multiply(was[s]), partMatrix(B.design.parts[s])) > 1e-9) return 'the chosen one'; }
  B.sel = 0; B.paint(123456); return B.moved() === null ? '' : 'a painted part passed for one only moved';
}
export async function runCase(c, { presets }) {
  const out = [], say = (name, why, good = '') => out.push({ name: `${c.id}: ${name}`, ok: !why, why: why || good });
  if (c.odd) { // (from a share code: anybody's)
    const base = { mirror: false, color: 1, quat: [0, 0, 0, 1] }, odd = { name: 'odd', parts: [{ ...base, id: 'fus_light', pos: [0, 0, 0], parent: 1 }, { ...base, id: 'no_such_part', pos: [1, 0, 0], parent: 0 }, { ...base, id: 'w_trainer', pos: [1, 0, 0], parent: 99, color: null }, { ...base, id: 'w_trainer', pos: [-1, 0, 0], parent: 2, mirror: true }] };
    const B = new Bench(); B.load(cloneDesign(odd)); say('read back as they were given', apart(plain(odd.parts), plain(B.design.parts))); say('looked at', sound(odd)); let why = ''; try { for (let i = 0; i < 4; i++) { B.load(cloneDesign(odd)); B.sel = i; B.apply(2); B.move([1, 2, 3], true); B.size([0], 2, true); B.align(0, false, [0, 0, 0, 1]); B.cut(); for (const p of B.design.parts) if (!(p.parent < B.design.parts.length)) why = 'a parent that is nowhere'; } } catch (e) { why = String(e); } say('edited', why);
    const none = { name: 'none', parts: [] }; B.load(cloneDesign(none)); say('nothing at all', sound(none)); B.place('fus_light', null); say('the first part', B.design.parts.length === 1 && B.design.parts[0].parent === -1 && B.sel === 0 ? '' : JSON.stringify(B.design.parts)); let n = 0; for (let k = 0; k < 100; k++) B.move([k / 10, 0, 0], true); while (B.undo()) n++; say('eighty steps back, no more', n === 80 ? '' : `${n}`); return out;
  }
  if (c.all) { // (what's said, over kits of parts that make each kind of vehicle)
    const R = rng(77), by = (f) => IDS.filter((id) => f(PARTS[id])), G = by((d) => d.gear), W = by((d) => d.wing), E = by((d) => d.engine), road = by((d) => d.cat === 'car' || d.cat === 'bike'), said = new Set(), KITS = [IDS, road, [...road, ...E], by((d) => d.cat === 'bike'), by((d) => d.cat === 'boat'), [...by((d) => d.cat === 'boat'), ...road], [...by((d) => d.engine?.type === 'rotor' || d.engine?.type === 'tailrotor'), ...G, 'fus_heli'], [...W, ...E, ...G], W, [...W, 'e_rocket', 'fus_rocket'], ['e_rocket', 'fus_rocket', 'x_ballast'], ['e_rocket', ...road], ['fus_light', ...W, 'e_rocket']]; let why = '', n = 0;
    for (let k = 0; k < 6000 && !why; k++) { const d = heap(R, 1 + Math.floor(R() * (k % 3 ? 5 : 14)), KITS[k % KITS.length]); if (k % 4 === 0) d.parts.forEach((p) => { p.pos[0] = 0; p.quat = [0, 0, 0, 1]; }); why = sound(d); if (why) why = `heap ${k} (${d.parts.map((p) => p.id)}): ${why}`; for (const [, t] of analyze(d).warnings) said.add(t.replace(/^Its \w+/, 'Its').replace(/^The .* propeller/, 'The propeller')); n++; }
    for (const d of presets) for (const [, t] of analyze(d).warnings) said.add(t.replace(/^Its \w+/, 'Its').replace(/^The .* propeller/, 'The propeller')); said.add(analyze({ parts: [] }).warnings[0][1]);
    say('each design looked at', why, `${n} designs`); say('all 40 said', said.size === 40 ? '' : `${said.size}: ${[...said].map((t) => t.slice(0, 24)).join(' | ')}`); return out;
  }
  if (c.seed) { const R = rng(c.seed * 1000); for (let k = 0; k < 6; k++) { const d = heap(R, 4 + Math.floor(R() * 10), k % 2 ? ['fus_rocket', 't_vfin', 'e_rocket', 'x_tank', 'w_trainer'] : IDS), e = edits(d, c.seed * 100 + k, 60); say(`edits ${k}`, e.why, `as many as ${e.most} parts`); if (d.parts.length) say(`held ${k}`, held(d, k)); } return out; }
  const d = presets.find((p) => p.name === c.id); say('what it amounts to', sound(d)); const e = edits(d, 5, 60); say('edits, all undone', e.why, `as many as ${e.most} parts`); say('parts held', held(d, 3));
  return out;
}
