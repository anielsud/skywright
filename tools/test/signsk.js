// Node suite: a city's signs in C++ (kern/signs.h, src/signs.js) against the JavaScript they were ported from (tools/test/ref/signs.js),
// corner by corner over New York's own ground and buildings: every tier; made-up buildings round Times Square and downtown with shops' boards
// along them, and the streets' signs and gantries of the place's survey; then which street cells come and go as the camera moves.
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/stood.h', 'kern/signs.h', 'kern/solids.h', 'kern/town.h', 'kern/people.h', 'kern/world.h', 'kern/game.cpp', 'src/signs.js', 'kern/placeSkyline.h', 'tools/test/signskit.js', 'src/solidsK.js', 'src/worldK.js', 'tools/test/ref/cityKern.js', 'src/realCity.js', 'tools/test/ref/signs.js', 'tools/test/signsk.js'] };
export const cases = () => ['medium', 'high', 'ultra'].map((q) => ({ id: 'nyc ' + q, world: 'nyc', q, cost: 2 }));
export async function runCase(c) {
  const out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  const { SignsAsked } = await import('./ref/airlayers/drawn.js'), { worldAt } = await import('./node/world.mjs'), Old = await import('./ref/signs.js'), New = { ...(await import('../../src/signs.js')), ...(await import('./signskit.js')) }, { reliefList } = await import('./ref/cityKern.js');
  const { world: W } = await worldAt(c.world), city = W.towns.city, meta = city.D.meta, SD = JSON.parse(gunzipSync(readFileSync(new URL('../../assets/real/nyc/signs.json.gz', import.meta.url))));
  /* (here each module has a memory of its own, not the render core's as in the game: the buildings that stand round about are put in the World's, and both sides asked of those) */
  const { WorldK } = await import('../../src/worldK.js'), { OldHits } = await import('./ref/hits.js'), { SolidsK } = await import('../../src/solidsK.js'), { toLocal } = await import('../../src/realworld.js'), was = city.grid, near = new SolidsK({ E: WorldK.of(W).E }), [tx, tz] = toLocal(meta, 40.758, -73.9855);
  for (const [x, z] of [[tx, tz], [0, 0]]) for (const e of OldHits.of(W).near(x, z, 1500)) { const q = Object.assign([...e], { solid: true, parts: e.parts }); near.add(q, '0,0'); near.name(q, !!q.parts); } city.grid = near;
  try {
  const G = { adv: [...Old.GLYPH_LIST].map((_, i) => 14 + (i * 7) % 24), idx: new Map([...Old.GLYPH_LIST].map((t, i) => [t, i])) }, group = { add() {}, remove() {} };
  const B = Object.assign(Object.create(New.Signs.prototype), { w: W, solids: city.grid, E: city.grid.E, on: true, mats: [{}, {}, {}] }).open(meta, New.TIER[c.q], G); B.survey(SD); const Q = new SignsAsked(B);
  { /* a World's own (kern/placeSkyline.h signsNew, signsSurvey): its numbers by tier, where Times Square is, each face in the picture and each letter's width, the survey read, as the kit works them out */
    const { E } = B, P = await import('../../src/signs.js'), K = Object.assign(Object.create(New.Signs.prototype), { w: W, solids: near, on: true, mats: [{}, {}, {}] }).open(meta, New.TIER[c.q], { adv: P.GLYPH_ADV, idx: new Map([...P.GLYPHS].map((t, i) => [t, i])) }); K.survey(SD);
    const put = (b) => { const p = E.fileRoom(b.length) >>> 0; new Uint8Array(E.memory.buffer, p, b.length).set(b); return [p, b.length]; }, z = readFileSync(new URL('../../assets/real/nyc/signs.json.gz', import.meta.url)), S = E.snPlace(['low', 'medium', 'high', 'ultra'].indexOf(c.q)) >>> 0, read = E.snFile(S, ...put(z)), no = E.snFile(S, ...put(gzipSync('{"names":[]}')));
    const of = (p) => { const I = new Int32Array(E.memory.buffer, p + 96, 10), [nP, nS, nG] = I.subarray(7), at = new Int32Array(E.memory.buffer, I[5] >>> 0, SD.names.length + 1), L = (T, p, n) => [...new T(E.memory.buffer, p >>> 0, n)], F = P.N_SHOP + P.N_NEON + P.N_BLADE + P.N_BB + P.N_BU + P.N_PO + P.N_TS + 8 + P.GLYPHS.length;
      return { numbers: L(Float64Array, p, 9), faces: L(Float64Array, I[0], F * 4), letters: L(Float64Array, I[1], P.GLYPHS.length), counts: [nP, nS, nG], posts: L(Int32Array, I[2], nP * 10), stops: L(Int32Array, I[3], nS * 5), gantries: L(Int32Array, I[4], nG * 7), names: [...at], text: L(Int32Array, I[6], at.at(-1)) }; }, mine = of(S), kit = of(K.p);
    const bad = Object.keys(kit).filter((k) => mine[k].length !== kit[k].length || mine[k].some((v, i) => Math.abs(v - kit[k][i]) > 1e-9 * Math.max(1, Math.abs(v)))); add("a World's own signs: the tier's numbers, the square, the faces, the letters, the survey", read && !bad.length && kit.posts.length > 1000, bad.join(', ') || `${kit.counts}`); add('what is no survey is refused', !no, no); E.snFree(S); K.free();
  }
  const by = new Map(), put = (k, x, z, i) => { const key = Math.floor(x / 2500) + ',' + Math.floor(z / 2500); let e = by.get(key); if (!e) by.set(key, (e = { p: [], s: [], g: [] })); e[k].push(i); };
  for (let i = 0; i < SD.posts.length; i += 10) put('p', SD.posts[i], SD.posts[i + 1], i); for (let i = 0; i < SD.stops.length; i += 5) put('s', SD.stops[i], SD.stops[i + 1], i); for (let i = 0; i < SD.gantries.length; i += 7) put('g', SD.gantries[i], SD.gantries[i + 1], i);
  const TS = [...new Float64Array(B.E.memory.buffer, B.p + 56, 2)], names = ['shop', 'neon', 'blade', 'bb', 'wall', 'paint', 'ts', 'post', 'stop', 'gantry'];
  const A = Object.assign(Object.create(Old.Signs.prototype), { w: W, group, on: true, T: Old.TIER[c.q], G, D: SD, by, ts: TS, mat: {}, tsMat: {}, stMat: {}, cells: new Map(), at: null, Q: [], ver: 0, stats: Object.fromEntries([...names, 'cells', 'tris'].map((k) => [k, 0])) });
  /* (a space is a letter of nothing on the old ones' boards: left out now) */
  const space = (u, v) => u < 41 / 2048 && v > 1 - 1983.5 / 3072 && v < 1 - 1920.5 / 3072;
  let tris = 0, off = 0, bad = ''; const same = (id, runs, g) => {
    runs.forEach((m, k) => {
      const [first, n] = g ? g.runs[k] : [0, 0], P = m?.geometry.attributes.position.array || [], N = m?.geometry.attributes.normal.array, U = m?.geometry.attributes.uv.array, F = g && new Float32Array(g.vertices.buffer, g.vertices.byteOffset, g.nv * 7); let i = first; const e = first + n, b = g?.runs[k][2];
      for (let t = 0; t < P.length / 9; t++) { const q = t * 3; if (space(U[q * 2], U[q * 2 + 1]) && space(U[q * 2 + 2], U[q * 2 + 3]) && space(U[q * 2 + 4], U[q * 2 + 5])) continue; tris++; if (i >= e) { bad ||= `${id} run ${k}: fewer triangles`; return; }
        for (let j = 0; j < 3; j++) { const v = g.indices[i + j], p = (q + j) * 3; let d = 0; for (let a = 0; a < 3; a++) { d = Math.max(d, Math.abs(F[v * 7 + a] - P[p + a])); if (Math.abs(new Int8Array(g.vertices.buffer, g.vertices.byteOffset + v * 28 + 12 + a, 1)[0] / 127 - N[p + a]) > 5e-3) bad ||= `${id} run ${k} triangle ${t}: its normal`; if (F[v * 7 + a] < b[a] || F[v * 7 + a] > b[a + 3]) bad ||= `${id} run ${k}: outside its box`; }
          off = Math.max(off, d); if (!(d < 2e-3)) bad ||= `${id} run ${k} triangle ${t}: ${d} m off (${[...P.slice(p, p + 3)].map((x) => x.toFixed(2))}, now ${[...F.slice(v * 7, v * 7 + 3)].map((x) => x.toFixed(2))})`; if (Math.abs(F[v * 7 + 4] - U[(q + j) * 2]) > 1e-5 || Math.abs(F[v * 7 + 5] - U[(q + j) * 2 + 1]) > 1e-5) bad ||= `${id} run ${k} triangle ${t}: its picture`; }
        i += 3; }
      if (i !== e) bad ||= `${id} run ${k}: ${(e - i) / 3} triangles more`; });
  };
  // ---- buildings: rows of them along made-up streets, all sizes, with boards on every wall
  const R = mulberry32(11);
  for (let k = 0; k < 40; k++) {
    const cx = TS[0] + (k % 2 ? 0 : (R() - 0.5) * 6000), cz = TS[1] + (k % 2 ? 0 : (R() - 0.5) * 6000), L = [], sb = []; for (let i = 0; i < 24; i++) {
      const n = 4 + (i % 3), x = cx + (R() - 0.5) * 200, z = cz + (R() - 0.5) * 200, w = 5 + R() * 25, y = 5 + R() * 10, h = 5 + R() * (i % 4 ? 30 : 90), a0 = R() * 6, P = Array.from({ length: n }, (_, j) => [x + Math.cos(a0 - j / n * 6.2831853) * w, z + Math.sin(a0 - j / n * 6.2831853) * w]), tanks = i % 5 ? 0 : 1;
      const D = new Float64Array(32 + 3 * n + 7 * tanks); D[0] = Math.floor(R() * 1e6); D[2] = n; D[3] = tanks; D[4] = i % 7 ? 1 : 0; D[6] = y; D[7] = y + h; D[8] = y + h + 1; P.forEach((p, j) => { D.set(p, 32 + j * 2); D[32 + 2 * n + j] = R() < 0.6 ? 1 : 0; }); L.push(D);
      const p = P[1], r = P[0]; sb.push([p, r, R() * 2, 3 + R() * (w - 2), y + 3, y + 3.2 + R(), R()]); }
    const D = new Float64Array(L.reduce((s, a) => s + a.length, 0)); let at = 0; for (const a of L) { D.set(a, at); at += a.length; } const lv = 1 + (k >> 1) % 2;
    const o = A.cellMeshes(cx, cz, sb, reliefList(D), lv), id = B.cell(cx, cz, D, lv > 1 ? Float64Array.from(sb.flatMap(([p, r, ...v]) => [...p, ...r, ...v])) : null), g = Q.next(), whole = g?.id === id; if (!whole) bad ||= `cell ${k}: not made first`; same('cell ' + k, [o.m, o.pw, o.ts], g.nv ? g : null); B.drop(id);
  }
  add('the city cells\' signs, corner by corner', !bad && tris > 5000, bad || `${tris} triangles, ${off.toFixed(5)} m off at most`);
  // ---- the streets', as the camera goes
  bad = ''; tris = off = 0; let moves = 0, listed = '';
  for (const [x, z] of [TS, [TS[0] + 30, TS[1]], [TS[0] + 300, TS[1] + 200], [SD.gantries[140] / 10, SD.gantries[141] / 10], [0, 0]]) {
    /* (the baked streets there meshed first: Node's layout isn't by being asked what kind of ground is somewhere, tools/test/node/world.mjs) */
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) W.layout.heightAt(x + i * 250, z + j * 250);
    A.update({ x, z }, Infinity); Q.at(x, z); for (let m; (m = Q.next());) { if (!m.nv) continue; const key = Math.round(m.x / 250) + ',' + Math.round(m.z / 250), e = A.cells.get(key); moves++; if (!e) { listed ||= `${key}: not wanted before`; continue; } same('street ' + key, [null, e.m, null], m); }
    if (Q.streets.length !== A.cells.size) listed ||= `${Q.streets.length} street cells, were ${A.cells.size}`;
  }
  add('the street signs and gantries, corner by corner', !bad && tris > 5000, bad || `${tris} triangles in ${moves} cells, ${off.toFixed(5)} m off at most`); add('the same street cells come and go', !listed && moves > 20, listed || `${moves} made`);
  const st = B.stats, d = names.filter((k) => st[k] !== A.stats[k]); add('as many of each kind', !d.length && names.every((k) => st[k] > 0), d.map((k) => `${k} ${A.stats[k]}, now ${st[k]}`).join('; ') || JSON.stringify(st)); B.free(); return out;
  } finally { city.grid = was; near.free(); }
}
