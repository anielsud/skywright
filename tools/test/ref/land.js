// Test reference: the ground's drawing before kern/land.h, as it was in JavaScript (src/gfx/layers/groundKit.js: the features a box needs, the outputs,
// the parameters; layout.js: a block's chunks laid end to end; lotPaving.js: the paving's angles; src/farfield.js: which sectors a camera sees).
import * as THREE from 'three';
import { TUBES } from '../../../src/shaders.js';
import { wbK } from '../../../src/airK.js';
import { vals } from '../../../src/gfx/layers/groundKit.js';
import { morton } from '../../../src/gfx/layers/pieces.js';
import { lookU } from '../../../src/matLook.js';
const NEED = { T: 1, R: 2, S: 4, E: 8, C: 16 }, NT = NEED.T, NE = NEED.E, NC = NEED.C;
// the features a terrain drawable needs: U, its material's uniforms (a three material's userData.U, or a tile's stand-in);
// b, its world box [x0, y0, z0, x1, y1, z1]. Each test is the fragment program's own condition taken over the box
export function terrainNeed(U, b) {
  let n = 0; const tb = TUBES.tubeBox.value, ty = TUBES.tubeY.value;
  if (TUBES.tubeN.value > 0 && b[0] < tb.z && b[3] > tb.x && b[2] < tb.w && b[5] > tb.y && b[1] < ty.y && b[4] > ty.x) n |= NT;
  if ((U.rockK?.value?.w ?? 0) > 0) n |= NEED.R;
  if ((U.shadowOn?.value ?? 0) > 0) n |= NEED.S;
  const s = U.satHiR?.value; /* (satColor: satHi alone where e >= 0.01, its uv 1% inside every edge) */
  if (!s || !(s.z > 0) || b[0] < s.x + 0.01 / s.z || b[3] > s.x + 0.99 / s.z || b[2] < s.y + 0.01 / s.z || b[5] > s.y + 0.99 / s.z) n |= NE;
  const c = U.coverR?.value; if (c && c.z > 0 && b[0] < c.x + 1 / c.z && b[3] > c.x && b[2] < c.y + 1 / c.z && b[5] > c.y) n |= NC;
  return n;
}
const NS = NEED.S, ALL = 31;
const LADDER = {
  terrain_low: [['terrain_low_lean_nc', 0], ['terrain_low_lean', NC], ['terrain_low_lean_m', NC | NE | NT], ['terrain_low_lean_s', NC | NE | NT | NS], ['terrain_low_lean_f', ALL]],
  terrain_low_rot: [['terrain_low_rot_lean', NC], ['terrain_low_rot_lean_m', NC | NE | NT], ['terrain_low_rot_lean_s', NC | NE | NT | NS], ['terrain_low_rot_lean_f', ALL]],
  /* (#642 ultra ground: the layout ground in a city with its lots' paving, quality.js GROUNDS; no `_f`: a place with rock bands takes terrain_low_rot's) */
  terrain_low_rot_pave: [['terrain_low_rot_pave', NC], ['terrain_low_rot_pave_m', NC | NE | NT], ['terrain_low_rot_pave_s', NC | NE | NT | NS]],
  terrain_low_detail: [['terrain_low_detail_lean', NC], ['terrain_low_detail_lean_m', NC | NE | NT], ['terrain_low_detail_lean_s', NC | NE | NT | NS], ['terrain_low_detail_lean_f', ALL]],
  terrain_low_layout: [['terrain_low_layout_lean_nc', 0], ['terrain_low_layout_lean', NC], ['terrain_low_layout_lean_m', NC | NE | NT], ['terrain_low_layout_lean_s', NC | NE | NT | NS], ['terrain_low_layout_lean_f', ALL]],
};
export function groundPick(fam, need) { const L = LADDER[fam]; for (const [o, has] of L) if ((need & ~has) === 0) return o; return L[L.length - 1][0]; }
const GROUND_U = [['satSun', 3], ['satCliff', 4], ['satWB', 4], ['satHiR', 4], ['rockK', 4], ['rockSun', 4], ['rockRim', 4], ['rockCliff', 4], ['rockOpt', 4], ['rockShd', 4], ['rockLit', 4], ['rockVeg', 4], ['rockFace', 4]];
const v = (U, k, n) => vals(U[k]?.value, n);
// the ground_real parameters (params/ground_real.params) from a material's uniforms
const wb = (a) => (a[0] *= wbK[0], a[1] *= wbK[1], a[2] *= wbK[2], a); /* (#642 ultra ground: the white balance of the light as drawn, airK.js; 1 at Low) */
export const groundParams = (U) => [...GROUND_U.map(([k, n]) => [k, k === 'satWB' ? wb(v(U, k, n)) : v(U, k, n)]), ['sat', [U.satGain?.value ?? 1, U.satDeshade?.value ?? 0, U.satDetail?.value ?? 0, 0]]];
// a terrain material's parameters: U, its uniforms; em, its emissive
export const terrainParams = (U, em, win) => [['emissive', vals(em || new THREE.Color(0, 0, 0), 3)], ['tTile', [...vals(U.tOrig.value, 2), U.tSpan.value, U.shadowOn.value]], ['sTile', [...vals(U.sOrig.value, 2), U.sSpan.value, TUBES.tubeN.value]],
  ['skipRect', vals(U.skipRect.value, 4)], ['tubeBox', vals(TUBES.tubeBox.value, 4)], ['tubeY', vals(TUBES.tubeY.value, 2)], ['satFarR', v(U, 'satFarR', 4)], ['coverR', vals(U.coverR.value, 3)], ['layWin', win], ...groundParams(U)];
const u = (U, k, d) => U[k]?.value ?? d, col3 = (c, k = 1) => [c.r * k, c.g * k, c.b * k], uniOf = (m) => ({ ...(m.userData?.U || {}), ...lookU(m) });
// a baked street's (layout.js Sink.params): kind walk, track, or a road's
export function streetParams(kind, mat, win, gf = null) {
  const U = uniOf(mat), gp = groundParams(U), em = col3(mat.emissive || { r: 0, g: 0, b: 0 }, mat.emissiveIntensity ?? 1), uGF = [gf ?? u(U, 'uGF', 1)];
  if (kind === 'walk') return [['emissive', em], ['rA', [u(U, 'rRegion', 0), u(U, 'rWear', 0), u(U, 'rLay', 0), u(U, 'rLW', 0)]], ['rB', [u(U, 'rYellow', 0), u(U, 'rLit', 0), u(U, 'rCity', 0), u(U, 'rLamp', 0)]], ['rDash', vals(u(U, 'rDash', null), 4)], ['rTint', u(U, 'rTint', null) ? vals(U.rTint.value, 3) : [1, 1, 1]], ['uGF', uGF], ['layWin', win], ['rough', [mat.roughness, mat.metalness]], ...gp];
  if (kind === 'track') { const ps = u(U, 'pSize', { x: 1, y: 1 }); return [['emissive', em], ['pTint', vals(u(U, 'pTint', null), 3)], ['gTint', vals(u(U, 'gTint', null), 3)], ['pShape', [ps.x, ps.y, u(U, 'pVary', 0), u(U, 'pJoint', 0)]], ['rLamp', [u(U, 'rLamp', 0)]], ['uGF', uGF], ...gp]; }
  return [['diffuse', col3(mat.color)], ['emissive', em], ['uYellow', [u(U, 'uYellow', 0)]], ['uGF', uGF], ['rough', [mat.roughness, mat.metalness]], ...gp];
}
// a road's ribbon's (roads.js params)
export function ribbonParams(kind, mat, win) {
  const U = mat.userData?.U || {}, base = [['emissive', vals(mat.emissive || { r: 0, g: 0, b: 0 }, 3)], ['uGF', [1]], ['layWin', win], ...groundParams(U)];
  if (kind === 'path') { const ps = u(U, 'pSize', { x: 1, y: 1 }); return [...base, ['pTint', vals(u(U, 'pTint', null), 3)], ['gTint', vals(u(U, 'gTint', null), 3)], ['pShape', [ps.x, ps.y, u(U, 'pVary', 0), u(U, 'pJoint', 0)]], ['rLamp', [u(U, 'rLamp', 0)]]]; }
  const rough = kind === 'shoulder' ? [1, 0] : kind === 'walk' ? [mat.roughness ?? 0.85, 0] : [0.93, 0];
  return [...base, ['rA', [u(U, 'rRegion', 0), u(U, 'rWear', 0), u(U, 'rLay', 0), u(U, 'rLW', 0)]], ['rB', [u(U, 'rYellow', 0), u(U, 'rLit', 0), u(U, 'rCity', 0), u(U, 'rLamp', 0)]], ['rDash', vals(u(U, 'rDash', null), 4)], ['rTint', kind === 'shoulder' ? vals(u(U, 'gTint', null), 3) : u(U, 'rTint', null) ? vals(U.rTint.value, 3) : [1, 1, 1]], ['rough', rough]];
}
/* chunks' triangles laid together by their squares (Z order over all of them, as pieces.js orders a mesh's): list [{ idx, base (its vertices'
   first in the whole), pc (its pieces) }], written into out from at; -> { end, pc: the pieces there } (a square is one chunk's: chunks are
   whole numbers of squares) */
export function lay(list, out, at) {
  const Q = []; let mx = Infinity, mz = Infinity; for (const e of list) for (const p of e.pc) { Q.push([0, e, p]); if (p.sq[0] < mx) mx = p.sq[0]; if (p.sq[1] < mz) mz = p.sq[1]; }
  for (const q of Q) q[0] = morton(q[2].sq[0] - mx, q[2].sq[1] - mz); Q.sort((a, b) => a[0] - b[0]); const pc = [];
  for (const [, e, p] of Q) { const { idx, base } = e, end = p.offset + p.count; pc.push({ offset: at, count: p.count, box: p.box }); for (let i = p.offset; i < end; i++) out[at++] = idx[i] + base; }
  return { end: at, pc };
}
// a block's coarse chunks laid end to end (layout.js Sink.part, surf): list, their parts of one name, or their surfaces
export function joinPart(list, tarmac) {
  if (list.length === 1) { const p = list[0], A = {}; for (const k in p.attrs) A[k] = p.attrs[k][0]; return { pos: p.pos, nrm: p.nrm, idx: p.idx, A, tab: p.rec, pc: p.pc }; }
  let nv = 0, ni = 0, rows = 0, o = 0, row = 0; const A = {}; for (const p of list) { nv += p.pos.length / 3; ni += p.idx.length; rows += p.rec?.h || 0; }
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), idx = new (nv > 65535 ? Uint32Array : Uint16Array)(ni), tab = tarmac ? { table: new Float32Array(2040 * rows * 4), w: 2040, h: rows } : null; for (const k in list[0].attrs) A[k] = new Float32Array(nv * list[0].attrs[k][1]);
  const base = []; for (const p of list) { const n = p.pos.length / 3; base.push(o); pos.set(p.pos, o * 3); nrm.set(p.nrm, o * 3);
    for (const k in A) { const [X, size] = p.attrs[k]; if (k === 'rid' && row) { const b = row * 102, D = A.rid; for (let i = 0; i < n; i++) D[o + i] = X[i] + b; } else A[k].set(X, o * size); }
    if (tarmac) { const r = p.rec; for (let y = 0; y < r.h; y++) tab.table.set(r.table.subarray(y * r.w * 4, (y + 1) * r.w * 4), (row + y) * 2040 * 4); row += r.h; }
    o += n; }
  const a = lay(list.map((p, i) => ({ idx: p.idx, base: base[i], pc: p.pc[0] })), idx, 0), b = lay(list.map((p, i) => ({ idx: p.idx, base: base[i], pc: p.pc[1] })), idx, a.end); return { pos, nrm, idx, A, tab, pc: [a.pc, b.pc, [], []] };
}
export function joinSurf(list) {
  if (list.length === 1) return list[0]; let nv = 0, ni = 0, o = 0, at = 0; for (const s of list) { nv += s.ang.length; for (let q = 0; q < s.groups.length; q += 3) ni += s.groups[q + 1]; }
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), ang = new Float32Array(nv), idx = new Uint32Array(ni), groups = [], pc = [], base = [];
  for (const s of list) { base.push(o); pos.set(s.pos, o * 3); nrm.set(s.nrm, o * 3); ang.set(s.ang, o); o += s.ang.length; }
  for (let mi = 0; mi < 5; mi++) { const L = []; list.forEach((s, k) => { for (let q = 0; q < s.groups.length; q += 3) if (s.groups[q + 2] === mi) L.push({ idx: s.idx, base: base[k], pc: s.pc[q / 3] }); }); if (!L.length) continue; const r = lay(L, idx, at); groups.push(at, r.end - at, mi); pc.push(r.pc); at = r.end; }
  return { pos, nrm, ang, idx, groups, pc };
}
const SNAP = 6 * Math.PI / 180, Q = Math.PI / 2, BIN = 90;
const SEEN = []; /* (the session's angles, 0..90 degrees, a quarter turn the same: the pattern's axes; first the most used of the chunk that brought it) */
const near = (a) => { for (const s of SEEN) { const d = Math.abs(a - s); if (Math.min(d, Q - d) < SNAP) return s; } return null; };
export function snapAngles(ang, pos, idx) {
  const bins = new Float64Array(BIN), out = new Float32Array(ang.length), of = new Map();
  for (let t = 0; t + 2 < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    bins[Math.min(BIN - 1, Math.floor(ang[a] / Q * BIN))] += Math.abs((pos[b * 3] - pos[a * 3]) * (pos[c * 3 + 2] - pos[a * 3 + 2]) - (pos[c * 3] - pos[a * 3]) * (pos[b * 3 + 2] - pos[a * 3 + 2])); }
  let m = 0; for (let i = 1; i < BIN; i++) if (bins[i] > bins[m]) m = i;
  for (let i = 0; i < ang.length; i++) if (Math.floor(ang[i] / Q * BIN) === m) { if (near(ang[i]) === null) SEEN.push(ang[i]); break; }
  for (let i = 0; i < ang.length; i++) { const a = ang[i]; let s = of.get(a); if (s === undefined) { s = near(a); if (s === null) SEEN.push((s = a)); of.set(a, s); } out[i] = s; }
  return out;
}
// the far terrain's index ranges for a camera (farfield.js cull): S: { start, count, box, total }
const SECTORS = 64, _fr = new THREE.Frustum(), _pv = new THREE.Matrix4();
export function farCull(S, cam, part) {
  _fr.setFromProjectionMatrix(_pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const v = []; let any = false;
  for (let s = 0; s < SECTORS; s++) any = (v[s] = S.count[s] > 0 && _fr.intersectsBox(S.box[s]) ? 1 : 0) || any; if (!any) return [0, 0];
  let best = 0, bestEnd = 0, run = 0; for (let q = 0; q < 2 * SECTORS; q++) { if (v[q % SECTORS]) run = 0; else if (++run > best && run <= SECTORS) { best = run; bestEnd = q % SECTORS; } }
  const a = best ? (bestEnd + 1) % SECTORS : 0, b = best ? (bestEnd - best + SECTORS) % SECTORS : SECTORS - 1, end = (s) => S.start[s] + S.count[s];
  if (a <= b) return part ? [0, 0] : [S.start[a], end(b) - S.start[a]]; return part ? [0, end(b)] : [S.start[a], S.total - S.start[a]];
}
