// Node suite: the traffic's models, its lamps by night and what the roads' own things stand on, and a car driven through a tunnel (the cars' driving: newroads.js, laneways.js, traffick.js).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Stage } from '../../src/place.js';
import { carsDrawn, lampsLit, recordsOf } from './node/drawnrecs.mjs';

export const nodeSuite = { files: ['kern/motors.h', 'kern/traffic.h', 'kern/driving.h', 'kern/movers.h', 'src/vehicles.js', 'src/signals.js', 'src/trafficModels.js', 'src/squares.js', 'tools/test/roadcheck.js'] };
const DIR = (loc) => fileURLToPath(new URL(`../../assets/real/${loc}/squares/t/`, import.meta.url));
export const cases = () => [{ id: 'nyc traffic safety', loc: 'nyc', world: 'nyc', safety: true, cost: 12 }, { id: 'nyc posts', loc: 'nyc', world: 'nyc', posts: true, cost: 3 }, { id: 'nyc car parks', loc: 'nyc', world: 'nyc', parks: true, cost: 2 }, { id: 'nyc lanes clear', loc: 'nyc', world: 'nyc', lanes: true, cost: 3 }, { id: 'lauterbrunnen lanes clear', loc: 'lauterbrunnen', world: 'lauterbrunnen', lanes: true, cost: 2 }, { id: 'traffic models face forward', models: true, cost: 0.2 }, ...['lauterbrunnen', 'nyc'].filter((loc) => existsSync(DIR(loc))).map((loc) => ({ id: `${loc} tunnel drive`, loc, world: loc, tunnel: true, cost: 6 }))];

// #228: the traffic models face the way they drive. The shipped vehicles.glb, as kern/motors.h turns it:
// the taxi is the police car's body (same pack), so the two must agree (wheels and lamps where the other has them),
// and every model's head lamps are at its front (-Z).
async function modelsCheck() {
  const { trafficModels } = await import('../../src/trafficModels.js'), { StreetK } = await import('../../src/trafficK.js'), { noWorld } = await import('../../src/worldK.js'), { putIn } = await import('../../src/kernMod.js'), { E } = noWorld(), T0 = Array.from({ length: 23 }, (_, t) => [t, 0xffffff]).flat(), M = await trafficModels();
  const K = new StreetK(null, E.trOf(putIn(E, Int32Array.of(23, 23, 0, 0, 0)), putIn(E, Float64Array.of(3000, 70, 320, 0, 0)), putIn(E, Int32Array.from(T0)), 5, 0)); K.motors(M.p); const m = Object.fromEntries(K.types.map((t) => [t, K.measures(t)])); K.end(); /* (a street with one of each, as kern/motors.h has their files) */
  const P = m.police, T = m.taxi, zs = (q) => q.wheels.map((w) => w[2]).sort((a, b) => a - b);
  const wz = Math.max(...zs(P).map((z, i) => Math.abs(z - zs(T)[i]))), lamp = Math.max(Math.abs(P.head[0][1] - T.head[0][1]), Math.abs(P.tail[0][1] - T.tail[0][1]));
  const front = Object.entries(m).filter(([, q]) => !(q.head[0][2] < 0 && q.tail[0][2] > 0)).map(([id]) => id);
  return [
    { name: 'traffic: the taxi faces the way the police car (its body) does', ok: wz < 0.1 && lamp < 0.1, why: `wheels ${wz.toFixed(2)} m apart along the car, lamps ${lamp.toFixed(2)} m apart in height; ${K.types.length} types` },
    { name: 'traffic: every model has its head lamps at the front (-Z)', ok: !front.length && K.types.length === 23, why: front.join(', ') },
  ];
}

// #228: traffic near the camera in New York at night, drawn into a BatchedMesh with stand-in models (a box for a few
// types; the rest have none, and the body pool is small enough to fill): every pair of head and tail lamps belongs to
// a car body drawn there, faces the way its car drives, and cars don't drive through each other (two cars' footprints
// overlapping for over 2 s: a car that didn't see the other).
async function safetyCheck(w, settle, t0) { // (t0: when it starts, s: the lights go by it, and who is about; so not at whatever time the suites before it left)
  const was = w.t; w.t = t0;
  const THREE = await import('three'), { Vehicles } = await import('../../src/vehicles.js'), { toLocal } = await import('../../src/realworld.js');
  const V = new Vehicles(new Stage(), w); V.disposed = true; // (the stand-ins stay: the real models never arrive in Node, and mustn't replace them if they did)
  const types = ['sedan', 'taxi', 'suv', 'hatch', 'compact'].filter((t) => V.K.types.includes(t)), meta = { L: 4.6, W: 1.9, wheels: [], head: [[-0.6, 0.7, -2.3], [0.6, 0.7, -2.3]], tail: [[-0.6, 0.8, 2.3], [0.6, 0.8, 2.3]] };
  types.forEach((t, i) => { const lod = [0, 1, 2].map((k) => i * 3 + k); V.K.model(t, meta, { lod, wheels: [] }); for (const k of lod) V.K.shape(k, 3.4); }); V.K.parkedAgain();
  const [x, z] = toLocal(w.real.meta, 40.7531, -73.9810), cam = new THREE.Vector3(x, settle(w, x, z).height(x, z) + 3, z), wasNight = w.night; w.night = true;
  const out = { groups: 0, ghost: 0, faced: 0, back: 0, samples: 0, pairs: 0, long: 0, worst: 0, cars: 0, still: 0, moving: 0, ex: [] }, run = new Map(), first = new Map();
  const desc = (pr) => pr.map(({ d, x, z }) => `square ${d.a}, ${d.c}, line ${d.line}, s ${d.s.toFixed(1)}, v ${d.v.toFixed(1)}, at ${x.toFixed(0)},${z.toFixed(0)}`).join(' and ');
  const DT = 1 / 30, EVERY = 6, LONG = 2 / (DT * EVERY);
  try {
    for (let k = 0; k < 30 * 45; k++) {
      w.t += DT; V.update(DT, cam);
      if (k < 30 * 8 || k % EVERY) continue;
      out.samples++;
      // bodies drawn (positions), and the moving cars' places and headings
      const bodies = [], I = carsDrawn(V.K), lamps = { n: lampsLit(V.K).n, p: lampsLit(V.K).p.slice() /* (copied: the module's memory may grow, and a view of it is then empty) */ }; for (let k = 0; k < V.K.nShapes - 1; k++) { const R = recordsOf(V.K.E, I, k); for (let i = 0; i < R.length; i += 16) bodies.push({ x: R[i + 3], z: R[i + 11] }); } // (the records the renderer takes: kern/traffic.h draw)
      const cars = V.K.driven().map((d) => { const c = V.K.list[d.i], m = V.model(c.type); return { c, d, x: d.x, z: d.z, dx: Math.sin(d.yaw), dz: -Math.cos(d.yaw), L: m.L, W: m.W }; });
      const near = cars.filter((q) => Math.hypot(q.x - cam.x, q.z - cam.z) < 400); out.cars += near.length; for (const q of near) { if (q.c.v < 0.3) out.still++; else out.moving++; }
      // lamps: four a car (head, head, tail, tail), packed
      const LP = lamps.p;
      for (let g = 0; g + 3 < lamps.n; g += 4) {
        const o = g * 3, hx = (LP[o] + LP[o + 3]) / 2, hz = (LP[o + 2] + LP[o + 5]) / 2, tx = (LP[o + 6] + LP[o + 9]) / 2, tz = (LP[o + 8] + LP[o + 11]) / 2, cx = (hx + tx) / 2, cz = (hz + tz) / 2;
        out.groups++;
        if (!bodies.some((b) => Math.hypot(b.x - cx, b.z - cz) < 1)) { out.ghost++; continue; }
        const car = near.find((q) => Math.hypot(q.x - cx, q.z - cz) < 0.3); if (!car) continue;
        if ((hx - tx) * car.dx + (hz - tz) * car.dz > 0) out.faced++; else out.back++;
      }
      // footprints (oriented rectangles, 90% of the car: bumpers may touch) overlapping
      const C = 12, cell = new Map(), seen = new Set();
      near.forEach((q, i) => { const key = Math.floor(q.x / C) + ',' + Math.floor(q.z / C); let a = cell.get(key); if (!a) cell.set(key, (a = [])); a.push(i); });
      const hit = (a, b) => { const ax = [[a.dx, a.dz, a.L * 0.45], [-a.dz, a.dx, a.W * 0.45]], bx = [[b.dx, b.dz, b.L * 0.45], [-b.dz, b.dx, b.W * 0.45]], tx = b.x - a.x, tz = b.z - a.z;
        for (const [ux, uz] of [...ax, ...bx]) { const pa = Math.abs(ax[0][0] * ux + ax[0][1] * uz) * ax[0][2] + Math.abs(ax[1][0] * ux + ax[1][1] * uz) * ax[1][2], pb = Math.abs(bx[0][0] * ux + bx[0][1] * uz) * bx[0][2] + Math.abs(bx[1][0] * ux + bx[1][1] * uz) * bx[1][2]; if (Math.abs(tx * ux + tz * uz) > pa + pb) return false; }
        return true; };
      const now = new Set(), what = new Map();
      near.forEach((a, i) => { const ci = Math.floor(a.x / C), cj = Math.floor(a.z / C); for (let u = ci - 1; u <= ci + 1; u++) for (let v = cj - 1; v <= cj + 1; v++) for (const j of cell.get(u + ',' + v) || []) {
        if (j <= i) continue; const b = near[j]; if (Math.hypot(a.x - b.x, a.z - b.z) > 8 || !hit(a, b)) continue;
        const key = a.c === b.c ? null : (V.cars.indexOf(a.c) + ':' + V.cars.indexOf(b.c)); if (!key || seen.has(key)) continue; seen.add(key); now.add(key); what.set(key, [a, b]);
      } });
      for (const key of now) { const n = (run.get(key) || 0) + 1; run.set(key, n); if (n === 1) { out.pairs++; first.set(key, desc(what.get(key))); } if (n === Math.ceil(LONG)) { out.long++; if (out.ex.length < 6) out.ex.push(`${first.get(key)}, 2 s later ${desc(what.get(key))}`); } out.worst = Math.max(out.worst, n * DT * EVERY); }
      for (const key of [...run.keys()]) if (!now.has(key)) run.delete(key);
    }
  } finally { w.night = wasNight; w.t = was; }
  return out;
}

// #228: posts stand off the roads: every traffic light's pole drawn round Midtown, on what the squares have there
async function postsCheck(w, settle) {
  const { toLocal } = await import('../../src/realworld.js'), { read } = await import('./fixtures/ways.js'), [x, z] = toLocal(w.real.meta, 40.7531, -73.9810), Q = settle(w, x, z), ex = [], ROAD = 1, S = 400, dir = DIR('nyc'); let n = 0, on = 0;
  for (let a = Math.floor(x / S) - 1; a <= Math.floor(x / S) + 1; a++) for (let c = Math.floor(z / S) - 1; c <= Math.floor(z / S) + 1; c++) { const f = `${dir}${a}_${c}.gz`; if (!existsSync(f)) continue; const { v } = read(readFileSync(f)); for (let k = 0; k < v.p_x.length; k++) { const X = a * S + 200 + v.p_x[k] / 100, Z = c * S + 200 + v.p_z[k] / 100; n++; if (Q.E.squareKind(X, Z) === ROAD) { on++; if (ex.length < 3) ex.push(`(${Math.round(X)}, ${Math.round(Z)})`); } } }
  return { n, on, ex };
}

// #984: the cars in a car park past the land cover's picture (x over 11,000, z over 19,500) stand on tarmac, not on lawn (tools/bake/lotpave.py): every bay of the fullest squares there
async function parksCheck(w, settle) {
  const { gunzipSync } = await import('node:zlib'), b = gunzipSync(readFileSync(fileURLToPath(new URL('../../assets/real/nyc/lots.bin.gz', import.meta.url)))), nq = b.readUInt32LE(4), n = b.readUInt32LE(8), Q = [], rows = 12 + nq * 8;
  for (let k = 0, at = 0; k < nq; k++) { const o = 12 + k * 8, q = { a: b.readInt16LE(o), c: b.readInt16LE(o + 2), at, n: b.readUInt32LE(o + 4), bays: 0 }; at += q.n; for (let r = q.at; r < at; r++) q.bays += b[rows + n * 6 + r] & 127; if (q.a * 400 >= 11000 || q.c * 400 >= 19500) Q.push(q); }
  Q.sort((p, q) => q.bays - p.bays); let hard = 0, all = 0; const worst = [];
  for (const q of Q.slice(0, 12)) { settle(w, q.a * 400 + 200, q.c * 400 + 200); let h = 0, m = 0; for (let r = q.at; r < q.at + q.n; r++) { const x = q.a * 400 - 100 + b.readUInt16LE(rows + r * 2) / 100, z = q.c * 400 - 100 + b.readUInt16LE(rows + n * 2 + r * 2) / 100, t = b.readUInt16LE(rows + n * 4 + r * 2) / 65536 * 2 * Math.PI, many = b[rows + n * 6 + r] & 127, wide = 2.65; /* (lots.py W) */
    for (let k = 0; k < many; k++) { const px = x + Math.cos(t) * k * wide, pz = z + Math.sin(t) * k * wide; if (Math.floor(px / 400) !== q.a || Math.floor(pz / 400) !== q.c) continue; m++; h += +(w.groundAt(px, pz, 1e4).type === 'runway'); } } hard += h; all += m; if (h < m * 0.95) worst.push(`${h} of ${m} in ${q.a}, ${q.c}`); }
  return [{ name: 'nyc: the cars in the outer car parks stand on tarmac', ok: Q.length > 100 && all > 5000 && !worst.length, why: `${hard} of ${all} bays; ${worst.join('; ')}` }];
}
// #868: nothing stands in a lane, a car's width of it (0.9 m to each side): where two roads part in height, and where a wall or a walk juts out. The eight places the road pipeline's own check (plan/draw/lanes.cpp, every lane of the map) had found by 2026-12-30
/* (the Jungfrau's: bridges' side walls ran on across side roads, tools/realworld/laneclear.py; there the turns too) */
const PARTINGS = { nyc: [[-4208, 10456], [-6030, -1121], [-11799, -3189], [-1402, 15726], [602, 4418], [10514, 5626], [1382, 156], [3799, 10899]],
  lauterbrunnen: [[7960, 3863], [8528, 4105] /* (a railway's bridge over the street: a stone wall hung from its edge, #891) */, [-3880, 8542], [-4182, 8688], [-4551, 8906], [-5120, 9012], [-7197, 7075], [-969, -5351], [-1163, -628], [-1125, -637], [-1900, -805], [-2959, 6917], [320, -1770], [703, 2115], [1502, -7070]] };
const LEVEL = [[-4551, 8906], [-5114, 9024], [-970, -5350], [-1162, -628], [-1901, -806], [320, -1771]];
async function lanesCheck(loc, w, settle) {
  const { read } = await import('./fixtures/ways.js'), S = 400, dir = DIR(loc), out = [], level = []; let n = 0;
  for (const [X, Z] of PARTINGS[loc]) {
    const { E } = settle(w, X, Z), r = E.halloc(56) >>> 0, o = E.halloc(40) >>> 0, ray = (...a) => { new Float64Array(E.memory.buffer, r, 7).set(a); if (!E.squareRay(r, 0, o)) return -1; const H = new Float64Array(E.memory.buffer, o, 5); return loc !== 'nyc' && (Math.abs(H[2]) > 0.3 || H[4] < 4) ? -1 : H[0]; /* (upright, and no road or ground) */ }; let worst = 0, at = '';
    for (let a = Math.floor(X / S) - 1; a <= Math.floor(X / S) + 1; a++) for (let c = Math.floor(Z / S) - 1; c <= Math.floor(Z / S) + 1; c++) { const f = `${dir}${a}_${c}.gz`; if (!existsSync(f)) continue; const R = read(readFileSync(f)); for (const P of loc === 'nyc' ? R.lanes : [...R.lanes, ...R.turns]) for (let k = 0; k + 1 < P.length; k++) {
      const [x, y, z] = P[k], dx = P[k + 1][0] - x, dy = P[k + 1][1] - y, dz = P[k + 1][2] - z, l = Math.hypot(dx, dz); if (l < 0.05) continue;
      for (let s = 0; s < l; s += 0.5) { const t = s / l, px = x + dx * t, py = y + dy * t, pz = z + dz * t; if (Math.hypot(px - X, pz - Z) > 25) continue; n++;
        for (const u of [-0.9, -0.45, 0, 0.45, 0.9]) { const qx = px - dz / l * u, qz = pz + dx / l * u, d = loc === 'nyc' ? ray(qx, py + 1.9, qz, 0, -1, 0, 1.55) : -1 /* (the Jungfrau's old layout has roads that lie on one another at some of these, and ramps between them: another fault) */, g = ray(qx, py + 0.6, qz, dx / l, 0, dz / l, 0.6), h = Math.max(d < 0 ? 0 : 1.9 - d, g < 0 ? 0 : 0.6); if (h > worst) { worst = h; at = `${qx.toFixed(1)}, ${qz.toFixed(1)}`; } } } } }
    E.hfree?.(r); E.hfree?.(o); if (worst > 0) out.push(`${worst.toFixed(2)} m up at ${at}`);
  }
  if (loc !== 'nyc') { /* (roads that met at different heights, tools/realworld/roadlevel.py: now the road lies where the lanes say, and none is steeper than a car can climb) */
    let k2 = 0, off = 0, steep = 0, steepAt = '', where = ''; for (const [X, Z] of LEVEL) { const { E } = settle(w, X, Z), r = E.halloc(56) >>> 0, o = E.halloc(40) >>> 0;
      for (let a = Math.floor(X / S) - 1; a <= Math.floor(X / S) + 1; a++) for (let c = Math.floor(Z / S) - 1; c <= Math.floor(Z / S) + 1; c++) { const f = `${dir}${a}_${c}.gz`; if (!existsSync(f)) continue; const R = read(readFileSync(f)); for (const P of [...R.lanes, ...R.turns]) for (let k = 0; k + 1 < P.length; k++) {
        const p = P[k], q = P[k + 1], l = Math.hypot(q[0] - p[0], q[2] - p[2]); if (l < 0.3) continue; for (let t = 0; t < 1; t += 1 / Math.ceil(l)) { const at = p.map((v, i) => v + (q[i] - v) * t); if (Math.hypot(at[0] - X, at[2] - Z) > 30) continue; k2++; const g = Math.abs(q[1] - p[1]) / l; if (g > steep && (l >= 1 || Math.abs(q[1] - p[1]) > 0.3)) { /* (a bump of a hand's height in a turn's line is no slope) */ steep = g; steepAt = `${at[0].toFixed(0)}, ${at[2].toFixed(0)}`; }
          new Float64Array(E.memory.buffer, r, 7).set([at[0], at[1] + 1.9, at[2], 0, -1, 0, 4]); const d = E.squareRay(r, 0, o) ? new Float64Array(E.memory.buffer, o, 5)[0] : 99, e = Math.abs(d - 1.9); if (e > 0.35) { off++; where ||= `${e.toFixed(2)} m at ${at[0].toFixed(0)}, ${at[2].toFixed(0)}`; } } } } E.hfree?.(r); E.hfree?.(o); }
    level.push({ name: `${loc}: where two roads meet they are at one height, and the lanes on them`, ok: k2 > 1000 && off < k2 * 0.02 && steep < 0.5, why: `${off} of ${k2} points off the road (${where}); the steepest ${(steep * 100).toFixed(0)}% at ${steepAt}` }); }
  if (loc === 'lauterbrunnen') { /* (#891: the covered bridge at the airfield: its two end walls are left out, kern/chalets.h `span`; the survey has it as a shed, shut at both ends) */
    const { gunzipSync } = await import('node:zlib'), b = gunzipSync(readFileSync(new URL('../../assets/real/lauterbrunnen/homes.bin.gz', import.meta.url))), n = b.readUInt32LE(4); let open = -1;
    for (let i = 0; i < n; i++) { const at = 16 + 28 * i; if (Math.hypot(b.readFloatLE(at + 4) - 513.15, b.readFloatLE(at + 8) - 48.11) > 1) continue; open = 0; const f = b.readUInt32LE(at + 16) + b.readUInt16LE(at + 20), m = b.readUInt16LE(at + 22); for (let k = f; k < f + m; k++) if (b[16 + 28 * n + 4 * k + 1] === 3) open++; }
    level.push({ name: `${loc}: one can drive through the covered bridge`, ok: open === 2, why: `${open} of its ends open` }); }
  return [...level, { name: `${loc}: nothing stands in a lane where two roads part`, ok: n > 500 && !out.length, why: `${out.length} of ${PARTINGS[loc].length} places, ${n} points: ${out.join('; ')}` }];
}

const lengthOf = (P, i, j) => { let s = 0; for (; i < j; i++) s += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][2] - P[i][2]); return s; };
// the longest way under the ground that lanes lead through, from 25 m before it, those in the open (a car set down under a bridge's slab right before a mouth is none's drive: the Jungfrau at -3901, 8565): lines (fixtures/ways.js) joined where they meet, their points more than 5 m under the land seen from afar
export const longest = async (loc, w, settle) => (await tunnels(loc, w)).find(({ L }) => opens(w, settle, L));
// every such way, the longest first: { L: its points, a, b: the first and last under the ground, m }
export async function tunnels(loc, w, deep = 5) {
  const { read } = await import('./fixtures/ways.js'), dir = DIR(loc), at = new Map(), under = (p) => w.groundAt(p[0], p[2], 1e4).h - p[1] > deep, key = (p) => `${Math.round(p[0] * 10)} ${Math.round(p[2] * 10)}`, all = [], ways = [];
  for (const f of readdirSync(dir)) { const r = read(readFileSync(dir + f)); for (const p of [...r.lanes, ...r.turns]) { if (p.length < 2) continue; all.push(p); at.set(key(p[0]), p); } }
  for (const p of all) {
    if (!p.some(under) && !under(at.get(key(p.at(-1)))?.[0] || p[0])) continue; const seen = new Set(), L = []; for (let q = p; q && !seen.has(q) && L.length < 4000; q = at.get(key(q.at(-1)))) { seen.add(q); L.push(...(L.length ? q.slice(1) : q)); }
    const a = L.findIndex(under); if (a < 1) continue; let b = a; while (b + 1 < L.length && under(L[b + 1])) b++; let i0 = a; while (i0 > 0 && lengthOf(L, i0, a) < 25) i0--; if (lengthOf(L, i0, a) < 12) continue; ways.push({ L: L.slice(i0), a: a - i0, b: b - i0, m: lengthOf(L, a, b) });
  }
  return ways.sort((p, q) => q.m - p.m);
}
function opens(w, settle, L) { settle(w, L[0][0], L[0][2]); for (let k = 0, s = 0; s < 8; s += .5) { while (k + 2 < L.length && s > lengthOf(L, 0, k + 1)) k++; const [p, q] = [L[k], L[k + 1]], f = (s - lengthOf(L, 0, k)) / (lengthOf(L, k, k + 1) || 1), [x, y, z] = [0, 1, 2].map((e) => p[e] + (q[e] - p[e]) * f); if (w.groundAt(x, z, 1e4).h - y > 2) return false; } return true; }

export async function runCase(c, ctx) {
  if (c.models) return modelsCheck();
  const { worldAt, settle, envOf } = await import('./node/world.mjs'), w = (await worldAt(c.loc)).world;
  if (c.tunnel) { // a car driven into the place's longest tunnel stays on its floor, under the hill or the river, in one piece
    const THREE = await import('three'), { Aircraft, REALISM } = await import('../../src/aircraft.js'), env = envOf(w), best = await longest(c.loc, w, settle), name = `${c.loc}: a car drives through a tunnel on its floor`; if (!best) return [{ name, ok: false, why: 'no tunnel' }];
    /* (a point every metre) */ const P = []; for (let k = 0; k + 1 < best.L.length; k++) { const p = best.L[k], q = best.L[k + 1], l = Math.hypot(q[0] - p[0], q[2] - p[2]); for (let s = 0; s < l; s++) P.push({ x: p[0] + (q[0] - p[0]) * s / l, y: p[1] + (q[1] - p[1]) * s / l, z: p[2] + (q[2] - p[2]) * s / l, tube: k >= best.a && k < best.b }); }
    settle(w, P[0].x, P[0].z); const { E } = w.squares, d = new THREE.Vector3(P[3].x - P[0].x, 0, P[3].z - P[0].z).normalize(), ac = new Aircraft(ctx.presets.find((x) => x.name === 'Dune Buggy'), REALISM.pilot); ac.spawn(env, new THREE.Vector3(P[0].x, P[0].y + 1, P[0].z), Math.atan2(-d.x, -d.z));
    let inTube = 0, roofed = 0, above = 0, off = 0, out = false, bi = 0; const last = P.findLastIndex((p) => p.tube), at = { x: P[0].x, z: P[0].z };
    for (let k = 0; k < 60 * 20 && !out; k++) {
      if (Math.hypot(ac.x.x - at.x, ac.x.z - at.z) > 250) { at.x = ac.x.x; at.z = ac.x.z; settle(w, at.x, at.z); }
      let bd = 1e9; for (let i = Math.max(0, bi - 20); i < Math.min(P.length, bi + 40); i++) { const dd = (P[i].x - ac.x.x) ** 2 + (P[i].z - ac.x.z) ** 2; if (dd < bd) { bd = dd; bi = i; } } if (bi > last + 2 || bi >= P.length - 8) { out = true; break; }
      const t = P[Math.min(P.length - 1, bi + 8)], f = ac.forward, e = Math.atan2(-(t.x - ac.x.x), -(t.z - ac.x.z)) - Math.atan2(-f.x, -f.z), turn = Math.atan2(Math.sin(e), Math.cos(e));
      ac.setControls({ throttle: ac.v.length() < 14 ? 0.5 : 0, roll: Math.max(-1, Math.min(1, -turn * 2)), pitch: 0, yaw: 0, rev: 0, hand: 0 }); ac.step(1 / 60, env); off = Math.max(off, Math.sqrt(bd)); if (P[bi].tube) { inTube++; roofed += E.squareTunnel(ac.x.x, ac.x.z, ac.x.y) ? 1 : 0; above = Math.max(above, ac.x.y - P[bi].y); }
    }
    const more = []; if (c.loc === 'nyc') { /* (and in under a building whose walls reach down past the mouth: the bus station by the George Washington Bridge) */
      const p = [-8661, 54.6, -3982.5], q = new THREE.Vector3(.966, 0, -.26), b = new Aircraft(ctx.presets.find((x) => x.name === 'Dune Buggy'), REALISM.pilot); settle(w, p[0], p[2]); b.spawn(env, new THREE.Vector3(p[0], p[1] + 1, p[2]), Math.atan2(-q.x, -q.z)); let bump = 0;
      for (let k = 0; k < 420; k++) { const v = b.v.length(); b.setControls({ throttle: v < 10 ? 0.5 : 0, roll: 0, pitch: 0, yaw: 0, rev: 0, hand: 0 }); b.step(1 / 60, env); if (k > 20) bump = Math.max(bump, v - b.v.length()); }
      more.push({ name: 'nyc: a car drives in under a building that stands over a mouth', ok: b.x.x > -8630 && bump < 2 && E.squareTunnel(b.x.x, b.x.z, b.x.y) > 0, why: `got to ${b.x.x.toFixed()}, ${b.x.z.toFixed()}, the hardest bump ${bump.toFixed(1)} m/s` }); }
    const alive = ac.parts.filter((q) => q.alive).length;
    return [{ name, ok: (inTube > 300 || (out && inTube > 60)) && roofed > inTube * 0.6 && off < 5 && above < 2.5 && alive === ac.parts.length, why: `${best.m.toFixed()} m of tunnel, ${inTube} steps in it, ${roofed} under its roof${out ? ', and out at its far end' : ''}, at most ${above.toFixed(2)} m over its floor, ${alive}/${ac.parts.length} parts, ${off.toFixed(1)} m off the line` }, ...more];
  }
  if (c.lanes) return lanesCheck(c.loc, w, settle);
  if (c.parks) return parksCheck(w, settle);
  if (c.posts) { const o = await postsCheck(w, settle); return [{ name: `${c.loc}: traffic light poles stand off the roads`, ok: o.n > 50 && o.on <= 0.01 * o.n, why: `${o.on} of ${o.n} on a carriageway (at most 1%)${o.ex.length ? ', e.g. ' + o.ex.join(' ') : ''}` }]; }
  const o = await safetyCheck(w, settle, 0), more = [await safetyCheck(w, settle, 15), await safetyCheck(w, settle, 31)] /* (a third of the lights' round of 46 s on, and two) */, lamps = o.groups / Math.max(1, o.samples);
  return [
    { name: `${c.loc}: car lamps only on cars that are drawn`, ok: o.groups > 0 && !o.ghost, why: `${o.ghost} of ${o.groups} lamp sets with no body (${lamps.toFixed(0)} cars lit a frame)` },
    { name: `${c.loc}: traffic faces the way it drives`, ok: o.faced > 100 && !o.back, why: `${o.back} of ${o.faced + o.back} cars backwards` },
    ...[o, ...more].map((o, k) => ({ name: `${c.loc}: cars don't drive through each other${k ? `, ${k} third${k > 1 ? 's' : ''} of the lights' round on` : ''}`, ok: o.long <= 0.02 * o.cars / o.samples, why: `${o.long} pairs of cars overlapping for over 2 s (worst ${o.worst.toFixed(1)} s), ${o.pairs} overlaps in all, ~${(o.cars / o.samples).toFixed(0)} cars within 400 m, ${(100 * o.still / Math.max(1, o.still + o.moving)).toFixed(0)}% standing${o.ex.length ? '; e.g. ' + o.ex.slice(0, 2).join('; ') : ''}` })),
  ];
}
