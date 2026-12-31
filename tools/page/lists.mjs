// The game's lists as the page shows them (src/page/lists.js), made of the game's own: so the page's screens load nothing of the game. After a change to a part's words or numbers, a stock vehicle, a place, a weather or a mode:
//   node --import ./tools/test/node/setup.mjs tools/page/lists.mjs          (--check: only says whether it's up to date; the suite `pagefiles` looks too)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FILE = fileURLToPath(new URL('../../src/page/lists.js', import.meta.url));
export async function lists() {
  const { PARTS, CATEGORIES, PAINTS } = await import('../../src/parts.js'), { makePresets } = await import('../../src/design.js'), { ROUND_EXTRAS } = await import('../../src/bench.js'), { LIVERIES } = await import('../../src/liveries.js');
  const { LOCATIONS, WEATHER } = await import('../../src/world.js'), { REALISM } = await import('../../src/aircraft.js'), { MODES } = await import('../../src/missions.js');
  const some = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== false)), map = (o, f) => Object.fromEntries(Object.entries(o).filter(([, v]) => v).map(([k, v]) => [k, f(v, k)]));
  const L = {
    PARTS: map(PARTS, (p, id) => some({ id, cat: p.cat, street: p.street, name: p.name, desc: p.desc, mass: p.mass, attach: p.attach, wing: !!p.wing, round: ROUND_EXTRAS.has(id), engine: p.engine && some({ type: p.engine.type, thrust: p.engine.thrust, ab: p.engine.ab, burn: p.engine.burn }) })),
    CATEGORIES, PAINTS, PRESETS: makePresets(), LIVERIES: Object.keys(LIVERIES),
    LOCATIONS: map(LOCATIONS, (l) => some({ id: l.id, name: l.name, desc: l.desc, hidden: !!l.hidden, credit: l.credit, waterPark: !!l.waterPark, evel: !!l.stunts?.evel, track: l.id === 'nyc', airports: l.airports, sights: l.sights?.map((s) => s[0]), rooftop: !!l.city?.helipads?.some((h) => h.start) })),
    WEATHER: map(WEATHER, (w) => ({ name: w.name })), REALISM, MODES,
  };
  const row = (v) => JSON.stringify(v), rows = (v) => (Array.isArray(v) ? (typeof v[0] === 'object' ? `[\n${v.map((x) => `  ${row(x)},\n`).join('')}]` : row(v)) : `{\n${Object.entries(v).map(([k, x]) => `  ${row(k)}: ${row(x)},\n`).join('')}}`);
  return `// Made by tools/page/lists.mjs from the game's own lists: don't edit. The parts' order is their numbers' (../benchWords.js)\nimport { number, saysOf } from '../benchWords.js';\n\n${Object.entries(L).map(([k, v]) => `export const ${k} = ${rows(v)};\n`).join('')}for (const id in PARTS) number(id);\nsaysOf((id) => PARTS[id]?.name);\n`;
}
export async function upToDate() { let now = ''; try { now = readFileSync(FILE, 'utf8'); } catch { /* not made yet */ } return now === await lists(); }
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) { const ok = await upToDate(); console.log(ok ? 'src/page/lists.js is up to date' : 'src/page/lists.js is out of date: node --import ./tools/test/node/setup.mjs tools/page/lists.mjs'); process.exit(ok ? 0 : 1); }
  const t = await lists(); writeFileSync(FILE, t); console.log(`src/page/lists.js: ${(t.length / 1024).toFixed(0)} KB`); process.exit(0);
}
