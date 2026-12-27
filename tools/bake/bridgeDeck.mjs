// Where New York's stored squares (assets/real/nyc/squares, kern/squares.h) draw each landmark bridge's deck, for the models
// bridges.mjs writes to stand round it: its centre line and half width along the main span, its height anywhere along it.
// s along the line of the bridge's record (osm.json 'bridges': a to b, from its middle), n across it. The centre line and the width
// are the top deck's (what the side girders stand along); a lower level may reach farther (the George Washington Bridge's does).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openSquare } from '../../src/jobsK.js';
import { buildOnce } from '../../src/buildK.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const DECK = 6, ROAD = 1, WALK = 2; // (kern/squares.h's kinds)

// spans: name -> [half the main span, half the whole model] (m). -> name -> { c0, c1: the centre line is n = c0 + c1 s; h: half the width;
// wide: how far from the centre any level reaches; gap: [from, to] of the widest opening between the roadways, across from the centre
// ([0, 0]: none); low: how far under the top deck the lowest one lies; y(s): the top deck's height (NaN: none drawn there) }, or null:
// no deck drawn along its main span
export async function deckFits(place, bridges, spans) {
  const dir = `${REPO}assets/real/${place}/`, idx = JSON.parse(readFileSync(dir + 'squares.json')), has = new Set();
  for (let i = 0; i < idx.n.length; i += 2) has.add(idx.n[i] + '_' + idx.n[i + 1]);
  const lines = bridges.filter((b) => spans[b.name]).map((b) => {
    const L = Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]), ux = (b.b[0] - b.a[0]) / L, uz = (b.b[1] - b.a[1]) / L, cx = (b.a[0] + b.b[0]) / 2, cz = (b.a[1] + b.b[1]) / 2;
    return { name: b.name, S: spans[b.name][0], H: spans[b.name][1] + 80, at: (s, n) => [cx + ux * s - uz * n, cz + uz * s + ux * n] };
  });
  const need = new Set(); for (const l of lines) for (let s = -l.H; s <= l.H; s += 20) for (let n = -60; n <= 60; n += 20) { const [x, z] = l.at(s, n), k = Math.floor(x / 400) + '_' + Math.floor(z / 400); if (has.has(k)) need.add(k); }
  const list = [...need].map((k) => k.split('_').map(Number)), E = await buildOnce();
  let a0 = Infinity, c0 = Infinity, a1 = -Infinity, c1 = -Infinity; for (const [a, c] of list) { a0 = Math.min(a0, a); c0 = Math.min(c0, c); a1 = Math.max(a1, a); c1 = Math.max(c1, c); }
  { const w = a1 - a0 + 1, h = c1 - c0 + 1, p = E.halloc(w * h) >>> 0, u = new Uint8Array(E.memory.buffer, p, w * h).fill(0); for (const [a, c] of list) u[(c - c0) * w + a - a0] = 1; E.squareIndex(a0, c0, w, h, p); E.hfree(p); }
  const gz = (f) => { const b = readFileSync(dir + idx.dir + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, sea = idx.bed ? 2 : idx.water ? 0 : 1;
  for (const [a, c] of list) {
    const far = openSquare(gz(`f/${a}_${c}.gz`), a, c, 1, sea), near = openSquare(gz(`n/${a}_${c}.gz`), a, c, 0, sea, far), n = new Uint32Array(near.buffer, near.byteOffset, 3)[2], q = E.halloc(n) >>> 0;
    new Uint8Array(E.memory.buffer, q, n).set(near.subarray(0, n)); E.squarePut(q);
  }
  // every face met going down a line at (x, z), to 8 m over the water: [height, kind]
  const down = (x, z) => {
    const out = []; let y = 300;
    for (let k = 0; k < 8; k++) {
      E.areset(); const p = E.aalloc(56) >>> 0, o = E.aalloc(40) >>> 0; new Float64Array(E.memory.buffer, p, 7).set([x, y, z, 0, -1, 0, 400]); if (!E.squareRay(p, 0, o)) break;
      const [d, , , , kind] = new Float64Array(E.memory.buffer, o, 5), hit = y - d; if (hit < 8) break; out.push([hit, kind]); y = hit - 0.3;
    }
    return out;
  };
  const STEP = 0.1;
  // across the bridge at s, between n0 and n1: the top deck's height and its two edges, the farthest any level reaches, the widest opening in the top one
  const cross = (l, s, n0, n1) => {
    const C = []; let top = -Infinity; const many = new Map();
    for (let n = n0; n <= n1; n += STEP) { const f = down(...l.at(s, n)); C.push([n, f]); const t = f.find((q) => q[1] === DECK || q[1] === ROAD); if (t) { const m = Math.round(t[0]); many.set(m, (many.get(m) || 0) + 1); } }
    for (const [y, k] of many) if (k * STEP >= 4 && y > top) top = y; // (a roadway at least 4 m of it)
    if (top === -Infinity) return null;
    let lo = Infinity, hi = -Infinity, least = Infinity, most = -Infinity, low = 0, was = null, gap = null; const ys = [];
    for (const [n, f] of C) {
      const deck = f.filter((q) => (q[1] === DECK || q[1] === ROAD || q[1] === WALK) && q[0] > top - 16 && q[0] < top + 9); if (!deck.length) continue;
      least = Math.min(least, n); most = Math.max(most, n); for (const q of deck) if (q[1] !== WALK) low = Math.max(low, top - q[0]);
      if (deck.some((q) => Math.abs(q[0] - top) < 3)) { lo = Math.min(lo, n); hi = Math.max(hi, n); }
      const road = deck.find((q) => q[1] !== WALK && Math.abs(q[0] - top) < 1.5); if (road) { ys.push(road[0]); if (was !== null && n - was > 1.5 * STEP && (!gap || n - was > gap[1] - gap[0])) gap = [was, n]; was = n; }
    }
    ys.sort((a, b) => a - b); return { s, lo, hi, least, most, y: ys[ys.length >> 1], low: low > 2 ? low : 0, gap };
  };
  const lsq = (P) => { const n = P.length, mx = P.reduce((a, p) => a + p[0], 0) / n, my = P.reduce((a, p) => a + p[1], 0) / n; let xy = 0, xx = 0; for (const [x, y] of P) { xy += (x - mx) * (y - my); xx += (x - mx) ** 2; } const k = xx ? xy / xx : 0; return [my - k * mx, k]; };
  // the same without the odd ones out (a ramp joining near an end of the span)
  const line = (P) => { let L = lsq(P); for (const most of [3, 1, 0.5]) { const Q = P.filter(([x, y]) => Math.abs(y - L[0] - L[1] * x) <= most); if (Q.length > P.length / 2) L = lsq(Q); } return L; };
  const median = (v) => v.slice().sort((a, b) => a - b)[v.length >> 1];
  const out = {};
  for (const l of lines) {
    const M = []; for (let s = -0.95 * l.S; s <= 0.95 * l.S + 0.1; s += 0.095 * l.S) { const q = cross(l, s, -45, 45); if (q) M.push(q); }
    if (M.length < 8) { out[l.name] = null; continue; }
    // each edge a straight line along the main span: the centre line between them, the width their mean apart
    const L = line(M.map((q) => [q.s, q.lo])), R = line(M.map((q) => [q.s, q.hi])), c0 = (L[0] + R[0]) / 2, c1 = (L[1] + R[1]) / 2, h = (R[0] - L[0]) / 2, mid = (s) => c0 + c1 * s;
    const G = M.filter((q) => q.gap), gap = G.length > M.length / 2 ? [median(G.map((q) => q.gap[0] - mid(q.s))), median(G.map((q) => q.gap[1] - mid(q.s)))] : [0, 0];
    const low = Math.max(...M.map((q) => q.low)), wide = Math.max(h, ...M.map((q) => Math.max(mid(q.s) - q.least, q.most - mid(q.s))));
    const Y = [], from = -l.H; for (let s = from; s <= l.H; s += 5) { let y = NaN; const c = cross1(l, s, mid(s), h); if (c !== null) y = c; Y.push(y); }
    out[l.name] = { c0, c1, h, wide, gap, low, y: (s) => { const f = (s - from) / 5, i = Math.floor(f); if (i < 0 || i >= Y.length - 1) return NaN; const a = Y[i], b = Y[i + 1]; return Number.isNaN(a) ? b : Number.isNaN(b) ? a : a + (b - a) * (f - i); } };
  }
  E.squareForget();
  return out;
  // the height alone, of a few lines down within the deck's width
  function cross1(l, s, m, h) {
    let top = null; for (let k = -4; k <= 4; k++) { const f = down(...l.at(s, m + (k / 4) * (h - 1))).find((q) => q[1] === DECK || q[1] === ROAD); if (f && (top === null || f[0] > top)) top = f[0]; }
    return top;
  }
}
