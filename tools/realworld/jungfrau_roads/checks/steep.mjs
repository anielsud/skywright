// steep.mjs: lanes' and turns' own segments steeper than 35 %
import { readdirSync, readFileSync } from 'node:fs'; const { read } = await import(process.env.HOME + '/Development/sw-loop/tools/test/fixtures/ways.js');
const D = process.env.HOME + '/Development/sw-loop/assets/real/lauterbrunnen/squares/t', L = []; let tot = 0, len = 0;
for (const f of readdirSync(D)) { const r = read(readFileSync(`${D}/${f}`)); for (const n of ['lanes', 'turns']) for (const p of r[n]) for (let k = 0; k + 1 < p.length; k++) { const a = p[k], b = p[k + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]), g = Math.abs(b[1] - a[1]) / l; len += l; if (l > .3 && g > .35) { tot += l; L.push([g, n, a.map((v) => +v.toFixed(1)), +l.toFixed(1)]); } } }
L.sort((a, b) => b[0] - a[0]); console.log(Math.round(len / 1000), 'km', L.length, 'pieces', Math.round(tot), 'm'); for (const q of L.slice(0, 25)) console.log((q[0] * 100).toFixed(0) + '%', ...q.slice(1));
