// The railways of a baked layout chunk (#294): where its rails and sleepers go. A railway's bed is a region of the
// chunk's surface (KIND.ballast, rules.js); its rails are laid on that surface: each rail's line sampled every RAIL_STEP m
// on the chunk's own mesh (at(x, z): its physics, which is what's drawn on the ballast), so they sit on it exactly. On a
// bridge's deck or in a tunnel's tube (not the surface's) they lie on its own profile. Pure (no three.js): the game
// (runtime.js) builds the meshes from it, the bake's check (tools/bake/railcheck.mjs) measures it.
export const RAIL_TOP = 0.2, SLEEPER_TOP = 0.06, RAIL_STEP = 2, SLEEPER_STEP = 0.65;
// the track's gauge by class (bake.js RAIL_CLASS: main, service, narrow, rack, funicular) and its sleepers' length
export const GAUGE = [1.435, 1.435, 1, 0.8, 1], SLEEPER_L = [2.6, 2.6, 1.9, 1.6, 1.8];

// L: a decoded chunk; at(x, z): the surface's height (NaN off it: a portal's opening). -> one piece per stretch of a railway
// inside the chunk: { cls, off ('deck', 'tube' or null), hw, P: [x, z, y, ux, uz, ...] (the centre line's points, the bed's
// height there, its direction) }. y: the surface under the centre line, or a deck's or tube's own height.
export function railPieces(L, at) {
  const out = [], x0 = L.x0, z0 = L.z0, x1 = L.x0 + L.size, z1 = L.z0 + L.size;
  for (const r of L.net.runs) { if (r.kind !== 'rail') continue; const n = r.h.length, cls = r.lanes; let cur = null;
    const flush = () => { if (cur && cur.P.length >= 10) out.push(cur); cur = null; };
    const put = (x, z, y, ux, uz) => { if (!(y === y)) { flush(); return; } if (!cur) cur = { cls, off: r.off, hw: r.hw, P: [] }; const P = cur.P; if (P.length && Math.abs(P[P.length - 5] - x) < 1e-6 && Math.abs(P[P.length - 4] - z) < 1e-6) return; P.push(x, z, y, ux, uz); };
    for (let s = 0; s + 1 < n; s++) { const ax = r.pts[s * 2], az = r.pts[s * 2 + 1], dx = r.pts[s * 2 + 2] - ax, dz = r.pts[s * 2 + 3] - az, l = Math.hypot(dx, dz); if (l < 1e-6) continue;
      // (the part of the segment inside the chunk: Liang-Barsky)
      let t0 = 0, t1 = 1; for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dz, az - z0], [dz, z1 - az]]) { if (Math.abs(p) < 1e-12) { if (q < 0) { t0 = 1; t1 = 0; } continue; } const t = q / p; if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); }
      if (t0 >= t1) { flush(); continue; } if (t0 > 0) flush(); // (it left the chunk and came back)
      const ux = dx / l, uz = dz / l, k = Math.max(1, Math.ceil((t1 - t0) * l / RAIL_STEP));
      for (let q = 0; q <= k; q++) { const t = t0 + (t1 - t0) * q / k, x = ax + dx * t, z = az + dz * t; put(x, z, r.off ? r.h[s] + (r.h[s + 1] - r.h[s]) * t : at(x, z), ux, uz); }
      if (t1 < 1) flush(); }
    flush(); }
  return out;
}
// a piece's rail or its sleepers' ends: its points [x, z, y, ux, uz] at offset o across, each on the surface there (a deck's or
// tube's: level across). refine: where the surface bends between two points (more than REFINE m off the straight line between
// them, at the middle), a point between, down to REFINE_MIN m apart: the rail follows the surface's own creases
export const REFINE = 0.005, REFINE_MIN = 0.05, EDGE_IN = 0.02;
export function railSide(pc, o, at, refine = false) {
  const P = pc.P, out = [], y0 = (x, z, i) => { if (pc.off) return P[i + 2]; let y = at(x, z); for (let d = EDGE_IN; !(y === y) && d <= EDGE_IN * 64; d *= 2) for (const sg of [1, -1]) { const ux = P[i + 3] * sg, uz = P[i + 4] * sg, a = at(x + ux * d, z + uz * d), b = at(x + ux * 2 * d, z + uz * 2 * d); if (a === a && b === b) { y = 2 * a - b; break; } } return y === y ? y : P[i + 2]; }; /* (a side's point just past the chunk's edge (a piece's end on it, the rail offset across it at a slant): the surface's line along the rail from inside, carried on to it; not the centre line's height) */
  const split = (x0, z0, h0, x1, z1, h1, ux, uz, d) => { const l = Math.hypot(x1 - x0, z1 - z0); if (l < REFINE_MIN * 2 || d > 8) return; const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, hm = at(mx, mz); if (!(hm === hm)) return;
    const dev = (t) => { const h = at(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); return h === h ? Math.abs(h - h0 - (h1 - h0) * t) : 0; }; if (Math.max(Math.abs(hm - (h0 + h1) / 2), dev(0.25), dev(0.75), dev(0.125), dev(0.875)) <= REFINE) return; // (a crease anywhere between)
    split(x0, z0, h0, mx, mz, hm, ux, uz, d + 1); out.push(mx, mz, hm, ux, uz); split(mx, mz, hm, x1, z1, h1, ux, uz, d + 1); };
  // (a side's point past the chunk's edge (the piece's end on it, the side offset across it at a slant): moved along the rail to
  // where it meets the edge, on the surface there; not the surface carried on past it from inside, metres off where it bends
  // near the edge, #358 3,44)
  const clip = (x, z, i) => { if (pc.off || at(x, z) === at(x, z)) return [x, z]; for (const sg of [1, -1]) { const ux = P[i + 3] * sg, uz = P[i + 4] * sg; let lo = 0, hi = 0; for (let d = 0.02; d <= 2; d *= 2) if (at(x + ux * d, z + uz * d) === at(x + ux * d, z + uz * d)) { hi = d; break; } else lo = d; if (!hi) continue;
      for (let it = 0; it < 12; it++) { const m = (lo + hi) / 2; if (at(x + ux * m, z + uz * m) === at(x + ux * m, z + uz * m)) hi = m; else lo = m; } return [x + ux * hi, z + uz * hi]; } return [x, z]; };
  for (let i = 0; i < P.length; i += 5) { const ux = P[i + 3], uz = P[i + 4], [x, z] = clip(P[i] - uz * o, P[i + 1] + ux * o, i), y = y0(x, z, i);
    if (refine && !pc.off && out.length) { const k = out.length - 5; split(out[k], out[k + 1], out[k + 2], x, z, y, ux, uz, 0); }
    out.push(x, z, y, ux, uz); }
  return out;
}

// A road's bridge that OpenStreetMap maps shorter than the real one, over a railway: the road's points either side of its
// deck that lie over a railway's bed on the ground (their segment within its half width + RAIL_BED of the railway's line),
// up to DECK_EXT m out from the deck's end, made deck too (#294, the layout: today's roads.js draws and collides with the deck
// at the road's own heights). So the street isn't ground over the bed at the bridge's height, with the bed ramping up to it.
// roads: World.net's (pts [{x, y, z}], bridge[]); rails: World.real.osm.rails ([, bridge, flat xz, class, tunnel]). -> the
// roads (the same objects: a longer deck's bridge[] replaced)
// And a road with no bridge there that crosses a railway on the ground UNDER_CLEAR m or more over the natural ground at the
// railway's line (an underpass OpenStreetMap doesn't map: a road on its embankment over a valley's line, Lauterbrunnen 11,4: a level
// crossing would ramp that far; the bake holds the railway under the deck, deckCeil):
// its segments over the bed a deck too (g: the natural ground; without it, none), #358
export const DECK_EXT = 30, RAIL_BED = 4, UNDER_CLEAR = 2.5, LX_NEAR = 40; // (RAIL_BED: past the line, a bed and its shoulders: a deck ending at 2 m ended on the bed, its end at the bed's height, #358 -3,9)
// fromData (the mapped structures, the measured roads' switch on, #603 step 4c): a deck's end at a way's end carried on into
// each way going on from that node over the bed the same way, up to DECK_EXT m out along it (OpenStreetMap splits a street's
// bridge over the tracks into ways at its junctions, and maps the pieces over the bed's edge with no bridge: the street went
// to the ground over the rails, #613). Only a deck OSM puts on a layer over the ground's: a layer-0 bridge by the tracks is
// a road at their level, its crossings level crossings
export function decksOverRails(roads, rails, g = null, fromData = false) {
  const C = 25, grid = new Map(), key = (i, j) => i * 100003 + j;
  for (const [, br, f] of rails || []) { if (br) continue; for (let k = 0; k + 3 < f.length; k += 2) { /* (a tunnel's way too: its ends an open cut, a bed on the ground, where it dives (tubes.js), #358 -3,9) */ const sg = [f[k], f[k + 1], f[k + 2], f[k + 3]];
    for (let i = Math.floor(Math.min(sg[0], sg[2]) / C); i <= Math.floor(Math.max(sg[0], sg[2]) / C); i++) for (let j = Math.floor(Math.min(sg[1], sg[3]) / C); j <= Math.floor(Math.max(sg[1], sg[3]) / C); j++) (grid.get(key(i, j)) || grid.set(key(i, j), []).get(key(i, j))).push(sg); } }
  if (!grid.size) return roads;
  const pd = (px, pz, x0, z0, x1, z1) => { const ux = x1 - x0, uz = z1 - z0, L2 = ux * ux + uz * uz || 1e-9, t = Math.max(0, Math.min(1, ((px - x0) * ux + (pz - z0) * uz) / L2)); return Math.hypot(px - x0 - ux * t, pz - z0 - uz * t); };
  const o = (px, pz, qx, qz, rx, rz) => Math.sign((qx - px) * (rz - pz) - (qz - pz) * (rx - px));
  const segD = (ax, az, bx, bz, cx, cz, dx, dz) => (o(ax, az, bx, bz, cx, cz) * o(ax, az, bx, bz, dx, dz) < 0 && o(cx, cz, dx, dz, ax, az) * o(cx, cz, dx, dz, bx, bz) < 0 ? 0 : Math.min(pd(ax, az, cx, cz, dx, dz), pd(bx, bz, cx, cz, dx, dz), pd(cx, cz, ax, az, bx, bz), pd(dx, dz, ax, az, bx, bz)));
  const over = (p, q, w) => { for (let i = Math.floor((Math.min(p.x, q.x) - w) / C); i <= Math.floor((Math.max(p.x, q.x) + w) / C); i++) for (let j = Math.floor((Math.min(p.z, q.z) - w) / C); j <= Math.floor((Math.max(p.z, q.z) + w) / C); j++) for (const sg of grid.get(key(i, j)) || []) if (segD(p.x, p.z, q.x, q.z, sg[0], sg[1], sg[2], sg[3]) < w) return true; return false; };
  const crossAt = (p, q) => { for (let i = Math.floor(Math.min(p.x, q.x) / C); i <= Math.floor(Math.max(p.x, q.x) / C); i++) for (let j = Math.floor(Math.min(p.z, q.z) / C); j <= Math.floor(Math.max(p.z, q.z) / C); j++) for (const sg of grid.get(key(i, j)) || []) { const den = (q.x - p.x) * (sg[3] - sg[1]) - (q.z - p.z) * (sg[2] - sg[0]); if (Math.abs(den) < 1e-9) continue;
      const t = ((sg[0] - p.x) * (sg[3] - sg[1]) - (sg[1] - p.z) * (sg[2] - sg[0])) / den, u = ((sg[0] - p.x) * (q.z - p.z) - (sg[1] - p.z) * (q.x - p.x)) / den; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return { t, x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t }; } return null; };
  if (g) for (const rd of roads) { if (rd.kind === 'rail' || rd.baked || rd.minor || rd.tunnel) continue; const P = rd.pts, n = P.length; let B = null; /* (an underpass: a deck where a road crosses a railway well over it) */
    for (let i = 0; i + 1 < n; i++) { if (rd.bridge?.[i] && rd.bridge?.[i + 1]) continue; if (rd.tube?.[i] && rd.tube?.[i + 1]) continue; const X = crossAt(P[i], P[i + 1]); if (!X) continue; const gy = g(X.x, X.z); if (!(P[i].y + (P[i + 1].y - P[i].y) * X.t - gy >= UNDER_CLEAR)) continue;
      B ??= (rd.bridge ? rd.bridge.slice() : new Array(n).fill(false)); B[i] = B[i + 1] = true; }
    if (B) { rd.bridge = B; rd.underpass = true; } }
  const ends = []; /* (fromData: [x, z, y, s]: a deck's end at its way's end, s m of DECK_EXT used on its own way) */
  const out = roads.map((rd) => { if (rd.kind === 'rail' || rd.baked || !rd.bridge?.some(Boolean)) return rd; const P = rd.pts, n = P.length, B = rd.bridge.slice(), w = rd.width / 2 + RAIL_BED; let changed = false;
    for (let a = 0; a < n; a++) { if (!rd.bridge[a] || (a > 0 && rd.bridge[a - 1])) continue; let b = a; while (b + 1 < n && rd.bridge[b + 1]) b++; if (b === a) { continue; } /* (each deck: its first point a, its last b) */
      for (const [e, st] of [[a, -1], [b, 1]]) { let s = 0, i = e; for (; i + st >= 0 && i + st < n; i += st) { const p = P[i], q = P[i + st]; s += Math.hypot(q.x - p.x, q.z - p.z); if (s > DECK_EXT || !over(p, q, w)) break; B[i + st] = true; changed = true; } if (fromData && !rd.minor && !rd.closed && (rd.layer || 0) > 0 && (i === 0 || i === n - 1) && s <= DECK_EXT && over(P[i], P[i], w)) ends.push([P[i].x, P[i].z, P[i].y, s]); }
      a = b; }
    if (changed) rd.bridge = B; return rd; });
  if (!ends.length) return out;
  const at = new Map(), K = (x, z) => Math.round(x * 2) + ',' + Math.round(z * 2); for (const rd of out) { if (rd.kind === 'rail' || rd.baked || rd.minor || rd.closed || rd.tunnel) continue; for (const k of [0, rd.pts.length - 1]) { const key = K(rd.pts[k].x, rd.pts[k].z); (at.get(key) || at.set(key, []).get(key)).push([rd, k]); } }
  for (const [x, z, , s0] of ends) for (const [rd, k] of at.get(K(x, z)) || []) { const P = rd.pts, n = P.length, st = k === 0 ? 1 : -1, w = rd.width / 2 + RAIL_BED; if (rd.bridge?.[k + st] && rd.bridge?.[k]) continue; /* (a way on from it there, not itself a deck at that end: another deck's at a stacked node is) */
    let s = s0, B = null; for (let i = k; i + st >= 0 && i + st < n; i += st) { const p = P[i], q = P[i + st]; s += Math.hypot(q.x - p.x, q.z - p.z); if (s > DECK_EXT || !over(p, q, w)) break; B ??= rd.bridge ? rd.bridge.slice() : new Array(n).fill(false); B[i] = B[i + st] = true; }
    if (B) { let j = -1; for (let i = k; i + st >= 0 && i + st < n; i += st) if (B[i + st]) j = i + st; else break; /* (and not where the way goes on to cross a railway on the ground within LX_NEAR m past it: a level crossing there wants the road at the tracks' level, -11,-7) */
      let r = 0, lx = false; for (let i = j; i + st >= 0 && i + st < n && r < LX_NEAR; i += st) { r += Math.hypot(P[i + st].x - P[i].x, P[i + st].z - P[i].z); if (crossAt(P[i], P[i + st])) { lx = true; break; } } if (!lx) rd.bridge = B; } }
  return out;
}
