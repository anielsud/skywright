// What is drawn of a chunk of the baked layout as the arrays it was before it came as one block (kern/chunkBlock.h), and the block of such arrays made here: for the comparisons (layoutkern.js, chunksk.js).
//   packed(d, [x0, z0, size], m) -> B of what there is of { surf, parts, water, rails, wall } and of the mesh m ({ pos, nrm }: its sides' points)
//   partsOf(B) -> { surf, parts, water, rails, wall, brinks: the four sides' points }
import { blockOf } from '../../../../src/layout/layoutK.js';
const NO = new Float32Array(0), NONE = { pos: NO, nrm: NO, ang: NO, idx: new Uint32Array(0), groups: [], pc: [], box: [0, 0, 0, 0, 0, 0] };
export const packed = (d, at, m = NONE) => blockOf(m, { surf: NONE, parts: {}, water: null, rails: null, wall: null, ...d }, at);
export const SLOT = { info: 0, pos: 1, nrm: 2, ang: 3, idx: 4, groups: 5, squares: 6, box: 7, parts: 8, part: 12, water: 44, sides: 48, wall: 52, rails: 56, piers: 71, count: 72 };
const NAMES = ['ballast', 'deck', 'tube', 'sleeper', 'steel'], WALK = [['uv', 2], ['rinfo', 3], ['rjunc', 4]];
export function partsOf(B) {
  const H = new Int32Array(B, 0, SLOT.count * 2), S = SLOT, f = (s, n = 1) => new Float32Array(B, H[s * 2], H[s * 2 + 1] * n), ix = (s, wide) => new (wide ? Uint32Array : Uint16Array)(B, H[s * 2], H[s * 2 + 1]), has = (s) => H[s * 2 + 1] > 0, info = new Int32Array(B, H[0], 8);
  const squares = (s, counts) => { const n = H[s * 2 + 1], F = f(s, 10), I = new Int32Array(B, H[s * 2], n * 10); let k = 0; const L = counts.map((c) => Array.from({ length: c }, () => { const o = k++ * 10; return { offset: I[o], count: I[o + 1], sq: [I[o + 8], I[o + 9]], box: Array.from(F.subarray(o + 2, o + 8)) }; })); if (k !== n) throw new Error('squares left over'); return L; };
  const none = { pos: new Float32Array(0), nrm: new Float32Array(0), ang: new Float32Array(0), idx: new Uint32Array(0), groups: [], pc: [], box: [] }, G = has(S.groups) ? Array.from(new Int32Array(B, H[S.groups * 2], H[S.groups * 2 + 1] * 4)) : [];
  const surf = !G.length ? none : { pos: f(S.pos), nrm: f(S.nrm), ang: f(S.ang), idx: ix(S.idx, true), groups: G.filter((_, k) => k % 4 < 3), pc: squares(S.squares, G.filter((_, k) => k % 4 === 3)), box: Array.from(f(S.box)) };
  const part = (q, attrs) => { const s = S.parts + q * S.part; if (!has(s + 5)) return null; const I = new Int32Array(B, H[(s + 7) * 2], 8), p = { pos: f(s), nrm: f(s + 1), attrs: Object.fromEntries(attrs.map(([n, z], k) => [n, [f(s + 2 + k), z]])), idx: ix(s + 5, I[5]), cut: !!I[4], pc: squares(s + 6, [...I.subarray(0, 4)]), box: Array.from(f(s + 8)) }; if (!q) p.rec = { table: f(s + 9), w: I[6], h: I[7] }; return p; };
  const rails = { pos: {}, nrm: {}, idx: {}, piers: Array.from(new Float64Array(B, H[S.piers * 2], H[S.piers * 2 + 1])) }; let any = rails.piers.length > 0; NAMES.forEach((n, q) => { const s = S.rails + q * 3; if (!has(s)) return; any = true; rails.pos[n] = f(s); rails.nrm[n] = f(s + 1); rails.idx[n] = ix(s + 2, info[3 + q]); });
  return { surf, parts: { tarmac: part(0, [['rid', 1]]), walk: part(1, WALK), track: part(2, WALK) }, water: has(S.water) ? { pos: f(S.water), dep: f(S.water + 1), idx: ix(S.water + 2, info[1]) } : null, rails: any ? rails : null, wall: has(S.wall) ? { pos: f(S.wall), nrm: f(S.wall + 1), uv: f(S.wall + 2), idx: ix(S.wall + 3, info[2]) } : null, brinks: [0, 1, 2, 3].map((q) => f(S.sides + q, 5)) };
}
// the points of m on each side of its chunk, in order: [along, height, normal]
export function brinksOf({ pos: P, nrm: N }, [x0, z0, size]) {
  return [[0, x0], [0, x0 + size], [2, z0], [2, z0 + size]].map(([a, at]) => { const L = []; for (let k = 0; k < P.length; k += 3) if (P[k + a] === at) L.push([P[k + 2 - a], P[k + 1], N[k], N[k + 1], N[k + 2]]); return Float32Array.from(L.sort((p, q) => p[0] - q[0]).flat()); });
}
