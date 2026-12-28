/* Node suite: everything a World holds is drawn. The render core draws only what a layer (src/gfx/layers) asks it to: each thing under the World's group (nothing in it says what
   it shows any more: the C++ has that) must be named in one of the layers, by its own name or by where the World keeps it. (New York's helipads were missed so: helicopters stood on nothing.) */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { worldAt } from './node/world.mjs';
import { shown } from '../../src/place.js';

const DIR = fileURLToPath(new URL('../../src/gfx/layers/', import.meta.url));
export const nodeSuite = { files: ['src/**', 'tools/test/drawn.js'], headless: true };
export function cases() { return ['islands', 'canyon', 'nyc', 'lauterbrunnen'].map((world) => ({ id: world, world, cost: 4 })); }
// where a World keeps an object: its property, or its part's (two down): 'marina', 'stunts'
function keeper(W, o) {
  for (const [k, v] of Object.entries(W)) { if (k === 'group' || !v || typeof v !== 'object') continue; if (v === o || v.group === o || v.mesh === o || Object.values(v).slice(0, 60).some((x) => x === o || (x && typeof x === 'object' && (x.group === o || (Array.isArray(x) && x.includes(o)))))) return k; }
  return '';
}
export async function runCase(c) {
  /* (index.js only lists the layers in words) */
  const text = readdirSync(DIR).filter((f) => f.endsWith('.js') && f !== 'index.js').map((f) => readFileSync(DIR + f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')).join('\n'), W = (await worldAt(c.world)).world, odd = [], held = new Set(); let n = 0;
  for (const o of W.group.children) { const at = keeper(W, o); if (!o.name && !at) continue; n++; held.add(o.name || at); /* (the runway's own planes and points: found by the airport's layers by their shape) */
    if (!(o.name && text.includes(o.name)) && !(at && new RegExp(`\\b(W|world|w)\\??\\.${at}\\b`).test(text))) odd.push(o.name || at); }
  const lost = ['flora', 'towns', 'destruction', 'pad', 'marina', 'tiles'].filter((k) => !held.has(k)); /* (what every place holds) */
  /* (from high up the near things aren't drawn; back down they are: World.highHide) */
  const near = [['trees', W.flora.group], ['launch pad', W.pad?.group], ['marina', W.marina?.group], ['helipads', W.helipads && { visible: true, get high() { return W.high; } }]].filter(([, g]) => g), at = (y) => { W.highHide({ position: { y } }); return near.filter(([, g]) => shown(g)).map(([n]) => n); }, up = at(20000), down = at(100);
  return [{ name: `${c.world}: near things not drawn from high up, drawn again below`, ok: !up.length && down.length === near.length, why: `drawn from 20 km: ${up.join(', ') || 'none'}; from 100 m: ${down.join(', ')}` }, { name: `${c.world}: a layer draws everything the World holds`, ok: !odd.length && !lost.length, why: lost.length ? `not held: ${lost.join(', ')}` : odd.length ? `not drawn: ${odd.join(', ')}` : `${n} things` }];
}
