// Bakes a city's landmark bridges (bridgeDetail.mjs, bridgeLow.mjs) and the Statue of Liberty's pedestal into models the game only
// loads (src/bridges.js has the file's layout): assets/real/<id>/bridges.bin.gz for Medium and up, bridges-low.bin.gz for Low. They stand
// round the decks of the stored squares (bridgeDeck.mjs; where there are none, on the network's) and on the ground: after new squares or a new
// network bake, or a change to a bridge, run this again (the suite `bridges` fails until then).
//   node --import ./tools/test/node/setup.mjs tools/bake/bridges.mjs [place ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
// Main spans osm.json's 'bridges' has in the wrong place (it is the network bake's too, so it stays as it is): from tower to tower as the
// city's lidar of the bridge decks has them (tools/roads/dsm_fetch.py: the highest points near the deck, two peaks a span apart).
// Throgs Neck's record is a chord across the curve of its approach, 600 m off; the other two are 12 and 11 m off along the bridge
const SPANS = { nyc: {
  'Throgs Neck Bridge': { a: [4480.4, -6136.8], b: [4775.2, -5673.7], ya: 47.5, yb: 47.5, span: 549 },
  'Robert F. Kennedy Bridge': { a: [-3799.4, 1909.7], b: [-3525.6, 2055.4] }, 'Bronx–Whitestone Bridge': { a: [1678.6, -4617.4], b: [2203.7, -4288.7] } } };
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
export async function bridgesOf(world, low, id) {
  const bridges = world.real.osm.bridges.map((b) => ({ ...b, ...SPANS[id]?.[b.name] })), fits = await deckFits(id, bridges, reaches());
  const LM = world.towns.landmarks, osm = world.real.osm, H = { pq: PQ, meshes: [], cables: [], boxes: [] }, parts = [], cuts = []; let len = 0;
  const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), at = len; parts.push(b, Buffer.alloc((4 - (b.length % 4)) % 4)); len += b.length + ((4 - (b.length % 4)) % 4); cuts.push(at); return at; };
  const lmAt = (boxes) => ({ w: world, boxes, fits, obox: (cx, cz, ux, uz, hl, hw, y0, y1) => [cx, y0, cz, y1 - y0, Math.hypot(hl, hw), ux, uz, hl, hw], deckAt: (x, z, y) => LM.deckAt(x, z, y) });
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
    const lp = [], boxes = []; for (const b of bridges) { const q = quadsOf(b.kind === 'cantilever' ? traced(lmAt(boxes), b, 1, [], []).M : lowBridge(lmAt(boxes), b, lp)); mesh(b.name, q.c, [q.levels.flat()]); }
    keep(boxes); const L = Float32Array.from(lp); H.lines = { n: L.length / 3, at: put(L), box: box(L, 3, L.length / 3) };
  } else {
    const lp = [], lc = [];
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
export function fileOf({ H, body, cuts }) {
  let head = JSON.stringify(H); while (Buffer.byteLength(head) % 4) head += ' '; const h = Buffer.from(head), top = Buffer.alloc(8); top.write('SKBR'); top.writeUInt32LE(h.length, 4);
  return pack(Buffer.concat([top, h, body]), [8 + h.length, ...cuts.map((c) => c + 8 + h.length)]);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { worldAt } = await import('../test/node/world.mjs');
  for (const id of process.argv.slice(2).length ? process.argv.slice(2) : PLACES) for (const low of [true, false]) {
    const { world } = await worldAt(id), B = await bridgesOf(world, low, id), z = fileOf(B), f = `assets/real/${id}/bridges${low ? '-low' : ''}.bin.gz`; writeFileSync(REPO + f, z);
    console.log(`${f}: ${B.H.meshes.length} meshes, ${B.H.meshes.reduce((s, m) => s + m.n.at(-1) * 2, 0)} triangles, ${(B.body.length / 1e6).toFixed(2)} MB, ${(z.length / 1e6).toFixed(2)} packed`);
  }
}
