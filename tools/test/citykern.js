// Node suite: the compiled city builder (kern/city.cpp, src/jobsK.js) over New York at Low: a sample of the tall groups and of
// the low tiles is built without a refusal, into cells with vertices in them and every number finite, and a city let go of
// gives back all its memory.
import { tapeOf } from '../../src/setbackTapes.js';
import { worldAt } from './node/world.mjs';
import { Runner, inPlace, forget, GROUND } from '../../src/jobsK.js';
import './cityTalk.js';
import { oldCity } from './cityLook.js';
import { tapeFlat } from './ref/cityKern.js';
import { pack } from '../../src/numPack.js';
import { readRec } from '../../src/cityBuild.js';

export const nodeSuite = { files: ['kern/common.h', 'kern/city.cpp', 'kern/cityNum.h', 'kern/cityMesh.h', 'kern/cityOut.h', 'kern/citySetback.h', 'kern/cityRelief.h', 'kern/cityTall.h', 'kern/cityFar.h', 'kern/cityBuild.h', 'kern/shapes.h', 'vendor/kern/build.js', 'kern/build.cpp', 'src/buildK.js', 'tools/test/ref/cityKern.js', 'src/jobsK.js', 'src/cityBuild.js', 'src/setback.js', 'src/relief.js', 'src/facades.js', 'src/tallAssemble.js', 'src/numPack.js', 'tools/test/citykern.js'], headless: true };
export function cases() { return [{ id: 'nyc', cost: 10 }]; }

// every tall group's records, tallest first (as realCity.js buildTall)
export async function groupsOf() {
  const C = await oldCity((await worldAt('nyc')).world), by = new Map(), R = {};
  for (const t of C.tiles.values()) {
    if (!t.nTall) continue; const k = Math.floor(t.i / 2) + ',' + Math.floor(t.j / 2), [cx, cz] = C.tileCentre(t.i, t.j); if (!by.has(k)) by.set(k, []); let o = t.off;
    for (let r = 0; r < t.nTall; r++) { readRec(C.city.U, C.city.S, o, C.q, cx, cz, R); by.get(k).push({ o, cx, cz, top: R.top, t, ord: t.ord0 + r }); o = R.next; }
  }
  if (!C.dens) C.density(); return { C, js: [...by].map(([k, rs]) => [k, rs.sort((a, b) => b.top - a.top)]) };
}
// chunk for every spot asked about, minutes for this many tiles; tools/test/jobs/cityworker.js builds on it)
const WY = (x, z) => 4 + 3 * Math.sin(x / 97) + 2 * Math.cos(z / 61), LY = (x, z) => ((Math.floor(x / 300) + Math.floor(z / 300)) % 5 === 0 ? NaN : WY(x, z) + 0.2);
// a city's two workers, make's, sent the same (kern/native/dump.mjs: one that does nothing, and the game's, whose jobs it writes down)
export function pair(C, qn, make) {
  const init = { ...C.cwInit(), n: C.city.U.length, qn, dens: [...C.dens], cut: true, farWalls: true }, H = make.map((f) => f()); for (const h of H) h(structuredClone(init)); const have = new Set(); let id = 0;
  if (!C.cwEnd) { const ts = [...C.tiles.entries()].sort((a, b) => a[1].off - b[1].off); C.cwEnd = new Map(ts.map(([k], i) => [k, i + 1 < ts.length ? ts[i + 1][1].off : C.city.U.length])); }
  const recs = (i0, i1, j0, j1) => { const out = []; for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = i + ',' + j, t = C.tiles.get(key); if (!t || have.has(key)) continue; have.add(key); out.push({ key, off: t.off, data: C.city.U.slice(t.off, C.cwEnd.get(key)) }); } return out; };
  const T = C.city.hdr.tile, h0 = C.city.hdr, ans = (r) => ({ id: r.id, ly: r.ly, wp: r.wp, hy: Float64Array.from({ length: r.ly.length / 2 }, (_, q) => LY(r.ly[q * 2], r.ly[q * 2 + 1])), hw: Float64Array.from({ length: r.wp.length / 2 }, (_, q) => WY(r.wp[q * 2], r.wp[q * 2 + 1])) });
  const ms = [0, 0], time = (k, m) => { const t = performance.now(), r = H[k](m)[0]; ms[k] += performance.now() - t; if (r.err || r.page) throw new Error((k ? 'compiled: ' : 'JavaScript: ') + (r.err || r.why)); return r; };
  return { H, ms,
    tall([k, rs], tapes = true) {
      const [gi, gj] = k.split(',').map(Number), data = recs(gi * 2 - 1, gi * 2 + 2, gj * 2 - 1, gj * 2 + 2), base = { type: 'tall', id: ++id, cx: h0.x0 + (gi + 0.5) * 2 * T, cz: h0.z0 + (gj + 0.5) * 2 * T, data, lyOn: C.layoutOn(), patch: C.marinaPatch(), fac: [] };
      const tp = {}; for (const r of rs) { const T = tapeOf(C.ov, r.ord); if (T) tp[r.ord] = T; }
      const F = [], R = new Float64Array(rs.length * 5); rs.forEach((r, i) => { let at = -1; if (tp[r.ord]) { at = F.length; tapeFlat(tp[r.ord], F); } R.set([r.o, C.city.hdr.tiles.findIndex((t) => t[0] === r.t.i && t[1] === r.t.j), r.ord, at, r.top], i * 5); });
      let a = time(0, { ...base, recs: pack(rs.map((r) => ({ o: r.o, cx: r.cx, cz: r.cz, top: r.top, ord: r.ord, tk: r.t.i + ',' + r.t.j }))), tapes: pack(tp) }); while (a.ask) a = time(0, { type: 'tallh', ...ans(a) });
      let b = time(1, { ...base, recs: R, tapes: Float64Array.from(F), segs: null }); if (b.ask) b = time(1, { type: 'build', ...ans(b) });
      return [a, b];
    },
    low(t) {
      const I = C.lines.get(t); if (!I) return null; const b = t.lbox, seg = new Float64Array(I.segs.length * 10); I.segs.forEach((s, k) => seg.set(s.slice(0, 10), k * 10));
      const base = { type: 'foot', id: ++id, t: { i: t.i, j: t.j, off: t.off, nTall: t.nTall, nLow: t.nLow, lowOff: t.lowOff }, segs: seg, set: I.set, kept: I.kept, lyOn: C.layoutOn(), patch: C.marinaPatch(), fac: [] }, data = recs(Math.floor((b.x0 - h0.x0) / T), Math.floor((b.x1 - h0.x0) / T), Math.floor((b.z0 - h0.z0) / T), Math.floor((b.z1 - h0.z0) / T));
      let r = time(0, { ...base, recs: data }); if (!r.cells) r = time(0, { type: 'build', t: base.t, ...ans(r) });
      let q = time(1, { ...base, data }); if (q.ask) q = time(1, { type: 'build', ...ans(q) });
      return [r, q];
    },
    send(a, b) { return [time(0, a), time(1, b)]; } };
}
// (the ground both stand on, made up: rolling, none in one 300 m square of five, as off the baked layout. The real one meshes a layout
// chunk for every spot asked about, minutes for this many tiles; tools/test/jobs/cityworker.js builds on it)
// a city's worker at a tier, given the page's messages
function city(C, qn, run) {
  const h = inPlace('city', run), have = new Set(), h0 = C.city.hdr, T = h0.tile; let id = 0;
  h({ ...C.cwInit(), n: C.city.U.length, qn, dens: [...C.dens], cut: true, farWalls: true });
  const ts = [...C.tiles.entries()].sort((a, b) => a[1].off - b[1].off), end = new Map(ts.map(([k], i) => [k, i + 1 < ts.length ? ts[i + 1][1].off : C.city.U.length]));
  const recs = (i0, i1, j0, j1) => { const out = []; for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = i + ',' + j, t = C.tiles.get(key); if (!t || have.has(key)) continue; have.add(key); out.push({ key, off: t.off, data: C.city.U.slice(t.off, end.get(key)) }); } return out; };
  const ans = (r) => ({ type: 'build', id: r.id, ly: r.ly, wp: r.wp, hy: Float64Array.from({ length: r.ly.length / 2 }, (_, q) => LY(r.ly[q * 2], r.ly[q * 2 + 1])), hw: Float64Array.from({ length: r.wp.length / 2 }, (_, q) => WY(r.wp[q * 2], r.wp[q * 2 + 1])) });
  const send = (m) => { const r = h(m)[0]; if (r.err) throw new Error(r.err); return r; };
  return {
    tall([k, rs]) {
      const [gi, gj] = k.split(',').map(Number), data = recs(gi * 2 - 1, gi * 2 + 2, gj * 2 - 1, gj * 2 + 2), F = [], R = new Float64Array(rs.length * 5);
      rs.forEach((r, i) => { const tp = tapeOf(C.ov, r.ord); let at = -1; if (tp) { at = F.length; tapeFlat(tp, F); } R.set([r.o, h0.tiles.findIndex((t) => t[0] === r.t.i && t[1] === r.t.j), r.ord, at, r.top], i * 5); });
      const q = send({ type: 'tall', id: ++id, cx: h0.x0 + (gi + 0.5) * 2 * T, cz: h0.z0 + (gj + 0.5) * 2 * T, data, lyOn: C.layoutOn(), patch: C.marinaPatch(), fac: [], recs: R, tapes: Float64Array.from(F), segs: null });
      return q.ask ? send(ans(q)) : q;
    },
    low(t) {
      const I = C.lines.get(t); if (!I) return null; const b = t.lbox, seg = new Float64Array(I.segs.length * 10); I.segs.forEach((s, k) => seg.set(s.slice(0, 10), k * 10));
      const data = recs(Math.floor((b.x0 - h0.x0) / T), Math.floor((b.x1 - h0.x0) / T), Math.floor((b.z0 - h0.z0) / T), Math.floor((b.z1 - h0.z0) / T));
      const q = send({ type: 'foot', id: ++id, t: { i: t.i, j: t.j, off: t.off, nTall: t.nTall, nLow: t.nLow, lowOff: t.lowOff }, segs: seg, set: I.set, kept: I.kept, lyOn: C.layoutOn(), patch: C.marinaPatch(), fac: [], data });
      return q.ask ? send({ ...ans(q), t: q.t || t }) : q;
    },
  };
}

// numbers that aren't, in the vertex arrays of a job's cells
const bad = (cells) => cells.reduce((n, c) => n + Object.values(c.a).reduce((m, v) => m + (ArrayBuffer.isView(v) || Array.isArray(v) ? v.reduce((k, x) => k + (Number.isFinite(x) ? 0 : 1), 0) : 0), 0) + (c.box && ![...c.box].every(Number.isFinite) ? 1 : 0), 0);

export async function runCase() {
  const out = [], add = (name, ok, why = '') => out.push({ name, ok: !!ok, why: String(why) }), { C, js } = await groupsOf();
  const run = new Runner(), top = () => { run.run(GROUND, forget().b); const E = run.E, p = E.halloc(16) >>> 0; E.hfree(p); return p; }, was = top();
  const W = city(C, 'low', run), tiles = [...C.tiles.values()].filter((x) => x.nLow > 0).sort((a, b) => b.nLow - a.nLow), count = (what, cells, verts, wrong, made) => add(what, made && verts > 0 && !wrong, `${made} jobs, ${cells} cells, ${verts} vertices, ${wrong} numbers not finite`);
  let made = 0, cells = 0, verts = 0, wrong = 0;
  for (let i = 0; i < js.length; i += 6) { const r = W.tall(js[i]), L = r.A?.meshes ?? []; made++; for (const m of L) cells += m.cells.length, verts += m.n; wrong += bad(L); }
  count('tall groups built', cells, verts, wrong, made);
  await C.lines.prime(tiles.filter((_, i) => i % 6 === 0)); made = cells = verts = wrong = 0;
  for (let i = 0; i < tiles.length; i += 6) { const r = W.low(tiles[i]); if (!r) continue; made++; cells += r.cells.length; for (const c of r.cells) verts += c.n; wrong += bad(r.cells); }
  count('low tiles built', cells, verts, wrong, made);
  add('a city let go of gives back all its memory', top() === was, `the heap's next free place: ${was} before, ${top()} after; ${run.E.memory.buffer.byteLength >> 20} MB at most`);
  return out;
}
