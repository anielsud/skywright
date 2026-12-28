// Node suite: the ground round the camera (kern/closeup.h, src/closeUpK.js): under a camera low over ground that is no square's the two squares
// are there, whole, with the ground that's driven on; high up the detail is put away; a move works out only the new heights.
import { nodeWorld } from './node/world.mjs';
import { mulberry32 } from '../../src/noise.js';
export const nodeSuite = { files: ['kern/closeup.h', 'kern/ground.h', 'kern/game.cpp', 'src/closeUpK.js', 'src/world.js', 'tools/test/closeupk.js'], headless: true };
export const cases = () => [{ id: 'islands low', place: 'islands', tier: 'low', cost: 5 }];

export async function runCase({ id, place, tier }) {
  const out = [], ok = (name, good, why = '') => out.push({ name: `${id}: ${name}`, ok: !!good, why: String(why) });
  const { world: W } = await nodeWorld(place, tier);
  const N = W.near, D = N.size[1], R = mulberry32(9), bad = [], E = W.squares.E, at4 = (x) => Math.floor(x / 400), is = (a, c) => E.squareState(a, c) >= 0, near = (x, z, n) => { let k = 0; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) k += is(at4(x) + i, at4(z) + j); return k; }; let off = 0, seen = 0; /* (which 400 m squares there are) */
  const over = (x, z, up) => ({ x, y: W.sampleGrid(x, z) + up, z });
  const whole = (q, name, at) => { const P = q.array(0), I = q.array(2), b = q.box; if (!q.shown) return bad.push(`${name} not shown at ${at}`); if (!P.every(Number.isFinite) || !I.length || I.some((i) => i * 3 >= P.length) || !(b[2] > b[0] && b[3] > b[1])) bad.push(`${name} broken at ${at}`); };
  for (let k = 0; k < 12; k++) {
    let p; do p = [0, 0].map(() => (R() - 0.5) * 1.6 * W.half); while (near(...p, 2)); const c = over(...p, 3), at = p.map(Math.round).join(); N.update(c); whole(N.patch, 'the patch', at); whole(N.detail, 'the detail', at);
    const P = N.detail.array(0); if (N.detail.shown) for (let i = 0; i < (D + 1) * (D + 1) * 3; i += 3) if (Math.hypot(P[i] - c.x, P[i + 2] - c.z) < 30) { seen++; off = Math.max(off, Math.abs(P[i + 1] - W.heightAt(P[i], P[i + 2]))); }
  }
  ok('both squares under a camera low over the ground where no square is, whole', !bad.length, bad.slice(0, 3).join('; '));
  ok('the ground seen is the ground driven on', seen > 100 && off < 0.05, `${off.toFixed(3)} m apart at most, ${seen} points`);
  N.update(over(400, -300, 3)); let x = 400, most = 0; const step = N.size[2] * D / 14; for (let i = 0; i < 20; i++) { x += step; const was = N.detail.ver; N.update(over(x, -300, 3)); if (N.detail.ver !== was) most = Math.max(most, N.worked); }
  ok("a move works out only what it hasn't got", most > 0 && most < 0.36 * (D + 1) ** 2 + 16 * (D + 1), `${most} of ${(D + 1) ** 2} heights`);
  { let a = 0, c = 0; do a = at4((R() - 0.5) * W.half), c = at4((R() - 0.5) * W.half); while (near(a * 400, c * 400, 1) < 9); N.update(over(a * 400 + 200, c * 400 + 200, 3)); ok('over the squares the detail is put away: they draw it', N.patch.shown && !N.detail.shown); }
  N.update(over(400, -300, 600)); ok('high up the detail is put away', !N.detail.shown);
  return out;
}
