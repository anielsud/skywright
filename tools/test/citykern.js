// Node suite: the compiled city builder (kern/city.cpp, src/jobsK.js) against the JavaScript it was ported from
// (cityRef.js), bit for bit: New York's tall groups and low tiles at Low, a sample of them at Medium, High and Ultra, the
// groups' far copies, the buildings' relief at every tier that has it (the reference's meshes as the renderer has them: ref/gpu.js). The same jobs to both; every array, box,
// occluder, count and facade program compared.
import { tapeOf } from '../../src/setbackTapes.js';
import { worldAt } from './node/world.mjs';
import { Runner, inPlace, forget, GROUND } from '../../src/jobsK.js';
import './cityTalk.js';
import { oldCity } from './cityLook.js';
import { tapeFlat, reliefList, reliefFlat } from './ref/cityKern.js';
import { cityWorker as refWorker } from './cityRef.js';
import { pack, unpack } from '../../src/numPack.js';
import { indexList, cutCells } from '../../src/tallAssemble.js';
import { posBox } from './ref/cityDraw.js';
import { bufs, named, split, tallMesh } from './ref/gpu.js';
import { binsOf } from '../../src/occlusion.js';
import { MeshW, FAR_NP, LEVELS, PQ, readRec } from '../../src/cityBuild.js';

export const nodeSuite = { files: ['kern/common.h', 'kern/city.cpp', 'kern/cityNum.h', 'kern/cityMesh.h', 'kern/cityOut.h', 'kern/citySetback.h', 'kern/cityRelief.h', 'kern/cityTall.h', 'kern/cityFar.h', 'kern/cityBuild.h', 'kern/shapes.h', 'vendor/kern/build.js', 'kern/build.cpp', 'src/buildK.js', 'tools/test/ref/cityKern.js', 'src/jobsK.js', 'src/cityBuild.js', 'src/setback.js', 'src/relief.js', 'src/facades.js', 'src/tallAssemble.js', 'src/numPack.js', 'tools/test/cityRef.js', 'tools/test/ref/gpu.js', 'tools/test/cityMsgRef.js', 'tools/test/citykern.js'], headless: true };
export const CASES = { low: { tall: 6, low: 6 }, medium: { tall: 12, low: 12 }, high: { tall: 24, low: 24 }, ultra: { tall: 24, low: 24 } }; // (every how many groups and tiles)
export function cases() { return [{ id: 'nyc', cost: 30 }]; } // (one: every tier's jobs over one World)

// where a and b first differ (bits: -0 is not 0), or null
export function diff(a, b, at = '') {
  if (Object.is(a, b)) return null;
  if (ArrayBuffer.isView(a) || Array.isArray(a)) {
    if (!b || a.length !== b.length) return `${at}: ${a.length} long, not ${b?.length}`;
    if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b) && a.constructor === b.constructor && Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0) return null;
    if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b) && a.constructor !== b.constructor) return `${at}: ${a.constructor.name}, not ${b.constructor.name}`;
    for (let i = 0; i < a.length; i++) { const d = diff(a[i], b[i], at + '[' + i + ']'); if (d) return d; }
    return null;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = diff(a[k], b[k], at + '.' + k); if (d) return d; } return null; }
  return `${at}: ${typeof a === 'object' ? JSON.stringify(a)?.slice(0, 80) : String(a)}, not ${typeof b === 'object' ? JSON.stringify(b)?.slice(0, 80) : String(b)}`;
}

// ---- the JavaScript's answers in the shape the compiled ones have
const B4 = 4;
function kind(K, K3 = null) { // (realCity.js FurnK.core: its instances' records, box and boxes in 4 x 4 columns)
  const all = (f, s) => (K3 ? [...K[f].subarray(0, K.n * s), ...K3[f].subarray(0, K3.n * s)] : K[f]), n = K.n + (K3?.n || 0), mx = all('mx', 16), fi = all('fi', 4), ca = all('ca', 3), cb = all('cb', 3), fl = all('fl', 1), ex = Float32Array.from(all('ex', 6).slice(0, n * 6)), rec = new Float32Array(n * 28);
  for (let i = 0; i < n; i++) { const o = i * 28; for (let c = 0; c < 16; c++) rec[o + c] = mx[i * 16 + c]; for (let c = 0; c < 4; c++) rec[o + 16 + c] = fi[i * 4 + c]; for (let c = 0; c < 3; c++) { rec[o + 20 + c] = ca[i * 3 + c] / 255; rec[o + 24 + c] = cb[i * 3 + c] / 255; } rec[o + 23] = fl[i]; }
  const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < n * 6; i += 6) for (let a = 0; a < 3; a++) { bb[a] = Math.min(bb[a], ex[i + a]); bb[a + 3] = Math.max(bb[a + 3], ex[i + 3 + a]); }
  const cols = new Float64Array(B4 * B4 * 6), sx = B4 / Math.max(1e-9, bb[3] - bb[0]), sz = B4 / Math.max(1e-9, bb[5] - bb[2]); for (let q = 0; q < B4 * B4; q++) cols.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], q * 6);
  for (let i = 0; i < n * 6; i += 6) { const q = (Math.min(B4 - 1, Math.floor(((ex[i] + ex[i + 3]) / 2 - bb[0]) * sx)) * B4 + Math.min(B4 - 1, Math.floor(((ex[i + 2] + ex[i + 5]) / 2 - bb[2]) * sz))) * 6; for (let a = 0; a < 3; a++) { cols[q + a] = Math.min(cols[q + a], ex[i + a]); cols[q + 3 + a] = Math.max(cols[q + 3 + a], ex[i + 3 + a]); } }
  const L = []; for (let q = 0; q < B4 * B4; q++) if (cols[q * 6] <= cols[q * 6 + 3]) L.push(...cols.subarray(q * 6, q * 6 + 6));
  return { n, rec, ex, bb, occL: Float64Array.from(L) };
}
const furn = (f) => f && { cx: f.cx, cz: f.cz, box: kind(f.box), tank: kind(f.tank) };
const N = (v) => (v === true ? 1 : v === false ? 0 : v ?? NaN);
function descs(rd) { // (relief.js reliefDesc, flat: kern/cityRelief.h D_*)
  const out = []; for (const b of rd || []) { const s = b.st, F = b.F2; out.push(b.o, b.ck, b.P.length, (b.tanks?.length || 0) / 7, b.street ? 1 : 0, F ? 1 : 0, b.yFloor, b.eave, b.wTop, b.parapet, N(b.part), b.yfV, b.flV, N(b.raised), N(b.cut), b.top, b.kind, N(b.tall), b.seed, b.yg, s.cell, s.col, s.bay, N(s.glass), N(s.row), N(s.prewar), N(F?.cornice ?? 0), N(F?.shop ?? 0), F?.gH ?? 0, F?.band ?? 0, N(F?.bandCol), N(F?.endDoor ?? 0), ...b.P.flat(), ...(b.street ? b.street.map(N) : b.P.map(() => 0)), ...(b.tanks || [])); }
  return Float64Array.from(out);
}
function cell(c) { // (a low tile's cell: realCity.js coreArrays, lowFinish)
  const M = Object.assign(Object.create(MeshW.prototype), c), I0 = indexList(M), n = c.n, I = n > 65535 ? I0.slice() : Uint16Array.from(I0), { J, np } = split(c.atl, I);
  return { ck: c.ck, cx: c.cx, cz: c.cz, n, ni: M.ni, np, a: bufs(named(c), n), I: J, cut: cutCells(c.atl, n), box: posBox(c.pos, n), occL: Float64Array.from(binsOf(c.pos, I, I.length, 4)), rd: descs(c.rd?.map((r) => ({ ck: c.ck, ...r }))), cutN: c.cutN || null, pb: 0, cb: 0, foot: [] }; /* (foot: only of buildings fitted to the new streets, tools/test/fits.js) */
}
const F64 = (v) => (v ? Float64Array.from(v) : v), num = (o) => (o ? Object.fromEntries(Object.entries(o).filter(([k]) => !['ms', 'lazy', 'load', 'cells', 'cols'].includes(k))) : o);
function mesh(A) {
  if (!A) return A;
  const m1 = (m) => ({ ...m, occL: F64(m.occL), cells: m.cells.map((c) => ({ ...c, occL: F64(c.occL) })) });
  return { ...A, map: A.map || null, foot: A.foot || [], meshes: A.meshes.map(m1) };
}
const facs = (L) => L.map((o) => ({ ground: o.upper, gH: 0, door: -1, door2: -1, every: 0, band: 0, bandCell: 59, bandCol: null, groundCol: null, shop: false, metric: false, doorUp: false, top: -1, cornice: false, flood: false, ...Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== undefined && k !== 'endDoor')) }));
const stats = (S, tall) => ({ setbacks: num(S.setbacks), footStats: num(S.footStats), roofStats: num(S.roofStats), cells: S.roofStats.cells, cols: [...S.roofStats.cols].sort((a, b) => a - b), gf: S.gf, grounded: S.grounded, nested: S.nested, kiosks: S.kiosks, passages: S.passages, ...(tall ? { ov: S.ovStats } : {}) });
const common = (r, tall) => ({ stats: stats(r.stats, tall), fac: facs(r.fac), fac0: r.fac0, ops: unpack(r.ops) });
const refTall = (r) => ({ ...common(r, true), M: { cx: r.M.cx, cz: r.M.cz, n: r.M.n }, rd: descs(r.M.rd), A: mesh(r.A && { ...r.A, meshes: r.A.meshes.map(tallMesh) }), fw: r.fws.length ? furn(r.fws[0][1]) : null, occ: unpack(r.occ), pk: r.pk, tIdx: Int32Array.from(r.tIdx), n: r.n });
const newTall = (r) => ({ ...common(r, true), M: r.M, rd: r.rd, A: mesh(r.A), fw: r.fw, occ: unpack(r.occ), pk: r.pk, tIdx: r.tIdx, n: r.n });
const refLow = (r) => ({ ...common(r), cells: r.cells.map(cell), fw: furn(r.fw), occ: r.occ });
const newLow = (r) => ({ ...common(r), cells: r.cells, fw: r.fw, occ: unpack(r.occ) });

// ---- the jobs
// every tall group's records, tallest first (as realCity.js buildTall)
let groups_ = null;
export const useCity = (c) => { groups_ = c; }; // (a city kept from an earlier run: tools)
export async function groupsOf() {
  if (groups_) return groups_;
  const C = await oldCity((await worldAt('nyc')).world), by = new Map(), R = {};
  for (const t of C.tiles.values()) {
    if (!t.nTall) continue; const k = Math.floor(t.i / 2) + ',' + Math.floor(t.j / 2), [cx, cz] = C.tileCentre(t.i, t.j); if (!by.has(k)) by.set(k, []); let o = t.off;
    for (let r = 0; r < t.nTall; r++) { readRec(C.city.U, C.city.S, o, C.q, cx, cz, R); by.get(k).push({ o, cx, cz, top: R.top, t, ord: t.ord0 + r }); o = R.next; }
  }
  if (!C.dens) C.density(); return (groups_ = { C, js: [...by].map(([k, rs]) => [k, rs.sort((a, b) => b.top - a.top)]) });
}
// (the ground both stand on, made up: rolling, none in one 300 m square of five, as off the baked layout. The real one meshes a layout
// chunk for every spot asked about, minutes for this many tiles; tools/test/jobs/cityworker.js builds on it)
const WY = (x, z) => 4 + 3 * Math.sin(x / 97) + 2 * Math.cos(z / 61), LY = (x, z) => ((Math.floor(x / 300) + Math.floor(z / 300)) % 5 === 0 ? NaN : WY(x, z) + 0.2);
// a city's two workers, theirs and ours, at a tier
export function pair(C, qn, make = [refWorker, () => inPlace('city')]) {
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

export async function runCase() {
  await groupsOf(); const out = [], run = new Runner(), top = () => { run.run(GROUND, forget().b); const E = run.E, p = E.halloc(16) >>> 0; E.hfree(p); return p; }, was = top(); /* (all in one memory, one after another, as in a stream worker) */ for (const qn of Object.keys(CASES)) out.push(...await tier(qn, run));
  out.push({ name: 'a city let go of gives back all its memory', ok: top() === was, why: `the heap's next free place: ${was} before the four, ${top()} after; ${run.E.memory.buffer.byteLength >> 20} MB at most` }); return out;
}
export async function tier(qn, run) {
  const out = [], t = (name, ok, why = '') => out.push({ name, ok, why }), { C, js } = await groupsOf(), P = pair(C, qn, [refWorker, () => inPlace('city', run)]), S = CASES[qn], say = (L, n) => (L.length ? `${L.length} of ${n} differ: ${L.slice(0, 3).join(' | ')}` : `${n} the same`);
  const reach = (what, n, f) => { const bad = []; let k = 0; for (const [name, a, b] of f(n)) { k++; const d = diff(a, b); if (d) bad.push(name + d); } t(`${qn}: ${what}`, k > 0 && !bad.length, say(bad, k)); };
  const far = [], rel = []; // (kept for the far copies and the relief)
  reach('tall groups', S.tall, function* (n) { for (let i = 0; i < js.length; i += n) { const [a, b] = P.tall(js[i]), A = refTall(a), B = newTall(b); if (a.A && far.length < 6) far.push(a); if (a.M.rd?.length) rel.push([a.M.cx, a.M.cz, a.M.rd, b.rd]); yield [js[i][0], A, B]; } });
  const tiles = [...C.tiles.values()].filter((x) => x.nLow > 0).sort((a, b) => b.nLow - a.nLow);
  await C.lines.prime(tiles.filter((_, i) => i % S.low === 0));
  reach('low tiles', S.low, function* (n) { for (let i = 0; i < tiles.length; i += n) { const r = P.low(tiles[i]); if (!r) continue; const A = refLow(r[0]), B = newLow(r[1]); for (let c = 0; c < r[0].cells.length; c++) if (r[0].cells[c].rd?.length && rel.length < 60) rel.push([r[0].cells[c].cx, r[0].cells[c].cz, r[0].cells[c].rd, r[1].cells[c]?.rd]); yield [tiles[i].i + ',' + tiles[i].j, A, B]; } });
  // the far copies: every cell's job and the group's
  reach('far copies', 0, function* () {
    for (const [gid, r] of far.entries()) {
      const pk = r.pk, data = { prm: pk.prm, rings: pk.rings, pts: pk.pts, str: pk.str, edges: pk.edges, n: pk.n, I: r.A.I }, per = new Map(), grp = [];
      for (let q = 0; q < pk.n; q++) { const ci = pk.prm[q * FAR_NP + 1]; if (!per.has(ci)) per.set(ci, []); per.get(ci).push(q); if (pk.prm[q * FAR_NP] >= LEVELS[LEVELS.length - 2]) grp.push(q); }
      const jobs = [...per].map(([ci, recs]) => ({ ci, recs })); if (grp.length) jobs.push({ ci: -1, recs: grp }); let off = 0; for (const j of jobs) Object.assign(j, { gid, cx: r.M.cx, cz: r.M.cz, off, size: j.recs.length * 12 }), off += j.size;
      const m = { type: 'far', id: 1, fac: [], groups: [{ gid, data, base: r.M.n, drop: true }], jobs }, [a, b] = P.send(m, m);
      for (let q = 0; q < a.outs.length; q++) yield [`group ${gid} job ${q}`, { ...a.outs[q], F: { n: a.outs[q].F.n, a: bufs(named(a.outs[q].F), a.outs[q].F.n) }, runs: [...a.outs[q].runs] }, b.outs[q]];
    }
  });
  if (qn !== 'low') reach('relief', 0, function* () {
    const top = { medium: 1, high: 2, ultra: 3 }[qn];
    for (const [x, z, rd, F] of rel) for (let lv = 1; lv <= top; lv++) {
      const L = reliefList(F), lvs = rd.map((_, i) => 1 + ((i + lv) % top)), j = { x, z, fe: top > 1, signs: lv < 3, max: top }, [a, b] = P.send({ type: 'rel', id: 1, jobs: [{ ...j, rd, lvs }] }, { type: 'rel', id: 1, jobs: [{ ...j, rd: reliefFlat(L), lvs: Uint8Array.from(lvs) }] });
      const o = a.outs[0], fe = o.fe && kind({ kind: 'box', ...o.fe }), sg = o.signs?.flatMap(([p, r, ...v]) => [...p, ...r, ...v]) ?? null, { box, cut, ...B } = b.outs[0];
      const { pos, nor, uv, col, atl, idx, ...R } = o, { J, np } = split(atl, idx);
      yield [`${x},${z} level ${lv}`, { ...R, np, a: bufs(named(o), o.n), idx: J, fe, n2: o.fe?.n2 ?? B.n2, signs: sg, occL: F64(o.occL), RS: Object.fromEntries(Object.entries(a.RS).filter(([, v]) => v)) }, { ...B, RS: b.RS }];
    }
  });
  run.run(GROUND, forget().b); /* (the next tier's city: in the same memory) */
  t(`${qn}: times`, true, `JavaScript ${Math.round(P.ms[0])} ms, compiled ${Math.round(P.ms[1])} ms`);
  return out;
}
