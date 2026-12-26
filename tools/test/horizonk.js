// Node suite: the far city in C++ (kern/horizon.h, src/farCity.js) against the JavaScript it was ported from (tools/test/ref/farcity.js),
// over New York's own file on two tiers: a flight across the city, over it and away, with the near city's low tiles and tall groups
// coming and going as they do; at each place, once each has made all it wants, what the render core (tapecore.js) is left drawing: every
// mesh's vertices, colours and indices, and its range. And, a mesh a few frames on its way there: nothing taken away before what replaces it is in.
import { show } from '../../src/showK.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FAR as NYC } from './farfile.js';
export const nodeSuite = { files: ['kern/horizon.h', 'kern/cityDraw.h', 'kern/pen.h', 'kern/game.cpp', 'src/farCity.js', 'tools/test/ref/cityDraw.js', 'tools/test/ref/farCityK.js', 'tools/test/ref/farcity.js', 'tools/test/tapecore.js', 'tools/test/horizonk.js', 'tools/test/farfile.js', 'assets/real/nyc/farcity.bin.gz'], headless: true };
export const cases = () => [{ id: 'low', cost: 4 }, { id: 'ultra', cost: 4 }, { id: 'late', cost: 2 }];
// the render core of the JavaScript: what it was asked to draw
class OldCore { constructor() { this.draws = new Set(); } geoRef(n, a, index, m, box) { return { n, a, index, m, box }; } draw(geo, kind, s, n) { const d = { isCoreDraw: true, geo, visible: false, drawRange: { start: s, count: n }, setDrawRange(a, b) { d.drawRange = { start: a, count: b }; } }; this.draws.add(d); return d; } drop(geo, L) { for (const d of L) this.draws.delete(d); } }
export async function runCase(c) {
  const { decodeFarCity, FarCity } = await import('./ref/farCityK.js'), Ref = await import('./ref/farcity.js'), { CityK, KINDS } = await import('./ref/cityDraw.js'), { Pen } = await import('../../src/gfx/pen.js'), { TapeCore } = await import('./tapecore.js'), { mulberry32 } = await import('../../src/noise.js');
  const D = await decodeFarCity(readFileSync(NYC)), H = D.hdr, R = mulberry32(9), out = [], ok = (name, good, detail = '') => out.push({ name, ok: !!good, detail: String(detail) }), S = H.tile, X0 = H.x0, Z0 = H.z0, W = H.nx * S, L = H.nz * S;
  /* (the near city: tall groups with nothing of their own, what they'd draw by how far they are: 1 all within 1.8 km, fewer farther out) */
  const tiles = new Map(H.tiles.map((t) => [t[0] + ',' + t[1], { i: t[0], j: t[1], low: null }])), k = new CityK({ levelD: [9000, 5000, 1800], tier: 'low', grid: [S, X0, Z0] }), C = new TapeCore(), pen = new Pen(C.ctx(), k.E, k.p); k.hold(pen);
  pen.mats(TapeCore.mats(['building_low_dd', 'building_low_fdd', 'far_city_low', 'furn_lean', 'furn_lean_cut', 'facade_lean', 'facade_lean_p', 'facade_lean_gf', 'facade_lean_cut', 'facade_lean_fu'])); for (let q = 0; q < 9; q++) k.pic(q, C.give('tex', 900 + q));
  const K = new FarCity({ tiles, tallGroups: [], core: k }, D, c.id === 'ultra' ? 'ultra' : 'low'), from = new Map(), dot = k.geo(3, { position: new Int16Array(12), normal: new Int8Array(12), uv: new Uint16Array(6), color: new Uint8Array(12), atl: new Uint8Array(12), dmg: new Uint8Array(12) }, new Uint16Array(3), [1, 0, 0], [0, 0, 0, 1, 1, 1]);
  const tall = new Map(); for (const t of H.tiles) { const i = t[0] >> 1, j = t[1] >> 1; tall.set(i + ',' + j, [X0 + (i * 2 + 1) * S, Z0 + (j * 2 + 1) * S]); } let ver = 0;
  /* (about the camera: low tiles built within 1.6 km; the tall groups not in at first) */
  const near = (cam, wide = 1600) => {
    let ch = false; for (const t of H.tiles) { const T = tiles.get(t[0] + ',' + t[1]), d = Math.hypot(X0 + (t[0] + 0.5) * S - cam.x, Z0 + (t[1] + 0.5) * S - cam.z), w = T.low ? d < wide + 600 : d < wide && R() < 0.8; if (w !== !!T.low) { T.low = w || null; K.low(T, w); ch = true; } }
    for (const [key, [x, z]] of tall) if (!from.has(key) && R() < 0.7) { const row = k.draw(dot, 'group', 0, 3, [x, 0, z, x, 1, z]), g = { k: key, tw: k.group(x, z, [0, 0, 0], row.i) }; K.link(g); from.set(key, g); g.f = 5; }
    k.step(cam, 1000, false); for (const g of from.values()) { const f = k.E.twGroup(k.near, g.tw, 0); if (f !== g.f) { g.f = f; ch = true; } } if (ch) ver++; };
  const frame = (budget = 1e12, sink = 0) => { k.frame([0, 0, 0, 0, 15, 3, 250, sink, budget, 0, 0, 0, 0, 0, ...new Array(11).fill(0.5)], true); show().frame(pen.ctx.gfx); }, far = () => [...C.draw.values()].filter((d) => C.mi.get(d.mi)?.name === 'far_city_low');
  if (c.id !== 'late') {
    const core = new OldCore(), F = new Ref.FarCity({ tiles, tallGroups: [], tallFrom: { get: (key) => { const f = from.get(key)?.f; return f === 5 ? undefined : f; } }, core }, { ...D, w: D.W }, c.id), sum = (o, n, P, A, B, w, I, wide, box) => { if (o.hash) return o.hash; let h = 2166136261; const add = (v) => { h = Math.imul(h ^ (v & 0xffff), 16777619); }; for (let v = 0; v < n; v++) for (let q = 0; q < 3; q++) { add(P[v * w + q]); add(A[v * w + q]); add(B[v * w + q]); } for (const i of I) add(i); return (o.hash = `${h >>> 0} ${n} ${I.length} ${wide} ${box}`); };
    const was = () => [...core.draws].filter((d) => d.visible).map((d) => { const g = d.geo; return `${Math.fround(g.m[12])} ${Math.fround(g.m[14])} ${d.drawRange.start} ${d.drawRange.count} ${sum(g, g.n, g.a.position, g.a.color, g.a.roof, 3, g.index, g.index.BYTES_PER_ELEMENT === 4, g.box)}`; }).sort();
    const is = () => C.shown().filter((d) => d.name === 'far_city_low').map((d) => { const M = C.mesh.get(d.mesh), b = M.box; return `${d.m[12]} ${d.m[14]} ${d.from} ${d.count} ${sum(M, M.verts, new Int16Array(M.bufs[0]), new Uint8Array(M.bufs[1]), new Uint8Array(M.bufs[2]), 4, M.ix, M.wide === 4, [...b.center.map((v, q) => v - b.half[q] + 1), ...b.center.map((v, q) => v + b.half[q] - 1)])}`; }).sort();
    let bad = 0, n = 0, ex = '', most = 0, idx = 0, half = 0; const path = []; for (let i = 0; i <= 40; i++) { const u = i / 40; path.push([X0 + W * (0.1 + 0.8 * u), Z0 + L * (0.5 + 0.35 * Math.sin(u * 7))]); } path.push([X0 - 9000, Z0 + L / 2], [X0 + W / 2, Z0 + L / 2], [X0 + W / 2 + 900, Z0 + L / 2 + 300], [X0 + W + 20000, Z0]);
    for (const [x, z] of path) {
      const cam = { x, y: 300, z }; near(cam, c.id === 'ultra' ? 2600 : 1600);
      for (let q = 0; q < 4000; q++) { F.update(cam, Infinity, ver); if (!F.job && F.at) break; } for (let q = 0; q < 6; q++) { K.update(cam, Infinity); frame(); }
      const a = was(), b = is(); n++; most = Math.max(most, a.length); if (a.length !== b.length || a.some((v, i) => v !== b[i])) { bad++; ex ||= `at ${n}: ${a.length} meshes, ${b.length}; ${a.find((v) => !b.includes(v))} | ${b.find((v) => !a.includes(v))}`; }
    }
    /* (its cull pieces, in the world: each holds its triangles, all of them; a mesh shown is all in) */
    for (const d of C.shown()) { if (d.name !== 'far_city_low') continue; const M = C.mesh.get(d.mesh), I = M.ix, P = new Int16Array(M.bufs[0]); if (!C.whole(d.mesh)) half++; let e = 0; if (!d.parts?.cull || !d.within?.inView || d.within.nearFirst) idx++; for (const r of d.parts?.list || []) { if (r.from !== e) idx++; e += r.count; for (let q = r.from; q < e; q++) for (let a = 0; a < 3; a++) { const v = P[I[q] * 4 + a] * d.m[0] + d.m[12 + a]; if (v < r.box[a] || v > r.box[a + 3]) idx++; } } if (e !== I.length || P[3] !== 1) idx++; }
    ok('what is drawn, and every mesh of it: the same all along the flight', !bad && most > 40, `${bad} of ${n} places differ, up to ${most} meshes${ex && ': ' + ex}`); ok('its cull pieces: each holds its triangles, all of them; and all of a mesh is in before it shows', !idx && !half, `${idx}, ${half}`);
    ok('meshes let go far behind', far().length === core.draws.size, `${far().length} held, ${core.draws.size} before`);
    const y0 = far()[0].m[13], N = C.records; frame(); const still = C.records - N; frame(1e12, 40); ok('a second frame sends nothing; from high up all of it sinks', still === 0 && y0 === 0 && far().every((d) => d.m[13] === -40), `${still} records, ${y0}`);
  } else {
    /* (what is sent a frame a little of a mesh, or nothing: every building low enough to be the far city's is drawn once it ever was) */
    let holes = 0, twice = 0, seen = 0, half = 0, wait = 0; const was = new Set(), at = (x, z) => `${Math.round(x)} ${Math.round(z)}`, tileOf = new Map(H.tiles.map((t) => [at(X0 + (t[0] + 0.5) * S, Z0 + (t[1] + 0.5) * S), t])), G = 2 * S;
    for (let f = 0; f < 1500; f++) {
      const cam = { x: X0 + W * (0.15 + 0.7 * (f / 1500)), y: 300, z: Z0 + L * 0.5 }; if (f % 20 === 0) near(cam); K.update(cam, 1); frame(R() < 0.4 ? 3e5 : 0); wait += k.stats.up > 0;
      const cov = new Map(), put = (i, j) => { const q = i + ',' + j; cov.set(q, (cov.get(q) || 0) + 1); };
      for (const d of C.shown()) { if (d.name !== 'far_city_low') continue; const M = C.mesh.get(d.mesh), boxes = M.nix * 8 === M.verts * 30, t = tileOf.get(at(d.m[12], d.m[14])); if (M.ok === undefined) { M.ok = C.whole(d.mesh); if (!M.ok) half++; } if (boxes) { if (t && d.from === 0) put(t[0], t[1]); continue; }
        const cx = (d.m[12] - X0) / G, cz = (d.m[14] - Z0) / G, one = Math.abs(cx - Math.floor(cx) - 0.5) < 1e-3; if (one) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) put(Math.floor(cx) * 2 + a, Math.floor(cz) * 2 + b); else for (const t of H.tiles) if (Math.floor(t[0] / 8) * 4 + 2 === Math.round(cx) && Math.floor(t[1] / 8) * 4 + 2 === Math.round(cz) && (cov.get(t[0] + ',' + t[1]) || 0) === 0) put(t[0], t[1]); }
      for (const t of H.tiles) { const q = t[0] + ',' + t[1], n = cov.get(q) || 0; if (!t[3] || tiles.get(q).low) { was.delete(q); continue; } if (n) { was.add(q); seen++; } else if (was.has(q)) holes++; if (n > 1) twice++; }
    }
    /* (the near city still standing where the camera was, the camera far off: each mesh made once, not dropped and made again) */
    for (const T of tiles.values()) { T.low = true; K.low(T, true); } const cam = { x: X0 - 40000, y: 9000, z: Z0 }, n0 = K.stats.made; for (let q = 0; q < 60; q++) { K.update(cam, 1); frame(); if (K.stats.made - n0 > 5000) break; } const n1 = K.stats.made; for (let q = 0; q < 30; q++) { K.update({ ...cam, x: cam.x + q * 30 }, 1); frame(); }
    for (const T of tiles.values()) { T.low = null; K.low(T, false); } for (let q = 0; q < 900; q++) { K.update(cam, 1); frame(); } const n2 = K.stats.made; for (let q = 0; q < 30; q++) { K.update({ ...cam, x: cam.x + q * 30 }, 1); frame(); }
    ok('far off, whether or not the near city still stands: nothing made over and over', n1 - n0 < 1500 && n2 === K.stats.made, `${n1 - n0}, then ${K.stats.made - n2}`);
    ok('a tile\'s low buildings, once drawn, never go while a mesh is on its way', !holes && !half && seen > 1e4 && wait > 100, `${holes} of ${seen}, ${half} shown before they were in, ${wait} frames with some on its way`); ok('and none is drawn twice', !twice, twice);
  }
  ok('nothing refused', !C.bad.length, C.bad.slice(0, 3).join('; ')); k.free(); pen.drop(); k.leave(true); ok('nothing left after', !C.left().length, C.left().slice(0, 5)); return out;
}
