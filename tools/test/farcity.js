// Node suite: the far city (src/farCity.js, #493). Its bake (assets/real/nyc/farcity.bin.gz) keyed to today's city.bin and
// bake code; every building in it, in the height classes the tall groups draw by (cityBuild.js LEVELS), so the draw
// ranges hand off with no building drawn twice or left out; the boxes to 25 cm.
// A stale bake: node --import ./tools/test/node/setup.mjs tools/bake/farcity.mjs nyc
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { decodeFarCity } from '../bake/farRead.mjs';
import { readRec, LEVELS } from '../../src/cityBuild.js';
import { farCityKey } from '../bake/farcityKey.mjs';
import { FAR, FITS } from './farfile.js';
import { farFits } from '../bake/farcityFits.mjs';
import { farRounded } from '../bake/farPack.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const nodeSuite = { files: ['src/farCity.js', 'tools/bake/farRead.mjs', 'src/realCity.js', 'tools/bake/farcity.mjs', 'tools/bake/farcityFits.mjs', 'tools/bake/farcityKey.mjs', 'tools/bake/farPack.mjs', 'kern/farPack.h', 'tools/test/farfile.js', 'tools/test/farcity.js'], headless: true };
export function cases() { return [{ id: 'far city nyc', cost: 3 }]; }

export async function runCase() {
  const dir = REPO + 'assets/real/nyc/', cityZ = readFileSync(dir + 'city.bin.gz'), F = await decodeFarCity(readFileSync(FAR)), H = F.hdr, out = [];
  const key = farCityKey(cityZ, FITS && readFileSync(FITS));
  out.push({ name: 'farcity.bin.gz baked for today\'s city.bin and bake code', ok: H.key === key, why: H.key === key ? `key ${key}` : `STALE (baked ${H.key}, today ${key}): node --import ./tools/test/node/setup.mjs tools/bake/farcity.mjs nyc${FITS ? ' assets/real/nyc/squares' : ''}` });
  // every tile's buildings by class: city.bin's own (low, tall by its top against LEVELS) against the far city's (a big
  // irregular footprint split into several boxes: at least as many, never fewer)
  const z = gunzipSync(cityZ), hl = z.readUInt32LE(4), C = JSON.parse(z.subarray(8, 8 + hl).toString()), ab = z.buffer.slice(z.byteOffset + 8 + hl, z.byteOffset + z.length), U = new Uint16Array(ab), S = new Int16Array(ab), R = {};
  const fits = farFits(FITS && FITS.slice(0, FITS.lastIndexOf('/')), C, U); /* (a building the new streets leave no room for is in neither) */
  const rows = new Map(H.tiles.map((t) => [t[0] + ',' + t[1], t])); let bad = [];
  for (const t of C.tiles) {
    const f = rows.get(t[0] + ',' + t[1]), n = [0, 0, 0, 0, 0]; let o = t[2];
    for (let r = 0; r < t[3] + t[4]; r++) { readRec(U, S, o, C.q, 0, 0, R); o = R.next; const top = R.top; if (fits && !fits.next(R)) continue; n[r >= t[3] ? 0 : top >= LEVELS[0] ? 4 : top >= LEVELS[1] ? 3 : top >= LEVELS[2] ? 2 : 1]++; }
    if (!f || n.some((v, c) => f[3 + c] < v || (v === 0) !== (f[3 + c] === 0))) bad.push(`${t[0]},${t[1]}: city ${n} far ${f?.slice(3)}`);
  }
  out.push({ name: 'every building in the far city, in its tall group\'s height class', ok: !bad.length && H.city === C.tiles.reduce((s, t) => s + t[3] + t[4], 0), why: bad.length ? bad.slice(0, 5).join('; ') : `${H.tiles.length} tiles, ${H.city} buildings` });
  // the boxes as the file has them (tools/bake/farPack.mjs farRounded): places and sizes to 25 cm, none thinner than a metre, within a quarter turn, the angle in 256 steps of it, or finer for a long one (0.2: its own size was rounded too)
  { const w = F.W, end = H.relief[0][3]; let off = 0, long = 0, thin = Infinity; for (let o = 0; o < end; o += 10) { let s = 64; const r = Math.hypot(w[o + 2], w[o + 3]) / 8; if (r > 90) long++; while (s > 1 && ((r + 0.2) * s) / 2 / 10430 > 0.05) s /= 2; thin = Math.min(thin, w[o + 2], w[o + 3]); if ((w[o] | w[o + 1] | w[o + 2] | w[o + 3]) & 1 || w[o + 4] < 0 || w[o + 4] >= 16384 || w[o + 4] % s) off++; }
    const c = [[0.01, 0.01, 0.05, 40, 3.14159], [5, -5, 300, 9, 1.234567], [1, 2, 8, 6, -0.4]].map(([x, z, hw, hl, t]) => { const r = farRounded(x, z, hw, hl, t), P = (X, Z, W, L, a) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([p, q]) => [X + p * W * Math.cos(a) - q * L * Math.sin(a), Z + p * W * Math.sin(a) + q * L * Math.cos(a)]), A = P(x, z, hw, hl, t), B = P(r[0] / 8, r[1] / 8, r[2] / 8, r[3] / 8, r[4] / 10430); return Math.max(...A.map((p) => Math.min(...B.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))))); });
    out.push({ name: 'boxes to 25 cm, a long one\'s angle finer; none rounded away, no corner of one moved 41 cm', ok: !off && thin >= 4 && long > 100 && c.every((d) => d < 0.41), why: `${end / 10} boxes, ${off} not so, thinnest half ${thin / 8} m, ${long} long; three rounded: ${c.map((d) => d.toFixed(2))} m` }); }
  // a stored file that isn't there, or isn't this game's: no place, and the file is named
  { const { nodeWorld } = await import('./node/world.mjs'), { ownPlace } = await import('../../src/worldK.js'), { finish } = await import('../../src/lentK.js'), { textAt } = await import('../../src/placeK.js'), { skyHow } = await import('../../src/realCity.js');
    const bare = async () => { /* (its World's build begun with no layout) */ const { world: W } = await nodeWorld('nyc', 'low'), E = ownPlace(), d = E.halloc(48) >>> 0; new Float64Array(E.memory.buffer, d, 6).set([10, 5, 0, 7, 0, 0]); E.vlHow(skyHow(W.real)); E.plOpen(W.real.p, 0, d, 0, 8 | 128, 0); E.hfree(d); E.plHas(15); let k; while ((k = E.plStep()) > 0); const m = k ? textAt(E, E.plWhy()) : 'nothing said'; E.plGone(); finish(E); W.dispose(); return m; };
    const L = [[await bare(), 'assets/real/nyc/layout/index.json']], bad = L.filter(([m, f]) => !m.includes(f) || !/missing or was not made/.test(m));
    out.push({ name: 'a stored file missing or another game\'s stops the load, by name', ok: !bad.length, why: (bad.length ? bad : L).map(([m]) => m.slice(0, 160)).join(' | ') }); }
  return out;
}
