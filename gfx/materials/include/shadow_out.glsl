/* shadow_out.glsl (#642 Medium): the end of a `_sh` output (SG_SHADOW 1), in place of output.glsl's finishColor.

   The output stays unlit and keeps its own lighting (per vertex or per pixel, as at Low). Filament's shadow
   multiplier (`shadowMultiplier : true` in the header, gfx/core/shadows.inl) multiplies the base colour by (1 - the
   sun's visibility) and then adds the emissive. So the lit colour, finished as at Low (tone map, encode, fog), goes in
   the emissive, and (shadowed - lit) in the base colour:
     sunlit (visibility 1)  lit
     in shadow (0)          shadowed: the same light less the sun's, finished the same way
     sun off (no light)     lit: Filament drops the base colour, exactly the Low picture
   The shadowed light is the lit one times sgShadeKeep(): per colour channel, what a surface keeps without the sun of
   all the light the lean programs give it: (ambient + hemisphere sky) / (sun + ambient + hemisphere sky + the lean sky
   fill), for an upward normal (the ground) or the surface's own (sgShadeKeepN: walls, the vehicle). The lean sky fill
   (the Low look's stand-in for Classic's reflection environment) is left out of the shadowed light, so a shadow is as
   dark and as blue as Classic's Medium draws it (three's shadow takes the sun away and leaves the hemisphere's sky):
   measured on the chase pose at low sun (#642 Medium 2), Classic's shadow keeps 0.12 / 0.36 / 0.61 of the lit runway's
   display colour (r, g, b), #713's scalar share 0.75 grey. At night the sun's colour is the moon's (world.js) and the
   shadow fades with it. One more finishColor a pixel (about 40 instructions) and a few globals' reads; no texture read
   of ours (Filament's own: the shadow map, one PCF lookup).

   Needs: output.glsl (finishColor), globals.glsl. SG_FINISH(lit, fogT, fogI) for `material.baseColor =
   finishColor(lit, fogT, fogI)`; SG_FINISH_S(lit, shadowed, fogT, fogI) where the output works the shadowed light out
   itself (light it adds that the sun does not give, emission and reflections, kept in shadow). */

/* (#642 Medium 3: and G_SHFILL of the lean fill, by tier (global slot 28 x, quality.js SHADOWS fillKeep): 0 at Medium, as
   measured on the runway (#642 Medium 2); above it, where the city's buildings cast and a whole street is in shadow,
   Classic's street keeps its sky and reflection light there, which the fill stands in for) */
highp vec3 sgShadeKeepN(vec3 n, vec3 fill) {
    highp vec3 sky = max(G_AMBIENT + mix(G_HEMIGROUND, G_HEMISKY, 0.5 * dot(n, G_HEMIDIR) + 0.5), vec3(0.0));
    highp vec3 sun = clamp(dot(n, G_SUNDIR), 0.0, 1.0) * G_SUNCOLOR;
    return (sky + G_SHFILL * fill) / max(sun + sky + fill, vec3(1e-4));
}
highp vec3 sgShadeKeep() { return sgShadeKeepN(vec3(0.0, 1.0, 0.0), G_LEANK.w * G_LEANSKY); }

/* (the least of its colour on the screen a surface keeps in shadow: the tone curve's foot takes the more the darker a thing is,
   so tar roofs and roads in the shade came out black where lighter ones beside them kept half, #1070) */
#define SG_SHADE_LEAST 0.5
/* (never under 0, as some nearly black walls and roofs came out: the colour grading's table is looked up by a logarithm, and what
   has none was drawn bright red or yellow: a black tower at Hudson Yards) */
#define SG_FINISH_S(LIT, SH, FT, FI) { \
    vec4 sgL = max(finishColor((LIT), FT, FI), vec4(0.0)); \
    vec4 sgS = max(finishColor((SH), FT, FI), sgL * SG_SHADE_LEAST); \
    material.baseColor = vec4(sgS.rgb - sgL.rgb, 1.0); \
    material.emissive = vec4(sgL.rgb, 0.0); }

/* (#642 Medium 3: LIT with an emitted part EM that no shadow takes away: a street's lamp pools, the city's lights at night.
   Before, the whole of LIT was scaled, so at night a moon shadow (High: the buildings') took the lamps' light off the street) */
#define SG_FINISH_E(LIT, EM, FT, FI) { \
    highp vec3 sgLit = (LIT), sgEm = (EM); \
    SG_FINISH_S(sgLit, max(sgLit - sgEm, vec3(0.0)) * sgShadeKeep() + sgEm, FT, FI) }

#define SG_FINISH(LIT, FT, FI) { \
    highp vec3 sgLit = (LIT); \
    SG_FINISH_S(sgLit, sgLit * sgShadeKeep(), FT, FI) }
