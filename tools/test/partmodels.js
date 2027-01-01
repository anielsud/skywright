// Node suite: the parts kept as models (assets/models/parts.bin.gz, src/partModels.js) are what their builders make (tools/models/parts/): every number (to a millionth: a
// sine's last bit is not the same on every machine), name and material, at each detail, in a light, a dark and a bright colour. A builder or a helper of theirs changed: run tools/models/bake.mjs.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, listen } from '../models/encode.mjs';
listen(); /* (hears what each material is called: before any part is built) */
const { M } = await import('../../src/materials.js'), { PARTS, PAINTS } = await import('../../src/parts.js'), { MODELS } = await import('../models/parts/index.mjs'), { modelIds } = await import('../../src/partModels.js');
export const nodeSuite = { files: ['src/partModels.js', 'src/modelPack.js', 'kern/unpack.h', 'kern/inflate.cpp', 'src/*arts.js', 'src/partDetail.js', 'src/capsule.js', 'src/shapes.js', 'src/tubeFast.js', 'src/planeMaterials.js', 'src/materials.js', 'src/partMaterials.js', 'src/named.js', 'src/gunzip.js', 'assets/models/*.bin.gz', 'src/hangarEnv.js', 'tools/models/*.mjs', 'tools/people/*.mjs', 'tools/models/parts/*.mjs', 'tools/models/parks/*.mjs', 'src/placeModels.js', 'src/stuntPark.js', 'src/waterPark.js', 'src/collide.js', 'src/plantModels.js', 'src/floraBiome.js', 'src/world.js', 'src/realworld.js', 'tools/test/partmodels.js'], headless: true };
export function cases() { return [{ id: 'the list', cost: 1 }, { id: 'the capsule cabin', cost: 1 }, { id: 'a 3D tool', cost: 1 }, { id: 'a failed download', cost: 1 }, { id: 'the packing', cost: 1 }, { id: 'the hangar', cost: 2 }, { id: 'the parks', cost: 2 }, { id: 'the spectators', cost: 3 }, { id: 'the plants', cost: 2 }, { id: 'the airport', cost: 1 }, { id: 'the marinas', cost: 4, world: 'canyon' }, { id: 'the helipads', cost: 6, world: 'nyc' }, ...Object.keys(MODELS).map((id) => ({ id, cost: 1 }))]; }
const COLORS = [PAINTS[0] - 1, PAINTS[1] - 1, PAINTS[8] - 1]; // (a shade off the hangar's: in just the colour of its own trim a builder would join the two in one mesh)
// two descriptions, the same but for rounding: where they part, or ''
function apart(a, b, at = '') {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= 3e-6 * Math.max(1, Math.abs(a)) ? '' : `${at} ${a} / ${b}`;
  if (ArrayBuffer.isView(a) && a.constructor === b?.constructor && a.length === b.length) { const whole = a instanceof Uint16Array || a instanceof Uint32Array; for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && (whole || !(Math.abs(a[i] - b[i]) <= 3e-6 * Math.max(1, Math.abs(a[i]))))) return `${at}[${i}] ${a[i]} / ${b[i]}`; return ''; }
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) return a === b ? '' : `${at} ${JSON.stringify(a)?.slice(0, 80)} / ${JSON.stringify(b)?.slice(0, 80)}`;
  const K = Object.keys(a), L = Object.keys(b); if (K.length !== L.length) return `${at} ${K} / ${L}`; for (const k of K) { const w = apart(a[k], b[k], `${at}.${k}`); if (w) return w; } return '';
}
// (how a node is turned as a quaternion: which of the two the file says can hang on that last bit)
const turned = (N) => N.map(({ r, ...d }) => { if (r) { const o = new THREE.Object3D(); o.rotation.set(...r); d.q = o.quaternion.toArray(); } return d; });
const corners = (g, k) => { const a = g.attributes[k], z = a.itemSize, o = new Float32Array(g.index.count * z); for (let i = 0; i < g.index.count; i++) for (let c = 0; c < z; c++) o[i * z + c] = a.array[g.index.array[i] * z + c]; return o; }, all = (g) => Object.fromEntries(Object.keys(g.attributes).map((k) => [k, corners(g, k)]));
// the hangar building: every corner of every triangle, what stands on the floor, the lamps (not how the corners are shared: that hangs on the last bit)
async function hangarCase() {
  const { hangar } = await import('../models/hangar.mjs'), { roomsRead } = await import('../models/rooms.mjs'), { propsFile } = await import('../hangar/props.mjs'), { gunzipSync } = await import('node:zlib'), { readFileSync } = await import('node:fs'), at = (f) => readFileSync(new URL(`../../assets/${f}`, import.meta.url)), F = roomsRead(), P = await propsFile(), A = hangar();
  let w = apart(Object.keys(A.mesh), Object.keys(F.mesh), 'materials') || apart([...A.feet, ...P.feet], F.feet, 'feet') || apart(A.lamps, F.lamps, 'lamps'); for (const k in A.mesh) w ||= apart(all(A.mesh[k]), all(F.mesh[k]), k);
  const { tunnel } = await import('../models/tunnel.mjs'), T = tunnel(), U = F.tunnel; let v = apart(Object.keys(T), Object.keys(U), 'sets'); for (const k in T) { v ||= apart(Object.keys(T[k]), Object.keys(U[k]), k); for (const m in T[k]) v ||= apart(all(T[k][m]), all(U[k][m]), `${k}.${m}`); }
  /* (what stands about: byte for byte but for the places' last bits; Low's corners are the simplifier's, the same code everywhere) */
  const X = Uint8Array.from(P.file), Y = Uint8Array.from(gunzipSync(at('hangar/props.bin.gz'))), I = new Int32Array(X.buffer), J = new Int32Array(Y.buffer); let u = X.length !== Y.length ? `${X.length} bytes, stored ${Y.length}` : '', n = 0; const place = new Set(); for (let k = 0; k < I[2]; k++) { const r = I.subarray(I[3] / 4 + k * 21); for (let i = 0; i < r[9] * 16; i++) place.add(r[10] / 4 + i); for (let i = 14; i < 21; i++) place.add(I[3] / 4 + k * 21 + i); }
  const f = new Float32Array(X.buffer), g = new Float32Array(Y.buffer); for (let i = 0; i < I.length && !u; i++) if (I[i] !== J[i]) { n++; if (!place.has(i) || !(Math.abs(f[i] - g[i]) <= 3e-6 * Math.max(1, Math.abs(f[i])))) u = `word ${i}`; } for (const [name, b] of [['props_256.bin', P.small], ['props_512.bin', P.big]]) if (!b.equals(at(`hangar/${name}`))) u ||= name;
  return [{ name: 'the hangar: the model is what tools/models/hangar.mjs makes', ok: !w, why: w || `${Object.keys(A.mesh).length} meshes` }, { name: 'the wind tunnel: the model is what tools/models/tunnel.mjs makes', ok: !v, why: v || `${Object.keys(T.hall).length} meshes` }, { name: 'what stands in the hangar: the file is what tools/hangar/props.mjs makes', ok: !u, why: u || `${P.pieces.length} shapes, ${n} numbers a last bit off` }];
}
// the stunt and water parks and the canyon jump: their meshes, what you can drive on, their boost pads and what drives them
async function parksCase() {
  const { PARKS } = await import('../models/parks/index.mjs'), { parkIds, parkModel } = await import('../models/placeModels.mjs');
  const a = parkIds().sort().join(), b = Object.keys(PARKS).sort().join(), out = [{ name: 'every park has its model', ok: a === b, why: a === b ? '' : `${a} / ${b}` }];
  for (const id of a === b ? Object.keys(PARKS) : []) {
    const { mesh, ...A } = PARKS[id]().model(), { meshes, coll, ...B } = parkModel(id), M = { ...meshes(), ...meshes('chute') }; B.coll = coll(); let w = apart(Object.keys(mesh).sort(), Object.keys(M).sort(), 'meshes');
    for (const k of Object.keys(A)) w ||= apart(ArrayBuffer.isView(A[k]) ? A[k] : JSON.parse(JSON.stringify(A[k])), B[k], k); for (const k in mesh) w ||= apart(all(mesh[k]), all(M[k]), k);
    out.push({ name: `${id}: the model is what tools/models/parks makes`, ok: !w, why: w || `${Object.keys(mesh).length} meshes, ${B.coll.length / 20} triangles to drive on` });
  }
  return out;
}
// the spectators in the parks' stands: the stored figures are what tools/people/fans.mjs makes, and move as a person can; everybody has a tier under their feet, room of their own, a bench's height of air where they sit, and is in just one block
async function fansCase() {
  const { bakeFans } = await import('../people/fans.mjs'), { fansModel, parkIds, parkModel } = await import('../models/placeModels.mjs'), out = [], add = (name, why, what) => out.push({ name, ok: !why, why: why || what }), i16 = (a) => new Int16Array(a.buffer, a.byteOffset, a.length);
  const A = bakeFans(), B = fansModel(); let w = A.frames !== B.frames || A.levels.length !== B.levels.length ? `${A.frames} frames of ${A.levels.length} / ${B.frames} of ${B.levels.length}` : '', wild = '';
  for (const [l, L] of A.levels.entries()) { const M = B.levels[l]; if (w) break; w = ['index', 'mat'].map((k) => apart(L[k], M[k], `figure ${l}, ${k}`)).find(Boolean) || ''; for (const k of ['pos', 'nor']) { const x = k === 'pos' ? i16(L[k]) : L[k], y = k === 'pos' ? i16(M[k]) : M[k]; if (x.length !== y.length) w ||= `figure ${l}, ${k}: ${x.length} long / ${y.length}`; for (let i = 0; i < x.length && !w; i++) if (Math.abs(x[i] - y[i]) > 1) w = `figure ${l}, ${k}[${i}] ${x[i]} / ${y[i]}`; }
    const P = i16(M.pos), F = B.frames; for (let i = 0; i < P.length; i++) { const f = i % F, v = P[i] / 16384, d = Math.abs(P[i - f + ((f + 1) % F)] / 16384 - v), y = Math.floor(i / F) % 3 === 1; if (!(d < 0.5) || (y ? v < -0.06 || v > 1.45 : Math.abs(v) > 0.8)) wild ||= `figure ${l}: number ${i}: ${v}, ${d} on in a frame`; } }
  add('the spectators: the figures are what tools/people/fans.mjs makes', w, A.levels.map((L) => L.tris).join(', ') + ' triangles'); add('the spectators: nobody flies apart, and the last frame runs into the first', wild, `${A.frames} frames`);
  for (const id of parkIds()) {
    const { fans, blocks, meshes } = parkModel(id); if (!fans) continue; const n = fans.length / 11, G = [], M = meshes(), cells = new Map(), at = (x, z) => `${Math.floor(x)},${Math.floor(z)}`; let bad = blocks.reduce((a, b) => a + b, 0) === n && n > 100 ? '' : `${n} people, ${blocks} in the blocks`;
    for (const k of ['paint', 'near', 'far']) { const g = M[k]; if (!g) continue; const p = g.attributes.position.array, I = g.index.array; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], y = p[a + 1]; if (Math.abs(p[b + 1] - y) > 0.01 || Math.abs(p[c + 1] - y) > 0.01) continue; const t = [p[a], p[a + 2], p[b], p[b + 2], p[c], p[c + 2], y]; G.push(t);
      for (let x = Math.floor(Math.min(t[0], t[2], t[4])); x <= Math.max(t[0], t[2], t[4]); x++) for (let z = Math.floor(Math.min(t[1], t[3], t[5])); z <= Math.max(t[1], t[3], t[5]); z++) { const q = `${x},${z}`; if (!cells.has(q)) cells.set(q, []); cells.get(q).push(t); } } }
    const over = (x, z) => (cells.get(at(x, z)) || []).filter(([ax, az, bx, bz, cx, cz]) => { const s = (x0, z0, x1, z1) => (x1 - x0) * (z - z0) - (z1 - z0) * (x - x0), a = s(ax, az, bx, bz), b = s(bx, bz, cx, cz), c = s(cx, cz, ax, az); return (a >= -1e-6 && b >= -1e-6 && c >= -1e-6) || (a <= 1e-6 && b <= 1e-6 && c <= 1e-6); }).map((t) => t[6]);
    const seats = new Map(); for (let i = 0; i < n && !bad; i++) {
      const r = fans.subarray(i * 11, i * 11 + 11), [x, y, z, yaw, h] = r, who = `person ${i} at ${[x, y, z].map((v) => v.toFixed(2))}`, Y = over(x + Math.sin(yaw) * 0.32, z + Math.cos(yaw) * 0.32); if (!r.every(Number.isFinite) || h < 1.4 || h > 2 || r[6] <= 0 || r.subarray(7).some((c) => c < 0 || c > 0xffffff || c % 1)) bad = `${who}: ${[...r]}`;
      if (!Y.some((v) => Math.abs(v - y) < 0.03)) bad = `${who}: nothing under their feet (${Y.map((v) => v.toFixed(2))})`; else if (Y.some((v) => v > y + 0.03 && v < y + 1.45 * h)) bad = `${who}: something over their head`; if (!over(x, z).some((v) => v > y + 0.3 && v < y + 0.6)) bad ||= `${who}: no bench`;
      const q = `${Math.round(z * 2)},${Math.round(y * 4)}`, S = seats.get(q) || seats.set(q, []).get(q); if (S.some((v) => Math.abs(v - x) < 0.4)) bad ||= `${who}: in somebody's lap`; S.push(x);
    }
    add(`${id}: everybody has a place in the stands`, bad, `${n} people in ${blocks.length} blocks`);
  }
  return out;
}
// each place's trees, bushes, logs and stones, and the grass: corner by corner as the renderer gets them (a step apart is the same: a half may round either way on another machine); the
// game finds a plant for every variant it asks for; and one out to a .glb and in again
async function plantsCase() {
  const { PLACES, cover, pack, plantGlb, plantsOf, readPlant } = await import('../models/plants.mjs'), { openModels } = await import('../../src/partModels.js'), { noWorld } = await import('../../src/worldK.js'), { plantsReady } = await import('../../src/plantModels.js'), { biome } = await import('../../src/floraBiome.js'), { LOCATIONS } = await import('../../src/world.js'); await plantsReady();
  const F = await openModels(readFileSync(new URL('../../assets/models/plants.bin.gz', import.meta.url))), Form = (d) => ({ ball: d.ball, arrays: Object.fromEntries(['idx', 'pos', 'uv', 'nor', 'col', 'wind'].map((k) => [k, F.array(d[k])])) }), coverForms = (desert) => ['grass', desert ? 'scrub' : 'flower', 'fern'].map((k) => Form(F.H.cover[k]));
  const plantModel = (id, at, v, q) => { const { forms: D, ...is } = F.H.plants[id].find((p) => p.at === at && p.v === v), plain = Form(D.plain); return { ...is, near: q && !is.rock ? Form(D[q]) : plain, far: q && D.lean ? Form(D.lean) : plain, mid: D.mid && Form(D.mid) }; };
  const { E } = noWorld(), inC = (p, T, n) => new T(E.memory.buffer, p, n), cstr = (s) => { const b = new TextEncoder().encode(s + '\0'), p = E.aalloc(b.length) >>> 0; inC(p, Uint8Array, b.length).set(b); return p; };
  const SIZE = { pos: 3, uv: 2, nor: 4, col: 4, wind: 4 }, out = [];
  const far = (g, form, close = false) => {
    const a = pack(g, close), b = form.arrays; if (a.idx.length !== b.idx.length) return `${a.idx.length / 3} triangles / ${b.idx.length / 3}`;
    for (const [k, z] of Object.entries(SIZE)) { if (a[k].constructor !== b[k].constructor) return `${k}: ${a[k].constructor.name} / ${b[k].constructor.name}`; const step = a[k] instanceof Float32Array ? 1.01 / (close ? 1024 : 2048) : !close ? 1 : k === 'col' ? 16 : k === 'nor' ? 8 : k === 'wind' ? 15 : 1; for (let i = 0; i < a.idx.length; i++) for (let c = 0; c < z; c++) { const x = a[k][a.idx[i] * z + c], y = b[k][b.idx[i] * z + c]; if (!(Math.abs(x - y) <= step)) return `corner ${i}, ${k}: ${x} / ${y}`; } }
    return a.ball.map((x, i) => (Math.abs(x - form.ball[i]) < 2e-3 ? '' : `its size: ${a.ball} / ${form.ball}`)).find(Boolean) || '';
  };
  for (const id of PLACES) {
    const loc = LOCATIONS[id], L = plantsOf(id), bid = loc.city ? 'city' : loc.flora ? loc.flora.biome : id; let w = '', n = 0, asked = 0;
    for (const P of L) for (const q of [0, 1, 2, 3]) { const M = plantModel(id, P.at, P.v, q), near = P.forms[q] || P.forms.plain; w ||= (!P.forms.mid !== !M.mid ? 'a middle model' : M.mid && far(P.forms.mid, M.mid)) || far(near, M.near, q > 0 && near !== P.forms.plain) || far((q && P.forms.lean) || P.forms.plain, M.far) || apart([P.H, P.R, P.sway, P.rock, P.small, P.hit, P.age, P.name], [M.H, M.R, M.sway, M.rock, M.small, M.hit, M.age, M.name]); if (w && !w.startsWith(id)) w = `${P.name}, quality ${q}: ${w}`; n++; }
    let gone = ''; for (const q of [0, 1, 2, 3]) for (const gr of biome({ ...loc, id: bid, q })) for (let v = 0; v < gr.variants; v++) { asked++; try { if (plantModel(id, gr.at, v, q).sp !== gr.sp) gone ||= `${gr.sp}: ${plantModel(id, gr.at, v, q).name}`; } catch (e) { gone ||= e.message; } }
    // the game's own reader (kern/placeTrees.h): the plants of each quality, in the order of the biome's groups, as the file has them
    let own = '', read = 0; for (const q of [0, 1, 2, 3]) { E.areset(); const p = E.vgAll(cstr(id), q) >>> 0, G = biome({ ...loc, id: bid, q }).flatMap((gr) => Array.from({ length: gr.variants }, (_, v) => [gr, v])); if (!p) { own ||= `quality ${q}: none`; continue; } const n = inC(p, Float64Array, 1)[0]; if (n !== G.length) { own ||= `quality ${q}: ${n}, not ${G.length}`; continue; }
      G.forEach(([gr, v], k) => { const D = inC(p + 8 + k * 320, Float64Array, 40).slice(), M = plantModel(id, gr.at, v, q); own ||= apart([M.R, M.H, M.sway, +M.rock, +M.small, +M.hit, (gr.denseOnly ? 1 : 0) | (gr.rock ? 2 : 0) | (gr.align ? 4 : 0) | (gr.sp === 'shrub' || gr.opts?.sapling ? 8 : 0) | (gr.street ? 16 : 0), ['conifer', 'broadleaf', 'palm', 'shrub'].indexOf(gr.kind) + 1], [...D.subarray(0, 8)]);
        [M.near, M.far].forEach((f, e) => { const d = D.subarray(10 + e * 15, 25 + e * 15), { arrays: a } = f; read++; ['pos', 'uv', 'nor', 'col', 'wind', 'idx'].forEach((k, i) => { const y = inC(d[2 + i], a[k].constructor, a[k].length); if (a[k].some((x, j) => x !== y[j])) own ||= `${M.name}, quality ${q}: another ${k}`; }); }); }); }
    out.push({ name: `${id}: the game reads the plants as they are stored`, ok: !own && read > 0, why: own || `${read} forms` });
    out.push({ name: `${id}'s plants: the models are what tools/models/plants.mjs makes`, ok: !w, why: w || `${L.length} plants, ${n} compared` }, { name: `${id}: a model for every plant the game asks for`, ok: !gone && asked, why: gone || `${asked}` });
  }
  const C = cover(), g = [...coverForms(false), ...coverForms(true)], w = ['grass', 'flower', 'fern', 'grass', 'scrub', 'fern'].map((k, i) => far(C[k], g[i])).find(Boolean); out.push({ name: 'the grass: the models are what tools/models/plants.mjs makes', ok: !w, why: w || '' });
  const P = plantsOf('nyc', 'nyc_oak_1')[0], A = pack(P.forms[3]), B = pack(readPlant(plantGlb(P, 'near'))), v = Object.keys(A).map((k) => (ArrayBuffer.isView(A[k]) ? (Buffer.compare(Buffer.from(A[k].buffer), Buffer.from(B[k].buffer)) ? k : '') : '')).find(Boolean); out.push({ name: 'a plant in a 3D tool: comes back as it went', ok: !v, why: v || P.name });
  return out;
}
// the airport and the launch complex: each corner of each shape, the signs, the lamps, what is solid
const placeCase = (made) => {
  /* (kept in whole steps: a half may round either way on another machine, so one step apart is the same; not the atlas cell and seed) */
  const near = (a, b) => { for (const k of ['pos', 'nor', 'uv', 'col', 'atl']) { const x = a[k], y = b[k]; if (x.length !== y?.length) return `${k}: ${x.length} long / ${y?.length}`; if (x instanceof Float32Array) { const w = apart(x, y, k); if (w) return w; } else for (let i = 0; i < x.length; i++) if (Math.abs(x[i] - y[i]) > (k === 'atl' && i % 4 !== 2 ? 0 : 1)) return `${k}[${i}] ${x[i]} / ${y[i]}`; } return ''; };
  const sh = ({ idx, ...a }) => Object.fromEntries(Object.entries(a).map(([k, v]) => { const n = a.pos.length / 3, z = v.length / n, o = new v.constructor(idx.length * z); idx.forEach((j, i) => { for (let c = 0; c < z; c++) o[i * z + c] = v[j * z + c]; }); return [k, o]; }));
  const flat = (v, L) => (v === null || typeof v !== 'object' || ArrayBuffer.isView(v) ? v : v.idx ? `shape ${L.push(sh(v))}` : Array.isArray(v) ? v.map((x) => flat(x, L)) : Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, flat(x, L)])));
  return made.map(([name, a, b, by, count]) => { const L = [], M = [], w = apart(flat(a, L), flat(b, M), name) || L.map((s, i) => near(s, M[i])).find(Boolean); return { name: `${name}: the model is what tools/models/${by}.mjs makes`, ok: !w, why: w || `${count / 3} triangles` }; });
};
async function airportCase() {
  const { airport, launchPieces } = await import('../models/airport.mjs'), P = await import('../models/placeModels.mjs'); const A = airport(), L = launchPieces();
  return placeCase([['the airport', A, P.airportModel(), 'airport', A.near.idx.length], ['the launch complex', L, P.launchPieces(), 'airport', L.reduce((n, p) => n + p.shape.idx.length, 0)]]);
}
// the marinas' docks; the sites they were made for; the Colorado as the landing has it, against the real one
async function marinaCase() {
  const { marinas, RIVER } = await import('../models/marina.mjs'), P = await import('../models/placeModels.mjs'), { pinnedMarina } = await import('../../src/sites.js'); const M = marinas(), out = placeCase(Object.entries(M).map(([k, a]) => [`the ${k}`, a, P.marinaModel(k), 'marina', a.shape.idx.length]));
  const odd = ['islands', 'lauterbrunnen', 'nyc'].map((id) => [id, pinnedMarina(id)]).filter(([, s]) => s.len !== M.harbour.pier.len || s.channel !== 450 || s.side !== -1).map(([id]) => id); out.push({ name: 'every pinned harbour has the room its docks take', ok: !odd.length, why: odd.join() });
  const { worldAt } = await import('./node/world.mjs'), W = (await worldAt('canyon')).world, m = W.marina, { quayOf } = await import('./built.js'), quay = quayOf(W), water = (x, z) => { const p = quay.W(x, z); return W.real.waterAt(p.x, p.z, 30) ?? m.wl; }, far = Math.max(...RIVER.map(([x, y]) => Math.abs(water(x, 5.5) - m.wl - y))); out.push({ name: 'the river landing floats on the river', ok: far < 0.02, why: `at most ${far.toFixed(3)} m off its surface` });
  return out;
}
// New York's helipads and street furniture; the roofs the pads were made for, against the ones the city has
async function helipadCase() {
  const { helipads, PADS } = await import('../models/helipad.mjs'), { furniture } = await import('../models/furniture.mjs'), P = await import('../models/placeModels.mjs'); const A = helipads(), B = P.helipadModels(), F = furniture(), G = P.furnitureModels();
  const out = [], w = apart(A, B, 'helipads'), kindsOf = Object.keys(F), said = [...readFileSync(new URL('../../kern/people.h', import.meta.url), 'utf8').match(/THING\[T_SHADE\] = \{([^}]*)\}/)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]), v = kindsOf.join() !== Object.keys(G).join() ? 'which' : said.find((k) => !F[k]) ? `no ${said.find((k) => !F[k])}, which kern/people.h puts out` : kindsOf.map((k) => apart(all(F[k]), all(G[k]), k)).find(Boolean); out.push({ name: 'the helipads: the models are what tools/models/helipad.mjs makes', ok: !w, why: w || `${Object.keys(A.pads).length} pads` }, { name: 'the street furniture: the models are what tools/models/furniture.mjs makes', ok: !v, why: v || `${kindsOf.length} models` });
  const { worldAt } = await import('./node/world.mjs'), city = (await worldAt('nyc')).world, { deckOf } = await import('./built.js'), pads = Object.fromEntries(city.helipads.pads.map((p) => [p.name, deckOf(city, p)])), names = [Object.keys(pads).sort().join(), Object.keys(PADS).sort().join()];
  const odd = names[0] !== names[1] ? names.join(' / ') : Object.entries(PADS).filter(([k, r]) => ['hl', 'hw', 'off', 'back'].some((n) => !(Math.abs(pads[k][n] - r[n]) < 0.01))).map(([k]) => `${k}: ${['hl', 'hw', 'off', 'back'].map((n) => pads[k][n])}`).join('; ');
  const { HELIPAD_ROOFS } = await import('../../src/sites.js'), /* two pins are the survey's heights, not the fitted city's: how far each may be off, no more (move the pin and drop it here) */ known = { '55 Water Street': 0.125, 'One Penn Plaza': 0.75 }, off = city.towns.city.helipads.filter((h) => { const b = HELIPAD_ROOFS[h.name], r = h.roof; return !r || !(Math.abs(r.y - b.y) < (known[h.name] || 0) + 0.01) || ['cx', 'cz', 'ux', 'uz', 'hl', 'hw'].some((k) => !(Math.abs(r.box[k] - b[k]) < 0.01)); }).map((h) => `${h.name}: ${JSON.stringify({ y: h.roof?.y, ...h.roof?.box })}`);
  out.push({ name: 'every helipad is on the roof it was made for', ok: !odd, why: odd }, { name: 'the pinned roofs are where the city has them', ok: !off.length, why: off.join('; ') }); return out;
}
// a part out to a .glb and in again (tools/models/made.mjs): as it was; then with what a 3D tool may do to it
async function madeCase() {
  const { toGlb, fromGlb } = await import('../models/made.mjs'), { readGlb, writeGlb } = await import('../models/glb.mjs'), color = COLORS[1], out = [], check = (name, ok, why = '') => out.push({ name: `a part in a 3D tool: ${name}`, ok: !!ok, why });
  for (const id of ['ck_heli', 'b_fork_road', 'fus_truck']) { const A = describe(MODELS[id](color, 2), color, (v) => v), B = describe(fromGlb(MODELS[id](color, 2), toGlb(MODELS[id](color, 2), color), color), color, (v) => v); check(`${id} comes back as it went`, !(apart(A.nodes, B.nodes) || apart(A.geos, B.geos) || apart(A.mats, B.mats)), apart(A.nodes, B.nodes) || apart(A.geos, B.geos) || apart(A.mats, B.mats)); }
  const edit = (id, f) => { const { nodes, paints } = readGlb(toGlb(MODELS[id](color, 2), color)); f(nodes, paints); return fromGlb(MODELS[id](color, 2), writeGlb(nodes, paints), color); };
  const box = { geometry: new THREE.BoxGeometry(0.1, 0.1, 0.1), materials: ['My red'] }, was = MODELS.b_fork_road(color, 2);
  const got = edit('b_fork_road', (N, P) => { P['My red'] = P['M.steel().001'] = { color: [1, 0, 0, 1], metalness: 0.2, roughness: 0.4 }; N.push({ name: 'badge', parent: 0, matrix: new THREE.Matrix4().makeTranslation(0, 1, 0).toArray(), mesh: box }); const m = N.find((n) => n.mesh && n !== N.at(-1)); m.matrix = new THREE.Matrix4().makeTranslation(0.5, 0, 0).multiply(new THREE.Matrix4().fromArray(m.matrix)).toArray(); m.mesh.materials = ['M.steel().001']; });
  const L = []; got.traverse((o) => L.push(o)); const badge = L.find((o) => o.name === 'badge'), first = L.find((o) => o.isMesh);
  check('a new piece, in a paint of its own', badge?.parent === got && badge.position.y === 1 && badge.material.color.getHex() === 0xff0000 && badge.material.roughness === 0.4);
  const w0 = []; was.traverse((o) => w0.push(o)); const f0 = w0.find((o) => o.isMesh); check('a piece moved, in one of the game\'s materials', Math.abs(first.position.x - f0.position.x - 0.5) < 1e-6 && first.material === M.steel()); check('the game still knows its wheel', Object.keys(got.userData).join() === Object.keys(was.userData).join());
  let said = ''; try { edit('b_fork_road', (N) => { const i = N.findIndex((n) => /^0\b/.test(n.name)); N[i].name = 'part'; }); } catch (e) { said = e.message; } { const { FILE_, partsIn } = await import('../../src/partModels.js'), { PARTS_IN } = await import('../../src/partsIn.js'); check('the code knows which parts the file has (a device\'s older copy is asked for again)', partsIn(FILE_().H) === PARTS_IN, `${partsIn(FILE_().H)}, ${PARTS_IN}`); } check('a part without its first piece is refused', /starts with 0/.test(said), said);
  return out;
}
// a crew capsule's first-person cabin, and what src/capsule.js reads of where the eye goes and the cabin ends
async function cabinCase() {
  const { capsuleLayout, capsuleCabin } = await import('../models/parts/capsule.mjs'), { cabinOf, measuresOf } = await import('../../src/partModels.js'), out = [], ids = modelIds().filter((id) => measuresOf(id).capsule);
  for (const id of ids) {
    const C = measuresOf(id).capsule, L = capsuleLayout(C.prof, C.seat), A = describe(capsuleCabin(C.prof, L), COLORS[0], (v) => v), B = describe(cabinOf(id), COLORS[0], (v) => v), names = (D) => D.mats.map((m) => m[0]);
    const w = apart(turned(A.nodes), turned(B.nodes), 'node') || apart(A.geos, B.geos, 'shape') || apart(names(A), names(B), 'material') || apart([L.eye.toArray(), L.zNose, L.zAft], [C.eye, C.zNose, C.zAft], 'eye and ends');
    out.push({ name: `${id}: its cabin is what tools/models/parts/capsule.mjs makes`, ok: !w, why: w || `${A.geos.length} meshes, ${A.geos.reduce((n, g) => n + g.i.length / 3, 0)} triangles` });
  }
  out.push({ name: 'the Rocket Stage has a cabin', ok: ids.includes('fus_rocket'), why: ids.join() }); return out;
}
// a download that fails twice is asked for a third time, straight from the network; one that keeps failing says so. And the file of the release before, which a device
// has until the launch's download is in (sw.js answers from it, whatever the cache mode), is not the end of it: the site's is asked for
async function failedCase() {
  const { loadModels } = await import('../../src/partModels.js'), real = globalThis.fetch, asked = []; let bad = 2, got = null, said = '', old = null, after = null;
  globalThis.fetch = (u, o) => { const at = String(u?.url ?? u); if (!/places\.bin\.gz(\?|$)/.test(at)) return real(u, o); asked.push(at.endsWith('?sky-dl=1') ? 'site' : 'any'); if (old) return at.endsWith('?sky-dl=1') ? real(u, o) : Promise.resolve(new Response(old)); return bad-- > 0 ? (bad ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(new Response('', { status: 503 }))) : real(u); };
  try { got = await loadModels('places', [1, 1]); bad = 9; await loadModels('places', [1, 1]).catch((e) => { said = e.message; });
    const b = Buffer.alloc(16); b.write('SKPM'); b.writeUInt32LE(4, 4); b.write('{}  ', 8); old = (await import('node:zlib')).gzipSync(b); const n = asked.length; after = await loadModels('places', [1, 1]).catch((e) => e); after = after?.H?.airport ? asked.splice(n).join() : `${after}`; } finally { globalThis.fetch = real; }
  const ok = !!got?.H.airport && asked.join() === 'any,site,site,any,site,site' && said.startsWith(`assets/models/places.bin.gz: `); return [{ name: 'a failed download is asked for again', ok, why: `asked: ${asked.join()}; then "${said}"` }, { name: 'a device with the file of the release before gets the new one', ok: after === 'any,site', why: after }];
}
// how arrays are packed (src/modelPack.js): each way gives back the bits that went in, odd numbers too, in both modules that open them; bytes cut short, too many or spoilt are refused, never
// read past; and so is a file in another form
async function packingCase() {
  const { squeezed } = await import('../models/squeeze.mjs'), { GRID, ONE, PLAIN, STEPS, TABLE, UNIT, KIND, unpacked } = await import('../../src/modelPack.js'), { openModels } = await import('../../src/partModels.js'), { works, put } = await import('../../src/worksK.js'), out = [], raw = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  let s = 7; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647, list = (T, n, f) => T.from({ length: n }, (_, i) => f(i)), dir = (i) => { const a = Math.floor(i / 3) * 0.37, b = Math.floor(i / 3) * 0.11; return [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)][i % 3]; };
  const odd = [0, -0, 1, -1, NaN, Infinity, -Infinity, 1e-45, -1e-45, 3.4e38, 0.1, 1e-20], seen = new Set(), bad = [], all = [];
  const L = { odd: [Float32Array.from([...odd, ...odd, ...odd]), 3], directions: [list(Float32Array, 900, dir), 3], 'directions along the axes': [list(Float32Array, 900, (i) => [0, -0, -1, 1, 0, -0, 1e-9, -1, 1e-9][i % 9]), 3], steps: [list(Float32Array, 900, (i) => (i % 7 ? Math.round(rnd() * 90000 - 45000) / 2048 : -0)), 3], columns: [list(Float32Array, 900, (i) => [i / 7, 0.3, (i % 30) / 9][i % 3]), 3], 'one table': [list(Float32Array, 4000, () => Math.round(rnd() * 9) / 7), 20], noise: [list(Float32Array, 900, () => rnd() * 1e6 - 5e5), 1],
    corners: [list(Uint16Array, 900, (i) => (i * 7919) % 65536), 3], 'wide corners': [list(Uint32Array, 900, (i) => (i * 2654435761) >>> 0), 3], signed: [list(Int8Array, 900, (i) => ((i * 5) % 256) - 128), 4], bytes: [list(Uint8Array, 901, (i) => (i * i) & 255), 1], doubles: [list(Float64Array, 300, () => rnd() / 3), 1], one: [Float32Array.of(0.1), 1], none: [new Float32Array(0), 3] };
  const E = works(), there = (b, a, kind) => { E.areset(); const p = put(E, Uint8Array.from(b)), q = E.halloc(a.byteLength + 16) >>> 0, ok = E.unpack(p, b.length, a.length, kind, q), r = ok ? Buffer.from(new Uint8Array(E.memory.buffer, q, a.byteLength).slice()) : null; E.hfree(q); return r; };
  for (const [k, [a, z]] of Object.entries(L)) for (const b of squeezed([{ a, z }], true).flat()) { const kind = KIND.findIndex((T) => a instanceof T); seen.add(b[0]); all.push([k, b, a, kind]); if (!raw(unpacked(b, 0, a.length, kind, b.length)).equals(raw(a))) bad.push(`${k}, way ${b[0]}`); if (!there(b, a, kind)?.equals(raw(a))) bad.push(`${k}, way ${b[0]}, in the works`); }
  const no = [PLAIN, STEPS, GRID, TABLE, ONE, UNIT].filter((w) => !seen.has(w)); out.push({ name: 'the packing: every way gives back the same bits', ok: !bad.length && !no.length, why: bad.slice(0, 4).join('; ') || (no.length ? `never tried: ${no}` : `${all.length} packed`) });
  const got = []; const refused = (b, a, kind) => { let r = false; try { unpacked(b, 0, a.length, kind, b.length); } catch (e) { r = /not whole/.test(e.message); } return r && !there(b, a, kind); };
  for (const [k, b, a, kind] of all) { if (!refused(b.subarray(0, b.length - 1), a, kind) || !refused(Buffer.concat([b, Buffer.of(0)]), a, kind)) got.push(`${k}, way ${b[0]}: a byte short or over`); const w = Buffer.from(b); w[0] = 9; if (!refused(w, a, kind)) got.push(`${k}: a way there isn't`); if (b[0] === TABLE || b[0] === ONE || b[0] === UNIT) { const t = Buffer.from(b); t.writeUInt32LE(0xffffffff, 2); if (!refused(t, a, kind)) got.push(`${k}, way ${b[0]}: a table past the end`); } }
  out.push({ name: 'the packing: broken bytes are refused', ok: !got.length, why: got.slice(0, 4).join('; ') });
  const old = Buffer.alloc(16); old.write('SKPM'); old.writeUInt32LE(4, 4); old.write('{}  ', 8); let said = ''; try { await openModels((await import('node:zlib')).gzipSync(old)); } catch (e) { said = e.message; } out.push({ name: 'a file in the form before is refused', ok: /SKP2.*SKPM/.test(said), why: said }); return out;
}
export async function runCase(c) {
  if (c.id === 'a failed download') return failedCase(); if (c.id === 'the packing') return packingCase(); if (c.id === 'the capsule cabin') return cabinCase();
  if (c.id === 'the list') { const a = modelIds().sort().join(), b = Object.keys(MODELS).sort().join(), no = Object.keys(PARTS).filter((id) => !PARTS[id].build); return [{ name: 'every builder has its model, every model its builder', ok: a === b && !no.length, why: a === b ? no.join() : `${a} / ${b}` }]; }
  if (c.id === 'a 3D tool') return madeCase(); if (c.id === 'the hangar') return hangarCase(); if (c.id === 'the parks') return parksCase(); if (c.id === 'the spectators') return fansCase(); if (c.id === 'the plants') return plantsCase(); if (c.id === 'the airport') return airportCase(); if (c.id === 'the marinas') return marinaCase(); if (c.id === 'the helipads') return helipadCase();
  const bad = []; let n = 0;
  for (const color of COLORS) for (const detail of [0, 1, 2]) {
    const A = describe(PARTS[c.id].build(color, { detail }), color, (v) => v), B = describe(MODELS[c.id](color, detail), color, (v) => v), w = apart(turned(A.nodes), turned(B.nodes), 'node') || apart(A.geos, B.geos, 'shape'); n += A.nodes.length;
    const m = A.objects.findIndex((q, i) => q !== B.objects[i] && !(A.mats[i][0] === B.mats[i]?.[0] && A.mats[i][0].endsWith(',1]'))); /* (a copy of its own: another copy of the same) */
    if (w) bad.push(`detail ${detail}: ${w}`); if (A.objects.length !== B.objects.length || m >= 0) bad.push(`detail ${detail}, #${color.toString(16)}: material ${m}: ${A.mats[m]?.[0]} / ${B.mats[m]?.[0]}`);
  }
  return [{ name: `${c.id}: the model is what its builder makes`, ok: !bad.length, why: bad.slice(0, 4).join('; ') || `${n} nodes` }];
}
