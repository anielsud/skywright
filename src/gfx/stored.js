// A picture stored as the chip holds it (photos.js Stored: { width, height, format, levels }) made a texture of the core's: every level sent as it is, none made here.
// -> its id. In strips of whole blocks of about STRIP bytes: one record with a level of 16 MB would double the core's memory for good.
// ASTC a whole level at a time, whatever its size: the tablet's chip (Adreno 619, in Chrome) reads a level sent in parts as the format's error colour, magenta (measured 2026-12-27: 97% of
// New York's photo; whole, every texel right)
const STRIP = 1 << 20, SIDE = { astc6: 6, astc8: 8, bc7: 4, etc2: 4 };
export function storedTexture(gfx, { width, height, format, levels }) {
  const id = gfx.createTexture({ width, height, format, levels: levels.length }), side = SIDE[format];
  levels.forEach((b, level) => {
    const w = Math.max(1, width >> level), h = Math.max(1, height >> level), rows = Math.ceil(h / side), row = b.length / rows, n = format.startsWith('astc') ? rows : Math.max(1, Math.floor(STRIP / row));
    for (let r = 0; r < rows; r += n) { const e = Math.min(rows, r + n), y = r * side; gfx.textureData(id, b.subarray(r * row, e * row), { level, y, width: w, height: Math.min(h, e * side) - y }); }
  });
  return id;
}
// the same of a picture in layers, as the near building walls' are (walls.js): a texture there already. Some layers at a time, whole ones: ASTC all of a level's (as above)
export function sendLayers(gfx, id, { n, format, levels }) {
  levels.forEach((b, level) => { const s = Math.max(1, n >> level), side = SIDE[format] || 1, one = Math.ceil(s / side) ** 2 * (SIDE[format] ? 16 : 4), all = b.length / one, k = format.startsWith('astc') ? all : Math.max(1, Math.floor(STRIP / one)); for (let z = 0; z < all; z += k) { const depth = Math.min(k, all - z); gfx.textureData(id, b.subarray(z * one, (z + depth) * one), { level, z, width: s, height: s, depth }); } });
}
