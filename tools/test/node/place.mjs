// A place's data for the suites: opened anew by the game's own code, apart from the one a World has (openAnew), and the JavaScript that was before it, reading the same files (was) or lent
// to the World's own while a reference samples it (lent). Its photographs are given (Node decodes no JPEG): pixels, n x n x 4.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { RealData } from '../../../src/realworld.js';
import { RealData as Was, decodeHeights } from '../ref/place/realworld.js';
import { decodeFine } from '../ref/place/fineGround.js';
import { decodeRoadnet } from '../ref/place/roadnet.js';
import { mulberry32 } from '../../../src/noise.js';
import { REPO } from './setup.mjs';

export const fileOf = (id, f) => new Uint8Array(readFileSync(`${REPO}assets/real/${id}/${f}`));
const whole = (id, f) => { const b = gunzipSync(readFileSync(`${REPO}assets/real/${id}/${f}`)); return new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }, json = (id, f) => JSON.parse(new TextDecoder().decode(fileOf(id, f)));
// a made-up photograph: patches of ground, wood, snow and water, and noise
export function photo(n, seed) { const r = mulberry32(seed), d = new Uint8Array(n * n * 4), K = [[70, 90, 40], [30, 60, 30], [230, 235, 240], [20, 60, 110], [120, 110, 100]]; for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 4) { const c = K[(((i >> 5) * 7 + (j >> 5) * 13) ^ (i >> 7)) % 5], v = (r() * 24) | 0; d[k] = c[0] + v; d[k + 1] = c[1] + v; d[k + 2] = Math.min(255, c[2] + v); d[k + 3] = 255; } return d; }
export function putPhoto(D, q, d, n) { const p = D.E.pdPhoto(D.p, q, n) >>> 0; new Uint8Array(D.E.memory.buffer, p, d.length).set(d); }
// loc's data opened anew: px, the two photographs { hi, far }
export function openAnew(loc, px, file = fileOf) {
  const D = new RealData(loc), n = Math.sqrt(px.far.length / 4); for (const [k, f, must] of D.wanted()) if (must) D.take(k, file(loc.id, f)); for (const [k, f] of D.wanted().slice(7)) D.take(k, file(loc.id, f));
  D.farBmp = { width: n }; putPhoto(D, 0, px.hi, 2048); putPhoto(D, 1, px.far, n); return D.ready();
}
// the same by the JavaScript that was
export async function was(loc, px) {
  const { id } = loc, meta = json(id, 'meta.json'), n = Math.sqrt(px.far.length / 4), cover = await createImageBitmap(new Blob([fileOf(id, 'cover.png')])), H = (f, s) => decodeHeights(whole(id, f), s.n, f === 'far.bin.gz' ? { sp: s.size / (s.n - 1), wl: meta.water ?? loc.water } : null);
  const D = new Was(loc, meta, H('hi.bin.gz', meta.hi), H('far.bin.gz', meta.far), { width: 2048, height: 2048, raw: px.hi }, { width: n, height: n, raw: px.far }, cover, json(id, 'osm.json')); if (meta.fine) D.fine = decodeFine(whole(id, meta.fine), D.hi); if (meta.structures) D.structures = json(id, meta.structures); D.roadnet = decodeRoadnet(whole(id, 'roads.bin.gz').buffer); return D;
}
// f with stream R under the place's own data D, both sampled by the JavaScript that was
const OLD = new WeakMap(), READS = ['height', 'color', 'farHeight', 'farColor', 'waterAt', 'bare', 'forest', 'fineAt', 'matchTint', 'samplePx', 'sampleH', 'inFar'];
export function lent(D, R, f) {
  let J = OLD.get(D); if (!J) { const id = D.loc.id, S = R; J = Object.create(Was.prototype); for (const k of ['loc', 'meta', 'osm', 'gain', 'gainS', 'hi', 'far', 'hiPx', 'farPx', 'cover', 'zMax', 'stream', 'wl']) Object.defineProperty(J, k, { get: () => D[k] }); J.setup(); J.fine = D.fine ? decodeFine(whole(id, D.meta.fine), D.hi) : undefined; OLD.set(D, J); }
  const S = D.stream; D.stream = R; for (const k of READS) D[k] = J[k].bind(J); D.riverHash = J.riverHash; try { return f(); } finally { D.stream = S; for (const k of READS) delete D[k]; delete D.riverHash; }
}
