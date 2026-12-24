// The city lots' paving at Ultra (#642 ultra ground): what the terrain_low_rot_pave* outputs (gfx/materials/terrain_low.mat
// TERRAIN_PAVE) need besides the plain ground's. Used by layout.js, only where the tier (quality.js GROUNDS) and the place (a city) have it.
//   lotPaving(ctx)    the array texture paveA: tex/lots_d.webp (tools/gfx/bake_lots.py: four pavings and the growth's light
//                     and dark, one under the other) as four layers, rgb a paving, a the growth, so the pixel reads once
// (The paving's rotation a corner is snapped where the meshes are made: kern/streets.h snapAngles.)
const LAYERS = 4;

export async function lotPaving(ctx) {
  const r = await fetch('tex/lots_d.webp'); if (!r.ok) throw new Error('lots_d.webp: ' + r.status);
  const bmp = await createImageBitmap(await r.blob()), N = bmp.width, c = new OffscreenCanvas(N, bmp.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0); bmp.close();
  const d = x.getImageData(0, 0, N, N * (LAYERS + 1)).data, n = N * N * 4, L = d.slice(0, n * LAYERS), S = new Uint8Array(256);
  /* (alpha is linear in an sRGB texture; the growth is stored encoded, as a picture) */
  for (let i = 0; i < 256; i++) { const s = i / 255; S[i] = Math.round(255 * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)); }
  for (let l = 0, g0 = n * LAYERS; l < LAYERS; l++) for (let i = 0; i < n; i += 4) L[l * n + i + 3] = S[d[g0 + i]];
  const t = ctx.texture({ width: N, height: N, format: 'srgba8', levels: Math.log2(N) + 1, layers: LAYERS });
  for (let z = 0; z < LAYERS; z++) ctx.gfx.textureData(t, new Uint8Array(L.buffer, z * n, n), { z, width: N, height: N });
  ctx.gfx.generateMipmaps(t); return t;
}
