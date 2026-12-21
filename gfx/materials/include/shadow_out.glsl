/* shadow_out.glsl (#642 Medium): the end of a `_sh` output (SG_SHADOW 1), in place of output.glsl's finishColor.

   The output stays unlit and keeps its own lighting (per vertex or per pixel, as at Low). Filament's shadow
   multiplier (`shadowMultiplier : true` in the header, gfx/core/shadows.inl) multiplies the base colour by (1 - the
   sun's visibility) and then adds the emissive. So the lit colour, finished as at Low (tone map, encode, fog), goes in
   the emissive, and (shadowed - lit) in the base colour:
     sunlit (visibility 1)  lit
     in shadow (0)          shadowed: the same light less the sun's share on an upward surface, finished the same way
     sun off (no light)     lit: Filament drops the base colour, exactly the Low picture
   The sun's share is the frame's: sun luminance x its height over the sun plus the sky's (hemisphere sky, ambient and
   the lean sky fill: what an upward normal gets), so a shadow is as dark as the sun is strong, and vanishes at night
   with the sun's colour. One more finishColor a pixel (about 40 instructions) and two globals' reads; no texture read
   of ours (Filament's own: the shadow map, one PCF lookup).

   Needs: output.glsl (finishColor), globals.glsl. Use SG_FINISH(lit, fogT, fogI) for `material.baseColor =
   finishColor(lit, fogT, fogI)`. */

highp float sgSunShare() {
    const vec3 Y = vec3(0.2126, 0.7152, 0.0722);
    highp float sun = max(G_SUNDIR.y, 0.0) * dot(G_SUNCOLOR, Y);
    highp float sky = dot(G_AMBIENT + G_HEMISKY + G_LEANK.w * G_LEANSKY, Y);
    return sun / max(sun + sky, 1e-4);
}

#define SG_FINISH(LIT, FT, FI) { \
    highp vec3 sgLit = (LIT); \
    vec4 sgL = finishColor(sgLit, FT, FI); \
    vec4 sgS = finishColor(sgLit * (1.0 - sgSunShare()), FT, FI); \
    material.baseColor = vec4(sgS.rgb - sgL.rgb, 1.0); \
    material.emissive = vec4(sgL.rgb, 0.0); }
