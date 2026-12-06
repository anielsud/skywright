// What a chunk's mesh (mesh.js meshChunk) is drawn with, as plain typed arrays, worked out where it's meshed (worker.js),
// so the main thread only wraps them in buffers (runtime.js show): no per-vertex copying in a frame (#294, startup and
// streaming). Pure (no three.js, no World).
//   surf: { pos, nrm, ang, idx, groups: [start, count, material, ...] } the surface (ground, alleys, gravel, pavers),
//     a corner shared by triangles of two paving angles (mesh.js ang) given a copy for each
//   water: { pos, dep, idx } | null  the surface's part under the water level wl (null: none, or no water here)
//   parts: { tarmac, walk, track }  the street ribbons by material, each { pos, nrm, idx, attrs: { name: [array, size] } } | null
import { KIND } from './format.js';
import { MARK, physIndex, physAt } from './mesh.js';
import { portalsOf, portalXZ, portalUV, portalTopAt, DECK_SIDE, DECK_DEPTH, TUBE_SIDE, TUBE_H, PORTAL_TOP, PORTAL_T, PORTAL_FOOT, SILL } from './rules.js';
import { railPieces, railSide, RAIL_TOP, SLEEPER_TOP, SLEEPER_STEP, GAUGE, SLEEPER_L } from './rails.js';
import { weldSoup } from '../weld.js';

// (the surface's materials, runtime.js matList: ground, alley, gravel, pavers, ballast; -1 not in the surface)
const matOf = (k, ribG) => (k === KIND.ground || k === KIND.bank ? 0 : k === KIND.alley ? 1 : k === KIND.verge || (k === KIND.gravel && !ribG) ? 2 : k === KIND.pavers ? 3 : k === KIND.ballast ? 4 : -1);

export function drawBuffers(m, wl = null) {
  const N0 = m.pos.length / 3, vAng = new Float32Array(N0).fill(NaN), dup = [], dAng = [], idx = m.idx.slice();
  for (let q = 0; q < m.tk.length; q++) { if (m.tk[q] > KIND.bank) continue; const a = m.ang[q]; for (let r = 0; r < 3; r++) { const v = idx[q * 3 + r]; if (vAng[v] !== vAng[v]) vAng[v] = a; else if (vAng[v] !== a) { idx[q * 3 + r] = N0 + dup.length; dup.push(v); dAng.push(a); } } }
  const n1 = N0 + dup.length, pos = new Float32Array(n1 * 3), nrm = new Float32Array(n1 * 3), ang = new Float32Array(n1); pos.set(m.pos); nrm.set(m.nrm);
  for (let k = 0; k < N0; k++) ang[k] = vAng[k] === vAng[k] ? vAng[k] : 0;
  for (let i = 0; i < dup.length; i++) { const v = dup[i], o = N0 + i; for (let e = 0; e < 3; e++) { pos[o * 3 + e] = m.pos[v * 3 + e]; nrm[o * 3 + e] = m.nrm[v * 3 + e]; } ang[o] = dAng[i]; }
  const r = m.rib, n = r.kind.length, ribG = r.kind.includes(KIND.gravel), groups = [];
  /* (the triangles in material order, a group (a draw call) per material: in mesh order the materials alternate, and each
     run was a draw of its own, tens a chunk) */
  const nt = m.tk.length, mis = new Int8Array(nt), cnt = new Int32Array(6); for (let q = 0; q < nt; q++) { mis[q] = matOf(m.tk[q], ribG); cnt[mis[q] + 1]++; }
  const at = new Int32Array(6); for (let k = 1; k < 6; k++) at[k] = at[k - 1] + cnt[k - 1];
  const sorted = new idx.constructor(idx.length); for (let q = 0; q < nt; q++) { const o = at[mis[q] + 1]++ * 3; sorted[o] = idx[q * 3]; sorted[o + 1] = idx[q * 3 + 1]; sorted[o + 2] = idx[q * 3 + 2]; }
  for (let mi = 0, o = cnt[0]; mi < 5; o += cnt[mi + 1], mi++) if (cnt[mi + 1]) groups.push(o * 3, cnt[mi + 1] * 3, mi); /* (-1, not in the surface: first, in no group) */
  const surf = { pos, nrm, ang, idx: sorted, groups };
  // the street ribbons (a triangle soup, three corners per triangle) by material
  const part = (want, attrs) => {
    let t = 0; for (let v = 0; v < n; v += 3) if (want(r.kind[v])) t++; if (!t) return null;
    const k = t * 3, P = new Float32Array(k * 3), N = new Float32Array(k * 3), A = attrs.map(([, size]) => new Float32Array(k * size));
    let o = 0; for (let v0 = 0; v0 < n; v0 += 3) { if (!want(r.kind[v0])) continue;
      for (let q = 0; q < 3; q++, o++) { const v = v0 + q; for (let e = 0; e < 3; e++) { P[o * 3 + e] = r.pos[v * 3 + e]; N[o * 3 + e] = r.nrm[v * 3 + e]; } for (let a = 0; a < attrs.length; a++) attrs[a][2](v, A[a], o * attrs[a][1]); } }
    /* (welded: a corner shared by the ribbon's triangles drawn once, #480) */
    const W = weldSoup(k, [[P, 3, 0], [N, 3, 0], ...attrs.map(([, size], a) => [A[a], size, 0])]);
    const out = { pos: W.arrays[0], nrm: W.arrays[1], idx: W.index, attrs: {} }; attrs.forEach(([name, size], a) => (out.attrs[name] = [W.arrays[a + 2], size])); return out; };
  const R = r.road, uv = ['uv', 2, (v, A, o) => { A[o] = R[v * 4 + 1]; A[o + 1] = R[v * 4]; }], rjunc = ['rjunc', 4, (v, A, o) => { A[o] = 99; A[o + 1] = 99; }];
  const parts = {
    // (the carriageway's markings coordinates, aM0, aM1, ...: a vec4 each, MARK floats a corner: runtime.js roadMat)
    tarmac: part((k) => k === KIND.tarmac, Array.from({ length: MARK / 4 }, (_, a) => a).map((a) => ['aM' + a, 4, (v, A, o) => { const s = v * MARK + a * 4; A[o] = r.mark[s]; A[o + 1] = r.mark[s + 1]; A[o + 2] = r.mark[s + 2]; A[o + 3] = r.mark[s + 3]; }])),
    // (the pavement and its kerb, today's material: uv = metres across from the street's centre line, along; rinfo = half width, -, seed)
    walk: part((k) => k === KIND.kerb || k === KIND.pave, [uv, ['rinfo', 3, (v, A, o) => { A[o] = R[v * 4 + 2]; A[o + 2] = 3; }], rjunc]),
    // (the gravel, today's tracks' material: rinfo = half width (half a metre more: its ragged edge stays inside the
    // gravel's own triangles, there's nothing under it), the gravel look 2, seed)
    track: part((k) => k === KIND.gravel, [uv, ['rinfo', 3, (v, A, o) => { A[o] = R[v * 4 + 2] + 0.5; A[o + 1] = 2; A[o + 2] = r.id[v] % 97; }], rjunc]),
  };
  return { surf, water: wl != null && wl > -Infinity ? water(m, wl) : null, parts };
}

// a chunk's water: the part of its ground under the water level, cut along it through the very triangles the ground is
// drawn with (as World.buildShoreWater does on today's grid), each corner given the depth of the ground under it
function water(m, wl) {
  const P = m.pos, I = m.idx, out = [], dep = [], poly = [];
  for (let q = 0; q < m.tk.length; q++) { if (m.tk[q] > KIND.bank) continue; // (the ground and its banks: a paved region is never water, World.groundAt)
    const v = [I[q * 3], I[q * 3 + 1], I[q * 3 + 2]]; if (P[v[0] * 3 + 1] >= wl && P[v[1] * 3 + 1] >= wl && P[v[2] * 3 + 1] >= wl) continue; if (m.nat && m.nat[v[0]] >= wl && m.nat[v[1]] >= wl && m.nat[v[2]] >= wl) continue; /* (dug below the water from dry ground (a road's cutting under a railway's deck): dry, #358 pins 6, 7) */
    poly.length = 0;
    for (let r = 0; r < 3; r++) { const a = v[r], b = v[(r + 1) % 3], ya = P[a * 3 + 1], yb = P[b * 3 + 1];
      if (ya < wl) poly.push(P[a * 3], P[a * 3 + 2], wl - ya);
      if ((ya < wl) !== (yb < wl)) { const t = (ya - wl) / (ya - yb); poly.push(P[a * 3] + (P[b * 3] - P[a * 3]) * t, P[a * 3 + 2] + (P[b * 3 + 2] - P[a * 3 + 2]) * t, 0); } }
    for (let k = 1; k + 1 < poly.length / 3; k++) for (const e of [0, k, k + 1]) { out.push(poly[e * 3], wl, poly[e * 3 + 1]); dep.push(poly[e * 3 + 2]); } }
  if (!out.length) return null; const W = weldSoup(dep.length, [[new Float32Array(out), 3, 0], [new Float32Array(dep), 1, 0]]); /* (welded, #480) */
  return { pos: W.arrays[0], dep: W.arrays[1], idx: W.index };
}

// a chunk's railways (rails.js; fine level only): the rails and sleepers laid on its surface (or a deck's, a tube's own
// profile), and a rail bridge's deck, a rail tunnel's tube and portals (a road's are roads.js's, but for its headwall
// raised under a way over it). -> null (none), or { pos: { steel, sleeper, deck, tube, ballast } (x y z),
// nrm (their flat normals), idx (their triangles), piers: [x, z, top, ux, uz, half width, ...] (a deck's piers' places, every ~30 m) }
export function railBuffers(L, m) {
    const phys = physIndex(L, m), at = (x, z) => physAt(L, m, phys, x, z), pcs = railPieces(L, at), ports = m.portals || portalsOf(L.net.runs); if (!pcs.length && !L.net.runs.some((r) => r.kind === 'rail' && r.off) && !ports.length) return null; /* (m.portals: their headwalls' tops from the ground, mesh.js) */
    const G = { steel: [], sleeper: [], deck: [], tube: [], ballast: [] }, piers = [], quad = (A, a, b, cc, d) => { for (const v of [a, b, cc, a, cc, d]) A.push(v[0], v[1], v[2]); };
    for (const pc of pcs) { const P = pc.P, n = P.length / 5, half = GAUGE[pc.cls] / 2;
      // the rails: a head 7 cm wide RAIL_TOP over the bed, its sides down to the sleepers
      for (const sd of [-1, 1]) { const S = railSide(pc, sd * half, at, true), k = S.length / 5, a = (i, w, dy) => [S[i * 5] - S[i * 5 + 4] * w, S[i * 5 + 2] + dy, S[i * 5 + 1] + S[i * 5 + 3] * w];
        for (let i = 0; i + 1 < k; i++) { quad(G.steel, a(i, -0.035, RAIL_TOP), a(i, 0.035, RAIL_TOP), a(i + 1, 0.035, RAIL_TOP), a(i + 1, -0.035, RAIL_TOP)); quad(G.steel, a(i, -0.035, SLEEPER_TOP), a(i, -0.035, RAIL_TOP), a(i + 1, -0.035, RAIL_TOP), a(i + 1, -0.035, SLEEPER_TOP)); quad(G.steel, a(i, 0.035, RAIL_TOP), a(i, 0.035, SLEEPER_TOP), a(i + 1, 0.035, SLEEPER_TOP), a(i + 1, 0.035, RAIL_TOP)); } }
      // the sleepers: every SLEEPER_STEP m along, their ends on the bed
      const sl = SLEEPER_L[pc.cls] / 2, E0 = railSide(pc, -sl, at), E1 = railSide(pc, sl, at); let acc = SLEEPER_STEP / 2;
      for (let i = 0; i + 1 < n; i++) { const l = Math.hypot(P[i * 5 + 5] - P[i * 5], P[i * 5 + 6] - P[i * 5 + 1]); while (acc < l) { const t = acc / l, f = (Q, k) => Q[i * 5 + k] + (Q[i * 5 + 5 + k] - Q[i * 5 + k]) * t, ux = P[i * 5 + 3] * 0.11, uz = P[i * 5 + 4] * 0.11;
          const a = [f(E0, 0), f(E0, 2) + SLEEPER_TOP, f(E0, 1)], b = [f(E1, 0), f(E1, 2) + SLEEPER_TOP, f(E1, 1)]; quad(G.sleeper, [a[0] - ux, a[1], a[2] - uz], [b[0] - ux, b[1], b[2] - uz], [b[0] + ux, b[1], b[2] + uz], [a[0] + ux, a[1], a[2] + uz]); acc += SLEEPER_STEP; } acc -= l; }
      if (!pc.off || pc.off === 'rails') continue; /* (a second track in a shared tube: its rails only, the tube the other's) */
      // on a deck or in a tube: its bed (level across), and under it the deck (top, sides and parapets, underside), or round it the tube
      const hw = pc.hw, at3 = (k, o, dy) => [P[k * 5] - P[k * 5 + 4] * o, P[k * 5 + 2] + dy, P[k * 5 + 1] + P[k * 5 + 3] * o];
      const bw = pc.off === 'tube' ? hw + TUBE_SIDE : hw; /* (in a tube the bed runs out to its walls: no gap down beside the track, #358) */
      for (let i = 0; i + 1 < n; i++) { quad(G.ballast, at3(i, -bw, 0), at3(i, bw, 0), at3(i + 1, bw, 0), at3(i + 1, -bw, 0));
        if (pc.off === 'deck') { const W = hw + DECK_SIDE; quad(G.deck, at3(i, -W, -0.01), at3(i, W, -0.01), at3(i + 1, W, -0.01), at3(i + 1, -W, -0.01)); quad(G.deck, at3(i, W, -DECK_DEPTH), at3(i, -W, -DECK_DEPTH), at3(i + 1, -W, -DECK_DEPTH), at3(i + 1, W, -DECK_DEPTH));
          for (const sd of [-1, 1]) { quad(G.deck, at3(i, W * sd, -DECK_DEPTH), at3(i + 1, W * sd, -DECK_DEPTH), at3(i + 1, W * sd, 0.7), at3(i, W * sd, 0.7)); quad(G.deck, at3(i, (W - 0.3) * sd, 0.7), at3(i + 1, (W - 0.3) * sd, 0.7), at3(i + 1, (W - 0.3) * sd, -0.01), at3(i, (W - 0.3) * sd, -0.01)); quad(G.deck, at3(i, W * sd, 0.7), at3(i + 1, W * sd, 0.7), at3(i + 1, (W - 0.3) * sd, 0.7), at3(i, (W - 0.3) * sd, 0.7)); } }
        else { const W = hw + TUBE_SIDE; for (const sd of [-1, 1]) { quad(G.tube, at3(i, W * sd, -0.3), at3(i + 1, W * sd, -0.3), at3(i + 1, W * sd, TUBE_H * 0.8), at3(i, W * sd, TUBE_H * 0.8)); quad(G.tube, at3(i, W * sd, TUBE_H * 0.8), at3(i + 1, W * sd, TUBE_H * 0.8), at3(i + 1, W * 0.55 * sd, TUBE_H), at3(i, W * 0.55 * sd, TUBE_H)); }
          quad(G.tube, at3(i, -W * 0.55, TUBE_H), at3(i + 1, -W * 0.55, TUBE_H), at3(i + 1, W * 0.55, TUBE_H), at3(i, W * 0.55, TUBE_H)); } }
      // (a deck's piers, every ~30 m where it's 3 m or more over the ground)
      // (the ground under them is today's terrain, the World's: their places here, the piers made on the main thread, runtime.js railsFor)
      if (pc.off === 'deck') for (let i = 15; i < n - 1; i += 15) piers.push(P[i * 5], P[i * 5 + 1], P[i * 5 + 2] - DECK_DEPTH, P[i * 5 + 3], P[i * 5 + 4], hw + DECK_SIDE - 0.4); }
    // a tunnel's portals (a railway's, and a road's in a baked chunk): the headwall round its mouth, centred on the portal
    for (const p of ports) { if (p.x < L.x0 || p.x >= L.x0 + L.size || p.z < L.z0 || p.z >= L.z0 + L.size) continue; const T = PORTAL_T / 2, pt = (u, v, y) => { const [qx, qz] = portalXZ(p, u, v); return [qx, p.y + y, qz]; };
      const box = (v0, v1, y0, y1) => { const Y = typeof y1 === 'function' ? y1 : () => y1, a = Y(v0), b = Y(v1); for (const u of [-T, T]) quad(G.tube, pt(u, v0, y0), pt(u, v1, y0), pt(u, v1, b), pt(u, v0, a)); quad(G.tube, pt(-T, v0, a), pt(-T, v1, b), pt(T, v1, b), pt(T, v0, a)); quad(G.tube, pt(-T, v0, y0), pt(T, v0, y0), pt(T, v0, a), pt(-T, v0, a)); quad(G.tube, pt(-T, v1, y0), pt(T, v1, y0), pt(T, v1, b), pt(-T, v1, b)); }, tp = (v) => portalTopAt(p, v); /* (y1 a function of v: its top sloped, rules.js portalsOf) */
      /* (a road's portal too, in a baked chunk: roads.js leaves it to the layout there, so its headwall's top is the one the surface round it was held to, rules.js portalsOf) */
      box(-p.W, -p.hwT, -PORTAL_FOOT, tp); box(p.hwT, p.W, -PORTAL_FOOT, tp); box(-p.hwT, p.hwT, TUBE_H, tp); box(-p.hwT, p.hwT, -SILL, -0.05);
      if (p.twin) { const vq = portalUV(p, p.twin.x, p.twin.z)[1], sg = Math.sign(vq) || 1, v0 = sg * p.W, v1 = vq - sg * p.twin.W; if ((v1 - v0) * sg > 0.01) box(Math.min(v0, v1), Math.max(v0, v1), -PORTAL_FOOT, p.top); } /* (twin mouths: the gap between their headwalls' ends closed, one wall across the face, #358) */
      /* (its opening the tube's own shape: a shoulder in each top corner, from the wall's top (TUBE_H 0.8) in to the crown's edge (0.55 of the width), #358) */
      for (const sd of [-1, 1]) { const a = [sd * p.hwT, TUBE_H * 0.8], b = [sd * p.hwT, TUBE_H], c = [sd * p.hwT * 0.55, TUBE_H], tri = (u, P0, P1, P2) => { for (const v of [pt(u, ...P0), pt(u, ...P1), pt(u, ...P2), pt(u, ...P0), pt(u, ...P2), pt(u, ...P1)]) G.tube.push(v[0], v[1], v[2]); };
        tri(-T, a, b, c); tri(T, a, b, c); quad(G.tube, pt(-T, ...a), pt(T, ...a), pt(T, ...c), pt(-T, ...c)); quad(G.tube, pt(-T, ...c), pt(T, ...c), pt(T, ...a), pt(-T, ...a)); } } // (its wings PORTAL_FOOT deep, a sill across the mouth: roads.js's)
  const pos = {}, nrm = {}, idx = {};
  for (const [k, A] of Object.entries(G)) { if (!A.length) continue; const P = new Float32Array(A), N = new Float32Array(P.length);
    for (let t = 0; t < P.length; t += 9) { const ax = P[t + 3] - P[t], ay = P[t + 4] - P[t + 1], az = P[t + 5] - P[t + 2], bx = P[t + 6] - P[t], by = P[t + 7] - P[t + 1], bz = P[t + 8] - P[t + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; for (let v = 0; v < 9; v += 3) { N[t + v] = nx; N[t + v + 1] = ny; N[t + v + 2] = nz; } }
    const W = weldSoup(P.length / 3, [[P, 3, 0], [N, 3, 0]]); pos[k] = W.arrays[0]; nrm[k] = W.arrays[1]; idx[k] = W.index; } /* (welded: the corners a flat face's triangles share drawn once, #480) */
  return { pos, nrm, idx, piers };
}

// every buffer in a drawBuffers result (to transfer it from the worker)
export function drawTransfer(d) {
  const out = [d.surf.pos.buffer, d.surf.nrm.buffer, d.surf.ang.buffer, d.surf.idx.buffer]; if (d.water) out.push(d.water.pos.buffer, d.water.dep.buffer, d.water.idx.buffer);
  for (const p of Object.values(d.parts)) if (p) { out.push(p.pos.buffer, p.nrm.buffer, p.idx.buffer); for (const [A] of Object.values(p.attrs)) out.push(A.buffer); }
  if (d.rails) for (const k of Object.keys(d.rails.pos)) out.push(d.rails.pos[k].buffer, d.rails.nrm[k].buffer, d.rails.idx[k].buffer);
  return out;
}
