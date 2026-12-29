// The far layer's buildings as they are fitted to the new streets (tools/bake/fits.mjs' buildings.gz, beside the squares): which are left
// out, whose outline is cut or moved, the ground added, the tops lowered. Read by the game's own reader (kern/cityFit.h).
// farcity.mjs calls it between marks: fits: ... :fits. Without the squares nothing between them does anything, and they are left out of the
// key (farcityKey.mjs), so the committed bake, of the old streets, stays today's; with them, all of it and this file and buildings.gz are in.
import { existsSync, readFileSync } from 'node:fs';
import { WASM } from '../../vendor/kern/build.js';
import { instance } from '../../src/kernMod.js';
import { CityFits } from '../../src/cityFits.js';

export const strip = (code) => code.replace(/\/\*fits:\*\/[\s\S]*?\/\*:fits\*\//g, '');
// dir: the squares' folder (none: null); U, H: city.bin's words and header
export function farFits(dir, H, U) {
  if (!dir) return null; const at = dir.replace(/\/*$/, '/'); if (!existsSync(at + 'buildings.gz')) throw new Error(`no ${at}buildings.gz (tools/bake/fits.mjs)`);
  const z = readFileSync(at + 'buildings.gz'), F = new CityFits(new Uint8Array(z), at + 'buildings.gz').of(H), E = instance('build', WASM), nums = { gone: 0, cut: 0, lowered: 0 };
  const put = (A) => { const p = E.cityKeep(A.byteLength); new A.constructor(E.memory.buffer, p, A.length).set(A); return p; }, none = put(new Float64Array(4));
  E.cityInit(put(Float64Array.of(H.x0, H.z0, H.tile, H.q, NaN, NaN, NaN, 0, 0, 0, 0, 0, 0, 0, 0)), put(Int32Array.from(H.tiles.flatMap((t) => t.slice(0, 5)))), H.tiles.length, none, 0, none, 0, none, 0);
  let i = -1, left = 0, D = null, k = 0; const ring = () => { const n = D[k++], P = []; for (let q = 0; q < n; q++, k += 2) P.push([D[k], D[k + 1]]); return P; };
  // the next building of city.bin (R: its record, changed to what it is on the new streets; R.was: its own outline, R.cap: its highest top); false: left out
  const next = (R) => {
    while (!left) { const t = H.tiles[++i]; left = t[3] + t[4]; const words = new Uint16Array(U.subarray(t[2], H.tiles[i + 1]?.[2] ?? U.length)), f = F.tile(i, words); D = null; if (!f) continue; E.cityReset(); E.cityFits(i, put(f), f.length); if (!E.cityFitRead(i)) throw new Error(`tile ${i}: not its own`); D = new Float64Array(E.memory.buffer, E.cityOut(), E.cityOutN()).slice(); k = 0; }
    left--; R.was = R.P; R.cap = Infinity; R.whole = null; if (!D) return true; const m = D[k++]; R.g0 += D[k++]; R.g1 += D[k++]; const cap = D[k++]; if (m & 32) { R.cap = cap; nums.lowered++; } if (m & 32768) { const [o, top, A, flags, col, kind] = D.subarray(k, (k += 6)); R.whole = { o, top, A, flags, col, kind }; }
    const P = ring(); if (P.length) { nums.cut++; R.P = P; R.holes = Array.from({ length: D[k++] }, ring); } if (m & 16) nums.gone++; return !(m & 16);
  };
  return { z, at, next, nums };
}
