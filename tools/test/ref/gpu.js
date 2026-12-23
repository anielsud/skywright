// The city builder's meshes as the render core has them (kern/cityOut.h bufsOut, splitTo; kern/cityTall.h meshOut), made from the
// JavaScript reference's plain arrays (src/cityBuild.js MeshW, src/tallAssemble.js) with the drawing layer's old conversions.
import { quats } from '../../../src/gfx/quats.js';

// position with w = 1, the tangent quaternion, uv, colour with the wall cut's shade (none: 255), atlas, damage (0; the stack rank)
export function bufs(a, n, rank = null) {
  const position = new Int16Array(n * 4), color = new Uint8Array(n * 4), dmg = new Uint8Array(n * 4);
  for (let v = 0; v < n; v++) { for (let k = 0; k < 3; k++) { position[v * 4 + k] = a.position[v * 3 + k]; color[v * 4 + k] = a.color[v * 3 + k]; } position[v * 4 + 3] = 1; color[v * 4 + 3] = a.sh ? a.sh[v] : 255; if (rank) dmg[v * 4 + 1] = rank[v]; }
  return { position, normal: quats(a.normal, 0, n, new Int8Array(n * 4)), uv: a.uv, color, atl: a.atl, dmg };
}
export const named = (M) => ({ position: M.pos, normal: M.nor, uv: M.uv, color: M.col, atl: M.atl, ...(M.sh ? { sh: M.sh } : {}) }); // (a writer's)
const plain = (atl, I, t) => atl[I[t] * 4] < 64 && atl[I[t + 1] * 4] < 64 && atl[I[t + 2] * 4] < 64;
// a list's plain triangles first, then the rest, each kind in its order; np: the plain ones' indices
export function split(atl, I) {
  const p = [], c = []; for (let t = 0; t + 2 < I.length; t += 3) (plain(atl, I, t) ? p : c).push(I[t], I[t + 1], I[t + 2]);
  const J = new I.constructor(I.length); J.set(p); J.set(c, p.length); return { J, np: p.length };
}
// a cell's buildings (po: each one's main and late runs in I, from base) by piece: what each piece's runs are once split, its box
function pieces(P, w, f) {
  const n = new Set(P.piece).size, off = new Uint32Array(n * w), box = new Float32Array(n * 6); let k = -1, any = false;
  for (let b = 0; b < P.n; b++) {
    if (!b || P.piece[b] !== P.piece[b - 1]) { k++; any = false; f(off.subarray(k * w, k * w + w), b, true); } else f(off.subarray(k * w, k * w + w), b, false);
    if (!P.off[b * 4 + 1]) continue; const B = P.box.subarray(b * 6, b * 6 + 6), o = box.subarray(k * 6, k * 6 + 6);
    if (!any) o.set(B); else for (let q = 0; q < 3; q++) { o[q] = Math.min(o[q], B[q]); o[q + 3] = Math.max(o[q + 3], B[q + 3]); } any = true;
  }
  return { n, off, box };
}
// one of a tall group's meshes (tallAssemble.js assembleTall)
export function tallMesh(m) {
  const { dmg, ...a } = m.a, X = m.X.slice(), { nq, ...o } = m;
  const cells = m.cells.map((c) => {
    const { main, lv, parts: P, fparts: F, ...r } = c, L = m.X.subarray(c.base, c.base + c.n), { J, np } = split(a.atl, L); X.set(J, c.base); let p = c.base, q = c.base + np;
    r.np = np; r.parts = pieces(P, 4, (w, b, first) => { if (P.off[b * 4 + 3]) throw new Error('a tall building with late indices'); const s = P.off[b * 4], n = P.off[b * 4 + 1], k = split(a.atl, L.subarray(s, s + n)).np; if (first) { w[0] = p; w[2] = q; } w[1] += k; w[3] += n - k; p += k; q += n - k; });
    if (F) r.fparts = pieces(F, 2, (w, b, first) => { if (first) w[0] = c.fb + F.off[b * 4]; w[1] += F.off[b * 4 + 1]; });
    return r;
  });
  return { ...o, a: bufs(a, m.n, m.rank), X, cells };
}
