// The sides of a city's stored squares, for suite round: citySide(k, e): the points that the side e (0 x low, 1 x high, 2 z low, 3 z high) of the square k ('a,c'), one of the land round it, has to have: those of
// the city's square beside it, [how far along (cm of the world), height, is it water] each, or null where none is the city's. (As the bake of the land read them: tag old-roads, tools/bake/round.mjs)
import { readFileSync } from 'node:fs';
import { openSquare } from '../../../src/jobsK.js';
import { noWorld } from '../../../src/worldK.js';

const SIDE = 40000; // (cm)
export function citySides(id) {
  noWorld(); const dir = new URL(`../../../assets/real/${id}/`, import.meta.url), J = JSON.parse(readFileSync(new URL('squares.json', dir), 'utf8')), at = new URL(J.dir, dir), S = new Set(), sq = new Map(), sides = new Map(); for (let k = 0; k < J.n.length; k += 2) S.add(J.n[k] + ',' + J.n[k + 1]);
  // one of its squares: v: x y z of each corner (cm of the world; z as it is told), kind; I: which corners each near triangle has; the first flat of them are sheet, those from dry on its water
  const open = (k) => { let s = sq.get(k); if (s) return s; const [a, c] = k.split(',').map(Number), gz = (f) => { const b = readFileSync(new URL(`${f}/${a}_${c}.gz`, at)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, B = openSquare(gz('n'), a, c, 0, 0, openSquare(gz('f'), a, c, 1, 0)), d = new DataView(B.buffer, B.byteOffset), u = (i) => d.getInt32(i * 4, true);
    const nv = u(6), nt = u(7), wide = u(8), y0 = u(9), pos = u(22), ix = u(23), v = new Int32Array(nv * 3), I = new Int32Array(nt * 3); for (let i = 0; i < nv; i++) { const o = pos + i * 8; v[i * 3] = d.getUint16(o, true) + a * SIDE; v[i * 3 + 1] = d.getUint16(o + 2, true) + y0; v[i * 3 + 2] = d.getUint16(o + 4, true) + c * SIDE; } for (let i = 0; i < I.length; i++) I[i] = wide ? d.getUint32(ix + i * 4, true) : d.getUint16(ix + i * 2, true);
    s = { a, c, v, I, flat: u(14), dry: u(15), n: u(16) }; sq.set(k, s); return s; };
  const profile = (k, e) => { const key = k + ' ' + e; let P = sides.get(key); if (P) return P; const { a, c, v, I, flat, dry, n } = open(k), ax = e < 2 ? 0 : 2, line = (e < 2 ? a : c) * SIDE + (e & 1 ? SIDE : 0), M = new Map();
    for (let t = 0; t < n; t++) { if (t >= flat && t < dry) continue; for (let q = 0; q < 3; q++) { const A = I[t * 3 + q] * 3, B = I[t * 3 + (q + 1) % 3] * 3; if (v[A + ax] !== line || v[B + ax] !== line) continue; for (const i of [A, B]) { const u = v[i + 2 - ax], w = t >= dry, o = M.get(u); if (!o || (o[2] && !w) || (o[2] === w && v[i + 1] > o[1])) M.set(u, [u, v[i + 1], w]); } } }
    P = [...M.values()].sort((p, q) => p[0] - q[0]); sides.set(key, P); return P; };
  return (k, e) => { const [a, c] = k.split(',').map(Number), n = `${a + [-1, 1, 0, 0][e]},${c + [0, 0, -1, 1][e]}`; return S.has(n) ? profile(n, e ^ 1) : null; };
}
