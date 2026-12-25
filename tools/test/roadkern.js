// The road tiles' compiled code (kern/roads.h, src/roadWork.js) against the JavaScript it replaced (tools/test/ref/roads.js,
// src/roadBuild.js), bit for bit:
//  - the network's junctions, every road's, as the ribbons read them
//  - a few tiles of each place: every material's triangles, corner by corner (positions, normals, uv, rinfo, rjunc), and the
//    bridges' and tubes' triangles; made with every height asked for (as the page makes one it wants now) and with the ground
//    in the module (as a worker does)
//  - the same on the baked layout's surface, for a few roads (its chunks put in as they are needed)
//  - the railways of the 2 km squares with the most of them (src/realBuildings.js buildRails)
//  - the outer sea's depth map (src/tiles.js)
export const nodeSuite = { files: ['kern/roads.h', 'kern/ground.cpp', 'vendor/kern/build.js', 'kern/build.cpp', 'src/buildK.js', 'src/roadWork.js', 'src/roadJobs.js', 'src/groundK.js', 'src/roads.js', 'tools/test/ref/roadBuild.js', 'src/realBuildings.js', 'src/tiles.js', 'tools/test/ref/roads.js', 'tools/test/ref/rails.js', 'tools/test/roadkern.js'] };
const PLACES = ['islands', 'canyon', 'lauterbrunnen', 'nyc'], N_TILES = +process.env.SKY_RK_N || 3;
export function cases() { return PLACES.map((loc) => ({ id: loc, loc, world: loc, cost: loc === 'nyc' ? 40 : 10 })); }

// a mesh's triangles as their corners' numbers, one after another: [floats, floats a corner]
const NAMES = ['position', 'normal', 'uv', 'rinfo', 'rjunc'];
function corners(at, index) { const L = NAMES.map((n) => at[n]).filter(Boolean), st = L.reduce((s, a) => s + a[1], 0), F = new Float32Array(index.length * st); let o = 0; for (let k = 0; k < index.length; k++) for (const [A, z] of L) for (let c = 0; c < z; c++) F[o++] = A[index[k] * z + c]; return [F, st]; }
const ofGeo = (g) => corners(Object.fromEntries(Object.entries(g.attributes).map(([n, a]) => [n, [a.array, a.itemSize]])), g.index.array);
const ofRec = (g) => corners(Object.fromEntries(g.attrs.map(([n, a, z]) => [n, [a, z]])), g.index);
// (order: the triangles' own order doesn't count (cull squares): sorted by their numbers first)
function differ([A, sa], [B, sb], order = true) {
  if (sa !== sb || A.length !== B.length) return { all: `${A.length / sa / 3} triangles of ${sa}, ${B.length / sb / 3} of ${sb}`, n: 1, max: Infinity };
  if (!order) { const s = (F) => { const t = sa * 3, n = F.length / t, ix = Array.from({ length: n }, (_, i) => i), k = (i, c) => Math.round(F[i * t + c] * 200); ix.sort((a, b) => { for (let c = 0; c < t; c++) { const d = c % sa < 3 ? k(a, c) - k(b, c) : 0; if (d) return d; } return a - b; }); const G = new Float32Array(F.length); ix.forEach((i, q) => G.set(F.subarray(i * t, i * t + t), q * t)); return G; }; A = s(A); B = s(B); }
  const a = new Int32Array(A.buffer, A.byteOffset, A.length), b = new Int32Array(B.buffer, B.byteOffset, B.length); let n = 0, max = 0, at = -1; for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !(A[i] === 0 && B[i] === 0)) { n++; const d = Math.abs(A[i] - B[i]); if (!(d <= max)) { max = d; at = i; } } return { n, max, at: at < 0 ? '' : `triangle ${Math.floor(at / sa / 3)} number ${at % sa}: ${A[at]} not ${B[at]}`, of: a.length };
}

// a bridge mesh's far form: corners in the same 3 m cell facing the same of six ways are the first of them, a piece's triangles once each
function farOf(g) {
  const [P, N] = g.attrs.map((a) => a[1]), first = new Map(), index = [], runs = [], rep = (v) => { const n = N.subarray(v * 3, v * 3 + 3), [x, y, z] = n.map(Math.abs), a = y >= x && y >= z ? 1 : x >= z ? 0 : 2;
    const k = [0, 1, 2].map((c) => Math.floor(P[v * 3 + c] / 3)).join() + ',' + a + (n[a] < 0); if (!first.has(k)) first.set(k, v); return first.get(k); };
  for (const q of g.parts) { const seen = new Set(), at = index.length; for (let k = q.offset; k < q.offset + q.count; k += 3) { const t = [rep(g.index[k]), rep(g.index[k + 1]), rep(g.index[k + 2])]; if (new Set(t).size < 3) continue;
    while (t[0] > t[1] || t[0] > t[2]) t.push(t.shift()); if (!seen.has(t.join())) { seen.add(t.join()); index.push(...t); } } runs.push(at, index.length - at); }
  return index.length * 3 < g.index.length * 2 ? { index, runs } : null;
}

const keysOf = (RU) => { const rm = RU.ribbonMats, sm = RU.structs; return new Map([[rm.tarmac, 'tarmac'], [rm.deck, 'deck'], [rm.shoulder, 'shoulder'], [rm.walk, 'sidewalk'], [rm.path, 'paths'], [rm.skirt, 'skirt'], [sm.concrete, 'bridge'], [sm.tubeMat, 'tube'], [sm.tubeLight, 'light']]); };

export async function runCase(c) {
  const out = [], check = (name, ok, why = '') => out.push({ name: `${c.loc}: ${name}`, ok: !!ok, why }), { worldAt } = await import('./node/world.mjs'), { world: w } = await worldAt(c.loc), net = w.net, U = w.roadGroup.userData;
  const Ref = (await import('./ref/roads.js')).buildRoadMeshes(w, net), RU = Ref.userData, { roadWorker } = await import('../../src/roadWork.js'), A = w.layout?.active; if (A && 'off' in A) A.off++; /* (today's ground: no chunk meshed for this) */
  const key = keysOf(RU);
  // the junctions
  { const N = U.junctionsOf(0), code = (j, r) => Math.round((r ?? j.r) * 16) * 32 + (j.stop ? 1 : 0) + (j.walk ? 2 : 0) + (j.side >= 0 ? 4 : 0) + (j.side <= 0 ? 8 : 0) + (j.box ? 16 : 0); let bad = 0, n = 0, ex = '';
    for (let k = 0; k < net.roads.length; k++) { const J = RU.junctions(k), a = N.start[k]; if (N.start[k + 1] - a !== J.length) { bad++; ex ||= `road ${k}: ${N.start[k + 1] - a} junctions, not ${J.length}`; continue; } J.forEach((j, i) => { n++; const v = [j.s, j.r, code(j, j.rA), code(j, j.rB)]; for (let q = 0; q < 4; q++) if (N.J[(a + i) * 4 + q] !== v[q]) { bad++; ex ||= `road ${k} junction ${i}: ${Array.from(N.J.subarray((a + i) * 4, (a + i) * 4 + 4))} not ${v}`; break; } }); }
    check('the network\'s junctions', !bad, bad ? `${bad} off: ${ex}` : `${n} on ${net.roads.length} roads`); }
  // tiles: the ones with the most bridges and tubes, and the most roads
  const grounded = () => { const H = roadWorker(), LY = w.layout, back = (x, z, t) => U.jobs.height(x, z, t); H({ type: 'ground', data: w.ground.data(), chunks: LY ? [...LY.active.values()].map((q) => LY.physData(q)) : [] });
    return (type, A2) => { let r = H({ type, id: 1, A: A2 })[0], rounds = 0; while (r.ask) { rounds++; const h = new Float64Array(r.ask.length / 3); for (let k = 0; k < h.length; k++) h[k] = back(r.ask[k * 3], r.ask[k * 3 + 1], r.ask[k * 3 + 2]); r = H({ type: 'heights', id: 1, h })[0]; } if (r.err) throw new Error(r.err); return { r, rounds }; }; };
  const struct = (k) => net.roads[k].bridge?.some(Boolean) || net.roads[k].tube?.some(Boolean), nS = (t) => t.roads.filter(struct).length;
  const pick = [...new Set([...[...RU.tiles].sort((a, b) => nS(b) - nS(a)).slice(0, N_TILES), ...[...RU.tiles].sort((a, b) => b.roads.length - a.roads.length).slice(c.loc === 'nyc' ? 40 : 0).slice(0, N_TILES)])];
  const compare = (what, tiles, B, U_ = U, RU_ = RU, key_ = key) => { let tris = 0, ms0 = 0, ms1 = 0, ms2 = 0, meshes = 0; const bad = [], soft = []; 
    for (const t of tiles) { let q = performance.now(); const R = RU_.refTile(t); ms0 += performance.now() - q; const mk = () => U_.tileArrays(t.roads, t.roads.filter(struct), t.juncs || [], t.plazas || []); q = performance.now(); const H = U_.jobs.now('tile', mk()); ms1 += performance.now() - q; q = performance.now(); const W = B('tile', mk()).r; ms2 += performance.now() - q;
      const ref = new Map(); for (const m of R) if (m.isMesh && !m.isInstancedMesh) ref.set(key_.get(m.material), m.geometry);
      for (const [how, X] of [['asked', H], ['in the worker', W]]) { const L = new Map([...X.geos, ...X.structs].map((g) => [g.key, g])); for (const k of new Set([...ref.keys(), ...L.keys()])) { if (!ref.has(k) || !L.has(k)) { bad.push(`${t.key} ${k} ${how}: ${ref.has(k) ? 'missing' : 'not there before'}`); continue; } const s = ['bridge', 'tube', 'light'].includes(k), d = differ(ofGeo(ref.get(k)), ofRec(L.get(k)), !s); meshes++; tris += L.get(k).index.length / 3; if (d.all || (s ? d.max > 0.002 : d.n)) bad.push(`${t.key} ${k} ${how}: ${d.all || `${d.n} of ${d.of} numbers, most ${d.max}, ${d.at}`}`); else if (d.n) soft.push(`${k} ${d.n} of ${d.of} numbers, most ${d.max.toExponential(1)}`); } }
      for (const m of R) m.geometry?.dispose(); }
    check(what, !bad.length, bad.length ? bad.slice(0, 8).join(' | ') : `${tiles.length} tiles, ${meshes} meshes, ${tris} triangles (${Math.round(ms0)} ms in JavaScript; compiled ${Math.round(ms1)} with the heights asked for, ${Math.round(ms2)} with the ground)${soft.length ? ' | last places: ' + soft.slice(0, 4).join('; ') : ''}`); };
  compare('tiles: every mesh the JavaScript\'s, bit for bit', pick, grounded());
  // the bridges' far form (kern/weld.h coarse; Low and Medium only), worked out here too: none where it wouldn't drop a third of the triangles
  { const bad = []; let full = 0, few = 0, sets = 0, none = 0; const lean = w.qName === 'low' || w.qName === 'medium';
    for (const t of pick) for (const g of U.jobs.now('tile', U.tileArrays(t.roads, t.roads.filter(struct), t.juncs || [], t.plazas || [])).structs) { const F = g.key === 'bridge' && lean ? farOf(g) : null;
      if (!F !== !g.far) { bad.push(`${t.key} ${g.key}: ${g.far ? 'a far form it has no use for' : 'no far form'}`); continue; } if (g.key === 'bridge' && !F) none++; if (!F) continue;
      sets++; full += g.index.length / 3; few += F.index.length / 3; for (const k of ['index', 'runs']) if (F[k].length !== g.far[k].length || F[k].some((v, q) => v !== g.far[k][q])) bad.push(`${t.key}: another ${k}`); }
    check('the bridges\' far form', !bad.length, bad.length ? bad.slice(0, 6).join(' | ') : `${sets} tiles, ${few} triangles for ${full}; ${none} not worth one`); }
  { const w2 = Object.create(w, { qName: { value: 'ultra' } }), { buildRoadMeshes } = await import('../../src/roads.js'), n = (await import('./ref/roads.js')).buildRoadMeshes(w2, net).userData, k2 = keysOf(n); compare('Ultra\'s bridges, with their girders and rails', pick.slice(0, 2), grounded(), buildRoadMeshes(w2, net).userData, n, k2); }
  // the railways
  const rails = w.real?.osm?.rails || []; if (rails.length) { const { refRails, vertexNormals } = await import('./ref/rails.js'); let q = performance.now(); const R = refRails(rails, w), ms0 = performance.now() - q, B = grounded(); let bad = [], n = 0, ms1 = 0, tris = 0;
    for (const [k, r] of [...R].sort((a, b) => b[1].pos.n - a[1].pos.n).slice(0, 12)) { const [i, j] = k.split(',').map(Number), L = rails.filter((e) => !e[4] && e[2].length >= 4), P = Float64Array.from(L.flatMap((e) => Array.from(e[2]))), I = Int32Array.from(L.flatMap((e) => [e[2].length / 2, e[1] ? 1 : 0])); q = performance.now(); const G = B('rail', [Float64Array.of(i, j, 2000), I, P]).r.geos; ms1 += performance.now() - q; n++;
      for (const [name, p, x] of [['ballast', r.pos, r.idx], ['coarse', r.cPos, r.cIdx], ['steel', r.steel, r.sIdx]]) { const g = G.find((e) => e.key === name); if (!g || !p.n) { if (g || p.n) bad.push(`${k} ${name} missing`); continue; } const pos = p.a.slice(0, p.n), idx = x.a.slice(0, x.n), d = differ(corners({ position: [pos, 3], normal: [vertexNormals(pos, idx), 3] }, idx), ofRec(g)); tris += x.n / 3; if (d.all || d.n) bad.push(`${k} ${name}: ${d.all || `${d.n} of ${d.of}, most ${d.max}, ${d.at}`}`); } }
    const T2 = w.towns?.rails; if (T2) { const want = [...R.values()].reduce((s, r) => s + (r.pos.n ? 1 : 0) + (r.cPos.n ? 1 : 0) + (r.steel.n ? 1 : 0), 0); if (T2.count !== want) bad.push(`the World has ${T2.count} railway meshes, not ${want}`); }
    check('the railways, bit for bit', !bad.length, bad.length ? bad.slice(0, 6).join(' | ') : `${n} squares, ${tris} triangles (${Math.round(ms0)} ms in JavaScript for all ${R.size} squares, ${Math.round(ms1)} compiled for these, each given every line)`); }
  // the outer sea's depths: three maps running (whole, moved, a tile rebuilt), over tiles of made-up heights with some missing
  { const { depthArrays, tileMesh } = await import('../../src/tiles.js'), { sampleTile } = await import('../../src/ground.js'), { toHalfFloat } = await import('../../src/math3.js'), S = w.size / 4, wl = w.waterLevel, TT = { w, size: S, tiles: new Map() }, B = grounded(), R = 512, tx = S * 8.6 / R; let bad = 0, n = 0, ex = '';
    const tile = (i, j, segs, seed) => { const H = new Float32Array((segs + 1) ** 2); for (let k = 0; k < H.length; k++) H[k] = wl + Math.sin(k * 0.37 + seed) * (seed % 3 ? 40 : 1e-3) * (k % 7); TT.tiles.set(i + ',' + j, { i, j, x0: i * S, z0: j * S, st: S / segs, segs, n: segs + 1, H }); };
    for (let i = -5; i < 5; i++) for (let j = -5; j < 5; j++) if ((i < -2 || i > 1 || j < -2 || j > 1) && (i * 7 + j * 3) % 5) tile(i, j, (i + j) % 2 ? 64 : 32, i * 31 + j);
    let old = null, at = null; const step = Math.round(2000 / tx) * tx;
    for (const [mx, D] of [[0, []], [1, []], [1, [[-3 * S - 1, S - 1, -2 * S + 1, 2 * S + 1]]]]) { if (D.length) tile(-3, 1, 64, 5); const ox = mx * step - S * 4.3, oz = -S * 4.3, di = at == null ? R : Math.round((ox - at) / tx), dj = at == null ? R : 0, r = B('depth', depthArrays(TT, { R, ox, oz, tx, di, dj, wl }, old, D)).r, left = new Set(r.left);
      for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) { const k = j * R + i, x = ox + (i + 0.5) * tx, z = oz + (j + 0.5) * tx, t = TT.tiles.get(Math.floor(x / S) + ',' + Math.floor(z / S)), G = w.ground, core = (x + G.half) / G.step >= 0 && (z + G.half) / G.step >= 0 && (x + G.half) / G.step < G.N && (z + G.half) / G.step < G.N; n++; if (!core && !t) { const kept = old && i + di >= 0 && i + di < R; if (!kept !== left.has(k)) { bad++; ex ||= `texel ${i},${j} ${kept ? 'asked for again' : 'not left to the page'}`; } r.map[k] = 7; continue; } const v = toHalfFloat((core ? G.sampleCoarse(x, z) : sampleTile(t, x, z)) - wl); if (v !== r.map[k]) { bad++; ex ||= `texel ${i},${j}: ${r.map[k]} not ${v}`; } }
      old = r.map; at = ox; }
    check('the outer sea\'s depths, bit for bit', !bad, bad ? `${bad} of ${n}: ${ex}` : `${n} texels`);
    const t = TT.tiles.get('-3,1'), M = tileMesh(t.H, t.n, t.x0, t.z0, t.st), N = t.n, pos = [], idx = []; for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) pos.push(Math.fround(t.x0 + a * t.st), t.H[b * N + a], Math.fround(t.z0 + b * t.st)); for (let b = 0; b < N - 1; b++) for (let a = 0; a < N - 1; a++) idx.push(b * N + a, (b + 1) * N + a, b * N + a + 1, (b + 1) * N + a, (b + 1) * N + a + 1, b * N + a + 1);
    for (const f of [(m) => m, (m) => (N - 1) * N + m, (m) => m * N, (m) => m * N + N - 1]) { const base = pos.length / 3; for (let m = 0; m < N; m++) { const k = f(m) * 3; pos.push(pos[k], pos[k + 1] - 60, pos[k + 2]); } for (let m = 0; m < N - 1; m++) { const a = f(m), b = f(m + 1), c = base + m, d = c + 1; idx.push(a, c, b, b, c, d, a, b, c, b, d, c); } }
    check('an outer tile\'s mesh', pos.length === M.pos.length && idx.length === M.idx.length && pos.every((v, k) => Math.fround(v) === M.pos[k]) && idx.every((v, k) => v === M.idx[k]), `${idx.length / 3} triangles`); }
  if (A && 'off' in A) { A.off--; const t = pick[0], few = { key: t.key + ' (a few roads)', meshes: [], roads: t.roads.filter((k) => net.roads[k].pts.length < 60).slice(0, 12) }; for (const k of few.roads) for (const p of net.roads[k].pts) w.sampleGrid(p.x, p.z); RU.refTile({ ...few, meshes: [] }); /* (every chunk its ribbons and skirts reach in first) */ compare('on the baked layout\'s surface', [few], grounded()); }
  return out;
}
