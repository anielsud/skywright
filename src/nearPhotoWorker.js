// The thread that opens a place's photograph tiles (nearPhoto.js): the browser's own decoder, then kern/photoTile.cpp.
//   in   { k, file: a tile's bytes, px: how many across it is to be (a coarse one is drawn up to it), plain: 1 no blocks wanted: this device has no ETC2 }
//   out  { k, b: its levels one after another, px across down to 4 }, or { k, why }
import { WASM } from '../vendor/kern/photoTile.js';
import { always } from './kernMod.js';
let E = null, C = null;
export function made(px, d, plain) { // (d: RGBA)
  E ||= always('photoTile', WASM); E.areset?.(); const all = E.levelBytes(px, 1) >>> 0, n = plain ? all : E.levelBytes(px, 0) >>> 0, p = E.halloc(all + (plain ? 0 : n)) >>> 0; if (!p) throw new Error('no memory');
  try { new Uint8Array(E.memory.buffer, p, d.length).set(d); E.levels(p, px, plain ? 0 : p + all); return new Uint8Array(E.memory.buffer, plain ? p : p + all, n).slice(); } finally { E.hfree(p); }
}
if (typeof self !== 'undefined' && typeof document === 'undefined' && typeof WorkerGlobalScope !== 'undefined') self.onmessage = async ({ data: { k, file, px, plain } }) => {
  try {
    const im = await createImageBitmap(new Blob([file], { type: 'image/avif' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); if (C?.canvas.width !== px) { C = new OffscreenCanvas(px, px).getContext('2d', { willReadFrequently: true, alpha: false }); C.imageSmoothingQuality = 'high'; }
    C.drawImage(im, 0, 0, px, px); im.close(); const b = made(px, C.getImageData(0, 0, px, px).data, plain); self.postMessage({ k, b }, [b.buffer]);
  } catch (e) { self.postMessage({ k, why: String(e?.message || e) }); }
};
