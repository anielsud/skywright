// Node suite: a city's signs as C++ makes them (kern/signs.h, src/signs.js), over New York: every tier; made-up buildings round Times Square and downtown with shops' boards
// along them, and the streets' signs and gantries of the place's survey as the camera moves: finite, inside their boxes, every kind made, the same made twice.
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/stood.h', 'kern/signs.h', 'kern/solids.h', 'kern/town.h', 'kern/people.h', 'kern/world.h', 'kern/game.cpp', 'src/signs.js', 'kern/placeSkyline.h', 'tools/test/signskit.js', 'src/solidsK.js', 'src/worldK.js', 'src/realCity.js', 'tools/test/node/drawnrecs.mjs', 'tools/test/signsk.js'] };
export const cases = () => ['medium', 'high', 'ultra'].map((q) => ({ id: 'nyc ' + q, world: 'nyc', q, cost: 2 }));
export async function runCase(c) {
  const out = [], add = (name, ok, why) => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  const { SignsAsked } = await import('./node/drawnrecs.mjs'), { worldAt } = await import('./node/world.mjs'), New = { ...(await import('../../src/signs.js')), ...(await import('./signskit.js')) };
  const { world: W } = await worldAt(c.world), city = W.towns.city, meta = city.D.meta, SD = JSON.parse(gunzipSync(readFileSync(new URL('../../assets/real/nyc/signs.json.gz', import.meta.url))));
  const G = { adv: New.GLYPH_ADV, idx: new Map([...New.GLYPHS].map((t, i) => [t, i])) };
  const B = Object.assign(Object.create(New.Signs.prototype), { w: W, solids: city.grid, E: city.grid.E, on: true, mats: [{}, {}, {}] }).open(meta, New.TIER[c.q], G); B.survey(SD); const Q = new SignsAsked(B);
  { /* a World's own (kern/placeSkyline.h signsNew, signsSurvey): its numbers by tier, where Times Square is, each face in the picture and each letter's width, the survey read, as the kit works them out */
    const { E } = B, P = await import('../../src/signs.js'), K = Object.assign(Object.create(New.Signs.prototype), { w: W, solids: city.grid, on: true, mats: [{}, {}, {}] }).open(meta, New.TIER[c.q], { adv: P.GLYPH_ADV, idx: new Map([...P.GLYPHS].map((t, i) => [t, i])) }); K.survey(SD);
    const put = (b) => { const p = E.fileRoom(b.length) >>> 0; new Uint8Array(E.memory.buffer, p, b.length).set(b); return [p, b.length]; }, z = readFileSync(new URL('../../assets/real/nyc/signs.json.gz', import.meta.url)), S = E.snPlace(['low', 'medium', 'high', 'ultra'].indexOf(c.q)) >>> 0, read = E.snFile(S, ...put(z)), no = E.snFile(S, ...put(gzipSync('{"names":[]}')));
    const of = (p) => { const I = new Int32Array(E.memory.buffer, p + 96, 10), [nP, nS, nG] = I.subarray(7), at = new Int32Array(E.memory.buffer, I[5] >>> 0, SD.names.length + 1), L = (T, p, n) => [...new T(E.memory.buffer, p >>> 0, n)], F = P.N_SHOP + P.N_NEON + P.N_BLADE + P.N_BB + P.N_BU + P.N_PO + P.N_TS + 8 + P.GLYPHS.length;
      return { numbers: L(Float64Array, p, 9), faces: L(Float64Array, I[0], F * 4), letters: L(Float64Array, I[1], P.GLYPHS.length), counts: [nP, nS, nG], posts: L(Int32Array, I[2], nP * 10), stops: L(Int32Array, I[3], nS * 5), gantries: L(Int32Array, I[4], nG * 7), names: [...at], text: L(Int32Array, I[6], at.at(-1)) }; }, mine = of(S), kit = of(K.p);
    const bad = Object.keys(kit).filter((k) => mine[k].length !== kit[k].length || mine[k].some((v, i) => Math.abs(v - kit[k][i]) > 1e-9 * Math.max(1, Math.abs(v)))); add("a World's own signs: the tier's numbers, the square, the faces, the letters, the survey", read && !bad.length && kit.posts.length > 1000, bad.join(', ') || `${kit.counts}`); add('what is no survey is refused', !no, no); E.snFree(S); K.free();
  }
  const TS = [...new Float64Array(B.E.memory.buffer, B.p + 56, 2)], names = ['shop', 'neon', 'blade', 'bb', 'wall', 'paint', 'ts', 'post', 'stop', 'gantry'];
  let tris = 0, bad = ''; // what a cell's mesh is: its triangles, and a word on anything amiss
  const look = (id, g) => {
    const F = new Float32Array(g.vertices.buffer, g.vertices.byteOffset, g.nv * 7), I = g.indices; let n = 0;
    g.runs.forEach(([first, len, box], k) => { n += len; for (let i = first; i < first + len; i++) { const v = I[i]; if (!(v < g.nv)) { bad ||= `${id} run ${k}: a point past the end`; return; } for (let a = 0; a < 3; a++) if (!(F[v * 7 + a] >= box[a] && F[v * 7 + a] <= box[a + 3])) bad ||= `${id} run ${k}: outside its box`; if (!Number.isFinite(F[v * 7 + 4] + F[v * 7 + 5])) bad ||= `${id} run ${k}: its picture`; } });
    tris += n / 3; return `${g.nv} ${n} ${Buffer.from(F.slice().buffer).toString('base64')} ${Array.from(I).join()}`;
  };
  // ---- buildings: rows of them along made-up streets, all sizes, with boards on every wall
  const R = mulberry32(11); let same = 0, other = 0;
  for (let k = 0; k < 40; k++) {
    const cx = TS[0] + (k % 2 ? 0 : (R() - 0.5) * 6000), cz = TS[1] + (k % 2 ? 0 : (R() - 0.5) * 6000), L = [], sb = []; for (let i = 0; i < 24; i++) {
      const n = 4 + (i % 3), x = cx + (R() - 0.5) * 200, z = cz + (R() - 0.5) * 200, w = 5 + R() * 25, y = 5 + R() * 10, h = 5 + R() * (i % 4 ? 30 : 90), a0 = R() * 6, P = Array.from({ length: n }, (_, j) => [x + Math.cos(a0 - j / n * 6.2831853) * w, z + Math.sin(a0 - j / n * 6.2831853) * w]), tanks = i % 5 ? 0 : 1;
      const D = new Float64Array(32 + 3 * n + 7 * tanks); D[0] = Math.floor(R() * 1e6); D[2] = n; D[3] = tanks; D[4] = i % 7 ? 1 : 0; D[6] = y; D[7] = y + h; D[8] = y + h + 1; P.forEach((p, j) => { D.set(p, 32 + j * 2); D[32 + 2 * n + j] = R() < 0.6 ? 1 : 0; }); L.push(D);
      const p = P[1], r = P[0]; sb.push([p, r, R() * 2, 3 + R() * (w - 2), y + 3, y + 3.2 + R(), R()]); }
    const D = new Float64Array(L.reduce((s, a) => s + a.length, 0)); let at = 0; for (const a of L) { D.set(a, at); at += a.length; } const lv = 1 + (k >> 1) % 2;
    const made = () => { const id = B.cell(cx, cz, D, lv > 1 ? Float64Array.from(sb.flatMap(([p, r, ...v]) => [...p, ...r, ...v])) : null), g = Q.next(), whole = g?.id === id; if (!whole) bad ||= `cell ${k}: not made first`; const m = whole && g.nv ? look('cell ' + k, g) : ''; B.drop(id); return m; };
    const m = made(); if (k < 6) { const t = tris; if (made() === m) same++; else other++; tris = t; }
  }
  add('the city cells\' signs', !bad && tris > 5000, bad || `${tris} triangles`); add('the same made twice', same === 6 && !other, `${same} the same, ${other} not`);
  // ---- the streets', as the camera goes
  bad = ''; tris = 0; let moves = 0; const seen = [];
  for (const [x, z] of [TS, [TS[0] + 30, TS[1]], [TS[0] + 300, TS[1] + 200], [SD.gantries[140] / 10, SD.gantries[141] / 10], [0, 0]]) {
    /* (the baked streets there meshed first: Node's layout isn't by being asked what kind of ground is somewhere, tools/test/node/world.mjs) */
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) W.layout.heightAt(x + i * 250, z + j * 250);
    Q.at(x, z); for (let m; (m = Q.next());) { if (!m.nv) continue; moves++; look(`street ${Math.round(m.x / 250)},${Math.round(m.z / 250)}`, m); } seen.push(Q.streets.length);
  }
  add('the street signs and gantries', !bad && tris > 5000 && moves > 20, bad || `${tris} triangles in ${moves} cells`); add('street cells come and go', seen.every((n) => n > 0) && new Set(seen).size > 1, seen.join());
  const st = B.stats; add('every kind made', names.every((k) => st[k] > 0), JSON.stringify(st)); B.free(); return out;
}
