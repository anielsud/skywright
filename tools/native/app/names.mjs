// The materials the frame draws with: each one's number (kern/mats.h) and its parameters' names by number, from the page's own table (src/gfx/matNames.js), as C++.
//   node tools/native/app/names.mjs OUTPUT... > names.h
import { matNo, paramsOf } from '../../../src/gfx/matNames.js';
const N = process.argv.slice(2), most = Math.max(...N.map((n) => paramsOf(n).length)) + 1, L = N.map((n) => `  { "${n}", ${matNo(n)}, { ${paramsOf(n).map(([p, k]) => `{ "${p}", ${k} }`).join(', ')} } },`);
console.log(`#pragma once\nstruct MaterialName { const char* name; int number; struct { const char* name; int number; } params[${most}]; };\nstatic const MaterialName MATERIALS[] = {\n${L.join('\n')}\n};`);
