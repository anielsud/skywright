// Test reference: the near city's choices before kern/town.h (src/realCity.js levels, update, relStream), as they were in JavaScript,
// over plain numbers: groups { x, z, lv, cells: [{ box, far }], furn }, furniture { box, tank }.
export const boxD = (B, c) => Math.hypot(Math.max(B[0] - c.x, 0, c.x - B[3]), Math.max(B[1] - c.y, 0, c.y - B[4]), Math.max(B[2] - c.z, 0, c.z - B[5]));
// what each thing draws from cam: g.n (its own drawable's indices), g.from, g.one (its far cells as one), c.near, c.far, f.on, f.lod
export function levels(T, cam, farD, set) {
  const nl = T.levelD.length, lod = (f) => { f.lod = f.tank && boxD(f.box, cam) ** 2 > T.furnFar ** 2; };
  for (const g of T.groups) {
    const d = Math.hypot(g.x - cam.x, g.z - cam.z) - T.groupR, near = d <= T.levelD[nl - 1], fs = g.cells.filter((c) => near && c.hasFar && boxD(c.box, cam) > farD);
    g.one = set && fs.length >= 2; if (g.one) g.set = fs.map((c) => g.cells.indexOf(c));
    for (const c of g.cells) { const far = fs.includes(c); c.near = near && !far; c.far = far && !g.one; }
    for (const f of g.furn) { f.on = near && d <= T.furnD; lod(f); }
    g.from = near ? 1 : d > T.levelD[0] ? 4 : d > T.levelD[1] ? 3 : 2;
    g.n = 0; if (!near) for (let k = 0; k < nl; k++) if (d > T.levelD[nl - 1 - k]) g.n = g.lv[nl - 1 - k];
  }
  for (const f of T.furn) lod(f);
}
// the low tiles wanted from cam, nearest first, and those let go
export function plan(T, tiles, cam) {
  const want = [], out = []; for (const t of tiles) { const d = Math.max(0, Math.hypot(t.x - cam.x, t.z - cam.z) - T.tileR); if (d < T.lowR) { if (!t.in) want.push([d, t.k]); } else if (d > T.lowR + 600 && t.in) out.push(t.k); }
  return [want.sort((a, b) => a[0] - b[0]).map((w) => w[1]), out];
}
// a cell's relief: the level of each of its buildings from cam, had: its squares' levels now (null: none made)
export const REL_SUB = 125, REL_HYST = 0.25;
export function squares(c) {
  const m = new Map(); c.sq = c.b.map((b) => { if (!b.F2 || b.raised) return null; const p = b.P[0], k = Math.floor(p[0] / REL_SUB) + ',' + Math.floor(p[1] / REL_SUB); let u = m.get(k); if (!u) m.set(k, (u = { box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] })); const B = u.box;
    for (const q of b.P) { B[0] = Math.min(B[0], q[0]); B[2] = Math.min(B[2], q[1]); B[3] = Math.max(B[3], q[0]); B[5] = Math.max(B[5], q[1]); } B[1] = Math.min(B[1], b.yFloor - 1); B[4] = Math.max(B[4], b.wTop + 1); return u; }); c.subs = [...m.values()];
}
const relIn = (D, k, d, had) => D[k - 1] !== undefined && d < D[k - 1] * (had ? 1 + REL_HYST : 1);
export function relief(T, c, cam) { // (c.lv: made; each square's u.lv what it has, u.want what it is to have)
  const d = boxD(c.box, cam); if (!relIn(T.relD, 1, d, c.lv)) return false;
  for (const u of c.subs) { const e = boxD(u.box, cam); u.want = relIn(T.relD, 3, e, u.lv >= 3) ? 3 : relIn(T.relD, 2, e, u.lv >= 2) ? 2 : 1; } return true;
}
