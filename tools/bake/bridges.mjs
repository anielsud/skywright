// Bakes a city's landmark bridges (bridgeDetail.mjs, bridgeLow.mjs) and the Statue of Liberty's pedestal into models the game only
// loads (src/bridges.js has the file's layout): assets/real/<id>/bridges.bin.gz for Medium and up, bridges-low.bin.gz for Low. They stand
// round the decks of the stored squares (bridgeDeck.mjs) and on the ground: after new squares or a change to a bridge, run this again. (What is
// stored was made at the tag old-roads, where the ground had the old roads' levels: made again now some feet, the tramway's towers most, move by up to 4 m.)
//   node --import ./tools/test/node/setup.mjs tools/bake/bridges.mjs [--add] [place ...]      (--add: only MORE's bridges, onto the stored files)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { pack } from './pieces.mjs';
import { traced, reaches } from './bridgeDetail.mjs';
import { deckFits } from './bridgeDeck.mjs';
import { lowBridge, pedestal, tramTowers } from './bridgeLow.mjs';
import { quats } from '../../src/gfx/quats.js';
import { LEVELS, STREAMS } from '../../src/bridges.js';
import { PQ } from '../../src/cityBuild.js';
import { scanAt } from '../../src/realLandmarks.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
export const PLACES = ['nyc'];
// A cable car whose towers are built: its line in osm.json's 'cables' (the one ending there), and the cables' height over the ground at
// each inner point of it (the Roosevelt Island Tramway from Manhattan: the York Avenue tower is its tallest, 76 m)
const TRAMS = { nyc: { from: [-5242.5, 5390.2], heights: [45, 76, 57], feet: [[3.5, 2, 0.5], [3.5, 2.4, 0]] } };
// Main spans osm.json's 'bridges' has in the wrong place (so it stays as it is): from tower to tower as the
// city's lidar of the bridge decks has them (the highest points near the deck, two peaks a span apart).
// Throgs Neck's record is a chord across the curve of its approach, 600 m off; the other two are 12 and 11 m off along the bridge
const SPANS = { nyc: {
  'Throgs Neck Bridge': { a: [4480.4, -6136.8], b: [4775.2, -5673.7], ya: 47.5, yb: 47.5, span: 549 },
  'Robert F. Kennedy Bridge': { a: [-3799.4, 1909.7], b: [-3525.6, 2055.4] }, 'Bronx–Whitestone Bridge': { a: [1678.6, -4617.4], b: [2203.7, -4288.7] } } };
// Bridges osm.json's 'bridges' hasn't: tower to tower (the Bayonne's: foot to foot) by their piers on OpenStreetMap. They are added to the files as those were at the commit KEPT, whose own
// models stay to the byte (made again on today's roads some of them move by up to 11 m): --add
const KEPT = 'origin/main';
const MORE = { nyc: [
  { name: 'Verrazzano-Narrows Bridge', kind: 'suspension', tower: 211, width: 31, deck: 79, span: 1296, a: [-1557.5, 23115.5], b: [-2298.5, 24177.5], ya: 72, yb: 72, ends: [[-1328, 22788, 50], [-2520, 24496, 50]] },
  { name: 'Bayonne Bridge', kind: 'arch', tower: 99, width: 24, deck: 68, span: 504, a: [-11006.8, 24373.3], b: [-10878.2, 24860.7], ya: 66, yb: 66, ends: [[-11014, 24344, 64], [-10871, 24890, 64]] }] };
// with --add, a stored bridge made again in its own place: only where it comes out as large as it was, piece for piece (the Brooklyn Bridge: its inner cables went through the walkway)
const AGAIN = { nyc: ['Brooklyn Bridge'] };
const CORNER = STREAMS.reduce((s, [, w]) => s + w, 0); // bytes a corner
// a mesh writer's quads in the order of their level: each one's four corners as the file keeps them (a triangle: its last corner twice)
function quadsOf(M) {
  const g = M.geometry(), A = g.attributes, I = g.index.array, re = M.re, n = A.position.count, u8 = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const pos = new Int16Array(n * 4), col = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[i * 4 + k] = A.position.array[i * 3 + k]; col[i * 4 + k] = A.color.array[i * 3 + k]; } pos[i * 4 + 3] = 1; col[i * 4 + 3] = 255; }
  const S = { pos, tan: quats(A.normal.array, 0, n, new Int16Array(n * 4)), uv: A.uv.array, col, atl: A.atl.array }, W = STREAMS.map(([k, w]) => [u8(S[k]), w]);
  if (A.dmg.array.some((x) => x)) throw new Error('a bridge with holes in it?');
  const levels = re.map(() => []); let t = 0;
  re.forEach((end, L) => { while (t < end) {
    const [a, b, c, d, e, f] = I.subarray(t, t + 6), quad = t + 6 <= end && d === a && e === c, V = quad ? [a, b, c, f] : [a, b, c, c]; t += quad ? 6 : 3;
    levels[L].push(Buffer.concat(V.flatMap((v) => W.map(([B, w]) => Buffer.from(B.subarray(v * w, v * w + w))))));
  } });
  return { levels, c: [M.cx, M.cz] };
}
const box = (P, step, n) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const x = P[i * step + k]; b[k] = Math.min(b[k], x); b[k + 3] = Math.max(b[k + 3], x); } return b; };
const same = (a, b) => a.length === b.length && a.every((q, i) => q.equals(b[i]));
// low: Low's file, else the others'. What it holds: { H: its header, body, cuts }
// onto: a file to add MORE to (its bytes, unpacked), with nothing of its own made again
export async function bridgesOf(world, low, id, onto) {
  const bridges = onto ? MORE[id] : world.real.osm.bridges.map((b) => ({ ...b, ...SPANS[id]?.[b.name] })), fits = await deckFits(id, bridges, reaches());
  const osm = world.real.osm, { H, parts, cuts } = onto ? kept(onto) : { H: { pq: PQ, meshes: [], cables: [], boxes: [] }, parts: [], cuts: [] }, had = onto && { lines: H.lines, lights: H.lights }; let len = onto ? parts[0].length : 0;
  const floats = (at, n) => { const b = parts[0].subarray(at, at + n * 4); return Array.from(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + n * 4))); };
  const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), at = len; parts.push(b, Buffer.alloc((4 - (b.length % 4)) % 4)); len += b.length + ((4 - (b.length % 4)) % 4); cuts.push(at); return at; };
  const lmAt = (boxes) => ({ w: world, boxes, fits, obox: (cx, cz, ux, uz, hl, hw, y0, y1) => [cx, y0, cz, y1 - y0, Math.hypot(hl, hw), ux, uz, hl, hw], deckAt: () => null });
  // levels: lists of quads, each drawn with those before it. The file has a stream's levels one after another: a tier opens, and sends, the first few of each
  const mesh = (name, c, levels, more = {}) => {
    const n = []; let k = 0; for (const L of levels) n.push((k += L.length)); const all = levels.flat(), at = {}; let o = 0;
    for (const [s, w] of STREAMS) { const B = Buffer.alloc(all.length * 4 * w); all.forEach((q, i) => { for (let v = 0; v < 4; v++) q.copy(B, (i * 4 + v) * w, v * CORNER + o, v * CORNER + o + w); }); at[s] = put(B); for (const e of n) cuts.push(at[s] + e * 4 * w); o += w; }
    const P = new Int16Array(all.length * 16); all.forEach((q, i) => { for (let v = 0; v < 4; v++) for (let j = 0; j < 4; j++) P[i * 16 + v * 4 + j] = q.readInt16LE(v * CORNER + j * 2); });
    H.meshes.push({ name, c, n, at, box: box(P, 4, all.length * 4), ...more });
  };
  const r3 = (v) => v.map((x) => Math.round(x * 1000) / 1000), keep = (boxes) => H.boxes.push(...boxes.map((b) => b.map((x) => Math.round(x * 1e6) / 1e6)));
  if (low) {
    // (the cantilever's truss is Medium's coarsest: the simple shape would leave it two gates)
    const lp = had ? floats(had.lines.at, had.lines.n * 3) : [], boxes = []; for (const b of bridges) { const q = quadsOf(b.kind === 'cantilever' || b.kind === 'arch' ? traced(lmAt(boxes), b, 1, [], []).M : lowBridge(lmAt(boxes), b, lp)); const T = traced(lmAt([]), b, 1, [], []); mesh(b.name, q.c, [q.levels.flat()], { p0: r3(T.p0), p1: r3(T.p1), halfW: T.halfW }); }
    keep(boxes); const L = Float32Array.from(lp); H.lines = { n: L.length / 3, at: put(L), box: box(L, 3, L.length / 3) };
  } else {
    const lp = had ? floats(had.lights.pos, had.lights.n * 3) : [], lc = had ? floats(had.lights.col, had.lights.n * 3) : [];
    for (const b of bridges) {
      const boxes = [], none = [[], []], T = [1, 2, 3].map((tier) => traced(lmAt(tier === 3 ? boxes : []), b, tier, ...(tier === 3 ? [lp, lc] : none))); if (T.includes(null)) throw new Error(`${b.name}: nobody has traced it (bridgeDetail.mjs SPEC)`);
      // every tier's in one mesh: Medium has its first level, High that and two more of its own, Ultra all: what High's second has first in Ultra's
      const [M, G, U] = T.map((t) => quadsOf(t.M)); if (!same(M.levels.flat(), U.levels[0]) || !same(G.levels[0], U.levels[0]) || !same(G.levels[1], U.levels[1]) || G.levels[3].length) throw new Error(`${b.name}: Medium's or High's is not the start of Ultra's`);
      const left = new Map(); for (const q of G.levels[2]) { const k = q.toString('latin1'); left.set(k, (left.get(k) || 0) + 1); }
      const ours = [], more = []; for (const q of U.levels[2]) { const k = q.toString('latin1'), m = left.get(k); if (m) { left.set(k, m - 1); ours.push(q); } else more.push(q); } if (ours.length !== G.levels[2].length) throw new Error(`${b.name}: High has what Ultra has not`);
      const levels = []; levels[LEVELS.all] = U.levels[0]; levels[LEVELS.near] = U.levels[1]; levels[LEVELS.high] = ours; levels[LEVELS.close] = more; levels[LEVELS.closest] = U.levels[3];
      mesh(b.name, U.c, levels, { p0: r3(T[2].p0), p1: r3(T[2].p1), halfW: T[2].halfW }); keep(boxes);
      // its cables: Ultra's own (the stays) after everybody's
      const C = T.map((t) => t.Cw), [cm, , cu] = C; for (const c of C) for (const k of ['P', 'N', 'Cl', 'R', 'I']) if (c[k].some((x, i) => x !== cu[k][i])) throw new Error(`${b.name}: another tier's cables`);
      const v = cu.R.length, V = new Float32Array(v * 4); for (let i = 0; i < v; i++) { for (let k = 0; k < 3; k++) V[i * 4 + k] = cu.Cl[i * 3 + k]; V[i * 4 + 3] = cu.R[i]; }
      if (v) H.cables.push({ n: [cm.R.length, v], i: [cm.I.length, cu.I.length], pos: put(Float32Array.from(cu.P)), nor: put(Float32Array.from(cu.N)), col: put(V), ix: put(v > 65535 ? Uint32Array.from(cu.I) : Uint16Array.from(cu.I)), box: box(cu.P, 3, v) });
    }
    H.lights = { n: lp.length / 3, pos: put(Float32Array.from(lp)), col: put(Float32Array.from(lc)) };
  }
  if (onto) {
    const names = low ? [] : AGAIN[id] || [], body = Buffer.concat(parts); if (names.length) {
      const all = osm.bridges; osm.bridges = all.filter((b) => names.includes(b.name)); const N = await bridgesOf(world, low, id); osm.bridges = all;
      names.forEach((name) => {
        const i = H.meshes.findIndex((m) => m.name === name), j = N.H.meshes.findIndex((m) => m.name === name), a = H.meshes[i], b = N.H.meshes[j], c = H.cables[i], d = N.H.cables[j];
        if (String([a.c, a.n, a.p0, a.p1, c.n, c.i]) !== String([b.c, b.n, b.p0, b.p1, d.n, d.i])) throw new Error(`${name}: not as it was: not to be put in its own place`);
        for (const [s, w] of STREAMS) N.body.copy(body, a.at[s], b.at[s], b.at[s] + b.n.at(-1) * 4 * w); a.box = b.box; c.box = d.box;
        for (const [k, z] of [['pos', c.n[1] * 12], ['nor', c.n[1] * 12], ['col', c.n[1] * 16], ['ix', c.i[1] * (c.n[1] > 65535 ? 4 : 2)]]) N.body.copy(body, c[k], d[k], d[k] + z);
      });
    }
    return { H, body, cuts };
  }
  const tram = TRAMS[id], line = tram && osm.cables?.find(([, f]) => Math.hypot(f[0] - tram.from[0], f[1] - tram.from[1]) < 1)?.[1];
  if (tram) {
    if (!line || line.length !== (tram.heights.length + 2) * 2) throw new Error('the cable car’s line is not the one its towers were built for');
    const spots = tram.heights.map((h, i) => { const x = line[i * 2 + 2], z = line[i * 2 + 3], dx = line[i * 2 + 4] - line[i * 2], dz = line[i * 2 + 5] - line[i * 2 + 1], l = Math.hypot(dx, dz); return { x, z, g: Math.max(world.sampleGrid(x, z), world.waterLevel), h, ux: dx / l, uz: dz / l, feet: tram.feet[i] }; });
    const boxes = [], q = quadsOf(tramTowers(lmAt(boxes), spots)); mesh('tramway towers', q.c, [q.levels.flat()]); keep(boxes);
    H.towers = spots.map((s) => r3([s.x, s.z, s.g + s.h])); // (where the cables hang from: kern/placeWaters.h)
  }
  const statue = world.loc.city?.statue; if (statue) {
    const b = readFileSync(REPO + 'assets/landmarks/liberty.glb'), { cut } = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12))).scenes[0].extras, { x, z, g, fx, fz, y0 } = scanAt(world, statue);
    const q = quadsOf(pedestal(x, z, g, fx, fz, cut, y0)); mesh('liberty pedestal', q.c, [q.levels.flat()]);
  }
  return { H, body: Buffer.concat(parts), cuts };
}
function kept(raw) {
  const o = 8 + raw.readUInt32LE(4), H = JSON.parse(raw.subarray(8, o)), cuts = [];
  for (const m of H.meshes) for (const [s, w] of STREAMS) cuts.push(m.at[s], ...m.n.map((e) => m.at[s] + e * 4 * w)); for (const c of H.cables) cuts.push(c.pos, c.nor, c.col, c.ix);
  return { H, parts: [raw.subarray(o)], cuts };
}
export function fileOf({ H, body, cuts }) {
  let head = JSON.stringify(H); while (Buffer.byteLength(head) % 4) head += ' '; const h = Buffer.from(head), top = Buffer.alloc(8); top.write('SKBR'); top.writeUInt32LE(h.length, 4);
  return pack(Buffer.concat([top, h, body]), [8 + h.length, ...cuts.map((c) => c + 8 + h.length)]);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { worldAt } = await import('../test/node/world.mjs');
  const add = process.argv.includes('--add'), named = process.argv.slice(2).filter((a) => a !== '--add');
  for (const id of named.length ? named : add ? Object.keys(MORE) : PLACES) for (const low of [true, false]) {
    const f = `assets/real/${id}/bridges${low ? '-low' : ''}.bin.gz`, onto = add && gunzipSync(execFileSync('git', ['show', `${KEPT}:${f}`], { cwd: REPO, maxBuffer: 1 << 28 })), { world } = await worldAt(id), B = await bridgesOf(world, low, id, onto || undefined), z = fileOf(B); writeFileSync(REPO + f, z);
    console.log(`${f}: ${B.H.meshes.length} meshes, ${B.H.meshes.reduce((s, m) => s + m.n.at(-1) * 2, 0)} triangles, ${(B.body.length / 1e6).toFixed(2)} MB, ${(z.length / 1e6).toFixed(2)} packed`);
  }
}
