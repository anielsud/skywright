// Node suite: the far forest canopy (kern/canopy.h, src/farCanopy.js, #513) as a renderer ends up with it (tapecore.js). Each real place's bake
// (assets/real/<id>/canopy.bin.gz, tools/realworld/canopy.py) from a dozen cameras: the blocks shown cover the square past the hand-off radius once, each
// at the level its distance says; every block meshes as its bytes say (its heights, the canopy's, no cell left out or over a cliff, faces up); one
// not made yet keeps what it replaces; it sinks; nothing is left behind. A changed bake: python3 tools/realworld/canopy.py nyc lauterbrunnen islands canyon
import { show } from '../../src/showK.js';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { decodeCanopy, FarCanopy } from '../../src/farCanopy.js';
import { TapeCore } from './tapecore.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const PLACES = ['nyc', 'lauterbrunnen', 'islands', 'canyon'], SPLIT = [0, 3500, 6000], R0 = 3000;
export const nodeSuite = { files: ['kern/canopy.h', 'kern/pen.h', 'src/farCanopy.js', 'src/flora.js', 'src/gfx/pen.js', 'tools/realworld/canopy.py', 'tools/test/tapecore.js', 'tools/test/canopy.js'], headless: true };
export function cases() { return PLACES.map((id) => ({ id: 'canopy ' + id, cost: 1 })); }

export async function runCase(c) {
  const id = c.id.split(' ')[1], D = decodeCanopy(new Uint8Array(gunzipSync(readFileSync(REPO + `assets/real/${id}/canopy.bin.gz`)))), H = D.hdr, out = [], bad = {}, b = (k, w) => { if (w) bad[k] ||= w; }, B = H.block, V = B + 1, nv = V * V;
  const world = { loc: { id }, real: { gain: 1 }, group: { add() {} } }, F = new FarCanopy(world, D, R0), C = new TapeCore(), mats = () => TapeCore.mats(['canopy_low']).canopy_low; F.hold(C.ctx(), mats()); const { pen } = F.line;
  const blocks = new Map(H.blocks.map(([lv, bi, bj, off]) => { const s = B * H.res[lv]; return [`${lv},${bi},${bj}`, { lv, bi, bj, off, s, x0: H.x0 + bi * s, z0: H.z0 + bj * s }]; })), of = new Map(); for (const q of blocks.values()) of.set(`${Math.fround(q.x0)} ${Math.fround(q.z0)} ${Math.fround(q.s / 2)}`, q);
  const frame = (x, z, on = true, sink = 0, most = 1e9) => { F.frame(x, z, on, sink, most); show().frame(pen.ctx.gfx); return C.shown().map((d) => { const q = of.get(`${d.m[12]} ${d.m[14]} ${C.mesh.get(d.mesh).box.center[0]}`); if (!q) b('cover', 'a mesh that is no block'); return { ...d, ...q }; }); };
  const lap = (a, q) => a.x0 < q.x0 + q.s && q.x0 < a.x0 + a.s && a.z0 < q.z0 + q.s && q.z0 < a.z0 + a.s, seen = new Set(); let tris = 0, top = H.res.length - 1;
  const cams = [[0, 0], [H.x0 + H.size / 2, H.z0 + H.size / 2], [H.x0 + 1000, H.z0 + H.size - 1000]]; for (let k = 0; k < 9; k++) cams.push([H.x0 + H.size * ((k % 3) + 0.5) / 3, H.z0 + H.size * (Math.floor(k / 3) + 0.5) / 3]);
  for (const [cx, cz] of cams) {
    const P = frame(cx, cz); for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) if (lap(P[i], P[j])) b('over', `${P[i].lv},${P[i].bi},${P[i].bj} / ${P[j].lv},${P[j].bi},${P[j].bj}`);
    for (const q of blocks.values()) {
      if (q.lv || Math.hypot(Math.max(Math.abs(cx - q.x0), Math.abs(cx - q.x0 - q.s)), Math.max(Math.abs(cz - q.z0), Math.abs(cz - q.z0 - q.s))) < R0) continue;
      const n = P.filter((A) => A.x0 <= q.x0 && A.z0 <= q.z0 && A.x0 + A.s >= q.x0 + q.s && A.z0 + A.s >= q.z0 + q.s).length;
      // (the level the quadtree should draw it at: down from the top while the ancestor's nearest point is inside SPLIT)
      let lv = top; for (; lv > 0; lv--) { const k = 2 ** lv, s = B * H.res[lv], x0 = H.x0 + Math.floor(q.bi / k) * s, z0 = H.z0 + Math.floor(q.bj / k) * s; if (Math.hypot(Math.max(x0 - cx, 0, cx - x0 - s), Math.max(z0 - cz, 0, cz - z0 - s)) >= SPLIT[lv]) break; }
      const want = blocks.has(`${lv},${Math.floor(q.bi / 2 ** lv)},${Math.floor(q.bj / 2 ** lv)}`) ? 1 : 0; if (n !== want) b('cover', `${cx},${cz}: ${q.bi},${q.bj} x${n} (want ${want} at level ${lv})`);
    }
    for (const d of P) {
      if (seen.has(d.mesh)) continue; seen.add(d.mesh); const M = C.mesh.get(d.mesh), pos = new Float32Array(M.bufs[0]), can = new Float32Array(M.bufs[1]), col = new Float32Array(M.bufs[2]), I = M.ix, at = `${d.lv},${d.bi},${d.bj}`, res = H.res[d.lv];
      let o = d.off; const mask = D.body.subarray(o, o + B * B); o += B * B; o += o & 1; const gr = new Int16Array(D.body.buffer, D.body.byteOffset + o, nv); o += nv * 2; const ch = D.body.subarray(o, o + nv);
      for (let k = 0; k < nv; k++) if (pos[k * 3] !== (k % V) * res || pos[k * 3 + 1] !== gr[k] / 4 || pos[k * 3 + 2] !== Math.floor(k / V) * res || can[k] !== ch[k] / 4 || !(col[k * 3] >= 0 && col[k * 3 + 1] >= 0 && col[k * 3 + 2] <= 1.01)) { b('mesh', `${at}: point ${k}`); break; }
      let cells = 0; for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const a = j * V + i, g = [gr[a], gr[a + 1], gr[a + V], gr[a + V + 1]]; cells += mask[j * B + i] && Math.max(...g) - Math.min(...g) <= 1.2 * res * 4 ? 1 : 0; }
      if (I.length !== cells * 6 || d.count < I.length || I.some((k) => k >= nv)) b('mesh', `${at}: ${I.length / 6} cells, not ${cells}`); tris += I.length / 3;
      for (let k = 0; k < nv; k++) for (let q = 0; q < 3; q++) if (Math.abs(pos[k * 3 + q] - M.box.center[q]) > M.box.half[q] + 0.01 || (q === 1 && pos[k * 3 + 1] + can[k] > M.box.center[1] + M.box.half[1])) b('mesh', `${at}: outside its box`);
      for (let k = 0; k < I.length; k += 3) { const a = I[k] * 3, e = I[k + 1] * 3, q = I[k + 2] * 3; if ((pos[e + 2] - pos[a + 2]) * (pos[q] - pos[a]) - (pos[e] - pos[a]) * (pos[q + 2] - pos[a + 2]) <= 0) { b('up', `${at}: triangle ${k / 3}`); break; } }
    }
  }
  // a mesh a frame: what the new ones replace stays till they are in
  { const G = new FarCanopy(world, D, R0), C2 = new TapeCore(); G.hold(C2.ctx(), mats()); const p2 = G.line.pen; const go = (x, z, n) => { G.frame(x, z, true, 0, n); show().frame(p2.ctx.gfx); return C2.shown().length; };
    const [x, z] = cams[1], n = go(x, z, 1e9), few = go(x + 6000, z, 0), later = go(x + 6000, z, 1e9); b('late', !n || !few || few > n ? `${n}, then ${few}, then ${later}` : C2.bad[0]); p2.drop(); if (C2.left().length) b('late', 'something left'); G.let(); G.dispose(); }
  { const s = frame(...cams[1], true, 30); b('sink', s.some((d) => d.m[13] !== -30) ? 'not sunk' : frame(...cams[1], false, 60).length ? 'still shown' : ''); }
  pen.drop(); const L = C.left(); F.dispose(); const held = F.p; F.let(); b('left', C.bad[0] || (L.length ? `${L.length} left behind` : '') || (!held || F.p ? 'freed while a layer had it, or never' : ''));
  const add = (k, name, ok) => out.push({ name: `${id}: ${name}`, ok: !bad[k], why: bad[k] || ok || '' });
  add('mesh', 'every block meshes as its bytes say', `${seen.size} of ${H.blocks.length} blocks, ${tris} triangles`); add('up', 'every face wound up'); add('over', "the blocks a camera picks don't overlap"); add('cover', 'every forest block past the hand-off drawn at one level', `${cams.length} cameras`);
  add('late', 'one not made yet keeps what it replaces'); add('sink', 'it sinks, and goes'); add('left', 'nothing refused, nothing left behind'); if (!tris) out.push({ name: `${id}: something drawn`, ok: false, why: 'nothing' }); return out;
}
