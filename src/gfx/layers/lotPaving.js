// The city lots' paving at Ultra (#642 ultra ground): what the terrain_low_rot_pave* outputs (gfx/materials/terrain_low.mat
// TERRAIN_PAVE) need besides the plain ground's. Used by layout.js, only where the tier (quality.js GROUNDS) and the place (a city) have it.
//   lotPaving(ctx)    the array texture paveA: tex/lots_d.webp (tools/gfx/bake_lots.py: four pavings and the growth's light
//                     and dark, one under the other) as four layers, rgb a paving, a the growth, so the pixel reads once
//   snapAngles(...)   the paving's rotation per corner, snapped: the baked mesh turns each triangle to its own nearest
//                     street, and streets a fraction of a degree apart turned the pattern (round the map's origin, 10 km
//                     off) by metres from one triangle to the next: every triangle showed as a facet. Angles within SNAP of
//                     one seen before take that one, so a block's ground has one pattern
const LAYERS = 4, SNAP = 6 * Math.PI / 180, Q = Math.PI / 2, BIN = 90;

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

const SEEN = []; /* (the session's angles, 0..90 degrees, a quarter turn the same: the pattern's axes; first the most used of the chunk that brought it) */
const near = (a) => { for (const s of SEEN) { const d = Math.abs(a - s); if (Math.min(d, Q - d) < SNAP) return s; } return null; };
export function snapAngles(ang, pos, idx) {
  const bins = new Float64Array(BIN), out = new Float32Array(ang.length), of = new Map();
  for (let t = 0; t + 2 < idx.length; t += 3) { const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    bins[Math.min(BIN - 1, Math.floor(ang[a] / Q * BIN))] += Math.abs((pos[b * 3] - pos[a * 3]) * (pos[c * 3 + 2] - pos[a * 3 + 2]) - (pos[c * 3] - pos[a * 3]) * (pos[b * 3 + 2] - pos[a * 3 + 2])); }
  let m = 0; for (let i = 1; i < BIN; i++) if (bins[i] > bins[m]) m = i;
  for (let i = 0; i < ang.length; i++) if (Math.floor(ang[i] / Q * BIN) === m) { if (near(ang[i]) === null) SEEN.push(ang[i]); break; }
  for (let i = 0; i < ang.length; i++) { const a = ang[i]; let s = of.get(a); if (s === undefined) { s = near(a); if (s === null) SEEN.push((s = a)); of.set(a, s); } out[i] = s; }
  return out;
}
