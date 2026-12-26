// Two renderers made of maps (pagecore.mjs) beside each other: one that a layer in JavaScript drew into, one that C++ did (tools/test/fxdraw.js, shedk.js). beside(): what is drawn
// is the same, whoever made it and in whatever order. OWN: a material whose meshes aren't compared bit for bit -> how they are: (before, now) -> what is wrong with it, or ''.
import { createHash } from 'node:crypto';
import { pageCore } from './pagecore.mjs';
import { paramsOf } from '../../../src/gfx/matNames.js';
import { layerDefs } from '../../../src/gfx/layers.js';
import { idsFrom } from '../../../src/penIds.js';

export const OWN = new Map();
export const now = (id) => layerDefs().find((d) => d.id === id), hash = (b) => createHash('md5').update(b instanceof ArrayBuffer ? new Uint8Array(b) : new Uint8Array(b.buffer, b.byteOffset, b.byteLength)).digest('hex').slice(0, 12);

// ---- what a renderer shows, each thing drawn as itself: nothing in it of who made it, or in what order
const imageNo = new Map(), idOf = (o) => { if (o.copy) return `${idOf(o.copy.of)}${o.copy.turned ? ' turned' : ' copied'}`; if (!imageNo.has(o)) imageNo.set(o, imageNo.size + 1); return imageNo.get(o); };
const dug = new WeakMap(), digest = (o, f) => { const k = o.writes ?? 0, d = dug.get(o); if (d && d[0] === k) return d[1]; const v = f(o); dug.set(o, [k, v]); return v; };
export const FLOATS = (b) => (b instanceof Float32Array ? b : new Float32Array(b.buffer || b, b.byteOffset || 0, b.byteLength / 4));
const meshSays = (M, own) => digest(M, () => `${M.verts} ${M.nix} ${M.prim} ${M.attrs.map((a) => `${a.slot}:${a.type}:${a.at}/${a.stride} ${own ? '' : hash(M.bufs[a.buf])}`).sort().join(' ')} ${hash(M.ix)}`);
const picSays = (T) => (T.usage & 4 || T.usage === 2 ? `${T.w}x${T.h} f${T.format} l${T.levels} u${T.usage}` : digest(T, () => `${T.w}x${T.h} f${T.format} l${T.levels}${T.mips ? 'm' : ''} ${T.src ? 'c' + idOf(T.src) : T.data ? hash(T.data) : 'nothing in it'}`));
// (a state never said is the material's own)
export function drawn(P) {
  const C = P.C, out = []; for (const d of C.shown()) {
    if (d.set && !d.set.count) continue; const M = C.mesh.get(d.mesh), I = C.mi.get(d.mi), N = new Map(paramsOf(I.name).map(([n, k]) => [k, n])), tex = {}, par = {}, S = I.state || {}, n = d.count === 0xffffffff ? M.nix - d.from : d.count; if (!n) continue;
    for (const [k, t] of Object.entries(I.tex)) { const T = C.tex.get(t), m = N.get(+k); if (m !== 'inst') tex[m] = `${T ? picSays(T) : 'gone'} read ${I.how[k]}`; } for (const [k, v] of Object.entries(I.par)) par[N.get(+k)] = [...v];
    out.push({ mat: I.name, M, mesh: meshSays(M, OWN.has(I.name)), from: d.from, count: n, order: d.order, rank: d.rank ?? 0, bits: d.bits, cull: d.cull, box: d.within ? [...d.within.box] : d.cull ? [...M.box.center, ...M.box.half] : [], m: d.m || [], state: `cull ${S.cull ?? 1} both ${S.both ?? 0} writes ${S.writes ?? (/_blend$/.test(I.name) ? 0 : 1)} tests ${S.tests ?? 1} back ${S.back || '0,0'}`, tex, par, set: d.set && { n: d.set.count, rec: d.set.rec.subarray(0, d.set.count * d.set.texels * 4) } });
  } return out;
}
export const near = (a, b, tol) => a.length === b.length && !a.some((x, i) => !(Math.abs(x - b[i]) <= tol * Math.max(1, Math.abs(x)))), show = (v) => (v?.length > 12 ? `${v.length} numbers` : JSON.stringify(v && [...v].map((x) => +x.toPrecision(6))));
function apart(a, b) {
  if (a.mat !== b.mat) return `${a.mat}, now ${b.mat}`; for (const k of ['from', 'count', 'order', 'rank', 'bits', 'cull', 'state']) if (a[k] !== b[k]) return `${a.mat}: ${k} ${a[k]}, now ${b[k]}`; const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; if (!near(a.m.length ? a.m : I, b.m.length ? b.m : I, 1e-6)) return `${a.mat}: stands at ${show(a.m.slice(12))}, now ${show(b.m.slice(12))}, or turned`;
  for (const k of new Set([...Object.keys(a.tex), ...Object.keys(b.tex)])) if (a.tex[k] !== b.tex[k]) return `${a.mat}: picture ${k} ${a.tex[k]}, now ${b.tex[k]}`; for (const k of new Set([...Object.keys(a.par), ...Object.keys(b.par)])) if (!a.par[k] || !b.par[k] || !near(a.par[k], b.par[k], 2e-6)) return `${a.mat}: ${k} ${show(a.par[k])}, now ${show(b.par[k])}`;
  if (!near(a.box, b.box, 1e-4)) return `${a.mat}: its box ${show(a.box)}, now ${show(b.box)}`; if (!a.set !== !b.set || (a.set && (a.set.n !== b.set.n || !near(a.set.rec, b.set.rec, 1e-6)))) return `${a.mat}: ${a.set?.n} of it, now ${b.set?.n}, or others`; return OWN.get(a.mat)?.(a, b) || '';
}
export function beside(A, B) {
  const left = B.slice(); for (const a of A) { let best = -1, why = 'nothing like it now'; for (let i = 0; i < left.length; i++) { const b = left[i]; if (a.mesh !== b.mesh) continue; const w = apart(a, b); if (!w) { best = i; why = ''; break; } if (best < 0) { best = i; why = w; } } if (why) return best < 0 ? `${a.mat} (${a.count}, ${show(a.m.slice(12))}): ${why}` : why; left.splice(best, 1); }
  return left.length ? `${left.length} more now: ${left.map((b) => b.mat).slice(0, 4)}` : '';
}
export const views = (C) => [...C.view.values()].map((V) => { const T = C.target.get(V.target); return { kind: V.kind, bits: V.bits, asked: V.asked, clear: V.clear, camera: V.camera, on: T && [T.colour, T.depth].map((t) => picSays(C.tex.get(t))).join(' ') }; });
// the frame-wide numbers and the mirrored view
function wide(O, N) {
  for (const [k, v] of O.C.slots || []) { const w = N.C.slots?.get(k); if (!w ? v.some((x) => x) : !near(v, w, 2e-6)) return `slot ${k}: ${show(v)}, now ${show(w)}`; } for (const [k, v] of N.C.slots || []) if (!O.C.slots?.has(k) && v.some((x) => x)) return `slot ${k}: ${show(v)} now`;
  const a = views(O.C), b = views(N.C); if (a.length !== b.length) return `${a.length} views, now ${b.length}`; for (let i = 0; i < a.length; i++) { for (const k of ['kind', 'bits', 'on']) if (a[i][k] !== b[i][k]) return `the mirrored view's ${k}: ${a[i][k]}, now ${b[i][k]}`; for (const k of ['clear', 'camera']) if (!near(a[i][k], b[i][k], 1e-9)) return `the mirrored view's ${k}: ${show(a[i][k])}, now ${show(b[i][k])}`; } return '';
}

// ---- both, over one thing
const turn = () => new Promise((r) => setTimeout(r));
export async function both(ids, was, F, o, oWas = o) {
  const WAS = was.length ? (await import('../ref/airlayers/defs.js')).DEFS : null;
  const N = await pageCore(), O = await pageCore(); idsFrom(N.gfx); const L = [], W = []; for (const id of was) W.push(await O.layer(WAS.get(id), F, oWas)); for (const id of ids) L.push(await N.layer(now(id), F, o)); const nowF = (f) => L.reduce((s, l) => s + f(l), 0);
  return { N, O, L, W, frame(cam) { for (const l of W) { l.def.stream?.(l.ctx, { camera: cam }); O.gfx.flush(); l.frame({ camera: cam }); } return nowF((l) => l.frame({ camera: cam })); }, again: (cam) => nowF((l) => l.frame({ camera: cam })), on(v) { for (const l of [...L, ...W]) l.ctx.on = v; }, park(v) { return nowF((l) => l.park(v)); }, apart: () => beside(drawn(O), drawn(N)) || wide(O, N), end() { for (const l of [...L, ...W]) l.end(); } };
}
// meshes nothing is drawn with
export const unused = (C) => { const used = new Set([...C.draw.values()].map((d) => d.mesh)); return [...C.mesh.keys()].filter((k) => !used.has(k)).length; };
export async function gone(P) { await turn(); P.gfx.flush(); return P.C.bad[0] || P.C.left().join(); }
// OWN: the corners drawn, as near as tol (of 1, or of the number); lists: [buffer, numbers a corner]
export const about = (tol, lists) => (a, b) => { let nv = 0; for (let k = a.from; k < a.from + a.count; k++) nv = Math.max(nv, a.M.ix[k] + 1); for (const [i, w] of lists) { const x = FLOATS(a.M.bufs[i]), y = FLOATS(b.M.bufs[i]); for (let k = 0; k < nv * w; k++) if (!(Math.abs(x[k] - y[k]) <= tol * Math.max(1, Math.abs(x[k])))) return `its corner ${Math.floor(k / w)}, list ${i}: ${x[k]}, now ${y[k]}`; } for (let k = a.from; k < a.from + a.count; k++) if (a.M.ix[k] !== b.M.ix[k]) return `its index ${k}`; return ''; };
