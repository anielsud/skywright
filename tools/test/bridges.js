// Node suite: a city's bridges kept as models (assets/real/<id>/bridges*.bin.gz, src/bridges.js) as the game opens them: every corner a point,
// every level there, the cables, the lights, the cable car's towers and what is solid. (Made by tools/bake/bridges.mjs, on the ground as the old roads' release had it: tag old-roads.)
// And that each hangs by itself: none of the road's own pillars holds its deck up (tools/bake/parts.cpp --bridges leaves them out).
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { LEVELS, bridgesFile, openBridges } from '../../src/bridges.js';
export const nodeSuite = { files: ['src/bridges.js', 'src/realLandmarks.js', 'src/realCity.js', 'assets/real/*/bridges*.bin.gz', 'assets/real/nyc/squares.json', 'tools/bake/parts.cpp'] };
export function cases() { return ['nyc'].flatMap((id) => [true, false].map((low) => ({ id: `${id}${low ? ', Low' : ''}`, place: id, low, cost: 1 }))).concat({ id: 'nyc, pillars', place: 'nyc', pillars: true, cost: 1 }); }
const file = (f) => new URL(`../../assets/real/${f}`, import.meta.url);
// a square's pillars: [x, z, how high their head is]
function pillarsOf(place, a, c, names) {
  const f = file(`${place}/squares/p/${a}_${c}.gz`); if (!existsSync(f)) return []; const b = gunzipSync(readFileSync(f)), base = b.readFloatLE(12), sets = b.readUInt32LE(16), m = b.readUInt32LE(20), at = 28 + sets * 8, L = [];
  const q = [0, 1, 2, 5].map((k) => { const o = new Uint16Array(m); let v = 0; for (let i = 0; i < m; i++) { const w = b[at + k * 2 * m + i] | b[at + (k * 2 + 1) * m + i] << 8; o[i] = v = (v + ((w >> 1) ^ -(w & 1))) & 65535; } return o; }); let i = 0;
  for (let k = 0; k < sets; k++) { const is = /^pier_(?!beam|wing)/.test(names[b.readUInt16LE(28 + k * 8)]), n = b.readUInt32LE(32 + k * 8); for (let j = 0; j < n; j++, i++) if (is) L.push([a * 400 + q[0][i] / 160, c * 400 + q[2][i] / 160, base + q[1][i] / 160 + q[3][i] / 1000]); }
  return L;
}
export async function runCase({ place, low, pillars }) {
  const out = [], say = (name, ok, why = '') => out.push({ name, ok, why });
  const z = await (await fetch(new URL(`../../assets/real/${place}/${bridgesFile(low ? 'low' : 'ultra')}`, import.meta.url))).arrayBuffer(), F = await openBridges(z, low ? 'low' : 'ultra'), G = F.H, sound = (T, o, n) => { const a = F.view(T, o, n); return a.length === n && a.every(Number.isFinite); }, close = (a, b, e) => Math.abs(a - b) <= e;
  if (pillars) {
    const names = JSON.parse(readFileSync(file(`${place}/squares.json`), 'utf8')).names, done = new Map(); let all = 0; const at = (a, c) => { const k = `${a}_${c}`; if (!done.has(k)) { done.set(k, pillarsOf(place, a, c, names)); all += done.get(k).length; } return done.get(k); };
    for (const m of G.meshes.filter((q) => q.p0)) { const [x, y, z_] = m.p0, dx = m.p1[0] - x, dy = m.p1[1] - y, dz = m.p1[2] - z_, l = Math.hypot(dx, dz), under = []; for (let a = Math.floor(Math.min(x, x + dx) / 400) - 1; a <= Math.max(x, x + dx) / 400 + 1; a++) for (let c = Math.floor(Math.min(z_, z_ + dz) / 400) - 1; c <= Math.max(z_, z_ + dz) / 400 + 1; c++) for (const p of at(a, c)) { const t = ((p[0] - x) * dx + (p[1] - z_) * dz) / l / l, off = Math.abs((p[0] - x) * dz - (p[1] - z_) * dx) / l; if (t > 0.01 && t < 0.99 && off < 20 && p[2] > y + dy * t - 12) under.push(p.map(Math.round)); }
      say(`${m.name}: no road pillar under its deck`, !under.length, `${under.length}: ${JSON.stringify(under.slice(0, 3))}`); }
    say('there are pillars elsewhere', all > 200, `${all} in ${done.size} squares`); return out;
  }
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
