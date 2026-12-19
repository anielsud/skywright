/* layout_cut.glsl: the "layout3" cut-out (fragment block): discard where the baked layout ground owns the cell.

   The game keeps a bit per cell of a square window (layWin: xy origin, z cell size, w cells per side) in a uniform
   uint array layBits[16]; here the 16 words are a 4x1 RGBA32UI data texture `layBits` (texel b >> 7, component
   (b >> 5) & 3). Bit b = row * cells + column, as the game indexes it.

   Parameters: layWin float4, layBits sampler (uint). Input: p = user-world xz of the fragment. */

bool layoutCut(highp vec2 p) {
    vec4 layWin = materialParams.layWin;
    vec2 lc = floor((p - layWin.xy) / layWin.z);
    if (lc.x >= 0.0 && lc.y >= 0.0 && lc.x < layWin.w && lc.y < layWin.w) {
        highp int b = int(lc.y * layWin.w + lc.x), w = b >> 5;
        highp uvec4 t = texelFetch(materialParams_layBits, ivec2(w >> 2, 0), 0);
        highp uint word = (w & 3) == 0 ? t.x : (w & 3) == 1 ? t.y : (w & 3) == 2 ? t.z : t.w;
        return ((word >> uint(b & 31)) & 1u) != 0u;
    }
    return false;
}
