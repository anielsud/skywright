// The stock boats' analysis (design.js analyze: is it a boat, its waterline), worked out here once and kept in
// src/stockBoats.js, so a flight's marina doesn't (marina.js: analyze is ~0.1-0.4 s a boat on a tablet, one frame each).
// Keyed by the design's text (stockKey): a stock design that changes misses the table and is analysed in the game, and
// tools/test/bakekeys.js fails until this is run again:
//   node --import ./tools/test/node/setup.mjs tools/bake/stockboats.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makePresets, analyze } from '../../src/design.js';
import { PARTS } from '../../src/parts.js';
import { stockKey } from '../../src/stockBoats.js';

export function stockBoatTable() {
  const out = {};
  for (const d of makePresets()) { if (!d.parts.some((p) => PARTS[p.id]?.boatHull)) continue; const a = analyze(d); out[stockKey(d)] = { name: d.name, boat: !!a.boat, waterline: a.waterline ?? 0 }; }
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const T = stockBoatTable(), f = fileURLToPath(new URL('../../src/stockBoats.js', import.meta.url));
  const src = (await import('node:fs')).readFileSync(f, 'utf8').replace(/export const STOCK_BOATS = \{[\s\S]*?\n\};/, 'export const STOCK_BOATS = {\n' + Object.entries(T).map(([k, v]) => `  '${k}': ${JSON.stringify(v)},`).join('\n') + '\n};');
  writeFileSync(f, src); console.log(`${Object.keys(T).length} stock hull designs written to src/stockBoats.js`);
}
