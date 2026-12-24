// kern/build/tags.h: the numbers of what a stored part says of itself (table.mjs LAYOUT, YES), for the compiled code. node --import ./tools/test/node/setup.mjs tools/models/tags.mjs
import { writeFileSync, readFileSync } from 'node:fs';
import { TAGS, YES } from './table.mjs';
import { CATS, ENGINES, KIT, WORDS } from '../../src/paints.js';
const up = (k) => k.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase(), list = (p, A, f = (k, i) => `${p}${up(k)} = ${i}`) => `enum : i32 { ${A.map(f).join(', ')} };`;
export const text = () => `// Made by tools/models/tags.mjs from tools/models/table.mjs and src/paints.js: change those.\n#pragma once\nnamespace build {\n// what a part says of a node of its own (model.h Says)\n${list('T_', TAGS)}\n// what is only yes, a bit each\n${list('Y_', YES, (k, i) => `Y_${up(k)} = 1 << ${i}`)}\n// a part's kind\n${list('C_', CATS)}\n// an engine's\n${list('E_', ENGINES.map((w) => w || 'none'))}\n// the paints a step asks for by itself (src/paints.js KIT)\n${list('KIT_', KIT.map(([n]) => n))}\n// names a step looks for\n${list('W_', WORDS.map((w) => (w === 'none' ? 'none_' : w || 'none')))}\n}\n`;
const file = new URL('../../kern/build/tags.h', import.meta.url); if (process.argv[1]?.endsWith('tags.mjs')) writeFileSync(file, text()); export const current = () => readFileSync(file, 'utf8') === text();
