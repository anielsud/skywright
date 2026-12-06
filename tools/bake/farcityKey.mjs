// The far city bake's key (tools/bake/farcity.mjs, in farcity.bin.gz's header; tools/test/farcity.js checks it): city.bin's
// bytes, the bake's own code and the far city's constants (src/farCity.js FAR_CITY). A change to any of them: re-bake.
import { readFileSync } from 'node:fs';
import { hashBytes } from '../../src/layout/setbacks.js';
import { FAR_CITY } from '../../src/farCity.js';

export function farCityKey(cityZ) {
  const code = readFileSync(new URL('./farcity.mjs', import.meta.url), 'utf8') + JSON.stringify(FAR_CITY);
  return hashBytes(new Uint8Array(cityZ), parseInt(hashBytes(new TextEncoder().encode(code)), 16));
}
