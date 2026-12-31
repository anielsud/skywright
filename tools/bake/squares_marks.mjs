#!/usr/bin/env node
/* The hashes the index has of a city's buildings and its far layer, brought up to date after either was baked again (squares_index.mjs writes the whole index, and wants the squares' bake for it):
     node tools/bake/squares_marks.mjs assets/real/nyc/squares */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { Pieces } from '../../src/gunzip.js';

const dir = process.argv[2]?.replace(/\/*$/, ''), hash = () => createHash('sha256'); if (!dir) { console.error('usage: squares_marks.mjs <squares folder>'); process.exit(2); }
const file = dir + '.json', J = JSON.parse(readFileSync(file, 'utf8')), was = [J.b, J.far]; // (as tools/bake/squares_index.mjs has them: b of the file, far of its first 64 KB and the key in its header)
J.b = hash().update(readFileSync(dir + '/buildings.gz')).digest('hex').slice(0, 12);
const f = readFileSync(dir + '/farcity.bin.gz'), raw = Pieces.of(f); raw.need(0, 8); const n = new DataView(raw.out.buffer).getUint32(4, true); raw.need(0, 8 + n); const { key } = JSON.parse(new TextDecoder().decode(raw.out.subarray(8, 8 + n)));
J.far = hash().update(f.subarray(0, 1 << 16)).update(key).digest('hex').slice(0, 12); writeFileSync(file, JSON.stringify(J) + '\n'); console.log('b', was[0], '->', J.b, ' far', was[1], '->', J.far);
