// A place's data for the suites: opened anew by the game's own code, apart from the one a World has (openAnew). Its photographs are given (Node decodes no JPEG): pixels, n x n x 4.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { RealData } from '../../../src/realworld.js';
import { mulberry32 } from '../../../src/noise.js';
import { REPO } from './setup.mjs';

export const fileOf = (id, f) => new Uint8Array(readFileSync(`${REPO}assets/real/${id}/${f}`));
// a made-up photograph: patches of ground, wood, snow and water, and noise
export function photo(n, seed) { const r = mulberry32(seed), d = new Uint8Array(n * n * 4), K = [[70, 90, 40], [30, 60, 30], [230, 235, 240], [20, 60, 110], [120, 110, 100]]; for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 4) { const c = K[(((i >> 5) * 7 + (j >> 5) * 13) ^ (i >> 7)) % 5], v = (r() * 24) | 0; d[k] = c[0] + v; d[k + 1] = c[1] + v; d[k + 2] = Math.min(255, c[2] + v); d[k + 3] = 255; } return d; }
export function putPhoto(D, q, d, n) { const p = D.E.pdPhoto(D.p, q, n) >>> 0; new Uint8Array(D.E.memory.buffer, p, d.length).set(d); }
// loc's data opened anew: px, the two photographs { hi, far }
export function openAnew(loc, px, file = fileOf) {
  const D = new RealData(loc), n = Math.sqrt(px.far.length / 4); for (const [k, f, must] of D.wanted()) if (must) D.take(k, file(loc.id, f)); for (const [k, f] of D.wanted().slice(7)) D.take(k, file(loc.id, f));
  D.farBmp = { width: n }; putPhoto(D, 0, px.hi, 2048); putPhoto(D, 1, px.far, n); return D.ready();
}
