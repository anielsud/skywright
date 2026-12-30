// Node suite: New York's landmarks that are models of their own (tools/models/landmarks/, kern/landmarks.h): the file has what the builders make, each stands on the ground as the streets' squares have it, where it says, with the
// city's own building there left out and something solid in its place; the Cyclone's train keeps to its track.
import { readFileSync } from 'node:fs';
import { landmarkModels } from '../models/placeModels.mjs';
export const nodeSuite = { files: ['kern/landmarks.h', 'kern/clear.h', 'kern/places.h', 'kern/cityBuild.h', 'kern/placeExtra.h', 'tools/models/landmarks/**', 'tools/test/landmarks.js', 'assets/models/places.bin.gz'], headless: true };
export const cases = () => [{ id: 'as they were made', cost: 1 }, { id: 'the train', cost: 1 }, { id: 'where they stand', world: 'nyc', cost: 5 }];
const numbers = (v) => v && typeof v === 'object' && (ArrayBuffer.isView(v) || (Array.isArray(v) && typeof v[0] === 'number'));
// where two models differ (a rounding of a sine from one computer to another is no difference)
function apart(a, b, at = '') {
  if (numbers(a) && numbers(b)) { if (a.length !== b.length) return `${at}: ${a.length} numbers, not ${b.length}`; for (let k = 0; k < a.length; k++) if (!(Math.abs(a[k] - b[k]) < 1e-3)) return `${at}[${k}]: ${a[k]}, not ${b[k]}`; return ''; }
  if (a && b && typeof a === 'object' && typeof b === 'object') { const K = [...new Set([...Object.keys(a), ...Object.keys(b)])]; for (const k of K) { const w = apart(a[k], b[k], `${at}.${k}`); if (w) return w; } return ''; }
  return a === b || (typeof a === 'number' && Math.abs(a - b) < 1e-6) ? '' : `${at}: ${a}, not ${b}`;
}
export async function runCase(c) {
  const out = [], ok = (name, yes, why = '') => out.push({ name, ok: !!yes, why: String(why) }), M = landmarkModels();
  if (c.id === 'as they were made') {
    const { LANDMARKS } = await import('../models/landmarks/index.mjs'); ok('the same landmarks', Object.keys(M).join() === Object.keys(LANDMARKS).join(), Object.keys(M).join(', '));
    for (const [name, make] of Object.entries(LANDMARKS)) {
      const L = make(), w = apart(L, M[name]); ok(`${name}: the model is what tools/models/landmarks/ makes`, !w, w); const near = L.parts.filter((p) => !p.near), n = near.reduce((s, p) => s + (p.paint?.length || 0) * 8 + (p.mesh?.pos.length || 0) / 9, 0), far = L.parts.filter((p) => !p.far), f = far.reduce((s, p) => s + (p.paint?.length || 0) * 8 + (p.mesh?.pos.length || 0) / 9, 0);
      const bad = L.parts.flatMap((p) => [p.rods, p.mesh?.pos, p.mesh?.nor, p.mesh?.col]).filter(Boolean).some((A) => !A.every(Number.isFinite)); ok(`${name}: every number is one, and no more than a landmark may cost`, !bad && n > 500 && n < 60000 && f < 12000, `at most ${Math.round(n)} triangles near, ${Math.round(f)} from afar`);
    } return out;
  }
  if (c.id === 'the train') {
    const { run, clock, apart: gap, step } = M.Cyclone, n = run.length / 3, all = n * gap; let steep = 0, low = 99, high = 0, jump = 0;
    for (let k = 0; k < n; k++) { const [a, b] = [k, (k + 1) % n].map((q) => run.slice(q * 3, q * 3 + 3)), flat = Math.hypot(b[0] - a[0], b[2] - a[2]); steep = Math.max(steep, Math.abs(b[1] - a[1]) / flat); jump = Math.max(jump, Math.abs(flat - gap)); low = Math.min(low, a[1]); high = Math.max(high, a[1]); }
    ok('the track: one round with no gap in it, over the ground', jump < 0.5 && low > 1.5 && high > 23 && high < 27, `${Math.round(all)} m, from ${low.toFixed(1)} to ${high.toFixed(1)} m up, steepest ${(Math.atan(steep) * 57.3).toFixed(0)} degrees`);
    let slow = 99, fast = 0; for (let k = 0; k + 1 < clock.length; k++) { const v = (clock[k + 1] - clock[k]) / step; slow = Math.min(slow, v); fast = Math.max(fast, v); } ok('the train always moves on, no faster than the real one', slow > 2 && fast < 27, `${slow.toFixed(1)} to ${fast.toFixed(1)} m/s`);
    const end = clock[clock.length - 1] - clock[0]; ok('it comes round to where it began', Math.abs(end - all) < fast * step + 1, `${end.toFixed(0)} of ${all.toFixed(0)} m in ${(clock.length * step).toFixed(0)} s`); return out;
  }
  const { worldAt, settle } = await import('./node/world.mjs'), { toLocal } = await import('../../src/realworld.js'), { NOTHING } = await import('../../src/hitsK.js'), { world: W } = await worldAt('nyc'), meta = JSON.parse(readFileSync(new URL('../../assets/real/nyc/meta.json', import.meta.url))), H = W.building ? (await import('../../src/worldK.js')).WorldK.of(W).hits : null, L = W.loc.city.landmarks;
  ok('each has a model, each model a place', L.map((l) => l.name).sort().join() === Object.keys(M).sort().join(), L.map((l) => l.name).join(', ')); const boxes = [...(W.towns.city || W.towns).grid.values()].flat().map((e) => W.destruct.box(e));
  for (const l of L) {
    const [x, z] = toLocal(meta, l.lat, l.lon); settle(W, x, z); const g = W.sampleGrid(x, z); ok(`${l.name}: on the ground`, Math.abs(g - l.y) < 0.3, `pinned at ${l.y} m, the ground is at ${g.toFixed(2)}`);
    let hit = 0, over = 0; const S = M[l.name].solids; for (const s of S) { hit += +(H.at({ x: x + s.x, y: l.y + (s.y0 + s.y1) / 2, z: z + s.z }, false) !== NOTHING); over += +(H.at({ x: x + s.x, y: l.y + 90, z: z + s.z }, false) === NOTHING); } ok(`${l.name}: solid, the sky over it clear`, hit === S.length && over === S.length, `${hit} and ${over} of ${S.length}`);
    const [x0, z0, x1, z1, r] = l.clear, inside = boxes.filter((b) => { const ax = x1 - x0, az = z1 - z0, q = ax * ax + az * az, px = b.x - x - x0, pz = b.z - z - z0, t = q ? Math.max(0, Math.min(1, (px * ax + pz * az) / q)) : 0; return Math.hypot(px - ax * t, pz - az * t) < r * 0.6; }); ok(`${l.name}: the building that was there isn't`, !inside.length, inside.map((b) => `${(b.x - x).toFixed(0)}, ${(b.z - z).toFixed(0)}`).join('; '));
  } return out;
}
