// Node suite: a place's photograph near the player, in tiles (src/nearPhoto.js, src/nearPhotoWorker.js, kern/photoTile.cpp, tools/realworld/phototiles.py).
//   window   flown about over made-up tiles that take their time: what is shown is only ever tiles that are in and where they belong, none is written over while it is, the box follows the player, doesn't jump, and all round is in once there is time
//   blocks   a picture made ETC1 and read back: every level, close to what it was; the plain way the same levels
//   files    a place's tiles are those its index names, each an AVIF
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { PLACES, Window, across, PX } from '../../src/nearPhoto.js';
import { made } from '../../src/nearPhotoWorker.js';
export const nodeSuite = { files: ['src/nearPhoto.js', 'src/nearPhotoWorker.js', 'kern/photoTile.cpp', 'kern/nearPhoto.h', 'tools/test/nearphoto.js', 'assets/real/*/photo.json', 'assets/real/*/photo/*'] };
export const cases = () => [{ id: 'window', cost: 1 }, { id: 'blocks', cost: 1 }, ...[...PLACES].map((id) => ({ id: `files ${id}`, place: id, cost: 1 }))];
const at = (f) => new URL('../../' + f, import.meta.url), ok = (name, bad) => ({ name, ok: !bad.length, why: bad.slice(0, 4).join('; ') });
export async function runCase(c) { return c.id === 'window' ? flown() : c.id === 'blocks' ? blocks() : files(c.place); }

async function flown() {
  const T = 1200, is = [], out = []; for (let j = -10; j < 10; j++) is.push(j, -10, 9); // (a sheet of 20 x 20)
  for (const N of [4, 8]) {
    const slot = new Map(), wait = [], wrong = [], over = [], jump = []; let n = 0; const W = new Window({ tile: T, is }, N, (i, j) => new Promise((f) => wait.push([n + 3, () => f([i, j])])), (si, sj, b) => { const B = W.box, was = slot.get(si + ',' + sj); if (was && B[2] > B[0] && B[0] < (was[0] + 1) * T && B[2] > was[0] * T && B[1] < (was[1] + 1) * T && B[3] > was[1] * T) over.push(`${was} by ${b}`); slot.set(si + ',' + sj, b); });
    const step = async (x, z) => { for (let k = wait.length; k--;) if (wait[k][0] <= n) wait.splice(k, 1)[0][1](); await null; await null; await null; const was = [...W.box], B = W.frame(x, z, 1000 + n * 33); n++; if (was[2] > was[0] && B[2] > B[0]) for (let k = 0; k < 4; k++) if (Math.abs(B[k] - was[k]) > 200) jump.push(`${n}: ${was[k]} to ${B[k]}`);
      for (let j = Math.floor(B[1] / T); j * T < B[3]; j++) for (let i = Math.floor(B[0] / T); i * T < B[2]; i++) { const t = slot.get(`${((i % N) + N) % N},${((j % N) + N) % N}`); if (!t || t[0] !== i || t[1] !== j) wrong.push(`at ${x | 0}, ${z | 0}: ${i}, ${j} is ${t}`); } return B; };
    for (let k = 0; k < 400; k++) await step(100, 200); const full = [...W.box], all = W.full; let least = Infinity; for (let k = 0; k < 3000; k++) { const a = k / 3000 * Math.PI * 2, x = 100 + Math.sin(a) * 5000, z = 200 + (1 - Math.cos(a)) * 2500, B = await step(x, z); least = Math.min(least, x - B[0], B[2] - x, z - B[1], B[3] - z); }
    await step(-9000, -9000); for (let k = 0; k < 300; k++) await step(-9000, -9000); const far = [...W.box]; for (let k = 0; k < 200; k++) await step(50000, 0); const off = [...W.box];
    out.push(ok(`${N} x ${N}: only tiles that are in are shown`, wrong), ok(`${N} x ${N}: none written over while it is`, over), ok(`${N} x ${N}: its sides move, they don't jump`, jump), ok(`${N} x ${N}: all that is round the player, in the end`, [...(all ? [] : ['not all in']), ...(full[2] - full[0] === N * T && full[3] - full[1] === N * T ? [] : [full.join()])]),
      ok(`${N} x ${N}: ${N === 4 ? 400 : 2000} m round the player all along, at 100 m/s`, least > (N === 4 ? 400 : 2000) ? [] : [`${least}`]), ok(`${N} x ${N}: elsewhere at once, and none where there are none`, [...(far[0] <= -9600 && far[2] > -9000 ? [] : [far.join()]), ...(off[2] > off[0] ? [off.join()] : [])]));
  }
  out.push(ok('how many across', across('low', 8192, true) === 4 && across('high', 8192, true) === 8 && across('ultra', 4096, true) === 4 && across('high', 8192, false) === 4 ? [] : ['not as they were'])); return out;
}
// ETC1, as the format has it
function read(b, w) {
  const T = [[2, 8], [5, 17], [9, 29], [13, 42], [18, 60], [24, 80], [33, 106], [47, 183]], o = new Uint8Array(w * w * 4).fill(255), x5 = (v) => (v << 3) | (v >> 2); for (let q = 0, by = 0; by < w; by += 4) for (let bx = 0; bx < w; bx += 4, q += 8) {
    const dif = b[q + 3] & 2, flip = b[q + 3] & 1, C = [[], []]; for (let c = 0; c < 3; c++) { const v = b[q + c]; if (dif) { const a = v >> 3, d = ((v & 7) ^ 4) - 4; if (a + d < 0 || a + d > 31) return null; C[0].push(x5(a)); C[1].push(x5(a + d)); } else { C[0].push((v >> 4) * 17); C[1].push((v & 15) * 17); } }
    const t = [b[q + 3] >> 5, (b[q + 3] >> 2) & 7], bits = ((b[q + 4] << 24) | (b[q + 5] << 16) | (b[q + 6] << 8) | b[q + 7]) >>> 0; for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) { const i = x * 4 + y, k = flip ? y >> 1 : x >> 1, m = T[t[k]][(bits >>> i) & 1] * ((bits >>> (i + 16)) & 1 ? -1 : 1); for (let c = 0; c < 3; c++) o[((by + y) * w + bx + x) * 4 + c] = Math.max(0, Math.min(255, C[k][c] + m)); } } return o;
}
function blocks() {
  const n = 256, d = new Uint8Array(n * n * 4); let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = 110 + 40 * Math.sin(x / 9) * Math.cos(y / 13) + 14 * rnd(), i = (y * n + x) * 4; d[i] = v * 1.15; d[i + 1] = v; d[i + 2] = v * 0.7 + (x > 128 ? 25 : 0); d[i + 3] = 255; }
  const b = made(n, d, 0), p = made(n, d, 1), bad = [], size = []; let w = n, q = 0, s = 0; for (; w >= 4; w >>= 1) { const o = read(b.subarray(q, q + (w * w) / 2), w), P = p.subarray(s, s + w * w * 4); if (!o) { bad.push(`${w}: a block that isn't one`); break; } let e = 0; for (let i = 0; i < o.length; i++) if (i % 4 < 3) e += (o[i] - P[i]) ** 2; const db = 10 * Math.log10((255 * 255) / (e / (w * w * 3))); if (!(db > (w > 32 ? 33 : 30))) bad.push(`${w}: ${db.toFixed(1)} dB`); q += (w * w) / 2; s += w * w * 4; }
  if (q !== b.length || s !== p.length) size.push(`${b.length}, ${p.length} bytes`); if (Buffer.compare(p.subarray(0, d.length), d)) size.push('the largest is not what it was given'); return [ok('blocks as the format has them, close to the picture', bad), ok('every level, and nothing after', size)];
}
function files(id) {
  const dir = `assets/real/${id}/`, bad = [], ix = JSON.parse(readFileSync(at(dir + 'photo.json'))), want = new Set(); for (let k = 0; k < ix.is.length; k += 3) for (let i = ix.is[k + 1]; i <= ix.is[k + 2]; i++) want.add(`${i}_${ix.is[k]}.avif`); const there = readdirSync(at(dir + 'photo')); for (const f of there) if (!want.delete(f)) bad.push(`${f}: not in the index`); for (const f of want) bad.push(`${f}: not there`);
  for (const f of there) { const b = readFileSync(at(`${dir}photo/${f}`)); if (b.toString('latin1', 4, 12) !== 'ftypavif') bad.push(`${f}: no AVIF`); } if (!there.length || PX % 4 || !existsSync(at(dir + 'photo.json'))) bad.push('none'); return [ok(`${id}: ${there.length} tiles, those of the index`, bad)];
}
