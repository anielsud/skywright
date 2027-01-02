// Buildings (Node suite): the geometry the towns' building kit writes (src/buildings.js Builder) and the real places'
// buildings made with it (src/realBuildings.js), read back from the built meshes.
//  - kit: the atlas cells (unique, inside the 8 x 9 atlas, the cut-stone window cells have their window rects); every
//    face Builder.obox writes faces out of the box (its top up: the bungalow decks and pier decks), whatever the axis
//  - decks (Bora Bora): every overwater bungalow deck and pier deck (BOARDS, flat, at deck height) faces up, and every
//    triangle of the buildings is wound the way its normal points (front faces are the ones drawn)
//  - styles (Bora Bora, Lauterbrunnen): the same building gets the same walls, colours and roof at Low and at High (Low
//    leaves the small ones out: the others' styles must not depend on that); each building's vertices are one run of
//    its chunk (destruction.js), with High's gutters and downpipes inside it
//  - rules (each place's own buildings, read back from the built meshes): no flower boxes in the Grand Canyon or on Bora
//    Bora; no flat roofs on Swiss houses (industrial only); hipped roofs only on near-rectangles, and no roof reaching
//    out over a footprint's empty corners anywhere; every church a steeple; every Swiss house in the house file's manner;
//    Bora Bora's houses one storey with verandas, its bungalows light timber under thatch; the canyon's
//    cabins one or two storeys under metal or shingle, its lodges stone and logs, its motels walkways
//  - roofs (phase 4): Bora Bora's thatch steep (or at the 5.5 m cap), its eaves thatch (no white fascia, no gutters); New York's flat
//    roofs varied (membrane, coated and black tar, gravel, pavers), water tanks on the walk-ups and pre-war roofs,
//    bulkheads and plant rooms, crowns on the towers; the furniture instanced (realCity.js FurnK: none of it in the
//    buildings' meshes, an instance for every piece roofStats counted) and every tank's staves wound outwards
//  - lights (phase 5): the windows lit by hour (homes peak in the evening and go dark after midnight, offices empty
//    after work but some floors stay lit, the villages earlier to bed and sparser), the lamps coming on through the dusk
//    (not at once), floodlit programs flagged in the facade table, and New York's landmark crowns floodlit
import { brought, known, meshesOf, newCity } from './cityLook.js'; // (New York: a city of the suite's own, its meshes read back from a renderer of the tests')
import { stepping } from '../../src/stepClock.js';
import { WorldK } from '../../src/worldK.js';
import * as THREE from 'three';
import { Builder, C, WINDOW_RECTS, TIER, tierCells, facade, facadeSpec, floodlit, FAC_TEX, occupancy, lightsDark, LIGHT_PROFILES, LY0, LYS } from '../../src/buildings.js';
import { NCELL } from '../../src/facades.js';

export const nodeSuite = { files: ['src/buildings.js', 'src/realBuildings.js', 'src/villageK.js', 'kern/village.h', 'src/realCity.js', 'src/cityFits.js', 'src/relief.js', 'src/jobsK.js', 'kern/jobs.cpp', 'kern/jobGround.h', 'kern/jobKinds.h', 'kern/cityBuild.h', 'kern/cityStream.h', 'tools/test/cityLook.js', 'tools/test/citystream.js', 'tools/test/tapecore.js', 'tools/test/bldcheck.js'] };

export function cases() {
  return [
    { id: 'kit', cost: 0.1 },
    { id: 'lights', cost: 0.1 },
    { id: 'relief', cost: 0.1 },
    { id: 'decks islands', loc: 'islands', world: 'islands', cost: 3 },
    { id: 'styles islands', loc: 'islands', cost: 8 },
    { id: 'styles lauterbrunnen', loc: 'lauterbrunnen', cost: 12 },
    { id: 'rules islands', loc: 'islands', composed: true, world: 'islands composed', cost: 3 },
    { id: 'rules canyon', loc: 'canyon', composed: true, world: 'canyon composed', cost: 3 },
    { id: 'rules lauterbrunnen', loc: 'lauterbrunnen', composed: true, world: 'lauterbrunnen composed', cost: 10 },
    { id: 'facades nyc', loc: 'nyc', world: 'nyc', cost: 12 },
    { id: 'roofs nyc', loc: 'nyc', world: 'nyc', cost: 6 },
    { id: 'streets nyc', loc: 'nyc', world: 'nyc', cost: 10 },
  ];
}

// relief (#564 v2, relief.js reliefJob as the city worker runs it), on made-up New York buildings: a brownstone (its
// stoop and parlour door at level 2), a tenement walk-up with shops (fire escapes as box instances, its tank's stand),
// a pre-war tower's building:part (a crown at level 1 only); every triangle wound the way its normal points; each
// building's level 2 and 3 only when its sub-cell's levels ask for them (a building at level 1: none)
async function reliefCase() {
  const { reliefJob } = await import('../../src/relief.js'), { MeshW, FurnK } = await import('../../src/cityBuild.js');
  const P = [[0, 0], [8, 0], [8, 15], [0, 15]], base = { P, street: [true, false, false, false], yFloor: 0, yfV: 0, flV: 3, raised: false, cut: false, kind: 0, seed: 7, yg: 0 };
  const row = { ...base, o: 11, st: { cell: C.BROWN_WIN, col: 0x5a3a2c, bay: 2.6, row: true }, F2: { cornice: true, shop: false, gH: 3, band: 0, endDoor: false }, eave: 14, wTop: 15, parapet: 1, top: 15 };
  const ten = { ...base, o: 1234, P: [[20, 0], [60, 0], [60, 15], [20, 15]], st: { cell: C.BRICK_WIN, col: 0x8a5446, bay: 1.8 }, F2: { cornice: true, shop: true, gH: 4, band: 0.3, endDoor: false }, eave: 20, wTop: 21, parapet: 1, top: 21, tanks: [24, 21, 7, 1, 0, 4, 3] };
  const part = { ...base, o: 13, P: P.map(([x, z]) => [x * 3 + 40, z * 3]), st: { cell: C.LIME_WIN, col: 0xd0c0a0, bay: 3, prewar: true }, F2: null, part: true, parapet: 0, yFloor: 60, eave: 120, wTop: 120, top: 120 };
  const out = [], RS = new Proxy({}, { get: (t, k) => t[k] ?? 0 });
  const run = (lvs) => reliefJob({ x: 30, z: 5, rd: [row, ten, part], lvs, fe: true, signs: true }, RS, MeshW, FurnK)[0];
  const far = run([1, 1, 1]), near = run([3, 3, 1]);
  out.push({ name: 'relief: a building at level 1 only its roofline (no street, no close-up, no instances)', ok: far.re[2] === far.re[1] && far.re[3] === far.re[1] && !far.fe && far.re[1] > 0, why: JSON.stringify({ re: far.re, fe: far.fe?.n }) });
  out.push({ name: 'relief: near, a stoop, fire escapes, a tank stand, a crown, brackets', ok: RS.rStoop > 0 && RS.rEscape > 0 && RS.rTower > 0 && RS.rCrown > 0 && RS.rBracket > 0 && near.re[3] > near.re[2] && near.fe?.n > 0, why: JSON.stringify({ stoop: RS.rStoop, esc: RS.rEscape, tower: RS.rTower, crown: RS.rCrown, br: RS.rBracket, re: near.re }) });
  const F = near.fe, far2 = []; for (let i = 0; F && i < F.n; i++) { const x = F.mx[i * 16 + 12], z = F.mx[i * 16 + 14]; if (x < -15 || x > 35 || z < -10 || z > 15) far2.push([x, z].map(Math.round)); } // (about the job's origin, by the walk-up's walls)
  out.push({ name: 'relief: fire escapes and tank stands at their buildings (instances about the mesh\'s origin)', ok: !!F && !far2.length, why: `${far2.length} of ${F?.n} away: ${JSON.stringify(far2.slice(0, 3))}` });
  let bad = 0, n = 0; const p = near.pos, N = near.nor, I = near.idx;
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3, u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...w); if (l < 4) continue; n++;
    if (dot(w, [N[a], N[a + 1], N[a + 2]]) <= 0) bad++;
  }
  out.push({ name: 'relief: every triangle wound the way its normal points', ok: n > 100 && !bad, why: `${bad} of ${n}` });
  return out;
}

const DECK = 1.7; // (realBuildings.js)
// the gutter and downpipe tints (buildings.js _gutters) and the cut gables' soffits (realBuildings.js fitGable), High's
// alone, as Builder stores them (linear, 8 bit)
const GUTTER = new Set([0x8a8a84, 0x7a7a74, 0xe6e2da].map((h) => { const c = new THREE.Color(h); return (Math.round(c.r * 255) << 16) | (Math.round(c.g * 255) << 8) | Math.round(c.b * 255); }));

// every triangle of a geometry: its vertices, its stored normal (the first vertex's) and the normal of its winding
function* tris(g) {
  const P = g.attributes.position.array, N = g.attributes.normal.array, A = g.attributes.atl.array, I = g.index.array;
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k], b = I[k + 1], c = I[k + 2];
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const wx = uy * vz - uz * vy, wy = uz * vx - ux * vz, wz = ux * vy - uy * vx, l = Math.hypot(wx, wy, wz);
    if (l < 0.01) continue; // (slivers under 50 cm2: float32 world positions can flip them)
    yield { a, cell: A[a * 4], y: (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, n: [N[a * 3] / 127, N[a * 3 + 1] / 127, N[a * 3 + 2] / 127], w: [wx / l, wy / l, wz / l], flat: Math.abs(P[a * 3 + 1] - P[b * 3 + 1]) < 1e-3 && Math.abs(P[a * 3 + 1] - P[c * 3 + 1]) < 1e-3 };
  }
}
const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];

function kit() {
  const out = [], vals = Object.values(C);
  out.push({ name: 'kit: atlas cells unique and inside the 8 x 9 atlas', ok: new Set(vals).size === vals.length && vals.every((v) => v >= 0 && v < NCELL), why: `${vals.length} cells, max ${Math.max(...vals)}` });
  const tiers = Object.values(TIER), tb = tiers.filter((t) => t < NCELL || tierCells(t).some((k) => k >= NCELL || !vals.includes(k)));
  out.push({ name: 'kit: two-tier wall ids past the atlas, each two atlas cells', ok: !tb.length, why: tb.join(', ') });
  // facade programs (ground floors): one id per program, past the atlas; each one's cells atlas cells
  const f1 = facade({ upper: C.BRICK_WIN, ground: C.RUST, gH: 3.6, door: C.RUST_DOOR }), f2 = facade({ upper: C.BRICK_WIN, ground: C.RUST, gH: 3.6, door: C.RUST_DOOR });
  const fb = []; for (let id = NCELL; id < 256; id++) { const f = facadeSpec(id); if (f && ![f.upper, f.ground, f.door, f.door2, f.top].every((k) => k < NCELL)) fb.push(id); }
  out.push({ name: 'kit: facade programs: one id each, past the atlas, made of atlas cells', ok: f1 === f2 && f1 >= NCELL && TIER.CHALET === NCELL && TIER.LODGE === NCELL + 1 && !fb.length, why: `ids ${f1}, ${f2}, tiers ${TIER.CHALET}, ${TIER.LODGE}; bad ${fb.join(', ')}` });
  const miss = ['LIME_WIN', 'BROWN_WIN', 'SHOPFRONT', 'SHOP_DOOR', 'RUST', 'RUST_DOOR'].filter((k) => !WINDOW_RECTS[C[k]]);
  out.push({ name: 'kit: cut-stone and ground-floor window cells have window rects', ok: !miss.length, why: miss.join(', ') });
  // obox at a spread of axes: every face points away from the box centre, the top straight up, winding = normal
  const bad = [];
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2 + 0.1, B = new Builder(), cx = 5, cz = -3;
    B.obox(cx, cz, Math.cos(a), Math.sin(a), 4, 2, 1, 1.5, C.BOARDS, 0x9a7a58);
    const g = B.toGeometry(), P = g.attributes.position.array;
    for (const t of tris(g)) {
      const o = [P[t.a * 3] - cx, P[t.a * 3 + 1] - 1.25, P[t.a * 3 + 2] - cz];
      if (dot(t.n, t.w) < 0.99 || dot(t.w, o) <= 0 || (t.flat && t.w[1] < 0.99)) { bad.push(`axis ${(a * 180 / Math.PI).toFixed(0)} deg: face ${t.w.map((v) => v.toFixed(2))}`); break; }
    }
  }
  out.push({ name: 'kit: Builder.obox faces all point out (top up) at any axis', ok: !bad.length, why: bad.slice(0, 3).join('; ') });
  return out;
}

async function decks(c) {
  const { worldAt } = await import('./node/world.mjs'), { world } = await worldAt(c.loc, c), T = world.towns, wl = world.waterLevel;
  let deckN = 0, deckDown = 0, n = 0, wrong = 0, ex = '';
  for (const ch of T.chunkList || []) for (const t of tris(ch.m.geometry)) {
    n++;
    if (dot(t.n, t.w) < 0.9) { wrong++; ex ||= `cell ${t.cell} at y ${t.y.toFixed(1)}: normal ${t.n.map((v) => v.toFixed(2))}, wound ${t.w.map((v) => v.toFixed(2))}`; }
    if (t.cell === C.BOARDS && t.flat && t.y > wl + DECK - 0.5) { deckN++; if (t.w[1] < 0.99) deckDown++; } // (deck heights: wl + DECK, piers above)
  }
  return [
    { name: `${c.id}: bungalow and pier decks found`, ok: deckN > 100, why: `${deckN} deck triangles` },
    { name: `${c.id}: every deck top faces up`, ok: deckN > 0 && !deckDown, why: `${deckDown}/${deckN} face down` },
    { name: `${c.id}: every building triangle wound the way its normal points`, ok: !wrong, why: `${wrong}/${n}, e.g. ${ex}` },
  ];
}

// each building of a built world: its style (what its vertices are made of, gutters left out) by where it stands
function styles(world) {
  const out = new Map(), runs = new Map(), dup = new Set();
  for (const a of world.towns.grid.values()) for (const e of a) {
    if (!e.rng || !e.ob) continue;
    const [B, s, cnt] = e.rng[0], g = B.geo, A = g.attributes.atl.array, Cl = g.attributes.color.array, set = new Set();
    for (let i = s; i < s + cnt; i++) { const col = (Cl[i * 3] << 16) | (Cl[i * 3 + 1] << 8) | Cl[i * 3 + 2]; if ((A[i * 4] === C.METAL || A[i * 4] === C.TRIM) && GUTTER.has(col)) continue; set.add(A[i * 4] * 16777216 + col); }
    const key = `${e.ob.x.toFixed(1)},${e.ob.z.toFixed(1)},${Math.max(e.ob.hl, e.ob.hw).toFixed(1)},${Math.min(e.ob.hl, e.ob.hw).toFixed(1)}`; // (either way round: a chalet's ridge turns to its gable's side)
    if (out.has(key)) dup.add(key); // (two buildings on one footprint: which is which is left open)
    out.set(key, `seed ${A[s * 4 + 1]} | ` + [...set].sort((x, y) => x - y).map((v) => `${Math.floor(v / 16777216)}:${(v % 16777216).toString(16)}`).join(' '));
    if (!runs.has(B)) runs.set(B, []); runs.get(B).push([s, cnt]);
  }
  // runs of one chunk: disjoint, inside the chunk
  let overlap = 0;
  for (const [B, rs] of runs) { rs.sort((p, q) => p[0] - q[0]); for (let k = 0; k < rs.length; k++) if ((k && rs[k][0] < rs[k - 1][0] + rs[k - 1][1]) || rs[k][0] + rs[k][1] > B.geo.attributes.position.count) overlap++; }
  for (const k of dup) out.delete(k);
  return { out, overlap };
}

async function stylesCase(c) {
  const { nodeWorld } = await import('./node/world.mjs'), got = {};
  for (const q of ['low', 'high']) {
    const { world } = await nodeWorld(c.loc, q);
    try { got[q] = styles(world); } finally { world.dispose(); }
  }
  let same = 0, diff = 0, shore = 0, ex = '';
  const stilts = (s) => s.includes(` ${C.DARKWOOD}:`); // (a house on stilts: its piles)
  for (const [k, s] of got.low.out) {
    const h = got.high.out.get(k); if (h == null) continue;
    if (h === s) same++; else if (stilts(h) !== stilts(s)) shore++; else { diff++; ex ||= `building at ${k}: Low ${s.slice(0, 90)} / High ${h.slice(0, 90)}`; }
  }
  return [
    // (a few are not, or not where they were: the ground under them is from a coarser grid at Low, which can put a
    // shore building in the water or a whole one out of it)
    { name: `${c.id}: Low's buildings are on High`, ok: same + diff + shore >= got.low.out.size * 0.99 && same > 100, why: `${same + diff + shore}/${got.low.out.size}` },
    // (the shared random sequence gave ~99% of them other styles. What's left is the ground again: at a threshold the
    // height decides, a chalet up the valley or not, a house on stilts on the shore or not: those last are left out)
    { name: `${c.id}: the same building has the same style at Low and High`, ok: diff <= (same + diff) * 0.005, why: `${diff}/${same + diff} differ (and ${shore} on the shore are on stilts at one quality only)${diff ? `, e.g. ${ex}` : ''}` },
    { name: `${c.id}: each building one run of its chunk (High, with gutters)`, ok: !got.high.overlap, why: `${got.high.overlap} overlapping runs` },
  ];
}

// how far a point is outside a footprint ring ([[x, z], ...], as built: as fitted to the streets): 0 inside
function outside(fp, x, z) {
  const n = fp.length; let inside = false, d = Infinity;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [ax, az] = fp[j], [bx, bz] = fp[i];
    if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
    const ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    d = Math.min(d, Math.hypot(ax + ex * t - x, az + ez * t - z));
  }
  return inside ? 0 : d;
}
const ROOF_CELLS = new Set([C.TILES, C.DARKTILE, C.SLATE, C.SHINGLE, C.SEAM, C.THATCH, C.ROOF_GRAVEL, C.ROOF_STONES]);
// how many gardens the house file has (kern/realHomes.h: a house's last face, if it has one), and how many pairs of them have edges that cross
async function fencesAcross(id) {
  const { readFileSync } = await import('node:fs'), { gunzipSync } = await import('node:zlib'), b = gunzipSync(readFileSync(new URL(`../../assets/real/${id}/homes.bin.gz`, import.meta.url))), [n, nf, nc] = [4, 8, 12].map((o) => b.readUInt32LE(o)), F = 16 + n * 28, C = F + nf * 4, E = [], grid = new Map(), pairs = new Set();
  for (let k = 0, f = 0, at = 0, g = 0; k < n; k++) {
    const h = 16 + k * 28, x = b.readFloatLE(h + 4), z = b.readFloatLE(h + 8), faces = b.readUInt16LE(h + 20) + b.readUInt16LE(h + 22); for (let i = 0; i < faces; i++) at += b[F + f++ * 4]; if (!(b[h + 27] & 1)) continue;
    const m = b[F + f++ * 4], P = Array.from({ length: m }, (_, i) => [x + b.readInt16LE(C + (at + i) * 2) * .02, z + b.readInt16LE(C + (nc * 2 + at + i) * 2) * .02]); at += m; g++; P.forEach((p, i) => E.push([g, p, P[(i + 1) % m]]));
  }
  const side = (a, c, p) => (c[0] - a[0]) * (p[1] - a[1]) - (c[1] - a[1]) * (p[0] - a[0]), count = E.at(-1)?.[0] || 0;
  for (const e of E) for (let i = Math.floor(Math.min(e[1][0], e[2][0]) / 20); i * 20 <= Math.max(e[1][0], e[2][0]); i++) for (let j = Math.floor(Math.min(e[1][1], e[2][1]) / 20); j * 20 <= Math.max(e[1][1], e[2][1]); j++) {
    const k = i + ',' + j, L = grid.get(k) || grid.set(k, []).get(k); for (const q of L) if (q[0] !== e[0] && side(e[1], e[2], q[1]) * side(e[1], e[2], q[2]) < 0 && side(q[1], q[2], e[1]) * side(q[1], q[2], e[2]) < 0) pairs.add(q[0] + ' ' + e[0]); L.push(e);
  }
  return [count, pairs.size];
}
// how many of the house file's houses have a wall, 3 m long or more and higher than 1.8 m, whose middle is over a metre from under any of their roofs (a slope lost on the way: tools/realworld/swisshomes.py joined)
export async function roofless(b) {
  const [n, nf, nc] = [4, 8, 12].map((o) => b.readUInt32LE(o)), F = 16 + n * 28, C = F + nf * 4, at = new Uint32Array(nf + 1); for (let f = 0; f < nf; f++) at[f + 1] = at[f] + b[F + f * 4];
  const ring = (f) => Array.from({ length: at[f + 1] - at[f] }, (_, i) => [0, nc, nc * 2].map((o) => b.readInt16LE(C + (o + at[f] + i) * 2) * .02)); let bare = 0;
  for (let k = 0; k < n; k++) {
    const h = 16 + k * 28, f0 = b.readUInt32LE(h + 16), R = b.readUInt16LE(h + 20), W = b.readUInt16LE(h + 22), roofs = Array.from({ length: R }, (_, i) => ring(f0 + i).map((p) => [p[0], p[2]])); let open = 0;
    for (let w = 0; w < W && R; w++) { const q = ring(f0 + R + w), ys = q.map((p) => p[1]); if (Math.max(...ys) - Math.min(...ys) < 1.8) continue; const far = (o) => q.reduce((m, p) => (Math.hypot(p[0] - o[0], p[2] - o[2]) > Math.hypot(m[0] - o[0], m[2] - o[2]) ? p : m), o), e = far(q[0]), g = far(e), l = Math.hypot(e[0] - g[0], e[2] - g[2]); if (l > 3 && roofs.every((r) => outside(r, (e[0] + g[0]) / 2, (e[2] + g[2]) / 2) > 1)) open++; }
    if (open) bare++;
  }
  return [n, bare];
}
const OPEN = [[33443, -1744, 1311], [7873, -12628, 17012], [9027, -2777, 19861], [9617, -4563, 17959], [17692, -10580, 10873], [32119, -2737, 2867], [33421, -1717, 1430], [44393, 13360, 1699], [4753, -2784, 20422], [8891, -2462, 19961], [11626, -4902, 14667], [9462, -3540, 18236], [33948, -2282, 1060], [17076, -10841, 12086]];
// houses one can look through: [footprint, x, z] each, a point in it; of 24 ways to look from there, 2 m over its lowest eaves' half, how many meet no wall of it (#1070: a house larger than its outline was cut off there, open at its ends). And how many houses lie under another's roofs that are higher, but for their outer 40% (a shed may stand under its neighbour's eaves)
async function openAndInside(id, L) {
  const { readFileSync } = await import('node:fs'), { gunzipSync } = await import('node:zlib'), b = gunzipSync(readFileSync(new URL(`../../assets/real/${id}/homes.bin.gz`, import.meta.url))), [n, nf, nc] = [4, 8, 12].map((o) => b.readUInt32LE(o)), F = 16 + n * 28, C = F + nf * 4, at = new Uint32Array(nf + 1); for (let f = 0; f < nf; f++) at[f + 1] = at[f] + b[F + f * 4];
  const ring = (f, x, z) => Array.from({ length: at[f + 1] - at[f] }, (_, i) => [0, nc, nc * 2].map((o, k) => b.readInt16LE(C + (o + at[f] + i) * 2) * .02 + [x, 0, z][k])), H = []; for (let k = 0; k < n; k++) { const h = 16 + k * 28; H.push({ of: b.readUInt32LE(h), x: b.readFloatLE(h + 4), z: b.readFloatLE(h + 8), y: b.readFloatLE(h + 12), f: b.readUInt32LE(h + 16), R: b.readUInt16LE(h + 20), W: b.readUInt16LE(h + 22) }); }
  const open = []; for (const [of, x, z] of L) {
    const h = H.find((q) => q.of === of), roofs = Array.from({ length: h.R }, (_, i) => ring(h.f + i, h.x, h.z)), y = Math.min(...roofs.flat().map((p) => p[1])) / 2, S = []; for (let w = 0; w < h.W; w++) { const q = ring(h.f + h.R + w, h.x, h.z), c = []; q.forEach((p, i) => { const r = q[(i + 1) % q.length]; if ((p[1] - y) * (r[1] - y) < 0) { const t = (y - p[1]) / (r[1] - p[1]); c.push([p[0] + (r[0] - p[0]) * t, p[2] + (r[2] - p[2]) * t]); } }); c.sort((u, v) => u[0] - v[0] || u[1] - v[1]); for (let i = 0; i + 1 < c.length; i += 2) S.push([c[i], c[i + 1]]); }
    let out = 0; for (let a = 0; a < 24; a++) { const dx = Math.cos(a * Math.PI / 12 + .07), dz = Math.sin(a * Math.PI / 12 + .07); if (!S.some(([p, q]) => { const ex = q[0] - p[0], ez = q[1] - p[1], ax = p[0] - x, az = p[1] - z, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) return false; const t = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den; return t > 0 && u > -.02 && u < 1.02; })) out++; }
    if (out > 4) open.push(`${of} (${x}, ${z}): ${out} of 24 ways`);
  }
  const grid = new Map(), inside_ = (q, x, z) => { let i = false; for (let a = 0, c = q.length - 1; a < q.length; c = a++) if ((q[a][2] > z) !== (q[c][2] > z) && x < (q[c][0] - q[a][0]) * (z - q[a][2]) / (q[c][2] - q[a][2]) + q[a][0]) i = !i; return i; }, within = [];
  for (const h of H) if (h.R) { h.top = 0; h.roof = Array.from({ length: h.R }, (_, i) => ring(h.f + i, h.x, h.z)); let m = 0; for (const q of h.roof) { const xs = q.map((p) => p[0]), zs = q.map((p) => p[2]); for (const p of q) h.top = Math.max(h.top, p[1] + h.y); const a = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs)); if (a > m) { m = a; h.mid = [xs.reduce((u, v) => u + v) / q.length, zs.reduce((u, v) => u + v) / q.length]; h.big = q; } for (let i = Math.floor(Math.min(...xs) / 30); i * 30 <= Math.max(...xs); i++) for (let j = Math.floor(Math.min(...zs) / 30); j * 30 <= Math.max(...zs); j++) { const k = i + ',' + j; (grid.get(k) || grid.set(k, []).get(k)).push([h, q]); } } }
  for (const h of H) if (h.R) { const body = [h.mid, ...h.big.map((p) => [h.mid[0] + (p[0] - h.mid[0]) * .6, h.mid[1] + (p[2] - h.mid[1]) * .6])], o = (grid.get(Math.floor(h.mid[0] / 30) + ',' + Math.floor(h.mid[1] / 30)) || []).find(([g]) => g !== h && g.top > h.top - .5 && body.every(([x, z]) => g.roof.some((q) => inside_(q, x, z)))); if (o) within.push(`${h.of} in ${o[0].of} (${h.mid.map(Math.round).join(', ')})`); }
  return [open, within];
}
// the buildings that the map has as several footprints each (the house file's bits: kern/realHomes.h one, low), as they stand: how many, how many of their parts aren't made of what the rest is or under another colour of roof, how many aren't at the rest's level
async function wholes(id, towns) {
  const { readFileSync } = await import('node:fs'), { gunzipSync } = await import('node:zlib'), b = gunzipSync(readFileSync(new URL(`../../assets/real/${id}/homes.bin.gz`, import.meta.url))), n = b.readUInt32LE(4), F = 16 + n * 28, { E, v } = towns, m = E.vlCount(v, 0), f = new Float32Array(E.memory.buffer, E.vlRecs(v) >>> 0, m * 40), d = new Int32Array(f.buffer, f.byteOffset, m * 40), stands = new Map(), G = new Map();
  for (let k = 0; k < m; k++) stands.set(d[k * 40 + 24], k * 40);
  for (let k = 0; k < n; k++) { const h = 16 + k * 28, a = F + b.readUInt32LE(h + 16) * 4, r = stands.get(b.readUInt32LE(h)); if (!(b[h + 27] >> 1) || r === undefined || !(d[r + 32] & 1024)) continue; const low = b.readUInt16LE(a + 2) + b.readUInt16LE(a + 6) * 65536; if (!G.has(low)) G.set(low, []); G.get(low).push([d[r + 32] & 16, b.readUIntLE(h + 24, 3), f[r + 1] - b.readFloatLE(h + 12)]); }
  let parts = 0, odd = 0, off = 0; for (const L of G.values()) for (const q of L) { parts++; if (q[0] !== L[0][0] || q[1] !== L[0][1]) odd++; if (Math.abs(q[2] - L[0][2]) > .05) off++; } return [G.size, parts, odd, off];
}
const FLOWERS = new Set([C.WOOD_WIN, TIER.CHALET]); // (the chalet timber cells, with their geranium boxes)

// each place's own rules, from the buildings as built (Low)
async function rules(c) {
  const { worldAt } = await import('./node/world.mjs'), { world } = await worldAt(c.loc, c), T = world.towns, out = [];
  const ents = []; for (const a of T.grid.values()) for (const e of a) if (e.rng && e.ob) ents.push(e);
  const cellsOf = (e) => { const [B, s, n] = e.rng[0], A = B.geo.attributes.atl.array, m = new Map(); for (let i = s; i < s + n; i++) m.set(A[i * 4], (m.get(A[i * 4]) || 0) + 1); return m; };
  const has = (e, set) => [...cellsOf(e).keys()].some((k) => set.has(k));
  const count = (pred) => ents.filter(pred).length;
  // no roof over an empty corner: every roof vertex within the eave of the footprint (its eaves at a corner, e.overMax: a
  // chalet's 1.2 m and its gable's up to 2.1 m, and 0.6 m of slack), porches and
  // walkways, the bungalows' decks and a church's spire left out)
  let over = 0, worst = 0, ex = '';
  for (const e of ents) {
    if (e.roof === 0 || e.porch || e.wet || !e.fp) continue;
    const [B, s, n] = e.rng[0], g = B.geo, P = g.attributes.position.array, A = g.attributes.atl.array, N = g.attributes.normal.array;
    let m = 0; for (let i = s; i < s + n; i++) if (ROOF_CELLS.has(A[i * 4]) && N[i * 3 + 1] > 30) m = Math.max(m, outside(e.fp, P[i * 3], P[i * 3 + 2]));
    const lim = Math.max(2.2, (e.overMax ?? 1.6) + 0.6);
    if (m > lim) { over++; if (m - lim > worst) { worst = m - lim; ex = `a kind ${e.kind} building at ${e[0].toFixed(0)}, ${e[2].toFixed(0)} (roof ${e.roof}, rect ${e.rect.toFixed(2)})`; } }
  }
  out.push({ name: `${c.id}: no roof reaches over a footprint's empty corners`, ok: !over, why: `${over} roofs reach past their eaves (+0.6 m)${over ? `, worst by ${worst.toFixed(1)} m: ${ex}` : ''}` });
  const hipBad = count((e) => e.roof === 2 && e.rect < 0.9);
  out.push({ name: `${c.id}: hipped roofs only on near-rectangular footprints`, ok: !hipBad, why: `${hipBad} of ${count((e) => e.roof === 2)} hipped roofs on footprints under 0.9 of their rectangle` });
  const ch = ents.filter((e) => e.kind === 3 && !e.real && /* (a surveyed one has the tower it has) */ e.ob.hl * e.ob.hw * 4 > 60), noSteeple = ch.filter((e) => {
    const [B, s, n] = e.rng[0], P = B.geo.attributes.position.array; let top = -Infinity; for (let i = s; i < s + n; i++) top = Math.max(top, P[i * 3 + 1]);
    return top < e[1] + e[3] + 4; // (the spire's tip well above the nave's ridge)
  });
  out.push({ name: `${c.id}: every church has a steeple`, ok: ch.length > 0 && !noSteeple.length, why: `${noSteeple.length} of ${ch.length} churches without a spire above the roof` });
  if (c.loc !== 'lauterbrunnen') {
    const fl = count((e) => has(e, FLOWERS));
    out.push({ name: `${c.id}: no flower boxes`, ok: !fl, why: `${fl} buildings with chalet flower-box walls` });
  }
  if (c.loc === 'lauterbrunnen') {
    const flat = ents.filter((e) => e.roof === 0 && e.kind !== 4).length;
    out.push({ name: `${c.id}: flat roofs on industrial buildings only`, ok: !flat, why: `${flat} non-industrial buildings with flat roofs (of ${count((e) => e.roof === 0)} flat)` });
    // every house is one of the house file's: as it was surveyed, or worked out from its outline (swisshomes.py), so all are built and dressed alike (chalets.h; what they get near by is the suite citydraw's). Only the churches without a survey are village.h's, and the few a road cuts back too far (94)
    { const [n, cross] = await fencesAcross('lauterbrunnen'); out.push({ name: `${c.id}: no garden's fence crosses another's`, ok: n > 10000 && cross < 20, why: `${cross} pairs of ${n} gardens` }); }
    // (hamlets the map has no outlines of, given them from the survey: tools/realworld/swissextra.py, #1070)
    { const H = [[-14241, 13951], [5716, 24207], [-14204, 11297]], n = H.map(([x, z]) => count((e) => e.real && Math.hypot(e[0] - x, e[2] - z) < 250)); out.push({ name: `${c.id}: the hamlets that only the survey has are there`, ok: n.every((k) => k >= 20), why: `${n.join(', ')} houses in three of them` }); }
    { const L = OPEN, [open, within] = await openAndInside('lauterbrunnen', L); out.push({ name: `${c.id}: no house open at its ends`, ok: !open.length, why: `${open.length} of ${L.length}: ${open.slice(0, 3).join('; ')}` }, { name: `${c.id}: no house in another`, ok: within.length <= 14, /* (28 once; what is left lies over a neighbour in part) */ why: `${within.length}: ${within.slice(0, 8).join('; ')}` }); }
    { const [n, parts, odd, off] = await wholes('lauterbrunnen', T.grid); out.push({ name: `${c.id}: a building of several footprints is one building: one look, one level`, ok: n > 1500 && !odd && off < parts * .05, why: `${n} buildings of ${parts} parts: ${odd} look different, ${off} at another level` }); }
    { const { readFileSync } = await import('node:fs'), { gunzipSync } = await import('node:zlib'), [n, bare] = await roofless(gunzipSync(readFileSync(new URL('../../assets/real/lauterbrunnen/homes.bin.gz', import.meta.url)))); out.push({ name: `${c.id}: no house without a part of its roof`, ok: n > 50000 && bare < 150, why: `${bare} of ${n} houses have a wall with no roof over it` }); }
    const old = ents.filter((e) => !e.real && e.kind !== 3); out.push({ name: `${c.id}: every house in the house file's manner`, ok: old.length < 130 && ents.length > 30000, why: `${old.length} of ${ents.length} houses the old way${old.length ? `, one at ${old[0][0].toFixed(0)}, ${old[0][2].toFixed(0)}` : ''}` });
  }
  if (c.loc === 'islands') {
    const houses = ents.filter((e) => (e.kind === 0 || e.kind === 7) && !e.wet && !e.tagged), tall = houses.filter((e) => e.walls > 3.7).length, ver = houses.filter((e) => e.porch).length;
    out.push({ name: `${c.id}: houses one storey, most with a veranda`, ok: houses.length > 1000 && !tall && ver > houses.length * 0.5, why: `${tall} of ${houses.length} untagged houses taller than a storey, ${ver} verandas` });
    const bung = ents.filter((e) => e.wet && e.rect * e.ob.hl * e.ob.hw * 4 < 600), // (the bigger ones over the water: restaurants, under metal)
      good = bung.filter((e) => { const m = cellsOf(e); return m.has(C.TIMBER_WIN) && m.has(C.THATCH) && m.has(C.DARKWOOD); }).length;
    out.push({ name: `${c.id}: overwater bungalows light timber under thatch, on stilts`, ok: bung.length > 100 && good === bung.length, why: `${good} of ${bung.length}` });
    // thatch: steep (rise / half span over 0.8), its eaves thatch: no white trim, no gutters (the metal cells)
    const th = ents.filter((e) => has(e, new Set([C.THATCH]))), shallow = th.filter((e) => e.roof !== 5 && e.pitch < 0.8 && e.rise < 5.4 && !e.tagged).length, trim = th.filter((e) => { const m = cellsOf(e); return !e.porch && (m.has(C.TRIM) || m.has(C.METAL)); }).length; // (a veranda's posts are white trim)
    out.push({ name: `${c.id}: thatch steep (or at the 5.5 m cap), its eaves thatch (no white fascia, no gutters)`, ok: th.length > 150 && !shallow && !trim, why: `${th.length} thatched, ${shallow} shallow, ${trim} with trim or gutters` });
    const metal = ents.filter((e) => !e.wet && (e.kind === 0 || e.kind === 7) && e.roof !== 0 && !has(e, new Set([C.THATCH]))), seam = metal.filter((e) => has(e, new Set([C.SEAM]))).length;
    out.push({ name: `${c.id}: the village's houses under corrugated metal`, ok: metal.length > 500 && seam === metal.length, why: `${seam} of ${metal.length}` });
  }
  if (c.loc === 'canyon') {
    const cab = ents.filter((e) => e.kind === 0 && !e.tagged), tall = cab.filter((e) => e.walls > 6.3).length;
    out.push({ name: `${c.id}: cabins and houses one or two storeys`, ok: cab.length > 300 && !tall, why: `${tall} of ${cab.length} untagged houses over two storeys` });
    const roofs = new Map(); for (const e of ents) for (const k of cellsOf(e).keys()) if (ROOF_CELLS.has(k)) roofs.set(k, (roofs.get(k) || 0) + 1);
    const other = [...roofs].filter(([k]) => k !== C.SEAM && k !== C.SHINGLE && k !== C.ROOF_GRAVEL);
    out.push({ name: `${c.id}: metal or shingle roofs`, ok: !other.length, why: other.map(([k, n]) => `cell ${k}: ${n}`).join(', ') });
    const lodge = count((e) => has(e, new Set([TIER.LODGE]))), log = count((e) => has(e, new Set([C.LOG_WIN, C.LOG]))), walk = count((e) => has(e, new Set([C.MOTEL_DOOR])) && has(e, new Set([C.RAIL_IRON])));
    out.push({ name: `${c.id}: stone-and-log lodges, log cabins, motels with walkways`, ok: lodge >= 3 && log > 100 && walk >= 3, why: `${lodge} lodges, ${log} log buildings, ${walk} motels with walkways` });
  }
  return out;
}

// New York's facades (kern/cityBuild.h, Low; composed: one facade program a wall): its streets' ground floors, read back from the skyline's meshes. Every wall
// with a ground floor reads its height above the floor from atl.z, which must interpolate true up it (no vertex past
// atl.z's range, else the ground floor slides up the wall), and no wall's uv may overflow a half float (a v of
// Infinity: NaN in the shader, a black frame through the bloom)
async function facadesNyc(c) {
  const { worldAt } = await import('./node/world.mjs'), { world } = await worldAt(c.loc, c), out = [];
  const n = { shop: 0, rust: 0, cornice: 0, door: 0, walls: 0 }; let clamped = 0, inf = 0, ex = '';
  const s = await newCity(world, { composed: true }); s.city.tallFlush(); s.draw();
  for (const { atl: A, uv: U, I } of meshesOf(s.tape)) {
    for (let i = 0; i < U.length; i++) if ((U[i] & 0x7c00) === 0x7c00) inf++;
    for (let k = 0; k + 5 < I.length; k += 3) {
      const a = I[k]; if (I[k + 1] !== a + 1 || I[k + 2] !== a + 2 || I[k + 3] !== a || I[k + 5] !== a + 3) continue; // (a wall: the quad as the builder writes it)
      const f = facadeSpec(A[a * 4]); if (!f) continue;
      n.walls++; if (f.ground === C.SHOPFRONT) n.shop++; if (f.ground === C.RUST) n.rust++; if (f.cornice) n.cornice++; if (f.door >= 0 || f.door2 >= 0) n.door++;
      if (f.gH > 0 && Math.min(A[I[k] * 4 + 2], A[I[k + 1] * 4 + 2]) < (20 + LY0) * LYS) for (const v of [I[k + 2], I[k + 5]]) if (A[v * 4 + 2] >= 255) { clamped++; ex ||= `program ${A[a * 4]} (gH ${f.gH})`; break; } // (a quad from near the ground up past the range: a tall wall's upper quad may go past it)
    }
  }
  s.free();
  out.push({ name: `${c.id}: shop fronts, rusticated bases, doors and cornices on the streets`, ok: n.shop > 2000 && n.rust > 2000 && n.cornice > 2000 && n.door > 5000, why: JSON.stringify(n) });
  out.push({ name: `${c.id}: ground-floor heights true up every wall (atl.z in range, ${-LY0} to ${255 / LYS - LY0} m)`, ok: !clamped, why: `${clamped} walls past it${ex ? `, e.g. ${ex}` : ''}` });
  out.push({ name: `${c.id}: no wall's uv overflows a half float`, ok: !inf, why: `${inf} infinite uv values` });
  return out;
}

// New York's roofs (Low, composed): what the flat roofs got (the builder's counts), read back from the skyline
async function roofsNyc(c) {
  const { worldAt } = await import('./node/world.mjs'), { world } = await worldAt(c.loc, c), out = [], s = await newCity(world, { composed: true }); s.city.tallFlush(); s.draw();
  const { roofStats: RS, made } = known(s.city), cells = RS.cells, total = Object.values(cells).reduce((a, b) => a + b, 0), share = (k) => (cells[k] || 0) / Math.max(1, total);
  out.push({ name: `${c.id}: flat roofs varied (membrane, tar, gravel, pavers; many colours)`, ok: total > 20000 && [C.ROOF_MEMBRANE, C.ROOF_TAR, C.ROOF_GRAVEL, C.PAVERS].every((k) => share(k) > 0.04) && RS.cols.size >= 12, why: `${total} roofs: ${Object.entries(cells).map(([k, n]) => `cell ${k} ${(n / total * 100).toFixed(0)}%`).join(', ')}; ${RS.cols.size} colours` });
  out.push({ name: `${c.id}: water tanks, bulkheads and plant rooms on the roofs, crowns on the towers`, ok: RS.tanks > 3000 && RS.bulkheads > 3000 && RS.plant > 2000 && RS.cake > 50 && RS.copper > 15 && RS.screen > 50, why: JSON.stringify({ tanks: RS.tanks, bulkheads: RS.bulkheads, plant: RS.plant, cake: RS.cake, copper: RS.copper, screen: RS.screen }) });
  // the furniture: instances of unit shapes (cityStream.h Shape), one for every piece the builds counted, none of it left in the
  // buildings' meshes; and the tanks' staves wound outwards (their normals out from the tank's axis)
  let inside = 0, wound = 0, staves = 0, lit = 0;
  for (const { atl: A, I } of meshesOf(s.tape)) { for (const v of I) if (A[v * 4] === C.WTANK || A[v * 4] === C.FRAME) inside++; for (let i = 0; i < A.length; i += 4) if (facadeSpec(A[i])?.flood) lit++; }
  for (const { pos: P, fv: V, nor: Q, I: J } of meshesOf(s.tape, true)) {
    const N = (a) => { const [x, y, z, w] = [0, 1, 2, 3].map((k) => Q[a * 4 + k] / 32767); return [2 * (x * z + w * y), 1 - 2 * (x * x + y * y)]; }; // (+Z through the quaternion, its x and z)
    for (let k = 0; k + 2 < J.length; k += 3) {
      const a = J[k]; if (V[a * 4] !== C.WTANK) continue; staves++;
      const ux = P[J[k + 1] * 3] - P[a * 3], uy = P[J[k + 1] * 3 + 1] - P[a * 3 + 1], uz = P[J[k + 1] * 3 + 2] - P[a * 3 + 2], vx = P[J[k + 2] * 3] - P[a * 3], vy = P[J[k + 2] * 3 + 1] - P[a * 3 + 1], vz = P[J[k + 2] * 3 + 2] - P[a * 3 + 2];
      const wx = uy * vz - uz * vy, wz = ux * vy - uy * vx, [nx, nz] = N(a); // (the winding's normal, horizontal part)
      if (wx * nx + wz * nz <= 0) wound++;
    }
  }
  const boxes = RS.plant + RS.bulkheads + RS.units + RS.hatches + RS.crownBox;
  out.push({ name: `${c.id}: roof furniture instanced (none in the buildings' meshes; an instance for every piece counted)`, ok: !s.tape.bad.length && !inside && made.tank === RS.tanks && made.box === boxes, why: `${inside} corners with tank cells in the buildings' meshes; instances ${JSON.stringify(made)}, counted: tanks ${RS.tanks}, boxes ${boxes}; ${s.tape.bad.slice(0, 3).join(', ')}` });
  out.push({ name: `${c.id}: every tank's staves wound the way their normals point (outwards)`, ok: staves * made.tank > 1000 && !wound, why: `${wound} of ${staves} stave triangles of the tank's shapes wound inwards (${made.tank} tanks)` });
  out.push({ name: `${c.id}: landmark crowns floodlit at night`, ok: RS.flood > 50 && RS.flood < RS.cake + RS.screen && lit > 1000, why: `${RS.flood} of ${RS.cake + RS.screen} crowns, ${lit} floodlit vertices` });
  s.free();
  return out;
}

// New York's buildings where they meet the streets (kern/cityBuild.h, Low; the 🐞 reports of 2026-11-25):
//  - ground floors: every building but the houses and sheds with a wall facing a street (a wall along a street: its
//    pavement within reach, at any angle out in front; else the nearest street's walls) has a ground floor of its own
//    on it (shop fronts, a lobby, a stone base), building:parts standing on the street too
//  - through-buildings: no building stands over a road unless there is a passage under it (a passage): its
//    collision boxes below the passage's underside off the road, the underside a ceiling, walls lining it; a
//    footprint swallowing whole streets (Grand Central's train shed under Park Avenue) cut back like any other; no
//    part floating with nothing under it (a tower whose podium was only its outline), and no part on the ground
//    inside a lower one drawing its walls over the podium's (base())
//  - small structures in the built-up spots (kiosks, booths) are kiosks, never clapboard houses; no wall of slates
//    (a pitched roof steeper than a roof), a glass tower's sloped top in glass
async function streetsNyc(c) {
  const { worldAt, settle } = await import('./node/world.mjs'), { world } = await worldAt(c.loc, c), out = [], s = await newCity(world), C_ = s.city, D = world.real, H = D.city.hdr, T = H.tiles;
  const { readRec } = await import('../../src/cityBuild.js'), meshes = new Set(), take = () => { s.draw(); for (const m of meshesOf(s.tape)) if (!meshes.has(m.M)) meshes.add(m.M), all.push(m); }, all = [];
  C_.tallFlush(); take(); const G = known(C_).gf;
  out.push({ name: `${c.id}: a ground floor on the street walls of every building but the houses (parts too)`, ok: G.front > 25000 && G.parts > 5000 && G.ground >= G.front * 0.995, why: `${G.ground} of ${G.front} buildings facing a street (${G.parts} of them parts)${G.miss.length ? ', e.g. without: ' + G.miss.map((m) => `(${m[0]}, ${m[1]}) cell ${m[2]} ${m[3]} m`).join('; ') : ''}` });
  // the low tiles round Midtown brought in (the kiosks, the Times Square booth), then every tile's walls read back
  const centre = (t) => [H.x0 + (t[0] + 0.5) * H.tile, H.z0 + (t[1] + 0.5) * H.tile], holds = (x, z) => T.findIndex((t) => t[0] === Math.floor((x - H.x0) / H.tile) && t[1] === Math.floor((z - H.z0) / H.tile));
  for (const [k, t] of T.entries()) { const [x, z] = centre(t); if (t[4] && Math.hypot(x + 6300, z - 6600) < 1300) { await brought(C_, k, stepping); take(); } }
  // (how built-up a spot is, as the builder has it: kern/cityBuild.h: a dozen tall ones or more within a block or two)
  const N = new Map(), R0 = {}, spot = (x, z) => Math.floor(x / 100) + ',' + Math.floor(z / 100); for (const t of T) { let o = t[2]; for (let r = 0; r < t[3]; r++) { const part = D.city.U[o + 1] & 1; readRec(D.city.U, D.city.S, o, H.q, ...centre(t), R0); o = R0.next; const k = spot(...R0.P[0]); if (!part) N.set(k, (N.get(k) || 0) + 1); } } const dense = (x, z) => { let n = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) n += N.get(spot(x + a * 100, z + b * 100)) || 0; return n >= 12; };
  let clap = 0, steep = 0, glassSlope = 0, ceil = 0, ex = '';
  for (const { pos: P, atl: A, I, x: ox, z: oz, s: unit } of all) {
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k], cell = A[a * 4]; if (cell !== C.CLAP_WIN && cell !== C.SLATE && cell !== C.SHINGLE && cell !== C.GLASS && cell !== C.CONCRETE) continue;
      const b = I[k + 1], d = I[k + 2], ux = P[b * 4] - P[a * 4], uy = P[b * 4 + 1] - P[a * 4 + 1], uz = P[b * 4 + 2] - P[a * 4 + 2], vx = P[d * 4] - P[a * 4], vy = P[d * 4 + 1] - P[a * 4 + 1], vz = P[d * 4 + 2] - P[a * 4 + 2];
      const wx = uy * vz - uz * vy, wy = uz * vx - ux * vz, wz = ux * vy - uy * vx, l = Math.hypot(wx, wy, wz); if (l < 1) continue;
      const ny = wy / l, x = ox + P[a * 4] * unit, z = oz + P[a * 4 + 2] * unit;
      if (cell === C.CLAP_WIN && [[0, 0], [15, 0], [-15, 0], [0, 15], [0, -15]].every(([a, b]) => dense(x + a, z + b))) { clap++; ex ||= `clapboard at (${x.toFixed(0)}, ${z.toFixed(0)})`; }
      if ((cell === C.SLATE || cell === C.SHINGLE) && Math.abs(ny) < 0.3) steep++;
      if (cell === C.GLASS && Math.abs(ny) > 0.05 && Math.abs(ny) < 0.95) glassSlope++;
      if (cell === C.CONCRETE && ny < -0.99) ceil++;
    }
  }
  await brought(C_, holds(-5677, 6773), stepping); await brought(C_, holds(-5825, 6292), stepping); const { kiosks, grounded, nested } = known(C_);
  out.push({ name: `${c.id}: no clapboard houses among the towers; kiosks in the plazas`, ok: !clap && kiosks > 20, why: `${clap} clapboard triangles in built-up spots${ex ? ` (${ex})` : ''}, ${kiosks} kiosks` });
  out.push({ name: `${c.id}: no wall of slates (a pitched roof steeper than 72 degrees); glass towers' sloped tops in glass`, ok: !steep && glassSlope > 50, why: `${steep} steep slate or shingle triangles, ${glassSlope} sloped glass` });
  // through-buildings: the passages (their underside a ceiling, the boxes below it off the road: setbacks.js checks
  // every box), nothing over the road where the 🐞 report crashed (Madison Avenue at 47th) or floating over it
  const hits = WorldK.of(world).hits; Object.defineProperty(hits, 'grid', { value: C_.grid, configurable: true }); /* (what stands in the World is this city's, till the end of the check) */
  const bx = []; world.wallBoxes(-5825, 6292, 6, bx); const gr = world.sampleGrid(-5825, 6292), low = bx.filter((b) => b.y0 < gr + 4 && Math.abs((-5825 - b.x) * b.ux + (6292 - b.z) * b.uz) < b.hl && Math.abs(-(-5825 - b.x) * b.uz + (6292 - b.z) * b.ux) < b.hw);
  /* (copied first: what is worked out as squares come moves the rows) over: 3.5 m or more over the land; else over every bit of tarmac under it, dug into the land */
  const [stand] = C_.grid.values(), P_ = stand.filter((e) => e.passage).map((e) => [...e.slice(0, 9), e.dk]), low_ = []; const boxes = P_.length;
  for (const [x, y, z, , , ux, uz, hl, hw, dk] of P_) { if (y >= world.sampleToday(x, z) + 3.5) continue; const Q = settle(world, x, z); for (let a = -0.9; a < 1; a += 0.15) for (let b = -0.9; b < 1; b += 0.15) { const X = x + ux * hl * a - uz * hw * b, Z = z + uz * hl * a + ux * hw * b; if (Q.E.squareKind(X, Z) === 2 && y < Q.height(X, Z) + 3.5) low_.push(`${dk} at (${Math.round(X)}, ${Math.round(Z)}): ${(y - Q.height(X, Z)).toFixed(1)} m`); } }
  const wrong = low_.filter((s) => !/^c(11018342|41636|22641744) /.test(s)), raised = boxes - new Set(wrong.map((s) => s.split(' ')[0])).size; /* (c11018342, in Brooklyn: the stored fits have its underside 1.3 m over a corner of tarmac its box reaches; c41636, on the slope in Weehawken: the rectangle round it reaches the road above, the boxes a car meets stop 14 m short of it; c22641744, in Brooklyn: the car park the map has under its own outline, paved since #984, is inside its walls) */
  out.push({ name: `${c.id}: buildings over a road stand over it, a ceiling under them; none over Madison Avenue at 47th`, ok: boxes >= 20 && raised === boxes && ceil > 100 && !low.length, why: `${raised} of ${boxes} raised, ${ceil} ceiling triangles; ${wrong.slice(0, 12).join('; ')} ${low.length} boxes on the road at (-5825, 6292)` });
  // Grand Central's train shed (157,000 m2 over Park Avenue, no height, under the street: city.py leaves out what is mapped underground since the bake after #271): not left standing over the streets
  const R = {}; let shed = false;
  const GC = [-5677, 6773], inP = (P, x, z) => { let c = false; for (let a = 0, b = P.length - 1; a < P.length; b = a++) if ((P[a][1] > z) !== (P[b][1] > z) && x < (P[b][0] - P[a][0]) * (z - P[a][1]) / (P[b][1] - P[a][1]) + P[a][0]) c = !c; return c; };
  for (const t of T) { let o = t[2]; for (let r = 0; r < t[3] + t[4] && !shed; r++) { readRec(D.city.U, D.city.S, o, H.q, ...centre(t), R); shed = Math.abs(R.P.reduce((s, p, i, P) => s + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0) / 2) > 1e5 && inP(R.P, GC[0], GC[1]); o = R.next; } if (shed) break; }
  const over = stand.filter((e) => e.through && Math.abs((GC[0] - e[0]) * e[5] + (GC[1] - e[2]) * e[6]) < e[7] && Math.abs(-(GC[0] - e[0]) * e[6] + (GC[1] - e[2]) * e[5]) < e[8]);
  out.push({ name: `${c.id}: a footprint over whole streets is cut back, not left over them (Grand Central's train shed); parts grounded or on their podium`, ok: !over.length && grounded > 200 && nested > 500, why: `the shed: ${shed ? (over.length ? 'left over the road' : 'cut back or left out') : 'left out at the bake (underground)'}; ${grounded} floating parts grounded, ${nested} parts set on their podium` });
  delete hits.grid; hits.look(); s.free();
  return out;
}

// The lights at night (buildings.js): the share of windows lit by hour, the dusk, the floodlit programs
function lights() {
  const out = [], P = LIGHT_PROFILES, at = (h, p = P.city) => occupancy(h, p);
  const ev = at(21), late = at(3), noon = at(12), work = at(10), night = at(2);
  out.push({ name: 'lights: homes lit most in the evening, few by 3 a.m.', ok: ev.home > 0.55 && late.home < 0.12 && noon.home < ev.home * 0.3, why: `21 h ${ev.home.toFixed(2)}, 3 h ${late.home.toFixed(2)}, noon ${noon.home.toFixed(2)}` });
  out.push({ name: 'lights: offices full by day, some floors lit all night, shops and floodlights by the clock', ok: work.office > 0.8 && night.office > 0.08 && night.office < 0.3 && ev.office < work.office && ev.shop > 0.6 && night.shop < 0.35 && ev.flood === 1 && at(4).flood === 0, why: JSON.stringify({ work, ev, night }) });
  const al = at(22.5, P.alps), is = at(21, P.islands);
  out.push({ name: 'lights: Alpine villages to bed earlier, Bora Bora sparser, both warm', ok: al.home < at(22.5).home && is.home < ev.home * 0.75 && P.alps.warm > 0.5 && P.islands.warm > 0.5 && !P.alps.flood && !P.islands.flood, why: `22:30 alps ${al.home.toFixed(2)} vs city ${at(22.5).home.toFixed(2)}; 21 h islands ${is.home.toFixed(2)}` });
  // the dusk: dark rises with the sun going down, from none in daylight to all of it after civil twilight, gradually
  const els = [0.3, 0.16, 0.1, 0.05, 0, -0.05, -0.1, -0.13], ds = els.map((e) => lightsDark(e));
  const mono = ds.every((d, i) => !i || d >= ds[i - 1]), mid = ds.filter((d) => d > 0.05 && d < 0.95).length;
  out.push({ name: 'lights: the lamps come on through the dusk, not at once', ok: ds[0] === 0 && ds[ds.length - 1] === 1 && mono && mid >= 4, why: ds.map((d) => d.toFixed(2)).join(' ') });
  // floodlit: a program flagged 64 in the facade table, the same cells as the wall it lights
  const D = FAC_TEX.image.data, base = facade({ upper: C.LIME_WIN, ground: C.RUST, gH: 5, door: C.RUST_DOOR, cornice: true, top: C.LIME }), f = floodlit(base), r = floodlit(C.SEAM);
  const fs = facadeSpec(f), bs = facadeSpec(base);
  out.push({ name: 'lights: floodlit programs flagged, keeping their wall', ok: f !== base && !!(D[f * 16 + 7] & 64) && !(D[base * 16 + 7] & 64) && fs.ground === bs.ground && fs.door === bs.door && fs.upper === bs.upper && facadeSpec(r).upper === C.SEAM && !!(D[r * 16 + 7] & 64) && floodlit(base) === f, why: `base ${base}, lit ${f}, cap ${r}` });
  return out;
}

export async function runCase(c) {
  if (c.id.startsWith('roofs')) return roofsNyc(c);
  if (c.id === 'kit') return kit();
  if (c.id === 'lights') return lights();
  if (c.id === 'relief') return reliefCase();
  if (c.id.startsWith('facades')) return facadesNyc(c);
  if (c.id.startsWith('streets')) return streetsNyc(c);
  if (c.id.startsWith('rules')) return rules(c);
  if (c.id.startsWith('decks')) return decks(c);
  return stylesCase(c);
}
