// The real places' aerial photographs, stored as the graphics chip holds them: blocks of texels it reads as they are, a sixteenth or so of the
// memory the opened JPEG took (assets/real/<id>/hi-8k.ktx2, hi-4k, hi-2k, far-4k, far-2k: tools/bake/photos.py). What is stored of the detailed one
// is the picture as the game shows it: the ground map's streets (groundMap.js) and the airport's infield (airportGround.js) are in it already.
//   which files  one of each size from what the tier starts at down to 2k, which has all the smaller levels too: no more than is drawn
//   which format the render core's choice for this device (gfx/core/skygfx.h sg_picture_format); none: the JPEGs, painted on
//                the page as before. A stored file that is missing, damaged or of another size is an error, as any other of the place's is
//   where        in a worker (photoWorker.js); the page gets finished blocks, which gfx/stored.js sends to the chip
// What the page itself reads of a photo (colours of far ground, grass, roofs) is 2048 across at every tier (realworld.js hiPx): from the same files, opened in the worker (pixels); hi-2k.jpg and far.jpg only where there are no stored ones.
// Not in realworld.js on purpose: that file is part of the network bake's key (netBake.js NET_CODE).
import { layoutWanted } from './layout/format.js';
import { TEXFMT } from './gfx/gfx.js';
import { paintInfieldImagery } from './airportGround.js';

// each photo's size stored, in 1024s, and the blocks it is stored in (tools/bake/photos.py reads this table)
export const PHOTOS = { nyc: { hi: 4, far: 2, block: 6 }, canyon: { hi: 8, far: 2, block: 8 }, islands: { hi: 4, far: 4, block: 8 }, lauterbrunnen: { hi: 4, far: 2, block: 8 } };
export const SMALL = 'hi-2k.jpg';
// the size a tier starts at: as it always was (groundMap.js: New York's is whole at every tier; loc.img: the Grand Canyon's; realworld.js: 2048 on Low and Medium)
export function startsAt(id, which, tier) {
  const P = PHOTOS[id], n = P[which], low = tier === 'low' || tier === 'medium'; if (which === 'hi' && id === 'nyc') return n;
  return Math.min(n, which === 'hi' && id === 'canyon' ? { ultra: 8, high: 8, medium: 4, low: 4 }[tier] : low ? 2 : 4);
}
export function filesOf(id, which, tier) { const L = []; for (let s = startsAt(id, which, tier); s >= 2; s /= 2) L.push(`assets/real/${id}/${which}-${s}k.ktx2`); return L; }

// a picture as the chip holds it: what a texture's image is in place of a bitmap (gfx/layers/groundKit.js). format: a TEXFMT name; levels: each one's blocks
export class Stored { constructor(width, height, format, levels) { Object.assign(this, { width, height, format, levels, stored: true }); } get bytes() { return this.levels.reduce((n, l) => n + l.length, 0); } close() {} }
const NAME = Object.fromEntries(Object.entries(TEXFMT).map(([k, v]) => [v, k]));

// files (largest first) -> Stored, by a worker of its own; each with its smallest file's largest level, 2048 across, as plain pixels too (px: { d, n }: RGBA, rows from the top)
export function open(lists, as) {
  const files = lists.flat(), got = [], px = {}; let at = -1; for (const L of lists) px[(at += L.length)] = TEXFMT.srgba8;
  return new Promise((yes, no) => {
    const W = new Worker(new URL('./photoWorker.js', import.meta.url), { type: 'module' }), end = (f, v) => { W.terminate(); f(v); };
    W.onerror = (e) => { e.preventDefault?.(); end(no, new Error(e.message || 'no worker')); };
    W.onmessage = ({ data: d }) => { if (d.why) return end(no, new Error(d.why)); got[d.k] = d; if (d.k === files.length - 1) end(yes, got); };
    W.postMessage({ wasm: new URL('../vendor/gfx/photo.wasm', import.meta.url).href, files: files.map((f) => new URL(f, document.baseURI).href), as, px });
  }).then((D) => lists.map((L) => { const F = D.splice(0, L.length), P = joined(F), { d, width: n } = F.at(-1); if (d?.length !== n * n * 4) throw new Error(`${L.at(-1)}: no pixels`); P.px = { d, n }; return P; }));
}
// one picture of its files' levels; anything amiss with them is an error, not a picture with a hole in it
export function joined(D) {
  const { width, height, format } = D[0], levels = D.flatMap((d) => d.levels); let w = width;
  for (const d of D) { if (d.width !== w || d.height !== w || d.format !== format) throw new Error(`${d.width} x ${d.height} where ${w} belongs`); w >>= d.levels.length; }
  if (width !== height || levels.length !== Math.log2(width) + 1) throw new Error(`${levels.length} levels of ${width}`); return new Stored(width, height, NAME[format], levels);
}

const JPEGS = new WeakMap(); // (a place -> its own img, as it was before)
// before loadReal and groundMapLoc: the place's photos from the store, or null: the JPEGs. gfx: the render core's (its device's formats)
// have: the place as it is loaded already (realworld.js realData), if this is the tier it's for: nothing fetched again
export function photosOf(loc, tier, gfx, have = null) {
  if (!loc?.real || !PHOTOS[loc.id]) return null; if (!JPEGS.has(loc)) JPEGS.set(loc, loc.img); if (JPEGS.get(loc)) loc.img = JPEGS.get(loc); else delete loc.img;
  if (globalThis.SKY_PHOTOS === false || !layoutWanted() || !gfx?.pictureFormat ) return null; /* (SKY_PHOTOS: the bake's and the tests'; without the baked layout its streets aren't in the photo) */
  const { block } = PHOTOS[loc.id], f = gfx.pictureFormat(block, block); if (!f) return null;
  loc.img = { ultra: SMALL, high: SMALL, medium: SMALL, low: SMALL }; if (have?.hiBmp?.stored && have.key === `${loc.id}:${tier}`) return { pixels: null, into: async (D) => D };
  const want = ['hi', 'far'].map((w) => filesOf(loc.id, w, tier)), files = open(want, { [block]: TEXFMT[f] }).then((P) => P.map((p, i) => { const n = startsAt(loc.id, i ? 'far' : 'hi', tier) * 1024; if (p.width !== n) throw new Error(`${want[i][0]}: ${p.width} across, not ${n}`); return p; }));
  files.catch(() => {}); // (told where it's waited for: into)
  // D: the place loaded (RealData) -> the same with the stored photos where its bitmaps were
  // pixels: what the page reads of the two, { hi: { d, n }, far: { d, n } }, let go of here when they're taken (32 MB)
  const pixels = files.then((P) => { const [hi, far] = P.map((p) => { const { px } = p; p.px = null; return px; }); return { hi, far }; }); pixels.catch(() => {});
  return { pixels, into: async (D) => {
    if (!D || D.hiBmp.stored) return D; const [hi, far] = await files;
    D.hiBmp.close?.(); D.farBmp.close?.(); D.hiBmp = hi; D.farBmp = far; D.mapBmp ||= { stored: true }; return D; /* (mapBmp: that the streets are in it: roadsK.js) */
  } };
}
// the infield is in the stored picture; its colour is wanted by the ground's bake too, found at the same moment as when it is painted here: painted on one texel
export function infieldColour(W, r, gain) { if (typeof OffscreenCanvas !== 'undefined') paintInfieldImagery(W, new OffscreenCanvas(1, 1), r, gain); }
