// A vehicle's picture for the Vehicles menu put together: what the render core drew of it, over its shadow, on a soft backdrop, made small.
// The website's comes by ../thumbs.js, the app's by ../linkApp.js (tools/native/app/pictures.cpp).
export const SS = 2; // drawn at twice the size and scaled down: smooth edges on thin wings and struts
const SHADOW = 0.27, BLUR = 3;
// px: W by H pixels of it, over nothing; shadow: a canvas, or null; tones: the backdrop's three colours, top, floor's edge, bottom
export function onBackdrop(px, W, H, shadow, tones) {
  const big = document.createElement('canvas'); big.width = W; big.height = H;
  const g = big.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, tones[0]); gr.addColorStop(0.58, tones[1]); gr.addColorStop(1, tones[2]);
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  if (shadow) { g.globalAlpha = SHADOW; g.filter = `blur(${BLUR * SS}px)`; g.imageSmoothingEnabled = true; g.drawImage(shadow, 0, 0, W, H); g.filter = 'none'; g.globalAlpha = 1; }
  const v = document.createElement('canvas'); v.width = W; v.height = H; const vg = v.getContext('2d'), img = vg.createImageData(W, H);
  unpremultiply(px, img.data); vg.putImageData(img, 0, 0); g.drawImage(v, 0, 0); return big;
}
// where it is dark on the floor (0 or 255, w by h) as a canvas in the shadow's colour
export function shadowOf(mask, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), img = g.createImageData(w, h);
  for (let i = 0; i < mask.length; i++) { img.data[i * 4] = 0x1c; img.data[i * 4 + 1] = 0x26; img.data[i * 4 + 2] = 0x30; img.data[i * 4 + 3] = mask[i]; }
  g.putImageData(img, 0, 0); return c;
}
// the picture at its size (drawn at SS x and scaled down), as a data URL
export async function encode(big, w, h, quality) {
  const off = typeof OffscreenCanvas !== 'undefined', out = off ? new OffscreenCanvas(w, h) : document.createElement('canvas');
  if (!off) { out.width = w; out.height = h; }
  const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, w, h);
  if (off) { // encodes off the main thread
    let blob = await out.convertToBlob({ type: 'image/webp', quality });
    if (blob.type !== 'image/webp') blob = await out.convertToBlob({ type: 'image/jpeg', quality }); // no WebP encoder (Safari)
    return new Promise((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(fr.result); fr.onerror = reject; fr.readAsDataURL(blob); });
  }
  const url = out.toDataURL('image/webp', quality);
  return url.startsWith('data:image/webp') ? url : out.toDataURL('image/jpeg', quality);
}
// the core's pixels (premultiplied by alpha over a clear of 0) as a canvas's (straight alpha)
export function unpremultiply(src, out) {
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3], k = a ? 255 / a : 0;
    out[i] = Math.min(255, src[i] * k); out[i + 1] = Math.min(255, src[i + 1] * k); out[i + 2] = Math.min(255, src[i + 2] * k); out[i + 3] = a;
  }
}
