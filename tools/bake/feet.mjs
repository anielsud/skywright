#!/usr/bin/env node
/* Where a building that stands over a road tunnel ends: at that tunnel's roof, not 3 m down in the ground as any other's walls do (they hung across the lanes, and stood right across a mouth):
     node --import ./tools/test/node/setup.mjs tools/bake/feet.mjs assets/real/nyc/squares
   After looks.mjs, before farcity.mjs and the index (the squares and the index of them must be there: it asks the game's own ground): written into <squares>/buildings.gz as the base of a building that is no
   piece, or under 0 of one that is (kern/cityBuild.h foot), in cm over the middle of its ground. Run again, it does the same again.
   Asked every 0.7 m round its outline: is that in a tunnel, and how high is the ceiling. It ends at the highest of them; but one that has lower land under it elsewhere, not by the mouth
   (there the front's own wall and the cutting's stand under it), keeps its walls down to that,
   unless it is one over a road whose walls would then mostly stand across its lanes */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { readRec } from '../../src/cityBuild.js';
import { CityFits } from '../../src/cityFits.js';
import { NONE, fitsBytes, joined, split } from './fitCols.mjs';
import { read } from '../test/fixtures/ways.js';
import { settle, worldAt } from '../test/node/world.mjs';

const dir = process.argv[2]; if (!dir) { console.error('usage: node --import ./tools/test/node/setup.mjs tools/bake/feet.mjs <squares folder>'); process.exit(2); }
const G = 2, OVER = 8, GONE = 16, BASE = 2048, LOOK = 32768, PLAIN = 16384, NEAR = 24, CELL = 16, STEP = 0.7, UP = 0.05, MOUTH = 14;
const city = gunzipSync(readFileSync(fileURLToPath(new URL('../../assets/real/nyc/city.bin.gz', import.meta.url)))), hl = city.readUInt32LE(4), H = JSON.parse(city.subarray(8, 8 + hl)), at0 = city.byteOffset + 8 + hl, U = new Uint16Array(city.buffer.slice(at0, at0 + ((city.length - 8 - hl) & ~1))), S = new Int16Array(U.buffer);
const file = `${dir}/buildings.gz`, F = new CityFits(new Uint8Array(readFileSync(file)), file).of(H), fits = H.tiles.map((_, i) => split(F, i)), { world: w } = await worldAt('nyc'), E = w.squares.E, r = E.halloc(56) >>> 0, o = E.halloc(64) >>> 0;
const roof = (x, y, z) => { new Float64Array(E.memory.buffer, r, 7).set([x, y, z, 0, 1, 0, 60]); return E.squareRay(r, 0, o) ? y + new Float64Array(E.memory.buffer, o, 1)[0] : null; };
// the lanes that run under the ground: their points, by cells
const idx = JSON.parse(readFileSync(`${dir}/../squares.json`)), deep = new Map(), key = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL), lamp = idx.names.indexOf('tunnel_lamp'), lit = [];
for (let i = 0; i < idx.p.length; i += 2) { const k = `${idx.p[i]}_${idx.p[i + 1]}`, b = gunzipSync(readFileSync(`${dir}/p/${k}.gz`)); for (let s = 0; s < b.readUInt32LE(16); s++) if (b.readUInt16LE(28 + s * 8) === lamp) { lit.push([idx.p[i], idx.p[i + 1]]); break; } }
for (const [a, c] of lit) { let q; try { q = read(readFileSync(`${dir}/t/${a}_${c}.gz`)); } catch { continue; } settle(w, (a + 0.5) * 400, (c + 0.5) * 400); for (const p of [...q.lanes, ...q.turns]) for (let k = 0; k + 1 < p.length; k++) { const A = p[k], B = p[k + 1], l = Math.hypot(B[0] - A[0], B[2] - A[2]); for (let s = 0; s < l; s += 3) { const [x, y, z] = [0, 1, 2].map((e) => A[e] + (B[e] - A[e]) * s / l); if (E.squareTunnel(x, z, y + 0.5)) { const K = key(x, z); if (!deep.has(K)) deep.set(K, []); deep.get(K).push([x, y, z]); } } } }
const near = (x, z) => { let b = null, d = NEAR ** 2; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const p of deep.get(key(x + i * CELL, z + j * CELL)) || []) { const e = (p[0] - x) ** 2 + (p[2] - z) ** 2; if (e < d) { d = e; b = p; } } return b; };
let set = 0, was = 0; const said = [];
H.tiles.forEach((t, i) => {
  const cx = H.x0 + (t[0] + 0.5) * H.tile, cz = H.z0 + (t[1] + 0.5) * H.tile; let any = false; for (let a = cx - H.tile; a <= cx + H.tile && !any; a += CELL) for (let c = cz - H.tile; c <= cz + H.tile && !any; c += CELL) any = deep.has(key(a, c)); if (!any) return;
  let at = t[2]; for (let k = 0; k < t[3] + t[4]; k++) {
    const R = readRec(U, S, at, H.q, cx, cz, {}); at = R.next; const f = fits[i][k], part = R.flags & 1, own = f && f.m & BASE ? f.c[6].readInt32LE(0) / 100 : null; if ((f && f.m & GONE) || (part && (own !== null && own >= 0 ? own : R.mh) > 0.5)) continue;
    const g = f && f.m & G ? [f.c[1].readInt16LE(0), f.c[1].readInt16LE(2)].map((v) => v / (f.m & PLAIN ? 100 : 4)) : [0, 0], g0 = R.g0 + g[0], gm = (g0 + R.g1 + g[1]) / 2, P = R.P; let ceil = -Infinity, across = 0; const land = [], away = []; if (!P.some((p, a) => { const q = P[(a + 1) % P.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 15)); for (let s = 0; s < n; s++) if (near(p[0] + (q[0] - p[0]) * s / n, p[1] + (q[1] - p[1]) * s / n)) return true; return false; })) continue;
    settle(w, P[0][0], P[0][1]); for (let a = 0; a < P.length; a++) { const p = P[a], q = P[(a + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); for (let s = 0; s < l; s += STEP) { const x = p[0] + (q[0] - p[0]) * s / l, z = p[1] + (q[1] - p[1]) * s / l, d = near(x, z); if (d && E.squareTunnel(x, z, d[1] + 0.5)) { const h = roof(x, d[1] + 1, z); if (h !== null) { ceil = Math.max(ceil, h); if (Math.hypot(d[0] - x, d[2] - z) < 2) { across++; if (process.env.SAY) console.log('across', x.toFixed(1), d[1].toFixed(1), z.toFixed(1)); } } } else { const h = w.groundAt(x, z, g0 + 8).h; land.push(h); if (!d || Math.hypot(d[0] - x, d[2] - z) > MOUTH) away.push(h); } } }
    if (own !== null && (!part || own < 0)) { was++; f.m &= ~BASE; f.c[0] = Buffer.from([f.m & 255, f.m >> 8]); f.c[6] = Buffer.alloc(0); } if (!(ceil > g0 - 3)) continue; /* (deep under it) */
    land.sort((a, b) => a - b); const low = away.filter((h) => h < ceil - 0.3).length, y = low < 4 || (across > low / 2 && f && f.m & OVER) ? ceil + UP : Math.min(ceil + UP, g0), b = Math.round((y - gm) * 100); if (part && b >= 0) { said.push(`${cx.toFixed()}: a piece over a tunnel left as it is`); continue; }
    const e = fits[i][k] || (fits[i][k] = { m: NONE.m, c: NONE.c.map((q) => Buffer.from(q)) }); e.m |= BASE; e.c[0] = Buffer.from([e.m & 255, e.m >> 8]); e.c[6] = Buffer.alloc(4); e.c[6].writeInt32LE(b, 0); set++; said.push(`${P[0].map((v) => v.toFixed()).join()}: g0 ${g0}, ceiling ${ceil.toFixed(1)}, ${low} low, ${across} across a lane, land ${land[0]?.toFixed(1)} to ${land.at(-1)?.toFixed(1)}, ends at ${y.toFixed(1)}${e.m & OVER ? ', over a road' : ''}${part ? ', a piece' : ''}`);
  }
});
const parts = fits.map((L) => (L.some(Boolean) ? joined(L) : Buffer.alloc(0))), tiles = parts.flatMap((p, i) => [p.length, F.hdr.tiles[i * 3 + 1], F.hdr.tiles[i * 3 + 2]]); writeFileSync(file, fitsBytes(F.hdr, parts, tiles));
console.log(said.join('\n')); console.log(`${set} buildings end at the roof of the tunnel under them (${was} did before)`); process.exit(0);
