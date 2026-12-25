// Node suite: the workbench (kern/bench.h, src/bench.js) against the JavaScript it was (tools/test/ref/bench.js): what a design amounts to, for the stock ones and for thousands thrown together (every sentence
// it can say is said at least once); long runs of edits, the same made to both, looked at after each; where a held part is shown; the control check, frame by frame.
import * as THREE from 'three';
import { PARTS, partInfo } from '../../src/parts.js';
import { analyze, partMatrix, sizeAxes, sizeSliders, cloneDesign } from '../../src/design.js';
import { kindOf, placePart } from '../../src/bench.js';
import { Bench } from './onBench.js';
import * as old from './ref/bench.js';

export const nodeSuite = { files: ['kern/bench.h', 'src/bench.js', 'src/design.js', 'src/hangar.js', 'src/controlCheck.js', 'src/boat.js', 'src/*arts.js', 'assets/models/parts.bin.gz', 'tools/models/measure.mjs', 'tools/test/ref/bench.js', 'tools/test/ref/boat.js'], headless: true };
export function cases(ctx) { return [...ctx.presets.map((d) => ({ id: d.name })), ...[1, 2, 3, 4].map((seed) => ({ id: `thrown together ${seed}`, seed, cost: 4 })), { id: 'every sentence', all: true, cost: 6 }, { id: 'odd designs', odd: true }]; }

export const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const IDS = Object.keys(PARTS), near = (a, b, e = 1e-9) => a === b || (Number.isNaN(a) && Number.isNaN(b)) || Math.abs(a - b) <= e * Math.max(1, Math.abs(a), Math.abs(b));
function apart(a, b, at = '') { // (where two things part, or '')
  if (typeof a === 'number' && typeof b === 'number') return near(a, b) ? '' : `${at} ${a} / ${b}`; if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b ? '' : `${at} ${a} / ${b}`;
  if (a.isVector3) { a = a.toArray(); b = b.toArray(); } for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const w = apart(a[k], b[k], `${at}.${k}`); if (w) return w; } return '';
}
const plain = (P) => P.map((p) => ({ id: p.id, pos: p.pos, quat: p.quat, mirror: !!p.mirror, color: p.color, parent: p.parent, scale: p.scale || [1, 1, 1], power: p.power, burn: p.burn }));
// a heap of parts, each on another
export function heap(R, n, from = IDS) {
  const P = [], r = (a) => (R() - 0.5) * 2 * a; for (let k = 0; k < n; k++) { const q = new THREE.Quaternion(); if (R() < 0.4) q.setFromEuler(new THREE.Euler(r(0.4), r(0.6), r(3))); const p = { id: from[Math.floor(R() * from.length)], pos: [R() < 0.3 ? 0 : r(3), r(1.5), r(6)], quat: q.toArray(), mirror: R() < 0.4, color: Math.floor(R() * 0xffffff), parent: k ? Math.floor(R() * k) : -1 };
    if (R() < 0.3) p.scale = [0.5 + R() * 2, 0.5 + R() * 2, 0.5 + R() * 2]; if (R() < 0.2) p.power = 0.25 + R() * 2.7; if (R() < 0.1) p.burn = 5 + R() * 100; P.push(p); } return { name: 'heap', parts: P, ...(R() < 0.05 ? { vertical: true } : {}) };
}
function looked(d) { const a = analyze(d), b = old.analyze(d), k = kindOf(d); return apart(b, a) || (k.rocket !== old.isRocketDesign(d) ? 'a rocket or not' : k.road !== old.onRoadWheels(d) ? 'on road wheels or not' : ''); }

// the same edit made to both benches
function edit(R, B, O, held) {
  const n = O.design.parts.length, r = (a) => (R() - 0.5) * 2 * a, sel = O.sel, p = O.design.parts[sel], first = !held || R() < 0.3, k = Math.floor(R() * 17), stood = O.displayQuat().toArray();
  if (k === 0 || !p) { const i = R() < 0.05 ? -1 : Math.floor(R() * n); B.sel = O.sel = i; return `chose ${i}`; }
  if (k === 1) { const s = [0, 2, 3, 4][Math.floor(R() * 4)]; B.sym = O.symMode = s; return `symmetry ${s}`; }
  if (k === 2) { const s = [0, 2, 3, 4][Math.floor(R() * 4)]; O.applySymmetry(s); B.apply(s); return `made over to ${s}`; }
  if (k <= 5) { const v = p.pos.map((x) => x + r(0.5)); if (R() < 0.2) v[0] = 0; O.setPosVec(v, first); B.move(v, first); return 'moved'; }
  if (k === 6) { const g = r(90), a = Math.floor(R() * 3), q = [...p.quat]; O.rotateFrom(q, a, g, first); B.spin(q, a, g, stood, first); return 'turned'; }
  if (k === 7) { O.resetRotation(); B.turn([0, 0, 0, 1], true); return 'straightened'; }
  if (k <= 9) { const S = sizeSliders(p.id), [a, , lo, hi] = S[Math.floor(R() * S.length)], v = R() < 0.2 ? 1 : lo + R() * (hi - lo); O.resizePart(a, v, first); B.size(sizeAxes(p.id, a), v, first); return `sized ${a} ${v}`; }
  if (k === 10) { const burn = R() < 0.3, v = R() < 0.3 ? 1 : 0.25 + R() * 2.7; O.setTune(burn ? 'burn' : 'power', v, 1, first); B.tune(burn, v, 1, first); return 'tuned'; }
  if (k === 11) { if (R() < 0.5) { O.flip(); B.flip(); return 'flipped'; } const c = Math.floor(R() * 0xffffff); O.paint(c); B.paint(c); return 'painted'; }
  if (k === 12) { const a = Math.floor(R() * 2), to = R() < 0.6 ? 'parent' : 'all', x = O.alignSel(a, to), y = B.align(a, to === 'all', stood); if (x && O.sel < 0) O.sel = B.sel; /* (it lost hold of the part when its copies went) */ return x === y ? `lined up ${a} ${to}` : `lined up ${a} ${to}: ${x} / ${y}!`; }
  if (k === 13 && sel && R() < 0.5) { O.deleteSel(); B.cut(); return 'cut'; }
  if (k === 14) { O.undo(); B.undo(); return 'back'; } if (k === 15) { O.redo(); B.redo(); return 'forward'; }
  const id = IDS[Math.floor(R() * IDS.length)], q = new THREE.Vector3(r(2), r(1.5), r(5)), N = new THREE.Vector3(r(1), r(1), r(1)).normalize(); if (R() < 0.3) N.set(0, 1, 0); O.placing = id; O.place({ point: q.clone(), normal: N.clone(), part: sel }); O.placing = null; B.place(id, { p: q, n: N, part: sel }); return `put a ${id} on`;
}
function edits(d, seed, steps, upright = false) {
  const R = rng(seed), B = new Bench(), O = new old.OldBench(); O.placement = (h) => old.placePart(O.placing, h.point.clone(), h.normal.clone()); if (upright) { O.designGroup.rotation.x = Math.PI / 2; O.designGroup.updateMatrixWorld(true); }
  O.load(d); B.load(cloneDesign(d)); const did = [], eased = (L) => plain(L).map(({ pos, ...p }) => p); let most = 0, ties = 0; /* (halfway between two millimetres, a sine's last bit says which) */
  for (let k = 0; k < steps; k++) {
    did.push(edit(R, B, O, k % 7 > 3)); const P = O.design.parts, at = () => `step ${k}, ${did.slice(-3).join(', ')}:`; if (did.at(-1).endsWith('!')) return { why: at() }; most = Math.max(most, P.length);
    let w = apart(plain(P), plain(B.design.parts), 'parts'); if (w && did.at(-1).startsWith('lined up') && !apart(eased(P), eased(B.design.parts)) && P.every((p, i) => p.pos.every((v, c) => Math.abs(v - B.design.parts[i].pos[c]) < 1.01e-3))) { B.load(cloneDesign(O.design)); O.load(O.design); ties++; continue; } if (w) return { why: `${at()} ${w}` }; if (O.sel !== B.sel) return { why: `${at()} chosen ${O.sel} / ${B.sel}` }; if (O.symMode !== B.sym || O.undoStack.length !== B.back || O.redoStack.length !== B.fwd) return { why: `${at()} symmetry or steps back` };
    for (let i = 0; i < P.length; i++) { const a = O.symGroup(i).map((c) => c.j), b = B.set(i).copies; if (a.join() !== b.join()) return { why: `${at()} the set of ${i}: ${a} / ${b}` }; } w = apart(O.euler(), B.angles(), 'angles'); if (w) return { why: `${at()} ${w}` };
    if (k % 10 === 0) { w = apart(old.analyze(O.design), B.stats()); if (w) return { why: `${at()} ${w}` }; }
    if (P.length > 40) { O.clear(); B.clear(); O.load(d); B.load(cloneDesign(d)); }
  }
  return { why: ties > 3 ? `${ties} put a millimetre off` : '', most };
}
// parts held and moved: each is shown where it is now, however it was sized or turned since it was built
function held(d, seed) {
  const R = rng(seed), B = new Bench(); B.load(cloneDesign(d)); B.built(); const was = B.design.parts.map((p) => partMatrix(p)), shown = was.map((m) => m.clone()); const e = (a, b) => Math.max(...a.elements.map((v, i) => Math.abs(v - b.elements[i])));
  for (let k = 0; k < 30; k++) { B.sel = Math.floor(R() * was.length); const p = B.design.parts[B.sel], first = k % 5 === 0; if (R() < 0.5) B.move(p.pos.map((v) => v + (R() - 0.5)), first); else if (R() < 0.5) B.spin(p.quat, 1, 20 * R(), [0, 0, 0, 1], first); else B.size([0, 1, 2], 0.6 + R(), first); if (k % 11 === 10) B.undo();
    for (const [i, m] of B.moved()) shown[i] = m.multiply(was[i]); for (let i = 0; i < was.length; i++) if (e(shown[i], partMatrix(B.design.parts[i])) > 1e-9) return `step ${k}: part ${i} isn't where it's shown`; if (B.moved().length) return 'moved again with nothing done'; const s = B.sel; if (s >= 0 && e(B.moved(s)[0][1].multiply(was[s]), partMatrix(B.design.parts[s])) > 1e-9) return 'the chosen one'; }
  B.sel = 0; B.paint(123456); return B.moved() === null ? '' : 'a painted part passed for one only moved';
}
function check(d) {
  const B = new Bench(); B.load(cloneDesign(d)); const com = B.stats().com, O = new old.OldCheck(d); O.aim(d, com); B.aim(true); const K = { ArrowDown: 1, ArrowUp: 2, ArrowRight: 4, ArrowLeft: 8, e: 16, q: 32 };
  const same = (dt, held, at) => { const m = O.update(dt), S = B.step(dt, held), w = apart({ moving: m, ...O.ctl, flaps: O.notch, d: O.surfs.map((s) => s.delta) }, { moving: S.moving, pitch: S.pitch, roll: S.roll, yaw: S.yaw, flaps: S.flaps, d: [...S.deltas] }); return w ? `${at}: ${w}` : ''; };
  O.demo = 0.001; B.play(); for (let k = 0; k < 420; k++) { const w = same(1 / 60, 0, `the check, frame ${k}`); if (w) return w; }
  let held = 0; const R = rng(9); for (let k = 0; k < 200; k++) { if (k % 9 === 0) { const f = R() < 0.3, key = Object.keys(K)[Math.floor(R() * 6)]; O.demo = 0; if (f) O.flaps = (O.flaps + 1) % 4; if (O.keys.has(key)) O.keys.delete(key); else O.keys.add(key); held = [...O.keys].reduce((m, q) => m | K[q], 0); B.key(f); } const w = same(0.03, held, `keys, frame ${k}`); if (w) return w; } return '';
}

export async function runCase(c, { presets }) {
  const out = [], say = (name, why, good = '') => out.push({ name: `${c.id}: ${name}`, ok: !why, why: why || good });
  if (c.odd) { // (from a share code: anybody's)
    const base = { mirror: false, color: 1, quat: [0, 0, 0, 1] }, odd = { name: 'odd', parts: [{ ...base, id: 'fus_light', pos: [0, 0, 0], parent: 1 }, { ...base, id: 'no_such_part', pos: [1, 0, 0], parent: 0 }, { ...base, id: 'w_trainer', pos: [1, 0, 0], parent: 99, color: null }, { ...base, id: 'w_trainer', pos: [-1, 0, 0], parent: 2, mirror: true }] };
    const B = new Bench(); B.load(cloneDesign(odd)); say('read back as they were given', apart(plain(odd.parts), plain(B.design.parts))); say('looked at', looked(odd)); let why = ''; try { for (let i = 0; i < 4; i++) { B.load(cloneDesign(odd)); B.sel = i; B.apply(2); B.move([1, 2, 3], true); B.size([0], 2, true); B.align(0, false, [0, 0, 0, 1]); B.cut(); for (const p of B.design.parts) if (!(p.parent < B.design.parts.length)) why = 'a parent that is nowhere'; } } catch (e) { why = String(e); } say('edited', why);
    const none = { name: 'none', parts: [] }; B.load(cloneDesign(none)); say('nothing at all', looked(none)); B.place('fus_light', null); say('the first part', B.design.parts.length === 1 && B.design.parts[0].parent === -1 && B.sel === 0 ? '' : JSON.stringify(B.design.parts)); let n = 0; for (let k = 0; k < 100; k++) B.move([k / 10, 0, 0], true); while (B.undo()) n++; say('eighty steps back, no more', n === 80 ? '' : `${n}`); return out;
  }
  if (c.all) { // (what's said, over kits of parts that make each kind of vehicle)
    const R = rng(77), by = (f) => IDS.filter((id) => f(PARTS[id])), G = by((d) => d.gear), W = by((d) => d.wing), E = by((d) => d.engine), road = by((d) => d.cat === 'car' || d.cat === 'bike'), said = new Set(), KITS = [IDS, road, [...road, ...E], by((d) => d.cat === 'bike'), by((d) => d.cat === 'boat'), [...by((d) => d.cat === 'boat'), ...road], [...by((d) => d.engine?.type === 'rotor' || d.engine?.type === 'tailrotor'), ...G, 'fus_heli'], [...W, ...E, ...G], W, [...W, 'e_rocket', 'fus_rocket'], ['e_rocket', 'fus_rocket', 'x_ballast'], ['e_rocket', ...road], ['fus_light', ...W, 'e_rocket']]; let why = '', n = 0;
    for (let k = 0; k < 6000 && !why; k++) { const d = heap(R, 1 + Math.floor(R() * (k % 3 ? 5 : 14)), KITS[k % KITS.length]); if (k % 4 === 0) d.parts.forEach((p) => { p.pos[0] = 0; p.quat = [0, 0, 0, 1]; }); why = looked(d); if (why) why = `heap ${k} (${d.parts.map((p) => p.id)}): ${why}`; for (const [, t] of analyze(d).warnings) said.add(t.replace(/^Its \w+/, 'Its').replace(/^The .* propeller/, 'The propeller')); n++; }
    for (const d of presets) for (const [, t] of analyze(d).warnings) said.add(t.replace(/^Its \w+/, 'Its').replace(/^The .* propeller/, 'The propeller')); said.add(analyze({ parts: [] }).warnings[0][1]);
    say('each design the same', why, `${n} designs`); say('all 40 said', said.size === 40 ? '' : `${said.size}: ${[...said].map((t) => t.slice(0, 24)).join(' | ')}`); return out;
  }
  if (c.seed) { const R = rng(c.seed * 1000); for (let k = 0; k < 6; k++) { const d = heap(R, 4 + Math.floor(R() * 10), k % 2 ? ['fus_rocket', 't_vfin', 'e_rocket', 'x_tank', 'w_trainer'] : IDS), e = edits(d, c.seed * 100 + k, 160, k % 3 === 1); say(`edits ${k}`, e.why, `as many as ${e.most} parts`); if (d.parts.length) say(`held ${k}`, held(d, k)); } return out; }
  const d = presets.find((p) => p.name === c.id); say('what it amounts to', looked(d)); const e = edits(d, 5, 250, !!d.vertical); say('edits', e.why, `as many as ${e.most} parts`); say('parts held', held(d, 3)); say('control check', check(d));
  { const R = rng(4); let why = ''; for (let k = 0; k < 300 && !why; k++) { const id = IDS[k % IDS.length], p = new THREE.Vector3(R() * 4 - 2, R() * 3 - 1, R() * 9 - 4), n = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(); why = apart(plain([old.placePart(id, p.clone(), n.clone())]), plain([placePart(id, p, n)]), id); } say('parts put on', why); }
  return out;
}
