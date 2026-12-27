// The city (kern/cityStream.h) as the checks look at it. known: what its builds counted (csRead), by name; newCity: one of a suite's own, drawn into a renderer of the tests'; feet: the footprints its builder works out
import { WorldK } from '../../src/worldK.js';
import { FACADE_CUT } from '../../src/cityBuild.js';
export const RS = ['flat', 'tanks', 'bulkheads', 'plant', 'units', 'hatches', 'cake', 'screen', 'copper', 'flood', 'crownBox', 'rParapet', 'rCornice', 'rBracket', 'rLedge', 'rSill', 'rSign', 'rAwning', 'rCanopy', 'rBulk', 'rCrown', 'rStoop', 'rEscape', 'rEscBox', 'rTower'];
export function known(C) {
  const s = C.read(1), r = C.read(2), of = (L, n) => Array.from({ length: L.length / n }, (_, k) => [...L.slice(k * n, k * n + n)]), c = C.read(0);
  return { setbacks: { cut: s[0], dropped: s[1], through: s[2], ms: C.msTall }, footStats: C.footStats, roofStats: { ...Object.fromEntries(RS.map((k, i) => [k, r[i]])), cells: Object.fromEntries([...C.read(3)].map((n, k) => [k, n]).filter(([, n]) => n)), cols: new Set(C.read(9)) }, gf: { front: s[10], ground: s[11], parts: s[12], miss: of(C.read(6), 4) }, grounded: s[7], nested: s[8], kiosks: s[9], passages: of(C.read(7), 3), ovStats: { used: s[13], miss: s[14], left: s[15] }, made: { box: c[24], tank: c[25] } };
}
// every tile's building lines in (its irregular buildings' boxes are worked out against them: kern/finer.h)
export async function lined(C) { for (const k of C.tiles.values()) for (let n = 0; !C.linesOf(k); n++) { if (n > 5000) throw new Error(`the lines about tile ${k} never came`); await new Promise((f) => setTimeout(f, 1)); } }
const own = (value) => ({ value, writable: true, configurable: true });
const made = new WeakMap();
export async function oldCity(W, composed = false) {
  let C = made.get(W); if (C) return C; const { CityScenery } = await import('./ref/realCity.js'), cut = FACADE_CUT.on, w = Object.create(W, { later: own([]), startAt: own(null), destruct: own(null) }), yields = W.layout?.yieldFar; if (composed) FACADE_CUT.on = false;
  try { C = new CityScenery(w, W.real, W.group); } finally { FACADE_CUT.on = cut; if (W.layout) W.layout.yieldFar = yields; } made.set(W, C); WorldK.of(W).ends.add(() => { made.delete(W); C.free(); }); return C;
}
// a low tile (its number in city.bin) brought in by flying to it, and let go of by flying off: the middle of it, and whether it is in
export const middle = (C, k) => { const H = C.city.hdr, t = H.tiles[k]; return [H.x0 + (t[0] + 0.5) * H.tile, H.z0 + (t[1] + 0.5) * H.tile]; };
export const isIn = (C, k) => !!C.read(17, k)[0];
export function bring(C, k, stepping) { const [x, z] = middle(C, k); stepping(() => { for (let n = 0; !isIn(C, k); n++) { if (n > 3000) throw new Error(`tile ${k} never came in`); C.update(1 / 60, { x, y: 60, z }); } }); }
// the same, for a suite's own city (newCity) far from where its World looked: the street lines about the tile may still be on their way (the files are given their time), and the ground under it is asked
// of the World's layout, which in the tests meshes a chunk only when the page's side asks about it (node/world.mjs lazyLayout): the builder waits for it and asks nothing of the page
export async function brought(C, k, stepping) {
  const [x, z] = middle(C, k), h = C.city.hdr.tile / 2 + 40; C.w.layout?.readyIn(x - h, z - h, x + h, z + h);
  for (let n = 0; !isIn(C, k); n++) { if (n > 5000) throw new Error(`tile ${k} at (${Math.round(x)}, ${Math.round(z)}) never came in`); stepping(() => C.update(1 / 60, { x, y: 60, z })); if (n % 4 === 3) await new Promise((f) => setTimeout(f, 1)); }
}
export function away(C, stepping) { stepping(() => { for (let n = 0; n < 4; n++) C.update(1 / 60, { x: 4e5, y: 60, z: 4e5 }); }); }
// New York's city made anew on W's data, as a World's build makes one (kern/place.h buildTowns, cityStands), at tier q, its far tall groups still to come (tallFlush makes them all here). composed: its
// walls as the builders compose them, one facade program a wall, not cut into the plain pieces the game draws (kern/placeTowns.h TOWN_WHOLE): for what asks which facade a building was given.
// -> { city, draw(cam): what the city has to draw, all of it handed to a renderer of the tests' (tapecore.js), tape: that renderer, free() }
export async function newCity(W, { q = 'low', composed = false, at = [0, 0] } = {}) {
  const { CityScenery, skyHow } = await import('../../src/realCity.js'), { Side } = await import('./citystream.js'), { show } = await import('../../src/showK.js'), pen = await import('../../src/gfx/pen.js'), { E } = WorldK.of(W), D = W.real;
  const w = Object.create(W, { qName: own(q), startAt: own(at), startHeli: own(true), later: own([]), cam: own({ position: null, quaternion: { x: 0, y: 0, z: 0, w: 1 } }) }), yields = W.layout?.yieldFar;
  const side = new Side((v) => { const p = E.skNew(['low', 'medium', 'high', 'ultra'].indexOf(q), skyHow(D) | (composed ? 2 : 0), 0) >>> 0, C = new CityScenery(v, D, W.group, p), a = E.halloc(16) >>> 0; new Float64Array(E.memory.buffer, a, 2).set(at); if (E.skOpen(p, a, 1) < 0) throw new Error('a piece of its file is broken'); E.hfree(a); C.stands(); return C; }, w, D, W.group, q, pen), city = side.city;
  while (w.later.length) w.later.shift()(); if (W.layout) W.layout.yieldFar = yields;
  const draw = (cam = { x: at[0], y: 300, z: at[1] }) => { for (let n = 0; n < 2000; n++) { side.frame(show, cam); if (!city.waiting.fed && !city.core.stats.up) return; } throw new Error('the city\'s meshes never all came'); };
  const free = () => { city.free(); side.pen.drop(); side.K.leave(true); };
  return { city, draw, tape: side.C, free };
}
// the meshes of a kind the renderer has: the city's buildings (stride: 8 bytes a place) or the roof furniture's unit shapes (12). { M: the renderer's own, the same as long as it is there, x, y, z, s: where it
// stands and metres a unit (of its drawable), pos, nor, uv, col, atl, dmg, I } (kern/cityDraw.h LAY: a city's mesh, positions i16 x 4, tangents i8 x 4, uv half x 2, colour, atlas, damage u8 x 4)
export function meshesOf(tape, unit = false) {
  const by = new Map(), out = []; for (const d of tape.draw.values()) by.set(d.mesh, d);
  for (const [id, M] of tape.mesh) {
    if (M.bufs.length !== 6 || (M.attrs.find((a) => a.buf === 0).stride === 12) !== unit) continue; const d = by.get(id), [p, n, uv, c, atl, dmg] = M.bufs; if (!p || !M.ix) continue;
    out.push(unit ? { M, pos: new Float32Array(p), nor: new Int16Array(n), fv: new Uint8Array(c), I: M.ix } : { M, x: d.m[12], y: d.m[13], z: d.m[14], s: d.m[0], pos: new Int16Array(p), nor: new Int8Array(n), uv: new Uint16Array(uv), col: new Uint8Array(c), atl: new Uint8Array(atl), dmg: new Uint8Array(dmg), I: M.ix });
  }
  return out;
}
// Every footprint the city's builder works out while `run` goes on, as built: the jobs' first step (kern/city.cpp cityFootLow, cityFootTall) done once more after each, and read (cityFeet).
// -> Map: record (its first word in city.bin) -> { P, holes, through, tall }
export async function feet(run) {
  const { Runner, LOW, TALL, DONE } = await import('../../src/jobsK.js'), P = Runner.prototype, was = P.run, out = new Map(), wrong = [];
  P.run = function (kind, b, ext) {
    const job = kind === LOW || kind === TALL ? b.slice() : null, r = was.call(this, kind, b, ext); if (!job || r.end !== DONE) return r;
    const { E } = this, H = new Int32Array(job.buffer, 0, 18), slot = (T, s) => new T(job.buffer, H[s * 2], H[s * 2 + 1]), I = slot(Int32Array, 0), D = slot(Float64Array, 1), recs = slot(Float64Array, 7), tapes = slot(Float64Array, 8);
    E.cityJobReset(); const put = (A) => { const p = E.cityJob(A.byteLength) >>> 0; new Float64Array(E.memory.buffer, p, A.length).set(A); return p; };
    const s = kind === TALL ? E.cityFootTall(put(recs), recs.length / 5, put(tapes), D[1], D[2]) : E.cityFootLow(I[0], I[1]); if (s) wrong.push(s);
    else { const at = E.cityFeet() >>> 0, n = new Float64Array(E.memory.buffer, at, 1)[0], A = new Float64Array(E.memory.buffer, at, n).slice(); for (let i = 1; i < n;) { const o = A[i++], through = !!A[i++], rings = []; for (let h = A[i++]; h > 0; h--) { const m = A[i++]; rings.push(Array.from({ length: m }, (_, k) => [A[i + k * 2], A[i + k * 2 + 1]])); i += m * 2; } out.set(o, { P: rings[0], holes: rings.slice(1), through, tall: kind === TALL }); } }
    E.cityDone(0); return r; };
  try { await run(); } finally { P.run = was; } if (wrong.length) throw new Error(`${wrong.length} jobs' footprints not to be had again`); return out;
}
