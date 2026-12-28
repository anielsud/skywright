// Packs city.bin.gz and farcity.bin.gz in pieces, so the game opens only those it wants (src/gunzip.js Pieces): one gzip after
// another in one file, which any gunzip still reads as one (their contents and every offset in them are as they were). The first
// piece is the header; its gzip header's extra field (id 'SK') holds the table: bytes packed, bytes, CRC-32 a piece.
//   city.bin: a tile's tall records, its low ones. farcity.bin: a tile's low boxes, its tall ones; a relief group (src/farCity.js farPieces).
//
//   node tools/bake/pieces.mjs [place ...]   (after a new city.bin.gz (tools/realworld/city.py, demground.py): they write
//     it whole; tools/bake/farcity.mjs packs its own). Files keyed to city.bin.gz's bytes whose key was today's are given its new one.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { crc32, gunzipSync, gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { readRec } from '../../src/cityBuild.js';
import { farPieces } from '../../src/farCity.js';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
// raw: the whole; cuts: where pieces start (bytes; 0 is one anyway)
export function pack(raw, cuts) {
  const at = [...new Set([0, ...cuts])].filter((c) => c < raw.length).sort((a, b) => a - b), n = at.length; if (n * 12 > 65000) throw new Error(`${n} pieces: too many for the table`);
  const Z = at.map((a, i) => gzipSync(raw.subarray(a, at[i + 1] ?? raw.length), { level: 9 })), x = Buffer.alloc(n * 12 + 6);
  x.writeUInt16LE(n * 12 + 4, 0); x.write('SK', 2); x.writeUInt16LE(n * 12, 4);
  Z[0] = Buffer.concat([Z[0].subarray(0, 10), x, Z[0].subarray(10)]); Z[0][3] |= 4;
  at.forEach((a, i) => { const p = raw.subarray(a, at[i + 1] ?? raw.length); Z[0].writeUInt32LE(Z[i].length, 16 + i * 12); Z[0].writeUInt32LE(p.length, 20 + i * 12); Z[0].writeUInt32LE(crc32(p), 24 + i * 12); });
  const out = Buffer.concat(Z); if (!gunzipSync(out).equals(raw)) throw new Error('not the same once unpacked'); return out;
}
const head = (b) => { const hl = b.readUInt32LE(4); return [JSON.parse(b.subarray(8, 8 + hl)), 8 + hl]; };
// where the game's pieces start (bytes)
export function cityCuts(raw) {
  const [H, o] = head(raw), ab = raw.buffer.slice(raw.byteOffset + o, raw.byteOffset + raw.length), U = new Uint16Array(ab), S = new Int16Array(ab), R = {}, cuts = [o];
  for (const t of H.tiles) { let k = t[2]; cuts.push(o + k * 2); for (let r = 0; r < t[3]; r++) { readRec(U, S, k, H.q, 0, 0, R); k = R.next; } cuts.push(o + k * 2); }
  return cuts;
}
export function farCuts(raw) { let [H, o] = head(raw); return farPieces(H).map((p) => (o += p.size) - p.size); }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { idBytes } = await import('../../src/gunzip.js'), { farCityKey } = await import('./farcityKey.mjs');
  const mb = (b) => (b.length / 1e6).toFixed(2);
  for (const id of process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(REPO + 'assets/real').filter((d) => existsSync(`${REPO}assets/real/${d}/city.bin.gz`))) {
    const d = `${REPO}assets/real/${id}/`;
    const was = readFileSync(d + 'city.bin.gz'), raw0 = gunzipSync(was), now = pack(raw0, cityCuts(raw0)); writeFileSync(d + 'city.bin.gz', now); console.log(`${id} city.bin.gz: ${mb(was)} -> ${mb(now)} MB, ${idBytes(now).length} bytes name it`);
    /* a key made of the old file's bytes -> the new one's, the same length */
    const rekey = (raw, old, key) => { const i = raw.indexOf(`"${old}"`); if (i < 0) throw new Error(`${id}: key ${old} not found`); raw.write(`"${key}"`, i); return raw; };
    if (existsSync(d + 'farcity.bin.gz')) { const raw = gunzipSync(readFileSync(d + 'farcity.bin.gz')), k = head(raw)[0].key, ok = farCityKey(was) === k; console.log(`  farcity.bin.gz: ${ok ? 'its key is now this city.bin\'s' : 'STALE before this: its key left'}`); if (ok) rekey(raw, k, farCityKey(now)); const z = pack(raw, farCuts(raw)); writeFileSync(d + 'farcity.bin.gz', z); console.log(`  farcity.bin.gz: ${mb(z)} MB`); }
  }
}
