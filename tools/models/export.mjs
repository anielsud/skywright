// A part as a .glb file, to open in a 3D tool (made.mjs, tools/models/made/README.md):
//   node --import ./tools/test/node/setup.mjs tools/models/export.mjs ck_heli [detail: 2] [file: tools/models/made/ck_heli.2.glb]
import { existsSync, writeFileSync } from 'node:fs';
import { listen } from './encode.mjs';
listen();
const { MODELS } = await import('./parts/index.mjs'), { madeFile, toGlb } = await import('./made.mjs'), [id, detail = '2', to] = process.argv.slice(2);
if (!MODELS[id]) { console.error(`which part? one of: ${Object.keys(MODELS).join(' ')}`); process.exit(1); }
const f = to || madeFile(id, detail); if (existsSync(f)) { console.error(`${f} is there already: give another name`); process.exit(1); }
const b = toGlb(MODELS[id](0xd1d5d9, +detail), 0xd1d5d9); writeFileSync(f, b); console.log(`${f}, ${(b.length / 1e3).toFixed(0)} KB`);
