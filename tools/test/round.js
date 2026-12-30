// Node suite: the land round a city (its squares that lie outside it: the index's `land`, kern/squares.h Slot 16), drawn in one with the city's own.
//   index      the land's squares are some of those there are; the page and the game know them for it, and no other
//   ways       every lane and turn near the line between the two leads to one that begins or ends at that very cm, whichever side it is on; lanes go over it both ways
//   driven     cars drive over the George Washington Bridge from the land into the city and back; as many cars about on either side as there are to be
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const nodeSuite = { files: ['kern/placeExtra.h', 'kern/squares.h', 'kern/squareRun.h', 'kern/driving.h', 'src/squares.js', 'tools/bake/squares_index.mjs'], headless: true };
const DIR = fileURLToPath(new URL('../../assets/real/nyc/', import.meta.url)), have = () => existsSync(DIR + 'squares/n');
export const cases = () => (have() ? [{ id: 'index' }, { id: 'ways', cost: 6 }, { id: 'driven', cost: 10 }] : []);
const key = (a, c) => a + '_' + c, pairs = (L) => { const o = []; for (let i = 0; i < (L || []).length; i += 2) o.push([L[i], L[i + 1]]); return o; };

export async function runCase(c) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${c.id}: ${name}`, ok: !!good, why: good ? '' : String(why) }), J = JSON.parse(readFileSync(DIR + 'squares.json', 'utf8')), there = new Set(pairs(J.n).map((p) => key(...p))), land = new Set(pairs(J.land).map((p) => key(...p)));
  if (c.id === 'index') {
    ok('there is land round the city, all of it squares there are', land.size > 1000 && [...land].every((k) => there.has(k)), [land.size, ...[...land].filter((k) => !there.has(k)).slice(0, 5)]);
    const { squaresAt, nodeWorld } = await import('./node/world.mjs'), { world: w } = await nodeWorld('nyc', 'low'); try { const Q = w.squares, bad = [...there].filter((k) => { const [a, c1] = k.split('_').map(Number); return (Q.is[(c1 - Q.c0) * Q.na + a - Q.a0] & 17) !== (land.has(k) ? 17 : 1); }); ok('the page knows them for it, and no other', !bad.length, bad.slice(0, 5)); await squaresAt(w, ...pairs(J.land)[0].map((v) => v * 400 + 200)); ok('one of them comes in', !Q.lost.length, Q.lost); } finally { w.dispose(); }
    return out;
  }
  if (c.id === 'ways') {
    const { read } = await import('./fixtures/ways.js'), all = new Set(pairs(J.t).map((p) => key(...p))), W = new Map(), of = (k) => { let r = W.get(k); if (r === undefined) { r = all.has(k) ? read(readFileSync(`${DIR}squares/t/${k}.gz`)) : null; W.set(k, r); } return r; }, meet = (p, q) => p && q && p.every((u, e) => Math.abs(u - q[e]) < .006);
    const bad = [], near = new Set(); for (const k of land) { const [a, c1] = k.split('_').map(Number); for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const b = key(a + i, c1 + j); if (there.has(b) && !land.has(b)) for (const q of [k, b]) if (all.has(q)) near.add(q); } } let to = 0, back = 0, n = 0;
    for (const k of near) { const r = of(k), [a, c1] = k.split('_').map(Number), v = r.v, at = (sq) => key(a + (sq % 3) - 1, c1 + Math.floor(sq / 3) - 1); let o = 0; v.l_nnext.forEach((m, i) => { for (let e = 0; e < m; e++, o++) { const q = at(v.n_sq[o]); if (!there.has(q)) continue; /* (the map ends there) */ n++; if (!meet(r.lanes[i].at(-1), of(q)?.lanes[v.n_lane[o]]?.[0])) bad.push(`${k} lane ${i} -> ${q}`); if (land.has(k) && !land.has(q)) to++; if (!land.has(k) && land.has(q)) back++; } }); r.turns.forEach((p, i) => { if (!there.has(at(v.t_from_sq[i])) || !there.has(at(v.t_to_sq[i]))) return; if (!meet(p[0], of(at(v.t_from_sq[i]))?.lanes[v.t_from[i]]?.at(-1)) || !meet(p.at(-1), of(at(v.t_to_sq[i]))?.lanes[v.t_to[i]]?.[0])) bad.push(`${k} turn ${i}`); }); }
    ok('lines meet at the very cm', n > 0 && !bad.length, `${bad.length} of ${n}: ${bad.slice(0, 6)}`); ok('lanes go over the line, both ways', to > 20 && back > 20, [to, back]); return out;
  }
  const { nodeWorld, squaresAt } = await import('./node/world.mjs'), { world: w } = await nodeWorld('nyc', 'low'), { Vehicles } = await import('../../src/vehicles.js'); try {
    await squaresAt(w, -9950, -3600); const V = new Vehicles({ add() {}, remove() {} }, w, 0), K = V.K, cam = { x: -9950, y: 90, z: -3600 }, was = new Map(); let into = 0, outOf = 0, far = 0; try { for (let i = 0; i < 3000; i++) { w.t += .1; V.update(.1, cam); for (const q of K.driven()) { if (Math.abs(q.z + 3620) > 120) continue; const s = q.x < -9985 ? -1 : q.x > -9900 ? 1 : 0, p = was.get(q.i); if (q.y < 55) far++; if (s && p && s !== p.s && Math.abs(q.x - p.x) < 200) { if (s > 0) into++; else outOf++; } if (s) was.set(q.i, { s, x: q.x }); } } ok('cars go over the bridge into the city', into > 0, [into, outOf]); ok('and out of it', outOf > 0, [into, outOf]); console.log(`  ${into} into the city, ${outOf} out of it in five minutes`); } finally { V.dispose(); }
    /* as many cars near one in the land as when so many drove on its old roads (52 here at Low, 23), and the city's as many as ever (414) */ for (const [name, x, z, least, most] of [['Fort Lee', -11000, -3400, 30, 110], ['a town', -12500, 1500, 10, 50], ['the city', -6100, 6300, 330, 500]]) { await squaresAt(w, x, z); const U = new Vehicles({ add() {}, remove() {} }, w, 0); try { for (let i = 0; i < 600; i++) { w.t += .1; U.update(.1, { x, y: 90, z }); } const n = U.K.driven().filter((q) => Math.hypot(q.x - x, q.z - z) < 800).length; ok(`cars about: ${name}`, n >= least && n <= most, `${n}, not ${least} to ${most}`); } finally { U.dispose(); } }
  } finally { w.dispose(); } return out;
}
