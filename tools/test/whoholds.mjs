// Who holds the objects of a class: node --max-old-space-size=12000 tools/test/whoholds.mjs SNAPSHOT World
// The shortest ways from the page's roots to each such object in a Chrome heap snapshot, weak references left out (jobs.py writes one with SKY_HEAP=file when a World is still alive in the hangar).
import { readFileSync } from 'node:fs';
const [file, name] = process.argv.slice(2), B = readFileSync(file);
// (over 512 MB is no string: each list of numbers is read where it lies)
const find = (key) => { const i = B.indexOf(`"${key}":[`); if (i < 0) throw new Error(key); return i + key.length + 4; };
const numbers = (key, n) => { const a = new Float64Array(n); let p = find(key), k = 0, v = 0, on = false; for (; ; p++) { const c = B[p]; if (c >= 48 && c <= 57) { v = v * 10 + c - 48; on = true; } else { if (on) { a[k++] = v; v = 0; on = false; } if (c === 93) break; } } return a; };
const head = B.subarray(0, B.indexOf('"nodes":[')).toString(), M = JSON.parse(head.slice(head.indexOf('"snapshot":') + 11).replace(/,\s*$/, '')), { node_fields: nf, edge_fields: ef, node_types: nt, edge_types: et } = M.meta;
const N = numbers('nodes', M.node_count * nf.length), E = numbers('edges', M.edge_count * ef.length), strings = JSON.parse(`[${B.subarray(find('strings'), B.lastIndexOf(']')).toString()}]`);
const F = nf.length, G = ef.length, at = (f) => nf.indexOf(f), [T, NAME, COUNT] = [at('type'), at('name'), at('edge_count')], first = new Float64Array(M.node_count + 1); for (let i = 0; i < M.node_count; i++) first[i + 1] = first[i] + N[i * F + COUNT];
const from = new Int32Array(M.node_count).fill(-1), by = new Int32Array(M.node_count), q = [0], label = (i) => `${nt[0][N[i * F + T]] === 'object' ? '' : nt[0][N[i * F + T]] + ' '}${strings[N[i * F + NAME]].slice(0, 60)}`; from[0] = 0;
for (let h = 0; h < q.length; h++) { const i = q[h]; for (let e = first[i]; e < first[i + 1]; e++) { const kind = et[0][E[e * G]], to = E[e * G + 2] / F; if (kind === 'weak' || from[to] >= 0) continue; /* (a WeakMap's value is held by its key and by the table: only as long as the key is) */ if (kind === 'internal' && / part of key .* -> value/.test(strings[E[e * G + 1]] || '')) continue; from[to] = i; by[to] = e; q.push(to); } }
let n = 0; for (let i = 0; i < M.node_count; i++) if (nt[0][N[i * F + T]] === 'object' && strings[N[i * F + NAME]] === name) {
  n++; if (from[i] < 0) { console.log(`${name} ${n}: held weakly only`); continue; } const way = []; for (let k = i; k; k = from[k]) { const e = by[k], kind = et[0][E[e * G]], w = E[e * G + 1]; way.push(`${kind === 'element' || kind === 'hidden' ? `[${w}]` : `.${strings[w]}`} ${label(k)}`); } console.log(`${name} ${n}:\n  ${way.reverse().join('\n  ')}`); }
if (!n) console.log(`no ${name}`);
