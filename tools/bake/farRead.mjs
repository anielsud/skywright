// The far city's file (farcity.bin.gz) read in JavaScript, for the bakes and the tests: the game reads it in C++ (kern/placeExtra.h FarFile). Its layout: src/farCity.js FAR_PACK, farPieces; how a piece is packed: farPack.mjs.
import { openWords } from '../../src/gunzip.js';
import { putIn } from '../../src/kernMod.js';
import { FAR_PACK, farPieces, reliefGrid } from '../../src/farCity.js';

function opened(H) {
  if (H.v !== FAR_PACK.v) throw new Error(`format ${H.v}, this game reads ${FAR_PACK.v}`); const wall = Uint16Array.from(H.wall);
  const put = (p) => (K, b, c) => { const w = putIn(K, wall), of = p.of ? putIn(K, Int32Array.from(p.of)) : 0, ok = p.of ? K.farBoxes(b, of, p.of.length, w, wall.length, c) : K.farRelief(b, p.rg[4], p.rg[5], ...reliefGrid(H, p.rg[0]), w, wall.length, c); K.hfree(w); if (of) K.hfree(of); return ok; };
  return farPieces(H).map((p) => ({ size: p.size, bytes: p.words * 2, put: put(p) }));
}
export async function decodeFarCity(z) { const F = await openWords(z, FAR_PACK.tag, opened); return { hdr: F.hdr, w: F.s, need: F.need, get W() { return F.S; } }; } // (z: the file; w: its words, those in that need(a, b) asked for; W: every one in)
