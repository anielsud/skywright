// Node suite: the far city (src/farCity.js, #493). Its bake (assets/real/nyc/farcity.bin.gz) keyed to today's city.bin and
// bake code; every building in it, in the height classes the tall groups draw by (cityBuild.js LEVELS), so the draw
// ranges hand off with no building drawn twice or left out; the boxes' and the relief's faces wound to face out.
// A stale bake: node --import ./tools/test/node/setup.mjs tools/bake/farcity.mjs nyc
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { FAR_CITY } from '../../src/farCity.js';
import { decodeFarCity, withFar } from './ref/place/startFiles.js';
import { boxGeometry, reliefGeometry, ReliefBuild, facing } from './ref/farcity.js'; /* (kern/horizon.h makes the same: tools/test/horizonk.js) */
import { readRec, LEVELS } from '../../src/cityBuild.js';
import { farCityKey } from '../bake/farcityKey.mjs';
import { FAR, FITS } from './farfile.js';
import { farFits } from '../bake/farcityFits.mjs';
import { farRounded } from '../bake/farPack.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const nodeSuite = { files: ['src/farCity.js', 'tools/test/ref/farcity.js', 'src/realCity.js', 'tools/bake/farcity.mjs', 'tools/bake/farcityFits.mjs', 'tools/bake/farcityKey.mjs', 'tools/bake/farPack.mjs', 'kern/farPack.h', 'tools/test/farfile.js', 'tools/test/farcity.js'], headless: true };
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
  // faces out: each box triangle's normal away from its box's middle (walls) or up (roofs); relief tops up, walls level
  const tri = (P, I, k) => { const v = [0, 1, 2].map((q) => new THREE.Vector3().fromBufferAttribute(P, I[k + q])); return { n: v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize(), c: v[0].add(v[1]).add(v[2]).divideScalar(3) }; };
  const T = H.tiles.reduce((a, t) => (t[3] + t[4] + t[5] + t[6] + t[7] > a[3] + a[4] + a[5] + a[6] + a[7] ? t : a)), nb = T[3] + T[4] + T[5] + T[6] + T[7];
  const g = boxGeometry(F.W, [[T[2], nb, 0, 0]], 0, 0), P = g.attributes.position, I = g.index.array; let wrong = 0;
  for (let b = 0; b < nb; b++) {
    const mid = new THREE.Vector3(); for (let k = 0; k < 8; k++) mid.add(new THREE.Vector3().fromBufferAttribute(P, b * 8 + k)); mid.divideScalar(8);
    for (let k = b * 30; k < b * 30 + 30; k += 3) { const { n, c } = tri(P, I, k); if (k - b * 30 >= 24 ? n.y < 0.99 : n.dot(c.sub(mid)) <= 0) wrong++; }
  }
  const rg = H.relief.find((r) => r[0] === 0 && r[4] > 100), gs = FAR_CITY.G * H.tile, rgeo = reliefGeometry(F.W, rg, FAR_CITY.RES[0], H.x0, H.z0, gs), RI = rgeo.index.array, fo = rgeo.userData.fo, RP = rgeo.attributes.position; let rw = 0, cut = 0;
  for (let k = 0; k < RI.length; k += 3) { const up = tri(RP, RI, k).n.y; if (k >= fo[2] && k < fo[3] ? up < 0.99 : Math.abs(up) > 0.01) rw++; }
  // (the walls left out of a camera's draw range (facing) all face away from it: cameras round the group and over it)
  const gx = H.x0 + rg[1] * gs, gz = H.z0 + rg[2] * gs, m = new THREE.Mesh(rgeo); m.position.set(gx + gs / 2, 0, gz + gs / 2); m.scale.setScalar(1 / 8); m.updateMatrixWorld();
  for (const [cx, cz] of [[-3000, gs / 2], [gs + 3000, gs / 2], [gs / 2, -3000], [gs / 2, gs + 3000], [-2000, -2000], [gs + 2000, gs + 2000], [gs / 2, gs / 2]]) {
    const cam = new THREE.Vector3(gx + cx, 600, gz + cz); facing(m, cam, gx, gz, gs); const { start, count } = rgeo.drawRange;
    for (let k = 0; k < RI.length; k += 3) { if (k >= start && k < start + count) continue; const { n, c } = tri(RP, RI, k); c.applyMatrix4(m.matrixWorld); if (n.dot(cam.clone().sub(c)) > 0) cut++; }
  }
  // a block of 4 x 4 groups' level 2 in one mesh (FarCity blocks): the same triangles as each group's own mesh, and its
  // facing ranges leave out only walls facing away
  const L2 = H.relief.filter((r) => r[0] === 2), cnt = new Map(); for (const r of L2) { const k = (r[1] >> 2) + ',' + (r[2] >> 2); cnt.set(k, (cnt.get(k) || 0) + r[4] + r[5]); }
  const bk = [...cnt].sort((a, b) => b[1] - a[1])[0][0], rgs = L2.filter((r) => (r[1] >> 2) + ',' + (r[2] >> 2) === bk), [bi, bj] = bk.split(',').map((v) => 4 * v);
  const world = (geo, x, z, a = 0, n = geo.index.count) => { const Pp = geo.attributes.position, Ii = geo.index.array, o = []; for (let k = a; k < a + n; k += 3) o.push([0, 1, 2].map((q) => [Pp.getX(Ii[k + q]) / 8 + x, Pp.getY(Ii[k + q]) / 8, Pp.getZ(Ii[k + q]) / 8 + z].map((v) => v.toFixed(1)).join(' ')).join('|')); return o; };
  const sep = rgs.flatMap((r) => world(reliefGeometry(F.W, r, FAR_CITY.RES[2], H.x0, H.z0, gs), H.x0 + r[1] * gs + gs / 2, H.z0 + r[2] * gs + gs / 2)).sort();
  const RB = new ReliefBuild(F.W, rgs, FAR_CITY.RES[2], H.x0, H.z0, gs, 4); RB.step(() => true); const bg = RB.geometry(), bx = H.x0 + bi * gs, bz = H.z0 + bj * gs, bs = 4 * gs;
  const mrg = world(bg, bx + bs / 2, bz + bs / 2).sort(), same = sep.length === mrg.length && sep.every((t, i) => t === mrg[i]);
  const bm = new THREE.Mesh(bg); bm.position.set(bx + bs / 2, 0, bz + bs / 2); bm.scale.setScalar(1 / 8); bm.updateMatrixWorld(); const BI = bg.index.array, BP = bg.attributes.position; let bcut = 0, bwrong = 0;
  for (let k = 0; k < BI.length; k += 3) { const up = tri(BP, BI, k).n.y; if (k >= bg.userData.fo[2] && k < bg.userData.fo[3] ? up < 0.99 : Math.abs(up) > 0.01) bwrong++; }
  for (const [cx, cz] of [[-5000, bs / 2], [bs + 5000, bs / 2], [bs / 2, -5000], [bs / 2, bs + 5000], [-4000, -4000], [bs + 4000, bs + 4000]]) {
    const cam = new THREE.Vector3(bx + cx, 600, bz + cz); facing(bm, cam, bx, bz, bs); const { start, count } = bg.drawRange;
    for (let k = 0; k < BI.length; k += 3) { if (k >= start && k < start + count) continue; const { n, c } = tri(BP, BI, k); c.applyMatrix4(bm.matrixWorld); if (n.dot(cam.clone().sub(c)) > 0) bcut++; }
  }
  // (a block's groups each at its own level, as FarCity's blocks are made: r null, each group's level's cells)
  const mix = new Map(); for (const r of H.relief) { const k = r[1] + ',' + r[2]; if ((r[1] >> 2) + ',' + (r[2] >> 2) === bk) mix.set(k, [...(mix.get(k) || []), r]); }
  const mrgs = [...mix.values()].map((rs, i) => rs[i % rs.length]), lvs = new Set(mrgs.map((r) => r[0])), MB = new ReliefBuild(F.W, mrgs, null, H.x0, H.z0, gs, 4); MB.step(() => true);
  const msep = mrgs.flatMap((r) => world(reliefGeometry(F.W, r, FAR_CITY.RES[r[0]], H.x0, H.z0, gs), H.x0 + r[1] * gs + gs / 2, H.z0 + r[2] * gs + gs / 2)).sort(), mmrg = world(MB.geometry(), bx + bs / 2, bz + bs / 2).sort();
  out.push({ name: 'a block of relief groups at different levels in one mesh: their triangles', ok: lvs.size > 1 && msep.length === mmrg.length && msep.every((t, i) => t === mmrg[i]), why: `${mrgs.length} groups at levels ${[...lvs]}, ${mmrg.length} triangles (${msep.length} apart)` });
  out.push({ name: 'a block of relief groups in one mesh: their triangles, faces out, facing ranges', ok: same && !bcut && !bwrong && rgs.length > 1, why: `${rgs.length} groups, ${mrg.length} triangles (${sep.length} apart${same ? ', the same' : ', DIFFERENT'}), ${bwrong} wrong way, ${bcut} facing the camera left out` });
  out.push({ name: 'boxes and relief face out; walls left out of a draw range face away', ok: !wrong && !rw && !cut, why: `${nb * 10} box triangles (${wrong} wrong), ${RI.length / 3} relief triangles (${rw} wrong, ${cut} facing the camera left out)` });
  // a stored file that isn't there, or isn't this game's: no place, and the file is named
  { const { nodeWorld } = await import('./node/world.mjs'), { WorldK } = await import('../../src/worldK.js'), { textAt } = await import('../../src/placeK.js'), said = async (f) => { try { await f(); return 'nothing said'; } catch (e) { return e.message; } }, city = { hdr: C }, loc = { id: 'nyc' }, bare = async () => { /* (a city asked for in a World without the layout) */ const was = globalThis.SKY_LAYOUT; globalThis.SKY_LAYOUT = false; let W; try { W = (await nodeWorld('nyc', 'low')).world; } finally { if (was === undefined) delete globalThis.SKY_LAYOUT; else globalThis.SKY_LAYOUT = was; } const { E } = WorldK.of(W), m = E.skNew(0, 0, 0) ? 'nothing said' : textAt(E, E.plWhy()); W.dispose(); return m; }, short = { hdr: { ...C, tiles: C.tiles.slice(1) } };
    const L = [[await said(() => withFar({ city }, { id: 'nowhere' })), 'assets/real/nowhere/farcity.bin.gz'], [await said(() => withFar({ city: short }, loc)), 'assets/real/nyc/farcity.bin.gz'], [await bare(), 'assets/real/nyc/layout/index.json']], bad = L.filter(([m, f]) => !m.includes(f) || !/missing or was not made/.test(m));
    out.push({ name: 'a stored file missing or another game\'s stops the load, by name', ok: !bad.length, why: (bad.length ? bad : L).map(([m]) => m.slice(0, 160)).join(' | ') }); }
  return out;
}
