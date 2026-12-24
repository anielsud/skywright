// A part as a .glb file, to open in a 3D tool (made.mjs, tools/models/made/README.md):
//   node --import ./tools/test/node/setup.mjs tools/models/export.mjs ck_heli [detail: 2] [file: tools/models/made/ck_heli.2.glb]
//   a plant (plants.mjs): ... export.mjs nyc_oak_1 [near or far: near] [file]; "plants" lists them
import { existsSync, writeFileSync } from 'node:fs';
import { listen } from './encode.mjs';
listen();
const { MODELS } = await import('./parts/index.mjs'), { madeFile, toGlb } = await import('./made.mjs'), [id, detail = '2', to] = process.argv.slice(2);
if (id === 'plants' || /^[a-z]+_[a-z]+_\d+$/.test(id || '') && !MODELS[id]) {
  const { PLACES, plantFile, plantGlb, plantsOf } = await import('./plants.mjs');
  if (id === 'plants') { for (const p of PLACES) console.log(plantsOf(p).map((P) => P.name).join(' ')); process.exit(0); }
  const place = id.split('_')[0], form = process.argv[3] || 'near', P = PLACES.includes(place) && plantsOf(place, id)[0], f = to || plantFile(id, form);
  if (!P || !['near', 'far'].includes(form)) { console.error('no such plant, or not near or far: "export.mjs plants" lists them'); process.exit(1); } if (existsSync(f)) { console.error(`${f} is there already: give another name`); process.exit(1); }
  const b = plantGlb(P, form); writeFileSync(f, b); console.log(`${f}, ${(b.length / 1e3).toFixed(0)} KB`); process.exit(0);
}
if (!MODELS[id]) { console.error(`which part? one of: ${Object.keys(MODELS).join(' ')}`); process.exit(1); }
const f = to || madeFile(id, detail); if (existsSync(f)) { console.error(`${f} is there already: give another name`); process.exit(1); }
const b = toGlb(MODELS[id](0xd1d5d9, +detail), 0xd1d5d9); writeFileSync(f, b); console.log(`${f}, ${(b.length / 1e3).toFixed(0)} KB`);
