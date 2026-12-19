/* datatex.glsl: data-texture and packing helpers shared by every owned material (both blocks).

   RECORD TABLES (gfx/materials/CONVENTIONS.md, "Data textures"): per-instance or per-object constants live in an
   RGBA32F texture of fixed-size records, RECORDS_PER_ROW records per row, each record `texels` texels wide:
       texel of field c of record i = ( (i % RECORDS_PER_ROW) * texels + c , i / RECORDS_PER_ROW )
   so a 7-texel record fits 256 per row in 1792 texels (<= 2048, the GLES 3.0 minimum texture width). Read with
   texelFetch only (no filtering, no mips, NEAREST sampler).

   FLAT INTEGERS THROUGH SMOOTH VARIABLES: Filament has no flat or integer variables (its one material-wide
   `interpolation: flat` option makes EVERY variable flat). A value that is constant across a triangle survives
   smooth interpolation up to a relative error of a few float ULPs, so integers below 2^16 are carried as floats
   and rounded in the fragment (error ~0.02 at 65535 against the 0.5 a rounding allows). 32-bit words are split
   into two 16-bit halves (u16pack / u16unpack). Never pass a 24- or 32-bit integer in one float. */

#ifndef RECORDS_PER_ROW
#define RECORDS_PER_ROW 256
#endif

vec4 recordFetch(sampler2D table, int i, int texels, int c) {
    return texelFetch(table, ivec2((i % RECORDS_PER_ROW) * texels + c, i / RECORDS_PER_ROW), 0);
}

/* a uvec4 of 32-bit words -> two vec4 of 16-bit halves (lo, hi), exact as floats */
void u16pack(highp uvec4 u, out highp vec4 lo, out highp vec4 hi) {
    lo = vec4(u & 0xFFFFu);
    hi = vec4(u >> 16u);
}

/* interpolated 16-bit halves -> the 4 bytes of the original word, as floats 0..255:
   word = lo | hi << 16, bytes = (lo & 255, lo >> 8, hi & 255, hi >> 8) */
highp vec4 u16bytes(highp float lo, highp float hi) {
    highp vec2 v = floor(vec2(lo, hi) + 0.5);
    highp vec2 h = floor(v / 256.0);
    return vec4(v.x - 256.0 * h.x, h.x, v.y - 256.0 * h.y, h.y);
}
