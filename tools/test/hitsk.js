// Node suite: what stands about in a World for whatever runs into it (kern/hits.h, src/hitsK.js): inside a building, a landmark, the pad, a helipad, the marina there is something solid, well over it there
// is nothing; its walls are found round it; trees are hit, felled and up again after a restart; blows knock holes and bring buildings down, a restart puts them back; a city's tile dropped and
// brought back keeps its ruin; a village's chunks nobody has come near are built when first asked about. A city, a village place, a forest.
import { landmarkModels } from '../models/placeModels.mjs';
import { padOf, deckOf, quayOf, deckSolids, quaySolids } from './built.js';
import { WorldK } from '../../src/worldK.js';
import { stepping } from '../../src/stepClock.js';
import { rng } from './bench.js';
import { away, bring, isIn, middle } from './cityLook.js';
import { TREE, BUILDING, WALL, NOTHING } from '../../src/hitsK.js';
export const nodeSuite = { files: ['kern/hits.h', 'kern/solids.h', 'kern/enclosed.h', 'kern/village.h', 'kern/grove.h', 'kern/missions.h', 'kern/wreck.h', 'kern/game.cpp', 'src/hitsK.js', 'src/worldK.js', 'src/solidsK.js', 'src/villageK.js', 'src/realLandmarks.js', 'src/helipad.js', 'src/marina.js', 'src/launchpad.js', 'src/destruction.js', 'src/world.js', 'tools/test/hitsk.js'], headless: true };
export const cases = () => [{ id: 'nyc', world: 'nyc', cost: 5 }, { id: 'lauterbrunnen', world: 'lauterbrunnen', cost: 4 }, { id: 'islands', world: 'islands', cost: 2 }];

export async function runCase(c) {
  const out = [], add = (name, ok, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!ok, why: String(why) });
  const { worldAt, townsOf, settle } = await import('./node/world.mjs'), { Effects } = await import('../../src/effects.js'), { BuildingK } = await import('../../src/buildingK.js'), { world: W } = await worldAt(c.world), T = W.towns, G = (T.city || T).grid, LM = T.landmarks, R = rng(11), town = !G?.need;
  const H = WorldK.of(W).hits; W.reset();
  if (town) away(T.city || T, stepping); /* (the tiles another suite flew to go first, #907, #952: they would leave half way through this one, and what is remembered of their buildings with them) */
  if (c.id === 'lauterbrunnen') { /* (no tree in a house of the map's: one in twenty was, #1070) */
    const { readFileSync } = await import('node:fs'), E = T.grid.E, [x, z] = [-900, 500], P = JSON.parse(readFileSync(new URL('../../assets/real/lauterbrunnen/osm.json', import.meta.url))).buildings.map((b) => b[6]).filter((p) => p.length >= 6 && Math.hypot(p[0] - x, p[1] - z) < 900); for (let k = 0; k < 400; k++) W.flora.update({ x, y: 620, z }, 0.016, 1e9);
    const n = E.hiStems(x, z, 700), t = new Float64Array(E.memory.buffer, new Float64Array(E.memory.buffer, E.answer() >>> 0, 1)[0], n * 5).slice(), bad = []; for (let k = 0; k < n; k++) { const X = t[k * 5], Z = t[k * 5 + 2]; if (P.some((p) => { let i = false; for (let a = 0, b = p.length - 2; a < p.length; b = a, a += 2) if ((p[a + 1] > Z) !== (p[b + 1] > Z) && X < (p[b] - p[a]) * (Z - p[a + 1]) / (p[b + 1] - p[a + 1]) + p[a]) i = !i; return i; })) bad.push([Math.round(X), Math.round(Z)]); }
    add('no tree grows in a house', n > 200 && !bad.length, `${bad.length} of ${n}: ${JSON.stringify(bad.slice(0, 4))}`); }
  const D = W.destruct, box = (e) => D.box(e), some = (L, n) => Array.from({ length: Math.min(n, L.length) }, () => L[Math.floor(R() * L.length)]);
  // a village's chunks nobody has come near: the asking builds them, and only them
  if (!town) { /* (a village of its own, only what is near the middle built: this World's has all) */
    const { RealScenery } = await import('../../src/realBuildings.js'), own = (value) => ({ value, writable: true }), kern = W.ground.kern, W2 = Object.create(W, { kern: own(null), windowMats: own([]), startAt: own([0, 0]), later: own([]), building: own(null) }), S = { w: W2, view: 4500, chunkM: T.chunkM }; W2.building = new BuildingK(W2, { time: 10, moon: 5, weather: 'clear', start: [0, 0] }); townsOf(W2.building); RealScenery.prototype.buildBuildings.call(S, W.real.osm.buildings); W.ground.kern = kern;
    const V = S.grid, L = W.real.osm.buildings, n0 = V.parts.open; Object.defineProperty(H, 'grid', { value: V, configurable: true }); let hit = 0, walls = 0;
    for (let k = 0; k < 80; k++) { const f = L[Math.floor(R() * L.length)][6]; let x = 0, z = 0; for (let i = 0; i < f.length; i += 2) { x += f[i] * 2 / f.length; z += f[i + 1] * 2 / f.length; } const p = { x, y: W.heightAt(x, z) + 2, z }; walls += +(H.walls(x, z, 12).length > 0); hit += +(H.at(p, false) !== NOTHING); }
    add('chunks built because something came near, and only those', V.parts.open < n0 && V.parts.open > 0 && walls > 55 && hit > 30, `${n0} to do, now ${V.parts.open}; ${walls} of 80 with a wall by them, ${hit} inside something`); delete H.grid; H.look(); H.at({ x: 0, y: 1e4, z: 0 }, false); /* (told of its own again before the other goes) */ V.free(); W2.building.end();
  }
  // buildings
  const E = [...G.values()].flat(), high = E.filter((e) => e[3] > 4), picked = high.filter((_, i) => i % Math.ceil(high.length / 4000) === 0); /* (evenly spread, not drawn: of New York's 38,000, 7.5% have nothing at the middle of their box (L- and U-shaped); 500 drawn came near a tenth by chance) */
  { let in_ = 0, over = 0, walls = 0; for (const e of picked) { const b = box(e), top = e[1] + e[3]; in_ += +(H.at({ x: b.x, y: e[1] + e[3] / 2, z: b.z }, false) >= WALL); over += +(H.at({ x: b.x, y: top + 60, z: b.z }, false) === NOTHING); walls += +H.walls(b.x, b.z, Math.hypot(b.hl, b.hw)).length > 0 ? 1 : 0; }
    const n = picked.length; add('solid inside, nothing well over them, walls round them', n > 100 && in_ > n * 0.9 && over > n * 0.9 && walls > n * 0.95, `of ${n}: ${in_} solid, ${over} clear above, ${walls} with walls`); }
  { // what the echo is told of the walls (kern/enclosed.h): 8 m out from a building's side, that side to the right, there is a wall no farther than that; turned round it is to the left; high over it, nothing
    const E1 = W.ground.kern.E, round = (x, y, z, rx, rz) => [...new Float64Array(E1.memory.buffer, E1.sndRound(x, y, z, rx, rz), 4)]; let n = 0, right = 0, left = 0, above = 0, shut = 0, just = 0;
    for (const e of picked) { if (e[3] < 8) continue; const b = box(e), x = b.x + b.ux * (b.hl + 8), z = b.z + b.uz * (b.hl + 8), y = e[1] + 3; if (H.at({ x, y, z }, false) !== NOTHING) continue; n++; const r = round(x, y, z, -b.ux, -b.uz), l = round(x, y, z, b.ux, b.uz), up = round(x, e[1] + 900, z, b.ux, b.uz); right += +(r[3] > 0 && r[3] < 8.1); left += +(l[2] > 0 && l[2] < 8.1); just += +(Math.abs(r[3] - 8) < 0.1); above += +(!up[1] && !up[2] && !up[3]); shut += r[1]; }
    add('the echo knows how far the walls are, on which side', n > 100 && right === n && left === n && just > n * 0.2 && above === n, `of ${n}: ${right} to the right, ${left} to the left (${just} just 8 m), ${above} with nothing high over them; shut in ${(shut / n).toFixed(2)} on average`); }
  const raceway = W.loc.city ? LM.boxes.filter((b) => Math.hypot(b[0] - 9373.6, b[2] - 17730.4) < 230 || (b[8] < 0.5 && (Math.abs(b[3] - 21) < 0.01 || Math.abs(b[3] - 2.8) < 0.01))).length : 0; /* (kern/raceway.h solids, its floodlights all round the laps: suite raceway) */
  if (W.loc.city) add('the bridges\' towers, the Statue of Liberty and the landmarks with models of their own stand', LM.boxes.length === W.real.bridges.boxes.length + 3 + Object.values(landmarkModels()).reduce((n, m) => n + m.solids.length, 0) + raceway && LM.boxes.length > 20, `${LM.boxes.length} boxes`); // (kern/landmarks.h)
  if (LM?.boxes.length) { let k = 0; const L = some(LM.boxes, 100); for (const b of L) k += +(H.at({ x: b[0], y: b[1] + b[3] / 2, z: b[2] }, false) !== NOTHING); add('landmarks are solid', k > L.length * 0.9, `${k} of ${L.length}`); }
  // the pad (and a rocket's stand on it), helipads, marina
  const P = W.pad, A = W.helipads, M = W.marina, solid = (x, y, z) => +(H.at({ x, y, z }, false) !== NOTHING);
  const unmap = (f, u, w) => { const [ou, ow] = f(0, 0), [xu, xw] = f(1, 0), [zu, zw] = f(0, 1), a = xu - ou, b = zu - ou, c2 = xw - ow, d = zw - ow, det = a * d - b * c2; return [((u - ou) * d - (w - ow) * b) / det, ((w - ow) * a - (u - ou) * c2) / det]; };
  { const { makePresets } = await import('../../src/design.js'); for (const stand of [false, true]) { P.setStand(stand ? makePresets().find((d) => d.name === 'Rocket') : null); let k = 0, clear = 0; const L = padOf(W).solids; for (const s of L) { const x = P.x + s.lx * P.cs + s.lz * P.sn, z = P.z - s.lx * P.sn + s.lz * P.cs; k += solid(x, (s.y0 + s.y1) / 2, z); clear += 1 - solid(x, s.y1 + 300, z); } add(`the launch pad${stand ? ', a rocket\'s stand on it' : ''}`, L.length > 0 && k === L.length && clear === L.length, `${k} solid and ${clear} clear above, of ${L.length}`); } P.setStand(null); }
  if (A?.pads.length) { let k = 0, n = 0; for (const q of A.pads.map((p) => ({ ...deckOf(W, p), solids: deckSolids(p) }))) for (const s of q.solids) { const [x, z] = unmap((a, b) => q.local(a, b), (s.u0 + s.u1) / 2, (s.w0 + s.w1) / 2); n++; k += solid(x, (s.y0 + s.y1) / 2, z); } add('the helipads', n > 0 && k === n, `${k} of ${n}`); }
  if (M) { let k = 0; const Q = quayOf(W), L = quaySolids(W); for (const s of L) { const [x, z] = unmap((a, b) => Q.L(a, b), s.lx, s.lz); k += solid(x, (s.y0 + s.y1) / 2, z); } add('the marina', L.length > 0 && k === L.length, `${k} of ${L.length}`); }
  // the forest: hit, felled; all up again after a restart
  if (c.id === 'islands' || !town) {
    const at = W.landStart('park')?.pos ?? { x: W.runway.x, y: 0, z: 0 }; stepping(() => { for (let k = 0; k < 60; k++) { W.flora.update(at, 100); if (!W.flora.grove.left(400)) break; } });
    const stems = H.trunks(at.x, at.z, 600).filter((t) => t[4] > 3).slice(0, 300), points = stems.map(([x, y, z, , h]) => ({ x, y: y + h * 0.4, z })), standing = () => points.filter((p) => H.at(p) === TREE).length;
    const n0 = standing(); let felled = 0; for (const p of points.slice(0, 100)) felled += +H.fell(p); const n1 = standing(), count = H.felled; H.reset(); add('trees are hit, knocked down, and up again after a restart', n0 > 100 && felled > 50 && count === felled && n1 < n0 && H.felled === 0 && standing() === n0, `${stems.length} trunks, ${n0} hit; ${felled} felled (${count} counted), ${n1} left; then ${standing()}, ${H.felled} down`);
  }
  // buildings knocked about: holes, walls as high as what's left, heights back
  D.fx = new Effects({ world: W }); const hit = some(E.filter((e) => e.dk && !e.fixed && !e.through && e[3] > 9 && e[3] < 60), 24).filter((e, i, L) => L.indexOf(e) === i), was = E.map((e) => e[3]), ev = [], K = H.E;
  const blows = (share) => { for (const e of hit) { const B = D.get(e), b = B.ob, s = D.state(B); D.damage(B, s.hp * share, { x: b.x + b.ux * b.hl * 0.98, y: s.y0 + (s.y1 - s.y0) * 0.5, z: b.z + b.uz * b.hl * 0.98 }, { x: -b.ux, y: 0, z: -b.uz }); } };
  const open = () => { let n = 0; for (const e of hit) { const b = box(e); for (let k = 0; k < 60; k++) { K.areset(); n += +(K.hiOpen(e.k, b.x + b.ux * b.hl * 0.95 + (R() - 0.5), e[1] + Math.max(e[3], 6) * R(), b.z + b.uz * b.hl * 0.95 + (R() - 0.5) * 2) !== 0); } } return n; };
  const n0 = open(); blows(0.3); const n1 = open(); add('a blow opens a hole, and there is none before', n0 === 0 && n1 > 30, `${n0} open, then ${n1}`);
  blows(3); for (let f = 0; f < 400; f++) { ev.length = 0; D.update(1 / 60, D.fx, { x: hit[0][0], y: 100, z: hit[0][2] }, ev); }
  const low = hit.filter((e) => e[3] < was[E.indexOf(e)] - 1).length; add('some brought down', hit.length > 8 && low > 4 && H.lowered >= low, `${low} of ${hit.length}, ${H.lowered} lowered`);
  add('...their ruins still have walls', hit.filter((e) => H.walls(box(e).x, box(e).z, 25).length).length > hit.length * 0.9, `${hit.length}`);
  // a tile dropped with a ruin in it, and back
  const tile = town && W.towns.city; if (tile) {
    const HT = tile.city.hdr.tiles, t = [...HT.keys()].filter((k) => !isIn(tile, k) && HT[k][4] > 100).sort((a, b) => Math.hypot(HT[a][0] - 20, HT[a][1] - 20) - Math.hypot(HT[b][0] - 20, HT[b][1] - 20))[0], before = new Set([...G.values()].flat().map((e) => e.no)) /* (its own number: a place in the list is used again once its tile has gone, and after enough flying about every new one had an old one's, #894) */, size = G.size; settle(W, ...middle(tile, t)); bring(tile, t, stepping); const mine = [...G.values()].flat().filter((e) => !before.has(e.no) && e.tile && e.dk && !e.fixed && e[3] > 7), e = mine[Math.floor(mine.length / 2)], b = e && box(e), key = e?.dk, full = e?.[3];
    add('a tile come in', G.size > size && mine.length > 20, `${G.size - size} boxes, ${mine.length} new ones to choose from`); if (e) {
      const B = D.get(e); D.damage(B, D.state(B).hp * 3, { x: b.x + b.ux * b.hl * 0.98, y: e[1] + e[3] * 0.4, z: b.z + b.uz * b.hl * 0.98 }, { x: -b.ux, y: 0, z: -b.uz }); for (let f = 0; f < 400; f++) { ev.length = 0; D.update(1 / 60, D.fx, { x: b.x, y: 100, z: b.z }, ev); } const cut = e[3], m = H.lowered; away(tile, stepping); add('...gone, its ruin forgotten with it', H.lowered < m, `${m} lowered, now ${H.lowered}`);
      bring(tile, t, stepping); const again = G.find(b.x, b.z, key), h = again >= 0 ? G.entry(again)[3] : NaN; add('...back, the ruin still one', cut < full - 1 && Math.abs(h - cut) <= 0.01, `${h} high, ${cut} before it went, ${full} whole`);
      D.reset(); add('...whole after a restart', G.entry(again)[3] === full, `${G.entry(again)[3]}, not ${full}`); away(tile, stepping); }
  }
  D.reset(); const wrong = hit.filter((e) => e[3] !== was[E.indexOf(e)]); add('all as high as they were after a restart, with no holes', !wrong.length && H.lowered === 0 && open() === 0, `${wrong.length} are not; ${H.lowered} lowered`); return out;
}
