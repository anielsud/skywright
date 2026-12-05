// Node suite: the far city (src/farCity.js, #493). Its bake (assets/real/nyc/farcity.bin.gz) keyed to today's city.bin and
// bake code; every building in it, in the height classes the tall groups draw by (cityBuild.js LEVELS), so the draw
// ranges hand off with no building drawn twice or left out; the boxes' and the relief's faces wound to face out.
// A stale bake: node --import ./tools/test/node/setup.mjs tools/bake/farcity.mjs nyc
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { decodeFarCity, boxGeometry, reliefGeometry, facing, FAR_CITY } from '../../src/farCity.js';
import { readRec, LEVELS } from '../../src/cityBuild.js';
import { farCityKey } from '../bake/farcityKey.mjs';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const nodeSuite = { files: ['src/farCity.js', 'src/realCity.js', 'tools/bake/farcity.mjs', 'tools/bake/farcityKey.mjs', 'tools/test/farcity.js'], headless: true };
export function cases() { return [{ id: 'far city nyc', cost: 3 }]; }

export async function runCase() {
  const dir = REPO + 'assets/real/nyc/', cityZ = readFileSync(dir + 'city.bin.gz'), F = decodeFarCity(gunzipSync(readFileSync(dir + 'farcity.bin.gz'))), H = F.hdr, out = [];
  const key = farCityKey(cityZ);
  out.push({ name: 'farcity.bin.gz baked for today\'s city.bin and bake code', ok: H.key === key, why: H.key === key ? `key ${key}` : `STALE (baked ${H.key}, today ${key}): node --import ./tools/test/node/setup.mjs tools/bake/farcity.mjs nyc` });
  // every tile's buildings by class: city.bin's own (low, tall by its top against LEVELS) against the far city's (a big
  // irregular footprint split into several boxes: at least as many, never fewer)
  const z = gunzipSync(cityZ), hl = z.readUInt32LE(4), C = JSON.parse(z.subarray(8, 8 + hl).toString()), ab = z.buffer.slice(z.byteOffset + 8 + hl, z.byteOffset + z.length), U = new Uint16Array(ab), S = new Int16Array(ab), R = {};
  const rows = new Map(H.tiles.map((t) => [t[0] + ',' + t[1], t])); let bad = [];
  for (const t of C.tiles) {
    const f = rows.get(t[0] + ',' + t[1]), n = [t[4], 0, 0, 0, 0]; let o = t[2];
    for (let r = 0; r < t[3]; r++) { readRec(U, S, o, C.q, 0, 0, R); o = R.next; n[R.top >= LEVELS[0] ? 4 : R.top >= LEVELS[1] ? 3 : R.top >= LEVELS[2] ? 2 : 1]++; }
    if (!f || n.some((v, c) => f[3 + c] < v || (v === 0) !== (f[3 + c] === 0))) bad.push(`${t[0]},${t[1]}: city ${n} far ${f?.slice(3)}`);
  }
  out.push({ name: 'every building in the far city, in its tall group\'s height class', ok: !bad.length && H.city === C.tiles.reduce((s, t) => s + t[3] + t[4], 0), why: bad.length ? bad.slice(0, 5).join('; ') : `${H.tiles.length} tiles, ${H.city} buildings` });
  // faces out: each box triangle's normal away from its box's middle (walls) or up (roofs); relief tops up, walls level
  const tri = (P, I, k) => { const v = [0, 1, 2].map((q) => new THREE.Vector3().fromBufferAttribute(P, I[k + q])); return { n: v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize(), c: v[0].add(v[1]).add(v[2]).divideScalar(3) }; };
  const T = H.tiles.reduce((a, t) => (t[3] + t[4] + t[5] + t[6] + t[7] > a[3] + a[4] + a[5] + a[6] + a[7] ? t : a)), nb = T[3] + T[4] + T[5] + T[6] + T[7];
  const g = boxGeometry(F.W, [[T[2], nb, 0, 0]], 0, 0), P = g.attributes.position, I = g.index.array; let wrong = 0;
  for (let b = 0; b < nb; b++) {
    const mid = new THREE.Vector3(); for (let k = 0; k < 8; k++) mid.add(new THREE.Vector3().fromBufferAttribute(P, b * 12 + k)); mid.divideScalar(8);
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
  out.push({ name: 'boxes and relief face out; walls left out of a draw range face away', ok: !wrong && !rw && !cut, why: `${nb * 10} box triangles (${wrong} wrong), ${RI.length / 3} relief triangles (${rw} wrong, ${cut} facing the camera left out)` });
  return out;
}
