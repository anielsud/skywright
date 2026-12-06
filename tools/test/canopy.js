// Node suite: the far forest canopy (src/farCanopy.js, #513). Each real place's bake (assets/real/<id>/canopy.bin.gz,
// tools/realworld/canopy.py) decodes, every block meshes (indices in range, no NaN, faces up: the skin is a heightfield),
// and the quadtree a camera picks covers the square past the hand-off radius once: no block drawn twice, none missing.
// A changed bake: python3 tools/realworld/canopy.py nyc lauterbrunnen islands canyon
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { decodeCanopy, blockGeometry, FarCanopy, SPLIT } from '../../src/farCanopy.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const PLACES = ['nyc', 'lauterbrunnen', 'islands', 'canyon'];
export const nodeSuite = { files: ['src/farCanopy.js', 'src/flora.js', 'tools/realworld/canopy.py', 'tools/test/canopy.js'], headless: true };
export function cases() { return PLACES.map((id) => ({ id: 'canopy ' + id, cost: 1 })); }

export async function runCase(c) {
  const id = c.id.split(' ')[1], D = decodeCanopy(new Uint8Array(gunzipSync(readFileSync(REPO + `assets/real/${id}/canopy.bin.gz`)))), H = D.hdr, out = [];
  let bad = [], tris = 0, down = 0;
  for (const [lv, bi, bj, off] of H.blocks) {
    const { g, tris: n } = blockGeometry(D.body, off, H.block, H.res[lv]), P = g.attributes.position.array, Hc = g.attributes.canH.array, I = g.index.array, nv = P.length / 3;
    tris += n;
    if (I.length !== n * 3 || I.some((k) => k >= nv)) bad.push(`${lv},${bi},${bj}: index`);
    if (P.some((v) => !Number.isFinite(v)) || Hc.some((v) => !(v >= 0 && v < 64))) bad.push(`${lv},${bi},${bj}: values`);
    for (let k = 0; k < I.length; k += 3) { // (the raised skin's normal: (b - a) x (c - a), y up for x along i and z along j wound a, c, b)
      const a = I[k] * 3, b = I[k + 1] * 3, q = I[k + 2] * 3, ux = P[b] - P[a], uz = P[b + 2] - P[a + 2], vx = P[q] - P[a], vz = P[q + 2] - P[a + 2];
      if (uz * vx - ux * vz <= 0) down++;
    }
  }
  out.push({ name: `${id}: every block meshes`, ok: !bad.length && tris > 0, why: bad.length ? bad.slice(0, 4).join('; ') : `${H.blocks.length} blocks, ${tris} triangles` });
  out.push({ name: `${id}: every face wound up`, ok: !down, why: `${down} down` });
  // the quadtree from a few cameras: blocks picked don't overlap, and every level-0 block with forest past the hand-off
  // radius is covered by exactly one picked block (itself or an ancestor)
  const F = Object.create(FarCanopy.prototype); Object.assign(F, { H, startR: 3000, top: H.res.length - 1, blocks: new Map(H.blocks.map(([lv, bi, bj, off]) => [lv + ',' + bi + ',' + bj, { lv, bi, bj, off, x0: H.x0 + bi * H.block * H.res[lv], z0: H.z0 + bj * H.block * H.res[lv], s: H.block * H.res[lv] }])) });
  let over = [], miss = [];
  for (const [cx, cz] of [[0, 0], [H.x0 + H.size / 2, H.z0 + H.size / 2], [H.x0 + 1000, H.z0 + H.size - 1000]]) {
    const P = F.pick(cx, cz);
    for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) { const A = P[a], B = P[b]; if (A.x0 < B.x0 + B.s && B.x0 < A.x0 + A.s && A.z0 < B.z0 + B.s && B.z0 < A.z0 + A.s) over.push(`${A.lv},${A.bi},${A.bj} / ${B.lv},${B.bi},${B.bj}`); }
    for (const B of F.blocks.values()) {
      if (B.lv) continue;
      const far = Math.hypot(Math.max(Math.abs(cx - B.x0), Math.abs(cx - B.x0 - B.s)), Math.max(Math.abs(cz - B.z0), Math.abs(cz - B.z0 - B.s)));
      if (far < 3000) continue;
      const n = P.filter((A) => A.x0 <= B.x0 && A.z0 <= B.z0 && A.x0 + A.s >= B.x0 + B.s && A.z0 + A.s >= B.z0 + B.s).length;
      // (the level the quadtree should draw it at: down from the top while the ancestor's nearest point is inside SPLIT)
      let lv = F.top; for (; lv > 0; lv--) { const k = 2 ** lv, s = H.block * H.res[lv], x0 = H.x0 + Math.floor(B.bi / k) * s, z0 = H.z0 + Math.floor(B.bj / k) * s;
        if (Math.hypot(Math.max(x0 - cx, 0, cx - x0 - s), Math.max(z0 - cz, 0, cz - z0 - s)) >= SPLIT[lv]) break; }
      const want = F.blocks.has(lv + ',' + Math.floor(B.bi / 2 ** lv) + ',' + Math.floor(B.bj / 2 ** lv)) ? 1 : 0;
      if (n !== want) miss.push(`${cx},${cz}: ${B.bi},${B.bj} x${n} (want ${want} at level ${lv})`);
    }
  }
  out.push({ name: `${id}: the blocks a camera picks don't overlap`, ok: !over.length, why: over.slice(0, 3).join('; ') || 'none' });
  out.push({ name: `${id}: every forest block past the hand-off drawn at one level`, ok: !miss.length, why: miss.slice(0, 3).join('; ') || 'all' });
  return out;
}
