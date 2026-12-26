// What a renderer made of maps (pagecore.mjs) is shown, and layers of the page set up to draw into one (tools/test/fxdraw.js, shedk.js).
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
export const views = (C) => [...C.view.values()].map((V) => { const T = C.target.get(V.target); return { kind: V.kind, bits: V.bits, asked: V.asked, clear: V.clear, camera: V.camera, on: T && [T.colour, T.depth].map((t) => picSays(C.tex.get(t))).join(' ') }; });
// ---- the layers ids, set up over F in a renderer of their own
const turn = () => new Promise((r) => setTimeout(r));
export async function set(ids, F, o) {
  const N = await pageCore(); idsFrom(N.gfx); const L = []; for (const id of ids) L.push(await N.layer(now(id), F, o)); const each = (f) => L.reduce((n, l) => n + f(l), 0), draw = (cam) => each((l) => l.frame({ camera: cam }));
  return { N, L, frame: draw, again: draw, on(v) { for (const l of L) l.ctx.on = v; }, park(v) { return each((l) => l.park(v)); }, end() { for (const l of L) l.end(); } };
}
// meshes nothing is drawn with
export const unused = (C) => { const used = new Set([...C.draw.values()].map((d) => d.mesh)); return [...C.mesh.keys()].filter((k) => !used.has(k)).length; };
export async function gone(P) { await turn(); P.gfx.flush(); return P.C.bad[0] || P.C.left().join(); }
