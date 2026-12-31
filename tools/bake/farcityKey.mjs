// The far city bake's key (tools/bake/farcity.mjs, in farcity.bin.gz's header; tools/test/farcity.js checks it): city.bin's
// bytes (packed in pieces: its table, src/gunzip.js idBytes), the bake's own code (farcity.mjs, farPack.mjs, and what the buildings are built of: kern/wallKinds.h) and the far city's constants (src/farCity.js FAR_CITY). A change to any of them: re-bake.
// Of the buildings on the new streets (fitsZ: buildings.gz's bytes, tools/bake/farcityFits.mjs): that file too, and the code that reads it.
import { readFileSync } from 'node:fs';
import { hashBytes } from '../../src/cityFits.js';
import { strip } from './farcityFits.mjs';
import { FAR_CITY } from '../../src/farCity.js';
import { idBytes } from '../../src/gunzip.js';

export function farCityKey(cityZ, fitsZ = null) {
  const text = (f) => readFileSync(new URL(f, import.meta.url), 'utf8'), code = (fitsZ ? text('./farcity.mjs') + text('./farcityFits.mjs') : strip(text('./farcity.mjs'))) + text('./farPack.mjs') + text('../../kern/wallKinds.h') + JSON.stringify(FAR_CITY);
  const key = hashBytes(idBytes(cityZ), parseInt(hashBytes(new TextEncoder().encode(code)), 16)); return fitsZ ? hashBytes(idBytes(fitsZ), parseInt(key, 16)) : key;
}
