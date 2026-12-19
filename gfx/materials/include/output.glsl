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

vec3 srgbEncode(vec3 c) {
    return mix(pow(c, vec3(0.41666)) * 1.055 - vec3(0.055), c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308))));
}

/* linear radiance -> what the canvas shows: tone map, encode, then fog (fogT, fogI from the vertex stage) */
vec4 finishColor(vec3 outgoingLight, vec3 fogT, vec3 fogI) {
    return vec4(srgbEncode(acesFilmic(outgoingLight)) * fogT + fogI, 1.0);
}
