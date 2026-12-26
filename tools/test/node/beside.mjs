// What a layer drawn in C++ shows beside what the JavaScript it was before does (../ref/airlayers/), each with a renderer made of maps (pagecore.mjs) under the page's own: the suites
// thingsk and structk. both(ids, flight, { caster }) -> the pair of them; drawn(P): all that one's renderer shows, each thing by what it is; beside(A, B): '' or how they differ.
import * as THREE from 'three';
import { createHash } from 'node:crypto';
import { pageCore } from './pagecore.mjs';
import { paramsOf } from '../../../src/gfx/matNames.js';
import { layerDefs } from '../../../src/gfx/layers.js';
import { PLANE_FX } from '../../../src/planeMaterials.js';
import { BLD_U } from '../../../src/buildings.js';
import { idsFrom } from '../../../src/penIds.js';
import { DEFS as WAS } from '../ref/airlayers/defs.js';

const now = (id) => layerDefs().find((d) => d.id === id), hash = (b) => createHash('md5').update(b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength)).digest('hex').slice(0, 12);
// ---- what a renderer shows of a layer, each thing drawn as itself: nothing in it of who made it, or in what order
const imageNo = new Map(), idOf = (o) => { if (o.copy?.turned) return `${idOf(o.copy.of)} turned`; if (!imageNo.has(o)) imageNo.set(o, imageNo.size + 1); return imageNo.get(o); };
const dug = new WeakMap(), digest = (o, f) => { const k = o.writes ?? 0, by = String(f), D = dug.get(o) || dug.set(o, new Map()).get(o), d = D.get(by); if (d && d[0] === k) return d[1]; const v = f(o); D.set(by, [k, v]); return v; };
const runOf = (M, from, n) => { const R = digest(M, () => new Map()), k = from * 1e7 + n, w = M.ix.byteLength / M.nix; if (!R.has(k)) R.set(k, hash(new Uint8Array(M.ix.buffer || M.ix, (M.ix.byteOffset || 0) + from * w, n * w))); return R.get(k); };
const near6 = (b) => hash(new Float32Array(b.buffer || b, b.byteOffset || 0, b.byteLength / 4).map((x) => Math.round(x * 1e6) / 1e6 + 0)); /* (to a millionth: the lamps' beams, worked out in C++) */
const meshSays = (M, moving, veh, soft) => digest(M, () => `${M.verts} ${veh ? '' : M.nix} ${M.prim} ${M.attrs.map((a) => `${a.slot}:${a.type}:${a.at}/${a.stride} ${moving ? '' : (soft ? near6 : hash)(M.bufs[a.buf])}`).sort().join(' ')} ${veh ? '' : hash(M.ix)}`);
const picSays = (T) => digest(T, () => `${T.w}x${T.h} f${T.format} l${T.levels}${T.mips && T.levels > 1 ? 'm' : ''} ${T.src ? 'c' + idOf(T.src) : T.data ? hash(T.data) : 'nothing in it'}`);
export function drawn(P, { soft = () => false } = {}) { // (soft(a mesh): its corners to a millionth)
  const C = P.C, out = []; for (const d of C.shown()) { if (d.set && !d.set.count) continue; /* (none of it) */
    const M = C.mesh.get(d.mesh), I = C.mi.get(d.mi), N = new Map(paramsOf(I.name).map(([n, k]) => [k, n])), lamps = M.prim === 0, tex = {}, par = {}; for (const [k, t] of Object.entries(I.tex)) { const T = C.tex.get(t), n = N.get(+k); if (n !== 'inst' && !(n === 'parts' && I.name === 'vehicle_low_a')) /* (one alone reads no table) */ tex[n] = `${T ? picSays(T) : 'gone'} read ${I.how[k]}`; } for (const [k, v] of Object.entries(I.par)) par[N.get(+k)] = v;
    const veh = I.name.startsWith('vehicle_') && !lamps, n = d.count === 0xffffffff ? M.nix - d.from : d.count, cars = lamps && I.name === 'lamp_pts_low' && d.count !== 0xffffffff && d.count < M.nix && d.from === 0, S = d.set;
    out.push({ mat: I.name, mesh: meshSays(M, cars, veh, I.name.startsWith('landing_') || soft(M)), run: veh ? runOf(M, d.from, n) : '', M, from: d.from, count: d.count === 0xffffffff ? M.nix - d.from : d.count, order: d.order, rank: d.rank ?? -1, bits: d.bits, cast: d.cast, cull: d.cull, box: M.box, m: d.m, state: I.state ? { cull: I.state.cull, both: I.state.both, writes: I.state.writes, tests: I.state.tests, back: (I.state.back || [0, 0]).join(), least: I.state.least || 0 } : null, tex, par, parts: d.parts, within: d.within, alone: d.mi,
      set: S && { n: S.count, rec: S.rec.subarray(0, S.count * S.texels * 4), box: S.box, blocks: S.blocks, within: S.within }, lit: cars ? [0, 1].map((b) => new Float32Array(M.bufs[b], 0, d.count * 3)) : null });
  } return out;
}
// ---- one beside the other: '' or how they differ. A liveried paint of eight layers or fewer has the shorter program now (the same picture), and the radar and a rig's pieces a box to be culled by (they were always drawn)
const near = (a, b, tol) => a.length === b.length && !a.some((x, i) => !(Math.abs(x - b[i]) <= tol * Math.max(1, Math.abs(x)))), show = (v) => (v?.length > 12 ? `${v.length} numbers` : JSON.stringify(v && [...v].map((x) => +x.toPrecision(6))));
const prog = (n) => (n === 'vehicle_low' ? 'vehicle_low_l8' : n);
// all that is drawn lies in the box it is culled by
function holds({ M, box, from, count, parts }) {
  if (parts) return !parts.list.some((p) => p.box.some((x, i) => (i < 3 ? x < box.center[i] - box.half[i] - 1e-2 : x > box.center[i - 3] + box.half[i - 3] + 1e-2))); // (its pieces' own boxes: beside)
  const P = M.attrs.find((a) => a.slot === 0), B = M.bufs[P.buf], dv = new DataView(B.buffer || B, B.byteOffset || 0), I = M.nix ? (M.ix.byteLength === M.nix * 2 ? new Uint16Array(M.ix.buffer || M.ix, M.ix.byteOffset || 0, M.nix) : new Uint32Array(M.ix.buffer || M.ix, M.ix.byteOffset || 0, M.nix)) : null;
  for (let i = from; i < from + count; i++) { const v = I ? I[i] : i; for (let k = 0; k < 3; k++) if (Math.abs(dv.getFloat32(v * P.stride + P.at + k * 4, true) - box.center[k]) > box.half[k] + 1e-3) return false; } return true;
}
const NONE = { frame: () => 0, end() {}, park() {}, ctx: {} }, bare = (s) => s?.replace(/ (c\d+( turned)?|[0-9a-f]{12}|nothing in it)(?= read)/, ''); // (NONE: a layer there was none of before; bare: a picture but for what is on it)
function apart(a, b, { tol = 0, fewer = false, drawnOn = () => false, loose = () => false, even = () => false, later = () => false } = {}) { // (drawnOn(a program): its pictures were painted by the page, whose canvases are empty here: their sizes, levels, how they are read)
  if (a.parts?.list.length === 1 && !b.parts && b.cull) { const p = a.parts.list[0], c = b.box.center, h = b.box.half; if (p.from === a.from && p.count === a.count && near(p.box, [0, 1, 2, 3, 4, 5].map((i) => (i < 3 ? c[i] - h[i] : c[i - 3] + h[i - 3])), 1e-3)) a = { ...a, parts: undefined, cull: true, box: b.box }; } // (one piece: culled by its box, as it is)
  if (later(a.mat) && a.order === 8 && b.order === 40) a = { ...a, order: 40, rank: b.rank }; /* (later(a program): seen through, among the World's solid things before) */
  if (prog(a.mat) !== prog(b.mat)) return `${a.mat}, now ${b.mat}`; const thin = a.run && a.run !== b.run && ((a.from > 0 && b.from === a.from) || (fewer && /^vehicle_low/.test(a.mat) && !a.from && b.from === a.count && b.count < a.count)); /* (those on the whole program weren't thinned before) */ if (thin && !fewer) return `${a.mat}: another run`; for (const k of thin ? ['order', 'rank', 'bits', 'cast'] : ['order', 'rank', 'bits', 'cast', 'from', 'count', 'run']) if (a[k] !== b[k]) return `${a.mat}: its ${k} ${a[k]}, now ${b[k]}`; if (a.cull !== b.cull && (a.cull || !holds(b))) return `${a.mat}: culled ${a.cull}, now ${b.cull}`;
  if (JSON.stringify(a.state) !== JSON.stringify(b.state)) return `${a.mat}: state ${JSON.stringify(a.state)}, now ${JSON.stringify(b.state)}`; if (!near(a.m, b.m, tol || 1e-6)) return `${a.mat}: stands at ${show(a.m.slice(12))}, now ${show(b.m.slice(12))}, turned ${[...a.m].slice(0, 11).map((x) => +x.toFixed(6))}, now ${[...b.m].slice(0, 11).map((x) => +x.toFixed(6))}`;
  for (const k of new Set([...Object.keys(a.tex), ...Object.keys(b.tex)])) if (a.tex[k] !== b.tex[k] && !(k === 'parts' && later(a.mat)) /* (one alone: its place is its own matrix, the table said nothing before) */ && !(drawnOn(a.mat) && bare(a.tex[k]) === bare(b.tex[k])) && !((/^lamp_pts/.test(a.mat) || even(a.mat)) && a.tex[k]?.replace(' turned', '') === b.tex[k])) /* (a lamp's glow is the same either way up; even(a program): so is its) */ return `${a.mat}: picture ${k} ${a.tex[k]}, now ${b.tex[k]}`;
  if (b.par.nav && !near([PLANE_FX.navTime.value, PLANE_FX.navNight.value], b.par.nav.slice(0, 2), 1e-6)) return `${b.mat}: its lamps' clock ${show(b.par.nav)}`;
  for (const k of new Set([...Object.keys(a.par), ...Object.keys(b.par)])) if (k !== 'nav') /* (told now and then before: they didn't flash) */ if (!a.par[k] || !b.par[k] || !near(a.par[k], b.par[k], 1e-6)) return `${a.mat}: ${k} ${show(a.par[k])}, now ${show(b.par[k])}`;
  if (a.cull && !b.set && !near([...a.box.center, ...a.box.half], [...b.box.center, ...b.box.half], 1e-3)) return `${a.mat}: its box ${show([...a.box.center, ...a.box.half])}, now ${show([...b.box.center, ...b.box.half])}`;
  if (!a.parts !== !b.parts) return `${a.mat}: in pieces ${!!a.parts}, now ${!!b.parts}`; if (a.parts) { const p = a.parts.list, q = b.parts.list; if (a.parts.flags !== b.parts.flags || a.parts.levels !== b.parts.levels || a.parts.near !== b.parts.near || p.length !== q.length || p.some((x, i) => x.from !== q[i].from || x.count !== q[i].count || x.level !== q[i].level || !near(x.box, q[i].box, 1e-3))) return `${a.mat}: its pieces ${JSON.stringify(p[0])} of ${p.length}, now ${JSON.stringify(q[0])} of ${q.length}`; }
  if (a.within && !b.within && b.cull && loose(a)) a = { ...a, within: undefined }; /* (loose(a thing): kept to a box in the world before, culled by its own now) */
  if (!a.within !== !b.within) return `${a.mat}: a box in the world ${!!a.within}, now ${!!b.within}`; if (a.within && (a.within.flags !== b.within.flags || !near([a.within.near, a.within.far, ...a.within.box], [b.within.near, b.within.far, ...b.within.box], 1e-3))) return `${a.mat}: its box in the world ${JSON.stringify(a.within)}, now ${JSON.stringify(b.within)}`;
  if (!a.set !== !b.set) return `${a.mat}: a set ${!!a.set}, now ${!!b.set}`; if (a.set) { if (a.set.n !== b.set.n) return `${a.mat}: ${a.set.n} of it, now ${b.set.n}`; if (!near(a.set.rec, b.set.rec, 0)) { const i = a.set.rec.findIndex((x, i) => x !== b.set.rec[i]); return `${a.mat}: record ${i >> 2} of ${a.set.n}, ${show(a.set.rec.slice(i & ~3, (i & ~3) + 4))}, now ${show(b.set.rec.slice(i & ~3, (i & ~3) + 4))}`; } const p = a.set.blocks, q = b.set.blocks; if (!p !== !q || (p && (a.set.within !== b.set.within || p.length !== q.length || p.some((x, i) => x.first !== q[i].first || x.n !== q[i].n || !near(x.box, q[i].box, 1e-3))))) return `${a.mat}: its blocks ${p?.length}, now ${q?.length}`; if (!near([...a.set.box.center, ...a.set.box.half], [...b.set.box.center, ...b.set.box.half], 1e-3)) return `${a.mat}: a set's box ${show([...a.set.box.center, ...a.set.box.half])}, now ${show([...b.set.box.center, ...b.set.box.half])}`; }
  if (a.lit && a.lit.some((x, i) => !b.lit || !near(x, b.lit[i], 0))) return `${a.mat}: other lamps lit`; return '';
}
export function beside(A, B, o) {
  const left = B.slice(); for (const a of A) { let best = -1, why = 'nothing like it now'; for (let i = 0; i < left.length; i++) { const b = left[i]; if (a.mesh !== b.mesh || (a.mat[0] === 'i' && a.from !== b.from)) continue; const w = apart(a, b, o); if (!w) { best = i; why = ''; break; } if (best < 0) { best = i; why = w; } } if (why) { const like = left.filter((b) => prog(b.mat) === prog(a.mat)); return best < 0 ? `${a.mat}: no mesh ${a.mesh.slice(0, 30)}..., ${like.length} left on that program: ${like.slice(0, 2).map((b) => b.mesh.slice(0, 30))}` : why; } left.splice(best, 1); }
  return left.length ? `${left.length} more now: ${left.map((b) => b.mat).slice(0, 4)}` : '';
}

// ---- both, over one World
export const PAGE = { width: 960, height: 540 }, noisy = new Map(); /* (noisy: what a layer sent though nothing had changed) */
export async function both(ids, F, o, before = () => {}, was = F) { /* (before: ahead of each layer's making, one's and the other's; was: the flight of the one before, where it is another) */
  noisy.clear(); const N = await pageCore(), O = await pageCore(); idsFrom(N.gfx); const L = [], of = (id) => (typeof o?.caster === 'function' ? { ...o, caster: o.caster(id) } : o); for (const id of ids) L.push({ id, now: (before(), await N.layer(now(id), F, of(id))), was: WAS.has(id) ? (before(), await O.layer(WAS.get(id), was, of(id))) : NONE });
  const each = (f) => L.reduce((s, l) => s + f(l.now), 0); return { N, O, L, frame(cam) { const n = each((l) => l.frame({ camera: cam })); for (const l of L) l.was.frame({ camera: cam }); return n; }, again(cam) { const n = each((l) => { const n = l.frame({ camera: cam }); if (n) noisy.set(l.def.id, (noisy.get(l.def.id) || 0) + n); return n; }); for (const l of L) l.was.frame({ camera: cam }); return n; }, on(v) { for (const l of L) l.now.ctx.on = l.was.ctx.on = v; }, end() { for (const l of L) { l.now.end(); l.was.end(); } }, apart: (how) => beside(drawn(O, how), drawn(N, how), how) };
}
// the same, one side alone
export async function one(ids, F, o) {
  noisy.clear(); const N = await pageCore(); idsFrom(N.gfx); const L = [], of = (id) => (typeof o?.caster === 'function' ? { ...o, caster: o.caster(id) } : o); for (const id of ids) L.push({ id, now: await N.layer(now(id), F, of(id)) });
  const each = (f) => L.reduce((s, l) => s + f(l.now), 0); return { N, L, frame(cam) { return each((l) => l.frame({ camera: cam })); }, again(cam) { return each((l) => { const n = l.frame({ camera: cam }); if (n) noisy.set(l.def.id, (noisy.get(l.def.id) || 0) + n); return n; }); }, on(v) { for (const l of L) l.now.ctx.on = v; }, end() { for (const l of L) l.now.end(); } };
}
// '' or what of it isn't finite: where each thing stands, its parameters, its box where it is culled by it
export const finite = (D) => { for (const d of D) if (![...d.m].every(Number.isFinite) || !Object.values(d.par).every((v) => [...v].every(Number.isFinite)) || (d.cull && !d.set && ![...d.box.center, ...d.box.half].every(Number.isFinite))) return `${d.mat}: not finite`; return ''; };
export const cam = new THREE.PerspectiveCamera(60, 1.7, 0.1, 1e5), look = (x, y, z, tx, ty, tz) => { cam.position.set(x, y, z); cam.lookAt(tx, ty, tz); cam.updateMatrixWorld(); };
// what is changed here, put back after (the World is the worker's)
const KEEP = ['opacity', 'emissiveIntensity', 'roughness', 'metalness', 'side', 'alphaTest', 'depthWrite', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'fog', 'toneMapped', 'visible', 'size'];
export function kept(mats, objs) { const M = [...new Set(mats)].map((m) => [m, KEEP.map((k) => m[k]), m.color?.clone(), m.emissive?.clone(), m.map?.offset.clone()]), O = [...new Set(objs)].map((o) => [o, o.visible]), U = ['uLit', 'uProf'].map((k) => [k, BLD_U[k].value.clone()]), n = ['uDay', 'uDark'].map((k) => [k, BLD_U[k].value]);
  return () => { for (const [m, v, c, e, t] of M) { KEEP.forEach((k, i) => { if (v[i] !== undefined) m[k] = v[i]; }); if (c) m.color.copy(c); if (e) m.emissive.copy(e); if (t) m.map.offset.copy(t); } for (const [o, v] of O) o.visible = v; for (const [k, v] of U) BLD_U[k].value.copy(v); for (const [k, v] of n) BLD_U[k].value = v; }; }
// refused, or left once all is let go (the World's pictures go a task later: groundKit.js release)
export async function gone(P) { await new Promise((r) => setTimeout(r)); P.gfx.flush(); return P.C.bad[0] || P.C.left().join(); }
