/* output.glsl: the Low colour pipeline at the end of every owned material (fragment block).

   Low has Filament's post-processing OFF (no tone mapping, grading, dithering or FXAA after the material), so the
   material writes the final display value itself, exactly as three's programs do at Low:
     1. ACES filmic tone mapping (three r170's ACESFilmicToneMapping, renderer.toneMappingExposure -> `exposure`)
     2. linear -> sRGB transfer (three's sRGBTransferOETF; the canvas is not an sRGB framebuffer)
     3. fog applied AFTER encoding, as the game's installFog does: c * T + I with the per-vertex T and I
   The result goes to material.baseColor of an unlit material.

   Needs parameter: exposure (float). */
#include "globals.glsl"

vec3 RRTAndODTFit(vec3 v) {
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return a / b;
}

vec3 acesFilmic(vec3 color) {
    const mat3 ACESInputMat = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
    const mat3 ACESOutputMat = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
    color *= G_EXPOSURE / 0.6;
    color = ACESInputMat * color;
    color = RRTAndODTFit(color);
    color = ACESOutputMat * color;
    return clamp(color, 0.0, 1.0);
}

/* the film grade, on the display colour (#874): saturation round the luminance, then contrast round FILM_P, more of it in red and
   less in blue: warm lights, cool shade. High and Ultra have it done over the whole picture (post.inl) and leave G_FILM 0. It is
   straight-line sums, so the haze added after it is graded on its own to the same result (kern/air.h film, the same numbers) */
const float FILM_P = 0.4;
vec3 filmGrade(vec3 c) {
    vec3 g = G_FILM;
    c += (c - dot(c, vec3(0.2126, 0.7152, 0.0722))) * g.y;
    return c + (c - FILM_P) * (g.x + g.z * vec3(1.0, 0.25, -1.0)) + g.z * vec3(0.04, 0.01, -0.04);
}

vec3 srgbEncode(vec3 c) {
    return filmGrade(mix(pow(c, vec3(0.41666)) * 1.055 - vec3(0.055), c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))));
}

/* #642 Medium 3, the glow twins (`<name>_hdr`, SG_HDR 1, materials.json "hdrTwin"): what the few glowing outputs add to
   their display colour while bloom is on, so that only they write over 1 and Filament's bloom (its threshold at 1, ADD)
   finds them. Classic blooms the HDR colour of what is over its threshold (main.js post.look: luminance 4 by day, 2.5 at
   night) before its tone mapping; here: that radiance (the fragment's, before ACES) times G_HDR.x, where its luminance is
   over G_HDR.y, and only where the display colour D is already white (its brightest channel over 0.92): the grade's LUT
   clamps at 1, so a highlight added where D is under 1 would show as a white blob (a lamp's soft halo); where D is about 1
   it shows as it was, and only the bloom round it is new. Gain 0 (post-processing or bloom off) writes the base output's
   colour exactly. */
#if SG_HDR
vec3 sgHdr(vec3 L, vec3 D) {
    highp vec4 h = G_HDR;
    float l = dot(L, vec3(0.2126, 0.7152, 0.0722)), w = smoothstep(0.92, 0.99, max(D.r, max(D.g, D.b)));
    return L * (h.x * w * smoothstep(h.y, h.y * 1.1, l));
}
#endif

/* linear radiance -> what the canvas shows: tone map, encode, then fog (fogT, fogI from the vertex stage) */
vec4 finishColor(vec3 outgoingLight, vec3 fogT, vec3 fogI) {
#if SG_HDR
    vec3 sgD = srgbEncode(acesFilmic(outgoingLight));
    return vec4((sgD + sgHdr(outgoingLight, sgD)) * fogT + fogI, 1.0);
#else
    return vec4(srgbEncode(acesFilmic(outgoingLight)) * fogT + fogI, 1.0);
#endif
}
