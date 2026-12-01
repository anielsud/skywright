// The roads' cross-sections (#358): along every street's centre line, every STEP m inside the chunk (away from its junctions
// and level crossings), the drawn surface at the centre and at each tarmac edge (EDGE_IN m in from it). A road is one
// plane across, level or banked, at its own centre-line height:
//   bow   (the edges' mean less the centre): not a plane across (a crown, a trough, one side pulled to a road beside it)
//   tilt  (left edge less right, over the width): its crossfall
//   off   (the centre less the road's own centre-line height): the surface off its profile
// Each over its limit is a deviation, kept with where it is and what's about it (the other roads whose tarmac covers each
// sample) so one bake lists them all, to be sorted into causes.
import { KIND } from '../../src/layout/format.js';
import { physAt } from '../../src/layout/mesh.js';
import { vergeW } from '../../src/layout/rules.js';
import { RAIL_BED } from '../../src/layout/rails.js';

export const STEP = 3, EDGE_IN = 0.25, BOW_MAX = 0.1, TILT_MAX = 0.08, OFF_MAX = 0.15;

export function crossChecks(L, m, ix, R) {
  const x1 = L.x0 + L.size, z1 = L.z0 + L.size, at = (x, z) => physAt(L, m, ix, x, z), o = [0, 0, 0, 0], kindAt = (x, z) => (physAt(L, m, ix, x, z, o) === physAt(L, m, ix, x, z, o) ? m.tk[o[0]] : -1);
  const cover = (x, z, self) => { let n = 0; for (const r of L.net.runs) { if (r === self || r.kind === 'rail' || r.minor || r.off) continue; for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, l2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); if (Math.hypot(x - ax - dx * t, z - az - dz * t) <= r.hw) { n++; break; } } } return n; };
  let n = 0; const bad = [];
  for (const r of L.net.runs) {
    if (r.kind === 'rail' || r.minor || r.off) continue; const w = r.hw - EDGE_IN; if (w < 1) continue;
    for (let s = 0; s + 1 < r.h.length; s++) {
      const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], bx = r.pts[s * 2 + 2], bz = r.pts[s * 2 + 3], l = Math.hypot(bx - ax, bz - az); if (l < 0.5) continue;
      const ux = (bx - ax) / l, uz = (bz - az) / l, nx = -uz, nz = ux;
      for (let d = (STEP - (s ? 0 : 0)) / 2; d < l; d += STEP) {
        const x = ax + ux * d, z = az + uz * d; if (x <= L.x0 || z <= L.z0 || x >= x1 || z >= z1) continue;
        const xl = x + nx * w, zl = z + nz * w, xr = x - nx * w, zr = z - nz * w;
        if (R.junction(x, z) || R.junction(xl, zl) || R.junction(xr, zr)) continue;
        if (kindAt(x, z) !== KIND.tarmac || kindAt(xl, zl) !== KIND.tarmac || kindAt(xr, zr) !== KIND.tarmac) continue; // (an edge under a deck, a portal, a crossing's plate: not this road's tarmac)
        const yc = at(x, z), yl = at(xl, zl), yr = at(xr, zr); if (!(yc === yc && yl === yl && yr === yr)) continue; n++;
        const h = r.h[s] + (r.h[s + 1] - r.h[s]) * d / l, bow = (yl + yr) / 2 - yc, tilt = (yl - yr) / (2 * w), off = yc - h;
        if (Math.abs(bow) > BOW_MAX || Math.abs(tilt) > TILT_MAX || Math.abs(off) > OFF_MAX) {
          // (which stage first breaks the cross-section: the blend, a junction's or crossing's plane, a deck's or tube's hold, the rules, the mesh)
          let stage = null, ex = null; if (R.explain) { const E = [[x, z], [xl, zl], [xr, zr]].map(([px, pz]) => R.explain(px, pz)), rl = [[x, z], [xl, zl], [xr, zr]].map(([px, pz]) => R.base(px, pz, KIND.tarmac));
            const st = { blend: E.map((e) => e.blend), plane: E.map((e) => e.street), hold: E.map((e) => e.held), rules: rl, mesh: [yc, yl, yr] };
            const broke = ([c, a, b]) => c == null || a == null || b == null || Math.abs((a + b) / 2 - c) > BOW_MAX || Math.abs((a - b) / (2 * w)) > TILT_MAX || Math.abs(c - h) > OFF_MAX;
            for (const k of Object.keys(st)) if (broke(st[k])) { stage = k; break; }
            ex = { st: Object.fromEntries(Object.entries(st).map(([k, v]) => [k, v.map((q) => (q == null ? null : +q.toFixed(2)))])), cands: E.map((e) => e.cands) }; }
          bad.push({ stage, ex, x: +x.toFixed(1), z: +z.toFixed(1), kind: r.kind, hw: r.hw, bow: +bow.toFixed(2), tilt: +tilt.toFixed(3), off: +off.toFixed(2), dl: +(yl - yc).toFixed(2), dr: +(yr - yc).toFixed(2), coverL: cover(xl, zl, r), coverR: cover(xr, zr, r), coverC: cover(x, z, r) }); }
      }
    }
  }
  const worst = (k) => bad.reduce((m, b) => Math.max(m, Math.abs(b[k])), 0);
  return { n, bad: bad.length, bowMax: worst('bow'), tiltMax: worst('tilt'), offMax: worst('off'), list: bad };
}

// Overlaps at different heights (#358): two ways (streets, railways; not a deck, a tube, a way off the street network)
// whose footprints (carriageway and pavement or verge, a track's bed and shoulders, rails.js RAIL_BED) overlap away from a junction must be one surface there, or one
// must be a bridge or a tunnel over the other. Each way sampled every OV_STEP m; per pair, the worst height difference
// over OV_DH, how far they overlap, at what angle, and where
export const OV_STEP = 2, OV_DH = 0.3;
export function overlapChecks(L, R) {
  const C = 16, grid = new Map(), runs = L.net.runs.filter((r) => !r.off && (r.kind === 'rail' || !r.minor)), wOf = (r) => (r.kind === 'rail' ? Math.max(r.hw, RAIL_BED) : r.hw + (r.pave || vergeW(r)));
  runs.forEach((r, ri) => { for (let s = 0; s + 1 < r.h.length; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], bx = r.pts[s * 2 + 2], bz = r.pts[s * 2 + 3], w = wOf(r) + 6;
    for (let i = Math.floor((Math.min(ax, bx) - w) / C); i <= Math.floor((Math.max(ax, bx) + w) / C); i++) for (let j = Math.floor((Math.min(az, bz) - w) / C); j <= Math.floor((Math.max(az, bz) + w) / C); j++) { const k = i + ',' + j; (grid.get(k) || grid.set(k, []).get(k)).push([ri, s]); } } });
  const pairs = new Map(), x1 = L.x0 + L.size, z1 = L.z0 + L.size;
  runs.forEach((A, ai) => { const wA = wOf(A);
    for (let s = 0; s + 1 < A.h.length; s++) { const ax = A.pts[s * 2], az = A.pts[s * 2 + 1], dx = A.pts[s * 2 + 2] - ax, dz = A.pts[s * 2 + 3] - az, l = Math.hypot(dx, dz); if (l < 0.3) continue;
      for (let d = OV_STEP / 2; d < l; d += OV_STEP) { const x = ax + dx * d / l, z = az + dz * d / l; if (x <= L.x0 || z <= L.z0 || x >= x1 || z >= z1 || R.junction(x, z)) continue; const hA = A.h[s] + (A.h[s + 1] - A.h[s]) * d / l, best = new Map();
        for (const [bi, t] of grid.get(Math.floor(x / C) + ',' + Math.floor(z / C)) || []) { if (bi <= ai) continue; const B = runs[bi], bx0 = B.pts[t * 2], bz0 = B.pts[t * 2 + 1], ex = B.pts[t * 2 + 2] - bx0, ez = B.pts[t * 2 + 3] - bz0, l2 = ex * ex + ez * ez || 1e-9, u = Math.max(0, Math.min(1, ((x - bx0) * ex + (z - bz0) * ez) / l2)), dd = Math.hypot(x - bx0 - ex * u, z - bz0 - ez * u);
          const ov = wA + wOf(B) - dd; if (ov <= 0) continue; const hB = B.h[t] + (B.h[t + 1] - B.h[t]) * u, o = best.get(bi); if (!o || dd < o.dd) best.set(bi, { dd, ov, hB, cos: Math.abs((dx * ex + dz * ez) / (l * Math.sqrt(l2))) }); }
        for (const [bi, o] of best) { const dh = Math.abs(hA - o.hB); if (dh <= OV_DH) continue; const key = ai + ':' + bi, p = pairs.get(key);
          if (!p) pairs.set(key, { a: A.kind, b: runs[bi].kind, n: 1, dh, ov: o.ov, cos: o.cos, x, z, hA, hB: o.hB }); else { p.n++; if (dh > p.dh) Object.assign(p, { dh, ov: o.ov, cos: o.cos, x, z, hA, hB: o.hB }); } } } } });
  const list = [...pairs.values()].map((p) => ({ a: p.a, b: p.b, n: p.n, dh: +p.dh.toFixed(2), ov: +p.ov.toFixed(2), cos: +p.cos.toFixed(2), x: +p.x.toFixed(1), z: +p.z.toFixed(1), hA: +p.hA.toFixed(2), hB: +p.hB.toFixed(2) }));
  return { pairs: list.length, maxDh: list.reduce((m, p) => Math.max(m, p.dh), 0), list };
}

// Crossings (#358): every two ways' centre lines crossing in the chunk away from a junction (a street's, a deck's; not a tube's,
// not a railway's: those are #360's). Under a deck: its clearance (from the deck's underside, rules.js DECK_DEPTH) against the
// way under's (tubes.js clearUnder), and its span (how far the deck reaches either side of the crossing along it) against
// the way under's half width and verge, at the angle, and DECK_PAD; with no deck between two ways 2 m and more apart: a
// bridge missing; less than 2 m apart (and over 0.3): listed for review (a junction the map lacks, or one to dip)
import { DECK_DEPTH, DECK_SIDE } from '../../src/layout/rules.js';
import { clearUnder, OVER_ROAD, SPAN_PAD } from '../../src/layout/tubes.js';
export function crossingChecks(L, R) {
  const runs = L.net.runs.filter((r) => r.kind !== 'rail' && r.off !== 'tube'), x1 = L.x0 + L.size, z1 = L.z0 + L.size, out = { under: 0, clearBad: 0, clearMin: Infinity, spanBad: 0, spanMin: Infinity, noBridge: 0, low: 0, list: [] };
  const ends = []; for (const r of L.net.runs) { const n = r.h.length; if (r.cutA === 'deck') ends.push([r.pts[0], r.pts[1]]); if (r.cutB === 'deck') ends.push([r.pts[n * 2 - 2], r.pts[n * 2 - 1]]); } const isEnd = (x, z) => ends.some(([ex, ez]) => Math.hypot(ex - x, ez - z) < 0.5);
  const arc = (r) => { const s = [0]; for (let i = 1; i < r.h.length; i++) s.push(s[i - 1] + Math.hypot(r.pts[i * 2] - r.pts[i * 2 - 2], r.pts[i * 2 + 1] - r.pts[i * 2 - 1])); return s; };
  for (let a = 0; a < runs.length; a++) for (let b = a + 1; b < runs.length; b++) { const A = runs[a], B = runs[b]; if (A.off && B.off) continue;
    for (let i = 0; i + 1 < A.h.length; i++) for (let j = 0; j + 1 < B.h.length; j++) { const ax = A.pts[i * 2], az = A.pts[i * 2 + 1], dx = A.pts[i * 2 + 2] - ax, dz = A.pts[i * 2 + 3] - az, bx = B.pts[j * 2], bz = B.pts[j * 2 + 1], ex = B.pts[j * 2 + 2] - bx, ez = B.pts[j * 2 + 3] - bz, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
      const t = ((bx - ax) * ez - (bz - az) * ex) / den, u = ((bx - ax) * dz - (bz - az) * dx) / den; if (t < 0 || t > 1 || u < 0 || u > 1) continue; const x = ax + dx * t, z = az + dz * t; if (x <= L.x0 || z <= L.z0 || x >= x1 || z >= z1 || R.junction(x, z)) continue;
      if ((t < 0.01 && i === 0) || (t > 0.99 && i === A.h.length - 2) || (u < 0.01 && j === 0) || (u > 0.99 && j === B.h.length - 2)) continue; /* (two ways meeting end to end: a way going on, not a crossing) */
      const hA = A.h[i] + (A.h[i + 1] - A.h[i]) * t, hB = B.h[j] + (B.h[j + 1] - B.h[j]) * u, [U, W, hU, hW, iu, tu] = hA >= hB ? [A, B, hA, hB, i, t] : [B, A, hB, hA, j, u], dh = hU - hW, sinA = Math.abs(den) / (Math.hypot(dx, dz) * Math.hypot(ex, ez));
      if (U.off === 'deck') { out.under++; const clr = dh - DECK_DEPTH, need = clearUnder(W); out.clearMin = Math.min(out.clearMin, clr - need); if (clr < need - 0.05) { out.clearBad++; out.list.push({ what: 'clearance', x: +x.toFixed(1), z: +z.toFixed(1), over: U.kind, under: W.kind, clear: +clr.toFixed(2), need }); }
        const S = arc(U), sX = S[iu] + (S[iu + 1] - S[iu]) * tu, n = U.h.length, endA = isEnd(U.pts[0], U.pts[1]), endB = isEnd(U.pts[n * 2 - 2], U.pts[n * 2 - 1]), reach = Math.min(endA ? sX : Infinity, endB ? S[n - 1] - sX : Infinity), /* (only towards an end that is the deck's: an approach road's deck cut there; a deck clipped at the chunk's reach goes on) */ sA = Math.max(0.3, sinA), half = (W.hw + (W.pave || vergeW(W)) + SPAN_PAD) / sA + (U.hw + DECK_SIDE) * Math.sqrt(1 - sA * sA) / sA; /* (as tubes.js roadOverRoad: the deck's edges at the angle too) */ if (reach < Infinity) out.spanMin = Math.min(out.spanMin, reach - half);
        if (reach < half - 0.25) { out.spanBad++; out.list.push({ what: 'span', x: +x.toFixed(1), z: +z.toFixed(1), over: U.kind, under: W.kind, reach: +reach.toFixed(1), need: +half.toFixed(1) }); } }
      else if (!W.off && dh >= OVER_ROAD) { out.noBridge++; out.list.push({ what: 'no bridge', x: +x.toFixed(1), z: +z.toFixed(1), over: U.kind, under: W.kind, dh: +dh.toFixed(2) }); }
      else if (!W.off && dh > 0.3) { out.low++; out.list.push({ what: 'low', x: +x.toFixed(1), z: +z.toFixed(1), over: U.kind, under: W.kind, dh: +dh.toFixed(2) }); } } }
  return out;
}
