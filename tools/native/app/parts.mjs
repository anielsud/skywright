// What each part is, for the app: one file made of the parts list (src/parts.js) as the website gives it to the C++ (src/bench.js facts, src/playK.js partFacts). Read by kern/outing.h parts.
//   node --import ./tools/test/node/setup.mjs tools/native/app/parts.mjs OUT.bin
import { writeFileSync } from 'node:fs';
import { PARTS } from '../../../src/parts.js';
import { makePresets } from '../../../src/design.js';
import { facts } from '../../../src/bench.js';
import { names } from '../../../src/benchWords.js';
import { partFacts } from '../../../src/playK.js';

const FACT = 43, FACE = 16, COL = 10, GIST = 37, buffer = new ArrayBuffer(1 << 24), got = {}; let at = 8;
const take = (p, n) => new Float64Array(buffer, p, n).slice();
facts({ // (what it would hand to the module, kept)
  memory: { buffer }, areset() {}, aalloc(n) { const p = at; at += (n + 7) & ~7; return p; },
  benchFacts(f, n, s, ns, c, nc) { Object.assign(got, { n, F: take(f, n * FACT), S: take(s, ns * FACE), C: take(c, nc * COL) }); return (FACT * 8) | ((FACE * 8) << 12) | ((COL * 8) << 20); },
  madeGists(g, n, h, nh) { Object.assign(got, { G: take(g, n * GIST), H: take(h, nh * 3) }); return GIST; },
});
const ids = names.slice(0, got.n), P = Float64Array.from(ids.flatMap((id) => { const d = PARTS[id], c = d.cannon; return [...partFacts(id, d), ...(c?.tip || [0, 0, 0]), ...(c?.dir || [0, 0, 0]), ['cockpit', 'car', 'fuselage'].indexOf(d.cat) + 1]; }));
const text = (L) => Buffer.from(L.map((s) => `${s}\0`).join('')), a = text(ids), b = text(ids.map((id) => PARTS[id].name)), N = [got.F, got.S, got.C, got.G, got.H, P];
const head = Buffer.from(Int32Array.of(0x50594b53, 2, got.n, ...N.map((x) => x.length), a.length, b.length, makePresets().reduce((m, s, k) => m | (s.vertical ? 1 << k : 0), 0)).buffer);
writeFileSync(process.argv[2], Buffer.concat([head, ...N.map((x) => Buffer.from(x.buffer)), a, b])); console.log(`${got.n} parts`);
