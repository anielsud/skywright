// Writes assets/models/rooms.bin.gz, the hangar building (hangar.mjs) and the wind tunnel (tunnel.mjs), places.bin.gz, the airport (airport.mjs), the marinas (marina.mjs) and the stunt and water parks (parks/), plants.bin.gz, what grows there (plants.mjs), and parts.bin.gz: every part that is kept as a model (tools/models/parts/), at every detail. The suite partmodels fails while the file
// is not what the builders make.
//   node --import ./tools/test/node/setup.mjs tools/models/bake.mjs [parts rooms places plants: only those; the vehicles' parts take two minutes, the places a few seconds]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url'; import { gzipSync } from 'node:zlib';
import { describe, digest, listen } from './encode.mjs';
import { squeezed } from './squeeze.mjs';
import { tableOf } from './table.mjs';
import { axleOf, columnsOf, capsuleOf, measured } from './measure.mjs';
listen(); /* (before any part is built: it hears what each material is called) */
const { MODELS } = await import('./parts/index.mjs'), { capsuleLayout, capsuleCabin } = await import('./parts/capsule.mjs'), { KIND, partsIn } = await import('../../src/partModels.js'), { pack } = await import('../bake/pieces.mjs');

const PROBE = [0x123457, 0xfedcb9]; // two colours no part is painted with, a dark one and a light one: what differs between them is the part's colour
// a file being filled: put(array, z: numbers a row, sort: what it is) gives its number there, start() begins a piece that is unpacked on its own, settle() packs what is in this one (squeeze.mjs:
// each sort of array together, one after another), done() is its bytes
function filling(H) {
  const bytes = [], cuts = [], arrayAt = new Map(); let len = 0, wait = new Map(); H.arrays = [];
  const put = (a, z = 1, sort = '') => {
    const kind = KIND.findIndex((T) => a instanceof T); if (kind < 0) throw new Error(`arrays of ${a.constructor.name} are not kept`); const key = digest(a); if (arrayAt.has(key)) return arrayAt.get(key);
    const k = H.arrays.length, g = `${sort} ${kind}`; arrayAt.set(key, k); H.arrays.push([0, a.length, kind, 0]); if (!wait.has(g)) wait.set(g, []); wait.get(g).push({ k, a: a.slice(), z }); return k;
  };
  const settle = () => { for (const L of wait.values()) squeezed(L).forEach((b, i) => { const d = H.arrays[L[i].k]; d[0] = len; d[3] = b.length; bytes.push(b); len += b.length; }); wait = new Map(); };
  return { put, settle, start() { settle(); cuts.push(len); }, body: () => Buffer.concat(bytes), done() {
    settle(); let head = JSON.stringify(H); while ((Buffer.byteLength(head) + 8) % 4) head += ' '; const h = Buffer.from(head), top = Buffer.alloc(8); top.write('SKP2'); top.writeUInt32LE(h.length, 4);
    return { raw: Buffer.concat([top, h, ...bytes]), cuts: [8, 8 + h.length, ...cuts.map((c) => c + 8 + h.length)], H };
  } };
}
export function bake() {
  const H = { parts: {}, cabins: {}, measures: {}, trees: [], geos: [], mats: [] }, F = filling(H), { put } = F, geoAt = new Map(), matAt = new Map(), treeAt = new Map();
  const once = (map, list, key, v) => { if (!map.has(key)) { map.set(key, list.length); list.push(v); } return map.get(key); };
  for (const [id, build] of Object.entries(MODELS)) {
    F.start(); H.measures[id] = { ...measured(build(PROBE[0], 0)), ...capsuleOf(build(PROBE[0], 2)), ...axleOf(build(PROBE[0], 2)), ...columnsOf(build(PROBE[0], 0)) };
    H.parts[id] = [0, 1, 2].map((detail) => tree(`${id}, detail ${detail}`, (c) => build(c, detail)));
    const C = H.measures[id].capsule; if (C) { const L = capsuleLayout(C.prof, C.seat); Object.assign(C, { eye: L.eye.toArray(), zNose: L.zNose, zAft: L.zAft }); H.cabins[id] = tree(`${id}, its cabin`, () => capsuleCabin(C.prof, L)); }
  }
  // one built thing, kept: its number in H.trees (make(colour) builds it)
  function tree(what, make) {
    let D; try {
      const [A, B] = PROBE.map((c) => describe(make(c), c, put)), seen = new Map(), nth = (key) => { const n = seen.get(key) || 0; seen.set(key, n + 1); return `${key}#${n}`; }; /* (two alike in one part stay two: each may be changed) */
      if (JSON.stringify([A.nodes, A.geos]) !== JSON.stringify([B.nodes, B.geos])) throw new Error('its shape changes with its colour'); D = A;
      const mats = A.mats.map((L, i) => { const s = L.find((x) => B.mats[i].includes(x)); if (!s) throw new Error(`no one name for a material in both colours: ${L} / ${B.mats[i]}`); const m = JSON.parse(s); return m[3] ? once(matAt, H.mats, nth(s), m) : once(matAt, H.mats, s, m); });
      const turn = (v, M, G) => { if (Array.isArray(v)) return v.map((x) => turn(x, M, G)); if (!v || typeof v !== 'object') return v; if (v.$ === 'mat') return { $: 'mat', v: M[v.v] }; if (v.$ === 'geo') return { $: 'geo', v: G[v.v] }; return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, turn(x, M, G)])); };
      const geos = D.geos.map((g) => { const q = g.u ? { ...g, u: turn(g.u, mats, []) } : g; return once(geoAt, H.geos, nth(JSON.stringify(q)), q); });
      const nodes = D.nodes.map((n) => { const q = { ...n }; if (n.L?.m !== undefined && n.L.m !== null) q.L = { ...n.L, m: mats[n.L.m] }; if (n.t === 3) { if (n.g !== undefined) q.g = geos[n.g]; return q; } if (n.g !== undefined) { q.g = geos[n.g]; q.m = Array.isArray(n.m) ? n.m.map((k) => mats[k]) : mats[n.m]; } if (n.u) q.u = turn(n.u, mats, geos); return q; });
      return once(treeAt, H.trees, JSON.stringify(nodes), nodes);
    } catch (e) { e.message = `${what}: ${e.message}`; throw e; }
  }
  F.start(); const { bytes, words } = tableOf(H, 0, F.body()); H.table = put(bytes); H.words = words; // (all of it but the arrays, as the compiled code reads it: src/shop.js)
  return F.done();
}
// a three.js geometry kept: its number in H.geos
const shapes = (H, put) => (g) => H.geos.push({ a: Object.entries(g.attributes).map(([n, a]) => [n, a.itemSize, put(a.array, a.itemSize, n)]), i: put(g.index.array, 3, 'index') }) - 1;
// the hangar building (hangar.mjs), what stands on its floor (tools/hangar/props.mjs too) and its lamps, and the wind tunnel (tunnel.mjs), as the C++ that draws them reads them (rooms.mjs)
export async function bakeRooms() {
  const { hangar } = await import('./hangar.mjs'), { tunnel } = await import('./tunnel.mjs'), { roomsFile } = await import('./rooms.mjs'), { props, stood } = await import('../hangar/props.mjs'), { mesh, feet, lamps } = hangar();
  return roomsFile([['hangar', mesh], ...Object.entries(tunnel())], [...feet, ...stood(await props(256).scene()).feet], lamps);
}
// what stands at a place: the airport and the launch complex (airport.mjs), the marinas' docks (marina.mjs), New York's helipads (helipad.mjs) and street furniture (furniture.mjs), its landmarks (landmarks/index.mjs) and the parks (parks/index.mjs), a piece each
export async function bakePlaces() {
  const { PARKS } = await import('./parks/index.mjs'), { airport, launchPieces } = await import('./airport.mjs'), H = { geos: [], parks: {} }, F = filling(H), { put } = F, shape = shapes(H, put);
  const row = (v, k, on) => { const z = k === 'idx' || k === 'run' ? 3 : k === 'rods' ? 8 : on?.pos ? v.length / (on.pos.length / 3) : 1; return v.length && Number.isInteger(z) ? z : 1; }; /* (numbers a corner, in a shape: { idx, pos, ... }) */
  const down = (v, k = '', on = null) => (v === null || typeof v !== 'object' ? v : ArrayBuffer.isView(v) ? { $: put(v, row(v, k, on), k) } : Array.isArray(v) ? v.map((x) => down(x, k)) : Object.fromEntries(Object.entries(v).map(([q, x]) => [q, down(x, q, v)])));
  F.start(); H.airfields = {}; for (const id of ['lga', 'jfk']) H.airfields[id] = down((await import('./airfield.mjs')).airfield(id)); F.start(); H.airport = down(airport()); H.launch = down(launchPieces()); H.marinas = down((await import('./marina.mjs')).marinas()); H.helipads = down((await import('./helipad.mjs')).helipads()); H.furniture = Object.fromEntries(Object.entries((await import('./furniture.mjs')).furniture()).map(([k, g]) => [k, shape(g)]));
  H.landmarks = {}; for (const [name, make] of Object.entries((await import('./landmarks/index.mjs')).LANDMARKS)) { F.start(); H.landmarks[name] = down(make()); }
  { F.start(); const { levels, ...rest } = (await import('../people/fans.mjs')).bakeFans(); H.fans = { ...rest, levels: levels.map((L) => ({ ...L, index: put(L.index, 3, 'idx'), mat: put(L.mat, 1, 'mat'), pos: put(L.pos, 1, 'fanpos'), nor: put(L.nor, 1, 'fannor') })) }; }
  { F.start(); H.trains = down((await import('./trains/stored.mjs')).trains()); H.raceway = down((await import('./trains/stored.mjs')).trains('raceway')); }
  for (const [id, make] of Object.entries(PARKS)) {
    F.start(); const { mesh, coll, ...rest } = make().model(), d = { mesh: {}, coll: put(coll, 20, 'coll'), arrays: {} };
    for (const [k, g] of Object.entries(mesh)) d.mesh[k] = shape(g);
    for (const [k, v] of Object.entries(rest)) if (ArrayBuffer.isView(v)) d.arrays[k] = put(v, k === 'fans' ? 11 : 1, k); else d[k] = v;
    H.parks[id] = d;
  }
  return F.done();
}
// each place's plants and the grass (plants.mjs), a piece a form of each place's: what one quality draws is a piece or two
export async function bakePlants() {
  const { PLACES, cover, pack: corners, plantsOf } = await import('./plants.mjs'), H = { plants: {}, cover: {} }, F = filling(H), { put } = F;
  const kept = (g, near) => { const { n, idx, box, ball, ...a } = corners(g, near), r = (x) => Math.round(x * 1e4) / 1e4; return { n, tris: idx.length / 3, idx: put(idx, 3, 'idx'), ...Object.fromEntries(Object.entries(a).map(([k, v]) => [k, put(v, v.length / n, k)])), ...(a.uv instanceof Float32Array ? { wide: 1 } : {}), box: box.map(r), ball: ball.map(r) }; };
  F.start(); for (const [k, g] of Object.entries(cover())) H.cover[k] = kept(g);
  for (const id of PLACES) {
    const L = plantsOf(id); H.plants[id] = L.map((P) => ({ ...P, forms: {} }));
    for (const form of ['plain', 'lean', 'mid', '1', '2', '3', 'twigs']) { F.start(); L.forEach((P, i) => { if (P.forms[form]) H.plants[id][i].forms[form] = kept(P.forms[form], form > 0 || form === 'twigs'); }); }
  }
  return F.done();
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const write = (name, { raw, cuts, H }, say) => { const f = fileURLToPath(new URL(`../../assets/models/${name}.bin.gz`, import.meta.url)), z = pack(raw, cuts), same = existsSync(f) && readFileSync(f).equals(z); writeFileSync(f, z); console.log(`${say(H)}: ${(raw.length / 1e6).toFixed(2)} MB, ${(z.length / 1e6).toFixed(2)} packed (${same ? 'as it was' : 'changed'})`); };
  const only = process.argv.slice(2), does = (name) => !only.length || only.includes(name);
  if (does('parts')) write('parts', bake(), (H) => (writeFileSync(new URL('../../src/partsIn.js', import.meta.url), `// Made by tools/models/bake.mjs parts: which parts assets/models/parts.bin.gz has (partModels.js partsIn)\nexport const PARTS_IN = '${partsIn(H)}';\n`), false) || `${Object.keys(H.parts).length} parts, ${H.trees.length} trees, ${H.geos.length} shapes, ${H.arrays.length} arrays, ${H.mats.length} materials`);
  if (does('rooms')) { const raw = await bakeRooms(), f = fileURLToPath(new URL('../../assets/models/rooms.bin.gz', import.meta.url)), z = gzipSync(raw, { level: 9 }); z[9] = 255; writeFileSync(f, z); console.log(`the hangar and the wind tunnel: ${(raw.length / 1e6).toFixed(2)} MB, ${(z.length / 1e6).toFixed(2)} packed`); }
  if (does('places')) write('places', await bakePlaces(), (H) => `the airport, ${Object.keys(H.airfields).length} real one, the marinas, the helipads, the street furniture, ${Object.keys(H.landmarks).length} landmarks, ${Object.keys(H.parks).length} parks, ${Object.keys(H.trains).length} kinds of train car, ${H.geos.length} shapes`);
  if (does('plants')) write('plants', await bakePlants(), (H) => `the plants, ${Object.entries(H.plants).map(([k, L]) => `${k} ${L.length}`).join(', ')}`);
}
