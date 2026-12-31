// Paints alike are one material whichever works painted them (src/built.js ALIKE): a works that fills up hands over to another in the middle of a marina's boats, and what was painted in both
// would be drawn apart. And only those alike: each paint's material is what it would have been, made for it alone.
import { Built } from '../../src/built.js';
import { works } from '../../src/worksK.js';

export const nodeSuite = { files: ['src/built.js', 'src/worksK.js', 'src/paints.js', 'kern/build/coat.h', 'tools/test/alikek.js'], headless: true };
export const cases = () => [{ id: 'two works, one paint', cost: 2 }];
const paints = (d) => { const B = new Built(d, { crew: false, detail: 0, lump: 1 }); B.pieces(); const L = new Map([...B.mats].map(([, m]) => [m.uuid, m])); B.end(); return L; };
const look = (m) => JSON.stringify([m.type, m.name, m.color?.toArray(), m.emissive?.toArray(), m.roughness, m.metalness, m.opacity, m.side, m.map?.uuid, m.look?.finK, m.look && Object.keys(m.look).sort()]);
export async function runCase(c, { presets }) {
  const out = [], ok = (name, good, why = '') => out.push({ name, ok: !!good, why: String(why) });
  for (const name of ['Fireboat', 'Speedboat', 'Viper', 'Dirt Bike']) {
    const d = presets.find((p) => p.name === name), a = paints(d), E = works(); E.given = () => 1e9; const F = works(), b = paints(d); /* (full: another takes over) */
    ok(`${name}: painted again in another works, the same materials`, F !== E && a.size > 3 && b.size === a.size && [...b.keys()].every((k) => a.has(k)), `${[...b.keys()].filter((k) => a.has(k)).length} of ${a.size}, ${F === E ? 'one works' : 'two'}; ${d.parts.length} parts, ${E.given()} given; ${[...a.values()].map(look).join(' ').slice(0, 600)}`);
    const by = new Map(); for (const m of a.values()) by.set(look(m), (by.get(look(m)) || 0) + 1); ok(`${name}: and no two of them look the same`, [...by.values()].every((n) => n === 1), JSON.stringify([...by].filter(([, n]) => n > 1)).slice(0, 300));
  }
  const V = presets.find((p) => p.name === 'Viper'), L = ['', 'racing'].map((livery) => paints({ ...V, livery })), red = paints({ ...V, parts: V.parts.map((p) => ({ ...p, color: 0xff0000 })) }); void L;
  ok('another colour is another material', [...red.keys()].some((k) => !L[0].has(k)), `${red.size}`); return out;
}
