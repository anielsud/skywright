// Node suite: the situations probes start from (node/scenes.mjs) are what they say they are, so that whoever takes one can trust it.
import * as S from './node/scenes.mjs';
export const nodeSuite = { files: ['tools/test/node/scenes.mjs', 'tools/test/node/probe.mjs', 'tools/test/eye.js', 'tools/test/roadcheck.js', 'kern/made.h', 'src/aircraft.js'], headless: true };
export const cases = () => [{ id: 'wrecked', cost: 1 }, { id: 'in a tunnel', world: 'lauterbrunnen', cost: 2 }];
export async function runCase(c) {
  if (c.id === 'wrecked') return S.WRECKS.map((how) => {
    const ac = S.wreck(S.make('Dune Buggy', 'sim'), S.flat(), how), gone = ac.parts.filter((p) => p.gear && !p.alive).length, up = ac.up.y; ac.end();
    return { name: how, ok: !ac.dead && (how === 'wheels off' ? gone > 0 : how === 'on its roof' ? up < -0.5 : Math.abs(up) < 0.8), why: `${gone} gone, up ${up.toFixed(2)}` };
  });
  const { worldAt } = await import('./node/world.mjs'), { world } = await worldAt('lauterbrunnen'); let n = 0, off = 0;
  const r = await S.tunnel(world, 'lauterbrunnen', { T: 10, each: ({ ac, floor, inside }) => { if (inside) { n++; off = Math.max(off, Math.abs(ac.x.y - floor)); } } }); r.ac.end();
  return [{ name: 'the car drives inside, on the floor', ok: n > 200 && off < 2.5, why: `${n} steps inside, at most ${off.toFixed(2)} m off the floor` }];
}
