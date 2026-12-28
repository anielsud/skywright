// Node suite: a city's bridges kept as models (assets/real/<id>/bridges*.bin.gz, src/bridges.js) as the game opens them: every corner a point,
// every level there, the cables, the lights, the cable car's towers and what is solid. (Made by tools/bake/bridges.mjs, on the ground as the old roads' release had it: tag old-roads.)
import { LEVELS, bridgesFile, openBridges } from '../../src/bridges.js';
export const nodeSuite = { files: ['src/bridges.js', 'src/realLandmarks.js', 'src/realCity.js', 'assets/real/*/bridges*.bin.gz'] };
export function cases() { return ['nyc'].flatMap((id) => [true, false].map((low) => ({ id: `${id}${low ? ', Low' : ''}`, place: id, low, cost: 1 }))); }
export async function runCase({ place, low }) {
  const out = [], say = (name, ok, why = '') => out.push({ name, ok, why });
  const z = await (await fetch(new URL(`../../assets/real/${place}/${bridgesFile(low ? 'low' : 'ultra')}`, import.meta.url))).arrayBuffer(), F = await openBridges(z, low ? 'low' : 'ultra'), G = F.H, sound = (T, o, n) => { const a = F.view(T, o, n); return a.length === n && a.every(Number.isFinite); }, close = (a, b, e) => Math.abs(a - b) <= e;
  say('its bridges', G.meshes.length >= 10 && new Set(G.meshes.map((m) => m.name)).size === G.meshes.length && G.meshes.every((m) => m.box.every(Number.isFinite) && (!m.p0 || Math.hypot(m.p1[0] - m.p0[0], m.p1[2] - m.p0[2]) > 50)), `${G.meshes.length} meshes`);
  G.meshes.forEach((m, i) => { const n = m.n.at(-1) * 4; let why = '';
    /* (what the file holds, not how it was made: every corner a point, an opaque colour, a unit turn, and no quad larger than a bridge has) */
    const it = F.items[i], [pos, tan, , col] = F.mesh(it).buffers; let bad = 0, big = 0; for (let v = 0; v < pos.length; v += 4) { if (pos[v + 3] !== 1 || col[v + 3] !== 255 || Math.abs(Math.hypot(tan[v], tan[v + 1], tan[v + 2], tan[v + 3]) / 32767 - 1) > 0.001) bad++; if (v % 16) for (let k = 0; k < 3; k++) big = Math.max(big, Math.abs(pos[v + k] - pos[v - (v % 16) + k])); }
    if (bad) why += `${bad} corners that are none; `; if (big / G.pq > 200) why += `a quad ${big / G.pq} m across; `; say(`${m.name}: its mesh`, !why, why || `${n / 2} triangles`); });
  if (!low) { const w = G.cables.findIndex((c) => { const v = c.n[1], I = F.view(v > 65535 ? Uint32Array : Uint16Array, c.ix, c.i[1]); return !(I.length === c.i[1] && I.every((q) => q < v) && sound(Float32Array, c.pos, v * 3) && sound(Float32Array, c.nor, v * 3) && sound(Float32Array, c.col, v * 4)); }); say('the cables', w < 0 && G.cables.length > 3, `${G.cables.length}, wrong: ${w}`); }
  for (const [name, keys] of low ? [['lines', ['at']]] : [['lights', ['pos', 'col']]]) { const b = G[name]; say(`the ${name}`, b?.n > 100 && keys.every((k) => sound(Float32Array, b[k], b.n * 3)), `${b?.n}`); }
  say('the cable car’s towers', G.towers?.length === 3 && G.towers.every((t) => t.every(Number.isFinite) && t[2] > 40), JSON.stringify(G.towers));
  say('what is solid', G.boxes.length > 20 && G.boxes.every((b) => b.length === 9 && b.every(Number.isFinite) && b[3] > 0 && close(Math.hypot(b[5], b[6]), 1, 1e-4)), `${G.boxes.length} boxes`);
  // each tier's levels: what a bridge draws far off, near and at it, and that every corner it asks for is there
  for (const [q, want] of low ? [['low', [0, 0, 0, 0]]] : [['medium', [0, 0, 0, 0]], ['high', [LEVELS.all, LEVELS.near, LEVELS.high, LEVELS.high]], ['ultra', [LEVELS.all, LEVELS.near, LEVELS.close, LEVELS.closest]]]) {
    const B = await openBridges(z, q), it = B.items[0], m = it.m, M = B.mesh(it), got = (q === 'ultra' ? [9000, 5000, 2000, 100] : [9000, 3000, 1000, 100]).map((d) => { let k = 0; for (const [far, l] of B.reach) if (d - (M.halfW || 0) < far) k = l; return M.counts[k]; }); /* (as kern/things.h levels: tools/test/structk.js) */
    say(`${q}: a bridge's levels`, got.join() === want.map((l) => m.n[l] * 6).join() && Math.max(...got) <= M.vertices / 4 * 6 && M.buffers[0].length === M.vertices * 4, got.map((x) => x / 3).join());
  }
  return out;
}
