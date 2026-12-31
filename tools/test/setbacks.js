// Buildings and their boxes (Node tier, #228). Every real place's buildings as the World has them (the towns' homes: each one's footprint, e.fp; New York: every city.bin record through the footprint the
// game's builder works out, tall and low, every tile brought in), and the boxes that are solid of them. That they stand back from the streets was worked out with their squares; here, with its own geometry:
//   on a road:  no footprint and no collision box lies on a lane's middle
//   few over:   big buildings a road runs right through are left standing only with a passage under them (kern/cityBuild.h; its boxes below the underside are checked with the others); few
//   past walls: no collision box reaches more than 1 m past every footprint near a street (an invisible wall on the
//               open ground: an L's yard, a U's courtyard, a trapezoid's sliver; kern/finer.h gives an
//               irregular building a few boxes that hug its walls), every edge of every box sampled each metre
//               and none more than 2 m (EXEMPT aside: a building no boxes can fit, by id, with why)
//   cover:      the boxes cover the footprints (95% of their area; no building under 90%, EXEMPT aside): no gap a car
//               could drive into a building through (a big one still bare is cut into squares after load, kern/finer.h:
//               measured once that's done)
//   cheap:      the most work any one building's boxes took after load (counted, not timed)
//   one bldg:   an irregular building's boxes are one building to destruction.js (hits.building, heights, damage state)
//   topple:     a tall tower's toppling top (destruction.js topple) is its own boxes above the cut, moved with it: a
//               plane hits the piece (pieceHit) and not the air beside it (New York: a few towers, while they fall)
import { WorldK } from '../../src/worldK.js';
import { finerSay } from '../../src/solidsK.js';
import { brought, feet, newCity } from './cityLook.js';
import { stepping } from '../../src/stepClock.js';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { read } from './fixtures/ways.js';

export const nodeSuite = { files: ['src/cityBuild.js', 'src/realBuildings.js', 'src/villageK.js', 'kern/village.h', 'src/realCity.js', 'src/destruction.js', 'src/world.js', 'kern/city.cpp', 'kern/cityBuild.h', 'kern/finer.h', 'vendor/kern/build.js', 'tools/test/cityLook.js', 'tools/test/citystream.js', 'tools/test/tapecore.js', 'tools/test/setbacks.js'] };
const PLACES = ['lauterbrunnen', 'canyon', 'islands', 'nyc'];
const TOL = 0.1, C = 25, OUT_TOL = 2, OUT_1 = 1, NEAR = 12, OUT_MAX = 0.002, COVER = 0.95; // (OUT_TOL, OUT_1: m a collision box may reach past its walls, out on the open ground within NEAR of a street's pavement; kern/finer.h keeps an irregular building's boxes within 1 m of them. COVER: how much of the footprints the boxes cover)

export function cases() { return PLACES.map((loc) => ({ id: loc, loc, world: loc, cost: loc === 'nyc' ? 40 : 8 })); }

// the lanes' middles, a point every 4 m at most (their squares' files, read by another reader: fixtures/ways.js), each as wide as its lane, in a 25 m hash. Left out: tunnels, and decks up in the air (over 3 m off the land)
function zones(w) {
  const cells = new Map(), S = w.squares, dirs = [new URL(`../../${S.dir}t/`, import.meta.url)].filter((d) => existsSync(d)); let n = 0;
  const at = (x, y, z, r) => { if (Math.abs(y - w.sampleToday(x, z)) > 3) return; n++; const q = Math.floor(x / C) + ',' + Math.floor(z / C); let c = cells.get(q); if (!c) cells.set(q, (c = [])); c.push({ x, y, z, r }); };
  for (const d of dirs) for (const f of readdirSync(d)) { const { v, lanes } = read(readFileSync(new URL(f, d))); lanes.forEach((P, i) => { for (let k = 0; k + 1 < P.length; k++) { const [a, b] = [P[k], P[k + 1]], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 4)); for (let e = 0; e < m; e++) at(...a.map((q, j) => q + (b[j] - q) * e / m), v.l_width[i] / 100); } }); }
  return { cells, n };
}
const inPoly = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const ptSeg = (px, pz, s) => { const dx = s.bx - s.ax, dz = s.bz - s.az, L2 = dx * dx + dz * dz || 1e-9; let t = ((px - s.ax) * dx + (pz - s.az) * dz) / L2; t = Math.max(0, Math.min(1, t)); return Math.hypot(s.ax + dx * t - px, s.az + dz * t - pz); };
// a road's middle that lies in a shape, more than TOL within its walls: the deepest, or null
// (foot: the shape's underside: one 4 m and more over the lane is a building across the street)
function over(Z, P, foot = -Infinity) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, worst = TOL, at = null; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  for (let ci = Math.floor(x0 / C); ci <= Math.floor(x1 / C); ci++) for (let cj = Math.floor(z0 / C); cj <= Math.floor(z1 / C); cj++) for (const s of Z.cells.get(ci + ',' + cj) || []) if (foot < s.y + 4 && inPoly(P, s.x, s.z)) { let d = Infinity; for (let i = 0, j = P.length - 1; i < P.length; j = i++) d = Math.min(d, ptSeg(s.x, s.z, { ax: P[j][0], az: P[j][1], bx: P[i][0], bz: P[i][1] })); if (d > worst) { worst = d; at = { x: Math.round(s.x), z: Math.round(s.z), d }; } }
  return at;
}

// the place's footprints as built: [{ P, holes, through, dk }]
export async function footprints(w) {
  const out = [], T = w.towns;
  if (T.city) { // New York: every city.bin record, tall and low. As built: what the builder works out for each (cityLook.js feet: the game's own jobs, for a city of its own with every tile brought in by flying to it)
    const H = w.real.city.hdr;
    const a2 = (P) => { let a = 0; for (let k = 0; k < P.length; k++) { const p = P[k], c = P[(k + 1) % P.length]; a += p[0] * c[1] - c[0] * p[1]; } return Math.abs(a / 2); };
    const F = await feet(async () => { const s = await newCity(w), C = s.city; C.tallFlush(); for (const [k, t] of H.tiles.entries()) if (t[4]) await brought(C, k, stepping); s.free(); });
    for (const [o, f] of F) if (a2(f.P) >= 6) out.push({ P: f.P, holes: f.holes, through: f.through, dk: 'c' + o, tall: f.tall });
    return out;
  }
  for (const arr of T.grid.values()) for (const e of arr) if (e.fp) out.push({ P: e.fp, holes: [], through: e.through, dk: e.dk });
  return out;
}

export async function measure(w) {
  { const T = w.towns.city || w.towns; for (const a of T.grid.values()) for (const e of a) void e.parts; while (WorldK.of(w).E.fnStep(1e9, 1e6)); } /* (every building's boxes, and the big ones still bare cut into squares a piece at a time after (kern/finer.h): as they are once a car has come near, a few seconds on) */
  const Z = zones(w), F = await footprints(w), on = [], under = [];
  for (const f of F) { const d = over(Z, f.P); if (d) (f.through ? under : on).push({ ...d, dk: f.dk }); }
  on.sort((a, b) => b.d - a.d);
  // the collision boxes the cars meet (World.wallBoxes reads these: destruction.js box), as built: none on a road either
  const boxes = [], T = w.towns, grids = [T.city ? T.city.grid : T.grid];
  const seen = new Set();
  for (const g of grids) for (const arr of g.values()) for (const e of arr) {
    if (seen.has(e) || !e.solid) continue; seen.add(e);
    if (e.through) continue; // (a big building over a road through it: counted above; its passage's boxes either side are not through)
    for (const b of e.parts || [w.destruct.box(e)]) { // (an irregular building: each of its own boxes, kern/finer.h)
      const C4 = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, c]) => [b.x + b.ux * b.hl * a - b.uz * b.hw * c, b.z + b.uz * b.hl * a + b.ux * b.hw * c]);
      const d = over(Z, C4, e[1]); if (d) boxes.push({ ...d, dk: e.dk, foot: +e[1].toFixed(1) });
    }
  }
  const nBoxes = [...seen].reduce((n, e) => n + (e.parts?.length || 1), 0);
  boxes.sort((a, b) => b.d - a.d);
  // ... and none reaching out past its building's walls onto the open ground (an invisible wall: a box over a
  // trapezoid's sliver or an L's yard; kern/finer.h gives an irregular building a few boxes that hug its
  // walls): every edge of every box sampled every metre, how far from every footprint (the footprints as built, in a
  // 25 m hash); counted near a street (within NEAR of its pavement: the open ground where cars go) and anywhere
  const FH = new Map(), out = [], out1 = [], outAny = [], cover = { inside: 0, covered: 0, low: [], bld: 0, multi: 0, boxes: 0, max: 0 };
  {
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
    const street = (x, z) => { const ci = Math.floor(x / C), cj = Math.floor(z / C); for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) for (const sg of Z.cells.get(a + ',' + b) || []) if (Math.hypot(x - sg.x, z - sg.z) - sg.r < NEAR) return true; return false; }; // (near a street: the open ground beside it, where cars go; not a courtyard or a notch deep in a block)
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
  return { n: F.length, on, under, points: Z.n, boxes, nBoxes, out, out1, outAny, cover, F };
}

export async function runCase(c) {
  const { worldAt } = await import('./node/world.mjs');
  const { world: w } = await worldAt(c.loc), m = await measure(w), fs = finerSay(WorldK.of(w).E), d = perBuilding(w), tp = c.loc === 'nyc' ? await topples(w, m.F) : null;
  const ex = EXEMPT[c.loc] || {}, has = HAS[c.loc] || NONE, on2 = m.on.filter((o) => !ex[o.dk]), low = m.cover.low.filter((o) => !ex[o.dk]), out2 = m.out.filter((o) => !ex[o.dk]), said = (L) => L.slice(0, 3).map((o) => `${o.dk || ''} (${o.x}, ${o.z}) ${o.d.toFixed(2)} m`).join('; ');
  return [
    { name: `${c.loc}: no building footprint on a road`, ok: m.points > 1000 && on2.length <= has.on, why: `${on2.length} of ${m.n} footprints over the middle of a road (${m.points} points of them; ${m.under.length} big ones with a road through them)${on2.length ? `, worst ${said(on2)}` : ''}${m.on.length > on2.length ? `; ${m.on.length - on2.length} exempt (EXEMPT)` : ''}` },
    { name: `${c.loc}: no collision box on a road`, ok: m.boxes.length <= has.box, why: `${m.boxes.length} of ${m.nBoxes} boxes over the middle of a road${m.boxes.length ? `, worst ${said(m.boxes)}` : ''}` },
    { name: `${c.loc}: no collision box reaches more than ${OUT_1} m past its walls`, ok: m.out1.length <= Math.max(has.out1, m.nBoxes * OUT_MAX), why: `${m.out1.length} of ${m.nBoxes} boxes reach more than ${OUT_1} m past every footprint within ${NEAR} m of a street (${m.out.length} more than ${OUT_TOL} m; ${m.outAny.length} more than ${OUT_1} m anywhere, courtyards and notches too). At most ${OUT_MAX * 100}%: an invisible wall on the open ground beside it. 1,344 of 37,585 reached more than 2 m in New York before irregular buildings got boxes of their own${m.out1.length ? `; worst ${m.out1.slice(0, 3).map((o) => `(${o.x}, ${o.z}) ${o.d.toFixed(1)} m`).join('; ')}` : ''}` },
    { name: `${c.loc}: no collision box reaches more than ${OUT_TOL} m past its walls`, ok: out2.length <= has.out2, why: `${out2.length} of ${m.nBoxes} boxes reach more than ${OUT_TOL} m past every footprint within ${NEAR} m of a street (none: 20 did in New York, 10 in Lauterbrunnen, 1 on Bora Bora before the boxes' maker sampled every corner and looked between its points)${out2.length ? `; worst ${out2.slice(0, 3).map((o) => `(${o.x}, ${o.z}) ${o.d.toFixed(1)} m`).join('; ')}` : ''}${m.out.length > out2.length ? `; ${m.out.length - out2.length} exempt (EXEMPT)` : ''}` },
    { name: `${c.loc}: the boxes cover the buildings`, ok: m.cover.covered >= COVER * m.cover.inside && low.length <= has.low, why: `${(100 * m.cover.covered / Math.max(1, m.cover.inside)).toFixed(1)}% of ${m.cover.bld} footprints' area inside a box (at least ${COVER * 100}%), ${low.length} buildings of 40 m2 and more under 90% (none: 25 in New York, 8 in Lauterbrunnen, 1 on Bora Bora before)${low.length ? `, worst ${low.slice(0, 3).map((o) => `${o.dk} (${o.x}, ${o.z}) ${(100 * o.c).toFixed(0)}%`).join('; ')}` : ''}${m.cover.low.length > low.length ? `; ${m.cover.low.length - low.length} exempt (EXEMPT)` : ''}; ${m.cover.multi} irregular ones with boxes of their own, ${(m.cover.boxes / Math.max(1, m.cover.bld)).toFixed(2)} boxes a building, at most ${m.cover.max}` },
    { name: `${c.loc}: few big buildings left over a road`, ok: m.under.length <= Math.max(3, m.n * 0.0005), why: `${m.under.length} (a passage under them, or a mapping clash: ${m.under.slice(0, 4).map((o) => `(${o.x}, ${o.z})`).join(' ')})` },
    { name: `${c.loc}: collision boxes cheap`, ok: bxWork(fs.work) <= LAZY_MAX, why: `the most any one took: ${bxWork(fs.work)} (at most ${LAZY_MAX}: ${fs.work.cells} cells, ${fs.work.verts} walls visited, a footprint of ${fs.work.walls} walls into ${fs.work.boxes} boxes; ${fs.max} the most any had). ${fs.pieces} squares of the big ones still bare (kern/finer.h)` },
    { name: `${c.loc}: an irregular building is still one building`, ok: d.n > 0 && !d.bad.length, why: `${d.n} buildings of ${d.boxes} boxes: each box hit is that building, knocked down to 2 m every one of its boxes is 2 m tall, one damage state each${d.bad.length ? '; ' + d.bad.slice(0, 3).join('; ') : ''}` },
    ...(tp ? [{ name: `${c.loc}: a toppling top collides as its own shape`, ok: tp.n >= 2 && tp.inside >= 0.9 && tp.off <= 0.01, why: `${tp.n} tall towers' tops knocked off (${tp.boxes} boxes in all), sampled ${tp.frames} times while they fall: ${(100 * tp.inside).toFixed(1)}% of points inside the footprints above the cut hit the piece (at least 90%; planes hit nothing of a falling top before), ${(100 * tp.off).toFixed(1)}% of points more than 2 m off its walls do (at most 1%; ${(100 * 0.417).toFixed(0)}% did inside the one box round the whole building it was before)` }] : []),
  ];
}

// Buildings the checks above leave out, by damage key, each with why (a footprint no boxes can fit: say so here, don't
// loosen the limits). The footprint and box checks honour it.
// New York's as its stored fits to the new streets have it (1.509.0): so many of each and no more (footprints and boxes over a lane, boxes 1 m and 2 m past their walls, buildings the boxes don't cover)
// (until 2026-12-30 the buildings' bake stored boxes of its own, slices one way across: 1,662 reached over 1 m past their walls, 878 over 2 m, up to 18 m, and 67 buildings had gaps. Now it stores only those of what stands under a building over a road)
// (on: two of them New Jersey's, bridging a street, as most of the others do)
const HAS = { nyc: { on: 18, box: 15, out1: 31, out2: 0, low: 0 } }, NONE = { on: 0, box: 0, out1: 0, out2: 0, low: 0 };
const EXEMPT = { nyc: {
  // on the baked layout (#294): a low deck (an elevated drive, beside the street under it) ends half a metre inside its west
  // wall, so setBack leaves it whole as a building over a road through it (a passage); whole, its wall stands 3.8 m over
  // the pavement of the street beside the deck, which a building left whole isn't set back from
  c263982: 'a low deck ends inside it: left whole as a passage building, 3.8 m over the next street\'s pavement (layout)',
  c2641559: 'through building, a tunnel\'s open approach clips its corner 6.0 m (#368)',
  c2652126: 'through building, a tunnel\'s open approach clips its corner 4.6 m (#368)',
}, lauterbrunnen: { r28218: 'its box ends 1.7 m short of the wall a lane runs along: 88% of it covered, since it is as surveyed (#891)' }, canyon: { r68: 'its boxes cover under 90% of it: new by the airport since the fence moved in (#368)' }, islands: {} };

// LAZY_MAX: the most box work any one building may take (cells + verts, counted: a time would depend on the machine)
// LAZY_MAX raised from 600k when the under-covered footprints got a second, finer pass (kern/finer.h): its
// checks walk the walls more (every face at up to 16 points, every edge at up to 24); the worst counted 1.94M (nyc, 268
// walls into 28 boxes; 8.6 ms, below the 12 ms the slowest took before), 1.67M lauterbrunnen (~2.3x over the worst).
const LAZY_MAX = 4500000, bxWork = (w) => w.cells + w.verts;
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
