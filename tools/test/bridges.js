// Node suite: a city's bridges kept as models (assets/real/<id>/bridges*.bin.gz, src/bridges.js) are what tools/bake/bridges.mjs makes of today's
// network, ground and builders (whole steps may round either way on another machine: one apart is the same). Failed: run tools/bake/bridges.mjs.
import { worldAt } from './node/world.mjs';
import { bridgesOf, PLACES } from '../bake/bridges.mjs';
import { LEVELS, STREAMS, bridgesFile, openBridges } from '../../src/bridges.js';
export const nodeSuite = { files: ['src/bridges.js', 'src/realLandmarks.js', 'src/realCity.js', 'src/cityBuild.js', 'tools/bake/bridge*.mjs', 'kern/squares.h', 'assets/real/*/squares.json', 'assets/real/*/squares/n/*', 'assets/real/*/squares/f/*', 'assets/real/*/bridges*.bin.gz', 'assets/real/*/net.bin.gz', 'assets/real/*/osm.json', 'assets/real/*/hi.bin.gz', 'assets/landmarks/liberty.glb'] };
export function cases() { return PLACES.flatMap((id) => [true, false].map((low) => ({ id: `${id}${low ? ', Low' : ''}`, place: id, low, world: id, cost: 6 }))); }
const KIND = { pos: Int16Array, tan: Int16Array, uv: Uint16Array, col: Uint8Array, atl: Uint8Array };
// a stream's largest step apart (a normal's: either way round is the same turn; its step is one in 127)
function apart(k, a, b) {
  if (a.length !== b.length) return Infinity; let w = 0;
  if (k !== 'tan') { for (let i = 0; i < a.length; i++) w = Math.max(w, Math.abs(a[i] - b[i])); return w; }
  for (let i = 0; i < a.length; i += 4) { let p = 0, q = 0; for (let j = 0; j < 4; j++) { p = Math.max(p, Math.abs(a[i + j] - b[i + j])); q = Math.max(q, Math.abs(a[i + j] + b[i + j])); } w = Math.max(w, Math.min(p, q) / 400); }
  return w;
}
const near = (a, b, e) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= e);
export async function runCase({ place, low }) {
  const { world } = await worldAt(place), now = await bridgesOf(world, low, place), out = [], say = (name, ok, why = '') => out.push({ name, ok, why });
  const z = await (await fetch(new URL(`../../assets/real/${place}/${bridgesFile(low ? 'low' : 'ultra')}`, import.meta.url))).arrayBuffer(), F = await openBridges(z, low ? 'low' : 'ultra'), H = now.H, G = F.H;
  const at = (T, o, n) => new T(now.body.buffer.slice(now.body.byteOffset + o, now.body.byteOffset + o + n * T.BYTES_PER_ELEMENT));
  say('the same bridges', H.meshes.map((m) => `${m.name} ${m.n} ${m.c}`).join() === G.meshes.map((m) => `${m.name} ${m.n} ${m.c}`).join() && H.pq === G.pq, `${G.meshes.length} meshes`);
  if (!out[0].ok) return out;
  H.meshes.forEach((m, i) => { const g = G.meshes[i], n = m.n.at(-1) * 4; let why = ''; for (const [k, w] of STREAMS) { const T = KIND[k], c = (n * w) / T.BYTES_PER_ELEMENT, d = apart(k, at(T, m.at[k], c), F.view(T, g.at[k], c)); if (d > 1) why += `${k} ${d} apart; `; }
    if (!near(m.box, g.box, 1) || (m.p0 && !(near(m.p0, g.p0, 0.01) && near(m.p1, g.p1, 0.01)))) why += 'its box or line; ';
    /* (what the file holds, not how it was made: every corner a point, an opaque colour, a unit turn, and no quad larger than a bridge has) */
    const it = F.items[i], [pos, tan, , col] = F.mesh(it).buffers; let bad = 0, big = 0; for (let v = 0; v < pos.length; v += 4) { if (pos[v + 3] !== 1 || col[v + 3] !== 255 || Math.abs(Math.hypot(tan[v], tan[v + 1], tan[v + 2], tan[v + 3]) / 32767 - 1) > 0.001) bad++; if (v % 16) for (let k = 0; k < 3; k++) big = Math.max(big, Math.abs(pos[v + k] - pos[v - (v % 16) + k])); }
    if (bad) why += `${bad} corners that are none; `; if (big / G.pq > 200) why += `a quad ${big / G.pq} m across; `; say(`${m.name}: its mesh`, !why, why || `${n / 2} triangles`); });
  { let w = H.cables.length === G.cables.length ? '' : 'their number'; if (!w) H.cables.forEach((c, i) => { const g = G.cables[i], v = c.n[1], T = v > 65535 ? Uint32Array : Uint16Array; if (`${c.n} ${c.i}` !== `${g.n} ${g.i}` || !near(at(T, c.ix, c.i[1]), F.view(T, g.ix, c.i[1]), 0)) { w = `${i}: corners`; return; }
    for (const [k, s, e] of [['pos', 3, 0.005], ['nor', 3, 1e-3], ['col', 4, 1e-4]]) if (!near(at(Float32Array, c[k], v * s), F.view(Float32Array, g[k], v * s), e)) w = `${i}: ${k}`; }); say('the cables', !w, w || `${G.cables.length}`); }
  for (const [name, keys] of [['lines', [['at', 0.005]]], ['lights', [['pos', 0.005], ['col', 1e-4]]]]) { const a = H[name], b = G[name]; if (!a && !b) continue; say(`the ${name}`, !!a && !!b && a.n === b.n && keys.every(([k, e]) => near(at(Float32Array, a[k], a.n * 3), F.view(Float32Array, b[k], a.n * 3), e)), `${b?.n}`); }
  say('the cable car’s towers', JSON.stringify(H.towers) === JSON.stringify(G.towers) && G.towers?.length === 3, JSON.stringify(G.towers));
  say('what is solid', H.boxes.length === G.boxes.length && H.boxes.every((b, i) => near(b, G.boxes[i], 0.005)), `${G.boxes.length} boxes`);
  // each tier's levels: what a bridge draws far off, near and at it, and that every corner it asks for is there
  for (const [q, want] of low ? [['low', [0, 0, 0, 0]]] : [['medium', [0, 0, 0, 0]], ['high', [LEVELS.all, LEVELS.near, LEVELS.high, LEVELS.high]], ['ultra', [LEVELS.all, LEVELS.near, LEVELS.close, LEVELS.closest]]]) {
    const B = await openBridges(z, q), it = B.items[0], m = it.m, M = B.mesh(it), got = (q === 'ultra' ? [9000, 5000, 2000, 100] : [9000, 3000, 1000, 100]).map((d) => { let k = 0; for (const [far, l] of B.reach) if (d - (M.halfW || 0) < far) k = l; return M.counts[k]; }); /* (as kern/things.h levels: tools/test/structk.js) */
    say(`${q}: a bridge's levels`, got.join() === want.map((l) => m.n[l] * 6).join() && Math.max(...got) <= M.vertices / 4 * 6 && M.buffers[0].length === M.vertices * 4, got.map((x) => x / 3).join());
  }
  return out;
}
