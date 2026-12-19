/* layout_cut.glsl: the "layout3" cut-out (fragment block): discard where the baked layout ground owns the cell.

   The game keeps a bit per cell of a square window (layWin: xy origin, z cell size, w cells per side) in a uniform
   uint array layBits[16]; here the 16 words are an 8x1 RGBA32F data texture `layBits` of their 16-bit halves (word w
   is texel w >> 1, components (lo, hi) at 2 * (w & 1): exact as floats, CONVENTIONS.md "Variables"). Bit b = row *
   cells + column, as the game indexes it. (Not an RGBA32UI texture: the core cannot bind integer textures yet,
   INTERFACE.md section 8, so the words go as float halves; src/gfx/layers/groundKit.js writes them.)

   Parameters: layWin float4, layBits sampler (float). Input: p = user-world xz of the fragment. */

bool layoutCut(highp vec2 p) {
    vec4 layWin = materialParams.layWin;
    vec2 lc = floor((p - layWin.xy) / layWin.z);
    if (lc.x >= 0.0 && lc.y >= 0.0 && lc.x < layWin.w && lc.y < layWin.w) {
        highp int b = int(lc.y * layWin.w + lc.x), w = b >> 5;
        highp vec4 t = texelFetch(materialParams_layBits, ivec2(w >> 1, 0), 0);
        highp vec2 h = (w & 1) == 0 ? t.xy : t.zw;
        highp uint word = uint(h.x + 0.5) | (uint(h.y + 0.5) << 16u);
        return ((word >> uint(b & 31)) & 1u) != 0u;
    }
    return false;
}
