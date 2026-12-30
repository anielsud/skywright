// The ground a place levels for its stunt park (World.stuntPlan.pads) is as level in the map's stored squares: those are baked apart from the game, of heights that know nothing of what it builds there.
// (New York's once stood up to 1.2 m over the park's floor, and a car starting on it fell out of the loop.)
import { worldAt, settle } from './node/world.mjs';
import { LOCATIONS } from '../../src/world.js';

export const nodeSuite = { files: ['kern/placeSites.h', 'kern/field.cpp', 'kern/squares.h', 'kern/world.h', 'kern/bare.h', 'src/stuntSite.js', 'src/squares.js', 'src/world.js', 'assets/real/*/squares.json', 'tools/test/padground.js'], headless: true };
export const cases = () => Object.values(LOCATIONS).filter((l) => l && !l.hidden && l.stunts && !l.stunts.atJump).map((l) => ({ id: l.id, world: l.id, cost: 3 })); // (not the canyon's: its pads run out to the rim, cliff and all)

const OFF = 0.1, RIM = 30; // (m: the ground may be so far off the pad's level; a pad goes this far out past the park that stands on it, kern/sitePlans.h FLAT, and there a road may pass)
export async function runCase(c) {
  const { world: W } = await worldAt(c.id), out = [];
  for (const [i, p] of W.stuntPlan.pads.entries()) {
    const bad = []; let n = 0, worst = 0;
    for (let a = -1; a <= 1; a += 0.1) { settle(W, p.x + a * p.hx * p.c, p.z - a * p.hx * p.s);
      for (let b = -1; b <= 1; b += 0.1) { const u = a * (p.hx - RIM), v = b * (p.hz - RIM), x = p.x + u * p.c + v * p.s, z = p.z - u * p.s + v * p.c, d = W.groundAt(x, z).h - p.h; n++; worst = Math.max(worst, Math.abs(d)); if (Math.abs(d) > OFF) bad.push(`${d.toFixed(2)} at ${x.toFixed(0)}, ${z.toFixed(0)}`); } }
    out.push({ name: `${c.id}: the ground is level at stunt pad ${i + 1}`, ok: !bad.length, why: `${bad.length} of ${n} places are off its ${p.h} m, by up to ${worst.toFixed(2)}: ${bad.slice(0, 4).join('; ')}` });
  }
  settle.clear(W); return out;
}
