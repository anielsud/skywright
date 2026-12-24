// The layout's ground map (#521): every baked layout chunk's carriageways, alleys, pavements, pavers and railway beds as
// the fine layout mesh draws them near the camera, seen from above and baked into a picture the size of the place's
// detailed imagery (tools/bake/groundmap.mjs, assets/real/<id>/groundmap.png). Drawn over the imagery once at load (the
// canvas the airport's infield is painted on, World: airportGround.js paintInfieldImagery), so past the fine mesh's reach
// (layout/runtime.js FINE_D, 900 m) the ground shows the streets in the near ground's own colours instead of a blurred
// photo of them: no ring where the fine mesh stops, and the streets read into the haze. No texture read, no shader
// change; on Low the road tiles then leave the streets the map shows to it (roads.js covered).
// Not in realworld.js on purpose: that file is part of the network bake's key (netBake.js NET_CODE).
import { layoutWanted } from './layout/format.js';

// the places with a ground map baked
export const GROUND_MAPS = new Set(['nyc']);

// before loadReal: a place with a ground map loads its detailed imagery at its full 4096 px on every tier (loc.img,
// which the network bake's key leaves out: netBake.js locJSON). At 2048 a street is under a texel and the map's lines
// blur back into the photo. +67 MB of GPU memory with mipmaps on Low and Medium, no texture read added.
export function groundMapLoc(loc) {
  if (!loc?.real || !GROUND_MAPS.has(loc.id) || !layoutWanted() || loc.img) return;
  loc.img = { ultra: 'hi.jpg', high: 'hi.jpg', medium: 'hi.jpg', low: 'hi.jpg' };
}

// the map's picture (an ImageBitmap), or null (none baked here, the layout off, or it didn't come: never rejects)
export async function loadGroundMap(loc) {
  if (!loc?.real || !GROUND_MAPS.has(loc.id) || !layoutWanted() || typeof createImageBitmap === 'undefined') return null;
  try {
    const r = await fetch('assets/real/' + loc.id + '/groundmap.png'); if (!r.ok) return null;
    return await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  } catch (e) { console.warn('[groundmap]', e?.message || e); return null; }
}

// the imagery with the map drawn over it, at the imagery's size: a canvas, or the imagery as it is (no map, or no canvas). Q: the new ground's
// squares (squares.js), R: where the imagery lies ({ x0, z0, size }): over them no map, whose streets are the old layout's
export function groundMapped(bmp, map, Q = null, R = null) {
  const w = bmp?.width, h = bmp?.height, cv = map && w && typeof document !== 'undefined' ? document.createElement('canvas') : null, g = cv?.getContext?.('2d');
  if (!g?.drawImage) return bmp;
  cv.width = w; cv.height = h; g.drawImage(bmp, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(map, 0, 0, w, h);
  if (Q && R) { const S = 400, px = (v, o, n) => Math.max(0, Math.min(n, Math.round(((v - o) / R.size) * n)));
    for (let c = Q.c0; c < Q.c0 + Q.nc; c++) for (let a = Q.a0; a < Q.a0 + Q.na; a++) { if (!Q.at(a, c)) continue; const a0 = a; while (Q.at(a + 1, c)) a++; const x = px(a0 * S, R.x0, w), y = px(c * S, R.z0, h), W = px((a + 1) * S, R.x0, w) - x, H = px((c + 1) * S, R.z0, h) - y; if (W > 0 && H > 0) g.drawImage(bmp, x, y, W, H, x, y, W, H); } }
  return cv;
}
