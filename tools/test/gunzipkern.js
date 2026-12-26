// Node suite: packed files opened by compiled code (kern/inflate.cpp, src/gunzip.js) as zlib opens them, whole or in pieces
// (tools/bake/pieces.mjs); New York's two files in pieces, and that reading a tile's buildings opens only its own. The far city's pieces are columns
// (kern/farPack.h): its words, stored again (tools/bake/farPack.mjs), are the file; one that is broken, or of the format before, is refused.
import { readFileSync } from 'node:fs';
import { deflateRawSync, gunzipSync, gzipSync, constants } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { gunzip, idBytes, openWords, Pieces } from '../../src/gunzip.js';
import { decodeRoadnet, plazas } from '../bake/roadnet.mjs';
import { WASM } from '../../vendor/kern/inflate.js';
import { instance } from '../../src/kernMod.js';
import { cityCuts, farCuts, pack, roadCuts } from '../bake/pieces.mjs';
import { farFile } from '../bake/farPack.mjs';
import { reliefGrid } from '../../src/farCity.js';
import { decodeFarCity } from '../bake/farRead.mjs';
import { FAR } from './farfile.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url)), nyc = (f) => readFileSync(`${REPO}assets/real/nyc/${f}`);
export const nodeSuite = { files: ['src/gunzip.js', 'src/kernMod.js', 'kern/inflate.cpp', 'kern/farPack.h', 'src/farCity.js', 'tools/bake/farPack.mjs', 'vendor/kern/inflate.js', 'tools/bake/pieces.mjs', 'tools/test/gunzipkern.js', 'assets/real/nyc/city.bin.gz', 'tools/test/farfile.js', 'assets/real/nyc/farcity.bin.gz'], headless: true };
export function cases() { return [{ id: 'gunzip', gz: true, cost: 1 }, { id: 'New York in pieces', cost: 3 }]; }

const same = (a, b) => a.length === b.length && Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.length), Buffer.from(b.buffer, b.byteOffset, b.length)) === 0;
export async function runCase(c) {
  const out = [], ok = (name, v, why = '') => out.push({ name, ok: !!v, why });
  if (c.gz) {
    let s = 12345; const rnd = () => (s = Math.imul(s ^ (s >>> 13), 0x5bd1e995) + 0x3039 >>> 0) / 4294967296;
    const kinds = { empty: Buffer.alloc(0), one: Buffer.from([7]), zeros: Buffer.alloc(300000), noise: Buffer.from(Array.from({ length: 200000 }, () => rnd() * 256)), text: readFileSync(REPO + 'src/realCity.js'), words: Buffer.from(Int16Array.from({ length: 150000 }, (_, i) => Math.sin(i / 50) * 900 + rnd() * 9).buffer) };
    const bad = []; let n = 0;
    for (const [k, raw] of Object.entries(kinds)) for (const o of [{ level: 0 }, { level: 1 }, { level: 9 }, { strategy: constants.Z_FIXED }, { strategy: constants.Z_HUFFMAN_ONLY }, { strategy: constants.Z_RLE }, { memLevel: 1 }]) { n++; const z = gzipSync(raw, o); if (!same(await gunzip(z), raw)) bad.push(`${k} ${JSON.stringify(o)}`); }
    ok('every kind of block, as zlib has it', !bad.length, bad.join('; ') || `${n} files`);
    /* (broken input: an answer or a refusal, never a hang or a write past the end) */
    const E = instance('inflate', WASM), R = E.room(), z = gzipSync(kinds.text), len = kinds.text.length; let passed = 0; const over = [];
    for (let t = 0; t < 400; t++) { const b = Uint8Array.from(z); for (let k = 0; k < 3; k++) b[10 + Math.floor(rnd() * (b.length - 18))] ^= 1 << Math.floor(rnd() * 8); const cut = t % 4 ? b.length : Math.floor(rnd() * b.length);
      const q = E.halloc(len + R + 64) >>> 0, a = E.halloc(cut + R) >>> 0; new Uint8Array(E.memory.buffer, a, cut).set(b.subarray(0, cut)); new Uint8Array(E.memory.buffer, q + len + R, 64).fill(0xa5);
      const got = E.gunzip(a, cut, q, len); if (got === len && same(new Uint8Array(E.memory.buffer, q, len), kinds.text)) passed++; if (got > len || new Uint8Array(E.memory.buffer, q + len + R, 64).some((v) => v !== 0xa5)) over.push(t); E.hfree(a); E.hfree(q); }
    ok('broken files: nothing written past the room', !over.length, `400 files, ${passed} still whole`);
    const raw = kinds.words, P = pack(raw, [1000, 1000, 70001, 250000, 9e9]), Q = Pieces.of(P); ok('pieces: one gzip to anyone else', gunzipSync(P).equals(raw) && Q.n === 4, `${Q.n} pieces`);
    Q.need(70001, 70002); ok('need opens the piece it is in, no other', Q.in.join('') === '0010' && same(Q.out.subarray(70001, 250000), raw.subarray(70001, 250000)) && !Q.out.subarray(0, 70001).some((v) => v), Q.in.join(''));
    Q.need(999, 1001); Q.need(5, 5); ok('need across a border opens both', Q.in.join('') === '1110', Q.in.join('')); Q.need(0, raw.length); ok('all of it', same(Q.out, raw) && same(await gunzip(P), raw));
    const w = Buffer.from(raw); w[260000] ^= 1; ok('the first piece names them all', !same(idBytes(P), idBytes(pack(w, [1000, 70001, 250000]))) && idBytes(P).length < P.length / 4 && idBytes(z).length === z.length);
    const X = Uint8Array.from(P); X[Q.zAt[3] + 10] = 7; /* (its last piece's first block of a kind there isn't; a wrong value inside a well-made one isn't noticed: the CRC-32 isn't worked out at a load) */ let threw = false; try { await gunzip(X); } catch { threw = true; } ok('a broken piece is said to be', threw);
    return out;
  }
  const words = async (f, z, raw, cut, W, all) => { const P = Pieces.of(z);
    ok(`${f}: in pieces, cut where the game reads`, P && String(Array.from(P.at)) === String([...new Set([0, ...cut(raw), raw.length])].sort((a, b) => a - b)), P ? `${P.n} pieces` : 'packed whole: run node --import ./tools/test/node/setup.mjs tools/bake/pieces.mjs nyc');
    const t = W.hdr.tiles[W.hdr.tiles.length >> 1], next = W.hdr.tiles.map((q) => q[2]).filter((o) => o > t[2]).sort((a, b) => a - b)[0] ?? W.n;
    W.need(t[2], next); ok(`${f}: a tile's words, and no others`, same(W.u.subarray(t[2], next), all.subarray(t[2], next)) && W.u.subarray(0, t[2]).every((v) => !v), `${next - t[2]} words`);
    ok(`${f}: every word`, W.n === all.length && same(W.U, all) && same(new Uint16Array(W.S.buffer, W.S.byteOffset, W.n), all), `${W.n} words`); };
  { const z = nyc('roads.bin.gz'), raw = gunzipSync(z), P = Pieces.of(z), A = decodeRoadnet(new Uint8Array(raw).buffer), B = P && decodeRoadnet(P.out.buffer, (a, b) => P.need(a, b));
    ok('roads.bin.gz: in pieces, cut where the game reads', P && String(Array.from(P.at)) === String([0, ...roadCuts(raw), raw.length]), P ? `${P.n} pieces` : 'packed whole');
    ok('roads.bin.gz: its plazas, the ways not opened', P && JSON.stringify(plazas(B)) === JSON.stringify(plazas(A)) && P.in.join('') === '101', P?.in.join('')); B?.all(); ok('roads.bin.gz: every byte', P && same(P.out, raw)); }
  { const f = 'city.bin.gz', z = nyc(f), raw = gunzipSync(z), hl = raw.readUInt32LE(4), all = new Uint16Array(raw.buffer.slice(raw.byteOffset + 8 + hl, raw.byteOffset + raw.length)); await words(f, z, raw, cityCuts, await openWords(z, 'SKC1'), all); }
  { const f = 'farcity.bin.gz', z = readFileSync(FAR), raw = gunzipSync(z), F = await decodeFarCity(z), all = new Uint16Array(F.W.slice().buffer), { v, wall, ...hdr } = F.hdr, G = await decodeFarCity(z);
    ok(`${f}: its words stored again are the file`, v === 2 && wall.length > 100 && farFile(hdr, new Int16Array(all.buffer)).equals(raw), `format ${v}, ${wall.length} colours of walls, ${raw.length} bytes`); await words(f, z, raw, farCuts, { hdr, need: G.need, n: G.w.length, u: new Uint16Array(G.w.buffer, G.w.byteOffset, G.w.length), get U() { G.need(0, G.w.length); return this.u; }, get S() { return G.W; } }, all);
    /* (broken columns, unzipped whole: an answer or a refusal, nothing written past the room, a colour's place never past the table) */
    const E = instance('inflate', WASM), at = [...farCuts(raw), raw.length], nB = hdr.tiles.reduce((n, t) => n + !!t[3] + !!(t[4] + t[5] + t[6] + t[7]), 0), col = Uint16Array.from(wall), w = E.halloc(col.byteLength) >>> 0; new Uint16Array(E.memory.buffer, w, col.length).set(col); let s = 7, no = 0, over = 0, same_ = 0; const rnd = () => (s = Math.imul(s ^ (s >>> 13), 0x5bd1e995) + 0x3039 >>> 0) / 4294967296;
    for (let t = 0; t < 600; t++) { const k = Math.floor(rnd() * hdr.relief.length), [lv, , , , nT, nW] = hdr.relief[k], src = raw.subarray(at[nB + k], at[nB + k + 1]), size = nT * 12 + nW * 14, a = E.halloc(src.length) >>> 0, b = E.halloc(size + 64) >>> 0, m = new Uint8Array(E.memory.buffer, a, src.length); m.set(src); if (t % 10) for (let q = 0; q < 1 + t % 4; q++) m[Math.floor(rnd() * m.length)] = rnd() * 256;
      new Uint8Array(E.memory.buffer, b + size, 64).fill(0xa5); const [side, hq] = reliefGrid(hdr, lv), good = E.farRelief(a, nT, nW, side, hq, w, col.length, b); if (!good) no++; else if (t % 10 === 0) same_++; if (new Uint8Array(E.memory.buffer, b + size, 64).some((q) => q !== 0xa5)) over++; E.hfree(a); E.hfree(b); }
    ok(`${f}: a broken group of relief is refused, or read within its room`, !over && no > 100 && same_ === 60, `${no} of 540 refused, ${over} past the room, ${same_} of 60 whole ones read`);
    const old = Buffer.concat([Buffer.from('SKF1'), Buffer.from([4, 0, 0, 0]), Buffer.from('{}  '), Buffer.alloc(40)]), said = async (b) => { try { await decodeFarCity(b); return ''; } catch (e) { return e.message; } }, L = [await said(pack(old, [12])), await said(gzipSync(raw, { level: 1 })), await said(pack(raw, farCuts(raw).slice(0, 9)))]; ok(`${f}: the format before, one not in pieces and one cut elsewhere are refused`, L.every(Boolean), L.join(' | ')); }
  return out;
}
