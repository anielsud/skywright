// What a vehicle is built of, painted and crewed with, for the app: two files made of what the website gives the same C++ (src/shop.js, paints.js, liveries.js, crew.js). Read by figure.cpp.
//   node --import ./tools/test/node/setup.mjs tools/native/app/vehicles.mjs OUT_DIR        -> vehicles.bin, models.bin (the stored shapes, as assets/models/parts.bin.gz has them, opened); the pictures any of it may wear, a line each
//   vehicles.bin: 'SKYV', its version, how many pieces, 0; then of each piece its name (8 bytes), where it begins, how many bytes; the pieces, each at a multiple of 16
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { openModels } from '../../../src/partModels.js';
import { facts, schemeRows } from '../../../src/shop.js';
import { conesOf } from '../../../src/built.js';
import { LIVERIES, compile } from '../../../src/liveries.js';
import '../../../src/stockLiveries.js';
import { linear } from '../../../src/vehicleK.js';
import { works } from '../../../src/worksK.js';
import { DIRS } from '../../../src/cabinK.js';
import { peopleFile } from '../../../src/peopleFile.js';
import { PICTURES, REGS } from '../../../src/pictures.js';
import { PARTS } from '../../../src/parts.js';
import { MOTORS } from '../../../src/motorSound.js';
import { makePresets } from '../../../src/design.js';
import { REST, dialNames, dialsIn } from '../../../src/liveDisplays.js';
import { noWorld } from '../../../src/worldK.js';

const out = process.argv[2], A = new URL('../../../assets/', import.meta.url), file = (f) => { const b = readFileSync(new URL(f, A)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, json = (f) => JSON.parse(readFileSync(new URL(f, A), 'utf8'));
const packed = file('models/parts.bin.gz'), F = await openModels(packed.slice(0)), H = F.H, Q = facts(H.words), P = [], put = (name, a) => P.push([name, Buffer.from(a.buffer, a.byteOffset, a.byteLength)]);
put('table', F.array(H.table)); put('words', Q.letters); put('sizes', Int32Array.of(H.words.length, Q.n, Q.pitch, Q.roll)); put('defs', Q.defs); put('rest', Q.rest); put('line', Q.line); put('wide', Q.wide); put('high', Q.high); put('cones', conesOf(H)); { const E = works(); E.areset(); const p = linear(E); put('linear', new Float64Array(E.memory.buffer, p, 256).slice()); } put('dirs', DIRS);
put('people', peopleFile({ body: [json('people/body.json'), file('people/body.bin')], targets: [file('people/targets.bin')], helmets: [json('people/helmets.json'), file('people/helmets.bin')], gait: json('people/gait.json') }));
// the paint schemes: a row each, whole numbers: its word, layers, finishes, roundels, where its rows of doubles begin and how many, where its layers' floats begin (24 each), whether it has a drawing; then its name, 16 bytes
{ const word = new Map(H.words.map((w, i) => [w, i])), I = [], D = [], L = []; Object.keys(LIVERIES).forEach((id, k) => { if (!word.has(id)) word.set(id, 1e6 + k); const q = schemeRows(LIVERIES[id], word), c = compile(id), name = Buffer.alloc(16); name.write(id); I.push(word.get(id), q.layers, q.finishes, q.roundels, D.length, q.rows.length, L.length, LIVERIES[id].art ? 1 : 0, ...new Int32Array(name.buffer.slice(name.byteOffset, name.byteOffset + 16))); D.push(...q.rows); L.push(...c.data.image.data); });
  put('schemes', Int32Array.from(I)); put('rules', Float64Array.from(D)); put('layers', Float32Array.from(L)); }
// a part's engine by the revs it's heard at (kern/cockpit.h Motor; -1: another's, -2: it has none), in the order of `defs`; what the instruments read at rest; which scheme each stock design wears, 16 bytes a name
put('motors', Int32Array.from(Object.values(PARTS), (d) => (d.engine ? MOTORS.indexOf(d.engine.sound) : -2))); { const { E } = noWorld(); E.areset(); const at = dialsIn(E, REST) >>> 0; put('dials', new Float64Array(E.memory.buffer, at, dialNames(E).length).slice()); }
put('stock', Buffer.concat(makePresets().map((d) => { const b = Buffer.alloc(16); b.write(d.livery || ''); return b; })));
const head = Buffer.alloc(16 + P.length * 16); head.write('SKYV'); head.writeInt32LE(1, 4); head.writeInt32LE(P.length, 8); let at = (head.length + 15) & ~15; const all = [head, Buffer.alloc(at - head.length)];
P.forEach(([name, b], k) => { if (name.length > 8) throw new Error(name); head.write(name, 16 + k * 16); head.writeInt32LE(at, 24 + k * 16); head.writeInt32LE(b.length, 28 + k * 16); const z = (b.length + 15) & ~15; all.push(b, Buffer.alloc(z - b.length)); at += z; });
writeFileSync(`${out}/vehicles.bin`, Buffer.concat(all)); { const B = gunzipSync(Buffer.from(packed)); writeFileSync(`${out}/models.bin`, B.subarray(F.base)); }
console.log([...PICTURES].filter((n) => !/^(stunt|signs|hangar|tunnel|puff|glow|moon)/.test(n)).join('\n'));
