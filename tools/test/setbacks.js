// Building setbacks (Node tier, #228): no building footprint stands on a road. Every real place's buildings as the
// World built them (RealScenery: each building's footprint, e.fp; New York: every city.bin record through
// CityScenery.footprint, tall and low, the low ones whether or not a tile near the camera has built them yet) against
// every road's clear zone: tarmac + gravel verge (roadgrade.js VERGE), or on a city street tarmac + pavement (roads.js
// roadMesh). Left out: tunnels' tubes and bridge decks up in the air. Measured here with its own geometry (sampled,
// not setback.js's), so it checks the rule, not the code against itself.
//   on a road:  how many footprints reach more than TOL into a clear zone (none), and the deepest
//   boxes:      the collision boxes cars meet (World.wallBoxes) are off the roads too
//   kept:       how many buildings the setbacks left out (a few per cent at most: most are cut back, not dropped)
//   cheap:      the setbacks' own work at load (index + cuts: setback.js WORK, counted, not timed), per building
//   few over:   big buildings a road runs right through are left standing only with a passage under them (setback.js
//               MAJOR, PASSAGE; realCity.js builds it, its boxes below the underside are checked with the others); few
//   past walls: no collision box reaches more than 1 m past every footprint near a street (an invisible wall on the
//               open ground: an L's yard, a U's courtyard, a trapezoid's sliver; setback.js footBoxes gives an
//               irregular building a few boxes that hug its walls), every edge of every box sampled each metre
//               and none more than 2 m (EXEMPT aside: a building no boxes can fit, by id, with why)
//   cover:      the boxes cover the footprints (95% of their area; no building under 90%, EXEMPT aside): no gap a car
//               could drive into a building through (a big one still bare is cut into squares after load, setback.js
//               Refiner: measured once that's done)
//   cheap:      the boxes at load (an irregular building's are worked out when first wanted: how many were, and their
//               work per building), and the most work any one building's took after load (counted, not timed)
//   one bldg:   an irregular building's boxes are one building to destruction.js (hits.building, heights, damage state)
//   topple:     a tall tower's toppling top (destruction.js topple) is its own boxes above the cut, moved with it: a
//               plane hits the piece (pieceHit) and not the air beside it (New York: a few towers, while they fall)
// Standalone (counts before and after, worst spots): node --import ./tools/test/node/setup.mjs tools/test/setbacks.js [place ...]
import { VERGE } from '../../src/roadgrade.js';
import { WorldK } from '../../src/worldK.js';
import { FOOT } from '../../src/setback.js';
import { known, lined, oldCity } from './cityLook.js';
const FS_MAX = FOOT.max;

export const nodeSuite = { files: ['src/setback.js', 'src/cityBuild.js', 'src/layout/setbacks.js', 'src/realBuildings.js', 'src/villageK.js', 'kern/village.h', 'src/realCity.js', 'src/destruction.js', 'src/world.js', 'tools/test/setbacks.js'] };
const PLACES = ['lauterbrunnen', 'canyon', 'islands', 'nyc'];
const TOL = 0.1, PAVE = { main: 4.5, street: 3.5 }, C = 25, OUT_TOL = 2, OUT_1 = 1, NEAR = 12, OUT_MAX = 0.002, COVER = 0.95; // (OUT_TOL, OUT_1: m a collision box may reach past its walls, out on the open ground within NEAR of a street's pavement; setback.js footBoxes keeps an irregular building's boxes within FOOT.out = 1 m of them. COVER: how much of the footprints the boxes cover)

export function cases() { return PLACES.map((loc) => ({ id: loc, loc, world: loc, cost: loc === 'nyc' ? 40 : 8 })); }

// the clear zones: segments { ax, az, bx, bz, r } in a 25 m hash
// On the baked layout with the setbacks overlay (#294, ?layout=1: realCity.js TileLines), the roads drawn inside a baked
// chunk are the layout's, not today's (today's don't draw there), so those are what no building may stand on: each
// street of the chunk files out to its pavement's outer edge (or its verge's), a deck's piece too while it's within
// 5 m of the ground (higher, it passes over), not a tube; today's roads where no chunk is baked. Read here from the
// files themselves (format.js decodeLayout), not through the code under test.
async function layoutZones(w) {
  const L = w.layout; if (!L || !w.towns.city) return null;
  const { readFileSync } = await import('node:fs'), { gunzipSync } = await import('node:zlib'), { decodeLayout } = await import('../../src/layout/format.js'), { vergeW } = await import('../../src/layout/rules.js');
  const out = [], seen = new Set();
  for (const e of L.index.values()) {
    if (!e.file) continue; const b = gunzipSync(readFileSync(new URL('../../' + L.dir + e.file, import.meta.url))), D = decodeLayout(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    for (const r of D.net.runs) {
      if (r.minor || r.kind === 'ped' || r.kind === 'rail' || (r.off && r.off !== 'deck')) continue;
      const P = r.shape, rr = r.hw + (r.pave || vergeW(r));
      for (let i = 0, s = 0; i + 3 < P.length; i += 2) {
        const ax = P[i], az = P[i + 1], bx = P[i + 2], bz = P[i + 3], mx = (ax + bx) / 2, mz = (az + bz) / 2, own = mx >= D.x0 && mz >= D.z0 && mx < D.x0 + D.size && mz < D.z0 + D.size; /* (a file's roads reach past its square (bake.js NET_PAD); the layout draws only its own square's: a neighbour's copy over a chunk left with today's roads isn't a road there, NYC -10,13 #358) */
        if (!own) { if (r.off === 'deck') { let s1 = s + 1; while (s1 < r.h.length - 1 && !(r.pts[s1 * 2] === bx && r.pts[s1 * 2 + 1] === bz)) s1++; s = s1; } continue; }
        if (r.off === 'deck') { let s1 = s + 1; while (s1 < r.h.length - 1 && !(r.pts[s1 * 2] === bx && r.pts[s1 * 2 + 1] === bz)) s1++; let y = 0; for (let q = s; q <= s1; q++) y += r.h[q]; y /= s1 - s + 1; s = s1; if (y - w.rawHeight((ax + bx) / 2, (az + bz) / 2) > 5) continue; }
        const k = [ax, az, bx, bz].map((v) => Math.round(v * 100)).join(','); if (seen.has(k)) continue; seen.add(k);
        out.push({ ax, az, bx, bz, r: rr, kind: r.kind });
      }
    }
  }
  return { list: out, baked: (x, z) => L.index.has(Math.floor(x / L.size) + ',' + Math.floor(z / L.size)) };
}
async function zones(w) {
  const city = !!w.loc.city, cells = new Map(), list = [], LZ = await layoutZones(w);
  const add = (s) => { list.push(s); for (let ci = Math.floor((Math.min(s.ax, s.bx) - s.r) / C); ci <= Math.floor((Math.max(s.ax, s.bx) + s.r) / C); ci++)
    for (let cj = Math.floor((Math.min(s.az, s.bz) - s.r) / C); cj <= Math.floor((Math.max(s.az, s.bz) + s.r) / C); cj++) { const k = ci + ',' + cj; let c = cells.get(k); if (!c) cells.set(k, (c = [])); c.push(s); } };
  for (const rd of w.net.roads) {
    if (rd.kind === 'rail' || rd.minor) continue; // (buildings don't move for the ways off the street network: setback.js)
    const P = rd.pts, n = P.length, r = rd.width / 2 + (city && rd.kind !== 'highway' && !rd.baked ? PAVE[rd.kind] ?? PAVE.street : VERGE);
    for (let i = 0; i < (rd.closed ? n : n - 1); i++) {
      const j = (i + 1) % n, a = P[i], b = P[j];
      if (rd.tube?.[i] && rd.tube?.[j]) continue;
      if (rd.bridge?.[i] && rd.bridge?.[j] && (a.y + b.y) / 2 - w.rawHeight((a.x + b.x) / 2, (a.z + b.z) / 2) > 5) continue;
      if (LZ?.baked((a.x + b.x) / 2, (a.z + b.z) / 2)) continue; // (a baked chunk's: the layout's own, below)
      add({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r, kind: rd.kind });
    }
  }
  if (LZ) for (const s of LZ.list) add(s);
  return { cells, n: list.length, layout: !!LZ };
}
const inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const ptSeg = (px, pz, s) => { const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1e-9; let t = ((px - s.ax) * dx + (pz - s.az) * dz) / L2; t = Math.max(0, Math.min(1, t)); return Math.hypot(s.ax + dx * t - px, s.az + dz * t - pz); };
// how deep a footprint reaches into the clear zones (m; 0: clear): its walls sampled every 0.4 m, the centre lines every
// 0.5 m (a road through it: as deep as its clear half width and more)
function depth(Z, P) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const segs = new Set();
  for (let ci = Math.floor(x0 / C); ci <= Math.floor(x1 / C); ci++) for (let cj = Math.floor(z0 / C); cj <= Math.floor(z1 / C); cj++) for (const s of Z.cells.get(ci + ',' + cj) || []) segs.add(s);
  let worst = 0, at = null;
  for (const s of segs) {
    if (Math.min(s.ax, s.bx) - s.r > x1 || Math.max(s.ax, s.bx) + s.r < x0 || Math.min(s.az, s.bz) - s.r > z1 || Math.max(s.az, s.bz) + s.r < z0) continue;
    let d = Infinity;
    for (let k = 0; k < P.length && d > 0; k++) {
      const a = P[k], b = P[(k + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.ceil(L / 0.4));
      for (let i = 0; i <= m; i++) d = Math.min(d, ptSeg(a[0] + (b[0] - a[0]) * i / m, a[1] + (b[1] - a[1]) * i / m, s));
    }
    const L = Math.hypot(s.bx - s.ax, s.bz - s.az), m = Math.max(1, Math.ceil(L / 0.5));
    for (let i = 0; i <= m && d > 0; i++) if (inPoly(P, s.ax + (s.bx - s.ax) * i / m, s.az + (s.bz - s.az) * i / m)) d = 0;
    if (s.r - d > worst) { worst = s.r - d; at = s; }
  }
  return { worst, at };
}

// the place's footprints: [{ P, x, z }] as built ('after'), or as mapped ('before', what the World starts from)
export async function footprints(w, which) {
  const out = [], T = w.towns;
  if (T.city) {
    const { readRec } = await import('../../src/cityBuild.js'), city = await oldCity(w), H = city.city.hdr, U = city.city.U, S = city.city.S, R = {}, minA = w.qName === 'low' ? 60 : w.qName === 'medium' ? 25 : 0;
    const a2 = (P) => { let a = 0; for (let k = 0; k < P.length; k++) { const p = P[k], c = P[(k + 1) % P.length]; a += p[0] * c[1] - c[0] * p[1]; } return Math.abs(a / 2); };
    for (const t of city.tiles.values()) {
      const [cx, cz] = city.tileCentre(t.i, t.j); let o = t.off;
      for (let r = 0; r < t.nTall + t.nLow; r++) {
        readRec(U, S, o, city.q, cx, cz, R); o = R.next;
        const tall = r < t.nTall; if (city.skipped(R)) continue;
        if (!tall && minA && a2(R.P) < minA) break; // (what the tiles build at this quality: sorted by area)
        if (which === 'before') { if (R.P.length >= 3 && a2(R.P) >= 6) out.push({ P: R.P }); continue; }
        const F = city.footprintAsBuilt ? city.footprintAsBuilt(R, tall, t, t.ord0 + r) : city.footprint(R, tall); if (F && a2(F.P) >= 6) out.push({ P: F.P, holes: F.holes, through: F.through, dk: 'c' + R.o, tall });
      }
    }
    return out;
  }
  if (which === 'before') { // RealScenery.buildBuildings's own skips (the airport, the smallest at this quality), without the setbacks
    const minA = w.qName === 'low' ? 60 : w.qName === 'medium' ? 25 : 0;
    for (const b of w.real.osm.buildings) {
      const f = b[6], P = []; for (let k = 0; k < f.length; k += 2) P.push([f[k], f[k + 1]]); if (P.length < 3) continue;
      let a = 0, cx = 0, cz = 0; for (let k = 0; k < P.length; k++) { const p = P[k], c = P[(k + 1) % P.length]; a += p[0] * c[1] - c[0] * p[1]; cx += p[0] / P.length; cz += p[1] / P.length; }
      if (Math.abs(a / 2) < minA || (Math.abs(cx - 100) < 480 && Math.abs(cz) < 1250)) continue;
      out.push({ P });
    }
    return out;
  }
  for (const arr of T.grid.values()) for (const e of arr) if (e.fp) out.push({ P: e.fp, holes: [], through: e.through, dk: e.dk });
  return out;
}

export async function measure(w, which = 'after') {
  if (which === 'after') { // (every building's boxes, and the big ones still bare cut into squares a piece at a time after (setback.js Refiner): as they are once a car has come near, a few seconds on)
    const T = w.towns.city || w.towns; if (w.towns.city) await lined(T); for (const a of T.grid.values()) for (const e of a) void e.parts; T.refiner?.flush(); /* (lines: the baked layout's building lines each tile's are set back from, realCity.js TileLines, in as they are once the chunks round a car have come) */
  }
  const Z = await zones(w), F = await footprints(w, which), on = [], under = [];
  for (const f of F) {
    const d = depth(Z, f.P); if (d.worst <= TOL) continue;
    let x = 0, z = 0; for (const p of f.P) { x += p[0] / f.P.length; z += p[1] / f.P.length; }
    const o = { x: Math.round(x), z: Math.round(z), d: d.worst, kind: d.at.kind, r: d.at.r, dk: f.dk };
    // a big building the World left standing over a road through it (setback.js: a passage under it): only if the
    // road's centre line really runs inside it
    if (f.through && d.worst >= d.at.r - 1e-6) under.push(o); else on.push(o);
  }
  on.sort((a, b) => b.d - a.d);
  // the collision boxes the cars meet (World.wallBoxes reads these: destruction.js box), as built: none on a road either
  const boxes = [], T = w.towns, grids = which === 'after' ? [T.city ? T.city.grid : T.grid] : [];
  const seen = new Set();
  for (const g of grids) for (const arr of g.values()) for (const e of arr) {
    if (seen.has(e) || !e.solid) continue; seen.add(e);
    if (e.through) continue; // (a big building over a road through it: counted above; its passage's boxes either side are not through)
    for (const b of e.parts || [w.destruct.box(e)]) { // (an irregular building: each of its own boxes, setback.js footBoxes)
      const C4 = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, c]) => [b.x + b.ux * b.hl * a - b.uz * b.hw * c, b.z + b.uz * b.hl * a + b.ux * b.hw * c]);
      const d = depth(Z, C4); if (d.worst > TOL) boxes.push({ x: Math.round(b.x), z: Math.round(b.z), d: d.worst, kind: d.at.kind });
    }
  }
  const nBoxes = [...seen].reduce((n, e) => n + (e.parts?.length || 1), 0);
  boxes.sort((a, b) => b.d - a.d);
  // ... and none reaching out past its building's walls onto the open ground (an invisible wall: a box over a
  // trapezoid's sliver or an L's yard; setback.js footBoxes gives an irregular building a few boxes that hug its
  // walls): every edge of every box sampled every metre, how far from every footprint (the footprints as built, in a
  // 25 m hash); counted near a street (within NEAR of its pavement: the open ground where cars go) and anywhere
  const FH = new Map(), out = [], out1 = [], outAny = [], cover = { inside: 0, covered: 0, low: [], bld: 0, multi: 0, boxes: 0, max: 0 };
  if (which === 'after') {
    for (const f of F) { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const p of f.P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
      for (let ci = Math.floor(x0 / C); ci <= Math.floor(x1 / C); ci++) for (let cj = Math.floor(z0 / C); cj <= Math.floor(z1 / C); cj++) { const k = ci + ',' + cj; let c = FH.get(k); if (!c) FH.set(k, (c = [])); c.push(f.P); } }
    const off = (x, z) => { // metres from the nearest footprint (0 inside one), up to 2 cells away
      let m = Infinity; const ci = Math.floor(x / C), cj = Math.floor(z / C), done = new Set();
      for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) for (const P of FH.get(a + ',' + b) || []) {
        if (done.has(P)) continue; done.add(P); if (inPoly(P, x, z)) return 0;
        for (let i = 0, j = P.length - 1; i < P.length; j = i++) m = Math.min(m, ptSeg(x, z, { ax: P[j][0], az: P[j][1], bx: P[i][0], bz: P[i][1] }));
      }
      return m;
    };
    const street = (x, z) => { const ci = Math.floor(x / C), cj = Math.floor(z / C); for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) for (const sg of Z.cells.get(a + ',' + b) || []) if (ptSeg(x, z, sg) - sg.r < NEAR) return true; return false; }; // (near a street: the open ground beside it, where cars go; not a courtyard or a notch deep in a block)
    for (const e of seen) {
      if (e.through || !e.dk) continue; // (buildings only: not masts, not a passage's boxes beside its road)
      const B = e.parts || [w.destruct.box(e)];
      for (const b of B) {
        let worst = 0, wAny = 0;
        for (const [a0, c0, a1, c1] of [[1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1], [1, -1, 1, 1]]) {
          const L = Math.hypot((a1 - a0) * b.hl, (c1 - c0) * b.hw), n = Math.max(1, Math.ceil(L));
          for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * i / n, c = c0 + (c1 - c0) * i / n, x = b.x + b.ux * b.hl * a - b.uz * b.hw * c, z = b.z + b.uz * b.hl * a + b.ux * b.hw * c, d = off(x, z); if (d === Infinity) continue; if (d > wAny) wAny = d; if (d > worst && street(x, z)) worst = d; }
        }
        const o = { x: Math.round(b.x), z: Math.round(b.z), d: worst, dk: e.dk };
        if (worst > OUT_TOL) out.push(o); if (worst > OUT_1) out1.push(o); if (wAny > OUT_1) outAny.push({ ...o, d: wAny });
      }
    }
    out.sort((a, b) => b.d - a.d); out1.sort((a, b) => b.d - a.d); outAny.sort((a, b) => b.d - a.d);
    // how much of each footprint its boxes cover (a point every 0.7 m inside its walls): no gap a car could get into
    const byKey = new Map(); for (const e of seen) if (e.dk && !e.through) byKey.set(e.dk, e);
    for (const f of F) {
      const e = byKey.get(f.dk); if (!e || f.through) continue;
      const B = e.parts || [w.destruct.box(e)], inB = (x, z) => B.some((b) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.ux + dz * b.uz) < b.hl + 1e-3 && Math.abs(-dx * b.uz + dz * b.ux) < b.hw + 1e-3; }); // (1 mm: a row of points can lie along a box's side)
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const p of f.P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
      let n = 0, k = 0;
      for (let x = x0 + 0.35; x < x1; x += 0.7) for (let z = z0 + 0.35; z < z1; z += 0.7) if (inPoly(f.P, x, z) && !(f.holes || []).some((h) => inPoly(h, x, z))) { n++; if (inB(x, z)) k++; }
      if (!n) continue;
      cover.inside += n; cover.covered += k; cover.bld++; cover.boxes += B.length; cover.max = Math.max(cover.max, B.length); if (B.length > 1) cover.multi++;
      if (k < 0.9 * n && n * 0.49 >= 40) { let cx = 0, cz = 0; for (const p of f.P) { cx += p[0] / f.P.length; cz += p[1] / f.P.length; } cover.low.push({ x: Math.round(cx), z: Math.round(cz), c: k / n, dk: f.dk, nb: B.length, nv: f.P.length, A: Math.round(n * 0.49), P: f.P, holes: f.holes }); }
    }
    cover.low.sort((a, b) => a.c - b.c);
  }
  const hist = [0.5, 1, 2, 4, Infinity].map((lim, i, L) => [i ? L[i - 1] : TOL, lim, on.filter((o) => o.d > (i ? L[i - 1] : TOL) && o.d <= lim).length]);
  return { n: F.length, on, under, hist, segs: Z.n, zl: Z.layout, boxes, nBoxes, out, out1, outAny, cover, F };
}

export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs');
  const W = await worldAt(c.loc), w = W.world, TC = w.towns.city ? known(w.towns.city) : w.towns, sb = TC.setbacks, ms = sb.ms; // (at load: before measure builds New York's low footprints too)
  const fs = TC.footStats, load = fs.load, LW = (w.towns.city || w.towns).loadWork; // (before measure asks every building for its boxes; LW: setback.js WORK counted at load)
  const m = await measure(w, 'after'), RF = (w.towns.city || w.towns).refiner, T0 = w.towns, d = perBuilding(w), tp = c.loc === 'nyc' ? await topples(w, m.F) : null;
  const ex0 = EXEMPT[c.loc] || {}, on2 = m.on.filter((o) => !ex0[o.dk]), worst = on2.slice(0, 3).map((o) => `(${o.x}, ${o.z}) ${o.d.toFixed(2)} m into a ${o.kind}`).join('; ');
  const kept = m.n / Math.max(1, m.n + sb.dropped), ex = EXEMPT[c.loc] || {}, low = m.cover.low.filter((o) => !ex[o.dk]), out2 = m.out.filter((o) => !ex[o.dk]);
  return [
    { name: `${c.loc}: no building footprint on a road`, ok: !on2.length, why: (on2.length ? `${on2.length} of ${m.n} footprints reach in, worst ${worst}` : `${m.n} footprints clear of ${m.segs} road segments${m.zl ? " (the baked layout's in its chunks)" : ''} (${sb.cut} cut back, ${sb.dropped} left out; ${m.under.length} big ones over a road through them)`) + (m.on.length > on2.length ? `; ${m.on.length - on2.length} exempt (EXEMPT)` : '') },
    { name: `${c.loc}: no collision box on a road`, ok: !m.boxes.length, why: m.boxes.length ? `${m.boxes.length} of ${m.nBoxes} boxes reach in, worst ${m.boxes.slice(0, 3).map((o) => `(${o.x}, ${o.z}) ${o.d.toFixed(2)} m into a ${o.kind}`).join('; ')}` : `${m.nBoxes} boxes (World.wallBoxes${c.loc === 'nyc' ? ': the tall buildings built at load' : ''})` },
    { name: `${c.loc}: no collision box reaches more than ${OUT_1} m past its walls`, ok: m.out1.length <= m.nBoxes * OUT_MAX, why: `${m.out1.length} of ${m.nBoxes} boxes reach more than ${OUT_1} m past every footprint within ${NEAR} m of a street (${m.out.length} more than ${OUT_TOL} m; ${m.outAny.length} more than ${OUT_1} m anywhere, courtyards and notches too). At most ${OUT_MAX * 100}%: an invisible wall on the open ground beside it. 1,344 of 37,585 reached more than 2 m in New York before irregular buildings got boxes of their own (setback.js footBoxes)${m.out1.length ? `; worst ${m.out1.slice(0, 3).map((o) => `(${o.x}, ${o.z}) ${o.d.toFixed(1)} m`).join('; ')}` : ''}` },
    { name: `${c.loc}: no collision box reaches more than ${OUT_TOL} m past its walls`, ok: !out2.length, why: `${out2.length} of ${m.nBoxes} boxes reach more than ${OUT_TOL} m past every footprint within ${NEAR} m of a street (none: 20 did in New York, 10 in Lauterbrunnen, 1 on Bora Bora before setback.js irregular sampled every corner and looked between its points)${out2.length ? `; worst ${out2.slice(0, 3).map((o) => `(${o.x}, ${o.z}) ${o.d.toFixed(1)} m`).join('; ')}` : ''}${m.out.length > out2.length ? `; ${m.out.length - out2.length} exempt (EXEMPT)` : ''}` },
    { name: `${c.loc}: the boxes cover the buildings`, ok: m.cover.covered >= COVER * m.cover.inside && !low.length, why: `${(100 * m.cover.covered / Math.max(1, m.cover.inside)).toFixed(1)}% of ${m.cover.bld} footprints' area inside a box (at least ${COVER * 100}%), ${low.length} buildings of 40 m2 and more under 90% (none: 25 in New York, 8 in Lauterbrunnen, 1 on Bora Bora before)${low.length ? `, worst ${low.slice(0, 3).map((o) => `${o.dk} (${o.x}, ${o.z}) ${(100 * o.c).toFixed(0)}%`).join('; ')}` : ''}${m.cover.low.length > low.length ? `; ${m.cover.low.length - low.length} exempt (EXEMPT)` : ''}; ${m.cover.multi} irregular ones with boxes of their own, ${(m.cover.boxes / Math.max(1, m.cover.bld)).toFixed(2)} boxes a building, at most ${m.cover.max}` },
    { name: `${c.loc}: few big buildings left over a road`, ok: m.under.length <= Math.max(3, m.n * 0.0005), why: `${m.under.length} (a passage under them, or a mapping clash: ${m.under.slice(0, 4).map((o) => `(${o.x}, ${o.z})`).join(' ')})` },
    { name: `${c.loc}: setbacks keep most buildings`, ok: kept > 0.97, why: `${sb.dropped} left out, ${m.n} kept (${(100 * kept).toFixed(1)}%)` },
    { name: `${c.loc}: setbacks are cheap at load`, ok: !!LW && sbWork(LW) <= CAP[c.loc].sb * LW.n, why: `${LW ? `${sbWork(LW)} units of work for ${LW.n} buildings, ${(sbWork(LW) / Math.max(1, LW.n)).toFixed(0)} a building (at most ${CAP[c.loc].sb}): ${LW.index} road points indexed and index entries visited, ${LW.tests} footprint walls tested against a road` : 'no load work counted'} (Node, Low: the road index, the footprints and boxes built at load; New York's low ones are set back a tile at a time as they stream in). ${ms.toFixed(0)} ms, ${(100 * ms / W.ms).toFixed(1)}% of the World's ${W.ms} ms build: info only` },
    { name: `${c.loc}: collision boxes cheap`, ok: !!LW && LW.irr <= CAP[c.loc].eager && bxWork(LW) <= CAP[c.loc].load * LW.n && bxWork(fs.lazyWork) <= LAZY_MAX, why: `${LW ? `at load ${LW.irr} irregular buildings boxed (at most ${CAP[c.loc].eager}: the big ones, FOOT.eager, in the other places; New York's the sides of a passage; the rest are worked out when first wanted, setback.js lazyParts), ${bxWork(LW)} units of box work for ${LW.n} buildings (${(bxWork(LW) / Math.max(1, LW.n)).toFixed(1)} a building, at most ${CAP[c.loc].load}: ${LW.cells} grid cells, ${LW.verts} walls visited)` : 'no load work counted'}; then the most any one took: ${bxWork(fs.lazyWork)} (at most ${LAZY_MAX}: ${fs.lazyWork?.cells ?? 0} cells, ${fs.lazyWork?.verts ?? 0} walls visited, a footprint of ${fs.lazyWork?.walls ?? 0} walls into ${fs.lazyWork?.boxes ?? 0} boxes, of at most FOOT.max ${FS_MAX}, ${FOOT.fine?.max ?? FS_MAX} in the fine pass; ${fs.max} the most any had). Info: at load ${load.toFixed(0)} ms (${(100 * load / W.ms).toFixed(1)}% of the build), then ${(fs.ms / Math.max(1, fs.irr)).toFixed(2)} ms a building, the slowest ${slowest(fs).toFixed(1)} ms${RF?.done ? `; the big ones still bare cut into squares after (setback.js Refiner): ${RF.done} buildings, ${RF.pieces} pieces, ${RF.ms.toFixed(0)} ms in all, the slowest piece ${RF.slowest.toFixed(1)} ms` : ''}` },
    { name: `${c.loc}: an irregular building is still one building`, ok: d.n > 0 && !d.bad.length, why: `${d.n} buildings of ${d.boxes} boxes: each box hit is that building, knocked down to 2 m every one of its boxes is 2 m tall, one damage state each${d.bad.length ? '; ' + d.bad.slice(0, 3).join('; ') : ''}` },
    ...(c.loc === 'nyc' ? [(({ used, miss, left } = TC.ovStats || {}) => ({ name: `${c.loc}: the baked setbacks' tapes replay exactly (layout/setbacks.js TAPE_V)`, ok: used > 0 && !miss && !left, why: `${used} tapes replayed, ${miss} answers asked that the tape hadn't got, ${left} tapes with answers left over${miss || left ? ": what cityBuild.js building() taps changed since the bake: bump TAPE_V in layout/setbacks.js and re-bake (tools/bake/all.mjs nyc)" : ''}` }))()] : []),
    ...(tp ? [{ name: `${c.loc}: a toppling top collides as its own shape`, ok: tp.n >= 2 && tp.inside >= 0.9 && tp.off <= 0.01, why: `${tp.n} tall towers' tops knocked off (${tp.boxes} boxes in all), sampled ${tp.frames} times while they fall: ${(100 * tp.inside).toFixed(1)}% of points inside the footprints above the cut hit the piece (at least 90%; planes hit nothing of a falling top before), ${(100 * tp.off).toFixed(1)}% of points more than 2 m off its walls do (at most 1%; ${(100 * 0.417).toFixed(0)}% did inside the one box round the whole building it was before)` }] : []),
  ];
}

// Buildings the checks above leave out, by damage key, each with why (a footprint no boxes can fit: say so here, don't
// loosen the limits). The footprint and box checks honour it.
const EXEMPT = { nyc: {
  // on the baked layout (#294): a low deck (an elevated drive, beside the street under it) ends half a metre inside its west
  // wall, so setBack leaves it whole as a building over a road through it (a passage); whole, its wall stands 3.8 m over
  // the pavement of the street beside the deck, which a building left whole isn't set back from (setback.js setBack: through)
  c263982: 'a low deck ends inside it: left whole as a passage building, 3.8 m over the next street\'s pavement (layout)',
  c2641559: 'through building, a tunnel\'s open approach clips its corner 6.0 m (#368)',
  c2652126: 'through building, a tunnel\'s open approach clips its corner 4.6 m (#368)',
}, lauterbrunnen: {}, canyon: { r68: 'its boxes cover under 90% of it: new by the airport since the fence moved in (#368)' }, islands: {} };

// The work caps (setback.js WORK, counted: a time would depend on the machine). Per place: sb, the setbacks' work at
// load per building (index + tests); eager, irregular buildings boxed at load; load, the boxes' work at load per
// building (cells + verts). LAZY_MAX: the most box work any one building worked out after load may take (cells + verts).
// Counted when these caps were set (2026-11): sb islands 25, canyon 76, lauterbrunnen 30, nyc 113 (caps ~2.5x: the old
// time share had 3-9x room); eager 0, 0, 2, 249 (New York's: ~1.5x, as the old 8% share had over its 5.5%; 73 since its
// big ones are worked out when first wanted too, 2026-11-27: the sides of its passages, cap ~1.5x); load 56,
// 45, 38, 255 (~1.6-2x); the most one building took after load: nyc 258k (268 walls into 12 boxes), islands 95k,
// lauterbrunnen 167k, canyon 68k (~2.3x over the worst).
// LAZY_MAX raised from 600k when the under-covered footprints got a second, finer pass (setback.js FOOT.fine): its
// checks walk the walls more (every face at up to 16 points, every edge at up to 24); the worst counted 1.94M (nyc, 268
// walls into 28 boxes; 8.6 ms, below the 12 ms the slowest took before), 1.67M lauterbrunnen (~2.3x over the worst).
const CAP = { islands: { sb: 65, eager: 5, load: 120 }, canyon: { sb: 190, eager: 5, load: 100 }, lauterbrunnen: { sb: 75, eager: 10, load: 80 }, nyc: { sb: 280, eager: 110, load: 400 } }, LAZY_MAX = 4500000;
const sbWork = (w) => (w ? w.index + w.tests : 0), bxWork = (w) => (w ? w.cells + w.verts : 0);
// (info only) the slowest building's boxes worked out after load, timed again 3 times, the best taken
function slowest(fs) {
  if (fs._slow != null) return fs._slow;
  if (!fs.lazyRedo) return (fs._slow = fs.lazy);
  let best = Infinity; for (let k = 0; k < 3; k++) { const t0 = performance.now(); fs.lazyRedo(); best = Math.min(best, performance.now() - t0); }
  return (fs._slow = best);
}

// A tall tower's top knocked off (destruction.js topCollapse 'topple'): its true shape is the footprints above the cut
// (its own and the parts stacked on it), moved with the piece; points inside them, and points more than 2 m off their
// walls, sampled at the start and every 1/3 s of its fall, against what a plane meets (destruction.js pieceHit)
async function topples(w, F) {
  const THREE = await import('three'), D = w.destruct, T = w.towns.city, byDk = new Map(F.map((f) => [f.dk, f]));
  const { Effects } = await import('../../src/effects.js'), fx = new Effects({ world: w }); D.reset(); D.fx = fx;
  const inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const dPoly = (P, x, z) => { let d = 1e9; for (let k = 0, m = P.length - 1; k < P.length; m = k++) d = Math.min(d, ptSeg(x, z, { ax: P[m][0], az: P[m][1], bx: P[k][0], bz: P[k][1] })); return d; };
  const ents = new Map(), pick = []; for (const a of T.grid.values()) for (const e of a) if (e.dk && !e.through) ents.set(e.dk, e);
  for (const e of [...ents.values()].filter((e) => e[3] > 90 && byDk.has(e.dk) && e.parts?.length >= 3).sort((a, b) => b.parts.length - a.parts.length || b[3] - a[3])) { if (pick.length >= 4) break; if (pick.every((q) => Math.hypot(q[0] - e[0], q[2] - e[2]) > 400)) pick.push(e); }
  let inN = 0, inH = 0, offN = 0, offH = 0, frames = 0, boxes = 0, n = 0; const v = new THREE.Vector3();
  for (const e of pick) {
    const B = D.get(e), q = e.parts.reduce((m, p) => (p.hl * p.hw > m.hl * m.hw ? p : m)), dir = new THREE.Vector3(1, 0, 0);
    const k0 = D.tops; D.behead(B, new THREE.Vector3(q.x, e[1] + e[3] * 0.75, q.z), dir);
    const P = D.falling()[k0], cut = D.state(B).cut; if (!P) continue; n++; boxes += P.boxes.length;
    const shape = []; for (const m of P.met) { const f = byDk.get(m.dk), C = D.state(m); if (f && C.y1 > cut) shape.push({ P: f.P, holes: f.holes || [], y0: Math.max(cut, C.y0), y1: C.y1 }); }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, ya = 1e9, yb = -1e9; for (const s of shape) { for (const p of s.P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } ya = Math.min(ya, s.y0); yb = Math.max(yb, s.y1); }
    const M0i = new THREE.Matrix4().fromArray(P.m).invert(), M = new THREE.Matrix4(), IN = [], OFF = [], st = Math.max(1.5, Math.sqrt((x1 - x0) * (z1 - z0) / 900));
    for (let x = x0 - 6; x < x1 + 6; x += st) for (let z = z0 - 6; z < z1 + 6; z += st) for (let k = 0; k < 4; k++) {
      const y = ya + (yb - ya) * (k + 0.5) / 4, l = new THREE.Vector3(x, y, z).applyMatrix4(M0i);
      if (shape.some((s) => y > s.y0 && y < s.y1 && inPoly(s.P, x, z) && !s.holes.some((h) => inPoly(h, x, z)))) IN.push(l);
      else if (shape.every((s) => !inPoly(s.P, x, z) && dPoly(s.P, x, z) > 2)) OFF.push(l);
    }
    for (let t = 0, fr = 0, Q; (Q = D.falling().find((x) => x.id === P.id)) && t < 15; t += 1 / 60, fr++) { M.fromArray(Q.m);
      if (fr % 20 === 0) { frames++; for (const l of IN) { inN++; if (D.pieceHit(v.copy(l).applyMatrix4(M))) inH++; } for (const l of OFF) { offN++; if (D.pieceHit(v.copy(l).applyMatrix4(M))) offH++; } }
      D.update(1 / 60, fx, { x: 0, y: 0, z: 0 }, null);
    }
  }
  D.reset(); fx.dispose();
  return { n, boxes, frames, inside: inH / Math.max(1, inN), off: offH / Math.max(1, offN) };
}

// An irregular building's boxes are one building to destruction.js: a point in any of them hits its entry
// (hits.building), cutting the building down cuts every box (World.wallBoxes heights), and it gets one damage state
function perBuilding(w) {
  const D = w.destruct, T = w.towns, seen = new Set(), list = [], bad = []; let boxes = 0;
  for (const a of (T.city ? T.city.grid : T.grid).values()) for (const e of a) if (e.dk && !seen.has(e) && list.length < 25) { seen.add(e); if (!e.through && e.parts?.length >= 2 && e[3] > 6) list.push(e); }
  for (const e of list) {
    const n0 = D.states.size, mid = e[1] + e[3] / 2, at = (q) => `(${Math.round(q.x)}, ${Math.round(q.z)})`;
    for (const q of e.parts) { const h = WorldK.of(w).hits.building({ x: q.x, y: mid, z: q.z }); if (!h) bad.push(`${at(q)}: no hit`); else if (h !== e && h.dk === e.dk) bad.push(`${at(q)}: another entry of the same building`); }
    const B = D.get(e); const y0 = D.state(B).y0; D.cut(B, y0 + 2);
    for (const q of e.parts) { boxes++; const got = w.wallBoxes(q.x, q.z, 0.5).filter((b) => b.e === e); if (!got.length && e[3] > 0.3) bad.push(`${at(q)}: not a wall box`); for (const b of got) if (Math.abs(b.y1 - (y0 + 2)) > 0.05) bad.push(`${at(q)}: ${b.y1.toFixed(1)} m tall, not ${(y0 + 2).toFixed(1)}`); }
    if (D.states.size !== n0 + 1) bad.push(`${at(e.parts[0])}: ${D.states.size - n0} damage states`);
  }
  D.reset();
  return { n: list.length, boxes, bad };
}

// standalone: the counts before and after
if (import.meta.url === `file://${process.argv[1]}`) {
  const { worldAt } = await import('./node/world.mjs');
  for (const loc of process.argv.slice(2).length ? process.argv.slice(2) : PLACES) {
    const { world: w, ms } = await worldAt(loc), T = w.towns.city || w.towns, sb = { ...(w.towns.city ? known(T) : T).setbacks };
    const b = await measure(w, 'before'), a = await measure(w, 'after');
    const fmt = (m) => `${m.on.length} of ${m.n} on a road (+${m.under.length} big ones over a road through them) [${m.hist.map(([lo, hi, k]) => `${lo}-${hi === Infinity ? '' : hi} m: ${k}`).join(', ')}]; worst ${m.on.slice(0, 5).map((o) => `(${o.x}, ${o.z}) ${o.d.toFixed(1)} m ${o.kind}`).join('; ')}`;
    const boxes = `boxes on a road: ${a.boxes.length} of ${a.nBoxes}${a.boxes.length ? ', worst ' + a.boxes.slice(0, 5).map((o) => `(${o.x}, ${o.z}) ${o.d.toFixed(1)} m ${o.kind}`).join('; ') : ''}`;
    console.log(`${loc}: World built in ${ms} ms; setbacks ${sb.ms.toFixed(0)} ms, ${sb.cut} cut back, ${sb.dropped} left out, ${sb.through} left whole over a road (at load: New York's tall ones)\n  before: ${fmt(b)}\n  after:  ${fmt(a)}\n  ${boxes}`);
  }
  process.exit(0);
}
